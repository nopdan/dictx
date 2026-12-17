import { createEntry, type DictEntry } from '../core/types.ts';
import { decodeTextAuto, encodeTextLines, encodeUtf8 } from './binary.ts';
import { computeSectionStats, type DictDocument, type FormatPlugin } from './types.ts';

function getSampleLines(head: Uint8Array, limit = 15): string[] {
  const sample = decodeTextAuto(head.subarray(0, 4096));
  return sample
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith(';'))
    .slice(0, limit);
}

/** 多多生成器码表：词<TAB>编码 */
export const duoduoFormat: FormatPlugin = {
  meta: {
    id: 'duoduo',
    name: '多多生成器码表',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '通用 `词条<TAB>编码[<TAB>词频]` 格式（兼容多多与常规 Tab 词库）',
  },
  sniff(head, filename) {
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let tabMatched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (parts.length < 2 || parts.length > 4) continue;
      const col0 = parts[0]!.trim();
      const col1 = parts[1]!.trim();
      if (!col0 || !col1) continue;
      // 若第 1 列是纯小写短码而第 2 列含中文，应交由「冰凌/码在前」处理
      if (/^[a-z]{1,6}$/.test(col0) && /[\p{Script=Han}]/u.test(col1)) continue;
      if (/^[a-zA-Z0-9;.,/'\s-]+$/.test(col1)) {
        tabMatched++;
      }
    }
    const ratio = tabMatched / lines.length;
    if (ratio >= 0.7) {
      return filename.toLowerCase().includes('duoduo') ? 0.92 : 0.8;
    }
    return 0;
  },
  async import(data) {
    return (await duoduoFormat.importDocument!(data)).entries;
  },
  async importDocument(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    let cmdCount = 0;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      if (line.startsWith('$ddcmd')) {
        cmdCount++;
        continue;
      }
      const parts = line.split('\t');
      const word = parts[0]?.trim() ?? '';
      const code = parts[1]?.trim() ?? '';
      const rawFreq = parts[2]?.trim();
      const freq = rawFreq ? Number.parseInt(rawFreq, 10) : undefined;
      if (!word) continue;
      const isSpacedPinyin = /^[a-z]+(?:\s+[a-z]+)+$/i.test(code);
      entries.push(
        createEntry(word, {
          code,
          pinyin: isSpacedPinyin ? code.toLowerCase().split(/\s+/) : undefined,
          frequency: Number.isFinite(freq) ? freq : undefined,
          codeKind: isSpacedPinyin ? 'pinyin' : code ? 'shape' : 'none',
        }),
      );
    }
    const notices = cmdCount > 0 ? [`已跳过 ${cmdCount} 条 $ddcmd 多多命令词`] : [];
    return {
      entries,
      docMeta: { sourceFormatId: 'duoduo' },
      sectionStats: computeSectionStats(entries),
      notices,
    };
  },
  async export(entries, options) {
    const includeFreq = options?.includeFreq === true;
    const lines = entries
      .filter((e) => e.word && e.section !== 'blacklist' && e.section !== 'deleted')
      .map((e) => {
        if (!e.code) return e.word;
        if (includeFreq && e.frequency !== undefined && e.frequency > 0) {
          return `${e.word}\t${e.code}\t${Math.round(e.frequency)}`;
        }
        return `${e.word}\t${e.code}`;
      });
    return encodeTextLines(lines, options);
  },
};

/** 极点五笔码表：编码 词1 词2 ... */
export const jidianFormat: FormatPlugin = {
  meta: {
    id: 'jidian',
    name: '极点码表',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '极点五笔纯文本码表（编码 词1 词2...）',
  },
  sniff(head) {
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^[a-z]{1,6}\s+\S+/.test(line) && !line.includes('\t')) {
        matched++;
      }
    }
    return matched / lines.length >= 0.7 ? 0.8 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const code = parts[0]!;
      let rank = 0;
      for (let i = 1; i < parts.length; i++) {
        let word = parts[i]!;
        if (!word) continue;
        let flags: string[] | undefined;
        // 识别极点前缀标记：~ 生僻字词，^ 用户词组
        if (word.length > 1 && word.startsWith('~')) {
          word = word.slice(1);
          flags = ['rare'];
        } else if (word.length > 1 && word.startsWith('^')) {
          word = word.slice(1);
          flags = ['user'];
        }
        rank++;
        entries.push(createEntry(word, { code, rank, flags, codeKind: 'shape' }));
      }
    }
    return entries;
  },
  async export(entries, options) {
    const grouped = new Map<string, Array<{ entry: DictEntry; origIdx: number }>>();
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      if (
        !entry.word ||
        !entry.code ||
        entry.section === 'blacklist' ||
        entry.section === 'deleted'
      ) {
        continue;
      }
      const code = entry.code.replaceAll(/['\s]+/g, '');
      if (!code) continue;
      let list = grouped.get(code);
      if (!list) {
        list = [];
        grouped.set(code, list);
      }
      list.push({ entry, origIdx: i });
    }
    const lines: string[] = [];
    for (const [code, bucket] of grouped) {
      if (bucket.length > 1) {
        bucket.sort((a, b) => {
          const ra = a.entry.rank ?? Number.POSITIVE_INFINITY;
          const rb = b.entry.rank ?? Number.POSITIVE_INFINITY;
          if (ra !== rb) return ra - rb;
          const fa = a.entry.frequency ?? -1;
          const fb = b.entry.frequency ?? -1;
          if (fa !== fb) return fb - fa;
          return a.origIdx - b.origIdx;
        });
      }
      lines.push(`${code} ${bucket.map((b) => b.entry.word).join(' ')}`);
    }
    return encodeTextLines(lines, options);
  },
};

/** 搜狗拼音文本：'pin'yin 词条 */
export const sogouTxtFormat: FormatPlugin = {
  meta: {
    id: 'sogou_txt',
    name: '搜狗拼音文本',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: "搜狗拼音导出文本格式（'pin'yin 词条）",
  },
  sniff(head) {
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^'[a-z']+[\s\t]+\S+/.test(line)) matched++;
    }
    return matched / lines.length >= 0.7 ? 0.92 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const match = /^'?([a-zA-Z']+)[\s\t]+(.+)$/.exec(line);
      if (!match) continue;
      const syllables = match[1]!.split("'").filter(Boolean);
      const word = match[2]!.trim();
      if (word) {
        entries.push(
          createEntry(word, {
            pinyin: syllables,
            code: syllables.join("'"),
            codeKind: 'pinyin',
          }),
        );
      }
    }
    return entries;
  },
  async export(entries, options) {
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word) continue;
      const rawCode = e.code.trim();
      const py = rawCode ? rawCode.replaceAll(/\s+/g, "'") : (e.pinyin?.join("'") ?? '');
      if (!py) continue;
      lines.push(`'${py} ${e.word}`);
    }
    return encodeTextLines(lines, options);
  },
};

/** 百度拼音文本：词条<TAB>pin'yin<TAB>词频 */
export const baiduTxtFormat: FormatPlugin = {
  meta: {
    id: 'baidu_txt',
    name: '百度拼音文本',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: "百度拼音文本格式（词条<TAB>pin'yin<TAB>词频）",
  },
  sniff(head, filename) {
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (parts.length >= 2 && /[a-z]+'[a-z]+/.test(parts[1]!.trim())) {
        matched++;
      }
    }
    const ratio = matched / lines.length;
    if (ratio >= 0.5) {
      return filename.toLowerCase().includes('baidu') ? 0.95 : 0.88;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split('\t');
      const word = parts[0]?.trim() ?? '';
      const rawPy = (parts[1]?.trim() ?? '').replace(/^'+|'+$/g, '');
      const freq = parts[2] ? Number.parseInt(parts[2].trim(), 10) : undefined;
      if (!word) continue;
      const syllables = rawPy ? rawPy.split("'").filter(Boolean) : undefined;
      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables ? syllables.join("'") : rawPy,
          frequency: Number.isFinite(freq) ? freq : undefined,
          codeKind: syllables?.length ? 'pinyin' : 'none',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const trailingApostrophe = options?.trailingApostrophe !== false;
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word) continue;
      const rawCode = e.code.trim();
      const basePy = (
        rawCode ? rawCode.replaceAll(/\s+/g, "'") : (e.pinyin?.join("'") ?? '')
      ).replace(/^'+|'+$/g, '');
      const py = basePy && trailingApostrophe ? `${basePy}'` : basePy;
      const freq = e.frequency ?? 1;
      lines.push(`${e.word}\t${py}\t${freq}`);
    }
    return encodeTextLines(lines, options);
  },
};

/** 用户自定义短语：code,rank=word */
export const userPhraseFormat: FormatPlugin = {
  meta: {
    id: 'user_phrase',
    name: '用户自定义短语',
    category: 'phrase',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '通用自定义短语文本格式（编码,候选位=短语）',
  },
  sniff(head) {
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (
        /^[a-zA-Z0-9]+,\d+=.+/.test(line) ||
        /^[a-zA-Z0-9]+=.+/.test(line) ||
        /^[^,\t]+,[a-zA-Z0-9]+,\d+$/.test(line)
      ) {
        matched++;
      }
    }
    return matched / lines.length >= 0.7 ? 0.94 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const eqRankMatch = /^([^,=]+),(\d+)=(.+)$/.exec(line);
      if (eqRankMatch) {
        entries.push(
          createEntry(eqRankMatch[3]!, {
            code: eqRankMatch[1]!.trim(),
            rank: Number.parseInt(eqRankMatch[2]!, 10),
            codeKind: 'shape',
          }),
        );
        continue;
      }
      const eqSimpleMatch = /^([a-zA-Z0-9]+)=(.+)$/.exec(line);
      if (eqSimpleMatch) {
        entries.push(
          createEntry(eqSimpleMatch[2]!, {
            code: eqSimpleMatch[1]!.trim(),
            rank: 1,
            codeKind: 'shape',
          }),
        );
        continue;
      }
      // 兼容 rose 的 word,code,rank 格式
      const csvPhraseMatch = /^([^,]+),([a-zA-Z0-9]+),(\d+)$/.exec(line);
      if (csvPhraseMatch) {
        entries.push(
          createEntry(csvPhraseMatch[1]!, {
            code: csvPhraseMatch[2]!.trim(),
            rank: Number.parseInt(csvPhraseMatch[3]!, 10),
            codeKind: 'shape',
          }),
        );
      }
    }
    return entries;
  },
  async export(entries, options) {
    const style =
      options?.phraseStyle === 'word_code_rank' ? 'word_code_rank' : 'code_rank_eq_word';
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || !e.code) continue;
      const rank = e.rank ?? 1;
      if (style === 'word_code_rank') {
        lines.push(`${e.word},${e.code},${rank}`);
      } else {
        lines.push(`${e.code},${rank}=${e.word}`);
      }
    }
    return encodeTextLines(lines, options);
  },
};

/** QQ 拼音文本：pin'yin 词条 词频 */
export const qqTxtFormat: FormatPlugin = {
  meta: {
    id: 'qq_txt',
    name: 'QQ 拼音文本',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: "QQ 拼音文本词库（pin'yin 词条 词频）",
  },
  sniff(head, filename) {
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^[a-z]+(?:'[a-z]+)+\s+\S+/.test(line)) matched++;
    }
    if (matched / lines.length >= 0.7) {
      return filename.toLowerCase().includes('qq') ? 0.94 : 0.86;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';')) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const rawPy = parts[0]!;
      const word = parts[1]!;
      const freq = parts[2] ? Number.parseInt(parts[2], 10) : undefined;
      const pinyin = rawPy.split("'").filter(Boolean);
      entries.push(
        createEntry(word, {
          pinyin,
          code: rawPy,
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
      const py = rawCode ? rawCode.replaceAll(/\s+/g, "'") : (e.pinyin?.join("'") ?? '');
      if (!py) continue;
      lines.push(`${py} ${e.word} ${e.frequency ?? 1}`);
    }
    return encodeTextLines(lines, options);
  },
};

/** 百度手机码表：编码<TAB>词条（兼容空格导入，默认按码排序） */
export const baiduShoujiFormat: FormatPlugin = {
  meta: {
    id: 'baidu_shouji',
    name: '百度手机码表',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '百度手机输入法自定义纯文本码表（编码<TAB>词条）',
  },
  sniff(head, filename) {
    const lower = filename.toLowerCase();
    if (!lower.includes('baidu') && !lower.includes('shouji')) return 0;
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^[a-zA-Z0-9;.,/]+[\t\s]+\S+$/.test(line)) matched++;
    }
    return matched / lines.length >= 0.7 ? 0.88 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      const parts = line.includes('\t') ? line.split('\t') : line.split(/\s+/);
      if (parts.length < 2) continue;
      const code = parts[0]!.trim();
      const word = parts[1]!.trim();
      if (word) entries.push(createEntry(word, { code, codeKind: 'shape' }));
    }
    return entries;
  },
  async export(entries, options) {
    const valid = entries
      .filter((e) => e.word && e.code)
      .slice()
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    const lines = valid.map((e) => `${e.code}\t${e.word}`);
    return encodeTextLines(lines, options);
  },
};

/** 冰凌五笔码表：[CODETABLE] 后 编码<TAB>词条 */
export const binglingFormat: FormatPlugin = {
  meta: {
    id: 'bingling',
    name: '冰凌五笔码表',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '冰凌输入法纯文本码表（自动识别 [CODETABLE] 标记，编码<TAB>词条）',
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    if (sample.includes('[CODETABLE]')) return 0.96;
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (parts.length === 2 && /^[a-z]{1,6}$/.test(parts[0]!.trim())) {
        matched++;
      }
    }
    if (matched / lines.length >= 0.7) {
      return filename.toLowerCase().includes('bingling') ? 0.94 : 0.76;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const rawLines = text.split(/\r?\n/);
    const markerIdx = rawLines.findIndex((l) => l.trim().toUpperCase() === '[CODETABLE]');
    const startIdx = markerIdx >= 0 ? markerIdx + 1 : 0;
    const entries: DictEntry[] = [];
    for (let i = startIdx; i < rawLines.length; i++) {
      const line = rawLines[i]!.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      const parts = line.split('\t');
      if (parts.length < 2) continue;
      entries.push(createEntry(parts[1]!.trim(), { code: parts[0]!.trim(), codeKind: 'shape' }));
    }
    return entries;
  },
  async export(entries, options) {
    const valid = entries
      .filter((e) => e.word && e.code)
      .slice()
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    const lines = valid.map((e) => `${e.code}\t${e.word}`);
    return encodeTextLines(lines, options);
  },
};

/** 小小输入法码表：编码 词1 词2... */
export const xiaoxiaoFormat: FormatPlugin = {
  meta: {
    id: 'xiaoxiao',
    name: '小小输入法码表',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '小小输入法 (Yong) 纯文本码表（支持 [DATA] 标记，编码 词1 词2...）',
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    if (sample.includes('[DATA]') && sample.includes('encode=')) return 0.96;
    const lower = filename.toLowerCase();
    if (lower.includes('xiaoxiao') || lower.includes('yong')) {
      const lines = getSampleLines(head);
      if (lines.length > 0 && lines.every((l) => /^[a-zA-Z0-9;.,/]+\s+\S+/.test(l))) {
        return 0.9;
      }
    }
    return 0;
  },
  async import(data) {
    return (await xiaoxiaoFormat.importDocument!(data)).entries;
  },
  async importDocument(data): Promise<DictDocument> {
    const text = decodeTextAuto(data);
    const rawLines = text.split(/\r?\n/);
    const dataIdx = rawLines.findIndex((l) => l.trim().toUpperCase() === '[DATA]');
    const startIdx = dataIdx >= 0 ? dataIdx + 1 : 0;
    const customHeader = dataIdx >= 0 ? rawLines.slice(0, dataIdx + 1).join('\n') : undefined;
    const entries: DictEntry[] = [];
    for (let i = startIdx; i < rawLines.length; i++) {
      const line = rawLines[i]!.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const code = parts[0]!;
      let rank = 0;
      for (let j = 1; j < parts.length; j++) {
        const word = parts[j]!;
        if (word) {
          rank++;
          entries.push(createEntry(word, { code, rank, codeKind: 'shape' }));
        }
      }
    }
    return {
      entries,
      docMeta: { sourceFormatId: 'xiaoxiao', customHeader },
      sectionStats: computeSectionStats(entries),
      notices: customHeader ? ['已保留 [DATA] 前配置头，导出小小码表时自动回写'] : [],
    };
  },
  async export(entries, options) {
    return xiaoxiaoFormat.exportDocument!(
      { entries, docMeta: {}, sectionStats: computeSectionStats(entries), notices: [] },
      options,
    );
  },
  async exportDocument(doc, options) {
    const grouped = new Map<string, Array<{ entry: DictEntry; origIdx: number }>>();
    for (let i = 0; i < doc.entries.length; i++) {
      const e = doc.entries[i]!;
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const code = e.code.replaceAll(/['\s]+/g, '');
      if (!code) continue;
      let list = grouped.get(code);
      if (!list) {
        list = [];
        grouped.set(code, list);
      }
      list.push({ entry: e, origIdx: i });
    }
    const lines: string[] = [];
    if (doc.docMeta?.sourceFormatId === 'xiaoxiao' && doc.docMeta.customHeader) {
      lines.push(...doc.docMeta.customHeader.split(/\r?\n/));
    }
    for (const [code, bucket] of grouped) {
      if (bucket.length > 1) {
        bucket.sort((a, b) => {
          const ra = a.entry.rank ?? Number.POSITIVE_INFINITY;
          const rb = b.entry.rank ?? Number.POSITIVE_INFINITY;
          if (ra !== rb) return ra - rb;
          const fa = a.entry.frequency ?? -1;
          const fb = b.entry.frequency ?? -1;
          if (fa !== fb) return fb - fa;
          return a.origIdx - b.origIdx;
        });
      }
      lines.push(`${code} ${bucket.map((b) => b.entry.word).join(' ')}`);
    }
    return encodeTextLines(lines, options);
  },
};

/** 谷歌拼音文本：词条<TAB>词频<TAB>pin yin */
export const googleTxtFormat: FormatPlugin = {
  meta: {
    id: 'google_txt',
    name: '谷歌拼音文本',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '谷歌拼音导入导出文本格式（词条<TAB>词频<TAB>pin yin）',
  },
  sniff(head, filename) {
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (
        parts.length === 3 &&
        /^\d+$/.test(parts[1]!.trim()) &&
        /^[a-z]+(?:\s+[a-z]+)*$/i.test(parts[2]!.trim())
      ) {
        matched++;
      }
    }
    if (matched / lines.length >= 0.7) {
      return filename.toLowerCase().includes('google') ? 0.96 : 0.89;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      const word = parts[0]!.trim();
      const freq = Number.parseInt(parts[1]!.trim(), 10);
      const py = parts[2]!.trim();
      if (!word) continue;
      const syllables = py ? py.split(/\s+/).filter(Boolean) : undefined;
      entries.push(
        createEntry(word, {
          code: syllables ? syllables.join(' ') : py,
          pinyin: syllables,
          frequency: Number.isFinite(freq) ? freq : undefined,
          codeKind: syllables?.length ? 'pinyin' : 'none',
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
      const py = rawCode ? rawCode.replaceAll("'", ' ') : (e.pinyin?.join(' ') ?? '');
      if (!py) continue;
      lines.push(`${e.word}\t${e.frequency ?? 1}\t${py}`);
    }
    return encodeTextLines(lines, options);
  },
};

/** 纯词组：每行一个词 */
export const wordsOnlyFormat: FormatPlugin = {
  meta: {
    id: 'words',
    name: '纯词组',
    category: 'words',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '无编码纯词组列表，每行一个词条 (.txt)',
  },
  sniff(head, filename) {
    if (!filename.toLowerCase().endsWith('.txt')) return 0;
    const lines = getSampleLines(head);
    if (lines.length === 0) return 0;
    const singleToken = lines.filter((l) => !l.includes('\t') && !l.includes(' ')).length;
    return singleToken / lines.length >= 0.8 ? 0.55 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const word = rawLine.trim();
      if (!word || word.startsWith('#') || word.startsWith(';')) continue;
      entries.push(createEntry(word, { codeKind: 'none' }));
    }
    return entries;
  },
  async export(entries, options) {
    const lines = entries.filter((e) => e.word).map((e) => e.word);
    return encodeTextLines(lines, options);
  },
};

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
    category: 'generic',
    extensions: ['.csv'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '通用 UTF-8 CSV 表格（word,code,pinyin,frequency,rank）',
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

/** JSON 格式 */
export const jsonFormat: FormatPlugin = {
  meta: {
    id: 'json',
    name: 'JSON 数据',
    category: 'generic',
    extensions: ['.json'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '结构化 JSON 词条数组 (.json)',
  },
  sniff(head, filename) {
    if (filename.toLowerCase().endsWith('.json')) return 0.95;
    const trimmed = decodeTextAuto(head.subarray(0, 64)).trimStart();
    return trimmed.startsWith('[') ? 0.7 : 0;
  },
  async import(data) {
    const parsed: unknown = JSON.parse(decodeTextAuto(data));
    if (!Array.isArray(parsed)) {
      throw new Error('JSON 词库必须是数组');
    }
    const entries: DictEntry[] = [];
    for (const item of parsed) {
      if (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { word?: unknown }).word === 'string'
      ) {
        const obj = item as Partial<DictEntry> & { word: string };
        entries.push(createEntry(obj.word, obj));
      }
    }
    return entries;
  },
  async export(entries) {
    return encodeUtf8(`${JSON.stringify(entries, null, 2)}\n`);
  },
};
