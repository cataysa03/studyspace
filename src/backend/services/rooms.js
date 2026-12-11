// Room catalogue: listing with filters, create/update with amenities, delete, day availability.
const { query, transaction } = require('../db');
const { ApiError, notFound, conflict, PG } = require('../errors');
const { isoWeekday } = require('./slots');

const ROOM_SELECT = `
  SELECT r.room_key, r.code, r.name, r.floor, r.capacity, r.description, r.is_active,
         COALESCE(json_agg(json_build_object('amenity_key', a.amenity_key, 'name', a.name) ORDER BY a.name)
                  FILTER (WHERE a.amenity_key IS NOT NULL), '[]') AS amenities
    FROM rooms r
    LEFT JOIN room_amenities ra ON ra.room_key = r.room_key
    LEFT JOIN amenities a ON a.amenity_key = ra.amenity_key`;

// amenityKeys: the room must offer ALL of them (array containment on the aggregated keys).
async function listRooms({ minCapacity = 1, amenityKeys = [], includeInactive = false } = {}) {
  const { rows } = await query(
    `${ROOM_SELECT}
      WHERE ($1 OR r.is_active) AND r.capacity >= $2
      GROUP BY r.room_key
     HAVING array_agg(ra.amenity_key) @> $3::int[]
      ORDER BY r.floor, r.code`,
    [includeInactive, minCapacity, amenityKeys],
  );
  return rows;
}

async function getRoom(db, roomKey) {
  const { rows } = await db.query(`${ROOM_SELECT} WHERE r.room_key = $1 GROUP BY r.room_key`, [roomKey]);
  if (!rows[0]) throw notFound('Room not found');
  return rows[0];
}

// Creates (roomKey = null) or updates a room and replaces its amenity list, in one transaction.
async function saveRoom(roomKey, data) {
  try {
    return await transaction(async (db) => {
      const values = [data.code, data.name, data.floor, data.capacity, data.description, data.is_active];
      let key = roomKey;
      if (key) {
        const { rowCount } = await db.query(
          `UPDATE rooms SET code = $1, name = $2, floor = $3, capacity = $4, description = $5, is_active = $6
            WHERE room_key = $7`,
          [...values, key],
        );
        if (!rowCount) throw notFound('Room not found');
        await db.query('DELETE FROM room_amenities WHERE room_key = $1', [key]);
      } else {
        const { rows } = await db.query(
          `INSERT INTO rooms (code, name, floor, capacity, description, is_active)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING room_key`,
          values,
        );
        key = rows[0].room_key;
      }
      if (data.amenity_keys.length) {
        await db.query(
          'INSERT INTO room_amenities (room_key, amenity_key) SELECT $1, unnest($2::int[])',
          [key, [...new Set(data.amenity_keys)]],
        );
      }
      return getRoom(db, key);
    });
  } catch (error) {
    if (error.code === PG.uniqueViolation) throw conflict('room_code_exists', 'Another room already uses this code');
    if (error.code === PG.foreignKeyViolation) throw new ApiError(400, 'validation', 'Unknown amenity');
    throw error;
  }
}

// BR18: bookings reference rooms without ON DELETE CASCADE, so a room with history cannot be deleted.
async function deleteRoom(roomKey) {
  try {
    const { rowCount } = await query('DELETE FROM rooms WHERE room_key = $1', [roomKey]);
    if (!rowCount) throw notFound('Room not found');
  } catch (error) {
    if (error.code === PG.foreignKeyViolation) {
      throw conflict('room_in_use', 'This room has bookings; deactivate it instead of deleting it');
    }
    throw error;
  }
}

async function listAmenities() {
  const { rows } = await query('SELECT amenity_key, name FROM amenities ORDER BY name');
  return rows;
}

// Opening hours of one weekday as "HH:MM" strings, or null when closed.
async function openingHoursOf(db, date) {
  const { rows } = await db.query(
    `SELECT to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at
       FROM opening_hours WHERE weekday = $1 AND opens_at IS NOT NULL`,
    [isoWeekday(date)],
  );
  return rows[0] ?? null;
}

// Everything a timeline needs for one room and one local day. No personal data is returned.
async function availability(roomKey, date) {
  const db = { query };
  const room = await getRoom(db, roomKey);
  const [hours, bookings, closures, clock] = await Promise.all([
    openingHoursOf(db, date),
    query(
      `SELECT start_time, end_time, status FROM booking_details
        WHERE room_key = $1 AND status IN ('booked', 'checked_in', 'completed')
          AND start_at < ($2::date + 1)::timestamptz AND end_at > $2::date::timestamptz
        ORDER BY start_at`,
      [roomKey, date],
    ),
    // closures clipped to the requested day
    query(
      `SELECT closure_key, reason, room_key IS NULL AS whole_library,
              to_char(GREATEST(starts_at, $2::date::timestamptz), 'HH24:MI') AS start_time,
              CASE WHEN ends_at >= ($2::date + 1)::timestamptz THEN '24:00'
                   ELSE to_char(ends_at, 'HH24:MI') END AS end_time
         FROM closures
        WHERE (room_key = $1 OR room_key IS NULL)
          AND starts_at < ($2::date + 1)::timestamptz AND ends_at > $2::date::timestamptz
        ORDER BY starts_at`,
      [roomKey, date],
    ),
    query("SELECT to_char(now(), 'YYYY-MM-DD') AS today, to_char(now(), 'HH24:MI') AS now_time"),
  ]);
  return {
    room,
    date,
    opening_hours: hours,
    bookings: bookings.rows,
    closures: closures.rows,
    ...clock.rows[0],
  };
}

module.exports = { listRooms, getRoom, saveRoom, deleteRoom, listAmenities, openingHoursOf, availability };
