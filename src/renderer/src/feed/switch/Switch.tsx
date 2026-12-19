"use client";

import { useEffect, useId, useRef, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { animate, motion, type AnimationPlaybackControls } from "motion/react";
import { duration, ease, spring, useReducedMotion } from "../lib/motion";
import { useControllableState } from "../lib/hooks";
import { cx } from "../lib/cx";
import "../lib/tokens.css";
import "./switch.css";

/*
 * An on/off switch with a little physics. The thumb leans toward its
 * destination while pressed (Space, Enter or a pointer held down), then
 * squashes as it lands on the far side and springs back into shape. Tiny
 * on/off marks sit in the track. With a label (and optional description) the
 * whole row is the hit target, which suits settings lists.
 *
 * Motion: the travel is spring.bouncy (the one moment of delight); the lean is
 * spring.snappy. The lean is a scaleX about the thumb's centre paired with an
 * x offset, so the leading edge stays pinned to the track and nothing animates
 * width. The landing squash is a one-shot keyframe on an inner face, so it
 * never fights the travel; a repeat stops the previous run. Reduced motion:
 * the thumb jumps, no lean, no squash; the track colour still fades.
 */

const SIZES = {
  sm: { width: 36, height: 20 },
  md: { width: 46, height: 26 },
  lg: { width: 56, height: 32 },
} as const;

const PAD = 3;
/** How much longer the thumb gets while pressed, as a share of its width. */
const LEAN = 0.3;

export interface SwitchOwnProps {
  /** On or off (controlled). */
  checked?: boolean;
  /** Initial state (uncontrolled). */
  defaultChecked?: boolean;
  /** Called with the new state when it flips. */
  onCheckedChange?: (checked: boolean) => void;
  /** Track size. Unknown values fall back to "md". */
  size?: keyof typeof SIZES;
  /** Visible label; makes the whole row clickable. */
  label?: ReactNode;
  /** Secondary text under the label. */
  description?: ReactNode;
  /** Put the label before ("start", settings row) or after ("end") the switch. */
  labelPosition?: "start" | "end";
  /** Form field name; submits `value` while on, nothing while off (like a checkbox). */
  name?: string;
  /** Value submitted with the form while on. */
  value?: string;
  /** Show the small on/off marks inside the track. */
  marks?: boolean;
}

/** Native button props (including `ref`) pass through to the `<button role="switch">`. */
export type SwitchProps = SwitchOwnProps &
  Omit<ComponentPropsWithRef<"button">, keyof SwitchOwnProps | "onChange" | "children" | "defaultValue" | "type" | "role">;

export function Switch({
  checked,
  defaultChecked = false,
  onCheckedChange,
  size: sizeProp = "md",
  label,
  description,
  labelPosition = "start",
  name,
  value = "on",
  marks = true,
  disabled,
  className,
  onClick,
  onKeyDown,
  onKeyUp,
  onPointerDown,
  onBlur,
  ...rest
}: SwitchProps) {
  const reduced = useReducedMotion();
  const [on, setOn] = useControllableState(checked, defaultChecked, onCheckedChange);
  const [pressed, setPressed] = useState(false);
  const labelId = useId();
  const descriptionId = useId();

  const size = sizeProp in SIZES ? sizeProp : "md";
  const { width, height } = SIZES[size];
  const thumb = height - PAD * 2;
  const leaning = pressed && !reduced && !disabled;
  const scaleX = leaning ? 1 + LEAN : 1;
  // Scaling about the centre grows both edges by half the stretch; shift by
  // that half so the edge at the thumb's current end stays put.
  const half = (thumb * (scaleX - 1)) / 2;
  const x = on ? width - PAD - thumb - half : PAD + half;

  const release = () => setPressed(false);

  // The landing squash: wider and flatter for a beat, then back into shape.
  const faceRef = useRef<HTMLSpanElement>(null);
  const squash = useRef<AnimationPlaybackControls | null>(null);
  const previous = useRef(on);
  useEffect(() => {
    if (previous.current === on) return;
    previous.current = on;
    if (reduced || !faceRef.current) return;
    squash.current?.stop();
    squash.current = animate(
      faceRef.current,
      { scaleX: [1, 1.16, 0.97, 1], scaleY: [1, 0.8, 1.04, 1] },
      { duration: duration.slow, times: [0, 0.38, 0.7, 1], ease: ease.out },
    );
  }, [on, reduced]);
  useEffect(() => () => squash.current?.stop(), []);

  const control = (
    <span className="fs-switch__track" data-on={on || undefined} style={{ width, height }} aria-hidden>
      {marks && (
        <>
          <span className="fs-switch__mark fs-switch__mark--on" style={{ left: PAD + thumb * 0.42 }} />
          <span className="fs-switch__mark fs-switch__mark--off" style={{ right: PAD + thumb * 0.36 }} />
        </>
      )}
      <motion.span
        className="fs-switch__thumb"
        initial={false}
        animate={{ x, scaleX }}
        transition={reduced ? { duration: 0 } : pressed ? spring.snappy : { ...spring.bouncy, scaleX: spring.snappy }}
        style={{ top: PAD, width: thumb, height: thumb }}
      >
        <span ref={faceRef} className="fs-switch__face" />
      </motion.span>
    </span>
  );

  return (
    <button
      {...rest}
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={label ? labelId : rest["aria-labelledby"]}
      aria-describedby={description ? descriptionId : rest["aria-describedby"]}
      disabled={disabled}
      data-on={on || undefined}
      className={cx(
        "fs-switch",
        `fs-switch--${size}`,
        label ? "fs-switch--row" : undefined,
        label && labelPosition === "end" ? "fs-switch--label-end" : undefined,
        className,
      )}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) setOn((v) => !v);
      }}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        if (e.button === 0) setPressed(true);
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (!e.repeat && (e.key === " " || e.key === "Enter")) setPressed(true);
      }}
      onKeyUp={(e) => {
        onKeyUp?.(e);
        release();
      }}
      onBlur={(e) => {
        onBlur?.(e);
        release();
      }}
    >
      {label && (
        <span className="fs-switch__text">
          <span id={labelId} className="fs-switch__label">
            {label}
          </span>
          {description && (
            <span id={descriptionId} className="fs-switch__description">
              {description}
            </span>
          )}
        </span>
      )}
      {control}
      {name && on && <input type="hidden" name={name} value={value} />}
    </button>
  );
}
