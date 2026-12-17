import type { DictEntry } from '../../core/types.ts';

export function splitNonEmptyLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export function extractEntrySyllables(e: DictEntry): string[] {
  if (e.pinyin && e.pinyin.length > 0) return e.pinyin;
  return e.code
    .trim()
    .replace(/^'+|'+$/g, '')
    .split(/['\s]+/)
    .filter(Boolean);
}

export function normalizeSyllableV(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/ü/g, 'v').replace(/[1-5]/g, '');
  if (s === 'lue') return 'lve';
  if (s === 'nue') return 'nve';
  if (s === 'lu:') return 'lv';
  if (s === 'nu:') return 'nv';
  return s;
}

export function normalizeSyllableU(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/ü/g, 'v').replace(/[1-5]/g, '');
  if (s === 'lve') return 'lue';
  if (s === 'nve') return 'nue';
  if (s === 'lu:') return 'lv';
  if (s === 'nu:') return 'nv';
  return s;
}

export function isPureAscii(word: string): boolean {
  for (let i = 0; i < word.length; i++) {
    if (word.charCodeAt(i) >= 128) return false;
  }
  return word.length > 0;
}

export function parsePositiveInt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw.trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}
