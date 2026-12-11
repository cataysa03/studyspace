const express = require('express');
const config = require('../config');
const { query } = require('../db');
const { requireUser, USER_COLUMNS, SESSION_COOKIE } = require('../middleware/auth');
const { ApiError, PG } = require('../errors');
const { parse, z, email, password } = require('../validation');
const { hashPassword, verifyPassword, burnVerification } = require('../services/password');
const { createSessionToken, createResetToken, readResetToken, passwordStamp } = require('../services/tokens');
const mailer = require('../services/mailer');

const router = express.Router();

const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' };

const signUpSchema = z.object({
  username: z.string().trim().min(2).max(50).regex(/^[\p{L}\p{N}._ -]+$/u, 'letters, digits, space, dot, dash or underscore'),
  email,
  password,
});
const signInSchema = z.object({ email, password: z.string().min(1).max(200) });
const forgotSchema = z.object({ email });
const resetSchema = z.object({ token: z.string().min(1).max(2000), password });

const userExists = () => new ApiError(409, 'user_exists', 'An account with this e-mail or username already exists');

// New accounts are always students; admins are created by seed data or directly in the database.
router.post('/sign-up', async (req, res) => {
  const body = parse(signUpSchema, req.body);
  try {
    const { rows } = await query(
      `INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING ${USER_COLUMNS}`,
      [body.username, body.email, await hashPassword(body.password)],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    throw error.code === PG.uniqueViolation ? userExists() : error;
  }
});

router.post('/sign-in', async (req, res) => {
  const body = parse(signInSchema, req.body);
  const { rows } = await query(`SELECT ${USER_COLUMNS}, password FROM users WHERE email = $1`, [body.email]);
  const found = rows[0];
  let valid = false;
  if (found) valid = await verifyPassword(body.password, found.password);
  else await burnVerification(body.password);
  if (!valid) throw new ApiError(401, 'invalid_credentials', 'Wrong e-mail or password');

  const { password: _hash, ...user } = found;
  res.cookie(SESSION_COOKIE, createSessionToken(user.user_key), { ...cookieOptions, maxAge: config.sessionTtlSeconds * 1000 });
  res.json(user);
});

router.post('/sign-out', (req, res) => {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  res.status(204).end();
});

router.get('/me', requireUser, (req, res) => res.json(req.user));

// Always 204: the answer never reveals whether the e-mail has an account.
router.post('/forgot-password', async (req, res) => {
  const body = parse(forgotSchema, req.body);
  const { rows } = await query('SELECT user_key, password FROM users WHERE email = $1', [body.email]);
  if (rows[0]) mailer.passwordReset(body.email, createResetToken(rows[0].user_key, rows[0].password));
  res.status(204).end();
});

router.post('/reset-password', async (req, res) => {
  const body = parse(resetSchema, req.body);
  const claims = readResetToken(body.token);
  const { rows } = claims
    ? await query('SELECT user_key, password FROM users WHERE user_key = $1', [Number(claims.sub)])
    : { rows: [] };
  const user = rows[0];
  if (!user || passwordStamp(user.password) !== claims.stamp) {
    throw new ApiError(400, 'invalid_token', 'This reset link is invalid or has expired');
  }
  await query('UPDATE users SET password = $1, updated_at = now() WHERE user_key = $2', [await hashPassword(body.password), user.user_key]);
  res.status(204).end();
});

module.exports = router;
