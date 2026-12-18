import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmt } from '../api.js';
import { useAuth } from '../App.jsx';
import { EntryBadge, Notice, Roster } from '../components.jsx';

export default function MyEntries() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const [reasons, setReasons] = useState({});

  const load = useCallback(() => api('/me/entries').then(setData), []);
  useEffect(() => { load().catch((e) => setMsg({ error: e.message })); }, [load]);

  const withdraw = async (entry) => {
    setBusy(true);
    setMsg({});
    try {
      await api(`/me/entries/${entry.id}/withdraw`, { method: 'POST', body: { reason: reasons[entry.id] || '' } });
      setMsg({ success: `Entry #${entry.entryId} withdrawn.` });
      await load();
    } catch (e) {
      setMsg({ error: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h1>My Entries</h1>
      <Notice {...msg} />
      {data && (
        <div className="card">
          <h2>Confirmed-entry allowance</h2>
          <p>
            <strong>{data.confirmedCount} / {data.limit}</strong> confirmed entries used ·{' '}
            <strong>{data.remainingAllowance}</strong> remaining.
            Waiting-list entries do not use allowance.
          </p>
        </div>
      )}
      {!data && <p className="muted">Loading entries…</p>}
      {data?.items.length === 0 && <p className="empty">You have no entries yet. Browse <Link to="/events">open events</Link>.</p>}
      {data?.items.map((entry) => {
        const canWithdraw = ['confirmed', 'waiting'].includes(entry.status)
          && entry.eventState === 'Open'
          && (entry.entrant?.id === user.id || entry.captain?.id === user.id);
        return (
          <div className="card" key={entry.id}>
            <h2>Entry #{entry.entryId} — {entry.eventCode}{entry.teamName ? ` · ${entry.teamName}` : ''}</h2>
            <p><EntryBadge status={entry.status} /> <span className="muted">{entry.eventTitle} · {entry.format} · division {entry.division}</span></p>
            <dl className="details">
              <div><dt>Event code</dt><dd><Link to={`/events/${entry.eventCode}`}>{entry.eventCode}</Link></dd></div>
              <div><dt>Captain / entrant</dt><dd>{(entry.captain || entry.entrant)?.name} ({(entry.captain || entry.entrant)?.email})</dd></div>
              <div><dt>Submitted</dt><dd>{fmt(entry.submittedAt)}</dd></div>
              <div><dt>Confirmed</dt><dd>{entry.confirmedAt ? fmt(entry.confirmedAt) : '—'}</dd></div>
              <div><dt>Current status</dt><dd>{entry.status}</dd></div>
              {entry.withdrawnAt && <div><dt>Withdrawn</dt><dd>{fmt(entry.withdrawnAt)}{entry.withdrawalReason ? ` — ${entry.withdrawalReason}` : ''}</dd></div>}
              {entry.expiredAt && <div><dt>Expired</dt><dd>{fmt(entry.expiredAt)}</dd></div>}
              {entry.declinedReason && <div><dt>Decline reason</dt><dd>{entry.declinedReason}</dd></div>}
            </dl>
            <h3>Original roster</h3>
            <Roster members={entry.roster} />
            {canWithdraw && (
              <form className="inline" onSubmit={(e) => { e.preventDefault(); withdraw(entry); }}>
                <input placeholder="Withdrawal reason (optional)" value={reasons[entry.id] || ''}
                  onChange={(e) => setReasons({ ...reasons, [entry.id]: e.target.value })} />
                <button type="submit" className="secondary" disabled={busy}>Withdraw entry</button>
              </form>
            )}
          </div>
        );
      })}
    </section>
  );
}
