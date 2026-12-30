// Helpers for calling the admin-staff Edge Function (pure, unit-testable).
import { formatErrorMessage } from './errors';

export interface FunctionResult<T> {
  ok: boolean;
  data?: T;
  message: string;
}

/**
 * Normalise a supabase.functions.invoke outcome.
 * The JS client resolves even when the function returned a 4xx body, so a
 * `data.error` field must be treated as failure. Network/404 failures are
 * flagged with the not-deployed hint.
 */
export function extractFunctionResult<T>(data: unknown, error: unknown): FunctionResult<T> {
  if (error) {
    const msg = formatErrorMessage(error);
    const notDeployed = /Failed to send|fetch|404|FunctionsFetchError|Non-2xx/i.test(msg);
    return {
      ok: false,
      message: notDeployed
        ? `The admin-staff Edge Function is not deployed yet. Deploy it with Supabase CLI, then try again. (${msg})`
        : msg,
    };
  }
  const d = data as { error?: string; ok?: boolean } | null;
  if (d && typeof d === 'object' && typeof d.error === 'string' && d.error) {
    return { ok: false, message: d.error };
  }
  return { ok: true, data: data as T, message: 'OK' };
}

/** Readable random 14-char password (no ambiguous chars). */
export function generatePassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const arr = new Uint32Array(14);
  crypto.getRandomValues(arr);
  return [...arr].map((n) => alphabet[n % alphabet.length]).join('');
}
