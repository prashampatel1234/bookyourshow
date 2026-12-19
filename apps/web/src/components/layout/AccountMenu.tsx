"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuthStore } from "@/stores/auth.store";

const ITEM = "flex min-h-11 w-full items-center px-4 text-left font-medium hover:bg-ticket";

export function AccountMenu() {
  const { user, logout } = useAuthStore();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onMouseDown(e: MouseEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!user) return null;
  const close = () => setOpen(false);

  return (
    <div className="relative" ref={root}>
      <button
        ref={trigger}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 items-center gap-2 rounded-card border-2 border-transparent px-1 font-semibold hover:border-ink sm:pr-3"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="font-display flex h-9 w-9 items-center justify-center rounded-full bg-ticket text-xl text-card-ink">
          {user.name.charAt(0).toUpperCase()}
        </span>
        <span className="hidden max-w-[110px] truncate sm:block">{user.name.split(" ")[0]}</span>
      </button>

      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-60 rounded-card border-2 border-card-ink bg-card py-1 text-card-ink">
          <p className="truncate border-b border-card-line px-4 pb-2 pt-1.5 text-[15px] text-card-soft">{user.email}</p>
          <Link role="menuitem" href="/profile" onClick={close} className={ITEM}>Profile</Link>
          <Link role="menuitem" href="/bookings" onClick={close} className={ITEM}>My tickets</Link>
          {user.role === "ADMIN" && (
            <Link role="menuitem" href="/admin" onClick={close} className={ITEM}>Admin panel</Link>
          )}
          <button
            role="menuitem"
            onClick={() => {
              logout();
              close();
            }}
            className={`${ITEM} border-t border-card-line`}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
