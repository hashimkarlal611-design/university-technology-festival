import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fmt, pkr } from '../api.js';
import { Notice, StateBadge } from '../components.jsx';

const EMPTY = { code: '', title: '', description: '', format: 'Workshop', capacity: '', fee: '', opensAt: '', closesAt: '' };

function EventForm({ editing, onDone, onCancel }) {
  const [form, setForm] = useState(editing ? { ...editing } : EMPTY);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setForm(editing ? { ...editing } : EMPTY); setMsg({}); }, [editing?.code]);

  const opened = editing && editing.published && editing.state !== 'Upcoming';
  const lockSchedule = opened;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg({});
    const body = {
      title: form.title, description: form.description, format: form.format,
      capacity: form.capacity === '' ? '' : Number(form.capacity), fee: form.fee === '' ? '' : Number(form.fee),
      opensAt: form.opensAt, closesAt: form.closesAt,
    };
    try {
      if (editing) {
        const saved = await api(`/organizer/events/${editing.code}`, { method: 'PUT', body });
        setMsg({ success: `Event ${saved.code} saved.` });
        onDone(saved, false);
      } else {
        const saved = await api('/organizer/events', { method: 'POST', body: { ...body, code: form.code } });
        setForm(EMPTY);
        setMsg({ success: `Draft event ${saved.code} created.` });
        onDone(saved, true);
      }
    } catch (err) { setMsg({ error: err.message }); } finally { setBusy(false); }
  };

  return (
    <form className="card form grid2" onSubmit={submit}>
      <h2 className="span2">{editing ? `Edit event ${editing.code}` : 'Create Event'}</h2>
      {opened && <p className="muted span2">This published event has opened: only Title and Description can be edited.</p>}
      <label>Code
        <input required value={form.code} disabled={!!editing} pattern="[A-Z0-9]+" title="Uppercase English letters and digits only"
          onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
      </label>
      <label>Title<input required value={form.title} onChange={set('title')} /></label>
      <label className="span2">Description<textarea required rows={3} value={form.description} onChange={set('description')} /></label>
      <label>Format
        <select value={form.format} onChange={set('format')} disabled={opened}>
          <option>Workshop</option><option>Competition</option>
        </select>
      </label>
      <label>Capacity<input type="number" min={1} max={26} step={1} required value={form.capacity} onChange={set('capacity')} disabled={opened} /></label>
      <label>Entry fee (PKR)<input type="number" min={0} max={5500} step={1} required value={form.fee} onChange={set('fee')} disabled={opened} /></label>
      <span />
      <label>Opening time (PKT)<input type="datetime-local" step={60} required value={form.opensAt} onChange={set('opensAt')} disabled={lockSchedule} /></label>
      <label>Closing time (PKT)<input type="datetime-local" step={60} required value={form.closesAt} onChange={set('closesAt')} disabled={lockSchedule} /></label>
      <div className="span2"><Notice {...msg} /></div>
      <div className="span2 actions">
        <button type="submit" disabled={busy}>{editing ? 'Save' : 'Create Event'}</button>
        {editing && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export default function ManageEvents() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const editCode = params.get('edit') || '';
  const [search, setSearch] = useState(q);
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState({});
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => api(`/organizer/events?q=${encodeURIComponent(q)}`).then(setData).catch((e) => setMsg({ error: e.message })), [q]);
  useEffect(() => { load(); }, [load]);

  // load the event being edited (kept in URL so refresh keeps the view)
  useEffect(() => {
    if (!editCode) { setEditing(null); return; }
    api(`/events/${encodeURIComponent(editCode)}`).then(setEditing).catch((e) => { setMsg({ error: e.message }); setEditing(null); });
  }, [editCode]);

  const setParam = (k, v) => { const n = new URLSearchParams(params); v ? n.set(k, v) : n.delete(k); setParams(n); };

  const act = async (code, action) => {
    setMsg({});
    try {
      await api(`/organizer/events/${code}/${action}`, { method: 'POST' });
      setMsg({ success: `Event ${code} ${action === 'publish' ? 'published' : 'unpublished'}.` });
      load();
      if (editCode === code) api(`/events/${code}`).then(setEditing);
    } catch (err) { setMsg({ error: err.message }); }
  };

  return (
    <section>
      <h1>Manage Events</h1>
      <EventForm editing={editing} onCancel={() => setParam('edit', '')}
        onDone={(saved) => { load(); if (editing) setEditing(saved); }} />
      <div className="card">
        <h2>My events</h2>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); setParam('q', search.trim()); }}>
          <input type="search" placeholder="Search by title or code" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="submit">Search</button>
          {q && <button type="button" className="secondary" onClick={() => { setSearch(''); setParam('q', ''); }}>Clear</button>}
        </form>
        <Notice {...msg} />
        {data && data.items.length === 0 && <p className="empty">No events found.</p>}
        {data && data.items.length > 0 && (
          <div className="table-wrap">
            <table className="events">
              <thead><tr><th>Code</th><th>Title</th><th>Format</th><th>Entry fee</th><th>Opening time</th><th>Closing time</th><th>State</th><th>Actions</th></tr></thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.code}>
                    <td data-label="Code"><Link to={`/events/${e.code}`}>{e.code}</Link></td>
                    <td data-label="Title">{e.title}</td>
                    <td data-label="Format">{e.format}</td>
                    <td data-label="Entry fee">{pkr(e.fee)}</td>
                    <td data-label="Opening time">{fmt(e.opensAt)}</td>
                    <td data-label="Closing time">{fmt(e.closesAt)}</td>
                    <td data-label="State"><StateBadge state={e.state} /></td>
                    <td data-label="Actions" className="row-actions">
                      <button className="small secondary" onClick={() => { setParam('edit', e.code); window.scrollTo(0, 0); }}>Edit</button>
                      <Link className="btn small secondary" to={`/organizer/events/${e.code}/entries`}>Entries</Link>
                      {e.published
                        ? <button className="small" onClick={() => act(e.code, 'unpublish')}>Unpublish</button>
                        : <button className="small" onClick={() => act(e.code, 'publish')}>Publish</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
