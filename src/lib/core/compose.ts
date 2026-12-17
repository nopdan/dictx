import {
  type CodeSlice,
  type ComposeBranch,
  type ComposeConfig,
  type ComposeEachToken,
  type ComposeLiteralToken,
  type ComposePickToken,
  type ComposePreviewResult,
  type ComposePreviewSourceDetail,
  type ComposeSourceColor,
  type ComposeSourceDef,
  type ComposeToken,
  type EntryRow,
  type MissingFallback,
  toRunes,
  type WordLenCondition,
} from './types.ts';

export const SOURCE_COLORS: ComposeSourceColor[] = [
  'indigo',
  'emerald',
  'amber',
  'rose',
  'sky',
  'violet',
  'teal',
  'orange',
];

/** 从数据表构建单字 -> 编码列表索引（去重保序） */
export function buildCharLookupIndex(rows: EntryRow[], sourceCol = 'code'): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const row of rows) {
    const runes = toRunes(row.word);
    if (runes.length !== 1) continue;
    const ch = runes[0]!;
    const vals =
      sourceCol === 'code' ? (row.code ? [row.code] : []) : (row.cols?.[sourceCol] ?? []);
    if (vals.length === 0) continue;
    let list = index.get(ch);
    if (!list) {
      list = [];
      index.set(ch, list);
    }
    for (const v of vals) {
      const cleaned = v.trim();
      if (cleaned && !list.includes(cleaned)) {
        list.push(cleaned);
      }
    }
  }
  return index;
}

/** 解析字位（1-based 正数或负数倒数）为 0-based 索引；越界返回 -1 */
export function resolveCharIndex(charPos: number, wordLen: number): number {
  if (wordLen <= 0 || charPos === 0) return -1;
  const idx = charPos > 0 ? charPos - 1 : wordLen + charPos;
  return idx >= 0 && idx < wordLen ? idx : -1;
}

/** 匹配词长分支 */
export function matchWordLenCondition(cond: WordLenCondition, wordLen: number): boolean {
  switch (cond.kind) {
    case 'eq':
      return wordLen === cond.len;
    case 'gte':
      return wordLen >= cond.len;
    case 'lte':
      return wordLen <= cond.len;
    case 'range':
      return wordLen >= cond.min && wordLen <= cond.max;
    case 'default':
      return true;
  }
}

export function selectComposeBranch(
  branches: ComposeBranch[],
  wordLen: number,
): ComposeBranch | null {
  // 非 default 分支优先按序匹配，最后回退 default
  let fallback: ComposeBranch | null = null;
  for (const b of branches) {
    if (b.condition.kind === 'default') {
      if (!fallback) fallback = b;
      continue;
    }
    if (matchWordLenCondition(b.condition, wordLen)) {
      return b;
    }
  }
  return fallback;
}

/** 码位切片（完全无长度上限，支持正负索引与区间） */
export function sliceCode(
  code: string,
  slice: CodeSlice,
  fallback: MissingFallback = 'skip',
): string | null {
  const runes = toRunes(code);
  if (runes.length === 0) {
    return fallback === 'drop' ? null : '';
  }

  if (slice.kind === 'all') {
    return code;
  }

  if (slice.kind === 'index') {
    const idx = slice.index > 0 ? slice.index - 1 : runes.length + slice.index;
    if (idx >= 0 && idx < runes.length) {
      return runes[idx]!;
    }
    if (fallback === 'drop') return null;
    if (fallback === 'last') return runes[runes.length - 1]!;
    if (fallback === 'first') return runes[0]!;
    return '';
  }

  // slice.kind === 'range'
  const rawStart = slice.start > 0 ? slice.start - 1 : runes.length + slice.start;
  const rawEnd = slice.end > 0 ? slice.end - 1 : runes.length + slice.end;
  const outOfRange =
    rawStart < 0 ||
    rawEnd < 0 ||
    rawStart >= runes.length ||
    rawEnd >= runes.length ||
    rawStart > rawEnd;

  if (outOfRange && fallback === 'drop') {
    return null;
  }

  const s = Math.max(0, rawStart);
  const e = Math.min(runes.length - 1, rawEnd);
  if (s <= e) {
    return runes.slice(s, e + 1).join('');
  }
  if (fallback === 'last') return runes[runes.length - 1]!;
  if (fallback === 'first') return runes[0]!;
  return '';
}

/** 收集某条分支中每个 source 实际用到的 0-based 字位索引集合 */
function collectRequiredIndices(tokens: ComposeToken[], wordLen: number): Map<string, Set<number>> {
  const map = new Map<string, Set<number>>();
  const add = (alias: string, idx: number) => {
    if (idx < 0 || idx >= wordLen) return;
    let set = map.get(alias);
    if (!set) {
      set = new Set();
      map.set(alias, set);
    }
    set.add(idx);
  };

  for (const tok of tokens) {
    if (tok.kind === 'pick') {
      add(tok.source, resolveCharIndex(tok.charPos, wordLen));
    } else if (tok.kind === 'each') {
      const s = resolveCharIndex(tok.startChar, wordLen);
      const e = resolveCharIndex(tok.endChar, wordLen);
      if (s !== -1 && e !== -1 && s <= e) {
        for (let i = s; i <= e; i++) {
          for (const sub of tok.tokens) {
            if (sub.kind === 'pick') add(sub.source, i);
          }
        }
      }
    }
  }
  return map;
}

/** 单个源针对某个词条的每字编码赋值列表（每个赋值是长度 >= wordLen 的字符串数组） */
function resolveSourceAssignments(
  source: ComposeSourceDef,
  row: EntryRow,
  chars: string[],
  requiredIndices: Set<number>,
  tableIndexes: Map<string, Map<string, string[]>>,
  maxExpand: number,
): { assignments: string[][]; missing: boolean } {
  const wordLen = chars.length;

  if (source.kind === 'col') {
    const rawVals =
      source.ref === 'code' ? (row.code ? [row.code] : []) : (row.cols?.[source.ref] ?? []);
    if (rawVals.length === 0) {
      return { assignments: [], missing: true };
    }
    const assignments: string[][] = [];
    for (const val of rawVals) {
      const parts = val.trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) continue;
      if (parts.length === 1 && wordLen === 1) {
        assignments.push(parts);
      } else if (parts.length >= wordLen) {
        assignments.push(parts);
      } else {
        // 不足字数时按原样填充并在尾部补空串
        const padded = [...parts];
        while (padded.length < wordLen) padded.push('');
        assignments.push(padded);
      }
      if (assignments.length >= maxExpand) break;
    }
    return {
      assignments,
      missing: assignments.length === 0,
    };
  }

  // source.kind === 'table'
  const key = `${source.ref}::${source.tableCol ?? 'code'}`;
  const charMap = tableIndexes.get(key);
  if (!charMap) {
    return { assignments: [], missing: true };
  }

  let missing = false;
  const perPosChoices: string[][] = new Array(wordLen);
  for (let i = 0; i < wordLen; i++) {
    if (!requiredIndices.has(i)) {
      perPosChoices[i] = [''];
      continue;
    }
    const codes = charMap.get(chars[i]!);
    if (!codes || codes.length === 0) {
      missing = true;
      perPosChoices[i] = [''];
    } else {
      perPosChoices[i] = codes;
    }
  }

  // 对该源所需的字位做笛卡尔积，形成「同字位绑定一致」的赋值矩阵
  let assignments: string[][] = [[]];
  for (let i = 0; i < wordLen; i++) {
    const choices = perPosChoices[i]!;
    const next: string[][] = [];
    for (const prefix of assignments) {
      for (const chCode of choices) {
        next.push([...prefix, chCode]);
        if (next.length >= maxExpand) break;
      }
      if (next.length >= maxExpand) break;
    }
    assignments = next;
  }

  return { assignments, missing };
}

/** 针对一组已选定的各源赋值，按分支 token 顺序拼出最终编码（附带归因片段） */
function evaluateBranchWithAssignments(
  tokens: ComposeToken[],
  wordLen: number,
  chosen: Map<string, string[]>,
  sourceColors: Map<string, ComposeSourceColor>,
): {
  code: string;
  segments: Array<{ text: string; source?: string; color?: ComposeSourceColor }>;
} | null {
  const segments: Array<{ text: string; source?: string; color?: ComposeSourceColor }> = [];

  for (const tok of tokens) {
    if (tok.kind === 'literal') {
      if (tok.text) {
        segments.push({ text: tok.text });
      }
      continue;
    }

    if (tok.kind === 'pick') {
      const charIdx = resolveCharIndex(tok.charPos, wordLen);
      const arr = chosen.get(tok.source);
      const raw = charIdx >= 0 && arr ? (arr[charIdx] ?? '') : '';
      const piece = sliceCode(raw, tok.slice, tok.fallback ?? 'skip');
      if (piece === null) return null;
      if (piece) {
        segments.push({
          text: piece,
          source: tok.source,
          color: sourceColors.get(tok.source),
        });
      }
      continue;
    }

    // tok.kind === 'each'
    const s = resolveCharIndex(tok.startChar, wordLen);
    const e = resolveCharIndex(tok.endChar, wordLen);
    if (s === -1 || e === -1 || s > e) continue;

    for (let i = s; i <= e; i++) {
      if (i > s && tok.separator) {
        segments.push({ text: tok.separator });
      }
      for (const sub of tok.tokens) {
        if (sub.kind === 'literal') {
          if (sub.text) segments.push({ text: sub.text });
        } else {
          const arr = chosen.get(sub.source);
          const raw = arr ? (arr[i] ?? '') : '';
          const piece = sliceCode(raw, sub.slice, sub.fallback ?? 'skip');
          if (piece === null) return null;
          if (piece) {
            segments.push({
              text: piece,
              source: sub.source,
              color: sourceColors.get(sub.source),
            });
          }
        }
      }
    }
  }

  return {
    code: segments.map((s) => s.text).join(''),
    segments,
  };
}

/** 执行编码拼装积木（支持任意多源、任意词长、任意码长、完整笛卡尔积展开） */
export function applyCompose(
  rows: EntryRow[],
  config: ComposeConfig,
  resolveTable: (ref: string) => EntryRow[] | undefined,
): EntryRow[] {
  const maxExpand = Math.max(1, config.maxExpandPerRow ?? 128);
  const targetCol = config.targetCol || 'code';

  // 预建所有 table 源的单字索引
  const tableIndexes = new Map<string, Map<string, string[]>>();
  const sourceByAlias = new Map<string, ComposeSourceDef>();
  const sourceColors = new Map<string, ComposeSourceColor>();

  config.sources.forEach((src, i) => {
    sourceByAlias.set(src.alias, src);
    sourceColors.set(src.alias, src.color ?? SOURCE_COLORS[i % SOURCE_COLORS.length]!);
    if (src.kind === 'table' && src.ref) {
      const key = `${src.ref}::${src.tableCol ?? 'code'}`;
      if (!tableIndexes.has(key)) {
        const tableRows = resolveTable(src.ref);
        if (tableRows) {
          tableIndexes.set(key, buildCharLookupIndex(tableRows, src.tableCol ?? 'code'));
        }
      }
    }
  });

  const out: EntryRow[] = [];

  for (const row of rows) {
    if (config.skipLocked && row.locked) {
      out.push(row);
      continue;
    }

    const chars = toRunes(row.word);
    const branch = selectComposeBranch(config.branches, chars.length);
    if (!branch || branch.tokens.length === 0) {
      if (config.onMissing === 'empty') {
        out.push(writeTarget(row, targetCol, '', false));
      } else if (config.onMissing === 'mark') {
        out.push(writeTarget(row, targetCol, targetCol === 'code' ? row.code : '', true));
      } else {
        out.push(row);
      }
      continue;
    }

    const reqMap = collectRequiredIndices(branch.tokens, chars.length);
    const usedAliases = Array.from(reqMap.keys());

    let anyMissing = false;
    const sourceAssignments = new Map<string, string[][]>();

    for (const alias of usedAliases) {
      const src = sourceByAlias.get(alias);
      if (!src) {
        anyMissing = true;
        sourceAssignments.set(alias, []);
        continue;
      }
      const res = resolveSourceAssignments(
        src,
        row,
        chars,
        reqMap.get(alias)!,
        tableIndexes,
        maxExpand,
      );
      if (res.missing) anyMissing = true;
      sourceAssignments.set(alias, res.assignments);
    }

    // 对所有使用到的源做跨源笛卡尔积
    let combos: Array<Map<string, string[]>> = [new Map()];
    let impossible = false;

    for (const alias of usedAliases) {
      const list = sourceAssignments.get(alias) ?? [];
      if (list.length === 0) {
        // 如果某个源完全无值，构造全空占位让 fallback 策略（skip / drop）生效
        for (const m of combos) {
          m.set(alias, new Array(chars.length).fill(''));
        }
        continue;
      }
      const next: Array<Map<string, string[]>> = [];
      for (const prev of combos) {
        for (const assign of list) {
          const cloned = new Map(prev);
          cloned.set(alias, assign);
          next.push(cloned);
          if (next.length >= maxExpand) break;
        }
        if (next.length >= maxExpand) break;
      }
      combos = next;
      if (combos.length === 0) {
        impossible = true;
        break;
      }
    }

    const generated: string[] = [];
    const seenCodes = new Set<string>();

    if (!impossible) {
      for (const combo of combos) {
        const evaluated = evaluateBranchWithAssignments(
          branch.tokens,
          chars.length,
          combo,
          sourceColors,
        );
        if (!evaluated?.code) continue;
        if (!seenCodes.has(evaluated.code)) {
          seenCodes.add(evaluated.code);
          generated.push(evaluated.code);
        }
      }
    }

    if (generated.length === 0) {
      if (config.onMissing === 'empty') {
        out.push(writeTarget(row, targetCol, '', true));
      } else if (config.onMissing === 'mark') {
        out.push(writeTarget(row, targetCol, targetCol === 'code' ? row.code : '', true));
      } else {
        out.push(row);
      }
      continue;
    }

    if (targetCol === 'code') {
      for (const code of generated) {
        out.push({
          ...row,
          code,
          fullCode: code,
          missing: anyMissing || undefined,
        });
      }
    } else {
      out.push({
        ...row,
        cols: { ...(row.cols ?? {}), [targetCol]: generated },
        missing: anyMissing || row.missing || undefined,
      });
    }
  }

  return out;
}

function writeTarget(row: EntryRow, targetCol: string, val: string, missing: boolean): EntryRow {
  if (targetCol === 'code') {
    return { ...row, code: val, missing: missing || undefined };
  }
  return {
    ...row,
    cols: { ...(row.cols ?? {}), [targetCol]: val ? [val] : [] },
    missing: missing || undefined,
  };
}

/** 实时词条试算（供编码拼装编辑器底部沙盒展示每码来源与颜色归因） */
export function previewComposeWord(
  sampleRow: EntryRow,
  config: ComposeConfig,
  resolveTable: (ref: string) => EntryRow[] | undefined,
): ComposePreviewResult {
  const chars = toRunes(sampleRow.word);
  const branch = selectComposeBranch(config.branches, chars.length);

  const tableIndexes = new Map<string, Map<string, string[]>>();
  const sourceByAlias = new Map<string, ComposeSourceDef>();
  const sourceColors = new Map<string, ComposeSourceColor>();
  const sourceDetails: ComposePreviewSourceDetail[] = [];

  config.sources.forEach((src, i) => {
    const color = src.color ?? SOURCE_COLORS[i % SOURCE_COLORS.length]!;
    sourceByAlias.set(src.alias, src);
    sourceColors.set(src.alias, color);

    const perCharValues: string[][] = chars.map(() => []);

    if (src.kind === 'col') {
      const rawVals =
        src.ref === 'code'
          ? sampleRow.code
            ? [sampleRow.code]
            : []
          : (sampleRow.cols?.[src.ref] ?? []);
      for (const val of rawVals) {
        const parts = val.trim().split(/\s+/).filter(Boolean);
        for (let idx = 0; idx < chars.length; idx++) {
          const p = parts[idx];
          if (p && !perCharValues[idx]!.includes(p)) perCharValues[idx]!.push(p);
        }
      }
    } else if (src.ref) {
      const key = `${src.ref}::${src.tableCol ?? 'code'}`;
      let charMap = tableIndexes.get(key);
      if (!charMap) {
        const rows = resolveTable(src.ref);
        if (rows) {
          charMap = buildCharLookupIndex(rows, src.tableCol ?? 'code');
          tableIndexes.set(key, charMap);
        }
      }
      if (charMap) {
        for (let idx = 0; idx < chars.length; idx++) {
          perCharValues[idx] = [...(charMap.get(chars[idx]!) ?? [])];
        }
      }
    }

    sourceDetails.push({
      alias: src.alias,
      label: src.label || src.alias,
      color,
      perCharValues,
    });
  });

  if (!branch || branch.tokens.length === 0) {
    return {
      word: sampleRow.word,
      branchId: null,
      outputs: [],
      segments: [],
      sourceDetails,
      missing: true,
    };
  }

  const reqMap = collectRequiredIndices(branch.tokens, chars.length);
  const usedAliases = Array.from(reqMap.keys());
  let anyMissing = false;
  let combos: Array<Map<string, string[]>> = [new Map()];

  for (const alias of usedAliases) {
    const src = sourceByAlias.get(alias);
    if (!src) {
      anyMissing = true;
      for (const c of combos) c.set(alias, new Array(chars.length).fill(''));
      continue;
    }
    const res = resolveSourceAssignments(
      src,
      sampleRow,
      chars,
      reqMap.get(alias)!,
      tableIndexes,
      64,
    );
    if (res.missing) anyMissing = true;
    const list = res.assignments.length > 0 ? res.assignments : [new Array(chars.length).fill('')];
    const next: Array<Map<string, string[]>> = [];
    for (const prev of combos) {
      for (const assign of list) {
        const cloned = new Map(prev);
        cloned.set(alias, assign);
        next.push(cloned);
        if (next.length >= 64) break;
      }
      if (next.length >= 64) break;
    }
    combos = next;
  }

  const outputs: string[] = [];
  const seen = new Set<string>();
  let firstSegments: Array<{ text: string; source?: string; color?: ComposeSourceColor }> = [];

  for (const combo of combos) {
    const ev = evaluateBranchWithAssignments(branch.tokens, chars.length, combo, sourceColors);
    if (!ev?.code) continue;
    if (!seen.has(ev.code)) {
      seen.add(ev.code);
      outputs.push(ev.code);
      if (firstSegments.length === 0) firstSegments = ev.segments;
    }
  }

  return {
    word: sampleRow.word,
    branchId: branch.id,
    outputs,
    segments: firstSegments,
    sourceDetails,
    missing: anyMissing || outputs.length === 0,
  };
}

// ============================================================================
// 双向简洁表达式序列化与解析（与彩色胶囊积木 1:1 互转）
// 示例：
//   Y[1] + Y[2] + F1[1:1] + F2[2:-1]
//   X[1:1..2] + ";" + X[-1:1]?last
//   each(1..-1, Y + F1[:1], " ")
// ============================================================================

function formatSlice(slice: CodeSlice): string {
  if (slice.kind === 'all') return '';
  if (slice.kind === 'index') return String(slice.index);
  return `${slice.start}..${slice.end}`;
}

function formatPick(tok: ComposePickToken, insideEach: boolean): string {
  const s = formatSlice(tok.slice);
  const fb = tok.fallback && tok.fallback !== 'skip' ? `?${tok.fallback}` : '';
  if (insideEach) {
    return s ? `${tok.source}[:${s}]${fb}` : `${tok.source}${fb}`;
  }
  return s ? `${tok.source}[${tok.charPos}:${s}]${fb}` : `${tok.source}[${tok.charPos}]${fb}`;
}

function formatLiteral(text: string): string {
  return JSON.stringify(text);
}

export function formatComposeTokens(tokens: ComposeToken[]): string {
  return tokens
    .map((tok) => {
      if (tok.kind === 'literal') return formatLiteral(tok.text);
      if (tok.kind === 'pick') return formatPick(tok, false);
      const inner = tok.tokens
        .map((sub) => (sub.kind === 'literal' ? formatLiteral(sub.text) : formatPick(sub, true)))
        .join(' + ');
      const rangeStr = `${tok.startChar}..${tok.endChar}`;
      const sepPart = tok.separator ? `, ${formatLiteral(tok.separator)}` : '';
      return `each(${rangeStr}, ${inner}${sepPart})`;
    })
    .join(' + ');
}

function splitTopLevel(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inQuote: '"' | "'" | null = null;
  let buf = '';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (inQuote) {
      buf += ch;
      if (ch === '\\' && i + 1 < input.length) {
        buf += input[++i]!;
      } else if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      buf += ch;
      continue;
    }
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);

    if (depth === 0 && ch === delimiter) {
      parts.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

function parseSlicePart(raw: string): CodeSlice {
  const s = raw.trim();
  if (!s || s === 'all' || s === '*') return { kind: 'all' };
  const rangeMatch = s.match(/^(-?\d+)\.\.(-?\d+)$/);
  if (rangeMatch) {
    return {
      kind: 'range',
      start: Number(rangeMatch[1]),
      end: Number(rangeMatch[2]),
    };
  }
  const num = Number(s);
  if (Number.isInteger(num) && num !== 0) {
    return { kind: 'index', index: num };
  }
  throw new Error(`无法解析码位切片: "${raw}"`);
}

function parseFallbackSuffix(raw: string): { body: string; fallback: MissingFallback } {
  const m = raw.match(/\?(skip|last|first|drop)$/);
  if (!m) return { body: raw, fallback: 'skip' };
  return {
    body: raw.slice(0, m.index),
    fallback: m[1] as MissingFallback,
  };
}

function parseLiteralToken(raw: string): ComposeLiteralToken | null {
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    const inner = raw.slice(1, -1).replace(/\\(.)/g, '$1');
    return { kind: 'literal', text: inner };
  }
  return null;
}

function parsePickToken(raw: string, insideEach: boolean): ComposePickToken {
  const { body, fallback } = parseFallbackSuffix(raw.trim());

  if (insideEach) {
    // 形式：Y 或 Y[:1] 或 Y[:1..2] 或 Y[1]（容错）
    const m = body.match(/^([A-Za-z0-9_\u4e00-\u9fff]+)(?:\[:?([^\]]+)\])?$/);
    if (!m) throw new Error(`无法解析逐字片元: "${raw}"`);
    return {
      kind: 'pick',
      charPos: 1,
      source: m[1]!,
      slice: m[2] ? parseSlicePart(m[2]) : { kind: 'all' },
      fallback,
    };
  }

  // 兼容深蓝词库转换（imewlconverter）组词语法：p11(第1字第1码)、n11(末字第1码)、n1e(末字末码)
  const imewlMatch = body.match(/^([pn])(\d+)(\d|e)$/i);
  if (imewlMatch) {
    const dir = imewlMatch[1]!.toLowerCase();
    const rawWordPos = Number(imewlMatch[2]);
    const rawCodePos = imewlMatch[3]!.toLowerCase();
    if (!Number.isInteger(rawWordPos) || rawWordPos <= 0) {
      throw new Error(`字位必须为正整数: "${raw}"`);
    }
    const charPos = dir === 'p' ? rawWordPos : -rawWordPos;
    const slice: CodeSlice =
      rawCodePos === 'e'
        ? { kind: 'index', index: -1 }
        : { kind: 'index', index: Number(rawCodePos) };
    return {
      kind: 'pick',
      charPos,
      source: 'X',
      slice,
      fallback,
    };
  }

  // 形式：Y[1] 或 Y[1:2] 或 Y[-1:1..3]
  const m = body.match(/^([A-Za-z0-9_\u4e00-\u9fff]+)\[(-?\d+)(?::([^\]]+))?\]$/);
  if (!m) {
    throw new Error(
      `无法解析拾取片元: "${raw}"，示例：X[1:1] + X[-1:1] 或深蓝语法 p11+p21+p31+n11`,
    );
  }
  const charPos = Number(m[2]);
  if (!Number.isInteger(charPos) || charPos === 0) {
    throw new Error(`字位不能为 0: "${raw}"`);
  }
  return {
    kind: 'pick',
    charPos,
    source: m[1]!,
    slice: m[3] ? parseSlicePart(m[3]) : { kind: 'all' },
    fallback,
  };
}

export function parseComposeFormula(formula: string): ComposeToken[] {
  // 允许用户直接粘贴深蓝词库转换整行规则（如 code_e2=p11+p12+p21+p22）
  const trimmed = formula.trim().replace(/^code_[ea]\d+\s*=\s*/i, '');
  if (!trimmed) return [];

  const parts = splitTopLevel(trimmed, '+');
  const tokens: ComposeToken[] = [];

  for (const part of parts) {
    const lit = parseLiteralToken(part);
    if (lit) {
      tokens.push(lit);
      continue;
    }

    const eachMatch = part.match(/^each\(([\s\S]*)\)$/);
    if (eachMatch) {
      const args = splitTopLevel(eachMatch[1]!, ',');
      if (args.length < 1 || args.length > 3) {
        throw new Error(`each(...) 需要 1~3 个参数: "${part}"`);
      }

      let startChar = 1;
      let endChar = -1;
      let exprArg: string;
      let sepArg: string | undefined;

      const rangeCheck = args[0]!.match(/^(-?\d+)\.\.(-?\d+)$/);
      if (rangeCheck) {
        startChar = Number(rangeCheck[1]);
        endChar = Number(rangeCheck[2]);
        if (args.length < 2) throw new Error(`each(...) 缺少字内表达式: "${part}"`);
        exprArg = args[1]!;
        sepArg = args[2];
      } else {
        exprArg = args[0]!;
        sepArg = args[1];
      }

      const subParts = splitTopLevel(exprArg, '+');
      const subTokens: Array<ComposePickToken | ComposeLiteralToken> = subParts.map((sp) => {
        const subLit = parseLiteralToken(sp);
        if (subLit) return subLit;
        return parsePickToken(sp, true);
      });

      let separator = '';
      if (sepArg !== undefined) {
        const sepLit = parseLiteralToken(sepArg);
        separator = sepLit ? sepLit.text : sepArg;
      }

      const eachTok: ComposeEachToken = {
        kind: 'each',
        startChar,
        endChar,
        tokens: subTokens,
        separator,
      };
      tokens.push(eachTok);
      continue;
    }

    tokens.push(parsePickToken(part, false));
  }

  return tokens;
}

export function formatWordLenCondition(cond: WordLenCondition): string {
  switch (cond.kind) {
    case 'eq':
      return `${cond.len} 字`;
    case 'gte':
      return `≥ ${cond.len} 字`;
    case 'lte':
      return `≤ ${cond.len} 字`;
    case 'range':
      return `${cond.min}–${cond.max} 字`;
    case 'default':
      return '其余词长';
  }
}
