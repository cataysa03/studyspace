// Door panel kiosk: live room state, countdown for the check-in window, check-in and release by code.
import '../layout.js';
import { api } from '../api.js';
import { $, esc, showAlert, showError, clearAlert } from '../dom.js';

const REFRESH_MS = 15000;
const roomCode = new URLSearchParams(location.search).get('room');

let checkInClosesAt = null;
let timeZone; // library time zone, reported by the API
let action = 'check-in';
let hideTimer = null;

const TEXT = {
  free: ['Available', () => 'Walk in? Book this room on the StudySpace website for the current slot.'],
  check_in_open: ['Check in now', (p) => `Booked ${p.current.start_time}–${p.current.end_time}. Enter the booking code to confirm.`],
  occupied: ['In use', (p) => `Until ${p.current.end_time}. Please keep the noise down.`],
  closed: ['Closed', (p) => p.closure.reason + (p.closure.until ? ` · until ${p.closure.until}` : '')],
  outside_hours: ['Library closed', (p) => (p.opening_hours ? `Open today ${p.opening_hours.opens_at}–${p.opening_hours.closes_at}` : 'Closed all day today')],
};

function tickClock() {
  $('clock').textContent = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone }).format(new Date());
  const countdown = $('countdown');
  if (checkInClosesAt) {
    const left = Math.max(0, Math.round((checkInClosesAt - Date.now()) / 1000));
    countdown.hidden = false;
    countdown.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left`;
    if (left === 0) refresh();
  } else {
    countdown.hidden = true;
  }
}

function render(panel) {
  $('room-name').textContent = `${panel.room.name}`;
  $('room-meta').textContent = `${panel.room.code} · floor ${panel.room.floor} · up to ${panel.room.capacity} people`;
  const [title, detail] = TEXT[panel.state];
  const status = $('status');
  if (status.dataset.state !== panel.state) {
    status.classList.remove('flash');
    void status.offsetWidth; // restart the animation
    status.classList.add('flash');
  }
  status.dataset.state = panel.state;
  $('status-title').textContent = title;
  $('status-detail').textContent = detail(panel);
  checkInClosesAt = panel.check_in_closes_at ? new Date(panel.check_in_closes_at).getTime() : null;
  $('agenda').innerHTML = panel.upcoming.length
    ? panel.upcoming.map((b) => `<li><span>${b.start_time}–${b.end_time}</span><span class="muted">${b.attendees} ${b.attendees === 1 ? 'person' : 'people'}</span></li>`).join('')
    : '<li class="muted">No more bookings today.</li>';
  $('hours').textContent = panel.opening_hours ? `Opening hours today: ${panel.opening_hours.opens_at}–${panel.opening_hours.closes_at}` : 'The library is closed today.';
  tickClock();
}

async function refresh() {
  try {
    render(await api.panel(roomCode));
  } catch (error) {
    $('status-title').textContent = error.status === 404 ? 'Unknown room' : 'Offline';
    $('status-detail').textContent = error.message;
    $('status').dataset.state = 'closed';
  }
}

document.querySelectorAll('#code-form [data-action]').forEach((button) => button.addEventListener('click', () => { action = button.dataset.action; }));

$('code-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const result = $('result');
  clearAlert(result);
  const code = $('code').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    showAlert(result, 'danger', 'The booking code has 6 characters.');
    return;
  }
  try {
    const booking = action === 'check-in' ? await api.checkIn(roomCode, code) : await api.release(roomCode, code);
    showAlert(result, 'success', action === 'check-in'
      ? `Welcome! Checked in until ${booking.end_time}.`
      : 'Thank you! The room is free again for others.');
    $('code').value = '';
    await refresh();
  } catch (error) {
    showError(result, error);
  }
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => clearAlert(result), 8000);
});

async function showChooser() {
  $('chooser').hidden = false;
  const rooms = await api.rooms();
  $('room-picker').innerHTML = rooms.map((r) => `
    <a href="door_panel.html?room=${encodeURIComponent(r.code)}">
      <div class="card"><span class="code-pill">${esc(r.code)}</span><h3 style="margin-top:var(--space-2)">${esc(r.name)}</h3><p class="small muted" style="margin:0">Floor ${r.floor} · ${r.capacity} people</p></div>
    </a>`).join('');
}

if (roomCode) {
  $('kiosk').hidden = false;
  timeZone = (await api.openingHours().catch(() => ({}))).timezone;
  await refresh();
  setInterval(refresh, REFRESH_MS);
  setInterval(tickClock, 1000);
  $('code').focus();
} else {
  showChooser();
}
