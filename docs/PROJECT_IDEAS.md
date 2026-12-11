# Phase 2: Original Project Ideas

This document is based on [`REFERENCE_PROJECT_ANALYSIS.md`](REFERENCE_PROJECT_ANALYSIS.md). Every idea keeps the reference stack unchanged:

- Node.js 22 + Express 5 (CommonJS), zod, JWT in an HttpOnly cookie, scrypt
- PostgreSQL 16 with a least-privilege application role
- Plain HTML, CSS and ES modules with Web Components and a token-based design system
- Two nginx servers and Docker Compose
- `node:test` for unit and integration tests
- An OpenAPI 3 contract and Mermaid diagrams

Each idea also has to reproduce the reference's engineering ingredients:

| Reference ingredient | Must have an equivalent |
|---|---|
| Pricing in integer cents with percent/fixed discounts | A real calculation with careful rules |
| Tariff validity windows | Time windows or date ranges in the business rules |
| `pending → paid` with `SELECT … FOR UPDATE` | A lifecycle with at least one concurrency-sensitive transition |
| Operator CRUD with 409 conflicts | Role-based administration with integrity rules |
| Payment, barrier and e-mail stubs | 1–3 stubs for external systems (no paid services) |
| Virtual barrier page | A kiosk or simulation page that makes the demo tangible |
| 6 tables, 24 endpoints, 8 pages, 16 tests | Similar order of magnitude (see section 12 of the analysis) |

---

## Idea 1: GearDesk, a media lab equipment lending system

1. **Project name:** GearDesk, an equipment lending system for a university media and photography lab.
2. **Problem statement:** A faculty media lab lends cameras, lenses, microphones, tripods and lights to students using a paper sign-out sheet. Items get double-booked for the same weekend. Nobody knows which unit is where. Late returns block other students' projects, and there are no consequences.
3. **Main features:**
   - A public catalogue of equipment, with availability for a chosen pickup–return date range.
   - Students reserve one or more specific items for a date range (quota: at most 5 items and 7 days per reservation), and can cancel before pickup.
   - **Lending desk kiosk page** (staff): scan or type an item's asset tag (for example `CAM-0042`) to see its reservation. Then *check out* (pickup) or *check in* (return, with condition *OK* or *damaged*), with an animated status and an activity log. The camera reads QR codes through the browser's built-in `BarcodeDetector` API where it is available; manual entry is the fallback.
   - Automatic late fees per started day, using the category's daily rate and capped at the item's replacement value, plus a damage fee. Fines are paid by card through a payment stub.
   - A student with unpaid fines cannot make new reservations.
   - Staff dashboard: CRUD for categories (with daily late-fee rates) and equipment items (asset tag, serial number, status: available, maintenance, retired), all reservations, an overdue list and fines.
   - Student account: own reservations, loan history and fines.
   - Unchanged from the reference pattern: authentication (sign-up, sign-in, password reset with the link written to the log), i18n infrastructure, dark mode.
4. **Proposed entities (6 tables):** `users`, `categories`, `equipment`, `reservations`, `reservation_items` (many-to-many between reservations and equipment, with per-item `returned_at` and `return_condition`), `fines`. Enums: `user_role`, `equipment_status`, `reservation_status`, `fine_status`.
5. **Business logic:**
   - **Availability:** an item cannot be in two active reservations whose date ranges overlap. This is checked inside a transaction that locks the equipment rows (`SELECT … FOR UPDATE`), which is the equivalent of the reference's double-payment protection.
   - **Lifecycle:** `reserved → checked_out → returned`, and `reserved → cancelled` or `expired`. A no-show expires the reservation when it is not picked up within 24 h of its start. Each transition stores a timestamp and the staff member, which fixes the reference's "exit not recorded" weakness.
   - **Fees:** late fee = daily rate × started days late (minimum 1 when late), capped at the replacement value, computed in cents. Damage fee is a percentage of the replacement value.
   - **Rules:** quotas per reservation; pickup only on or after the start date; check-in only for items that are checked out; blocking while fines are unpaid; an item in maintenance cannot be reserved; an item with history cannot be deleted (409 conflict).
6. **Architectural approach:** identical topology to the reference (2 × nginx, app, db). Layered backend: routes → services (`availability`, `fees`, `lifecycle`, `payment` stub, `mailer` stub) → db helper with transactions.
7. **Technology stack:** the reference stack. The only addition is the browser-native `BarcodeDetector`, which needs no dependency. No new npm packages are expected.
8. **Estimated complexity:** 6 tables, 7 foreign keys (1 many-to-many), about 24–26 endpoints, 8 pages, about 18–22 tests, about 3,800–4,300 lines of code. **Equivalent to the reference.**
9. **Similarities to the reference:**
   - a time-based fee in cents;
   - time windows;
   - a card payment stub;
   - a locked transaction;
   - a kiosk page with the camera;
   - anonymous, student and staff roles;
   - CRUD with 409 conflicts;
   - the same stack, documentation set and test approach.
10. **Differences from the reference:**
    - Reservations are made in advance for date ranges, not as an open session that is paid at exit.
    - The inventory consists of individually tracked units.
    - It has a many-to-many relationship between reservations and items.
    - Fees are a consequence of misuse, not a precondition for leaving.
    - Account blocking.
    - A richer state machine.
11. **Advantages and disadvantages:**
    - *Advantages:* a realistic university problem; every reference concept has a natural counterpart; easy to explain; the date-overlap logic shows real database reasoning.
    - *Disadvantages:* the date-overlap queries and the multi-item reservation make it a little harder than parking; scope must be held (one lab, no shipping, no notifications beyond the mail stub).
12. **Presentation suitability:** excellent. *Reserve a camera → a second student is rejected for overlapping dates → the desk scans the tag and checks it out → a seeded late return produces a fee → the student pays → the block is lifted.* Each step is visible in under a minute.

---

## Idea 2: StudySpace, a university study room reservation system

1. **Project name:** StudySpace.
2. **Problem statement:** Library study rooms are taken informally or held by "ghost bookings", and nobody shows up. Students waste time looking for free rooms, and heavy users take most of the hours.
3. **Main features:**
   - Room list with capacity and amenities (whiteboard, screen, power outlets), filtered by amenity and capacity.
   - A day timeline per room.
   - Book a time slot: 30-minute steps, within opening hours, at most 3 h per booking and 6 h per week per student. Cancel up to the start time.
   - **Door panel kiosk page:** the tablet at each room shows the current and next booking. The student checks in with a 6-character booking code (or by scanning a QR code) within 15 minutes of the start.
   - A no-show releases the slot and records a strike. Three strikes in 30 days cause a 7-day booking ban.
   - Admin: rooms and amenities CRUD, weekly opening hours, closures (blackout periods), and utilisation statistics per room.
4. **Proposed entities (7 tables):** `users`, `rooms`, `amenities`, `room_amenities` (many-to-many), `closures`, `bookings`, `strikes`.
5. **Business logic:**
   - Overlap prevention by a PostgreSQL **`EXCLUDE USING gist` constraint** on `tstzrange`, plus a check in the application for a friendly message.
   - Slot alignment.
   - Opening-hours and closure validation.
   - Weekly quota.
   - Check-in window.
   - No-show sweep (done when bookings are read, or by a periodic timer in the server).
   - Strike and ban policy.
   - Time-zone-safe date arithmetic.
6. **Architectural approach:** same topology and layering; services `scheduling`, `quota`, `penalties`, `mailer` stub.
7. **Technology stack:** the reference stack plus the `btree_gist` PostgreSQL extension, which ships with PostgreSQL. No payment is involved.
8. **Estimated complexity:** 7 tables, 6 foreign keys (1 many-to-many), about 22–24 endpoints, 8 pages, about 18 tests, about 3,700–4,200 lines of code. **Equivalent depth, with a different centre of gravity: scheduling instead of money.**
9. **Similarities to the reference:** time windows; a lifecycle (`booked → checked_in → completed` and `→ no_show` or `cancelled`); a kiosk page; roles; CRUD; the stack.
10. **Differences from the reference:** no fees or payment at all; logic based on calendars and quotas; an advanced database constraint; penalties.
11. **Advantages and disadvantages:**
    - *Advantages:* highly relevant on campus; strong database-theory talking point (exclusion constraints); clean scope.
    - *Disadvantages:* no money calculation or payment stub, so it is less similar to the reference's core (pricing); the timeline UI and time-zone handling take real effort; demonstrating no-shows requires seeded past data.
12. **Presentation suitability:** good. *Book → an overlapping booking is rejected → check in at the door panel → a seeded no-show produces a strike and a ban.*

---

## Idea 3: EventDesk, campus event registration and check-in

1. **Project name:** EventDesk.
2. **Problem statement:** Student clubs run workshops and meetups with limited seats using shared spreadsheets. Events are overbooked, cancellations leave seats empty, and the door check-in list is on paper.
3. **Main features:**
   - Public event list with ticket types (for example *Student* and *Guest*).
   - **Early-bird price windows.**
   - Promo codes with a **usage limit**.
   - Registration with card payment (stub); free events skip payment.
   - Capacity enforcement and an **automatic first-come-first-served waitlist**, which promotes the next person when someone cancels.
   - A refund policy that depends on how long before the event the attendee cancels.
   - **Door check-in kiosk:** scan or type the ticket code; double entry is prevented.
   - Organiser dashboard: events and ticket types CRUD, attendance and revenue per event.
4. **Proposed entities (6–7 tables):** `users`, `events`, `ticket_types`, `registrations`, `promo_codes`, `registration_promos` (or a foreign key on `registrations`), `check_ins`.
5. **Business logic:** no overselling under concurrency (lock the ticket type row); price = tier price active at the time of purchase (early-bird or regular), minus the promo code, in cents; promo usage counted atomically; refunds of 100 %, 50 % or 0 % depending on the time before the event; waitlist promotion inside the cancellation transaction; check-in only on the event day and only once.
6. **Architectural approach:** same topology; services `pricing`, `capacity`, `refunds`, `payment` stub, `mailer` stub.
7. **Technology stack:** the reference stack; `BarcodeDetector` for ticket QR codes.
8. **Estimated complexity:** 6–7 tables, about 26–28 endpoints, 8–9 pages, about 20 tests, about 4,200–4,700 lines of code. **At the upper edge of "comparable".**
9. **Similarities to the reference:** price windows (≈ tariffs), promo codes (≈ discounts), payment stub, locked transaction, kiosk page, roles.
10. **Differences from the reference:** capacity and waitlist, refunds, events scheduled in advance.
11. **Advantages and disadvantages:**
    - *Advantages:* very visual demo; a strong concurrency example (overselling).
    - *Disadvantages:* the price-tier and promo-code tables mirror the reference's tariffs and discounts almost one to one, which carries a "re-skin" risk; waitlist plus refunds plus tiers is the largest scope of the five ideas.
12. **Presentation suitability:** excellent (register → sold out → waitlist → cancel → automatic promotion → check-in scan).

---

## Idea 4: CourtTime, a university sports facility booking system

1. **Project name:** CourtTime.
2. **Problem statement:** The university sports centre takes court bookings by phone. Peak-hour slots are contested, no-shows are common, and prices for students, staff and external guests are applied by hand.
3. **Main features:**
   - Courts per sport and hourly slot booking.
   - **Peak and off-peak price rules** per weekday and time window.
   - Discounts by membership plan (student, staff, external).
   - Card payment (stub).
   - A cancellation fee policy.
   - Reception check-in kiosk.
   - Admin: CRUD for courts, price rules and plans; occupancy and revenue report.
4. **Proposed entities (6 tables):** `users`, `courts`, `price_rules`, `membership_plans`, `bookings`, `payments`.
5. **Business logic:** slot overlap; price summed per hour segment across peak boundaries; plan discount; cancellation refund by hours before the start; payment lifecycle `pending → paid → refunded`.
6. **Architectural approach:** same as the reference.
7. **Technology stack:** the reference stack.
8. **Estimated complexity:** 6 tables, about 24 endpoints, 8 pages, about 18 tests, about 3,800 lines of code. **Equivalent.**
9. **Similarities to the reference:** very high: time-based tariffs, discounts, payment, kiosk page.
10. **Differences from the reference:** advance bookings, prices that depend on the time segment, refunds.
11. **Advantages and disadvantages:**
    - *Advantages:* complexity matches the reference almost exactly.
    - *Disadvantages:* structurally the closest to parking (tariff → price rule, discount → plan), so it carries the highest originality risk; the booking part overlaps with StudySpace.
12. **Presentation suitability:** good.

---

## Idea 5: ShelfWise, a department library circulation system

1. **Project name:** ShelfWise.
2. **Problem statement:** A department library tracks book loans on index cards. Holds are not queued fairly, and overdue books are noticed late.
3. **Main features:**
   - Catalogue search.
   - Individual copies with barcodes.
   - 14-day loans with at most 2 renewals; a renewal is refused when someone has a hold on the title.
   - A first-come-first-served holds queue; a hold is kept for pickup for 3 days.
   - Daily overdue fines with a cap, paid through a payment stub.
   - Borrowing blocked above a fine threshold.
   - Self-checkout kiosk that scans the copy barcode.
   - Librarian: CRUD for titles and copies, loans, overdue report.
4. **Proposed entities (6–7 tables):** `users`, `titles`, `authors`, `title_authors` (many-to-many), `copies`, `loans`, `holds` (+ `fines`).
5. **Business logic:** renewal rules, holds queue ordering, fine accrual, blocking threshold, assigning a returned copy to the next hold.
6. **Architectural approach:** same as the reference.
7. **Technology stack:** the reference stack.
8. **Estimated complexity:** 7–8 tables, about 26 endpoints, 8 pages, about 3,900 lines of code. **Equivalent.**
9. **Similarities to the reference:** fines in cents, payment stub, kiosk page, roles.
10. **Differences from the reference:** catalogue and queue domain.
11. **Advantages and disadvantages:**
    - *Advantages:* well understood; easy to explain.
    - *Disadvantages:* one of the most common student projects, so originality is low; the demo is less visual.
12. **Presentation suitability:** average.

---

## Comparison and ranking

Scores range from 1 (weak) to 5 (strong).

| Criterion | GearDesk | StudySpace | EventDesk | CourtTime | ShelfWise |
|---|:-:|:-:|:-:|:-:|:-:|
| Similarity in technical complexity | **5** | 4 | 5 | 5 | 4 |
| Originality (distance from parking and from common student projects) | 4 | **5** | 3 | 2 | 2 |
| Implementation feasibility (one semester, low risk) | 4 | 4 | 3 | 4 | 4 |
| Academic value (concepts to defend) | **5** | 4 | 4 | 4 | 4 |
| Demonstration quality (5–10 min) | **5** | 4 | 5 | 4 | 3 |
| **Total (out of 25)** | **23** | **21** | **20** | **19** | **17** |
| **Rank** | **1** | 2 | 3 | 4 | 5 |

| | Tables | Endpoints (est.) | Pages | Money logic | Locked transaction | Kiosk page | Many-to-many |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Reference (Parkoid) | 6 | 24 | 8 | ✔ | ✔ | ✔ OCR barrier | 2 |
| GearDesk | 6 | 24–26 | 8 | ✔ late and damage fees | ✔ availability | ✔ lending desk | 1 |
| StudySpace | 7 | 22–24 | 8 | ✘ | ✔ + EXCLUDE | ✔ door panel | 1 |
| EventDesk | 6–7 | 26–28 | 8–9 | ✔ tiers, promo, refunds | ✔ capacity | ✔ door check-in | 0–1 |
| CourtTime | 6 | 24 | 8 | ✔ peak pricing | ✔ slot | ✔ reception | 0 |
| ShelfWise | 7–8 | 26 | 8 | ✔ fines | ✔ hold queue | ✔ self-checkout | 1 |

---

## Recommendation: Idea 1, GearDesk

1. **Closest match in engineering depth without being a re-skin.** Every core concept of the reference has a natural counterpart:
   - fee arithmetic in cents → late and damage fees;
   - validity windows → reservation date ranges;
   - a locked `pending → paid` transition → locked availability check and the loan lifecycle;
   - payment stub → paying fines;
   - virtual barrier → lending desk.

   The central problem is still different. GearDesk is about **inventory availability over date ranges**, not paying for elapsed time.
2. **It fixes reference weaknesses by design:** every lifecycle transition is recorded (unlike the parking exit), and the blocking rule gives fines a real consequence.
3. **Strong oral-exam material:** overlapping date ranges in SQL, pessimistic locking, a state machine, a many-to-many relationship with attributes, and money in cents. Each one is easy to show in code.
4. **Natural demo story** of about 3 minutes, with seeded data for the "late return" step, so the demo does not depend on waiting for time to pass.
5. **Controlled scope:** 6 tables and about 25 endpoints keep it inside the benchmark range of the analysis (section 12).

**Runner-up:** StudySpace, if you prefer a more original idea without a payment part. Its `EXCLUDE` constraint is a strong talking point, but it moves further away from the reference's pricing core.
