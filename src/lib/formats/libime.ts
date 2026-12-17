import { createEntry, type DictEntry } from '../core/types.ts';
import { decodeTextAuto, encodeTextLines } from './binary.ts';
import type { FormatPlugin } from './types.ts';

/** Fcitx5 / LibIME 拼音文本词库：词条 pin'yin 词频（lue→lve, nue→nve） */
export const libimeFormat: FormatPlugin = {
  meta: {
    id: 'libime',
    name: 'Fcitx5 / LibIME 拼音',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: "Fcitx5 / LibIME 拼音纯文本词库（词条 pin'yin 词频，自动转换 lve/nve）",
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    const lines = sample
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .slice(0, 15);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (
        /^[^\s\t]+\s+[a-z]+(?:'[a-z]+)*(?:\s+\d+(?:\.\d+)?)?$/i.test(line) &&
        !line.includes('\t')
      ) {
        if (line.includes("'") || /[\p{Script=Han}]/u.test(line.split(/\s+/)[0]!)) {
          matched++;
        }
      }
    }
    const lower = filename.toLowerCase();
    if (matched / lines.length >= 0.7) {
      if (lower.includes('libime') || lower.includes('fcitx')) return 0.95;
      return 0.72;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const word = parts[0]!;
      const rawPy = parts[1]!;
      const freq = parts[2] ? Math.round(Number(parts[2])) : undefined;
      const syllables = rawPy.split("'").filter(Boolean);
      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables.join("'"),
          frequency: Number.isFinite(freq) ? freq : undefined,
          codeKind: 'pinyin',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word) continue;
      const rawCode = e.code.trim();
      let py = rawCode ? rawCode.replaceAll(/\s+/g, "'") : (e.pinyin?.join("'") ?? '');
      if (!py) continue;
      // LibIME 规范使用 lve / nve 而非 lue / nue
      py = py.replaceAll(/\blue\b/gi, 'lve').replaceAll(/\bnue\b/gi, 'nve');
      lines.push(`${e.word} ${py} ${e.frequency ?? 1}`);
    }
    return encodeTextLines(lines, options);
  },
};
