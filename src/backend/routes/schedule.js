// Library schedule: weekly opening hours and closures.
const express = require('express');
const { query, transaction } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { notFound } = require('../errors');
const { parse, z, key, keyParam, localTime, localDateTime } = require('../validation');
const { toMinutes } = require('../services/slots');
const policy = require('../services/policy');
const mailer = require('../services/mailer');

const router = express.Router();

const onGrid = (time) => toMinutes(time) % policy.SLOT_MINUTES === 0;

// BR20: both times or neither (closed day), on the slot grid, closing after opening.
const daySchema = z.object({
  weekday: z.number().int().min(1).max(7),
  opens_at: localTime.nullable(),
  closes_at: localTime.nullable(),
}).refine((d) => (d.opens_at === null) === (d.closes_at === null), { message: 'set both times or neither (closed)' })
  .refine((d) => d.opens_at === null || (onGrid(d.opens_at) && onGrid(d.closes_at)), { message: `times must be on a ${policy.SLOT_MINUTES}-minute grid` })
  .refine((d) => d.opens_at === null || toMinutes(d.closes_at) > toMinutes(d.opens_at), { message: 'closing time must be after opening time' })
  .refine((d) => d.opens_at === null || d.opens_at !== '24:00', { message: 'opening time cannot be 24:00' });

const hoursSchema = z.object({
  weekdays: z.array(daySchema).length(7)
    .refine((days) => new Set(days.map((d) => d.weekday)).size === 7, { message: 'each weekday exactly once' }),
});

const closureSchema = z.object({
  room_key: key.nullable(),
  starts_at: localDateTime,
  ends_at: localDateTime,
  reason: z.string().trim().min(1).max(200),
}).refine((c) => c.ends_at > c.starts_at, { message: 'the end must be after the start', path: ['ends_at'] });

const HOURS_SQL = `SELECT weekday, to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at
                     FROM opening_hours ORDER BY weekday`;

const CLOSURE_SQL = `
  SELECT c.closure_key, c.room_key, r.code AS room_code, r.name AS room_name, c.reason, c.starts_at, c.ends_at,
         to_char(c.starts_at, 'YYYY-MM-DD"T"HH24:MI') AS starts_local,
         to_char(c.ends_at, 'YYYY-MM-DD"T"HH24:MI') AS ends_local
    FROM closures c LEFT JOIN rooms r ON r.room_key = c.room_key`;

// Public: weekly hours plus the library clock, so clients show local dates without guessing the time zone.
router.get('/opening-hours', async (req, res) => {
  const [hours, clock] = await Promise.all([
    query(HOURS_SQL),
    query("SELECT current_setting('TimeZone') AS timezone, to_char(now(), 'YYYY-MM-DD') AS today, to_char(now(), 'HH24:MI') AS now_time"),
  ]);
  res.json({ ...clock.rows[0], weekdays: hours.rows });
});

router.put('/opening-hours', requireAdmin, async (req, res) => {
  const { weekdays } = parse(hoursSchema, req.body);
  await transaction(async (db) => {
    for (const day of weekdays) {
      await db.query('UPDATE opening_hours SET opens_at = $2, closes_at = $3 WHERE weekday = $1', [day.weekday, day.opens_at, day.closes_at]);
    }
  });
  const { rows } = await query(HOURS_SQL);
  res.json({ weekdays: rows });
});

// Public: closures that are in effect now or in the future.
router.get('/closures', async (req, res) => {
  const { rows } = await query(`${CLOSURE_SQL} WHERE c.ends_at > now() ORDER BY c.starts_at`);
  res.json(rows);
});

// BR17: a new closure cancels every active booking it overlaps, in the same transaction.
router.post('/closures', requireAdmin, async (req, res) => {
  const body = parse(closureSchema, req.body);
  const { closure, cancelled } = await transaction(async (db) => {
    if (body.room_key !== null) {
      const { rowCount } = await db.query('SELECT 1 FROM rooms WHERE room_key = $1', [body.room_key]);
      if (!rowCount) throw notFound('Room not found');
    }
    const { rows: [created] } = await db.query(
      `INSERT INTO closures (room_key, starts_at, ends_at, reason)
       VALUES ($1, $2::timestamp::timestamptz, $3::timestamp::timestamptz, $4) RETURNING closure_key`,
      [body.room_key, body.starts_at, body.ends_at, body.reason],
    );
    const { rows: hit } = await db.query(
      `UPDATE bookings b SET status = 'cancelled', cancelled_at = now(), cancelled_by = $1, cancel_reason = 'closure'
         FROM closures c
        WHERE c.closure_key = $2 AND b.status IN ('booked', 'checked_in')
          AND (c.room_key IS NULL OR b.room_key = c.room_key)
          AND b.period && tstzrange(c.starts_at, c.ends_at)
        RETURNING b.booking_key`,
      [req.user.user_key, created.closure_key],
    );
    const { rows: details } = await db.query('SELECT * FROM booking_details WHERE booking_key = ANY($1::int[])', [hit.map((b) => b.booking_key)]);
    const { rows: [saved] } = await db.query(`${CLOSURE_SQL} WHERE c.closure_key = $1`, [created.closure_key]);
    return { closure: saved, cancelled: details };
  });
  cancelled.forEach((b) => mailer.bookingCancelled(b.email, b, `closure: ${body.reason}`));
  res.status(201).json({ ...closure, cancelled_bookings: cancelled.length });
});

router.delete('/closures/:closure_key', requireAdmin, async (req, res) => {
  const { closure_key: closureKey } = parse(keyParam('closure_key'), req.params);
  const { rowCount } = await query('DELETE FROM closures WHERE closure_key = $1', [closureKey]);
  if (!rowCount) throw notFound('Closure not found');
  res.status(204).end();
});

module.exports = router;
