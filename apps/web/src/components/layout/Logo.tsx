import Link from "next/link";

/** A ticket off the roll, perforated down the middle. Also the favicon. */
export function TicketMark({ className = "h-8 w-11" }: { className?: string }) {
  return (
    <svg viewBox="0 0 44 32" className={className} aria-hidden="true">
      <path
        d="M2 2h40v9.5a4.5 4.5 0 0 0 0 9V30H2v-9.5a4.5 4.5 0 0 0 0-9z"
        fill="#ffd02e"
        stroke="#2a0a12"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M29 5v22" stroke="#2a0a12" strokeWidth="2" strokeDasharray="2 3" />
      {/* A seat, seen from the front */}
      <path d="M11.500 7h8a2 2 0 0 1 2 2v8h-12V9a2 2 0 0 1 2-2zM7 14.500h1.500V19h14v-4.500H24V25h-2.500v-2h-12v2H7z" fill="#6a1023" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`group flex min-h-11 items-center gap-2 sm:gap-2.5 ${className}`} aria-label="BookYourShow home">
      <TicketMark className="h-7 w-[38px] -rotate-6 sm:h-8 sm:w-11 transition-transform duration-200 group-hover:rotate-0" />
      <span className="font-display text-[23px] max-[359px]:hidden sm:text-[27px]">BookYourShow</span>
    </Link>
  );
}
