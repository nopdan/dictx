import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeUtf8 } from '../core/binary.ts';
import { DEFAULT_FORMAT_SPEC, type FormatPlugin } from '../core/types.ts';

function escapeCsvCell(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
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
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/** CSV (UTF-8 BOM) */
export const csvFormat: FormatPlugin = {
  meta: {
    id: 'csv',
    name: 'CSV 表格',
    ecosystem: 'generic',
    category: 'generic',
    extensions: ['.csv'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description: '通用 UTF-8 CSV 表格（word,code,pinyin,frequency,rank）',
    spec: {
      ...DEFAULT_FORMAT_SPEC,
      ioDefaults: { encoding: 'utf-8-bom', lineEnding: '\r\n' },
    },
  },
  sniff(_head, filename) {
    return filename.toLowerCase().endsWith('.csv') ? 0.95 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const entries: DictEntry[] = [];
    for (let i = 0; i < lines.length; i++) {
      const parts = parseCsvLine(lines[i]!);
      if (i === 0 && parts[0]?.toLowerCase() === 'word') continue;
      const word = parts[0] ?? '';
      if (!word) continue;
      const code = parts[1] ?? '';
      const py = parts[2] ? parts[2].split(/[\s']+/).filter(Boolean) : undefined;
      const freq = parts[3] ? Number.parseInt(parts[3], 10) : undefined;
      const rank = parts[4] ? Number.parseInt(parts[4], 10) : undefined;
      entries.push(
        createEntry(word, {
          code,
          pinyin: py,
          frequency: Number.isFinite(freq) ? freq : undefined,
          rank: Number.isFinite(rank) ? rank : undefined,
        }),
      );
    }
    return entries;
  },
  async export(entries) {
    const lines = ['word,code,pinyin,frequency,rank'];
    for (const e of entries) {
      lines.push(
        [
          escapeCsvCell(e.word),
          escapeCsvCell(e.code),
          escapeCsvCell(e.pinyin?.join(' ') ?? ''),
          e.frequency !== undefined ? String(e.frequency) : '',
          e.rank !== undefined ? String(e.rank) : '',
        ].join(','),
      );
    }
    return encodeUtf8(`\ufeff${lines.join('\n')}\n`);
  },
};
