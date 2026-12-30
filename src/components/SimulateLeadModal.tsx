import { useMemo, useState } from 'react';
import { useSimulateLead } from '../lib/queries';
import {
  mapIngestError, outcomeLabels, shortLeadId, whatsappSummary,
  type IngestResult,
} from '../lib/simulate';

const NAMES = [
  'Thabo Nkosi', 'Anesh Singh', 'Kirsten van der Merwe', 'Nokuthula Zuma',
  'Riaan du Plessis', 'Fatima Patel', 'Sibusiso Khumalo', 'Chloe Reddy',
  'Mandla Cele', 'Bianca Naidoo', 'Thabiso Motaung', 'Jessica Pillay',
];
const SUBURBS = ['Reservoir Hills', 'Chatsworth', 'Phoenix', 'Umhlanga', 'Pinetown', 'Westville', 'Verulam', 'Durban North'];
const PACKAGES = ['10 Mbps Uncapped', '20 Mbps Uncapped', '50 Mbps Uncapped', '100 Mbps Uncapped'];

function randomLead(): { full_name: string; phone: string; email: string; suburb: string; package: string; campaign: string } {
  const name = NAMES[Math.floor(Math.random() * NAMES.length)];
  const digits = () => String(Math.floor(1000 + Math.random() * 9000));
  const phone = `0${['82', '83', '72'][Math.floor(Math.random() * 3)]} 555 ${digits()}`;
  return {
    full_name: name,
    phone,
    email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.test`,
    suburb: SUBURBS[Math.floor(Math.random() * SUBURBS.length)],
    package: PACKAGES[Math.floor(Math.random() * PACKAGES.length)],
    campaign: 'Durban Fibre Q4',
  };
}

interface Props {
  onClose: () => void;
}

export default function SimulateLeadModal({ onClose }: Props) {
  const initial = useMemo(randomLead, []);
  const [form, setForm] = useState(initial);
  const [lastResult, setLastResult] = useState<IngestResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastPayload, setLastPayload] = useState<{
    p_event_key: string; p_leadgen_id: string; p_full_name: string; p_phone: string;
    p_email: string; p_suburb: string; p_package: string; p_campaign: string;
  } | null>(null);
  const simulate = useSimulateLead();

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function buildPayload(reuse: boolean) {
    return {
      p_event_key: reuse && lastPayload ? lastPayload.p_event_key : `demo_${crypto.randomUUID()}`,
      p_leadgen_id: reuse && lastPayload ? lastPayload.p_leadgen_id : `sim_${crypto.randomUUID().slice(0, 8)}`,
      p_full_name: reuse && lastPayload ? lastPayload.p_full_name : form.full_name.trim(),
      p_phone: reuse && lastPayload ? lastPayload.p_phone : form.phone.trim(),
      p_email: reuse && lastPayload ? lastPayload.p_email : form.email.trim(),
      p_suburb: reuse && lastPayload ? lastPayload.p_suburb : form.suburb.trim(),
      p_package: reuse && lastPayload ? lastPayload.p_package : form.package.trim(),
      p_campaign: reuse && lastPayload ? lastPayload.p_campaign : form.campaign.trim(),
    };
  }

  async function send(reuse: boolean) {
    setErrorMsg('');
    const payload = buildPayload(reuse);
    try {
      const result = await simulate.mutateAsync(payload);
      setLastResult(result);
      setLastPayload(payload);
    } catch (err) {
      setLastResult(null);
      setErrorMsg(mapIngestError(err));
    }
  }

  const labels = lastResult ? outcomeLabels(lastResult) : null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal" style={{ width: 'min(560px, 100%)', maxHeight: '92vh', overflowY: 'auto' }}>
        <h3>Simulate Meta lead</h3>
        <p className="muted-text">
          Prototype demo runs the real Postgres ingestion/dedupe transaction directly. Production
          Meta webhooks + n8n will feed the same pipeline.
        </p>

        <div className="drawer-grid">
          <div className="field"><label>Full name</label>
            <input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} /></div>
          <div className="field"><label>Phone</label>
            <input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
          <div className="field"><label>Email</label>
            <input value={form.email} onChange={(e) => set('email', e.target.value)} /></div>
          <div className="field"><label>Suburb</label>
            <input value={form.suburb} onChange={(e) => set('suburb', e.target.value)} /></div>
          <div className="field"><label>Package</label>
            <input value={form.package} onChange={(e) => set('package', e.target.value)} /></div>
          <div className="field"><label>Campaign</label>
            <input value={form.campaign} onChange={(e) => set('campaign', e.target.value)} /></div>
        </div>

        <div className="panel" style={{ width: '100%', margin: '0.75rem 0', padding: '0.7rem' }}>
          <strong>Alert preview (external send comes with n8n in production)</strong>
          <p className="muted-text" style={{ margin: '0.35rem 0 0' }}>
            New lead: {form.full_name || '—'} · {form.phone || '—'} · {form.suburb || '—'} ·{' '}
            {form.campaign || '—'} · Owner: Unassigned pool
          </p>
        </div>

        {errorMsg && <p className="error-msg">{errorMsg}</p>}

        {lastResult && labels && (
          <div className={`panel outcome-${labels.badge}`} style={{ width: '100%', marginBottom: '0.75rem', padding: '0.7rem' }}>
            <strong>{labels.title}</strong>
            <p className="muted-text" style={{ margin: '0.35rem 0 0' }}>
              {whatsappSummary(lastResult)}
              {lastResult.lead_id && <> · Lead <code>{shortLeadId(lastResult.lead_id)}</code></>}
            </p>
            {lastResult.message && <p className="muted-text" style={{ margin: '0.35rem 0 0' }}>{lastResult.message}</p>}
          </div>
        )}

        <div className="modal-actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
          <button
            className="btn btn-primary"
            onClick={() => void send(false)}
            disabled={simulate.isPending}
          >
            {simulate.isPending && !lastPayload ? 'Sending…' : 'Send test lead through pipeline'}
          </button>
          <button
            className="btn"
            onClick={() => void send(true)}
            disabled={simulate.isPending || !lastPayload}
            title="Re-sends the exact same event key to prove idempotency"
          >
            {simulate.isPending && lastPayload ? 'Retrying…' : 'Retry the exact same webhook event'}
          </button>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
