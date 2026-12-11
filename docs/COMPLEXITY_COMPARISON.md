# Complexity comparison and final audit

This document compares StudySpace with the reference project **ParkingManagementSystem ("Parkoid")** and records the final audit. The reference figures come from [`REFERENCE_PROJECT_ANALYSIS.md`](REFERENCE_PROJECT_ANALYSIS.md) (section 7). The StudySpace figures were measured on this repository with the same method: non-blank lines counted with `grep -cv '^\s*$'`, excluding `node_modules` and `package-lock.json`.

## 1. Technology stack

| Concern | Reference | StudySpace | Same? |
|---|---|---|---|
| Language | JavaScript (CommonJS backend, ES modules frontend) | same | yes |
| Runtime | Node.js 22 | Node.js 22 (`node:22-alpine`) | yes |
| Web framework | Express 5 | Express 5 | yes |
| Validation | zod | zod 4 | yes |
| Authentication | JWT in an HttpOnly cookie, scrypt | same | yes |
| Security middleware | helmet, cors, express-rate-limit | same | yes |
| Database | PostgreSQL 16 with `pg` | PostgreSQL 16 with `pg` (+ `btree_gist`, built in) | yes |
| Frontend | Vanilla HTML/CSS/JS, Web Components | same, plus native `<dialog>` | yes |
| Web servers | nginx ×2 (static + API proxy) | nginx ×2 | yes |
| Containers | Docker Compose, 4 services | Docker Compose, 4 services | yes |
| Tests | `node:test`, no test dependencies | same | yes |
| API contract | OpenAPI 3 | OpenAPI 3 (`docs/openapi.yaml`) | yes |
| External systems | 3 stubs (payment, barrier, mailer) | 1 stub (mailer) | fewer, by design: no paid services and none needed by the domain |

## 2. Measured metrics

| Metric | Reference | StudySpace | Target range (from the analysis) | Assessment |
|---|---|---|---|---|
| Backend application code | 709 LOC, 20 files | 1,298 LOC, 26 files | — | Larger: the booking rules are richer |
| Backend tests | 255 LOC, 2 files | 553 LOC, 6 files | — | Larger |
| Frontend JavaScript | 1,544 LOC, 22 files (966 without i18n and mock API) | 911 LOC, 18 files | — | Smaller: no i18n, no mock API |
| Frontend HTML | 576 LOC, 9 files | 508 LOC, 9 files | — | Similar |
| Frontend CSS | 579 LOC, 6 files | 353 LOC, 5 files | — | Smaller |
| SQL and init scripts | 76 LOC | 158 LOC | — | Larger (constraints, view, role script) |
| Docker, nginx, Dockerfile | 110 LOC | 118 LOC | — | Similar |
| **Total application code** | **≈ 3,850 LOC** | **≈ 3,899 LOC** | 3,500–4,500 | **Within range, +1 %** |
| OpenAPI contract | 746 LOC | 540 LOC (non-blank) | — | Similar scope, more compact |
| Database tables | 6 (+3 enums) | 7 (+2 enums, 1 view) | 6–7 | Within range |
| Foreign keys | 6 (2 × 1:N, 2 × M:N) | 6 (4 × 1:N, two of them optional; 1 × M:N through a link table) | 6–8 incl. ≥ 1 M:N | Within range |
| Constraints | 6 CHECK, 5 UNIQUE, 5 indexes | 12 CHECK, 5 UNIQUE, 2 EXCLUDE, 5 indexes | — | More database-level rules |
| REST endpoints | 24 | 27 | 22–28 | Within range |
| Routers | 5 + inline health | 6 + inline health | — | Similar |
| zod object schemas | 14 | 16 | — | Similar |
| API error codes | 11 | 27 | — | More, because there are more business rules |
| Top-level backend functions | 39 | 72 | — | More, mostly small pure rule functions |
| Classes | 5 + 1 test helper | 5 (`ApiError` ×2, `SiteHeader`, `SiteFooter`, `RoomTimeline`) + 1 test helper (`Client`) | — | Same |
| UI pages | 8 + 1 redirect, 3 Web Components, 5 modals | 8 + 1 redirect, 3 Web Components, 2 dialogs | 7–9 | Within range |
| Roles | anonymous, driver, operator, machine (camera key) | visitor, student, admin, door panel (booking code) | 3–4 | Same number |
| Business rules | ≈ 18 | 21 (BR1–BR21) | ≈ 15–22 | Within range |
| Automated tests | 16 (13 integration, 3 unit), 113 assertions | 30 (19 integration, 11 unit), 211 assertions | ≥ 16, more unit tests | Above the target |
| Test result | 16/16 pass | 30/30 pass | — | All pass |
| Docker services | 4 | 4 | — | Same |

## 3. Business-logic complexity

The reference's interesting logic is: a price calculation with rounding, discount validity windows, a parking-session lifecycle, a locked payment transaction, and a barrier decision table. StudySpace has a rule of the same **kind** for each of these, and some that go further:

| Kind of rule | Reference | StudySpace |
|---|---|---|
| Arithmetic on time | Hours rounded up × tariff | Slot grid, duration limits, weekly minutes per ISO week, utilisation percentage |
| Validity windows | Discount valid from/to | Booking horizon (14 days), check-in window (−10 / +15 minutes, walk-in and end cap), strike window (30 days), ban (7 days) |
| Status lifecycle | Session: entered → paid → exited | Booking: booked → checked_in → completed, plus no_show and cancelled, driven by user actions and by time (sweep) |
| Transaction with locking | `SELECT … FOR UPDATE` on the session during payment | Booking creation locks the user row; check-in, release and cancellation lock the booking row; closures cancel bookings in the same transaction; sweep uses an advisory lock |
| Concurrency guarantee | Row lock | Two `EXCLUDE USING gist` constraints (room overlap, person overlap) proven by a parallel-request test |
| Decision table | Barrier: entered / already inside / unknown / unpaid / exited | Door panel: closed / occupied / check-in open / outside hours / free |
| Machine interface | Camera endpoint with a shared key | Public kiosk endpoints authorised by a booking code, rate-limited, without personal data |
| Reporting | Parking history | Utilisation per room over a date range (open minutes from weekly hours) |
| Penalties | — | Strikes and temporary bans |

## 4. Architectural complexity

Both projects have the same three tiers and the same four backend layers (middleware → routes → services → data access) with a `transaction()` helper and parameter injection of the database executor. StudySpace additionally separates **pure rule modules** (no I/O) from services that use the database, which is why it has many more unit tests. It has no additional infrastructure (no queue, no cache, no scheduler service): the time-driven transitions run in the same Node.js process.

## 5. Originality

- **Domain:** university study-room reservations. The reference is a car park with payments. There is no shared domain concept besides "a lifecycle with time".
- **Implementation:** written from scratch for this project. Common conventions were kept on purpose (folder names such as `routes/` and `services/`, the `{code, message}` error format, the `transaction()` helper idea, `node:test`), because the master prompt asks for a comparable stack and architecture. No source file was copied from the reference. The reference repository was not modified.
- **Distinctive features not present in the reference:** exclusion constraints on time ranges, the check-in/no-show/ban rules, the door-panel kiosk with booking codes, closures that cancel bookings, the utilisation report and the library time-zone handling.

## 6. Remaining differences, weaknesses and limitations

| Area | Difference or weakness | Why it is acceptable / possible improvement |
|---|---|---|
| Internationalisation | The reference has English and Czech; StudySpace is English only | The master prompt requires English; adding a dictionary module would be straightforward |
| External systems | 1 stub instead of 3 | The domain has no payment or hardware; the e-mail stub plays the same role |
| Frontend size | ~630 fewer LOC of frontend JS than the reference | Compensated by a larger backend and more tests; total size is the same |
| Mock API | The reference can run the frontend without a backend | Not needed with Docker Compose |
| Sweep timing | No-shows can appear up to 60 s late if nobody uses the API | Every relevant request runs the sweep first, so no user ever sees stale state |
| Utilisation | Uses the current weekly hours and does not subtract closures | Documented in the UI and in the code |
| Recurring bookings, waiting lists, real e-mail, SSO | Not implemented | Out of scope for a semester project; listed as future work |
| Tests | No browser automation, no CI | Same as the reference |

## 7. Final verification checklist

| Item | Status | Evidence |
|---|---|---|
| Comparable technology stack | ✅ | Section 1 |
| Comparable architectural complexity | ✅ | Section 4; [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Comparable functional scope | ✅ | 27 endpoints, 8 pages, 4 roles (section 2) |
| Comparable business-logic complexity | ✅ | 21 rules of the same kinds (section 3) |
| Original application domain | ✅ | Section 5 |
| Original implementation | ✅ | Section 5 |
| Successful build | ✅ | `docker compose up --build -d` from a clean volume |
| Successful execution | ✅ | All 4 containers running; manual workflows in [`TEST_REPORT.md`](TEST_REPORT.md) |
| Automated test results | ✅ | 30/30 passed ([`TEST_REPORT.md`](TEST_REPORT.md)) |
| Complete documentation | ✅ | README and all files listed in its documentation table |
| GitHub readiness | ✅ | `.gitignore` excludes `.env` and `node_modules`; no secrets in tracked files; local commits; publication waits for approval |
| Presentation readiness | ✅ | [`PRESENTATION_GUIDE.md`](PRESENTATION_GUIDE.md) with timeline, script and backup plan |
| Oral examination readiness | ✅ | [`EXAM_PREPARATION.md`](EXAM_PREPARATION.md) (34 questions) and [`DEVELOPER_GUIDE.md`](DEVELOPER_GUIDE.md) |

## 8. Conclusion

StudySpace matches the reference on stack, architecture, size (≈ 3,900 vs ≈ 3,850 lines) and the number of endpoints, tables and roles, while solving a different problem with original code. Its business logic is somewhat richer (time ranges, a time-driven lifecycle, penalties) and its test suite is larger (30 tests vs 16). Neither difference is large enough to make it a different class of project, so no scope adjustment was needed. The main open weaknesses are the absence of CI and browser tests, which the reference shares.
