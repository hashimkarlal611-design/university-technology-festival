import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, HOME_FOR_ROLE } from '../App.jsx';
import { Notice } from '../components.jsx';

export default function SignIn() {
  const { user, signIn } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={HOME_FOR_ROLE[user.role]} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { token, user: u } = await api('/auth/login', { method: 'POST', body: form });
      signIn(token, u);
      const next = params.get('next');
      navigate(next && next.startsWith('/') ? next : HOME_FOR_ROLE[u.role], { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <section className="narrow">
      <h1>Sign In</h1>
      <form className="card form" onSubmit={submit}>
        <label>Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Password<input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
        <Notice error={error} />
        <button type="submit" disabled={busy}>Sign In</button>
        <p className="muted">New participant? <Link to="/register">Register</Link></p>
      </form>
    </section>
  );
}
