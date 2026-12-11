# Phase 3: Implementation Plan for StudySpace

StudySpace is a university study room reservation system. This plan is based on the benchmark in [`REFERENCE_PROJECT_ANALYSIS.md`](REFERENCE_PROJECT_ANALYSIS.md) (section 12) and on Idea 2 in [`PROJECT_IDEAS.md`](PROJECT_IDEAS.md), which was the idea selected.

Contents:

1. Project requirements
2. Technology selection
3. Architecture design
4. Complexity matching
5. Implementation roadmap

---

## 1. Project requirements

### 1.1 Objectives

| # | Objective |
|---|---|
| O1 | Students can find a free study room for a given date, capacity and set of amenities, and book it online. |
| O2 | Bookings never overlap, even when two people click "Book" at the same moment. |
| O3 | "Ghost bookings" are released automatically. A booking that nobody checks into becomes a *no-show*, and repeated no-shows lead to a temporary booking ban. |
| O4 | Booking hours are shared fairly, using a per-booking limit and a weekly limit for each student. |
| O5 | Library staff (admins) manage rooms, amenities per room, weekly opening hours and closures, and can see how much the rooms are used. |
| O6 | A door panel (kiosk page) at each room shows its state and lets students check in and release the room with a booking code. |

### 1.2 Actors (user roles)

| Actor | Authentication | Description |
|---|---|---|
| Visitor | none | Browses rooms, the opening hours and each room's daily timeline. |
| Student | session cookie, role `student` | Books, cancels, and sees their own bookings and their standing (strikes, ban, weekly usage). |
| Admin (library staff) | session cookie, role `admin` | Manages everything and is not limited by the student quotas or bans. |
| Door panel | booking code typed at the room's door | A public kiosk page. Check-in and release need the secret 6-character booking code; the endpoints are rate-limited. |
| Scheduler (system) | internal timer | Marks no-shows and completed bookings ("lifecycle sweep"). |

### 1.3 Functional requirements

| ID | Requirement |
|---|---|
| FR1 | Sign up (always as a student), sign in, sign out, see the current user. |
| FR2 | Forgot and reset password. The reset link is written to the server log by the mailer stub. |
| FR3 | Public list of active rooms with capacity, floor, description and amenities, filtered by minimum capacity and by required amenities. |
| FR4 | Public day availability of a room: that day's opening hours, its bookings (times only, no personal data) and its closures. |
| FR5 | Public weekly opening hours and the library's time zone and current date. |
| FR6 | Students and admins book a room for a date, a start time and an end time, with the number of attendees and an optional purpose. |
| FR7 | Each booking gets a unique 6-character booking code, which is shown only to the owner and to admins. |
| FR8 | Students list their own bookings and cancel a future booking. |
| FR9 | Students see their standing: strikes in the last 30 days, ban end (if banned), and minutes used and left this week. |
| FR10 | Door panel: shows the room state (free, booked, check-in open, occupied, closed, outside opening hours), the current booking and the next bookings, and today's hours. |
| FR11 | Door panel: check in with the booking code inside the check-in window. |
| FR12 | Door panel: release a checked-in room early, which frees the rest of the slot. |
| FR13 | The system automatically marks bookings that were not checked into as `no_show`, and checked-in bookings that have ended as `completed`. |
| FR14 | Admin: create, update, deactivate and delete rooms, and assign amenities to them. |
| FR15 | Admin: edit the weekly opening hours (a day can be closed). |
| FR16 | Admin: create and delete closures, for one room or for the whole library. Creating a closure cancels the active bookings it overlaps, and their owners are notified through the mailer stub. |
| FR17 | Admin: list all bookings, filtered by date and status, and cancel any active booking. |
| FR18 | Admin: utilisation report per room for a date range (booked minutes, used minutes, no-shows, utilisation %). |
| FR19 | The mailer stub logs booking confirmations, cancellations, ban notices and password reset links. |

### 1.4 Non-functional requirements

| ID | Requirement |
|---|---|
| NFR1 | The same three-tier deployment as the reference: two nginx servers, a Node.js app and PostgreSQL, in Docker Compose, started with one command. |
| NFR2 | Security: scrypt password hashes, JWT in an HttpOnly `SameSite=Lax` cookie, helmet, strict CORS, rate limiting for authentication and the door panel, the database accessed by a role with data rights only, no secrets in Git. |
| NFR3 | Integrity: overlaps are prevented by the **database** (exclusion constraints), not only by application checks. |
| NFR4 | Every API error uses one JSON format `{ code, message }`, with documented error codes. |
| NFR5 | Time zone correctness: every rule about opening hours or days uses the library's local time (`APP_TIMEZONE`). Instants are stored as `timestamptz`. |
| NFR6 | No frontend framework and no build step: plain HTML, CSS and ES modules with Web Components. Responsive, keyboard accessible, with a dark mode that follows the operating system. |
| NFR7 | Automated unit tests for the domain rules and integration tests against the running stack, using `node:test`. |
| NFR8 | Reproducible: it runs on macOS Apple Silicon (and any Docker host), and a `package-lock.json` is committed. |
| NFR9 | English in the code, the user interface and the documentation. |

### 1.5 User stories

1. *As a student,* I want to filter rooms by size and equipment *so that* I find a suitable room quickly.
2. *As a student,* I want to see a room's timeline for a day *so that* I can pick a free slot.
3. *As a student,* I want to book a slot and get a code *so that* I can claim the room at the door.
4. *As a student,* I want to cancel a booking I no longer need *so that* others can use the room.
5. *As a student,* I want to see my strikes and my remaining weekly hours *so that* I know my limits.
6. *As a student at the door,* I want to check in with my code *so that* my booking is not released.
7. *As a student leaving early,* I want to release the room *so that* the remaining time becomes free.
8. *As an admin,* I want to manage rooms and their amenities *so that* the catalogue matches reality.
9. *As an admin,* I want to set the opening hours and closures *so that* nobody books when the library or a room is closed.
10. *As an admin,* I want to see utilisation per room *so that* I can plan the space.

### 1.6 Use cases

```mermaid
flowchart LR
    V([Visitor])
    S([Student])
    A([Admin])
    P([Door panel])
    T([Scheduler])

    subgraph StudySpace
        UC1((Browse rooms and availability))
        UC2((Sign up / sign in / reset password))
        UC3((Book a room))
        UC4((Cancel a booking))
        UC5((View my bookings and standing))
        UC6((Check in))
        UC7((Release the room early))
        UC8((Manage rooms and amenities))
        UC9((Manage opening hours))
        UC10((Manage closures))
        UC11((View all bookings))
        UC12((Utilisation report))
        UC13((Sweep no-shows and completions))
        UC14((Validate booking rules))
    end

    V --> UC1
    V --> UC2
    S --> UC1
    S --> UC3
    S --> UC4
    S --> UC5
    P --> UC6
    P --> UC7
    A --> UC3
    A --> UC4
    A --> UC8
    A --> UC9
    A --> UC10
    A --> UC11
    A --> UC12
    T --> UC13
    UC3 -. include .-> UC14
    UC10 -. include: cancels overlapping bookings .-> UC4
```

**UC3: Book a room (main scenario)**

1. The student opens the home page and selects a date.
2. The system shows each room's timeline.
3. The student clicks a free slot, then chooses the end time, the attendees and the purpose.
4. The system validates the booking rules (BR1–BR12) and stores the booking in one transaction.
5. The system shows the booking code, and the mailer stub logs a confirmation.

*Alternative flows:*

- 4a. The slot was taken in the meantime → `409 slot_taken`.
- 4b. The student is banned → `403 booking_banned`.
- 4c. The weekly quota would be exceeded → `409 weekly_quota_exceeded`.
- 4d. Not signed in → the student is redirected to sign in.

**UC6: Check in (main scenario)**

1. The student types the booking code on the room's door panel.
2. The system finds the booking for this room and checks that it is `booked` and inside the check-in window.
3. The status becomes `checked_in`, and the panel turns red ("Occupied").

*Alternative flows:*

- 2a. Wrong code or wrong room → `404 invalid_booking_code`.
- 2b. Too early or too late → `409 check_in_closed`.

### 1.7 Business rules

The values are defined once in `src/backend/services/policy.js`.

| ID | Rule |
|---|---|
| BR1 | Start and end times are aligned to **30-minute** slots. |
| BR2 | Duration is between **30 and 180 minutes**. A booking stays within one local day (the end may be 24:00). |
| BR3 | The booking lies completely inside the opening hours of that weekday. On a closed day nothing can be booked. |
| BR4 | Bookings start in the current slot or later (*walk-in*: the slot that is in progress can still be booked), and at most **14 days** ahead. |
| BR5 | A room cannot have two active (`booked` or `checked_in`) bookings that overlap. This is enforced by a PostgreSQL `EXCLUDE USING gist` constraint. |
| BR6 | A person cannot hold two active bookings that overlap in time, in any room (a second exclusion constraint). |
| BR7 | Nothing can be booked during a closure of that room or of the whole library. |
| BR8 | Attendees are between 1 and the room's capacity. |
| BR9 | Only active rooms can be booked. |
| BR10 | A student may book at most **360 minutes per ISO week** (Monday–Sunday, local time). Booked, checked-in, completed and no-show bookings count; cancelled ones do not. A row lock on the user serialises concurrent requests from the same user. |
| BR11 | **3 no-shows within 30 days** result in a booking ban for **7 days** after the latest no-show. |
| BR12 | Admins are exempt from BR10 and BR11. |
| BR13 | A student may cancel only their own `booked` booking, and only before it starts. An admin may cancel any `booked` or `checked_in` booking before it ends. |
| BR14 | The check-in window opens **10 minutes before** the start and closes **15 minutes after** the later of the start time and the creation time. It never closes later than the end. |
| BR15 | A `booked` booking whose check-in window has closed becomes `no_show` (one strike). |
| BR16 | A `checked_in` booking becomes `completed` at its end. Release cuts its end to "now" and completes it immediately, which frees the remaining time. |
| BR17 | Creating a closure cancels every active booking it overlaps (`cancel_reason = 'closure'`) and notifies the owners. |
| BR18 | A room with booking history cannot be deleted (`409 room_in_use`). It should be deactivated instead. |
| BR19 | Room codes are unique (`409 room_code_exists`). |
| BR20 | Opening hours are aligned to 30 minutes, and `closes_at` is after `opens_at`. |
| BR21 | Booking codes are 6 characters from an alphabet without look-alike characters (no `0/O/1/I`) and are unique. |

### 1.8 Acceptance criteria (excerpt; each is covered by a test, see `docs/TEST_REPORT.md`)

- Given two simultaneous requests for the same room and slot, exactly one returns `201` and the other returns `409 slot_taken`.
- Given a student with 3 recent no-shows, `POST /bookings` returns `403 booking_banned`, and `/me/standing` reports 3 strikes and a ban end date.
- Given a booking for the current slot, check-in with its code returns `checked_in`. A second check-in returns `409`. Release frees the slot, so the same slot can be booked again.
- Given a closure that overlaps a booking, the booking becomes `cancelled` with reason `closure`.
- Given a room that has bookings, deleting it returns `409 room_in_use`.

### 1.9 Scope

**In scope:** everything listed in FR1–FR19, the Docker environment, an OpenAPI contract, tests and documentation.

**Out of scope:**

- Real e-mail delivery (stub only), QR codes, recurring bookings, waitlists, payments.
- Multiple libraries or campuses, LDAP or SSO login, push notifications.
- Translations (the user interface is English only), schema migrations (the schema is created by `initdb`).

---

## 2. Technology selection

The reference stack is kept unchanged.

| Concern | Reference | StudySpace | Note |
|---|---|---|---|
| Language | JavaScript (CommonJS backend, ES modules frontend) | same | |
| Runtime | Node.js 22 (Docker `node:22-alpine`) | same | Works locally on Node ≥ 20 too |
| Web framework | Express 5 | Express 5 | |
| Validation | zod 4 | zod 4 | |
| Authentication | jsonwebtoken (HS256) in an HttpOnly cookie, scrypt | same | |
| Security middleware | helmet, cors, express-rate-limit, cookie-parser | same | |
| Database | PostgreSQL 16, `pg` driver | PostgreSQL 16 + the **`btree_gist`** extension | The extension ships with PostgreSQL and is needed for exclusion constraints on `room_key WITH =` |
| Frontend | HTML, CSS design tokens, ES modules, Web Components | same, using the native `<dialog>` element for modals | No i18n: the user interface is English only (global rule 13) |
| Web servers | nginx ×2 (frontend static, backend reverse proxy) | same | |
| Containers | Docker Compose, 4 services | same | |
| Tests | `node:test` + `fetch` | same | Unit tests run without Docker |
| API contract | OpenAPI 3 YAML | same | |

Deliberate changes compared with the reference, each fixing a weakness found in the analysis (section 9 there):

- The image installs dependencies with `npm ci` from the lockfile at build time, instead of `npm install` at every start.
- The application database role and its password come from environment variables (`02-app-role.sh`), instead of being hard-coded in SQL.
- The application has no development-only side effects in GET requests (the reference's `DEV_AUTO_ENTRY`).
- Every lifecycle transition is stored with a timestamp (`checked_in_at`, `cancelled_at`, `cancelled_by`).

---

## 3. Architecture design

### 3.1 System architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["Pages: home, account, dashboard,<br/>door_panel, auth pages<br/>(ES modules + Web Components)"]
    end
    subgraph Docker["Docker Compose (project: studyspace)"]
        FE["frontend-server<br/>nginx :8080<br/>static files"]
        BE["backend-server<br/>nginx :8081<br/>/api/ → app:3000"]
        APP["app<br/>Node 22 + Express 5"]
        DB[("db<br/>PostgreSQL 16<br/>127.0.0.1:5432")]
    end
    UI -- "GET *.html, css, js" --> FE
    UI -- "fetch JSON + cookie (CORS)" --> BE
    BE --> APP
    APP -- "pg pool, role studyspace_app" --> DB
    APP -. "log only" .-> MAIL["Mailer stub"]
```

Two Docker networks are used: `frontend` (the two nginx servers) and `backend` (the backend nginx, the app and the database). The database port is published only on `127.0.0.1`, for local tools.

### 3.2 Backend layers

| Layer | Directory | Responsibility |
|---|---|---|
| Entry and composition | `server.js`, `app.js`, `config.js` | Start-up, waiting for the database, seed data, the sweep timer, the middleware chain, router mounting, graceful shutdown |
| Middleware | `middleware/auth.js`, rate limiters in `app.js` | Load the user from the cookie, enforce the role |
| Routes (controllers) | `routes/*.js` | HTTP only: parse input with zod, call services, shape responses |
| Domain services | `services/*.js` | Business rules. *Pure* modules (`slots`, `penalties`, `checkin`, `utilisation`, `bookingCode`, `policy`) have no I/O and are unit-tested. *Stateful* modules (`bookings`, `lifecycle`, `rooms`) use the database |
| Infrastructure services | `services/password.js`, `tokens.js`, `mailer.js` | Hashing, JWT, notifications (stub) |
| Data access | `db.js` | `pg` pool, `query()`, and the `transaction()` helper |
| Errors and validation | `errors.js`, `validation.js` | `ApiError`, mapping PostgreSQL error codes, shared zod schemas |

### 3.3 Directory structure

```
ProjectWeb/
├── README.md  AGENTS.md  LICENSE  .gitignore
├── docker/
│   ├── docker-compose.yaml  .env.example
│   ├── nginx/frontend.conf  nginx/backend.conf
│   └── postgres/initdb/01-schema.sql  02-app-role.sh
├── docs/  (analysis, plan, architecture, database, tests, guides, openapi.yaml)
└── src/
    ├── backend/
    │   ├── Dockerfile  package.json  package-lock.json
    │   ├── server.js  app.js  config.js  db.js  errors.js  validation.js  seed.js
    │   ├── middleware/auth.js
    │   ├── routes/      auth.js rooms.js schedule.js bookings.js panel.js stats.js
    │   ├── services/    policy.js slots.js penalties.js checkin.js utilisation.js bookingCode.js
    │   │                bookings.js lifecycle.js rooms.js password.js tokens.js mailer.js
    │   └── test/        unit/*.test.js  api/*.test.js
    └── frontend/
        ├── index.html home.html sign_in.html sign_up.html forgot_password.html
        │   reset_password.html account.html dashboard.html door_panel.html
        ├── css/   tokens.css base.css components.css pages.css main.css
        ├── assets/logo.svg
        └── js/    config.js api.js messages.js format.js dom.js
                   components/ site-header.js site-footer.js room-timeline.js
                   pages/      one module per page
```

### 3.4 Module (class) diagram

JavaScript modules are drawn as UML classes; the operations are their exported functions.

```mermaid
classDiagram
    class ApiError {
        +status: number
        +code: string
        +message: string
    }
    class policy {
        <<constants>>
        SLOT_MINUTES = 30
        MAX_BOOKING_MINUTES = 180
        WEEKLY_LIMIT_MINUTES = 360
        CHECK_IN_EARLY_MINUTES = 10
        CHECK_IN_GRACE_MINUTES = 15
        STRIKE_WINDOW_DAYS = 30
        STRIKES_FOR_BAN = 3
        BAN_DAYS = 7
        HORIZON_DAYS = 14
    }
    class slots {
        <<pure>>
        +toMinutes(hhmm)
        +isoWeekday(date)
        +validateSlotShape(start, end)
        +checkOpeningHours(day, start, end)
        +checkTiming(startAt, now)
        +checkWeeklyQuota(used, requested)
    }
    class penalties {
        <<pure>>
        +computeStanding(noShowStarts, now)
    }
    class checkin {
        <<pure>>
        +checkInWindow(booking, now)
        +panelState(input)
    }
    class utilisation {
        <<pure>>
        +openMinutesBetween(from, to, hours)
        +utilisationPercent(used, open)
    }
    class bookingCode {
        <<pure>>
        +generateCode()
    }
    class bookings {
        +createBooking(user, input)
        +cancelBooking(user, key)
        +listBookings(filter)
        +getStanding(userKey)
    }
    class lifecycle {
        +sweep(db)
        +checkIn(roomCode, code)
        +release(roomCode, code)
    }
    class rooms {
        +listRooms(filter)
        +saveRoom(key, data)
        +deleteRoom(key)
    }
    class db {
        +query(sql, params)
        +transaction(work)
    }
    class mailer {
        <<stub>>
        +bookingConfirmed()
        +bookingCancelled()
        +banIssued()
        +passwordReset()
    }
    bookings ..> slots
    bookings ..> penalties
    bookings ..> bookingCode
    bookings ..> db
    bookings ..> mailer
    bookings ..> ApiError
    lifecycle ..> checkin
    lifecycle ..> penalties
    lifecycle ..> db
    lifecycle ..> mailer
    rooms ..> db
    slots ..> policy
    penalties ..> policy
    checkin ..> policy
```

### 3.5 Database schema (summary; details in `docs/DATABASE_DESIGN.md`)

```mermaid
erDiagram
    users ||--o{ bookings : "makes"
    users ||--o{ bookings : "cancels (cancelled_by)"
    rooms ||--o{ bookings : "is booked in"
    rooms ||--o{ room_amenities : "has"
    amenities ||--o{ room_amenities : "is offered by"
    rooms |o--o{ closures : "is closed by (NULL = whole library)"

    users {
        int user_key PK
        varchar username UK
        varchar email UK
        varchar password
        user_role role
        timestamptz created_at
        timestamptz updated_at
    }
    rooms {
        int room_key PK
        varchar code UK
        varchar name
        smallint floor
        smallint capacity
        text description
        boolean is_active
    }
    amenities {
        int amenity_key PK
        varchar name UK
    }
    room_amenities {
        int room_key PK, FK
        int amenity_key PK, FK
    }
    opening_hours {
        smallint weekday PK
        time opens_at
        time closes_at
    }
    closures {
        int closure_key PK
        int room_key FK
        timestamptz starts_at
        timestamptz ends_at
        varchar reason
    }
    bookings {
        int booking_key PK
        char code UK
        int room_key FK
        int user_key FK
        tstzrange period
        smallint attendees
        varchar purpose
        booking_status status
        timestamptz created_at
        timestamptz checked_in_at
        timestamptz cancelled_at
        int cancelled_by FK
        varchar cancel_reason
    }
```

The schema has 7 tables, 2 enums and 6 foreign keys (one many-to-many link table), plus 2 exclusion constraints, CHECK constraints and indexes.

### 3.6 Booking lifecycle

```mermaid
stateDiagram-v2
    [*] --> booked : POST /bookings
    booked --> checked_in : door panel check-in (inside the window)
    booked --> cancelled : owner before start / admin / closure
    booked --> no_show : sweep after the check-in window closes
    checked_in --> completed : sweep at the end, or release
    checked_in --> cancelled : admin, or closure
    completed --> [*]
    cancelled --> [*]
    no_show --> [*]
```

### 3.7 Sequence: creating a booking (core operation)

```mermaid
sequenceDiagram
    actor S as Student (browser)
    participant R as routes/bookings.js
    participant B as services/bookings.js
    participant P as slots / penalties (pure)
    participant D as PostgreSQL
    participant M as mailer (stub)

    S->>R: POST /bookings {room_key, date, start_time, end_time, attendees}
    R->>R: zod parse (400 on invalid input)
    R->>B: createBooking(user, input)
    B->>P: validateSlotShape(start, end)  [BR1, BR2]
    B->>D: lifecycle sweep (mark no-shows)
    B->>D: BEGIN
    B->>D: SELECT … FROM users WHERE user_key=$1 FOR UPDATE
    B->>D: room, opening hours of the weekday, local→UTC instants, now()
    B->>P: checkOpeningHours, checkTiming  [BR3, BR4, BR8, BR9]
    B->>D: overlapping closures?  [BR7]
    B->>D: recent no-shows, minutes booked this week
    B->>P: computeStanding, checkWeeklyQuota  [BR10, BR11]
    B->>D: INSERT INTO bookings (code, period=tstzrange(start,end), …)
    alt exclusion constraint violated (23P01)
        D-->>B: error bookings_no_room_overlap / bookings_no_user_overlap
        B-->>R: 409 slot_taken / double_booking (ROLLBACK)
    else success
        B->>D: COMMIT
        B->>M: bookingConfirmed(email, booking)
        B-->>R: booking row
        R-->>S: 201 {code: "K7P3XQ", status: "booked", …}
    end
```

### 3.8 API structure (27 endpoints; the contract is in `docs/openapi.yaml`)

| Area | Endpoints | Access |
|---|---|---|
| Health | `GET /health` | public |
| Auth | `POST /auth/sign-up`, `POST /auth/sign-in`, `POST /auth/sign-out`, `GET /auth/me`, `POST /auth/forgot-password`, `POST /auth/reset-password` | public / signed in |
| Rooms | `GET /rooms`, `POST /rooms`, `PUT /rooms/{room_key}`, `DELETE /rooms/{room_key}`, `GET /rooms/{room_key}/availability`, `GET /amenities` | read public, write admin |
| Schedule | `GET /opening-hours`, `PUT /opening-hours`, `GET /closures`, `POST /closures`, `DELETE /closures/{closure_key}` | read public, write admin |
| Bookings | `POST /bookings`, `GET /bookings`, `POST /bookings/{booking_key}/cancel`, `GET /me/bookings`, `GET /me/standing` | student/admin; listing all is admin only |
| Door panel | `GET /panel/{room_code}`, `POST /panel/{room_code}/check-in`, `POST /panel/{room_code}/release` | public + booking code, rate-limited |
| Statistics | `GET /stats/utilisation` | admin |

Express routes have no `/api` prefix; the backend nginx removes it, as in the reference.

### 3.9 Configuration management

All runtime configuration comes from environment variables, read in one place (`config.js`). Docker Compose fills them from `docker/.env`, which is git-ignored. `.env.example` is the template.

| Variable | Purpose |
|---|---|
| `POSTGRES_*`, `APP_DB_USER`, `APP_DB_PASSWORD` | Database owner and the restricted application role |
| `SESSION_SECRET` | Signs the session and reset JWTs (required when `NODE_ENV=production`) |
| `APP_TIMEZONE` | Library time zone, default `Europe/Prague` |
| `CORS_ORIGIN`, `FRONTEND_URL` | Frontend origin for CORS and for reset links |
| `SEED_DEMO_DATA`, `DEMO_PASSWORD` | Demo data on an empty database |
| `RATE_LIMIT_MAX`, `PANEL_RATE_LIMIT_MAX` | Limits per IP |

### 3.10 Validation and error handling

- **Input shape:** zod schemas in each route module, plus shared primitives in `validation.js` (`localDate`, `localTime`, `email`, `password`, `keyParam`). An invalid input becomes `400 { code: 'validation', message }`.
- **Business rules:** services throw an `ApiError` with a domain code, for example `409 slot_taken`.
- **Database:** `23505` (unique) → `room_code_exists` or `user_exists`; `23503` (foreign key) → `room_in_use`; `23P01` (exclusion) → `slot_taken` or `double_booking`, depending on the constraint name. The database is the last line of defence.
- **Frontend:** `api.js` turns every non-2xx response into an `ApiError`, and `messages.js` maps the codes to readable English text.

### 3.11 Testing strategy

| Level | Tool | What | Needs Docker |
|---|---|---|---|
| Unit | `node:test` | Every pure rule module: slot shape, opening hours, timing, quota, penalties, check-in window, panel state, utilisation, booking codes, password hashing | No |
| Integration (API) | `node:test` + `fetch` through the backend nginx | Auth, authorisation, room CRUD, opening hours, booking rules, **concurrent double booking**, quota, ban, cancel, door panel check-in and release, closures, deletion conflicts, availability, statistics | Yes |
| Manual end-to-end | browser | The demo scenario in `docs/PRESENTATION_GUIDE.md` | Yes |

The integration tests create their own rooms and students (with a per-run suffix). They switch the opening hours to all day while they run and restore them afterwards, so they work at any time of day.

---

## 4. Complexity matching

| Dimension | Reference (Parkoid) | StudySpace (planned) | Comment |
|---|---|---|---|
| Technologies | Node 22, Express 5, PostgreSQL 16, vanilla JS, nginx ×2, Compose, node:test | identical (+ the `btree_gist` extension) | Same stack |
| Architectural layers | 3 tiers / 4 backend layers | 3 tiers / 4 backend layers (pure and stateful services) | Same |
| Tables / enums | 6 / 3 | 7 / 2 | |
| Relationships | 6 FKs (2 M:N) | 6 FKs (1 M:N), plus 2 exclusion constraints | Different centre: temporal integrity |
| Classes | 5 (error, 3 components) | ≈ 5 (error ×2, 3 Web Components) | Idiomatic JavaScript modules, like the reference |
| Services | 7 (4 domain, 3 stubs) | 12 (9 domain, 3 infrastructure, of which 1 is a stub) | Smaller and purer modules, so they can be unit-tested |
| Routers | 5 | 6 | |
| API endpoints | 24 | 27 | Inside the 22–28 target |
| UI pages | 8 + redirect | 8 + redirect | |
| Web Components | 3 | 3 (`site-header`, `site-footer`, `room-timeline`) | |
| Business rules | ≈ 18 | 21 (BR1–BR21) | Time-window, lifecycle and concurrency rules instead of money |
| Automated tests | 16 | ≈ 30 (≈ 12 unit, ≈ 18 API) | More unit tests, as recommended by the benchmark |
| Application code | ≈ 3,850 LOC | ≈ 4,000–4,500 LOC (no i18n dictionaries, plus a timeline component) | |
| External stubs | 3 | 1 (mailer) | No payment in this domain |
| Signature demo | Virtual barrier + OCR | Door panel kiosk with live state, countdown and code keypad | |

**Assessment:** the engineering depth is equivalent. StudySpace replaces the reference's money arithmetic with temporal reasoning (aligned slots, local-time opening hours, overlap constraints, quotas per ISO week, check-in windows), and its concurrency story is stronger (database exclusion constraints plus a row lock). It has no payment stub, which is the main difference; this was accepted when the idea was chosen.

---

## 5. Implementation roadmap

| # | Milestone | Tasks | Depends on | Deliverables | Acceptance and verification |
|---|---|---|---|---|---|
| M1 | Foundation | Folder structure, `package.json` and lockfile, Dockerfile, compose file, nginx, `.env.example`, `.gitignore`, `git init` | — | Running empty stack | `docker compose up` starts 4 services and `GET /api/health` returns 200 |
| M2 | Database | `01-schema.sql` (enums, 7 tables, constraints, indexes, amenities, opening hours), `02-app-role.sh` | M1 | Schema | `\d bookings` shows both exclusion constraints; the app role cannot run DDL |
| M3 | Backend core | config, db, errors, validation, auth middleware, password, tokens, mailer stub, auth routes | M2 | Auth API | Sign-up, sign-in and `me` work with curl |
| M4 | Domain rules | `policy`, `slots`, `penalties`, `checkin`, `utilisation`, `bookingCode`, plus unit tests | M1 | Pure rule modules | `npm run test:unit` is green |
| M5 | Domain API | rooms, schedule, bookings, lifecycle (sweep, check-in, release), panel, statistics routes; `seed.js`; sweep timer | M3, M4 | Full API | Manual curl of the main flow; integration tests written |
| M6 | Frontend | Design tokens and CSS, components, the 8 pages, the door panel | M5 | User interface | Every page loads and works against the API in the browser |
| M7 | QA | API integration tests, fixes, manual end-to-end run, OpenAPI contract | M5, M6 | Green test suite | `npm test` inside the container: all pass |
| M8 | Documentation and release preparation | README, architecture, database, test report, developer guide, presentation, exam preparation, AI assistance, complexity comparison, AGENTS.md; local commits | M7 | Documentation set | A fresh clone runs by following the README alone; no secrets in Git |

Risks and mitigations:

- **Time zones:** every local-time rule is computed from local strings. The conversion to instants happens in PostgreSQL with `AT TIME ZONE`.
- **Flaky tests that depend on the clock:** the tests set all-day opening hours, use the walk-in slot for check-in, and use next week's dates for the quota tests.
- **Rate limits during repeated test runs:** the limits can be configured, and the development values in `.env.example` are higher.
