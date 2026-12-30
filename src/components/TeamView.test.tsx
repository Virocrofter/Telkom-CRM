import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { InviteStaffModal } from './TeamView';

// Configurable mock of supabase.functions.invoke so we can simulate 403s and hangs.
let invokeBehaviour: (body: unknown) => Promise<unknown> = async () => ({ data: { ok: true }, error: null });

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    functions: {
      invoke: (_name: string, opts: { body: unknown }) => invokeBehaviour(opts.body),
    },
  },
}));

describe('InviteStaffModal reliability', () => {
  it('leaves "Creating…" after a 403 response and shows the real error', async () => {
    invokeBehaviour = async () => ({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ error: 'Only an active admin can manage staff.' }), { status: 403 }),
      },
    });

    render(<InviteStaffModal onClose={() => {}} onInvited={() => {}} toast={() => {}} />);

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: 'Test User' } });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 't@telekoms.test' } });
    fireEvent.change(screen.getByLabelText(/Temporary password/i), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create account/i }));

    // Button enters the busy state…
    expect(screen.getByRole('button', { name: /Creating…/i })).toBeTruthy();

    // …then ALWAYS returns to its normal label and surfaces the readable error.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Create account/i })).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /Creating…/i })).toBeNull();
    expect(screen.getByText(/Only an active admin can manage staff\./)).toBeTruthy();

    cleanup();
  });

  it('leaves "Creating…" when the invoke promise hangs past the timeout', async () => {
    invokeBehaviour = () => new Promise(() => {}); // never resolves

    render(
      <InviteStaffModal onClose={() => {}} onInvited={() => {}} toast={() => {}} timeoutMs={50} />,
    );

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: 'Hang User' } });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'h@telekoms.test' } });
    fireEvent.change(screen.getByLabelText(/Temporary password/i), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create account/i }));

    expect(screen.getByRole('button', { name: /Creating…/i })).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Create account/i })).toBeTruthy();
    }, { timeout: 3000 });
    expect(screen.getByText(/timed out after 30s|Edge Function logs/i)).toBeTruthy();

    cleanup();
  });
});
