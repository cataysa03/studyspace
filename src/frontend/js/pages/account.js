// Account page: standing (weekly hours, strikes, ban) and the user's bookings.
import '../layout.js';
import { api } from '../api.js';
import { $, esc, requireRole, showAlert, showError, clearAlert } from '../dom.js';
import { formatDate, formatDuration, formatInstant, statusLabel } from '../format.js';

let timeZone = 'UTC';

const badge = (status) => `<span class="badge badge--${status}">${statusLabel(status)}</span>`;
const empty = (cols, text) => `<tr><td colspan="${cols}" class="empty">${text}</td></tr>`;

function renderStanding(s) {
  $('week-used').textContent = `${formatDuration(s.week_used_minutes)} of ${s.week_limit_minutes / 60} h`;
  const share = Math.min(100, (s.week_used_minutes / s.week_limit_minutes) * 100);
  $('week-bar').style.width = `${share}%`;
  $('week-bar').classList.toggle('meter__bar--warn', share >= 80);
  $('week-left').textContent = s.exempt ? 'Staff accounts have no weekly limit.' : `${formatDuration(s.week_left_minutes)} left this week (Monday–Sunday).`;

  $('strikes').innerHTML = Array.from({ length: s.strike_limit }, (_, i) => `<span class="${i < s.strikes ? 'on' : ''}"></span>`).join('');
  $('strike-text').textContent = `${s.strikes} of ${s.strike_limit}. Reaching ${s.strike_limit} blocks booking for ${s.ban_days} days.`;
  if (s.banned_until) {
    showAlert($('ban-banner'), 'danger', `Booking is blocked until ${formatInstant(s.banned_until, timeZone)} because of ${s.strikes} missed check-ins.`);
  } else {
    clearAlert($('ban-banner'));
  }
}

function renderBookings(bookings) {
  const active = bookings.filter((b) => ['booked', 'checked_in'].includes(b.status)).reverse(); // soonest first
  const past = bookings.filter((b) => !active.includes(b));

  $('upcoming-body').innerHTML = active.length ? active.map((b) => `
    <tr>
      <td>${formatDate(b.date)}</td>
      <td>${b.start_time}–${b.end_time}</td>
      <td>${esc(b.room_name)} <span class="muted">(${esc(b.room_code)})</span></td>
      <td><span class="code-pill">${esc(b.code)}</span></td>
      <td>${b.attendees}</td>
      <td>${badge(b.status)}</td>
      <td class="actions">
        <a class="btn btn--secondary btn--small" href="door_panel.html?room=${encodeURIComponent(b.room_code)}">Door panel</a>
        ${b.status === 'booked' ? `<button type="button" class="btn btn--danger btn--small" data-cancel="${b.booking_key}">Cancel</button>` : ''}
      </td>
    </tr>`).join('') : empty(7, 'No upcoming bookings. <a href="home.html">Find a room</a>.');

  $('history-body').innerHTML = past.length ? past.map((b) => `
    <tr>
      <td>${formatDate(b.date)}</td>
      <td>${b.start_time}–${b.end_time}</td>
      <td>${esc(b.room_name)}</td>
      <td>${esc(b.purpose) || '<span class="muted">–</span>'}</td>
      <td>${badge(b.status)}${b.cancel_reason && b.cancel_reason !== 'user' ? ` <span class="small muted">by ${b.cancel_reason === 'closure' ? 'closure' : 'library'}</span>` : ''}</td>
    </tr>`).join('') : empty(5, 'Nothing yet.');
}

async function load() {
  const [standing, bookings] = await Promise.all([api.myStanding(), api.myBookings()]);
  renderStanding(standing);
  renderBookings(bookings);
}

$('upcoming-body').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-cancel]');
  if (!button || !confirm('Cancel this booking?')) return;
  try {
    await api.cancelBooking(button.dataset.cancel);
    showAlert($('message'), 'success', 'Booking cancelled.');
    await load();
  } catch (error) {
    showError($('message'), error);
  }
});

if (await requireRole()) {
  timeZone = (await api.openingHours()).timezone;
  await load().catch((error) => showError($('message'), error));
}
