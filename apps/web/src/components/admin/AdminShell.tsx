"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth.store";
import { Logo } from "@/components/layout/Logo";

const NAV_ITEMS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/movies", label: "Movies" },
  { href: "/admin/theaters", label: "Theaters" },
  { href: "/admin/showtimes", label: "Showtimes" },
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/users", label: "Users" },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isHydrated, logout } = useAuthStore();

  useEffect(() => {
    if (isHydrated && (!isAuthenticated || user?.role !== "ADMIN")) {
      router.push("/");
    }
  }, [isHydrated, isAuthenticated, user, router]);

  if (!isHydrated || !user || user.role !== "ADMIN") {
    return <p role="status" className="px-6 py-10">Checking your access…</p>;
  }

  return (
    <div className="min-h-dvh md:flex">
      <aside className="flex shrink-0 flex-col bg-velvet text-white [--focus:#ffd02e] md:sticky md:top-0 md:h-dvh md:w-60">
        <div className="flex items-center justify-between px-4 py-3 md:block md:px-5 md:py-5">
          <Logo />
          <p className="font-semibold md:mt-1">Admin</p>
        </div>

        <nav aria-label="Admin" className="no-scrollbar flex overflow-x-auto px-2 md:block md:flex-1 md:overflow-y-auto md:px-0">
          {NAV_ITEMS.map(({ href, label }) => {
            const isActive = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={`font-display flex min-h-12 shrink-0 items-center px-3 text-2xl focus-visible:-outline-offset-3 md:px-5 ${
                  isActive ? "bg-ticket text-card-ink" : "hover:bg-velvet-deep"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center justify-between gap-4 bg-velvet-deep px-4 py-2 md:block md:px-5 md:py-4">
          <div className="min-w-0">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="truncate text-sm">{user.email}</p>
          </div>
          <button
            onClick={() => logout().then(() => router.push("/"))}
            className="min-h-11 shrink-0 font-semibold underline underline-offset-4"
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-7xl px-4 pb-28 pt-6 sm:px-6 md:pt-8">{children}</div>
      </div>
    </div>
  );
}
