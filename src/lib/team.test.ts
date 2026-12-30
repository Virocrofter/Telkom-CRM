import { describe, expect, it } from 'vitest';
import { extractFunctionResult, generatePassword } from './team';

describe('extractFunctionResult', () => {
  it('treats an { error } body as failure and surfaces the real message', () => {
    const r = extractFunctionResult({ error: 'Only an active admin can manage staff.' }, null);
    expect(r.ok).toBe(false);
    expect(r.message).toBe('Only an active admin can manage staff.');
    expect(r.message).not.toContain('[object Object]');
  });

  it('treats last-admin lockout 409 body as failure', () => {
    const r = extractFunctionResult({ error: 'Cannot remove the last active admin account.' }, null);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('Cannot remove the last active admin account.');
  });

  it('detects not-deployed network failures', () => {
    const r = extractFunctionResult(null, new Error('Failed to send a request to the Edge Function'));
    expect(r.ok).toBe(false);
    expect(r.message).toContain('not deployed yet');
  });

  it('passes success data through', () => {
    const r = extractFunctionResult<{ ok: boolean }>({ ok: true }, null);
    expect(r.ok).toBe(true);
    expect(r.data).toEqual({ ok: true });
  });
});

describe('generatePassword', () => {
  it('generates 14 chars from the safe alphabet', () => {
    const pw = generatePassword();
    expect(pw).toHaveLength(14);
    expect(/^[a-zA-Z2-9]{14}$/.test(pw.replace(/[l1o0ILO]/g, ''))).toBe(true);
    expect(pw).not.toMatch(/[l1o0ILO]/);
  });
});
