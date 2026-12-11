// Booking rules, concurrency, the lifecycle and the door panel. Opening hours are set to all day while
// these tests run (and restored afterwards), so they work at any time of day.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  Client, admin, newStudent, createRoom, clock, db, run, ALL_DAY, addDays, toMinutes, fromMinutes, isoWeekday,
} = require('./support');

let op;
let originalHours;
let rooms; // { a, b, c } test rooms of this run
let today;
let tomorrow;

const book = (client, room, date, start, end, extra = {}) =>
  client.post('/bookings', { room_key: room.room_key, date, start_time: start, end_time: end, attendees: 1, ...extra });

// Inserts a booking directly (fixture) for situations that need the past, e.g. no-shows.
async function insertPastBooking(userKey, roomKey, { minutesAgoStart, minutes = 60, status, createdMinutesAgo = 2 * 24 * 60 }) {
  const { rows } = await db.query(
    `INSERT INTO bookings (code, room_key, user_key, period, attendees, status, created_at)
     VALUES (upper(substr(md5(random()::text), 1, 6)), $1, $2,
             tstzrange(now() - make_interval(mins => $3), now() - make_interval(mins => $3) + make_interval(mins => $4)),
             1, $5, now() - make_interval(mins => $6))
     RETURNING booking_key`,
    [roomKey, userKey, minutesAgoStart, minutes, status, createdMinutesAgo],
  );
  return rows[0].booking_key;
}

test.before(async () => {
  op = await admin();
  originalHours = (await clock()).weekdays;
  assert.equal((await op.put('/opening-hours', { weekdays: ALL_DAY })).status, 200);
  rooms = {
    a: await createRoom(op, 'A'),
    b: await createRoom(op, 'B'),
    c: await createRoom(op, 'C', { capacity: 2 }),
  };
  ({ today } = await clock());
  tomorrow = addDays(today, 1);
});

test.after(async () => {
  await op.put('/opening-hours', { weekdays: originalHours });
  for (const room of Object.values(rooms)) await op.put(`/rooms/${room.room_key}`, { ...room, is_active: false });
  await db.pool.end();
});

test('create a booking: code, local times, owner-only listing', async () => {
  const s = await newStudent();
  const res = await book(s, rooms.a, tomorrow, '10:00', '11:30', { attendees: 3, purpose: 'Study group' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.match(res.body.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(res.body.status, 'booked');
  assert.equal(res.body.date, tomorrow);
  assert.equal(res.body.start_time, '10:00');
  assert.equal(res.body.end_time, '11:30');
  assert.equal(res.body.room_code, rooms.a.code);

  const mine = (await s.get('/me/bookings')).body;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].email, undefined);
  const other = await newStudent();
  assert.equal((await other.get('/me/bookings')).body.length, 0);
  assert.ok((await op.get(`/bookings?date=${tomorrow}&room_key=${rooms.a.room_key}`)).body.some((b) => b.code === res.body.code));
});

test('booking rules: grid, duration, capacity, past, horizon, opening hours, validation', async () => {
  const s = await newStudent();
  const code = async (...args) => (await book(s, ...args)).body.code;
  assert.equal(await code(rooms.a, tomorrow, '10:15', '11:00'), 'invalid_slot');
  assert.equal(await code(rooms.a, tomorrow, '10:00', '14:00'), 'invalid_slot');
  assert.equal(await code(rooms.c, tomorrow, '10:00', '11:00', { attendees: 3 }), 'capacity_exceeded');
  assert.equal(await code(rooms.a, addDays(today, -1), '10:00', '11:00'), 'slot_in_past');
  assert.equal(await code(rooms.a, addDays(today, 15), '10:00', '11:00'), 'too_far_ahead');
  assert.equal(await code(rooms.a, tomorrow, '24:00', '24:00'), 'invalid_slot');
  assert.equal((await s.post('/bookings', { room_key: rooms.a.room_key, date: '2026-02-30', start_time: '10:00', end_time: '11:00', attendees: 1 })).status, 400);
  assert.equal((await s.post('/bookings', { room_key: 999999, date: tomorrow, start_time: '10:00', end_time: '11:00', attendees: 1 })).status, 404);

  // opening hours of tomorrow's weekday limited to 08:00-12:00
  const weekday = isoWeekday(tomorrow);
  await op.put('/opening-hours', { weekdays: ALL_DAY.map((d) => (d.weekday === weekday ? { weekday, opens_at: '08:00', closes_at: '12:00' } : d)) });
  try {
    assert.equal(await code(rooms.a, tomorrow, '11:30', '12:30'), 'outside_opening_hours');
    assert.equal(await code(rooms.a, tomorrow, '07:30', '08:30'), 'outside_opening_hours');
  } finally {
    await op.put('/opening-hours', { weekdays: ALL_DAY });
  }
});

test('BR5: two simultaneous requests for the same slot, exactly one wins', async () => {
  const [s1, s2] = await Promise.all([newStudent(), newStudent()]);
  const results = await Promise.all([
    book(s1, rooms.b, tomorrow, '14:00', '15:00'),
    book(s2, rooms.b, tomorrow, '14:00', '15:00'),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(results.find((r) => r.status === 409).body.code, 'slot_taken');

  // overlapping by 30 minutes is rejected, touching ranges are fine
  assert.equal((await book(await newStudent(), rooms.b, tomorrow, '14:30', '15:30')).body.code, 'slot_taken');
  assert.equal((await book(await newStudent(), rooms.b, tomorrow, '15:00', '16:00')).status, 201);
});

test('BR6: one person cannot hold two rooms at the same time', async () => {
  const s = await newStudent();
  assert.equal((await book(s, rooms.a, tomorrow, '16:00', '17:00')).status, 201);
  const second = await book(s, rooms.b, tomorrow, '16:30', '17:30');
  assert.equal(second.status, 409);
  assert.equal(second.body.code, 'double_booking');
});

test('BR10: weekly quota of 6 hours per ISO week', async () => {
  const s = await newStudent();
  const monday = addDays(today, 8 - isoWeekday(today)); // Monday of next week, at most 7 days ahead
  assert.equal((await book(s, rooms.a, monday, '08:00', '11:00')).status, 201);
  assert.equal((await book(s, rooms.a, addDays(monday, 1), '08:00', '11:00')).status, 201);
  const over = await book(s, rooms.b, addDays(monday, 2), '08:00', '08:30');
  assert.equal(over.status, 409);
  assert.equal(over.body.code, 'weekly_quota_exceeded');
  // the admin is exempt from the quota (the booking is cancelled again so later runs are not blocked)
  const exempt = await book(op, rooms.b, addDays(monday, 2), '08:00', '08:30');
  assert.equal(exempt.status, 201);
  await op.post(`/bookings/${exempt.body.booking_key}/cancel`);
});

test('BR15/BR11: missed check-ins become no-shows, three of them ban the student', async () => {
  const s = await newStudent();
  // started 20 minutes ago, never checked in -> the next sweep marks it as a no-show
  const missed = await insertPastBooking(s.user.user_key, rooms.c.room_key, { minutesAgoStart: 20, status: 'booked' });
  const mine = (await s.get('/me/bookings')).body;
  assert.equal(mine.find((b) => b.booking_key === missed).status, 'no_show');
  assert.equal((await s.get('/me/standing')).body.strikes, 1);
  assert.equal((await book(s, rooms.a, tomorrow, '18:00', '19:00')).status, 201);

  await insertPastBooking(s.user.user_key, rooms.c.room_key, { minutesAgoStart: 3 * 24 * 60, status: 'no_show' });
  await insertPastBooking(s.user.user_key, rooms.c.room_key, { minutesAgoStart: 6 * 24 * 60, status: 'no_show' });
  const standing = (await s.get('/me/standing')).body;
  assert.equal(standing.strikes, 3);
  assert.ok(new Date(standing.banned_until) > new Date());

  const blocked = await book(s, rooms.a, tomorrow, '20:00', '21:00');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'booking_banned');
});

test('BR13: cancellation rights and states', async () => {
  const [owner, stranger] = await Promise.all([newStudent(), newStudent()]);
  const first = (await book(owner, rooms.c, tomorrow, '08:00', '09:00')).body;
  const second = (await book(owner, rooms.c, tomorrow, '09:00', '10:00')).body;

  assert.equal((await stranger.post(`/bookings/${first.booking_key}/cancel`)).status, 404);
  const cancelled = await owner.post(`/bookings/${first.booking_key}/cancel`);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.status, 'cancelled');
  assert.equal(cancelled.body.cancel_reason, 'user');
  const again = await owner.post(`/bookings/${first.booking_key}/cancel`);
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'booking_not_cancellable');

  // the cancelled slot is free again
  assert.equal((await book(stranger, rooms.c, tomorrow, '08:00', '09:00')).status, 201);
  const byAdmin = await op.post(`/bookings/${second.booking_key}/cancel`);
  assert.equal(byAdmin.body.cancel_reason, 'admin');
});

test('door panel: walk-in booking, check-in window, check-in, release', async () => {
  const s = await newStudent();
  const now = toMinutes((await clock()).now_time);
  const slotStart = fromMinutes(now - (now % 30));
  const slotEnd = fromMinutes(now - (now % 30) + 30);
  const walkIn = await book(s, rooms.a, today, slotStart, slotEnd);
  assert.equal(walkIn.status, 201, JSON.stringify(walkIn.body));
  const { code } = walkIn.body;

  const panel = new Client();
  const before = (await panel.get(`/panel/${rooms.a.code.toLowerCase()}`)).body;
  assert.equal(before.state, 'check_in_open');
  assert.equal(before.current.start_time, slotStart);
  assert.ok(before.check_in_closes_at);
  // no personal data and never the booking code on a public screen
  for (const field of ['username', 'email', 'user_key', 'purpose']) assert.equal(JSON.stringify(before).includes(`"${field}"`), false);
  assert.equal(JSON.stringify(before).includes(code), false);

  assert.equal((await panel.post(`/panel/${rooms.a.code}/check-in`, { code: 'AAAAAA' })).body.code, 'invalid_booking_code');
  assert.equal((await panel.post(`/panel/${rooms.b.code}/check-in`, { code })).body.code, 'invalid_booking_code'); // wrong room
  assert.equal((await panel.post(`/panel/${rooms.a.code}/check-in`, { code: '12' })).status, 400);

  const future = (await book(s, rooms.b, tomorrow, '06:00', '07:00')).body;
  const early = await panel.post(`/panel/${rooms.b.code}/check-in`, { code: future.code });
  assert.equal(early.status, 409);
  assert.equal(early.body.code, 'check_in_closed');

  assert.equal((await panel.post(`/panel/${rooms.a.code}/release`, { code })).body.code, 'booking_not_active');
  const checkedIn = await panel.post(`/panel/${rooms.a.code}/check-in`, { code: code.toLowerCase() });
  assert.equal(checkedIn.status, 200);
  assert.equal(checkedIn.body.status, 'checked_in');
  assert.equal((await panel.post(`/panel/${rooms.a.code}/check-in`, { code })).body.code, 'already_checked_in');
  assert.equal((await panel.get(`/panel/${rooms.a.code}`)).body.state, 'occupied');
  assert.equal((await s.post(`/bookings/${walkIn.body.booking_key}/cancel`)).body.code, 'booking_not_cancellable');

  const released = await panel.post(`/panel/${rooms.a.code}/release`, { code });
  assert.equal(released.body.status, 'completed');
  assert.notEqual((await panel.get(`/panel/${rooms.a.code}`)).body.state, 'occupied');
  // the rest of the slot can be booked by someone else
  assert.equal((await book(await newStudent(), rooms.a, today, slotStart, slotEnd)).status, 201);
  assert.equal((await panel.get('/panel/NOPE-404')).status, 404);
});

test('BR17: a closure cancels overlapping bookings and blocks new ones', async () => {
  const s = await newStudent();
  const day = addDays(today, 2);
  const hit = (await book(s, rooms.c, day, '12:00', '13:00')).body;
  const safe = (await book(s, rooms.c, day, '14:00', '15:00')).body;

  const closure = await op.post('/closures', { room_key: rooms.c.room_key, starts_at: `${day}T12:30`, ends_at: `${day}T14:00`, reason: 'Water leak' });
  assert.equal(closure.status, 201);
  assert.equal(closure.body.cancelled_bookings, 1);

  const mine = (await s.get('/me/bookings')).body;
  assert.equal(mine.find((b) => b.booking_key === hit.booking_key).cancel_reason, 'closure');
  assert.equal(mine.find((b) => b.booking_key === safe.booking_key).status, 'booked');

  const blocked = await book(await newStudent(), rooms.c, day, '13:00', '14:00');
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, 'room_closed');

  const availability = (await new Client().get(`/rooms/${rooms.c.room_key}/availability?date=${day}`)).body;
  assert.deepEqual(availability.closures.map((c) => [c.start_time, c.end_time]), [['12:30', '14:00']]);
  assert.deepEqual(availability.bookings, [{ start_time: '14:00', end_time: '15:00', status: 'booked' }]);
  await op.del(`/closures/${closure.body.closure_key}`);
});

test('BR18/BR9: rooms with history cannot be deleted; inactive rooms cannot be booked', async () => {
  const room = await createRoom(op, 'D');
  const s = await newStudent();
  assert.equal((await book(s, room, tomorrow, '10:00', '11:00')).status, 201);
  const del = await op.del(`/rooms/${room.room_key}`);
  assert.equal(del.status, 409);
  assert.equal(del.body.code, 'room_in_use');

  await op.put(`/rooms/${room.room_key}`, { ...room, is_active: false });
  const res = await book(s, room, tomorrow, '12:00', '13:00');
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'room_inactive');
});

test('utilisation report: per-room figures and range validation', async () => {
  const report = await op.get(`/stats/utilisation?from=${today}&to=${addDays(today, 2)}`);
  assert.equal(report.status, 200);
  assert.equal(report.body.open_minutes_per_room, 3 * 24 * 60); // all-day hours during the tests
  const roomA = report.body.rooms.find((r) => r.code === rooms.a.code);
  assert.ok(roomA.bookings >= 2);
  assert.ok(roomA.used_minutes >= 1);
  assert.equal(typeof roomA.utilisation_percent, 'number');
  assert.equal((await op.get(`/stats/utilisation?from=${tomorrow}&to=${today}`)).status, 400);
  assert.equal((await op.get(`/stats/utilisation?from=${today}&to=${addDays(today, 90)}`)).status, 400);
  assert.equal(run.length, 5);
});
