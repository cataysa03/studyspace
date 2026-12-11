const express = require('express');
const { requireUser, requireAdmin } = require('../middleware/auth');
const { parse, z, key, keyParam, localDate, localTime } = require('../validation');
const bookings = require('../services/bookings');

const router = express.Router();

const createSchema = z.object({
  room_key: key,
  date: localDate,
  start_time: localTime,
  end_time: localTime,
  attendees: z.number().int().min(1).max(50),
  purpose: z.string().trim().max(200).default(''),
});

const listSchema = z.object({
  date: localDate.optional(),
  status: z.enum(['booked', 'checked_in', 'completed', 'cancelled', 'no_show']).optional(),
  room_key: key.optional(),
});

router.post('/bookings', requireUser, async (req, res) => {
  res.status(201).json(await bookings.createBooking(req.user, parse(createSchema, req.body)));
});

router.get('/bookings', requireAdmin, async (req, res) => {
  const params = parse(listSchema, req.query);
  res.json(await bookings.listBookings({ date: params.date, status: params.status, roomKey: params.room_key }));
});

router.post('/bookings/:booking_key/cancel', requireUser, async (req, res) => {
  const { booking_key: bookingKey } = parse(keyParam('booking_key'), req.params);
  res.json(await bookings.cancelBooking(req.user, bookingKey));
});

router.get('/me/bookings', requireUser, async (req, res) => {
  res.json(await bookings.listMyBookings(req.user.user_key));
});

router.get('/me/standing', requireUser, async (req, res) => {
  res.json(await bookings.getStanding(req.user));
});

module.exports = router;
