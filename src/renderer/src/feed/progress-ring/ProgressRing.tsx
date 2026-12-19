"use client";

import { useEffect, type ComponentPropsWithRef, type CSSProperties, type ReactNode } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { cx } from "../lib/cx";
import { spring, useReducedMotion } from "../lib/motion";
import "../lib/tokens.css";
import "./progress-ring.css";

/*
 * A circular progress meter that fills on a spring and counts with it: the
 * number in the middle reads the ring's actual position, so the two never
 * disagree mid-animation. Round caps, a quiet track, and an optional label
 * or any content in the middle. Reports itself as a progressbar.
 *
 * Motion: one MotionValue drives the arc (strokeDashoffset) and the number,
 * so nothing re-renders per frame. A new value retargets the spring from
 * wherever it is, keeping its velocity, so rapid updates never queue. Under
 * reduced motion the ring and number jump straight to the value.
 *
 * Bad input is tolerated: values clamp to 0–100, and a non-finite value
 * shows an empty ring with "–" and drops aria-valuenow (indeterminate).
 */

export interface ProgressRingOwnProps {
  /** Progress, 0–100. Non-finite values render an empty ring with "–". */
  value: number;
  /** Diameter in px. */
  size?: number;
  /** Ring thickness in px. */
  thickness?: number;
  /** Ring colour. Defaults to --fs-progress-ring-color. */
  color?: string;
  /** Track colour. Defaults to --fs-progress-ring-track. */
  track?: string;
  /** Content in the middle. Defaults to the percentage; pass null for none. */
  children?: ReactNode;
  /** Small text under the percentage. */
  caption?: ReactNode;
  /** Accessible label, e.g. "Upload". */
  label?: string;
  className?: string;
  style?: CSSProperties;
}

export type ProgressRingProps = ProgressRingOwnProps & Omit<ComponentPropsWithRef<"div">, keyof ProgressRingOwnProps>;

const finite = (n: number, fallback: number) => (Number.isFinite(n) ? n : fallback);
const percent = (p: number) => Math.round(Math.min(100, Math.max(0, p)));

export function ProgressRing({
  value,
  size: sizeProp = 120,
  thickness: thicknessProp = 10,
  color = "var(--fs-progress-ring-color)",
  track = "var(--fs-progress-ring-track)",
  children,
  caption,
  label = "Progress",
  className,
  style,
  ...rest
}: ProgressRingProps) {
  const reduced = useReducedMotion();
  const known = Number.isFinite(value);
  const target = known ? Math.min(100, Math.max(0, value)) : 0;
  const size = Math.max(1, finite(sizeProp, 120));
  const thickness = Math.min(size / 2, Math.max(0, finite(thicknessProp, 10)));
  const progress = useMotionValue(0);
  const r = Math.max(0, (size - thickness) / 2);
  const circumference = 2 * Math.PI * r;
  const offset = useTransform(progress, (p) => circumference * (1 - Math.min(100, Math.max(0, p)) / 100));
  // The number and the ring's visibility follow the motion value directly
  // (no React render per frame). At 0 the round caps would leave a dot, so
  // the arc hides until it has length.
  const shown = useTransform(progress, percent);
  const ringOpacity = useTransform(progress, (p) => (percent(p) === 0 ? 0 : 1));

  useEffect(() => {
    // Physical spring: a retarget keeps the current velocity. A value that
    // should simply jump under reduced motion gets duration 0.
    const controls = animate(progress, target, reduced ? { duration: 0 } : spring.gentle);
    return () => controls.stop();
  }, [target, reduced, progress]);

  return (
    <div
      {...rest}
      className={cx("fs-progress-ring", className)}
      role="progressbar"
      aria-label={rest["aria-labelledby"] ? undefined : label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={known ? Math.round(target) : undefined}
      style={{ width: size, height: size, ...style }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="fs-progress-ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={thickness} />
        <motion.circle
          className="fs-progress-ring__bar"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          style={{ strokeDashoffset: offset, opacity: ringOpacity }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="fs-progress-ring__center" aria-hidden="true">
        {children === undefined ? (
          <>
            <span className="fs-progress-ring__value" style={{ fontSize: size * 0.22 }}>
              {known ? <motion.span>{shown}</motion.span> : <span>–</span>}
              {known && <span className="fs-progress-ring__unit">%</span>}
            </span>
            {caption && <span className="fs-progress-ring__caption">{caption}</span>}
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
