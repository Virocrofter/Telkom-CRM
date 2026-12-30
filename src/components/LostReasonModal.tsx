import { useState } from 'react';
import { LOST_REASONS } from '../types';

interface Props {
  onConfirm: (reason: string, note: string) => void;
  onCancel: () => void;
}

export default function LostReasonModal({ onConfirm, onCancel }: Props) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal">
        <h3>Why was this lead lost?</h3>
        <p className="muted-text">A reason is required before a lead can be marked as Lost.</p>
        <div className="field">
          <label htmlFor="lost-reason">Reason</label>
          <select id="lost-reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus>
            <option value="">Select a reason…</option>
            {LOST_REASONS.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="lost-note">Optional note</label>
          <textarea
            id="lost-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Anything worth recording about the loss…"
          />
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>Cancel</button>
          <button
            className="btn btn-primary"
            disabled={!reason}
            onClick={() => onConfirm(reason, note)}
          >
            Mark as Lost
          </button>
        </div>
      </div>
    </div>
  );
}
