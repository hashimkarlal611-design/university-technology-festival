import test from 'node:test';
import assert from 'node:assert/strict';
import { fromPkt, toPkt, eventState, queryCatalog, nextDeadlines, workshopConflict, validateEventFields } from './rules.js';

const ev = (code, o) => ({ code, title: code, published: true, format: 'Workshop', fee: 1000, ...o,
  opensAt: fromPkt(o.opensAt), closesAt: fromPkt(o.closesAt) });
const fest = { firstDate: '2027-01-20' };

test('Pakistan time round-trip and invalid dates', () => {
  assert.equal(toPkt(fromPkt('2027-01-05T12:30')), '2027-01-05T12:30');
  assert.equal(fromPkt('2027-02-30T10:00'), null);
  assert.equal(fromPkt('2027-01-05T12:30').toISOString(), '2027-01-05T07:30:00.000Z');
});

test('states at boundaries', () => {
  const e = ev('A', { opensAt: '2027-01-01T10:00', closesAt: '2027-01-02T10:00' });
  assert.equal(eventState(e, fromPkt('2027-01-01T09:59')), 'Upcoming');
  assert.equal(eventState(e, fromPkt('2027-01-01T10:00')), 'Open');
  assert.equal(eventState(e, fromPkt('2027-01-02T09:59')), 'Open');
  assert.equal(eventState(e, fromPkt('2027-01-02T10:00')), 'Closed');
  assert.equal(eventState({ ...e, published: false }, fromPkt('2027-01-01T11:00')), 'Draft');
});

test('workshop constraint: max two open, touching windows do not overlap, other format exempt', () => {
  const a = ev('A', { opensAt: '2027-01-01T00:00', closesAt: '2027-01-05T00:00' });
  const b = ev('B', { opensAt: '2027-01-02T00:00', closesAt: '2027-01-06T00:00' });
  const c = ev('C', { opensAt: '2027-01-04T00:00', closesAt: '2027-01-07T00:00' });
  assert.match(workshopConflict(c, [a, b]), /Rejected/);
  const touching = ev('D', { opensAt: '2027-01-05T00:00', closesAt: '2027-01-07T00:00' });
  assert.equal(workshopConflict(touching, [a, b]), null); // A closes exactly when D opens
  assert.equal(workshopConflict({ ...c, fee: 2000 }, [a, b]), null);
  assert.equal(workshopConflict({ ...c, format: 'Competition' }, [a, b]), null);
  assert.equal(workshopConflict(c, [a, { ...b, published: false }]), null); // unpublished releases place
});

test('default catalog order: Upcoming, Closed, Open; closing asc; code desc', () => {
  const clock = fromPkt('2027-01-05T12:00');
  const list = [
    ev('OPEN1', { opensAt: '2027-01-01T00:00', closesAt: '2027-01-10T00:00' }),
    ev('CL1', { opensAt: '2026-12-20T00:00', closesAt: '2026-12-25T00:00' }),
    ev('UPA', { opensAt: '2027-01-08T00:00', closesAt: '2027-01-12T00:00' }),
    ev('UPB', { opensAt: '2027-01-08T00:00', closesAt: '2027-01-12T00:00' }),
    ev('UP0', { opensAt: '2027-01-07T00:00', closesAt: '2027-01-11T00:00' }),
  ];
  const r = queryCatalog(list, clock, {});
  assert.deepEqual(r.items.map((e) => e.code), ['UP0', 'UPB', 'UPA', 'CL1', 'OPEN1']);
  const fee = queryCatalog(list.map((e, i) => ({ ...e, fee: i % 2 })), clock, { sort: 'fee_asc' });
  assert.deepEqual(fee.items.map((e) => e.code), ['UPA', 'UP0', 'OPEN1', 'UPB', 'CL1']);
  assert.equal(queryCatalog(list, clock, { q: '  up ' }).total, 3);
  assert.deepEqual(nextDeadlines(list, clock).map((e) => e.code), ['OPEN1', 'UP0', 'UPB']);
});

test('pagination six per page', () => {
  const list = Array.from({ length: 8 }, (_, i) => ev(`E${i}`, { opensAt: '2027-01-08T00:00', closesAt: '2027-01-12T00:00' }));
  const r = queryCatalog(list, fromPkt('2027-01-01T00:00'), { page: 2 });
  assert.equal(r.total, 8); assert.equal(r.pages, 2); assert.equal(r.items.length, 2);
});

test('event field validation', () => {
  const base = { code: 'AB12', title: 'T', description: 'D', format: 'Workshop', capacity: 26, fee: 5500, opensAt: '2027-01-01T10:00', closesAt: '2027-01-19T23:59' };
  assert.ok(validateEventFields(base, fest).value);
  assert.match(validateEventFields({ ...base, code: 'ab12' }, fest).error, /uppercase/);
  assert.match(validateEventFields({ ...base, capacity: 27 }, fest).error, /Capacity/);
  assert.match(validateEventFields({ ...base, fee: 10.5 }, fest).error, /fee/);
  assert.match(validateEventFields({ ...base, fee: '   ' }, fest).error, /fee/);
  assert.match(validateEventFields({ ...base, capacity: '   ' }, fest).error, /Capacity/);
  assert.match(validateEventFields({ ...base, closesAt: '2027-01-20T00:00' }, fest).error, /strictly before/);
  assert.match(validateEventFields({ ...base, title: '   ' }, fest).error, /Title/);
});
