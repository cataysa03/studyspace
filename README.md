# StudySpace: university study room reservations

StudySpace is a web application for booking library study rooms. Students find a free room on a day timeline, book a 30-minute-aligned slot, and check in at the room's **door panel** with a 6-character booking code. If nobody checks in, the booking becomes a *no-show* and the room is released. Three no-shows in 30 days block booking for a week. Library staff manage rooms, opening hours and closures, and see how much each room is actually used.

It is a semester project for a Software Engineering course. The technology and complexity are benchmarked against the reference project *ParkingManagementSystem* (see [`docs/REFERENCE_PROJECT_ANALYSIS.md`](docs/REFERENCE_PROJECT_ANALYSIS.md)).

![Room finder](docs/screenshots/home.jpg)

## The problem

Study rooms are taken informally or held by "ghost bookings" that nobody shows up for. Students waste time looking for a free room, and a few heavy users take most of the hours. StudySpace fixes this with:

- overlap-free bookings that the **database** guarantees, so it holds even for simultaneous clicks;
- a check-in at the door, so unused bookings are released automatically;
- fair-use limits: at most 3 h per booking, 6 h per week, and a temporary ban after repeated no-shows.

## Features

| Role | What they can do |
|---|---|
| Visitor | Browse rooms, filter by size and equipment, see each room's day timeline, opening hours and closures |
| Student | Create an account, book, cancel, see their bookings, booking codes, weekly hours and strikes |
| Door panel (kiosk) | Shows Available / Check in now (with a countdown) / In use / Closed; check-in and early release with the booking code |
| Admin (library staff) | Manage rooms and their equipment, weekly opening hours and closures (a closure cancels the bookings it overlaps), list and cancel any booking, utilisation report |
| System | A sweep marks missed check-ins as `no_show` and finished stays as `completed` (every 60 s, and before every request that depends on it) |

The complete rule set (BR1–BR21) is in [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md#17-business-rules).

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | Plain HTML5, CSS (design tokens, dark mode), JavaScript ES modules, Web Components; no framework, no build step |
| Backend | Node.js 22, Express 5 (CommonJS), zod 4 (validation), jsonwebtoken (HS256 session cookie), Node `crypto` scrypt |
| Security middleware | helmet, cors, cookie-parser, express-rate-limit |
| Database | PostgreSQL 16 with `btree_gist` (exclusion constraints on time ranges), driver `pg` |
| Web servers | nginx (static frontend) and nginx (reverse proxy for the API) |
| Runtime | Docker Compose with 4 services |
| Tests | `node:test` + `fetch` (unit and integration tests), with no extra test dependencies |
| API contract | OpenAPI 3 ([`docs/openapi.yaml`](docs/openapi.yaml)) |

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>8 pages + door panel"] -- "HTML/CSS/JS" --> FE["frontend-server<br/>nginx :8080"]
    B -- "JSON + HttpOnly cookie" --> BE["backend-server<br/>nginx :8081 /api"]
    BE --> APP["app<br/>Node 22 + Express 5"]
    APP -- "role studyspace_app" --> DB[("PostgreSQL 16")]
    APP -.-> MAIL["mailer stub (log)"]
```

Inside the backend, a request passes through **middleware → routes (HTTP and validation) → services (business rules) → `db.js` (pool and transactions)**. The pure rule modules (`slots`, `penalties`, `checkin`, `utilisation`) contain no I/O, so they are unit-tested directly. The design and its reasons are explained in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), and the schema in [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md).

## Project structure

```
docker/                    docker-compose.yaml, .env.example, nginx configs, postgres/initdb (schema + app role)
docs/                      analysis, plan, architecture, database, tests, guides, openapi.yaml, screenshots
src/backend/               Express API (server.js, app.js, routes/, services/, middleware/, test/)
src/frontend/              static site (*.html, css/, js/components, js/pages)
```

## Prerequisites (macOS on Apple Silicon, or any Docker host)

- **Docker Desktop** (includes Docker Compose v2): `brew install --cask docker`, then start Docker Desktop once.
- Optional, to run the unit tests without Docker: **Node.js 20 or newer** (`brew install node@22`).
- Free ports: 8080 (frontend), 8081 (API), and 127.0.0.1:5442 (PostgreSQL for local tools).

## Installation and start

```bash
git clone <your-repository-url> studyspace
```

```bash
cd studyspace/docker
```

```bash
cp .env.example .env
```

Edit `.env` and replace the `change_me…` values. Any random strings work, for example from `openssl rand -hex 32`. Then start the stack:

```bash
docker compose up --build -d
```

On the first start the database is created from `docker/postgres/initdb` (extension, enums, 7 tables, a view and reference data). The app then seeds the demo data. Open **http://localhost:8080**.

| Demo account | Password | Purpose |
|---|---|---|
| `admin@studyspace.local` | value of `DEMO_PASSWORD` (`demo1234` in `.env.example`) | library admin |
| `alex@studyspace.local` | same | student with upcoming bookings and 1 strike |
| `sam@studyspace.local` | same | student with 3 no-shows, so currently banned |
| `jordan@studyspace.local` | same | student whose bookings fill the timelines |

Useful commands:

```bash
docker compose logs -f app
```

```bash
docker compose down
```

```bash
docker compose down -v
```

`docker compose logs -f app` shows the mailer stub output, including password reset links. `docker compose down` stops the stack and keeps the data. `docker compose down -v` stops it **and deletes the database**; the next `up` re-creates it with fresh demo data relative to today.

## Configuration

All settings are environment variables in `docker/.env`. That file is git-ignored; [`docker/.env.example`](docker/.env.example) is the template.

| Variable | Meaning |
|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Database and its owner (used only by the database container) |
| `APP_DB_USER`, `APP_DB_PASSWORD` | Restricted role the API connects with (data access only, no DDL) |
| `DB_PUBLISHED_PORT` | Host port for psql or an IDE (bound to 127.0.0.1 only) |
| `SESSION_SECRET` | Signs session and reset tokens |
| `APP_TIMEZONE` | Library time zone; all opening hours and booking times use it (default `Europe/Prague`) |
| `CORS_ORIGIN`, `FRONTEND_URL` | Frontend origin allowed to call the API; base URL of reset links |
| `SEED_DEMO_DATA`, `DEMO_PASSWORD` | Demo data on an empty database |
| `RATE_LIMIT_MAX`, `PANEL_RATE_LIMIT_MAX` | Requests per IP: per 15 min on `/auth`, per minute on door-panel actions |

## Database

PostgreSQL 16, with 7 tables (`users`, `rooms`, `amenities`, `room_amenities`, `opening_hours`, `closures`, `bookings`), 2 enums and the view `booking_details`. A booking's time is one `tstzrange` column. Two **exclusion constraints** make overlapping active bookings impossible, both per room and per person. To connect with psql:

```bash
docker compose exec db psql -U studyspace_owner -d studyspace
```

## Tests

The integration tests run inside the app container against the running stack, through the backend nginx:

```bash
docker compose exec app npm test
```

Expected result: `# tests 30`, `# pass 30`, `# fail 0` (11 unit tests and 19 API tests). The unit tests alone need no Docker:

```bash
cd src/backend && npm ci && npm run test:unit
```

The integration tests create their own rooms and users (with a per-run suffix) and deactivate the rooms afterwards. Run `docker compose down -v` before a presentation to get clean demo data. Details and results are in [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md).

## Example usage

1. Open http://localhost:8080 and pick tomorrow. Turing Group Room (G-02) shows grey booked blocks.
2. Sign in as `alex@studyspace.local`, click a free cell, choose the end time, and confirm. A booking code such as `K7P3XQ` appears.
3. Open **Door panels → G-02**. Within 10 minutes before and 15 minutes after the start, the panel shows **Check in now** with a countdown. Type the code: the panel turns red, **In use**. "Leave & release" frees the rest of the slot.
4. Sign in as `sam@studyspace.local` and try to book: the API returns `403 booking_banned` because of 3 recent no-shows.
5. As `admin@studyspace.local`, add a closure over a booked slot (Dashboard → Closures). The booking is cancelled and the owner is notified (see the `[mail]` lines in the app log).

API examples with curl:

```bash
curl -s http://localhost:8081/api/rooms?min_capacity=4
```

```bash
curl -s "http://localhost:8081/api/rooms/2/availability?date=$(date -v+1d +%F)"
```

```bash
curl -s http://localhost:8081/api/panel/G-02
```

## Screenshots

| | |
|---|---|
| ![Booking dialog](docs/screenshots/booking.jpg) | ![Door panel: check in now](docs/screenshots/panel-check-in.jpg) |
| ![My bookings](docs/screenshots/account.jpg) | ![Admin dashboard](docs/screenshots/dashboard.jpg) |

## Documentation

| File | Content |
|---|---|
| [`docs/REFERENCE_PROJECT_ANALYSIS.md`](docs/REFERENCE_PROJECT_ANALYSIS.md) | Analysis of the reference project |
| [`docs/PROJECT_IDEAS.md`](docs/PROJECT_IDEAS.md) | The five project ideas and why StudySpace was chosen |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) | Requirements, use cases, business rules, design, roadmap |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Architecture and design decisions |
| [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md) | Schema, ERD, constraints, queries |
| [`docs/openapi.yaml`](docs/openapi.yaml) | API contract (27 operations) |
| [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) | Test strategy, cases and real results |
| [`docs/COMPLEXITY_COMPARISON.md`](docs/COMPLEXITY_COMPARISON.md) | Evidence-based comparison with the reference |
| [`docs/DEVELOPER_GUIDE.md`](docs/DEVELOPER_GUIDE.md) | How the code works, with walkthroughs |
| [`docs/PRESENTATION_GUIDE.md`](docs/PRESENTATION_GUIDE.md) | An 8-minute presentation and demo script |
| [`docs/EXAM_PREPARATION.md`](docs/EXAM_PREPARATION.md) | 34 likely exam questions with answers |
| [`docs/AI_ASSISTANCE.md`](docs/AI_ASSISTANCE.md) | How AI assistance was used |

## Known limitations

- E-mail is a stub: messages, including reset links, are only written to the app log.
- The sweep marks no-shows at most 60 seconds late when nobody is using the API (it also runs before every relevant request).
- Changing the opening hours does not move or cancel existing bookings, and the utilisation report does not subtract closures.
- There are no schema migrations: the schema is created once by `initdb`, so a schema change needs `docker compose down -v`.
- Local times that fall into a daylight-saving gap are resolved by PostgreSQL's standard rule; this is not otherwise handled.
- The API's rate-limit counters live in memory, so they are reset on every restart and not shared between instances.
- The site runs over HTTP for local development. Behind HTTPS, set `COOKIE_SECURE=true`.
- The user interface is English only.

## License

MIT, see [LICENSE](LICENSE).
