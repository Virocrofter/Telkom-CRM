// Pure helpers for the Meta lead simulator UI (unit-testable).
import type { MessageLog } from '../types';
import { formatErrorMessage } from './errors';

export type IngestOutcome = 'created' | 'repeat_enquiry' | 'duplicate_event';

export interface IngestResult {
  outcome: IngestOutcome;
  inserted: boolean;
  lead_id?: string;
  full_name?: string;
  phone?: string;
  is_repeat_enquiry?: boolean;
  whatsapp_queued?: boolean;
  message_log_id?: string | null;
  message?: string;
}

export const RUN_0003_MESSAGE =
  'Run supabase/migrations/0003_ingest_pipeline.sql in the Supabase SQL Editor first.';

/** Map an RPC error to a friendly message; PGRST202 (missing function) -> run-0003 hint. */
export function mapIngestError(err: unknown): string {
  const anyErr = err as { code?: string; message?: string };
  if (anyErr?.code === 'PGRST202' || /ingest_lead_event/.test(anyErr?.message ?? '')) {
    return RUN_0003_MESSAGE;
  }
  return formatErrorMessage(err);
}

export interface OutcomeLabels {
  title: string;
  badge: 'success' | 'warning' | 'muted';
}

export function outcomeLabels(result: IngestResult): OutcomeLabels {
  switch (result.outcome) {
    case 'created':
      return { title: 'New lead created', badge: 'success' };
    case 'repeat_enquiry':
      return { title: 'Repeat enquiry — auto WhatsApp suppressed', badge: 'warning' };
    case 'duplicate_event':
    default:
      return { title: 'Duplicate event ignored — no second lead, no second message', badge: 'muted' };
  }
}

/** One-line WhatsApp state summary shown on the outcome card. */
export function whatsappSummary(result: IngestResult): string {
  if (result.outcome === 'duplicate_event') {
    return 'No WhatsApp action (event already processed).';
  }
  if (result.outcome === 'repeat_enquiry' || !result.whatsapp_queued) {
    return 'Simulated welcome WhatsApp suppressed (repeat phone or no number).';
  }
  return 'Simulated welcome WhatsApp queued — provider = simulation, not a real WhatsApp send.';
}

/** Short human code for a lead id, e.g. "a3f9…c210". */
export function shortLeadId(id: string | undefined): string {
  if (!id) return '';
  return id.length <= 12 ? id : `${id.slice(0, 6)}…${id.slice(-4)}`;
}

/** Label/tag for a message_log row based on provider. */
export function providerTag(m: Pick<MessageLog, 'provider'>): string | null {
  return m.provider === 'simulation' ? 'Simulated — not sent via WhatsApp' : null;
}

/** Badge label + tooltip for repeat-enquiry leads. */
export const REPEAT_BADGE_LABEL = 'Repeat enquiry';
export const REPEAT_BADGE_TITLE =
  'This phone number already exists in the CRM. On ingestion the automated welcome WhatsApp was suppressed.';
