# Reference Project Analysis: ParkingManagementSystem ("Parkoid")

| Item | Value |
|---|---|
| Repository | `ParkingManagementSystem` (local copy at `~/Desktop/ParkingManagementSystem`) |
| Analysed commit | `e42a442` (2026-10-30), branch `main`, 9 commits |
| Licence | MIT, © 2026 lukaceganupce |
| Product name inside the code | **Parkoid**, a parking area management system |
| Analysis date | 2026-12-10 |
| Purpose of this document | Technical and academic benchmark for the new semester project (Phase 1 of `MASTER_PROMPT.md`) |

---

## 0. How the analysis was done

Everything in this report was checked against the repository or a running instance. Nothing was assumed from the README alone.

1. **Static analysis.** I read every tracked file: all 20 backend JavaScript files, both test files, all 9 HTML pages, all 22 frontend JavaScript modules, the 6 CSS files, the Docker, nginx and SQL configuration, `docs/openapi.yaml`, the requirements and design document, the UI specification, the PlantUML diagrams and the five lesson documents.
2. **Isolated runtime verification.** The original folder was **not modified**. I cloned it with `git clone` into a separate scratch analysis directory. A Compose override file outside the clone renamed the containers (`pa-*`), changed the published ports (18080/18081, database not published) and used a separate Compose project name (`parkoid-analysis`). That copy was built and started next to the user's already running `parkoid` stack, without touching that stack or its volumes.
3. **Test execution.** I ran the reference test suite inside the isolated app container, as the README instructs.
4. **Behaviour probing.** I ran the main workflow and the edge cases with `curl`, and inspected the database with `psql`.
5. **Clean-up.** I removed the isolated stack and its volumes (`down -v`). `git status` in the original repository shows no changes. The only untracked file there is `explanation.md`, which is not part of the reference's git history and was left out of this analysis.

**Environment used:** macOS on Apple Silicon (arm64), Docker 29.7.2, Docker Compose v5.4.0, host Node.js v20.20.2 (the application itself runs on Node.js v22.24.0 inside the container).

**Not executed (with reason):**

| Item | Reason |
|---|---|
| OpenAPI lint (`npx @redocly/cli lint`) | Downloads an extra npm tool. Not required to understand the project. |
| Camera OCR on the virtual barrier page | Needs a physical camera and the Tesseract.js CDN. I checked the same code path (`POST /barrier/pass`) through the API instead. |
| Clicking through the UI in a browser | All 9 pages were confirmed to be served (HTTP 200), and the page logic was analysed statically. All UI actions call the same API endpoints, and those were tested directly. |

---

## 1. Executive summary

Parkoid is a **three-tier web application** for a ticketless car park. A vehicle's licence plate starts a parking session at the entrance (camera endpoint or virtual barrier). The driver then looks up the plate on the website, sees a price based on time and the current tariff, can apply a discount code and pays by card (the payment is simulated). The exit barrier opens only when the session is paid. An **operator** manages tariffs and discount codes, sees the full parking history and controls the barrier.

The technology is deliberately simple and standards-based:

- **Frontend:** plain HTML, CSS and JavaScript ES modules with Web Components, no framework and no bundler. A token-based CSS design system with a dark theme, and Czech/English translations.
- **Backend:** Node.js 22 with Express 5, organised as a layered REST API (routes → services → database helper) with zod validation, JWT session cookies and scrypt password hashing.
- **Database:** PostgreSQL 16 with 6 tables, 3 enums, foreign keys, CHECK and UNIQUE constraints, and a least-privilege application role.
- **Infrastructure:** Docker Compose with four containers: nginx for the frontend, nginx as the backend reverse proxy, the Node.js app and PostgreSQL.
- **Tests:** the built-in `node:test` runner. 13 integration tests against the running API and 3 unit tests. **All 16 pass.**

The project is small but disciplined: about **3,850 non-blank lines** of application code, **24 REST endpoints** and **8 user-facing pages**. It is also contract-first: requirements, UML, an OpenAPI 3 contract and an ERD were written before the code. It is a **teaching project** whose `docs/lessons/` folder describes a 5-lesson method. That method is the clearest indication of what the professor expects from students.

Its real engineering depth is in four places:
- **money arithmetic in cents** with percent and fixed discounts;
- **concurrency-safe payment** (a database transaction with `SELECT … FOR UPDATE`);
- **security details** (timing-safe comparisons, protection against revealing which e-mails exist, reset tokens bound to a password fingerprint, a limited database role, rate limiting);
- a **device-simulation page** with in-browser OCR.

It is not deep in object-oriented design. The code is mostly modular and functional JavaScript with only 5 classes.

---

## 2. Technology stack

### 2.1 Languages and runtimes

| Component | Technology | Exact version (evidence) |
|---|---|---|
| Backend language | JavaScript, CommonJS modules (`"type": "commonjs"`) | `src/be/src/package.json` |
| Backend runtime | Node.js 22 | `FROM node:22-alpine` (Dockerfile); `v22.24.0` measured inside the container |
| Frontend language | HTML5, CSS3 (custom properties), JavaScript ES modules | `src/fe/src/**` |
| Database language | SQL (PostgreSQL dialect) | `docker/postgres/initdb/initdb.sql` |

### 2.2 Backend dependencies (exact versions from `package-lock.json`, lockfileVersion 3, 104 packages in total)

| Package | Declared | Locked | Purpose in the project |
|---|---|---|---|
| `express` | ^5.2.1 | 5.2.1 | HTTP server and routing. Express 5 passes async errors to the error handler automatically. |
| `pg` | ^8.23.1 | 8.23.1 | PostgreSQL driver with a connection pool and parameterised queries |
| `zod` | ^4.6.7 | 4.6.7 | Validation and normalisation of request input |
| `jsonwebtoken` | ^9.0.3 | 9.0.3 | Signing and checking the session and password-reset tokens (HS256) |
| `helmet` | ^8.3.0 | 8.3.0 | Security HTTP headers |
| `cors` | ^2.8.6 | 2.8.6 | CORS for the frontend origin, with credentials |
| `cookie-parser` | ^1.4.7 | 1.4.7 | Reads the `sid` session cookie |
| `express-rate-limit` | ^8.7.2 | 8.7.2 | Brute-force protection on `/auth/*` |
| `nodemon` | (global, not pinned) | 3.1.14 observed | Auto-restart during development (`npm install -g nodemon` in the Dockerfile) |

There are **no** devDependencies and no external test, lint or build tools. Tests use the built-in Node.js tools (`node:test`, `node:assert/strict`, global `fetch`).

### 2.3 Frontend libraries

| Library | How it is used |
|---|---|
| None bundled | No npm packages in the browser, no build step (a stated rule in `AGENTS.md`) |
| Tesseract.js 5 | Loaded only when needed from `cdn.jsdelivr.net`, and only on the virtual barrier page (`js/plate-reader.js`), for licence plate OCR |
| Browser APIs | Custom Elements v1 (light DOM, no shadow DOM), `fetch` with `credentials: 'include'`, `Intl.DateTimeFormat` and `Intl.NumberFormat`, `localStorage`, `getUserMedia`, `<canvas>` filters |

### 2.4 Database, infrastructure and tools

| Area | Technology | Version / detail |
|---|---|---|
| Database | PostgreSQL | `postgres:16-alpine` image; `16.16` measured |
| Web servers | nginx | `nginx:alpine` (unpinned tag); two separate instances |
| Containers | Docker Compose | Compose specification without a `version:` key; 4 services, 2 networks, 2 named volumes |
| Package manager | npm | `package-lock.json` committed; `npm install` runs on every container start |
| API contract | OpenAPI 3.0.3 | `docs/openapi.yaml` (785 lines) |
| Diagrams | PlantUML | Use case, ERD and deployment diagrams in `docs/*.puml` |
| Target developer OS | Windows + PowerShell 5 | The README and `AGENTS.md` use PowerShell syntax. Verified here to work on macOS arm64 without changes. |
| External services | None real | Payment, barrier controller and e-mail are **stubs** in `services/` |

**Reproducibility note:** npm dependencies are pinned by the lockfile, but Docker image tags (`node:22-alpine`, `nginx:alpine`, `postgres:16-alpine`) and the global `nodemon` are not. A fresh build months later may therefore use newer patch or minor versions.

---

## 3. Software architecture

### 3.1 Overall pattern

- **System level:** a three-tier client-server architecture. A static multi-page frontend (MPA), a REST API application server and a relational database, each in its own container.
- **Backend level:** a **layered architecture** written in the *Transaction Script* style:
  - route handlers (controllers) validate input, run SQL and shape the response;
  - `services/` hold the reusable business rules and the adapters to external systems;
  - `db.js` provides the connection pool and a transaction helper.

  There is no ORM and no separate repository layer: SQL lives directly in the route handlers and in `services/catalog.js`.
- **Frontend level:** one HTML document and one page module per screen. Shared Web Components (`app-header`, `app-footer`, `app-modal`) and a single API gateway module (`api.js`).

### 3.2 Deployment and architecture diagram

```mermaid
flowchart LR
  subgraph Client["Client device"]
    B["Web browser<br/>HTML + CSS + ES modules<br/>Web Components"]
  end

  subgraph Docker["Docker host (Docker Compose project 'parkoid')"]
    direction LR
    subgraph NetF["network: frontend"]
      FE["frontend-server<br/>nginx:alpine<br/>:8080 → 80<br/>serves src/fe/src (read-only mount)"]
      BE["backend-server<br/>nginx:alpine<br/>:8081 → 80<br/>reverse proxy /api/ → app:3000/"]
    end
    subgraph NetB["network: backend"]
      APP["app<br/>node:22-alpine + nodemon<br/>Express 5 REST API :3000<br/>src/be/src bind-mounted"]
      DB[("db<br/>postgres:16-alpine<br/>127.0.0.1:5432")]
    end
    VOL[("volume pgdata")]
    NM[("volume node_modules")]
  end

  CAM["Camera / ALPR<br/>(simulated with curl)"]
  EXT["Payment, barrier, e-mail<br/>(stubs inside app)"]

  B -- "GET *.html, css, js" --> FE
  B -- "fetch /api/* + cookie sid" --> BE
  CAM -- "POST /api/parking/entry<br/>X-Camera-Key" --> BE
  BE --> APP
  APP -- "SQL over TCP 5432<br/>role parkoid_user_app" --> DB
  DB -.-> VOL
  APP -.-> NM
  APP -.-> EXT
```

`backend-server` is attached to both networks. The database is reachable only from the `backend` network, plus a port published to `127.0.0.1` for local database tools.

### 3.3 Directory and package structure

```
ParkingManagementSystem/
├── AGENTS.md                 context file for AI coding assistants (rules, layout, commands)
├── README.md                 run, configure and test instructions
├── docker/
│   ├── docker-compose.yaml   4 services, 2 networks, 2 volumes, defaults for every variable
│   ├── .env.example          configuration template (the real .env is gitignored)
│   ├── nginx/frontend.conf   static file server
│   ├── nginx/backend.conf    reverse proxy that strips the /api prefix
│   └── postgres/initdb/initdb.sql   schema, constraints, indexes, application role
├── docs/
│   ├── software_requirement_design_document.md   goals, FR/NFR, use cases, activity and deployment diagrams
│   ├── data_model.md, ERD diagram.puml           data model
│   ├── ui.md                                     page-by-page UI specification
│   ├── openapi.yaml                              API contract (OpenAPI 3.0.3)
│   ├── Usecase diagram.puml, Deployment diagram.puml
│   └── lessons/ (README + lesson 1–5)            the teaching method used to build the project
└── src/
    ├── be/src/               backend (Node.js + Express, CommonJS)
    │   ├── server.js         process entry point: wait for the database → seed → listen → graceful shutdown
    │   ├── app.js            Express app: middleware chain, routers, 404, error handler
    │   ├── config.js         all environment variables in one place, with defaults
    │   ├── db.js             pg Pool, query(), transaction(work)
    │   ├── errors.js         ApiError + helpers + central errorHandler
    │   ├── validation.js     zod parse() + shared schemas (plate, email, password, money)
    │   ├── seed.js           demo data when the users table is empty
    │   ├── middleware/auth.js    loadUser, requireAuth, requireOperator
    │   ├── routes/           auth, parking, discounts, tariffs, barrier
    │   ├── services/         pricing, password, tokens, catalog, payment*, barrier*, mailer*   (*stubs)
    │   └── test/             api.test.js (integration), unit.test.js
    └── fe/src/               frontend (static files)
        ├── *.html            index (redirect), home, sign_up, sign_in, forgot_password,
        │                     reset_password, account, dashboard, virtual_barrier
        ├── css/              tokens → base → utilities → components → pages (entry: design-system.css)
        ├── js/               main, api, config, mock-api, i18n (+en, cs), icons, utils, tables, plate-reader
        ├── js/components/    app-header, app-footer, app-modal (Custom Elements)
        └── js/pages/         one module per page
```

### 3.4 Entry points

| Tier | Entry point | What it does |
|---|---|---|
| Database | `initdb.sql` | Run by the postgres image **once**, when the `pgdata` volume is empty |
| Backend process | `server.js` → `main()` | `waitForDatabase(15)` (retries every 1 s) → `seedDemoData()` if enabled → `app.listen(3000)` → `SIGTERM`/`SIGINT` handlers close the server and the pool |
| Backend HTTP | `app.js` | Builds the middleware pipeline and mounts the routers |
| Frontend | `index.html` | `<meta http-equiv="refresh">` to `home.html` |
| Each page | `<script type="module" src="js/pages/<page>.js">` | Imports `main.js` (registers components, translations and icons), then runs the page logic |

### 3.5 Layers and responsibilities

| # | Layer | Files | Responsibility |
|---|---|---|---|
| 1 | Presentation (browser) | `*.html`, `css/`, `js/pages/`, `js/components/` | Rendering, form handling, client-side validation (HTML5 `pattern` and `required`), translations |
| 2 | Client API gateway | `js/api.js` (+ `mock-api.js`) | The only module that calls the REST API. Turns error responses into `ApiError` |
| 3 | Web/proxy | `docker/nginx/*.conf` | Static file serving; reverse proxy that strips `/api` |
| 4 | HTTP middleware | `app.js`, `middleware/auth.js`, `errors.js` | Security headers, CORS, body parsing (100 kB limit), cookie parsing, user loading, role checks, rate limiting, error mapping |
| 5 | Controllers / routes | `routes/*.js` | Input validation (zod), SQL, transactions, response shaping |
| 6 | Domain services | `services/pricing.js`, `password.js`, `tokens.js`, `catalog.js` | Pure business rules (pricing), cryptography, shared lookups |
| 7 | Integration adapters | `services/payment.js`, `barrier.js`, `mailer.js` | Stubs standing in for external systems |
| 8 | Data access | `db.js` | Pool and the `transaction(work)` helper |
| 9 | Persistence | PostgreSQL | Schema, integrity constraints, privileges |

```mermaid
flowchart TB
  R["HTTP request"] --> H["helmet → cors → express.json(100kb) → cookieParser"]
  H --> HL{"/health?"}
  HL -- yes --> HEALTH["SELECT 1 → {status: ok}"]
  HL -- no --> LU["loadUser: verify JWT in cookie 'sid' → req.user"]
  LU --> RL["/auth/* only: rate limiter"]
  RL --> RT["Routers: auth · parking · discounts · tariffs · barrier"]
  RT --> G["Guards: requireAuth / requireOperator / X-Camera-Key"]
  G --> V["zod parse() → 400 on failure"]
  V --> S["services: pricing · catalog · password · tokens · payment · barrier · mailer"]
  V --> SQL["db.query / db.transaction (parameterised SQL)"]
  S --> SQL
  SQL --> PG[("PostgreSQL")]
  RT --> NF["unmatched → 404 not_found"]
  RT -. "thrown ApiError / pg error" .-> EH["errorHandler → {code, message}"]
```

### 3.6 Communication between components

- **Browser → frontend nginx:** plain static GET requests.
- **Browser → backend nginx → Express:** JSON over HTTP, `fetch(..., { credentials: 'include' })`, so the `sid` cookie is sent across the two origins (8080 → 8081). CORS is handled **only in Express** (`cors({ origin: CORS_ORIGIN, credentials: true })`), never in nginx, to avoid duplicate headers.
- **Express → PostgreSQL:** a `pg` connection pool. The app connects as the limited role `parkoid_user_app`, which may only SELECT, INSERT, UPDATE and DELETE. I verified that `CREATE TABLE` as this role fails with `permission denied for schema public`.
- **Camera → API:** `POST /parking/entry` with a shared secret in `X-Camera-Key`, compared with `crypto.timingSafeEqual`.
- **Inside the frontend:** a `langchange` CustomEvent on `document` (publish/subscribe). Every component and page re-renders when the language changes.

### 3.7 Dependency management and dependency injection

- **npm** with a committed lockfile. `node_modules` lives in a named Docker volume, so host and container dependencies never mix. The frontend has no package dependencies at all.
- **No DI container.** Modules are CommonJS singletons (`config`, the `pool`). There is one lightweight and deliberate form of **parameter injection**: data-access helpers take a `db` *executor* argument. For example, `findActiveTariff(db)` and `findValidDiscount(db, code)` in `services/catalog.js`, and `findOpenSession(db, plate)` in `routes/parking.js`. The same function therefore works with the pool (`{ query }`) and with a transaction client inside `transaction(...)`. This is how `/parking/pay` reuses the lookups inside a locked transaction.

### 3.8 Design patterns found in the code

| Pattern | Where | Notes |
|---|---|---|
| Middleware pipeline (Chain of Responsibility) | `app.js`, `middleware/auth.js` | `loadUser` → `requireAuth`/`requireOperator` guards |
| Transaction Script | `routes/*.js` | Each handler is one procedure: validate → SQL → respond |
| Unit of Work helper (higher-order function) | `db.transaction(work)` | BEGIN/COMMIT/ROLLBACK and client release in one place |
| Pessimistic locking | `findOpenSession(..., { lock: true })` → `SELECT … FOR UPDATE` | Prevents double payment of one session |
| Gateway / Stub (adapter for external systems) | `services/payment.js`, `barrier.js`, `mailer.js` | Can be swapped for real integrations without touching the routes |
| Custom exception + central error handler | `errors.js` (`ApiError`, `errorHandler`) | One error body: `{ code, message }` |
| Module singleton | `config.js`, `db.js` | Configuration and pool are created once |
| Stateless session token | `services/tokens.js` | JWT with a `typ` claim (`session` / `reset`) so the two token kinds cannot be swapped |
| Facade / API gateway (client side) | `js/api.js` | All endpoints in one object; mock or real API chosen by the `USE_MOCK` flag |
| Web Components (custom elements) | `js/components/*.js` | Reusable header, footer and modal |
| Observer (publish/subscribe) | `langchange` event | Re-translation and re-render |
| Design tokens | `css/tokens.css` | Primitive tokens → semantic tokens; light and dark theme |

### 3.9 Data flow for the core operation (pay for parking)

```mermaid
sequenceDiagram
  actor D as Driver (browser)
  participant P as home.js
  participant A as api.js
  participant N as nginx :8081
  participant R as routes/parking.js
  participant C as services/catalog.js
  participant Pr as services/pricing.js
  participant Pay as services/payment.js (stub)
  participant DB as PostgreSQL

  D->>P: enters plate "1AB 2345", submits
  P->>A: getActiveParking("1AB2345")
  A->>N: GET /api/parking/active?license_plate=1AB2345
  N->>R: GET /parking/active (prefix stripped)
  R->>DB: SELECT … WHERE plate=$1 AND payment_status='pending'
  alt no open session and DEV_AUTO_ENTRY=true
    R->>C: findActiveTariff()
    R->>DB: INSERT parking (time_in = now − 90 min)
  end
  R->>C: getTariff(tariff_key)
  R->>Pr: computePrice(price, time_in, now, discount)
  R-->>D: session + time_out(now) + final_price (quote, nothing stored)

  D->>P: optional discount code, card details, "Pay"
  P->>A: pay({plate, discount_code, card})
  A->>N: POST /api/parking/pay
  N->>R: POST /parking/pay
  R->>DB: BEGIN
  R->>DB: SELECT … pending … FOR UPDATE (row lock)
  R->>C: findValidDiscount(code) (exists and not expired)
  R->>Pr: computePrice(...)
  R->>Pay: charge(amount, card): format, expiry and CVV checks
  R->>DB: UPDATE parking SET time_out, final_price, status='paid', user_key
  R->>DB: INSERT parking_discounts (if a discount was used)
  R->>DB: COMMIT
  R-->>D: 200 paid session (card data is never stored or echoed)
```

### 3.10 Application lifecycle

1. `docker compose up` starts `db`. The healthcheck runs `pg_isready`. On an empty volume, `initdb.sql` creates the enums, tables, indexes and the application role.
2. `app` waits for `db` to be healthy (`depends_on: condition: service_healthy`), then runs `npm install && nodemon -L server.js`.
3. `server.js` checks the database (up to 15 attempts), seeds demo data **only if the `users` table is empty**, and starts listening on port 3000.
4. Requests pass through the middleware chain shown above.
5. On `SIGTERM`/`SIGINT` the HTTP server closes, then `pool.end()`, then the process exits with code 0.
6. During development, nodemon restarts the process on every source change. `-L` polling is used for Windows bind mounts.

### 3.11 Configuration management

All configuration comes from environment variables. `config.js` reads them once and gives safe development defaults. `docker-compose.yaml` repeats the defaults (`${VAR:-default}`), so the stack starts even without `docker/.env`, which is gitignored. `.env.example` is the committed template.

| Variable | Default | Use |
|---|---|---|
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | `parkoid` / `parkoid_user` / `parkoid` | Database owner (used by initdb) |
| `APP_DB_USER` / `APP_DB_PASSWORD` | `parkoid_user_app` / `parkoid_user_pwd` | Limited runtime role (must match `initdb.sql`) |
| `DB_PUBLISHED_PORT` | 5432 | Host port, bound to 127.0.0.1 only |
| `SESSION_SECRET` | `dev-only-secret-change-me` | JWT HMAC key. **Required in production** (the app throws at startup otherwise) |
| `CORS_ORIGIN`, `FRONTEND_URL` | `http://localhost:8080` | CORS allow-list; base URL of the reset link |
| `CAMERA_API_KEY` | `dev-camera-key` | Shared secret for the camera. If unset, the endpoint is disabled |
| `SEED_DEMO_DATA`, `DEV_AUTO_ENTRY` | `true` (outside production) | Demo data; automatic session creation for unknown plates |
| `RATE_LIMIT_MAX`, `COOKIE_SECURE`, `PORT`, `NODE_ENV` | 100, production-dependent, 3000, development | Hardening and runtime settings |

Weakness: the application role's password is hard-coded in `initdb.sql` (`'parkoid_user_pwd'`). Changing `APP_DB_PASSWORD` alone therefore breaks the connection. The README documents this.

### 3.12 Error handling

- **Backend:** `ApiError(status, code, message)` and the helpers `badRequest`, `unauthorized`, `forbidden` and `notFound`.
  - `parse()` turns zod issues into a readable 400 message.
  - PostgreSQL error codes are translated: `23505` (unique violation) → 409 `user_exists` / `code_exists`; `23503` (foreign key violation) → 409 `tariff_in_use` / `discount_in_use`.
  - JSON parse errors and oversized bodies → 400 `generic`.
  - Anything else → logged, then 500 `generic`. The response body never contains a stack trace.
  - Express 5 forwards errors thrown in async handlers automatically, so there is no `try/catch` boilerplate.
- **Contract:** the 11 error codes are listed as an enum in `openapi.yaml`.
- **Frontend:** `api.js` throws a client `ApiError`. `utils.errorMessage()` maps `code` to the translation key `error.<code>`, falling back to `error.generic`. Pages show the message in `role="alert"` boxes.

---

## 4. Functional analysis

### 4.1 Purpose

Replace paper tickets and cash at a car park with plate-based entry, online payment and automatic exit, and give operators control over prices, promotions and the barrier.

### 4.2 User roles

| Role | How it is identified | Capabilities |
|---|---|---|
| Anonymous visitor | No cookie | View the price list, look up a plate, apply a discount code, pay, sign up, sign in, reset a password |
| Driver (`driver`) | JWT cookie, role in `users.role` | Everything above, plus their own parking history and their own discount "wallet" (`account.html`) |
| Operator (`operator`) | Same, with role `operator` | Everything above, plus tariff and discount CRUD, the full parking history, manual barrier open/close (`dashboard.html`) and the virtual barrier (`virtual_barrier.html`) |
| Camera / ALPR (machine) | `X-Camera-Key` header | Registers vehicle entries |

New accounts are always created as `driver`. Operators exist only in the seed data (or are set directly in the database).

### 4.3 Features

**Core (implemented):**
1. Licence plate lookup with a live price quote (`GET /parking/active`).
2. Fee calculation: tariff × started hours (minimum 1 hour), then a discount, computed in cents.
3. Discount codes: percent or fixed amount, optional expiry, case-insensitive.
4. Card payment through a stub provider, inside a locked transaction. Card data is never stored.
5. Entry by camera (machine endpoint) and by virtual barrier. Exit is allowed only when the session is paid.
6. Operator CRUD for tariffs (with a validity window) and discounts (with a unique code).
7. Parking history: all sessions for the operator, own sessions for the driver.
8. Authentication: sign-up, sign-in, sign-out, current user, forgot and reset password.

**Secondary (implemented):**
9. Personal discount wallet (`/me/discounts`): add a code, list own codes, pick one at payment time.
10. Manual barrier open/close (logged stub).
11. Virtual barrier page: camera, OCR with Tesseract.js, confirmation after two identical reads, an 8 s cooldown, an SVG animation of the barrier states and a passage log. Manual input is the fallback.
12. Czech/English translation (173 keys per language), the choice is stored in `localStorage`.
13. Light/dark theme that follows the OS setting (no toggle in the UI).
14. A mock API in the browser (`USE_MOCK`), used to build the frontend before the backend existed.
15. Health check (`GET /health`), demo data seeding.

### 4.4 Screens and user interactions

| Page | Access | Interactions |
|---|---|---|
| `home.html` | public | Plate form → payment section (time in, time out = now, price) → discount modal (own codes as buttons, or type a code) → card form (auto-formatting of number and expiry) → success message; price list table; about, FAQ and contact sections |
| `sign_up.html` | public | e-mail, username, password → success message |
| `sign_in.html` | public | e-mail, password → redirect (operator → dashboard, driver → account) |
| `forgot_password.html` | public | e-mail → always a "check your e-mail" message |
| `reset_password.html?token=` | public | e-mail, new password, confirmation (must match, checked on the client) |
| `account.html` | signed in | Profile info, own parking history, own discounts plus a modal to add a code |
| `dashboard.html` | operator | Barrier open/close buttons; tariff table plus create/edit modal and delete (`confirm()`); discount table plus modal; full history |
| `virtual_barrier.html` | operator | Camera start/stop, direction (entry/exit), manual plate input, animated barrier, log |
| Shared | all | `app-header`: logo, language modal, side menu whose links depend on the role, sign out. `app-footer`. |

Totals: **8 functional pages** plus the redirect page, **3 Web Components**, **5 modal dialogs** (language, home discount, account discount, tariff, dashboard discount).

### 4.5 Business rules (as implemented)

| ID | Rule | Code |
|---|---|---|
| BR-1 | Fee = tariff hourly price × **started** hours, **minimum 1 hour** | `services/pricing.js` |
| BR-2 | Percent discount: `round(cents × (100 − d) / 100)`; fixed discount: `cents − d×100`; result **never below 0** | `pricing.js` |
| BR-3 | All money arithmetic is done in integer cents to avoid floating-point errors | `pricing.js` |
| BR-4 | A discount is valid if the code exists (case-insensitive) and has not expired | `catalog.findValidDiscount` |
| BR-5 | The active tariff is valid now (`valid_from ≤ now ≤ valid_to` or open-ended). If several overlap, the most recently started one wins | `catalog.findActiveTariff` |
| BR-6 | A session keeps the tariff that was active **at entry** (`parking.tariff_key`) | `createSession` |
| BR-7 | At most one *pending* session is used per plate. Entry while pending reuses it (`already_inside`) | `/barrier/pass`, `/parking/entry` |
| BR-8 | Payment takes a row lock. A session can be paid only once; a second attempt returns 404 | `/parking/pay` |
| BR-9 | Exit is allowed only if the latest session for the plate is `paid` | `/barrier/pass` |
| BR-10 | A payment made while signed in links the session to that user; an anonymous payment leaves `user_key` NULL | `/parking/pay` |
| BR-11 | A tariff or discount that is referenced by sessions cannot be deleted (409) | FK violation mapping |
| BR-12 | Discount codes are unique and stored in upper case; a percent discount is at most 100 | zod refine + DB CHECK |
| BR-13 | A tariff's `valid_to` must be ≥ `valid_from` | zod refine + DB CHECK |
| BR-14 | Plates are normalised: trimmed, upper case, spaces and dashes removed, `^[A-Z0-9]{2,12}$` | `validation.licensePlate` |
| BR-15 | E-mail and username are unique (username case-insensitive in the pre-check). New users are always `driver` | `routes/auth.js` |
| BR-16 | The forgot and reset password endpoints always answer 204, so they never reveal whether an account exists | `routes/auth.js` |
| BR-17 | A reset token expires after 1 h and stops working once the password changes (it is bound to a SHA-256 fingerprint of the hash) | `services/tokens.js` |
| BR-18 | Card: 13–19 digits, `MM/YY` not in the past, CVV of 3–4 digits | `services/payment.js` |

### 4.6 Validation rules

| Input | Rule |
|---|---|
| email | trimmed, lower case, valid e-mail, ≤ 255 characters |
| password | 6–200 characters (sign-in accepts 1–200) |
| username | trimmed, 1–255 characters |
| licence plate | see BR-14 |
| money (price, discount) | number, 0 – 99,999,999.99 |
| datetime | ISO 8601 with offset (`z.iso.datetime({ offset: true })`) |
| path keys | integer 1 – 2,147,483,647, coerced from strings (`/tariffs/abc` → 400) |
| enums | `unit ∈ {percent, fixed}`, `direction ∈ {entry, exit}`, `action ∈ {open, close}` |
| body size | 100 kB (`express.json({ limit })`) |
| Database (second line of defence) | CHECK `price ≥ 0`, `discount ≥ 0`, percent ≤ 100, `valid_to ≥ valid_from`, `time_out ≥ time_in`, `final_price ≥ 0` |

### 4.7 CRUD matrix

| Entity | Create | Read | Update | Delete |
|---|---|---|---|---|
| users | sign-up, seed | `/auth/me` | password reset only | – |
| tariffs | operator | public list | operator | operator (409 when in use) |
| discounts | operator | operator list; own list | operator | operator (409 when in use) |
| user_discounts | `POST /me/discounts` (idempotent) | `GET /me/discounts` | – | cascade only |
| parking | camera, virtual barrier, dev auto-entry | quote, own history, all (operator) | payment | – |
| parking_discounts | payment | – (not exposed) | – | cascade only |

### 4.8 Authentication and authorisation

- **Session:** an HS256 JWT `{ typ: 'session', sub: user_key }` valid for 7 days, stored in the cookie `sid` (`HttpOnly`, `SameSite=Lax`, `Secure` in production). The user is **loaded from the database on every request**, so a deleted user loses access immediately. There is no server-side session store, and sign-out only clears the cookie.
- **Passwords:** scrypt with a 16-byte random salt and a 64-byte key, stored as `scrypt$salt$key`, compared with `timingSafeEqual`. If the e-mail is unknown, a dummy hash is still verified (`verifyAgainstDummy`), so response timing does not reveal whether an account exists.
- **Authorisation:** the middleware guards `requireAuth` (401) and `requireOperator` (401/403). On the client, `requireUser(role)` redirects, and the menu shows links by role.
- **Rate limiting:** 100 requests per 15 minutes on `/auth/*` → 429. The `RateLimit-*` headers were observed at runtime.

### 4.9 API endpoints (24)

| # | Method | Path | Access | Purpose |
|---|---|---|---|---|
| 1 | GET | `/health` | public | Database ping |
| 2 | POST | `/auth/sign-up` | public | Register (201, 409 `user_exists`) |
| 3 | POST | `/auth/sign-in` | public | Sets the cookie (401 `invalid_credentials`) |
| 4 | POST | `/auth/sign-out` | auth | Clears the cookie (204) |
| 5 | GET | `/auth/me` | auth | Current user |
| 6 | POST | `/auth/forgot-password` | public | Writes the reset link to the log (always 204) |
| 7 | POST | `/auth/reset-password` | public | Sets a new password (always 204) |
| 8 | GET | `/parking/active` | public | Quote for the open session of a plate |
| 9 | POST | `/parking/pay` | public | Pay (transaction) |
| 10 | POST | `/parking/entry` | camera key | Register an entry (201 new / 200 existing) |
| 11 | GET | `/parking` | operator | All sessions |
| 12 | GET | `/me/parking` | auth | Own sessions |
| 13 | GET | `/me/discounts` | auth | Own discount wallet |
| 14 | POST | `/me/discounts` | auth | Add a valid code to the wallet |
| 15 | GET | `/tariffs` | public | Price list |
| 16 | POST | `/tariffs` | operator | Create |
| 17 | PUT | `/tariffs/{tariff_key}` | operator | Update |
| 18 | DELETE | `/tariffs/{tariff_key}` | operator | Delete (409 `tariff_in_use`) |
| 19 | GET | `/discounts` | operator | List |
| 20 | POST | `/discounts` | operator | Create (409 `code_exists`) |
| 21 | PUT | `/discounts/{discount_key}` | operator | Update |
| 22 | DELETE | `/discounts/{discount_key}` | operator | Delete (409 `discount_in_use`) |
| 23 | POST | `/barrier/pass` | operator | Virtual barrier decision: entry/exit, allowed, reason |
| 24 | POST | `/barrier/{action}` | operator | Manual open/close (stub, 204) |

### 4.10 Exceptional and edge-case behaviour (verified at runtime on the isolated stack)

| Scenario | Observed result |
|---|---|
| Plate `xy-1234` at the virtual barrier entry | Normalised to `XY1234`, session created, `reason: entered` |
| Exit before payment | `allowed: false, reason: unpaid` |
| Quote with `minus20` (lower case) | Accepted; price 40 → 20 |
| Anonymous payment | `payment_status: paid`, `user_key: null` |
| Exit after payment, **twice** | Both `allowed: true, reason: exited` (no exit is recorded) |
| Entry again after the paid exit | New session (`entered`) |
| `GET /parking/active` for an unknown plate | **Creates** a session dated 90 min in the past (`DEV_AUTO_ENTRY`) |
| `MINUS20` used again on another session | Accepted (discounts can be reused without limit) |
| Tariff with the same `valid_from` as an existing one | Accepted with 201 (no overlap check) |
| Delete a tariff that is in use | 409 `tariff_in_use` |
| Reset password with a bogus token | 204 (password unchanged) |
| Sign-up with username `OPERATOR` | 409 `user_exists` (case-insensitive pre-check) |
| Invalid plate `!!` | 400 `license_plate: invalid license plate` |
| Application role runs DDL | `permission denied for schema public` |
| Payment statuses in the database | Only `pending` and `paid` ever occur; `failed` is never written |

### 4.11 Implementation status compared with the requirements document

| Requirement / use case | Status | Evidence |
|---|---|---|
| FR-1 Plate recognition at entry/exit | **Partial** | Camera entry endpoint plus browser OCR on the virtual barrier; there is no exit camera endpoint (exit only through the operator's `/barrier/pass`) |
| FR-2 Record every entry and exit with the area | **Partial** | Entries are stored. Exits are not; `time_out` is the payment/quote time. There are no parking areas |
| FR-3 Open the entrance barrier | Implemented (stub) | `services/barrier.js` logs |
| FR-4 Exit if paid or within a grace period | **Partial** | Paid check only; no grace period; repeated exits are possible |
| FR-5 Manual open/close | Implemented (stub) | `/barrier/{action}` |
| FR-6 Fee calculation | Implemented | `pricing.js` with unit tests |
| FR-7 Electronic payment | **Stub** | Format validation only |
| FR-8 Leave once the fee is settled | Implemented | `/barrier/pass` exit |
| FR-9 Create and manage an account | **Partial** | Sign-up, sign-in and reset exist; no profile editing; no e-mail confirmation (UC4 step 3) |
| FR-10 Link plates and payment methods | **Not implemented** | – |
| FR-11 Parking history and payments | Implemented | Only for sessions paid while signed in |
| FR-12 Automatic discounts for registered users | **Partial** | A manual wallet; no automatic choice of the best discount (UC7) |
| FR-13 Manage areas, tariffs, discounts | **Partial** | Tariffs and discounts yes; areas no |
| FR-14 Occupancy and revenue data | **Not implemented** | UC10 is listed under "where to go next" in lesson 5 |
| FR-15 Multiple languages | Implemented | cs and en |
| UC1 2b "parking full" | Not implemented | No capacity model |
| UC9 3a reject overlapping tariffs | Not implemented | Verified above |
| UC11 log the action with operator and reason | Partial | `console.log` only, no audit table |

The authors document these gaps openly in `AGENTS.md` ("Known gaps") and in lesson 5 ("Where to go next").

---

## 5. Database analysis

### 5.1 Engine, initialisation and migrations

- PostgreSQL 16. The schema lives in `docker/postgres/initdb/initdb.sql` (`\set ON_ERROR_STOP on`), which runs **once**, on an empty volume.
- **No migration tool.** The README describes two manual options: `down -v` (wipe and re-create) or piping a hand-written `ALTER` script into `psql`.
- **Data access:** raw parameterised SQL through `pg`. There is no ORM, no query builder and no repository classes. Column lists are shared as constants (`PARKING_COLS`, `TARIFF_COLS`, `DISCOUNT_COLS`, `USER_COLS`). `NUMERIC` values are parsed as JS numbers (`types.setTypeParser`), which is acceptable because the arithmetic happens in cents.
- **Sample data:** `seed.js` runs in a transaction when `users` is empty. It creates an operator and a driver (both with password `123456`), the tariff *Standard* (40 CZK/h, from 2026-01-01, open-ended), `WELCOME10` (10 %) and `MINUS20` (20 CZK fixed), both expiring 2030-12-31, and assigns `WELCOME10` to the driver.

### 5.2 Schema

| Table | Primary key | Main columns | Constraints |
|---|---|---|---|
| `users` | `user_key` SERIAL | username, password (hash), email, role `user_role`, created_at, updated_at | UNIQUE(username), UNIQUE(email) |
| `tariffs` | `tariff_key` | name, valid_from, valid_to?, price NUMERIC(10,2) | CHECK price ≥ 0; CHECK valid_to ≥ valid_from |
| `discounts` | `discount_key` | code, discount NUMERIC(10,2), unit `discount_unit`, expiration_date? | UNIQUE(code); CHECK ≥ 0; CHECK percent ≤ 100 |
| `user_discounts` | `user_discount_key` | user_key FK, discount_key FK | UNIQUE(user_key, discount_key); both FKs `ON DELETE CASCADE` |
| `parking` | `parking_key` | time_in, time_out?, license_plate, user_key FK?, tariff_key FK, final_price?, payment_status | FK user `ON DELETE SET NULL`; FK tariff RESTRICT; CHECK time_out ≥ time_in; CHECK final_price ≥ 0 |
| `parking_discounts` | `parking_discount_key` | parking_key FK, discount_key FK | UNIQUE pair; FK parking CASCADE; FK discount RESTRICT |

- **Enums:** `user_role(operator, driver)`, `discount_unit(percent, fixed)`, `payment_status(pending, paid, failed)`.
- **Indexes:** 5 secondary indexes on the foreign keys and on `parking.license_plate`.
- **Privileges:** `parkoid_user_app` gets DML on all tables and sequences, plus `ALTER DEFAULT PRIVILEGES` for tables created later.

### 5.3 Entity-relationship diagram

```mermaid
erDiagram
  USERS ||--o{ USER_DISCOUNTS : "owns"
  DISCOUNTS ||--o{ USER_DISCOUNTS : "assigned via"
  USERS |o--o{ PARKING : "pays (optional)"
  TARIFFS ||--o{ PARKING : "priced by"
  PARKING ||--o{ PARKING_DISCOUNTS : "applies"
  DISCOUNTS ||--o{ PARKING_DISCOUNTS : "used in"

  USERS {
    int user_key PK
    varchar username UK
    varchar password "scrypt hash"
    varchar email UK
    user_role role "operator or driver"
    timestamptz created_at
    timestamptz updated_at
  }
  TARIFFS {
    int tariff_key PK
    varchar name
    timestamptz valid_from
    timestamptz valid_to "nullable"
    numeric price "per started hour, >= 0"
  }
  DISCOUNTS {
    int discount_key PK
    varchar code UK
    numeric discount ">= 0, percent <= 100"
    discount_unit unit "percent or fixed"
    timestamptz expiration_date "nullable"
  }
  USER_DISCOUNTS {
    int user_discount_key PK
    int user_key FK
    int discount_key FK
  }
  PARKING {
    int parking_key PK
    timestamptz time_in
    timestamptz time_out "set at payment"
    varchar license_plate "indexed"
    int user_key FK "nullable"
    int tariff_key FK
    numeric final_price "nullable"
    payment_status payment_status "pending, paid, failed"
  }
  PARKING_DISCOUNTS {
    int parking_discount_key PK
    int parking_key FK
    int discount_key FK
  }
```

**Relationships:** 6 foreign keys forming 2 one-to-many relationships (tariff → parking, user → parking) and 2 many-to-many relationships through link tables (users ↔ discounts, parking ↔ discounts).

### 5.4 Parking session state machine (as implemented)

```mermaid
stateDiagram-v2
  [*] --> pending: camera entry / barrier entry / dev auto-entry
  pending --> pending: quote (price recomputed, nothing stored)
  pending --> paid: POST /parking/pay (locked transaction)
  paid --> paid: exit barrier (allowed, not recorded)
  note right of paid: 'failed' exists in the enum but is never set
```

### 5.5 Documentation drift found

- `AGENTS.md` says *"The schema has no exit-time column"*, but `initdb.sql` has `parking.time_out`. That column holds the **payment time**, not the exit time.
- `docs/data_model.md` spells the table `tarrifs` (the authors acknowledge the typo).
- `mock-api.js` documents the demo passwords as `operator123` / `driver123`, while the real seed uses `123456`.

---

## 6. Notable implementation details

1. **Pricing** (`services/pricing.js`, 13 lines): `hours = max(1, ceil(Δms / 3,600,000))`, then `cents = round(price × 100) × hours`, then the discount, then `max(0, cents) / 100`. It is a pure function and therefore easy to unit-test (`0.1 × 3 h = 0.3` exactly).
2. **Locked payment** (`routes/parking.js`): `transaction(client => …)` with `SELECT … FOR UPDATE`. The discount lookup, the price, the stub charge, the `UPDATE` and the `parking_discounts` insert happen atomically. A failed card check throws → ROLLBACK.
3. **Barrier decision table** (`routes/barrier.js`): entry → `entered` or `already_inside`; exit → `unknown_vehicle`, `unpaid` or `exited`. Returns `{ allowed, reason, parking }`, and the UI translates `reason`.
4. **Machine authentication:** the camera key is compared with `crypto.timingSafeEqual` after a length check. If the key is unset, the endpoint is disabled.
5. **Reset token bound to the password:** `fp = sha256(passwordHash)[0..16]` inside the JWT, so a used or stale link becomes invalid as soon as the password changes, without storing tokens.
6. **OCR pipeline** (`js/plate-reader.js`): a lazily loaded Tesseract worker with a character whitelist and the sparse-text segmentation mode. Each frame is converted to greyscale with higher contrast on a canvas of at most 960 px. Plate candidates must have 5–8 characters with at least one digit and one letter. A plate is accepted only after two identical reads, followed by an 8 s cooldown.
7. **Frontend safety:** dynamic HTML is always passed through `esc()`. No inline scripts. Accessible markup (`role="alert"`, `aria-*`, labels).
8. **Design system:** 234 lines of tokens (primitive → semantic), dark theme through `prefers-color-scheme` or `data-theme`, and components built only on semantic tokens.

---

## 7. Complexity metrics (measured)

Non-blank lines counted with `grep -cv '^\s*$'` on the analysed commit.

| Metric | Value |
|---|---|
| Backend application code | **709 LOC** in 20 files (largest: `routes/parking.js` 106, `routes/auth.js` 80, `routes/discounts.js` 76) |
| Backend tests | **255 LOC** in 2 files |
| Frontend JavaScript | **1,544 LOC** in 22 files (966 without the i18n dictionaries and the mock API) |
| Frontend HTML | 576 LOC in 9 files |
| Frontend CSS | 579 LOC in 6 files |
| SQL | 76 LOC |
| Docker, nginx, Dockerfile | 110 LOC |
| **Total application code** | **≈ 3,850 LOC** |
| OpenAPI contract | 746 LOC |
| Markdown documentation | ≈ 1,010 LOC (+ 4 PlantUML files) |
| Classes | 5 in application code (`ApiError` ×2 for backend/frontend, `AppHeader`, `AppModal`, `AppFooter`) + 1 test helper (`Client`); 0 interfaces (JavaScript) |
| Top-level backend functions | 39 |
| Architectural layers | 3 tiers (presentation, application, data); 4 backend layers (middleware, routes, services, data access) |
| Database tables / enums | 6 / 3 |
| Relationships (foreign keys) | 6 (2 × 1:N, 2 × M:N through link tables) |
| Constraints | 6 CHECK, 5 UNIQUE, 5 indexes |
| Service modules | 7 (4 domain, 3 stubs) |
| Routers (controllers) | 5 + 1 inline health route |
| REST endpoints | **24** |
| zod object schemas | 14 |
| API error codes | 11 |
| UI pages | 8 functional + 1 redirect; 3 Web Components; 5 modals |
| Translations | 173 keys × 2 languages |
| Automated tests | **16** (13 integration, 3 unit), **113 assertions**; result **16/16 pass** |
| Docker services | 4 |
| Business rules | ≈ 18 (section 4.5) |

---

## 8. Code quality assessment

| Criterion | Assessment |
|---|---|
| Object-oriented programming | **Light.** The code is idiomatic modular/functional JavaScript. Classes appear only where they add value: an error type and custom elements (inheritance from `HTMLElement`, encapsulated rendering). No class hierarchies, no domain model objects; rows are plain objects. |
| SOLID: Single responsibility | **Good.** Each module has one job (pricing, tokens, password, configuration, errors). Route handlers mix HTTP, SQL and response shaping, which is acceptable at this size. |
| SOLID: Open/closed, Dependency inversion | **Partial.** The external systems sit behind small stub modules with stable signatures (`charge`, `send`, `sendPasswordReset`), so they can be replaced. Routes depend directly on concrete modules; there is no injection. |
| Separation of concerns | **Good.** Frontend and backend are separated by a written contract; the CSS is layered; `api.js` is the only network gateway; translations are kept apart from markup. |
| Security practices | **Strong for a student project** (see 4.8 and 6). Missing: HTTPS, refresh/revocation of tokens, CSRF tokens (mitigated by `SameSite=Lax` + JSON-only + CORS). |
| Testability | Medium. The pure pricing and password logic is unit-tested. Everything else is tested only end-to-end against a running stack with seeded data. There is no test database, and test data is left behind. |
| Maintainability | High for the size. Consistent naming (`*_key`, snake_case JSON), small files, documented conventions (`AGENTS.md`), one error format. |
| Academic difficulty | **Medium.** Breadth (full stack plus Docker plus documentation) matters more than algorithmic depth. The hardest parts are the transaction locking, the security details and the OCR page. |

---

## 9. Strengths and weaknesses

### Strengths
1. Contract-first process: requirements → UML → ERD → UI specification → OpenAPI → code. It is documented as a lesson series, which makes it easy to defend.
2. Clean three-tier deployment with two nginx servers, network separation and a least-privilege database role.
3. Correct money handling (integer cents) and concurrency-safe payment (`FOR UPDATE`).
4. A consistent, machine-readable error contract, translated on the client.
5. Mature security details: scrypt, timing-safe comparisons, protection against revealing which accounts exist, typed JWTs, reset tokens bound to the password hash, rate limiting, helmet, strict CORS.
6. A frontend without a framework that still has a real design system, i18n, accessibility and dark mode.
7. Memorable demo: the virtual barrier with camera OCR and animation.
8. The whole stack starts with one command; the tests pass on a clean checkout (verified on Apple Silicon).

### Weaknesses (verified)
1. **No exit record:** paid vehicles can exit repeatedly; `time_out` means "paid at", not "left at".
2. `GET /parking/active` **writes** to the database when `DEV_AUTO_ENTRY` is on (a GET with a side effect).
3. Discounts can be used without limit and by anyone; the per-user wallet does not restrict anything.
4. No tariff overlap validation; ties between tariffs are not resolved deterministically.
5. `payment_status = 'failed'` is never used; a declined card leaves no trace.
6. Dashboard delete actions have no `try/catch`, so a `409 tariff_in_use` produces no message in the UI (static analysis of `js/pages/dashboard.js`).
7. Integration tests depend on a running stack and seed data, and leave rows behind. There is no CI.
8. No schema migrations; the application role's password is hard-coded in `initdb.sql`.
9. No pagination on history lists; the rate-limit state lives in memory.
10. Documentation drift (section 5.5). Docker image tags are not pinned.
11. Several requirements in the SRS are only partly met (section 4.11): areas, reports, linked plates, automatic discounts.

---

## 10. Runtime verification log

| Step | Command (abridged) | Result |
|---|---|---|
| Clone | `git clone <original> <scratch>/ParkingManagementSystem` | OK, HEAD `e42a442` |
| Compose validation | `docker compose -p parkoid-analysis -f docker/docker-compose.yaml -f isolated.override.yaml config --quiet` | OK |
| Build and start | `… up --build -d` | 4 containers started; `initdb.sql` created 3 types, 6 tables, 5 indexes and the role |
| Health | `curl http://localhost:18081/api/health` | `{"status":"ok"}` |
| Seed | `docker logs pa-app` | `[seed] demo data created (operator #1, driver #2)` |
| Tests | `docker exec -e BASE_URL=http://backend-server/api pa-app npm test` | **tests 16, pass 16, fail 0** (≈ 0.55 s) |
| Pages | `curl` on each `*.html` on :18080 | All 9 → HTTP 200 |
| Workflow and edge cases | see section 4.10 | As described |
| Clone unchanged after `npm install` | `git status --short` | Clean |
| Clean-up | `… down -v` | Isolated containers, networks and volumes removed; the user's `parkoid` stack was not affected |
| Original untouched | `git status` in the original folder | Only the pre-existing untracked `explanation.md` |

---

## 11. Academic expectations (derived from the reference)

`docs/lessons/` shows the method the professor teaches. A comparable project should therefore deliver:

1. **Requirements:** goals, numbered FR/NFR, actors, a use case diagram with `include`/`extend`, use case scenarios and a business-process activity diagram.
2. **Architecture decisions** with reasons, plus a deployment diagram.
3. **A Docker Compose environment** that starts with one command, with `.env.example` and no committed secrets.
4. **A data model and ERD**, a **UI specification**, a **CSS design system** (tokens), and a frontend built page by page.
5. **An OpenAPI contract**, a SQL schema with constraints and a limited role, a layered Express backend, and **automated tests** (`node:test`).
6. **A device or kiosk simulation page** that makes the domain tangible in a demo.
7. **`AGENTS.md`** and a README that let someone else (or an AI assistant) run and extend the project.

---

## 12. Benchmark targets for the new project

"Comparable" is interpreted as equivalent engineering depth, not identical numbers:

| Dimension | Reference | Target range for the new project |
|---|---|---|
| Stack | Node 22 + Express 5, PostgreSQL 16, vanilla JS + Web Components, nginx ×2, Docker Compose, `node:test`, zod, JWT cookie, scrypt | **Same** |
| Tables | 6 (+3 enums) | 6–7 |
| Relationships | 6 FKs incl. 2 M:N | 6–8 incl. at least 1 M:N |
| REST endpoints | 24 | 22–28 |
| Pages | 8 (+3 components) | 7–9 |
| Roles | anonymous, user, operator, machine | 3–4 |
| Core business rules | ≈ 18, including money arithmetic, validity windows, a status lifecycle, a transaction with locking | ≈ 15–22 with equivalent rule types |
| Tests | 16 tests / 113 assertions | ≥ 16 tests, more unit tests for the domain logic |
| Application code | ≈ 3,850 LOC | ≈ 3,500–4,500 LOC |
| External systems | 3 stubs | 1–3 stubs (no paid services) |
| Signature demo feature | Virtual barrier with OCR | A comparable kiosk or simulation page |

---

## 13. Conclusions

The reference is a **well-structured, medium-difficulty full-stack project**. Its value is a complete, documented engineering process across every layer, rather than many features. Anything that claims to be comparable should keep:

- the same stack and deployment topology;
- a relational schema of about six tables with real constraints;
- one core calculation with careful rules (here: pricing);
- one lifecycle with a concurrency-sensitive transition (here: pending → paid);
- role-based CRUD administration;
- a tangible simulation page;
- integration plus unit tests;
- contract-first documentation.

The new project should copy **none of the code**, and should avoid simply re-skinning parking as "rental by the hour". It should reproduce these engineering ingredients in a genuinely different domain, and it may fix several of the weaknesses in section 9 (for example by recording every lifecycle transition, enforcing one-time or limited codes, and validating overlaps) as natural parts of its own design.
