import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { qk, useAdSpend } from '../lib/queries';
import { STAGES, toDateStr } from '../types';

export default function Dashboard({ leads, toast }: { leads: import('../types').Lead[]; toast: (m: string) => void }) {
  const { data: adSpend } = useAdSpend();
  const qc = useQueryClient();
  const today = toDateStr(new Date());
  const [date, setDate] = useState(today);
  const [campaign, setCampaign] = useState('');
  const [amount, setAmount] = useState('');
  const [savingSpend, setSavingSpend] = useState(false);

  const open = leads.filter((l) => l.stage !== 'Lost');
  const overdue = open.filter((l) => l.next_follow_up && l.next_follow_up < today).length;
  const dueToday = open.filter((l) => l.next_follow_up === today).length;
  const installs = leads.filter((l) => l.stage === 'Install booked').length;
  const active = leads.filter((l) => l.stage === 'Active');
  const mrr = active.reduce((sum, l) => sum + (Number(l.monthly_value) || 0), 0);
  const stageCounts = STAGES.map((s) => ({ stage: s, count: leads.filter((l) => l.stage === s).length }));
  const maxCount = Math.max(1, ...stageCounts.map((s) => s.count));

  const totalSpend = (adSpend ?? []).reduce((s, r) => s + Number(r.amount), 0);
  const metaLeads = leads.filter((l) => l.source === 'Meta ad').length;
  const cpl = metaLeads > 0 ? totalSpend / metaLeads : null;

  async function addSpend(e: React.FormEvent) {
    e.preventDefault();
    setSavingSpend(true);
    const { error } = await supabase!.from('ad_spend_daily').insert({
      spend_date: date,
      campaign: campaign.trim() || 'General',
      amount: Number(amount) || 0,
    });
    setSavingSpend(false);
    if (error) toast(`Save failed: ${error.message}`);
    else {
      toast('Spend recorded.');
      setAmount('');
      qc.invalidateQueries({ queryKey: qk.adSpend });
    }
  }

  return (
    <div className="page">
      <div className="cards-grid">
        <div className="kpi-card"><div className="kpi-label">Total open leads</div><div className="kpi-value">{open.length}</div></div>
        <div className="kpi-card"><div className="kpi-label">Overdue follow-ups</div><div className="kpi-value">{overdue}</div></div>
        <div className="kpi-card"><div className="kpi-label">Follow-ups due today</div><div className="kpi-value">{dueToday}</div></div>
        <div className="kpi-card"><div className="kpi-label">Installs booked</div><div className="kpi-value">{installs}</div></div>
        <div className="kpi-card"><div className="kpi-label">Active customers</div><div className="kpi-value">{active.length}</div></div>
        <div className="kpi-card"><div className="kpi-label">Monthly recurring value</div><div className="kpi-value">R{mrr.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div></div>
      </div>

      <div className="panel" style={{ width: '100%', maxWidth: 640, marginBottom: '1.25rem' }}>
        <h3>Leads per stage</h3>
        {stageCounts.map(({ stage, count }) => (
          <div className="stage-bar" key={stage}>
            <span style={{ width: 120 }}>{stage}</span>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${(count / maxCount) * 100}%` }} />
            </div>
            <span>{count}</span>
          </div>
        ))}
      </div>

      <div className="panel" style={{ width: '100%', maxWidth: 640 }}>
        <h3>Ad spend (daily entries)</h3>
        <p className="muted-text">
          All staff can add entries in this prototype. Totals below are an all-time recorded spend
          basis (date-filtered CPL coming in Batch 2).
        </p>
        <form onSubmit={addSpend} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          <input placeholder="Campaign" value={campaign} onChange={(e) => setCampaign(e.target.value)} />
          <input placeholder="Amount (R)" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required style={{ width: 120 }} />
          <button className="btn btn-primary" type="submit" disabled={savingSpend}>
            {savingSpend ? 'Saving…' : 'Add spend'}
          </button>
        </form>
        <p><strong>All-time recorded spend:</strong> R{totalSpend.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}</p>
        <p><strong>Meta ad leads (all time):</strong> {metaLeads}</p>
        <p><strong>Cost per Meta lead:</strong> {cpl !== null ? `R${cpl.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}</p>
      </div>
    </div>
  );
}
