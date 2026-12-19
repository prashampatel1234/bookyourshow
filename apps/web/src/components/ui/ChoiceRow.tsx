"use client";

interface ChoiceRowProps {
  /** Names the group for screen readers, and is shown before the choices unless `hideLabel`. */
  label: string;
  hideLabel?: boolean;
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}

/** One-of-many filter, set like the index line of a printed programme. */
export function ChoiceRow({ label, hideLabel, options, value, onChange }: ChoiceRowProps) {
  return (
    <div role="group" aria-label={label} className={`no-scrollbar -mx-4 flex items-center overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0 ${hideLabel ? "max-sm:px-1 sm:-ml-3" : ""}`}>
      {!hideLabel && <span className="mr-2 shrink-0 text-ink-soft">{label}</span>}
      {options.map((o, i) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={`font-display min-h-11 shrink-0 rounded-card px-3 text-[21px] !font-bold transition-colors duration-150 focus-visible:-outline-offset-2 ${
            value !== o.id
              ? "hover:bg-ground-deep"
              : i === 0 // the "anything" choice: marked, but nothing is being filtered
                ? "underline decoration-4 underline-offset-[7px]"
                : "bg-velvet text-white"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
