import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmt, fmtDate } from '../api.js';
import { useAuth } from '../App.jsx';
import { StateBadge } from '../components.jsx';

export default function Home() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/home').then(setData).catch((e) => setError(e.message)); }, []);
  const f = data?.festival;
  return (
    <section>
      <h1>Home</h1>
      {error && <p className="error">{error}</p>}
      {data && (
        <div className="card hero">
          <h2>{f.configured ? f.title : 'Festival not configured yet'}</h2>
          {f.configured && <p className="dates">{f.dates.map(fmtDate).join(' · ')}</p>}
          <dl className="facts">
            <div><dt>Profile ID</dt><dd>{f.profileId}</dd></div>
            <div><dt>Current festival time</dt><dd>{f.configured ? fmt(f.clock) : '—'}</dd></div>
            <div><dt>Published events</dt><dd>{data.publishedCount}</dd></div>
          </dl>
          <div className="actions">
            <Link className="btn" to="/events">Browse Events</Link>
            <Link className="btn secondary" to="/register">Register</Link>
            <Link className="btn secondary" to="/signin">Sign In</Link>
          </div>
        </div>
      )}
      {data && (
        <div className="card">
          <h2>Next registration deadlines</h2>
          {data.nextDeadlines.length === 0 ? (
            <p className="empty">No upcoming registration deadlines.</p>
          ) : (
            <ul className="deadlines">
              {data.nextDeadlines.map((e) => (
                <li key={e.code}>
                  <Link to={`/events/${e.code}`}><strong>{e.code}</strong> — {e.title}</Link>
                  <span>{e.vacancies ?? '—'} vacancies · queue {e.queueSize ?? '—'} · closes {fmt(e.closesAt)} <StateBadge state={e.state} /></span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
