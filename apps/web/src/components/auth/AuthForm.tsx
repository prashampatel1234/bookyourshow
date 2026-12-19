import type { ReactNode } from "react";
import { API_BASE_URL } from "@/lib/constants";

/** The frame every account page shares: heading, one line of help, then the form. */
export function AuthPanel({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  return (
    <div className="w-full max-w-[440px]">
      <h1 className="font-display text-6xl !font-black">{title}</h1>
      {intro && <div className="mt-3 text-lg">{intro}</div>}
      {children && <div className="mt-7">{children}</div>}
    </div>
  );
}

export const TEXT_LINK = "font-semibold underline underline-offset-4 hover:decoration-2";

/** Leaves for Google's sign-in page. `onLeave` runs first, to remember where to return to. */
export function GoogleButton({ children, onLeave }: { children: ReactNode; onLeave?: () => void }) {
  return (
    <>
      <a
        href={`${API_BASE_URL}/auth/google`}
        onClick={onLeave}
        className="flex min-h-13 w-full items-center justify-center gap-3 rounded-card border-2 border-card-ink bg-white px-4 text-lg font-semibold text-card-ink hover:bg-ground-deep"
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
        </svg>
        {children}
      </a>
      <div className="my-5 flex items-center gap-4" aria-hidden="true">
        <div className="h-0.5 flex-1 bg-line" />
        or
        <div className="h-0.5 flex-1 bg-line" />
      </div>
    </>
  );
}
