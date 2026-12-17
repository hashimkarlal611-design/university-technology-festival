import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Notice } from '../components.jsx';

export default function MyProfile() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({ name: user.name, university: user.university || '' });
  const [msg, setMsg] = useState({});
  const isParticipant = user.role === 'participant';

  const save = async (e) => {
    e.preventDefault();
    setMsg({});
    try {
      const u = await api('/me', { method: 'PATCH', body: form });
      setUser(u);
      setMsg({ success: 'Profile saved.' });
    } catch (err) { setMsg({ error: err.message }); }
  };

  return (
    <section className="narrow">
      <h1>My Profile</h1>
      <div className="card">
        <h2>Account identity</h2>
        <dl className="details">
          <div><dt>Name</dt><dd>{user.name}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
          <div><dt>Role</dt><dd className="cap">{user.role}</dd></div>
          {isParticipant && <div><dt>University</dt><dd>{user.university}</dd></div>}
          {isParticipant && <div><dt>Academic division</dt><dd>{user.division}</dd></div>}
        </dl>
      </div>
      {isParticipant && (
        <form className="card form" onSubmit={save}>
          <h2>Edit details</h2>
          <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>University<input required value={form.university} onChange={(e) => setForm({ ...form, university: e.target.value })} /></label>
          <p className="muted">Email and academic division cannot be changed.</p>
          <Notice {...msg} />
          <button type="submit">Save</button>
        </form>
      )}
    </section>
  );
}
