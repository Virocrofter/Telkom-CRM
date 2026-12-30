import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabase } from './supabase';
import type { AdSpendDaily, Lead, Note, Profile, StageEvent } from '../types';

async function fetchAll<T>(fn: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await fn(from);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return out;
    out.push(...data);
    if (data.length < 1000) return out;
    from += 1000;
  }
}

export const qk = {
  leads: ['leads'] as const,
  profiles: ['profiles'] as const,
  notes: (leadId: string) => ['notes', leadId] as const,
  stageEvents: (leadId: string) => ['stage-events', leadId] as const,
  adSpend: ['ad-spend'] as const,
};

export function useLeads() {
  return useQuery({
    queryKey: qk.leads,
    queryFn: async () => {
      const rows = await fetchAll<Lead>((from) =>
        supabase!.from('leads').select('*').is('deleted_at', null).order('created_at', { ascending: false }).range(from, from + 999)
      );
      return rows;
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, () => qc.invalidateQueries({ queryKey: qk.leads }))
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
