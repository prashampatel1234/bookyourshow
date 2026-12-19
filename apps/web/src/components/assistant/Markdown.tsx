import Link from "next/link";

/** The small part of Markdown the assistant answers in. */
export function Markdown({ text }: { text: string }) {
  // Split into blocks by double newlines
  const blocks = text.split(/\n\n+/);

  return (
    <div className="space-y-2.5">
      {blocks.map((block, bi) => {
        const lines = block.split("\n");

        // Heading detection
        if (lines[0]?.startsWith("### ")) {
          return (
            <h4 key={bi} className="font-semibold">
              {parseInline(lines[0].slice(4))}
            </h4>
          );
        }
        if (lines[0]?.startsWith("## ")) {
          return (
            <h3 key={bi} className="font-display text-xl">
              {parseInline(lines[0].slice(3))}
            </h3>
          );
        }
        if (lines[0]?.startsWith("# ")) {
          return (
            <h2 key={bi} className="font-display text-2xl">
              {parseInline(lines[0].slice(2))}
            </h2>
          );
        }

        // Code block
        if (block.startsWith("```")) {
          const code = block.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
          return (
            <pre key={bi} className="overflow-x-auto whitespace-pre-wrap border border-card-line p-2 text-[15px]">
              <code>{code}</code>
            </pre>
          );
        }

        // List block
        const isList = lines.every(l => l.match(/^[-*•]\s/) || l.match(/^\d+\.\s/) || l.trim() === "");
        if (isList) {
          const items = lines.filter(l => l.trim() !== "");
          const isOrdered = items[0]?.match(/^\d+\./);
          const Tag = isOrdered ? "ol" : "ul";
          return (
            <Tag key={bi} className={`space-y-1 pl-5 ${isOrdered ? "list-decimal" : "list-disc"}`}>
              {items.map((item, ii) => (
                <li key={ii}>
                  {parseInline(item.replace(/^[-*•]\s+/, "").replace(/^\d+\.\s+/, ""))}
                </li>
              ))}
            </Tag>
          );
        }

        // Table detection
        if (lines.length >= 2 && lines[0]?.includes("|") && lines[1]?.includes("---")) {
          const headers = lines[0].split("|").map(h => h.trim()).filter(Boolean);
          const rows = lines.slice(2).map(r => r.split("|").map(c => c.trim()).filter(Boolean));
          return (
            <div key={bi} className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    {headers.map((h, hi) => (
                      <th key={hi} className="border-b-2 border-card-ink py-1.5 pr-2 text-left font-semibold">
                        {parseInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, ri) => (
                    <tr key={ri} className="border-b border-card-line align-top">
                      {row.map((cell, ci) => (
                        <td key={ci} className="py-1.5 pr-2">
                          {parseInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        // Regular paragraph
        return (
          <p key={bi}>
            {lines.map((line, li) => (
              <span key={li}>
                {parseInline(line)}
                {li < lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

// Pages the assistant may link to. Models sometimes write "book/<id>" or a full
// URL of this site instead of "/book/<id>": normalise those, refuse anything else.
const INTERNAL_PATH = /^\/(book\/[0-9a-f-]{36}|movies(\/[\w-]+(\/showtimes)?)?|bookings(\/BYS-[A-Z0-9]+)?)\/?$/i;

function internalPath(href: string): string | null {
  let path = href.trim();
  if (/^https?:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      const ownHost = typeof window !== "undefined" && url.host === window.location.host;
      if (!ownHost) return null;
      path = url.pathname;
    } catch {
      return null;
    }
  } else if (!path.startsWith("/")) {
    path = "/" + path;
  }
  return INTERNAL_PATH.test(path) ? path : null;
}

function parseInline(text: string): React.ReactNode {
  // Split on bold (**), italic (*), and inline code (`)
  const parts = text.split(/(\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const [, label, href] = link;
      // Only our own pages become links: model output never points users elsewhere
      const internal = internalPath(href!);
      if (internal) {
        return (
          <Link key={i} href={internal} className="font-semibold text-velvet underline underline-offset-4 hover:bg-ticket">
            {label}
          </Link>
        );
      }
      return <span key={i}>{label}</span>;
    }
    if (part.startsWith("**") && part.endsWith("**"))
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*"))
      return <em key={i} className="italic">{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`"))
      return <code key={i} className="bg-card-line px-1 font-sans">{part.slice(1, -1)}</code>;
    return <span key={i}>{part}</span>;
  });
}
