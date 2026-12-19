# 🍿 BookYourShow: The Showtime Pipeline

The showtime pipeline is designed to simulate a real, high-traffic cinema booking system. It handles everything autonomously—from fetching real movies to assigning them to physical screens and even generating realistic pre-booked seats.

---

### Phase 1: The TMDB Movie Sync
**When it happens:** On server startup (15 seconds after boot) and every 6 hours via Cron.

1. **Authoritative Fetch:** The backend queries TMDB's `/movie/now_playing?region=IN` endpoint to get the exact list of movies currently playing in Indian theaters.
2. **Filtering & Sorting:** It fetches all pages, sorts by `popularity` descending, and takes exactly the top 20 movies.
3. **Database Sync:** 
   - Inserts new movies into the **MongoDB `movies` collection**.
   - Identifies "stale" movies (movies that dropped out of the top 20).
   - Deletes stale movies from MongoDB and cascades the deletion to their scheduled showtimes in **PostgreSQL**.

---

### Phase 2: The Catch-Up Trigger
**When it happens:** Immediately after the Movie Sync finishes.

1. **Visible Window:** The system defines a "Visible Window" (Today + the next 6 days) in IST time.
2. **Missing Showtime Detection:** The `catchUpShowtimes()` function queries the database to see which movies are scheduled for each day.
3. **Trigger:** If it detects that *any* of the 20 active movies have zero showtimes on a given day (e.g. because they were just added during Phase 1), it triggers the **Showtime Auto-Generator** for that date.

---

### Phase 3: The Showtime Auto-Generator
**When it happens:** Triggered by the Catch-Up script, or manually via admin scripts.

This is where the magic happens. For every date that needs showtimes, the generator does the following:

1. **Load Hardware:** Fetches all active physical theaters and screens from PostgreSQL (e.g., *PVR Screen 1*, *INOX Screen 2*).
2. **Load Movies:** Fetches the 20 active movies from MongoDB.
3. **Slot Loop (The Recent Fix!):** 
   - Weekdays have ~4-5 time slots per screen (e.g., 09:30 AM, 12:45 PM).
   - Weekends have ~9 time slots per screen.
   - For **every single time slot on every screen**, the generator picks the next movie in a round-robin rotation. 
   - *Result: If INOX Screen 1 has 5 slots, it will play 5 completely different movies throughout the day. This guarantees all 20 movies get screen time, even if you only have a few physical screens.*
4. **Dynamic Pricing:** Morning shows get a `0.85x` price multiplier, while prime-time weekend evening shows get a `1.35x` multiplier.
5. **Simulated Bookings:** The system generates random "pre-booked" seats. If it's a Friday night, it simulates a 30-45% occupancy rate. If it's a Tuesday morning, it simulates 5-15% occupancy.
6. **Save to DB:** Upserts the showtimes into PostgreSQL.

---

### Phase 4: Cache & Serve
**When it happens:** Immediately after generation finishes.

1. **Cache Invalidation:** The generator deletes all Redis cache keys starting with `bys:showtimes:list:*`.
2. **Frontend Request:** When a user clicks on "Avengers: Endgame", the Next.js frontend calls the backend API.
3. **Serve:** The backend queries PostgreSQL for the generated showtimes, caches the result in **Upstash Redis** for ultra-fast subsequent reads, and sends it to the user.
