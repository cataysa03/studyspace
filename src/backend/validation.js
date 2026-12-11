const { z } = require('zod');
const { badRequest } = require('./errors');

// Validates data against a zod schema and returns the parsed value, or throws 400 validation.
function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    const message = result.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
    throw badRequest(message);
  }
  return result.data;
}

// Local calendar date in the library time zone, e.g. 2026-12-14 (checked to be a real date).
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD').refine((value) => {
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}, 'not a valid date');

// Local wall-clock time HH:MM; 24:00 is allowed as an end of day.
const localTime = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'expected HH:MM');

// Local date and time from an <input type="datetime-local">, e.g. 2026-12-14T09:30
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, 'expected YYYY-MM-DDTHH:MM');

const email = z.string().trim().toLowerCase().pipe(z.email().max(255));
const password = z.string().min(8, 'at least 8 characters').max(200);
const bookingCode = z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z0-9]{6}$/, 'expected 6 characters'));
const roomCode = z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z0-9-]{2,12}$/, 'invalid room code'));

const key = z.coerce.number().int().min(1).max(2147483647);
const keyParam = (name) => z.object({ [name]: key });

module.exports = { parse, z, localDate, localTime, localDateTime, email, password, bookingCode, roomCode, key, keyParam };
