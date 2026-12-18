import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { EntryBadge, Notice, Roster, StateBadge, statusLabel } from '../components.jsx';

const newKey = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export default function Teams() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [teams, setTeams] = useState(null);
  const [competitions, setCompetitions] = useState([]);
  const [form, setForm] = useState({ code: params.get('event') || '', name: '' });
  const [inviteEmail, setInviteEmail] = useState({});
  const [transferTo, setTransferTo] = useState({});
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const entryKeys = useRef({});

  const load = useCallback(async () => {
    const [mine, open] = await Promise.all([
      api('/me/teams'),
      api('/events?state=Open&format=Competition&all=1'),
    ]);
    setTeams(mine.items);
    setCompetitions(open.items);
  }, []);

  useEffect(() => { load().catch((e) => setMsg({ error: e.message })); }, [load]);

  const act = async (fn, success) => {
    setBusy(true);
    setMsg({});
    try {
      const result = await fn();
      setMsg({ success: typeof success === 'function' ? success(result) : success });
      await load();
      return result;
    } catch (e) {
      setMsg({ error: e.message });
      await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const create = (e) => {
    e.preventDefault();
    act(
      () => api(`/events/${encodeURIComponent(form.code)}/teams`, { method: 'POST', body: { name: form.name } }),
      (team) => `Team ${team.name} created for ${team.eventCode}. You are the captain.`
    ).then(() => setForm({ code: '', name: '' }));
  };

  const enter = (team) => {
    entryKeys.current[team.id] ||= newKey();
    return act(
    () => api(`/events/${encodeURIComponent(team.eventCode)}/entries`, {
      method: 'POST',
      body: { teamId: team.id, idempotencyKey: entryKeys.current[team.id] },
    }),
    (entry) => `Entry #${entry.entryId} for ${entry.eventCode}: ${statusLabel(entry.status)}.${entry.declinedReason ? ` ${entry.declinedReason}` : ''}`
    ).finally(() => { delete entryKeys.current[team.id]; });
  };

  const withdraw = (team) => act(
    async () => {
      const history = await api('/me/entries');
      const entry = history.items.find((item) => item.entryId === team.activeEntryId);
      if (!entry) throw new Error('Active entry not found. Refresh and try again.');
      return api(`/me/entries/${entry.id}/withdraw`, { method: 'POST', body: {} });
    },
    (entry) => `Entry #${entry.entryId} withdrawn.`
  );

  const available = competitions.filter((c) => !teams?.some((t) => t.eventCode === c.code));

  return (
    <section>
      <h1>My Teams</h1>
      <Notice {...msg} />

      <form className="card form" onSubmit={create}>
        <h2>Form a team</h2>
        <label>Open competition
          <select required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })}>
            <option value="">Select a competition</option>
            {available.map((c) => (
              <option key={c.code} value={c.code}>{c.code} — {c.title} ({c.vacancies} vacancies, queue {c.queueSize})</option>
            ))}
          </select>
        </label>
        <label>Team name
          <input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <p className="muted">You become captain and count toward the maximum of 5 members. A team needs 3 to 5 accepted members to enter.</p>
        <button type="submit" disabled={busy || available.length === 0}>Create team</button>
        {available.length === 0 && <p className="muted">No open competition is available for a new team.</p>}
      </form>

      {!teams && <p className="muted">Loading teams…</p>}
      {teams?.length === 0 && <p className="empty">You do not belong to any team yet.</p>}

      {teams?.map((team) => {
        const isCaptain = team.captain.id === user.id;
        const open = team.eventState === 'Open';
        const active = ['confirmed', 'waiting'].includes(team.registrationStatus);
        return (
          <div className="card" key={team.id}>
            <h2>{team.eventCode} — {team.name}</h2>
            <p>
              <StateBadge state={team.eventState} />{' '}
              <EntryBadge status={team.registrationStatus} />{' '}
              <span className="muted">{team.eventTitle}{team.activeEntryId ? ` · Entry #${team.activeEntryId}` : ''}{team.locked ? ' · roster locked' : ''}</span>
            </p>
            <dl className="details">
              <div><dt>Competition code</dt><dd>{team.eventCode}</dd></div>
              <div><dt>Captain</dt><dd>{team.captain.name} ({team.captain.email})</dd></div>
              <div><dt>Members</dt><dd>{team.memberCount} / 5</dd></div>
              <div><dt>Registration status</dt><dd>{statusLabel(team.registrationStatus)}</dd></div>
            </dl>

            <h3>Accepted roster</h3>
            <Roster members={team.members} />

            <h3>Outstanding invitations</h3>
            {team.outstandingInvitations.length === 0
              ? <p className="muted">None.</p>
              : (
                <ul className="plain-list">
                  {team.outstandingInvitations.map((inv) => (
                    <li key={inv.id}>
                      {inv.recipient.name} ({inv.recipient.email}){' '}
                      {isCaptain && open && (
                        <button className="small secondary" disabled={busy}
                          onClick={() => act(() => api(`/me/invitations/${inv.id}/revoke`, { method: 'POST' }), 'Invitation revoked.')}>
                          Revoke
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

            {isCaptain && open && !team.locked && (
              <form className="inline" onSubmit={(e) => {
                e.preventDefault();
                act(
                  () => api(`/me/teams/${team.id}/invitations`, { method: 'POST', body: { email: inviteEmail[team.id] || '' } }),
                  'Invitation sent.'
                ).then(() => setInviteEmail({ ...inviteEmail, [team.id]: '' }));
              }}>
                <input type="email" required placeholder="Registered participant email"
                  value={inviteEmail[team.id] || ''}
                  onChange={(e) => setInviteEmail({ ...inviteEmail, [team.id]: e.target.value })} />
                <button type="submit" disabled={busy}>Invite by email</button>
              </form>
            )}

            <div className="actions">
              {isCaptain && open && !active && (
                <button disabled={busy || team.memberCount < 3} onClick={() => enter(team)}>
                  Enter team ({team.memberCount} members)
                </button>
              )}
              {isCaptain && open && active && (
                <button className="secondary" disabled={busy} onClick={() => withdraw(team)}>Withdraw entry</button>
              )}
              {!isCaptain && open && !team.locked && (
                <button className="secondary" disabled={busy}
                  onClick={() => act(() => api(`/me/teams/${team.id}/leave`, { method: 'POST' }), `You left team ${team.name}.`)}>
                  Leave team
                </button>
              )}
              <Link className="btn secondary" to={`/events/${team.eventCode}`}>Event details</Link>
            </div>
            {isCaptain && open && !active && team.memberCount < 3 && (
              <p className="muted">Invite and get acceptances from at least {3 - team.memberCount} more member(s) before entering.</p>
            )}

            {isCaptain && open && !team.locked && team.members.length > 1 && (
              <form className="inline" onSubmit={(e) => {
                e.preventDefault();
                act(
                  () => api(`/me/teams/${team.id}/transfer`, { method: 'POST', body: { memberId: transferTo[team.id] || '' } }),
                  'Captaincy transferred.'
                );
              }}>
                <select required value={transferTo[team.id] || ''} onChange={(e) => setTransferTo({ ...transferTo, [team.id]: e.target.value })}>
                  <option value="">Transfer captaincy to…</option>
                  {team.members.filter((m) => m.id !== user.id).map((m) => (
                    <option key={m.id} value={m.id}>{m.name} ({m.email})</option>
                  ))}
                </select>
                <button type="submit" className="secondary" disabled={busy}>Transfer</button>
              </form>
            )}
            {isCaptain && open && !team.locked && (
              <p className="muted">As captain, transfer leadership to another accepted member before you can leave.</p>
            )}
          </div>
        );
      })}
    </section>
  );
}
