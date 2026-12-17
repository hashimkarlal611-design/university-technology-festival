// Pure festival rules (no database). All times are Pakistan time (UTC+05:00), minute precision.

export const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
export const MAX_CAPACITY = 26;
export const MAX_FEE = 5500;
export const FORMATS = ['Workshop', 'Competition'];
export const STATES = ['Upcoming', 'Open', 'Closed'];
export const DEFAULT_STATE_ORDER = { Upcoming: 0, Closed: 1, Open: 2 };
export const PAGE_SIZE = 6;

// "YYYY-MM-DDTHH:mm" (Pakistan time) -> Date, or null when invalid
export function fromPkt(str) {
  if (typeof str !== 'string') return null;
  const s = str.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null;
  const d = new Date(`${s}:00+05:00`);
  if (Number.isNaN(d.getTime())) return null;
  if (toPkt(d) !== s) return null; // rejects e.g. 2026-02-30
  return d;
}

// Date -> "YYYY-MM-DDTHH:mm" in Pakistan time
export function toPkt(date) {
  if (!date) return null;
  return new Date(new Date(date).getTime() + PKT_OFFSET_MS).toISOString().slice(0, 16);
}

export function isValidDateOnly(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str) && fromPkt(`${str}T00:00`) !== null;
}

// Start of the first festival day (00:00 PKT)
export function festivalStart(firstDate) {
  return fromPkt(`${firstDate}T00:00`);
}

export function festivalDates(firstDate) {
  const start = festivalStart(firstDate);
  return [0, 1, 2].map((i) => toPkt(new Date(start.getTime() + i * 86400000)).slice(0, 10));
}

// Truncate a Date to whole minutes
export function toMinute(date) {
  const t = new Date(date).getTime();
  return new Date(t - (t % 60000));
}

export function eventState(ev, clock) {
  if (!ev.published) return 'Draft';
  const now = new Date(clock).getTime();
  if (now < new Date(ev.opensAt).getTime()) return 'Upcoming';
  if (now < new Date(ev.closesAt).getTime()) return 'Open';
  return 'Closed';
}

// Compare codes as text, descending
export function codeDesc(a, b) {
  if (a.code < b.code) return 1;
  if (a.code > b.code) return -1;
  return 0;
}

const time = (d) => new Date(d).getTime();

export function defaultOrder(clock) {
  return (a, b) =>
    DEFAULT_STATE_ORDER[eventState(a, clock)] - DEFAULT_STATE_ORDER[eventState(b, clock)] ||
    time(a.closesAt) - time(b.closesAt) ||
    codeDesc(a, b);
}

export const SORTS = {
  default: null,
  fee_asc: (a, b) => a.fee - b.fee || codeDesc(a, b),
  fee_desc: (a, b) => b.fee - a.fee || codeDesc(a, b),
  closing_asc: (a, b) => time(a.closesAt) - time(b.closesAt) || codeDesc(a, b),
  closing_desc: (a, b) => time(b.closesAt) - time(a.closesAt) || codeDesc(a, b),
};

// Public catalog: filter + sort + paginate published events
export function queryCatalog(events, clock, { q = '', format = '', state = '', sort = 'default', page = 1, pageSize = PAGE_SIZE } = {}) {
  const term = String(q || '').trim().toLowerCase();
  let list = events.filter((e) => e.published);
  if (term) list = list.filter((e) => e.title.toLowerCase().includes(term));
  if (format) list = list.filter((e) => e.format === format);
  if (state) list = list.filter((e) => eventState(e, clock) === state);
  const cmp = SORTS[sort] || defaultOrder(clock);
  list = [...list].sort(cmp);
  const total = list.length;
  if (pageSize === Infinity) return { total, page: 1, pages: 1, pageSize: total, items: list };
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(Math.max(1, parseInt(page, 10) || 1), pages);
  return { total, page: p, pages, pageSize, items: list.slice((p - 1) * pageSize, p * pageSize) };
}

// Home: up to three published events closing strictly after the clock
export function nextDeadlines(events, clock, n = 3) {
  const now = time(clock);
  return events
    .filter((e) => e.published && time(e.closesAt) > now)
    .sort((a, b) => time(a.closesAt) - time(b.closesAt) || codeDesc(a, b))
    .slice(0, n);
}

// Assigned constraint: among published workshops with the same fee,
// at most two registration windows [opensAt, closesAt) open at any instant.
export function workshopConflict(candidate, allEvents) {
  if (candidate.format !== 'Workshop') return null;
  const group = allEvents
    .filter((e) => e.published && e.format === 'Workshop' && e.fee === candidate.fee && e.code !== candidate.code)
    .concat([candidate]);
  const points = [];
  for (const e of group) {
    points.push({ t: time(e.opensAt), d: 1 });
    points.push({ t: time(e.closesAt), d: -1 });
  }
  // windows that meet exactly at a closing time do not overlap: process closes first
  points.sort((a, b) => a.t - b.t || a.d - b.d);
  let open = 0;
  for (const p of points) {
    open += p.d;
    if (open > 2) {
      return `Rejected: more than two published workshops with an entry fee of PKR ${candidate.fee} would be open at ${toPkt(new Date(p.t)).replace('T', ' ')}.`;
    }
  }
  return null;
}

// Validate and normalise event fields. Returns { value } or { error }.
export function validateEventFields(input, festival) {
  const errors = [];
  const code = typeof input.code === 'string' ? input.code.trim() : '';
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const format = input.format;
  const capacity = Number(input.capacity);
  const fee = Number(input.fee);
  const opensAt = input.opensAt instanceof Date ? input.opensAt : fromPkt(input.opensAt);
  const closesAt = input.closesAt instanceof Date ? input.closesAt : fromPkt(input.closesAt);

  if (!code) errors.push('Code is required.');
  else if (!/^[A-Z0-9]+$/.test(code)) errors.push('Code must contain only uppercase English letters and digits.');
  if (!title) errors.push('Title must not be blank.');
  if (!description) errors.push('Description must not be blank.');
  if (!FORMATS.includes(format)) errors.push('Format must be Workshop or Competition.');
  if ((typeof input.capacity === 'string' && input.capacity.trim() === '') || input.capacity == null ||
    !Number.isInteger(capacity) || capacity < 1 || capacity > MAX_CAPACITY)
    errors.push(`Capacity must be a whole number from 1 to ${MAX_CAPACITY}.`);
  if ((typeof input.fee === 'string' && input.fee.trim() === '') || input.fee == null ||
    !Number.isInteger(fee) || fee < 0 || fee > MAX_FEE)
    errors.push(`Entry fee must be a whole number of rupees from 0 to ${MAX_FEE}.`);
  if (!opensAt) errors.push('Opening time is required (YYYY-MM-DD HH:mm, Pakistan time).');
  if (!closesAt) errors.push('Closing time is required (YYYY-MM-DD HH:mm, Pakistan time).');
  if (opensAt && closesAt && opensAt.getTime() >= closesAt.getTime()) errors.push('Opening time must be before closing time.');
  if (!festival || !festival.firstDate) errors.push('The festival has not been configured yet.');
  else if (closesAt && closesAt.getTime() >= festivalStart(festival.firstDate).getTime())
    errors.push('Closing time must be strictly before 00:00 on the first festival date.');

  if (errors.length) return { error: errors.join(' ') };
  return { value: { code, title, description, format, capacity, fee, opensAt, closesAt } };
}
