import { useEffect, useRef } from "react";

const DISTANCE = 0.3; // fraction of the width that commits the swipe
const RELEASE_MS = 120; // no wheel event for this long: the fingers lifted
const EXIT_MS = 220;
const SNAP_BACK_MS = 300;

// Safari and Chrome on macOS say whether "natural scrolling" flipped the delta.
type MacWheelEvent = WheelEvent & {
  webkitDirectionInvertedFromDevice?: boolean;
};

// Swipe to the right with two fingers on a trackpad to dismiss, as macOS does
// with its notifications. A trackpad doesn't send pointer events: it sends
// wheel events with a horizontal delta, and momentum events after the fingers
// lift. The element follows the fingers; past the threshold it slides out and
// calls `onDismiss`, before it springs back. A mouse wheel or a vertical scroll
// is left alone. Attach `ref` to the element.
export function useTrackpadSwipeDismiss<T extends HTMLElement>(
  onDismiss: () => void,
) {
  const ref = useRef<T>(null);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let offset = 0;
    let gone = false;
    let release: ReturnType<typeof setTimeout> | undefined;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");

    function follow() {
      const width = el!.offsetWidth;
      el!.style.transition = "none";
      el!.style.transform = `translateX(${offset}px)`;
      el!.style.opacity = String(1 - Math.min(offset / width, 1) * 0.6);
    }

    function leave() {
      gone = true;
      clearTimeout(release);
      if (still.matches) {
        onDismissRef.current();
        return;
      }
      el!.style.transition = `transform ${EXIT_MS}ms var(--ease-out), opacity ${EXIT_MS}ms var(--ease-out)`;
      el!.style.transform = `translateX(${el!.offsetWidth + 24}px)`;
      el!.style.opacity = "0";
      setTimeout(() => onDismissRef.current(), EXIT_MS);
    }

    function settle() {
      if (offset > el!.offsetWidth * DISTANCE) {
        leave();
        return;
      }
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
      release = setTimeout(settle, RELEASE_MS);
    }

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      clearTimeout(release);
    };
  }, []);

  return ref;
}
