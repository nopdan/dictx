import type { DictEntry, EntrySection } from '../core/types.ts';

export type FormatCategory = 'pinyin' | 'wubi' | 'phrase' | 'words' | 'generic';

/** 输入法引擎范式：决定该格式在输入法里如何工作 */
export type FormatParadigm =
  'slm_pinyin' | 'table_code' | 'phrase_trigger' | 'user_memory' | 'generic';

/** 格式所期望的编码形态 */
export type FormatCodeKind =
  'syllable_pinyin' | 'compact_pinyin' | 'shape_code' | 'shortcut' | 'any' | 'none';

/** 决定候选顺位的底层机制 */
export type FormatOrderMechanism =
  'freq_desc' | 'priority_asc' | 'rank_asc' | 'file_order' | 'user_decay' | 'none';

export type FormatTextEncoding = 'utf-8' | 'utf-8-bom' | 'utf-16le';

/** 格式能力与硬约束契约：驱动智能桥接、导出前体检与原生默认输出 */
export interface FormatSpec {
  paradigm: FormatParadigm;
  codeSpec: {
    kind: FormatCodeKind;
    required: boolean;
    separator: ' ' | "'" | '' | 'auto';
    umlaut: 'v' | 'u' | 'any';
    minLen?: number;
    maxLen?: number;
    /** 单字节编码长度上限（如百度 .def 为 255） */
    maxCodeBytes?: number;
    /** 合法编码正则（针对整条编码串，仅对非音节格式或清洗后校验） */
    allowedCodePattern?: string;
    /** 仅支持特定音节词表（如搜狗 413 音节表） */
    syllableVocab?: 'sogou413';
  };
  orderSpec: {
    mechanism: FormatOrderMechanism;
    supportsFrequency: boolean;
    supportsRank: boolean;
    /** 同码候选位硬上限（如 msudp 为 9，mac_plist 为 1） */
    maxRank?: number;
    /** 是否要求导出按编码升序排列 */
    requiresCodeSort: boolean;
  };
  wordSpec: {
    /** 词条是否禁止包含空白（如极点 / 小小以空格分列） */
    forbidWhitespace?: boolean;
    /** 词条最小字数限制（如微软自学习、讯飞为 2） */
    minLen?: number;
    /** 词条最大字数限制（如微软自学习为 12，讯飞为 16） */
    maxLen?: number;
    /** 词条 UTF-16LE 字节上限（如百度 .def 为 253） */
    maxWordUtf16Bytes?: number;
  };
  ioDefaults: {
    encoding: FormatTextEncoding;
    lineEnding: '\n' | '\r\n';
  };
  sections: {
    importable: EntrySection[];
    exportable: EntrySection[];
  };
  capabilities: {
    supportsDocMeta: boolean;
    supportsLocale: boolean;
    supportsDeleteRecovery: boolean;
    /** 仅当 canExport=false 时说明只读的技术原因 */
    exportLimitationReason?: string;
  };
}

export interface FormatMeta {
  id: string;
  name: string;
  category: FormatCategory;
  extensions: string[];
  isBinary: boolean;
  canImport: boolean;
  canExport: boolean;
  description: string;
  /** 由 registry 自动装配的格式引擎契约 */
  spec?: FormatSpec;
}

/** 词库文档级元数据（导入解析保留，导出自动继承且可覆盖） */
export interface DictDocMeta {
  title?: string;
  author?: string;
  category?: string;
  description?: string;
  examples?: string[];
  version?: string;
  sortMode?: 'by_weight' | 'original';
  rimeColumns?: string[];
  customHeader?: string;
  createdAt?: number;
  sourceFormatId?: string;
}

export type SectionStats = Partial<Record<EntrySection, number>>;

/** 结构化词库文档包：替代裸 EntryRow[]，实现元数据与多分区无损透传 */
export interface DictDocument {
  entries: DictEntry[];
  docMeta: DictDocMeta;
  sectionStats: SectionStats;
  notices: string[];
}

export function computeSectionStats(entries: DictEntry[]): SectionStats {
  const stats: SectionStats = {};
  for (const e of entries) {
    const sec: EntrySection = e.section ?? 'main';
    stats[sec] = (stats[sec] ?? 0) + 1;
  }
  return stats;
}

export interface CustomFieldSpec {
  type: 'word' | 'code' | 'pinyin' | 'frequency' | 'rank' | 'ignore' | 'literal';
  pinyinSeparator?: string;
  pinyinPrefix?: string;
  pinyinSuffix?: string;
  literal?: string;
}

export interface CustomTextOptions {
  /** 导入/导出模式：columns(按列分隔) | template(行模板，如 {code},{rank}={word}) */
  mode?: 'columns' | 'template';
  fields: CustomFieldSpec[];
  delimiter?: string;
  /** 行模板（导出与导入均支持：{word} {code} {pinyin} {freq} {rank}） */
  lineTemplate?: string;
  commentPrefix?: string;
  startMarker?: string;
  skipLines?: number;
  header?: string;
  footer?: string;
  lineEnding?: '\n' | '\r\n';
  encoding?: 'auto' | 'utf-8' | 'utf-8-bom' | 'utf-16le' | 'gb18030';
}

export interface FormatExportOptions {
  rimeSortMode: 'by_weight' | 'original';
  rimeIncludeFreq: boolean;
  /** Rime 词频尺度缩放：keep 原值 | scale_100k 归一至 10 万 | scale_1m 归一至 100 万 */
  rimeFreqScale: 'keep' | 'scale_100k' | 'scale_1m';
  gboardLocaleMode: 'preserve' | 'override';
  gboardLocale: 'zh-CN' | 'zh-TW' | '' | 'auto';
  /** 微信输入法个人词库目标平台键布局 */
  wetypeVariant: 'windows' | 'macos';
  scelMergeHomophones: boolean;
  /** 搜狗 .scel 表外音节/非标准码处理：phrase 自动分流写入短语区 | skip 跳过 */
  scelUnknownSyllable: 'phrase' | 'skip';
  scelDictName: string;
  scelCategory: string;
  scelDescription: string;
  /** 微软五笔 .lex 倒序优先级策略：invertFreq 词频反演 | byOrder 按同码顺位递增 | preserveRaw 保留原始 weightHint */
  mswbPriorityMode: 'invertFreq' | 'byOrder' | 'preserveRaw';
  msudpAutoRank: boolean;
  /** Apple .plist 重复 shortcut 冲突策略 */
  macPlistDuplicateMode: 'keepMaxFreq' | 'keepFirst' | 'keepAll';
  baiduTrailingApostrophe: boolean;
  duoduoIncludeFreq: boolean;
  userPhraseStyle: 'code_rank_eq_word' | 'word_code_rank';
  /** 文本文件物理编码：formatDefault 自动按目标输入法原生习惯 */
  textEncoding: 'formatDefault' | 'utf-8' | 'utf-8-bom' | 'utf-16le';
  textLineEnding: 'formatDefault' | '\n' | '\r\n';
}

export function createDefaultFormatExportOptions(): FormatExportOptions {
  return {
    rimeSortMode: 'by_weight',
    rimeIncludeFreq: true,
    rimeFreqScale: 'keep',
    gboardLocaleMode: 'preserve',
    gboardLocale: 'zh-CN',
    wetypeVariant: 'windows',
    scelMergeHomophones: true,
    scelUnknownSyllable: 'phrase',
    scelDictName: '',
    scelCategory: '',
    scelDescription: '',
    mswbPriorityMode: 'invertFreq',
    msudpAutoRank: true,
    macPlistDuplicateMode: 'keepMaxFreq',
    baiduTrailingApostrophe: true,
    duoduoIncludeFreq: false,
    userPhraseStyle: 'code_rank_eq_word',
    textEncoding: 'formatDefault',
    textLineEnding: 'formatDefault',
  };
}

export interface FormatPlugin {
  meta: FormatMeta;
  /** 基于文件头与文件名进行格式探测，返回 0 ~ 1 置信度 */
  sniff?(head: Uint8Array, filename: string): number;
  import?(data: Uint8Array, options?: Record<string, unknown>): Promise<DictEntry[]>;
  export?(entries: DictEntry[], options?: Record<string, unknown>): Promise<Uint8Array>;
  /** 结构化文档导入（保留元数据、逻辑分区与解析提示） */
  importDocument?(data: Uint8Array, options?: Record<string, unknown>): Promise<DictDocument>;
  /** 结构化文档导出（消费文档元数据与分区语义） */
  exportDocument?(doc: DictDocument, options?: Record<string, unknown>): Promise<Uint8Array>;
}

export interface SniffResult {
  formatId: string;
  confidence: number;
  meta: FormatMeta;
}
