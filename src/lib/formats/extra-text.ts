import { createEntry, type DictEntry, toRunes } from '../core/types.ts';
import { decodeTextAuto, encodeTextLines } from './binary.ts';
import type { FormatPlugin } from './types.ts';

function sampleLines(head: Uint8Array, max = 20): string[] {
  return decodeTextAuto(head.subarray(0, 8192))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, max);
}

// ============================================================================
// 1. QQ 输入法自定义短语（qqdy · .ini，UTF-16LE）：编码=候位,词语
// ============================================================================
export const qqPhraseFormat: FormatPlugin = {
  meta: {
    id: 'qqdy',
    name: 'QQ 自定义短语',
    category: 'phrase',
    extensions: ['.ini', '.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description:
      'QQ 输入法自定义短语格式 (UTF-16LE .ini，行格式「编码=候位,词语」，跳过 $[...] 符号集)',
  },
  sniff(head, filename) {
    const lines = sampleLines(head).filter((l) => !l.startsWith(';') && !l.startsWith('#'));
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^[a-zA-Z0-9_-]+=\d+,.+$/.test(line)) matched++;
    }
    if (matched / lines.length >= 0.7) {
      return filename.toLowerCase().endsWith('.ini') ? 0.96 : 0.92;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const code = line.slice(0, eq).trim();
      if (!code) continue;

      const rest = line.slice(eq + 1);
      // 跳过 QQ 内置符号集定义：如 zzbd=$[　、。…]
      if (rest.startsWith('$[')) continue;

      const comma = rest.indexOf(',');
      if (comma <= 0) continue;
      const rank = Number.parseInt(rest.slice(0, comma), 10);
      if (!Number.isFinite(rank) || rank < 0) continue;
      const word = rest.slice(comma + 1);
      if (!word) continue;

      const isCompactPinyin = /^[a-z]+$/i.test(code) && /[\p{Script=Han}]/u.test(word);
      entries.push(
        createEntry(word, {
          code,
          rank: rank || 1,
          codeKind: isCompactPinyin ? 'compact_pinyin' : 'shortcut',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const positions = new Map<string, number>();
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const code = e.code.trim().replaceAll(/['\s]+/g, '');
      if (!code) continue;
      const nextPos = (positions.get(code) ?? 0) + 1;
      positions.set(code, nextPos);
      const rank = e.rank && e.rank > 0 ? e.rank : nextPos;
      lines.push(`${code}=${rank},${e.word.replaceAll(/\r?\n/g, ' ')}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-16le',
      lineEnding: '\r\n',
      ...options,
    });
  },
};

// ============================================================================
// 2. 落格输入法扩展词库（logcg · .txt）：词语\t撇号拼音\t倒序权重(越小越前)
// ============================================================================
const LOGCG_MAX_WEIGHT = 10000;

function freqToLogcgWeight(freq: number | undefined, weightHint?: number): number {
  if (weightHint !== undefined && Number.isFinite(weightHint) && weightHint >= 0) {
    return Math.round(weightHint);
  }
  if (!freq || freq <= 0) return 1000;
  // 词频越大权重越小：log10(10^6)=6 -> 0，log10(1)=0 -> 6000
  const inv = Math.round((6 - Math.min(6, Math.log10(Math.max(1, freq)))) * 1000);
  return Math.max(0, Math.min(LOGCG_MAX_WEIGHT, inv));
}

export const logcgFormat: FormatPlugin = {
  meta: {
    id: 'logcg',
    name: '落格输入法扩展词库',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description:
      'macOS / iOS 落格输入法扩展词库（词 <TAB> 撇号拼音 <TAB> 倒序权重，数字越小越靠前）',
  },
  sniff(head, filename) {
    const lower = filename.toLowerCase();
    const lines = sampleLines(head).filter((l) => !l.startsWith('#'));
    if (lines.length === 0) return 0;
    let matched = 0;
    let hasZeroWeight = false;
    for (const line of lines) {
      const parts = line.split('\t');
      if (
        parts.length >= 2 &&
        parts.length <= 3 &&
        /^[a-z]+(?:'[a-z]+)+$/i.test(parts[1]!.trim())
      ) {
        matched++;
        if (parts[2]?.trim() === '0') hasZeroWeight = true;
      }
    }
    if (matched / lines.length >= 0.7) {
      if (lower.includes('logcg') || lower.includes('落格')) return 0.96;
      if (hasZeroWeight) return 0.78;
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
      if (parts.length < 2) continue;
      const word = parts[0]!.trim();
      const rawPy = parts[1]!.trim().toLowerCase();
      const syllables = rawPy.split("'").filter(Boolean);
      if (!word || syllables.length === 0) continue;

      const rawW = parts[2] !== undefined ? Number(parts[2].trim()) : undefined;
      const weightHint =
        rawW !== undefined && Number.isFinite(rawW) && rawW >= 0 ? rawW : undefined;
      const frequency =
        weightHint !== undefined
          ? Math.max(1, Math.round(10 ** Math.max(0, 6 - weightHint / 1000)))
          : undefined;

      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables.join("'"),
          frequency,
          weightHint,
          codeKind: 'pinyin',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const syls =
        e.pinyin && e.pinyin.length > 0
          ? e.pinyin
          : e.code
              .trim()
              .split(/['\s]+/)
              .filter(Boolean);
      if (syls.length === 0) continue;
      const py = syls.map((s) => s.toLowerCase().replaceAll('ü', 'v')).join("'");
      const w = freqToLogcgWeight(e.frequency, e.weightHint);
      lines.push(`${e.word.replaceAll(/[\t\r\n]/g, '')}\t${py}\t${w}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-8',
      lineEnding: '\n',
      ...options,
    });
  },
};

// ============================================================================
// 3. 水杉输入法全拼词库（sspy · .txt，UTF-8 BOM）：词语\t全拼\t权重
// ============================================================================
export const metasequoiaFormat: FormatPlugin = {
  meta: {
    id: 'sspy',
    name: '水杉输入法（全拼）',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description:
      '水杉输入法全拼词库 (UTF-8 BOM，词语 <TAB> 撇号全拼 <TAB> 权重，自动过滤字数与音节不符词条)',
  },
  sniff(head, filename) {
    const lower = filename.toLowerCase();
    const lines = sampleLines(head).filter((l) => !l.startsWith('#'));
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (
        parts.length >= 2 &&
        parts.length <= 3 &&
        /^[a-z]+(?:'[a-z]+)*$/i.test(parts[1]!.trim())
      ) {
        matched++;
      }
    }
    if (
      matched / lines.length >= 0.7 &&
      (lower.includes('sspy') || lower.includes('水杉') || lower.includes('metasequoia'))
    ) {
      return 0.96;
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
      if (parts.length !== 2 && parts.length !== 3) continue;
      const word = parts[0]!.trim();
      const syllables = parts[1]!
        .trim()
        .toLowerCase()
        .split("'")
        .map((s) => s.trim())
        .filter(Boolean);
      if (!word || syllables.length === 0) continue;
      const rawFreq = parts.length === 3 ? Number.parseInt(parts[2]!.trim(), 10) : 0;
      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables.join("'"),
          frequency: Number.isFinite(rawFreq) && rawFreq > 0 ? rawFreq : undefined,
          codeKind: 'pinyin',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      if (/[\t\r\n]/.test(e.word)) continue;
      const rawSyls =
        e.pinyin && e.pinyin.length > 0
          ? e.pinyin
          : e.code
              .trim()
              .split(/['\s]+/)
              .filter(Boolean);
      if (rawSyls.length === 0) continue;

      const syls: string[] = [];
      let ok = true;
      for (const raw of rawSyls) {
        let s = raw.trim().toLowerCase().replaceAll('ü', 'v');
        if (s === 'lue') s = 'lve';
        else if (s === 'nue') s = 'nve';
        if (!s || !/^[a-z]+$/.test(s)) {
          ok = false;
          break;
        }
        syls.push(s);
      }
      // 水杉要求词面码点数 == 音节数，否则整行导入失败
      if (!ok || toRunes(e.word).length !== syls.length) continue;

      const weight = e.frequency && e.frequency > 1 ? Math.round(e.frequency) : 100;
      lines.push(`${e.word}\t${syls.join("'")}\t${weight}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-8-bom',
      lineEnding: '\n',
      ...options,
    });
  },
};

// ============================================================================
// 4. 手心输入法（sxpy · .txt，UTF-16LE）：词语\t撇号拼音\t词频
// ============================================================================
export const shouxinFormat: FormatPlugin = {
  meta: {
    id: 'sxpy',
    name: '手心输入法',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '手心输入法纯文本词库 (UTF-16LE，词语 <TAB> 撇号拼音 <TAB> 词频)',
  },
  sniff(head, filename) {
    const lower = filename.toLowerCase();
    const lines = sampleLines(head);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (
        parts.length >= 3 &&
        /^[a-z]+(?:'[a-z]+)*$/i.test(parts[1]!.trim()) &&
        /^\d+$/.test(parts[2]!.trim())
      ) {
        matched++;
      }
    }
    if (
      matched / lines.length >= 0.7 &&
      (lower.includes('shouxin') || lower.includes('sxpy') || lower.includes('手心'))
    ) {
      return 0.96;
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
      if (parts.length < 3) continue;
      const word = parts[0]!.trim();
      const syllables = parts[1]!.trim().toLowerCase().split("'").filter(Boolean);
      const freq = Number.parseInt(parts[2]!.trim(), 10);
      if (!word || syllables.length === 0) continue;
      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables.join("'"),
          frequency: Number.isFinite(freq) && freq > 0 ? freq : undefined,
          codeKind: 'pinyin',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const syls =
        e.pinyin && e.pinyin.length > 0
          ? e.pinyin
          : e.code
              .trim()
              .split(/['\s]+/)
              .filter(Boolean);
      if (syls.length === 0) continue;
      const freq = e.frequency && e.frequency > 0 ? Math.round(e.frequency) : 1;
      lines.push(`${e.word.replaceAll(/[\t\r\n]/g, '')}\t${syls.join("'")}\t${freq}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-16le',
      lineEnding: '\r\n',
      ...options,
    });
  },
};

// ============================================================================
// 5. 讯飞输入法（ifly · .txt，UTF-8）：带注释头的纯词条文本
// ============================================================================
const IFLY_HEADER = (count: number) => `###注释部分，请勿修改###
#此文本文件为讯飞输入法用户词库导出所生成
#版本信息:30000008
#词库容量:16384
#词条个数:${count}
#讯飞输入法下载地址:
#http://ime.voicecloud.cn

###格式说明###
#文本编码方式:UTF-8
#词条 类型
#词条部分：限纯中文或纯英文词条，不含空格。中文词条长度上限为16，英文词条长度上限为32
#类型取值：1－联系人，0－其它，若无此项或取值非法，则默认做0处理

###以下为正文内容###`;

export const iflyFormat: FormatPlugin = {
  meta: {
    id: 'ifly',
    name: '讯飞输入法',
    category: 'words',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    description: '讯飞输入法用户词库文本格式（UTF-8 带官方注释头，2~16 字纯词条）',
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    if (sample.includes('讯飞输入法用户词库') || sample.includes('ime.voicecloud.cn')) {
      return 0.99;
    }
    if (filename.toLowerCase().includes('ifly') || filename.includes('讯飞')) {
      return 0.85;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const word = line.split(/\s+/)[0]?.trim();
      if (word) {
        entries.push(createEntry(word, { code: '', codeKind: 'unknown' }));
      }
    }
    return entries;
  },
  async export(entries, options) {
    const words: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const w = e.word.trim();
      const len = toRunes(w).length;
      if (len >= 2 && len <= 16 && !/\s/.test(w)) {
        words.push(w);
      }
    }
    const headerLines = IFLY_HEADER(words.length).split('\n');
    return encodeTextLines([...headerLines, ...words], {
      encoding: 'utf-8',
      lineEnding: '\n',
      ...options,
    });
  },
};
