import { useEffect, useState, useSyncExternalStore } from "react";
import type { Transition } from "motion/react";

/**
 * Shared motion vocabulary. Springs settle quickly with no decorative bounce
 * unless a component asks for `bouncy` on purpose.
 *
 * Every preset is physical (stiffness, damping, mass), not duration/bounce:
 * physical springs keep the current velocity when they are interrupted, on
 * every Motion version, so a retarget mid-flight never starts from rest. The
 * same numbers drive FSMotion.swift and the --fs-spring-* CSS tokens.
 *
 * | preset  | damping ratio | visual duration | settles (CSS) |
 * |---------|---------------|-----------------|---------------|
 * | snappy  | 1.03          | 0.21 s          | 450 ms        |
 * | soft    | 0.97          | 0.29 s          | 500 ms        |
 * | layout  | 0.98          | 0.26 s          | 500 ms        |
 * | gentle  | 0.99          | 0.37 s          | 700 ms        |
 * | bouncy  | 0.54          | 0.23 s          | 500 ms        |
 * | release | 1.00          | 0.26 s          | 500 ms        |
 */
export const spring = {
  /** Small things that follow the pointer: tooltips, indicators, pills. */
  snappy: { type: "spring", stiffness: 520, damping: 42, mass: 0.8 } as Transition,
  /** Panels, sheets, menus. */
  soft: { type: "spring", stiffness: 300, damping: 32, mass: 0.9 } as Transition,
  /** Layout changes (size and position). */
  layout: { type: "spring", stiffness: 420, damping: 40 } as Transition,
  /** Slow, large surfaces. */
  gentle: { type: "spring", stiffness: 200, damping: 28 } as Transition,
  /** A deliberate overshoot, for moments of delight only. Never on staggered groups. */
  bouncy: { type: "spring", stiffness: 460, damping: 22, mass: 0.9 } as Transition,
  /**
   * Critically damped: what a drag or swipe hands over to when the finger
   * lifts. Use it through releaseSpring(velocity) so the flick's speed carries on.
   */
  release: { type: "spring", stiffness: 400, damping: 40 } as Transition,
};

/** Cubic-bezier curves, matching the --fs-ease-* tokens. */
export const ease = {
  out: [0.23, 1, 0.32, 1] as const,
  inOut: [0.77, 0, 0.175, 1] as const,
  drawer: [0.32, 0.72, 0, 1] as const,
};

/** Durations in seconds, matching the --fs-dur-* tokens. */
export const duration = {
  instant: 0.09,
  quick: 0.16,
  base: 0.24,
  slow: 0.42,
};

export const easeCss = {
  out: "cubic-bezier(0.23, 1, 0.32, 1)",
  inOut: "cubic-bezier(0.77, 0, 0.175, 1)",
  drawer: "cubic-bezier(0.32, 0.72, 0, 1)",
};

/*
 * Choreography. When several things move together, start times are spread
 * out (stagger) but the whole run has a budget, so a long list doesn't take
 * longer to arrive than a short one. Exits are shorter than entrances, and
 * content inside a surface follows the surface by a beat.
 */

/** Three decimals: whole milliseconds for times, so delays read cleanly in devtools. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Base gap between two items' start times, in seconds (--fs-stagger-item/-word/-letter). */
export const staggerGap = {
  /** Cards, rows, menu items, pills. */
  item: 0.04,
  /** Words in a headline. */
  word: 0.03,
  /** Letters. */
  letter: 0.018,
};

/** The most time a whole stagger may take, first start to last start, in seconds (--fs-stagger-max/-max-text). */
export const staggerBudget = {
  /** Lists, menus, grids: anything the user is waiting to use. */
  ui: 0.15,
  /** Headlines and hero text, which are read as they arrive. */
  text: 0.3,
};

/**
 * The gap between start times for `count` items: `gap`, squeezed so the run
 * from the first start to the last fits in `budget`. Pass it to Motion's
 * `stagger()`, e.g. `delayChildren: stagger(staggerInterval(items.length))`.
 */
export function staggerInterval(count: number, gap: number = staggerGap.item, budget: number = staggerBudget.ui): number {
  if (count < 2) return 0;
  return round3(Math.min(gap, budget / (count - 1)));
}

export interface StaggerOptions {
  /** Base gap between starts (seconds). Default staggerGap.item. */
  gap?: number;
  /** Total budget, first start to last start (seconds). Default staggerBudget.ui. */
  budget?: number;
  /** Which item starts first. "last" suits exits (reverse order). Default "first". */
  from?: "first" | "last" | "center" | number;
  /** Added to every delay, e.g. contentDelay when the container moves first. */
  startDelay?: number;
  /** Under reduced motion everything starts together (startDelay still applies). */
  reduced?: boolean;
}

/**
 * The start delay, in seconds, of item `index` out of `count`, capped by the
 * budget. For per-child `delay` when Motion's `stagger()` doesn't fit (CSS
 * transition-delay, WAAPI, items that aren't variant children).
 */
export function staggerDelay(index: number, count: number, options: StaggerOptions = {}): number {
  const { gap = staggerGap.item, budget = staggerBudget.ui, from = "first", startDelay = 0, reduced = false } = options;
  if (reduced || count < 2) return startDelay;
  const origin = from === "first" ? 0 : from === "last" ? count - 1 : from === "center" ? (count - 1) / 2 : from;
  return round3(startDelay + Math.abs(index - origin) * staggerInterval(count, gap, budget));
}

/** Exits take this share of the entrance's time: the user already knows what is leaving. */
export const exitRatio = 0.7;

/** Content inside a surface (a sheet's rows, a dialog's body) starts this long after the surface, in seconds. */
export const contentDelay = 0.1;

/**
 * A short ease-out tween for something leaving, sized from how long it took
 * to arrive. Tweens, not springs: an exit has nowhere to overshoot to and
 * nothing to retarget.
 */
export function exitTween(enter: number = duration.base): Transition {
  return { duration: round3(enter * exitRatio), ease: ease.out };
}

/**
 * What a moving transition becomes under reduced motion: the movement is
 * gone (render the target position), but opacity still eases, so things
 * don't pop. `transition={reduced ? reducedFade : spring.soft}`. Mirrors
 * --fs-dur-fade and FSMotion.reduced.
 */
export const reducedFade: Transition = { duration: duration.quick, ease: ease.out };

/**
 * A physical spring that starts at the velocity a gesture left off with (px/s
 * from PanInfo.velocity, or a MotionValue's getVelocity()). Tweens ignore
 * velocity, and duration/bounce springs ignore it before Motion 14.12, so a
 * flick always lands on one of these.
 *
 *   onDragEnd={(_, info) => animate(x, target, releaseSpring(info.velocity.x))}
 */
export function releaseSpring(velocity: number, preset: Transition = spring.release): Transition {
  return { ...preset, type: "spring", velocity: Number.isFinite(velocity) ? velocity : 0 };
}

export interface SpringMetrics {
  /** Damping ratio ζ: 1 is critically damped, below 1 overshoots. */
  dampingRatio: number;
  /** The `bounce` with the same damping, mapped as SwiftUI and Motion do: 1 − ζ, or 1/ζ − 1 when overdamped (negative). */
  bounce: number;
  /** Motion's `visualDuration`, in seconds. SwiftUI's `.spring(duration:)` is this × 1.2. */
  visualDuration: number;
}

/**
 * Describes a physical spring in duration/bounce terms, for docs, for matching
 * a design tool's "duration + bounce" spring, or for SwiftUI parity. Prefer
 * the physical presets in components; see the note on `spring`.
 */
export function springMetrics(transition: Transition): SpringMetrics {
  const { stiffness = 100, damping = 10, mass = 1 } = transition as { stiffness?: number; damping?: number; mass?: number };
  const m = typeof mass === "number" ? mass : 1;
  const omega = Math.sqrt(stiffness / m);
  const dampingRatio = damping / (2 * Math.sqrt(stiffness * m));
  const bounce = dampingRatio <= 1 ? 1 - dampingRatio : 1 / dampingRatio - 1;
  return { dampingRatio: round3(dampingRatio), bounce: round3(bounce), visualDuration: round3((2 * Math.PI) / (1.2 * omega)) };
}

/**
 * Turns a per-frame smoothing factor tuned at 60 Hz into one for a frame that
 * took `dtMs`, so a follower moves at the same speed on a 120 Hz screen:
 * `pos += (target - pos) * lerpFactor(0.2, dt)`.
 */
export function lerpFactor(perFrame: number, dtMs: number): number {
  return 1 - Math.pow(1 - perFrame, Math.min(dtMs, 100) / (1000 / 60));
}

/* Reduced motion */

const QUERY = "(prefers-reduced-motion: reduce)";
let mediaQuery: MediaQueryList | null = null;
const media = () => (mediaQuery ??= typeof window.matchMedia === "function" ? window.matchMedia(QUERY) : null);

/** True when the user asked the OS for less motion. Safe to call during SSR. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.dataset.motion === "reduce") return true;
  if (document.documentElement.dataset.motion === "full") return false;
  return media()?.matches ?? false;
}

// One media-query listener and one observer of <html data-motion> for the
// whole page, however many components ask.
const listeners = new Set<() => void>();
let unwatch: (() => void) | null = null;

function subscribeReducedMotion(onChange: () => void): () => void {
  listeners.add(onChange);
  if (!unwatch) {
    const notify = () => listeners.forEach((listener) => listener());
    const mq = media();
    mq?.addEventListener("change", notify);
    const mo = new MutationObserver(notify);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    unwatch = () => {
      mq?.removeEventListener("change", notify);
      mo.disconnect();
    };
  }
  return () => {
    listeners.delete(onChange);
    if (!listeners.size && unwatch) {
      unwatch();
      unwatch = null;
    }
  };
}

const serverSnapshot = () => false;

/**
 * Live version of prefersReducedMotion(): follows the OS setting and <html data-motion>.
 * Correct on a component's very first client render (a toast or sheet that
 * mounts later never plays its full entrance by mistake). While hydrating
 * server HTML it starts false, like the server, then updates.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, serverSnapshot);
}

/** True after the first client render; use before touching document/window in render. */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
