// Door panel (kiosk page at each room). Public: check-in and release are authorised by the secret
// booking code and protected by a rate limiter in app.js. Responses contain no personal data.
const express = require('express');
const { query } = require('../db');
const { notFound } = require('../errors');
const { parse, z, roomCode, bookingCode } = require('../validation');
const { toMinutes } = require('../services/slots');
const { panelState, checkInWindow } = require('../services/checkin');
const { openingHoursOf } = require('../services/rooms');
const lifecycle = require('../services/lifecycle');

const router = express.Router();

const paramsSchema = z.object({ room_code: roomCode });
const codeSchema = z.object({ code: bookingCode });

const publicBooking = (b) => b && {
  start_time: b.start_time,
  end_time: b.end_time,
  status: b.status,
  attendees: b.attendees,
};

router.get('/panel/:room_code', async (req, res) => {
  const { room_code: code } = parse(paramsSchema, req.params);
  await lifecycle.sweep();
  const db = { query };
  const { rows: [room] } = await query('SELECT room_key, code, name, floor, capacity, is_active FROM rooms WHERE code = $1', [code]);
  if (!room) throw notFound('Room not found');

  const { rows: [clock] } = await query("SELECT now() AS now, to_char(now(), 'YYYY-MM-DD') AS today, to_char(now(), 'HH24:MI') AS now_time");
  const [hours, closureResult, bookingResult] = await Promise.all([
    openingHoursOf(db, clock.today),
    query(
      `SELECT reason, to_char(ends_at, 'YYYY-MM-DD HH24:MI') AS until FROM closures
        WHERE (room_key = $1 OR room_key IS NULL) AND starts_at <= now() AND ends_at > now()
        ORDER BY ends_at DESC LIMIT 1`,
      [room.room_key],
    ),
    query(
      `SELECT * FROM booking_details
        WHERE room_key = $1 AND status IN ('booked', 'checked_in')
          AND start_at < ($2::date + 1)::timestamptz AND end_at > now()
        ORDER BY start_at`,
      [room.room_key, clock.today],
    ),
  ]);

  const nowMinutes = toMinutes(clock.now_time);
  const isOpen = Boolean(hours) && nowMinutes >= toMinutes(hours.opens_at) && nowMinutes < toMinutes(hours.closes_at);
  const closure = room.is_active ? closureResult.rows[0] ?? null : { reason: 'Room out of service', until: null };
  const todays = bookingResult.rows.map((b) => ({ ...b, startAt: b.start_at, endAt: b.end_at, createdAt: b.created_at }));
  const { state, booking } = panelState({ now: clock.now, isOpen, closure, bookings: todays });

  res.json({
    room: { code: room.code, name: room.name, floor: room.floor, capacity: room.capacity },
    today: clock.today,
    now_time: clock.now_time,
    opening_hours: hours,
    state,
    closure,
    current: publicBooking(booking),
    check_in_closes_at: booking?.status === 'booked' ? checkInWindow(booking, clock.now).closesAt : null,
    upcoming: todays.filter((b) => b !== booking && b.startAt > clock.now).slice(0, 4).map(publicBooking),
  });
});

router.post('/panel/:room_code/check-in', async (req, res) => {
  const { room_code: code } = parse(paramsSchema, req.params);
  const body = parse(codeSchema, req.body);
  const booking = await lifecycle.checkIn(code, body.code);
  res.json(publicBooking(booking));
});

router.post('/panel/:room_code/release', async (req, res) => {
  const { room_code: code } = parse(paramsSchema, req.params);
  const body = parse(codeSchema, req.body);
  const booking = await lifecycle.release(code, body.code);
  res.json(publicBooking(booking));
});

module.exports = router;
