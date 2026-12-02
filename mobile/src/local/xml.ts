const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  hellip: '\u2026',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
};

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const codePoint = Number.parseInt(entity.slice(2), 16);
      if (Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff) {
        return String.fromCodePoint(codePoint);
      }
      return match;
    }
    if (entity.startsWith('#')) {
      const codePoint = Number.parseInt(entity.slice(1), 10);
      if (Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff) {
        return String.fromCodePoint(codePoint);
      }
      return match;
    }
    const named = NAMED_ENTITIES[entity] ?? NAMED_ENTITIES[entity.toLowerCase()];
    return named ?? match;
  });
}

export function stripHtmlTags(value: string): string {
  return value.replace(/<[^>]+>/g, '');
}

export function unwrapCdata(value: string): string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

export function stripXmlComments(xml: string): string {
  return xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g, (segment) =>
    segment.startsWith('<!--') ? '' : segment,
  );
}

export function hasRootTag(xml: string, expectedTag: string): boolean {
  let rest = xml.replace(/^\uFEFF/, '');
  while (true) {
    const trimmed = rest.replace(/^\s+/, '');
    if (trimmed.startsWith('<?')) {
      const end = trimmed.indexOf('?>');
      if (end === -1) return false;
      rest = trimmed.slice(end + 2);
      continue;
    }
    if (trimmed.startsWith('<!--')) {
      const end = trimmed.indexOf('-->');
      if (end === -1) return false;
      rest = trimmed.slice(end + 3);
      continue;
    }
    if (/^<!DOCTYPE/i.test(trimmed)) {
      const end = trimmed.indexOf('>');
      if (end === -1) return false;
      rest = trimmed.slice(end + 1);
      continue;
    }
    const match = /^<([A-Za-z_][\w:.-]*)(?=[\s>/])/.exec(trimmed);
    return match !== null && match[1] === expectedTag;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractElements(xml: string, tagName: string): string[] {
  const escaped = escapeRegExp(tagName);
  const pattern = new RegExp(
    `<${escaped}(?:\\s+(?:"[^"]*"|'[^']*'|[^>"'/]))*\\s*>([\\s\\S]*?)<\\/${escaped}>`,
    'g',
  );
  const matches: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    matches.push(match[1]);
  }
  return matches;
}

export function extractTagText(xml: string, tagName: string): string | null {
  const escaped = escapeRegExp(tagName);
  const pattern = new RegExp(
    `<${escaped}(?:\\s+(?:"[^"]*"|'[^']*'|[^>"'/]))*\\s*>([\\s\\S]*?)<\\/${escaped}>`,
  );
  const match = pattern.exec(xml);
  return match ? unwrapCdata(match[1]) : null;
}

function utf8Bytes(input: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

export function hashId(input: string): string {
  const bytes = utf8Bytes(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (const byte of bytes) {
    h1 ^= byte;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= byte ^ 0x5a;
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  const hex = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  return hex.slice(0, 14);
}

export function toBase64(input: string): string {
  const bytes = utf8Bytes(input);
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    output += BASE64_ALPHABET[(triplet >> 18) & 0x3f];
    output += BASE64_ALPHABET[(triplet >> 12) & 0x3f];
    output += hasB1 ? BASE64_ALPHABET[(triplet >> 6) & 0x3f] : '=';
    output += hasB2 ? BASE64_ALPHABET[triplet & 0x3f] : '=';
  }
  return output;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatUtcIsoSeconds(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}T${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())}+00:00`;
}

export function parseRssDate(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    return formatUtcIsoSeconds(new Date(parsed));
  }

  const match = /^(?:[A-Za-z]{3},\s*)?(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?(?:\s*([+-]\d{4}|GMT|UTC))?$/i.exec(trimmed);
  if (!match) return null;
  const day = Number.parseInt(match[1], 10);
  const month = MONTHS[match[2].toLowerCase()];
  const year = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);
  const second = match[6] ? Number.parseInt(match[6], 10) : 0;
  if (month === undefined || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  let offsetMinutes = 0;
  const tz = match[7]?.toUpperCase();
  if (tz && tz !== 'GMT' && tz !== 'UTC') {
    const sign = tz.startsWith('-') ? -1 : 1;
    const tzHours = Number.parseInt(tz.slice(1, 3), 10);
    const tzMins = Number.parseInt(tz.slice(3, 5), 10);
    offsetMinutes = sign * (tzHours * 60 + tzMins);
  }

  const utcMs = Date.UTC(year, month, day, hour, minute, second) - offsetMinutes * 60_000;
  return formatUtcIsoSeconds(new Date(utcMs));
}

export function parseAtomDate(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i.test(trimmed)) {
    return null;
  }
  const normalized = trimmed.includes('T') || trimmed.includes(' ')
    ? (/([Zz]|[+-]\d{2}:?\d{2})$/.test(trimmed) ? trimmed : `${trimmed}Z`)
    : `${trimmed}T00:00:00Z`;
  const parsed = Date.parse(normalized);
  if (!Number.isFinite(parsed)) return null;
  return formatUtcIsoSeconds(new Date(parsed));
}
