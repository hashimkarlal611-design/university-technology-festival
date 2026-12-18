import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import { User, Event, Team, Invitation, Entry, Notice, Counter, GlobalLock } from './models.js';
import { eventState, toPkt } from './rules.js';

const LIMIT = 3;
const DIVISION_RANK = { B: 0, C: 1, A: 2 };
const sid = (v) => String(v?._id || v);
const normEmail = (e) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
const nonBlank = (s) => typeof s === 'string' && s.trim().length > 0;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function nextSeq(name) {
  const counter = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { value: 1 } },
    { new: true, upsert: true }
  );
  return counter.value;
}

// Serialize Task 2 changes so simultaneous requests cannot clash.
export async function withTask2Lock(fn) {
  const owner = randomUUID();
  const deadline = Date.now() + 15000;
  let acquired = false;
  while (!acquired && Date.now() < deadline) {
    const now = new Date();
    const existing = await GlobalLock.findOneAndUpdate(
      { _id: 'task2', expiresAt: { $lte: now } },
      { $set: { owner, expiresAt: new Date(Date.now() + 30000) } },
      { new: true }
    );
    if (existing) {
      acquired = true;
      break;
    }
    try {
      await GlobalLock.create({ _id: 'task2', owner, expiresAt: new Date(Date.now() + 30000) });
      acquired = true;
    } catch (err) {
      if (!err || err.code !== 11000) throw err;
      await wait(50);
    }
  }
  if (!acquired) {
    const err = new Error('The festival is busy processing another request. Please try again.');
    err.status = 503;
    throw err;
  }
  try {
    return await fn();
  } finally {
    await GlobalLock.deleteOne({ _id: 'task2', owner });
  }
}

// Create one notice per recipient for each change.
async function notify({ recipient, type, event, team, entry, invitation, message, reason, clock, dedupeKey }) {
  try {
    await Notice.create({
      seq: await nextSeq('notice'),
      dedupeKey,
      recipient,
      type,
      event: event?._id || event || null,
      eventCode: event?.code || entry?.eventCode || invitation?.eventCode,
      team: team?._id || team || entry?.team || invitation?.team || null,
      teamName: team?.name || entry?.teamName || invitation?.teamName || null,
      entry: entry?._id || null,
      entrySeq: entry?.seq || null,
      invitation: invitation?._id || null,
      message,
      reason: reason || null,
      createdAt: clock,
    });
  } catch (err) {
    if (!err || err.code !== 11000) throw err;
  }
}

async function notifyEntry(entry, type, clock, reason = null) {
  const action = {
    entry_confirmed: 'is confirmed',
    entry_waiting: 'is on the waiting list',
    entry_declined: 'was declined',
    entry_promoted: 'has been promoted from the waiting list and is confirmed',
    entry_withdrawn: 'has been withdrawn',
    entry_expired: 'expired on the waiting list at registration closing',
  }[type];
  const teamText = entry.teamName ? ` for team ${entry.teamName}` : '';
  const message = `Entry #${entry.seq} in event ${entry.eventCode}${teamText} ${action}.`;
  for (const member of entry.roster) {
    await notify({
      recipient: member.user,
      type,
      event: { _id: entry.event, code: entry.eventCode },
      entry,
      message,
      reason,
      clock,
      dedupeKey: `${type}:${entry._id}:${sid(member.user)}`,
    });
  }
}

const personView = (u) => (u && u.name ? {
  id: sid(u),
  name: u.name,
  email: u.email,
  university: u.university || null,
  division: u.division || null,
} : { id: sid(u) });

const rosterView = (r) => ({
  id: sid(r.user),
  name: r.name,
  email: r.email,
  division: r.division || null,
});

function entryView(entry, eventMap = new Map()) {
  const ev = eventMap.get(entry.eventCode);
  const captain = entry.captain
    ? entry.roster.find((r) => sid(r.user) === sid(entry.captain))
    : null;
  const entrant = entry.entrant
    ? entry.roster.find((r) => sid(r.user) === sid(entry.entrant))
    : null;
  return {
    id: sid(entry),
    entryId: entry.seq,
    seq: entry.seq,
    eventCode: entry.eventCode,
    eventTitle: ev?.title || null,
    format: entry.format,
    eventState: ev ? ev.state : null,
    teamId: entry.team ? sid(entry.team) : null,
    teamName: entry.teamName || null,
    entrant: entrant ? rosterView(entrant) : null,
    captain: captain ? rosterView(captain) : null,
    roster: entry.roster.map(rosterView),
    division: entry.division,
    status: entry.status,
    submittedAt: toPkt(entry.submittedAt),
    confirmedAt: toPkt(entry.confirmedAt),
    declinedReason: entry.declinedReason || null,
    withdrawnAt: toPkt(entry.withdrawnAt),
    withdrawalReason: entry.withdrawalReason || null,
    expiredAt: toPkt(entry.expiredAt),
  };
}

async function entryViews(entries, clock) {
  const codes = [...new Set(entries.map((e) => e.eventCode))];
  const events = codes.length ? await Event.find({ code: { $in: codes } }) : [];
  const map = new Map(events.map((e) => [e.code, { title: e.title, state: clock ? eventState(e, clock) : null }]));
  return entries.map((e) => entryView(e, map));
}

function invitationView(inv, direction) {
  return {
    id: sid(inv),
    seq: inv.seq,
    direction,
    eventCode: inv.eventCode,
    teamId: sid(inv.team),
    teamName: inv.teamName,
    sender: personView(inv.sender),
    recipient: personView(inv.recipient),
    status: inv.status,
    createdAt: toPkt(inv.createdAt),
    outcomeAt: toPkt(inv.outcomeAt),
  };
}

async function teamViews(teams, clock) {
  if (!teams.length) return [];
  const teamIds = teams.map((t) => t._id);
  const events = await Event.find({ _id: { $in: teams.map((t) => t.event) } });
  const eventMap = new Map(events.map((e) => [sid(e), e]));
  const invitations = await Invitation.find({ team: { $in: teamIds }, status: 'pending' })
    .populate('sender', 'name email division university')
    .populate('recipient', 'name email division university')
    .sort({ seq: 1 });
  const entries = await Entry.find({ team: { $in: teamIds } }).sort({ seq: -1 });
  return teams.map((team) => {
    const ev = eventMap.get(sid(team.event));
    const teamEntries = entries.filter((e) => sid(e.team) === sid(team));
    const active = teamEntries.find((e) => ['confirmed', 'waiting'].includes(e.status));
    const latest = teamEntries[0];
    return {
      id: sid(team),
      eventCode: team.eventCode,
      eventTitle: ev?.title || null,
      eventState: ev && clock ? eventState(ev, clock) : null,
      name: team.name,
      captain: personView(team.captain),
      members: team.members.map(personView),
      memberCount: team.members.length,
      locked: team.locked,
      activeEntryId: active ? active.seq : null,
      registrationStatus: active ? active.status : latest ? latest.status : 'not_entered',
      outstandingInvitations: invitations
        .filter((i) => sid(i.team) === sid(team))
        .map((i) => invitationView(i, 'sent')),
      createdAt: toPkt(team.createdAt),
    };
  });
}

async function populatedTeam(id) {
  return Team.findById(id)
    .populate('captain', 'name email division university')
    .populate('members', 'name email division university');
}

async function confirmedCounts(userIds) {
  const ids = [...new Set(userIds.map(sid))].map((id) => new mongoose.Types.ObjectId(id));
  const counts = new Map(ids.map((id) => [sid(id), 0]));
  if (!ids.length) return counts;
  const rows = await Entry.aggregate([
    { $match: { status: 'confirmed', rosterIds: { $in: ids } } },
    { $unwind: '$rosterIds' },
    { $match: { rosterIds: { $in: ids } } },
    { $group: { _id: '$rosterIds', count: { $sum: 1 } } },
  ]);
  rows.forEach((row) => counts.set(sid(row._id), row.count));
  return counts;
}

function blockingFromCounts(entry, counts) {
  return entry.roster
    .filter((r) => (counts.get(sid(r.user)) || 0) >= LIMIT)
    .map((r) => ({ ...rosterView(r), confirmedCount: counts.get(sid(r.user)) || 0, limit: LIMIT }));
}

const waitingOrder = (a, b) =>
  DIVISION_RANK[a.division] - DIVISION_RANK[b.division] || a.seq - b.seq;

// Promote eligible waiting entries: lowest fee first, then division B, C, A.
export async function settleWaiting(clock) {
  let promoted = true;
  while (promoted) {
    promoted = false;
    const events = (await Event.find({ published: true }))
      .filter((e) => eventState(e, clock) === 'Open')
      .sort((a, b) => a.fee - b.fee || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    for (const ev of events) {
      for (;;) {
        const occupancy = await Entry.countDocuments({ event: ev._id, status: 'confirmed' });
        if (occupancy >= ev.capacity) break;
        const waiting = (await Entry.find({ event: ev._id, status: 'waiting' })).sort(waitingOrder);
        if (!waiting.length) break;
        const counts = await confirmedCounts(waiting.flatMap((e) => e.rosterIds));
        const next = waiting.find((e) => blockingFromCounts(e, counts).length === 0);
        if (!next) break;
        next.status = 'confirmed';
        next.confirmedAt = clock;
        await next.save();
        if (next.team) {
          await Team.updateOne(
            { _id: next.team },
            { $set: { locked: true, activeEntry: next._id } }
          );
        }
        await notifyEntry(next, 'entry_promoted', clock);
        promoted = true;
      }
    }
  }
}

// At closing, expire waiting entries and outstanding invitations.
export async function processClosings(newClock) {
  const events = await Event.find({ published: true, closesAt: { $lte: newClock } })
    .sort({ closesAt: 1, code: 1 });
  for (const ev of events) {
    await Invitation.updateMany(
      { event: ev._id, status: 'pending' },
      { $set: { status: 'expired', outcomeAt: ev.closesAt } }
    );
    const waiting = await Entry.find({ event: ev._id, status: 'waiting' }).sort({ seq: 1 });
    for (const entry of waiting) {
      entry.status = 'expired';
      entry.expiredAt = ev.closesAt;
      await entry.save();
      if (entry.team) {
        await Team.updateOne(
          { _id: entry.team, activeEntry: entry._id },
          { $set: { locked: false, activeEntry: null } }
        );
      }
      await notifyEntry(entry, 'entry_expired', ev.closesAt);
    }
  }
  const lockedTeams = await Team.find({ locked: true, activeEntry: { $ne: null } });
  for (const team of lockedTeams) {
    const entry = await Entry.findById(team.activeEntry);
    if (!entry || ['expired', 'withdrawn', 'declined'].includes(entry.status)) {
      team.locked = false;
      team.activeEntry = null;
      await team.save();
    }
  }
}

// Add occupancy, vacancies, queue size and the participant's status.
export async function addEventStats(items, user) {
  if (!items.length) return items;
  const codes = items.map((i) => i.code);
  const active = await Entry.find({
    eventCode: { $in: codes },
    status: { $in: ['confirmed', 'waiting'] },
  });
  const byCode = new Map(codes.map((code) => [code, { occupancy: 0, queueSize: 0 }]));
  active.forEach((entry) => {
    const stats = byCode.get(entry.eventCode);
    if (entry.status === 'confirmed') stats.occupancy += 1;
    if (entry.status === 'waiting') stats.queueSize += 1;
  });
  let mine = [];
  let myTeams = [];
  if (user && user.role === 'participant') {
    mine = await Entry.find({ eventCode: { $in: codes }, rosterIds: user._id }).sort({ seq: -1 });
    myTeams = await Team.find({ eventCode: { $in: codes }, members: user._id });
  }
  items.forEach((item) => {
    const stats = byCode.get(item.code) || { occupancy: 0, queueSize: 0 };
    item.occupancy = stats.occupancy;
    item.vacancies = Math.max(0, item.capacity - stats.occupancy);
    item.queueSize = stats.queueSize;
    const myEntry = mine.find((e) => e.eventCode === item.code);
    item.myStatus = myEntry ? myEntry.status : null;
    item.myEntryId = myEntry ? myEntry.seq : null;
    const team = myTeams.find((t) => t.eventCode === item.code);
    item.myTeam = team ? {
      id: sid(team),
      name: team.name,
      isCaptain: sid(team.captain) === sid(user),
      locked: team.locked,
      memberCount: team.members.length,
    } : null;
  });
  return items;
}

// Task 2 API routes.
export function registerTask2Routes(app, { requireRole, fail, wrap, getFestival }) {
  const participant = requireRole('participant');
  const organizer = requireRole('organizer');

  async function clock() {
    const festival = await getFestival();
    if (!festival) fail(400, 'The festival has not been configured yet.');
    return festival.clock;
  }

  async function publishedEvent(code) {
    const ev = await Event.findOne({ code: String(code) });
    if (!ev || !ev.published) fail(404, 'Event not found.');
    return ev;
  }

  function requireOpen(ev, now) {
    if (eventState(ev, now) !== 'Open') fail(409, `Registration for event ${ev.code} is not open.`);
  }

  async function teamById(id) {
    if (!mongoose.isValidObjectId(id)) fail(404, 'Team not found.');
    const team = await Team.findById(id);
    if (!team) fail(404, 'Team not found.');
    return team;
  }

  async function invitationById(id) {
    if (!mongoose.isValidObjectId(id)) fail(404, 'Invitation not found.');
    const invitation = await Invitation.findById(id);
    if (!invitation) fail(404, 'Invitation not found.');
    return invitation;
  }

  async function entryById(id) {
    if (!mongoose.isValidObjectId(id)) fail(404, 'Entry not found.');
    const entry = await Entry.findById(id);
    if (!entry) fail(404, 'Entry not found.');
    return entry;
  }

  async function expireOtherInvitations(userId, eventId, now, exceptId = null) {
    const filter = { recipient: userId, event: eventId, status: 'pending' };
    if (exceptId) filter._id = { $ne: exceptId };
    await Invitation.updateMany(filter, { $set: { status: 'expired', outcomeAt: now } });
  }

  async function allowance(userId) {
    const counts = await confirmedCounts([userId]);
    const confirmedCount = counts.get(sid(userId)) || 0;
    return { confirmedCount, limit: LIMIT, remainingAllowance: Math.max(0, LIMIT - confirmedCount) };
  }

  app.get('/api/me/summary', participant, wrap(async (req, res) => {
    const now = await clock();
    const entries = await Entry.find({ rosterIds: req.user._id }).sort({ seq: -1 });
    const views = await entryViews(entries, now);
    res.json({
      ...(await allowance(req.user._id)),
      unreadNotices: await Notice.countDocuments({ recipient: req.user._id, isRead: false }),
      confirmedEntries: views.filter((e) => e.status === 'confirmed'),
      activeEntries: views.filter((e) => ['confirmed', 'waiting'].includes(e.status)),
    });
  }));

  app.get('/api/me/entries', participant, wrap(async (req, res) => {
    const now = await clock();
    const entries = await Entry.find({ rosterIds: req.user._id }).sort({ seq: -1 });
    res.json({ ...(await allowance(req.user._id)), items: await entryViews(entries, now) });
  }));

  app.get('/api/me/teams', participant, wrap(async (req, res) => {
    const now = await clock();
    const teams = await Team.find({ members: req.user._id })
      .populate('captain', 'name email division university')
      .populate('members', 'name email division university')
      .sort({ eventCode: 1 });
    res.json({ items: await teamViews(teams, now) });
  }));

  app.post('/api/events/:code/teams', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const ev = await publishedEvent(req.params.code);
      if (ev.format !== 'Competition') fail(400, 'Teams can be formed only for competitions.');
      requireOpen(ev, now);
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name) fail(400, 'Team name is required.');
      if (name.length > 80) fail(400, 'Team name must be 80 characters or fewer.');
      if (await Team.exists({ event: ev._id, members: req.user._id })) {
        fail(409, `You already belong to a team in competition ${ev.code}.`);
      }
      const team = await Team.create({
        event: ev._id,
        eventCode: ev.code,
        name,
        captain: req.user._id,
        members: [req.user._id],
        createdAt: now,
      });
      await expireOtherInvitations(req.user._id, ev._id, now);
      return { status: 201, body: (await teamViews([await populatedTeam(team._id)], now))[0] };
    });
    res.status(result.status).json(result.body);
  }));

  app.post('/api/me/teams/:teamId/invitations', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const team = await teamById(req.params.teamId);
      if (sid(team.captain) !== sid(req.user)) fail(403, 'Only the team captain may invite participants.');
      const ev = await Event.findById(team.event);
      requireOpen(ev, now);
      if (team.locked) fail(409, 'The roster is locked and invitations cannot be sent.');
      const email = normEmail(req.body?.email);
      const recipient = email ? await User.findOne({ email, role: 'participant' }) : null;
      if (!recipient) fail(404, 'No registered participant was found with that email.');
      if (sid(recipient) === sid(req.user)) fail(400, 'You cannot invite yourself.');
      if (team.members.some((m) => sid(m) === sid(recipient))) fail(409, 'That participant is already in your team.');
      if (await Team.exists({ event: ev._id, members: recipient._id })) {
        fail(409, `That participant already belongs to a team in competition ${ev.code}.`);
      }
      if (await Invitation.exists({ team: team._id, recipient: recipient._id, status: 'pending' })) {
        fail(409, 'Your team already has an outstanding invitation for that participant.');
      }
      const invitation = await Invitation.create({
        seq: await nextSeq('invitation'),
        event: ev._id,
        eventCode: ev.code,
        team: team._id,
        teamName: team.name,
        sender: req.user._id,
        recipient: recipient._id,
        createdAt: now,
      });
      await notify({
        recipient: recipient._id,
        type: 'invitation',
        event: ev,
        team,
        invitation,
        message: `You have been invited to join team ${team.name} in competition ${ev.code}.`,
        clock: now,
        dedupeKey: `invitation:${invitation._id}:${sid(recipient)}`,
      });
      const populated = await Invitation.findById(invitation._id)
        .populate('sender', 'name email division university')
        .populate('recipient', 'name email division university');
      return { status: 201, body: invitationView(populated, 'sent') };
    });
    res.status(result.status).json(result.body);
  }));

  app.post('/api/me/invitations/:id/revoke', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const invitation = await invitationById(req.params.id);
      const team = await teamById(invitation.team);
      if (sid(team.captain) !== sid(req.user)) fail(403, 'Only the team captain may revoke an invitation.');
      if (invitation.status === 'revoked') {
        const populated = await Invitation.findById(invitation._id)
          .populate('sender', 'name email division university')
          .populate('recipient', 'name email division university');
        return { status: 200, body: invitationView(populated, 'sent') };
      }
      if (invitation.status !== 'pending') fail(409, 'Only an outstanding invitation can be revoked.');
      const ev = await Event.findById(invitation.event);
      requireOpen(ev, now);
      invitation.status = 'revoked';
      invitation.outcomeAt = now;
      await invitation.save();
      await notify({
        recipient: invitation.recipient,
        type: 'invitation_revoked',
        event: ev,
        team,
        invitation,
        message: `Your invitation to join team ${team.name} in competition ${ev.code} has been revoked.`,
        clock: now,
        dedupeKey: `invitation_revoked:${invitation._id}:${sid(invitation.recipient)}`,
      });
      const populated = await Invitation.findById(invitation._id)
        .populate('sender', 'name email division university')
        .populate('recipient', 'name email division university');
      return { status: 200, body: invitationView(populated, 'sent') };
    });
    res.status(result.status).json(result.body);
  }));

  app.get('/api/me/invitations', participant, wrap(async (req, res) => {
    const populate = [
      { path: 'sender', select: 'name email division university' },
      { path: 'recipient', select: 'name email division university' },
    ];
    const received = await Invitation.find({ recipient: req.user._id }).populate(populate).sort({ seq: -1 });
    const sent = await Invitation.find({ sender: req.user._id }).populate(populate).sort({ seq: -1 });
    res.json({
      received: received.map((i) => invitationView(i, 'received')),
      sent: sent.map((i) => invitationView(i, 'sent')),
    });
  }));

  app.post('/api/me/invitations/:id/accept', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const invitation = await invitationById(req.params.id);
      if (sid(invitation.recipient) !== sid(req.user)) fail(403, 'Only the invitation recipient may accept it.');
      const team = await teamById(invitation.team);
      if (invitation.status === 'accepted' && team.members.some((m) => sid(m) === sid(req.user))) {
        return { status: 200, body: (await teamViews([await populatedTeam(team._id)], now))[0] };
      }
      if (invitation.status !== 'pending') fail(409, 'This invitation is no longer outstanding.');
      const ev = await Event.findById(invitation.event);
      requireOpen(ev, now);
      if (team.locked) fail(409, 'The team roster is locked.');
      if (team.members.length >= 5) fail(409, 'This team already has 5 members.');
      if (await Team.exists({ event: ev._id, members: req.user._id })) {
        fail(409, `You already belong to a team in competition ${ev.code}.`);
      }
      team.members.push(req.user._id);
      await team.save();
      invitation.status = 'accepted';
      invitation.outcomeAt = now;
      await invitation.save();
      await expireOtherInvitations(req.user._id, ev._id, now, invitation._id);
      await notify({
        recipient: team.captain,
        type: 'invitation_accepted',
        event: ev,
        team,
        invitation,
        message: `${req.user.name} accepted the invitation to join team ${team.name} in competition ${ev.code}.`,
        clock: now,
        dedupeKey: `invitation_accepted:${invitation._id}:${sid(team.captain)}`,
      });
      return { status: 200, body: (await teamViews([await populatedTeam(team._id)], now))[0] };
    });
    res.status(result.status).json(result.body);
  }));

  app.post('/api/me/invitations/:id/decline', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const invitation = await invitationById(req.params.id);
      if (sid(invitation.recipient) !== sid(req.user)) fail(403, 'Only the invitation recipient may decline it.');
      const team = await teamById(invitation.team);
      if (invitation.status === 'declined') {
        const populated = await Invitation.findById(invitation._id)
          .populate('sender', 'name email division university')
          .populate('recipient', 'name email division university');
        return { status: 200, body: invitationView(populated, 'received') };
      }
      if (invitation.status !== 'pending') fail(409, 'This invitation is no longer outstanding.');
      const ev = await Event.findById(invitation.event);
      requireOpen(ev, now);
      invitation.status = 'declined';
      invitation.outcomeAt = now;
      await invitation.save();
      await notify({
        recipient: team.captain,
        type: 'invitation_declined',
        event: ev,
        team,
        invitation,
        message: `${req.user.name} declined the invitation to join team ${team.name} in competition ${ev.code}.`,
        clock: now,
        dedupeKey: `invitation_declined:${invitation._id}:${sid(team.captain)}`,
      });
      const populated = await Invitation.findById(invitation._id)
        .populate('sender', 'name email division university')
        .populate('recipient', 'name email division university');
      return { status: 200, body: invitationView(populated, 'received') };
    });
    res.status(result.status).json(result.body);
  }));

  app.post('/api/me/teams/:teamId/leave', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const team = await teamById(req.params.teamId);
      if (!team.members.some((m) => sid(m) === sid(req.user))) fail(404, 'You are not a member of this team.');
      const ev = await Event.findById(team.event);
      requireOpen(ev, now);
      if (team.locked) fail(409, 'Members cannot leave while the roster is locked.');
      if (sid(team.captain) === sid(req.user)) {
        fail(409, 'The captain must transfer leadership to another accepted member before leaving.');
      }
      team.members = team.members.filter((m) => sid(m) !== sid(req.user));
      await team.save();
      return { status: 200, body: { left: true, eventCode: team.eventCode, teamName: team.name } };
    });
    res.status(result.status).json(result.body);
  }));

  app.post('/api/me/teams/:teamId/transfer', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const team = await teamById(req.params.teamId);
      if (sid(team.captain) !== sid(req.user)) fail(403, 'Only the captain may transfer leadership.');
      const ev = await Event.findById(team.event);
      requireOpen(ev, now);
      if (team.locked) fail(409, 'Captaincy cannot change while the roster is locked.');
      const memberId = String(req.body?.memberId || '');
      if (!team.members.some((m) => sid(m) === memberId)) fail(400, 'Select an accepted team member as the new captain.');
      if (memberId === sid(req.user)) fail(400, 'You are already the captain.');
      team.captain = memberId;
      await team.save();
      return { status: 200, body: (await teamViews([await populatedTeam(team._id)], now))[0] };
    });
    res.status(result.status).json(result.body);
  }));

  app.post('/api/events/:code/entries', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const ev = await publishedEvent(req.params.code);
      const idempotencyKey = nonBlank(req.body?.idempotencyKey) ? req.body.idempotencyKey.trim() : null;
      if (idempotencyKey) {
        const duplicate = await Entry.findOne({ idempotencyKey });
        if (duplicate) {
          if (sid(duplicate.submittedBy) !== sid(req.user) || duplicate.eventCode !== ev.code) {
            fail(409, 'That submission key has already been used.');
          }
          return {
            status: 200,
            body: { ...(await entryViews([duplicate], now))[0], duplicate: true, ...(await allowance(req.user._id)) },
          };
        }
      }
      requireOpen(ev, now);

      let team = null;
      let rosterUsers = [];
      let division = null;
      if (ev.format === 'Workshop') {
        if (req.body?.teamId) fail(400, 'Workshop entries are individual and do not use a team.');
        rosterUsers = [req.user];
        division = req.user.division;
      } else {
        if (!req.body?.teamId) fail(400, 'Select your team for this competition.');
        team = await teamById(req.body.teamId);
        if (sid(team.event) !== sid(ev)) fail(400, 'That team belongs to a different competition.');
        if (sid(team.captain) !== sid(req.user)) fail(403, 'Only the team captain may enter the team.');
        if (team.activeEntry) {
          const active = await Entry.findById(team.activeEntry);
          if (active && ['confirmed', 'waiting'].includes(active.status)) {
            return {
              status: 200,
              body: { ...(await entryViews([active], now))[0], duplicate: true, ...(await allowance(req.user._id)) },
            };
          }
        }
        if (team.locked) fail(409, 'The team roster is locked.');
        if (team.members.length < 3 || team.members.length > 5) {
          fail(400, 'A team entry must submit all 3 to 5 accepted members together.');
        }
        const users = await User.find({ _id: { $in: team.members } });
        const byId = new Map(users.map((u) => [sid(u), u]));
        const orderedIds = [sid(team.captain), ...team.members.map(sid).filter((id) => id !== sid(team.captain))];
        rosterUsers = orderedIds.map((id) => byId.get(id));
        if (rosterUsers.some((u) => !u || u.role !== 'participant')) fail(409, 'The team roster is not valid.');
        division = req.user.division;
      }
      if (!['A', 'B', 'C'].includes(division)) fail(400, 'A valid academic division is required.');

      const rosterIds = rosterUsers.map((u) => u._id);
      const activeConflict = await Entry.findOne({
        event: ev._id,
        status: { $in: ['confirmed', 'waiting'] },
        rosterIds: { $in: rosterIds },
      });
      if (activeConflict) {
        const ownWorkshop = ev.format === 'Workshop' && sid(activeConflict.entrant) === sid(req.user);
        const ownTeam = team && sid(activeConflict.team) === sid(team);
        if (ownWorkshop || ownTeam) {
          return {
            status: 200,
            body: { ...(await entryViews([activeConflict], now))[0], duplicate: true, ...(await allowance(req.user._id)) },
          };
        }
        fail(409, 'Someone on this entry already has an active entry for this event.');
      }

      await settleWaiting(now);

      const occupancy = await Entry.countDocuments({ event: ev._id, status: 'confirmed' });
      const vacancy = occupancy < ev.capacity;
      const counts = await confirmedCounts(rosterIds);
      const roster = rosterUsers.map((u) => ({
        user: u._id,
        name: u.name,
        email: u.email,
        division: u.division,
      }));
      const blocking = blockingFromCounts({ roster }, counts);
      let status = 'waiting';
      let declinedReason = null;
      if (vacancy && blocking.length) {
        status = 'declined';
        declinedReason = `Declined because ${blocking.map((b) => b.name).join(', ')} reached the limit of ${LIMIT} confirmed entries.`;
      } else if (vacancy) {
        status = 'confirmed';
      }

      const entry = await Entry.create({
        seq: await nextSeq('entry'),
        ...(idempotencyKey ? { idempotencyKey } : {}),
        event: ev._id,
        eventCode: ev.code,
        format: ev.format,
        team: team?._id || null,
        teamName: team?.name || null,
        entrant: ev.format === 'Workshop' ? req.user._id : null,
        captain: ev.format === 'Competition' ? req.user._id : null,
        submittedBy: req.user._id,
        roster,
        rosterIds,
        division,
        status,
        submittedAt: now,
        confirmedAt: status === 'confirmed' ? now : null,
        declinedReason,
      });

      if (team && ['confirmed', 'waiting'].includes(status)) {
        team.locked = true;
        team.activeEntry = entry._id;
        await team.save();
        await Invitation.updateMany(
          { team: team._id, status: 'pending' },
          { $set: { status: 'expired', outcomeAt: now } }
        );
      }
      await notifyEntry(entry, `entry_${status}`, now, declinedReason);
      return {
        status: 201,
        body: { ...(await entryViews([entry], now))[0], duplicate: false, ...(await allowance(req.user._id)) },
      };
    });
    res.status(result.status).json(result.body);
  }));

  async function withdraw(entry, actor, reason, now) {
    if (entry.status === 'withdrawn') return entry;
    if (!['confirmed', 'waiting'].includes(entry.status)) fail(409, 'Only an active entry can be withdrawn.');
    const ev = await Event.findById(entry.event);
    requireOpen(ev, now);
    entry.status = 'withdrawn';
    entry.withdrawnAt = now;
    entry.withdrawnBy = actor._id;
    entry.withdrawalReason = reason || null;
    await entry.save();
    if (entry.team) {
      await Team.updateOne(
        { _id: entry.team, activeEntry: entry._id },
        { $set: { locked: false, activeEntry: null } }
      );
    }
    await notifyEntry(entry, 'entry_withdrawn', now, reason || null);
    await settleWaiting(now);
    return entry;
  }

  app.post('/api/me/entries/:id/withdraw', participant, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const entry = await entryById(req.params.id);
      const authorised = entry.format === 'Workshop'
        ? sid(entry.entrant) === sid(req.user)
        : sid(entry.captain) === sid(req.user);
      if (!authorised) fail(403, 'Only the workshop entrant or the recorded team captain may withdraw this entry.');
      if (req.body?.reason != null && typeof req.body.reason !== 'string') fail(400, 'Reason must be text.');
      const reason = nonBlank(req.body?.reason) ? req.body.reason.trim() : null;
      if (reason && reason.length > 500) fail(400, 'Reason must be 500 characters or fewer.');
      const updated = await withdraw(entry, req.user, reason, now);
      return { status: 200, body: { ...(await entryViews([updated], now))[0], ...(await allowance(req.user._id)) } };
    });
    res.status(result.status).json(result.body);
  }));

  app.get('/api/me/notices', participant, wrap(async (req, res) => {
    const notices = await Notice.find({ recipient: req.user._id }).sort({ seq: -1 });
    res.json({
      unreadCount: notices.filter((n) => !n.isRead).length,
      items: notices.map((n) => ({
        id: sid(n),
        seq: n.seq,
        type: n.type,
        eventCode: n.eventCode,
        teamName: n.teamName,
        entryId: n.entrySeq,
        message: n.message,
        reason: n.reason,
        isRead: n.isRead,
        createdAt: toPkt(n.createdAt),
        readAt: toPkt(n.readAt),
      })),
    });
  }));

  app.post('/api/me/notices/read-all', participant, wrap(async (req, res) => {
    const now = await clock();
    await Notice.updateMany(
      { recipient: req.user._id, isRead: false },
      { $set: { isRead: true, readAt: now } }
    );
    res.json({ unreadCount: 0 });
  }));

  app.post('/api/me/notices/:id/read', participant, wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) fail(404, 'Notice not found.');
    const notice = await Notice.findOne({ _id: req.params.id, recipient: req.user._id });
    if (!notice) fail(404, 'Notice not found.');
    if (!notice.isRead) {
      notice.isRead = true;
      notice.readAt = await clock();
      await notice.save();
    }
    res.json({
      id: sid(notice),
      isRead: true,
      unreadCount: await Notice.countDocuments({ recipient: req.user._id, isRead: false }),
    });
  }));

  app.get('/api/organizer/events/:code/entries', organizer, wrap(async (req, res) => {
    const now = await clock();
    const ev = await Event.findOne({ code: String(req.params.code) });
    if (!ev || sid(ev.owner) !== sid(req.user)) fail(404, 'Event not found among your events.');
    const entries = await Entry.find({ event: ev._id }).sort({ seq: 1 });
    const views = await entryViews(entries, now);
    const viewById = new Map(views.map((v) => [v.id, v]));
    const confirmed = entries.filter((e) => e.status === 'confirmed');
    const waiting = entries.filter((e) => e.status === 'waiting').sort(waitingOrder);
    const counts = await confirmedCounts(waiting.flatMap((e) => e.rosterIds));
    const waitingViews = waiting.map((entry, index) => {
      const blockedBy = blockingFromCounts(entry, counts);
      return {
        ...viewById.get(sid(entry)),
        queuePosition: index + 1,
        eligible: blockedBy.length === 0,
        blockedBy,
      };
    });
    res.json({
      eventCode: ev.code,
      eventTitle: ev.title,
      format: ev.format,
      state: eventState(ev, now),
      capacity: ev.capacity,
      occupancy: confirmed.length,
      vacancies: Math.max(0, ev.capacity - confirmed.length),
      queueSize: waiting.length,
      confirmedEntries: confirmed.map((e) => viewById.get(sid(e))),
      waitingEntries: waitingViews,
      orderedClaims: waitingViews,
      otherEntries: entries
        .filter((e) => !['confirmed', 'waiting'].includes(e.status))
        .sort((a, b) => b.seq - a.seq)
        .map((e) => viewById.get(sid(e))),
    });
  }));

  app.post('/api/organizer/events/:code/entries/:entryId/withdraw', organizer, wrap(async (req, res) => {
    const result = await withTask2Lock(async () => {
      const now = await clock();
      const ev = await Event.findOne({ code: String(req.params.code) });
      if (!ev || sid(ev.owner) !== sid(req.user)) fail(404, 'Event not found among your events.');
      const entry = await entryById(req.params.entryId);
      if (sid(entry.event) !== sid(ev)) fail(404, 'Entry not found for this event.');
      if (entry.status === 'withdrawn') {
        return { status: 200, body: (await entryViews([entry], now))[0] };
      }
      const reason = nonBlank(req.body?.reason) ? req.body.reason.trim() : null;
      if (!reason) fail(400, 'A reason is required when the event owner withdraws an entry.');
      if (reason.length > 500) fail(400, 'Reason must be 500 characters or fewer.');
      const updated = await withdraw(entry, req.user, reason, now);
      return { status: 200, body: (await entryViews([updated], now))[0] };
    });
    res.status(result.status).json(result.body);
  }));
}
