import { useCallback, useEffect, useRef } from "react";

const DISTANCE = 0.3; // fraction of the width that commits the swipe
const FLICK_SPEED = 0.5; // px/ms: a quick flick commits too
const FLICK_MIN = 40; // ...but not a twitch
const RELEASE_MS = 120; // trackpad: no wheel event for this long = fingers up
const EXIT_MS = 220;
const SNAP_BACK_MS = 300;

// Safari and Chrome on macOS say whether "natural scrolling" flipped the delta.
type MacWheelEvent = WheelEvent & {
  webkitDirectionInvertedFromDevice?: boolean;
};

// Swipe an element away, as a notification:
// - Trackpad (macOS): two fingers to the right. It sends no pointer events but
//   wheel events with a horizontal delta, and momentum events after the
//   fingers lift. A mouse wheel or a vertical scroll is left alone.
// - Touch screen: drag to either side, or flick.
// The element follows the fingers; past the threshold it slides out and calls
// `onDismiss`, before it springs back. Attach `ref`. The element needs
// `touch-action: pan-y` so the browser leaves the horizontal drag to us.
// `dismiss()` takes it away the same way without a gesture (a close button, a
// timer): a short slide to the right while it fades, so it never just vanishes;
// `ms` sets how long it takes.
export function useSwipeAwayDismiss<T extends HTMLElement>(
  onDismiss: () => void,
) {
  const ref = useRef<T>(null);
  const onDismissRef = useRef(onDismiss);
  const leaveRef = useRef<
    (direction: 1 | -1, distance?: number, ms?: number) => void
  >(() => onDismissRef.current());

  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let offset = 0; // + to the right, - to the left
    let gone = false;
    let release: ReturnType<typeof setTimeout> | undefined;
    let touch: {
      id: number;
      x: number;
      y: number;
      t: number;
      on: boolean;
    } | null = null;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");

    function follow() {
      el!.style.transition = "none";
      el!.style.transform = `translateX(${offset}px)`;
      el!.style.opacity = String(
        1 - Math.min(Math.abs(offset) / el!.offsetWidth, 1) * 0.6,
      );
    }

    function leave(
      direction: 1 | -1,
      distance = el!.offsetWidth + 24,
      ms = EXIT_MS,
    ) {
      if (gone) return;
      gone = true;
      clearTimeout(release);
      if (still.matches) {
        onDismissRef.current();
        return;
      }
      el!.style.transition = `transform ${ms}ms var(--ease-out), opacity ${ms}ms var(--ease-out)`;
      el!.style.transform = `translateX(${direction * distance}px)`;
      el!.style.opacity = "0";
      setTimeout(() => onDismissRef.current(), ms);
    }

    function springBack() {
      offset = 0;
      el!.style.transition = `transform ${SNAP_BACK_MS}ms var(--ease-out), opacity ${SNAP_BACK_MS}ms var(--ease-out)`;
      el!.style.transform = "";
      el!.style.opacity = "";
    }

    function onWheel(event: MacWheelEvent) {
      if (gone || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      // Horizontal: ours (it would otherwise be "back" in the browser).
      event.preventDefault();
      // The sign of deltaX follows the scroll setting: with natural scrolling
      // (the default) fingers moving right send a negative delta.
      const natural = event.webkitDirectionInvertedFromDevice !== false;
      offset = Math.max(0, offset + (natural ? -event.deltaX : event.deltaX));
      follow();
      clearTimeout(release);
      release = setTimeout(() => {
        if (offset > el!.offsetWidth * DISTANCE) leave(1);
        else springBack();
      }, RELEASE_MS);
    }

    function onPointerDown(event: PointerEvent) {
      if (gone || event.pointerType !== "touch") return;
      touch = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        t: event.timeStamp,
        on: false,
      };
    }

    function onPointerMove(event: PointerEvent) {
      if (!touch || event.pointerId !== touch.id) return;
      const dx = event.clientX - touch.x;
      if (!touch.on) {
        if (
          Math.abs(dx) < 8 ||
          Math.abs(dx) < Math.abs(event.clientY - touch.y)
        )
          return;
        touch.on = true;
        el!.setPointerCapture(event.pointerId);
      }
      offset = dx;
      follow();
    }

    function onPointerEnd(event: PointerEvent) {
      if (!touch || event.pointerId !== touch.id) return;
      const gesture = touch;
      touch = null;
      if (!gesture.on) return;
      const speed = Math.abs(offset) / Math.max(event.timeStamp - gesture.t, 1);
      const committed =
        event.type === "pointerup" &&
        (Math.abs(offset) > el!.offsetWidth * DISTANCE ||
          (speed > FLICK_SPEED && Math.abs(offset) > FLICK_MIN));
      if (committed) leave(offset > 0 ? 1 : -1);
      else springBack();
    }

    leaveRef.current = leave;
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerEnd);
    el.addEventListener("pointercancel", onPointerEnd);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerEnd);
      el.removeEventListener("pointercancel", onPointerEnd);
      clearTimeout(release);
    };
  }, []);

  const dismiss = useCallback((ms?: number) => leaveRef.current(1, 24, ms), []);
  return { ref, dismiss };
}
