// Pure metric calculation helpers (unit-testable, no DOM/Supabase).
import type { AdSpendDaily, Lead } from '../types';

export interface DateRange {
  from: string; // inclusive, YYYY-MM-DD
  to: string;   // inclusive, YYYY-MM-DD
}

export type PresetRange = 'this_month' | 'last_30' | 'today' | 'last_month' | 'all_time' | 'custom';

export function resolveRange(preset: PresetRange, today: Date, custom?: { from: string; to: string }): DateRange {
  const d = (dt: Date) => dt.toISOString().slice(0, 10);
  const startOfToday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  switch (preset) {
    case 'today':
      return { from: d(startOfToday), to: d(startOfToday) };
    case 'last_30': {
      const from = new Date(startOfToday);
      from.setUTCDate(from.getUTCDate() - 29);
      return { from: d(from), to: d(startOfToday) };
    }
    case 'last_month': {
      const from = new Date(Date.UTC(startOfToday.getUTCFullYear(), startOfToday.getUTCMonth() - 1, 1));
      const to = new Date(Date.UTC(startOfToday.getUTCFullYear(), startOfToday.getUTCMonth(), 0));
      return { from: d(from), to: d(to) };
    }
    case 'all_time':
      return { from: '0001-01-01', to: '9999-12-31' };
    case 'custom':
      return custom ?? { from: d(startOfToday), to: d(startOfToday) };
    case 'this_month':
    default: {
      const from = new Date(Date.UTC(startOfToday.getUTCFullYear(), startOfToday.getUTCMonth(), 1));
      return { from: d(from), to: d(startOfToday) };
    }
  }
}

/** Leads created inside the date range (campaign/source filters optional). */
export function filterLeadsInPeriod(
  leads: Lead[],
  range: DateRange,
  campaign: string,   // '' = all campaigns
  source: string,     // '' = all sources
): Lead[] {
  return leads.filter((l) => {
    if (l.deleted_at) return false;
    const day = (l.created_at ?? '').slice(0, 10);
    if (day < range.from || day > range.to) return false;
    if (campaign && l.campaign !== campaign) return false;
    if (source && l.source !== source) return false;
    return true;
  });
}

/** Ad spend rows inside the date range; campaign filter applied when non-empty. */
export function filterSpendInPeriod(spend: AdSpendDaily[], range: DateRange, campaign: string): AdSpendDaily[] {
  return spend.filter((r) => {
    if (r.spend_date < range.from || r.spend_date > range.to) return false;
    if (campaign && r.campaign !== campaign) return false;
    return true;
  });
}

export function sumSpend(rows: AdSpendDaily[]): number {
  return rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
}

/**
 * Cost per lead. Only meaningful when the lead filter is Meta-consistent
 * (source 'Meta ad' or no source filter) — otherwise returns null and the
 * UI must explain the basis instead of showing a mixed number.
 */
export function costPerLead(spend: number, leadsInPeriod: Lead[], sourceFilter: string): number | null {
  if (sourceFilter && sourceFilter !== 'Meta ad') return null;
  if (leadsInPeriod.length === 0) return null;
  return spend / leadsInPeriod.length;
}

/**
 * Cost per Meta customer activated in period: spend ÷ leads activated in period.
 * Activated-at fallback: when activated_at is null for a legacy Active lead,
 * its created_at is used (documented rule).
 */
export function costPerActivation(spend: number, activated: Lead[]): number | null {
  if (activated.length === 0) return null;
  return spend / activated.length;
}

export function activatedInPeriod(leadsInPeriod: Lead[], range: DateRange): Lead[] {
  return leadsInPeriod.filter((l) => {
    if (l.stage !== 'Active') return false;
    const act = l.activated_at ?? l.created_at;
    const day = (act ?? '').slice(0, 10);
    return day >= range.from && day <= range.to;
  });
}

/** Win rate: Active created in period ÷ (Active + Lost created in period). 'n/a' when denominator 0. */
export function winRate(leadsInPeriod: Lead[]): number | 'n/a' {
  const won = leadsInPeriod.filter((l) => l.stage === 'Active').length;
  const lost = leadsInPeriod.filter((l) => l.stage === 'Lost').length;
  const denom = won + lost;
  if (denom === 0) return 'n/a';
  return won / denom;
}

/** Snapshot: overdue follow-ups (strictly < today, not Active/Lost/Churned). */
export function overdueFollowUps(leads: Lead[], today: string): Lead[] {
  return leads.filter(
    (l) => !l.deleted_at && l.next_follow_up && l.next_follow_up < today
      && l.stage !== 'Active' && l.stage !== 'Lost' && l.stage !== 'Churned',
  );
}

/** Snapshot: follow-ups due exactly today (not Active/Lost/Churned). */
export function dueToday(leads: Lead[], today: string): Lead[] {
  return leads.filter(
    (l) => !l.deleted_at && l.next_follow_up === today
      && l.stage !== 'Active' && l.stage !== 'Lost' && l.stage !== 'Churned',
  );
}

/**
 * Churned customers whose churn happened inside the period (churned_at).
 * Legacy rows without churned_at fall back to created_at for the date test
 * only when they are currently Churned.
 */
export function churnedInPeriod(leads: Lead[], range: DateRange): Lead[] {
  return leads.filter((l) => {
    if (l.deleted_at || l.stage !== 'Churned') return false;
    const day = (l.churned_at ?? l.created_at ?? '').slice(0, 10);
    return day >= range.from && day <= range.to;
  });
}

export function installsBooked(leads: Lead[]): number {
  return leads.filter((l) => !l.deleted_at && l.stage === 'Install booked').length;
}

export function activeCustomers(leads: Lead[]): Lead[] {
  return leads.filter((l) => !l.deleted_at && l.stage === 'Active');
}

export function monthlyRecurringValue(active: Lead[]): number {
  return active.reduce((s, l) => s + (Number(l.monthly_value) || 0), 0);
}

/** Lost-reason breakdown for Lost leads created in period (excludes empty codes). */
export function lostReasonBreakdown(leadsInPeriod: Lead[]): { reason: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const l of leadsInPeriod) {
    if (l.stage !== 'Lost' || !l.lost_reason_code) continue;
    counts.set(l.lost_reason_code, (counts.get(l.lost_reason_code) ?? 0) + 1);
  }
  return [...counts.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}

/** Leads-by-source breakdown for the period. */
export function sourceBreakdown(leadsInPeriod: Lead[]): { source: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const l of leadsInPeriod) {
    counts.set(l.source, (counts.get(l.source) ?? 0) + 1);
  }
  return [...counts.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count);
}
