"use client";

import { useCallback, useEffect, useRef, useState, type ComponentPropsWithRef, type PointerEvent } from "react";
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useVelocity,
  type AnimationPlaybackControls,
} from "motion/react";
import { duration, exitTween, reducedFade, releaseSpring, spring, useReducedMotion } from "../lib/motion";
import { useControllableState, useLatest } from "../lib/hooks";
import { cx } from "../lib/cx";
import "../lib/tokens.css";
import "./slider.css";

/*
 * A slider with a capsule thumb in a soft groove. It follows the pointer
 * one-to-one while dragging and springs (spring.snappy) when you click the
 * track or use the keyboard. Drag past either end and the groove gives a
 * little, rubber-band style, then settles back on a release spring that keeps
 * the pointer's speed. The value rides in a speech bubble that swings with
 * your speed, like a tag on a string, and settles upright when you stop.
 *
 * Everything moves by transform: the fill is a full-width bar slid along
 * x inside the clipped groove, the thumb rides a full-width anchor translated
 * by the value's percentage. No React render per frame beyond value changes;
 * the track box is measured on pointerdown, never per move.
 *
 * The swing uses its own under-damped pendulum (ζ ≈ 0.56, slower than
 * spring.bouncy) on purpose: a tag on a string swings at a lower frequency
 * than a UI pop. It is the component's one moment of delight.
 *
 * Reduced motion: the thumb and fill jump to the value, no rubber band, no
 * swing; the bubble fades in and out.
 */

export interface SliderOwnProps {
  /** Current value (controlled). */
  value?: number;
  /** Initial value (uncontrolled). */
  defaultValue?: number;
  /** Called continuously while the value changes. */
  onValueChange?: (value: number) => void;
  /** Called once when an interaction ends (pointer up, key press). */
  onValueCommit?: (value: number) => void;
  /** Lowest value. */
  min?: number;
  /** Highest value. */
  max?: number;
  /** Increment; values snap to it. */
  step?: number;
  /** Big step for PageUp/PageDown. Defaults to a tenth of the range. */
  largeStep?: number;
  /** When to show the value bubble. */
  showValue?: "never" | "active" | "always";
  /** Formats the bubble and aria-valuetext. */
  formatValue?: (value: number) => string;
  /** Draw tick marks at these values (e.g. every step on a short scale). */
  marks?: number[];
  /** Track thickness and thumb size. */
  size?: "sm" | "md";
  /** Ignore input and dim. */
  disabled?: boolean;
  /** Form field name; renders a hidden input with the value. */
  name?: string;
}

/** Native div props (including `ref`, `aria-label`, `aria-labelledby`) go to the role="slider" root. */
export type SliderProps = SliderOwnProps &
  Omit<ComponentPropsWithRef<"div">, keyof SliderOwnProps | "onChange" | "children" | "defaultValue" | "role">;

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const finite = (v: number | undefined, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** The swing pendulum: under-damped and slower than spring.bouncy (see the header). */
const SWING = { stiffness: 260, damping: 14, mass: 0.6 };

export function Slider({
  value,
  defaultValue,
  onValueChange,
  onValueCommit,
  min: minProp = 0,
  max: maxProp = 100,
  step: stepProp = 1,
  largeStep,
  showValue = "active",
  formatValue = (v) => String(v),
  marks,
  size = "md",
  disabled = false,
  name,
  className,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onLostPointerCapture,
  onKeyDown,
  onFocus,
  onBlur,
  ...rest
}: SliderProps) {
  const reduced = useReducedMotion();
  const min = finite(minProp, 0);
  const max = Math.max(min, finite(maxProp, 100));
  const step = finite(stepProp, 1) > 0 ? finite(stepProp, 1) : 1;
  const [raw, setRaw] = useControllableState(value, clamp(defaultValue ?? min, min, max), onValueChange);
  const current = clamp(raw, min, max);
  const [dragging, setDragging] = useState(false);
  const [focused, setFocused] = useState(false);
  const rectRef = useRef<DOMRect | null>(null);
  const draggingRef = useRef(false);
  const pressRef = useRef(false);
  const latest = useLatest(current);
  const stretchControls = useRef<AnimationPlaybackControls | null>(null);

  const range = max - min || 1;
  const decimals = (String(step).split(".")[1] ?? "").length;
  const toPercent = (v: number) => ((v - min) / range) * 100;

  // Percent drives fill and thumb; `stretch` is the rubber band past the ends (px, signed).
  const percent = useMotionValue(toPercent(current));
  const stretch = useMotionValue(0);
  const anchorX = useTransform(percent, (p) => `${p}%`);
  const fillX = useTransform(percent, (p) => `${p - 100}%`);
  const trackScale = useTransform(stretch, (s) => 1 + Math.abs(s) / (rectRef.current?.width || 200));
  const trackOrigin = useTransform(stretch, (s) => (s < 0 ? "100% 50%" : "0% 50%"));
  // The bubble swings against the direction of travel, then settles upright.
  const velocity = useVelocity(percent);
  const swing = useSpring(
    useTransform(velocity, (v) => Math.max(-14, Math.min(14, -v * 0.09))),
    SWING,
  );

  // Follow the value: jump while dragging (or reduced), spring otherwise.
  useEffect(() => {
    const target = ((current - min) / (max - min || 1)) * 100;
    // While dragging, set() keeps the velocity the bubble's swing reads.
    if (draggingRef.current) {
      percent.set(target);
      return;
    }
    if (reduced) {
      percent.jump(target);
      return;
    }
    const controls = animate(percent, target, spring.snappy);
    return () => controls.stop();
  }, [current, min, max, reduced, percent]);

  useEffect(() => () => stretchControls.current?.stop(), []);

  const snap = useCallback(
    (raw: number) => {
      const stepped = Math.round((raw - min) / step) * step + min;
      return clamp(Number(stepped.toFixed(decimals)), min, max);
    },
    [min, max, step, decimals],
  );

  const fromPointer = (clientX: number) => {
    const r = rectRef.current;
    if (!r) return;
    const right = r.left + r.width;
    const over = clientX < r.left ? clientX - r.left : clientX > right ? clientX - right : 0;
    // Resistance grows with distance: a few px of give, never more than ~10.
    stretch.set(reduced ? 0 : Math.sign(over) * Math.min(10, Math.sqrt(Math.abs(over)) * 1.4));
    setRaw(snap(min + ((clientX - r.left) / (r.width || 1)) * range));
  };

  const endDrag = () => {
    if (!pressRef.current) return;
    pressRef.current = false;
    draggingRef.current = false;
    setDragging(false);
    stretchControls.current?.stop();
    stretchControls.current = animate(stretch, 0, releaseSpring(stretch.getVelocity()));
    onValueCommit?.(latest.current);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    onPointerDown?.(e);
    if (e.defaultPrevented || disabled || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    // Measure once per press; the box doesn't move while the pointer is captured.
    rectRef.current = e.currentTarget.getBoundingClientRect();
    stretchControls.current?.stop();
    // A click on the track springs there; movement after it follows 1:1.
    pressRef.current = true;
    draggingRef.current = false;
    fromPointer(e.clientX);
    setDragging(true);
  };

  const bubble = showValue === "always" || (showValue === "active" && (dragging || focused));
  const label = formatValue(current);

  return (
    <div
      {...rest}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={current}
      aria-valuetext={label}
      aria-disabled={disabled || undefined}
      aria-orientation="horizontal"
      data-dragging={dragging || undefined}
      className={cx("fs-slider", `fs-slider--${size === "sm" ? "sm" : "md"}`, className)}
      onPointerDown={handlePointerDown}
      onPointerMove={(e) => {
        onPointerMove?.(e);
        if (disabled || !pressRef.current) return;
        draggingRef.current = true;
        fromPointer(e.clientX);
      }}
      onPointerUp={(e) => {
        onPointerUp?.(e);
        endDrag();
      }}
      onPointerCancel={(e) => {
        onPointerCancel?.(e);
        endDrag();
      }}
      onLostPointerCapture={(e) => {
        onLostPointerCapture?.(e);
        endDrag();
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || disabled) return;
        const big = largeStep ?? Math.max(step, snap(min + range / 10) - min);
        let next: number | null = null;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") next = current + step;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = current - step;
        else if (e.key === "PageUp") next = current + big;
        else if (e.key === "PageDown") next = current - big;
        else if (e.key === "Home") next = min;
        else if (e.key === "End") next = max;
        if (next === null) return;
        e.preventDefault();
        const snapped = snap(next);
        setRaw(snapped);
        onValueCommit?.(snapped);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        setFocused(e.currentTarget.matches(":focus-visible"));
      }}
      onBlur={(e) => {
        onBlur?.(e);
        setFocused(false);
      }}
    >
      <motion.span className="fs-slider__rail" style={{ scaleX: trackScale, transformOrigin: trackOrigin }} aria-hidden>
        <span className="fs-slider__track">
          <motion.span className="fs-slider__fill" style={{ x: fillX }} />
        </span>
        {marks?.map((m) => (
          <span
            key={m}
            className="fs-slider__mark"
            data-filled={m <= current || undefined}
            style={{ left: `${toPercent(clamp(m, min, max))}%` }}
          />
        ))}
      </motion.span>
      <motion.span className="fs-slider__thumb-anchor" style={{ x: anchorX }} aria-hidden>
        <motion.span className="fs-slider__thumb-shift" style={{ x: stretch }}>
          <span className="fs-slider__thumb" />
          <AnimatePresence>
            {bubble && (
              <motion.span
                className="fs-slider__bubble"
                style={{ rotate: reduced ? 0 : swing }}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.6 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  reduced
                    ? { opacity: 0, transition: reducedFade }
                    : { opacity: 0, y: 4, scale: 0.8, transition: exitTween(duration.base) }
                }
                transition={reduced ? reducedFade : spring.snappy}
              >
                {label}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.span>
      </motion.span>
      {name && <input type="hidden" name={name} value={current} />}
    </div>
  );
}
