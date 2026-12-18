import { Link } from 'react-router-dom';
import { fmt, pkr } from './api.js';

export const StateBadge = ({ state }) => <span className={`badge ${String(state).toLowerCase()}`}>{state}</span>;

export const statusLabel = (status) => ({
  confirmed: 'Confirmed',
  waiting: 'Waiting list',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  expired: 'Expired',
  not_entered: 'Not entered',
  pending: 'Pending',
  accepted: 'Accepted',
  revoked: 'Revoked',
}[status] || status || '—');

export const EntryBadge = ({ status }) => (
  <span className={`badge entry-${status}`}>{statusLabel(status)}</span>
);

export const Notice = ({ error, success }) => (
  <>
    {error && <p className="error" role="alert">{error}</p>}
    {success && <p className="success" role="status">{success}</p>}
  </>
);

export function EventList({ items, empty = 'No events match your filters.' }) {
  if (!items || items.length === 0) return <p className="empty">{empty}</p>;
  return (
    <div className="table-wrap">
      <table className="events">
        <thead>
          <tr>
            <th>Code</th><th>Title</th><th>Format</th><th>Entry fee</th>
            <th>Vacancies</th><th>Queue</th><th>My status</th><th>Closing time</th><th>State</th>
          </tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.code}>
              <td data-label="Code"><Link to={`/events/${e.code}`}>{e.code}</Link></td>
              <td data-label="Title"><Link to={`/events/${e.code}`}>{e.title}</Link></td>
              <td data-label="Format">{e.format}</td>
              <td data-label="Entry fee">{pkr(e.fee)}</td>
              <td data-label="Vacancies">{e.vacancies ?? '—'} / {e.capacity}</td>
              <td data-label="Queue">{e.queueSize ?? '—'}</td>
              <td data-label="My status">{e.myStatus ? <EntryBadge status={e.myStatus} /> : '—'}</td>
              <td data-label="Closing time">{fmt(e.closesAt)}</td>
              <td data-label="State"><StateBadge state={e.state} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CountTiles({ counts, order }) {
  return (
    <div className="tiles">
      {order.map((k) => (
        <div className="tile" key={k}><div className="tile-num">{counts?.[k] ?? 0}</div><div className="tile-label">{k}</div></div>
      ))}
    </div>
  );
}

export function Roster({ members }) {
  if (!members?.length) return <p className="muted">No members.</p>;
  return (
    <ul className="plain-list">
      {members.map((m) => (
        <li key={m.id}>{m.name} <span className="muted">({m.email}{m.division ? `, division ${m.division}` : ''})</span></li>
      ))}
    </ul>
  );
}
