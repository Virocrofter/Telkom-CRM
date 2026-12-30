import { useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQuery } from '@tanstack/react-query';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { formatErrorMessage } from './lib/errors';
import { qk, useDemoMode, useLeads, useProfiles, useRealtimeLeads } from './lib/queries';
import { canSimulate, canViewTeam, canWriteLeads } from './lib/permissions';
import { parseCsvFile, type CsvTable } from './lib/csv';
import { SOURCES, type Lead, type Stage } from './types';
import Login from './components/Login';
import SetupScreen from './components/SetupScreen';
import PipelineBoard from './components/PipelineBoard';
import LeadsTable from './components/LeadsTable';
import Dashboard from './components/Dashboard';
import LeadDrawer from './components/LeadDrawer';
import ImportModal from './components/ImportModal';
import SimulateLeadModal from './components/SimulateLeadModal';
import TeamView from './components/TeamView';

type View = 'pipeline' | 'leads' | 'dashboard' | 'team';
type DrawerState = { mode: 'new' } | { mode: 'edit'; lead: Lead } | null;

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [view, setView] = useState<View>('pipeline');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('All');
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [pendingLost, setPendingLost] = useState<{ lead: Lead; toStage: Stage } | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [csvTable, setCsvTable] = useState<CsvTable | null>(null);
  const [showSimulate, setShowSimulate] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  function toast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 5000);
  }

  if (!isSupabaseConfigured) return <SetupScreen />;
  if (!authReady) return <div className="center-screen"><p className="muted-text">Loading…</p></div>;
  if (!session) return <Login />;
  return (
    <Shell
      session={session}
      view={view}
      setView={setView}
      search={search}
      setSearch={setSearch}
      sourceFilter={sourceFilter}
      setSourceFilter={setSourceFilter}
      drawer={drawer}
      setDrawer={setDrawer}
      csvTable={csvTable}
      setCsvTable={setCsvTable}
      showSimulate={showSimulate}
      setShowSimulate={setShowSimulate}
      pendingLost={pendingLost}
      setPendingLost={setPendingLost}
      toast={toast}
      toastMsg={toastMsg}
    />
  );
}

function Shell({ session, view, setView, search, setSearch, sourceFilter, setSourceFilter, drawer, setDrawer, csvTable, setCsvTable, showSimulate, setShowSimulate, pendingLost, setPendingLost, toast, toastMsg }: {
  session: Session;
  view: View;
  setView: (v: View) => void;
  search: string;
  setSearch: (s: string) => void;
  sourceFilter: string;
  setSourceFilter: (s: string) => void;
  drawer: DrawerState;
  setDrawer: (d: DrawerState) => void;
  csvTable: CsvTable | null;
  setCsvTable: (t: CsvTable | null) => void;
  showSimulate: boolean;
  setShowSimulate: (v: boolean) => void;
  pendingLost: { lead: Lead; toStage: Stage } | null;
  setPendingLost: (v: { lead: Lead; toStage: Stage } | null) => void;
  toast: (m: string) => void;
  toastMsg: string;
}) {
  const { data: profile, isLoading: profileLoading, error: profileError } = useQuery({
    queryKey: [...qk.profiles, 'me', session.user.id],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .single();
      if (error) throw new Error(error.message);
      return data;
    },
    retry: false,
  });

  const { data: leads } = useLeads();
  const { data: profiles } = useProfiles();
  const { data: demoMode } = useDemoMode();
  useRealtimeLeads();
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function signOut() {
    await supabase!.auth.signOut();
  }

  if (profileLoading) return <div className="center-screen"><p className="muted-text">Loading profile…</p></div>;

  if (profileError || !profile) {
    const sql = `insert into public.profiles (id, full_name, role)\nvalues ('${session.user.id}', 'Admin', 'admin');`;
    return (
      <div className="center-screen">
        <div className="panel">
          <h2>Profile not provisioned yet</h2>
          <p className="muted-text">
            Your login works, but there is no staff profile row for your account. Ask an admin to
            run this once in the Supabase SQL Editor, then refresh this page:
          </p>
          <pre className="sql-snippet">{sql}</pre>
          <button className="btn" onClick={() => window.location.reload()}>Refresh</button>
          <button className="btn" style={{ marginLeft: '0.5rem' }} onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }

  const openLead = (lead: Lead) => setDrawer({ mode: 'edit', lead });
  const existingPhoneKeys = new Set(
    (leads ?? []).map((l) => l.phone_key).filter((k): k is string => !!k),
  );
  const myRole = profile.role;
  const canWrite = canWriteLeads(myRole);
  const simulateVisible = canSimulate(myRole) && (demoMode?.enabled ?? true);

  async function handleFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setCsvTable(await parseCsvFile(file));
    } catch (err) {
      toast(`Could not read file: ${formatErrorMessage(err)}`);
    }
  }

  return (
    <>
      <header className="app-header">
        <h1>Telekoms Wireless <span className="accent">— Lead &amp; Install CRM</span></h1>
        <nav className="header-nav">
          {(['pipeline', 'leads', 'dashboard'] as View[]).map((v) => (
            <button key={v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>
              {v === 'pipeline' ? 'Pipeline' : v === 'leads' ? 'Leads' : 'Dashboard'}
            </button>
          ))}
          {canViewTeam(myRole) && (
            <button className={view === 'team' ? 'active' : ''} onClick={() => setView('team')}>Team</button>
          )}
        </nav>
        <div className="header-actions">
          {canWrite && (
            <button className="btn btn-primary btn-sm" onClick={() => setDrawer({ mode: 'new' })}>New lead</button>
          )}
          {canWrite && (
            <button className="btn btn-ghost-dark btn-sm" onClick={() => fileInputRef.current?.click()}>Import CSV</button>
          )}
          {simulateVisible && (
            <button className="btn btn-ghost-dark btn-sm" onClick={() => setShowSimulate(true)}>Simulate Meta lead</button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.txt"
            style={{ display: 'none' }}
            onChange={handleFileChosen}
          />
          <span className="header-user">{session.user.email}</span>
          <button className="btn btn-ghost-dark btn-sm" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {view !== 'dashboard' && (
        <div className="toolbar">
          <input
            type="search"
            placeholder="Search name, phone, suburb, campaign…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} aria-label="Filter by source">
            <option value="All">All sources</option>
            {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      )}

      {view === 'pipeline' && (
        <PipelineBoard
          leads={leads ?? []}
          profiles={profiles ?? []}
          search={search}
          sourceFilter={sourceFilter}
          toast={toast}
          onOpenLead={openLead}
          canWrite={canWrite}
          pendingLost={pendingLost}
          setPendingLost={setPendingLost}
        />
      )}
      {view === 'leads' && (
        <LeadsTable search={search} sourceFilter={sourceFilter} onOpenLead={openLead} />
      )}
      {view === 'dashboard' && <Dashboard leads={leads ?? []} role={myRole} toast={toast} />}
      {view === 'team' && canViewTeam(myRole) && <TeamView myRole={myRole} toast={toast} />}

      {drawer && (
        <LeadDrawer
          lead={drawer.mode === 'edit' ? drawer.lead : null}
          profiles={profiles ?? []}
          onClose={() => setDrawer(null)}
          toast={toast}
          canWrite={canWrite}
        />
      )}

      {csvTable && (
        <ImportModal
          table={csvTable}
          existingPhoneKeys={existingPhoneKeys}
          onClose={() => setCsvTable(null)}
          toast={toast}
        />
      )}

      {showSimulate && <SimulateLeadModal onClose={() => setShowSimulate(false)} />}

      {toastMsg && (
        <div className="modal-overlay" style={{ background: 'transparent', pointerEvents: 'none', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div className="panel" style={{ width: 'auto', padding: '0.6rem 1rem', pointerEvents: 'auto' }}>{toastMsg}</div>
        </div>
      )}
    </>
  );
}
