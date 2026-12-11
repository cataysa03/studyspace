# Presentation guide (about 8 minutes)

This guide covers the slides, what to say, the live demo and a backup plan. Everything shown exists in the finished application.

## 0. Preparation (the day before and 15 minutes before)

1. Reset to clean demo data. The seed creates bookings relative to *today*, so do this on the day of the presentation:

```bash
cd docker
```

```bash
docker compose down -v
```

```bash
docker compose up --build -d
```

2. Check that all four containers are running and run the tests once (keep the terminal output visible for the testing part):

```bash
docker compose ps
```

```bash
docker compose exec -T app npm test
```

3. Open these browser tabs in this order:
   1. `http://localhost:8080/home.html` (signed out)
   2. `http://localhost:8080/sign_in.html`
   3. `http://localhost:8080/door_panel.html?room=G-02`
   4. `http://localhost:8080/dashboard.html` (sign in as admin later)
4. In the editor, open: `docker/postgres/initdb/01-schema.sql` (bookings table), `src/backend/services/bookings.js` (`insertBooking`), `src/backend/services/checkin.js` (`checkInWindow`), `src/backend/services/lifecycle.js` (`sweep`).
5. Demo accounts: `alex@studyspace.local`, `sam@studyspace.local`, `admin@studyspace.local`, with the password set as `DEMO_PASSWORD` in `docker/.env` (`demo1234` in `.env.example`).
6. Note: the test run leaves extra test rooms (inactive) and users. If you want a perfectly clean demo after running the tests, repeat the reset in step 1.
7. Set the browser zoom so the room timelines are readable from the back of the room (about 110–125 %).

## 1. Timeline

| Time | Part | Slides |
|---|---|---|
| 0:00–0:45 | Introduction and problem | 1–2 |
| 0:45–1:30 | Technology stack | 3 |
| 1:30–3:00 | Architecture and database | 4–5 |
| 3:00–5:30 | Live demo | 6 (demo) |
| 5:30–7:00 | Implementation details and code | 7–8 |
| 7:00–7:30 | Testing | 9 |
| 7:30–8:00 | Conclusion | 10 |

## 2. Slides and speaker notes

### Slide 1 — StudySpace (0:00–0:20)
- Title, your name, course, "University study room reservations".
- Screenshot: `docs/screenshots/home.jpg`.

> "StudySpace is a reservation system for group study rooms in a university library. Students book rooms online and check in at a tablet next to the door. Rooms that nobody uses are released automatically."

### Slide 2 — The problem (0:20–0:45)
- Paper lists and first-come-first-served lead to double bookings.
- Rooms are booked and then left empty ("ghost bookings").
- A few students block rooms for the whole week.

> "So the system has to guarantee three things: no room is ever booked twice, unused bookings are released, and the hours are shared fairly. Those three ideas drive the whole design."

### Slide 3 — Technology stack (0:45–1:30)
| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript modules, Web Components |
| Backend | Node.js 22, Express 5, zod, JWT cookie, scrypt |
| Database | PostgreSQL 16 (range types, exclusion constraints) |
| Infrastructure | nginx ×2, Docker Compose (4 containers) |
| Tests | `node:test` (30 tests) |

> "I deliberately kept the same stack as the reference project, so the comparison is fair. No framework on the frontend and no ORM: the interesting rules are written directly in SQL, where the database can enforce them."

### Slide 4 — Architecture (1:30–2:15)
- Diagram from [`ARCHITECTURE.md`](ARCHITECTURE.md) section 1: browser → nginx :8080 (static) and nginx :8081 → Express → PostgreSQL.
- Backend layers: middleware → routes → services → `db.js`.
- Pure rule modules (`slots`, `penalties`, `checkin`, `utilisation`) without I/O.

> "Routes only deal with HTTP and validation. Services hold the rules. The rules that need no database are pure functions, so I can test them with exact times, for example 'what happens at 10:14 versus 10:15'."

### Slide 5 — Database (2:15–3:00)
- ERD from [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md): 7 tables, 6 foreign keys, one many-to-many (`room_amenities`).
- Highlight: `bookings.period` is a `tstzrange`, and two **exclusion constraints**.
- State diagram: booked → checked_in → completed; no_show; cancelled.

> "A booking stores its time as a range. The exclusion constraint says: no two active bookings of the same room may overlap. PostgreSQL enforces this even if two requests arrive at the same moment. A second constraint does the same per person."

### Slide 6 — Live demo (3:00–5:30)
See section 3.

### Slide 7 — Booking creation in code (5:30–6:15)
Show `src/backend/services/bookings.js`, function `insertBooking()`:
- `transaction(async (db) => …)`;
- `SELECT 1 FROM users WHERE user_key = $1 FOR UPDATE` (serialises the quota check);
- the rule calls `checkCapacity`, `checkOpeningHours`, `checkTiming`, `assertNotBanned`, `checkWeeklyQuota`;
- `INSERT … tstzrange($4, $5, '[)')`.
Then `createBooking()`: error `23P01` → `slot_taken` or `double_booking`.

> "The application checks the friendly rules first so that the user gets a precise message. But the final word on overlaps belongs to the database constraint: if two students click at the same time, exactly one INSERT succeeds and the other gets 'This room is already booked'."

### Slide 8 — Check-in and no-shows in code (6:15–7:00)
Show `src/backend/services/checkin.js`, `checkInWindow()`, and `sweep()` in `src/backend/services/lifecycle.js`.

> "The check-in window opens 10 minutes before the start and closes 15 minutes after it. A walk-in booking made in the middle of a slot still gets its own 15 minutes, and the window never extends past the end. `sweep` is the same rule in SQL: it marks missed bookings as no-shows. It runs every minute and before every request that needs fresh data, and it takes an advisory lock, because two parallel sweeps once caused a deadlock in my tests."

### Slide 9 — Testing (7:00–7:30)
- 11 unit tests (pure rules with fixed clocks) + 19 integration tests over HTTP through nginx.
- Highlights: concurrent booking test, no-show ban, door panel, closures.
- Result: **30/30 passed** (show the terminal output from the preparation step).

### Slide 10 — Conclusion (7:30–8:00)
- Comparable to the reference: same stack, ~3,900 vs ~3,850 lines, 27 vs 24 endpoints, 7 vs 6 tables.
- Original domain and code; richer time rules.
- Limitations and future work: recurring bookings, real e-mail, university login (SSO), CI.

> "StudySpace guarantees no double bookings in the database, frees rooms nobody uses, and keeps usage fair with a weekly quota and penalties. Thank you, I am happy to answer questions."

## 3. Live demo script (2 minutes 30 seconds)

| Time | Action | What to say |
|---|---|---|
| 3:00 | Tab 1, signed out. Show the room list with timelines for tomorrow; filter by capacity 6 or "Video conferencing" | "Anyone can see availability. Green cells are free, grey are booked or closed." |
| 3:15 | Click a free cell → the dialog asks to sign in | "Booking needs an account." |
| 3:25 | Tab 2: sign in as **alex** | |
| 3:35 | Home → tomorrow → click a free cell in a group room → end time list | "The end list stops at three hours, at closing time, or at the next booking." |
| 3:50 | Confirm → booking code appears | "This six-letter code is the key for the door panel. No look-alike characters like 0 and O." |
| 4:00 | Try to book a cell that overlaps Alex's new booking in **another** room | Message: "You already have a booking at that time" — "one person, one room at a time" |
| 4:15 | *My bookings*: weekly usage and the strike indicator | "Six hours per week. Alex has one no-show from last week." |
| 4:30 | Tab 3: door panel G-02. If a booking is in its window, type the code → "In use" → Release → "Available". Otherwise show the room chooser and the state | "The panel shows no names, only times. Wrong codes are rejected and rate-limited." |
| 4:55 | Sign out, sign in as **sam**, try to book | "Sam missed three bookings in 30 days, so the account is blocked for 7 days; the message gives the date." |
| 5:05 | Tab 4: sign in as **admin** → Dashboard: Bookings tab, Closures tab: show the seeded closure of 1-01 | "A new closure cancels overlapping bookings automatically and notifies the students." |
| 5:20 | Utilisation tab | "Checked-in time divided by opening time, per room." |

**Making the check-in step reliable:** before the presentation, sign in as a student account and book the **current slot** of a free room (walk-ins are allowed: the current slot is bookable). Write down the code. During the 10-minute window before a slot and 15 minutes after the start, the panel shows "Check in now".

## 4. Commands to show if asked

```bash
docker compose ps
```

```bash
docker compose logs app --tail 20
```

```bash
docker compose exec -T app npm test
```

```bash
docker compose exec db psql -U studyspace_owner -d studyspace -c '\d bookings'
```

(Use the owner name from your `docker/.env` if you changed it.) The app log shows `[mail]` lines for confirmations and cancellations, which demonstrates the e-mail stub.

## 5. Backup plan

| Problem | Plan B |
|---|---|
| Docker does not start or the build fails | Show the screenshots in `docs/screenshots/` (home, booking dialog, door panel, my bookings, dashboard) and the README |
| The network blocks `localhost:8081` | Same screenshots; explain the request flow on the architecture slide |
| No booking is in its check-in window | Use the prepared walk-in booking (section 3), or explain with `docs/screenshots/panel-check-in.jpg` |
| Tests fail on the day (e.g. a stale database) | `docker compose down -v`, `up --build -d`, run again; otherwise show the recorded results in `docs/TEST_REPORT.md` |
| Time runs short | Skip the Sam (ban) step and the utilisation tab |
| Demo data looks wrong (bookings are in the past) | The seed is relative to the day of `down -v`; reset as in section 0 |

## 6. Files and methods to be ready to explain

| File | Method / element |
|---|---|
| `src/backend/services/bookings.js` | `createBooking`, `insertBooking`, `weeklyMinutes`, `cancelBooking` |
| `src/backend/services/lifecycle.js` | `sweep`, `checkIn`, `release`, `lockByCode` |
| `src/backend/services/checkin.js` | `checkInWindow`, `panelState` |
| `src/backend/services/slots.js` | `validateSlotShape`, `checkTiming`, `checkWeeklyQuota` |
| `src/backend/services/penalties.js` | `computeStanding` |
| `docker/postgres/initdb/01-schema.sql` | `bookings` table, exclusion constraints, `booking_details` view |
| `src/backend/db.js` | `transaction`, the time-zone option |
| `src/backend/app.js` | middleware order, rate limiters |
| `src/frontend/js/components/room-timeline.js` | `RoomTimeline`, `slotselect` event |
| `src/backend/test/api/bookings.test.js` | the BR5 concurrency test |
