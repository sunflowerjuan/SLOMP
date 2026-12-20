import { useId } from "react";

// The SLOMP mark: a block of lots cut by a street that draws an S. Colors are
// the approved palette (tinta-700, tinta-100 and white); the same drawing is
// public/favicon.svg.
export function BrandMark() {
  const clipId = useId();
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1e3a57" />
      <clipPath id={clipId}>
        <rect x="5" y="5" width="22" height="22" rx="3.5" />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <rect x="5" y="5" width="22" height="22" fill="#fff" />
        <path
          d="M27 9H13a3.5 3.5 0 0 0 0 7H19a3.5 3.5 0 0 1 0 7H5V27H27Z"
          fill="#c3d2e0"
        />
        <path
          d="M27 9H13a3.5 3.5 0 0 0 0 7H19a3.5 3.5 0 0 1 0 7H5"
          fill="none"
          stroke="#1e3a57"
          strokeWidth="2.3"
        />
        <path d="M11 5V9M22 23V27" stroke="#1e3a57" strokeWidth="2.3" />
      </g>
    </svg>
  );
}
