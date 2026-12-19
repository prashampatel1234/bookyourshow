"use client";

import { usePathname } from "next/navigation";

/**
 * Sets which room we are in. Everything is the lit foyer except the seat map,
 * where the same colour tokens switch to the dark auditorium.
 */
export function HouseLights({ children }: { children: React.ReactNode }) {
  const inAuditorium = usePathname()?.startsWith("/book/") ?? false;
  return (
    <div data-house={inAuditorium ? "down" : "up"} className="flex min-h-dvh flex-col bg-ground text-ink">
      {children}
      {inAuditorium && <div className="house-lights" aria-hidden="true" />}
    </div>
  );
}
