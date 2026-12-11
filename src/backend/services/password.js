const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const KEY_BYTES = 64;
const SALT_BYTES = 16;

// Stored format: "scrypt:<salt base64>:<derived key base64>". A new random salt per password.
async function hashPassword(plain) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = await scrypt(plain, salt, KEY_BYTES);
  return ['scrypt', salt.toString('base64'), derived.toString('base64')].join(':');
}

async function verifyPassword(plain, stored) {
  const parts = String(stored ?? '').split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'base64');
  const actual = await scrypt(plain, Buffer.from(parts[1], 'base64'), expected.length);
  // constant-time comparison, so timing does not reveal how many bytes matched
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// Spends the same time as a real check when the e-mail is unknown (no account enumeration by timing).
let decoy;
async function burnVerification(plain) {
  decoy ??= await hashPassword(crypto.randomBytes(12).toString('hex'));
  await verifyPassword(plain, decoy);
}

module.exports = { hashPassword, verifyPassword, burnVerification };
