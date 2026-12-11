// Pure strike and ban rules (BR11). A strike is a no-show booking in the last STRIKE_WINDOW_DAYS.
const policy = require('./policy');
const { ApiError } = require('../errors');

const DAY_MS = 24 * 3600 * 1000;

// noShowStarts: start times (Date) of the user's no-show bookings. Returns the current standing.
function computeStanding(noShowStarts, now) {
  const windowStart = now.getTime() - policy.STRIKE_WINDOW_DAYS * DAY_MS;
  const recent = noShowStarts.map((d) => d.getTime()).filter((t) => t > windowStart && t <= now.getTime());
  const strikes = recent.length;
  let bannedUntil = null;
  if (strikes >= policy.STRIKES_FOR_BAN) {
    const until = Math.max(...recent) + policy.BAN_DAYS * DAY_MS;
    if (until > now.getTime()) bannedUntil = new Date(until);
  }
  return { strikes, strike_limit: policy.STRIKES_FOR_BAN, banned_until: bannedUntil };
}

// timeZone only formats the date in the message, e.g. "16 Dec 2026, 11:00".
function assertNotBanned(standing, timeZone = 'UTC') {
  if (standing.banned_until) {
    const until = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(standing.banned_until);
    throw new ApiError(403, 'booking_banned', `Too many no-shows: you can book again after ${until}`);
  }
}

module.exports = { computeStanding, assertNotBanned };
