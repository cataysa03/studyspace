# Developer guide

This guide explains how StudySpace works on the inside, so that you can change it and defend it in an exam. Basic concepts are explained first; the advanced details follow. Paths are relative to the repository root.

Related documents: [`ARCHITECTURE.md`](ARCHITECTURE.md) (structure and decisions), [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md) (schema), [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) (requirements FR1–FR19, rules BR1–BR21), [`openapi.yaml`](openapi.yaml) (API contract).

---

## 1. Basic ideas in plain words

- **Client and server.** The browser (client) shows pages and sends requests. The Node.js program (server) checks the requests, applies the rules and talks to the database. They exchange **JSON** over **HTTP**.
- **REST API.** Every operation is an HTTP method on a URL, for example `POST /bookings` creates a booking and `GET /me/bookings` lists your bookings. The full list is in `docs/openapi.yaml`.
- **Middleware.** In Express, a request flows through a chain of functions. Each one may change the request, stop it with an error, or pass it on with `next()`.
- **Transaction.** A group of SQL statements that succeed or fail together. If anything goes wrong in the middle, PostgreSQL undoes all of it (ROLLBACK).
- **Constraint.** A rule declared in the database that PostgreSQL itself enforces for every write, no matter which program writes.
- **Range type.** PostgreSQL can store an interval of time as one value (`tstzrange`) and compare intervals with operators such as `&&` ("overlaps").
- **Pure function.** A function whose result depends only on its arguments and that has no side effects (no database, no clock, no network). Pure functions are easy to test.
- **Web Component.** A custom HTML tag (for example `<room-timeline>`) implemented by a JavaScript class that extends `HTMLElement`.

---

## 2. Directory overview

| Path | What it contains |
|---|---|
| `docker/docker-compose.yaml` | The four services: `frontend-server`, `backend-server`, `app`, `db` |
| `docker/.env.example` | Template for `docker/.env` (all configuration and secrets) |
| `docker/nginx/frontend.conf` | Serves `src/frontend` as static files on port 8080 |
| `docker/nginx/backend.conf` | Proxies `/api/` on port 8081 to the Node.js app |
| `docker/postgres/initdb/` | `01-schema.sql` (tables, constraints, view, reference data), `02-app-role.sh` (restricted role) |
| `src/backend/` | Node.js API: `server.js`, `app.js`, `config.js`, `db.js`, `errors.js`, `validation.js`, `seed.js`, `Dockerfile` |
| `src/backend/middleware/` | `auth.js`: who is the user, role checks |
| `src/backend/routes/` | HTTP endpoints, one file per area: `auth`, `rooms`, `schedule`, `bookings`, `panel`, `stats` |
| `src/backend/services/` | Business logic: pure rule modules and database-backed use cases |
| `src/backend/test/unit/` | Unit tests of the pure rule modules |
| `src/backend/test/api/` | Integration tests over HTTP (`support.js` holds the test client) |
| `src/frontend/*.html` | Pages: `home`, `sign_in`, `sign_up`, `forgot_password`, `reset_password`, `account`, `dashboard`, `door_panel`, plus `index` (redirect) |
| `src/frontend/js/` | Shared modules (`api.js`, `dom.js`, `format.js`, `messages.js`, `layout.js`, `config.js`) |
| `src/frontend/js/components/` | Web Components: `site-header`, `site-footer`, `room-timeline` |
| `src/frontend/js/pages/` | One script per page |
| `src/frontend/css/` | `tokens.css` (design tokens), `base.css`, `components.css`, `pages.css`, imported by `main.css` |
| `docs/` | All documentation, the OpenAPI contract and screenshots |

## 3. The important modules and classes

| Module / class | Role |
|---|---|
| `server.js` | Entry point. `waitForDatabase()`, seeding, sweep timer, `app.listen`, graceful shutdown |
| `app.js` | Builds the Express app: helmet, CORS, JSON parser, cookie parser, `loadUser`, rate limiters, routers, 404 handler, `errorHandler` |
| `config.js` | Reads environment variables once and validates the time zone |
| `db.js` | `pool` (with the library time zone), `query(text, params)`, `transaction(work)` |
| `errors.js` | **class `ApiError`** (status, code, message), helper constructors (`badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`), PostgreSQL error codes `PG`, `errorHandler` |
| `validation.js` | `parse(schema, data)` and shared zod schemas (`localDate`, `localTime`, `email`, `bookingCode`, …) |
| `middleware/auth.js` | `loadUser` (reads the cookie, sets `req.user`), `requireUser`, `requireAdmin`, `isAdmin` |
| `services/policy.js` | All numeric policy constants in one place |
| `services/slots.js` | Pure: `toMinutes`, `validateSlotShape` (BR1, BR2), `checkOpeningHours` (BR3), `checkTiming` (BR4), `checkCapacity` (BR8), `checkWeeklyQuota` (BR10) |
| `services/penalties.js` | Pure: `computeStanding`, `assertNotBanned` (BR11) |
| `services/checkin.js` | Pure: `checkInWindow` (BR14), `panelState` (door-panel decision) |
| `services/utilisation.js` | Pure: `openMinutesBetween`, `utilisationPercent` |
| `services/bookingCode.js` | `generateCode()` with `crypto.randomInt` (BR21) |
| `services/password.js` | `hashPassword`, `verifyPassword`, `burnVerification` (scrypt) |
| `services/tokens.js` | Session and reset JWTs |
| `services/mailer.js` | E-mail stub (logs to the console) |
| `services/rooms.js` | Room queries and CRUD, `openingHoursOf(db, date)`, `availability(roomKey, date)` |
| `services/bookings.js` | `createBooking`, `cancelBooking`, `listMyBookings`, `listBookings`, `getStanding`, `weeklyMinutes` |
| `services/lifecycle.js` | `sweep`, `loadStanding`, `checkIn`, `release` |
| Frontend **class `ApiError`** (`js/api.js`) | Same idea as the backend class; thrown for every non-2xx response |
| Frontend `api` object (`js/api.js`) | Facade with one method per endpoint |
| **class `RoomTimeline`** | `<room-timeline>`: renders a day of 30-minute cells, emits `slotselect` |
| **class `SiteHeader`**, **`SiteFooter`** | Navigation depending on the role; footer |
| **class `Client`** (`test/api/support.js`) | Test HTTP client that keeps the session cookie |

## 4. Why these technologies

| Technology | Why |
|---|---|
| Node.js 22 + Express 5 | Same as the reference (comparability). Express 5 forwards errors from `async` handlers to the error handler automatically, so routes need no `try/catch` |
| PostgreSQL 16 | Range types, exclusion constraints, advisory locks and time-zone conversion solve the hardest parts of a booking system inside the database |
| `pg` without an ORM | Those features are used directly in SQL, which is easy to read and to explain |
| zod | Declarative validation; one schema both checks and converts input (e.g. trims and upper-cases codes) |
| JWT cookie + scrypt | Stateless sessions; scrypt is a memory-hard password hash built into Node.js |
| helmet, cors, express-rate-limit | Standard security headers, cross-origin access for the frontend, brute-force protection |
| Vanilla JS + Web Components | No build step; the browser runs the source directly; matches the reference |
| nginx | Serves static files efficiently and acts as reverse proxy for the API |
| Docker Compose | One command starts the same environment on every machine, including Apple Silicon |
| `node:test` | Built into Node.js; no test dependencies |

## 5. How the application starts

1. `docker compose up --build -d` (in `docker/`) builds the `app` image from `src/backend/Dockerfile` (`npm ci --omit=dev`, runs as user `node`).
2. The `db` container starts. On an **empty** volume it runs `01-schema.sql` and then `02-app-role.sh`. The `app` service waits for the `db` health check (`pg_isready`).
3. `server.js` runs `main()`:
   - `waitForDatabase()` retries `SELECT 1` up to 20 times;
   - `seedDemoData()` (in `seed.js`) inserts demo users, rooms and bookings if enabled and the database has no users;
   - `setInterval(sweep, 60 000)` starts the lifecycle timer;
   - `app.listen(3000)`.
4. nginx on 8080 serves the pages; nginx on 8081 forwards `/api/*` to `app:3000`.
5. On `SIGTERM` (for example `docker compose down`) the timer is stopped, the HTTP server closes and the pool ends.

## 6. How data flows through a request

```
browser  ──fetch──▶  nginx :8081  ──▶  Express middleware  ──▶  route  ──▶  service  ──▶  db.js  ──▶  PostgreSQL
   ▲                                                                                                     │
   └──────────────────────────── JSON (or {code, message} on error) ◀────────────────────────────────────┘
```

1. `helmet` adds security headers; `cors` allows the frontend origin with credentials.
2. `express.json()` parses the body (max 50 kB); `cookieParser()` reads cookies.
3. `loadUser` turns the session cookie into `req.user` (or `null`).
4. A rate limiter runs for `/auth/*` and the door-panel actions.
5. The route validates `req.params`, `req.query` and `req.body` with `parse(schema, …)`; invalid input throws `ApiError(400, 'validation', …)`.
6. The route calls a service, which applies the rules and runs SQL, usually in `transaction()`.
7. The route sends JSON. Any thrown error reaches `errorHandler`, which sends `{code, message}`.

## 7. How errors are handled

- **Expected errors** (wrong input, a broken rule, missing rights) are thrown as `ApiError` with an HTTP status and a stable `code`, for example `conflict('slot_taken', '…')` → `409 {"code":"slot_taken", …}`.
- **Database errors** that express a rule are translated: `23P01` (exclusion) → `slot_taken` / `double_booking` in `createBooking()`; `23503` (foreign key) → `room_in_use` in `deleteRoom()`; `23505` (unique) → `user_exists`, `room_code_exists`, or a retry for a booking-code collision.
- **Body parser errors** (bad JSON, body too large) → `400 validation`.
- **Unexpected errors** are logged with `console.error` and returned as `500 {"code":"generic"}` without internal details.
- Because Express 5 catches rejected promises, a `throw` inside an `async` route is enough.
- In the **frontend**, `request()` in `js/api.js` throws an `ApiError` for every non-2xx response and for network failures (`code: 'network'`). `errorText()` in `js/messages.js` turns it into a readable message, which `showError()` puts in an alert box.

## 8. How dependencies are managed

- Backend dependencies are declared in `src/backend/package.json` and locked in `package-lock.json`. The Docker image installs them with `npm ci --omit=dev` (exact versions from the lock file). There are no devDependencies.
- The frontend has **no** dependencies and no build step.
- Inside the backend there is no DI container. Modules `require` each other. Functions that run SQL take a `db` argument when they must work both with the pool and inside a transaction (`openingHoursOf(db, date)`, `weeklyMinutes(db, userKey, date)`, `loadStanding(db, userKey)`).

## 9. How the database works for the application

- The pool connects as `studyspace_app` and sets the session time zone to `APP_TIMEZONE`. Thanks to that, `($1::date + $2::time)::timestamptz` turns a local date and time into an instant, and `to_char(…)` turns an instant back into local text.
- Every booking response comes from the view `booking_details`, which adds local `date`, `start_time`, `end_time` and the room and user names.
- Overlaps are prevented by the two exclusion constraints; the application only translates the error.
- Details: [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md).

## 10. How business logic is executed

The rules are split into two kinds:

1. **Pure checks** in `services/slots.js`, `penalties.js`, `checkin.js`. They receive values (minutes, dates, a `now`) and either return a result or throw an `ApiError`.
2. **Use cases** in `services/bookings.js` and `services/lifecycle.js`. They load the values from the database inside a transaction, call the pure checks, and write the result.

The time-driven part of the lifecycle is `sweep()`: one SQL `UPDATE` marks expired `booked` bookings as `no_show`, another marks finished `checked_in` bookings as `completed`.

---

## 11. Walkthrough 1: a student books a room

**Scenario:** Alex opens *Find a room*, clicks a free 13:00 cell of the Lovelace Seminar Room for tomorrow, chooses 15:00 as the end and confirms.

### Frontend

1. **`src/frontend/js/pages/home.js` → `loadRooms()`** calls `api.rooms(filter)` and, for each room, `api.availability(room_key, date)`. Each room card contains a `<room-timeline>`; `renderTimeline(card)` sets its `data` property (opening hours, bookings, closures, current time).
2. **`src/frontend/js/components/room-timeline.js` → `RoomTimeline.render()`** draws one `<button class="slot slot--free">` per free 30-minute cell. `cellState()` decides `closed`, `booked`, `past` or `free`. Clicking a free cell dispatches a bubbling `CustomEvent('slotselect', { detail: { start: '13:00' } })`.
3. **`home.js`** listens with `document.addEventListener('slotselect', …)` and calls **`openBooking(roomKey, '13:00')`**. It checks `currentUser()`; for a visitor it shows a sign-in prompt instead of the form. For a student it fills the start list with the free cells and calls **`fillEndOptions()`**, which uses **`latestEnd()`** to offer ends up to 3 hours, the closing time or the next booking, whichever comes first. The `<dialog>` opens with `showModal()`.
4. On submit, the handler builds `{room_key, date, start_time, end_time, attendees, purpose}` and calls **`api.createBooking(payload)`** inside `busy(form, …)` (which disables the form while waiting).
5. **`src/frontend/js/api.js` → `request('POST', '/bookings', body)`** sends the JSON with `credentials: 'include'`, so the HttpOnly session cookie goes along.

### Backend

6. **`app.js`**: helmet, CORS, JSON parsing, cookies, then **`loadUser`** (`middleware/auth.js`) verifies the JWT with `readSessionToken()` and loads the user row into `req.user`.
7. **`routes/bookings.js` → `POST /bookings`**: `requireUser` rejects visitors with 401. `parse(createSchema, req.body)` validates types and formats (`localDate` rejects 30 February, `localTime` accepts `24:00`). Then it calls **`bookings.createBooking(req.user, input)`**.
8. **`services/bookings.js` → `createBooking()`**:
   - **`validateSlotShape()`** (BR1, BR2): 13:00 and 15:00 are on the 30-minute grid; 120 minutes is between 30 and 180.
   - **`sweep()`**: brings no-show statuses up to date, so the ban check below is correct.
   - Calls **`insertBooking()`** inside a retry loop (at most 3 attempts, for code collisions).
9. **`insertBooking()`** runs everything in **`transaction()`** (`db.js`):
   1. `SELECT 1 FROM users WHERE user_key = $1 FOR UPDATE` locks Alex's user row. A second parallel request from Alex waits here, so both cannot pass the quota check.
   2. Loads the room; missing → 404; inactive → `409 room_inactive` (BR9).
   3. **`checkCapacity()`** (BR8).
   4. **`openingHoursOf(db, date)`** and **`checkOpeningHours()`** (BR3).
   5. Converts local times to instants in SQL: `($1::date + $2::time)::timestamptz`.
   6. **`checkTiming()`** (BR4): not in an earlier slot, at most 14 days ahead.
   7. Looks for an overlapping closure of the room or the whole library → `409 room_closed` (BR7).
   8. For students only (BR12): **`loadStanding()`** + **`assertNotBanned()`** (BR11), then **`weeklyMinutes()`** + **`checkWeeklyQuota()`** (BR10).
   9. `INSERT INTO bookings … tstzrange($4, $5, '[)') …` with a new **`generateCode()`**.
   10. Reads the new row back from `booking_details` and commits.
10. If the INSERT violates an exclusion constraint, PostgreSQL raises `23P01`, the transaction rolls back, and `createBooking()` throws `409 double_booking` (constraint `bookings_no_user_overlap`) or `409 slot_taken`.
11. On success, **`mailer.bookingConfirmed()`** logs the confirmation and the route answers `201` with the booking.

### Back in the browser

12. `home.js` hides the form, shows the booking code and summary, and calls `loadRooms()` so the timeline shows the new booking. If the answer was `slot_taken` (someone was faster), it shows the server message and reloads the timelines.

## 12. Walkthrough 2: check-in at the door panel

**Scenario:** the tablet at room G-02 shows `door_panel.html?room=G-02`. Alex arrives at 09:55 for a 10:00 booking and types the code.

1. **`src/frontend/js/pages/door-panel.js`** reads `room` from the URL, loads the library time zone with `api.openingHours()`, then calls **`refresh()`** every 15 seconds (`REFRESH_MS`) and `tickClock()` every second.
2. **`refresh()`** calls `api.panel('G-02')` → **`GET /panel/G-02`** in **`routes/panel.js`**:
   - `lifecycle.sweep()` first;
   - loads the room, the library clock (`now()`, today, the local time), today's opening hours, a closure in effect, and today's active bookings from `booking_details`;
   - calls the pure **`panelState()`** (`services/checkin.js`), which returns `check_in_open` because **`checkInWindow()`** says the window opened at 09:50;
   - answers with the room, the state, `check_in_closes_at`, and the current and upcoming bookings reduced by **`publicBooking()`** to times, status and attendee count (no names, e-mails or codes).
3. `render(panel)` shows the amber "Check in now" status with a countdown.
4. Alex types the code and presses *Check in*. The submit handler checks the format (6 characters) and calls **`api.checkIn('G-02', code)`** → **`POST /panel/G-02/check-in`**.
5. **`app.js`** applies the panel rate limiter (per IP, 1-minute window) before the route.
6. **`routes/panel.js`** validates the room code and the booking code (`roomCode`, `bookingCode` schemas upper-case them) and calls **`lifecycle.checkIn(roomCode, code)`**.
7. **`services/lifecycle.js` → `checkIn()`** runs in a transaction:
   - **`lockByCode()`** selects the booking by room code **and** booking code with `FOR UPDATE OF b`. A code from another room gives the same `404 invalid_booking_code` as a wrong code, so the panel never reveals that a code exists elsewhere.
   - `checked_in` → `409 already_checked_in`; any status other than `booked` → `409 booking_not_active`.
   - **`checkInWindow()`** → `too_early` gives `409 check_in_closed` with the opening time; `closed` gives `409 check_in_closed`.
   - `UPDATE bookings SET status = 'checked_in', checked_in_at = now()`.
8. The panel shows "Welcome! Checked in until 12:00." and refreshes to the red **In use** state.
9. **Release:** if Alex leaves at 11:00 and presses *Release*, **`release()`** sets the status to `completed` and shortens the period to `[10:00, 11:00)`. Because completed bookings are excluded from the exclusion constraints, 11:00–12:00 is immediately bookable by others.
10. **No-show:** if nobody checks in by 10:15, the next `sweep()` (timer or any request) sets the status to `no_show`, which counts as a strike in `loadStanding()`.

## 13. Walkthrough 3: an admin closes a room

**Scenario:** the admin closes room 1-01 tomorrow 09:00–13:00 for maintenance; a student had booked 10:00–11:00.

1. **`src/frontend/js/pages/dashboard.js`** (Closures tab) sends `api.createClosure({ room_key, starts_at: '…T09:00', ends_at: '…T13:00', reason })`.
2. **`routes/schedule.js` → `POST /closures`**: `requireAdmin`, then `parse(closureSchema, …)` (local date-times, end after start, reason required).
3. In one **`transaction()`**:
   - checks that the room exists (404 otherwise; `room_key: null` means the whole library);
   - inserts the closure, converting local date-times with `$2::timestamp::timestamptz` (session time zone);
   - `UPDATE bookings b SET status = 'cancelled', cancel_reason = 'closure', cancelled_by = <admin> … WHERE b.status IN ('booked','checked_in') AND (c.room_key IS NULL OR b.room_key = c.room_key) AND b.period && tstzrange(c.starts_at, c.ends_at)`;
   - reads the cancelled bookings from `booking_details`.
4. After the commit, **`mailer.bookingCancelled()`** is called for each affected booking, and the route answers `201` with the closure and `cancelled_bookings: 1`.
5. From now on `insertBooking()` finds the closure and rejects new bookings in that period with `409 room_closed`; `availability()` returns the closure so the timeline shows grey cells; the door panel shows **Closed** during the closure.

## 14. How the automated tests work

- **Runner:** `npm test` runs `node --test --test-concurrency=1 test/unit/*.test.js test/api/*.test.js`.
- **Unit tests** import the pure modules directly and pass fixed dates as `now`. Example: in `test/unit/rules.test.js`, `checkInWindow(booking, at('09:50')).state` must be `'open'` and `at('10:15')` must be `'closed'`.
- **Integration tests** use the `Client` class from `test/api/support.js`. It wraps `fetch`, stores the `studyspace_session` cookie from `Set-Cookie` and sends it with later requests, like a browser. Helpers create a fresh student (`newStudent()`), sign in the demo admin (`admin()`), create rooms (`createRoom()`) and read the server clock (`clock()`), so tests do not depend on the machine's time zone.
- `test/api/bookings.test.js` sets all-day opening hours in a `before` hook and restores the original hours in `after`, so the tests pass at any time of day. Past no-shows are inserted with SQL fixtures (`insertPastBooking()`, using `db.js`), because the API would correctly refuse them.
- The concurrency test sends two `POST /bookings` with `Promise.all` and expects exactly one `201` and one `409`.

Run them with `docker compose exec -T app npm test` (see [`TEST_REPORT.md`](TEST_REPORT.md)).

## 15. Common changes

| Task | Where |
|---|---|
| Change a limit (slot length, quota, grace period, ban length) | `src/backend/services/policy.js`; the maximum length is also used by the booking dialog (`MAX_MINUTES` in `src/frontend/js/pages/home.js`) |
| Add an endpoint | A route in `src/backend/routes/`, logic in `services/`, an entry in `docs/openapi.yaml`, a method in `src/frontend/js/api.js`, a test in `test/api/` |
| Add an error code | Throw `conflict('new_code', 'message')`; document it in `openapi.yaml`; add text in `js/messages.js` if needed |
| Change the schema | `docker/postgres/initdb/01-schema.sql`, then `docker compose down -v` and `up --build -d` |
| Real e-mail | Replace `send()` in `services/mailer.js` |
| Different time zone | `APP_TIMEZONE` in `docker/.env` |
