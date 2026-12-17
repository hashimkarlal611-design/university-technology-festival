import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fmt, pkr } from '../api.js';
import { StateBadge } from '../components.jsx';

export default function EventDetails() {
  const { code } = useParams();
  const [ev, setEv] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setEv(null); api(`/events/${encodeURIComponent(code)}`).then(setEv).catch((e) => setError(e.message)); }, [code]);
  return (
    <section>
      <h1>Event Details</h1>
      {error && <div className="card"><p className="error">{error}</p><Link to="/events">Back to Events</Link></div>}
      {ev && (
        <div className="card">
          <h2>{ev.code} — {ev.title}</h2>
          <p><StateBadge state={ev.state} /> <span className="muted">Registration is {ev.state === 'Draft' ? 'not published' : ev.state.toLowerCase()}</span></p>
          <dl className="details">
            <div><dt>Code</dt><dd>{ev.code}</dd></div>
            <div><dt>Title</dt><dd>{ev.title}</dd></div>
            <div><dt>Description</dt><dd>{ev.description}</dd></div>
            <div><dt>Format</dt><dd>{ev.format}</dd></div>
            <div><dt>Capacity</dt><dd>{ev.capacity} {ev.format === 'Workshop' ? 'attendees' : 'teams'}</dd></div>
            <div><dt>Entry fee</dt><dd>{pkr(ev.fee)}</dd></div>
            <div><dt>Opening time</dt><dd>{fmt(ev.opensAt)}</dd></div>
            <div><dt>Closing time</dt><dd>{fmt(ev.closesAt)}</dd></div>
            <div><dt>Organizer</dt><dd>{ev.organizer?.name}</dd></div>
            <div><dt>Registration state</dt><dd>{ev.state}</dd></div>
          </dl>
          <Link to="/events">Back to Events</Link>
        </div>
      )}
    </section>
  );
}
