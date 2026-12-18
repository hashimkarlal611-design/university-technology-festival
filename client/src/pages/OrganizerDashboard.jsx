import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmt } from '../api.js';
import { CountTiles, EventList } from '../components.jsx';

export default function OrganizerDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/organizer/events').then(setData).catch((e) => setError(e.message)); }, []);
  return (
    <section>
      <h1>Organizer Dashboard</h1>
      {error && <p className="error">{error}</p>}
      {data && (
        <>
          <p className="muted">Festival time: {data.festival.configured ? fmt(data.festival.clock) : '—'}</p>
          <div className="card">
            <h2>My events by state <span className="muted">({data.total} total)</span></h2>
            <CountTiles counts={data.counts} order={['Draft', 'Upcoming', 'Open', 'Closed']} />
            <Link className="btn" to="/organizer/events">Manage Events</Link>
          </div>
          <div className="card">
            <h2>My events</h2>
            <EventList items={data.items} empty="You have not created any events yet." />
            {data.items.map((e) => (
              <p key={e.code}>
                <Link to={`/organizer/events/${e.code}/entries`}>View entries, queue and blocking members for {e.code}</Link>
                <span className="muted"> · {e.occupancy ?? 0}/{e.capacity} occupied · {e.vacancies ?? e.capacity} vacancies · queue {e.queueSize ?? 0}</span>
              </p>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
