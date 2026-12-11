// Shared helpers for the API integration tests. They run against the running stack through the
// backend nginx, normally from inside the app container:  docker compose exec app npm run test:api
// A few tests prepare clock-dependent situations (past no-shows) with direct SQL "fixtures",
// using the app's own database connection.
const assert = require('node:assert/strict');
const db = require('../../db');
const { addDays, toMinutes, fromMinutes, isoWeekday } = require('../../services/slots');

const API_URL = process.env.API_URL ?? 'http://backend-server/api';
const ORIGIN = 'http://localhost:8080';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'demo1234';
const run = Date.now().toString(36).toUpperCase().slice(-5);

class Client {
  cookie = '';

  async call(method, path, body) {
    const response = await fetch(API_URL + path, {
      method,
      headers: {
        Origin: ORIGIN,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = /^studyspace_session=;/.test(setCookie) ? '' : setCookie.split(';')[0];
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  }

  get = (path) => this.call('GET', path);
  post = (path, body) => this.call('POST', path, body);
  put = (path, body) => this.call('PUT', path, body);
  del = (path) => this.call('DELETE', path);

  async signIn(email, password = DEMO_PASSWORD) {
    const res = await this.post('/auth/sign-in', { email, password });
    assert.equal(res.status, 200, `sign-in ${email}: ${JSON.stringify(res.body)}`);
    this.user = res.body;
    return this;
  }
}

const admin = () => new Client().signIn('admin@studyspace.local');

let studentCounter = 0;
// A fresh student account per call, so tests do not share quotas, strikes or bookings.
async function newStudent(label = 's') {
  studentCounter += 1;
  const name = `t${run}${label}${studentCounter}`.toLowerCase();
  const client = new Client();
  const res = await client.post('/auth/sign-up', { username: name, email: `${name}@test.local`, password: 'password123' });
  assert.equal(res.status, 201);
  return client.signIn(`${name}@test.local`, 'password123');
}

async function createRoom(adminClient, suffix, extra = {}) {
  const res = await adminClient.post('/rooms', { code: `T${run}${suffix}`, name: `Test room ${run}${suffix}`, capacity: 4, ...extra });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

// Library clock (local date and time) as reported by the API.
async function clock() {
  const { body } = await new Client().get('/opening-hours');
  return body;
}

const ALL_DAY = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opens_at: '00:00', closes_at: '24:00' }));

module.exports = { Client, admin, newStudent, createRoom, clock, db, run, ALL_DAY, DEMO_PASSWORD, addDays, toMinutes, fromMinutes, isoWeekday };
