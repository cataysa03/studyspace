// Home page: room finder with day timelines and the booking dialog.
import '../layout.js';
import { api } from '../api.js';
import { $, esc, showAlert, showError, clearAlert, currentUser, busy } from '../dom.js';
import { addDays, formatDate, formatDuration, fromMinutes, toMinutes, weekdayName, isoWeekday } from '../format.js';
import '../components/room-timeline.js';

const MAX_MINUTES = 180;
const HORIZON_DAYS = 14;

const dialog = $('booking-dialog');
let clock; // { today, now_time, timezone, weekdays }
let availabilityByRoom = new Map();
let selected = null; // { room, availability }

// ---------- filters and room list ----------
function filterValues() {
  const amenities = [...document.querySelectorAll('#amenity-filter input:checked')].map((i) => i.value);
  return { date: $('date').value, min_capacity: $('capacity').value, amenities: amenities.join(',') };
}

function roomCard(room, availability) {
  const amenities = room.amenities.map((a) => `<span class="chip">${esc(a.name)}</span>`).join(' ');
  return `
    <article class="card room-card" data-room="${room.room_key}">
      <div class="room-card__head">
        <div>
          <h3>${esc(room.name)}</h3>
          <div class="room-card__meta small muted">
            <span class="code-pill">${esc(room.code)}</span>
            <span>Floor ${room.floor}</span><span>·</span><span>Up to ${room.capacity} ${room.capacity === 1 ? 'person' : 'people'}</span>
          </div>
        </div>
        <div class="room-card__meta">${amenities}</div>
      </div>
      ${room.description ? `<p class="small muted">${esc(room.description)}</p>` : ''}
      <room-timeline></room-timeline>
      ${availability.closures.map((c) => `<p class="small muted" style="margin:var(--space-2) 0 0">Closed ${c.start_time}–${c.end_time}: ${esc(c.reason)}</p>`).join('')}
    </article>`;
}

async function loadRooms() {
  const filter = filterValues();
  if (!filter.date) return;
  clearAlert($('page-error'));
  try {
    const rooms = await api.rooms({ min_capacity: filter.min_capacity, amenities: filter.amenities });
    const availabilities = await Promise.all(rooms.map((room) => api.availability(room.room_key, filter.date)));
    availabilityByRoom = new Map(availabilities.map((a) => [a.room.room_key, a]));
    $('room-list').innerHTML = rooms.map((room) => roomCard(room, availabilityByRoom.get(room.room_key))).join('')
      || '<p class="card muted">No room matches these filters.</p>';
    $('room-list').querySelectorAll('[data-room]').forEach((card) => renderTimeline(card));
    $('result-summary').textContent = `${rooms.length} room${rooms.length === 1 ? '' : 's'} · ${formatDate(filter.date)}`;
  } catch (error) {
    showError($('page-error'), error);
  }
}

function renderTimeline(card) {
  const availability = availabilityByRoom.get(Number(card.dataset.room));
  card.querySelector('room-timeline').data = {
    opensAt: availability.opening_hours?.opens_at,
    closesAt: availability.opening_hours?.closes_at,
    bookings: availability.bookings,
    closures: availability.closures,
    nowTime: availability.date === availability.today ? availability.now_time : null,
  };
}

// ---------- booking dialog ----------
// Latest possible end for a start: max duration, closing time, or the next booking/closure.
function latestEnd(availability, start) {
  let limit = Math.min(start + MAX_MINUTES, toMinutes(availability.opening_hours.closes_at));
  for (const item of [...availability.bookings, ...availability.closures]) {
    const itemStart = toMinutes(item.start_time);
    if (itemStart >= start + 30) limit = Math.min(limit, itemStart);
  }
  return limit;
}

function fillEndOptions() {
  const start = toMinutes($('booking-start').value);
  const options = [];
  for (let end = start + 30; end <= latestEnd(selected.availability, start); end += 30) {
    options.push(`<option value="${fromMinutes(end)}">${fromMinutes(end)} (${formatDuration(end - start)})</option>`);
  }
  $('booking-end').innerHTML = options.join('');
  // preselect one hour when possible
  if (options.length > 1) $('booking-end').selectedIndex = 1;
}

async function openBooking(roomKey, start) {
  const availability = availabilityByRoom.get(roomKey);
  selected = { room: availability.room, availability };
  const user = await currentUser();
  $('booking-title').textContent = `Book ${availability.room.name}`;
  $('booking-signin').hidden = Boolean(user);
  $('booking-form').hidden = !user;
  $('booking-done').hidden = true;
  if (user) {
    clearAlert($('booking-error'));
    $('booking-room').textContent = `${availability.room.code} · ${formatDate(availability.date)}`;
    // start options: every free cell of the room on that day
    const cells = [...document.querySelectorAll(`[data-room="${roomKey}"] .slot--free:not([disabled])`)];
    $('booking-start').innerHTML = cells.map((c) => `<option ${c.dataset.start === start ? 'selected' : ''}>${c.dataset.start}</option>`).join('');
    fillEndOptions();
    $('booking-attendees').max = availability.room.capacity;
    $('booking-attendees').value = Math.min(Number($('capacity').value), availability.room.capacity);
    $('booking-capacity').textContent = `This room holds up to ${availability.room.capacity}.`;
  }
  dialog.showModal();
}

$('booking-start').addEventListener('change', fillEndOptions);

$('booking-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  clearAlert($('booking-error'));
  const payload = {
    room_key: selected.room.room_key,
    date: selected.availability.date,
    start_time: $('booking-start').value,
    end_time: $('booking-end').value,
    attendees: Number($('booking-attendees').value),
    purpose: $('booking-purpose').value.trim(),
  };
  try {
    const booking = await busy(form, () => api.createBooking(payload));
    form.hidden = true;
    $('booking-done').hidden = false;
    $('booking-code').textContent = booking.code;
    $('booking-summary').textContent = `${booking.room_name} (${booking.room_code}), ${formatDate(booking.date)}, ${booking.start_time}–${booking.end_time}.`;
    form.reset();
    loadRooms();
  } catch (error) {
    showError($('booking-error'), error);
    if (error.code === 'slot_taken') loadRooms();
  }
});

dialog.addEventListener('click', (event) => {
  if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
});

document.addEventListener('slotselect', (event) => {
  const card = event.target.closest('[data-room]');
  openBooking(Number(card.dataset.room), event.detail.start);
});

// ---------- side information ----------
function renderInfo(closures) {
  const todayWeekday = isoWeekday(clock.today);
  $('hours-body').innerHTML = clock.weekdays.map((d) => `
    <tr ${d.weekday === todayWeekday ? 'style="font-weight:700"' : ''}>
      <td>${weekdayName(d.weekday)}</td>
      <td>${d.opens_at ? `${d.opens_at}–${d.closes_at}` : '<span class="muted">Closed</span>'}</td>
    </tr>`).join('');
  $('timezone-note').textContent = `All times are local library time (${clock.timezone}).`;
  $('closure-list').innerHTML = closures.length
    ? closures.map((c) => `<li><span>${esc(c.room_code ?? 'Whole library')}: ${esc(c.reason)}</span><span class="muted small">${esc(c.starts_local.replace('T', ' '))} → ${esc(c.ends_local.replace('T', ' '))}</span></li>`).join('')
    : '<li class="muted">No closures planned.</li>';
}

async function init() {
  try {
    const [hours, amenities, closures] = await Promise.all([api.openingHours(), api.amenities(), api.closures()]);
    clock = hours;
    $('date').value = clock.today;
    $('date').min = clock.today;
    $('date').max = addDays(clock.today, HORIZON_DAYS);
    $('amenity-filter').innerHTML = amenities.map((a) => `
      <label class="check"><input type="checkbox" value="${a.amenity_key}"> ${esc(a.name)}</label>`).join('');
    renderInfo(closures);
    $('filters').addEventListener('change', loadRooms);
    await loadRooms();
  } catch (error) {
    showAlert($('page-error'), 'danger', error.code === 'network' ? 'The server cannot be reached. Start it with docker compose (see README).' : error.message);
  }
}

init();
