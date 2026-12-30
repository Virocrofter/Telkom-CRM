// Robust error formatting — never renders "[object Object]".

/** Format any thrown/returned error value into a readable one-line string. */
export function formatErrorMessage(err: unknown): string {
  if (err === null || err === undefined) return 'Unknown error';

  if (typeof err === 'string') return err;

  if (typeof err === 'object') {
    const e = err as { message?: unknown; code?: unknown; hint?: unknown; details?: unknown };
    if (typeof e.message === 'string' && e.message) {
      const parts: string[] = [];
      if (typeof e.code === 'string' && e.code) parts.push(`[${e.code}]`);
      parts.push(e.message);
      const extra = [e.hint, e.details]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .join(' — ');
      if (extra) parts.push(`(${extra})`);
      return parts.join(' ');
    }
    try {
      const json = JSON.stringify(err);
      if (json && json !== '{}') return json;
    } catch {
      // circular — fall through to String()
    }
  }

  const s = String(err);
  return s === '[object Object]' ? 'Unknown error' : s;
}
