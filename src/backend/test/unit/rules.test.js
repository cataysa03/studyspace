const test = require('node:test');
const assert = require('node:assert/strict');
const { computeStanding, assertNotBanned } = require('../../services/penalties');
const { checkInWindow, panelState } = require('../../services/checkin');
const { openMinutesBetween, utilisationPercent } = require('../../services/utilisation');
const { generateCode, ALPHABET } = require('../../services/bookingCode');
const { hashPassword, verifyPassword } = require('../../services/password');

const now = new Date('2026-12-14T12:00:00Z');
const daysAgo = (days) => new Date(now.getTime() - days * 24 * 3600 * 1000);
const at = (iso) => new Date(`2026-12-14T${iso}:00Z`);

test('BR11 strikes: only the last 30 days count, the third strike bans for 7 days', () => {
  assert.deepEqual(computeStanding([], now), { strikes: 0, strike_limit: 3, banned_until: null });
  assert.equal(computeStanding([daysAgo(1), daysAgo(2)], now).banned_until, null);
  assert.equal(computeStanding([daysAgo(1), daysAgo(2), daysAgo(31)], now).strikes, 2);

  const banned = computeStanding([daysAgo(2), daysAgo(5), daysAgo(9)], now);
  assert.equal(banned.strikes, 3);
  assert.deepEqual(banned.banned_until, new Date(daysAgo(2).getTime() + 7 * 24 * 3600 * 1000));
  assert.throws(() => assertNotBanned(banned), (error) => error.status === 403 && error.code === 'booking_banned');

  // ban expired: the latest strike is more than 7 days old
  assert.equal(computeStanding([daysAgo(8), daysAgo(9), daysAgo(10)], now).banned_until, null);
});

test('BR14 check-in window: early, grace, late creation and the end cap', () => {
  const booking = { startAt: at('10:00'), endAt: at('11:00'), createdAt: at('08:00') };
  assert.equal(checkInWindow(booking, at('09:49')).state, 'too_early');
  assert.equal(checkInWindow(booking, at('09:50')).state, 'open');
  assert.equal(checkInWindow(booking, at('10:14')).state, 'open');
  assert.equal(checkInWindow(booking, at('10:15')).state, 'closed');

  // walk-in booking created mid-slot gets its own 15 minutes of grace
  const walkIn = { startAt: at('10:00'), endAt: at('11:00'), createdAt: at('10:20') };
  assert.equal(checkInWindow(walkIn, at('10:30')).state, 'open');
  assert.deepEqual(checkInWindow(walkIn, at('10:30')).closesAt, at('10:35'));

  // the window never closes after the booking ends
  const late = { startAt: at('10:00'), endAt: at('10:30'), createdAt: at('10:25') };
  assert.deepEqual(checkInWindow(late, at('10:26')).closesAt, at('10:30'));
});

test('door panel state: closure, occupied, check-in open, outside hours, free', () => {
  const booked = { status: 'booked', startAt: at('12:00'), endAt: at('13:00'), createdAt: at('08:00') };
  const inUse = { ...booked, status: 'checked_in' };
  assert.equal(panelState({ now: at('12:05'), isOpen: true, closure: { reason: 'x' }, bookings: [inUse] }).state, 'closed');
  assert.equal(panelState({ now: at('12:05'), isOpen: true, closure: null, bookings: [inUse] }).state, 'occupied');
  assert.equal(panelState({ now: at('11:55'), isOpen: true, closure: null, bookings: [booked] }).state, 'check_in_open');
  assert.equal(panelState({ now: at('11:00'), isOpen: true, closure: null, bookings: [booked] }).state, 'free');
  assert.equal(panelState({ now: at('23:00'), isOpen: false, closure: null, bookings: [] }).state, 'outside_hours');
  assert.equal(panelState({ now: at('12:05'), isOpen: true, closure: null, bookings: [booked] }).booking, booked);
});

test('utilisation: open minutes over a date range and percentage rounding', () => {
  const hours = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    opens_at: weekday === 7 ? null : '08:00',
    closes_at: weekday === 7 ? null : (weekday === 6 ? '12:00' : '18:00'),
  }));
  assert.equal(openMinutesBetween('2026-12-14', '2026-12-14', hours), 600); // Monday
  assert.equal(openMinutesBetween('2026-12-14', '2026-12-20', hours), 5 * 600 + 240); // whole week, Sunday closed
  assert.equal(utilisationPercent(200, 600), 33.3);
  assert.equal(utilisationPercent(10, 0), 0);
});

test('BR21 booking codes: 6 characters, no look-alike characters, practically unique', () => {
  assert.equal(/[01IO]/.test(ALPHABET), false);
  const codes = new Set(Array.from({ length: 2000 }, generateCode));
  for (const code of codes) assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.ok(codes.size > 1990);
});

test('password hashing: salted, verifiable, rejects wrong input', async () => {
  const hash = await hashPassword('correct horse');
  assert.notEqual(hash, await hashPassword('correct horse'));
  assert.equal(await verifyPassword('correct horse', hash), true);
  assert.equal(await verifyPassword('wrong horse', hash), false);
  assert.equal(await verifyPassword('correct horse', 'not-a-hash'), false);
});
