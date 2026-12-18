import { useCallback, useEffect, useState } from 'react';
import { api, fmt } from '../api.js';
import { Notice } from '../components.jsx';

export default function Notices() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api('/me/notices').then(setData), []);
  useEffect(() => { load().catch((e) => setMsg({ error: e.message })); }, [load]);

  const act = async (fn) => {
    setBusy(true);
    setMsg({});
    try {
      await fn();
      await load();
    } catch (e) {
      setMsg({ error: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h1>Notices</h1>
      <Notice {...msg} />
      {data && (
        <div className="card">
          <p><strong>{data.unreadCount}</strong> unread notice(s).</p>
          {data.unreadCount > 0 && (
            <button className="secondary" disabled={busy} onClick={() => act(() => api('/me/notices/read-all', { method: 'POST' }))}>
              Mark all as read
            </button>
          )}
        </div>
      )}
      {!data && <p className="muted">Loading notices…</p>}
      {data?.items.length === 0 && <p className="empty">You have no notices yet.</p>}
      {data?.items.map((notice) => (
        <div className={`card notice-item${notice.isRead ? '' : ' unread'}`} key={notice.id}>
          <p>
            {!notice.isRead && <span className="badge entry-waiting">Unread</span>}{' '}
            <strong>{notice.eventCode}</strong>
            {notice.teamName ? ` · ${notice.teamName}` : ''}
            {notice.entryId ? ` · Entry #${notice.entryId}` : ''}
          </p>
          <p>{notice.message}</p>
          {notice.reason && <p className="muted">Reason: {notice.reason}</p>}
          <p className="muted">{fmt(notice.createdAt)}</p>
          {!notice.isRead && (
            <button className="small secondary" disabled={busy} onClick={() => act(() => api(`/me/notices/${notice.id}/read`, { method: 'POST' }))}>
              Mark as read
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
