// Booking lifecycle: the automatic sweep and the door-panel transitions (check-in, release).
//
//   booked ──check-in──▶ checked_in ──end / release──▶ completed
//     │                      │
//     ├──window closed──▶ no_show      (sweep, one strike)
//     └──cancel──▶ cancelled ◀──admin / closure
const config = require('../config');
const policy = require('./policy');
const mailer = require('./mailer');
const { query, transaction } = require('../db');
const { ApiError, conflict } = require('../errors');
const { checkInWindow } = require('./checkin');
const { computeStanding } = require('./penalties');

const DETAILS = 'SELECT * FROM booking_details';

// Strike/ban standing of a user (BR11), computed from the no-show bookings.
async function loadStanding(db, userKey, now = new Date()) {
  const { rows } = await db.query(
    `SELECT lower(period) AS start_at FROM bookings
      WHERE user_key = $1 AND status = 'no_show' AND lower(period) > now() - make_interval(days => $2)`,
    [userKey, policy.STRIKE_WINDOW_DAYS],
  );
  return computeStanding(rows.map((r) => r.start_at), now);
}

// Marks expired bookings. It is idempotent, so it runs both on a timer (server.js) and right before
// requests that depend on fresh state. The no-show condition is the SQL form of checkInWindow():
// the window closes GRACE minutes after the later of start and creation, but never after the end.
// Concurrent sweeps would update the same rows in different orders and could deadlock, so they are
// serialised with a transaction-level advisory lock.
const SWEEP_LOCK = 724001;

async function sweep() {
  const noShows = await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock($1)', [SWEEP_LOCK]);
    const { rows } = await db.query(
      `UPDATE bookings SET status = 'no_show'
        WHERE status = 'booked'
          AND now() >= LEAST(GREATEST(lower(period), created_at) + make_interval(mins => $1), upper(period))
        RETURNING user_key`,
      [policy.CHECK_IN_GRACE_MINUTES],
    );
    await db.query("UPDATE bookings SET status = 'completed' WHERE status = 'checked_in' AND upper(period) <= now()");
    return rows;
  });

  // Tell a student when this sweep is the one that banned them.
  for (const userKey of new Set(noShows.map((r) => r.user_key))) {
    const standing = await loadStanding({ query }, userKey);
    if (standing.banned_until && standing.strikes === policy.STRIKES_FOR_BAN) {
      const { rows } = await query('SELECT email FROM users WHERE user_key = $1', [userKey]);
      mailer.banIssued(rows[0].email, standing.banned_until);
    }
  }
  return noShows.length;
}

// Locks the booking identified by room code + booking code. A wrong room behaves like a wrong code,
// so the panel never confirms that a code exists elsewhere.
async function lockByCode(db, roomCode, code) {
  const { rows } = await db.query(
    `SELECT b.booking_key, b.status, lower(b.period) AS start_at, upper(b.period) AS end_at, b.created_at
       FROM bookings b JOIN rooms r ON r.room_key = b.room_key
      WHERE r.code = $1 AND b.code = $2
        FOR UPDATE OF b`,
    [roomCode, code],
  );
  if (!rows[0]) throw new ApiError(404, 'invalid_booking_code', 'No booking with this code for this room');
  return rows[0];
}

const timeOf = (date) => new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', timeZone: config.timeZone,
}).format(date);

// BR14: booked -> checked_in, only inside the check-in window.
async function checkIn(roomCode, code, now = new Date()) {
  return transaction(async (db) => {
    const booking = await lockByCode(db, roomCode, code);
    if (booking.status === 'checked_in') throw conflict('already_checked_in', 'This booking is already checked in');
    if (booking.status !== 'booked') throw conflict('booking_not_active', `This booking is ${booking.status.replace('_', ' ')}`);

    const window = checkInWindow({ startAt: booking.start_at, endAt: booking.end_at, createdAt: booking.created_at }, now);
    if (window.state === 'too_early') {
      throw conflict('check_in_closed', `Check-in opens at ${timeOf(window.opensAt)}`);
    }
    if (window.state === 'closed') throw conflict('check_in_closed', 'The check-in window has closed');

    await db.query("UPDATE bookings SET status = 'checked_in', checked_in_at = now() WHERE booking_key = $1", [booking.booking_key]);
    const { rows } = await db.query(`${DETAILS} WHERE booking_key = $1`, [booking.booking_key]);
    return rows[0];
  });
}

// BR16: a checked-in booking ends now; the rest of the period becomes free for others.
async function release(roomCode, code) {
  return transaction(async (db) => {
    const booking = await lockByCode(db, roomCode, code);
    if (booking.status !== 'checked_in') throw conflict('booking_not_active', 'Only a checked-in booking can be released');
    await db.query(
      `UPDATE bookings
          SET status = 'completed',
              period = tstzrange(lower(period), LEAST(upper(period), GREATEST(now(), lower(period) + interval '1 minute')))
        WHERE booking_key = $1`,
      [booking.booking_key],
    );
    const { rows } = await db.query(`${DETAILS} WHERE booking_key = $1`, [booking.booking_key]);
    return rows[0];
  });
}

module.exports = { sweep, loadStanding, checkIn, release };
