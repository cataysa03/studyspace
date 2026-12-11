// Utilisation report for admins (FR18).
const express = require('express');
const { query } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { parse, z, localDate } = require('../validation');
const { addDays } = require('../services/slots');
const { openMinutesBetween, utilisationPercent } = require('../services/utilisation');

const router = express.Router();
const MAX_RANGE_DAYS = 62;

const rangeSchema = z.object({ from: localDate, to: localDate })
  .refine((r) => r.from <= r.to, { message: 'from must not be after to', path: ['to'] })
  .refine((r) => addDays(r.from, MAX_RANGE_DAYS - 1) >= r.to, { message: `at most ${MAX_RANGE_DAYS} days`, path: ['to'] });

const MINUTES = 'EXTRACT(EPOCH FROM upper(b.period) - lower(b.period)) / 60';

router.get('/stats/utilisation', requireAdmin, async (req, res) => {
  const { from, to } = parse(rangeSchema, req.query);
  const [rooms, hours] = await Promise.all([
    query(
      `SELECT r.room_key, r.code, r.name, r.is_active,
              COUNT(b.booking_key) FILTER (WHERE b.status <> 'cancelled')::int AS bookings,
              COALESCE(SUM(${MINUTES}) FILTER (WHERE b.status <> 'cancelled'), 0)::int AS booked_minutes,
              COALESCE(SUM(${MINUTES}) FILTER (WHERE b.status IN ('checked_in', 'completed')), 0)::int AS used_minutes,
              COUNT(b.booking_key) FILTER (WHERE b.status = 'no_show')::int AS no_shows,
              COUNT(b.booking_key) FILTER (WHERE b.status = 'cancelled')::int AS cancellations
         FROM rooms r
         LEFT JOIN bookings b ON b.room_key = r.room_key
              AND lower(b.period) >= $1::date::timestamptz AND lower(b.period) < ($2::date + 1)::timestamptz
        GROUP BY r.room_key
        ORDER BY r.floor, r.code`,
      [from, to],
    ),
    query("SELECT weekday, to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at FROM opening_hours"),
  ]);
  // Opening hours are the current weekly schedule; closures are not subtracted (documented limitation).
  const openMinutes = openMinutesBetween(from, to, hours.rows);
  res.json({
    from,
    to,
    open_minutes_per_room: openMinutes,
    rooms: rooms.rows.map((r) => ({ ...r, utilisation_percent: utilisationPercent(r.used_minutes, openMinutes) })),
  });
});

module.exports = router;
