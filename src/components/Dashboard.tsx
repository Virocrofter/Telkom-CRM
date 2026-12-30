import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { formatErrorMessage } from '../lib/errors';
import { qk, useAdSpend } from '../lib/queries';
import {
  activatedInPeriod, activeCustomers, churnedInPeriod, costPerActivation, costPerLead, dueToday,
  filterLeadsInPeriod, filterSpendInPeriod, installsBooked, lostReasonBreakdown,
  monthlyRecurringValue, overdueFollowUps, resolveRange, sourceBreakdown, sumSpend,
  winRate, type PresetRange,
} from '../lib/metrics';
import { toDateStr, type Lead, type Role } from '../types';

const RAND = (n: number) => `R${n.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Dashboard({ leads, role, toast }: { leads: Lead[]; role: Role; toast: (m: string) => void }) {
  const { data: adSpend } = useAdSpend();
  const qc = useQueryClient();
  const today = toDateStr(new Date());
  const [preset, setPreset] = useState<PresetRange>('this_month');
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);
  const [campaignFilter, setCampaignFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [date, setDate] = useState(today);
  const [spendCampaign, setSpendCampaign] = useState('');
  const [amount, setAmount] = useState('');
  const [savingSpend, setSavingSpend] = useState(false);

  const range = useMemo(
    () => resolveRange(preset, new Date(`${today}T00:00:00Z`), { from: customFrom, to: customTo }),
    [preset, today, customFrom, customTo],
  );

  const campaigns = useMemo(
    () => [...new Set(leads.map((l) => l.campaign).filter(Boolean))].sort(),
    [leads],
  );
  const sources = useMemo(() => [...new Set(leads.map((l) => l.source))].sort(), [leads]);

  const periodLeads = useMemo(
    () => filterLeadsInPeriod(leads, range, campaignFilter, sourceFilter),
    [leads, range, campaignFilter, sourceFilter],
  );
  const periodSpendRows = useMemo(
    () => filterSpendInPeriod(adSpend ?? [], range, campaignFilter),
    [adSpend, range, campaignFilter],
  );
  const spendTotal = sumSpend(periodSpendRows);
  const metaLeadsInPeriod = periodLeads.filter((l) => l.source === 'Meta ad').length;
  const activated = useMemo(() => activatedInPeriod(periodLeads, range), [periodLeads, range]);
  const cpl = costPerLead(spendTotal, periodLeads, sourceFilter);
  const cpa = costPerActivation(spendTotal, activated);
  const wr = winRate(periodLeads);
  const churned = useMemo(() => churnedInPeriod(leads, range), [leads, range]);
  const lostReasons = useMemo(() => lostReasonBreakdown(periodLeads), [periodLeads]);
  const bySource = useMemo(() => sourceBreakdown(periodLeads), [periodLeads]);

  // Snapshot (live backlog, ignores date filter)
  const overdue = overdueFollowUps(leads, today).length;
  const due = dueToday(leads, today).length;
  const installs = installsBooked(leads);
  const active = activeCustomers(leads);
  const mrr = monthlyRecurringValue(active);

  const canEditSpend = role === 'admin' || role === 'manager';

  async function addSpend(e: React.FormEvent) {
    e.preventDefault();
    setSavingSpend(true);
    const { error } = await supabase!.from('ad_spend_daily').upsert(
      { spend_date: date, campaign: spendCampaign.trim() || 'General', amount: Number(amount) || 0 },
      { onConflict: 'spend_date,campaign' },
    );
    setSavingSpend(false);
    if (error) toast(`Save failed: ${formatErrorMessage(error)}`);
    else {
      toast('Spend saved (overwrites any existing amount for that day + campaign).');
      setAmount('');
      qc.invalidateQueries({ queryKey: qk.adSpend });
    }
  }

  return (
    <div className="page">
      <div className="toolbar" style={{ padding: 0, marginBottom: '0.75rem' }}>
        <select value={preset} onChange={(e) => setPreset(e.target.value as PresetRange)} aria-label="Date range">
          <option value="this_month">This month</option>
          <option value="last_30">Last 30 days</option>
          <option value="today">Today</option>
          <option value="last_month">Last month</option>
          <option value="all_time">All time</option>
          <option value="custom">Custom range</option>
        </select>
        {preset === 'custom' && (
          <>
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} aria-label="From" />
            <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} aria-label="To" />
          </>
        )}
        <select value={campaignFilter} onChange={(e) => setCampaignFilter(e.target.value)} aria-label="Campaign">
          <option value="">All campaigns</option>
          {campaigns.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {sources.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <span className="muted-text">{range.from} → {range.to}</span>
      </div>

      <h3>Period metrics <span className="muted-text">({range.from} → {range.to})</span></h3>
      <div className="cards-grid">
        <div className="kpi-card"><div className="kpi-label">New leads created in period</div><div className="kpi-value">{periodLeads.length}</div></div>
        <div className="kpi-card"><div className="kpi-label">Meta leads in period</div><div className="kpi-value">{metaLeadsInPeriod}</div></div>
        <div className="kpi-card"><div className="kpi-label">Ad spend in period</div><div className="kpi-value">{RAND(spendTotal)}</div></div>
        <div className="kpi-card">
          <div className="kpi-label">Cost per lead</div>
          <div className="kpi-value">{cpl !== null ? RAND(cpl) : 'n/a'}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Cost per Meta customer activated</div>
          <div className="kpi-value">{cpa !== null ? RAND(cpa) : 'n/a'}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Win rate (period)</div>
          <div className="kpi-value">{wr === 'n/a' ? 'n/a' : `${(wr * 100).toFixed(1)}%`}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Churned in period</div>
          <div className="kpi-value">{churned.length}</div>
        </div>
      </div>
      <p className="muted-text">
        Win rate = Active leads created in period ÷ (Active + Lost created in period). CPL uses all matching new leads;
        it is only shown when the source filter is “All sources” or “Meta ad”, so spend and leads stay comparable.
        Activation date uses activated_at, falling back to created_at for legacy Active leads without one.
      </p>

      <h3>Current pipeline snapshot <span className="muted-text">(live backlog, unaffected by date filter)</span></h3>
      <div className="cards-grid">
        <div className="kpi-card"><div className="kpi-label">Overdue follow-ups</div><div className="kpi-value">{overdue}</div></div>
        <div className="kpi-card"><div className="kpi-label">Follow-ups due today</div><div className="kpi-value">{due}</div></div>
        <div className="kpi-card"><div className="kpi-label">Installs currently booked</div><div className="kpi-value">{installs}</div></div>
        <div className="kpi-card"><div className="kpi-label">Active customers now</div><div className="kpi-value">{active.length}</div></div>
        <div className="kpi-card"><div className="kpi-label">Monthly recurring value now</div><div className="kpi-value">{RAND(mrr)}</div></div>
      </div>

      <div className="panel" style={{ width: '100%', maxWidth: 640, marginBottom: '1.25rem' }}>
        <h3>Lost reasons (period)</h3>
        {lostReasons.length === 0 && <p className="muted-text">No lost leads created in this period.</p>}
        {lostReasons.map(({ reason, count }) => (
          <div className="stage-bar" key={reason}>
            <span style={{ width: 140 }}>{reason}</span>
            <div className="bar-track"><div className="bar-fill" style={{ width: `${(count / Math.max(1, lostReasons[0].count)) * 100}%` }} /></div>
            <span>{count}</span>
          </div>
        ))}
      </div>

      <div className="panel" style={{ width: '100%', maxWidth: 640, marginBottom: '1.25rem' }}>
        <h3>Leads by source (period)</h3>
        {bySource.length === 0 && <p className="muted-text">No leads created in this period.</p>}
        {bySource.map(({ source, count }) => (
          <div className="stage-bar" key={source}>
            <span style={{ width: 140 }}>{source}</span>
            <div className="bar-track"><div className="bar-fill" style={{ width: `${(count / Math.max(1, bySource[0].count)) * 100}%` }} /></div>
            <span>{count}</span>
          </div>
        ))}
      </div>

      <div className="panel" style={{ width: '100%', maxWidth: 640 }}>
        <h3>Ad spend (daily entries)</h3>
        {canEditSpend ? (
          <>
            <p className="muted-text">
              Entering a day + campaign that already exists <strong>overwrites</strong> that row's amount.
            </p>
            <form onSubmit={addSpend} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              <input placeholder="Campaign" value={spendCampaign} onChange={(e) => setSpendCampaign(e.target.value)} />
              <input placeholder="Amount (R)" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required style={{ width: 120 }} />
              <button className="btn btn-primary" type="submit" disabled={savingSpend}>
                {savingSpend ? 'Saving…' : 'Save spend'}
              </button>
            </form>
          </>
        ) : (
          <p className="muted-text">Only managers and admins can enter ad spend.</p>
        )}
        {periodSpendRows.length > 0 && (
          <table className="leads-table" style={{ marginTop: '0.75rem' }}>
            <thead><tr><th>Date</th><th>Campaign</th><th>Amount</th></tr></thead>
            <tbody>
              {periodSpendRows.map((r) => (
                <tr key={r.id}><td>{r.spend_date}</td><td>{r.campaign}</td><td>{RAND(Number(r.amount))}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        {periodSpendRows.length === 0 && <p className="muted-text">No spend recorded for the selected period{campaignFilter ? ` and campaign “${campaignFilter}”` : ''}.</p>}
        <p className="muted-text" style={{ marginTop: '0.75rem' }}>
          Totals respect the selected period{campaignFilter ? ' and campaign filter' : ''} (date-filtered CPL basis — replaces the Batch 1 all-time estimate).
        </p>
      </div>
    </div>
  );
}
