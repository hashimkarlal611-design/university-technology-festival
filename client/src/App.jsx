import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, getToken, setToken, fmt } from './api.js';
import Home from './pages/Home.jsx';
import Events from './pages/Events.jsx';
import EventDetails from './pages/EventDetails.jsx';
import SignIn from './pages/SignIn.jsx';
import Register from './pages/Register.jsx';
import ParticipantDashboard from './pages/ParticipantDashboard.jsx';
import MyProfile from './pages/MyProfile.jsx';
import OrganizerDashboard from './pages/OrganizerDashboard.jsx';
import ManageEvents from './pages/ManageEvents.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import Users from './pages/Users.jsx';
import Teams from './pages/Teams.jsx';
import Invitations from './pages/Invitations.jsx';
import MyEntries from './pages/MyEntries.jsx';
import Notices from './pages/Notices.jsx';
import OrganizerEntries from './pages/OrganizerEntries.jsx';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export const HOME_FOR_ROLE = { participant: '/participant', organizer: '/organizer', admin: '/admin', judge: '/profile' };

function Guard({ roles, children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <p className="muted">Loading…</p>;
  if (!user) return <Navigate to={`/signin?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (roles && !roles.includes(user.role)) {
    return (
      <section className="card">
        <h1>Access denied</h1>
        <p className="error">Your account ({user.role}) is not authorised to view this page.</p>
      </section>
    );
  }
  return children;
}

function Menu() {
  const { user, signOut, theme, toggleTheme } = useAuth();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (user?.role !== 'participant') { setUnread(0); return; }
    api('/me/summary').then((d) => setUnread(d.unreadNotices || 0)).catch(() => {});
  }, [user, location.pathname]);
  const links = [['/', 'Home'], ['/events', 'Events']];
  if (!user) links.push(['/signin', 'Sign In'], ['/register', 'Register']);
  else if (user.role === 'participant') links.push(
    ['/participant', 'Participant Dashboard'],
    ['/participant/teams', 'My Teams'],
    ['/participant/invitations', 'Invitations'],
    ['/participant/entries', 'My Entries'],
    ['/participant/notices', unread ? `Notices (${unread})` : 'Notices'],
    ['/profile', 'My Profile']
  );
  else if (user.role === 'organizer') links.push(['/organizer', 'Organizer Dashboard'], ['/organizer/events', 'Manage Events']);
  else if (user.role === 'admin') links.push(['/admin', 'Admin Dashboard'], ['/admin/users', 'Users']);
  else if (user.role === 'judge') links.push(['/profile', 'My Profile']);
  return (
    <header className="topbar">
      <div className="brand">Tech Festival</div>
      <button className="theme-toggle" type="button" aria-pressed={theme === 'dark'}
        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={toggleTheme}>
        {theme === 'dark' ? 'Light mode' : 'Dark mode'}
      </button>
      <button className="menu-toggle" aria-label="Toggle menu" onClick={() => setOpen((o) => !o)}>☰</button>
      <nav className={open ? 'nav open' : 'nav'}>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end>{label}</NavLink>
        ))}
        {user && <button className="link-btn" onClick={signOut}>Sign Out</button>}
      </nav>
    </header>
  );
}

function ClockBar() {
  const { festival, user } = useAuth();
  if (!festival) return null;
  return (
    <div className="clockbar">
      <span>Festival time: <strong>{festival.configured ? fmt(festival.clock) : 'not configured'}</strong></span>
      {user && <span>Signed in as <strong>{user.name}</strong> ({user.role}) · {user.email}</span>}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [festival, setFestival] = useState(null);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('festival_theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
  });
  const navigate = useNavigate();
  const location = useLocation();

  const refreshFestival = useCallback(() => api('/festival').then(setFestival).catch(() => {}), []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('festival_theme', theme); } catch { /* ignore unavailable storage */ }
  }, [theme]);

  useEffect(() => {
    refreshFestival();
    if (!getToken()) { setReady(true); return; }
    api('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setReady(true));
  }, [refreshFestival]);

  // keep the clock bar in sync when navigating
  useEffect(() => { refreshFestival(); }, [location.pathname, refreshFestival]);

  const signIn = (token, u) => { setToken(token); setUser(u); };
  const signOut = () => { setToken(null); setUser(null); navigate('/signin'); };
  const toggleTheme = () => setTheme((current) => current === 'dark' ? 'light' : 'dark');

  const ctx = { user, setUser, ready, signIn, signOut, festival, refreshFestival, theme, toggleTheme };
  return (
    <AuthContext.Provider value={ctx}>
      <Menu />
      <ClockBar />
      <main className="container">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/events" element={<Events />} />
          <Route path="/events/:code" element={<EventDetails />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/register" element={<Register />} />
          <Route path="/participant" element={<Guard roles={['participant']}><ParticipantDashboard /></Guard>} />
          <Route path="/participant/teams" element={<Guard roles={['participant']}><Teams /></Guard>} />
          <Route path="/participant/invitations" element={<Guard roles={['participant']}><Invitations /></Guard>} />
          <Route path="/participant/entries" element={<Guard roles={['participant']}><MyEntries /></Guard>} />
          <Route path="/participant/notices" element={<Guard roles={['participant']}><Notices /></Guard>} />
          <Route path="/profile" element={<Guard roles={['participant', 'judge']}><MyProfile /></Guard>} />
          <Route path="/organizer" element={<Guard roles={['organizer']}><OrganizerDashboard /></Guard>} />
          <Route path="/organizer/events" element={<Guard roles={['organizer']}><ManageEvents /></Guard>} />
          <Route path="/organizer/events/:code/entries" element={<Guard roles={['organizer']}><OrganizerEntries /></Guard>} />
          <Route path="/admin" element={<Guard roles={['admin']}><AdminDashboard /></Guard>} />
          <Route path="/admin/users" element={<Guard roles={['admin']}><Users /></Guard>} />
          <Route path="*" element={<section className="card"><h1>Page not found</h1></section>} />
        </Routes>
      </main>
    </AuthContext.Provider>
  );
}
