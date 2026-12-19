/** The ticket window: shown wherever you deal with the box office (sign-in, the assistant). */
export function BoxOfficeWindow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 420 520" className={className} aria-hidden="true">
      {/* Booth and its stepped crown */}
      <path d="M30 520V120h36V92h40V66h208v26h40v28h36v400z" fill="#6a1023" />
      <path d="M44 520V134h36v-28h40V80h180v26h40v28h36v386z" fill="none" stroke="#ffd02e" strokeWidth="3" />
      <text x="210" y="142" textAnchor="middle" fill="#fff" fontSize="46" fontWeight="800" letterSpacing="5" style={{ fontFamily: "var(--font-display)" }}>
        TICKETS
      </text>

      {/* Arched glass */}
      <path d="M92 392V258a118 94 0 0 1 236 0v134z" fill="#fff" />
      <path d="M102 382V259a108 85 0 0 1 216 0v123z" fill="#f7dfa0" />

      {/* Clerk */}
      <path d="M148 382c0-52 24-72 62-72s62 20 62 72z" fill="#2c6b58" />
      <path d="M196 310h28l-14 26z" fill="#fff" />
      <path d="M207 326h6l5 34-8 10-8-10z" fill="#6a1023" />
      <path d="M197 288h26v20a13 13 0 0 1-26 0z" fill="#a96a45" />
      <ellipse cx="210" cy="266" rx="28" ry="33" fill="#b97a52" />
      <path d="M181 262c-3-32 14-44 31-44 20 0 33 14 28 45-5-14-12-20-20-22-13 6-29 5-34 3-3 4-4 10-5 18z" fill="#2a0a12" />
      <path d="M199 282q11 8 22 0" fill="none" stroke="#2a0a12" strokeWidth="3" strokeLinecap="round" />
      <circle cx="200" cy="266" r="3" fill="#2a0a12" />
      <circle cx="221" cy="266" r="3" fill="#2a0a12" />

      {/* Glazing bars */}
      <path d="M132 382V188M288 382V188" stroke="#fff" strokeWidth="6" />

      {/* Counter, with a strip of tickets coming through */}
      <path d="M66 392h288v24H66z" fill="#fff" />
      <path d="M86 416h248v12H86z" fill="#500b1a" />
      <path d="M152 378h116v14H152z" fill="#2a0a12" />
      <g fill="#ffd02e" stroke="#2a0a12" strokeWidth="2">
        <path d="M162 386h96v38h-96z" />
        <path d="M162 424h96v38h-96z" />
        <path d="M162 462h96l4 34-96 9z" />
      </g>
      <g stroke="#2a0a12" strokeWidth="2" strokeDasharray="3 4">
        <path d="M164 424h92M164 462h92" />
      </g>
      <g fill="#2a0a12" fontSize="19" fontWeight="800" textAnchor="middle" style={{ fontFamily: "var(--font-display)" }}>
        <text x="210" y="411">ADMIT ONE</text>
        <text x="210" y="449">ADMIT ONE</text>
        <text x="214" y="489" transform="rotate(-5 214 489)">ADMIT ONE</text>
      </g>
    </svg>
  );
}
