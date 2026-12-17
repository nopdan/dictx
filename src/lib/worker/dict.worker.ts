import {
  type ConvertStageDrops,
  type ConvertStats,
  computeConvertCounts,
  computeQualityMetrics,
  createEntry,
  createSampleEntries,
  type EntryRow,
  type EntrySection,
  runConvertPipeline,
  runExportPreflight,
  type SourceRole,
  toDiagnosticSummary,
  toRunes,
} from '../core/index.ts';
import {
  computeSectionStats,
  type DictDocMeta,
  decodeTextAuto,
  detectBestFormat,
  exportFormatDocument,
  type FormatCodeKind,
  getFormat,
  getFormatSpec,
  importFormatDocument,
  ORDER_MECHANISM_LABELS,
} from '../formats/index.ts';
import { getLibraryMapTable, loadLibraryTableRows } from '../library/catalog.ts';
import { getOpenCCConverter } from '../opencc.ts';
import { getPinyinAnnotator } from '../pinyin.ts';
import type {
  ConvertRunResult,
  CustomCharsetMeta,
  CustomCharTableMeta,
  ExportPreviewResult,
  ResultFilterMode,
  SourceFileMeta,
  TableQueryResult,
  WorkerMessage,
  WorkerRequest,
  WorkerResponse,
} from './protocol.ts';

interface StoredSource {
  meta: SourceFileMeta;
  rows: EntryRow[];
  docMeta?: DictDocMeta;
  rawBytes?: Uint8Array;
}

interface KeyedRow {
  key: string;
  row: EntryRow;
}

interface ManualPatch {
  action: 'update' | 'delete';
  row?: EntryRow;
}

interface UndoEntry {
  label: string;
  kind: 'update' | 'delete' | 'add';
  key: string;
  prevPatch?: ManualPatch;
  rowIndex: number;
  prevRow?: EntryRow;
  wasAdded?: boolean;
}

const sources: StoredSource[] = [];
const manualPatches = new Map<string, ManualPatch>();
const addedRows: KeyedRow[] = [];
const undoStack: UndoEntry[] = [];
let addedSeq = 1;

let customCharTable: { meta: CustomCharTableMeta; rows: EntryRow[] } | null = null;
let customCharset: { meta: CustomCharsetMeta; rows: EntryRow[] } | null = null;
let resultItems: KeyedRow[] = [];
let lastStageDrops: ConvertStageDrops | undefined;
let dataRevision = 0;
let lastDiagnosticRowMap = new Map<string, number[]>();
let filteredCache: {
  rev: number;
  search: string;
  filterMode: ResultFilterMode;
  indices: number[];
} | null = null;

function defaultEnabledSections(
  sectionStats: Partial<Record<EntrySection, number>>,
): EntrySection[] {
  const keys = Object.keys(sectionStats) as EntrySection[];
  const enabled = keys.filter((sec) => sec !== 'blacklist' && sec !== 'deleted');
  return enabled.length > 0 ? enabled : ['main'];
}

function getPrimaryDocMeta(): DictDocMeta {
  const firstMerge = sources.find((s) => s.meta.role === 'merge' && s.docMeta);
  return firstMerge?.docMeta ?? {};
}

function invalidateCache() {
  dataRevision++;
  filteredCache = null;
}

function getManualEditCount(): number {
  let activeAdded = 0;
  for (const item of addedRows) {
    if (manualPatches.get(item.key)?.action !== 'delete') activeAdded++;
  }
  let patchCount = 0;
  for (const [key] of manualPatches) {
    if (!key.startsWith('add_')) patchCount++;
  }
  return patchCount + activeAdded;
}

function buildKeyedResults(pipelineRows: EntryRow[]): KeyedRow[] {
  const out: KeyedRow[] = [];

  // 手工新增行置顶保留
  for (const added of addedRows) {
    const patch = manualPatches.get(added.key);
    if (patch?.action === 'delete') continue;
    if (patch?.action === 'update' && patch.row) {
      out.push({ key: added.key, row: { ...patch.row, overridden: true } });
    } else {
      out.push({ key: added.key, row: { ...added.row, overridden: true } });
    }
  }

  // 按「词条 + 同词出现次序」构造稳定键，避免二次编辑或修改分隔符后补丁错配/丢失
  const wordSeen = new Map<string, number>();
  for (const row of pipelineRows) {
    const occ = wordSeen.get(row.word) ?? 0;
    wordSeen.set(row.word, occ + 1);
    const key = `${row.word}\0${occ}`;
    const patch = manualPatches.get(key);
    if (!patch) {
      out.push({ key, row });
    } else if (patch.action === 'update' && patch.row) {
      out.push({ key, row: { ...patch.row, overridden: true } });
    }
  }

  return out;
}

function countCodedRows(rows: EntryRow[]): number {
  let n = 0;
  for (const r of rows) {
    if (r.code.trim()) n++;
  }
  return n;
}

/** 根据实际词条编码内容抽样推断编码形态，避免纯文本通用容器误判拼音/形码 */
function detectEntriesCodeKind(rows: EntryRow[]): FormatCodeKind | undefined {
  if (rows.length === 0) return undefined;
  const sampleLimit = Math.min(rows.length, 500);
  let coded = 0;
  let syllablePinyin = 0;
  let compactPinyin = 0;
  let shape = 0;

  for (let i = 0; i < sampleLimit; i++) {
    const r = rows[i]!;
    const code = r.code.trim();
    if (!code) continue;
    coded++;
    if (r.codeKind === 'compact_pinyin') {
      compactPinyin++;
    } else if (
      r.codeKind === 'pinyin' ||
      (r.pinyin && r.pinyin.length > 0) ||
      (/[\s']/.test(code) && /^[a-zü'\s]+$/i.test(code))
    ) {
      syllablePinyin++;
    } else if (r.codeKind === 'shape') {
      shape++;
    }
  }

  if (coded / sampleLimit < 0.15) return 'none';
  if (syllablePinyin / coded >= 0.6) return 'syllable_pinyin';
  if (compactPinyin / coded >= 0.6) return 'compact_pinyin';
  if (shape / coded >= 0.6) return 'shape_code';
  return undefined;
}

function countCodedSingleChars(rows: EntryRow[]): number {
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.code.trim() && toRunes(r.word).length === 1) {
      seen.add(r.word);
    }
  }
  return seen.size;
}

function getFilteredIndices(search: string, filterMode: ResultFilterMode): number[] {
  if (
    filteredCache &&
    filteredCache.rev === dataRevision &&
    filteredCache.search === search &&
    filteredCache.filterMode === filterMode
  ) {
    return filteredCache.indices;
  }

  const q = search.trim().toLowerCase();
  let dupCodes: Set<string> | null = null;

  if (filterMode === 'duplicate') {
    const counts = new Map<string, number>();
    for (const item of resultItems) {
      const c = item.row.code.trim();
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    dupCodes = new Set<string>();
    for (const [c, n] of counts) {
      if (n > 1) dupCodes.add(c);
    }
  }

  if (filterMode.startsWith('diagnostic:')) {
    const diagId = filterMode.slice('diagnostic:'.length);
    const diagIndices = lastDiagnosticRowMap.get(diagId) ?? [];
    const indices: number[] = [];
    for (const idx of diagIndices) {
      const item = resultItems[idx];
      if (!item) continue;
      const r = item.row;
      if (q && !r.word.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q)) {
        continue;
      }
      indices.push(idx);
    }
    filteredCache = { rev: dataRevision, search, filterMode, indices };
    return indices;
  }

  const indices: number[] = [];
  for (let i = 0; i < resultItems.length; i++) {
    const r = resultItems[i]!.row;
    const code = r.code.trim();
    if (filterMode === 'empty' && code) continue;
    if (filterMode === 'duplicate' && (!code || !dupCodes?.has(code))) continue;
    if (filterMode === 'missing' && !r.missing) continue;
    if (q && !r.word.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q)) {
      continue;
    }
    indices.push(i);
  }

  filteredCache = { rev: dataRevision, search, filterMode, indices };
  return indices;
}

function querySlice(
  search: string,
  filterMode: ResultFilterMode,
  offset: number,
  limit: number,
): TableQueryResult {
  const indices = getFilteredIndices(search, filterMode);
  const slice = indices.slice(offset, offset + limit);
  return {
    rows: slice.map((idx) => ({ index: idx, row: resultItems[idx]!.row })),
    total: indices.length,
  };
}

function computeSimpleStats(durationMs = 0): ConvertStats {
  const rawRows = resultItems.map((it) => it.row);
  const { emptyCodeCount, duplicateCount, missingCount } = computeConvertCounts(rawRows);
  const inputCount = sources
    .filter((s) => s.meta.role === 'merge')
    .reduce((acc, s) => acc + s.rows.length, 0);
  return {
    sourceCount: sources.length,
    inputCount,
    outputCount: rawRows.length,
    emptyCodeCount,
    duplicateCount,
    missingCount,
    durationMs,
    stageDrops: lastStageDrops,
  };
}

function buildRunResult(durationMs = 0): ConvertRunResult {
  const topUndo = undoStack[undoStack.length - 1];
  const rawRows = resultItems.map((it) => it.row);
  return {
    stats: computeSimpleStats(durationMs),
    quality: computeQualityMetrics(rawRows),
    manualEditCount: getManualEditCount(),
    canUndo: undoStack.length > 0,
    undoLabel: topUndo?.label,
  };
}

function resolveAutoFormat(bytes: Uint8Array, filename: string): string {
  const best = detectBestFormat(bytes.subarray(0, 8192), filename);
  return best?.formatId ?? 'duoduo_txt';
}

async function handleRequest(
  req: WorkerRequest,
): Promise<{ data: unknown; transfer?: Transferable[] }> {
  switch (req.type) {
    case 'addSourceFile': {
      const bytes = new Uint8Array(req.buffer);
      const formatId =
        !req.formatId || req.formatId === 'auto'
          ? resolveAutoFormat(bytes, req.filename)
          : req.formatId;
      const plugin = getFormat(formatId);
      if (!plugin || (!plugin.import && !plugin.importDocument)) {
        throw new Error(`格式 "${formatId}" 不支持导入`);
      }
      const doc = await importFormatDocument(plugin, bytes, req.customTextOptions);
      const enabledSections = defaultEnabledSections(doc.sectionStats);
      const meta: SourceFileMeta = {
        id: req.id,
        name: req.filename,
        formatId,
        formatName: plugin.meta.name,
        isBinary: plugin.meta.isBinary,
        rowCount: doc.entries.length,
        codedCount: countCodedRows(doc.entries),
        detectedCodeKind: detectEntriesCodeKind(doc.entries),
        role: 'merge',
        canReparse: true,
        docMeta: doc.docMeta,
        sectionStats: doc.sectionStats,
        enabledSections,
        blacklistAsSubtract: false,
        notices: doc.notices,
      };
      sources.push({ meta, rows: doc.entries, docMeta: doc.docMeta, rawBytes: bytes });
      return { data: meta };
    }

    case 'addSourceText': {
      const bytes = new TextEncoder().encode(req.text);
      const formatId =
        !req.formatId || req.formatId === 'auto'
          ? resolveAutoFormat(bytes, req.name)
          : req.formatId;
      const plugin = getFormat(formatId);
      if (!plugin || (!plugin.import && !plugin.importDocument)) {
        throw new Error(`格式 "${formatId}" 不支持导入`);
      }
      const doc = await importFormatDocument(plugin, bytes, req.customTextOptions);
      const enabledSections = defaultEnabledSections(doc.sectionStats);
      const meta: SourceFileMeta = {
        id: req.id,
        name: req.name,
        formatId,
        formatName: plugin.meta.name,
        isBinary: plugin.meta.isBinary,
        rowCount: doc.entries.length,
        codedCount: countCodedRows(doc.entries),
        detectedCodeKind: detectEntriesCodeKind(doc.entries),
        role: 'merge',
        canReparse: true,
        docMeta: doc.docMeta,
        sectionStats: doc.sectionStats,
        enabledSections,
        blacklistAsSubtract: false,
        notices: doc.notices,
      };
      sources.push({ meta, rows: doc.entries, docMeta: doc.docMeta, rawBytes: bytes });
      return { data: meta };
    }

    case 'reparseSource': {
      const item = sources.find((s) => s.meta.id === req.id);
      if (!item) throw new Error('找不到指定源文件');
      if (!item.rawBytes) throw new Error('该词源为内置示例，不支持切换格式重解析');
      const formatId =
        req.formatId === 'auto' ? resolveAutoFormat(item.rawBytes, item.meta.name) : req.formatId;
      const plugin = getFormat(formatId);
      if (!plugin || (!plugin.import && !plugin.importDocument)) {
        throw new Error(`格式 "${formatId}" 不支持导入`);
      }
      const doc = await importFormatDocument(plugin, item.rawBytes, req.customTextOptions);
      item.rows = doc.entries;
      item.docMeta = doc.docMeta;
      item.meta = {
        ...item.meta,
        formatId,
        formatName: plugin.meta.name,
        isBinary: plugin.meta.isBinary,
        rowCount: doc.entries.length,
        codedCount: countCodedRows(doc.entries),
        detectedCodeKind: detectEntriesCodeKind(doc.entries),
        docMeta: doc.docMeta,
        sectionStats: doc.sectionStats,
        enabledSections: defaultEnabledSections(doc.sectionStats),
        blacklistAsSubtract: false,
        notices: doc.notices,
      };
      return { data: item.meta };
    }

    case 'getSourceSampleText': {
      const item = sources.find((s) => s.meta.id === req.id);
      if (!item?.rawBytes) return { data: '' };
      const text = decodeTextAuto(item.rawBytes.subarray(0, 8192));
      const lines = text.split(/\r?\n/).slice(0, req.maxLines ?? 8);
      return { data: lines.join('\n') };
    }

    case 'loadSampleSource': {
      const rows = createSampleEntries();
      const meta: SourceFileMeta = {
        id: req.id,
        name: '演示词库.txt',
        formatId: 'rime_pinyin',
        formatName: '示例词库',
        isBinary: false,
        rowCount: rows.length,
        codedCount: countCodedRows(rows),
        detectedCodeKind: detectEntriesCodeKind(rows),
        role: 'merge',
        canReparse: false,
      };
      sources.push({ meta, rows });
      return { data: meta };
    }

    case 'toggleSourceRole': {
      const item = sources.find((s) => s.meta.id === req.id);
      if (!item) throw new Error('找不到指定源文件');
      const cycle: SourceRole[] = [
        'merge',
        'subtract',
        'freq_ref',
        'pinyin_ref',
        'char_table',
        'charset',
      ];
      const nextIdx = (cycle.indexOf(item.meta.role) + 1) % cycle.length;
      item.meta = {
        ...item.meta,
        role: cycle[nextIdx]!,
      };
      return { data: item.meta };
    }

    case 'setSourceRole': {
      const item = sources.find((s) => s.meta.id === req.id);
      if (!item) throw new Error('找不到指定源文件');
      item.meta = {
        ...item.meta,
        role: req.role,
      };
      return { data: item.meta };
    }

    case 'setSourceSections': {
      const item = sources.find((s) => s.meta.id === req.id);
      if (!item) throw new Error('找不到指定源文件');
      item.meta = {
        ...item.meta,
        enabledSections: req.enabledSections,
        blacklistAsSubtract:
          req.blacklistAsSubtract !== undefined
            ? req.blacklistAsSubtract
            : item.meta.blacklistAsSubtract,
      };
      return { data: item.meta };
    }

    case 'removeSource': {
      const idx = sources.findIndex((s) => s.meta.id === req.id);
      if (idx >= 0) sources.splice(idx, 1);
      return { data: true };
    }

    case 'clearSources': {
      sources.length = 0;
      manualPatches.clear();
      addedRows.length = 0;
      undoStack.length = 0;
      resultItems = [];
      invalidateCache();
      return { data: true };
    }

    case 'clearManualEdits': {
      manualPatches.clear();
      addedRows.length = 0;
      undoStack.length = 0;
      return { data: true };
    }

    case 'uploadCharTable': {
      const bytes = new Uint8Array(req.buffer);
      const formatId =
        !req.formatId || req.formatId === 'auto'
          ? resolveAutoFormat(bytes, req.filename)
          : req.formatId;
      const plugin = getFormat(formatId);
      if (!plugin?.import) throw new Error(`无法解析单字表 "${req.filename}"`);
      const rows = await plugin.import(bytes, req.customTextOptions);
      const meta: CustomCharTableMeta = {
        name: req.filename,
        formatId,
        formatName: plugin.meta.name,
        rowCount: rows.length,
        codedCharCount: countCodedSingleChars(rows),
      };
      customCharTable = { meta, rows };
      return { data: meta };
    }

    case 'uploadCustomCharset': {
      const bytes = new Uint8Array(req.buffer);
      const text = decodeTextAuto(bytes);
      const charSet = new Set<string>();
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#') || line.startsWith(';')) continue;
        // 兼容「字\t码」词库或纯字表：若含 Tab/空格优先取首列，否则整行所有非空白字符入集
        const firstCol = line.includes('\t') ? line.split('\t')[0]!.trim() : line;
        for (const ch of toRunes(firstCol)) {
          if (!/\s/.test(ch)) charSet.add(ch);
        }
      }
      const rows = Array.from(charSet, (ch) => createEntry(ch));
      const meta: CustomCharsetMeta = {
        name: req.filename,
        charCount: rows.length,
      };
      customCharset = { meta, rows };
      return { data: meta };
    }

    case 'applyOptions': {
      const pipelineSources: Array<{ role: SourceRole; rows: EntryRow[] }> = [];
      for (const s of sources) {
        const enabled = s.meta.enabledSections
          ? new Set<EntrySection>(s.meta.enabledSections)
          : null;
        const filteredRows = enabled
          ? s.rows.filter((r) => enabled.has(r.section ?? 'main'))
          : s.rows.filter((r) => r.section !== 'blacklist' && r.section !== 'deleted');
        pipelineSources.push({ role: s.meta.role, rows: filteredRows });

        // 支持把 .scel 等源里的黑名单分区直接作为排除词表生效
        if (s.meta.blacklistAsSubtract) {
          const blRows = s.rows.filter((r) => r.section === 'blacklist');
          if (blRows.length > 0) {
            pipelineSources.push({ role: 'subtract', rows: blRows });
          }
        }
      }

      const { rows, stats } = await runConvertPipeline(pipelineSources, req.options, {
        loadCharset8105: () => loadLibraryTableRows('lib_charset_8105'),
        loadCustomCharset: async () => customCharset?.rows ?? [],
        loadCharTable: async (src) => {
          if (src === 'custom') {
            const sourceCharRows = sources
              .filter((s) => s.meta.role === 'char_table')
              .flatMap((s) => s.rows);
            if (sourceCharRows.length > 0) return sourceCharRows;
            return customCharTable?.rows ?? [];
          }
          return loadLibraryTableRows(src);
        },
        getShuangpinMap: (id) => getLibraryMapTable(id),
        annotator: async (word, withTone) => {
          const fn = await getPinyinAnnotator();
          return fn(word, withTone);
        },
        getOpenCC: getOpenCCConverter,
      });
      resultItems = buildKeyedResults(rows);
      lastStageDrops = stats.stageDrops;
      invalidateCache();
      return { data: buildRunResult(stats.durationMs) };
    }

    case 'queryResultRows': {
      return {
        data: querySlice(req.search, req.filterMode, req.offset, req.limit),
      };
    }

    case 'editResultRow': {
      if (req.rowIndex >= 0 && req.rowIndex < resultItems.length) {
        const target = resultItems[req.rowIndex]!;
        const prevPatch = manualPatches.get(target.key);
        if (req.action === 'delete') {
          undoStack.push({
            label: `已删除「${target.row.word}」`,
            kind: 'delete',
            key: target.key,
            prevPatch,
            rowIndex: req.rowIndex,
            prevRow: target.row,
            wasAdded: target.key.startsWith('add_'),
          });
          manualPatches.set(target.key, { action: 'delete' });
          resultItems.splice(req.rowIndex, 1);
          invalidateCache();
        } else if (req.action === 'update' && req.row) {
          const updated: EntryRow = {
            ...req.row,
            pinyin: undefined,
            overridden: true,
          };
          undoStack.push({
            label: `已修改「${updated.word}」`,
            kind: 'update',
            key: target.key,
            prevPatch,
            rowIndex: req.rowIndex,
            prevRow: target.row,
            wasAdded: target.key.startsWith('add_'),
          });
          manualPatches.set(target.key, { action: 'update', row: updated });
          resultItems[req.rowIndex] = { key: target.key, row: updated };
          invalidateCache();
        }
        if (undoStack.length > 50) undoStack.shift();
      }
      return { data: buildRunResult() };
    }

    case 'addResultRow': {
      const key = `add_${addedSeq++}`;
      const row: EntryRow = {
        ...req.row,
        pinyin: undefined,
        overridden: true,
      };
      addedRows.unshift({ key, row });
      resultItems.unshift({ key, row });
      undoStack.push({
        label: `已新增「${row.word}」`,
        kind: 'add',
        key,
        rowIndex: 0,
        wasAdded: true,
      });
      if (undoStack.length > 50) undoStack.shift();
      invalidateCache();
      return { data: buildRunResult() };
    }

    case 'undoLastEdit': {
      const last = undoStack.pop();
      if (last) {
        if (last.kind === 'add') {
          const addedIdx = addedRows.findIndex((a) => a.key === last.key);
          if (addedIdx >= 0) addedRows.splice(addedIdx, 1);
          const resIdx = resultItems.findIndex((r) => r.key === last.key);
          if (resIdx >= 0) resultItems.splice(resIdx, 1);
          manualPatches.delete(last.key);
        } else if (last.kind === 'delete' && last.prevRow) {
          if (last.prevPatch) manualPatches.set(last.key, last.prevPatch);
          else manualPatches.delete(last.key);
          const insertAt = Math.max(0, Math.min(last.rowIndex, resultItems.length));
          resultItems.splice(insertAt, 0, { key: last.key, row: last.prevRow });
        } else if (last.kind === 'update' && last.prevRow) {
          if (last.prevPatch) manualPatches.set(last.key, last.prevPatch);
          else manualPatches.delete(last.key);
          const resIdx = resultItems.findIndex((r) => r.key === last.key);
          if (resIdx >= 0) {
            resultItems[resIdx] = { key: last.key, row: last.prevRow };
          }
        }
        invalidateCache();
      }
      return { data: buildRunResult() };
    }

    case 'previewExport': {
      const plugin = getFormat(req.formatId);
      if (!plugin || (!plugin.export && !plugin.exportDocument)) {
        const res: ExportPreviewResult = {
          formatId: req.formatId,
          formatName: plugin?.meta.name ?? req.formatId,
          isBinary: false,
          totalCount: resultItems.length,
          exportableCount: 0,
          skippedCount: resultItems.length,
          diagnostics: [],
          previewText: '',
          truncated: false,
          error: `格式 "${req.formatId}" 不支持导出`,
        };
        return { data: res };
      }

      const spec = getFormatSpec(req.formatId);
      const allRows = resultItems.map((it) => it.row);
      const preflight = runExportPreflight(allRows, req.formatId, req.options);

      // 缓存诊断行索引供右侧表格按 diagnostic:<id> 即时过滤定位；向主线程只传轻量摘要（不含大数组 rowIndices）
      lastDiagnosticRowMap = new Map(preflight.diagnostics.map((d) => [d.id, d.rowIndices]));
      const diagnosticSummaries = preflight.diagnostics.map(toDiagnosticSummary);

      const resolvedEncoding =
        !req.options?.encoding || req.options.encoding === 'formatDefault'
          ? spec.ioDefaults.encoding
          : String(req.options.encoding);
      const resolvedLineEnding =
        !req.options?.lineEnding || req.options.lineEnding === 'formatDefault'
          ? spec.ioDefaults.lineEnding
          : String(req.options.lineEnding);

      const maxRows = req.maxRows ?? 40;
      const sample = allRows.slice(0, maxRows);

      if (plugin.meta.isBinary) {
        const meta = getPrimaryDocMeta();
        const headerInfo: string[] = [
          `# 二进制格式：${plugin.meta.name} (${plugin.meta.extensions.join(', ')})`,
          `# 排序机制：${ORDER_MECHANISM_LABELS[spec.orderSpec.mechanism]}`,
          `# 预计写入：${preflight.exportableCount.toLocaleString()} 条${
            preflight.routedToPhraseCount > 0
              ? `（其中 ${preflight.routedToPhraseCount.toLocaleString()} 条自动写入短语区）`
              : ''
          }${preflight.skippedCount > 0 ? ` · 跳过 ${preflight.skippedCount.toLocaleString()} 条` : ''}`,
        ];
        if (meta.title && spec.capabilities.supportsDocMeta) {
          headerInfo.push(`# 继承词库名：${meta.title}`);
        }
        const lines = [
          ...headerInfo,
          '',
          ...sample.slice(0, 20).map((r, i) => {
            const code =
              req.formatId === 'ms_wubi_lex'
                ? r.code
                    .toLowerCase()
                    .replace(/[^a-z]/g, '')
                    .slice(0, 4)
                : spec.codeSpec.separator === ''
                  ? r.code.replaceAll(/['\s]+/g, '')
                  : r.code;
            const rankStr = spec.orderSpec.supportsRank ? `  候位=${r.rank ?? 1}` : '';
            const freqStr =
              spec.orderSpec.supportsFrequency && r.frequency !== undefined
                ? `  词频=${r.frequency}`
                : '';
            const localeStr = spec.capabilities.supportsLocale && r.locale ? `  [${r.locale}]` : '';
            return `${String(i + 1).padStart(2, ' ')}. ${r.word}  →  ${code || '（空码将跳过）'}${rankStr}${freqStr}${localeStr}`;
          }),
        ];
        const res: ExportPreviewResult = {
          formatId: req.formatId,
          formatName: plugin.meta.name,
          isBinary: true,
          totalCount: preflight.totalCount,
          exportableCount: preflight.exportableCount,
          skippedCount: preflight.skippedCount,
          routedToPhraseCount: preflight.routedToPhraseCount,
          diagnostics: diagnosticSummaries,
          resolvedEncoding,
          resolvedLineEnding,
          previewText: lines.join('\n'),
          truncated: allRows.length > 20,
        };
        return { data: res };
      }

      try {
        const sampleDoc = {
          entries: sample,
          docMeta: getPrimaryDocMeta(),
          sectionStats: computeSectionStats(sample),
          notices: [],
        };
        const bytes = await exportFormatDocument(plugin, sampleDoc, req.options);
        const text = decodeTextAuto(bytes);
        const res: ExportPreviewResult = {
          formatId: req.formatId,
          formatName: plugin.meta.name,
          isBinary: false,
          totalCount: preflight.totalCount,
          exportableCount: preflight.exportableCount,
          skippedCount: preflight.skippedCount,
          routedToPhraseCount: preflight.routedToPhraseCount,
          diagnostics: diagnosticSummaries,
          resolvedEncoding,
          resolvedLineEnding,
          previewText: text,
          truncated: allRows.length > maxRows,
        };
        return { data: res };
      } catch (err) {
        const res: ExportPreviewResult = {
          formatId: req.formatId,
          formatName: plugin.meta.name,
          isBinary: false,
          totalCount: preflight.totalCount,
          exportableCount: preflight.exportableCount,
          skippedCount: preflight.skippedCount,
          routedToPhraseCount: preflight.routedToPhraseCount,
          diagnostics: diagnosticSummaries,
          resolvedEncoding,
          resolvedLineEnding,
          previewText: '',
          truncated: false,
          error: err instanceof Error ? err.message : String(err),
        };
        return { data: res };
      }
    }

    case 'exportResult': {
      const plugin = getFormat(req.formatId);
      if (!plugin || (!plugin.export && !plugin.exportDocument)) {
        throw new Error(`格式 "${req.formatId}" 不支持导出`);
      }
      const allRows = resultItems.map((it) => it.row);
      const doc = {
        entries: allRows,
        docMeta: getPrimaryDocMeta(),
        sectionStats: computeSectionStats(allRows),
        notices: [],
      };
      const bytes = await exportFormatDocument(plugin, doc, req.options);
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      return { data: buf, transfer: [buf] };
    }
  }
}

self.onmessage = async (event: MessageEvent<WorkerMessage>) => {
  const { reqId, payload } = event.data;
  try {
    const { data, transfer } = await handleRequest(payload);
    const resp: WorkerResponse = { reqId, ok: true, data };
    if (transfer && transfer.length > 0) {
      self.postMessage(resp, { transfer });
    } else {
      self.postMessage(resp);
    }
  } catch (err) {
    const resp: WorkerResponse = {
      reqId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(resp);
  }
};
