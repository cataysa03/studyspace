const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');

const OPTIONS = { algorithm: 'HS256' };

function sign(payload, ttlSeconds) {
  return jwt.sign(payload, config.sessionSecret, { ...OPTIONS, expiresIn: ttlSeconds });
}

// Returns the claims when the signature is valid, not expired and of the expected purpose, else null.
function verify(token, purpose) {
  try {
    const claims = jwt.verify(token, config.sessionSecret, { algorithms: [OPTIONS.algorithm] });
    return claims.purpose === purpose ? claims : null;
  } catch {
    return null;
  }
}

// Session token stored in the HttpOnly cookie. Stateless: the user row is reloaded on every request,
// so a deleted user or a changed role takes effect immediately.
const createSessionToken = (userKey) => sign({ purpose: 'session', sub: String(userKey) }, config.sessionTtlSeconds);
const readSessionToken = (token) => verify(token, 'session');

// A reset token contains a hash of the current password hash: once the password changes,
// every older reset link stops working (single use without a token table).
const passwordStamp = (passwordHash) => crypto.createHash('sha256').update(passwordHash).digest('base64url').slice(0, 22);

const createResetToken = (userKey, passwordHash) =>
  sign({ purpose: 'reset', sub: String(userKey), stamp: passwordStamp(passwordHash) }, config.resetTokenTtlSeconds);
const readResetToken = (token) => verify(token, 'reset');

module.exports = { createSessionToken, readSessionToken, createResetToken, readResetToken, passwordStamp };
