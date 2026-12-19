-- CreateTable
CREATE TABLE "booked_seats" (
    "showtime_id" UUID NOT NULL,
    "seat_id" VARCHAR(4) NOT NULL,
    "booking_id" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booked_seats_pkey" PRIMARY KEY ("showtime_id","seat_id")
);

-- CreateIndex
CREATE INDEX "booked_seats_booking_id_idx" ON "booked_seats"("booking_id");

-- CreateIndex
CREATE INDEX "bookings_user_id_showtime_id_status_idx" ON "bookings"("user_id", "showtime_id", "status");

-- CreateIndex
CREATE INDEX "bookings_status_booked_at_idx" ON "bookings"("status", "booked_at");

-- AddForeignKey
ALTER TABLE "booked_seats" ADD CONSTRAINT "booked_seats_showtime_id_fkey" FOREIGN KEY ("showtime_id") REFERENCES "showtimes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booked_seats" ADD CONSTRAINT "booked_seats_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: claim seats for bookings that were already confirmed
INSERT INTO "booked_seats" ("showtime_id", "seat_id", "booking_id")
SELECT b."showtime_id", seat->>'id', b."id"
FROM "bookings" b, jsonb_array_elements(b."seats") AS seat
WHERE b."status" = 'CONFIRMED'
ON CONFLICT DO NOTHING;
