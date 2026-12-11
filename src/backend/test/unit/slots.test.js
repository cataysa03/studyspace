const test = require('node:test');
const assert = require('node:assert/strict');
const slots = require('../../services/slots');

// Asserts that fn throws an ApiError with the given code.
const throwsCode = (fn, code) => assert.throws(fn, (error) => error.code === code);

test('time helpers: minutes, ISO weekday and day arithmetic', () => {
  assert.equal(slots.toMinutes('09:30'), 570);
  assert.equal(slots.toMinutes('24:00'), 1440);
  assert.equal(slots.fromMinutes(570), '09:30');
  assert.equal(slots.isoWeekday('2026-12-14'), 1); // Monday
  assert.equal(slots.isoWeekday('2026-12-20'), 7); // Sunday
  assert.equal(slots.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(slots.addDays('2028-03-01', -1), '2028-02-29'); // leap year
});

test('BR1/BR2 slot shape: grid, order and duration limits', () => {
  assert.deepEqual(slots.validateSlotShape('09:00', '10:30'), { start: 540, end: 630, duration: 90 });
  assert.equal(slots.validateSlotShape('21:00', '24:00').duration, 180); // ends at midnight
  throwsCode(() => slots.validateSlotShape('09:15', '10:00'), 'invalid_slot'); // off grid
  throwsCode(() => slots.validateSlotShape('10:00', '10:00'), 'invalid_slot'); // empty
  throwsCode(() => slots.validateSlotShape('11:00', '10:00'), 'invalid_slot'); // reversed
  throwsCode(() => slots.validateSlotShape('09:00', '12:30'), 'invalid_slot'); // 210 min > 180
  throwsCode(() => slots.validateSlotShape('24:00', '24:00'), 'invalid_slot');
});

test('BR3 opening hours: inside, exact edges, outside, closed day', () => {
  const hours = { opens_at: '08:00', closes_at: '22:00' };
  assert.doesNotThrow(() => slots.checkOpeningHours(hours, 480, 660));
  assert.doesNotThrow(() => slots.checkOpeningHours(hours, 1140, 1320)); // 19:00-22:00 edge
  throwsCode(() => slots.checkOpeningHours(hours, 450, 540), 'outside_opening_hours');
  throwsCode(() => slots.checkOpeningHours(hours, 1290, 1350), 'outside_opening_hours');
  throwsCode(() => slots.checkOpeningHours(null, 600, 660), 'outside_opening_hours');
  assert.doesNotThrow(() => slots.checkOpeningHours({ opens_at: '00:00', closes_at: '24:00' }, 1410, 1440));
});

test('BR4 timing: the current slot is bookable, earlier slots and >14 days are not', () => {
  const now = new Date('2026-12-14T10:20:00Z');
  assert.doesNotThrow(() => slots.checkTiming(new Date('2026-12-14T10:00:00Z'), now)); // walk-in
  assert.doesNotThrow(() => slots.checkTiming(new Date('2026-12-14T11:00:00Z'), now));
  throwsCode(() => slots.checkTiming(new Date('2026-12-14T09:30:00Z'), now), 'slot_in_past');
  throwsCode(() => slots.checkTiming(new Date('2026-12-14T09:50:00Z'), new Date('2026-12-14T10:20:00Z')), 'slot_in_past');
  assert.doesNotThrow(() => slots.checkTiming(new Date('2026-12-28T10:20:00Z'), now)); // exactly 14 days
  throwsCode(() => slots.checkTiming(new Date('2026-12-28T10:30:00Z'), now), 'too_far_ahead');
});

test('BR8 capacity and BR10 weekly quota boundaries', () => {
  assert.doesNotThrow(() => slots.checkCapacity(6, 6));
  throwsCode(() => slots.checkCapacity(7, 6), 'capacity_exceeded');
  assert.doesNotThrow(() => slots.checkWeeklyQuota(180, 180)); // exactly 6 h
  throwsCode(() => slots.checkWeeklyQuota(330, 60), 'weekly_quota_exceeded');
  assert.throws(() => slots.checkWeeklyQuota(330, 60), /30 minutes left/);
});
