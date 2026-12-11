// Admin dashboard: bookings, rooms, opening hours, closures and utilisation.
import '../layout.js';
import { api } from '../api.js';
import { $, esc, requireRole, showAlert, showError, clearAlert, busy } from '../dom.js';
import { addDays, formatDate, formatDuration, statusLabel, weekdayName } from '../format.js';

const message = $('message');
let rooms = [];
let amenities = [];
let editingRoom = null;
let today;

const empty = (cols) => `<tr><td colspan="${cols}" class="empty">Nothing to show.</td></tr>`;
const badge = (status) => `<span class="badge badge--${status}">${statusLabel(status)}</span>`;

// Runs an admin action and reports the result in the page-level message box.
async function run(action, successText) {
  clearAlert(message);
  try {
    await action();
    if (successText) showAlert(message, 'success', successText);
  } catch (error) {
    showError(message, error);
  }
}

// ---------- tabs ----------
document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((t) => {
    t.setAttribute('aria-selected', String(t === tab));
    $(t.getAttribute('aria-controls')).hidden = t !== tab;
  });
  clearAlert(message);
}));

// ---------- bookings ----------
async function loadBookings() {
  const list = await api.allBookings({ date: $('f-date').value, status: $('f-status').value, room_key: $('f-room').value });
  $('bookings-body').innerHTML = list.length ? list.map((b) => `
    <tr>
      <td>${formatDate(b.date)}</td>
      <td>${b.start_time}–${b.end_time}</td>
      <td>${esc(b.room_code)}</td>
      <td>${esc(b.username)}<br><span class="small muted">${esc(b.email)}</span></td>
      <td>${b.attendees}</td>
      <td><span class="code-pill">${esc(b.code)}</span></td>
      <td>${badge(b.status)}</td>
      <td class="actions">${['booked', 'checked_in'].includes(b.status)
        ? `<button type="button" class="btn btn--danger btn--small" data-cancel="${b.booking_key}">Cancel</button>` : ''}</td>
    </tr>`).join('') : empty(8);
}
$('booking-filter').addEventListener('change', () => run(loadBookings));
$('bookings-body').addEventListener('click', (event) => {
  const button = event.target.closest('[data-cancel]');
  if (button && confirm('Cancel this booking? The student is notified.')) {
    run(async () => { await api.cancelBooking(button.dataset.cancel); await loadBookings(); }, 'Booking cancelled.');
  }
});

// ---------- rooms ----------
function renderRoomSelects() {
  const options = rooms.map((r) => `<option value="${r.room_key}">${esc(r.code)} – ${esc(r.name)}</option>`).join('');
  $('f-room').innerHTML = `<option value="">All rooms</option>${options}`;
  $('c-room').innerHTML = `<option value="">Whole library</option>${options}`;
}

async function loadRooms() {
  rooms = await api.rooms({ all: 'true' });
  renderRoomSelects();
  $('rooms-body').innerHTML = rooms.length ? rooms.map((r) => `
    <tr>
      <td><span class="code-pill">${esc(r.code)}</span></td>
      <td>${esc(r.name)}</td>
      <td>${r.floor}</td>
      <td>${r.capacity}</td>
      <td>${r.amenities.map((a) => `<span class="chip">${esc(a.name)}</span>`).join(' ')}</td>
      <td>${r.is_active ? '<span class="badge badge--completed">Active</span>' : '<span class="badge">Inactive</span>'}</td>
      <td class="actions">
        <button type="button" class="btn btn--secondary btn--small" data-edit="${r.room_key}">Edit</button>
        <button type="button" class="btn btn--danger btn--small" data-delete="${r.room_key}">Delete</button>
      </td>
    </tr>`).join('') : empty(7);
}

function openRoomDialog(room) {
  editingRoom = room;
  clearAlert($('room-error'));
  $('room-form').reset();
  $('room-title').textContent = room ? `Edit ${room.code}` : 'Add room';
  $('r-amenities').innerHTML = amenities.map((a) => `
    <label class="check"><input type="checkbox" value="${a.amenity_key}" ${room?.amenities.some((x) => x.amenity_key === a.amenity_key) ? 'checked' : ''}> ${esc(a.name)}</label>`).join('');
  if (room) {
    $('r-code').value = room.code;
    $('r-name').value = room.name;
    $('r-floor').value = room.floor;
    $('r-capacity').value = room.capacity;
    $('r-description').value = room.description;
    $('r-active').checked = room.is_active;
  }
  $('room-dialog').showModal();
}

$('add-room').addEventListener('click', () => openRoomDialog(null));
$('room-dialog').addEventListener('click', (event) => {
  if (event.target.id === 'room-dialog' || event.target.closest('[data-close]')) $('room-dialog').close();
});
$('rooms-body').addEventListener('click', (event) => {
  const edit = event.target.closest('[data-edit]');
  const del = event.target.closest('[data-delete]');
  if (edit) openRoomDialog(rooms.find((r) => r.room_key === Number(edit.dataset.edit)));
  if (del && confirm('Delete this room permanently?')) {
    run(async () => { await api.deleteRoom(del.dataset.delete); await loadRooms(); }, 'Room deleted.');
  }
});

$('room-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.checkValidity()) return form.reportValidity();
  const payload = {
    code: $('r-code').value.trim(),
    name: $('r-name').value.trim(),
    floor: Number($('r-floor').value),
    capacity: Number($('r-capacity').value),
    description: $('r-description').value.trim(),
    is_active: $('r-active').checked,
    amenity_keys: [...$('r-amenities').querySelectorAll('input:checked')].map((i) => Number(i.value)),
  };
  try {
    await busy(form, () => (editingRoom ? api.updateRoom(editingRoom.room_key, payload) : api.createRoom(payload)));
    $('room-dialog').close();
    await loadRooms();
    showAlert(message, 'success', 'Room saved.');
  } catch (error) {
    showError($('room-error'), error);
  }
  return undefined;
});

// ---------- opening hours ----------
function renderHours(weekdays) {
  $('hours-grid').innerHTML = weekdays.map((d) => `
    <strong>${weekdayName(d.weekday)}</strong>
    <label class="check"><input type="checkbox" data-closed="${d.weekday}" ${d.opens_at ? '' : 'checked'}> Closed</label>
    <input class="input" type="text" inputmode="numeric" placeholder="08:00" pattern="([01][0-9]|2[0-3]):[03]0" aria-label="${weekdayName(d.weekday)} opens" data-opens="${d.weekday}" value="${d.opens_at ?? ''}" ${d.opens_at ? '' : 'disabled'}>
    <input class="input" type="text" inputmode="numeric" placeholder="22:00" pattern="([01][0-9]|2[0-3]):[03]0|24:00" aria-label="${weekdayName(d.weekday)} closes" data-closes="${d.weekday}" value="${d.closes_at ?? ''}" ${d.opens_at ? '' : 'disabled'}>`).join('');
}
$('hours-grid').addEventListener('change', (event) => {
  const day = event.target.dataset.closed;
  if (!day) return;
  document.querySelector(`[data-opens="${day}"]`).disabled = event.target.checked;
  document.querySelector(`[data-closes="${day}"]`).disabled = event.target.checked;
});
$('hours-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const closed = document.querySelector(`[data-closed="${weekday}"]`).checked;
    return {
      weekday,
      opens_at: closed ? null : document.querySelector(`[data-opens="${weekday}"]`).value.trim(),
      closes_at: closed ? null : document.querySelector(`[data-closes="${weekday}"]`).value.trim(),
    };
  });
  run(async () => renderHours((await api.saveOpeningHours(weekdays)).weekdays), 'Opening hours saved.');
});

// ---------- closures ----------
async function loadClosures() {
  const list = await api.closures();
  $('closures-body').innerHTML = list.length ? list.map((c) => `
    <tr>
      <td>${c.room_code ? esc(c.room_code) : '<strong>Whole library</strong>'}</td>
      <td>${esc(c.starts_local.replace('T', ' '))}</td>
      <td>${esc(c.ends_local.replace('T', ' '))}</td>
      <td>${esc(c.reason)}</td>
      <td class="actions"><button type="button" class="btn btn--danger btn--small" data-delete-closure="${c.closure_key}">Remove</button></td>
    </tr>`).join('') : empty(5);
}
$('closure-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.checkValidity()) return form.reportValidity();
  run(async () => {
    const created = await busy(form, () => api.createClosure({
      room_key: $('c-room').value ? Number($('c-room').value) : null,
      starts_at: $('c-start').value,
      ends_at: $('c-end').value,
      reason: $('c-reason').value.trim(),
    }));
    form.reset();
    await loadClosures();
    showAlert(message, 'success', `Closure added. ${created.cancelled_bookings} booking(s) cancelled.`);
  });
  return undefined;
});
$('closures-body').addEventListener('click', (event) => {
  const button = event.target.closest('[data-delete-closure]');
  if (button && confirm('Remove this closure? Cancelled bookings are not restored.')) {
    run(async () => { await api.deleteClosure(button.dataset.deleteClosure); await loadClosures(); }, 'Closure removed.');
  }
});

// ---------- utilisation ----------
async function loadStats() {
  const report = await api.utilisation($('s-from').value, $('s-to').value);
  $('stats-note').textContent = `Open time per room in this period: ${formatDuration(report.open_minutes_per_room)} (current weekly hours; closures not subtracted). Utilisation = checked-in time ÷ open time.`;
  $('stats-body').innerHTML = report.rooms.map((r) => `
    <tr>
      <td>${esc(r.code)} <span class="muted">${esc(r.name)}</span></td>
      <td>${r.bookings}</td>
      <td>${formatDuration(r.booked_minutes)}</td>
      <td>${formatDuration(r.used_minutes)}</td>
      <td>${r.no_shows}</td>
      <td>${r.cancellations}</td>
      <td class="bar-cell">
        <div class="meter" aria-hidden="true"><div class="meter__bar" style="width:${Math.min(100, r.utilisation_percent)}%"></div></div>
        <span class="small">${r.utilisation_percent} %</span>
      </td>
    </tr>`).join('') || empty(7);
}
$('stats-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(loadStats);
});

// ---------- start ----------
if (await requireRole('admin')) {
  await run(async () => {
    const hours = await api.openingHours();
    today = hours.today;
    $('f-date').value = today;
    $('s-from').value = addDays(today, -13);
    $('s-to').value = today;
    renderHours(hours.weekdays);
    amenities = await api.amenities();
    await loadRooms();
    await Promise.all([loadBookings(), loadClosures(), loadStats()]);
  });
}
