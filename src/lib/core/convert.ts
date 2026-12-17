import { isLikelyCompactPinyin, restoreCompactPinyin } from './bridge.ts';
import { applyCompose, parseComposeFormula } from './compose.ts';
import {
  type CodeSeparatorSetting,
  resolveTargetSeparator,
  resolveTargetUmlaut,
  type UmlautSetting,
} from './format-link.ts';
import { applyDedupe, applyFilter, applyMapCol, applySort, applyTransform } from './ops.ts';
import {
  type ComposeBranch,
  type ComposeSourceDef,
  createEntry,
  type EntryRow,
  type MapTable,
  type TransformStepConfig,
  toRunes,
} from './types.ts';

export type SourceRole =
  'merge' | 'subtract' | 'freq_ref' | 'pinyin_ref' | 'char_table' | 'charset';

export type ReencodeMode = 'none' | 'pinyin' | 'shuangpin' | 'char-table';

export interface RegexFilterRule {
  id: string;
  enabled: boolean;
  target: 'word' | 'code';
  action: 'exclude' | 'include' | 'replace';
  pattern: string;
  replacement?: string;
}

export interface ConvertFilterOptions {
  /** 过滤含英文字母的词条 */
  dropEnglish: boolean;
  /** 过滤含数字的词条 */
  dropNumbers: boolean;
  /** 过滤含空白字符的词条 */
  dropSpaces: boolean;
  /** 过滤含标点与符号的词条 */
  dropPunctuation: boolean;
  /** 仅保留纯汉字词条 */
  onlyHan: boolean;
  /** 仅保留首字为汉字的词条（FirstCJK） */
  firstCharHan: boolean;
  /** 过滤含非英文字母编码（保留空格与撇号分隔符） */
  onlyAlphaCode: boolean;
  /** 词频区间过滤 */
  minFreq?: number;
  maxFreq?: number;
  /** 按词频降序保留前 N%（1~100） */
  topPercent?: number;
  /** 按词频降序保留前 N 条 */
  topCount?: number;
  /** 编码长度区间过滤 */
  minCodeLen?: number;
  maxCodeLen?: number;
  /** 启用上传的自定义字集白名单 */
  useCustomCharset: boolean;
  /** 多条自定义正则过滤/替换规则 */
  regexRules: RegexFilterRule[];
}

export interface ConvertNormalizeOptions {
  /** 去除词条首尾空白 */
  trimWord: boolean;
  /** 词条全角字母数字转半角 */
  fullWidthToHalf: boolean;
  /** 编码统一转为小写 */
  lowercaseCode: boolean;
  /** 词频批量处理 */
  freqMode: 'keep' | 'fillMissing' | 'setAll' | 'clear';
  defaultFreq: number;
}

export interface ConvertOptions {
  /** 目标导出格式 ID（用于默认分隔符与 ü 表示跟随目标格式） */
  targetFormatId?: string;
  /** 去重策略 */
  dedupe: 'none' | 'word+code' | 'word';
  /** 去重时保留/合并策略 */
  dedupeKeep: 'maxFreq' | 'sumFreq' | 'first' | 'last';
  /** 繁简转换（OpenCC） */
  opencc: '' | 's2t' | 't2s' | 's2tw' | 'tw2s' | 's2hk';
  /** 词条字数过滤 */
  minWordLen?: number;
  maxWordLen?: number;
  /** 仅保留通用规范汉字 8105 */
  onlyCharset8105: boolean;
  /** 过滤空编码词条 */
  dropEmptyCode: boolean;
  /** 候位 rank 编排（适合微软自定义短语 / 搜狗短语） */
  rankMode: 'none' | 'autoByCode' | 'clear';
  /** 复合排序方式 */
  sortBy: 'none' | 'code' | 'freq-desc' | 'wordLen';
  /** 过滤选项 */
  filters: ConvertFilterOptions;
  /** 词条/编码/词频归一化清洗 */
  normalize: ConvertNormalizeOptions;
  /** 重新编码（仅聚焦：全拼 / 双拼(整句 & 4码) / 五笔形码(4码)） */
  reencode: {
    mode: ReencodeMode;
    /** 统一编码分隔符：auto=跟随目标格式 | 空格 | 撇号 ' | 无分隔 */
    codeSep: CodeSeparatorSetting;
    /** mode='pinyin' 时的作用域：仅补全缺失/反拆连拼 | 仅还原连写拼音切分 | 全部覆盖重注 */
    pinyinScope: 'fillEmpty' | 'segmentCompact' | 'overwrite';
    /** mode='pinyin' 时的拼音风格：无声调 | 数字声调 | 首字母简拼 */
    pinyinStyle: 'normal' | 'toneNum' | 'initials';
    /** mode='pinyin' 时 ü 的表示：auto=跟随目标格式 | v | u */
    pinyinUmlaut: UmlautSetting;
    /** 混合词后处理：编码中是否保留英文 */
    mixedKeepEnglish: boolean;
    /** 混合词后处理：数字在编码中如何处理 */
    mixedNumberMode: 'keep' | 'drop' | 'toChinese';
    /** 混合词后处理：编码中是否保留标点符号 */
    mixedKeepPunctuation: boolean;
    /** mode='shuangpin' 时的双拼方案 ID（内置库或用户自定义） */
    shuangpinId: string;
    /** 当 shuangpinId 为用户自定义方案时携带其完整定义 */
    customShuangpinMap?: MapTable;
    /** mode='shuangpin' 时的形态：整句 | 4码定长 */
    shuangpinStyle: 'sentence' | 'fixed4';
    /** mode='shuangpin' 遇到飞键多键时的策略：仅首键 | 展开全部 */
    shuangpinMultiKey: 'first' | 'expand';
    /** mode='char-table' 时的五笔单字表来源：86 / 98 / 新世纪 / 自定义 */
    charTableSource: 'lib_wubi86' | 'lib_wubi98' | 'lib_wubi06' | 'custom';
    /** mode='char-table' 时的 4 码组词规则：ABCC | AABC */
    charRuleStyle: 'shape4' | 'shape4_aabc';
    /** 单字表一字多码时的策略：仅首码 | 展开全部 */
    charMultiCode: 'first' | 'expand';
    /** 重编码缺字/缺码时的回退策略 */
    onMissing: 'empty' | 'keepOriginal' | 'keepChar' | 'drop';
  };
}

export function createDefaultFilterOptions(): ConvertFilterOptions {
  return {
    dropEnglish: false,
    dropNumbers: false,
    dropSpaces: false,
    dropPunctuation: false,
    onlyHan: false,
    firstCharHan: false,
    onlyAlphaCode: false,
    minFreq: undefined,
    maxFreq: undefined,
    topPercent: undefined,
    topCount: undefined,
    minCodeLen: undefined,
    maxCodeLen: undefined,
    useCustomCharset: false,
    regexRules: [],
  };
}

export function createDefaultNormalizeOptions(): ConvertNormalizeOptions {
  return {
    trimWord: false,
    fullWidthToHalf: false,
    lowercaseCode: false,
    freqMode: 'keep',
    defaultFreq: 1,
  };
}

export function createDefaultConvertOptions(targetFormatId?: string): ConvertOptions {
  return {
    targetFormatId,
    dedupe: 'word+code',
    dedupeKeep: 'maxFreq',
    opencc: '',
    minWordLen: undefined,
    maxWordLen: undefined,
    onlyCharset8105: false,
    dropEmptyCode: false,
    rankMode: 'none',
    sortBy: 'none',
    filters: createDefaultFilterOptions(),
    normalize: createDefaultNormalizeOptions(),
    reencode: {
      mode: 'none',
      codeSep: 'auto',
      pinyinScope: 'fillEmpty',
      pinyinStyle: 'normal',
      pinyinUmlaut: 'auto',
      mixedKeepEnglish: true,
      mixedNumberMode: 'keep',
      mixedKeepPunctuation: false,
      shuangpinId: 'lib_map_xiaohe',
      shuangpinStyle: 'sentence',
      shuangpinMultiKey: 'first',
      charTableSource: 'lib_wubi86',
      charRuleStyle: 'shape4',
      charMultiCode: 'first',
      onMissing: 'empty',
    },
  };
}

/** 统计当前启用的清洗与过滤规则数（用于「清洗」标签徽标） */
export function countActiveCleanRules(options: ConvertOptions): number {
  const f = options.filters;
  const n = options.normalize;
  let count = 0;
  if (options.opencc) count++;
  if (options.minWordLen !== undefined || options.maxWordLen !== undefined) count++;
  if (options.onlyCharset8105) count++;
  if (options.dropEmptyCode) count++;
  if (options.rankMode !== 'none') count++;
  if (options.sortBy !== 'none') count++;
  if (options.dedupe !== 'word+code') count++;
  if (f.dropEnglish) count++;
  if (f.dropNumbers) count++;
  if (f.dropSpaces) count++;
  if (f.dropPunctuation) count++;
  if (f.onlyHan) count++;
  if (f.firstCharHan) count++;
  if (f.onlyAlphaCode) count++;
  if (f.minFreq !== undefined || f.maxFreq !== undefined) count++;
  if (f.topPercent !== undefined && f.topPercent > 0 && f.topPercent < 100) count++;
  if (f.topCount !== undefined && f.topCount > 0) count++;
  if (f.minCodeLen !== undefined || f.maxCodeLen !== undefined) count++;
  if (f.useCustomCharset) count++;
  for (const r of f.regexRules) {
    if (r.enabled && r.pattern.length > 0) count++;
  }
  if (n.trimWord) count++;
  if (n.fullWidthToHalf) count++;
  if (n.lowercaseCode) count++;
  if (n.freqMode !== 'keep') count++;
  return count;
}

/** 兼容旧调用名 */
export const countActiveAdvancedFilters = countActiveCleanRules;

export interface ConvertStageDrops {
  subtracted: number;
  normalizedDropped: number;
  filteredWord: number;
  filteredCode: number;
  deduped: number;
  topTrimmed: number;
}

export interface ConvertStats {
  sourceCount: number;
  inputCount: number;
  outputCount: number;
  emptyCodeCount: number;
  duplicateCount: number;
  missingCount: number;
  durationMs: number;
  stageDrops?: ConvertStageDrops;
}

export interface ConvertRunHelpers {
  loadCharset8105: () => Promise<EntryRow[]>;
  loadCustomCharset?: () => Promise<EntryRow[]>;
  loadCharTable: (source: ConvertOptions['reencode']['charTableSource']) => Promise<EntryRow[]>;
  getShuangpinMap: (id: string) => MapTable | undefined;
  annotator: (word: string, withTone: boolean) => Promise<string[]>;
  getOpenCC: (mode: 's2t' | 't2s' | 's2tw' | 'tw2s' | 's2hk') => Promise<(s: string) => string>;
}

/** 统一统计词条流中的空码、重码（与筛选视图条数完全一致）与缺码数量 */
export function computeConvertCounts(rows: EntryRow[]): {
  emptyCodeCount: number;
  duplicateCount: number;
  missingCount: number;
} {
  let emptyCodeCount = 0;
  let missingCount = 0;
  const codeCounts = new Map<string, number>();

  for (const r of rows) {
    const code = r.code.trim();
    if (!code) emptyCodeCount++;
    else codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
    if (r.missing) missingCount++;
  }

  let duplicateCount = 0;
  for (const n of codeCounts.values()) {
    if (n > 1) duplicateCount += n;
  }

  return { emptyCodeCount, duplicateCount, missingCount };
}

const DIGIT_PINYIN = ['ling', 'yi', 'er', 'san', 'si', 'wu', 'liu', 'qi', 'ba', 'jiu'] as const;
const DIGIT_PINYIN_TONE = [
  'ling2',
  'yi1',
  'er4',
  'san1',
  'si4',
  'wu3',
  'liu4',
  'qi1',
  'ba1',
  'jiu3',
] as const;

function toHalfWidthAscii(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x3000) {
      out += ' ';
    } else if (code >= 0xff01 && code <= 0xff5e) {
      out += String.fromCharCode(code - 0xfee0);
    } else {
      out += text[i]!;
    }
  }
  return out;
}

function isHanChar(ch: string): boolean {
  return /\p{Script=Han}/u.test(ch);
}

function isAsciiLetterChar(ch: string): boolean {
  return /^[A-Za-z]$/.test(ch);
}

function isDigitChar(ch: string): boolean {
  return /^[0-9]$/.test(ch);
}

function isPunctOrSymbol(ch: string): boolean {
  return /[\p{P}\p{S}]/u.test(ch);
}

/** 构造词条的逐字拼音音节（支持保留已有拼音、连拼反拆、以及混合词英/数/标点策略） */
async function annotateWordSyllables(
  row: EntryRow,
  re: ConvertOptions['reencode'],
  annotator: ConvertRunHelpers['annotator'],
): Promise<string[]> {
  const withTone = re.pinyinStyle === 'toneNum';

  // 1. 尝试保留已有准确拼音（优先消费无损锁存的 cols.py，再读 row.pinyin 或原编码）
  if (re.pinyinScope !== 'overwrite' && re.pinyinStyle !== 'toneNum' && row.codeKind !== 'shape') {
    const lockedPy = row.cols?.py?.[0]?.trim();
    if (lockedPy && re.pinyinScope !== 'segmentCompact') {
      return lockedPy
        .toLowerCase()
        .split(/['\s]+/)
        .filter(Boolean);
    }
    if (row.pinyin && row.pinyin.length > 0) {
      return row.pinyin.map((s) => s.trim().toLowerCase()).filter(Boolean);
    }
    const rawCode = row.code.trim();
    if (rawCode && /['\s]/.test(rawCode) && /^[a-zü'\s]+$/i.test(rawCode)) {
      return rawCode
        .toLowerCase()
        .replace(/ü/g, 'v')
        .split(/['\s]+/)
        .filter(Boolean);
    }
    // 无分隔符连写拼音（如 Gboard / 微软短语）：通过词字对齐 DP + 注音器高精度还原音节
    if (rawCode && /^[a-zü]+$/i.test(rawCode)) {
      const normalizedCompact = rawCode.toLowerCase().replace(/ü/g, 'v');
      const restored = await restoreCompactPinyin(row.word, normalizedCompact, (w) =>
        annotator(w, false),
      );
      if (restored && restored.length > 0) {
        return restored;
      }
    }
  }

  const chars = toRunes(row.word);
  const hasNonHan = chars.some((c) => !isHanChar(c));

  // 纯汉字词条直接整词调用 annotator，保留多音字词级消歧能力
  if (!hasNonHan) {
    return await annotator(row.word, withTone);
  }

  // 混合词：按连续汉字段调用 annotator，非汉字段按 mixedPolicy 处理
  const out: string[] = [];
  let hanBuf = '';
  const flushHan = async () => {
    if (!hanBuf) return;
    const syls = await annotator(hanBuf, withTone);
    for (const s of syls) out.push(s);
    hanBuf = '';
  };

  for (const rawCh of chars) {
    const ch = toHalfWidthAscii(rawCh);
    if (isHanChar(ch)) {
      hanBuf += ch;
      continue;
    }
    await flushHan();
    if (isAsciiLetterChar(ch)) {
      if (re.mixedKeepEnglish) out.push(ch.toLowerCase());
    } else if (isDigitChar(ch)) {
      if (re.mixedNumberMode === 'keep') {
        out.push(ch);
      } else if (re.mixedNumberMode === 'toChinese') {
        const d = Number(ch);
        out.push(withTone ? DIGIT_PINYIN_TONE[d]! : DIGIT_PINYIN[d]!);
      }
    } else if (isPunctOrSymbol(ch)) {
      if (re.mixedKeepPunctuation) out.push(ch);
    }
  }
  await flushHan();
  return out;
}

function formatPinyinSyllables(
  syllables: string[],
  style: ConvertOptions['reencode']['pinyinStyle'],
  umlaut: 'v' | 'u',
): string[] {
  return syllables
    .map((raw) => {
      let s = raw.trim().toLowerCase().replaceAll('ü', 'v').replaceAll('u:', 'v');
      if (!s) return '';
      // lv / nv 在所有中文输入法词库中恒为 v（不能改成 lu / nu，否则与「路/怒」撞车）；
      // 仅 üe 韵母（略/掠/虐）区分 lue/nue（搜狗/QQ/百度/豆包/Gboard/紫光）与 lve/nve（微软/LibIME/水杉）
      if (umlaut === 'u') {
        if (s === 'lve') s = 'lue';
        else if (s === 'nve') s = 'nue';
      } else {
        if (s === 'lue') s = 'lve';
        else if (s === 'nue') s = 'nve';
      }
      if (style === 'initials') {
        return s[0] ?? '';
      }
      return s;
    })
    .filter(Boolean);
}

/** 词库转换管线：支持多源角色（合并 / 排除 / 词频参考 / 读音参考）+ 过滤清洗 + 重编码 */
export async function runConvertPipeline(
  sources: Array<{ role: SourceRole; rows: EntryRow[] }>,
  options: ConvertOptions,
  helpers: ConvertRunHelpers,
): Promise<{ rows: EntryRow[]; stats: ConvertStats }> {
  const t0 = performance.now();
  const f = options.filters ?? createDefaultFilterOptions();
  const norm = options.normalize ?? createDefaultNormalizeOptions();

  // 1. 按源角色聚合：合并主表、收集排除表、词频基准表、读音参考表
  let rows: EntryRow[] = [];
  const excludeWords = new Set<string>();
  const freqRefMap = new Map<string, number>();
  const pinyinRefMap = new Map<string, string[]>();
  const inlineCharsetChars = new Set<string>();
  let inputCount = 0;

  for (const src of sources) {
    if (src.role === 'subtract') {
      for (const r of src.rows) excludeWords.add(r.word);
    } else if (src.role === 'char_table') {
      // 单字码表源不并入主词条流，由 Worker 作为自定义单字/辅助码表供给重编码阶段
    } else if (src.role === 'charset') {
      for (const r of src.rows) {
        for (const ch of toRunes(r.word)) {
          if (!/\s/.test(ch)) inlineCharsetChars.add(ch);
        }
      }
    } else if (src.role === 'freq_ref') {
      for (const r of src.rows) {
        if (!r.word || r.frequency === undefined || r.frequency <= 0) continue;
        const prev = freqRefMap.get(r.word) ?? 0;
        if (r.frequency > prev) freqRefMap.set(r.word, r.frequency);
      }
    } else if (src.role === 'pinyin_ref') {
      for (const r of src.rows) {
        if (!r.word) continue;
        const syls =
          r.pinyin && r.pinyin.length > 0
            ? r.pinyin
            : r.cols?.py?.[0]
              ? r.cols.py[0].split(/['\s]+/).filter(Boolean)
              : r.code && /['\s]/.test(r.code)
                ? r.code
                    .toLowerCase()
                    .split(/['\s]+/)
                    .filter(Boolean)
                : undefined;
        if (syls && syls.length > 0 && !pinyinRefMap.has(r.word)) {
          pinyinRefMap.set(r.word, syls);
        }
      }
    } else {
      inputCount += src.rows.length;
      for (const r of src.rows) {
        // 无损锁存源拼音到 cols.py，确保后续重编码成五笔/双拼时原多音读法不丢失
        if (!r.cols?.py && r.pinyin && r.pinyin.length > 0) {
          rows.push({
            ...r,
            cols: { ...(r.cols ?? {}), py: [r.pinyin.join(' ')] },
          });
        } else {
          rows.push(r);
        }
      }
    }
  }

  const stageDrops: ConvertStageDrops = {
    subtracted: 0,
    normalizedDropped: 0,
    filteredWord: 0,
    filteredCode: 0,
    deduped: 0,
    topTrimmed: 0,
  };

  if (excludeWords.size > 0) {
    const before = rows.length;
    rows = rows.filter((r) => !excludeWords.has(r.word));
    stageDrops.subtracted = before - rows.length;
  }

  // 1.2 应用基准词频参考源与读音参考源
  if (freqRefMap.size > 0 || pinyinRefMap.size > 0) {
    rows = rows.map((r) => {
      let next = r;
      const refFreq = freqRefMap.get(r.word);
      if (refFreq !== undefined) {
        next = { ...next, frequency: refFreq };
      }
      const refPy = pinyinRefMap.get(r.word);
      if (refPy && refPy.length > 0) {
        next = {
          ...next,
          pinyin: refPy,
          cols: { ...(next.cols ?? {}), py: [refPy.join(' ')] },
          code: next.codeKind === 'pinyin' || !next.code ? refPy.join(' ') : next.code,
          codeKind: next.codeKind === 'pinyin' || !next.code ? 'pinyin' : next.codeKind,
        };
      }
      return next;
    });
  }

  // 1.5 基础词条归一化（先清洗词条再做繁简/过滤/重编码）
  if (norm.trimWord || norm.fullWidthToHalf || norm.lowercaseCode || norm.freqMode !== 'keep') {
    const nextRows: EntryRow[] = [];
    for (const r of rows) {
      let word = r.word;
      let code = r.code;
      let frequency = r.frequency;
      if (norm.trimWord) word = word.trim();
      if (norm.fullWidthToHalf) word = toHalfWidthAscii(word);
      if (!word) continue;
      if (norm.lowercaseCode && code) code = code.toLowerCase();
      if (norm.freqMode === 'clear') {
        frequency = undefined;
      } else if (norm.freqMode === 'setAll') {
        frequency = norm.defaultFreq;
      } else if (norm.freqMode === 'fillMissing' && frequency === undefined) {
        frequency = norm.defaultFreq;
      }
      nextRows.push({ ...r, word, code, frequency });
    }
    stageDrops.normalizedDropped = rows.length - nextRows.length;
    rows = nextRows;
  }

  // 2. 繁简转换（先转换词条再按规范字筛选/重编码，结果更准确）
  if (options.opencc) {
    rows = await applyTransform(
      rows,
      { target: 'word', openccMode: options.opencc },
      helpers.getOpenCC,
    );
  }

  // 3. 词条级前置过滤（字数、字符类型、词频、8105/自定义字集、作用在 word 上的正则）
  const beforeWordFilter = rows.length;
  const predicates: Parameters<typeof applyFilter>[1]['predicates'] = [];
  if (options.minWordLen !== undefined || options.maxWordLen !== undefined) {
    predicates.push({
      id: 'wl',
      kind: 'wordLen',
      min: options.minWordLen,
      max: options.maxWordLen,
    });
  }
  if (f.minFreq !== undefined || f.maxFreq !== undefined) {
    predicates.push({
      id: 'freq',
      kind: 'freq',
      min: f.minFreq,
      max: f.maxFreq,
    });
  }
  let charset8105Rows: EntryRow[] | undefined;
  if (options.onlyCharset8105) {
    charset8105Rows = await helpers.loadCharset8105();
    predicates.push({ id: 'c8105', kind: 'charsetTable', tableRef: '__8105' });
  }
  let customCharsetRows: EntryRow[] | undefined;
  if (inlineCharsetChars.size > 0) {
    customCharsetRows = Array.from(inlineCharsetChars, (ch) => createEntry(ch));
    predicates.push({ id: 'c_custom', kind: 'charsetTable', tableRef: '__custom_charset' });
  } else if (f.useCustomCharset && helpers.loadCustomCharset) {
    customCharsetRows = await helpers.loadCustomCharset();
    if (customCharsetRows.length > 0) {
      predicates.push({ id: 'c_custom', kind: 'charsetTable', tableRef: '__custom_charset' });
    }
  }
  if (predicates.length > 0) {
    rows = applyFilter(rows, { logic: 'and', predicates }, (ref) => {
      if (ref === '__8105') return charset8105Rows;
      if (ref === '__custom_charset') return customCharsetRows;
      return undefined;
    });
  }

  if (
    f.dropEnglish ||
    f.dropNumbers ||
    f.dropSpaces ||
    f.dropPunctuation ||
    f.onlyHan ||
    f.firstCharHan
  ) {
    rows = rows.filter((r) => {
      const w = r.word;
      if (f.dropEnglish && /[A-Za-z]/.test(w)) return false;
      if (f.dropNumbers && /[0-9\uFF10-\uFF19]/.test(w)) return false;
      if (f.dropSpaces && /\s/.test(w)) return false;
      if (f.dropPunctuation && /[\p{P}\p{S}]/u.test(w)) return false;
      if (f.onlyHan && !/^[\p{Script=Han}]+$/u.test(w)) return false;
      if (f.firstCharHan) {
        const first = toRunes(w)[0];
        if (!first || !isHanChar(first)) return false;
      }
      return true;
    });
  }

  // 作用在 word 上的自定义正则规则（先清洗/过滤词条，再进重编码）
  const activeWordRegex = (f.regexRules ?? []).filter(
    (r) => r.enabled && r.target === 'word' && r.pattern.length > 0,
  );
  for (const rule of activeWordRegex) {
    let reObj: RegExp;
    try {
      reObj = new RegExp(rule.pattern, rule.action === 'replace' ? 'g' : undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`词条正则「${rule.pattern}」语法错误：${msg}`);
    }
    if (rule.action === 'exclude') {
      rows = rows.filter((r) => !reObj.test(r.word));
    } else if (rule.action === 'include') {
      rows = rows.filter((r) => reObj.test(r.word));
    } else {
      const rep = rule.replacement ?? '';
      rows = rows
        .map((r) => ({ ...r, word: r.word.replace(reObj, rep) }))
        .filter((r) => Boolean(r.word));
    }
  }
  stageDrops.filteredWord = Math.max(0, beforeWordFilter - rows.length);

  // 4. 重新编码（全拼 / 双拼(整句 & 4码) / 五笔形码(4码)），默认分隔符与 ü 自动跟随目标格式
  const re = options.reencode;
  const effectiveSep =
    re.codeSep === 'auto' ? resolveTargetSeparator(options.targetFormatId) : re.codeSep;
  const effectiveUmlaut: 'v' | 'u' =
    re.pinyinUmlaut === 'auto' ? resolveTargetUmlaut(options.targetFormatId) : re.pinyinUmlaut;

  if (re.mode === 'pinyin') {
    const encoded: EntryRow[] = [];
    for (const r of rows) {
      if (re.pinyinScope === 'segmentCompact') {
        if (!isLikelyCompactPinyin(r.word, r.code, r.codeKind)) {
          encoded.push(r);
          continue;
        }
        const restored = await restoreCompactPinyin(r.word, r.code, (w) =>
          helpers.annotator(w, false),
        );
        if (!restored || restored.length === 0) {
          encoded.push(r);
          continue;
        }
        const formatted = formatPinyinSyllables(restored, re.pinyinStyle, effectiveUmlaut);
        const joined = formatted.join(effectiveSep);
        encoded.push({
          ...r,
          code: joined,
          pinyin: re.pinyinStyle === 'normal' ? formatted : undefined,
          cols: { ...(r.cols ?? {}), py: [formatted.join(' ')] },
          codeKind: effectiveSep === '' ? 'compact_pinyin' : 'pinyin',
          missing: undefined,
        });
        continue;
      }

      const rawSyls = await annotateWordSyllables(r, re, helpers.annotator);
      const syls = formatPinyinSyllables(rawSyls, re.pinyinStyle, effectiveUmlaut);
      const code = syls.join(effectiveSep);
      if (!code && re.onMissing === 'drop') continue;
      if (!code && re.onMissing === 'keepOriginal') {
        encoded.push({ ...r, missing: true });
        continue;
      }
      if (!code && re.onMissing === 'keepChar') {
        encoded.push({ ...r, code: r.word, pinyin: undefined, codeKind: 'pinyin', missing: true });
        continue;
      }
      encoded.push({
        ...r,
        code,
        pinyin: re.pinyinStyle === 'normal' && syls.length > 0 ? syls : undefined,
        cols:
          re.pinyinStyle === 'normal' && syls.length > 0
            ? { ...(r.cols ?? {}), py: [syls.join(' ')] }
            : r.cols,
        codeKind: effectiveSep === '' ? 'compact_pinyin' : 'pinyin',
        missing: !code || undefined,
      });
    }
    rows = encoded;
  } else if (re.mode === 'shuangpin') {
    const mapTable =
      re.customShuangpinMap && re.customShuangpinMap.id === re.shuangpinId
        ? re.customShuangpinMap
        : helpers.getShuangpinMap(re.shuangpinId);

    // 1) 获取每个词条的可靠拼音列 py（优先保留已有准确拼音或反拆无分隔连拼，否则调用 annotator）
    const pyPrepared: EntryRow[] = [];
    for (const r of rows) {
      const origCode = r.code;
      const syls = await annotateWordSyllables(
        r,
        {
          ...re,
          pinyinScope: 'fillEmpty',
          pinyinStyle: 'normal',
          pinyinUmlaut: 'v',
        },
        helpers.annotator,
      );
      pyPrepared.push({
        ...r,
        cols: {
          ...(r.cols ?? {}),
          __origCode: origCode ? [origCode] : [],
          py: syls.length > 0 ? [syls.join(' ')] : [],
        },
      });
    }

    rows = applyMapCol(
      pyPrepared,
      {
        sourceCol: 'py',
        mapId: re.shuangpinId,
        targetCol: 'sp',
        granularity: 'split',
        inputSep: ' ',
        outputSep: ' ',
        unmappedPolicy: 'keep',
        maxExpand: re.shuangpinMultiKey === 'first' ? 1 : 64,
      },
      mapTable,
    );

    const sourcesList: ComposeSourceDef[] = [{ alias: 'Y', kind: 'col', ref: 'sp' }];
    let branches: ComposeBranch[];
    if (re.shuangpinStyle === 'sentence') {
      const sepLiteral = effectiveSep === '"' ? '\\"' : effectiveSep;
      branches = [
        {
          id: 'b',
          condition: { kind: 'default' },
          tokens: parseComposeFormula(`each(1..-1, Y, "${sepLiteral}")`),
        },
      ];
    } else {
      branches = [
        { id: 'b1', condition: { kind: 'eq', len: 1 }, tokens: parseComposeFormula('Y[1]') },
        {
          id: 'b2',
          condition: { kind: 'eq', len: 2 },
          tokens: parseComposeFormula('Y[1] + Y[2]'),
        },
        {
          id: 'b3',
          condition: { kind: 'eq', len: 3 },
          tokens: parseComposeFormula('Y[1:1] + Y[2:1] + Y[3]'),
        },
        {
          id: 'b4',
          condition: { kind: 'default' },
          tokens: parseComposeFormula('Y[1:1] + Y[2:1] + Y[3:1] + Y[-1:1]'),
        },
      ];
    }

    rows = applyCompose(
      rows,
      {
        sources: sourcesList,
        branches,
        targetCol: 'code',
        onMissing: 'empty',
        maxExpandPerRow: re.shuangpinMultiKey === 'first' ? 1 : 64,
      },
      () => undefined,
    );

    const finalized: EntryRow[] = [];
    for (const r of rows) {
      const origCode = r.cols?.__origCode?.[0] ?? '';
      let code = r.code;
      if (r.missing && !code) {
        if (re.onMissing === 'drop') continue;
        if (re.onMissing === 'keepOriginal') code = origCode;
        else if (re.onMissing === 'keepChar') code = r.word;
      }
      finalized.push({
        ...r,
        code,
        pinyin: undefined,
        codeKind: 'shuangpin',
      });
    }
    rows = finalized;
  } else if (re.mode === 'char-table') {
    const charTable = await helpers.loadCharTable(re.charTableSource);
    const taggedRows = rows.map((r) => ({
      ...r,
      cols: { ...(r.cols ?? {}), __origCode: r.code ? [r.code] : [] },
    }));

    const branches: ComposeBranch[] =
      re.charRuleStyle === 'shape4_aabc'
        ? [
            { id: 'b1', condition: { kind: 'eq', len: 1 }, tokens: parseComposeFormula('X[1]') },
            {
              id: 'b2',
              condition: { kind: 'eq', len: 2 },
              tokens: parseComposeFormula('X[1:1..2] + X[2:1..2]'),
            },
            {
              id: 'b3',
              condition: { kind: 'eq', len: 3 },
              tokens: parseComposeFormula('X[1:1..2] + X[2:1] + X[3:1]'),
            },
            {
              id: 'b4',
              condition: { kind: 'default' },
              tokens: parseComposeFormula('X[1:1] + X[2:1] + X[3:1] + X[-1:1]'),
            },
          ]
        : [
            { id: 'b1', condition: { kind: 'eq', len: 1 }, tokens: parseComposeFormula('X[1]') },
            {
              id: 'b2',
              condition: { kind: 'eq', len: 2 },
              tokens: parseComposeFormula('X[1:1..2] + X[2:1..2]'),
            },
            {
              id: 'b3',
              condition: { kind: 'eq', len: 3 },
              tokens: parseComposeFormula('X[1:1] + X[2:1] + X[3:1..2]'),
            },
            {
              id: 'b4',
              condition: { kind: 'default' },
              tokens: parseComposeFormula('X[1:1] + X[2:1] + X[3:1] + X[-1:1]'),
            },
          ];

    rows = applyCompose(
      taggedRows,
      {
        sources: [{ alias: 'X', kind: 'table', ref: '__char_table' }],
        branches,
        targetCol: 'code',
        onMissing: 'empty',
        maxExpandPerRow: re.charMultiCode === 'first' ? 1 : 64,
      },
      (ref) => (ref === '__char_table' ? charTable : undefined),
    );

    const finalized: EntryRow[] = [];
    for (const r of rows) {
      const origCode = r.cols?.__origCode?.[0] ?? '';
      let code = r.code;
      if (r.missing) {
        if (re.onMissing === 'drop') continue;
        if (!code && re.onMissing === 'keepOriginal') code = origCode;
        else if (!code && re.onMissing === 'keepChar') code = r.word;
      }
      finalized.push({
        ...r,
        code,
        pinyin: undefined,
        codeKind: 'shape',
      });
    }
    rows = finalized;
  }

  // 5. 保留原码时的显式分隔符覆盖 + 候位 rank 编排
  const explicitSepRegex =
    re.mode === 'none' && re.codeSep !== 'auto'
      ? re.codeSep === ''
        ? "['\\s]+"
        : re.codeSep === "'"
          ? '\\s+'
          : "['\\s]+"
      : undefined;
  const explicitSepReplace =
    re.mode === 'none' && re.codeSep !== 'auto'
      ? re.codeSep === ''
        ? ''
        : re.codeSep === "'"
          ? "'"
          : ' '
      : undefined;

  const tf: TransformStepConfig = {
    target: 'code',
    regexPattern: explicitSepRegex,
    regexReplace: explicitSepReplace,
    rankMode: options.rankMode,
  };
  if (tf.regexPattern || tf.rankMode !== 'none') {
    rows = await applyTransform(rows, tf);
    if (re.mode === 'none' && re.codeSep === '') {
      rows = rows.map((r) =>
        r.pinyin ? { ...r, pinyin: undefined, codeKind: 'compact_pinyin' } : r,
      );
    }
  }

  // 作用在 code 上的自定义正则规则（放在重编码与分隔符清洗之后）
  const beforeCodeFilter = rows.length;
  const activeCodeRegex = (f.regexRules ?? []).filter(
    (r) => r.enabled && r.target === 'code' && r.pattern.length > 0,
  );
  for (const rule of activeCodeRegex) {
    let reObj: RegExp;
    try {
      reObj = new RegExp(rule.pattern, rule.action === 'replace' ? 'g' : undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`编码正则「${rule.pattern}」语法错误：${msg}`);
    }
    if (rule.action === 'exclude') {
      rows = rows.filter((r) => !reObj.test(r.code));
    } else if (rule.action === 'include') {
      rows = rows.filter((r) => reObj.test(r.code));
    } else {
      const rep = rule.replacement ?? '';
      rows = rows.map((r) => ({ ...r, code: r.code.replace(reObj, rep), pinyin: undefined }));
    }
  }

  // 6. 编码级过滤（空码 / 非纯字母编码 / 编码长度）
  if (options.dropEmptyCode) {
    rows = rows.filter((r) => Boolean(r.code.trim()));
  }
  if (f.onlyAlphaCode) {
    rows = rows.filter((r) => {
      const c = r.code.trim();
      return !c || /^[a-zA-Z'\s]+$/.test(c);
    });
  }
  if (f.minCodeLen !== undefined || f.maxCodeLen !== undefined) {
    rows = applyFilter(
      rows,
      {
        logic: 'and',
        predicates: [{ id: 'cl', kind: 'codeLen', min: f.minCodeLen, max: f.maxCodeLen }],
      },
      () => undefined,
    );
  }
  stageDrops.filteredCode = Math.max(0, beforeCodeFilter - rows.length);

  // 7. 去重
  if (options.dedupe !== 'none') {
    const beforeDedupe = rows.length;
    rows = applyDedupe(rows, { by: options.dedupe, keep: options.dedupeKeep ?? 'maxFreq' });
    stageDrops.deduped = Math.max(0, beforeDedupe - rows.length);
  }

  // 7.5 词频 Top 截断（按词频降序保留前 N% 或 Top N 条）
  const hasTopPercent = f.topPercent !== undefined && f.topPercent > 0 && f.topPercent < 100;
  const hasTopCount = f.topCount !== undefined && f.topCount > 0;
  if ((hasTopPercent || hasTopCount) && rows.length > 0) {
    const beforeTop = rows.length;
    const byFreq = rows
      .map((row, idx) => ({ row, idx }))
      .sort((a, b) => (b.row.frequency ?? 0) - (a.row.frequency ?? 0) || a.idx - b.idx);
    let keepLimit = rows.length;
    if (hasTopPercent) {
      keepLimit = Math.min(keepLimit, Math.max(1, Math.floor((rows.length * f.topPercent!) / 100)));
    }
    if (hasTopCount) {
      keepLimit = Math.min(keepLimit, Math.max(1, Math.floor(f.topCount!)));
    }
    const keptIndices = new Set(byFreq.slice(0, keepLimit).map((item) => item.idx));
    rows = rows.filter((_, idx) => keptIndices.has(idx));
    stageDrops.topTrimmed = Math.max(0, beforeTop - rows.length);
  }

  // 8. 复合排序
  if (options.sortBy === 'code') {
    rows = applySort(rows, {
      keys: [
        { field: 'code', direction: 'asc' },
        { field: 'frequency', direction: 'desc' },
      ],
    });
  } else if (options.sortBy === 'freq-desc') {
    rows = applySort(rows, {
      keys: [
        { field: 'frequency', direction: 'desc' },
        { field: 'code', direction: 'asc' },
      ],
    });
  } else if (options.sortBy === 'wordLen') {
    rows = applySort(rows, {
      keys: [
        { field: 'wordLen', direction: 'asc' },
        { field: 'frequency', direction: 'desc' },
      ],
    });
  }

  // 9. 统计摘要（空码 / 重码 / 缺码 + 漏斗计数）
  const { emptyCodeCount, duplicateCount, missingCount } = computeConvertCounts(rows);

  return {
    rows,
    stats: {
      sourceCount: sources.length,
      inputCount,
      outputCount: rows.length,
      emptyCodeCount,
      duplicateCount,
      missingCount,
      durationMs: Math.round(performance.now() - t0),
      stageDrops,
    },
  };
}

/** 生成一组代表性内置演示词库，方便新访客一键体验转换（含同音重码、多音字与长短词） */
export function createSampleEntries(): EntryRow[] {
  const samples: Array<[string, string, number]> = [
    ['中国', 'zhong guo', 98000],
    ['知识', 'zhi shi', 86000],
    ['指示', 'zhi shi', 54000],
    ['只是', 'zhi shi', 42000],
    ['输入法', 'shu ru fa', 85000],
    ['开源软件', 'kai yuan ruan jian', 58000],
    ['人工智能', 'ren gong zhi neng', 91000],
    ['小鹤双拼', 'xiao he shuang pin', 52000],
    ['自定义短语', 'zi ding yi duan yu', 41000],
    ['浏览器本地', 'liu lan qi ben di', 67000],
    ['繁简转换', 'fan jian zhuan huan', 48000],
    ['重庆火锅', 'chong qing huo guo', 61000],
    ['商业银行', 'shang ye yin hang', 68000],
    ['工作效率', 'gong zuo xiao lv', 51000],
  ];

  return samples.map(([word, py, freq]) => ({
    word,
    code: py,
    pinyin: py.split(' '),
    frequency: freq,
    codeKind: 'pinyin',
  }));
}
