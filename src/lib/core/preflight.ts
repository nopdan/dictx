import { resolveSogouPinyinIndex } from '../formats/core/codecs/scel-codec.ts';
import { getFormatSpec } from '../formats/registry.ts';
import { isLikelyCompactPinyin } from './bridge.ts';
import { type EntryRow, toRunes } from './types.ts';

export type ExportDiagnosticSeverity = 'error' | 'warn' | 'info';

export type ExportQuickActionKind =
  | 'reencode_wubi'
  | 'reencode_pinyin'
  | 'segment_compact_pinyin'
  | 'scel_to_phrase'
  | 'plist_dedupe';

export interface ExportDiagnostic {
  id: string;
  severity: ExportDiagnosticSeverity;
  title: string;
  detail: string;
  count: number;
  /** 指向当前 resultItems 中的 0-based 行索引（仅保留在 Worker 内部，不跨线程传输） */
  rowIndices: number[];
  actionKind?: ExportQuickActionKind;
  actionLabel?: string;
}

/** 轻量跨线程诊断摘要：不携带大体积 rowIndices，避免 10w+ 词库 postMessage 阻塞 */
export interface ExportDiagnosticSummary {
  id: string;
  severity: ExportDiagnosticSeverity;
  title: string;
  detail: string;
  count: number;
  hasRows: boolean;
  actionKind?: ExportQuickActionKind;
  actionLabel?: string;
}

export function toDiagnosticSummary(diag: ExportDiagnostic): ExportDiagnosticSummary {
  return {
    id: diag.id,
    severity: diag.severity,
    title: diag.title,
    detail: diag.detail,
    count: diag.count,
    hasRows: diag.rowIndices.length > 0,
    actionKind: diag.actionKind,
    actionLabel: diag.actionLabel,
  };
}

/** 词库 / 码表质量体检指标（面向五笔 / 双拼 / 音形方案作者） */
export interface QualityMetrics {
  totalCount: number;
  codedCount: number;
  singleCharCount: number;
  multiCharCount: number;
  uniqueCodeCount: number;
  collisionCodeCount: number;
  collisionRowCount: number;
  /** 选重率 = 参与重码的词条数 / 有码词条数 (0..1) */
  collisionRate: number;
  /** 码长分布（1码 / 2码 / 3码 / 4码 / 5+码；拼音按音节数、形码按字符数） */
  codeLenDist: Array<{ label: string; count: number }>;
  multilineCount: number;
  macroCount: number;
}

const MACRO_PATTERN =
  /\$(?:year|month|day|hour|fullhour|minute|second|weekday|weekday_cn|year_yy|month_mm|day_dd)\b|#\([^)]+\)/i;

const MULTILINE_SAFE_FORMATS = new Set(['ms_udp', 'apple_plist', 'json', 'csv']);

export function computeQualityMetrics(rows: EntryRow[]): QualityMetrics {
  let codedCount = 0;
  let singleCharCount = 0;
  let multiCharCount = 0;
  let multilineCount = 0;
  let macroCount = 0;

  const codeCounts = new Map<string, number>();
  const lenBuckets = [0, 0, 0, 0, 0]; // 1, 2, 3, 4, 5+

  for (const row of rows) {
    if (!row.word) continue;
    const runeLen = toRunes(row.word).length;
    if (runeLen === 1) singleCharCount++;
    else if (runeLen > 1) multiCharCount++;

    if (row.word.includes('\n')) multilineCount++;
    if (MACRO_PATTERN.test(row.word)) macroCount++;

    const code = row.code.trim();
    if (!code) continue;
    codedCount++;
    codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);

    const isSpacedPinyin = /[\s']/.test(code);
    const unitLen = isSpacedPinyin ? code.split(/[\s']+/).filter(Boolean).length : code.length;
    if (unitLen >= 1) {
      const idx = Math.min(5, unitLen) - 1;
      lenBuckets[idx] = (lenBuckets[idx] ?? 0) + 1;
    }
  }

  let collisionCodeCount = 0;
  let collisionRowCount = 0;
  for (const cnt of codeCounts.values()) {
    if (cnt > 1) {
      collisionCodeCount++;
      collisionRowCount += cnt;
    }
  }

  const labels = ['1 码/音', '2 码/音', '3 码/音', '4 码/音', '5+ 码/音'];
  const codeLenDist = labels
    .map((label, idx) => ({ label, count: lenBuckets[idx] ?? 0 }))
    .filter((b) => b.count > 0);

  return {
    totalCount: rows.length,
    codedCount,
    singleCharCount,
    multiCharCount,
    uniqueCodeCount: codeCounts.size,
    collisionCodeCount,
    collisionRowCount,
    collisionRate: codedCount > 0 ? collisionRowCount / codedCount : 0,
    codeLenDist,
    multilineCount,
    macroCount,
  };
}

export interface PreflightReport {
  formatId: string;
  totalCount: number;
  exportableCount: number;
  skippedCount: number;
  routedToPhraseCount: number;
  diagnostics: ExportDiagnostic[];
}

function isLikelySyllablePinyin(code: string, codeKind?: string): boolean {
  const trimmed = code.trim();
  if (!trimmed) return false;
  if (codeKind === 'pinyin') return true;
  if (!/[\s']/.test(trimmed)) return false;
  const parts = trimmed.split(/[\s']+/).filter(Boolean);
  if (parts.length < 2) return false;
  let validCount = 0;
  for (const p of parts) {
    if (resolveSogouPinyinIndex(p) !== undefined) validCount++;
  }
  return validCount === parts.length;
}

function isLikelyShapeCode(word: string, code: string, codeKind?: string): boolean {
  const trimmed = code.trim();
  if (!trimmed || /[\s']/.test(trimmed)) return false;
  if (codeKind === 'shape') return true;
  const hanCount = toRunes(word).filter((ch) => /\p{Script=Han}/u.test(ch)).length;
  // 多字词却只有 1..4 位短码，且不是合法连写拼音
  if (hanCount >= 2 && trimmed.length <= 4 && !isLikelyCompactPinyin(word, trimmed, codeKind)) {
    return true;
  }
  return false;
}

/**
 * 基于目标格式 FormatSpec 对当前词库执行真实导出前体检（Preflight）。
 * 输出精确的可导出/跳过条数、异常行索引与一键修复建议。
 */
export function runExportPreflight(
  rows: EntryRow[],
  formatId: string,
  exportOptions?: Record<string, unknown>,
): PreflightReport {
  const spec = getFormatSpec(formatId);
  const codeSpec = spec.codeSpec;
  const orderSpec = spec.orderSpec;
  const wordSpec = spec.wordSpec;

  const emptyCodeIdx: number[] = [];
  const crossPinyinToShapeIdx: number[] = [];
  const compactPinyinIdx: number[] = [];
  const crossShapeToPinyinIdx: number[] = [];
  const tooLongCodeIdx: number[] = [];
  const invalidCodeCharsIdx: number[] = [];
  const unknownSogouSyllableIdx: number[] = [];
  const wordWhitespaceIdx: number[] = [];
  const wordTooLongIdx: number[] = [];
  const multilineWordIdx: number[] = [];
  const macroWordIdx: number[] = [];

  const codePattern = codeSpec.allowedCodePattern ? new RegExp(codeSpec.allowedCodePattern) : null;
  const scelUnknownMode = exportOptions?.unknownSyllable === 'skip' ? 'skip' : 'phrase';
  const plistDupMode =
    exportOptions?.duplicateMode === 'keepFirst' || exportOptions?.duplicateMode === 'keepAll'
      ? exportOptions.duplicateMode
      : 'keepMaxFreq';

  const codeBuckets = new Map<string, number[]>();
  let exportableCount = 0;
  let routedToPhraseCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (!row.word || row.section === 'blacklist' || row.section === 'deleted') {
      continue;
    }

    const rawCode = row.code.trim();
    const cleanCompact = rawCode.replaceAll(/['\s]+/g, '');
    const hasCode = rawCode.length > 0 || Boolean(row.pinyin && row.pinyin.length > 0);

    // 1. 词条约束（空格 / 字节上限 / 多行短语 / 动态宏）
    if (row.word.includes('\n') && !MULTILINE_SAFE_FORMATS.has(formatId)) {
      multilineWordIdx.push(i);
    }
    if (MACRO_PATTERN.test(row.word) && formatId !== 'sogou_phrase' && formatId !== 'json') {
      macroWordIdx.push(i);
    }
    if (wordSpec.forbidWhitespace && /\s/.test(row.word)) {
      wordWhitespaceIdx.push(i);
    }
    if (wordSpec.maxWordUtf16Bytes && row.word.length * 2 > wordSpec.maxWordUtf16Bytes) {
      wordTooLongIdx.push(i);
    }

    // 2. 缺失编码校验
    if (codeSpec.required && !hasCode) {
      emptyCodeIdx.push(i);
      continue;
    }

    // 3. 跨范式语义校验
    if (
      codeSpec.kind === 'shape_code' &&
      rawCode &&
      isLikelySyllablePinyin(rawCode, row.codeKind)
    ) {
      crossPinyinToShapeIdx.push(i);
    }

    if (codeSpec.kind === 'syllable_pinyin' && rawCode) {
      if (isLikelyCompactPinyin(row.word, rawCode, row.codeKind)) {
        compactPinyinIdx.push(i);
      } else if (isLikelyShapeCode(row.word, rawCode, row.codeKind)) {
        crossShapeToPinyinIdx.push(i);
      }
    }

    // 4. 码长与字符合法性校验
    let skipped = false;
    if (
      codeSpec.kind === 'shape_code' ||
      codeSpec.kind === 'shortcut' ||
      codeSpec.kind === 'compact_pinyin'
    ) {
      const normalized =
        formatId === 'ms_wubi_lex' ? rawCode.toLowerCase().replace(/[^a-z]/g, '') : cleanCompact;

      if (codeSpec.required && !normalized) {
        invalidCodeCharsIdx.push(i);
        skipped = true;
      } else {
        if (codeSpec.maxLen && normalized.length > codeSpec.maxLen) {
          tooLongCodeIdx.push(i);
        }
        if (codeSpec.maxCodeBytes && normalized.length > codeSpec.maxCodeBytes) {
          tooLongCodeIdx.push(i);
          skipped = true;
        }
        if (
          codePattern &&
          rawCode &&
          !codePattern.test(formatId === 'ms_wubi_lex' ? rawCode.toLowerCase() : cleanCompact)
        ) {
          invalidCodeCharsIdx.push(i);
          if (formatId === 'baidu_def') skipped = true;
        }
      }

      if (!skipped && normalized && orderSpec.maxRank) {
        const key = formatId === 'ms_wubi_lex' ? normalized.slice(0, 4) : normalized;
        let bucket = codeBuckets.get(key);
        if (!bucket) {
          bucket = [];
          codeBuckets.set(key, bucket);
        }
        bucket.push(i);
      }
    }

    // 5. 搜狗 413 音节表校验
    if (codeSpec.syllableVocab === 'sogou413' && hasCode) {
      const syllables = rawCode ? rawCode.split(/['\s]+/).filter(Boolean) : (row.pinyin ?? []);
      const allValid =
        syllables.length > 0 && syllables.every((s) => resolveSogouPinyinIndex(s) !== undefined);
      if (!allValid || row.section === 'phrase') {
        if (!allValid) unknownSogouSyllableIdx.push(i);
        if (scelUnknownMode === 'skip' && row.section !== 'phrase') {
          skipped = true;
        } else if (cleanCompact) {
          routedToPhraseCount++;
        } else {
          skipped = true;
        }
      }
    }

    if (wordSpec.maxWordUtf16Bytes && row.word.length * 2 > wordSpec.maxWordUtf16Bytes) {
      skipped = true;
    }

    if (!skipped) {
      exportableCount++;
    }
  }

  // 6. 重码上限校验（如 msudp > 9、mac_plist > 1）
  const rankOverflowIdx: number[] = [];
  const dupShortcutIdx: number[] = [];
  let dupShortcutExtraCount = 0;

  if (orderSpec.maxRank === 1) {
    for (const bucket of codeBuckets.values()) {
      if (bucket.length > 1) {
        dupShortcutIdx.push(...bucket);
        dupShortcutExtraCount += bucket.length - 1;
      }
    }
    if (formatId === 'apple_plist' && plistDupMode !== 'keepAll') {
      exportableCount = Math.max(0, exportableCount - dupShortcutExtraCount);
    }
  } else if (orderSpec.maxRank && orderSpec.maxRank > 1) {
    for (const bucket of codeBuckets.values()) {
      if (bucket.length > orderSpec.maxRank) {
        rankOverflowIdx.push(...bucket.slice(orderSpec.maxRank));
      }
    }
  }

  const diagnostics: ExportDiagnostic[] = [];

  if (crossPinyinToShapeIdx.length > 0) {
    diagnostics.push({
      id: 'cross_pinyin_to_shape',
      severity: 'error',
      title: `${crossPinyinToShapeIdx.length} 条仍是拼音编码，与目标形码格式不兼容`,
      detail:
        formatId === 'ms_wubi_lex'
          ? '直接导出会把拼音截断成前 4 字母写入 .lex，建议先切换为五笔/形码重新编码'
          : '目标格式为查表型形码码表，直接导出会写入拼音串，建议切换为形码重新编码',
      count: crossPinyinToShapeIdx.length,
      rowIndices: crossPinyinToShapeIdx,
      actionKind: 'reencode_wubi',
      actionLabel: '一键切五笔重编码',
    });
  }

  if (compactPinyinIdx.length > 0) {
    diagnostics.push({
      id: 'compact_pinyin_unsegmented',
      severity: 'warn',
      title: `${compactPinyinIdx.length} 条为无分隔连写拼音（如 zhongguo）`,
      detail: '目标格式需要音节分隔拼音（如 zhong guo），未切分会导致输入法无法识别音节',
      count: compactPinyinIdx.length,
      rowIndices: compactPinyinIdx,
      actionKind: 'segment_compact_pinyin',
      actionLabel: '一键还原音节切分',
    });
  }

  if (crossShapeToPinyinIdx.length > 0) {
    diagnostics.push({
      id: 'cross_shape_to_pinyin',
      severity: 'error',
      title: `${crossShapeToPinyinIdx.length} 条疑似形码/短码，与目标全拼格式不兼容`,
      detail: '目标格式需要完整拼音音节，建议一键切换为全拼重新编码',
      count: crossShapeToPinyinIdx.length,
      rowIndices: crossShapeToPinyinIdx,
      actionKind: 'reencode_pinyin',
      actionLabel: '一键切全拼重编码',
    });
  }

  if (unknownSogouSyllableIdx.length > 0) {
    diagnostics.push({
      id: 'unknown_sogou_syllable',
      severity: scelUnknownMode === 'skip' ? 'warn' : 'info',
      title:
        scelUnknownMode === 'skip'
          ? `${unknownSogouSyllableIdx.length} 条含搜狗 413 拼音表外音节（将被跳过）`
          : `${unknownSogouSyllableIdx.length} 条含表外音节/非标准码（将自动写入 .scel 原生短语区）`,
      detail:
        scelUnknownMode === 'skip'
          ? '可改为「自动分流写入短语区」保留词条，或先切全拼重新编码'
          : '绝不静默写成 a；表外音节已安全分流至 .scel 自定义短语区',
      count: unknownSogouSyllableIdx.length,
      rowIndices: unknownSogouSyllableIdx,
      actionKind: scelUnknownMode === 'skip' ? 'scel_to_phrase' : undefined,
      actionLabel: scelUnknownMode === 'skip' ? '改为分流短语区' : undefined,
    });
  }

  if (emptyCodeIdx.length > 0) {
    diagnostics.push({
      id: 'empty_code',
      severity: 'warn',
      title: `${emptyCodeIdx.length} 条缺少编码（导出时将跳过）`,
      detail: '目标格式强制要求编码；可点击定位手工补码，或开启重新编码自动生成',
      count: emptyCodeIdx.length,
      rowIndices: emptyCodeIdx,
      actionKind: codeSpec.kind === 'shape_code' ? 'reencode_wubi' : 'reencode_pinyin',
      actionLabel: codeSpec.kind === 'shape_code' ? '补全五笔编码' : '补全全拼编码',
    });
  }

  if (tooLongCodeIdx.length > 0) {
    diagnostics.push({
      id: 'code_too_long',
      severity: 'warn',
      title: `${tooLongCodeIdx.length} 条编码超过目标上限（≤ ${codeSpec.maxLen ?? codeSpec.maxCodeBytes}）`,
      detail:
        formatId === 'ms_wubi_lex'
          ? '微软五笔 .lex 仅支持 1~4 码，超出部分导出时会被截断'
          : '超出目标格式单条编码长度限制',
      count: tooLongCodeIdx.length,
      rowIndices: tooLongCodeIdx,
    });
  }

  if (invalidCodeCharsIdx.length > 0 && crossPinyinToShapeIdx.length === 0) {
    diagnostics.push({
      id: 'invalid_code_chars',
      severity: 'warn',
      title: `${invalidCodeCharsIdx.length} 条编码含目标格式不支持的字符`,
      detail:
        formatId === 'ms_wubi_lex'
          ? '微软五笔 .lex 仅支持小写字母 a-z，非字母字符会被清理'
          : '编码包含目标格式限制字符，导出前建议检查修正',
      count: invalidCodeCharsIdx.length,
      rowIndices: invalidCodeCharsIdx,
    });
  }

  if (rankOverflowIdx.length > 0) {
    diagnostics.push({
      id: 'rank_overflow',
      severity: 'warn',
      title: `${rankOverflowIdx.length} 条超出同码候选上限（最多 ${orderSpec.maxRank} 位）`,
      detail: `同一触发码最多支持 ${orderSpec.maxRank} 个候选位，超出词条会挤占第 ${orderSpec.maxRank} 位`,
      count: rankOverflowIdx.length,
      rowIndices: rankOverflowIdx,
    });
  }

  if (dupShortcutIdx.length > 0) {
    diagnostics.push({
      id: 'duplicate_shortcut',
      severity: plistDupMode === 'keepAll' ? 'warn' : 'info',
      title:
        plistDupMode === 'keepAll'
          ? `${dupShortcutIdx.length} 条存在重复 shortcut（iOS/macOS 导入会互相覆盖）`
          : `发现 ${dupShortcutExtraCount} 条重复 shortcut，已按去重策略保留最优项`,
      detail: 'Apple 文本替换是严格 1:1 映射，相同触发码只能保留一条短语',
      count: dupShortcutIdx.length,
      rowIndices: dupShortcutIdx,
      actionKind: plistDupMode === 'keepAll' ? 'plist_dedupe' : undefined,
      actionLabel: plistDupMode === 'keepAll' ? '自动去重保留高频' : undefined,
    });
  }

  if (wordWhitespaceIdx.length > 0) {
    diagnostics.push({
      id: 'word_whitespace',
      severity: 'warn',
      title: `${wordWhitespaceIdx.length} 条词条内部含空格`,
      detail: '目标格式以空格分列，词条含空格会导致导入输入法时行结构被拆断',
      count: wordWhitespaceIdx.length,
      rowIndices: wordWhitespaceIdx,
    });
  }

  if (wordTooLongIdx.length > 0) {
    diagnostics.push({
      id: 'word_too_long',
      severity: 'warn',
      title: `${wordTooLongIdx.length} 条词条超出字节上限（将被跳过）`,
      detail: '百度手机 .def 单字节词长字段限制单条词组不超过 126 个汉字',
      count: wordTooLongIdx.length,
      rowIndices: wordTooLongIdx,
    });
  }

  if (multilineWordIdx.length > 0) {
    diagnostics.push({
      id: 'multiline_word',
      severity: 'warn',
      title: `${multilineWordIdx.length} 条含多行换行符，目标格式可能折断行结构`,
      detail: '多行自定义短语建议导出为微软短语 (.dat) 或 Apple 文本替换 (.plist)',
      count: multilineWordIdx.length,
      rowIndices: multilineWordIdx,
    });
  }

  if (macroWordIdx.length > 0) {
    diagnostics.push({
      id: 'dynamic_macro',
      severity: 'info',
      title: `${macroWordIdx.length} 条含动态宏变量（如 $year / #(...)）`,
      detail: '跨输入法迁移时动态宏语法可能不兼容，建议点击定位核对',
      count: macroWordIdx.length,
      rowIndices: macroWordIdx,
    });
  }

  const totalCount = rows.length;
  const skippedCount = Math.max(0, totalCount - exportableCount);

  return {
    formatId,
    totalCount,
    exportableCount,
    skippedCount,
    routedToPhraseCount,
    diagnostics,
  };
}
