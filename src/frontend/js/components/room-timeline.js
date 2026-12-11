// <room-timeline>: one room's day as 30-minute cells between opening and closing time.
// Set element.data = { opensAt, closesAt, bookings, closures, nowTime, selectable }.
// Clicking a free cell dispatches a "slotselect" event with detail { start: "HH:MM" }.
import { toMinutes, fromMinutes } from '../format.js';

const SLOT = 30;
const overlaps = (start, end, items) => items.some((i) => start < toMinutes(i.end_time) && end > toMinutes(i.start_time));

class RoomTimeline extends HTMLElement {
  set data(value) {
    this._data = value;
    this.render();
  }

  get data() {
    return this._data;
  }

  cellState(start, end) {
    const { bookings = [], closures = [], nowTime } = this._data;
    if (overlaps(start, end, closures)) return 'closed';
    if (overlaps(start, end, bookings)) return 'booked';
    if (nowTime && end <= toMinutes(nowTime)) return 'past'; // the slot in progress stays bookable
    return 'free';
  }

  render() {
    const { opensAt, closesAt, nowTime, selectable = true } = this._data ?? {};
    if (!opensAt) {
      this.innerHTML = '<div class="timeline__closed-day">The library is closed on this day.</div>';
      return;
    }
    const opens = toMinutes(opensAt);
    const closes = toMinutes(closesAt);
    const cells = [];
    for (let start = opens; start < closes; start += SLOT) {
      const end = start + SLOT;
      const state = this.cellState(start, end);
      const label = `${fromMinutes(start)}–${fromMinutes(end)} ${state}`;
      const usable = state === 'free' && selectable;
      cells.push(`<button type="button" class="slot slot--${state}" data-start="${fromMinutes(start)}"
        title="${label}" aria-label="${label}" ${usable ? '' : 'disabled'}></button>`);
    }
    const hours = [];
    for (let h = Math.ceil(opens / 60) * 60; h < closes; h += 60) {
      hours.push(`<span style="grid-column: ${(h - opens) / SLOT + 1} / span 2">${fromMinutes(h).slice(0, 2)}</span>`);
    }
    const now = nowTime ? toMinutes(nowTime) : null;
    const marker = now !== null && now >= opens && now < closes
      ? `<div class="timeline__now" style="left: ${((now - opens) / (closes - opens)) * 100}%" aria-hidden="true"></div>` : '';

    this.innerHTML = `
      <div class="timeline" style="--cells: ${cells.length}">
        <div class="timeline__hours" aria-hidden="true">${hours.join('')}</div>
        <div class="timeline__track">${cells.join('')}${marker}</div>
      </div>`;
    this.querySelectorAll('.slot--free:not([disabled])').forEach((cell) => cell.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('slotselect', { bubbles: true, detail: { start: cell.dataset.start } }));
    }));
  }
}

customElements.define('room-timeline', RoomTimeline);
