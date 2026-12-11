# Oral exam preparation

34 likely questions about StudySpace. Each one has four parts: **Short answer** (say this first), **Explanation** (if the examiner asks for more), **Code** (where to point), **Example** (a concrete case from the project). The last section lists the ten files to study.

Topics: language (1–2), frameworks (3–5), architecture (6–9), object-oriented programming and patterns (10–13), database (14–19), business logic (20–24), dependencies and lifecycle (25–26), validation and errors (27–28), security (29), testing (30–31), Docker (32), reference comparison, limitations and future work (33–34).

---

## Language

### 1. Which programming language did you use, and why?
- **Short answer:** JavaScript everywhere: Node.js 22 on the server (CommonJS modules), ES modules in the browser, and SQL for the database.
- **Explanation:** One language for client and server means shared concepts (e.g. both sides have an `ApiError` class and the same minute arithmetic). Node.js handles many concurrent I/O-bound requests with an event loop and `async/await`, which suits an API that mostly waits for PostgreSQL. The reference project uses the same language, which keeps the comparison fair.
- **Code:** `src/backend/package.json` (`"engines": {"node": ">=20"}`), `src/backend/Dockerfile` (`node:22-alpine`), `src/frontend/js/*.js` (`import`/`export`).
- **Example:** `toMinutes("09:30") = 570` exists in `src/backend/services/slots.js` and, as an ES module, in `src/frontend/js/format.js`.

### 2. What is `async/await` and where do you rely on it?
- **Short answer:** It is syntax for working with Promises as if the code were sequential; every database call and every `fetch` is awaited.
- **Explanation:** A database query does not block the thread. `await` pauses only the current function until the result arrives, while Node.js serves other requests. An exception in an awaited promise behaves like a normal `throw`, so `try/catch` and error propagation work naturally. Express 5 additionally catches a rejected promise from a route and sends it to the error handler.
- **Code:** `transaction()` in `src/backend/db.js`; `request()` in `src/frontend/js/api.js`.
- **Example:** In `createBooking()` a `23P01` error thrown by `await db.query('INSERT …')` is caught in the `catch` block and translated to `409 slot_taken`.

## Frameworks and libraries

### 3. Why Express, and what does version 5 change for you?
- **Short answer:** Express is the minimal standard web framework for Node.js; version 5 forwards errors from `async` handlers automatically.
- **Explanation:** Express gives routing, middleware and request/response helpers and nothing more, so the architecture stays visible. In Express 4 an error in an `async` handler had to be passed with `next(error)` manually; in Express 5 a rejected promise reaches the error middleware. That is why the routes contain no `try/catch`.
- **Code:** `src/backend/app.js`; any route, for example `router.post('/bookings', …)` in `src/backend/routes/bookings.js`.
- **Example:** `parse()` throws `ApiError(400, 'validation')`; the route does nothing special and the client still receives `400 {"code":"validation", …}` from `errorHandler`.

### 4. What is zod and why use it?
- **Short answer:** zod is a schema library that validates and converts input in one step.
- **Explanation:** Each endpoint declares what it accepts (`z.object({...})`). `parse(schema, data)` in `validation.js` returns typed, cleaned data or throws a 400 with all problems listed. Shared building blocks (`localDate`, `localTime`, `email`, `bookingCode`) keep rules consistent. Schemas can normalise: e-mails are lower-cased, booking codes upper-cased.
- **Code:** `src/backend/validation.js`; `createSchema` in `src/backend/routes/bookings.js`.
- **Example:** `date: "2026-02-30"` passes the regex but fails the `refine` that checks it is a real date → `400 validation` (covered by the test "booking rules: … validation").

### 5. Why no frontend framework such as React?
- **Short answer:** The UI is small, the reference uses vanilla JavaScript, and Web Components give reusable parts without a build step.
- **Explanation:** Each page has one script; shared logic is in modules. Custom elements (`<site-header>`, `<room-timeline>`) encapsulate rendering. The browser runs the source directly, so there is no bundler or transpiler to explain or maintain. The cost is manual DOM updates, which is acceptable at this size.
- **Code:** `src/frontend/js/components/room-timeline.js`, `src/frontend/js/pages/home.js`.
- **Example:** `home.js` only sets `timeline.data = {...}`; the component renders itself and announces clicks with a `slotselect` event.

## Architecture

### 6. Describe the architecture.
- **Short answer:** A three-tier web application (browser, Node.js API, PostgreSQL) in four Docker containers, with a layered backend: middleware → routes → services → data access.
- **Explanation:** nginx serves static files on 8080 and proxies `/api/` on 8081 to Express. Routes handle HTTP and validation; services hold business rules; `db.js` owns the connection pool and transactions. Pure rule modules contain no I/O. Each layer calls only the one below it.
- **Code:** `docker/docker-compose.yaml`, `src/backend/app.js`, `docs/ARCHITECTURE.md`.
- **Example:** `POST /bookings`: `loadUser` (middleware) → `routes/bookings.js` (validation) → `services/bookings.js` (rules) → `db.transaction` (SQL).

### 7. Why separate "pure" rule modules from services?
- **Short answer:** So the rules can be tested exactly and without a database, and reused.
- **Explanation:** A pure function gets everything as arguments, including the current time, and returns a value or throws. That makes boundaries testable ("10:14 open, 10:15 closed") and keeps SQL-heavy code short. The same `checkInWindow()` is used by the panel route, the check-in use case and (as SQL) the sweep.
- **Code:** `src/backend/services/slots.js`, `penalties.js`, `checkin.js`, `utilisation.js`; tests in `src/backend/test/unit/`.
- **Example:** `checkInWindow({startAt: 10:00, endAt: 11:00, createdAt: 10:20}, 10:30).closesAt` is 10:35 — a walk-in still gets 15 minutes.

### 8. How do frontend and backend communicate?
- **Short answer:** Through a JSON REST API called with `fetch`, authenticated by an HttpOnly session cookie.
- **Explanation:** The frontend (port 8080) and API (port 8081) are different origins, so the API sends CORS headers for the frontend origin with `credentials: true`, and `fetch` uses `credentials: 'include'`. All calls go through the `api` object in `js/api.js`. Every error is `{code, message}`; the UI maps codes to text.
- **Code:** `src/frontend/js/api.js` (`request`), `src/frontend/js/config.js` (`API_BASE`), `cors(...)` in `src/backend/app.js`.
- **Example:** `api.myStanding()` → `GET http://localhost:8081/api/me/standing` → `{strikes: 1, week_used_minutes: …}` shown on the account page.

### 9. Why is the door panel a separate page without a login?
- **Short answer:** A shared tablet must not hold anyone's session; the booking code proves the person has the booking.
- **Explanation:** The panel endpoints are public but limited: they return only times, status and attendee count, never names or codes. Check-in needs room code + booking code; a code from a different room is treated like a wrong code. A per-IP rate limiter (1-minute window) makes guessing impractical with 32⁶ ≈ 1 billion possible codes.
- **Code:** `src/backend/routes/panel.js` (`publicBooking`), `lockByCode()` in `src/backend/services/lifecycle.js`, panel limiter in `src/backend/app.js`.
- **Example:** The integration test checks that the panel JSON contains no `username`, `email`, `user_key` or `purpose` field and not the booking code.

## Object-oriented programming and design patterns

### 10. Where do you use classes and inheritance?
- **Short answer:** `ApiError extends Error` (backend and frontend), the Web Components `extends HTMLElement`, and the test `Client` class.
- **Explanation:** JavaScript is multi-paradigm; the project uses classes where identity and inheritance help, and plain functions for rules. `ApiError` adds `status` and `code` to `Error`, so `instanceof ApiError` in the error handler separates expected errors from bugs. Web Components must be classes because the browser instantiates them for custom tags. Encapsulation: `RoomTimeline` keeps its state in `_data` behind a `data` setter/getter.
- **Code:** `src/backend/errors.js`, `src/frontend/js/api.js`, `src/frontend/js/components/*.js`, `src/backend/test/api/support.js`.
- **Example:** `errorHandler`: `if (error instanceof ApiError) return res.status(error.status).json({ code, message })`, otherwise 500.

### 11. Which design patterns can you name in your code?
- **Short answer:** Layered architecture, Transaction Script, Facade, Gateway/Stub, Chain of Responsibility (middleware), Observer (DOM events), a state machine, and Retry.
- **Explanation:** Each use case is one procedure in one transaction (Transaction Script). `api.js` is a Facade over all endpoints. `mailer.js` is a Gateway stub that can be replaced by real SMTP. Express middleware is a chain where each element handles or passes on. `room-timeline` publishes `slotselect`, `home.js` subscribes. Booking status changes follow explicit transitions. `createBooking()` retries on a code collision.
- **Code:** see table in `docs/ARCHITECTURE.md` section 3.
- **Example:** Replacing `send()` in `services/mailer.js` with a real mail client would not change `bookings.js`, which only calls `mailer.bookingConfirmed()`.

### 12. How do you manage dependencies between modules — is there dependency injection?
- **Short answer:** No DI container; modules are CommonJS singletons, and database functions receive the `db` executor as a parameter.
- **Explanation:** Passing `db` lets the same function run on the pool or inside a transaction, which is a lightweight form of dependency injection. Pure rule modules receive `now` as a parameter, which is injection of the clock and makes them testable.
- **Code:** `openingHoursOf(db, date)` in `services/rooms.js`, `weeklyMinutes(db, …)` in `services/bookings.js`, `checkTiming(startAt, now)` in `services/slots.js`.
- **Example:** `getStanding()` calls `loadStanding({ query }, userKey)` with the pool; `insertBooking()` calls `loadStanding(db, …)` with the transaction client.

### 13. How does the booking lifecycle work as a state machine?
- **Short answer:** States are `booked`, `checked_in`, `completed`, `cancelled`, `no_show`; each transition has one place in the code that performs it and checks its precondition.
- **Explanation:** booked → checked_in (`checkIn`, inside the window); booked → no_show and checked_in → completed (`sweep`, time-driven); checked_in → completed early (`release`); booked/checked_in → cancelled (`cancelBooking`, closures). Terminal states free the slot because the exclusion constraints only include active states. The database enum and CHECKs prevent invalid combinations.
- **Code:** comment diagram at the top of `src/backend/services/lifecycle.js`; `docs/ARCHITECTURE.md` section 5.
- **Example:** Releasing a booking that is only `booked` → `409 booking_not_active` (tested in the door-panel test).

## Database

### 14. Describe your database schema.
- **Short answer:** 7 tables — users, rooms, amenities, room_amenities, opening_hours, closures, bookings — with 6 foreign keys, 2 enums and a view.
- **Explanation:** `bookings` is the core: room, user, a `tstzrange` period, attendees, status and cancellation details. `room_amenities` is a many-to-many link table. `opening_hours` has one row per weekday. `closures` blocks one room or the whole library (`room_key NULL`). `booking_details` joins bookings with rooms and users and adds local time columns.
- **Code:** `docker/postgres/initdb/01-schema.sql`, `docs/DATABASE_DESIGN.md`.
- **Example:** The amenity filter "Whiteboard and Large screen" uses `HAVING array_agg(amenity_key) @> $3::int[]` over `room_amenities`.

### 15. Explain the relationships.
- **Short answer:** User 1:N bookings, room 1:N bookings, user 1:N cancellations (optional), room 1:N closures (optional), and rooms M:N amenities.
- **Explanation:** Foreign keys from bookings use the default `RESTRICT`, so history cannot be orphaned; link-table and closure keys use `CASCADE`, because they have no meaning without the room. The M:N relationship is resolved by `room_amenities` with a composite primary key.
- **Code:** `REFERENCES` clauses in `01-schema.sql`; `deleteRoom()` in `src/backend/services/rooms.js`.
- **Example:** Deleting a room that has bookings raises `23503`, which `deleteRoom()` maps to `409 room_in_use` ("deactivate it instead").

### 16. What is an exclusion constraint and why did you use it?
- **Short answer:** It forbids two rows for which all listed operators are true; mine forbid two active bookings of the same room (or person) whose periods overlap.
- **Explanation:** `EXCLUDE USING gist (room_key WITH =, period WITH &&) WHERE (status IN ('booked','checked_in'))`. A "check with SELECT, then INSERT" has a race: two requests can both see the slot as free. The constraint is checked atomically by PostgreSQL with an index, so it is the final authority. `btree_gist` allows mixing integer equality with range overlap in one GiST index.
- **Code:** `bookings_no_room_overlap`, `bookings_no_user_overlap` in `01-schema.sql`; error mapping in `createBooking()`.
- **Example:** Test "BR5: two simultaneous requests for the same slot, exactly one wins" → one 201, one `409 slot_taken`.

### 17. Why store time as a range, and what does `[)` mean?
- **Short answer:** One `tstzrange` value represents the whole interval, can be indexed and compared with `&&`; `[)` means start included, end excluded.
- **Explanation:** Half-open intervals let consecutive bookings touch without overlapping: `[10:00, 11:00)` and `[11:00, 12:00)` share no instant. Range functions `lower()`, `upper()` give the bounds; `tstzrange(a, b)` builds one; CHECKs forbid empty or infinite ranges.
- **Code:** `INSERT … tstzrange($4, $5, '[)')` in `insertBooking()`; CHECK on `period` in `01-schema.sql`.
- **Example:** In the BR5 test a 14:30–15:30 booking is rejected next to a 14:00–15:00 booking, but 15:00–16:00 is accepted.

### 18. How do you handle time zones?
- **Short answer:** The API uses local library time; the database stores instants; PostgreSQL converts between them using the session time zone, set for every connection.
- **Explanation:** `db.js` creates the pool with `options: -c timezone=<APP_TIMEZONE>`. Then `($1::date + $2::time)::timestamptz` interprets a local date and time in that zone, and `to_char()` formats back to local text. Daylight saving is handled by PostgreSQL. Clients never compute time zones; `GET /opening-hours` even returns the library's `today` and `now_time`.
- **Code:** `src/backend/db.js`, `src/backend/config.js` (`timeZone`), view `booking_details`.
- **Example:** A booking for 2026-12-14 09:30 in Europe/Prague is stored as 08:30 UTC and returned as `"start_time": "09:30"`.

### 19. How are transactions and locks used?
- **Short answer:** Every multi-step change runs in `transaction()`; row locks (`FOR UPDATE`) serialise changes of the same user or booking; an advisory lock serialises the sweep.
- **Explanation:** `transaction(work)` gets one client, runs `BEGIN`, calls `work(client)`, and `COMMIT`s or `ROLLBACK`s on any error. Booking creation locks the user row first, so two parallel requests of one student cannot both pass the weekly quota. Check-in, release and cancel lock the booking row. `pg_advisory_xact_lock(724001)` lets only one sweep run at a time, which fixed an observed deadlock.
- **Code:** `src/backend/db.js`, `insertBooking()`, `lockByCode()`, `sweep()`.
- **Example:** Closure creation inserts the closure and cancels the overlapping bookings in one transaction; if the cancellation failed, the closure would not exist either.

## Business logic

### 20. What happens when a student creates a booking? (Walk through the rules.)
- **Short answer:** Slot shape, opening hours, timing, closures, capacity, active room, ban and weekly quota are checked in one transaction; then the INSERT is guarded by the exclusion constraints.
- **Explanation:** Order: `validateSlotShape` (BR1/BR2, before the transaction), `sweep`, lock user, room exists and active (BR9), `checkCapacity` (BR8), `checkOpeningHours` (BR3), local→instant conversion, `checkTiming` (BR4), closure overlap (BR7), for students `assertNotBanned` (BR11) and `checkWeeklyQuota` (BR10), INSERT (BR5/BR6 by constraints, BR21 code).
- **Code:** `createBooking()` and `insertBooking()` in `src/backend/services/bookings.js`; `docs/DEVELOPER_GUIDE.md` section 11.
- **Example:** A 3-person booking in the 1-person Focus Booth → `400 capacity_exceeded` before anything is written.

### 21. How does the weekly quota work?
- **Short answer:** A student may book at most 360 minutes per ISO week (Monday–Sunday, local time); cancelled bookings do not count.
- **Explanation:** `weeklyMinutes()` sums `upper(period) - lower(period)` in minutes for the user's non-cancelled bookings whose start is in the same `date_trunc('week', …)` as the requested date. `checkWeeklyQuota(used, requested)` throws `409 weekly_quota_exceeded` with the remaining minutes. Admins are exempt (BR12). The user-row lock prevents a race between two parallel requests.
- **Code:** `weeklyMinutes()` in `services/bookings.js`, `checkWeeklyQuota()` in `services/slots.js`.
- **Example:** 330 minutes used + a 60-minute request → "Weekly limit is 6 hours; you have 30 minutes left in that week" (unit test).

### 22. Explain check-in, no-shows and the ban.
- **Short answer:** Check-in is possible from 10 minutes before to 15 minutes after the start; a missed check-in becomes a no-show (strike); 3 strikes in 30 days block booking for 7 days after the latest.
- **Explanation:** `checkInWindow()` closes 15 minutes after the later of start and creation (walk-ins get a fair window) and never after the end. `sweep()` applies the same rule in SQL. `loadStanding()` loads no-show start times within 30 days and `computeStanding()` returns the strikes and `banned_until`. `assertNotBanned()` throws `403 booking_banned` with a readable local date.
- **Code:** `services/checkin.js`, `services/lifecycle.js` (`sweep`, `loadStanding`), `services/penalties.js`.
- **Example:** Demo user `sam` has three no-shows in the last 9 days, so booking is refused until 7 days after the most recent one.

### 23. How do you make sure no-shows are detected if nobody triggers anything?
- **Short answer:** `sweep()` runs every 60 seconds on a timer and also right before every request that depends on fresh status.
- **Explanation:** The timer in `server.js` covers idle periods. The lazy call before booking creation, lists, standing and the door panel guarantees users never see stale status even between timer ticks. The sweep is idempotent (running it twice changes nothing) and protected by an advisory lock.
- **Code:** `setInterval(...)` in `src/backend/server.js`; `await sweep()` in `services/bookings.js` and `routes/panel.js`.
- **Example:** In the integration test a booking that started 20 minutes ago appears as `no_show` immediately in `GET /me/bookings`, without waiting for the timer.

### 24. What happens to bookings when an admin creates a closure?
- **Short answer:** All active bookings that overlap the closure (in that room, or in every room for a library-wide closure) are cancelled with reason `closure` in the same transaction, and the owners are notified.
- **Explanation:** One `UPDATE bookings … FROM closures c WHERE … b.period && tstzrange(c.starts_at, c.ends_at)` does it. Later, `insertBooking()` rejects new bookings that overlap a closure (`409 room_closed`), availability shows the closure, and the door panel shows "Closed".
- **Code:** `router.post('/closures', …)` in `src/backend/routes/schedule.js`.
- **Example:** Integration test BR17: a booking inside the closure is cancelled (`cancelled_bookings: 1`), a booking outside it stays `booked`.

## Dependencies and application lifecycle

### 25. How are dependencies managed?
- **Short answer:** With npm: versions in `package.json`, exact versions in `package-lock.json`, installed in Docker by `npm ci --omit=dev`.
- **Explanation:** There are 8 runtime dependencies (express, zod, jsonwebtoken, pg, helmet, cors, cookie-parser, express-rate-limit) and no dev dependencies; tests use built-in Node modules. `npm ci` installs exactly the lock file and fails if it does not match. The frontend has no dependencies at all.
- **Code:** `src/backend/package.json`, `src/backend/package-lock.json`, `src/backend/Dockerfile`.
- **Example:** helmet was pinned to `^8.3.1` because helmet 9 requires a newer Node.js than version 20 used during local checks.

### 26. What happens when the application starts and stops?
- **Short answer:** It waits for PostgreSQL, optionally seeds demo data, starts the sweep timer and the HTTP server; on SIGTERM it stops the timer, closes the server and the pool.
- **Explanation:** Docker starts `db` first and `app` once the `pg_isready` health check passes. `waitForDatabase()` still retries up to 20 times. `seedDemoData()` runs only on an empty database with a demo password. Graceful shutdown lets running requests finish before the process exits.
- **Code:** `main()` and `shutdown()` in `src/backend/server.js`; `depends_on … service_healthy` in `docker/docker-compose.yaml`.
- **Example:** `docker compose down` sends SIGTERM; the log shows no errors because the pool is closed cleanly.

## Validation and error handling

### 27. Where and how is input validated?
- **Short answer:** At the API boundary with zod in every route, again by business rules in the services, and finally by database constraints.
- **Explanation:** Three layers of defence: format (zod: types, regexes, real dates, lengths), meaning (services: opening hours, capacity, quota), and integrity (database: CHECK, UNIQUE, foreign keys, exclusion). The frontend also validates for convenience (e.g. 6-character code on the panel), but the server never trusts it.
- **Code:** `src/backend/validation.js`, schemas at the top of each route file, `services/slots.js`, `01-schema.sql`.
- **Example:** Opening hours with `opens_at: "08:15"` → 400 from the route (BR20 grid); `closes_at` before `opens_at` would also be stopped by the table CHECK.

### 28. How are errors handled and reported?
- **Short answer:** Expected errors are thrown as `ApiError(status, code, message)`; one error handler sends `{code, message}`; unexpected errors become 500 `generic` and are logged.
- **Explanation:** Helper constructors (`badRequest`, `notFound`, `conflict`, …) keep status codes consistent. PostgreSQL errors that represent rules are translated by SQLSTATE (`23P01`, `23505`, `23503`). Internal details are never sent to the client. The frontend turns `ApiError` codes into messages with `errorText()` and shows them with `showError()`.
- **Code:** `src/backend/errors.js`, `createBooking()`, `deleteRoom()`, `src/frontend/js/messages.js`.
- **Example:** Two students click the same slot; the slower one sees "This room is already booked at that time" and the timelines reload.

## Security

### 29. How do you handle authentication and security?
- **Short answer:** scrypt password hashes, a signed JWT in an HttpOnly SameSite cookie, role checks per route, rate limits, helmet headers, parameterised SQL and a restricted database role.
- **Explanation:** Passwords: random salt, constant-time comparison, and a dummy check for unknown e-mails so timing reveals nothing. Sessions: HS256 JWT with purpose `session`; the user is reloaded on every request, so role changes apply at once. Password reset: a JWT bound to a hash of the current password hash, so it is single-use; forgot-password always returns 204. The DB role cannot change the schema. Secrets live only in `docker/.env`, which Git ignores.
- **Code:** `services/password.js`, `services/tokens.js`, `middleware/auth.js`, `routes/auth.js`, `app.js`, `02-app-role.sh`.
- **Example:** Test A3: a used reset link returns `400 invalid_token`.

## Testing

### 30. How did you test the project?
- **Short answer:** 30 automated tests with `node:test`: 11 unit tests for the pure rules and 19 integration tests over HTTP; all 30 pass. Plus manual end-to-end checks in the browser.
- **Explanation:** Unit tests pass fixed times so boundaries are exact. Integration tests go through nginx, Express and PostgreSQL like the browser, create their own users and rooms, and set all-day opening hours temporarily so they work at any hour. They cover authorisation, validation, each booking rule, concurrency, the panel, closures and admin CRUD.
- **Code:** `src/backend/test/unit/*.test.js`, `src/backend/test/api/*.test.js`, `docs/TEST_REPORT.md`.
- **Example:** `docker compose exec -T app npm test` → `tests 30, pass 30, fail 0`.

### 31. How do you test concurrency?
- **Short answer:** The BR5 test sends two booking requests for the same slot at the same time with `Promise.all` and expects exactly one success.
- **Explanation:** Two different students are used (so the user lock does not serialise them); both requests reach the database in parallel. The result must be one `201` and one `409 slot_taken`. This test also exposed a real problem: parallel sweeps could deadlock, which was fixed with an advisory lock.
- **Code:** test "BR5: two simultaneous requests…" in `src/backend/test/api/bookings.test.js`; `SWEEP_LOCK` in `services/lifecycle.js`.
- **Example:** `assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])`.

## Docker

### 32. What does Docker Compose do in your project?
- **Short answer:** It defines and starts four containers — two nginx servers, the Node.js app and PostgreSQL — with networking, environment variables, a health check and a data volume.
- **Explanation:** Containers reach each other by service name (`app`, `db`). Only ports 8080, 8081 and the database on `127.0.0.1` are published. Required secrets use `${VAR:?}`, so Compose refuses to start without them. The database volume keeps data between restarts; `down -v` deletes it and re-runs the init scripts. The images run on Apple Silicon (arm64) and x86.
- **Code:** `docker/docker-compose.yaml`, `docker/.env.example`, `src/backend/Dockerfile`, `docker/nginx/*.conf`.
- **Example:** `docker compose up --build -d` from a clean checkout plus a copied `.env` is the whole installation.

## Reference comparison, limitations and future work

### 33. How does StudySpace compare to the reference project?
- **Short answer:** Same stack and architecture, similar size (≈3,900 vs ≈3,850 lines, 27 vs 24 endpoints, 7 vs 6 tables), different domain, and somewhat richer time-based rules and more tests (30 vs 16).
- **Explanation:** The reference is a car park with payments: pricing, discounts, a session lifecycle and a barrier. StudySpace has equivalent kinds of logic — time arithmetic, validity windows, a lifecycle, locked transactions and a kiosk — plus database-enforced overlap rules and penalties. The code was written from scratch; only conventions were kept.
- **Code:** `docs/COMPLEXITY_COMPARISON.md`, `docs/REFERENCE_PROJECT_ANALYSIS.md`.
- **Example:** The reference's barrier decision table corresponds to `panelState()` in StudySpace.

### 34. What are the limitations and what would you improve?
- **Short answer:** No recurring bookings, waiting list, real e-mail, university SSO, CI or browser tests; utilisation ignores closures; no-shows on an idle server can appear up to a minute late.
- **Explanation:** These were left out to keep a semester-sized scope. Improvements in order of value: CI running the test suite on every push; a real mail gateway behind `mailer.js`; SSO instead of local passwords; recurring bookings for study groups; a waiting list that offers freed slots; subtracting closures in the utilisation report; Playwright tests for the UI.
- **Code:** "Known limitations" in `README.md`; `docs/COMPLEXITY_COMPARISON.md` section 6.
- **Example:** Replacing `send()` in `services/mailer.js` is the only change needed for real e-mails, thanks to the Gateway stub.

---

## The ten most important files to study

| # | File | Why |
|---|---|---|
| 1 | `docker/postgres/initdb/01-schema.sql` | Tables, constraints, exclusion constraints, view — the foundation of every rule |
| 2 | `src/backend/services/bookings.js` | `createBooking` / `insertBooking`: all booking rules in one transaction; cancellation |
| 3 | `src/backend/services/lifecycle.js` | `sweep`, `checkIn`, `release`: the state machine over time |
| 4 | `src/backend/services/slots.js` | Pure rules BR1–BR4, BR8, BR10 |
| 5 | `src/backend/services/checkin.js` | `checkInWindow` and `panelState` |
| 6 | `src/backend/app.js` | Middleware order, rate limits, router mounting, error handler |
| 7 | `src/backend/db.js` | Pool with time zone, `transaction()` |
| 8 | `src/backend/errors.js` and `validation.js` | Error format and input validation |
| 9 | `src/frontend/js/pages/home.js` with `components/room-timeline.js` | The main user flow in the browser |
| 10 | `src/backend/test/api/bookings.test.js` | How the rules are proven, including concurrency |

Read them in this order: schema first (what must always be true), then the services (how rules are applied), then the entry points (how requests get there), then the tests (how it is proven).
