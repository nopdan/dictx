import type { FormatCodeKind, FormatParadigm, FormatSpec } from '../formats/core/types.ts';
import { getFormat, getFormatSpec } from '../formats/index.ts';
import type { SourceFileMeta } from '../worker/protocol.ts';
import type { ConvertOptions, ReencodeMode } from './convert.ts';

export type CodeSeparatorSetting = 'auto' | ' ' | "'" | '';
export type UmlautSetting = 'auto' | 'v' | 'u';

export interface FormatLinkAction {
  label: string;
  patch: Partial<ConvertOptions['reencode']>;
}

export interface FormatLinkAssessment {
  sourceLabel: string;
  targetLabel: string;
  status: 'compatible' | 'needs_recode' | 'no_code_needed' | 'active_recode';
  headline: string;
  detail?: string;
  targetAllowsRecode: boolean;
  targetSupportsRank: boolean;
  targetSpec: FormatSpec;
  resolvedSep: string;
  resolvedSepLabel: string;
  resolvedUmlaut: 'v' | 'u';
  recommendedShuangpinStyle: 'sentence' | 'fixed4';
  primaryAction?: FormatLinkAction;
  secondaryAction?: FormatLinkAction;
}

/** 从目标格式规范解析默认编码分隔符（供全拼 / 整句双拼的 'auto' 模式使用） */
export function resolveTargetSeparator(targetFormatId?: string): string {
  if (!targetFormatId) return ' ';
  const sep = getFormatSpec(targetFormatId).codeSpec.separator;
  if (sep === '' || sep === "'" || sep === ' ') return sep;
  return ' ';
}

/** 从目标格式规范解析 ü 的默认表示 */
export function resolveTargetUmlaut(targetFormatId?: string): 'v' | 'u' {
  if (!targetFormatId) return 'v';
  const umlaut = getFormatSpec(targetFormatId).codeSpec.umlaut;
  return umlaut === 'u' ? 'u' : 'v';
}

/** 判断目标格式更适合整句双拼还是 4 码定长双拼 */
export function recommendShuangpinStyle(targetFormatId?: string): 'sentence' | 'fixed4' {
  if (!targetFormatId) return 'sentence';
  const spec = getFormatSpec(targetFormatId);
  if (
    spec.paradigm === 'table_code' ||
    spec.codeSpec.kind === 'shape_code' ||
    spec.codeSpec.kind === 'compact_pinyin' ||
    spec.codeSpec.kind === 'shortcut' ||
    spec.codeSpec.separator === ''
  ) {
    return 'fixed4';
  }
  return 'sentence';
}

function formatSepDisplay(sep: string): string {
  if (sep === ' ') return '空格';
  if (sep === "'") return "撇号 '";
  return '无分隔连写';
}

function describeCodeKind(kind: FormatCodeKind): string {
  switch (kind) {
    case 'syllable_pinyin':
      return '音节拼音';
    case 'compact_pinyin':
      return '连写拼音';
    case 'shape_code':
      return '形码';
    case 'shortcut':
      return '短语触发码';
    case 'none':
      return '无编码';
    default:
      return '通用编码';
  }
}

function inferSourceKind(mergeSources: SourceFileMeta[]): {
  kind: FormatCodeKind;
  paradigm: FormatParadigm;
  label: string;
  codedRatio: number;
} {
  if (mergeSources.length === 0) {
    return { kind: 'any', paradigm: 'generic', label: '未导入', codedRatio: 0 };
  }
  let totalRows = 0;
  let codedRows = 0;
  for (const s of mergeSources) {
    totalRows += s.rowCount;
    codedRows += s.codedCount;
  }
  const codedRatio = totalRows > 0 ? codedRows / totalRows : 0;
  const first = mergeSources[0]!;
  const spec = getFormatSpec(first.formatId);

  if (totalRows > 0 && codedRatio < 0.15) {
    return {
      kind: 'none',
      paradigm: spec.paradigm,
      label: `${first.formatName}（无编码）`,
      codedRatio,
    };
  }

  const effectiveKind: FormatCodeKind =
    first.detectedCodeKind && first.detectedCodeKind !== 'any'
      ? first.detectedCodeKind
      : spec.codeSpec.kind;

  return {
    kind: effectiveKind,
    paradigm: spec.paradigm,
    label: `${first.formatName}（${describeCodeKind(effectiveKind)}）`,
    codedRatio,
  };
}

/** 评估「导入源格式 → 目标导出格式」与当前重编码设置之间的匹配关系 */
export function assessFormatLink(
  sources: SourceFileMeta[],
  targetFormatId: string,
  options: ConvertOptions,
  emptyCodeCount = 0,
): FormatLinkAssessment {
  const targetPlugin = getFormat(targetFormatId);
  const targetSpec = getFormatSpec(targetFormatId);
  const targetName = targetPlugin?.meta.name ?? targetFormatId;
  const targetKind = targetSpec.codeSpec.kind;
  const targetLabel = `${targetName}（${describeCodeKind(targetKind)}）`;

  const resolvedSep = resolveTargetSeparator(targetFormatId);
  const resolvedSepLabel =
    targetSpec.codeSpec.separator === 'auto'
      ? `空格（默认）`
      : `${formatSepDisplay(resolvedSep)}（跟随${targetName}）`;
  const resolvedUmlaut = resolveTargetUmlaut(targetFormatId);
  const recommendedSp = recommendShuangpinStyle(targetFormatId);

  const mergeSources = sources.filter((s) => s.role === 'merge');
  const srcInfo = inferSourceKind(mergeSources);
  const targetAllowsRecode = targetKind !== 'none';
  const targetSupportsRank = targetSpec.orderSpec.supportsRank;

  const base: Omit<
    FormatLinkAssessment,
    'status' | 'headline' | 'detail' | 'primaryAction' | 'secondaryAction'
  > = {
    sourceLabel: srcInfo.label,
    targetLabel,
    targetAllowsRecode,
    targetSupportsRank,
    targetSpec,
    resolvedSep,
    resolvedSepLabel,
    resolvedUmlaut,
    recommendedShuangpinStyle: recommendedSp,
  };

  // 1. 目标格式不需要编码（如纯词表）
  if (!targetAllowsRecode) {
    return {
      ...base,
      status: 'no_code_needed',
      headline: `${targetName}仅输出纯词条，无需重编码`,
      detail: '导出时会自动忽略编码列，保留原码即可。',
    };
  }

  const mode: ReencodeMode = options.reencode.mode;

  // 2. 用户已主动启用重编码：检查当前重编码是否与目标格式契合
  if (mode !== 'none') {
    if (mode === 'pinyin' && targetKind === 'shape_code') {
      return {
        ...base,
        status: 'needs_recode',
        headline: `当前正在重编为「全拼」，但 ${targetName} 需要 4 码形码或定长码`,
        primaryAction: {
          label: '改用五笔形码（4码）',
          patch: { mode: 'char-table', charTableSource: 'lib_wubi86', charRuleStyle: 'shape4' },
        },
        secondaryAction: {
          label: '改用双拼（4码）',
          patch: { mode: 'shuangpin', shuangpinStyle: 'fixed4' },
        },
      };
    }

    if (
      mode === 'char-table' &&
      (targetKind === 'syllable_pinyin' || targetKind === 'compact_pinyin')
    ) {
      return {
        ...base,
        status: 'needs_recode',
        headline: `当前正在重编为「五笔形码」，但 ${targetName} 需要拼音编码`,
        primaryAction: {
          label: '改用全拼（覆盖重注）',
          patch: { mode: 'pinyin', pinyinScope: 'overwrite', codeSep: 'auto' },
        },
      };
    }

    const modeDesc =
      mode === 'pinyin'
        ? options.reencode.pinyinScope === 'segmentCompact'
          ? '全拼 · 还原连写切分'
          : options.reencode.pinyinScope === 'overwrite'
            ? '全拼 · 覆盖重注'
            : '全拼 · 补全缺失'
        : mode === 'shuangpin'
          ? `双拼（${options.reencode.shuangpinStyle === 'fixed4' ? '4码定长' : '整句'}）`
          : '五笔形码（4码）';

    return {
      ...base,
      status: 'active_recode',
      headline: `已启用「${modeDesc}」，输出将自动适配 ${targetName}`,
    };
  }

  // 3. 当前为「保留原码」：分析源格式 → 目标格式的跨范式缺口
  if (mergeSources.length === 0) {
    return {
      ...base,
      status: 'compatible',
      headline: '导入词库后将自动检测与目标格式的编码兼容性',
    };
  }

  // 3a. 源无编码（或大量空码）且目标需要编码
  if ((srcInfo.kind === 'none' || emptyCodeCount > 0) && targetSpec.codeSpec.required) {
    if (targetKind === 'shape_code') {
      return {
        ...base,
        status: 'needs_recode',
        headline: `源词库缺少编码，${targetName}需要 4 码形码`,
        primaryAction: {
          label: '一键启用五笔（4码）',
          patch: { mode: 'char-table', charTableSource: 'lib_wubi86', charRuleStyle: 'shape4' },
        },
        secondaryAction: {
          label: '或用双拼（4码）',
          patch: { mode: 'shuangpin', shuangpinStyle: 'fixed4' },
        },
      };
    }
    return {
      ...base,
      status: 'needs_recode',
      headline:
        srcInfo.kind === 'none'
          ? `源词库无编码，${targetName}需要拼音编码`
          : `有 ${emptyCodeCount.toLocaleString()} 条缺少编码，导出 ${targetName} 前建议补全`,
      primaryAction: {
        label: '一键补全全拼',
        patch: { mode: 'pinyin', pinyinScope: 'fillEmpty', codeSep: 'auto' },
      },
      secondaryAction: {
        label: `或转双拼（${recommendedSp === 'fixed4' ? '4码' : '整句'}）`,
        patch: { mode: 'shuangpin', shuangpinStyle: recommendedSp },
      },
    };
  }

  // 3b. 连写拼音源（如 Gboard / 微软短语）→ 音节拼音目标（如 Rime / 搜狗 .scel）
  if (srcInfo.kind === 'compact_pinyin' && targetKind === 'syllable_pinyin') {
    return {
      ...base,
      status: 'needs_recode',
      headline: `${srcInfo.label}为连写拼音，导出 ${targetName} 需要切分音节`,
      primaryAction: {
        label: '一键还原音节切分',
        patch: { mode: 'pinyin', pinyinScope: 'segmentCompact', codeSep: 'auto' },
      },
    };
  }

  // 3c. 拼音源 → 形码目标（如 搜狗 .scel → 微软五笔 .lex / Rime 五笔 / 多多）
  if (
    (srcInfo.kind === 'syllable_pinyin' || srcInfo.kind === 'compact_pinyin') &&
    targetKind === 'shape_code'
  ) {
    return {
      ...base,
      status: 'needs_recode',
      headline: `源词库为拼音，导出 ${targetName} 需要转为 4 码形码或定长双拼`,
      primaryAction: {
        label: '一键转五笔（4码）',
        patch: { mode: 'char-table', charTableSource: 'lib_wubi86', charRuleStyle: 'shape4' },
      },
      secondaryAction: {
        label: '或转双拼（4码）',
        patch: { mode: 'shuangpin', shuangpinStyle: 'fixed4' },
      },
    };
  }

  // 3d. 形码源 → 拼音目标（如 微软五笔 / 极点 → Rime 拼音 / 搜狗 .scel / Gboard）
  if (
    srcInfo.kind === 'shape_code' &&
    (targetKind === 'syllable_pinyin' || targetKind === 'compact_pinyin')
  ) {
    return {
      ...base,
      status: 'needs_recode',
      headline: `源词库为形码，导出 ${targetName} 需要重新标注拼音`,
      primaryAction: {
        label: '一键重注全拼',
        patch: { mode: 'pinyin', pinyinScope: 'overwrite', codeSep: 'auto' },
      },
      secondaryAction: {
        label: `或转双拼（${recommendedSp === 'fixed4' ? '4码' : '整句'}）`,
        patch: { mode: 'shuangpin', shuangpinStyle: recommendedSp },
      },
    };
  }

  // 3e. 同范式直出兼容
  return {
    ...base,
    status: 'compatible',
    headline: `编码格式兼容，可直接导出为 ${targetName}`,
    detail:
      targetSpec.codeSpec.separator !== 'auto'
        ? `导出时将自动按 ${formatSepDisplay(resolvedSep)} 格式输出`
        : undefined,
  };
}
