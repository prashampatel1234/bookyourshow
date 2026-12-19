/** The foyer floor: a strip of terrazzo where a page meets the footer. */
export function Terrazzo({ className = "h-14" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`block w-full ${className}`}>
      <defs>
        <pattern id="terrazzo" width="180" height="120" patternUnits="userSpaceOnUse">
          <rect width="180" height="120" fill="#f3f6ef" />
          <g fill="#6a1023">
            <path d="m14 12 17-5 7 12-12 9-13-5zM102 70l15 3 2 14-16 4-8-11zM150 22l9 2-1 11-12-2z" />
          </g>
          <g fill="#4f9c78">
            <path d="m62 24 13 5-3 14-17 1-3-12zM20 82l19-4 5 13-13 10-14-7zM134 96l12-6 9 9-8 12-13-3z" />
          </g>
          <g fill="#ffd02e">
            <path d="m98 10 12 3 2 10-13 4-6-9zM60 92l10-2 4 10-11 6-7-7zM162 62l11 2 1 12-13 1-5-8z" />
          </g>
          <g fill="#2a0a12">
            <path d="m40 50 8 3-2 8-10-1zM128 46l10-4 5 9-9 6zM84 104l9-1 1 8-9 2zM8 52l6 2-2 7-7-2z" />
          </g>
          <g fill="#f0918f">
            <path d="m74 58 11 1 3 10-13 3-5-7zM168 102l8-4 4 8-8 6zM120 14l7-5 7 6-6 7zM4 106l8-2 4 8-9 4z" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#terrazzo)" />
    </svg>
  );
}
