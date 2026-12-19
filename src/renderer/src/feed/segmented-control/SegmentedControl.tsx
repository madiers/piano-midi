"use client";

import { useCallback, useEffect, useRef, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { duration, ease, useReducedMotion } from "../lib/motion";
import { useControllableState, useIsoLayoutEffect } from "../lib/hooks";
import { cx } from "../lib/cx";
import "../lib/tokens.css";
import "./segmented-control.css";

/*
 * A segmented control with a flat thumb sitting in a groove. The thumb
 * measures the active segment, so it lines up exactly with labels of any
 * width, and travels like a drop of liquid: it first stretches to cover both
 * segments (ease.inOut), then pulls its tail in (ease.out), 0.42 s in all.
 * It gives a few px under the finger while pressed. Behaves as a radio group:
 * arrows move and select, Home/End jump, one Tab stop.
 *
 * Performance: the thumb moves by x and scaleX only (transform origin at its
 * left edge). Its base width is set once per move, never per frame; the
 * corner radius is corrected for the scale each frame (a paint on one small
 * element, as Motion's layout projection does), so the ends stay round while
 * it stretches. Measuring happens on selection and on resize, never per frame.
 *
 * Reduced motion: the thumb jumps to the new segment; label colours still fade.
 */

export interface SegmentedOption<T extends string = string> {
  /** Value reported by onValueChange. */
  value: T;
  /** Visible label. */
  label: ReactNode;
  /** Optional icon shown before the label. */
  icon?: ReactNode;
  /** Small count or tag shown after the label (e.g. unread items). */
  badge?: ReactNode;
  /** Accessible name when the label is icon-only or ambiguous. */
  ariaLabel?: string;
  /** Skip this option for pointer and keyboard. */
  disabled?: boolean;
}

export interface SegmentedControlOwnProps<T extends string = string> {
  /** The segments, in order. Duplicate values are dropped (first wins). */
  options: SegmentedOption<T>[];
  /** Selected value (controlled). */
  value?: T;
  /** Initially selected value (uncontrolled). Defaults to the first enabled option. */
  defaultValue?: T;
  /** Called with the new value when the selection changes. */
  onValueChange?: (value: T) => void;
  /** Height and type scale. Unknown values fall back to "md". */
  size?: "sm" | "md" | "lg";
  /** Stretch to the container and share the width equally. */
  fullWidth?: boolean;
  /** Disable the whole control. */
  disabled?: boolean;
}

/** Native div props (including `ref`, `aria-label`, `aria-labelledby`) go to the role="radiogroup" root. */
export type SegmentedControlProps<T extends string = string> = SegmentedControlOwnProps<T> &
  Omit<ComponentPropsWithRef<"div">, keyof SegmentedControlOwnProps<T> | "onChange" | "children" | "defaultValue" | "role">;

interface Thumb {
  x: number;
  width: number;
  /** Corner radius in px, read from the segment (they share the CSS radius). */
  radius: number;
  /** Jump instead of travelling (first paint, container resize). */
  instant: boolean;
}

const SIZES = ["sm", "md", "lg"] as const;
/** Liquid travel: stretch over both segments by 42% of the way, then pull the tail in. */
const TRAVEL = { duration: duration.slow, times: [0, 0.42, 1], ease: [ease.inOut, ease.out] };
/** How much the thumb gives under the finger, in px. */
const GIVE = 5;

export function SegmentedControl<T extends string = string>({
  options: optionsProp,
  value,
  defaultValue,
  onValueChange,
  size: sizeProp = "md",
  fullWidth = false,
  disabled = false,
  className,
  ref,
  onKeyDown,
  ...rest
}: SegmentedControlProps<T>) {
  const reduced = useReducedMotion();
  const options = dedupe(optionsProp ?? []);
  const size = SIZES.includes(sizeProp) ? sizeProp : "md";
  const firstEnabled = options.find((o) => !o.disabled)?.value;
  const [current, setCurrent] = useControllableState<T | undefined>(
    value,
    defaultValue ?? firstEnabled,
    onValueChange as ((value: T | undefined) => void) | undefined,
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const setRoot = useCallback(
    (node: HTMLDivElement | null) => {
      rootRef.current = node;
      if (typeof ref === "function") return ref(node);
      if (ref) ref.current = node;
    },
    [ref],
  );
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [thumb, setThumb] = useState<Thumb | null>(null);
  const [pressed, setPressed] = useState(false);

  // Thumb geometry: x and the visible width live in motion values; the
  // element's own width (`base`) only changes when a move starts.
  const thumbX = useMotionValue(0);
  const thumbW = useMotionValue(0);
  const base = useMotionValue(1);
  const scaleX = useTransform(() => thumbW.get() / base.get());
  const radius = useMotionValue(0);
  // Keep the corners round while scaled: rx = r / scaleX.
  const borderRadius = useTransform(() => {
    const r = radius.get();
    return `${r / (scaleX.get() || 1)}px / ${r}px`;
  });
  const shown = useRef<Thumb | null>(null);

  // Measure the active segment; a resize (font load, container change) jumps, a selection springs.
  const measure = useCallback(
    (instant: boolean) => {
      const el = current !== undefined ? buttons.current.get(current) : undefined;
      if (!el) {
        shown.current = null;
        return setThumb(null);
      }
      const x = el.offsetLeft;
      const width = el.offsetWidth;
      const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      // Nothing on screen yet: place the thumb before it mounts, so its first frame is right.
      if (!shown.current) {
        base.set(Math.max(1, width));
        thumbX.jump(x);
        thumbW.jump(width);
        radius.set(r);
      }
      setThumb((prev) => {
        if (prev && prev.x === x && prev.width === width && prev.radius === r) return prev;
        return { x, width, radius: r, instant: instant || !prev };
      });
    },
    [current, base, thumbX, thumbW, radius],
  );

  const optionKey = options.map((o) => o.value).join("\u0000");
  useIsoLayoutEffect(() => {
    measure(false);
  }, [measure, optionKey, size, fullWidth]);

  useIsoLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure(true));
    observer.observe(root);
    return () => observer.disconnect();
  }, [measure]);

  const enabled = disabled ? [] : options.filter((o) => !o.disabled);
  // One Tab stop: the selected segment, or the first enabled one when the
  // selection is missing or disabled.
  const tabStop = enabled.some((o) => o.value === current) ? current : enabled[0]?.value;


  useIsoLayoutEffect(() => {
    if (!thumb) return;
    radius.set(thumb.radius);
    const from = shown.current;
    shown.current = thumb;
    // Re-base to the destination so the scale settles at exactly 1.
    base.set(Math.max(1, thumb.width));
    if (!from || thumb.instant || reduced) {
      thumbX.jump(thumb.x);
      thumbW.jump(thumb.width);
      return;
    }
    const left = Math.min(from.x, thumb.x);
    const span = Math.max(from.x + from.width, thumb.x + thumb.width) - left;
    const a = animate(thumbX, [thumbX.get(), left, thumb.x], TRAVEL);
    const b = animate(thumbW, [thumbW.get(), span, thumb.width], TRAVEL);
    return () => {
      a.stop();
      b.stop();
    };
  }, [thumb, reduced, thumbX, thumbW, base, radius]);

  // The thumb gives a few px under the finger, centred on itself.
  useEffect(() => {
    const target = shown.current;
    if (!target || reduced) return;
    const give = pressed ? GIVE : 0;
    const opts = { duration: duration.quick, ease: ease.out };
    const a = animate(thumbX, target.x + give / 2, opts);
    const b = animate(thumbW, target.width - give, opts);
    return () => {
      a.stop();
      b.stop();
    };
  }, [pressed, reduced, thumbX, thumbW]);

  const release = () => setPressed(false);

  return (
    <div
      {...rest}
      ref={setRoot}
      role="radiogroup"
      aria-disabled={disabled || undefined}
      className={cx("fs-segmented-control", `fs-segmented-control--${size}`, fullWidth && "fs-segmented-control--full", className)}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || !enabled.length) return;
        const index = enabled.findIndex((o) => o.value === current);
        let next: SegmentedOption<T> | undefined;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") next = enabled[(index + 1) % enabled.length];
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = enabled[(index - 1 + enabled.length) % enabled.length];
        else if (e.key === "Home") next = enabled[0];
        else if (e.key === "End") next = enabled[enabled.length - 1];
        if (!next) return;
        e.preventDefault();
        setCurrent(next.value);
        buttons.current.get(next.value)?.focus();
      }}
    >
      {thumb && (
        <motion.span
          aria-hidden
          className="fs-segmented-control__thumb"
          style={{ x: thumbX, scaleX, width: base, borderRadius }}
        />
      )}
      {options.map((option) => {
        const active = option.value === current;
        const off = disabled || option.disabled;
        return (
          <button
            key={option.value}
            ref={(el) => {
              if (el) buttons.current.set(option.value, el);
              else buttons.current.delete(option.value);
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.ariaLabel}
            disabled={off}
            tabIndex={option.value === tabStop ? 0 : -1}
            data-active={active || undefined}
            className="fs-segmented-control__option"
            onClick={() => setCurrent(option.value)}
            onPointerDown={(e) => {
              if (active && e.button === 0) setPressed(true);
            }}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
          >
            {option.icon && <span className="fs-segmented-control__icon">{option.icon}</span>}
            {option.label !== undefined && option.label !== null && option.label !== "" && (
              <span className="fs-segmented-control__label">{option.label}</span>
            )}
            {option.badge !== undefined && option.badge !== null && (
              <span className="fs-segmented-control__badge">{option.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function dedupe<T extends string>(options: SegmentedOption<T>[]): SegmentedOption<T>[] {
  const seen = new Set<string>();
  return options.filter((o) => (seen.has(o.value) ? false : (seen.add(o.value), true)));
}
