import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatErrorMessage } from '../lib/errors';
import { qk, useMessageLog, useNotes, useRealtimeMessageLog, useRealtimeNotes, useStageEvents } from '../lib/queries';
import { providerTag, REPEAT_BADGE_LABEL, REPEAT_BADGE_TITLE } from '../lib/simulate';
import {
  COVERAGES, SOURCES, ALL_STAGES,
  type Lead, type Profile, type Source, type Stage,
} from '../types';
import LostReasonModal from './LostReasonModal';
import ChurnModal from './ChurnModal';

interface Props {
  lead: Lead | null; // null = new lead form
  profiles: Profile[];
  onClose: () => void;
  toast: (msg: string) => void;
  canWrite: boolean;
}

type FormState = {
  full_name: string; phone: string; email: string; suburb: string; package: string;
  source: Source; campaign: string; stage: Stage; coverage: string;
  monthly_value: string; install_date: string; next_follow_up: string;
  assigned_to: string;
};

function toForm(lead: Lead | null): FormState {
  return {
    full_name: lead?.full_name ?? '',
    phone: lead?.phone ?? '',
    email: lead?.email ?? '',
    suburb: lead?.suburb ?? '',
    package: lead?.package ?? '',
    source: (lead?.source as Source) ?? 'Meta ad',
    campaign: lead?.campaign ?? '',
    stage: (lead?.stage as Stage) ?? 'New lead',
    coverage: lead?.coverage ?? 'Unknown',
    monthly_value: lead?.monthly_value != null ? String(lead.monthly_value) : '',
    install_date: lead?.install_date ?? '',
    next_follow_up: lead?.next_follow_up ?? '',
    assigned_to: lead?.assigned_to ?? '',
  };
}

export default function LeadDrawer({ lead, profiles, onClose, toast, canWrite }: Props) {
  const isNew = lead === null;
  const [form, setForm] = useState<FormState>(() => toForm(lead));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showLostModal, setShowLostModal] = useState(false);
  const [showChurnModal, setShowChurnModal] = useState(false);
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const { data: notes } = useNotes(isNew ? null : lead.id);
  const { data: events } = useStageEvents(isNew ? null : lead.id);
  const { data: messageLog } = useMessageLog(isNew ? null : lead.id);
  useRealtimeNotes(isNew ? null : lead.id);
  useRealtimeMessageLog(isNew ? null : lead.id);
  const qc = useQueryClient();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') requestClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function requestClose() {
    if (dirty && !window.confirm('Discard unsaved changes?')) return;
    onClose();
  }

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  }

  async function handleSave(reasonOverride?: { code: string; note: string }, churnReason?: string) {
    if (!form.full_name.trim() && !form.phone.trim()) {
      toast('A name or phone number is required.');
      return;
    }
    setSaving(true);
    const payload: Record<string, unknown> = {
      full_name: form.full_name,
      phone: form.phone,
      email: form.email,
      suburb: form.suburb,
      package: form.package,
      source: form.source,
      campaign: form.campaign,
      stage: form.stage,
      coverage: form.coverage,
      monthly_value: form.monthly_value ? Number(form.monthly_value) : null,
      install_date: form.install_date || null,
      next_follow_up: form.next_follow_up || null,
      assigned_to: form.assigned_to || null,
    };
    if (reasonOverride) {
      payload.lost_reason_code = reasonOverride.code;
      payload.lost_reason_note = reasonOverride.note;
    } else if (form.stage !== 'Lost') {
      payload.lost_reason_code = '';
      payload.lost_reason_note = '';
    }
    if (churnReason) {
      payload.churn_reason = churnReason;
    }

    try {
      if (isNew) {
        const { data, error } = await supabase!.from('leads').insert(payload).select().single();
        if (error) throw new Error(error.message);
        toast('Lead created.');
        qc.setQueryData<Lead[]>(qk.leads, (old) => [data as Lead, ...(old ?? [])]);
      } else {
        const { data, error } = await supabase!
          .from('leads')
          .update(payload)
          .eq('id', lead.id)
          .eq('version', lead.version)
          .select();
        if (error) throw new Error(error.message);
        if (!data || data.length === 0) {
          toast('This lead was updated by someone else — refresh before saving.');
          setSaving(false);
          return;
        }
        toast('Lead saved.');
        qc.setQueryData<Lead[]>(qk.leads, (old) =>
          (old ?? []).map((l) => (l.id === lead.id ? (data[0] as Lead) : l))
        );
      }
      setDirty(false);
      onClose();
    } catch (err) {
      toast(`Save failed: ${formatErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  }

  function onSaveClick() {
    if (form.stage === 'Lost' && (isNew || lead.stage !== 'Lost')) {
      setShowLostModal(true);
      return;
    }
    if (form.stage === 'Churned' && !isNew && lead.stage !== 'Churned') {
      setShowChurnModal(true);
      return;
    }
    void handleSave();
  }

  async function addNote() {
    if (!noteBody.trim() || isNew) return;
    setSavingNote(true);
    const { data: userData } = await supabase!.auth.getUser();
    const { data, error } = await supabase!
      .from('notes')
      .insert({ lead_id: lead.id, author_id: userData.user?.id ?? null, body: noteBody.trim() })
      .select()
      .single();
    setSavingNote(false);
    if (error) {
      toast(`Note failed: ${error.message}`);
      return;
    }
    setNoteBody('');
    qc.setQueryData(qk.notes(lead.id), (old: unknown) => [data, ...(old as unknown[] ?? [])]);
  }

  const profileName = useMemo(() => {
    const map = new Map(profiles.map((p) => [p.id, p.full_name]));
    return (id: string | null) => (id ? map.get(id) ?? '' : '');
  }, [profiles]);

  return (
    <>
      <div className="drawer-overlay" onClick={requestClose} />
      <div className="drawer" role="dialog" aria-label={isNew ? 'New lead' : 'Lead details'}>
        <button className="btn btn-sm drawer-close" onClick={requestClose} aria-label="Close">
          <X size={16} />
        </button>
        <h2>{isNew ? 'New lead' : lead.full_name || 'Unnamed lead'}</h2>
        {!isNew && lead.is_repeat_enquiry && (
          <p>
            <span className="badge badge-repeat" title={REPEAT_BADGE_TITLE}>{REPEAT_BADGE_LABEL}</span>{' '}
            <span className="muted-text" style={{ fontSize: '0.75rem' }}>Automated welcome WhatsApp suppressed on ingestion.</span>
          </p>
        )}

        <div className="drawer-grid">
          <div className="field full">
            <label>Full name</label>
            <input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} />
          </div>
          <div className="field">
            <label>Phone</label>
            <input value={form.phone} onChange={(e) => set('phone', e.target.value)} />
          </div>
          <div className="field">
            <label>Email</label>
            <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
          </div>
          <div className="field">
            <label>Suburb</label>
            <input value={form.suburb} onChange={(e) => set('suburb', e.target.value)} />
          </div>
          <div className="field">
            <label>Package</label>
            <input value={form.package} onChange={(e) => set('package', e.target.value)} />
          </div>
          <div className="field">
            <label>Source</label>
            <select value={form.source} onChange={(e) => set('source', e.target.value as Source)}>
              {SOURCES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Campaign</label>
            <input value={form.campaign} onChange={(e) => set('campaign', e.target.value)} />
          </div>
          <div className="field">
            <label>Stage</label>
            <select value={form.stage} onChange={(e) => set('stage', e.target.value as Stage)}>
              {ALL_STAGES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Coverage</label>
            <select value={form.coverage} onChange={(e) => set('coverage', e.target.value)}>
              {COVERAGES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Monthly value (R)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.monthly_value}
              onChange={(e) => set('monthly_value', e.target.value)}
            />
          </div>
          <div className="field">
            <label>Install date</label>
            <input type="date" value={form.install_date} onChange={(e) => set('install_date', e.target.value)} />
          </div>
          <div className="field">
            <label>Next follow-up</label>
            <input type="date" value={form.next_follow_up} onChange={(e) => set('next_follow_up', e.target.value)} />
          </div>
          <div className="field">
            <label>Assigned to</label>
            <select value={form.assigned_to} onChange={(e) => set('assigned_to', e.target.value)}>
              <option value="">Unassigned</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>{p.full_name || p.id}</option>
              ))}
            </select>
          </div>
        </div>

        {!isNew && lead.churned_at && (
          <p className="muted-text" style={{ marginTop: '0.75rem' }}>
            Churned {new Date(lead.churned_at).toLocaleString('en-ZA')}
            {lead.churn_reason ? ` — ${lead.churn_reason}` : ''}
          </p>
        )}

        <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem' }}>
          {canWrite && (
            <button className="btn btn-primary" onClick={onSaveClick} disabled={saving}>
              {saving ? 'Saving…' : isNew ? 'Create lead' : 'Save lead'}
            </button>
          )}
          <button className="btn" onClick={requestClose}>Close</button>
        </div>

        {!isNew && (
          <>
            <div className="drawer-section">
              <h3>Notes</h3>
              {(notes ?? []).map((n) => (
                <div className="note-item" key={n.id}>
                  <div>{n.body}</div>
                  <div className="meta">
                    {new Date(n.created_at).toLocaleString('en-ZA')} · {profileName(n.author_id) || 'Staff'}
                  </div>
                </div>
              ))}
              {(notes ?? []).length === 0 && <p className="muted-text">No notes yet.</p>}
              {canWrite && (
                <div className="note-form">
                  <div className="field">
                    <textarea
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      placeholder="Add a note — saves instantly…"
                    />
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={addNote}
                    disabled={savingNote || !noteBody.trim()}
                  >
                    {savingNote ? 'Saving note…' : 'Add note'}
                  </button>
                </div>
              )}
            </div>

            <div className="drawer-section">
              <h3>Stage history</h3>
              {(events ?? []).map((ev) => (
                <div className="event-item" key={ev.id}>
                  {ev.from_stage ?? '—'} → {ev.to_stage}
                  <div className="meta">
                    {new Date(ev.created_at).toLocaleString('en-ZA')} · {ev.actor_label}
                  </div>
                </div>
              ))}
              {(events ?? []).length === 0 && <p className="muted-text">No stage changes yet.</p>}
            </div>

            <div className="drawer-section">
              <h3>WhatsApp log</h3>
              {messageLog?.needsMigration && (
                <p className="muted-text">Run 0002_batch2.sql to enable message logs.</p>
              )}
              {!messageLog?.needsMigration && (messageLog?.rows.length ?? 0) === 0 && (
                <p className="muted-text">No messages logged for this lead yet.</p>
              )}
              {(messageLog?.rows ?? []).map((m) => (
                <div className="event-item" key={m.id}>
                  <span className={`badge ${m.status === 'failed' ? 'badge-overdue' : m.status === 'delivered' || m.status === 'read' ? 'badge-owner' : 'badge-today'}`}>
                    {m.status}
                  </span>{' '}
                  {providerTag(m) && <span className="badge badge-simulated">{providerTag(m)}</span>}{' '}
                  {m.direction} · {m.template_name || m.provider}
                  {m.status === 'failed' && m.error_text && <div className="meta">{m.error_text}</div>}
                  <div className="meta">{new Date(m.created_at).toLocaleString('en-ZA')}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {showLostModal && (
        <LostReasonModal
          onCancel={() => setShowLostModal(false)}
          onConfirm={(code, note) => {
            setShowLostModal(false);
            void handleSave({ code, note });
          }}
        />
      )}

      {showChurnModal && lead && (
        <ChurnModal
          leadName={lead.full_name}
          onCancel={() => setShowChurnModal(false)}
          onConfirm={(reason, note) => {
            setShowChurnModal(false);
            void handleSave(undefined, [reason, note].filter(Boolean).join(' — '));
          }}
        />
      )}
    </>
  );
}
