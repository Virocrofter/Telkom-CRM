// Pure CSV parsing + column-mapping helpers (unit-testable, no DOM/Supabase).

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

export interface ColumnMapping {
  full_name: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  suburb: string;
  package: string;
  campaign: string;
  created_at: string;
}

/** Decode ArrayBuffer, handling UTF-8 and UTF-16LE BOMs. */
export function decodeBuffer(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    // UTF-16LE BOM
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
    }
    return out;
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/** Auto-detect delimiter (comma, tab, semicolon) from a header line. */
export function detectDelimiter(headerLine: string): string {
  const candidates = [',', '\t', ';'];
  let best = ',';
  let bestCount = -1;
  // ignore commas inside quotes
  for (const cand of candidates) {
    const count = splitCsvLine(headerLine, cand).length;
    if (count > bestCount) {
      bestCount = count;
      best = cand;
    }
  }
  return bestCount > 1 ? best : ',';
}

/** Split one CSV line honouring double-quoted fields and escaped "". */
export function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"' && cur.trim() === '') {
      inQuotes = true;
      cur = '';
    } else if (ch === delim) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

/** Parse full CSV text into headers + rows; handles CRLF/LF and embedded newlines in quotes. */
export function parseCsvText(text: string): CsvTable {
  // Normalise CRLF -> LF, but protect quoted newlines by scanning char-by-char.
  const records: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cur += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
        cur += ch;
      }
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      records.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim() !== '') records.push(cur);

  const nonEmpty = records.filter((r) => r.trim() !== '');
  if (nonEmpty.length === 0) return { headers: [], rows: [] };
  const delim = detectDelimiter(nonEmpty[0]);
  const headers = splitCsvLine(nonEmpty[0], delim);
  const rows = nonEmpty.slice(1).map((r) => splitCsvLine(r, delim));
  return { headers, rows };
}

/** Parse a File into a CsvTable (detects UTF-16LE BOM via arrayBuffer). */
export async function parseCsvFile(file: File): Promise<CsvTable> {
  return parseCsvText(decodeBuffer(await file.arrayBuffer()));
}

const HEADER_ALIASES: Record<keyof ColumnMapping, string[]> = {
  full_name: ['full_name', 'name', 'fullname', 'lead name', 'lead_name'],
  first_name: ['first_name', 'firstname', 'first name'],
  last_name: ['last_name', 'lastname', 'last name'],
  phone: ['phone_number', 'phone', 'mobile', 'phone number', 'contact number', 'msisdn'],
  email: ['email', 'e-mail', 'email address'],
  suburb: ['city', 'suburb', 'area', 'town'],
  package: ['package', 'plan', 'product'],
  campaign: ['campaign_name', 'campaign', 'ad name', 'adset_name'],
  created_at: ['created_time', 'date_created', 'created_at', 'created date', 'created'],
};

function findHeader(headers: string[], aliases: string[]): string {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const alias of aliases) {
    const idx = lower.indexOf(alias);
    if (idx >= 0) return headers[idx];
  }
  return '';
}

/** Auto-map known headers (Meta export friendly). */
export function autoMapHeaders(headers: string[]): ColumnMapping {
  return {
    full_name: findHeader(headers, HEADER_ALIASES.full_name),
    first_name: findHeader(headers, HEADER_ALIASES.first_name),
    last_name: findHeader(headers, HEADER_ALIASES.last_name),
    phone: findHeader(headers, HEADER_ALIASES.phone),
    email: findHeader(headers, HEADER_ALIASES.email),
    suburb: findHeader(headers, HEADER_ALIASES.suburb),
    package: findHeader(headers, HEADER_ALIASES.package),
    campaign: findHeader(headers, HEADER_ALIASES.campaign),
    created_at: findHeader(headers, HEADER_ALIASES.created_at),
  };
}

/** Strip Meta's `p:` prefix and surrounding whitespace from phone values. */
export function stripPhonePrefix(phone: string): string {
  return phone.trim().replace(/^p:\s*/i, '');
}

/** Parse ISO / Meta timestamps; return ISO string or null when invalid. */
export function parseImportDate(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  // Meta format e.g. 2026-12-01 14:23:00 or ISO 8601
  const normalised = v.replace(' ', 'T');
  const d = new Date(normalised.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(normalised) ? normalised : normalised + 'Z');
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

export interface MappedRow {
  full_name: string;
  phone: string;
  email: string;
  suburb: string;
  package: string;
  campaign: string;
  created_at: string | null;
}

/** Apply a mapping to a raw row (object keyed by header). */
export function mapRow(
  obj: Record<string, string>,
  mapping: ColumnMapping,
): MappedRow {
  const fullName = mapping.full_name
    ? (obj[mapping.full_name] ?? '')
    : [obj[mapping.first_name] ?? '', obj[mapping.last_name] ?? '']
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' ');
  return {
    full_name: fullName.trim(),
    phone: stripPhonePrefix(mapping.phone ? (obj[mapping.phone] ?? '') : ''),
    email: mapping.email ? (obj[mapping.email] ?? '').trim() : '',
    suburb: mapping.suburb ? (obj[mapping.suburb] ?? '').trim() : '',
    package: mapping.package ? (obj[mapping.package] ?? '').trim() : '',
    campaign: mapping.campaign ? (obj[mapping.campaign] ?? '').trim() : '',
    created_at: mapping.created_at ? parseImportDate(obj[mapping.created_at] ?? '') : null,
  };
}
