\set ON_ERROR_STOP on

-- StudySpace schema. Executed once by the postgres image on an empty data volume,
-- connected to ${POSTGRES_DB} as ${POSTGRES_USER} (the database owner).
-- The application role is created afterwards by 02-app-role.sh.

-- btree_gist lets a GiST exclusion constraint combine "=" on an integer column
-- with "&&" (overlaps) on a range column. It ships with PostgreSQL.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------- enumerations
CREATE TYPE user_role AS ENUM ('student', 'admin');
CREATE TYPE booking_status AS ENUM ('booked', 'checked_in', 'completed', 'cancelled', 'no_show');

-- ---------------------------------------------------------------- tables
CREATE TABLE users
(
    user_key   SERIAL PRIMARY KEY,
    username   VARCHAR(50)  NOT NULL,
    email      VARCHAR(255) NOT NULL UNIQUE,
    password   VARCHAR(255) NOT NULL,
    role       user_role    NOT NULL DEFAULT 'student',
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
-- usernames are unique regardless of letter case
CREATE UNIQUE INDEX users_username_lower_key ON users (lower(username));

CREATE TABLE rooms
(
    room_key    SERIAL PRIMARY KEY,
    code        VARCHAR(12)  NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{2,12}$'),
    name        VARCHAR(100) NOT NULL,
    floor       SMALLINT     NOT NULL DEFAULT 0 CHECK (floor BETWEEN -5 AND 50),
    capacity    SMALLINT     NOT NULL CHECK (capacity BETWEEN 1 AND 50),
    description TEXT         NOT NULL DEFAULT '',
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE amenities
(
    amenity_key SERIAL PRIMARY KEY,
    name        VARCHAR(60) NOT NULL UNIQUE
);

-- many-to-many: which amenities a room offers
CREATE TABLE room_amenities
(
    room_key    INTEGER NOT NULL REFERENCES rooms (room_key) ON DELETE CASCADE,
    amenity_key INTEGER NOT NULL REFERENCES amenities (amenity_key) ON DELETE CASCADE,
    PRIMARY KEY (room_key, amenity_key)
);

-- Weekly opening hours in library local time. NULL times = closed on that day.
-- weekday follows ISO 8601: 1 = Monday ... 7 = Sunday. closes_at may be 24:00.
CREATE TABLE opening_hours
(
    weekday   SMALLINT PRIMARY KEY CHECK (weekday BETWEEN 1 AND 7),
    opens_at  TIME,
    closes_at TIME,
    CHECK ((opens_at IS NULL) = (closes_at IS NULL)),
    CHECK (closes_at > opens_at)
);

-- A closure blocks one room, or the whole library when room_key is NULL.
CREATE TABLE closures
(
    closure_key SERIAL PRIMARY KEY,
    room_key    INTEGER REFERENCES rooms (room_key) ON DELETE CASCADE,
    starts_at   TIMESTAMPTZ  NOT NULL,
    ends_at     TIMESTAMPTZ  NOT NULL,
    reason      VARCHAR(200) NOT NULL,
    CHECK (ends_at > starts_at)
);

CREATE TABLE bookings
(
    booking_key   SERIAL PRIMARY KEY,
    code          CHAR(6)        NOT NULL UNIQUE,
    room_key      INTEGER        NOT NULL REFERENCES rooms (room_key),
    user_key      INTEGER        NOT NULL REFERENCES users (user_key),
    period        TSTZRANGE      NOT NULL,
    attendees     SMALLINT       NOT NULL CHECK (attendees >= 1),
    purpose       VARCHAR(200)   NOT NULL DEFAULT '',
    status        booking_status NOT NULL DEFAULT 'booked',
    created_at    TIMESTAMPTZ    NOT NULL DEFAULT now(),
    checked_in_at TIMESTAMPTZ,
    cancelled_at  TIMESTAMPTZ,
    cancelled_by  INTEGER REFERENCES users (user_key),
    cancel_reason VARCHAR(20) CHECK (cancel_reason IN ('user', 'admin', 'closure')),
    CHECK (NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period)),
    CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
    CHECK (status NOT IN ('checked_in', 'completed') OR checked_in_at IS NOT NULL),
    -- BR5: a room never has two active bookings whose periods overlap
    CONSTRAINT bookings_no_room_overlap EXCLUDE USING gist (room_key WITH =, period WITH &&)
        WHERE (status IN ('booked', 'checked_in')),
    -- BR6: a person never holds two active bookings at the same time
    CONSTRAINT bookings_no_user_overlap EXCLUDE USING gist (user_key WITH =, period WITH &&)
        WHERE (status IN ('booked', 'checked_in'))
);

-- ---------------------------------------------------------------- indexes
CREATE INDEX idx_bookings_status ON bookings (status);
CREATE INDEX idx_bookings_period ON bookings USING gist (period);
CREATE INDEX idx_room_amenities_amenity ON room_amenities (amenity_key);
CREATE INDEX idx_closures_room ON closures (room_key);
CREATE INDEX idx_closures_range ON closures (starts_at, ends_at);

-- ---------------------------------------------------------------- reference data
INSERT INTO amenities (name)
VALUES ('Whiteboard'),
       ('Large screen'),
       ('Power outlets'),
       ('Video conferencing'),
       ('Quiet zone'),
       ('Wheelchair accessible');

INSERT INTO opening_hours (weekday, opens_at, closes_at)
VALUES (1, '08:00', '22:00'),
       (2, '08:00', '22:00'),
       (3, '08:00', '22:00'),
       (4, '08:00', '22:00'),
       (5, '08:00', '20:00'),
       (6, '10:00', '18:00'),
       (7, '10:00', '18:00');

-- ---------------------------------------------------------------- views
-- Bookings with room, owner and local date/times. The application sets the session time zone to
-- the library time zone (APP_TIMEZONE), so ::date and to_char() return library local values.
CREATE VIEW booking_details AS
SELECT b.booking_key,
       b.code,
       b.room_key,
       r.code                                        AS room_code,
       r.name                                        AS room_name,
       b.user_key,
       u.username,
       u.email,
       to_char(lower(b.period), 'YYYY-MM-DD')        AS date,
       to_char(lower(b.period), 'HH24:MI')           AS start_time,
       CASE
           WHEN upper(b.period)::date > lower(b.period)::date THEN '24:00'
           ELSE to_char(upper(b.period), 'HH24:MI')
           END                                       AS end_time,
       lower(b.period)                               AS start_at,
       upper(b.period)                               AS end_at,
       b.attendees,
       b.purpose,
       b.status,
       b.created_at,
       b.checked_in_at,
       b.cancelled_at,
       b.cancel_reason
FROM bookings b
         JOIN rooms r ON r.room_key = b.room_key
         JOIN users u ON u.user_key = b.user_key;
