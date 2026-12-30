import { describe, expect, it } from 'vitest';
import {
  activatedInPeriod, activeCustomers, costPerActivation, costPerLead, dueToday,
  filterLeadsInPeriod, filterSpendInPeriod, monthlyRecurringValue, overdueFollowUps,
  resolveRange, sumSpend, winRate, churnedInPeriod,
} from './metrics';
import type { AdSpendDaily, Lead } from '../types';

function lead(partial: Partial<Lead>): Lead {
  return {
    id: partial.id ?? Math.random().toString(36).slice(2),
    deleted_at: null,
    created_at: '2026-12-15T10:00:00Z',
    stage: 'New lead',
    source: 'Meta ad',
    campaign: '',
    next_follow_up: null,
    monthly_value: null,
    activated_at: null,
    lost_reason_code: '',
    ...partial,
  } as Lead;
}

const spend = (d: string, amt: number, c = ''): AdSpendDaily =>
  ({ id: d + amt, spend_date: d, campaign: c, amount: amt, created_at: d });

describe('resolveRange', () => {
  const today = new Date('2026-12-30T12:00:00Z');
  it('this_month starts on the 1st and ends today', () => {
    expect(resolveRange('this_month', today)).toEqual({ from: '2026-12-01', to: '2026-12-30' });
  });
  it('today', () => {
    expect(resolveRange('today', today)).toEqual({ from: '2026-12-30', to: '2026-12-30' });
  });
  it('last_month spans the previous calendar month', () => {
    expect(resolveRange('last_month', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
  it('last_30 covers 30 days ending today', () => {
    const r = resolveRange('last_30', today);
    expect(r.from).toBe('2026-12-01');
    expect(r.to).toBe('2026-12-30');
  });
});

describe('filterLeadsInPeriod', () => {
  const leads = [
    lead({ id: 'in', created_at: '2026-12-10T00:00:00Z' }),
    lead({ id: 'out', created_at: '2026-11-10T00:00:00Z' }),
    lead({ id: 'deleted', created_at: '2026-12-10T00:00:00Z', deleted_at: '2026-12-20T00:00:00Z' }),
    lead({ id: 'wa', created_at: '2026-12-10T00:00:00Z', source: 'WhatsApp' }),
  ];
  it('filters by range and excludes deleted', () => {
    const r = filterLeadsInPeriod(leads, { from: '2026-12-01', to: '2026-12-31' }, '', '');
    expect(r.map((l) => l.id).sort()).toEqual(['in', 'wa']);
  });
  it('filters by source', () => {
    const r = filterLeadsInPeriod(leads, { from: '2026-12-01', to: '2026-12-31' }, '', 'WhatsApp');
    expect(r.map((l) => l.id)).toEqual(['wa']);
  });
});

describe('spend + CPL', () => {
  const rows = [spend('2026-12-05', 300, 'A'), spend('2026-12-06', 200, 'B'), spend('2026-11-01', 999, 'A')];
  it('sums only in-period, campaign-matching rows', () => {
    expect(sumSpend(filterSpendInPeriod(rows, { from: '2026-12-01', to: '2026-12-31' }, 'A'))).toBe(300);
    expect(sumSpend(filterSpendInPeriod(rows, { from: '2026-12-01', to: '2026-12-31' }, ''))).toBe(500);
  });
  it('CPL = spend ÷ matching new leads', () => {
    const leads = [lead({}), lead({}), lead({})];
    expect(costPerLead(900, leads, '')).toBe(300);
  });
  it('CPL is null for non-Meta source filter or zero leads', () => {
    expect(costPerLead(900, [lead({})], 'WhatsApp')).toBeNull();
    expect(costPerLead(900, [], '')).toBeNull();
  });
  it('cost per activation uses activated count, null when none', () => {
    expect(costPerActivation(600, [lead({}), lead({})])).toBe(300);
    expect(costPerActivation(600, [])).toBeNull();
  });
});

describe('activatedInPeriod', () => {
  it('uses activated_at, falls back to created_at for legacy Active leads', () => {
    const leads = [
      lead({ stage: 'Active', activated_at: '2026-12-20T00:00:00Z' }),
      lead({ stage: 'Active', activated_at: null, created_at: '2026-12-05T00:00:00Z' }),
      lead({ stage: 'Active', activated_at: '2026-11-01T00:00:00Z' }),
      lead({ stage: 'Lost' }),
    ];
    const r = activatedInPeriod(leads, { from: '2026-12-01', to: '2026-12-31' });
    expect(r).toHaveLength(2);
  });
});

describe('winRate', () => {
  it('computes won ÷ (won + lost)', () => {
    const leads = [lead({ stage: 'Active' }), lead({ stage: 'Active' }), lead({ stage: 'Lost' }), lead({ stage: 'New lead' })];
    expect(winRate(leads)).toBeCloseTo(2 / 3);
  });
  it("returns 'n/a' when denominator is 0", () => {
    expect(winRate([lead({ stage: 'New lead' })])).toBe('n/a');
    expect(winRate([])).toBe('n/a');
  });
});

describe('follow-up snapshots', () => {
  const leads = [
    lead({ id: 'overdue', next_follow_up: '2026-12-29', stage: 'Contacted' }),
    lead({ id: 'today', next_follow_up: '2026-12-30', stage: 'Quote sent' }),
    lead({ id: 'active-excluded', next_follow_up: '2026-12-29', stage: 'Active' }),
    lead({ id: 'future', next_follow_up: '2027-01-02', stage: 'Contacted' }),
  ];
  it('overdue is strictly < today and excludes Active/Lost', () => {
    expect(overdueFollowUps(leads, '2026-12-30').map((l) => l.id)).toEqual(['overdue']);
  });
  it('due today is exactly = today', () => {
    expect(dueToday(leads, '2026-12-30').map((l) => l.id)).toEqual(['today']);
  });
});

describe('MRR', () => {
  it('sums monthly_value for Active only', () => {
    const leads = [
      lead({ stage: 'Active', monthly_value: 399 }),
      lead({ stage: 'Active', monthly_value: 601 }),
      lead({ stage: 'Quote sent', monthly_value: 999 }),
      lead({ stage: 'Active', monthly_value: null }),
    ];
    expect(monthlyRecurringValue(activeCustomers(leads))).toBe(1000);
  });
});

describe('Churned lifecycle', () => {
  it('moving Active -> Churned drops Active count and MRR', () => {
    const active = lead({ stage: 'Active', monthly_value: 500 });
    const churned = { ...active, stage: 'Churned' as const, churned_at: '2026-12-20T00:00:00Z' };
    expect(activeCustomers([churned])).toHaveLength(0);
    expect(monthlyRecurringValue(activeCustomers([churned]))).toBe(0);
    expect(activeCustomers([active])).toHaveLength(1);
  });

  it('Churned is NOT counted as Lost and does not affect the win-rate denominator', () => {
    const leads = [
      lead({ stage: 'Active' }),
      lead({ stage: 'Churned', churned_at: '2026-12-20T00:00:00Z' }),
    ];
    expect(winRate(leads)).toBe(1); // only Active counts; Churned excluded from won+lost
  });

  it('Churned leads are excluded from overdue and due-today follow-ups', () => {
    const leads = [
      lead({ id: 'c1', stage: 'Churned', next_follow_up: '2026-12-29', churned_at: '2026-12-20T00:00:00Z' }),
      lead({ id: 'c2', stage: 'Churned', next_follow_up: '2026-12-30', churned_at: '2026-12-20T00:00:00Z' }),
    ];
    expect(overdueFollowUps(leads, '2026-12-30')).toHaveLength(0);
    expect(dueToday(leads, '2026-12-30')).toHaveLength(0);
  });

  it('churnedInPeriod uses churned_at within the range', () => {
    const leads = [
      lead({ stage: 'Churned', churned_at: '2026-12-15T00:00:00Z' }),
      lead({ stage: 'Churned', churned_at: '2026-11-15T00:00:00Z' }),
      lead({ stage: 'Active' }),
      lead({ stage: 'Churned', churned_at: null, created_at: '2026-12-10T00:00:00Z' }), // legacy fallback
    ];
    const r = churnedInPeriod(leads, { from: '2026-12-01', to: '2026-12-31' });
    expect(r).toHaveLength(2);
  });
});
