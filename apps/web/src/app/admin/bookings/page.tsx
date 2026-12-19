"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatRupees } from "@/lib/constants";
import { showClock, showDay } from "@/lib/showtimes";
import { AdminHeader, AdminTable, Pager, StatusTag } from "@/components/admin/parts";
import { ChoiceRow } from "@/components/ui";

interface Booking {
  id: string;
  movieTitle: string;
  userId: string;
  seats: { id: string }[];
  totalAmount: string;
  status: string;
  bookedAt: string;
  showtime: {
    showDate: string;
    showTime: string;
    screen: { name: string; theater: { name: string; city: string } };
  };
}

const STATUS_OPTIONS = [
  { id: "ALL", label: "All" },
  { id: "PENDING", label: "Awaiting payment" },
  { id: "CONFIRMED", label: "Confirmed" },
  { id: "CANCELLED", label: "Cancelled" },
  { id: "EXPIRED", label: "Expired" },
];

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(true);

  async function fetchBookings() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "15" });
      if (status !== "ALL") params.set("status", status);
      const res = await api.get<{ bookings: Booking[]; total: number; pages: number }>(`/admin/bookings?${params}`);
      setBookings(res.data?.bookings || []);
      setTotal(res.data?.total || 0);
      setPages(res.data?.pages || 1);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBookings();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only when the filters change
  }, [page, status]);

  return (
    <div>
      <AdminHeader title="Bookings" note={`${total} in total`} />
      <div className="mb-5">
        <ChoiceRow label="Status" hideLabel options={STATUS_OPTIONS} value={status} onChange={(s) => { setStatus(s); setPage(1); }} />
      </div>

      <AdminTable columns={["Movie", "Show", "Seats", "Amount", "Status", "Booked"]} minWidth={820} loading={loading} empty="No bookings found" count={bookings.length}>
        {bookings.map((b) => (
          <tr key={b.id}>
            <td>
              <p className="font-semibold">{b.movieTitle}</p>
              <p className="text-card-soft">{b.id}</p>
            </td>
            <td>
              <p>{b.showtime.screen.theater.name}</p>
              <p className="text-card-soft">{showDay(b.showtime.showDate)}, {showClock(b.showtime.showTime)}</p>
            </td>
            <td>{b.seats.length}</td>
            <td className="font-semibold">₹{formatRupees(b.totalAmount)}</td>
            <td><StatusTag status={b.status} /></td>
            <td>{new Date(b.bookedAt).toLocaleDateString("en-IN")}</td>
          </tr>
        ))}
      </AdminTable>
      <Pager page={page} pages={pages} onChange={setPage} />
    </div>
  );
}
