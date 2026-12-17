/**
 * dictx v5.0 底层数据模型
 * 核心哲学：一切皆透明表（DataTable / MapTable），一切皆可扩展命名列（cols），零硬编码上限。
 */

/** Unicode 码点安全切分（兼容 CJK 扩展 B/C/D/E/F/G/H 代理对） */
export function toRunes(str: string): string[] {
  return Array.from(str);
}

/** 词条在原始词库文件中的逻辑分区 */
export type EntrySection = 'main' | 'phrase' | 'english' | 'mixed' | 'blacklist' | 'deleted';

/** 词条/记录行：标准字段 + 引擎语义元数据 + 任意数量的命名多值扩展列 */
export interface EntryRow {
  /** 词条 / 单字 / 短语 */
  word: string;
  /** 当前主编码（可为空串） */
  code: string;
  /** 词频 / 正序权重（越大越靠前，可选） */
  frequency?: number;
  /** 候选位置（1-based，越小越靠前，常用于自定义短语/同行定序） */
  rank?: number;
  /** 编码锁定标记（出简时优先占位不被挤占） */
  locked?: boolean;
  /** 出简前保留的完整全码 */
  fullCode?: string;
  /** 任意数量的命名多值列，例如 { py: ['kuai ji', 'hui ji'], sp_xh: ['kl ji'], wb86: ['wf yf'] } */
  cols?: Record<string, string[]>;
  /** 查表/注音存在缺项 */
  missing?: boolean;
  /** 经过手工补丁覆写 */
  overridden?: boolean;
  /** 兼容旧格式解析器可选保留的原始拼音数组（导入后会自动同步到 cols.py） */
  pinyin?: string[];
  /** 编码语义类别（如 pinyin / compact_pinyin / shape / shortcut / none） */
  codeKind?: string;
  /** 原始逻辑分区（标准词条 / 短语 / 纯英文 / 中英混排 / 黑名单 / 已删墓碑） */
  section?: EntrySection;
  /** 逐条语言标签（如 Gboard 的 zh-CN / zh-TW / en-US） */
  locale?: string;
  /** 最近使用或写入时间戳（Unix 秒，如 Rime userdb t=、msudp 时间戳） */
  lastUsed?: number;
  /** 动态衰减权重（如 Rime userdb d=） */
  decay?: number;
  /** 格式原生扩展标记（如极点 rare/user、多多 pinned/cmd、Rime percentWeight） */
  flags?: string[];
  /** 源格式原始引擎权重（如微软五笔 .lex 原始倒序 priority，便于保真回写） */
  weightHint?: number;
}

/** 兼容所有 34 种格式解析器的类型别名 */
export type DictEntry = EntryRow;

export function createEntry(
  word: string,
  codeOrOpts: string | Partial<EntryRow> = '',
  frequency?: number,
  extra?: Partial<EntryRow>,
): EntryRow {
  const row: EntryRow = { word, code: '' };
  let opts: Partial<EntryRow> | undefined;

  if (typeof codeOrOpts === 'string') {
    row.code = codeOrOpts;
    if (frequency !== undefined) row.frequency = frequency;
    opts = extra;
  } else {
    opts = codeOrOpts;
  }

  if (opts) {
    Object.assign(row, opts);
    if (row.code === undefined) row.code = '';
    if (opts.pinyin && opts.pinyin.length > 0 && !row.cols?.py) {
      row.cols = { ...(row.cols ?? {}), py: [opts.pinyin.join(' ')] };
    }
  }
  return row;
}

/** 引用辅助数据表标识 */
export type TableRef = string;

/** 透明可编辑的映射表（支持音节拆解模式与通用键值/正则替换模式，数量无上限） */
export interface MapTable {
  id: string;
  name: string;
  description?: string;
  mode: 'syllable' | 'replace';
  /** mode='syllable'：任意键串 -> 声母/韵母列表（多对多，不限 26 键） */
  keyRules?: Record<string, string[]>;
  /** mode='syllable'：精确音节 -> 输出编码列表（支持零声母及一对多容错如 shi -> ['ui','vi']） */
  overrides?: Record<string, string[]>;
  /** mode='replace'：任意 1 -> N 键值或正则替换规则 */
  replaceRules?: Array<{
    from: string;
    to: string[];
    isRegex?: boolean;
  }>;
  updatedAt: number;
}

// ============================================================================
// 1. 编码拼装（Compose）无上限规则模型
// ============================================================================

export type ComposeSourceColor =
  'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet' | 'teal' | 'orange';

/** 拼码输入源（数量无上限，可指向任意列或任意数据表） */
export interface ComposeSourceDef {
  /** 用户自定义简短代号（如 Y, X, F1, F2, T） */
  alias: string;
  /** 展示名（可选） */
  label?: string;
  /** 来源类型：词条已有列 | 直接按字查工作区某张表 */
  kind: 'col' | 'table';
  /** kind='col' 时为列名（支持 'code' 或 cols 中的任意列名）；kind='table' 时为 TableRef */
  ref: string;
  /** kind='table' 时读取目标表的哪一列（默认 'code'） */
  tableCol?: string;
  /** 胶囊高亮色 */
  color?: ComposeSourceColor;
}

/** 码位切片（完全无上限，支持正负索引与区间） */
export type CodeSlice =
  | { kind: 'all' }
  | { kind: 'index'; index: number } // 1-based 正数，或负数倒数（-1 为末码）
  | { kind: 'range'; start: number; end: number }; // 1-based 闭区间，支持负数（如 1..2, 2..-1）

export type MissingFallback = 'skip' | 'last' | 'first' | 'drop';

/** 按字位拾取片元 */
export interface ComposePickToken {
  kind: 'pick';
  /** 字位：1, 2, 3... 或负数倒数 -1, -2...（在 each 内部时忽略，默认当前字） */
  charPos: number;
  /** 引用 ComposeSourceDef.alias */
  source: string;
  /** 码位切片 */
  slice: CodeSlice;
  /** 码位越界或缺码回退策略 */
  fallback?: MissingFallback;
}

/** 字面量片元 */
export interface ComposeLiteralToken {
  kind: 'literal';
  text: string;
}

/** 逐字循环片元（可与定长片元自由混排，如前两字定长 + 后续逐字） */
export interface ComposeEachToken {
  kind: 'each';
  /** 起始字位（1-based 或负数，默认 1） */
  startChar: number;
  /** 结束字位（1-based 或负数，默认 -1 表示末字） */
  endChar: number;
  /** 每个字内部按序拼装的子片元（子片元中的 pick 自动作用于当前遍历字） */
  tokens: Array<ComposePickToken | ComposeLiteralToken>;
  /** 字与字之间的分隔符（如 ' '、';'、''） */
  separator: string;
}

export type ComposeToken = ComposePickToken | ComposeLiteralToken | ComposeEachToken;

/** 词长匹配条件（无上限） */
export type WordLenCondition =
  | { kind: 'eq'; len: number }
  | { kind: 'gte'; len: number }
  | { kind: 'lte'; len: number }
  | { kind: 'range'; min: number; max: number }
  | { kind: 'default' };

export interface ComposeBranch {
  id: string;
  condition: WordLenCondition;
  tokens: ComposeToken[];
}

export interface ComposeConfig {
  sources: ComposeSourceDef[];
  branches: ComposeBranch[];
  /** 写入目标：'code'（主编码）或任意扩展列名（如 'full_yx'） */
  targetCol: string;
  /** 未命中任何分支或源缺失时：保留原码 | 置空 | 保留原行并标缺 */
  onMissing: 'keep' | 'empty' | 'mark';
  /** 笛卡尔积单条展开上限（防极端多音长词内存爆炸，用户可自行调大，默认 128） */
  maxExpandPerRow?: number;
  /** 若行已锁定（locked），是否跳过重编码 */
  skipLocked?: boolean;
}

// ============================================================================
// 2. 基础算子配置定义
// ============================================================================

export interface SourceStepConfig {
  tableRef: TableRef;
  /** 可选：读取时把原 code 额外复制到某一列（例如 'py'） */
  copyCodeToCol?: string;
  /** 可选：读取时立即标记为 locked */
  lockCodes?: boolean;
}

export interface CombineStepConfig {
  mode: 'merge' | 'subtract' | 'intersect';
  targetRef: TableRef;
  /** merge 位置：追加到末尾 | 插入到开头（优先抢简） */
  position?: 'append' | 'prepend';
  /** merge 时锁定副表编码 */
  lockSecondary?: boolean;
  /** subtract / intersect 匹配键 */
  matchBy?: 'word' | 'word+code';
  /** merge 时如果两表有相同词条，是否合并扩展列 cols */
  mergeCols?: boolean;
}

export interface DedupeStepConfig {
  by: 'word' | 'word+code' | 'word+col';
  colName?: string;
  keep: 'first' | 'last' | 'maxFreq' | 'sumFreq';
}

export interface LookupRuleItem {
  id: string;
  tableRef: TableRef;
  mode: 'per-char' | 'whole-word';
  /** 从目标表的哪一列取值（默认 'code'） */
  sourceCol: string;
  /** 写入当前流的哪个扩展列 */
  targetCol: string;
  /** 查表结果每字分隔符（默认 ' '） */
  joinSeparator?: string;
  /** 缺字/缺词策略 */
  missingPolicy: 'mark' | 'empty' | 'keepChar' | 'fillEmptyOnly';
  /** 单条最大展开组合数 */
  maxExpand?: number;
}

export interface LookupStepConfig {
  items: LookupRuleItem[];
}

export interface PinyinStepConfig {
  /** 写入的目标列名（默认 'py'） */
  targetCol: string;
  /** 仅补充该列为空的行 | 覆盖全部行 */
  scope: 'emptyOnly' | 'overwrite';
  /** 优先查找的用户自定义拼音表（可选） */
  priorityTableRef?: TableRef;
  /** 是否保留声调数字（1-4） */
  withTone?: boolean;
  /** 音节分隔符（默认空格） */
  separator?: string;
}

export interface MapColStepConfig {
  /** 源列：'code' 或 cols 中的任意列名 */
  sourceCol: string;
  /** 引用的工作区 MapTable ID */
  mapId: string;
  /** 输出目标列（可为 'code' 或任意新列名如 'sp_zrm'） */
  targetCol: string;
  /** split: 按分隔符拆段逐段映射并笛卡尔积展开 | whole: 整串映射 */
  granularity: 'split' | 'whole';
  /** split 模式下输入分隔符（默认空格） */
  inputSep?: string;
  /** split 模式下输出分隔符（默认空格） */
  outputSep?: string;
  /** 未命中映射时：保留原值 | 置空 | 标记缺项 */
  unmappedPolicy: 'keep' | 'empty' | 'mark';
  maxExpand?: number;
}

export interface TransformStepConfig {
  /** 目标字段：'code' | 'word' | 任意 cols[name] */
  target: 'code' | 'word' | 'col';
  colName?: string;
  /** 字符串清洗与变换（按顺序执行） */
  trim?: boolean;
  stripSeparator?: string;
  replaceSepFrom?: string;
  replaceSepTo?: string;
  prefix?: string;
  suffix?: string;
  caseMode?: 'none' | 'lower' | 'upper';
  regexPattern?: string;
  regexReplace?: string;
  /** OpenCC 繁简转换（常作用于 word） */
  openccMode?: '' | 's2t' | 't2s' | 's2tw' | 'tw2s' | 's2hk';
  /** 列管理操作（可选） */
  colAction?: 'none' | 'copyTo' | 'renameTo' | 'deleteCol';
  colActionTarget?: string;
  /** 候位 rank 操作（可选） */
  rankMode?: 'none' | 'autoByCode' | 'fixed' | 'clear';
  rankFixedValue?: number;
}

export interface FreqStepConfig {
  tableRef: TableRef;
  mode: 'word' | 'char-sum' | 'char-avg' | 'char-min' | 'char-max';
  /** 仅填充空词频 | 覆盖全部 */
  scope: 'emptyOnly' | 'overwrite';
  fallbackFreq?: number;
}

export interface FilterPredicate {
  id: string;
  kind: 'wordLen' | 'codeLen' | 'freq' | 'regex' | 'charsetTable' | 'status';
  negate?: boolean;
  /** wordLen / codeLen / freq */
  min?: number;
  max?: number;
  /** regex */
  field?: 'word' | 'code' | 'col';
  colName?: string;
  pattern?: string;
  /** charsetTable: 引用任意工作区 DataTable 作为字符白名单（negate=true 即黑名单） */
  tableRef?: TableRef;
  /** status */
  status?: 'emptyCode' | 'missing' | 'duplicateCode' | 'locked';
}

export interface FilterStepConfig {
  logic: 'and' | 'or';
  predicates: FilterPredicate[];
}

export interface SortKeySpec {
  field: 'code' | 'frequency' | 'wordLen' | 'codeLen' | 'rank' | 'word' | 'col';
  colName?: string;
  direction: 'asc' | 'desc';
}

export interface SortStepConfig {
  keys: SortKeySpec[];
}

export interface PatchRecord {
  code?: string;
  cols?: Record<string, string[]>;
  frequency?: number;
  rank?: number;
  locked?: boolean;
  deleted?: boolean;
}

export interface PatchStepConfig {
  /** 按词条 word 索引的覆写补丁 */
  patches: Record<string, PatchRecord>;
}

// ============================================================================
// 3. 运行期 Diff 与诊断报告
// ============================================================================

export interface StepDiffEntry {
  kind: 'added' | 'removed' | 'changed';
  word: string;
  beforeCode?: string;
  afterCode?: string;
  beforeRank?: number;
  afterRank?: number;
  beforeCols?: Record<string, string[]>;
  afterCols?: Record<string, string[]>;
}

export interface AnalysisReport {
  totalEntries: number;
  uniqueWords: number;
  uniqueCodes: number;
  emptyCodeCount: number;
  missingCount: number;
  lockedCount: number;
  duplicateCodeGroups: number;
  duplicateEntries: number;
  duplicateRate: number;
  codeLengthDist: Array<{ length: number; count: number }>;
  wordLengthDist: Array<{ length: number; count: number }>;
  topConflicts: Array<{ code: string; words: string[] }>;
}

export interface ComposePreviewSourceDetail {
  alias: string;
  label: string;
  color: ComposeSourceColor;
  perCharValues: string[][];
}

export interface ComposePreviewResult {
  word: string;
  branchId: string | null;
  outputs: string[];
  segments: Array<{ text: string; source?: string; color?: ComposeSourceColor }>;
  sourceDetails: ComposePreviewSourceDetail[];
  missing?: boolean;
}
