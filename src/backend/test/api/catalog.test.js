const test = require('node:test');
const assert = require('node:assert/strict');
const { Client, admin, createRoom, db, run, addDays, clock } = require('./support');

test.after(() => db.pool.end());

test('rooms: admin CRUD with amenities, unique code, validation', async () => {
  const op = await admin();
  const amenities = (await op.get('/amenities')).body;
  const whiteboard = amenities.find((a) => a.name === 'Whiteboard');
  const screen = amenities.find((a) => a.name === 'Large screen');

  const room = await createRoom(op, 'CR', { code: `t${run}cr`, floor: 3, capacity: 9, amenity_keys: [whiteboard.amenity_key, screen.amenity_key] });
  assert.equal(room.code, `T${run}CR`); // normalised to upper case
  assert.deepEqual(room.amenities.map((a) => a.name).sort(), ['Large screen', 'Whiteboard']);

  const dup = await op.post('/rooms', { code: room.code, name: 'Copy', capacity: 2 });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, 'room_code_exists');
  assert.equal((await op.post('/rooms', { code: 'bad code!', name: 'x', capacity: 2 })).status, 400);
  assert.equal((await op.post('/rooms', { code: `T${run}C0`, name: 'x', capacity: 0 })).status, 400);
  assert.equal((await op.post('/rooms', { code: `T${run}C9`, name: 'x', capacity: 2, amenity_keys: [99999] })).status, 400);

  const updated = await op.put(`/rooms/${room.room_key}`, { ...room, name: 'Renamed', amenity_keys: [whiteboard.amenity_key] });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.name, 'Renamed');
  assert.deepEqual(updated.body.amenities.map((a) => a.name), ['Whiteboard']);
  assert.equal((await op.put('/rooms/999999', { ...room, code: `T${run}ZZ` })).status, 404);

  assert.equal((await op.del(`/rooms/${room.room_key}`)).status, 204);
  assert.equal((await op.del(`/rooms/${room.room_key}`)).status, 404);
  assert.equal((await op.del('/rooms/abc')).status, 400);
});

test('rooms: public filters by capacity and amenities; inactive rooms hidden from visitors', async () => {
  const op = await admin();
  const quiet = (await op.get('/amenities')).body.find((a) => a.name === 'Quiet zone');
  const big = await createRoom(op, 'F1', { capacity: 40, amenity_keys: [quiet.amenity_key] });
  const hidden = await createRoom(op, 'F2', { capacity: 40, is_active: false });

  const visitor = new Client();
  const large = (await visitor.get('/rooms?min_capacity=40')).body.map((r) => r.code);
  assert.ok(large.includes(big.code));
  assert.ok(!large.includes(hidden.code));
  assert.ok((await visitor.get('/rooms')).body.every((r) => r.is_active));
  assert.ok((await op.get('/rooms?all=true')).body.some((r) => r.code === hidden.code));
  assert.ok(!(await visitor.get('/rooms?all=true')).body.some((r) => r.code === hidden.code));

  const quietLarge = (await visitor.get(`/rooms?min_capacity=40&amenities=${quiet.amenity_key}`)).body;
  assert.deepEqual(quietLarge.map((r) => r.code).filter((c) => c.startsWith(`T${run}`)), [big.code]);
  assert.equal((await visitor.get('/rooms?amenities=x')).status, 400);

  await op.del(`/rooms/${big.room_key}`);
  await op.del(`/rooms/${hidden.room_key}`);
});

test('opening hours: public clock and schedule; admin validation', async () => {
  const hours = await clock();
  assert.match(hours.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(hours.timezone.length > 0);
  assert.equal(hours.weekdays.length, 7);

  const op = await admin();
  const valid = hours.weekdays;
  const put = (weekdays) => op.put('/opening-hours', { weekdays });
  assert.equal((await put(valid.slice(0, 6))).status, 400);
  assert.equal((await put(valid.map((d) => (d.weekday === 1 ? { ...d, opens_at: '10:00', closes_at: '09:00' } : d)))).status, 400);
  assert.equal((await put(valid.map((d) => (d.weekday === 1 ? { ...d, opens_at: '08:15' } : d)))).status, 400);
  assert.equal((await put(valid.map((d) => (d.weekday === 1 ? { ...d, opens_at: null } : d)))).status, 400);
  const same = await put(valid);
  assert.equal(same.status, 200);
  assert.deepEqual(same.body.weekdays, valid);
});

test('closures: validation, listing and deletion', async () => {
  const op = await admin();
  const { today } = await clock();
  const day = addDays(today, 12);
  const bad = await op.post('/closures', { room_key: null, starts_at: `${day}T12:00`, ends_at: `${day}T10:00`, reason: 'x' });
  assert.equal(bad.status, 400);
  assert.equal((await op.post('/closures', { room_key: 999999, starts_at: `${day}T10:00`, ends_at: `${day}T12:00`, reason: 'x' })).status, 404);

  const room = await createRoom(op, 'CL');
  const created = await op.post('/closures', { room_key: room.room_key, starts_at: `${day}T10:00`, ends_at: `${day}T12:00`, reason: 'Painting' });
  assert.equal(created.status, 201);
  assert.equal(created.body.starts_local, `${day}T10:00`);
  assert.equal(created.body.cancelled_bookings, 0);
  assert.ok((await new Client().get('/closures')).body.some((c) => c.closure_key === created.body.closure_key));

  assert.equal((await op.del(`/closures/${created.body.closure_key}`)).status, 204);
  assert.equal((await op.del(`/closures/${created.body.closure_key}`)).status, 404);
  await op.del(`/rooms/${room.room_key}`);
});
