import { createEntry, type DictEntry } from '../core/types.ts';
import { decodeTextAuto, encodeTextLines } from './binary.ts';
import type { FormatPlugin } from './types.ts';

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function unescapeXml(str: string): string {
  return str
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

/** macOS / iOS 文本替换词典 (.plist)：一对一 shortcut → phrase 映射 */
export const macPlistFormat: FormatPlugin = {
  meta: {
    id: 'mac_plist',
    name: 'Apple 文本替换 (plist)',
    category: 'phrase',
    extensions: ['.plist'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: 'macOS / iOS 系统文本替换属性列表 (.plist，1:1 触发码映射与重码防覆盖)',
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    if (sample.includes('<plist') && sample.includes('<key>phrase</key>')) {
      return 0.99;
    }
    if (filename.toLowerCase().endsWith('.plist') && sample.includes('<plist')) {
      return 0.95;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    const dictRegex = /<dict>([\s\S]*?)<\/dict>/gi;
    let m: RegExpExecArray | null = dictRegex.exec(text);
    while (m) {
      const block = m[1]!;
      const phraseMatch = /<key>\s*phrase\s*<\/key>\s*<string>([\s\S]*?)<\/string>/i.exec(block);
      const shortcutMatch = /<key>\s*shortcut\s*<\/key>\s*<string>([\s\S]*?)<\/string>/i.exec(
        block,
      );
      const word = phraseMatch ? unescapeXml(phraseMatch[1]!) : '';
      const code = shortcutMatch ? unescapeXml(shortcutMatch[1]!).trim() : '';
      if (word) {
        const isCompactPinyin = /^[a-z]+$/i.test(code) && /[\p{Script=Han}]/u.test(word);
        entries.push(
          createEntry(word, {
            code,
            codeKind: isCompactPinyin ? 'compact_pinyin' : code ? 'shortcut' : 'none',
          }),
        );
      }
      m = dictRegex.exec(text);
    }
    return entries;
  },
  async export(entries, options) {
    const dupMode =
      options?.duplicateMode === 'keepFirst' || options?.duplicateMode === 'keepAll'
        ? options.duplicateMode
        : 'keepMaxFreq';

    const items: Array<{ word: string; shortcut: string; freq: number; rank: number }> = [];
    const seenIndex = new Map<string, number>();

    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const raw = e.code.trim() || (e.pinyin?.join('') ?? '');
      const shortcut = raw.replaceAll(/['\s]+/g, '');
      if (!shortcut) continue;

      const candidate = {
        word: e.word,
        shortcut,
        freq: e.frequency ?? 0,
        rank: e.rank ?? Number.POSITIVE_INFINITY,
      };

      if (dupMode === 'keepAll') {
        items.push(candidate);
        continue;
      }

      const prevIdx = seenIndex.get(shortcut);
      if (prevIdx === undefined) {
        seenIndex.set(shortcut, items.length);
        items.push(candidate);
      } else if (dupMode === 'keepMaxFreq') {
        const prev = items[prevIdx]!;
        if (
          candidate.rank < prev.rank ||
          (candidate.rank === prev.rank && candidate.freq > prev.freq)
        ) {
          items[prevIdx] = candidate;
        }
      }
    }

    const lines: string[] = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<array>',
    ];
    for (const item of items) {
      lines.push('\t<dict>');
      lines.push('\t\t<key>phrase</key>');
      lines.push(`\t\t<string>${escapeXml(item.word)}</string>`);
      lines.push('\t\t<key>shortcut</key>');
      lines.push(`\t\t<string>${escapeXml(item.shortcut)}</string>`);
      lines.push('\t</dict>');
    }
    lines.push('</array>');
    lines.push('</plist>');
    return encodeTextLines(lines, options);
  },
};
