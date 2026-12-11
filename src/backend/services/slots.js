// Pure rules about the requested time slot. No database, no clock: everything is passed in,
// so each rule can be unit-tested. Times are local wall-clock strings in the library time zone.
const policy = require('./policy');
const { badRequest, conflict } = require('../errors');

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

// "09:30" -> 570, "24:00" -> 1440
function toMinutes(hhmm) {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return hours * 60 + minutes;
}

// 570 -> "09:30"
function fromMinutes(total) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

// ISO weekday of a calendar date: 1 = Monday ... 7 = Sunday (independent of any time zone).
function isoWeekday(date) {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day;
}

// "2026-12-14" + 3 -> "2026-12-17"
function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// BR1 + BR2: aligned to the slot grid, inside one day, 30-180 minutes long.
function validateSlotShape(startTime, endTime) {
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  const { SLOT_MINUTES, MIN_BOOKING_MINUTES, MAX_BOOKING_MINUTES } = policy;
  if (start % SLOT_MINUTES !== 0 || end % SLOT_MINUTES !== 0) {
    throw badRequest(`Start and end must be on a ${SLOT_MINUTES}-minute grid`, 'invalid_slot');
  }
  if (start >= 24 * 60 || end <= start) {
    throw badRequest('The end must be after the start on the same day', 'invalid_slot');
  }
  const duration = end - start;
  if (duration < MIN_BOOKING_MINUTES || duration > MAX_BOOKING_MINUTES) {
    throw badRequest(`A booking lasts ${MIN_BOOKING_MINUTES} to ${MAX_BOOKING_MINUTES} minutes`, 'invalid_slot');
  }
  return { start, end, duration };
}

// BR3: hours = { opens_at: "08:00", closes_at: "22:00" } or null/empty when the library is closed that day.
function checkOpeningHours(hours, start, end) {
  if (!hours?.opens_at) {
    throw badRequest('The library is closed on this day', 'outside_opening_hours');
  }
  if (start < toMinutes(hours.opens_at) || end > toMinutes(hours.closes_at)) {
    throw badRequest(`Bookings on this day must be between ${hours.opens_at} and ${hours.closes_at}`, 'outside_opening_hours');
  }
}

// BR4: the start slot may be the one in progress (walk-in) but not an earlier one; at most HORIZON_DAYS ahead.
function checkTiming(startAt, now) {
  if (startAt.getTime() + policy.SLOT_MINUTES * MINUTE_MS <= now.getTime()) {
    throw badRequest('This time slot is already over', 'slot_in_past');
  }
  if (startAt.getTime() > now.getTime() + policy.HORIZON_DAYS * DAY_MS) {
    throw badRequest(`Bookings can be made at most ${policy.HORIZON_DAYS} days ahead`, 'too_far_ahead');
  }
}

// BR8
function checkCapacity(attendees, capacity) {
  if (attendees > capacity) {
    throw badRequest(`This room holds at most ${capacity} people`, 'capacity_exceeded');
  }
}

// BR10: usedMinutes = minutes already booked in the same ISO week.
function checkWeeklyQuota(usedMinutes, requestedMinutes, limit = policy.WEEKLY_LIMIT_MINUTES) {
  if (usedMinutes + requestedMinutes > limit) {
    const left = Math.max(0, limit - usedMinutes);
    throw conflict('weekly_quota_exceeded', `Weekly limit is ${limit / 60} hours; you have ${left} minutes left in that week`);
  }
}

module.exports = {
  toMinutes,
  fromMinutes,
  isoWeekday,
  addDays,
  validateSlotShape,
  checkOpeningHours,
  checkTiming,
  checkCapacity,
  checkWeeklyQuota,
};
