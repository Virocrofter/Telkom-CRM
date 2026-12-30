import { describe, expect, it } from 'vitest';
import {
  autoMapHeaders, decodeBuffer, detectDelimiter, mapRow, parseCsvText,
  parseImportDate, splitCsvLine, stripPhonePrefix,
} from './csv';

describe('splitCsvLine', () => {
  it('handles quoted commas and escaped quotes', () => {
    expect(splitCsvLine('a,"b, c","say ""hi""",d', ',')).toEqual(['a', 'b, c', 'say "hi"', 'd']);
  });
  it('handles tab delimiter', () => {
    expect(splitCsvLine('a\tb\tc', '\t')).toEqual(['a', 'b', 'c']);
  });
});

describe('parseCsvText', () => {
  it('parses CRLF with embedded newline in quotes', () => {
    const text = 'name,phone\r\n"Thandi\nMkhize","082 555 0000"\r\nBob,0835550001\r\n';
    const t = parseCsvText(text);
    expect(t.headers).toEqual(['name', 'phone']);
    expect(t.rows).toEqual([['Thandi\nMkhize', '082 555 0000'], ['Bob', '0835550001']]);
  });
  it('strips UTF-8 BOM', () => {
    const t = parseCsvText('\uFEFFname,phone\nBob,082\n');
    expect(t.headers).toEqual(['name', 'phone']);
  });
  it('detects semicolon delimiter', () => {
    const t = parseCsvText('name;phone\nBob;082\n');
    expect(t.headers).toEqual(['name', 'phone']);
    expect(t.rows[0]).toEqual(['Bob', '082']);
  });
});

describe('decodeBuffer', () => {
  it('decodes UTF-16LE BOM', () => {
    const str = 'name,phone\nBob,082\n';
    const bytes = [0xff, 0xfe];
    for (const ch of str) {
      bytes.push(ch.charCodeAt(0) & 0xff, ch.charCodeAt(0) >> 8);
    }
    const buf = new Uint8Array(bytes).buffer;
    expect(decodeBuffer(buf)).toBe(str);
  });
});

describe('detectDelimiter', () => {
  it('picks tab for tabbed headers', () => {
    expect(detectDelimiter('name\tphone\tsuburb')).toBe('\t');
  });
  it('picks comma by default', () => {
    expect(detectDelimiter('name,phone')).toBe(',');
  });
});

describe('stripPhonePrefix', () => {
  it('strips Meta p: prefix', () => {
    expect(stripPhonePrefix('p:+27825550143')).toBe('+27825550143');
    expect(stripPhonePrefix('082 555 0143')).toBe('082 555 0143');
  });
});

describe('autoMapHeaders', () => {
  it('maps Meta export headers', () => {
    const m = autoMapHeaders(['full_name', 'phone_number', 'email', 'city', 'campaign_name', 'created_time']);
    expect(m.full_name).toBe('full_name');
    expect(m.phone).toBe('phone_number');
    expect(m.suburb).toBe('city');
    expect(m.campaign).toBe('campaign_name');
    expect(m.created_at).toBe('created_time');
  });
  it('combines first + last name when no full_name', () => {
    const m = autoMapHeaders(['first_name', 'last_name', 'phone']);
    expect(m.full_name).toBe('');
    expect(m.first_name).toBe('first_name');
    const row = mapRow({ first_name: 'Thandi', last_name: 'Mkhize', phone: 'p:0825550000' }, m);
    expect(row.full_name).toBe('Thandi Mkhize');
    expect(row.phone).toBe('0825550000');
  });
});

describe('parseImportDate', () => {
  it('parses Meta timestamps and preserves them', () => {
    const iso = parseImportDate('2026-12-01 14:23:00');
    expect(iso).toBe('2026-12-01T14:23:00.000Z');
  });
  it('returns null for garbage', () => {
    expect(parseImportDate('not a date')).toBeNull();
    expect(parseImportDate('')).toBeNull();
  });
});
