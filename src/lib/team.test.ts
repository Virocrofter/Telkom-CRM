import { describe, expect, it } from 'vitest';
import {
  describeFunctionError, FUNCTION_TIMEOUT_MESSAGE, generatePassword,
  invokeStaffFunction, withTimeout, type InvokeFn,
} from './team';

const okFn = (data: unknown, error: unknown = null): InvokeFn => async () => ({ data, error });

describe('withTimeout', () => {
  it('resolves when the promise settles in time', async () => {
    await expect(withTimeout(Promise.resolve('done'), 1000)).resolves.toBe('done');
  });

  it('rejects with the timeout message when the promise never resolves', async () => {
    const hung = new Promise(() => {});
    await expect(withTimeout(hung, 30)).rejects.toThrow(FUNCTION_TIMEOUT_MESSAGE);
  });
});

describe('invokeStaffFunction', () => {
  it('reads the real error body from a 403 FunctionsHttpError context', async () => {
    const context = new Response(JSON.stringify({ error: 'Only an active admin can manage staff.' }), { status: 403 });
    const fn: InvokeFn = async () => ({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code', context },
    });
    await expect(invokeStaffFunction(fn, {})).rejects.toThrow('Only an active admin can manage staff.');
  });

  it('includes the HTTP status in the surfaced message', async () => {
    const context = new Response(JSON.stringify({ error: 'Only an active admin can manage staff.' }), { status: 403 });
    const fn: InvokeFn = async () => ({ data: null, error: { message: 'non-2xx', context } });
    await expect(invokeStaffFunction(fn, {})).rejects.toThrow('(HTTP 403)');
  });

  it('handles a plain-text error body', async () => {
    const context = new Response('gateway timeout upstream', { status: 502 });
    const fn: InvokeFn = async () => ({ data: null, error: { message: 'non-2xx', context } });
    await expect(invokeStaffFunction(fn, {})).rejects.toThrow('gateway timeout upstream');
  });

  it('handles an already-consumed / unreadable body without throwing SyntaxError', async () => {
    const context = {
      status: 403,
      clone() { return { text: () => Promise.reject(new Error('body already used')) }; },
      text() { return Promise.reject(new Error('body already used')); },
    };
    const fn: InvokeFn = async () => ({ data: null, error: { message: 'non-2xx', context } });
    await expect(invokeStaffFunction(fn, {})).rejects.toThrow('non-2xx');
  });

  it('treats resolved { data: { error } } shape as failure', async () => {
    const fn = okFn({ error: 'Cannot remove the last active admin account.' });
    await expect(invokeStaffFunction(fn, {})).rejects.toThrow('Cannot remove the last active admin account.');
  });

  it('returns typed success only on { ok: true }', async () => {
    const fn = okFn({ ok: true, user_id: 'u-123' });
    const res = await invokeStaffFunction<{ ok: boolean; user_id: string }>(fn, {});
    expect(res.user_id).toBe('u-123');
  });

  it('rejects undefined/empty data and non-ok shapes', async () => {
    await expect(invokeStaffFunction(okFn(null), {})).rejects.toThrow('Empty response');
    await expect(invokeStaffFunction(okFn({ user_id: 'x' }), {})).rejects.toThrow('Unexpected response');
  });

  it('wraps thrown network errors readably (never [object Object])', async () => {
    const fn: InvokeFn = async () => { throw { code: 'ECONNREFUSED', message: 'connection refused' }; };
    await expect(invokeStaffFunction(fn, {})).rejects.toThrow('[ECONNREFUSED] connection refused');
  });
});

describe('describeFunctionError', () => {
  it('falls back to error.message when no context exists', async () => {
    await expect(describeFunctionError(new Error('network down'))).resolves.toBe('network down');
    await expect(describeFunctionError(null)).resolves.toBe('Function request failed');
  });
});

describe('generatePassword', () => {
  it('generates 14 chars from the safe alphabet', () => {
    const pw = generatePassword();
    expect(pw).toHaveLength(14);
    expect(pw).not.toMatch(/[l1o0ILO]/);
  });
});
