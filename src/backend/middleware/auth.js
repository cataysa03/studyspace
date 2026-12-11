const { query } = require('../db');
const { readSessionToken } = require('../services/tokens');
const { unauthorized, forbidden } = require('../errors');

const USER_COLUMNS = 'user_key, username, email, role, created_at';
const SESSION_COOKIE = 'studyspace_session';

// Sets req.user from the session cookie (null for visitors or when the user no longer exists).
async function loadUser(req, res, next) {
  req.user = null;
  const claims = req.cookies?.[SESSION_COOKIE] ? readSessionToken(req.cookies[SESSION_COOKIE]) : null;
  if (claims) {
    const { rows } = await query(`SELECT ${USER_COLUMNS} FROM users WHERE user_key = $1`, [Number(claims.sub)]);
    req.user = rows[0] ?? null;
  }
  next();
}

const requireUser = (req, res, next) => next(req.user ? undefined : unauthorized());

const requireAdmin = (req, res, next) => {
  if (!req.user) return next(unauthorized());
  return next(req.user.role === 'admin' ? undefined : forbidden());
};

const isAdmin = (user) => user?.role === 'admin';

module.exports = { loadUser, requireUser, requireAdmin, isAdmin, USER_COLUMNS, SESSION_COOKIE };
