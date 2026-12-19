import type { Metadata } from "next";
import { BoxOfficeWindow } from "@/components/foyer/BoxOfficeWindow";

export const metadata: Metadata = { title: "Your account" };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-6xl gap-x-16 px-4 sm:px-6 lg:grid-cols-[1fr_440px] lg:px-8">
      <BoxOfficeWindow className="hidden h-auto max-h-[min(680px,calc(100dvh-7rem))] w-full self-end lg:block" />
      <div className="flex min-w-0 items-center justify-center py-12">{children}</div>
    </div>
  );
}
