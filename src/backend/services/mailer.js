// Stand-in for an e-mail service: messages are written to the application log only.
// Replace send() with an SMTP or provider integration in a real deployment.
const config = require('../config');
const policy = require('./policy');

function send(to, subject, body) {
  console.log(`[mail] to=${to} subject="${subject}"\n       ${body}`);
}

const when = (b) => `${b.date} ${b.start_time}-${b.end_time}`;

module.exports = {
  bookingConfirmed: (to, b) => send(to, `Booking ${b.code} confirmed`, `Room ${b.room_code} on ${when(b)}. Check in at the door panel with code ${b.code}.`),
  bookingCancelled: (to, b, reason) => send(to, `Booking ${b.code} cancelled`, `Your booking of room ${b.room_code} on ${when(b)} was cancelled (${reason}).`),
  banIssued: (to, until) => send(to, 'Booking suspended', `You missed ${policy.STRIKES_FOR_BAN} bookings in ${policy.STRIKE_WINDOW_DAYS} days. You can book again after ${until.toISOString()}.`),
  passwordReset: (to, token) => send(to, 'Reset your password', `${config.frontendUrl}/reset_password.html?token=${encodeURIComponent(token)}`),
};
