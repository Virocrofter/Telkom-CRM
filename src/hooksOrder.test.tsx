import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';

// Regression: Shell must not call hooks conditionally when the profile query
// transitions from loading -> loaded on the same mounted instance. Before the
// fix, useRef sat after the early returns and React threw
// "Rendered more hooks than during the previous render".

let resolveProfile: (v: unknown) => void;

const profilePromise = new Promise((resolve) => {
  resolveProfile = resolve;
});

vi.mock('./lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'vin@telekoms.test' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: async () => {},
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: () => (table === 'profiles' ? profilePromise : Promise.resolve({ data: null, error: null })),
        }),
      }),
    }),
  },
}));

vi.mock('./lib/queries', async (importOriginal) => {
  const original = await importOriginal<typeof import('./lib/queries')>();
  return {
    ...original,
    qk: original.qk,
    useLeads: () => ({ data: [], isLoading: false }),
    useProfiles: () => ({ data: [], isLoading: false }),
    useRealtimeLeads: () => {},
  };
});

import App from './App';

describe('Shell hook order across profile loading transition', () => {
  it('renders loading state first, then the full shell without hook-order errors', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>,
    );

    // Early-return branch: profile still loading (after App's auth gate clears).
    expect(await screen.findByText('Loading profile…')).toBeTruthy();

    // Same mounted instance now receives profile data; all hooks must still
    // run in the same order (before the fix this threw and the ErrorBoundary
    // rendered "Something went wrong" instead).
    resolveProfile!({
      data: { id: 'u1', full_name: 'Admin', role: 'admin', active: true, phone: '', created_at: '' },
      error: null,
    });

    const heading = await screen.findByText(
      (text, el) => el?.tagName === 'H1' && text.includes('Telekoms Wireless'),
      undefined,
      { timeout: 3000 },
    );
    expect(heading).toBeTruthy();
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.queryByText(/Rendered more hooks/i)).toBeNull();

    cleanup();
  });
});
