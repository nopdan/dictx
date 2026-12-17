import { compileMapTable } from './map-table.ts';
import {
  type AnalysisReport,
  type CombineStepConfig,
  type DedupeStepConfig,
  type EntryRow,
  type FilterPredicate,
  type FilterStepConfig,
  type FreqStepConfig,
  type LookupStepConfig,
  type MapColStepConfig,
  type MapTable,
  type PatchStepConfig,
  type PinyinStepConfig,
  type SortStepConfig,
  type StepDiffEntry,
  type TransformStepConfig,
  toRunes,
} from './types.ts';

/** 收集一组词条中出现过的所有扩展列名 */
export function collectColumnNames(rows: EntryRow[]): string[] {
  const cols = new Set<string>();
  for (const row of rows) {
    if (!row.cols) continue;
    for (const key of Object.keys(row.cols)) {
      cols.add(key);
    }
  }
  return Array.from(cols);
}

/** 集合运算：合并 / 差集 / 交集 */
export function applyCombine(
  primary: EntryRow[],
  secondary: EntryRow[],
  config: CombineStepConfig,
): EntryRow[] {
  if (config.mode === 'merge') {
    const preparedSecondary = secondary.map((row) =>
      config.lockSecondary ? { ...row, locked: true } : row,
    );

    if (config.mergeCols) {
      const secByWord = new Map<string, EntryRow>();
      for (const r of preparedSecondary) {
        if (!secByWord.has(r.word)) secByWord.set(r.word, r);
      }
      const primaryMerged = primary.map((row) => {
        const hit = secByWord.get(row.word);
        if (!hit?.cols) return row;
        return {
          ...row,
          cols: { ...hit.cols, ...(row.cols ?? {}) },
        };
      });
      return config.position === 'prepend'
        ? [...preparedSecondary, ...primaryMerged]
        : [...primaryMerged, ...preparedSecondary];
    }

    return config.position === 'prepend'
      ? [...preparedSecondary, ...primary]
      : [...primary, ...preparedSecondary];
  }

  const matchBy = config.matchBy ?? 'word';
  const keyOf = (r: EntryRow) => (matchBy === 'word+code' ? `${r.word}\t${r.code}` : r.word);
  const secSet = new Set(secondary.map(keyOf));

  if (config.mode === 'subtract') {
    return primary.filter((r) => !secSet.has(keyOf(r)));
  }
  return primary.filter((r) => secSet.has(keyOf(r)));
}

/** 去重 */
export function applyDedupe(rows: EntryRow[], config: DedupeStepConfig): EntryRow[] {
  const keyOf = (r: EntryRow): string => {
    if (config.by === 'word') return r.word;
    if (config.by === 'word+col' && config.colName) {
      return `${r.word}\t${(r.cols?.[config.colName] ?? []).join('|')}`;
    }
    return `${r.word}\t${r.code}`;
  };

  const map = new Map<string, EntryRow>();
  const order: string[] = [];

  for (const row of rows) {
    const key = keyOf(row);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, row);
      order.push(key);
      continue;
    }

    if (config.keep === 'last') {
      map.set(key, row);
    } else if (config.keep === 'maxFreq') {
      if ((row.frequency ?? 0) > (existing.frequency ?? 0)) {
        map.set(key, row);
      }
    } else if (config.keep === 'sumFreq') {
      map.set(key, {
        ...existing,
        frequency: (existing.frequency ?? 0) + (row.frequency ?? 0),
      });
    }
  }

  return order.map((k) => map.get(k)!);
}

/** 查表填列（无限张辅助码表 / 单字表 / 词典，写入任意命名列） */
export function applyLookup(
  rows: EntryRow[],
  config: LookupStepConfig,
  resolveTable: (ref: string) => EntryRow[] | undefined,
): EntryRow[] {
  if (config.items.length === 0) return rows;

  let current = rows;

  for (const item of config.items) {
    const targetCol = item.targetCol.trim();
    if (!targetCol || !item.tableRef) continue;
    const dictRows = resolveTable(item.tableRef);
    if (!dictRows) continue;

    const sourceCol = item.sourceCol || 'code';
    const joinSep = item.joinSeparator ?? ' ';
    const maxExpand = Math.max(1, item.maxExpand ?? 64);

    // 建立索引（per-char 索引单字，whole-word 索引整词）
    const index = new Map<string, string[]>();
    for (const dr of dictRows) {
      if (item.mode === 'per-char' && toRunes(dr.word).length !== 1) continue;
      const vals = sourceCol === 'code' ? (dr.code ? [dr.code] : []) : (dr.cols?.[sourceCol] ?? []);
      if (vals.length === 0) continue;
      let list = index.get(dr.word);
      if (!list) {
        list = [];
        index.set(dr.word, list);
      }
      for (const v of vals) {
        const cleaned = v.trim();
        if (cleaned && !list.includes(cleaned)) list.push(cleaned);
      }
    }

    current = current.map((row) => {
      const existingVals = row.cols?.[targetCol];
      if (item.missingPolicy === 'fillEmptyOnly' && existingVals && existingVals.length > 0) {
        return row;
      }

      if (item.mode === 'whole-word') {
        const hit = index.get(row.word);
        if (!hit || hit.length === 0) {
          if (item.missingPolicy === 'keepChar') {
            return {
              ...row,
              cols: { ...(row.cols ?? {}), [targetCol]: [row.word] },
            };
          }
          if (item.missingPolicy === 'mark') {
            return { ...row, missing: true };
          }
          return row;
        }
        return {
          ...row,
          cols: { ...(row.cols ?? {}), [targetCol]: hit.slice(0, maxExpand) },
        };
      }

      // per-char 模式：逐字查表并笛卡尔积拼成空格分隔的每字编码序列
      const chars = toRunes(row.word);
      let anyMissing = false;
      const perCharChoices: string[][] = [];

      for (const ch of chars) {
        const hit = index.get(ch);
        if (hit && hit.length > 0) {
          perCharChoices.push(hit);
        } else {
          anyMissing = true;
          if (item.missingPolicy === 'keepChar') {
            perCharChoices.push([ch]);
          } else {
            perCharChoices.push(['']);
          }
        }
      }

      if (anyMissing && item.missingPolicy === 'empty') {
        return {
          ...row,
          cols: { ...(row.cols ?? {}), [targetCol]: [] },
        };
      }

      let combos: string[][] = [[]];
      for (const choices of perCharChoices) {
        const next: string[][] = [];
        for (const prefix of combos) {
          for (const c of choices) {
            next.push([...prefix, c]);
            if (next.length >= maxExpand) break;
          }
          if (next.length >= maxExpand) break;
        }
        combos = next;
      }

      const values = Array.from(
        new Set(combos.map((arr) => arr.join(joinSep).trim()).filter(Boolean)),
      );

      return {
        ...row,
        cols: { ...(row.cols ?? {}), [targetCol]: values },
        missing: (anyMissing && item.missingPolicy === 'mark') || row.missing || undefined,
      };
    });
  }

  return current;
}

/** 拼音注音填列（支持优先使用工作区自定义多音字/词表 + 回退注音引擎） */
export async function applyPinyin(
  rows: EntryRow[],
  config: PinyinStepConfig,
  resolveTable: (ref: string) => EntryRow[] | undefined,
  annotator: (word: string, withTone: boolean) => Promise<string[]>,
): Promise<EntryRow[]> {
  const targetCol = config.targetCol.trim() || 'py';
  const sep = config.separator ?? ' ';
  const withTone = config.withTone ?? false;

  // 若配置了优先自定义拼音表，建立整词与单字索引
  let priorityWordMap: Map<string, string[]> | null = null;
  let priorityCharMap: Map<string, string[]> | null = null;

  if (config.priorityTableRef) {
    const pRows = resolveTable(config.priorityTableRef);
    if (pRows) {
      priorityWordMap = new Map();
      priorityCharMap = new Map();
      for (const pr of pRows) {
        const vals = pr.cols?.[targetCol]?.length ? pr.cols[targetCol]! : pr.code ? [pr.code] : [];
        if (vals.length === 0) continue;
        const target = toRunes(pr.word).length === 1 ? priorityCharMap : priorityWordMap;
        let list = target.get(pr.word);
        if (!list) {
          list = [];
          target.set(pr.word, list);
        }
        for (const v of vals) {
          if (v && !list.includes(v)) list.push(v);
        }
      }
    }
  }

  const out: EntryRow[] = new Array(rows.length);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const existing = row.cols?.[targetCol];
    if (config.scope === 'emptyOnly' && existing && existing.length > 0) {
      out[i] = row;
      continue;
    }

    // 1. 优先整词匹配自定义表
    const wordHit = priorityWordMap?.get(row.word);
    if (wordHit && wordHit.length > 0) {
      out[i] = {
        ...row,
        cols: { ...(row.cols ?? {}), [targetCol]: wordHit },
      };
      continue;
    }

    // 2. 单字优先匹配自定义单字表（保留多音字全展开）
    const chars = toRunes(row.word);
    if (chars.length === 1 && priorityCharMap?.has(chars[0]!)) {
      out[i] = {
        ...row,
        cols: { ...(row.cols ?? {}), [targetCol]: priorityCharMap.get(chars[0]!)! },
      };
      continue;
    }

    // 3. 回退自动注音引擎
    const syllables = await annotator(row.word, withTone);
    const joined = syllables.join(sep).trim();
    out[i] = {
      ...row,
      cols: { ...(row.cols ?? {}), [targetCol]: joined ? [joined] : [] },
      missing: joined ? row.missing : true,
    };
  }

  return out;
}

/** 列映射变换（用任意 MapTable 把某列映射为新列或覆盖列，支持多对多笛卡尔积展开） */
export function applyMapCol(
  rows: EntryRow[],
  config: MapColStepConfig,
  mapTable: MapTable | undefined,
): EntryRow[] {
  if (!mapTable || !config.sourceCol || !config.targetCol) return rows;
  const compiled = compileMapTable(mapTable);
  const inputSep = config.inputSep ?? ' ';
  const outputSep = config.outputSep ?? ' ';
  const maxExpand = Math.max(1, config.maxExpand ?? 64);

  const out: EntryRow[] = [];

  for (const row of rows) {
    const srcVals =
      config.sourceCol === 'code'
        ? row.code
          ? [row.code]
          : []
        : (row.cols?.[config.sourceCol] ?? []);

    if (srcVals.length === 0) {
      out.push(row);
      continue;
    }

    let anyUnmapped = false;
    const mappedSet = new Set<string>();

    for (const rawVal of srcVals) {
      if (config.granularity === 'whole') {
        const res = compiled.mapToken(rawVal);
        if (res.length > 0) {
          for (const r of res) mappedSet.add(r);
        } else {
          anyUnmapped = true;
          if (config.unmappedPolicy === 'keep') mappedSet.add(rawVal);
        }
      } else {
        const tokens = inputSep ? rawVal.split(inputSep).filter(Boolean) : toRunes(rawVal);
        if (tokens.length === 0) continue;

        let combos: string[][] = [[]];
        let failed = false;

        for (const tok of tokens) {
          let choices = compiled.mapToken(tok);
          if (choices.length === 0) {
            anyUnmapped = true;
            if (config.unmappedPolicy === 'keep') {
              choices = [tok];
            } else if (config.unmappedPolicy === 'empty') {
              failed = true;
              break;
            } else {
              choices = [tok];
            }
          }

          const next: string[][] = [];
          for (const prefix of combos) {
            for (const c of choices) {
              next.push([...prefix, c]);
              if (next.length >= maxExpand) break;
            }
            if (next.length >= maxExpand) break;
          }
          combos = next;
        }

        if (!failed) {
          for (const combo of combos) {
            mappedSet.add(combo.join(outputSep));
            if (mappedSet.size >= maxExpand) break;
          }
        }
      }
      if (mappedSet.size >= maxExpand) break;
    }

    const mappedList = Array.from(mappedSet);

    if (config.targetCol === 'code') {
      if (mappedList.length === 0) {
        out.push({
          ...row,
          code: config.unmappedPolicy === 'empty' ? '' : row.code,
          missing: (anyUnmapped && config.unmappedPolicy === 'mark') || row.missing || undefined,
        });
      } else {
        for (const code of mappedList) {
          out.push({
            ...row,
            code,
            fullCode: code,
            missing: (anyUnmapped && config.unmappedPolicy === 'mark') || row.missing || undefined,
          });
        }
      }
    } else {
      out.push({
        ...row,
        cols: { ...(row.cols ?? {}), [config.targetCol]: mappedList },
        missing: (anyUnmapped && config.unmappedPolicy === 'mark') || row.missing || undefined,
      });
    }
  }

  return out;
}

/** 文本与字段变换（分隔符/前后缀/大小写/正则/OpenCC/列复制重命名删除/候位 rank 生成） */
export async function applyTransform(
  rows: EntryRow[],
  config: TransformStepConfig,
  getOpenCC?: (mode: 's2t' | 't2s' | 's2tw' | 'tw2s' | 's2hk') => Promise<(s: string) => string>,
): Promise<EntryRow[]> {
  let openccFn: ((s: string) => string) | null = null;
  if (config.openccMode && getOpenCC) {
    openccFn = await getOpenCC(config.openccMode);
  }

  let regex: RegExp | null = null;
  if (config.regexPattern) {
    try {
      regex = new RegExp(config.regexPattern, 'g');
    } catch {
      regex = null;
    }
  }

  const transformString = (input: string): string => {
    let s = input;
    if (config.trim) s = s.trim();
    if (config.stripSeparator) {
      s = s.split(config.stripSeparator).join('');
    }
    if (config.replaceSepFrom) {
      s = s.split(config.replaceSepFrom).join(config.replaceSepTo ?? '');
    }
    if (regex) {
      regex.lastIndex = 0;
      s = s.replace(regex, config.regexReplace ?? '');
    }
    if (openccFn) {
      s = openccFn(s);
    }
    if (config.caseMode === 'lower') s = s.toLowerCase();
    else if (config.caseMode === 'upper') s = s.toUpperCase();
    if (config.prefix) s = config.prefix + s;
    if (config.suffix) s = s + config.suffix;
    return s;
  };

  const rankCounter = config.rankMode === 'autoByCode' ? new Map<string, number>() : null;

  return rows.map((row) => {
    let next: EntryRow = row;

    // 1. 字符串变换
    const hasStrOp = Boolean(
      config.trim ||
        config.stripSeparator ||
        config.replaceSepFrom ||
        regex ||
        openccFn ||
        (config.caseMode && config.caseMode !== 'none') ||
        config.prefix ||
        config.suffix,
    );

    if (hasStrOp) {
      if (config.target === 'code') {
        const nextCode = transformString(next.code);
        next = { ...next, code: nextCode };
      } else if (config.target === 'word') {
        next = { ...next, word: transformString(next.word) };
      } else if (config.target === 'col' && config.colName) {
        const vals = next.cols?.[config.colName];
        if (vals) {
          next = {
            ...next,
            cols: {
              ...(next.cols ?? {}),
              [config.colName]: vals.map(transformString),
            },
          };
        }
      }
    }

    // 2. 列复制 / 重命名 / 删除
    if (config.colAction && config.colAction !== 'none') {
      const srcVals =
        config.target === 'code'
          ? next.code
            ? [next.code]
            : []
          : config.target === 'word'
            ? [next.word]
            : config.colName
              ? (next.cols?.[config.colName] ?? [])
              : [];

      if (config.colAction === 'copyTo' && config.colActionTarget) {
        if (config.colActionTarget === 'code') {
          next = { ...next, code: srcVals[0] ?? '' };
        } else {
          next = {
            ...next,
            cols: { ...(next.cols ?? {}), [config.colActionTarget]: [...srcVals] },
          };
        }
      } else if (
        config.colAction === 'renameTo' &&
        config.target === 'col' &&
        config.colName &&
        config.colActionTarget
      ) {
        const nextCols = { ...(next.cols ?? {}) };
        delete nextCols[config.colName];
        if (config.colActionTarget === 'code') {
          next = { ...next, code: srcVals[0] ?? '', cols: nextCols };
        } else {
          nextCols[config.colActionTarget] = [...srcVals];
          next = { ...next, cols: nextCols };
        }
      } else if (config.colAction === 'deleteCol' && config.target === 'col' && config.colName) {
        if (next.cols && config.colName in next.cols) {
          const nextCols = { ...next.cols };
          delete nextCols[config.colName];
          next = { ...next, cols: nextCols };
        }
      }
    }

    // 3. 候位 rank 操作
    if (config.rankMode === 'autoByCode' && rankCounter) {
      const k = next.code;
      const n = (rankCounter.get(k) ?? 0) + 1;
      rankCounter.set(k, n);
      next = { ...next, rank: n };
    } else if (config.rankMode === 'fixed') {
      next = { ...next, rank: Math.max(1, Math.floor(config.rankFixedValue ?? 1)) };
    } else if (config.rankMode === 'clear') {
      if (next.rank !== undefined) {
        const { rank: _removed, ...rest } = next;
        next = rest;
      }
    }

    return next;
  });
}

/** 词频注入（从任意表按整词或单字聚合写入 frequency） */
export function applyFreq(
  rows: EntryRow[],
  config: FreqStepConfig,
  resolveTable: (ref: string) => EntryRow[] | undefined,
): EntryRow[] {
  const freqRows = resolveTable(config.tableRef);
  if (!freqRows) return rows;

  const map = new Map<string, number>();
  for (const fr of freqRows) {
    if (fr.frequency === undefined) continue;
    const prev = map.get(fr.word);
    if (prev === undefined || fr.frequency > prev) {
      map.set(fr.word, fr.frequency);
    }
  }

  return rows.map((row) => {
    if (config.scope === 'emptyOnly' && row.frequency !== undefined) return row;

    let value: number | undefined;
    if (config.mode === 'word') {
      value = map.get(row.word);
    } else {
      const chars = toRunes(row.word);
      const vals = chars.map((c) => map.get(c)).filter((v): v is number => v !== undefined);
      if (vals.length > 0) {
        if (config.mode === 'char-sum') {
          value = vals.reduce((a, b) => a + b, 0);
        } else if (config.mode === 'char-avg') {
          value = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
        } else if (config.mode === 'char-min') {
          value = Math.min(...vals);
        } else {
          value = Math.max(...vals);
        }
      }
    }

    if (value === undefined && config.fallbackFreq !== undefined) {
      value = config.fallbackFreq;
    }
    return value !== undefined ? { ...row, frequency: value } : row;
  });
}

/** 条件筛选（支持 AND/OR 任意组合、表白名单/黑名单、任意列正则） */
export function applyFilter(
  rows: EntryRow[],
  config: FilterStepConfig,
  resolveTable: (ref: string) => EntryRow[] | undefined,
): EntryRow[] {
  if (config.predicates.length === 0) return rows;

  // 预编译重复编码集合、正则、字集表
  let dupCodeSet: Set<string> | null = null;
  if (config.predicates.some((p) => p.kind === 'status' && p.status === 'duplicateCode')) {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (r.code) counts.set(r.code, (counts.get(r.code) ?? 0) + 1);
    }
    dupCodeSet = new Set<string>();
    for (const [c, n] of counts) {
      if (n > 1) dupCodeSet.add(c);
    }
  }

  const regexCache = new Map<string, RegExp | null>();
  const charsetCache = new Map<string, Set<string>>();

  for (const p of config.predicates) {
    if (p.kind === 'regex' && p.pattern) {
      try {
        regexCache.set(p.id, new RegExp(p.pattern));
      } catch {
        regexCache.set(p.id, null);
      }
    } else if (p.kind === 'charsetTable' && p.tableRef) {
      const tRows = resolveTable(p.tableRef) ?? [];
      const set = new Set<string>();
      for (const tr of tRows) {
        for (const ch of toRunes(tr.word)) {
          set.add(ch);
        }
      }
      charsetCache.set(p.id, set);
    }
  }

  const evalPred = (p: FilterPredicate, row: EntryRow): boolean => {
    let matched = true;
    switch (p.kind) {
      case 'wordLen': {
        const len = toRunes(row.word).length;
        if (p.min !== undefined && len < p.min) matched = false;
        if (p.max !== undefined && len > p.max) matched = false;
        break;
      }
      case 'codeLen': {
        const len = toRunes(row.code).length;
        if (p.min !== undefined && len < p.min) matched = false;
        if (p.max !== undefined && len > p.max) matched = false;
        break;
      }
      case 'freq': {
        const f = row.frequency ?? 0;
        if (p.min !== undefined && f < p.min) matched = false;
        if (p.max !== undefined && f > p.max) matched = false;
        break;
      }
      case 'regex': {
        const re = regexCache.get(p.id);
        if (!re) {
          matched = true;
        } else if (p.field === 'code') {
          matched = re.test(row.code);
        } else if (p.field === 'col' && p.colName) {
          const vals = row.cols?.[p.colName] ?? [];
          matched = vals.some((v) => re.test(v));
        } else {
          matched = re.test(row.word);
        }
        break;
      }
      case 'charsetTable': {
        const set = charsetCache.get(p.id);
        if (!set || set.size === 0) {
          matched = true;
        } else {
          matched = toRunes(row.word).every((ch) => set.has(ch));
        }
        break;
      }
      case 'status': {
        if (p.status === 'emptyCode') matched = !row.code;
        else if (p.status === 'missing') matched = Boolean(row.missing);
        else if (p.status === 'locked') matched = Boolean(row.locked);
        else if (p.status === 'duplicateCode') {
          matched = Boolean(row.code && dupCodeSet?.has(row.code));
        }
        break;
      }
    }
    return p.negate ? !matched : matched;
  };

  return rows.filter((row) =>
    config.logic === 'and'
      ? config.predicates.every((p) => evalPred(p, row))
      : config.predicates.some((p) => evalPred(p, row)),
  );
}

/** 多级排序 */
export function applySort(rows: EntryRow[], config: SortStepConfig): EntryRow[] {
  if (config.keys.length === 0) return rows;

  const copy = [...rows];
  copy.sort((a, b) => {
    for (const key of config.keys) {
      const dir = key.direction === 'desc' ? -1 : 1;
      let cmp = 0;

      switch (key.field) {
        case 'code':
          cmp = a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
          break;
        case 'word':
          cmp = a.word < b.word ? -1 : a.word > b.word ? 1 : 0;
          break;
        case 'frequency':
          cmp = (a.frequency ?? 0) - (b.frequency ?? 0);
          break;
        case 'rank':
          cmp = (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER);
          break;
        case 'wordLen':
          cmp = toRunes(a.word).length - toRunes(b.word).length;
          break;
        case 'codeLen':
          cmp = toRunes(a.code).length - toRunes(b.code).length;
          break;
        case 'col': {
          const av = key.colName ? (a.cols?.[key.colName]?.[0] ?? '') : '';
          const bv = key.colName ? (b.cols?.[key.colName]?.[0] ?? '') : '';
          cmp = av < bv ? -1 : av > bv ? 1 : 0;
          break;
        }
      }

      if (cmp !== 0) return cmp * dir;
    }
    return 0;
  });

  return copy;
}

/** 非破坏性手工覆写补丁 */
export function applyPatch(rows: EntryRow[], config: PatchStepConfig): EntryRow[] {
  const patches = config.patches;
  if (!patches || Object.keys(patches).length === 0) return rows;

  const out: EntryRow[] = [];
  for (const row of rows) {
    const p = patches[row.word];
    if (!p) {
      out.push(row);
      continue;
    }
    if (p.deleted) continue;

    out.push({
      ...row,
      code: p.code !== undefined ? p.code : row.code,
      frequency: p.frequency !== undefined ? p.frequency : row.frequency,
      rank: p.rank !== undefined ? p.rank : row.rank,
      locked: p.locked !== undefined ? p.locked : row.locked,
      cols: p.cols ? { ...(row.cols ?? {}), ...p.cols } : row.cols,
      overridden: true,
    });
  }
  return out;
}

/** 码表质检统计分析 */
export function analyzeRows(rows: EntryRow[]): AnalysisReport {
  const wordSet = new Set<string>();
  const codeGroups = new Map<string, string[]>();
  const codeLenMap = new Map<number, number>();
  const wordLenMap = new Map<number, number>();

  let emptyCodeCount = 0;
  let missingCount = 0;
  let lockedCount = 0;

  for (const r of rows) {
    wordSet.add(r.word);
    if (r.missing) missingCount++;
    if (r.locked) lockedCount++;

    const wLen = toRunes(r.word).length;
    wordLenMap.set(wLen, (wordLenMap.get(wLen) ?? 0) + 1);

    if (!r.code) {
      emptyCodeCount++;
      continue;
    }
    const cLen = toRunes(r.code).length;
    codeLenMap.set(cLen, (codeLenMap.get(cLen) ?? 0) + 1);

    let list = codeGroups.get(r.code);
    if (!list) {
      list = [];
      codeGroups.set(r.code, list);
    }
    list.push(r.word);
  }

  let duplicateCodeGroups = 0;
  let duplicateEntries = 0;
  const conflicts: Array<{ code: string; words: string[] }> = [];

  for (const [code, words] of codeGroups) {
    if (words.length > 1) {
      duplicateCodeGroups++;
      duplicateEntries += words.length;
      conflicts.push({ code, words });
    }
  }

  conflicts.sort((a, b) => b.words.length - a.words.length || (a.code < b.code ? -1 : 1));

  const nonEmpty = rows.length - emptyCodeCount;
  const duplicateRate = nonEmpty > 0 ? (duplicateEntries - duplicateCodeGroups) / nonEmpty : 0;

  return {
    totalEntries: rows.length,
    uniqueWords: wordSet.size,
    uniqueCodes: codeGroups.size,
    emptyCodeCount,
    missingCount,
    lockedCount,
    duplicateCodeGroups,
    duplicateEntries,
    duplicateRate,
    codeLengthDist: Array.from(codeLenMap.entries())
      .map(([length, count]) => ({ length, count }))
      .sort((a, b) => a.length - b.length),
    wordLengthDist: Array.from(wordLenMap.entries())
      .map(([length, count]) => ({ length, count }))
      .sort((a, b) => a.length - b.length),
    topConflicts: conflicts.slice(0, 200),
  };
}

/** 计算前后两步的词条差异（added / removed / changed） */
export function computeStepDiff(
  before: EntryRow[],
  after: EntryRow[],
  limit = 5000,
): StepDiffEntry[] {
  const beforeMap = new Map<string, EntryRow[]>();
  for (const r of before) {
    const list = beforeMap.get(r.word);
    if (list) list.push(r);
    else beforeMap.set(r.word, [r]);
  }

  const afterMap = new Map<string, EntryRow[]>();
  for (const r of after) {
    const list = afterMap.get(r.word);
    if (list) list.push(r);
    else afterMap.set(r.word, [r]);
  }

  const diffs: StepDiffEntry[] = [];

  for (const [word, afterRows] of afterMap) {
    if (diffs.length >= limit) break;
    const beforeRows = beforeMap.get(word);
    if (!beforeRows) {
      for (const ar of afterRows) {
        diffs.push({
          kind: 'added',
          word,
          afterCode: ar.code,
          afterRank: ar.rank,
          afterCols: ar.cols,
        });
        if (diffs.length >= limit) break;
      }
      continue;
    }

    const beforeSig = beforeRows
      .map((r) => `${r.code}#${r.rank ?? ''}#${JSON.stringify(r.cols ?? {})}`)
      .join('||');
    const afterSig = afterRows
      .map((r) => `${r.code}#${r.rank ?? ''}#${JSON.stringify(r.cols ?? {})}`)
      .join('||');

    if (beforeSig !== afterSig) {
      diffs.push({
        kind: 'changed',
        word,
        beforeCode: beforeRows.map((r) => r.code).join(' / '),
        afterCode: afterRows.map((r) => r.code).join(' / '),
        beforeRank: beforeRows[0]?.rank,
        afterRank: afterRows[0]?.rank,
        beforeCols: beforeRows[0]?.cols,
        afterCols: afterRows[0]?.cols,
      });
    }
  }

  for (const [word, beforeRows] of beforeMap) {
    if (diffs.length >= limit) break;
    if (!afterMap.has(word)) {
      for (const br of beforeRows) {
        diffs.push({
          kind: 'removed',
          word,
          beforeCode: br.code,
          beforeRank: br.rank,
          beforeCols: br.cols,
        });
        if (diffs.length >= limit) break;
      }
    }
  }

  return diffs;
}
