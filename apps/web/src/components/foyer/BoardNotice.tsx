import type { ReactNode } from "react";

interface BoardNoticeProps {
  /** Set in push-in letters, one line each. Every `*x` pair drops letter x to the ledge. */
  lines: string[];
  /** The same message in plain words, read as the page heading. */
  title: string;
  children?: ReactNode;
  as?: "h1" | "h2";
}

// How each fallen letter came to rest along the bottom of the board
const REST = [
  { left: "12%", rotate: 78 },
  { left: "34%", rotate: -24 },
  { left: "57%", rotate: 112 },
  { left: "79%", rotate: -67 },
];

/** Empty states, errors and the 404: a letter board that has lost some letters. */
export function BoardNotice({ lines, title, children, as: Heading = "h1" }: BoardNoticeProps) {
  const fallen: string[] = [];
  const rows = lines.map((line) =>
    Array.from(line.matchAll(/(\*?)(.)/g), ([, dropped, letter]) => {
      if (dropped) fallen.push(letter!);
      return { letter: letter!, dropped: !!dropped };
    }),
  );

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col items-center px-4 py-12 text-center sm:py-16">
      <Heading className="sr-only">{title}</Heading>
      <div aria-hidden="true" className="letterboard relative w-full overflow-hidden px-4 pb-20 pt-10 sm:pt-12">
        {rows.map((row, i) => (
          <p key={i} className="lettering text-[clamp(2.5rem,11vw,5.5rem)] tracking-[0.04em]">
            {row.map(({ letter, dropped }, j) => (
              <span key={j} className={dropped ? "invisible" : undefined}>
                {letter === " " ? " " : letter}
              </span>
            ))}
          </p>
        ))}
        {fallen.slice(0, REST.length).map((letter, i) => (
          <span
            key={i}
            className="lettering absolute bottom-1 text-[clamp(2.5rem,9vw,4.5rem)]"
            style={{ left: REST[i]!.left, transform: `rotate(${REST[i]!.rotate}deg)` }}
          >
            {letter}
          </span>
        ))}
      </div>
      {children && <div className="mt-8 flex flex-col items-center gap-5 text-lg">{children}</div>}
    </section>
  );
}
