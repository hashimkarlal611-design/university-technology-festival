import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmt } from '../api.js';
import { EntryBadge, Notice } from '../components.jsx';

function InvitationList({ title, items, actions }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      {items.length === 0 && <p className="empty">None.</p>}
      {items.map((inv) => (
        <div className="list-item" key={inv.id}>
          <p>
            <strong>{inv.eventCode}</strong> — team {inv.teamName}{' '}
            <EntryBadge status={inv.status} />
          </p>
          <p className="muted">
            From {inv.sender.name} ({inv.sender.email}) to {inv.recipient.name} ({inv.recipient.email})
            <br />Sent {fmt(inv.createdAt)}{inv.outcomeAt ? ` · Outcome ${fmt(inv.outcomeAt)}` : ''}
          </p>
          {actions?.(inv)}
        </div>
      ))}
    </div>
  );
}

export default function Invitations() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api('/me/invitations').then(setData), []);
  useEffect(() => { load().catch((e) => setMsg({ error: e.message })); }, [load]);

  const act = async (fn, success) => {
    setBusy(true);
    setMsg({});
    try {
      await fn();
      setMsg({ success });
      await load();
    } catch (e) {
      setMsg({ error: e.message });
      await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h1>Invitations</h1>
      <Notice {...msg} />
      {!data && <p className="muted">Loading invitations…</p>}
      {data && (
        <>
          <InvitationList
            title="Received"
            items={data.received}
            actions={(inv) => inv.status === 'pending' && (
              <div className="actions">
                <button disabled={busy} onClick={() => act(() => api(`/me/invitations/${inv.id}/accept`, { method: 'POST' }), `You joined team ${inv.teamName}.`)}>
                  Accept
                </button>
                <button className="secondary" disabled={busy} onClick={() => act(() => api(`/me/invitations/${inv.id}/decline`, { method: 'POST' }), 'Invitation declined.')}>
                  Decline
                </button>
              </div>
            )}
          />
          <InvitationList
            title="Sent"
            items={data.sent}
            actions={(inv) => inv.status === 'pending' && (
              <div className="actions">
                <button className="secondary" disabled={busy} onClick={() => act(() => api(`/me/invitations/${inv.id}/revoke`, { method: 'POST' }), 'Invitation revoked.')}>
                  Revoke
                </button>
              </div>
            )}
          />
          <p><Link to="/participant/teams">Go to My Teams</Link></p>
        </>
      )}
    </section>
  );
}
