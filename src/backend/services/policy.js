// Booking policy of the library. Every business rule reads its numbers from here.
module.exports = Object.freeze({
  SLOT_MINUTES: 30, // BR1: bookings start and end on a 30-minute grid
  MIN_BOOKING_MINUTES: 30, // BR2
  MAX_BOOKING_MINUTES: 180, // BR2: at most 3 hours per booking
  HORIZON_DAYS: 14, // BR4: at most 14 days ahead
  WEEKLY_LIMIT_MINUTES: 360, // BR10: at most 6 hours per ISO week per student
  CHECK_IN_EARLY_MINUTES: 10, // BR14: check-in opens 10 minutes before the start
  CHECK_IN_GRACE_MINUTES: 15, // BR14: ... and closes 15 minutes after the start
  STRIKE_WINDOW_DAYS: 30, // BR11: no-shows counted over the last 30 days
  STRIKES_FOR_BAN: 3, // BR11: three strikes ...
  BAN_DAYS: 7, // BR11: ... ban booking for 7 days
});
