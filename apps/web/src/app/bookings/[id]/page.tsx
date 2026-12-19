"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { formatRupees } from "@/lib/constants";
import { openRazorpayCheckout, type PaymentOrder } from "@/lib/razorpay";
import { useAuthStore } from "@/stores/auth.store";
import { PrintedTicket } from "@/components/booking/PrintedTicket";
import type { BookingDetail } from "@/components/booking/types";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { Button, ConfirmModal, Skeleton, buttonClass } from "@/components/ui";

export default function BookingDetailPage() {
  const params = useParams();
  const bookingId = params.id as string;
  const router = useRouter();
  const { isAuthenticated, isHydrated } = useAuthStore();

  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isPaying, setIsPaying] = useState(false);

  useEffect(() => {
    if (isHydrated && !isAuthenticated) {
      router.push("/auth/login");
    }
  }, [isHydrated, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    async function fetchBooking() {
      try {
        const res = await api.get<BookingDetail>(`/bookings/${bookingId}`);
        setBooking(res.data || null);
      } catch (err) {
        console.error("Failed to fetch booking:", err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchBooking();
  }, [bookingId, isAuthenticated]);

  async function handleCancel() {
    try {
      await api.post(`/bookings/${bookingId}/cancel`);
      toast.success("Booking cancelled");
      await refreshBooking();
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error("Failed to cancel booking");
      }
    }
  }

  async function refreshBooking() {
    const res = await api.get<BookingDetail>(`/bookings/${bookingId}`);
    setBooking(res.data || null);
  }

  async function handlePayment() {
    setIsPaying(true);

    // Ask the API for the order, as checkout does: it renews the seat hold and
    // returns the amount in paise with the Razorpay key that owns the order.
    let payment: PaymentOrder;
    try {
      const res = await api.post<PaymentOrder>("/payments/order", { bookingId });
      payment = res.data!;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not start the payment. Please try again.");
      // The booking may have expired or been cancelled meanwhile
      await refreshBooking().catch(() => {});
      setIsPaying(false);
      return;
    }

    try {
      await openRazorpayCheckout(payment, bookingId, {
        onPaid: async (response) => {
          try {
            await api.post("/payments/verify", { ...response, bookingId });
            toast.success("Payment received. Your booking is confirmed.");
          } catch (err) {
            toast.error(err instanceof ApiError ? err.message : "Payment verification failed");
          }
          await refreshBooking().catch(() => {});
          setIsPaying(false);
        },
        onDismiss: () => {
          toast.error("Payment cancelled");
          setIsPaying(false);
        },
      });
    } catch {
      toast.error("Failed to load payment gateway. Please try again.");
      setIsPaying(false);
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-20 pt-10 sm:px-6" aria-busy="true">
        <Skeleton className="mt-11 h-[420px] w-full" />
      </div>
    );
  }

  if (!booking) {
    return (
      <BoardNotice lines={["Lost", "tic*k*et"]} title="Ticket not found">
        <p>Check the booking number, or open it from your tickets.</p>
        <Link href="/bookings" className={buttonClass()}>My tickets</Link>
      </BoardNotice>
    );
  }

  const total = Number(booking.totalAmount);
  const isPending = booking.status === "PENDING";
  const isConfirmed = booking.status === "CONFIRMED";

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      <Link href="/bookings" className="no-print mb-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        My tickets
      </Link>

      <PrintedTicket booking={booking} />

      {(isPending || isConfirmed) && (
        <div className="no-print mt-7 flex flex-wrap gap-3">
          {isPending && (
            <Button size="lg" onClick={handlePayment} isLoading={isPaying}>
              Pay ₹{formatRupees(total)}
            </Button>
          )}
          {isConfirmed && (
            <Button size="lg" onClick={() => window.print()}>Print ticket</Button>
          )}
          <Button variant="secondary" size="lg" onClick={() => setShowCancelModal(true)}>
            Cancel booking
          </Button>
        </div>
      )}

      <ConfirmModal
        isOpen={showCancelModal}
        title="Cancel booking"
        cancelLabel="Keep booking"
        confirmLabel="Yes, cancel"
        onClose={() => setShowCancelModal(false)}
        onConfirm={handleCancel}
      >
        Cancel <span className="font-semibold">{booking.movieTitle}</span> ({booking.id})?{" "}
        {isConfirmed
          ? `Your seats are released and ₹${formatRupees(total)} is refunded to the original payment method (Razorpay test mode).`
          : "Your held seats are released. Nothing has been charged."}
      </ConfirmModal>
    </div>
  );
}
