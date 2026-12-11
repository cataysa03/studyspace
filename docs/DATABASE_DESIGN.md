# Database design

StudySpace uses **PostgreSQL 16**. The schema is created on an empty data volume by [`docker/postgres/initdb/01-schema.sql`](../docker/postgres/initdb/01-schema.sql), and the restricted application role by [`docker/postgres/initdb/02-app-role.sh`](../docker/postgres/initdb/02-app-role.sh). There is no migration tool (the same approach as the reference project): to apply schema changes locally, recreate the volume with `docker compose down -v`.

## 1. Summary

| Item | Count | Names |
|---|---|---|
| Tables | 7 | `users`, `rooms`, `amenities`, `room_amenities`, `opening_hours`, `closures`, `bookings` |
| Enumerations | 2 | `user_role`, `booking_status` |
| Foreign keys | 6 | see section 3 |
| Exclusion constraints | 2 | `bookings_no_room_overlap`, `bookings_no_user_overlap` |
| CHECK constraints | 12 | value ranges, consistent nullability, status/timestamp consistency |
| UNIQUE constraints and unique indexes | 5 | `users.email`, `lower(users.username)`, `rooms.code`, `amenities.name`, `bookings.code` |
| Secondary indexes | 5 | status, period (GiST), amenity, closure room, closure range |
| Views | 1 | `booking_details` |
| Extension | 1 | `btree_gist` (ships with PostgreSQL) |
| Roles | 2 | owner (`POSTGRES_USER`), application role (`APP_DB_USER`, DML only) |

## 2. Entity-relationship diagram

```mermaid
erDiagram
  USERS ||--o{ BOOKINGS : "makes (user_key)"
  USERS ||--o{ BOOKINGS : "cancels (cancelled_by)"
  ROOMS ||--o{ BOOKINGS : "is booked in"
  ROOMS ||--o{ ROOM_AMENITIES : has
  AMENITIES ||--o{ ROOM_AMENITIES : "is offered by"
  ROOMS |o--o{ CLOSURES : "is closed by (NULL = whole library)"

  USERS {
    serial user_key PK
    varchar username "unique, case-insensitive"
    varchar email UK
    varchar password "scrypt:salt:key"
    user_role role "student | admin"
    timestamptz created_at
    timestamptz updated_at
  }
  ROOMS {
    serial room_key PK
    varchar code UK "e.g. G-02"
    varchar name
    smallint floor "-5..50"
    smallint capacity "1..50"
    text description
    boolean is_active
  }
  AMENITIES {
    serial amenity_key PK
    varchar name UK
  }
  ROOM_AMENITIES {
    int room_key PK, FK
    int amenity_key PK, FK
  }
  OPENING_HOURS {
    smallint weekday PK "1=Mon..7=Sun"
    time opens_at "NULL = closed"
    time closes_at
  }
  CLOSURES {
    serial closure_key PK
    int room_key FK "nullable"
    timestamptz starts_at
    timestamptz ends_at
    varchar reason
  }
  BOOKINGS {
    serial booking_key PK
    char code UK "6 characters"
    int room_key FK
    int user_key FK
    tstzrange period "[start, end)"
    smallint attendees
    varchar purpose
    booking_status status
    timestamptz created_at
    timestamptz checked_in_at
    timestamptz cancelled_at
    int cancelled_by FK
    varchar cancel_reason "user | admin | closure"
  }
```

## 3. Relationships

| # | Foreign key | Type | On delete | Meaning |
|---|---|---|---|---|
| 1 | `bookings.user_key → users` | 1:N | restrict | A student makes many bookings |
| 2 | `bookings.room_key → rooms` | 1:N | restrict | A room has many bookings. Because of `RESTRICT`, a room with history cannot be deleted (BR18, mapped to `409 room_in_use`) |
| 3 | `bookings.cancelled_by → users` | 1:N, optional | restrict | Who cancelled (the student, an admin, or the admin who created a closure) |
| 4 | `room_amenities.room_key → rooms` | M:N link | cascade | Rooms ↔ amenities |
| 5 | `room_amenities.amenity_key → amenities` | M:N link | cascade | |
| 6 | `closures.room_key → rooms` | 1:N, optional | cascade | A closure of one room; `NULL` means the whole library |

`opening_hours` is a reference table keyed by the ISO weekday and has no foreign keys.

## 4. Tables

### users
Accounts for students and admins. `email` is unique; `username` is unique regardless of letter case through the expression index `users_username_lower_key ON users (lower(username))`. New accounts are always students (`role` defaults to `student`); admins come from the seed data or are created in SQL. `password` holds `scrypt:<salt>:<key>` in Base64, never a plain password.

### rooms
Bookable rooms. `code` is the short label shown on the door (`CHECK (code ~ '^[A-Z0-9-]{2,12}$')`). `capacity` is limited to 1–50 and `floor` to −5…50. `is_active = false` hides the room from students and prevents new bookings (BR9) while keeping its history.

### amenities and room_amenities
Six amenities are seeded (Whiteboard, Large screen, Power outlets, Video conferencing, Quiet zone, Wheelchair accessible). `room_amenities` is the many-to-many link table with a composite primary key, so a room cannot list the same amenity twice. The room filter uses it with an array containment test (`HAVING array_agg(amenity_key) @> $3::int[]` in `services/rooms.js`, `listRooms()`), which means "rooms that have **all** selected amenities".

### opening_hours
One row per ISO weekday (1 = Monday … 7 = Sunday). `NULL` times mean the library is closed that day; the CHECK `(opens_at IS NULL) = (closes_at IS NULL)` forbids a half-defined day, and `closes_at > opens_at` forbids an inverted interval. The 30-minute grid (BR20) is validated in `routes/schedule.js`. Seeded hours: Mon–Thu 08:00–22:00, Fri 08:00–20:00, Sat–Sun 10:00–18:00.

### closures
A blocked period for one room or for the whole library (`room_key IS NULL`), with a reason shown to students. Creating a closure cancels overlapping active bookings in the same transaction (BR17, `POST /closures` in `routes/schedule.js`).

### bookings
The core table.

- `period TSTZRANGE` stores the booked interval as a half-open range `[start, end)`. Two bookings 10:00–11:00 and 11:00–12:00 therefore do **not** overlap.
- `code CHAR(6) UNIQUE` is the secret used at the door panel (BR21).
- `status` follows the state machine in [`ARCHITECTURE.md`](ARCHITECTURE.md#5-booking-lifecycle-state-machine).
- `cancelled_at`, `cancelled_by`, `cancel_reason` record cancellations; `checked_in_at` records the check-in.

CHECK constraints keep the row consistent:

| Constraint | Meaning |
|---|---|
| `attendees >= 1` | At least one person (the room capacity is checked by the service, BR8) |
| `NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period)` | A real, finite interval |
| `(status = 'cancelled') = (cancelled_at IS NOT NULL)` | A cancellation timestamp exists exactly for cancelled bookings |
| `status NOT IN ('checked_in','completed') OR checked_in_at IS NOT NULL` | Used bookings have a check-in time |
| `cancel_reason IN ('user','admin','closure')` | Known reasons only |

## 5. The two exclusion constraints

```sql
CONSTRAINT bookings_no_room_overlap EXCLUDE USING gist (room_key WITH =, period WITH &&)
    WHERE (status IN ('booked', 'checked_in')),
CONSTRAINT bookings_no_user_overlap EXCLUDE USING gist (user_key WITH =, period WITH &&)
    WHERE (status IN ('booked', 'checked_in'))
```

An **exclusion constraint** is a generalisation of `UNIQUE`: no two rows may satisfy *all* the listed operators at the same time. Here: no two **active** rows with the same room (`=`) whose periods overlap (`&&`). The `btree_gist` extension is needed because a GiST index must handle the integer equality and the range overlap together.

Why this matters:

- **BR5 (no double booking of a room)** and **BR6 (no person in two rooms at once)** are enforced by PostgreSQL itself. Even if two requests arrive in the same millisecond, the second `INSERT` fails with SQLSTATE `23P01`. The integration test "BR5: two simultaneous requests for the same slot, exactly one wins" proves this.
- The `WHERE` clause makes the constraint **partial**: cancelled, completed and no-show bookings no longer block the slot. When a booking is cancelled, the time is free again immediately.
- `services/bookings.js` (`createBooking()`) maps the error by constraint name: `bookings_no_user_overlap` → `409 double_booking`, otherwise `409 slot_taken`.

## 6. View `booking_details`

The view joins bookings with rooms and users and adds local date and time columns:

```sql
to_char(lower(b.period), 'YYYY-MM-DD') AS date,
to_char(lower(b.period), 'HH24:MI')    AS start_time,
CASE WHEN upper(b.period)::date > lower(b.period)::date THEN '24:00'
     ELSE to_char(upper(b.period), 'HH24:MI') END AS end_time,
```

`to_char` and `::date` use the **session time zone**. The application pool sets it to the library zone (`db.js`: `options: -c timezone=${config.timeZone}`), so these columns are library local time without any conversion code in JavaScript. All booking responses are read from this view, so they have one shape.

## 7. Important queries

| Purpose | Query (simplified) | Where |
|---|---|---|
| Local → instant | `($1::date + $2::time)::timestamptz` | `insertBooking()` |
| Insert a booking | `INSERT … VALUES (…, tstzrange($4, $5, '[)'), …)` | `insertBooking()` |
| Weekly minutes (BR10) | `SUM(EXTRACT(EPOCH FROM upper(period) - lower(period)) / 60) … WHERE date_trunc('week', lower(period)) = date_trunc('week', $2::date::timestamptz) AND status <> 'cancelled'` | `weeklyMinutes()` |
| Closure overlap (BR7) | `WHERE (room_key = $1 OR room_key IS NULL) AND starts_at < $end AND ends_at > $start` | `insertBooking()` |
| Strikes (BR11) | `status = 'no_show' AND lower(period) > now() - make_interval(days => 30)` | `loadStanding()` |
| No-show sweep (BR15) | `UPDATE … SET status = 'no_show' WHERE status = 'booked' AND now() >= LEAST(GREATEST(lower(period), created_at) + 15 min, upper(period))` | `sweep()` |
| Completion (BR16) | `UPDATE … SET status = 'completed' WHERE status = 'checked_in' AND upper(period) <= now()` | `sweep()` |
| Release (BR16) | `period = tstzrange(lower(period), LEAST(upper(period), GREATEST(now(), lower(period) + interval '1 minute')))` | `release()` |
| Closure cancels bookings (BR17) | `UPDATE bookings b … FROM closures c WHERE … AND b.period && tstzrange(c.starts_at, c.ends_at)` | `POST /closures` |
| Utilisation | used minutes per room = sum of checked-in/completed durations in the range | `routes/stats.js` |

`date_trunc('week', …)` returns the Monday 00:00 of the ISO week in the session time zone, which is exactly the BR10 definition ("Monday–Sunday, local time").

## 8. Concurrency and transactions

| Situation | Mechanism |
|---|---|
| Two students book the same room and time | Exclusion constraint `bookings_no_room_overlap` (atomic) |
| One student sends two bookings in parallel that together exceed the quota | `SELECT 1 FROM users WHERE user_key = $1 FOR UPDATE` at the start of the booking transaction serialises requests of the same user |
| Check-in and release of the same booking | `SELECT … FOR UPDATE OF b` in `lockByCode()` |
| Cancellation | `SELECT … FOR UPDATE` on the booking row in `cancelBooking()` |
| Two sweeps at the same time | `pg_advisory_xact_lock(724001)` inside the sweep transaction |
| Closure creation | Insert and cancellations in one transaction |

## 9. Indexes

| Index | Used by |
|---|---|
| `bookings_code_key` (unique) | Door-panel lookup by code |
| GiST indexes behind the two exclusion constraints | Overlap checks by room and by user |
| `idx_bookings_period` (GiST) | Range queries by period (availability, admin list by date, utilisation) |
| `idx_bookings_status` | Sweep (`status = 'booked'` / `'checked_in'`) |
| `idx_room_amenities_amenity` | Amenity filter |
| `idx_closures_room`, `idx_closures_range` | Closure overlap checks |

## 10. Roles and privileges

`02-app-role.sh` runs once after the schema. It creates the role `APP_DB_USER` with the password `APP_DB_PASSWORD` (both from `docker/.env`, passed to `psql` as variables, never written into a file) and grants:

- `USAGE` on the `public` schema (connecting is allowed by the default `CONNECT` privilege of `PUBLIC`);
- `SELECT, INSERT, UPDATE, DELETE` on all tables and `USAGE, SELECT` on sequences;
- default privileges for tables created later by the owner.

The application connects only as this role. It cannot `CREATE`, `ALTER` or `DROP` tables; this was checked manually (`DROP TABLE` fails with *must be owner*).

## 11. Seed data

`src/backend/seed.js` inserts demo data once (only if `SEED_DEMO_DATA=true`, `DEMO_PASSWORD` is set and there are no users). Dates are relative to "today" in the library time zone, so the demo always looks current:

- 4 users: `admin`, `alex` (two upcoming bookings, one no-show), `sam` (three recent no-shows, so banned), `jordan` (fills the timelines);
- 6 rooms (one inactive) with amenities;
- 12 bookings in the past and the next days;
- 2 closures: room 1-01 on day +2 09:00–13:00, and the whole library on day +10.

The integration tests do not rely on the seed: they create their own users and rooms with a unique suffix.
