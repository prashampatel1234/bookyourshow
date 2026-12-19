// ═══════════════════════════════════════════════════════════════════════════
// BookYourShow — Constants
// ═══════════════════════════════════════════════════════════════════════════

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

// ── TMDB Image URLs ─────────────────────────────────────────────────────────
// The DB stores full URLs (https://image.tmdb.org/t/p/<size><path>).
// These helpers accept either a bare path (/abc.jpg) or a full TMDB URL
// and always return a URL with the correct size prefix.
// This makes them idempotent — safe to call on already-processed values.
const TMDB_BASE = 'https://image.tmdb.org/t/p/';

function tmdbPath(urlOrPath: string | null | undefined): { isLocal: boolean; path: string | null } {
  if (!urlOrPath) return { isLocal: false, path: null };
  if (urlOrPath.startsWith('/posters/') || urlOrPath.startsWith('/backdrop') || urlOrPath.startsWith('/avatar')) {
    return { isLocal: true, path: urlOrPath };
  }
  if (urlOrPath.startsWith(TMDB_BASE)) {
    const withoutBase = urlOrPath.slice(TMDB_BASE.length);
    const slashIdx = withoutBase.indexOf('/');
    return { isLocal: false, path: slashIdx >= 0 ? withoutBase.slice(slashIdx) : null };
  }
  if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) {
    return { isLocal: true, path: urlOrPath };
  }
  return { isLocal: false, path: urlOrPath };
}

export const TMDB_IMAGE = {
  poster: (path: string | null | undefined) => {
    const res = tmdbPath(path);
    if (!res.path) return '/poster-placeholder.svg';
    if (res.isLocal) return res.path;
    return `${TMDB_BASE}w500${res.path}`;
  },
  posterSmall: (path: string | null | undefined) => {
    const res = tmdbPath(path);
    if (!res.path) return '/poster-placeholder.svg';
    if (res.isLocal) return res.path;
    return `${TMDB_BASE}w342${res.path}`;
  },
  posterThumb: (path: string | null | undefined) => {
    const res = tmdbPath(path);
    if (!res.path) return '/poster-placeholder.svg';
    if (res.isLocal) return res.path;
    return `${TMDB_BASE}w92${res.path}`;
  },
  backdrop: (path: string | null | undefined) => {
    const res = tmdbPath(path);
    if (!res.path) return '/backdrop-placeholder.svg';
    if (res.isLocal) return res.path;
    // 'original' backdrops are several MB; w1280 is sharp enough everywhere
    return `${TMDB_BASE}w1280${res.path}`;
  },
  profile: (path: string | null | undefined) => {
    const res = tmdbPath(path);
    if (!res.path) return '/avatar-placeholder.svg';
    if (res.isLocal) return res.path;
    return `${TMDB_BASE}w185${res.path}`;
  },
};


// ── Seat tiers ──────────────────────────────────────────────────────────────
/** Cheapest to dearest, which is also front to back. */
export const TIER_ORDER = ['Classic', 'Prime', 'Prime Plus', 'Recliner'];

/** Each tier is printed on its own colour of ticket paper. */
const TIER_STOCK: Record<string, string> = {
  Classic: 'var(--color-stock-classic)',
  Prime: 'var(--color-stock-prime)',
  'Prime Plus': 'var(--color-stock-plus)',
  Recliner: 'var(--color-stock-recliner)',
};

export const tierStock = (tier: string | undefined) => TIER_STOCK[tier ?? ''] ?? 'var(--color-stock-plus)';

/** A ticket for mixed tiers is printed on the stock of its dearest seat. */
export function ticketStock(seats: { tier: string }[]): string {
  const dearest = [...seats].sort((a, b) => TIER_ORDER.indexOf(b.tier) - TIER_ORDER.indexOf(a.tier))[0];
  return tierStock(dearest?.tier);
}

// ── Money ───────────────────────────────────────────────────────────────────

/** Rupee amount with paise only when there are any: 292.5 → "292.50", 390 → "390". */
export function formatRupees(amount: number | string): string {
  const n = Number(amount);
  const fraction = Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2;
  return n.toLocaleString("en-IN", { minimumFractionDigits: fraction, maximumFractionDigits: 2 });
}
