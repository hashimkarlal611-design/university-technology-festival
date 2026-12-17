import { useCallback, useEffect, useState } from 'react';
import { api, fmt, fmtDate } from '../api.js';
import { useAuth } from '../App.jsx';
import { CountTiles, Notice } from '../components.jsx';

export default function AdminDashboard() {
  const { refreshFestival } = useAuth();
  const [stats, setStats] = useState(null);
  const [form, setForm] = useState({ title: '', firstDate: '', clock: '' });
  const [newClock, setNewClock] = useState('');
  const [festMsg, setFestMsg] = useState({});
  const [clockMsg, setClockMsg] = useState({});

  const load = useCallback(() => api('/admin/stats').then((s) => {
    setStats(s);
    if (s.festival.configured) setForm({ title: s.festival.title, firstDate: s.festival.firstDate, clock: s.festival.clock });
  }).catch((e) => setFestMsg({ error: e.message })), []);
  useEffect(() => { load(); }, [load]);

  const f = stats?.festival;

  const saveFestival = async (e) => {
    e.preventDefault(); setFestMsg({});
    try {
      await api('/admin/festival', { method: 'PUT', body: form });
      setFestMsg({ success: 'Festival saved.' });
      load(); refreshFestival();
    } catch (err) { setFestMsg({ error: err.message }); load(); }
  };
  const advance = async (e) => {
    e.preventDefault(); setClockMsg({});
    try {
      await api('/admin/clock', { method: 'POST', body: { clock: newClock } });
      setClockMsg({ success: 'Festival clock advanced.' });
      setNewClock(''); load(); refreshFestival();
    } catch (err) { setClockMsg({ error: err.message }); }
  };

  return (
    <section>
      <h1>Admin Dashboard</h1>
      {f && (
        <p className="muted">Festival time: <strong>{f.configured ? fmt(f.clock) : 'not configured'}</strong>
          {f.configured && <> · Festival days: {f.dates.map(fmtDate).join(', ')}{f.locked && ' · dates locked'}</>}</p>
      )}
      {stats && (
        <div className="two-col">
          <div className="card">
            <h2>Accounts by role <span className="muted">({stats.totalAccounts} total)</span></h2>
            <CountTiles counts={{ Administrators: stats.accounts.admin, Organizers: stats.accounts.organizer, Judges: stats.accounts.judge, Participants: stats.accounts.participant }}
              order={['Administrators', 'Organizers', 'Judges', 'Participants']} />
          </div>
          <div className="card">
            <h2>Events by state</h2>
            <CountTiles counts={stats.events} order={['Draft', 'Upcoming', 'Open', 'Closed']} />
          </div>
        </div>
      )}
      <div className="two-col">
        <form className="card form" onSubmit={saveFestival}>
          <h2>Festival configuration</h2>
          <label>Festival title<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label>First date<input type="date" required value={form.firstDate} disabled={f?.locked}
            onChange={(e) => setForm({ ...form, firstDate: e.target.value })} /></label>
          {f?.locked && <p className="muted">Festival dates are locked after the first publication.</p>}
          {!f?.configured && (
            <label>Initial festival clock (PKT)<input type="datetime-local" step={60} required value={form.clock}
              onChange={(e) => setForm({ ...form, clock: e.target.value })} /></label>
          )}
          <p className="muted">The festival spans three consecutive days starting on the first date.</p>
          <Notice {...festMsg} />
          <button type="submit">Save</button>
        </form>
        <form className="card form" onSubmit={advance}>
          <h2>Festival clock</h2>
          <p>Current: <strong>{f?.configured ? fmt(f.clock) : '—'}</strong></p>
          <label>New date and time (PKT)<input type="datetime-local" step={60} required value={newClock} disabled={!f?.configured}
            min={f?.clock} onChange={(e) => setNewClock(e.target.value)} /></label>
          <Notice {...clockMsg} />
          <button type="submit" disabled={!f?.configured}>Advance Clock</button>
        </form>
      </div>
    </section>
  );
}
