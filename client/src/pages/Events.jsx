import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { EventList } from '../components.jsx';

// All filter state lives in the URL so refresh preserves the view.
export default function Events() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const format = params.get('format') || '';
  const state = params.get('state') || '';
  const sort = params.get('sort') || 'default';
  const page = Number(params.get('page')) || 1;
  const [search, setSearch] = useState(q);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { setSearch(q); }, [q]);
  useEffect(() => {
    const qs = new URLSearchParams({ q, format, state, sort, page: String(page) });
    api(`/events?${qs}`).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  }, [q, format, state, sort, page]);

  const update = (changes, resetPage = true) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (resetPage) next.delete('page');
    setParams(next);
  };

  return (
    <section>
      <h1>Events</h1>
      <form className="filters card" onSubmit={(e) => { e.preventDefault(); update({ q: search.trim() }); }}>
        <label>Search title
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title" />
        </label>
        <label>Format
          <select value={format} onChange={(e) => update({ format: e.target.value })}>
            <option value="">All formats</option><option>Workshop</option><option>Competition</option>
          </select>
        </label>
        <label>State
          <select value={state} onChange={(e) => update({ state: e.target.value })}>
            <option value="">All states</option><option>Upcoming</option><option>Open</option><option>Closed</option>
          </select>
        </label>
        <label>Sort
          <select value={sort} onChange={(e) => update({ sort: e.target.value === 'default' ? '' : e.target.value })}>
            <option value="default">Default (state, closing time)</option>
            <option value="fee_asc">Entry fee: low to high</option>
            <option value="fee_desc">Entry fee: high to low</option>
            <option value="closing_asc">Closing time: earliest first</option>
            <option value="closing_desc">Closing time: latest first</option>
          </select>
        </label>
        <div className="filter-actions">
          <button type="submit">Search</button>
          <button type="button" className="secondary" onClick={() => { setSearch(''); setParams(new URLSearchParams()); }}>Clear Filters</button>
        </div>
      </form>
      {error && <p className="error">{error}</p>}
      {data && (
        <>
          <p className="count"><strong>{data.total}</strong> {data.total === 1 ? 'event' : 'events'} found</p>
          <EventList items={data.items} />
          {data.pages > 1 && (
            <div className="pager">
              <button disabled={data.page <= 1} onClick={() => update({ page: String(data.page - 1) }, false)}>Previous</button>
              <span>Page {data.page} of {data.pages}</span>
              <button disabled={data.page >= data.pages} onClick={() => update({ page: String(data.page + 1) }, false)}>Next</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
