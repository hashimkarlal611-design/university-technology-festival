import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, HOME_FOR_ROLE } from '../App.jsx';
import { Notice } from '../components.jsx';

export default function Register() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', university: '', division: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={HOME_FOR_ROLE[user.role]} replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { token, user: u } = await api('/auth/register', { method: 'POST', body: form });
      signIn(token, u);
      navigate('/participant', { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <section className="narrow">
      <h1>Register</h1>
      <form className="card form" onSubmit={submit}>
        <p className="muted">Public registration creates a participant account.</p>
        <label>Name<input required value={form.name} onChange={set('name')} /></label>
        <label>Email<input type="email" required value={form.email} onChange={set('email')} /></label>
        <label>Password<input type="password" required minLength={6} value={form.password} onChange={set('password')} /></label>
        <label>University<input required value={form.university} onChange={set('university')} /></label>
        <label>Academic division
          <select required value={form.division} onChange={set('division')}>
            <option value="">Select division</option><option>A</option><option>B</option><option>C</option>
          </select>
        </label>
        <Notice error={error} />
        <button type="submit" disabled={busy}>Register</button>
      </form>
    </section>
  );
}
