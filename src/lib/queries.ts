import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabase } from './supabase';
import type { AdSpendDaily, Lead, MessageLog, Note, Profile, StageEvent } from '../types';

const PAGE_CHUNK = 1000;

/**
 * Paginated fetch-all: keeps calling fetcher(offset) with increasing offsets
 * until a chunk returns fewer than `chunk` rows. Guarantees no silent
 * truncation at the PostgREST max_rows limit.
 */
export async function fetchAllPages<T>(
  fetcher: (offset: number) => Promise<T[]>,
  chunk: number = PAGE_CHUNK,
): Promise<T[]> {
  const out: T[] = [];
  let offset = 0;
  for (;;) {
    const rows = await fetcher(offset);
    out.push(...rows);
    if (rows.length < chunk) return out;
    offset += chunk;
  }
}

/**
 * Build a PostgREST-safe search filter for leads (name, phone, suburb, campaign).
 * ilike patterns escape % _ and \; commas/parens are stripped because or()
 * filters treat them as syntax.
 */
export function leadsSearchOr(search: string): string | null {
  const cleaned = search.replace(/[(),]/g, ' ').trim();
  if (!cleaned) return null;
  const escaped = cleaned.replace(/[\\%_]/g, (c) => '\\' + c);
  const fields = ['full_name', 'phone', 'suburb', 'campaign'];
  return fields.map((f) => `${f}.ilike.*${escaped}*`).join(',');
}

export const qk = {
  leads: ['leads'] as const,
  leadsPage: (page: number, search: string, source: string) => ['leads-page', page, search, source] as const,
  profiles: ['profiles'] as const,
  notes: (leadId: string) => ['notes', leadId] as const,
  stageEvents: (leadId: string) => ['stage-events', leadId] as const,
  messageLog: (leadId: string) => ['message-log', leadId] as const,
  adSpend: ['ad-spend'] as const,
};

/** Fetch ALL non-deleted leads in deterministic order (created_at desc, id asc). */
export async function fetchAllLeads(): Promise<Lead[]> {
  return fetchAllPages<Lead>(async (offset) => {
    const { data } = await supabase!
      .from('leads')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + PAGE_CHUNK - 1);
    return (data ?? []) as Lead[];
  });
}

export function useLeads() {
  return useQuery({ queryKey: qk.leads, queryFn: fetchAllLeads });
}

export const LEADS_PAGE_SIZE = 50;

export interface LeadsPageResult {
  rows: Lead[];
  count: number;
}

/** Server-side paginated + filtered leads for the table view. */
export function useLeadsPage(page: number, search: string, sourceFilter: string) {
  return useQuery({
    queryKey: qk.leadsPage(page, search, sourceFilter),
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<LeadsPageResult> => {
      let query = supabase!
        .from('leads')
        .select('*', { count: 'exact' })
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true });
      if (sourceFilter !== 'All') query = query.eq('source', sourceFilter);
      const or = leadsSearchOr(search);
      if (or) query = query.or(or);
      const from = page * LEADS_PAGE_SIZE;
      const { data, count, error } = await query.range(from, from + LEADS_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      return { rows: (data ?? []) as Lead[], count: count ?? 0 };
    },
  });
}

export function useProfiles() {
  return useQuery({
    queryKey: qk.profiles,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('profiles')
        .select('id, full_name, role, active, phone, created_at')
        .eq('active', true)
        .order('full_name');
      if (error) throw new Error(error.message);
      return (data ?? []) as Profile[];
    },
  });
}

/** All profiles incl. deactivated — manager/admin only (RLS-gated). */
export function useAllProfiles() {
  return useQuery({
    queryKey: ['all-profiles'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('profiles')
        .select('id, full_name, role, active, phone, created_at')
        .order('full_name');
      if (error) throw new Error(error.message);
      return (data ?? []) as Profile[];
    },
  });
}

export interface DemoMode {
  enabled: boolean;
  needsMigration: boolean;
}

export function useDemoMode() {
  return useQuery({
    queryKey: ['demo-mode'],
    retry: false,
    queryFn: async (): Promise<DemoMode> => {
      const { data, error } = await supabase!
        .from('app_settings')
        .select('value')
        .eq('key', 'demo_mode')
        .maybeSingle();
      if (error) {
        if ((error as { code?: string }).code === 'PGRST202') {
          return { enabled: true, needsMigration: true };
        }
        // Non-destructive default when settings are unreadable.
        return { enabled: true, needsMigration: false };
      }
      const enabled = (data?.value as { enabled?: boolean } | null)?.enabled ?? true;
      return { enabled, needsMigration: false };
    },
  });
}

export function useSetDemoMode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p_enabled: boolean) => {
      const { error } = await supabase!.rpc('set_demo_mode', { p_enabled });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['demo-mode'] }),
  });
}

export function useNotes(leadId: string | null) {
  return useQuery({
    queryKey: qk.notes(leadId ?? ''),
    enabled: !!leadId,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('notes')
        .select('*')
        .eq('lead_id', leadId!)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as Note[];
    },
  });
}

export function useStageEvents(leadId: string | null) {
  return useQuery({
    queryKey: qk.stageEvents(leadId ?? ''),
    enabled: !!leadId,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('stage_events')
        .select('*')
        .eq('lead_id', leadId!)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return (data ?? []) as StageEvent[];
    },
  });
}

export interface MessageLogState {
  rows: MessageLog[];
  needsMigration: boolean;
}

export function useMessageLog(leadId: string | null) {
  return useQuery({
    queryKey: qk.messageLog(leadId ?? ''),
    enabled: !!leadId,
    retry: false,
    queryFn: async (): Promise<MessageLogState> => {
      const { data, error } = await supabase!
        .from('message_log')
        .select('*')
        .eq('lead_id', leadId!)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) {
        // 42P01 = relation does not exist (0002 migration not run yet)
        if ((error as { code?: string }).code === '42P01') {
          return { rows: [], needsMigration: true };
        }
        throw new Error(error.message);
      }
      return { rows: (data ?? []) as MessageLog[], needsMigration: false };
    },
  });
}

export function useAdSpend() {
  return useQuery({
    queryKey: qk.adSpend,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('ad_spend_daily')
        .select('*')
        .order('spend_date', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as AdSpendDaily[];
    },
  });
}

/** Subscribe to realtime changes; invalidates matching queries. */
export function useRealtimeLeads() {
  const qc = useQueryClient();
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const channel = client
      .channel('crm-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, () => {
        qc.invalidateQueries({ queryKey: qk.leads });
        qc.invalidateQueries({ queryKey: ['leads-page'] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stage_events' }, () => qc.invalidateQueries({ queryKey: ['stage-events'] }))
      .subscribe();
    return () => {
      client.removeChannel(channel);
    };
  }, [qc]);
}

export function useRealtimeNotes(leadId: string | null) {
  const qc = useQueryClient();
  useEffect(() => {
    const client = supabase;
    if (!client || !leadId) return;
    const channel = client
      .channel(`notes-${leadId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes', filter: `lead_id=eq.${leadId}` }, () =>
        qc.invalidateQueries({ queryKey: qk.notes(leadId) })
      )
      .subscribe();
    return () => {
      client.removeChannel(channel);
    };
  }, [qc, leadId]);
}

export function useRealtimeMessageLog(leadId: string | null) {
  const qc = useQueryClient();
  useEffect(() => {
    const client = supabase;
    if (!client || !leadId) return;
    const channel = client
      .channel(`msglog-${leadId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_log', filter: `lead_id=eq.${leadId}` }, () =>
        qc.invalidateQueries({ queryKey: qk.messageLog(leadId) })
      )
      .subscribe();
    return () => {
      client.removeChannel(channel);
    };
  }, [qc, leadId]);
}

export interface SimulateLeadInput {
  p_event_key: string;
  p_leadgen_id: string;
  p_full_name: string;
  p_phone: string;
  p_email: string;
  p_suburb: string;
  p_package: string;
  p_campaign: string;
}

export function useSimulateLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SimulateLeadInput) => {
      const { data, error } = await supabase!.rpc('ingest_lead_event', input);
      if (error) throw error;
      return (data ?? {}) as import('./simulate').IngestResult;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: ['leads-page'] });
      qc.invalidateQueries({ queryKey: ['message-log'] });
    },
  });
}
