import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { Notice } from '../components.jsx';

const EMPTY = { name: '', email: '', password: '', role: 'organizer' };

export default function Users() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const role = params.get('role') || '';
  const [search, setSearch] = useState(q);
  const [users, setUsers] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [msg, setMsg] = useState({});
  const [listErr, setListErr] = useState('');

  const load = useCallback(() => {
    const qs = new URLSearchParams({ q, role });
    api(`/admin/users?${qs}`).then(setUsers).catch((e) => setListErr(e.message));
  }, [q, role]);
  useEffect(() => { load(); }, [load]);

  const setParam = (k, v) => { const n = new URLSearchParams(params); v ? n.set(k, v) : n.delete(k); setParams(n); };

  const create = async (e) => {
    e.preventDefault(); setMsg({});
    try {
      const u = await api('/admin/users', { method: 'POST', body: form });
      setMsg({ success: `${u.role === 'judge' ? 'Judge' : 'Organizer'} account created for ${u.email}.` });
      setForm(EMPTY); load();
    } catch (err) { setMsg({ error: err.message }); }
  };

  return (
    <section>
      <h1>Users</h1>
      <form className="card form grid2" onSubmit={create}>
        <h2 className="span2">Create organizer or judge</h2>
        <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Password<input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
        <label>Role
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="organizer">Organizer</option><option value="judge">Judge</option>
          </select>
        </label>
        <div className="span2"><Notice {...msg} /></div>
        <div className="span2"><button type="submit">Create User</button></div>
      </form>
      <div className="card">
        <h2>All accounts</h2>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); setParam('q', search.trim()); }}>
          <input type="search" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select value={role} onChange={(e) => setParam('role', e.target.value)} aria-label="Filter by role">
            <option value="">All roles</option><option value="admin">Admin</option><option value="organizer">Organizer</option>
            <option value="judge">Judge</option><option value="participant">Participant</option>
          </select>
          <button type="submit">Search</button>
        </form>
        {listErr && <p className="error">{listErr}</p>}
        {users && <p className="count"><strong>{users.length}</strong> {users.length === 1 ? 'account' : 'accounts'}</p>}
        {users && users.length === 0 && <p className="empty">No accounts match.</p>}
        {users && users.length > 0 && (
          <div className="table-wrap">
            <table className="events">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>University</th><th>Division</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td data-label="Name">{u.name}</td><td data-label="Email">{u.email}</td>
                    <td data-label="Role" className="cap">{u.role}</td>
                    <td data-label="University">{u.university || '—'}</td><td data-label="Division">{u.division || '—'}</td>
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
