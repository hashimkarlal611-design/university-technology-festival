import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmt } from '../api.js';
import { useAuth } from '../App.jsx';
import { EventList } from '../components.jsx';

export default function ParticipantDashboard() {
  const { user, festival } = useAuth();
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/events?state=Open&all=1').then(setOpen).catch((e) => setError(e.message)); }, []);
  return (
    <section>
      <h1>Participant Dashboard</h1>
      <p className="muted">Festival time: {festival?.configured ? fmt(festival.clock) : '—'}</p>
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
      <div className="card">
        <h2>Open events {open && <span className="muted">({open.total})</span>}</h2>
        {error && <p className="error">{error}</p>}
        {open && <EventList items={open.items} empty="No events are open for registration right now." />}
      </div>
    </section>
  );
}
