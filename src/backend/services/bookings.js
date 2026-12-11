// Booking use cases: create (all booking rules in one transaction), cancel, list, standing.
const config = require('../config');
const policy = require('./policy');
const mailer = require('./mailer');
const { query, transaction } = require('../db');
const { notFound, conflict, PG } = require('../errors');
const { isAdmin } = require('../middleware/auth');
const { validateSlotShape, checkOpeningHours, checkTiming, checkCapacity, checkWeeklyQuota } = require('./slots');
const { assertNotBanned } = require('./penalties');
const { generateCode } = require('./bookingCode');
const { openingHoursOf } = require('./rooms');
const { sweep, loadStanding } = require('./lifecycle');

const DETAILS = 'SELECT * FROM booking_details';
const CODE_ATTEMPTS = 3;

// Minutes the user has booked in the ISO week (Monday-Sunday, local time) containing `date`.
async function weeklyMinutes(db, userKey, date) {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(EXTRACT(EPOCH FROM upper(period) - lower(period)) / 60), 0)::int AS minutes
       FROM bookings
      WHERE user_key = $1 AND status <> 'cancelled'
        AND date_trunc('week', lower(period)) = date_trunc('week', $2::date::timestamptz)`,
    [userKey, date],
  );
  return rows[0].minutes;
}

// The whole check-and-insert runs in one transaction. Overlaps are finally decided by the two
// exclusion constraints in the database, so even simultaneous requests cannot double-book.
async function insertBooking(user, input, slot) {
  return transaction(async (db) => {
    // Serialises concurrent requests of the same user, so two parallel bookings cannot both pass the quota.
    await db.query('SELECT 1 FROM users WHERE user_key = $1 FOR UPDATE', [user.user_key]);

    const { rows: [room] } = await db.query('SELECT room_key, capacity, is_active FROM rooms WHERE room_key = $1', [input.room_key]);
    if (!room) throw notFound('Room not found');
    if (!room.is_active) throw conflict('room_inactive', 'This room is not available for booking'); // BR9
    checkCapacity(input.attendees, room.capacity); // BR8
    checkOpeningHours(await openingHoursOf(db, input.date), slot.start, slot.end); // BR3

    // Local date + time -> instants, converted by PostgreSQL in the library time zone.
    const { rows: [period] } = await db.query(
      'SELECT ($1::date + $2::time)::timestamptz AS start_at, ($1::date + $3::time)::timestamptz AS end_at',
      [input.date, input.start_time, input.end_time],
    );
    checkTiming(period.start_at, new Date()); // BR4

    const { rows: [closure] } = await db.query(
      `SELECT reason FROM closures
        WHERE (room_key = $1 OR room_key IS NULL) AND starts_at < $3 AND ends_at > $2 LIMIT 1`,
      [room.room_key, period.start_at, period.end_at],
    );
    if (closure) throw conflict('room_closed', `The room is closed at that time: ${closure.reason}`); // BR7

    if (!isAdmin(user)) { // BR12: admins are exempt from the student limits
      assertNotBanned(await loadStanding(db, user.user_key), config.timeZone); // BR11
      checkWeeklyQuota(await weeklyMinutes(db, user.user_key, input.date), slot.duration); // BR10
    }

    const { rows: [created] } = await db.query(
      `INSERT INTO bookings (code, room_key, user_key, period, attendees, purpose)
       VALUES ($1, $2, $3, tstzrange($4, $5, '[)'), $6, $7) RETURNING booking_key`,
      [generateCode(), room.room_key, user.user_key, period.start_at, period.end_at, input.attendees, input.purpose],
    );
    const { rows } = await db.query(`${DETAILS} WHERE booking_key = $1`, [created.booking_key]);
    return rows[0];
  });
}

async function createBooking(user, input) {
  const slot = validateSlotShape(input.start_time, input.end_time); // BR1, BR2
  await sweep(); // fresh no-show state before the ban check
  for (let attempt = 1; ; attempt += 1) {
    try {
      const booking = await insertBooking(user, input, slot);
      mailer.bookingConfirmed(user.email, booking);
      return booking;
    } catch (error) {
      if (error.code === PG.exclusionViolation) {
        throw error.constraint === 'bookings_no_user_overlap'
          ? conflict('double_booking', 'You already have a booking at that time')
          : conflict('slot_taken', 'This room is already booked at that time');
      }
      // A random booking code collided with an existing one (BR21): try again with a new code.
      const codeCollision = error.code === PG.uniqueViolation && error.constraint === 'bookings_code_key';
      if (!codeCollision || attempt >= CODE_ATTEMPTS) throw error;
    }
  }
}

// BR13: a student cancels their own booking before it starts; an admin cancels any active booking before it ends.
async function cancelBooking(user, bookingKey) {
  const booking = await transaction(async (db) => {
    const { rows: [found] } = await db.query(
      `SELECT booking_key, user_key, status, lower(period) AS start_at, upper(period) AS end_at
         FROM bookings WHERE booking_key = $1 FOR UPDATE`,
      [bookingKey],
    );
    const admin = isAdmin(user);
    if (!found || (!admin && found.user_key !== user.user_key)) throw notFound('Booking not found');

    const now = new Date();
    const allowed = admin
      ? ['booked', 'checked_in'].includes(found.status) && now < found.end_at
      : found.status === 'booked' && now < found.start_at;
    if (!allowed) throw conflict('booking_not_cancellable', 'This booking can no longer be cancelled');

    const reason = found.user_key === user.user_key ? 'user' : 'admin';
    await db.query(
      `UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancelled_by = $2, cancel_reason = $3
        WHERE booking_key = $1`,
      [bookingKey, user.user_key, reason],
    );
    const { rows } = await db.query(`${DETAILS} WHERE booking_key = $1`, [bookingKey]);
    return rows[0];
  });
  if (booking.cancel_reason === 'admin') mailer.bookingCancelled(booking.email, booking, 'cancelled by the library');
  return booking;
}

async function listMyBookings(userKey) {
  await sweep();
  const { rows } = await query(`${DETAILS} WHERE user_key = $1 ORDER BY start_at DESC`, [userKey]);
  return rows.map(({ email, ...rest }) => rest);
}

// Admin list with optional filters; without a date the newest 200 bookings are returned.
async function listBookings({ date, status, roomKey }) {
  await sweep();
  const { rows } = await query(
    `${DETAILS}
      WHERE ($1::date IS NULL OR (start_at < ($1::date + 1)::timestamptz AND end_at > $1::date::timestamptz))
        AND ($2::booking_status IS NULL OR status = $2)
        AND ($3::int IS NULL OR room_key = $3)
      ORDER BY start_at DESC
      LIMIT 200`,
    [date ?? null, status ?? null, roomKey ?? null],
  );
  return rows;
}

// Strikes, ban and this week's usage for the account page (FR9).
async function getStanding(user) {
  await sweep();
  const { rows: [{ today }] } = await query("SELECT to_char(now(), 'YYYY-MM-DD') AS today");
  const [standing, used] = await Promise.all([
    loadStanding({ query }, user.user_key),
    weeklyMinutes({ query }, user.user_key, today),
  ]);
  const exempt = isAdmin(user);
  return {
    ...standing,
    exempt,
    week_used_minutes: used,
    week_limit_minutes: policy.WEEKLY_LIMIT_MINUTES,
    week_left_minutes: Math.max(0, policy.WEEKLY_LIMIT_MINUTES - used),
    ban_days: policy.BAN_DAYS,
    strike_window_days: policy.STRIKE_WINDOW_DAYS,
  };
}

module.exports = { createBooking, cancelBooking, listMyBookings, listBookings, getStanding, weeklyMinutes };
