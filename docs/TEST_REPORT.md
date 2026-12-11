# Test report

This report describes how StudySpace was tested and what the **actual** results were. Every result below comes from a real execution; nothing is reported as passed that was not run.

## 1. Strategy

The project uses the same test technology as the reference: the built-in Node.js test runner (`node:test`) with `node:assert/strict` and the global `fetch`. There are no test dependencies.

| Level | What | Files | Needs |
|---|---|---|---|
| Unit | Pure business-rule functions (slot shape, opening hours, timing, capacity, quota, strikes and bans, check-in window, door-panel state, utilisation, booking codes, password hashing, time helpers) | `src/backend/test/unit/slots.test.js`, `rules.test.js` | Node only |
| Integration (API) | Real HTTP requests through nginx to Express and PostgreSQL: authentication, authorisation, validation, every booking rule, concurrency, the door panel, closures, admin CRUD, the utilisation report | `src/backend/test/api/auth.test.js`, `catalog.test.js`, `bookings.test.js` | The running Docker stack |
| Manual end-to-end | Main workflows in a browser | — | The running stack and a browser |

Design choices:

- **The pure rule modules take the clock as a parameter** (`now`), so boundaries such as "exactly 15 minutes after the start" are tested exactly, without waiting.
- **Integration tests are independent of the seed data.** `test/api/support.js` creates users and rooms with a per-run suffix (helpers `newStudent()`, `createRoom()`), and the booking tests deactivate their rooms afterwards.
- **Opening hours are made all-day during the booking tests** (`ALL_DAY` in `support.js`) so that the tests pass at any time of day, and are restored to the previous values at the end.
- **Time-dependent states** (past no-shows for the ban rule) are created with direct SQL fixtures (through `db.js`, the same database connection the app uses), because the API correctly refuses to create bookings in the past.
- Tests run with `--test-concurrency=1`, so files do not interfere through the shared opening hours.

## 2. How to run

Start the stack first (see the README), then:

```bash
cd docker
```

```bash
docker compose exec -T app npm test
```

Only the unit tests (no stack needed, from `src/backend` after `npm ci`):

```bash
npm run test:unit
```

Only the integration tests:

```bash
docker compose exec -T app npm run test:api
```

Inside the container the tests call `http://backend-server/api` (the default `API_URL` in `test/api/support.js`), so the request path is the same as for the browser: nginx → Express → PostgreSQL.

## 3. Test cases

### 3.1 Unit tests (11 tests, 50 assertions)

| # | Test | Rules | Expected result |
|---|---|---|---|
| U1 | time helpers: minutes, ISO weekday and day arithmetic | — | `"09:30"` → 570, `"24:00"` → 1440, Monday → 1, Sunday → 7, year roll-over and leap day in `addDays` |
| U2 | BR1/BR2 slot shape: grid, order and duration limits | BR1, BR2 | 09:00–10:30 and 21:00–24:00 (180 min) accepted; off-grid, empty, reversed, 210-minute and 24:00–24:00 slots rejected with `invalid_slot` |
| U3 | BR3 opening hours: inside, exact edges, outside, closed day | BR3 | Bookings that touch opening or closing time accepted; one slot outside and a closed day rejected with `outside_opening_hours`; a 00:00–24:00 day accepts 23:30–24:00 |
| U4 | BR4 timing: the current slot is bookable, earlier slots and >14 days are not | BR4 | The slot in progress is accepted (walk-in); earlier slots give `slot_in_past`; exactly 14 days is accepted, later gives `too_far_ahead` |
| U5 | BR8 capacity and BR10 weekly quota boundaries | BR8, BR10 | Capacity 6 of 6 accepted, 7 rejected; 180 + 180 minutes (exactly 6 h) accepted; 330 + 60 rejected with `weekly_quota_exceeded` and "30 minutes left" |
| U6 | BR11 strikes: only the last 30 days count, the third strike bans for 7 days | BR11 | A 31-day-old no-show is ignored; 3 strikes give a ban until 7 days after the latest and `403 booking_banned`; an expired ban is not reported |
| U7 | BR14 check-in window: early, grace, late creation and the end cap | BR14 | 09:49 too early, 09:50 open, 10:14 open, 10:15 closed for a 10:00 booking; a walk-in created at 10:20 closes at 10:35; never after the end |
| U8 | door panel state: closure, occupied, check-in open, outside hours, free | FR15 | Priority closure > occupied > check-in open > outside hours > free |
| U9 | utilisation: open minutes over a date range and percentage rounding | FR18 | Weekly hours summed per weekday, closed days count 0; 200/600 → 33.3 %; 0 open minutes → 0 % |
| U10 | BR21 booking codes: 6 characters, no look-alike characters, practically unique | BR21 | The alphabet has no `0 1 I O`; 2,000 generated codes all match the pattern and more than 1,990 are distinct |
| U11 | password hashing: salted, verifiable, rejects wrong input | security | Same password gives different hashes; correct password verifies; wrong password and a malformed hash fail |

### 3.2 Integration tests (19 tests, 161 assertions)

| # | Test | Expected result |
|---|---|---|
| A1 | health, CORS for the frontend origin and the error format | `200`; `Access-Control-Allow-Origin: http://localhost:8080` with credentials; unknown route → `404 not_found`; malformed JSON → `400 validation` |
| A2 | sign-up, duplicate account, sign-in, me, sign-out | 201 as `student` without the password hash; `409 user_exists`; invalid input → 400; wrong password → `401 invalid_credentials`; `/auth/me` works after sign-in and gives 401 after sign-out |
| A3 | password reset: no account enumeration, single-use token | Unknown and known e-mail both → 204; a forged token → `400 invalid_token`; a valid token works once, reusing it → `invalid_token` |
| A4 | authorisation: visitors get 401, students get 403 on admin endpoints | Visitors: 401 on own bookings and booking creation, 200 on the public room list; a student gets `403 forbidden` on each admin endpoint in the list |
| A5 | create a booking: code, local times, owner-only listing | 201 with a 6-character code and local `date/start_time/end_time`; the owner's list has it (without e-mail); another student's list is empty; the admin list filtered by date and room contains it |
| A6 | booking rules: grid, duration, capacity, past, horizon, opening hours, validation | `invalid_slot`, `capacity_exceeded`, `slot_in_past`, `too_far_ahead`, `outside_opening_hours` (with reduced hours for one weekday); 30 February → 400; unknown room → 404 |
| A7 | BR5: two simultaneous requests for the same slot, exactly one wins | Two parallel `POST /bookings` by different students → one 201 and one `409 slot_taken`; a 30-minute overlap is rejected; a touching booking is accepted |
| A8 | BR6: one person cannot hold two rooms at the same time | Second room at the same time → `409 double_booking` |
| A9 | BR10: weekly quota of 6 hours per ISO week | 2 × 180 min in next week accepted; one more booking that week → `409 weekly_quota_exceeded`; the admin is exempt (BR12) |
| A10 | BR15/BR11: missed check-ins become no-shows, three of them ban the student | A booking that started 20 minutes ago without check-in becomes `no_show`; the standing shows 1 strike and booking still works; with 3 strikes the standing shows `banned_until` and booking → `403 booking_banned` |
| A11 | BR13: cancellation rights and states | Another student → 404; the owner cancels (`cancel_reason = user`); cancelling again → `409 booking_not_cancellable`; the slot can be booked again; an admin cancellation has `cancel_reason = admin` |
| A12 | door panel: walk-in booking, check-in window, check-in, release | Walk-in booking in the current slot; panel shows `check_in_open` with no user data and no booking code; wrong code and wrong room → `invalid_booking_code`; malformed code → 400; check-in too early → `check_in_closed`; release before check-in → `booking_not_active`; check-in → `checked_in`, again → `already_checked_in`, panel `occupied`; a checked-in booking cannot be cancelled by the student; release → `completed`, the rest of the slot can be booked; unknown room → 404 |
| A13 | BR17: a closure cancels overlapping bookings and blocks new ones | `cancelled_bookings: 1`, that booking has `cancel_reason = closure`, a non-overlapping booking stays `booked`; a new booking inside the closure → `409 room_closed`; availability shows the closure and the remaining booking |
| A14 | BR18/BR9: rooms with history cannot be deleted; inactive rooms cannot be booked | `DELETE` → `409 room_in_use`; after deactivation, booking → `409 room_inactive` |
| A15 | utilisation report: per-room figures and range validation | Open minutes match the (all-day) hours; per-room bookings, used minutes and a numeric percentage; `from > to` and a 90-day range → 400 |
| A16 | rooms: admin CRUD with amenities, unique code, validation | Code normalised to upper case; amenities stored and replaced on update; duplicate code → `409 room_code_exists`; invalid code, capacity 0 or unknown amenity → 400; unknown room → 404; delete → 204, then 404 |
| A17 | rooms: public filters by capacity and amenities; inactive rooms hidden from visitors | `min_capacity` and "all selected amenities" filters; inactive rooms visible only to admins with `all=true`; invalid amenity list → 400 |
| A18 | opening hours: public clock and schedule; admin validation | Public time zone, `today` and 7 weekdays; 6 days, inverted, off-grid or half-empty hours → 400; saving the same schedule returns it unchanged |
| A19 | closures: validation, listing and deletion | Invalid range → 400; unknown room → 404; created with local start time and `cancelled_bookings: 0`; listed publicly; deleted (204), then 404 |

## 4. Actual results

### 4.1 Automated tests

Executed on 11 December 2026 on macOS (Apple Silicon), Docker Desktop, against a stack built from scratch (`docker compose down -v` followed by `docker compose up --build -d`) with the values from `docker/.env.example`:

```text
> node --test --test-concurrency=1 test/unit/*.test.js test/api/*.test.js
ok 1 - health, CORS for the frontend origin and the error format
...
ok 30 - BR8 capacity and BR10 weekly quota boundaries
# tests 30
# suites 0
# pass 30
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 2006.381959
```

| Suite | Tests | Assertions | Passed | Failed |
|---|---|---|---|---|
| Unit | 11 | 50 | 11 | 0 |
| Integration | 19 | 161 | 19 | 0 |
| **Total** | **30** | **211** | **30** | **0** |

After the documentation was written (no code changes), the full suite was run again on the running stack with the same result: `tests 30, pass 30, fail 0` (≈ 1.9 s).

The assertion count is the number of `assert.*(…)` calls in the test source (counted with `grep`), not a runtime figure.

### 4.2 Problems found by the tests and fixed

| Symptom | Cause | Fix |
|---|---|---|
| The concurrency test failed now and then with a deadlock | Two parallel requests each ran `sweep()`, updating the same rows in different orders | `sweep()` runs in a transaction that first takes `pg_advisory_xact_lock(724001)` |
| The panel privacy test failed | The test looked for any `"code"` key, but the room object legitimately has `code` (the room code) | The test now checks for user fields and the booking code value |
| A second test run failed with `double_booking` | An admin booking from the first run was left active | The test cancels its admin booking at the end |
| `npm test` found no files on Node 20 | A quoted glob is not expanded by `node --test` on Node 20 | Unquoted shell globs in `package.json` |

### 4.3 Manual end-to-end checks

Performed in a browser against the running stack (light and dark colour scheme):

| Workflow | Steps | Result |
|---|---|---|
| Start and database initialisation | `docker compose up --build -d`, then `docker compose ps` | 4 containers running; 7 tables, both exclusion constraints present |
| Database privileges | `DROP TABLE` as the application role | Refused (*must be owner*) |
| Sign-up and sign-in | Create an account, sign out, sign in | Works; header shows the user and role |
| Find and book a room | Click a free slot on a room timeline, choose an end time, confirm | End-time list stops at 3 h or the next booking; booking code shown |
| My bookings | Open the account page | Weekly usage, strikes, upcoming bookings with codes and past bookings with status |
| Door panel | Open the panel of a room with a booking starting now | "Check in now" with countdown; wrong code rejected; correct code → "In use"; release → "Available" |
| Door panel outside hours | Open a panel outside opening hours | "Library closed" |
| Banned student | Try to book with a banned account | The message gives the date the ban ends, formatted in the library time zone (it first showed an ISO timestamp; fixed) |
| Admin dashboard | Open the Bookings, Rooms, Opening hours, Closures and Utilisation tabs; delete a room with history | All tabs load; the delete shows the `room_in_use` message |
| Reproducibility | Follow the README from a clean volume | Same results |

## 5. Known limitations of the tests

- The integration tests need the Docker stack; there is no CI pipeline.
- There are no automated browser (UI) tests; the frontend was tested manually, and only the workflows listed in 4.3. Cancelling from the account page and the room editor were exercised through the API tests, not by hand.
- The tests leave rows behind (users, deactivated rooms, bookings). They do not affect later runs, but `docker compose down -v` is recommended before a demonstration.
- The 60-second sweep timer itself is not tested; the tests call endpoints that run `sweep()` directly.
- Daylight-saving transitions are delegated to PostgreSQL and are not tested explicitly.
- The e-mail stub only logs; its output is not asserted.

## 6. Final verification status

| Check | Status |
|---|---|
| Docker images build | Passed |
| Application starts and waits for the database | Passed |
| Database initialised (schema, reference data, role) | Passed |
| Demo data seeded | Passed |
| Automated tests | **30 / 30 passed** |
| Manual workflows | Passed |
| Installation instructions reproduced from a clean volume | Passed |
