import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fmt } from '../api.js';
import { EntryBadge, Notice, Roster, StateBadge } from '../components.jsx';

function EntryCard({ entry, onWithdraw, busy }) {
  const [reason, setReason] = useState('');
  const active = ['confirmed', 'waiting'].includes(entry.status);
  return (
    <div className="list-item">
      <p>
        <strong>Entry #{entry.entryId}</strong>
        {entry.teamName ? ` · ${entry.teamName}` : ''}{' '}
        <EntryBadge status={entry.status} />{' '}
        <span className="muted">division {entry.division} · submitted {fmt(entry.submittedAt)}
          {entry.confirmedAt ? ` · confirmed ${fmt(entry.confirmedAt)}` : ''}</span>
      </p>
      <p className="muted">Captain / entrant: {(entry.captain || entry.entrant)?.name} ({(entry.captain || entry.entrant)?.email})</p>
      <Roster members={entry.roster} />
      {entry.blockedBy?.length > 0 && (
        <p className="error">
          Blocked by: {entry.blockedBy.map((b) => `${b.name} (${b.email}, ${b.confirmedCount}/${b.limit} confirmed)`).join('; ')}
        </p>
      )}
      {entry.withdrawalReason && <p className="muted">Withdrawal reason: {entry.withdrawalReason}</p>}
      {entry.declinedReason && <p className="muted">Decline reason: {entry.declinedReason}</p>}
      {active && onWithdraw && (
        <form className="inline" onSubmit={(e) => { e.preventDefault(); onWithdraw(entry, reason); }}>
          <input required placeholder="Reason for withdrawal (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="submit" className="secondary" disabled={busy}>Withdraw entry</button>
        </form>
      )}
    </div>
  );
}

export default function OrganizerEntries() {
  const { code } = useParams();
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => api(`/organizer/events/${encodeURIComponent(code)}/entries`).then(setData),
    [code]
  );
  useEffect(() => { load().catch((e) => setMsg({ error: e.message })); }, [load]);

  const withdraw = async (entry, reason) => {
    setBusy(true);
    setMsg({});
    try {
      await api(`/organizer/events/${encodeURIComponent(code)}/entries/${entry.id}/withdraw`, {
        method: 'POST',
        body: { reason },
      });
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
      <h1>Entries — {code}</h1>
      <Notice {...msg} />
      {!data && <p className="muted">Loading entries…</p>}
      {data && (
        <>
          <div className="card">
            <h2>{data.eventCode} — {data.eventTitle}</h2>
            <p><StateBadge state={data.state} /> <span className="muted">{data.format}</span></p>
            <dl className="details">
              <div><dt>Capacity</dt><dd>{data.capacity}</dd></div>
              <div><dt>Occupancy</dt><dd>{data.occupancy}</dd></div>
              <div><dt>Vacancies</dt><dd>{data.vacancies}</dd></div>
              <div><dt>Queue size</dt><dd>{data.queueSize}</dd></div>
            </dl>
            <Link to="/organizer/events">Back to Manage Events</Link>
          </div>

          <div className="card">
            <h2>Confirmed entries ({data.confirmedEntries.length})</h2>
            {data.confirmedEntries.length === 0 && <p className="empty">No confirmed entries.</p>}
            {data.confirmedEntries.map((entry) => (
              <EntryCard key={entry.id} entry={entry} busy={busy}
                onWithdraw={data.state === 'Open' ? withdraw : null} />
            ))}
          </div>

          <div className="card">
            <h2>Waiting list in priority order ({data.waitingEntries.length})</h2>
            <p className="muted">Division B first, then C, then A. Earlier requests first within a division.</p>
            {data.waitingEntries.length === 0 && <p className="empty">The waiting list is empty.</p>}
            {data.waitingEntries.map((entry) => (
              <div key={entry.id}>
                <p className="muted">Queue position {entry.queuePosition} · {entry.eligible ? 'eligible' : 'blocked'}</p>
                <EntryCard entry={entry} busy={busy}
                  onWithdraw={data.state === 'Open' ? withdraw : null} />
              </div>
            ))}
          </div>

          <div className="card">
            <h2>Other entries ({data.otherEntries.length})</h2>
            {data.otherEntries.length === 0 && <p className="empty">No declined, withdrawn or expired entries.</p>}
            {data.otherEntries.map((entry) => (
              <EntryCard key={entry.id} entry={entry} busy={busy} onWithdraw={null} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
