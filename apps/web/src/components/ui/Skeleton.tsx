/** A blank bit of wall where something is about to be pinned up. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-card bg-ground-deep ${className}`} />;
}
