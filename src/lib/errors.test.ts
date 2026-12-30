import { describe, expect, it } from 'vitest';
import { formatErrorMessage } from './errors';

describe('formatErrorMessage', () => {
  it('formats an Error instance', () => {
    expect(formatErrorMessage(new Error('boom'))).toBe('boom');
  });

  it('formats a plain PostgREST-style object with code and message', () => {
    const s = formatErrorMessage({ code: '42501', message: 'Not authorized' });
    expect(s).toContain('42501');
    expect(s).toContain('Not authorized');
    expect(s).not.toContain('[object Object]');
  });

  it('includes hint and details when present', () => {
    const s = formatErrorMessage({
      code: 'PGRST301',
      message: 'JWSError',
      hint: 'Check your API key',
      details: 'token expired',
    });
    expect(s).toContain('[PGRST301]');
    expect(s).toContain('JWSError');
    expect(s).toContain('Check your API key');
    expect(s).toContain('token expired');
  });

  it('passes through string errors', () => {
    expect(formatErrorMessage('plain failure')).toBe('plain failure');
  });

  it('handles null and undefined', () => {
    expect(formatErrorMessage(null)).toBe('Unknown error');
    expect(formatErrorMessage(undefined)).toBe('Unknown error');
  });

  it('JSON-stringifies other objects without [object Object]', () => {
    expect(formatErrorMessage({ foo: 'bar' })).toBe('{"foo":"bar"}');
    expect(formatErrorMessage({})).not.toContain('[object Object]');
  });

  it('handles circular objects via fallback', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const s = formatErrorMessage(circular);
    expect(s).not.toContain('[object Object]');
  });

  it('never returns [object Object] for the 403 PostgREST error shape', () => {
    const s = formatErrorMessage({
      code: '42501',
      details: null,
      hint: null,
      message: 'Not authorized',
    });
    expect(s).toBe('[42501] Not authorized');
  });
});
