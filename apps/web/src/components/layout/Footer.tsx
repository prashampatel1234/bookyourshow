"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { API_BASE_URL } from "@/lib/constants";
import { Terrazzo } from "@/components/foyer/Terrazzo";
import { Logo } from "./Logo";

const GITHUB_REPO = "https://github.com/DevGami/bookyourshow";
const GITHUB_PROFILE = "https://github.com/DevGami";
// Points at whichever API this build talks to
const API_HEALTH_URL = `${API_BASE_URL.replace(/\/$/, "")}/health`;

// What actually runs this site (one line per service in the architecture)
const STACK = [
  ["Web", "Next.js, React and Tailwind CSS"],
  ["API", "Express, TypeScript and Prisma"],
  ["Data", "PostgreSQL, MongoDB and Redis"],
  ["Email", "Kafka and a Spring Boot mailer"],
  ["Assistant", "Groq, FAISS and BM25"],
  ["Payments", "Razorpay in test mode"],
] as const;

export function Footer() {
  const pathname = usePathname();
  // Admin has its own frame, and nobody reads the small print in the auditorium
  if (pathname?.startsWith("/admin") || pathname?.startsWith("/book/")) return null;

  return (
    <footer className="no-print">
      <div className="h-3 bg-velvet" />
      <Terrazzo />
      <div className="bg-velvet text-white [--focus:#ffd02e]">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.3fr_0.8fr_1.2fr] lg:px-8">
          <div>
            <Logo />
            <p className="mt-4 max-w-sm">
              A cinema booking system built as a portfolio project by{" "}
              <a href={GITHUB_PROFILE} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
                DevGami
              </a>
              . Payments run in Razorpay&apos;s test mode, so no real money moves.
            </p>
          </div>

          <nav aria-label="Footer">
            <ul>
              <FooterLink href="/">What&apos;s on</FooterLink>
              <FooterLink href="/movies">All films</FooterLink>
              <FooterLink href="/bookings">My tickets</FooterLink>
              <FooterLink href={GITHUB_REPO} external>Source code</FooterLink>
              <FooterLink href={API_HEALTH_URL} external>API health</FooterLink>
            </ul>
          </nav>

          <dl className="text-[15px]">
            {STACK.map(([name, parts]) => (
              <div key={name} className="grid grid-cols-[88px_1fr] gap-3 border-b border-white/25 py-2 last:border-0">
                <dt className="font-semibold">{name}</dt>
                <dd>{parts}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </footer>
  );
}

function FooterLink({ href, children, external }: { href: string; children: React.ReactNode; external?: boolean }) {
  const cls = "font-display inline-flex min-h-11 items-center text-2xl underline-offset-4 hover:underline";
  return (
    <li>
      {external ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{children}</a>
      ) : (
        <Link href={href} className={cls}>{children}</Link>
      )}
    </li>
  );
}
