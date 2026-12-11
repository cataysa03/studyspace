// Pure check-in rules (BR14) and the state shown on the door panel.
const policy = require('./policy');

const MINUTE_MS = 60 * 1000;

// booking: { startAt, endAt, createdAt } as Dates. The window opens CHECK_IN_EARLY_MINUTES before the
// start and closes CHECK_IN_GRACE_MINUTES after the later of start and creation (a walk-in booking made
// mid-slot still gets the full grace period), but never after the booking ends.
function checkInWindow({ startAt, endAt, createdAt }, now) {
  const opensAt = new Date(startAt.getTime() - policy.CHECK_IN_EARLY_MINUTES * MINUTE_MS);
  const graceFrom = Math.max(startAt.getTime(), createdAt.getTime());
  const closesAt = new Date(Math.min(graceFrom + policy.CHECK_IN_GRACE_MINUTES * MINUTE_MS, endAt.getTime()));
  let state = 'open';
  if (now < opensAt) state = 'too_early';
  else if (now >= closesAt) state = 'closed';
  return { opensAt, closesAt, state };
}

// Decides what the door panel shows. bookings: today's active bookings of the room
// ({ status, startAt, endAt, createdAt }), closure: a closure in effect now or null,
// isOpen: whether the library is open now.
function panelState({ now, isOpen, closure, bookings }) {
  if (closure) return { state: 'closed', booking: null };
  const occupied = bookings.find((b) => b.status === 'checked_in' && b.startAt <= now && now < b.endAt);
  if (occupied) return { state: 'occupied', booking: occupied };
  const waiting = bookings.find((b) => b.status === 'booked' && checkInWindow(b, now).state === 'open');
  if (waiting) return { state: 'check_in_open', booking: waiting };
  if (!isOpen) return { state: 'outside_hours', booking: null };
  return { state: 'free', booking: null };
}

module.exports = { checkInWindow, panelState };
