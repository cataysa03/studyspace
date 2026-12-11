const test = require('node:test');
const assert = require('node:assert/strict');
const { Client, admin, newStudent, db, run, DEMO_PASSWORD } = require('./support');
const { createResetToken } = require('../../services/tokens');

test.after(() => db.pool.end());

test('health, CORS for the frontend origin and the error format', async () => {
  const c = new Client();
  const health = await c.get('/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('access-control-allow-origin'), 'http://localhost:8080');
  assert.equal(health.headers.get('access-control-allow-credentials'), 'true');

  const missing = await c.get('/no-such-route');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'not_found');

  const response = await fetch(`${process.env.API_URL ?? 'http://backend-server/api'}/auth/sign-in`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken',
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'validation');
});

test('sign-up, duplicate account, sign-in, me, sign-out', async () => {
  const c = new Client();
  const email = `u${run}@test.local`.toLowerCase();
  const created = await c.post('/auth/sign-up', { username: `user ${run}`, email: email.toUpperCase(), password: 'password123' });
  assert.equal(created.status, 201);
  assert.equal(created.body.role, 'student');
  assert.equal(created.body.email, email);
  assert.equal(created.body.password, undefined);

  const duplicate = await c.post('/auth/sign-up', { username: `USER ${run}`, email: `other${run}@test.local`, password: 'password123' });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'user_exists');
  assert.equal((await c.post('/auth/sign-up', { username: 'x', email: 'bad', password: 'short' })).status, 400);

  assert.equal((await c.get('/auth/me')).status, 401);
  const wrong = await c.post('/auth/sign-in', { email, password: 'wrong-password' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.code, 'invalid_credentials');

  await c.signIn(email, 'password123');
  assert.equal((await c.get('/auth/me')).body.email, email);
  assert.equal((await c.post('/auth/sign-out')).status, 204);
  assert.equal((await c.get('/auth/me')).status, 401);
});

test('password reset: no account enumeration, single-use token', async () => {
  const c = new Client();
  assert.equal((await c.post('/auth/forgot-password', { email: 'nobody@test.local' })).status, 204);
  const student = await newStudent('reset');
  assert.equal((await c.post('/auth/forgot-password', { email: student.user.email })).status, 204);

  const bogus = await c.post('/auth/reset-password', { token: 'bogus', password: 'newpassword1' });
  assert.equal(bogus.status, 400);
  assert.equal(bogus.body.code, 'invalid_token');

  // The real token is only written to the mail log; the test builds the same token directly.
  const { rows: [row] } = await db.query('SELECT password FROM users WHERE user_key = $1', [student.user.user_key]);
  const token = createResetToken(student.user.user_key, row.password);
  assert.equal((await c.post('/auth/reset-password', { token, password: 'newpassword1' })).status, 204);
  await new Client().signIn(student.user.email, 'newpassword1');
  assert.equal((await c.post('/auth/reset-password', { token, password: 'another-pass1' })).body.code, 'invalid_token');
});

test('authorisation: visitors get 401, students get 403 on admin endpoints', async () => {
  const visitor = new Client();
  assert.equal((await visitor.get('/me/bookings')).status, 401);
  assert.equal((await visitor.post('/bookings', {})).status, 401);
  assert.equal((await visitor.get('/rooms')).status, 200);

  const student = await new Client().signIn('alex@studyspace.local', DEMO_PASSWORD);
  for (const [method, path] of [['GET', '/bookings'], ['POST', '/rooms'], ['PUT', '/opening-hours'], ['POST', '/closures'], ['DELETE', '/rooms/1'], ['GET', '/stats/utilisation']]) {
    const res = await student.call(method, path, method === 'GET' || method === 'DELETE' ? undefined : {});
    assert.equal(res.status, 403, `${method} ${path}`);
    assert.equal(res.body.code, 'forbidden');
  }
  assert.equal((await admin()).user.role, 'admin');
});
