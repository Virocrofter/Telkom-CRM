import { describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PipelineBoard from './PipelineBoard';
import { REPEAT_BADGE_LABEL, REPEAT_BADGE_TITLE } from '../lib/simulate';
import type { Lead } from '../types';

function makeLead(partial: Partial<Lead>): Lead {
  return {
    id: partial.id ?? Math.random().toString(36).slice(2),
    full_name: 'Test Lead',
    phone: '082 555 0001',
    phone_key: '27825550001',
    email: '', suburb: 'Chatsworth', package: '20 Mbps Uncapped',
    source: 'Meta ad', campaign: '', stage: 'New lead', coverage: 'Unknown',
    monthly_value: null, install_date: null, next_follow_up: null,
    lost_reason_code: '', lost_reason_note: '', assigned_to: null,
    last_contacted_at: null, first_response_at: null, activated_at: null,
    created_by: null, deleted_at: null, is_repeat_enquiry: false,
    churned_at: null, churn_reason: '',
    version: 1, created_at: '2026-12-30T00:00:00Z', updated_at: '2026-12-30T00:00:00Z',
    leadgen_id: null,
    ...partial,
  } as Lead;
}

describe('Repeat enquiry badge on pipeline cards', () => {
  it('renders the badge for repeat leads and omits it for first-time leads', () => {
    const client = new QueryClient();
    const repeat = makeLead({ id: 'repeat-1', is_repeat_enquiry: true });
    const first = makeLead({ id: 'first-1', is_repeat_enquiry: false, phone: '082 555 0002', phone_key: '27825550002' });

    render(
      <QueryClientProvider client={client}>
        <PipelineBoard
          leads={[repeat, first]}
          profiles={[]}
          search=""
          sourceFilter="All"
          toast={() => {}}
          onOpenLead={() => {}}
          canWrite={true}
          pendingLost={null}
          setPendingLost={() => {}}
        />
      </QueryClientProvider>,
    );

    const badges = screen.getAllByTitle(REPEAT_BADGE_TITLE);
    expect(badges).toHaveLength(1);
    expect(badges[0].textContent).toBe(REPEAT_BADGE_LABEL);

    cleanup();
  });
});
