import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTrackpadSwipeDismiss } from "../../hooks/useTrackpadSwipeDismiss";
import { CloseIcon } from "./CloseIcon";
import { Notice } from "./Notice";
import "./Banner.css";

interface BannerProps {
  // "solid": the dark blue of the old toast, white text, for a plain
  // confirmation.
  variant: "error" | "success" | "info" | "solid";
  message: string;
  // A link after the text, e.g. "Ver detalle".
  action?: { label: string; onClick: () => void };
  // Its time is up or it was closed: the owner stops showing it.
  onClose: () => void;
  // An error stays until it is closed; the rest go away by themselves.
  durationMs?: number;
}

// A notice that floats at the top right, so it never takes room from the
// screen or moves what is on it. Stays while the pointer rests on it, and a
// two-finger swipe to the right on a trackpad dismisses it.
export function Banner({
  variant,
  message,
  action,
  onClose,
  durationMs = 6000,
}: BannerProps) {
  const [hovered, setHovered] = useState(false);
  const swipeRef = useTrackpadSwipeDismiss<HTMLDivElement>(onClose);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (variant === "error" || hovered) return;
    const timer = setTimeout(() => onCloseRef.current(), durationMs);
    return () => clearTimeout(timer);
  }, [variant, hovered, durationMs, message]);

  return createPortal(
    <div
      ref={swipeRef}
      className="ui-banner"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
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
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </Notice>
    </div>,
    document.body,
  );
}
