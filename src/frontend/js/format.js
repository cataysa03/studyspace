// Formatting helpers. Dates and times from the API are already in library local time
// ("2026-12-14", "09:30"), so they are formatted as plain calendar values (no time-zone shifts).
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const fromMinutes = (total) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

const asUtcDate = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

export const addDays = (date, days) => {
  const d = asUtcDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// ISO weekday of a calendar date: 1 = Monday ... 7 = Sunday
export const isoWeekday = (date) => asUtcDate(date).getUTCDay() || 7;

export const weekdayName = (isoWeekday) => DAY_NAMES[isoWeekday - 1];

// "2026-12-14" -> "Mon 14 Dec 2026"
export const formatDate = (date) => new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(asUtcDate(date));

// ISO instant -> date and time in the library zone (the API reports the zone in /opening-hours)
export const formatInstant = (iso, timeZone) => new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone,
}).format(new Date(iso));

// 90 -> "1 h 30 min"
export function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min';
}

const STATUS_LABEL = {
  booked: 'Booked', checked_in: 'Checked in', completed: 'Completed', cancelled: 'Cancelled', no_show: 'No-show',
};
export const statusLabel = (status) => STATUS_LABEL[status] ?? status;
