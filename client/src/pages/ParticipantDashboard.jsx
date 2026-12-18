import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmt } from '../api.js';
import { useAuth } from '../App.jsx';
import { EntryBadge, EventList } from '../components.jsx';

export default function ParticipantDashboard() {
  const { user, festival } = useAuth();
  const [open, setOpen] = useState(null);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/events?state=Open&all=1').then(setOpen).catch((e) => setError(e.message));
    api('/me/summary').then(setSummary).catch((e) => setError(e.message));
  }, []);

  return (
    <section>
      <h1>Participant Dashboard</h1>
      <p className="muted">Festival time: {festival?.configured ? fmt(festival.clock) : '—'}</p>
      {error && <p className="error">{error}</p>}

      <div className="card">
        <h2>Personal details</h2>
        <dl className="details">
          <div><dt>Name</dt><dd>{user.name}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
          <div><dt>University</dt><dd>{user.university}</dd></div>
          <div><dt>Academic division</dt><dd>{user.division}</dd></div>
        </dl>
        <Link to="/profile">Edit in My Profile</Link>
      </div>

      {summary && (
        <div className="card">
          <h2>My registrations</h2>
          <p>
            <strong>{summary.confirmedCount} / {summary.limit}</strong> confirmed entries used ·{' '}
            <strong>{summary.remainingAllowance}</strong> remaining allowance ·{' '}
            <Link to="/participant/notices">{summary.unreadNotices} unread notice(s)</Link>
          </p>
          {summary.activeEntries.length === 0
            ? <p className="muted">No confirmed or waiting entries yet.</p>
            : (
              <ul className="plain-list">
                {summary.activeEntries.map((entry) => (
                  <li key={entry.id}>
                    <Link to={`/events/${entry.eventCode}`}>{entry.eventCode}</Link>
                    {entry.teamName ? ` · ${entry.teamName}` : ''} · Entry #{entry.entryId}{' '}
                    <EntryBadge status={entry.status} />
                  </li>
                ))}
              </ul>
            )}
          <div className="actions">
            <Link className="btn" to="/participant/entries">My Entries</Link>
            <Link className="btn secondary" to="/participant/teams">My Teams</Link>
            <Link className="btn secondary" to="/participant/invitations">Invitations</Link>
            <Link className="btn secondary" to="/participant/notices">Notices</Link>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Open events {open && <span className="muted">({open.total})</span>}</h2>
        {open && <EventList items={open.items} empty="No events are open for registration right now." />}
      </div>
    </section>
  );
}
