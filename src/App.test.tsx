import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';

// Force the unconfigured branch regardless of any local .env files.
vi.mock('./lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));

import App from './App';
import { queryClient } from './lib/queryClient';

afterEach(() => {
  cleanup();
});

describe('App root render', () => {
  it('renders without "No QueryClient set" and shows the setup screen when env is missing', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Supabase not connected yet')).toBeTruthy();
    expect(screen.queryByText(/No QueryClient set/i)).toBeNull();
  });
});
