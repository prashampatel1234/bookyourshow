import { ButtonHTMLAttributes, forwardRef } from "react";

const variants = {
  primary: "bg-action text-action-ink hover:bg-action-hover",
  secondary: "border-2 border-current text-ink hover:bg-ink hover:text-ground",
  danger: "bg-alert text-white hover:bg-[#8f190c]",
} as const;

const sizes = {
  md: "min-h-11 px-4 text-base",
  lg: "min-h-13 px-6 text-lg",
} as const;

type Look = { variant?: keyof typeof variants; size?: keyof typeof sizes };

/** The button look, for links that act as the page's main action. */
export function buttonClass({ variant = "primary", size = "md" }: Look = {}): string {
  return `inline-flex items-center justify-center gap-2 rounded-card font-semibold transition-colors duration-150 ${variants[variant]} ${sizes[size]}`;
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, Look {
  isLoading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant, size, isLoading, className = "", children, disabled, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={`${buttonClass({ variant, size })} disabled:cursor-not-allowed disabled:opacity-55 ${className}`}
      {...props}
    >
      {isLoading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
      {children}
    </button>
  ),
);

Button.displayName = "Button";
