"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth.store";
import { TicketMark } from "@/components/layout/Logo";
import { Skeleton, buttonClass } from "@/components/ui";

export default function ProfilePage() {
  const router = useRouter();
  const { user, isAuthenticated, isHydrated } = useAuthStore();

  useEffect(() => {
    if (isHydrated && !isAuthenticated) {
      router.push("/auth/login");
    }
  }, [isHydrated, isAuthenticated, router]);

  const isAdmin = user?.role === "ADMIN";

  return (
    <div className="mx-auto min-h-[70vh] max-w-2xl px-4 pb-20 pt-8 sm:px-6">
      <h1 className="font-display text-6xl !font-black sm:text-7xl">Your card</h1>
      {!isHydrated || !user ? (
        <Skeleton className="mt-8 h-72" />
      ) : (
        <>
          <article className="mt-8 overflow-hidden rounded-[10px] bg-card text-card-ink" aria-label="Membership card">
            <div className="flex items-center justify-between bg-velvet px-5 py-3 text-white sm:px-7">
              <p className="font-display text-2xl">{isAdmin ? "BookYourShow staff" : "BookYourShow member"}</p>
              <TicketMark />
            </div>
            <div className="px-5 pb-6 pt-6 sm:px-7">
              <p className="lettering text-[clamp(2.5rem,9vw,4rem)] !font-black [overflow-wrap:anywhere]">{user.name}</p>
              <dl className="mt-5">
                <Line label="Email">{user.email}</Line>
                <Line label="Phone">{user.phone || "Not given"}</Line>
                <Line label="Account">{isAdmin ? "Administrator" : "Standard"}</Line>
                <Line label="Member number">{user.id.slice(0, 8)}</Line>
              </dl>
            </div>
          </article>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/bookings" className={buttonClass({ size: "lg" })}>My tickets</Link>
            {isAdmin && (
              <Link href="/admin" className={buttonClass({ variant: "secondary", size: "lg" })}>Admin panel</Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 border-t border-card-line py-2.5 sm:grid-cols-[150px_1fr]">
      <dt className="text-card-soft">{label}</dt>
      <dd className="font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
