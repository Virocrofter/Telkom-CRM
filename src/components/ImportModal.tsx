import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { qk } from '../lib/queries';
import {
  autoMapHeaders, mapRow, type ColumnMapping, type CsvTable,
} from '../lib/csv';
import { SOURCES, STAGES, type Source, type Stage } from '../types';

interface Props {
  table: CsvTable;
  existingPhoneKeys: Set<string>;
  onClose: () => void;
  toast: (m: string) => void;
}

interface FailedRow {
  row: Record<string, unknown>;
  reason: string;
}

export interface ImportResult {
  added: number;
  skippedDuplicates: number;
  invalid: number;
  failed: FailedRow[];
}

const MAPPING_FIELDS: { key: keyof ColumnMapping; label: string }[] = [
  { key: 'full_name', label: 'Full name' },
  { key: 'first_name', label: 'First name (combined if no full name)' },
  { key: 'last_name', label: 'Last name' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'suburb', label: 'Suburb / City' },
  { key: 'package', label: 'Package' },
  { key: 'campaign', label: 'Campaign' },
  { key: 'created_at', label: 'Created date' },
];

export default function ImportModal({ table, existingPhoneKeys, onClose, toast }: Props) {
  const [mapping, setMapping] = useState<ColumnMapping>(() => autoMapHeaders(table.headers));
  const [defaultSource, setDefaultSource] = useState<Source>('Meta ad');
  const [defaultStage, setDefaultStage] = useState<Stage>('New lead');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const qc = useQueryClient();

  const previewRows = table.rows.slice(0, 5);

  const prepared = useMemo(() => {
    const seenInFile = new Set<string>();
    const toInsert: Record<string, unknown>[] = [];
    const failed: FailedRow[] = [];
    let skippedDuplicates = 0;
    let invalid = 0;

    for (const raw of table.rows) {
      const obj: Record<string, string> = {};
      table.headers.forEach((h, i) => { obj[h] = raw[i] ?? ''; });
      const m = mapRow(obj, mapping);

      if (!m.full_name && !m.phone) {
        invalid++;
        failed.push({ row: obj, reason: 'Missing both name and phone' });
        continue;
      }

      const digits = m.phone.replace(/[^0-9]/g, '');
      const phoneKey = /^0[0-9]{9,}$/.test(digits) ? '27' + digits.slice(1) : digits || null;

      if (skipDuplicates && phoneKey) {
        if (existingPhoneKeys.has(phoneKey) || seenInFile.has(phoneKey)) {
          skippedDuplicates++;
          continue;
        }
        seenInFile.add(phoneKey);
      }

      const payload: Record<string, unknown> = {
        full_name: m.full_name,
        phone: m.phone,
        email: m.email,
        suburb: m.suburb,
        package: m.package,
        campaign: m.campaign,
        source: defaultSource,
        stage: defaultStage,
        created_at: m.created_at ?? new Date().toISOString(),
      };
      if (defaultStage === 'Lost') {
        payload.lost_reason_code = 'Other';
        payload.lost_reason_note = 'Imported as Lost';
      }
      toInsert.push(payload);
    }
    return { toInsert, failed, skippedDuplicates, invalid };
  }, [table, mapping, defaultSource, defaultStage, skipDuplicates, existingPhoneKeys]);

  async function runImport() {
    setBusy(true);
    let added = 0;
    const failed = [...prepared.failed];

    for (let i = 0; i < prepared.toInsert.length; i += 200) {
      const batch = prepared.toInsert.slice(i, i + 200);
      const { error } = await supabase!.from('leads').insert(batch);
      if (!error) {
        added += batch.length;
        continue;
      }
      // Fallback: row-by-row so one bad row doesn't lose the batch.
      for (const row of batch) {
        const { error: rowError } = await supabase!.from('leads').insert(row);
        if (rowError) failed.push({ row, reason: rowError.message });
        else added++;
      }
    }

    setBusy(false);
    setResult({
      added,
      skippedDuplicates: prepared.skippedDuplicates,
      invalid: prepared.invalid,
      failed,
    });
    qc.invalidateQueries({ queryKey: qk.leads });
    qc.invalidateQueries({ queryKey: ['leads-page'] });
    toast(`Import finished: ${added} added.`);
  }

  function failedCsv(): string {
    if (!result || result.failed.length === 0) return '';
    const cols = table.headers;
    const cellVal = (o: Record<string, unknown>, k: string) => String(o[k] ?? '');
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = cols.map(esc).join(',') + ',import_error';
    const body = result.failed.map((f) =>
      [...cols.map((c) => esc(cellVal(f.row, c))), esc(f.reason)].join(','),
    );
    return [lines, ...body].join('\n');
  }

  const done = result !== null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal" style={{ width: 'min(680px, 100%)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3>{done ? 'Import result' : 'Import CSV — map columns'}</h3>

        {!done && (
          <>
            <p className="muted-text">
              {table.rows.length} data rows · delimiter auto-detected. Map your columns, then import.
            </p>
            <div className="drawer-grid" style={{ marginBottom: '0.75rem' }}>
              {MAPPING_FIELDS.map(({ key, label }) => (
                <div className="field" key={key}>
                  <label>{label}</label>
                  <select
                    value={mapping[key]}
                    onChange={(e) => setMapping((m) => ({ ...m, [key]: e.target.value }))}
                  >
                    <option value="">— not mapped —</option>
                    {table.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              ))}
              <div className="field">
                <label>Default source</label>
                <select value={defaultSource} onChange={(e) => setDefaultSource(e.target.value as Source)}>
                  {SOURCES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Default stage</label>
                <select value={defaultStage} onChange={(e) => setDefaultStage(e.target.value as Stage)}>
                  {STAGES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', marginBottom: '0.75rem' }}>
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
              />
              Skip rows whose phone already exists in CRM (compares normalised numbers)
            </label>
            <h4>Preview (first 5 rows)</h4>
            <div style={{ overflowX: 'auto', marginBottom: '0.75rem' }}>
              <table className="leads-table">
                <thead><tr>{table.headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {previewRows.map((r, i) => (
                    <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted-text">
              Ready to import {prepared.toInsert.length} rows ({prepared.skippedDuplicates} duplicates skipped,{' '}
              {prepared.invalid} invalid). Rows with no date fall back to now; rows imported as Lost get reason “Other”.
            </p>
          </>
        )}

        {done && (
          <>
            <p>Added <strong>{result.added}</strong> · Skipped duplicates <strong>{result.skippedDuplicates}</strong> · Invalid <strong>{result.invalid}</strong> · Failed <strong>{result.failed.length}</strong></p>
            {result.failed.length > 0 && (
              <>
                <div style={{ maxHeight: 200, overflowY: 'auto', margin: '0.5rem 0' }}>
                  {result.failed.slice(0, 50).map((f, i) => (
                    <div className="event-item" key={i}>
                      {String(f.row[mapping.full_name] ?? '') || String(f.row[mapping.phone] ?? '') || `Row ${i + 1}`}: {f.reason}
                    </div>
                  ))}
                </div>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(failedCsv());
                    toast('Failed-rows CSV copied to clipboard.');
                  }}
                >
                  Copy failed rows as CSV
                </button>
              </>
            )}
          </>
        )}

        <div className="modal-actions">
          {done ? (
            <button className="btn btn-primary" onClick={onClose}>Done</button>
          ) : (
            <>
              <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
              <button className="btn btn-primary" onClick={runImport} disabled={busy || prepared.toInsert.length === 0}>
                {busy ? 'Importing…' : `Import ${prepared.toInsert.length} rows`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
