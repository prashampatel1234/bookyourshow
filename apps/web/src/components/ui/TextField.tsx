"use client";

import { InputHTMLAttributes, forwardRef, useState } from "react";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  /** Adds a Show/Hide button to a password field. Pass `shown` + `onToggle` to share one switch. */
  reveal?: boolean;
  shown?: boolean;
  onToggle?: () => void;
}

/** Labelled input on white card, with its error message tied to it. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  ({ id, label, error, type = "text", reveal, shown, onToggle, className = "", ...props }, ref) => {
    const [ownShown, setOwnShown] = useState(false);
    const visible = shown ?? ownShown;

    return (
      <div>
        <label htmlFor={id} className="mb-1.5 block font-semibold">
          {label}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={id}
            type={type === "password" && visible ? "text" : type}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            className={`h-12 w-full rounded-card border-2 bg-white px-3.5 text-card-ink placeholder:text-card-soft/80 ${
              error ? "border-alert" : "border-card-ink/45 hover:border-card-ink"
            } ${reveal ? "pr-18" : ""} ${className}`}
            {...props}
          />
          {reveal && (
            <button
              type="button"
              onClick={onToggle ?? (() => setOwnShown((v) => !v))}
              aria-label={visible ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 px-4 text-[15px] font-semibold text-card-ink underline decoration-1 underline-offset-4"
            >
              {visible ? "Hide" : "Show"}
            </button>
          )}
        </div>
        {error && (
          <p id={`${id}-error`} className="mt-1.5 text-[15px] font-medium text-alert">
            {error}
          </p>
        )}
      </div>
    );
  },
);

TextField.displayName = "TextField";
