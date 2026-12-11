// Demo data for presentations and manual testing. Runs only when SEED_DEMO_DATA=true, DEMO_PASSWORD is
// set and the database has no users yet. All dates are relative to "today" in the library time zone.
//
//   admin@studyspace.local   library admin
//   alex@studyspace.local    student with upcoming bookings and one strike
//   sam@studyspace.local     student with three recent no-shows (currently banned)
//   jordan@studyspace.local  student whose bookings fill the timelines
const config = require('./config');
const { transaction } = require('./db');
const { hashPassword } = require('./services/password');
const { generateCode } = require('./services/bookingCode');

const ROOMS = [
  ['G-01', 'Quiet Pod', 0, 2, 'Two-person pod for focused work next to the reading hall.', true, ['Power outlets', 'Quiet zone', 'Wheelchair accessible']],
  ['G-02', 'Turing Group Room', 0, 6, 'Group room with a wall-sized whiteboard and a 55" screen.', true, ['Whiteboard', 'Large screen', 'Power outlets', 'Wheelchair accessible']],
  ['1-01', 'Lovelace Seminar Room', 1, 12, 'Seminar room for presentations and thesis defence rehearsals.', true, ['Whiteboard', 'Large screen', 'Video conferencing', 'Power outlets']],
  ['1-02', 'Hopper Media Room', 1, 8, 'Room with a conference camera for online meetings.', true, ['Large screen', 'Video conferencing', 'Power outlets']],
  ['2-01', 'Focus Booth', 2, 1, 'Single soundproof booth.', true, ['Quiet zone', 'Power outlets']],
  ['2-02', 'Archive Reading Room', 2, 4, 'Closed for renovation until next semester.', false, ['Quiet zone']],
];

// [user, room, day offset, start, end, attendees, purpose, status]
const BOOKINGS = [
  ['alex', 'G-02', -3, '13:00', '15:00', 4, 'Software engineering project', 'completed'],
  ['alex', '2-01', -5, '10:00', '11:00', 1, 'Exam revision', 'no_show'],
  ['alex', 'G-02', 1, '10:00', '12:00', 4, 'Sprint planning', 'booked'],
  ['alex', '1-01', 2, '14:00', '15:30', 6, 'Presentation rehearsal', 'booked'],
  ['sam', 'G-01', -2, '11:00', '12:00', 2, '', 'no_show'],
  ['sam', '1-02', -6, '14:00', '16:00', 3, '', 'no_show'],
  ['sam', 'G-02', -9, '10:00', '11:30', 2, '', 'no_show'],
  ['sam', 'G-01', -12, '15:00', '16:00', 2, '', 'completed'],
  ['jordan', '1-02', -1, '10:00', '12:00', 5, 'Online interview practice', 'completed'],
  ['jordan', 'G-02', 1, '13:00', '16:00', 5, 'Database course study group', 'booked'],
  ['jordan', '1-02', 1, '10:00', '11:30', 3, 'Client call', 'booked'],
  ['jordan', '1-01', 3, '10:00', '13:00', 10, 'Club meeting', 'booked'],
];

async function seedDemoData() {
  if (!config.demoPassword) {
    console.warn('[seed] skipped: DEMO_PASSWORD is not set');
    return;
  }
  await transaction(async (db) => {
    const { rows: [{ count }] } = await db.query('SELECT count(*)::int AS count FROM users');
    if (count > 0) return;

    const password = await hashPassword(config.demoPassword);
    const users = {};
    for (const [username, role] of [['admin', 'admin'], ['alex', 'student'], ['sam', 'student'], ['jordan', 'student']]) {
      const { rows } = await db.query(
        'INSERT INTO users (username, email, password, role) VALUES ($1, $2, $3, $4) RETURNING user_key',
        [username, `${username}@studyspace.local`, password, role],
      );
      users[username] = rows[0].user_key;
    }

    const rooms = {};
    for (const [code, name, floor, capacity, description, active, amenities] of ROOMS) {
      const { rows } = await db.query(
        'INSERT INTO rooms (code, name, floor, capacity, description, is_active) VALUES ($1, $2, $3, $4, $5, $6) RETURNING room_key',
        [code, name, floor, capacity, description, active],
      );
      rooms[code] = rows[0].room_key;
      await db.query(
        'INSERT INTO room_amenities (room_key, amenity_key) SELECT $1, amenity_key FROM amenities WHERE name = ANY($2)',
        [rows[0].room_key, amenities],
      );
    }

    for (const [user, room, day, start, end, attendees, purpose, status] of BOOKINGS) {
      await db.query(
        `WITH p AS (SELECT ((current_date + $4::int) + $5::time)::timestamptz AS s,
                           ((current_date + $4::int) + $6::time)::timestamptz AS e)
         INSERT INTO bookings (code, room_key, user_key, period, attendees, purpose, status, created_at, checked_in_at)
         SELECT $1, $2, $3, tstzrange(p.s, p.e), $7, $8, $9::booking_status,
                LEAST(now(), p.s - interval '2 days'),
                CASE WHEN $9 = 'completed' THEN p.s + interval '4 minutes' END
           FROM p`,
        [generateCode(), rooms[room], users[user], day, start, end, attendees, purpose, status],
      );
    }

    await db.query(
      `INSERT INTO closures (room_key, starts_at, ends_at, reason) VALUES
         ($1, ((current_date + 2) + time '09:00')::timestamptz, ((current_date + 2) + time '13:00')::timestamptz, 'Projector replacement'),
         (NULL, (current_date + 10)::timestamptz, (current_date + 11)::timestamptz, 'Library staff training day')`,
      [rooms['1-01']],
    );
    console.log(`[seed] demo data created: ${Object.keys(users).length} users, ${ROOMS.length} rooms, ${BOOKINGS.length} bookings`);
  });
}

module.exports = { seedDemoData };
