import type { ReactNode } from "react";

// The few pieces every admin page is made of.

export function AdminHeader({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-5xl !font-black">{title}</h1>
        {note && <p className="mt-1.5 text-ink-soft">{note}</p>}
      </div>
      {children}
    </header>
  );
}

const STATUS: Record<string, { label: string; look: string }> = {
  CONFIRMED: { label: "Confirmed", look: "bg-[#bfe0cc]" },
  PENDING: { label: "Awaiting payment", look: "bg-stock-plus" },
  CANCELLED: { label: "Cancelled", look: "bg-stock-classic" },
  EXPIRED: { label: "Expired", look: "bg-card-line" },
};

export function StatusTag({ status }: { status: string }) {
  const { label, look } = STATUS[status] ?? { label: status, look: "bg-card-line" };
  return <span className={`inline-block whitespace-nowrap rounded-[2px] px-2 py-0.5 text-[15px] font-medium ${look}`}>{label}</span>;
}

interface TableProps {
  columns: string[];
  minWidth: number;
  loading: boolean;
  /** Shown when there are no rows. */
  empty: string;
  /** Rows; every cell is padded by the table. */
  children: ReactNode;
  count: number;
}

export function AdminTable({ columns, minWidth, loading, empty, children, count }: TableProps) {
  const message = loading ? "Loading…" : count === 0 ? empty : null;
  return (
    <div className="overflow-x-auto rounded-card bg-card text-card-ink">
      <table className="w-full text-left text-[15px] [&_td]:px-4 [&_td]:py-2.5 [&_th]:px-4 [&_th]:py-3" style={{ minWidth }}>
        <thead>
          <tr className="border-b-2 border-card-ink">
            {columns.map((c) => <th key={c} scope="col" className="font-semibold">{c}</th>)}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-card-line [&>tr:last-child]:border-0">
          {message ? (
            <tr>
              <td colSpan={columns.length} className="!py-12 text-center text-card-soft">{message}</td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null;
  const button = "min-h-11 px-2 font-semibold underline underline-offset-4 disabled:no-underline disabled:opacity-50";
  return (
    <nav aria-label="Pages" className="mt-3 flex items-center justify-between">
      <p>Page {page} of {pages}</p>
      <div className="flex gap-3">
        <button onClick={() => onChange(page - 1)} disabled={page === 1} aria-label="Previous page" className={button}>Previous</button>
        <button onClick={() => onChange(page + 1)} disabled={page === pages} aria-label="Next page" className={button}>Next</button>
      </div>
    </nav>
  );
}

export const FIELD = "h-12 w-full rounded-card border-2 border-card-ink/45 bg-white px-3 text-card-ink placeholder:text-card-soft";
export const ROW_BUTTON = "min-h-11 font-semibold underline decoration-1 underline-offset-4 hover:decoration-2 disabled:cursor-not-allowed disabled:opacity-50";

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold">{label}</span>
      {children}
    </label>
  );
}
