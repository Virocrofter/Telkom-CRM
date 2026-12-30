import { useState } from 'react';

export const CHURN_REASONS = [
  'Cancelled service',
  'Moved area',
  'Price / competitor',
  'Non-payment',
  'Other',
] as const;

interface Props {
  leadName: string;
  onConfirm: (reason: string, note: string) => void;
  onCancel: () => void;
}

export default function ChurnModal({ leadName, onConfirm, onCancel }: Props) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal">
        <h3>Mark {leadName || 'this lead'} as churned?</h3>
        <p className="muted-text">
          The customer leaves the Active base (MRR and Active count drop immediately). A reason is
          optional and is stored separately from Lost reasons.
        </p>
        <div className="field" style={{ marginBottom: '0.6rem' }}>
          <label htmlFor="churn-reason">Reason (optional)</label>
          <select id="churn-reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus>
            <option value="">— no reason —</option>
            {CHURN_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="churn-note">Note (optional)</label>
          <textarea id="churn-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary" onClick={() => onConfirm(reason, note)}>
            Mark as Churned
          </button>
        </div>
      </div>
    </div>
  );
}
