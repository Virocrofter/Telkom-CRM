import { useEffect, useState } from 'react';
import { LEADS_PAGE_SIZE, useLeadsPage } from '../lib/queries';
import type { Lead } from '../types';

interface Props {
  search: string;
  sourceFilter: string;
  onOpenLead: (lead: Lead) => void;
}

export default function LeadsTable({ search, sourceFilter, onOpenLead }: Props) {
  const [page, setPage] = useState(0);
  const { data, isFetching, error } = useLeadsPage(page, search, sourceFilter);

  // Reset to first page whenever filters change.
  useEffect(() => {
    setPage(0);
  }, [search, sourceFilter]);

  const count = data?.count ?? 0;
  const rows = data?.rows ?? [];
  const totalPages = Math.max(1, Math.ceil(count / LEADS_PAGE_SIZE));
  const from = count === 0 ? 0 : page * LEADS_PAGE_SIZE + 1;
  const to = Math.min(count, (page + 1) * LEADS_PAGE_SIZE);

  return (
    <div className="table-wrap">
      <div className="toolbar" style={{ padding: '0.5rem 0', justifyContent: 'space-between' }}>
        <span className="muted-text">
          {isFetching ? 'Loading…' : `Showing ${from}–${to} of ${count} leads`}
          {error ? ` — ${error.message}` : ''}
        </span>
        <span style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button className="btn btn-sm" disabled={page === 0 || isFetching} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span className="muted-text">Page {page + 1} of {totalPages}</span>
          <button
            className="btn btn-sm"
            disabled={page + 1 >= totalPages || isFetching}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </span>
      </div>
      <table className="leads-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Phone</th>
            <th>Suburb</th>
            <th>Source</th>
            <th>Stage</th>
            <th>Follow-up</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.id} style={{ cursor: 'pointer' }} onClick={() => onOpenLead(l)}>
              <td>{l.full_name || 'Unnamed lead'}</td>
              <td>{l.phone}</td>
              <td>{l.suburb}</td>
              <td>{l.source}</td>
              <td>{l.stage}</td>
              <td>{l.next_follow_up ?? ''}</td>
            </tr>
          ))}
          {rows.length === 0 && !isFetching && (
            <tr><td colSpan={6} className="muted-text">No leads match the current filters.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
