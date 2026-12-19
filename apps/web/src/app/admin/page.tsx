"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatRupees } from "@/lib/constants";
import { AdminHeader, AdminTable, StatusTag } from "@/components/admin/parts";
import { Button, Skeleton } from "@/components/ui";

interface Stats {
  totalUsers: number;
  totalMovies: number;
  totalBookings: number;
  bookingsToday: number;
  revenueThisWeek: number;
}
interface RecentBooking {
  id: string;
  movieTitle: string;
  status: string;
  totalAmount: string;
  bookedAt: string;
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<RecentBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState("");

  async function fetchStats() {
    setLoading(true);
    try {
      const res = await api.get<{ stats: Stats; recentBookings: RecentBooking[] }>("/admin/stats");
      setStats(res.data!.stats);
      setRecent(res.data!.recentBookings);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchStats();
  }, []);

  async function handleSync() {
    setSyncing(true);
    setSyncMsg("");
    try {
      const res = await api.post<{ message: string }>("/admin/movies/sync");
      setSyncMsg(res.data?.message || "Sync complete");
      await fetchStats();
    } catch {
      setSyncMsg("Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  const figures: [string, string][] = stats
    ? [
        ["Bookings today", String(stats.bookingsToday)],
        ["Taken this week", `₹${formatRupees(stats.revenueThisWeek)}`],
        ["All bookings", String(stats.totalBookings)],
        ["Movies", String(stats.totalMovies)],
        ["Users", String(stats.totalUsers)],
      ]
    : [];

  return (
    <div>
      <AdminHeader title="Dashboard" note="Today at the box office">
        <Button onClick={handleSync} isLoading={syncing}>{syncing ? "Syncing…" : "Sync TMDB"}</Button>
      </AdminHeader>

      {syncMsg && <p role="status" className="mb-6 bg-ticket px-4 py-3 text-card-ink">{syncMsg}</p>}

      {loading ? (
        <Skeleton className="h-28" />
      ) : (
        <dl className="grid grid-cols-2 gap-x-8 gap-y-4 border-y-2 border-ink py-4 sm:grid-cols-3 xl:grid-cols-5">
          {figures.map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt>{label}</dt>
              <dd className="font-display text-[44px] !font-black">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <h2 className="font-display mb-3 mt-10 text-3xl">Latest bookings</h2>
      <AdminTable columns={["Movie", "Booking", "Booked", "Status", "Amount"]} minWidth={640} loading={loading} empty="No bookings yet" count={recent.length}>
        {recent.map((b) => (
          <tr key={b.id}>
            <td className="font-semibold">{b.movieTitle}</td>
            <td>{b.id}</td>
            <td>{new Date(b.bookedAt).toLocaleDateString("en-IN")}</td>
            <td><StatusTag status={b.status} /></td>
            <td className="font-semibold">₹{formatRupees(b.totalAmount)}</td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
