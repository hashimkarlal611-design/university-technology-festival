import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fmt, pkr } from '../api.js';
import { useAuth } from '../App.jsx';
import { EntryBadge, Notice, StateBadge, statusLabel } from '../components.jsx';

const newKey = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export default function EventDetails() {
  const { code } = useParams();
  const { user } = useAuth();
  const [ev, setEv] = useState(null);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const entryKey = useRef('');
  const load = useCallback(() => api(`/events/${encodeURIComponent(code)}`).then(setEv), [code]);
  useEffect(() => { setEv(null); load().catch((e) => setMsg({ error: e.message })); }, [load]);

  const act = async (fn, success) => {
    setBusy(true); setMsg({});
    try {
      const result = await fn();
      setMsg({ success: typeof success === 'function' ? success(result) : success });
      await load();
    } catch (e) {
      setMsg({ error: e.message });
      await load().catch(() => {});
    } finally { setBusy(false); }
  };

  const requestPlace = () => {
    entryKey.current ||= newKey();
    return act(
    () => api(`/events/${encodeURIComponent(code)}/entries`, {
      method: 'POST',
      body: ev.format === 'Competition'
        ? { teamId: ev.myTeam.id, idempotencyKey: entryKey.current }
        : { idempotencyKey: entryKey.current },
    }),
    (entry) => `Entry #${entry.entryId}: ${statusLabel(entry.status)}.${entry.declinedReason ? ` ${entry.declinedReason}` : ''} Remaining allowance: ${entry.remainingAllowance}.`
    ).finally(() => { entryKey.current = ''; });
  };

  const withdraw = () => act(
    async () => {
      const history = await api('/me/entries');
      const entry = history.items.find((item) => item.entryId === ev.myEntryId);
      if (!entry) throw new Error('Active entry not found. Refresh and try again.');
      return api(`/me/entries/${entry.id}/withdraw`, { method: 'POST', body: {} });
    },
    (entry) => `Entry #${entry.entryId} withdrawn.`
  );

  const isParticipant = user?.role === 'participant';
  const active = ['confirmed', 'waiting'].includes(ev?.myStatus);
  const canWithdraw = active && ev?.state === 'Open' && (ev.format === 'Workshop' || ev.myTeam?.isCaptain);

  return (
    <section>
      <h1>Event Details</h1>
      <Notice {...msg} />
      {ev && (
        <div className="card">
          <h2>{ev.code} — {ev.title}</h2>
          <p>
            <StateBadge state={ev.state} />{' '}
            {ev.myStatus && <EntryBadge status={ev.myStatus} />}{' '}
            <span className="muted">Registration is {ev.state === 'Draft' ? 'not published' : ev.state.toLowerCase()}</span>
          </p>
          <dl className="details">
            <div><dt>Code</dt><dd>{ev.code}</dd></div>
            <div><dt>Title</dt><dd>{ev.title}</dd></div>
            <div><dt>Description</dt><dd>{ev.description}</dd></div>
            <div><dt>Format</dt><dd>{ev.format}</dd></div>
            <div><dt>Capacity</dt><dd>{ev.capacity} {ev.format === 'Workshop' ? 'attendees' : 'teams'}</dd></div>
            <div><dt>Occupancy</dt><dd>{ev.occupancy ?? '—'}</dd></div>
            <div><dt>Vacancies</dt><dd>{ev.vacancies ?? '—'}</dd></div>
            <div><dt>Queue size</dt><dd>{ev.queueSize ?? '—'}</dd></div>
            <div><dt>My status</dt><dd>{ev.myStatus ? statusLabel(ev.myStatus) : 'No entry'}</dd></div>
            <div><dt>Entry fee</dt><dd>{pkr(ev.fee)}</dd></div>
            <div><dt>Opening time</dt><dd>{fmt(ev.opensAt)}</dd></div>
            <div><dt>Closing time</dt><dd>{fmt(ev.closesAt)}</dd></div>
            <div><dt>Organizer</dt><dd>{ev.organizer?.name}</dd></div>
            <div><dt>Registration state</dt><dd>{ev.state}</dd></div>
            {ev.myTeam && <div><dt>My team</dt><dd>{ev.myTeam.name} ({ev.myTeam.memberCount} members{ev.myTeam.isCaptain ? ', you are captain' : ''})</dd></div>}
          </dl>

          {ev.state === 'Open' && !user && (
            <p><Link className="btn" to={`/signin?next=${encodeURIComponent(`/events/${ev.code}`)}`}>Sign in to request a place</Link></p>
          )}
          {ev.state === 'Open' && isParticipant && ev.format === 'Workshop' && !active && (
            <div className="actions">
              <button disabled={busy} onClick={requestPlace}>{ev.vacancies > 0 ? 'Request a place' : 'Join waiting list'}</button>
            </div>
          )}
          {ev.state === 'Open' && isParticipant && ev.format === 'Competition' && !ev.myTeam && (
            <div className="actions">
              <Link className="btn" to={`/participant/teams?event=${encodeURIComponent(ev.code)}`}>Form a team</Link>
              <Link className="btn secondary" to="/participant/invitations">Check invitations</Link>
            </div>
          )}
          {ev.state === 'Open' && isParticipant && ev.format === 'Competition' && ev.myTeam && !active && (
            <div className="actions">
              {ev.myTeam.isCaptain
                ? <button disabled={busy || ev.myTeam.memberCount < 3} onClick={requestPlace}>{ev.vacancies > 0 ? 'Enter team' : 'Enter team on waiting list'} ({ev.myTeam.memberCount} members)</button>
                : <p className="muted">Only your team captain can enter the team.</p>}
              <Link className="btn secondary" to="/participant/teams">Manage team and invitations</Link>
            </div>
          )}
          {ev.format === 'Competition' && ev.myTeam?.isCaptain && ev.myTeam.memberCount < 3 && !active && (
            <p className="muted">Your team needs 3 to 5 accepted members before it can enter.</p>
          )}
          {canWithdraw && (
            <div className="actions">
              <button className="secondary" disabled={busy} onClick={withdraw}>Withdraw entry</button>
            </div>
          )}
          <p><Link to="/events">Back to Events</Link></p>
        </div>
      )}
    </section>
  );
}
