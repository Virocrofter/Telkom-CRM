import { describe, expect, it } from 'vitest';
import {
  mapIngestError, outcomeLabels, providerTag, shortLeadId, whatsappSummary,
  REPEAT_BADGE_LABEL, REPEAT_BADGE_TITLE, RUN_0003_MESSAGE,
  type IngestResult,
} from './simulate';

const created: IngestResult = {
  outcome: 'created', inserted: true, lead_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  whatsapp_queued: true, message_log_id: 'm1',
};
const repeat: IngestResult = {
  outcome: 'repeat_enquiry', inserted: true, is_repeat_enquiry: true,
  whatsapp_queued: false, message_log_id: null,
};
const duplicate: IngestResult = {
  outcome: 'duplicate_event', inserted: false,
};

describe('outcomeLabels', () => {
  it('maps created to welcome-queued label', () => {
    expect(outcomeLabels(created).title).toBe('New lead created');
    expect(outcomeLabels(created).badge).toBe('success');
  });
  it('maps repeat_enquiry to suppressed label', () => {
    expect(outcomeLabels(repeat).title).toContain('Repeat enquiry');
    expect(outcomeLabels(repeat).badge).toBe('warning');
  });
  it('maps duplicate_event to ignored label', () => {
    expect(outcomeLabels(duplicate).title).toContain('Duplicate event ignored');
  });
});

describe('whatsappSummary', () => {
  it('states simulated queued for new leads', () => {
    expect(whatsappSummary(created)).toContain('simulation');
    expect(whatsappSummary(created)).not.toContain('suppressed');
  });
  it('states suppressed for repeat enquiries', () => {
    expect(whatsappSummary(repeat)).toContain('suppressed');
  });
  it('states no action for duplicate events', () => {
    expect(whatsappSummary(duplicate)).toContain('No WhatsApp action');
  });
});

describe('mapIngestError', () => {
  it('maps PGRST202 (missing function) to run-0003 message', () => {
    expect(mapIngestError({ code: 'PGRST202', message: 'schema cache' })).toBe(RUN_0003_MESSAGE);
  });
  it('maps generic errors to their message', () => {
    expect(mapIngestError(new Error('Not authorized'))).toBe('Not authorized');
  });
});

describe('providerTag', () => {
  it('labels simulation rows as not real WhatsApp', () => {
    expect(providerTag({ provider: 'simulation' })).toBe('Simulated — not sent via WhatsApp');
  });
  it('returns null for real whatsapp rows', () => {
    expect(providerTag({ provider: 'whatsapp' })).toBeNull();
  });
});

describe('shortLeadId', () => {
  it('shortens long ids and keeps short ones', () => {
    expect(shortLeadId('a1b2c3d4-e5f6-7890-abcd-ef1234567890')).toBe('a1b2c3…7890');
    expect(shortLeadId('abc')).toBe('abc');
    expect(shortLeadId(undefined)).toBe('');
  });
});

describe('repeat badge constants', () => {
  it('has concise card label and explanatory tooltip', () => {
    expect(REPEAT_BADGE_LABEL).toBe('Repeat enquiry');
    expect(REPEAT_BADGE_TITLE.toLowerCase()).toContain('suppressed');
  });
});
