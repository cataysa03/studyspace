// Pure helpers for the utilisation report.
const { toMinutes, isoWeekday, addDays } = require('./slots');

// Total opening minutes between two local dates (both inclusive).
// hours: [{ weekday, opens_at, closes_at }] with null times for closed days.
function openMinutesBetween(fromDate, toDate, hours) {
  const perWeekday = new Map(hours.map((h) => [h.weekday, h.opens_at ? toMinutes(h.closes_at) - toMinutes(h.opens_at) : 0]));
  let total = 0;
  for (let date = fromDate; date <= toDate; date = addDays(date, 1)) {
    total += perWeekday.get(isoWeekday(date)) ?? 0;
  }
  return total;
}

// Share of open time that was really used, rounded to one decimal place.
function utilisationPercent(usedMinutes, openMinutes) {
  if (!openMinutes) return 0;
  return Math.round((usedMinutes / openMinutes) * 1000) / 10;
}

module.exports = { openMinutesBetween, utilisationPercent };
