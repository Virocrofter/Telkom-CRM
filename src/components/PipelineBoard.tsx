import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { supabase } from '../lib/supabase';
import { qk } from '../lib/queries';
import { formatErrorMessage } from '../lib/errors';
import {
  ALL_STAGES, STAGES, normalisePhone, toDateStr,
  type Lead, type Profile, type Stage,
} from '../types';
import { REPEAT_BADGE_LABEL, REPEAT_BADGE_TITLE } from '../lib/simulate';
import LostReasonModal from './LostReasonModal';
import ChurnModal from './ChurnModal';

interface Props {
  leads: Lead[];
  profiles: Profile[];
  search: string;
  sourceFilter: string;
  toast: (msg: string) => void;
  onOpenLead: (lead: Lead) => void;
  canWrite: boolean;
  pendingLost: { lead: Lead; toStage: Stage } | null;
  setPendingLost: (v: { lead: Lead; toStage: Stage } | null) => void;
}

function followUpBadge(lead: Lead, today: string) {
  if (lead.stage === 'Active' || lead.stage === 'Lost' || lead.stage === 'Churned' || !lead.next_follow_up) return null;
  if (lead.next_follow_up < today)
    return <span className="badge badge-overdue">Overdue {lead.next_follow_up}</span>;
  if (lead.next_follow_up === today)
    return <span className="badge badge-today">Due today</span>;
  return null;
}

function LeadCard({ lead, profiles, onOpenLead, onMoveStage, today, canWrite }: {
  lead: Lead;
  profiles: Profile[];
  onOpenLead: (lead: Lead) => void;
  onMoveStage: (lead: Lead, toStage: Stage) => void;
  today: string;
  canWrite: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id, disabled: !canWrite });
  const owner = profiles.find((p) => p.id === lead.assigned_to)?.full_name;
  const wa = normalisePhone(lead.phone);

  return (
    <div
      ref={setNodeRef}
      className="lead-card"
      style={{ opacity: isDragging ? 0.5 : 1 }}
      onClick={() => onOpenLead(lead)}
      {...(canWrite ? { ...attributes, ...listeners } : {})}
    >
      <h4>{lead.full_name || 'Unnamed lead'}</h4>
      {lead.suburb && <p className="sub">{lead.suburb}</p>}
      {lead.package && <p className="sub">{lead.package}</p>}
      <div className="card-row">
        <span className="chip">{lead.source}</span>
        {owner && <span className="badge badge-owner">{owner}</span>}
        {lead.is_repeat_enquiry && (
          <span className="badge badge-repeat" title={REPEAT_BADGE_TITLE}>{REPEAT_BADGE_LABEL}</span>
        )}
        {followUpBadge(lead, today)}
        {lead.stage === 'Lost' && lead.lost_reason_code && (
          <span className="chip">Lost: {lead.lost_reason_code}</span>
        )}
      </div>
      <div className="card-actions" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        {wa && (
          <>
            <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</a>
            <a href={`tel:+${wa}`}>Call</a>
          </>
        )}
      </div>
      <div className="card-stage-row" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        {canWrite ? (
          <select
            value={lead.stage}
            onChange={(e) => onMoveStage(lead, e.target.value as Stage)}
            aria-label="Change stage"
          >
            {ALL_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        ) : (
          <span className="chip">{lead.stage}</span>
        )}
      </div>
    </div>
  );
}

function StageColumn({ stage, leads, children, muted }: {
  stage: Stage;
  leads: Lead[];
  children: React.ReactNode;
  muted: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <div ref={setNodeRef} className={`board-col${isOver ? ' drag-over' : ''}${muted ? ' muted' : ''}`}>
      <div className="board-col-header">
        <span>{stage}</span>
        <span className="count-pill">{leads.length}</span>
      </div>
      {children}
    </div>
  );
}

export default function PipelineBoard({
  leads, profiles, search, sourceFilter, toast, onOpenLead, canWrite,
  pendingLost, setPendingLost,
}: Props) {
  const [hideLost, setHideLost] = useState(false);
  const [hideChurned, setHideChurned] = useState(true);
  const [pendingChurn, setPendingChurn] = useState<{ lead: Lead } | null>(null);
  const qc = useQueryClient();
  const today = toDateStr(new Date());
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (sourceFilter !== 'All' && l.source !== sourceFilter) return false;
      if (!q) return true;
      return [l.full_name, l.phone, l.suburb, l.campaign].some((v) =>
        (v ?? '').toLowerCase().includes(q)
      );
    });
  }, [leads, search, sourceFilter]);

  async function moveStage(lead: Lead, toStage: Stage, opts?: { lost?: { code: string; note: string }; churnReason?: string }) {
    const payload: Record<string, unknown> = { stage: toStage };
    if (toStage === 'Lost' && opts?.lost) {
      payload.lost_reason_code = opts.lost.code;
      payload.lost_reason_note = opts.lost.note;
    } else if (toStage !== 'Lost' && lead.stage === 'Lost') {
      payload.lost_reason_code = '';
      payload.lost_reason_note = '';
    }
    if (toStage === 'Churned' && opts?.churnReason) {
      payload.churn_reason = opts.churnReason;
    }

    const previous = qc.getQueryData<Lead[]>(qk.leads) ?? [];
    qc.setQueryData<Lead[]>(qk.leads, previous.map((l) => (l.id === lead.id ? { ...l, ...payload } as Lead : l)));

    const { error } = await supabase!.from('leads').update(payload).eq('id', lead.id);
    if (error) {
      qc.setQueryData(qk.leads, previous);
      toast(`Move failed: ${formatErrorMessage(error)}`);
    } else {
      qc.invalidateQueries({ queryKey: qk.leads });
    }
  }

  function requestMove(lead: Lead, toStage: Stage) {
    if (toStage === lead.stage) return;
    if (toStage === 'Lost' && lead.stage !== 'Lost') {
      setPendingLost({ lead, toStage });
      return;
    }
    if (toStage === 'Churned' && lead.stage !== 'Churned') {
      setPendingChurn({ lead });
      return;
    }
    void moveStage(lead, toStage);
  }

  function onDragEnd(e: DragEndEvent) {
    const lead = leads.find((l) => l.id === e.active.id);
    const toStage = e.over?.id as Stage | undefined;
    if (!lead || !toStage || lead.stage === toStage) return;
    requestMove(lead, toStage);
  }

  const lostLeads = filtered.filter((l) => l.stage === 'Lost');
  const churnedLeads = filtered.filter((l) => l.stage === 'Churned');
  const visibleStages = STAGES.filter((s) => !(hideLost && s === 'Lost'));

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="toolbar">
        <label className="muted-text" style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          <input type="checkbox" checked={hideLost} onChange={(e) => setHideLost(e.target.checked)} />
          Hide Lost column
        </label>
        <label className="muted-text" style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          <input type="checkbox" checked={!hideChurned} onChange={(e) => setHideChurned(!e.target.checked)} />
          Show Churned ({churnedLeads.length})
        </label>
      </div>
      <div className="board">
        {visibleStages.map((stage) => {
          const col = filtered.filter((l) => l.stage === stage);
          return (
            <StageColumn key={stage} stage={stage} leads={col} muted={stage === 'Lost'}>
              {col.map((lead) => (
                <LeadCard
                  key={lead.id}
                  lead={lead}
                  profiles={profiles}
                  onOpenLead={onOpenLead}
                  onMoveStage={requestMove}
                  today={today}
                  canWrite={canWrite}
                />
              ))}
            </StageColumn>
          );
        })}
        {hideLost && (
          <div className="board-col muted" style={{ textAlign: 'center' }}>
            <button className="btn btn-sm" onClick={() => setHideLost(false)}>
              Show Lost ({lostLeads.length})
            </button>
          </div>
        )}
        {!hideChurned && (
          <StageColumn stage="Churned" leads={churnedLeads} muted>
            {churnedLeads.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                profiles={profiles}
                onOpenLead={onOpenLead}
                onMoveStage={requestMove}
                today={today}
                canWrite={canWrite}
              />
            ))}
          </StageColumn>
        )}
      </div>

      {pendingLost && (
        <LostReasonModal
          onCancel={() => setPendingLost(null)}
          onConfirm={(code, note) => {
            const { lead, toStage } = pendingLost;
            setPendingLost(null);
            void moveStage(lead, toStage, { lost: { code, note } });
          }}
        />
      )}

      {pendingChurn && (
        <ChurnModal
          leadName={pendingChurn.lead.full_name}
          onCancel={() => setPendingChurn(null)}
          onConfirm={(reason, note) => {
            const { lead } = pendingChurn;
            setPendingChurn(null);
            const combined = [reason, note].filter(Boolean).join(' — ');
            void moveStage(lead, 'Churned', { churnReason: combined });
          }}
        />
      )}
    </DndContext>
  );
}
