"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { api } from "@/lib/api";
import type { Seat, SeatMapData } from "./seating";

/**
 * The live seat map of one show and what the visitor has picked on it: polling,
 * the five-minute countdown, and dropping seats that someone else took.
 */
export function useSeatMap(showtimeId: string) {
  const [data, setData] = useState<SeatMapData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSeats, setSelectedSeats] = useState<Seat[]>([]);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState<number | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Seat map fetcher (reusable for both initial load and polling)
  const fetchSeatMap = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await api.get<SeatMapData>(`/showtimes/${showtimeId}`);
      setData(res.data || null);
      // Clear any selected seats that became booked/held by others
      if (res.data) {
        const bookedOrHeld = new Set(
          res.data.seatMap.flatMap((row) =>
            row.seats.filter((s) => s.status !== "available").map((s) => s.id)
          )
        );
        setSelectedSeats((prev) => prev.filter((s) => !bookedOrHeld.has(s.id)));
      }
    } catch {
      if (!silent) toast.error("We couldn't load the seat map");
    } finally {
      setIsLoading(false);
    }
  }, [showtimeId]);


  // Initial fetch + 30-second live refresh poll
  useEffect(() => {
    fetchSeatMap(false);
    // Poll every 30s to show live hold changes from other users
    pollTimerRef.current = setInterval(() => fetchSeatMap(true), 30_000);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [fetchSeatMap]);

  const hasSelection = selectedSeats.length > 0;

  // 5-minute countdown timer when seats are selected
  useEffect(() => {
    if (holdTimerRef.current) clearInterval(holdTimerRef.current);
    if (!hasSelection) {
      setHoldSecondsLeft(null);
      return;
    }
    // Start 5-min countdown
    setHoldSecondsLeft(5 * 60);
    holdTimerRef.current = setInterval(() => {
      setHoldSecondsLeft((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(holdTimerRef.current!);
          toast.error("Your five minutes are up. Please choose your seats again.");
          setSelectedSeats([]);
          fetchSeatMap(true);
          return null;
        }
        return prev - 1;
      });
    }, 1_000);
    return () => {
      if (holdTimerRef.current) clearInterval(holdTimerRef.current);
    };
  }, [hasSelection, fetchSeatMap]);

  // Toggle seat selection
  function toggleSeat(seat: Seat) {
    if (seat.status !== "available") return;

    setSelectedSeats((prev) => {
      const isSelected = prev.some((s) => s.id === seat.id);
      if (isSelected) {
        return prev.filter((s) => s.id !== seat.id);
      }
      if (prev.length >= 10) {
        toast.error("You can book up to 10 seats at a time", { id: "max-seats" });
        return prev;
      }
      return [...prev, seat];
    });
  }

  /** Drops the selection and shows the map as it is now. */
  const startOver = useCallback(() => {
    setSelectedSeats([]);
    fetchSeatMap(true);
  }, [fetchSeatMap]);

  return { data, isLoading, selectedSeats, holdSecondsLeft, toggleSeat, startOver };
}
