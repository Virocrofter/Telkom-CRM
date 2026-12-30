export type Role = 'admin' | 'manager' | 'agent' | 'viewer';

export const ROLES: readonly Role[] = ['admin', 'manager', 'agent', 'viewer'];

export interface Profile {
  id: string;
  full_name: string;
  role: Role;
  active: boolean;
  phone: string;
  created_at: string;
}

export interface Lead {
  id: string;
  leadgen_id: string | null;
  full_name: string;
  phone: string;
  phone_key: string | null;
  email: string;
  suburb: string;
  package: string;
  source: Source;
  campaign: string;
  stage: Stage;
  coverage: Coverage;
  monthly_value: number | null;
  install_date: string | null;
  next_follow_up: string | null;
  lost_reason_code: string;
  lost_reason_note: string;
  assigned_to: string | null;
  last_contacted_at: string | null;
  first_response_at: string | null;
  activated_at: string | null;
  created_by: string | null;
  deleted_at: string | null;
  is_repeat_enquiry: boolean;
  churned_at: string | null;
  churn_reason: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface Note {
  id: string;
  lead_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
}

export interface StageEvent {
  id: string;
  lead_id: string;
  from_stage: string | null;
  to_stage: string;
  changed_by: string | null;
  actor_label: string;
  created_at: string;
}

export interface AdSpendDaily {
  id: string;
  spend_date: string;
  campaign: string;
  amount: number;
  created_at: string;
}

export interface MessageLog {
  id: string;
  lead_id: string;
  direction: 'inbound' | 'outbound';
  provider: string;
  provider_message_id: string | null;
  template_name: string;
  status: 'queued' | 'accepted' | 'sent' | 'delivered' | 'read' | 'failed';
  error_text: string;
  created_at: string;
  updated_at: string;
}

export const STAGES = [
  'New lead',
  'Contacted',
  'Coverage checked',
  'Quote sent',
  'Install booked',
  'Active',
  'Lost',
] as const;

/** All stages allowed by the DB check constraint (includes Churned). */
export const ALL_STAGES = [...STAGES, 'Churned'] as const;

export type Stage = (typeof ALL_STAGES)[number];
export type BoardStage = (typeof STAGES)[number];

export const SOURCES = [
  'Meta ad',
  'WhatsApp',
  'Referral',
  'Walk-in',
  'Website',
  'Other',
] as const;

export type Source = (typeof SOURCES)[number];

export const COVERAGES = ['Unknown', 'Covered', 'Not covered'] as const;
export type Coverage = (typeof COVERAGES)[number];

export const LOST_REASONS = [
  'Price',
  'No coverage',
  'Competitor',
  'No response',
  'Slow follow-up',
  'Changed mind',
  'Other',
] as const;

export function normalisePhone(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  if (/^0[0-9]{9,}$/.test(digits)) return '27' + digits.slice(1);
  return digits;
}

export function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}
