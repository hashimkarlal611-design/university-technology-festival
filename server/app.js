import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { User, Festival, Event } from './models.js';
import { registerTask2Routes, addEventStats, processClosings, withTask2Lock } from './task2.js';
import {
  fromPkt, toPkt, toMinute, isValidDateOnly, festivalStart, festivalDates, eventState,
  queryCatalog, nextDeadlines, workshopConflict, validateEventFields, FORMATS, STATES,
} from './rules.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
const normEmail = (e) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const nonBlank = (s) => typeof s === 'string' && s.trim().length > 0;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- helpers ----------
async function getFestival() {
  return Festival.findOne({ key: 'main' });
}
function festivalView(f) {
  if (!f) return { configured: false, profileId: 'P22' };
  return {
    configured: true, profileId: f.profileId, title: f.title, firstDate: f.firstDate,
    dates: festivalDates(f.firstDate), clock: toPkt(f.clock), locked: f.locked,
  };
}
function userView(u) {
  return { id: u._id, name: u.name, email: u.email, role: u.role, university: u.university || null, division: u.division || null };
}
function eventView(e, clock) {
  return {
    code: e.code, title: e.title, description: e.description, format: e.format, capacity: e.capacity,
    fee: e.fee, opensAt: toPkt(e.opensAt), closesAt: toPkt(e.closesAt), published: e.published,
    state: eventState(e, clock), organizer: e.owner && e.owner.name ? { name: e.owner.name } : undefined,
  };
}
const clockOf = (f) => (f ? f.clock : new Date());

// ---------- auth middleware ----------
async function authenticate(req, _res, next) {
  try {
    const h = req.headers.authorization || '';
    if (h.startsWith('Bearer ')) {
      const payload = jwt.verify(h.slice(7), JWT_SECRET);
      const user = await User.findById(payload.sub);
      if (user) req.user = user;
    }
  } catch { /* invalid token -> anonymous */ }
  next();
}
const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue.'));
  if (roles.length && !roles.includes(req.user.role)) return next(new HttpError(403, 'You are not authorised to perform this action.'));
  next();
};
const sign = (u) => jwt.sign({ sub: String(u._id), role: u.role }, JWT_SECRET, { expiresIn: '7d' });

// ---------- app ----------
export function createApp({ before } = {}) {
  const app = express();
  if (before) app.use(before);
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', authenticate);

  // ----- public -----
  app.get('/api/festival', wrap(async (_req, res) => res.json(festivalView(await getFestival()))));

  app.get('/api/home', wrap(async (req, res) => {
    const f = await getFestival();
    const events = await Event.find({ published: true }).populate('owner', 'name');
    const deadlines = nextDeadlines(events, clockOf(f)).map((e) => eventView(e, clockOf(f)));
    await addEventStats(deadlines, req.user);
    res.json({
      festival: festivalView(f),
      publishedCount: events.length,
      nextDeadlines: deadlines,
    });
  }));

  app.get('/api/events', wrap(async (req, res) => {
    const f = await getFestival();
    const clock = clockOf(f);
    const { q, format, state, sort, page, all } = req.query;
    if (format && !FORMATS.includes(format)) fail(400, 'Unknown format.');
    if (state && !STATES.includes(state)) fail(400, 'Unknown state.');
    const events = await Event.find({ published: true }).populate('owner', 'name');
    if (all === '1') {
      const r = queryCatalog(events, clock, { q, format, state, sort, pageSize: Infinity });
      const items = r.items.map((e) => eventView(e, clock));
      await addEventStats(items, req.user);
      return res.json({ total: r.total, items });
    }
    const r = queryCatalog(events, clock, { q, format, state, sort, page });
    const items = r.items.map((e) => eventView(e, clock));
    await addEventStats(items, req.user);
    res.json({ ...r, items });
  }));

  app.get('/api/events/:code', wrap(async (req, res) => {
    const f = await getFestival();
    const ev = await Event.findOne({ code: String(req.params.code) }).populate('owner', 'name');
    if (!ev) fail(404, 'Event not found.');
    if (!ev.published) {
      const allowed = req.user && (req.user.role === 'admin' || String(ev.owner._id) === String(req.user._id));
      if (!allowed) fail(404, 'Event not found.');
    }
    const view = eventView(ev, clockOf(f));
    await addEventStats([view], req.user);
    res.json(view);
  }));

  // ----- auth -----
  app.post('/api/auth/register', wrap(async (req, res) => {
    const { name, password, university, division } = req.body || {};
    const email = normEmail(req.body?.email);
    if (!nonBlank(name)) fail(400, 'Name is required.');
    if (!isEmail(email)) fail(400, 'A valid email is required.');
    if (typeof password !== 'string' || password.length < 6) fail(400, 'Password must be at least 6 characters.');
    if (!nonBlank(university)) fail(400, 'University is required.');
    if (!['A', 'B', 'C'].includes(division)) fail(400, 'Academic division must be A, B or C.');
    if (await User.exists({ email })) fail(409, 'An account with this email already exists.');
    const user = await User.create({
      name: name.trim(), email, passwordHash: await bcrypt.hash(password, 10),
      role: 'participant', university: university.trim(), division,
    });
    res.status(201).json({ token: sign(user), user: userView(user) });
  }));

  app.post('/api/auth/login', wrap(async (req, res) => {
    const email = normEmail(req.body?.email);
    const password = req.body?.password;
    const user = email && (await User.findOne({ email }));
    if (!user || typeof password !== 'string' || !(await bcrypt.compare(password, user.passwordHash)))
      fail(401, 'Incorrect email or password.');
    res.json({ token: sign(user), user: userView(user) });
  }));

  app.get('/api/auth/me', requireRole(), (req, res) => res.json(userView(req.user)));

  // ----- participant -----
  app.patch('/api/me', requireRole('participant'), wrap(async (req, res) => {
    const body = req.body || {};
    const extra = Object.keys(body).filter((k) => !['name', 'university'].includes(k));
    if (extra.length) fail(400, 'Only name and university can be changed.');
    const update = {};
    if ('name' in body) { if (!nonBlank(body.name)) fail(400, 'Name must not be blank.'); update.name = body.name.trim(); }
    if ('university' in body) { if (!nonBlank(body.university)) fail(400, 'University must not be blank.'); update.university = body.university.trim(); }
    Object.assign(req.user, update);
    await req.user.save();
    res.json(userView(req.user));
  }));

  // ----- admin -----
  app.put('/api/admin/festival', requireRole('admin'), wrap(async (req, res) => {
    const { title, firstDate, clock } = req.body || {};
    if (!nonBlank(title)) fail(400, 'Festival title is required.');
    if (!isValidDateOnly(firstDate)) fail(400, 'First date must be a valid date (YYYY-MM-DD).');
    let f = await getFestival();
    if (!f) {
      const c = fromPkt(clock);
      if (!c) fail(400, 'Initial festival clock is required (YYYY-MM-DD HH:mm, Pakistan time).');
      f = await Festival.create({ key: 'main', title: title.trim(), firstDate, clock: c });
      return res.status(201).json(festivalView(f));
    }
    if (firstDate !== f.firstDate) {
      if (f.locked) fail(409, 'Festival dates are locked after the first publication.');
      const start = festivalStart(firstDate);
      const bad = await Event.findOne({ closesAt: { $gte: start } }).sort({ code: 1 });
      if (bad) fail(409, `Rejected: event ${bad.code} closes on or after 00:00 on the new first festival date.`);
    }
    f.title = title.trim();
    f.firstDate = firstDate;
    await f.save();
    res.json(festivalView(f));
  }));

  app.post('/api/admin/clock', requireRole('admin'), wrap(async (req, res) => {
    const f = await getFestival();
    if (!f) fail(400, 'Configure the festival first.');
    const c = fromPkt(req.body?.clock);
    if (!c) fail(400, 'Select a valid date and time (YYYY-MM-DD HH:mm, Pakistan time).');
    if (c.getTime() <= f.clock.getTime()) fail(400, 'The festival clock can only advance to a later date and time.');
    await withTask2Lock(async () => {
      const latest = await getFestival();
      if (c.getTime() <= latest.clock.getTime()) fail(400, 'The festival clock can only advance to a later date and time.');
      latest.clock = c;
      await latest.save();
      await processClosings(c);
      f = latest;
    });
    res.json(festivalView(f));
  }));

  app.get('/api/admin/stats', requireRole('admin'), wrap(async (_req, res) => {
    const f = await getFestival();
    const users = await User.find({}, 'role');
    const accounts = { admin: 0, organizer: 0, judge: 0, participant: 0 };
    users.forEach((u) => { accounts[u.role]++; });
    const events = { Draft: 0, Upcoming: 0, Open: 0, Closed: 0 };
    (await Event.find({})).forEach((e) => { events[eventState(e, clockOf(f))]++; });
    res.json({ festival: festivalView(f), accounts, totalAccounts: users.length, events });
  }));

  app.get('/api/admin/users', requireRole('admin'), wrap(async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const role = String(req.query.role || '');
    let users = await User.find({}).sort({ name: 1 });
    if (role) users = users.filter((u) => u.role === role);
    if (q) users = users.filter((u) => u.name.toLowerCase().includes(q) || u.email.includes(q));
    res.json(users.map(userView));
  }));

  app.post('/api/admin/users', requireRole('admin'), wrap(async (req, res) => {
    const { name, password, role } = req.body || {};
    const email = normEmail(req.body?.email);
    if (!['organizer', 'judge'].includes(role)) fail(400, 'Role must be organizer or judge.');
    if (!nonBlank(name)) fail(400, 'Name is required.');
    if (!isEmail(email)) fail(400, 'A valid email is required.');
    if (typeof password !== 'string' || password.length < 6) fail(400, 'Password must be at least 6 characters.');
    if (await User.exists({ email })) fail(409, 'An account with this email already exists.');
    const user = await User.create({ name: name.trim(), email, passwordHash: await bcrypt.hash(password, 10), role });
    res.status(201).json(userView(user));
  }));

  // ----- organizer -----
  const ownedEvent = async (req) => {
    const ev = await Event.findOne({ code: String(req.params.code) });
    if (!ev || String(ev.owner) !== String(req.user._id)) fail(404, 'Event not found among your events.');
    return ev;
  };

  app.get('/api/organizer/events', requireRole('organizer'), wrap(async (req, res) => {
    const f = await getFestival();
    const clock = clockOf(f);
    const all = await Event.find({ owner: req.user._id }).sort({ code: 1 });
    const counts = { Draft: 0, Upcoming: 0, Open: 0, Closed: 0 };
    all.forEach((e) => { counts[eventState(e, clock)]++; });
    const q = String(req.query.q || '').trim().toLowerCase();
    const items = q ? all.filter((e) => e.title.toLowerCase().includes(q) || e.code.toLowerCase().includes(q)) : all;
    const views = items.map((e) => eventView(e, clock));
    await addEventStats(views, req.user);
    res.json({ festival: festivalView(f), counts, total: all.length, items: views });
  }));

  app.post('/api/organizer/events', requireRole('organizer'), wrap(async (req, res) => {
    const f = await getFestival();
    const r = validateEventFields(req.body || {}, f);
    if (r.error) fail(400, r.error);
    if (await Event.exists({ code: r.value.code })) fail(409, `Event code ${r.value.code} is already in use.`);
    const ev = await Event.create({ ...r.value, published: false, owner: req.user._id });
    res.status(201).json(eventView(ev, clockOf(f)));
  }));

  app.put('/api/organizer/events/:code', requireRole('organizer'), wrap(async (req, res) => {
    const f = await getFestival();
    const clock = clockOf(f);
    const ev = await ownedEvent(req);
    const body = req.body || {};
    if ('code' in body && String(body.code).trim() !== ev.code) fail(400, 'Event code cannot be changed.');
    const current = {
      code: ev.code, title: ev.title, description: ev.description, format: ev.format, capacity: ev.capacity,
      fee: ev.fee, opensAt: toPkt(ev.opensAt), closesAt: toPkt(ev.closesAt),
    };
    const pick = (k) => (k in body ? body[k] : current[k]);
    const merged = {
      code: ev.code, title: pick('title'), description: pick('description'), format: pick('format'),
      capacity: pick('capacity'), fee: pick('fee'), opensAt: pick('opensAt'), closesAt: pick('closesAt'),
    };
    const changed = (k) => String(merged[k]).trim() !== String(current[k]);

    if (ev.published) {
      const opened = clock.getTime() >= ev.opensAt.getTime();
      if (opened && ['format', 'capacity', 'fee', 'opensAt', 'closesAt'].some(changed))
        fail(409, 'After a published event opens, only title and description can be edited.');
    }
    const r = validateEventFields(merged, f);
    if (r.error) fail(400, r.error);
    if (ev.published) {
      const others = await Event.find({ published: true, format: 'Workshop', code: { $ne: ev.code } });
      const conflict = workshopConflict({ ...r.value, published: true }, others);
      if (conflict) fail(409, conflict);
    }
    Object.assign(ev, { title: r.value.title, description: r.value.description, format: r.value.format,
      capacity: r.value.capacity, fee: r.value.fee, opensAt: r.value.opensAt, closesAt: r.value.closesAt });
    await ev.save();
    res.json(eventView(ev, clock));
  }));

  app.post('/api/organizer/events/:code/publish', requireRole('organizer'), wrap(async (req, res) => {
    const f = await getFestival();
    if (!f) fail(400, 'The festival has not been configured yet.');
    const ev = await ownedEvent(req);
    if (ev.published) fail(409, `Event ${ev.code} is already published.`);
    if (f.clock.getTime() >= ev.opensAt.getTime()) fail(409, 'Publication is permitted only before the opening time.');
    const r = validateEventFields({ ...ev.toObject() }, f);
    if (r.error) fail(400, r.error);
    const others = await Event.find({ published: true, format: 'Workshop', code: { $ne: ev.code } });
    const conflict = workshopConflict({ ...r.value, published: true }, others);
    if (conflict) fail(409, conflict);
    ev.published = true;
    await ev.save();
    if (!f.locked) { f.locked = true; await f.save(); }
    res.json(eventView(ev, f.clock));
  }));

  app.post('/api/organizer/events/:code/unpublish', requireRole('organizer'), wrap(async (req, res) => {
    const f = await getFestival();
    const ev = await ownedEvent(req);
    if (!ev.published) fail(409, `Event ${ev.code} is not published.`);
    if (clockOf(f).getTime() >= ev.opensAt.getTime()) fail(409, 'Unpublication is permitted only before the opening time.');
    ev.published = false;
    await ev.save();
    res.json(eventView(ev, clockOf(f)));
  }));

  registerTask2Routes(app, { requireRole, fail, wrap, getFestival });

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found.')));

  // ----- client (production build) -----
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // ----- errors -----
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError || err?.status) return res.status(err.status).json({ error: err.message });
    if (err && err.code === 11000) return res.status(409).json({ error: 'That value is already in use.' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}

export { toMinute };
