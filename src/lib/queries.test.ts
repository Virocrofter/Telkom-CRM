import { describe, expect, it } from 'vitest';
import { fetchAllPages, leadsSearchOr } from './queries';

describe('fetchAllPages', () => {
  it('fetches 1000+1000+37 rows across pages without truncation', async () => {
    const all = Array.from({ length: 2037 }, (_, i) => i);
    const fetcher = async (offset: number) => {
      const end = Math.min(offset + 1000, all.length);
      // simulate server delay only to prove async handling
      return all.slice(offset, end);
    };
    const rows = await fetchAllPages(fetcher, 1000);
    expect(rows).toHaveLength(2037);
    expect(rows[2036]).toBe(2036);
  });

  it('stops when a chunk is short', async () => {
    let calls = 0;
    const rows = await fetchAllPages(async () => {
      calls++;
      return calls === 1 ? [1, 2, 3] : [];
    }, 1000);
    expect(rows).toEqual([1, 2, 3]);
    expect(calls).toBe(1); // short first chunk means a single fetch was enough
  });
});

describe('leadsSearchOr', () => {
  it('builds an or() filter across searchable fields', () => {
    expect(leadsSearchOr('umhlanga')).toBe(
      'full_name.ilike.*umhlanga*,phone.ilike.*umhlanga*,suburb.ilike.*umhlanga*,campaign.ilike.*umhlanga*',
    );
  });
  it('escapes % and _ and strips or() syntax chars', () => {
    const or = leadsSearchOr('50%_off,(x)');
    expect(or).toContain('50\\%');
    expect(or).toContain('\\_off');
    expect(or).not.toContain('(x)');
    expect(or).not.toContain(',50');
  });
  it('returns null for blank search', () => {
    expect(leadsSearchOr('   ')).toBeNull();
    expect(leadsSearchOr('')).toBeNull();
  });
});
