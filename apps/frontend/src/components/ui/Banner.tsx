import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSwipeAwayDismiss } from "../../hooks/useSwipeAwayDismiss";
import { CloseIcon } from "./CloseIcon";
import { Notice } from "./Notice";
import "./Banner.css";

// A banner that leaves by itself fades out slowly; one that is closed or swiped
// leaves briskly, as the person has already decided.
const AUTO_EXIT_MS = 450;

interface BannerProps {
  // "solid": the dark blue of the old toast, white text, for a plain
  // confirmation.
  variant: "error" | "success" | "info" | "solid";
  message: string;
  // A link after the text, e.g. "Ver detalle".
  action?: { label: string; onClick: () => void };
  // Its time is up or it was closed: the owner stops showing it. Called after
  // the banner has slid away.
  onClose: () => void;
  // An error stays until it is closed; the rest go away by themselves.
  durationMs?: number;
}

// A notice that floats at the top right, so it never takes room from the
// screen or moves what is on it. Stays while the pointer rests on it or a
// finger is down, and a swipe away dismisses it: two fingers to the right on a
// trackpad, a drag to either side on a touch screen.
export function Banner({
  variant,
  message,
  action,
  onClose,
  durationMs = 6000,
}: BannerProps) {
  const [hovered, setHovered] = useState(false);
  const { ref: swipeRef, dismiss } =
    useSwipeAwayDismiss<HTMLDivElement>(onClose);

  useEffect(() => {
    if (variant === "error" || hovered) return;
    const timer = setTimeout(() => dismiss(AUTO_EXIT_MS), durationMs);
    return () => clearTimeout(timer);
  }, [variant, hovered, durationMs, message, dismiss]);

  return createPortal(
    <div
      ref={swipeRef}
      className="ui-banner"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onPointerDown={(event) => {
        if (event.pointerType === "touch") setHovered(true);
      }}
      onPointerUp={(event) => {
        if (event.pointerType === "touch") setHovered(false);
      }}
      onPointerCancel={(event) => {
        if (event.pointerType === "touch") setHovered(false);
      }}
    >
      <Notice
        variant={variant === "solid" ? "info" : variant}
        className={
          variant === "solid"
            ? "ui-banner__notice ui-banner__notice--solid"
            : "ui-banner__notice"
        }
      >
        <span className="ui-banner__text">
          {message}
          {action && (
            <>
              {" "}
              <button
                type="button"
                className="ui-banner__link"
                onClick={action.onClick}
              >
                {action.label}
              </button>
            </>
          )}
        </span>
        <button
          type="button"
          className="ui-banner__close"
          aria-label="Cerrar aviso"
          onClick={() => dismiss()}
        >
          <CloseIcon />
        </button>
      </Notice>
    </div>,
    document.body,
  );
}
