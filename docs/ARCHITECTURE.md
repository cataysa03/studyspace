# Architecture and design decisions

This document explains how StudySpace is built and why. The requirements and business rules (BR1–BR21) are in [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md), the schema in [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md), and code walkthroughs in [`DEVELOPER_GUIDE.md`](DEVELOPER_GUIDE.md).

## 1. Overview

StudySpace is a **three-tier web application**:

| Tier | Technology | Runs in |
|---|---|---|
| Presentation | Static HTML, CSS and ES modules with Web Components | `frontend-server` (nginx, port 8080) |
| Application | Node.js 22 + Express 5 REST API | `app` container, reached through `backend-server` (nginx, port 8081, path `/api/`) |
| Data | PostgreSQL 16 | `db` container (published only on `127.0.0.1:5442`) |

All four containers are defined in [`docker/docker-compose.yaml`](../docker/docker-compose.yaml) and start with one command.

```mermaid
flowchart LR
  B["Browser<br/>(student, admin, door-panel tablet)"]
  subgraph Docker Compose: studyspace
    FE["frontend-server<br/>nginx :8080<br/>static files"]
    BE["backend-server<br/>nginx :8081<br/>/api/ → app:3000"]
    APP["app<br/>Node 22 + Express 5"]
    DB[("db<br/>PostgreSQL 16")]
  end
  B -- "HTML, CSS, JS" --> FE
  B -- "fetch() JSON + session cookie" --> BE
  BE -- "proxy_pass" --> APP
  APP -- "pg Pool (role studyspace_app)" --> DB
```

The browser loads pages from port 8080 and calls the API on port 8081. The API is a different origin, so it answers with CORS headers for the frontend origin and accepts the session cookie (`credentials: 'include'`).

## 2. Backend layers

A request passes through four layers. Each layer only calls the layer below it.

```mermaid
flowchart TB
  M["1 · Middleware (app.js)<br/>helmet · cors · json · cookies · loadUser · rate limits"]
  R["2 · Routes (routes/*.js)<br/>HTTP, zod validation, authorisation, response shape"]
  S["3 · Services (services/*.js)<br/>business rules, transactions, lifecycle"]
  D["4 · Data access (db.js)<br/>pg Pool, query(), transaction()"]
  M --> R --> S --> D
  S -. "pure rule modules<br/>slots · penalties · checkin · utilisation · policy · bookingCode" .- P(( ))
```

| Layer | Files | Responsibility |
|---|---|---|
| Entry point | `server.js` | Waits for the database, seeds demo data, starts HTTP, starts the sweep timer, graceful shutdown |
| Middleware | `app.js`, `middleware/auth.js` | Security headers, CORS, body parsing, cookie parsing, loading `req.user`, rate limits, 404, error handler |
| Routes (controllers) | `routes/auth.js`, `rooms.js`, `schedule.js`, `bookings.js`, `panel.js`, `stats.js` | Parse and validate input with zod (`validation.js`), check the role, call a service or run simple SQL, send JSON |
| Services | `services/bookings.js`, `lifecycle.js`, `rooms.js` | Use cases that need the database: create/cancel bookings, sweep, check-in, release, room CRUD, availability |
| Pure rules | `services/policy.js`, `slots.js`, `penalties.js`, `checkin.js`, `utilisation.js`, `bookingCode.js` | Business rules as plain functions with no I/O, unit-tested directly |
| Infrastructure | `services/password.js`, `tokens.js`, `mailer.js` | scrypt hashing, JWT tokens, e-mail stub |
| Data access | `db.js` | One `pg.Pool`, `query()`, `transaction(work)` |
| Cross-cutting | `config.js`, `errors.js`, `validation.js` | Configuration from the environment, one error format, shared zod schemas |

### Why this structure

- **The reference project uses the same layering** (routes → services → database helper). Keeping it makes the two projects comparable and keeps the code easy to follow for a semester project.
- **Pure rule modules are separated from I/O.** `checkInWindow()`, `computeStanding()`, `validateSlotShape()` and the other rule functions take values and return values. They can be unit-tested without a database (11 unit tests) and are reused by both the API and SQL-backed code. This is the main structural improvement over the reference, where most logic lives inside route handlers.
- **No ORM.** SQL is written by hand. The core rules depend on PostgreSQL features (range types, exclusion constraints, advisory locks, session time zone) that an ORM would hide.
- **No dependency-injection container.** Modules are CommonJS singletons. Data-access functions accept a `db` argument (an object with a `query` method), so the same function works with the pool or with a transaction client. Example: `openingHoursOf(db, date)` in `services/rooms.js` and `loadStanding(db, userKey)` in `services/lifecycle.js`.

## 3. Design patterns used

| Pattern | Where | Purpose |
|---|---|---|
| Layered architecture | backend | Separation of HTTP, rules and data |
| Transaction Script | `insertBooking()`, `cancelBooking()`, `checkIn()`, `release()`, `POST /closures` | One procedure per use case, inside one database transaction |
| Unit of Work (simple) | `db.transaction(work)` | BEGIN / COMMIT, ROLLBACK on any thrown error |
| Pessimistic locking | `SELECT … FOR UPDATE` on the user row and the booking row | Serialise concurrent changes of the same user or booking |
| Database-enforced invariant | `EXCLUDE USING gist` constraints | Overlap rules hold even for simultaneous requests |
| Retry | `createBooking()` | Retry with a new code when a random booking code collides |
| Gateway / Stub | `services/mailer.js` | E-mail sending is logged; can be replaced by an SMTP gateway without touching the services |
| Chain of Responsibility | Express middleware | Each middleware handles one concern and passes the request on |
| Central error handler | `errors.js` (`ApiError`, `errorHandler`) | One `{code, message}` format |
| Facade (client side) | `src/frontend/js/api.js` | All API calls in one object |
| Custom elements (Web Components) | `site-header`, `site-footer`, `room-timeline` | Reusable UI parts without a framework |
| Observer (DOM events) | `room-timeline` emits `slotselect`, `home.js` listens | Decouples the timeline from the booking dialog |
| State machine | booking status, see section 5 | Explicit allowed transitions |

## 4. Communication

- **Browser → API:** `fetch()` from `src/frontend/js/api.js` with JSON bodies and `credentials: 'include'`. The base URL is computed in `js/config.js` (same host, port 8081, `/api`).
- **nginx → app:** `docker/nginx/backend.conf` proxies `/api/` to `http://app:3000/` and sets `X-Forwarded-For`. Express trusts one proxy hop (`app.set('trust proxy', 1)`), so rate limits see the real client IP.
- **app → db:** `pg.Pool` with the restricted role `studyspace_app`. Every connection runs `SET timezone = <APP_TIMEZONE>` through the `options` connection parameter.
- **Errors:** every error response is `{ "code": "...", "message": "..." }` with an HTTP status. The frontend maps known codes to text in `js/messages.js` and shows the server message for domain codes.

## 5. Booking lifecycle (state machine)

```mermaid
stateDiagram-v2
  [*] --> booked: POST /bookings
  booked --> checked_in: door panel check-in (inside window, BR14)
  booked --> no_show: sweep, window closed (BR15)
  booked --> cancelled: student before start / admin / closure (BR13, BR17)
  checked_in --> completed: sweep at end, or release (BR16)
  checked_in --> cancelled: admin or closure
  completed --> [*]
  no_show --> [*]
  cancelled --> [*]
```

Time-driven transitions are done by `sweep()` in `services/lifecycle.js`. It runs every 60 seconds from `server.js` and also right before any request whose answer depends on fresh state (creating a booking, listing bookings, the door panel, standing). The sweep is idempotent and serialised with `pg_advisory_xact_lock(724001)`, because two concurrent sweeps updating the same rows in different orders could deadlock (this was observed in testing and fixed).

## 6. Time handling

Time is the most error-prone part of a reservation system, so it is handled in one consistent way:

1. The **library time zone** is configured once (`APP_TIMEZONE`, default `Europe/Prague`) and validated in `config.js`.
2. The API accepts and returns **local** dates and times as strings (`"2026-12-14"`, `"09:30"`). Opening hours are local times.
3. PostgreSQL stores **instants** (`timestamptz`, `tstzrange`). Because each session uses the library time zone, the conversion is a single SQL expression: `($1::date + $2::time)::timestamptz`. Daylight-saving changes are handled by PostgreSQL.
4. Pure rule modules compare **minutes since midnight** (`toMinutes("09:30") = 570`) for slot shape and opening hours, and `Date` objects for instants (check-in window, ban).
5. The view `booking_details` returns both the local fields (`date`, `start_time`, `end_time`) and the instants (`start_at`, `end_at`). A booking that ends at midnight reports `end_time = '24:00'`.

## 7. Security

| Concern | Measure | Where |
|---|---|---|
| Passwords | scrypt with a random 16-byte salt, constant-time comparison; a dummy verification for unknown e-mails (`burnVerification`) so timing does not reveal accounts | `services/password.js`, `routes/auth.js` |
| Sessions | Stateless JWT (HS256, purpose `session`) in an HttpOnly, SameSite=Lax cookie; `Secure` configurable; user reloaded on every request | `services/tokens.js`, `middleware/auth.js` |
| Password reset | JWT of purpose `reset` containing a hash of the current password hash, so the link becomes invalid after use; forgot-password always answers 204 | `services/tokens.js`, `routes/auth.js` |
| Authorisation | `requireUser`, `requireAdmin`; students only see their own bookings (404 for others) | `middleware/auth.js`, `services/bookings.js` |
| Brute force | Rate limits on `/auth` (15 min window) and on door-panel actions (1 min window) | `app.js` |
| Door panel privacy | Public endpoints return times, status and attendee count only: no name, e-mail or booking code; a wrong room behaves like a wrong code | `routes/panel.js`, `lockByCode()` |
| Input | zod schemas for every body, query and path parameter; JSON body limit 50 kB | `validation.js`, routes |
| Headers | helmet defaults, `x-powered-by` disabled | `app.js` |
| SQL injection | Only parameterised queries (`$1`, `$2`, …) | everywhere |
| Database privileges | The app connects as `studyspace_app` with DML rights only; it cannot create or drop tables | `docker/postgres/initdb/02-app-role.sh` |
| Secrets | All secrets come from `docker/.env` (git-ignored); compose refuses to start without them (`:?`) | `docker/docker-compose.yaml`, `.env.example` |
| XSS | All dynamic text is escaped with `esc()` before it is put into HTML | `src/frontend/js/dom.js` |

## 8. Frontend architecture

- **Multi-page application**: each page is an HTML file with one page script in `js/pages/`. No build step and no framework, as in the reference.
- **Shared modules**: `api.js` (API facade and `ApiError`), `dom.js` (DOM helpers, `currentUser()`, `requireRole()`), `format.js` (dates, minutes, durations), `messages.js` (error text), `layout.js` (header and footer).
- **Web Components**: `<site-header>` (navigation that depends on the role), `<site-footer>`, `<room-timeline>` (a day grid of 30-minute slots that emits `slotselect`).
- **Modals**: native `<dialog>` elements (booking dialog, room editor).
- **Design system**: `css/tokens.css` holds colour, spacing and typography tokens, with a dark theme through `prefers-color-scheme`.

## 9. Configuration and lifecycle

`config.js` reads environment variables once. In production (`NODE_ENV=production`, set by the Dockerfile) a missing `SESSION_SECRET` stops the start. On start, `server.js`:

1. waits for PostgreSQL (up to 20 attempts, 1 s apart);
2. seeds demo data if `SEED_DEMO_DATA=true`, `DEMO_PASSWORD` is set and there are no users yet (`seed.js`);
3. starts the sweep timer (60 s);
4. listens on port 3000;
5. on `SIGTERM`/`SIGINT` stops the timer, closes the server and ends the pool.

## 10. Main design decisions and alternatives

| Decision | Alternative considered | Reason |
|---|---|---|
| Overlap prevention with exclusion constraints | Check with `SELECT` before `INSERT` | A check-then-insert has a race; the constraint is atomic and is the final authority. The application still checks the friendly rules first and maps `23P01` to `slot_taken` or `double_booking`. |
| Row lock on the user for the weekly quota | Serializable isolation | `FOR UPDATE` on one row is simple to explain and enough for "one user, parallel requests". |
| Sweep (lazy + timer) for no-shows | Scheduled job service, triggers | No extra infrastructure; the state is always fresh where it matters. |
| Stateless JWT session cookie | Server-side session table | Same as the reference; the user row is still reloaded, so role changes apply immediately. |
| Booking code instead of login at the door panel | Panel login, QR codes | A kiosk tablet should not hold user sessions; a 6-character code is easy to type. |
| Local times in the API | UTC instants in the API | Opening hours and slots are local concepts; clients do not need time-zone logic. |
| Vanilla JS + Web Components | React/Vue | Matches the reference stack and needs no build tooling. |
