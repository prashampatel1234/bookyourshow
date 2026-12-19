"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { Menu, Search, X } from "lucide-react";
import { useAuthStore } from "@/stores/auth.store";
import { CommandPalette, useCommandPaletteShortcut } from "@/components/CommandPalette";
import { AccountMenu } from "./AccountMenu";
import { Logo } from "./Logo";

const LINKS = [
  { href: "/", label: "What's on" },
  { href: "/movies", label: "All films" },
  { href: "/bookings", label: "My tickets" },
];

const ICON_BUTTON = "flex h-11 w-11 items-center justify-center rounded-card hover:bg-ground-deep";

export function Navbar() {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuthStore();
  // Remembers where the menu was opened, so following a link closes it
  const [menuOpenAt, setMenuOpenAt] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const menuOpen = menuOpenAt === pathname;

  const openPalette = useCallback(() => setPaletteOpen(true), []);
  useCommandPaletteShortcut(openPalette);

  // The admin panel has its own navigation
  if (pathname?.startsWith("/admin")) return null;

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname?.startsWith(href));

  return (
    <>
      <header className="no-print sticky top-0 z-50 border-b-2 border-ink bg-ground">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:gap-8 lg:px-8">
          <Logo className="shrink-0" />

          <nav className="hidden h-full items-center md:flex" aria-label="Main">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={isActive(l.href) ? "page" : undefined}
                className={`flex h-full items-center border-b-4 border-t-4 whitespace-nowrap border-t-transparent px-3 font-semibold transition-colors duration-150 ${
                  isActive(l.href) ? "border-b-action" : "border-b-transparent hover:border-b-line"
                }`}
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <button
            onClick={openPalette}
            className="ml-auto hidden h-11 w-full max-w-xs items-center gap-3 rounded-card border-2 border-ink px-3 text-left hover:bg-ground-deep lg:flex"
            aria-label="Search movies or ask the assistant"
          >
            <Search className="h-5 w-5 shrink-0" />
            <span className="flex-1 truncate">Find a film or ask</span>
            <kbd className="font-sans text-[13px] text-ink-soft">Ctrl K</kbd>
          </button>

          <div className="ml-auto flex items-center gap-1 sm:gap-2 lg:ml-0">
            <button onClick={openPalette} className={`${ICON_BUTTON} lg:hidden`} aria-label="Search movies or ask the assistant">
              <Search className="h-6 w-6" />
            </button>

            {isAuthenticated && user ? (
              <AccountMenu />
            ) : (
              <Link
                href="/auth/login"
                className="flex h-11 shrink-0 items-center rounded-card bg-action px-3.5 font-semibold text-action-ink hover:bg-action-hover"
              >
                Sign in
              </Link>
            )}

            <button
              onClick={() => setMenuOpenAt(menuOpen ? null : pathname)}
              className={`${ICON_BUTTON} md:hidden`}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav aria-label="Mobile" className="border-t-2 border-ink px-4 py-2 md:hidden">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setMenuOpenAt(null)}
                aria-current={isActive(l.href) ? "page" : undefined}
                className={`font-display block border-b border-line py-3 text-3xl last:border-0 ${isActive(l.href) ? "underline decoration-4 underline-offset-4" : ""}`}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  );
}
