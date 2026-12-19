# 🎬 BookYourShow — Complete Feature Testing Checklist

> **How to use:** Test each item, then mark ✅ Pass or ❌ Fail.  
> Submit this file back and I will fix every ❌.

---

## Services Status (Check First)

| Service | URL | Expected |
|---------|-----|----------|
| API Health | http://localhost:5000/api/v1/health | `{"success":true,"data":{"status":"healthy"}}` |
| Frontend | http://localhost:3000 | Homepage loads, timetable board visible |
| RAG Service | http://localhost:8001/health | `{"status":"ok"}` |

---

## Module 1 — Homepage & Navigation

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 1.1 | Homepage loads | Go to http://localhost:3000 | "What can you catch tonight?" with a timetable board and a row of posters; no blank screen | |
| 1.2 | Timetable board | Drag the yellow marker, or focus it and press the arrow keys | The time, the sentence under the board and the films below change together | |
| 1.3 | Day switch | Click "Tomorrow" next to the heading | The board and the films switch to tomorrow (chosen automatically once today is over) | |
| 1.4 | Straight to seats | Click a ticket stub under a poster | Opens /book/[showtimeId] for that show | |
| 1.5 | Now showing | Scroll homepage | One large film card in its poster's colour, then posters with title, language, length and rating | |
| 1.6 | Filters | Choose a genre and a language under "Now showing" | Only matching films are left; a message appears when nothing matches | |
| 1.7 | All films link | Click "All films" in navbar | Routes to /movies page | |
| 1.8 | Box office and footer | Scroll to bottom of homepage | Ticket window standing on the terrazzo floor; footer renders without overlap | |

---

## Module 2 — Authentication

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 2.1 | Sign-up page | Click "Sign in" → click "Create an account" link | Sign-up form shows (name, email, password, confirm) | |
| 2.2 | Sign Up validation | Submit empty form | Red validation errors appear under each field | |
| 2.3 | Sign Up — weak password | Enter password "123" | Error: password too short | |
| 2.4 | Sign up: success | Fill valid details (new email) | Asked for the 6-digit code from the email, then signed in; navbar shows user name | |
| 2.5 | Duplicate email | Sign up with same email again | Error: "User with this email already exists" | |
| 2.6 | Sign-in page | Click "Sign in" | Form shows email and password beside the ticket window | |
| 2.7 | Login — wrong password | Enter correct email, wrong password | Error: "Invalid credentials" | |
| 2.8 | Login — success | Enter `admin@bookyourshow.com` / `admin123456` | Logged in; navbar shows "admin" name | |
| 2.9 | Session persists | Log in, refresh page | Still logged in (token from localStorage) | |
| 2.10 | Sign out | Click name → "Sign out" | Navbar shows "Sign in" button | |
| 2.11 | Protected route redirect | While logged out, go to /bookings | Redirected to /auth/login | |
| 2.12 | Token auto-refresh | Stay logged in for 15+ min | Still logged in (refresh token silently re-issues access token) | |

---

## Module 3 — Movie Discovery

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 3.1 | Film list page | Go to /movies | Grid of posters with title, language, length and rating | |
| 3.2 | Genre filter | Click "Action" in the genre row | Films list filters to action only | |
| 3.3 | Language filter | Click "Hindi" in the language row | Films filter to Hindi films | |
| 3.4 | Sort by rating | Choose "Highest rated" in "Sort by" | Films sorted with highest rating first | |
| 3.5 | Pagination | Click "Next" (shown when there is more than one page) | Shows next set of films | |
| 3.6 | Movie detail page | Click any movie poster/title | Opens /movies/[slug] with full movie info | |
| 3.7 | Movie detail — poster | On movie detail page | Poster image visible on left | |
| 3.8 | Film page: colour and still | On film detail page | Header in the film's poster colour, with a still beside the description | |
| 3.9 | Movie detail — cast | Scroll down on detail page | Cast photos and names in horizontal scroll | |
| 3.10 | Movie detail — metadata | On detail page | Shows rating, duration, language, director, certificate | |
| 3.11 | Choose a show | Click "Choose a show" on film detail | Jumps to the showtimes on the same page | |
| 3.12 | Watch trailer | Click "Watch trailer" on the still (if there is one) | Trailer plays in a dialog on the page; Escape closes it | |

---

## Module 4 — Showtimes

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 4.1 | Showtimes page | Click "Choose a show" on the large film card on the homepage | Shows /movies/[slug]/showtimes | |
| 4.2 | Date tabs | Showtimes page | Shows 7 date tabs (today + 6 days) | |
| 4.3 | Today's shows | Select today's date tab | Shows today's remaining shows (the tab is greyed out when none are left) | |
| 4.4 | Ticket stubs | See showtimes | Stubs show time, format and lowest price, next to the theater name and address | |
| 4.5 | Different date | Click tomorrow's date tab | Shows showtimes for tomorrow | |
| 4.6 | Theater grouping | See showtimes list | Showtimes grouped by theater | |
| 4.7 | No shows fallback | Choose a format and time with no shows | "No … shows on this day" with a link to show everything | |

---

## Module 5 — Seat Selection & Booking

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 5.1 | Seat map opens | Click a showtime | Routes to /book/[showtimeId] with interactive seat map | |
| 5.2 | Seat map renders | On booking page | House lights go down; curved rows coloured by tier, sold seats dark, held seats striped | |
| 5.3 | Tier labels | On seat map | Each block is labelled Classic, Prime, Prime Plus or Recliner with its price | |
| 5.4 | Select a seat | Click a free seat | Seat turns white with a yellow outline and is added to the panel; a five-minute countdown starts | |
| 5.5 | Deselect seat | Click the seat again, or its × in the panel | Seat goes back to its tier colour, removed from the panel | |
| 5.6 | View from the seat | Point at seats in different rows | The preview shows the screen from that seat and one sentence describing it | |
| 5.7 | Total calculation | Select 2 seats of one tier | Total is twice the price on the tier label | |
| 5.8 | Phone layout | Open the seat map at 375px wide | Map scrolls sideways from the middle; preview, time left and "Pay ₹X" stay at the bottom | |
| 5.9 | Auth required | Try booking while logged out | Redirected to login | |
| 5.10 | Seat hold (Redis) | Select seat & start payment | Seat temporarily shows as "held" for others | |

---

## Module 6 — Payment (Razorpay)

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 6.1 | Payment modal opens | Click "Pay ₹X" with seats selected | Razorpay checkout modal/popup opens | |
| 6.2 | Razorpay branding | In Razorpay popup | Shows "BookYourShow" as merchant name | |
| 6.3 | Amount shown | In Razorpay popup | Correct amount matches seat total | |
| 6.4 | Test payment success | Use test card `4111 1111 1111 1111`, CVV `123`, any future expiry | Payment processes, redirected to /bookings/[id] | |
| 6.5 | Booking confirmed | After test payment | Ticket shows status "Confirmed" | |
| 6.6 | Seats finalized | After payment | Previously held seats show as booked | |
| 6.7 | Payment failure | Close Razorpay modal without paying | Taken to the ticket, "Awaiting payment", with a Pay button; seats released when the hold ends | |

---

## Module 7 — Booking History

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 7.1 | My tickets page | Click username → "My tickets" | Shows /bookings with list of your bookings | |
| 7.2 | Ticket stubs | On /bookings page | Each stub shows film, date, time, theater, seats, price and status; unpaid ones say "Pay now" | |
| 7.3 | Paper colours | See booking list | Stub colour follows the dearest seat tier; cancelled and expired ones are grey | |
| 7.4 | Empty state | New account with no bookings | Letter board reading "No tickets yet" with a link to what's on | |
| 7.5 | Booking detail | Click a booking card | Opens /bookings/[id] with full ticket details | |
| 7.6 | Ticket layout | On booking detail | Film, date, time, theater, screen, all seats, total, and a stub with a QR code | |
| 7.7 | Print and cancel | On a confirmed booking | "Print ticket" prints only the ticket; "Cancel booking" is next to it | |
| 7.8 | Cancel modal | Click "Cancel Booking" | Confirmation modal opens with booking ID and movie name | |
| 7.9 | Cancel confirm | Click "Yes, cancel" in modal | Status changes to Cancelled, the QR code is stamped VOID, the buttons disappear | |

---

## Module 8 — User Profile

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 8.1 | Profile page | Click username → "Profile" | /profile shows a membership card: name, email, phone, account type | |
| 8.2 | Member or staff | On profile page | Card header says "BookYourShow member", or "staff" for admins | |
| 8.3 | My tickets link | On profile page | "My tickets" button visible | |
| 8.4 | Tickets link works | Click "My tickets" on profile | Navigates to /bookings | |
| 8.5 | Admin link | Log in as admin, go to profile | "Admin panel" button appears | |
| 8.6 | Auth guard | Go to /profile while logged out | Redirected to /auth/login | |

---

## Module 9 — Admin Panel

> **Login:** `admin@bookyourshow.com` / `admin123456`

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 9.1 | Admin dashboard | Go to /admin | Stats dashboard: Users, Movies, Bookings, Revenue | |
| 9.2 | Non-admin blocked | Log in as regular user, go to /admin | Error or redirect (not admin) | |
| 9.3 | Recent bookings table | On /admin dashboard | Last 5 bookings shown with movie, status, amount | |
| 9.4 | Users list | Click "Users" in admin sidebar | Table with all registered users, roles, created date | |
| 9.5 | User search | Type in search box on users page | Filters users by name or email | |
| 9.6 | Movies list (admin) | Click "Movies" in admin sidebar | Grid/table of all 120 movies with edit button | |
| 9.7 | Movie sync | Click "Sync TMDB" button | Spinner → success message; movie count may change | |
| 9.8 | Showtimes list (admin) | Click "Showtimes" in admin sidebar | Table of all showtimes with movie, screen, date, time, status | |
| 9.9 | Create showtime | Click "Add showtime" | Form to pick movie, screen, date, time, pricing | |
| 9.10 | Theaters list (admin) | Click "Theaters" in admin sidebar | Lists existing theaters with city, screens count | |
| 9.11 | Bookings list (admin) | Click "Bookings" in admin sidebar | All system bookings with user, movie, status, amount | |

---

## Module 10 — AI Chatbot (RAG)

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 10.1 | Chat button | Homepage bottom-right | Yellow round button with a speech bubble | |
| 10.2 | Not over the seats | Open a seat map | Button is hidden; the assistant opens from the search box in the header | |
| 10.3 | Open chat | Click the button | "Box office" panel opens | |
| 10.4 | Welcome message | Open chat | Greeting saying what it can look up, with suggestions | |
| 10.5 | Suggestion chips | Open chat | Shows 4 quick suggestion buttons | |
| 10.6 | Quick suggestion | Click "Recommend a feel-good comedy" | Response streams in with film recommendations | |
| 10.7 | Markdown rendering | See AI response | **Bold text** renders as bold, • bullet lists render as bullets (not raw asterisks) | |
| 10.8 | Waiting indicator | Send a message | "One moment…" or what it is looking up, while waiting | |
| 10.9 | Streaming response | Watch response appear | Text appears word-by-word (streaming, not all at once) | |
| 10.10 | Custom question | Type "Are there any Hindi movies?" | AI responds with relevant Hindi movies from database | |
| 10.11 | Context history | Send 2nd question "What about horror?" | AI remembers previous context, answers in context | |
| 10.12 | Close chat | Click X button, or press Escape | Panel closes; button reappears | |

---

## Module 11 — Health Checks & Edge Cases

| # | Feature | Steps | Expected Output | Result |
|---|---------|-------|-----------------|--------|
| 11.1 | Invalid movie slug | Go to /movies/fake-movie-0000 | "Not on our screens" letter board (not crash) | |
| 11.2 | Invalid booking ID | Go to /bookings/FAKE-ID | "Lost ticket" letter board (not crash) | |
| 11.3 | Wrong password (rate limit) | Try wrong password 5+ times fast | "Too many auth attempts" error from rate limiter | |
| 11.4 | Image fallbacks | If a movie has no poster | Placeholder SVG shown (not broken image icon) | |
| 11.5 | API offline | Stop API, try to browse | Letter board with a "Try again" button, no unhandled crash | |
| 11.6 | Seat unavailable | Try to book a seat already taken | "Seats already held/booked" error toast | |
| 11.7 | PENDING booking expire | Wait 5 min after creating PENDING booking | Seats released (Redis lock expires) | |

---

## Summary

| Module | Passed | Failed | Notes |
|--------|--------|--------|-------|
| M1 Homepage | / | / | |
| M2 Auth | / | / | |
| M3 Movies | / | / | |
| M4 Showtimes | / | / | |
| M5 Booking | / | / | |
| M6 Payment | / | / | |
| M7 History | / | / | |
| M8 Profile | / | / | |
| M9 Admin | / | / | |
| M10 AI Chat | / | / | |
| M11 Edge Cases | / | / | |

> Mark ✅ or ❌ in the Result column and paste back — I'll fix all failures.
