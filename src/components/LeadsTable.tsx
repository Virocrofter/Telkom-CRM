import type { Lead } from '../types';

interface Props {
  leads: Lead[];
  search: string;
  sourceFilter: string;
  onOpenLead: (lead: Lead) => void;
}

export default function LeadsTable({ leads, search, sourceFilter, onOpenLead }: Props) {
  const q = search.trim().toLowerCase();
  const rows = leads.filter((l) => {
    if (sourceFilter !== 'All' && l.source !== sourceFilter) return false;
    if (!q) return true;
    return [l.full_name, l.phone, l.suburb, l.campaign, l.email].some((v) =>
      (v ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="table-wrap">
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
          {rows.slice(0, 200).map((l) => (
            <tr key={l.id} style={{ cursor: 'pointer' }} onClick={() => onOpenLead(l)}>
              <td>{l.full_name || 'Unnamed lead'}</td>
              <td>{l.phone}</td>
              <td>{l.suburb}</td>
              <td>{l.source}</td>
              <td>{l.stage}</td>
              <td>{l.next_follow_up ?? ''}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={6} className="muted-text">No leads match the current filters.</td></tr>
          )}
        </tbody>
      </table>
      {rows.length > 200 && <p className="muted-text">Showing first 200 — refine the search to narrow down.</p>}
    </div>
  );
}
