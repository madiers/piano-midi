import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * Small behaviour helpers shared by components: fresh callbacks inside
 * long-lived effects, controlled-or-uncontrolled state, and the focus and
 * Escape rules every overlay needs.
 * All of it is SSR-safe: nothing touches the DOM until an effect runs.
 */

/** useLayoutEffect in the browser, useEffect on the server (no SSR warning). */
export const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * A ref that always holds the latest value. Read callback and object props
 * through it inside effects and listeners, so an inline `onChange={() => …}`
 * neither goes stale nor re-runs the effect on every parent render.
 */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useIsoLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * State that works controlled and uncontrolled, the house pattern for
 * `value` / `defaultValue` / `onValueChange` (and `open`, `checked`…).
 * `value !== undefined` means controlled. The callback runs only when the
 * value really changes. T must not be a function.
 *
 *   const [value, setValue] = useControllableState(props.value, props.defaultValue ?? "", props.onValueChange);
 */
export function useControllableState<T>(
  value: T | undefined,
  defaultValue: T,
  onChange?: (value: T) => void,
): [T, (next: T | ((previous: T) => T)) => void] {
  const [internal, setInternal] = useState(defaultValue);
  const controlled = value !== undefined;
  const current = controlled ? value : internal;
  const latest = useLatest({ current, controlled, onChange });
  const set = useCallback(
    (next: T | ((previous: T) => T)) => {
      const { current: previous, controlled: isControlled, onChange: notify } = latest.current;
      const resolved = typeof next === "function" ? (next as (previous: T) => T)(previous) : next;
      if (Object.is(resolved, previous)) return;
      if (!isControlled) setInternal(resolved);
      notify?.(resolved);
    },
    [latest],
  );
  return [current, set];
}

const FOCUSABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/** The elements inside `root` that Tab can reach, in document order. */
export function focusableIn(root: Element | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.tabIndex >= 0 && !el.closest("[inert]") && !el.closest('[aria-hidden="true"]') && el.getClientRects().length > 0,
  );
}

/** Moves focus without scrolling, if the element is still in the document. */
export function focusSafely(el: HTMLElement | null | undefined) {
  if (el && el.isConnected) el.focus({ preventScroll: true });
}

/**
 * For a panel portalled to the end of <body>: Tab past its last item goes to
 * whatever follows the trigger on the page, Shift+Tab before its first item
 * goes back to the trigger, as if the panel sat right after the trigger.
 * Call from the panel's keydown; returns true when it moved focus (the caller
 * usually closes the panel then).
 */
export function bridgeTab(
  e: { key: string; shiftKey: boolean; preventDefault(): void },
  panel: HTMLElement | null,
  trigger: HTMLElement | null,
): boolean {
  if (e.key !== "Tab" || !panel || !trigger) return false;
  const items = focusableIn(panel);
  const at = document.activeElement;
  if (e.shiftKey) {
    if (items.length && at !== items[0] && at !== panel) return false;
    e.preventDefault();
    focusSafely(isFocusable(trigger) ? trigger : (focusableIn(trigger)[0] ?? trigger));
    return true;
  }
  if (items.length && at !== items[items.length - 1] && at !== panel) return false;
  e.preventDefault();
  const next = focusableIn(document.body).find(
    (el) => !panel.contains(el) && !trigger.contains(el) && trigger.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
  focusSafely(next ?? trigger);
  return true;
}

const isFocusable = (el: HTMLElement) => el.matches(FOCUSABLE);

/*
 * Overlay layers. Every open overlay that uses useLayer joins one stack, and
 * only the top one answers Escape and keeps Tab inside itself, so stacked
 * sheets and a menu inside a dialog close one at a time.
 */
const layers: symbol[] = [];
const isTop = (id: symbol) => layers[layers.length - 1] === id;

export interface LayerOptions {
  /** Called when Escape is pressed while this is the top layer. */
  onEscape?: () => void;
  /** Keep Tab and Shift+Tab inside the layer (modal surfaces). Default false. */
  trapFocus?: boolean;
  /** Move focus into the layer when it opens, unless focus is already inside. Default true. */
  autoFocus?: boolean;
  /** Put focus back where it was when the layer closes. Default true. */
  restoreFocus?: boolean;
  /** An element to focus first instead of the first focusable item. */
  initialFocus?: RefObject<HTMLElement | null>;
}

/**
 * Focus and Escape handling for a popover, menu, sheet or dialog while
 * `active`. Pass the layer's container; it needs tabIndex={-1} if it may have
 * nothing focusable inside.
 */
export function useLayer(ref: RefObject<HTMLElement | null>, active: boolean, options: LayerOptions = {}) {
  const opts = useLatest(options);
  useEffect(() => {
    if (!active) return;
    const id = Symbol("layer");
    layers.push(id);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const { autoFocus = true } = opts.current;

    // Focus after paint, so portalled and animating content is in place.
    let raf = 0;
    if (autoFocus) {
      raf = requestAnimationFrame(() => {
        const root = ref.current;
        if (!root || root.contains(document.activeElement)) return;
        focusSafely(opts.current.initialFocus?.current ?? focusableIn(root)[0] ?? root);
      });
    }

    const onKey = (e: KeyboardEvent) => {
      if (!isTop(id) || e.defaultPrevented) return;
      const root = ref.current;
      if (e.key === "Escape" && opts.current.onEscape) {
        e.preventDefault();
        e.stopPropagation();
        opts.current.onEscape();
        return;
      }
      if (e.key !== "Tab" || !opts.current.trapFocus || !root) return;
      const items = focusableIn(root);
      const at = document.activeElement;
      if (!items.length) {
        e.preventDefault();
        focusSafely(root);
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      // From the container itself, Shift+Tab would leave it: wrap to the last item.
      if (e.shiftKey ? at === first || at === root || !root.contains(at) : at === last || !root.contains(at)) {
        e.preventDefault();
        focusSafely(e.shiftKey ? last : first);
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      const i = layers.indexOf(id);
      if (i >= 0) layers.splice(i, 1);
      if (opts.current.restoreFocus === false) return;
      // Only pull focus back if it was inside the layer (or lost to <body>),
      // never away from something the user moved to on purpose.
      const at = document.activeElement;
      const root = ref.current;
      if (!at || at === document.body || (root && root.contains(at))) focusSafely(previous);
    };
  }, [active, ref, opts]);
}

/**
 * True while a modal surface that isn't ours is open (a native <dialog>, or
 * any aria-modal dialog not inside `own`). Page-wide shortcuts such as Escape
 * should stand down then.
 */
export function anotherModalIsOpen(own?: Element | null): boolean {
  if (typeof document === "undefined") return false;
  return Array.from(document.querySelectorAll('dialog[open], [aria-modal="true"]')).some((el) => !own || !own.contains(el));
}
