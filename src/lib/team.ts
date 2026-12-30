// Helpers for calling the admin-staff Edge Function (pure, unit-testable).
import { formatErrorMessage } from './errors';

export const FUNCTION_TIMEOUT_MESSAGE =
  'Request timed out after 30s. Check the admin-staff Edge Function logs in Supabase Dashboard → Edge Functions → Logs.';

/** Race a promise against a timeout; always clears the timer on settle. */
export async function withTimeout<T>(promise: Promise<T>, ms: number, message = FUNCTION_TIMEOUT_MESSAGE): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface InvokeResponse {
  data: unknown;
  error: unknown;
}

export type InvokeFn = (body: unknown) => Promise<InvokeResponse>;

interface ErrorWithContext {
  message?: string;
  status?: number;
  context?: {
    status?: number;
    json?: () => Promise<unknown>;
    text?: () => Promise<string>;
    clone?: () => { text: () => Promise<string> };
  };
}

/**
 * Extract a readable message from a supabase-js FunctionsHttpError-like error.
 * Reads the fetch Response body (`context`) safely — exactly once, tolerant of
 * already-consumed bodies, non-JSON bodies and missing context.
 */
export async function describeFunctionError(error: unknown): Promise<string> {
  const e = error as ErrorWithContext | null;
  const status = e?.context?.status ?? e?.status;
  const base = typeof e?.message === 'string' && e.message ? e.message : 'Function request failed';

  let bodyMsg = '';
  const ctx = e?.context;
  if (ctx && typeof ctx.text === 'function') {
    try {
      const reader = typeof ctx.clone === 'function' ? ctx.clone() : { text: ctx.text };
      const text = await (reader.text as () => Promise<string>)();
      if (text) {
        try {
          const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
          bodyMsg = typeof parsed.error === 'string' && parsed.error
            ? parsed.error
            : typeof parsed.message === 'string' && parsed.message
              ? parsed.message
              : text;
        } catch {
          bodyMsg = text; // plain-text body
        }
      }
    } catch {
      bodyMsg = ''; // unreadable / consumed body — fall back to error.message
    }
  }

  const msg = bodyMsg || base;
  return status ? `${msg} (HTTP ${status})` : msg;
}

/**
 * Call the admin-staff function with a timeout and NORMALISE every response
 * shape supabase-js v2 can produce:
 *  - `{ data: null, error }` with the real body on `error.context` (awaited)
 *  - `{ data: { error: '...' } }` with error = null
 *  - thrown network/CORS errors
 * Success is ONLY `{ data: { ok: true, ... } }`. Everything else throws a
 * real Error with a readable message (never "[object Object]").
 */
export async function invokeStaffFunction<T extends { ok: boolean }>(
  invokeFn: InvokeFn,
  body: unknown,
  timeoutMs = 30_000,
): Promise<T> {
  let res: InvokeResponse;
  try {
    res = await withTimeout(Promise.resolve().then(() => invokeFn(body)), timeoutMs);
  } catch (err) {
    if (err instanceof Error && err.message === FUNCTION_TIMEOUT_MESSAGE) throw err;
    throw new Error(formatErrorMessage(err));
  }

  if (res.error) {
    throw new Error(await describeFunctionError(res.error));
  }

  const data = res.data as { error?: unknown; ok?: unknown } | null;
  if (data && typeof data === 'object') {
    if (typeof data.error === 'string' && data.error) throw new Error(data.error);
    if (data.ok === true) return data as T;
  }
  if (data == null) throw new Error('Empty response from the admin-staff Edge Function.');
  throw new Error('Unexpected response from the admin-staff Edge Function.');
}

/** Readable random 14-char password (no ambiguous chars). */
export function generatePassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const arr = new Uint32Array(14);
  crypto.getRandomValues(arr);
  return [...arr].map((n) => alphabet[n % alphabet.length]).join('');
}
