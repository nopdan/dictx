<script lang="ts">
import { zipSync } from 'fflate';
import {
  BarChart3,
  Check,
  Copy,
  FileCode2,
  FileUp,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  Type,
  Undo2,
  X,
} from 'lucide-svelte';
import ConvertPanel, { type PanelTab } from '#lib/components/ConvertPanel.svelte';
import CustomFormatBuilder from '#lib/components/CustomFormatBuilder.svelte';
import Modal from '#lib/components/Modal.svelte';
import ShuangpinEditorModal from '#lib/components/ShuangpinEditorModal.svelte';
import VirtualDictTable from '#lib/components/VirtualDictTable.svelte';
import {
  type ConvertOptions,
  type ConvertStats,
  createDefaultConvertOptions,
  type SourceRole,
} from '#lib/core/convert.ts';
import type { ExportDiagnosticSummary, QualityMetrics } from '#lib/core/preflight.ts';
import { createEntry, type EntryRow, type EntrySection, type MapTable } from '#lib/core/types.ts';
import { listFormats } from '#lib/formats/index.ts';
import {
  type CustomTextOptions,
  createDefaultFormatExportOptions,
  type FormatExportOptions,
} from '#lib/formats/types.ts';
import { LIBRARY_MAP_TABLES } from '#lib/library/maps.ts';
import { OPENCC_MODES } from '#lib/opencc.ts';
import { loadCustomShuangpinMaps, saveCustomShuangpinMaps } from '#lib/shuangpin-storage.ts';
import { getEffectiveScheme, toggleColorScheme } from '#lib/theme.ts';
import { workerClient } from '#lib/worker/client.ts';
import type {
  CustomCharsetMeta,
  CustomCharTableMeta,
  ExportPreviewResult,
  ResultFilterMode,
  SourceFileMeta,
} from '#lib/worker/protocol.ts';

const LAST_FMT_KEY = 'dictx-last-export-format';
const allFormats = listFormats();
const importableFormats = allFormats.filter((f) => f.canImport);
const exportableFormats = allFormats.filter((f) => f.canExport);

let sources = $state<SourceFileMeta[]>([]);
let options = $state<ConvertOptions>(createDefaultConvertOptions());
let stats = $state<ConvertStats | null>(null);
let quality = $state<QualityMetrics | null>(null);
let qualityBarOpen = $state(false);
let manualEditCount = $state(0);
let canUndo = $state(false);
let undoLabel = $state('');
let customCharTable = $state<CustomCharTableMeta | null>(null);
let customCharset = $state<CustomCharsetMeta | null>(null);
let customShuangpinMaps = $state<MapTable[]>([]);
let shuangpinEditorOpen = $state(false);

let exportFormatId = $state('rime_pinyin');
let exportFilename = $state('dictx-export');
let customExportOptions = $state<Partial<CustomTextOptions>>({
  mode: 'template',
  lineTemplate: '{word}\t{code}\t{freq}',
  encoding: 'utf-8',
  lineEnding: '\n',
});
let formatExportOptions = $state<FormatExportOptions>(createDefaultFormatExportOptions());
let exportPreview = $state<ExportPreviewResult | null>(null);
let copiedPreview = $state(false);

let panelTab = $state<PanelTab>('convert');
let rightTab = $state<'table' | 'preview'>('table');
let mobileTab = $state<'table' | 'panel'>('table');

let searchInput = $state('');
let debouncedSearch = $state('');
let filterMode = $state<ResultFilterMode>('all');
let running = $state(false);
let exporting = $state(false);
let resultVersion = $state(0);
let tableRefreshKey = $state(0);
let sourceDirtyTick = $state(0);

let dragDepth = $state(0);
let importError = $state('');
let pipelineError = $state('');
let isDark = $state(false);
let fileInput: HTMLInputElement | undefined = $state();

// 快速原地新增一行词条栏（无需弹窗）
let addBarOpen = $state(false);
let addWord = $state('');
let addCode = $state('');
let addFreq = $state('');
let addRank = $state('');

// 粘贴文本导入弹窗（默认自动识别）
let pasteOpen = $state(false);
let pasteText = $state('');
let pasteFormatId = $state('auto');
let pasteName = $state('粘贴词库.txt');
let customImportOptions = $state<Partial<CustomTextOptions>>({
  mode: 'template',
  lineTemplate: '{code},{rank}={word}',
  encoding: 'auto',
});

// 切换已导入词源的解析格式（传入真实前几行样例！）
let reparseOpen = $state(false);
let reparseTargetId = $state('');
let reparseTargetName = $state('');
let reparseFormatId = $state('auto');
let reparseSampleInput = $state('');
let reparseCustomOptions = $state<Partial<CustomTextOptions>>({
  mode: 'template',
  lineTemplate: '{word}\t{code}\t{freq}',
  encoding: 'auto',
});

function stripDictExtension(filename: string): string {
  return (
    filename
      .replace(/\.dict\.yaml$/i, '')
      .replace(/\.table\.bin$/i, '')
      .replace(/\.[^.]+$/, '')
      .trim() || 'dictx-export'
  );
}

function buildExportOpts(): Record<string, unknown> | undefined {
  const f = $state.snapshot(formatExportOptions);
  const baseName = stripDictExtension(exportFilename).replace(/[\\/:*?"<>|]/g, '_');
  const commonText = {
    encoding: f.textEncoding,
    lineEnding: f.textLineEnding,
  };
  if (exportFormatId === 'custom_text') {
    return $state.snapshot(customExportOptions) as Record<string, unknown>;
  }
  if (exportFormatId === 'rime_pinyin' || exportFormatId === 'rime_wubi') {
    return {
      dictName: baseName,
      sortMode: f.rimeSortMode,
      includeFreq: f.rimeIncludeFreq,
      freqScale: f.rimeFreqScale,
      ...commonText,
    };
  }
  if (exportFormatId === 'rime_userdb') {
    return { dictName: baseName, ...commonText };
  }
  if (exportFormatId === 'mswb_lex') {
    return { priorityMode: f.mswbPriorityMode };
  }
  if (exportFormatId === 'gboard') {
    return { localeMode: f.gboardLocaleMode, locale: f.gboardLocale };
  }
  if (exportFormatId === 'wetype') {
    return { wetypeVariant: f.wetypeVariant };
  }
  if (exportFormatId === 'scel' || exportFormatId === 'qcel') {
    return {
      dictName: f.scelDictName.trim() || baseName,
      category: f.scelCategory.trim() || undefined,
      description: f.scelDescription.trim() || undefined,
      mergeHomophones: f.scelMergeHomophones,
      unknownSyllable: f.scelUnknownSyllable,
    };
  }
  if (exportFormatId === 'msudp') {
    return { autoRank: f.msudpAutoRank };
  }
  if (exportFormatId === 'mac_plist') {
    return { duplicateMode: f.macPlistDuplicateMode, ...commonText };
  }
  if (exportFormatId === 'duoduo') {
    return { includeFreq: f.duoduoIncludeFreq, ...commonText };
  }
  if (exportFormatId === 'baidu_txt') {
    return {
      trailingApostrophe: f.baiduTrailingApostrophe,
      ...commonText,
    };
  }
  if (exportFormatId === 'user_phrase') {
    return {
      phraseStyle: f.userPhraseStyle,
      ...commonText,
    };
  }
  return commonText;
}

$effect(() => {
  isDark = getEffectiveScheme() === 'dark';
  customShuangpinMaps = loadCustomShuangpinMaps();
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(LAST_FMT_KEY);
    if (saved && exportableFormats.some((f) => f.id === saved)) {
      exportFormatId = saved;
    }
  }
});

// 搜索输入防抖 120ms
$effect(() => {
  const val = searchInput;
  const timer = setTimeout(() => {
    debouncedSearch = val;
  }, 120);
  return () => clearTimeout(timer);
});

// 任意源文件或转换选项变动 → Worker 实时计算
$effect(() => {
  const snapOpts = { ...$state.snapshot(options), targetFormatId: exportFormatId };
  const _srcTick = sourceDirtyTick;
  const hasSources = sources.length > 0;

  if (!hasSources) {
    stats = null;
    quality = null;
    exportPreview = null;
    running = false;
    pipelineError = '';
    return;
  }

  let cancelled = false;
  running = true;
  const timer = setTimeout(async () => {
    if (cancelled) return;
    pipelineError = '';
    try {
      const res = await workerClient.applyOptions(snapOpts);
      if (cancelled) return;
      stats = res.stats;
      quality = res.quality;
      manualEditCount = res.manualEditCount;
      canUndo = res.canUndo;
      undoLabel = res.undoLabel ?? '';
      resultVersion++;
    } catch (err) {
      if (!cancelled) pipelineError = err instanceof Error ? err.message : String(err);
    } finally {
      if (!cancelled) running = false;
    }
  }, 80);

  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
});

// 导出格式/模板/专属选项/数据变化 → 轻量刷新实际导出计数与前 40 行实时预览
$effect(() => {
  const _v = resultVersion;
  const _r = tableRefreshKey;
  const fmt = exportFormatId;
  const _name = exportFilename;
  const _custom = $state.snapshot(customExportOptions);
  const _fmtOpts = $state.snapshot(formatExportOptions);
  if (sources.length === 0 || !stats) {
    exportPreview = null;
    return;
  }

  let cancelled = false;
  const timer = setTimeout(async () => {
    if (cancelled) return;
    try {
      const res = await workerClient.previewExport(fmt, buildExportOpts(), 40);
      if (!cancelled) {
        exportPreview = res;
        if (filterMode.startsWith('diagnostic:')) {
          const activeId = filterMode.slice('diagnostic:'.length);
          if (!res.diagnostics.some((d) => d.id === activeId)) {
            filterMode = 'all';
          }
        }
      }
    } catch {
      // ignore preview errors
    }
  }, 60);

  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
});

function uid(): string {
  return `src_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function handleIncomingFiles(fileList: FileList | File[]) {
  const files = Array.from(fileList);
  if (files.length === 0) return;
  importError = '';

  const added: SourceFileMeta[] = [];
  const failed: string[] = [];
  for (const file of files) {
    try {
      const buffer = await file.arrayBuffer();
      const meta = await workerClient.addSourceFile({
        id: uid(),
        filename: file.name,
        buffer,
        formatId: 'auto',
      });
      added.push(meta);
    } catch (err) {
      failed.push(`「${file.name}」${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (failed.length > 0) {
    importError = `解析失败：${failed.join('；')}`;
  }

  if (added.length > 0) {
    if (sources.length === 0) {
      exportFilename = stripDictExtension(added[0]!.name);
    }
    sources = [...sources, ...added];
    sourceDirtyTick++;
  }
}

async function handlePasteImport() {
  if (!pasteText.trim()) return;
  importError = '';
  try {
    const meta = await workerClient.addSourceText({
      id: uid(),
      name: pasteName.trim() || '粘贴词库.txt',
      text: pasteText,
      formatId: pasteFormatId,
      customTextOptions:
        pasteFormatId === 'custom_text' ? $state.snapshot(customImportOptions) : undefined,
    });
    if (sources.length === 0) {
      exportFilename = stripDictExtension(meta.name);
    }
    sources = [...sources, meta];
    sourceDirtyTick++;
    pasteOpen = false;
    pasteText = '';
  } catch (err) {
    importError = err instanceof Error ? err.message : String(err);
  }
}

async function openReparseModal(src: SourceFileMeta) {
  if (!src.canReparse) return;
  reparseTargetId = src.id;
  reparseTargetName = src.name;
  reparseFormatId = src.formatId;
  reparseSampleInput = '';
  reparseOpen = true;
  try {
    reparseSampleInput = await workerClient.getSourceSampleText(src.id, 8);
  } catch {
    reparseSampleInput = '';
  }
}

async function handleReparseSource() {
  if (!reparseTargetId) return;
  importError = '';
  try {
    const updated = await workerClient.reparseSource({
      id: reparseTargetId,
      formatId: reparseFormatId,
      customTextOptions:
        reparseFormatId === 'custom_text' ? $state.snapshot(reparseCustomOptions) : undefined,
    });
    sources = sources.map((s) => (s.id === updated.id ? updated : s));
    sourceDirtyTick++;
    reparseOpen = false;
  } catch (err) {
    importError = `重新解析「${reparseTargetName}」失败：${err instanceof Error ? err.message : String(err)}`;
  }
}

async function handleLoadSample() {
  importError = '';
  const meta = await workerClient.loadSampleSource(uid());
  if (sources.length === 0) exportFilename = '演示词库';
  sources = [...sources, meta];
  sourceDirtyTick++;
}

async function handleSetSourceRole(id: string, role: SourceRole) {
  const updated = await workerClient.setSourceRole(id, role);
  sources = sources.map((s) => (s.id === id ? updated : s));
  if (role === 'char_table') {
    options = {
      ...options,
      reencode: {
        ...options.reencode,
        mode: options.reencode.mode === 'none' ? 'char-table' : options.reencode.mode,
        charTableSource: 'custom',
      },
    };
  }
  sourceDirtyTick++;
}

async function handleSetSourceSections(
  id: string,
  enabledSections: EntrySection[],
  blacklistAsSubtract?: boolean,
) {
  const updated = await workerClient.setSourceSections(id, enabledSections, blacklistAsSubtract);
  sources = sources.map((s) => (s.id === id ? updated : s));
  sourceDirtyTick++;
}

function handleInspectDiagnostic(diag: ExportDiagnosticSummary) {
  filterMode = `diagnostic:${diag.id}`;
  rightTab = 'table';
  mobileTab = 'table';
}

function handleRunDiagnosticAction(diag: ExportDiagnosticSummary) {
  switch (diag.actionKind) {
    case 'reencode_wubi':
      options = {
        ...options,
        reencode: {
          ...options.reencode,
          mode: 'char-table',
        },
      };
      break;
    case 'reencode_pinyin':
      options = {
        ...options,
        reencode: {
          ...options.reencode,
          mode: 'pinyin',
          pinyinScope: 'overwrite',
          codeSep: 'auto',
        },
      };
      break;
    case 'segment_compact_pinyin':
      options = {
        ...options,
        reencode: {
          ...options.reencode,
          mode: 'pinyin',
          pinyinScope: 'segmentCompact',
          codeSep: 'auto',
        },
      };
      break;
    case 'scel_to_phrase':
      formatExportOptions = { ...formatExportOptions, scelUnknownSyllable: 'phrase' };
      break;
    case 'plist_dedupe':
      formatExportOptions = { ...formatExportOptions, macPlistDuplicateMode: 'keepMaxFreq' };
      break;
  }
}

async function removeSource(id: string) {
  await workerClient.removeSource(id);
  sources = sources.filter((s) => s.id !== id);
  sourceDirtyTick++;
}

async function clearAll() {
  await workerClient.clearSources();
  sources = [];
  stats = null;
  quality = null;
  qualityBarOpen = false;
  exportPreview = null;
  manualEditCount = 0;
  canUndo = false;
  undoLabel = '';
  searchInput = '';
  debouncedSearch = '';
  filterMode = 'all';
  importError = '';
  pipelineError = '';
  addBarOpen = false;
  sourceDirtyTick++;
}

async function handleClearManualEdits() {
  await workerClient.clearManualEdits();
  manualEditCount = 0;
  canUndo = false;
  undoLabel = '';
  sourceDirtyTick++;
}

async function handleUploadCharTable(file: File) {
  importError = '';
  try {
    const buf = await file.arrayBuffer();
    const meta = await workerClient.uploadCharTable(file.name, buf);
    customCharTable = meta;
    options = {
      ...options,
      reencode: { ...options.reencode, mode: 'char-table', charTableSource: 'custom' },
    };
    sourceDirtyTick++;
  } catch (err) {
    importError = err instanceof Error ? err.message : String(err);
  }
}

async function handleUploadCustomCharset(file: File) {
  importError = '';
  try {
    const buf = await file.arrayBuffer();
    const meta = await workerClient.uploadCustomCharset(file.name, buf);
    customCharset = meta;
    options = {
      ...options,
      filters: { ...options.filters, useCustomCharset: true },
    };
    sourceDirtyTick++;
  } catch (err) {
    importError = err instanceof Error ? err.message : String(err);
  }
}

function handleChangeCustomShuangpinMaps(next: MapTable[]) {
  customShuangpinMaps = next;
  saveCustomShuangpinMaps(next);
  // 若当前正在使用某个自定义双拼，实时同步最新键位定义到转换管线
  const activeCustom = next.find((m) => m.id === options.reencode.shuangpinId);
  if (activeCustom) {
    options = {
      ...options,
      reencode: { ...options.reencode, customShuangpinMap: activeCustom },
    };
  }
}

function handleSelectShuangpinScheme(id: string) {
  const custom = customShuangpinMaps.find((m) => m.id === id);
  options = {
    ...options,
    reencode: {
      ...options.reencode,
      mode: 'shuangpin',
      shuangpinId: id,
      customShuangpinMap: custom,
    },
  };
}

async function handleUpdateRow(idx: number, row: EntryRow) {
  const res = await workerClient.editResultRow({
    rowIndex: idx,
    action: 'update',
    row,
  });
  stats = res.stats;
  quality = res.quality;
  manualEditCount = res.manualEditCount;
  canUndo = res.canUndo;
  undoLabel = res.undoLabel ?? '';
  tableRefreshKey++;
}

async function handleDeleteRow(idx: number) {
  const res = await workerClient.editResultRow({ rowIndex: idx, action: 'delete' });
  stats = res.stats;
  quality = res.quality;
  manualEditCount = res.manualEditCount;
  canUndo = res.canUndo;
  undoLabel = res.undoLabel ?? '';
  tableRefreshKey++;
}

async function handleAddRow() {
  const w = String(addWord ?? '').trim();
  if (!w) return;
  const freqStr = String(addFreq ?? '').trim();
  const rankStr = String(addRank ?? '').trim();
  const freq = freqStr ? Math.round(Number(freqStr)) : undefined;
  const rank = rankStr ? Math.max(1, Math.floor(Number(rankStr))) : undefined;
  const row = createEntry(
    w,
    String(addCode ?? '').trim(),
    freq !== undefined && Number.isFinite(freq) ? freq : undefined,
    {
      rank: rank !== undefined && Number.isFinite(rank) ? rank : undefined,
    },
  );
  const res = await workerClient.addResultRow(row);
  stats = res.stats;
  quality = res.quality;
  manualEditCount = res.manualEditCount;
  canUndo = res.canUndo;
  undoLabel = res.undoLabel ?? '';
  addWord = '';
  addCode = '';
  addFreq = '';
  addRank = '';
  tableRefreshKey++;
}

async function handleUndo() {
  if (!canUndo) return;
  const res = await workerClient.undoLastEdit();
  stats = res.stats;
  quality = res.quality;
  manualEditCount = res.manualEditCount;
  canUndo = res.canUndo;
  undoLabel = res.undoLabel ?? '';
  tableRefreshKey++;
}

async function handleExport() {
  exporting = true;
  pipelineError = '';
  try {
    const fmtMeta = exportableFormats.find((f) => f.id === exportFormatId);
    const ext = fmtMeta?.extensions[0] ?? '.txt';
    const base = stripDictExtension(exportFilename).replace(/[\\/:*?"<>|]/g, '_');
    const finalName = base.endsWith(ext) ? base : `${base}${ext}`;

    const bytes = await workerClient.exportResult(exportFormatId, buildExportOpts());
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = finalName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    pipelineError = err instanceof Error ? err.message : String(err);
  } finally {
    exporting = false;
  }
}

async function copyPreviewText() {
  if (!exportPreview?.previewText) return;
  try {
    await navigator.clipboard.writeText(exportPreview.previewText);
    copiedPreview = true;
    setTimeout(() => (copiedPreview = false), 1500);
  } catch {
    // ignore
  }
}

function onGlobalKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (canUndo) {
      e.preventDefault();
      void handleUndo();
    }
  }
}

function onDragEnter(e: DragEvent) {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
  dragDepth++;
}
function onDragOver(e: DragEvent) {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
}
function onDragLeave(e: DragEvent) {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  dragDepth = Math.max(0, dragDepth - 1);
}
async function collectDirectoryEntries(
  dir: FileSystemDirectoryEntry,
  prefix = '',
): Promise<Array<{ path: string; file: File }>> {
  const reader = dir.createReader();
  const children: FileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) break;
    children.push(...batch);
  }
  const results: Array<{ path: string; file: File }> = [];
  for (const child of children) {
    const rel = prefix ? `${prefix}/${child.name}` : child.name;
    if (child.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (child as FileSystemFileEntry).file(resolve, reject),
      );
      results.push({ path: rel, file });
    } else if (child.isDirectory) {
      results.push(...(await collectDirectoryEntries(child as FileSystemDirectoryEntry, rel)));
    }
  }
  return results;
}

async function handleDroppedDataTransfer(dt: DataTransfer) {
  const items = Array.from(dt.items ?? []);
  const entries = items
    .map((item) => item.webkitGetAsEntry?.() ?? null)
    .filter((entry): entry is FileSystemEntry => entry !== null);

  const hasDir = entries.some((entry) => entry.isDirectory);
  if (!hasDir) {
    if (dt.files?.length) await handleIncomingFiles(dt.files);
    return;
  }

  const incoming: File[] = [];
  for (const entry of entries) {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      );
      incoming.push(file);
    } else if (entry.isDirectory) {
      const dirFiles = await collectDirectoryEntries(entry as FileSystemDirectoryEntry, entry.name);
      const looksLikeLevelDb = dirFiles.some(({ path }) => {
        const base = path.split('/').pop() ?? '';
        const lower = base.toLowerCase();
        return (
          base === 'CURRENT' ||
          base.startsWith('MANIFEST-') ||
          lower.endsWith('.ldb') ||
          lower.endsWith('.sst') ||
          lower.endsWith('.log')
        );
      });
      if (looksLikeLevelDb) {
        const zipMap: Record<string, Uint8Array> = {};
        for (const item of dirFiles) {
          zipMap[item.path] = new Uint8Array(await item.file.arrayBuffer());
        }
        const zipBytes = zipSync(zipMap, { level: 0 });
        incoming.push(
          new File([zipBytes.buffer as ArrayBuffer], `${entry.name}.wetype.zip`, {
            type: 'application/zip',
          }),
        );
      } else {
        for (const item of dirFiles) incoming.push(item.file);
      }
    }
  }

  if (incoming.length > 0) {
    await handleIncomingFiles(incoming);
  }
}

function onDrop(e: DragEvent) {
  if (!e.dataTransfer?.files?.length && !e.dataTransfer?.items?.length) return;
  e.preventDefault();
  dragDepth = 0;
  void handleDroppedDataTransfer(e.dataTransfer);
}

let activeError = $derived(importError || pipelineError);

interface ActiveRulePill {
  id: string;
  label: string;
  tab: PanelTab;
  clear: () => void;
}

const activeRulePills = $derived.by<ActiveRulePill[]>(() => {
  const pills: ActiveRulePill[] = [];
  const re = options.reencode;
  if (re.mode === 'pinyin') {
    const scopeLabel =
      re.pinyinScope === 'segmentCompact'
        ? '还原连拼'
        : re.pinyinScope === 'overwrite'
          ? '覆盖重注'
          : '补全缺失';
    pills.push({
      id: 're_py',
      label: `全拼 · ${scopeLabel}`,
      tab: 'reencode',
      clear: () => (options = { ...options, reencode: { ...options.reencode, mode: 'none' } }),
    });
  } else if (re.mode === 'shuangpin') {
    const spName =
      customShuangpinMaps.find((m) => m.id === re.shuangpinId)?.name ??
      LIBRARY_MAP_TABLES.find((m) => m.id === re.shuangpinId)?.name ??
      '双拼';
    pills.push({
      id: 're_sp',
      label: `${spName} (${re.shuangpinStyle === 'fixed4' ? '4码' : '整句'})`,
      tab: 'reencode',
      clear: () => (options = { ...options, reencode: { ...options.reencode, mode: 'none' } }),
    });
  } else if (re.mode === 'char-table') {
    const wbLabel =
      re.charTableSource === 'lib_wubi98'
        ? '五笔 98'
        : re.charTableSource === 'lib_wubi06'
          ? '五笔新世纪'
          : re.charTableSource === 'custom'
            ? '自定义五笔'
            : '五笔 86';
    pills.push({
      id: 're_wb',
      label: `${wbLabel} · 4码`,
      tab: 'reencode',
      clear: () => (options = { ...options, reencode: { ...options.reencode, mode: 'none' } }),
    });
  } else if (re.codeSep !== 'auto') {
    const sepLabel =
      re.codeSep === ' ' ? '空格分隔' : re.codeSep === "'" ? '撇号分隔' : '去除分隔符';
    pills.push({
      id: 're_sep',
      label: sepLabel,
      tab: 'reencode',
      clear: () => (options = { ...options, reencode: { ...options.reencode, codeSep: 'auto' } }),
    });
  }

  if (options.opencc) {
    const modeLabel = OPENCC_MODES.find((m) => m.id === options.opencc)?.label ?? options.opencc;
    pills.push({
      id: 'opencc',
      label: modeLabel,
      tab: 'clean',
      clear: () => (options = { ...options, opencc: '' }),
    });
  }
  if (options.onlyCharset8105) {
    pills.push({
      id: 'c8105',
      label: '通规 8105 字',
      tab: 'clean',
      clear: () => (options = { ...options, onlyCharset8105: false }),
    });
  }
  if (options.filters.onlyHan) {
    pills.push({
      id: 'onlyHan',
      label: '仅纯汉字',
      tab: 'clean',
      clear: () => (options = { ...options, filters: { ...options.filters, onlyHan: false } }),
    });
  }
  if (options.dropEmptyCode) {
    pills.push({
      id: 'dropEmpty',
      label: '过滤空编码',
      tab: 'clean',
      clear: () => (options = { ...options, dropEmptyCode: false }),
    });
  }
  if (options.minWordLen !== undefined || options.maxWordLen !== undefined) {
    pills.push({
      id: 'wordLen',
      label: `字数 ${options.minWordLen ?? 1}~${options.maxWordLen ?? '∞'}`,
      tab: 'clean',
      clear: () => (options = { ...options, minWordLen: undefined, maxWordLen: undefined }),
    });
  }
  if (options.sortBy !== 'none') {
    const sLabel =
      options.sortBy === 'code'
        ? '按编码排序'
        : options.sortBy === 'freq-desc'
          ? '按词频降序'
          : '按字数排序';
    pills.push({
      id: 'sortBy',
      label: sLabel,
      tab: 'clean',
      clear: () => (options = { ...options, sortBy: 'none' }),
    });
  }
  if (options.rankMode !== 'none') {
    pills.push({
      id: 'rankMode',
      label: options.rankMode === 'autoByCode' ? '同码候位顺延' : '清空候位',
      tab: 'clean',
      clear: () => (options = { ...options, rankMode: 'none' }),
    });
  }
  const activeRegex = options.filters.regexRules.filter(
    (r) => r.enabled && r.pattern.length > 0,
  ).length;
  if (activeRegex > 0) {
    pills.push({
      id: 'regex',
      label: `正则 ${activeRegex} 条`,
      tab: 'clean',
      clear: () => (options = { ...options, filters: { ...options.filters, regexRules: [] } }),
    });
  }
  return pills;
});
let activeDiagnostic = $derived.by(() => {
  if (!filterMode.startsWith('diagnostic:')) return null;
  const id = filterMode.slice('diagnostic:'.length);
  return exportPreview?.diagnostics.find((d) => d.id === id) ?? null;
});
</script>

<svelte:head>
  <title>dictx — 在线输入法词库转换工具</title>
</svelte:head>

<svelte:window
  onkeydown={onGlobalKeydown}
  ondragenter={onDragEnter}
  ondragover={onDragOver}
  ondragleave={onDragLeave}
  ondrop={onDrop}
/>

<div class="relative flex h-dvh flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
  <!-- 44px 极简顶栏 -->
  <header class="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
    <div class="mx-auto flex h-11 max-w-[1360px] items-center justify-between gap-4 px-4">
      <div class="flex items-center gap-2.5">
        <span class="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-600 font-mono text-xs font-bold text-white">
          DX
        </span>
        <span class="text-sm font-bold tracking-tight">dictx</span>
        <span class="hidden text-xs text-slate-400 sm:inline">在线输入法词库转换</span>
      </div>

      <div class="flex items-center gap-3">
        <span class="hidden items-center gap-1 text-xs text-slate-500 md:inline-flex dark:text-slate-400">
          <ShieldCheck class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          100% 浏览器本地处理，不上传文件
        </span>

        <a
          href="/formats"
          class="text-xs font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
        >
          支持 {allFormats.length} 种格式
        </a>

        <button
          type="button"
          class="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          aria-label="切换浅色/深色主题"
          onclick={() => {
            isDark = toggleColorScheme() === 'dark';
          }}
        >
          {#if isDark}
            <Sun class="h-3.5 w-3.5" />
          {:else}
            <Moon class="h-3.5 w-3.5" />
          {/if}
        </button>
      </div>
    </div>
  </header>

  {#if activeError}
    <div class="shrink-0 border-b border-rose-200 bg-rose-50 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
      <div class="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-2">
        <span>{activeError}</span>
        <button
          type="button"
          class="shrink-0"
          onclick={() => {
            importError = '';
            pipelineError = '';
          }}
          aria-label="关闭提示"
        >
          <X class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  {/if}

  <!-- 主内容区 -->
  <main class="min-h-0 flex-1 overflow-hidden">
    {#if sources.length === 0}
      <!-- 极简开屏落点：1 秒看懂，拖入即转 -->
      <div class="flex h-full items-center justify-center overflow-y-auto bg-white p-6 dark:bg-slate-950">
        <div class="w-full max-w-xl space-y-6">
          <div class="space-y-1.5 text-center">
            <h1 class="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              在线输入法词库转换
            </h1>
            <p class="text-[13.5px] text-slate-500 dark:text-slate-400">
              支持搜狗、QQ、百度、微软、Gboard、Rime（含二进制 table.bin 反编译）等 {allFormats.length} 种格式互转，全程离线运行。
            </p>
          </div>

          <button
            type="button"
            class="flex w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-14 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-indigo-500"
            onclick={() => fileInput?.click()}
          >
            <FileUp class="h-9 w-9 text-indigo-500" />
            <div class="text-sm font-semibold text-slate-800 dark:text-slate-100">
              把词库文件拖到这里，或点击选择文件
            </div>
            <div class="text-xs text-slate-500">
              支持一次拖入多个文件自动合并 · .scel / .qpyd / .bdict / .dat / .yaml / .txt / .bin / .zip …
            </div>
          </button>

          <div class="flex flex-wrap items-center justify-center gap-2.5">
            <button type="button" class="ui-btn" onclick={() => (pasteOpen = true)}>
              <Type class="h-3.5 w-3.5" />
              粘贴文本 / 自定义导入模板
            </button>
            <button type="button" class="ui-btn" onclick={handleLoadSample}>
              <Sparkles class="h-3.5 w-3.5 text-indigo-500" />
              载入演示词库体验
            </button>
          </div>
        </div>
      </div>
    {:else}
      <!-- 居中定宽双栏工作区：左 356px 统一控台 | 右 ~880px Excel 风格表格 + 导出预览 -->
      <div class="h-full min-h-0 lg:px-4 lg:py-3">
        <div class="mx-auto flex h-full min-h-0 max-w-[1360px] flex-col overflow-hidden bg-white lg:flex-row lg:rounded-xl lg:border lg:border-slate-200 lg:shadow-xs dark:bg-slate-950 dark:lg:border-slate-800">
          <!-- 窄屏视图切换条（>= 1024px 自动隐藏） -->
          <div class="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 lg:hidden dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              class={`ui-btn h-7 flex-1 text-xs ${mobileTab === 'table' ? 'ui-btn-primary' : ''}`}
              onclick={() => (mobileTab = 'table')}
            >
              词条与预览（{(stats?.outputCount ?? 0).toLocaleString()}）
            </button>
            <button
              type="button"
              class={`ui-btn h-7 flex-1 text-xs ${mobileTab === 'panel' ? 'ui-btn-primary' : ''}`}
              onclick={() => (mobileTab = 'panel')}
            >
              来源与设置
            </button>
          </div>

          <!-- 左栏：统一控台（词库来源 → 清洗重编码 → 输出与下载） -->
          <div class={`min-h-0 flex-1 lg:flex-none ${mobileTab === 'panel' ? 'flex' : 'hidden lg:flex'}`}>
            <ConvertPanel
              activeTab={panelTab}
              {sources}
              {options}
              {stats}
              {exportPreview}
              {running}
              {exportFormatId}
              {exportFilename}
              {customExportOptions}
              {formatExportOptions}
              {customCharTable}
              {customCharset}
              {customShuangpinMaps}
              {exporting}
              onTabChange={(tab) => (panelTab = tab)}
              onAddFiles={() => fileInput?.click()}
              onOpenPaste={() => (pasteOpen = true)}
              onOpenShuangpinEditor={() => (shuangpinEditorOpen = true)}
              onSetSourceRole={handleSetSourceRole}
              onSetSourceSections={handleSetSourceSections}
              onReparseSource={openReparseModal}
              onRemoveSource={removeSource}
              onClearSources={clearAll}
              onOptionsChange={(next) => (options = next)}
              onFormatChange={(id) => {
                exportFormatId = id;
                if (filterMode.startsWith('diagnostic:')) filterMode = 'all';
                if (typeof localStorage !== 'undefined') {
                  try {
                    localStorage.setItem(LAST_FMT_KEY, id);
                  } catch {
                    // ignore
                  }
                }
              }}
              onFilenameChange={(name) => (exportFilename = name)}
              onCustomExportChange={(next) => (customExportOptions = next)}
              onFormatExportOptionsChange={(next) => (formatExportOptions = next)}
              onUploadCharTable={handleUploadCharTable}
              onUploadCustomCharset={handleUploadCustomCharset}
              onInspectDiagnostic={handleInspectDiagnostic}
              onRunDiagnosticAction={handleRunDiagnosticAction}
              onExport={handleExport}
            />
          </div>

          <!-- 右栏：干净单行工具条 + Excel 原地编辑表格 / 导出文本实时预览 -->
          <section
            class={`min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${mobileTab === 'table' ? 'flex' : 'hidden lg:flex'}`}
          >
            <!-- 顶部单行工具栏 -->
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
              <div class="flex flex-wrap items-center gap-2">
                <!-- 视图切换：表格编辑 / 导出预览 -->
                <div class="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
                    class={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium transition ${
                      rightTab === 'table'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                    onclick={() => (rightTab = 'table')}
                  >
                    <Table2 class="h-3.5 w-3.5" />
                    表格
                  </button>
                  <button
                    type="button"
                    class={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium transition ${
                      rightTab === 'preview'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                    onclick={() => (rightTab = 'preview')}
                  >
                    <FileCode2 class="h-3.5 w-3.5" />
                    导出预览
                  </button>
                </div>

                {#if rightTab === 'table'}
                  <!-- 搜索框（@layer components 修复后 pl-8 生效，附一键清空） -->
                  <div class="relative">
                    <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      class="ui-input h-7 w-44 pr-7 pl-8 text-xs sm:w-52"
                      placeholder="搜索词条或编码..."
                      bind:value={searchInput}
                      onkeydown={(e) => {
                        if (e.key === 'Escape' && searchInput) {
                          e.preventDefault();
                          searchInput = '';
                        }
                      }}
                    />
                    {#if searchInput}
                      <button
                        type="button"
                        class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                        aria-label="清空搜索"
                        onclick={() => (searchInput = '')}
                      >
                        <X class="h-3 w-3" />
                      </button>
                    {/if}
                  </div>

                  <!-- 筛选按钮 -->
                  <div class="flex flex-wrap items-center gap-1">
                    {#each [
                      { id: 'all', label: `全部 (${stats?.outputCount.toLocaleString() ?? 0})` },
                      { id: 'empty', label: `空码 (${stats?.emptyCodeCount ?? 0})` },
                      { id: 'duplicate', label: `重码 (${stats?.duplicateCount ?? 0})` },
                    ] as chip}
                      <button
                        type="button"
                        class={`ui-btn h-7 px-2 text-xs ${filterMode === chip.id ? 'ui-btn-primary' : ''}`}
                        onclick={() => (filterMode = chip.id as ResultFilterMode)}
                      >
                        {chip.label}
                      </button>
                    {/each}
                    {#if (stats?.missingCount ?? 0) > 0}
                      <button
                        type="button"
                        class={`ui-btn h-7 px-2 text-xs ${filterMode === 'missing' ? 'ui-btn-primary' : 'text-rose-600 dark:text-rose-400'}`}
                        onclick={() => (filterMode = 'missing')}
                      >
                        缺码 ({stats?.missingCount ?? 0})
                      </button>
                    {/if}
                    {#if activeDiagnostic}
                      <span class="inline-flex h-7 items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 text-xs font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                        <span class="max-w-[200px] truncate" title={activeDiagnostic.title}>
                          体检筛查：{activeDiagnostic.count} 条
                        </span>
                        <button
                          type="button"
                          class="rounded p-0.5 hover:bg-amber-200/70 dark:hover:bg-amber-900"
                          title="清除诊断筛选"
                          onclick={() => (filterMode = 'all')}
                        >
                          <X class="h-3 w-3" />
                        </button>
                      </span>
                    {/if}
                  </div>
                {/if}
              </div>

              <div class="flex items-center gap-2">
                {#if rightTab === 'table' && quality}
                  <button
                    type="button"
                    class={`ui-btn h-7 px-2 text-xs ${qualityBarOpen ? 'ui-btn-primary' : ''}`}
                    title="展开/收起码表质量体检（重码率、单字词组占比、码长分布）"
                    onclick={() => (qualityBarOpen = !qualityBarOpen)}
                  >
                    <BarChart3 class="h-3.5 w-3.5" />
                    质量
                    {#if quality.codedCount > 0}
                      <span class="font-mono text-[11px] opacity-80">
                        {(quality.collisionRate * 100).toFixed(1)}%
                      </span>
                    {/if}
                  </button>
                {/if}
                {#if rightTab === 'table'}
                  <button
                    type="button"
                    class={`ui-btn h-7 px-2 text-xs ${addBarOpen ? 'ui-btn-primary' : ''}`}
                    onclick={() => (addBarOpen = !addBarOpen)}
                  >
                    <Plus class="h-3.5 w-3.5" />
                    新增
                  </button>
                {/if}
                {#if stats}
                  <span class="hidden font-mono text-xs text-slate-400 tabular-nums xl:inline">
                    {running ? '处理中...' : `${stats.inputCount.toLocaleString()} → ${stats.outputCount.toLocaleString()} · ${stats.durationMs}ms`}
                  </span>
                {/if}
              </div>
            </div>

            <!-- 生效规则摘要条（仅当有自定义清洗或重编码开启时轻量化展示，点胶囊直达对应标签） -->
            {#if activeRulePills.length > 0}
              <div class="flex flex-wrap items-center gap-1.5 border-b border-slate-200/80 bg-slate-50/70 px-3 py-1.5 text-[11.5px] dark:border-slate-800 dark:bg-slate-900/50">
                <span class="text-slate-400">生效规则：</span>
                {#each activeRulePills as pill (pill.id)}
                  <span class="inline-flex items-center overflow-hidden rounded-full border border-indigo-200 bg-indigo-50/90 text-indigo-700 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-200">
                    <button
                      type="button"
                      class="px-2 py-0.5 font-medium hover:bg-indigo-100/80 dark:hover:bg-indigo-900/60"
                      onclick={() => {
                        panelTab = pill.tab;
                        mobileTab = 'panel';
                      }}
                    >
                      {pill.label}
                    </button>
                    <button
                      type="button"
                      class="border-l border-indigo-200/80 px-1.5 py-0.5 text-indigo-500 hover:bg-indigo-200/60 hover:text-indigo-900 dark:border-indigo-800 dark:hover:bg-indigo-900"
                      aria-label={`关闭 ${pill.label}`}
                      onclick={pill.clear}
                    >
                      <X class="h-2.5 w-2.5" />
                    </button>
                  </span>
                {/each}
              </div>
            {/if}

            <!-- 按需展开的码表质量体检条（单字/词组、选重率、码长分布、多行/宏） -->
            {#if rightTab === 'table' && qualityBarOpen && quality}
              <div class="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-slate-200 bg-slate-50/90 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/70">
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300">
                  <span>
                    单字 <strong class="font-mono text-slate-900 dark:text-slate-100">{quality.singleCharCount.toLocaleString()}</strong>
                    · 词组 <strong class="font-mono text-slate-900 dark:text-slate-100">{quality.multiCharCount.toLocaleString()}</strong>
                  </span>
                  <span>
                    唯一编码 <strong class="font-mono text-slate-900 dark:text-slate-100">{quality.uniqueCodeCount.toLocaleString()}</strong>
                  </span>
                  <span>
                    重码组 <strong class="font-mono text-slate-900 dark:text-slate-100">{quality.collisionCodeCount.toLocaleString()}</strong>
                    · 选重率 <strong class="font-mono text-indigo-600 dark:text-indigo-400">{(quality.collisionRate * 100).toFixed(1)}%</strong>
                  </span>
                  {#if quality.multilineCount > 0}
                    <span class="text-sky-700 dark:text-sky-300">
                      多行短语 <strong class="font-mono">{quality.multilineCount}</strong>
                    </span>
                  {/if}
                  {#if quality.macroCount > 0}
                    <span class="text-amber-700 dark:text-amber-300">
                      动态宏 <strong class="font-mono">{quality.macroCount}</strong>
                    </span>
                  {/if}
                </div>

                {#if quality.codeLenDist.length > 0}
                  <div class="flex flex-wrap items-center gap-2">
                    {#each quality.codeLenDist as bucket}
                      {@const pct = quality.codedCount > 0 ? Math.round((bucket.count / quality.codedCount) * 100) : 0}
                      <div class="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{bucket.label}</span>
                        <div class="h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div class="h-full rounded-full bg-indigo-500" style={`width: ${Math.max(4, pct)}%`}></div>
                        </div>
                        <span class="font-mono tabular-nums">{pct}%</span>
                      </div>
                    {/each}
                  </div>
                {/if}
              </div>
            {/if}

            <!-- 轻量原地新增词条栏 -->
            {#if rightTab === 'table' && addBarOpen}
              <form
                class="flex flex-wrap items-center gap-2 border-b border-indigo-100 bg-indigo-50/50 px-3 py-2 dark:border-indigo-950 dark:bg-indigo-950/30"
                onsubmit={(e) => {
                  e.preventDefault();
                  void handleAddRow();
                }}
              >
                <input
                  type="text"
                  class="ui-input h-7 w-32 px-2 text-xs"
                  placeholder="词条（必填）"
                  bind:value={addWord}
                />
                <input
                  type="text"
                  class="ui-input h-7 min-w-[130px] flex-1 px-2 font-mono text-xs"
                  placeholder="编码"
                  bind:value={addCode}
                />
                <input
                  type="text"
                  inputmode="numeric"
                  class="ui-input h-7 w-20 px-2 font-mono text-xs"
                  placeholder="词频"
                  bind:value={addFreq}
                />
                <input
                  type="text"
                  inputmode="numeric"
                  class="ui-input h-7 w-16 px-2 font-mono text-xs"
                  placeholder="候位"
                  bind:value={addRank}
                />
                <button type="submit" class="ui-btn ui-btn-primary h-7 px-2.5 text-xs" disabled={!addWord.trim()}>
                  添加
                </button>
                <button
                  type="button"
                  class="ui-btn h-7 px-2 text-xs"
                  onclick={() => (addBarOpen = false)}
                >
                  收起
                </button>
              </form>
            {/if}

            <!-- 手工微调 / 即时撤销提示条 -->
            {#if rightTab === 'table' && (canUndo || manualEditCount > 0)}
              <div class="flex items-center justify-between gap-2 border-b border-indigo-100 bg-indigo-50/40 px-3 py-1.5 text-xs dark:border-indigo-950/80 dark:bg-indigo-950/25">
                <div class="flex items-center gap-2 text-indigo-800 dark:text-indigo-200">
                  <span>{undoLabel || `已手工微调 ${manualEditCount} 处`}</span>
                  {#if canUndo}
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 font-medium text-indigo-700 shadow-2xs ring-1 ring-indigo-200 hover:bg-indigo-50 dark:bg-slate-900 dark:text-indigo-300 dark:ring-indigo-800"
                      onclick={handleUndo}
                    >
                      <Undo2 class="h-3 w-3" />
                      撤销 (Ctrl+Z)
                    </button>
                  {/if}
                </div>
                {#if manualEditCount > 0}
                  <button
                    type="button"
                    class="text-slate-500 hover:text-rose-600 dark:text-slate-400"
                    onclick={handleClearManualEdits}
                  >
                    清除全部微调（{manualEditCount}）
                  </button>
                {/if}
              </div>
            {/if}

            <!-- 右栏主体：Excel 风格虚拟表格 或 真实导出预览 -->
            {#if rightTab === 'table'}
              <VirtualDictTable
                resetKey={`res:${resultVersion}:${debouncedSearch}:${filterMode}`}
                refreshKey={tableRefreshKey}
                busy={running}
                fetchSlice={(offset, limit) =>
                  workerClient.queryResultRows(debouncedSearch, filterMode, offset, limit)}
                onUpdateRow={handleUpdateRow}
                onDeleteRow={(idx) => handleDeleteRow(idx)}
                emptyText="没有匹配的词条"
              />
            {:else}
              <div class="flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-slate-950">
                <div class="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                  <div>
                    {#if exportPreview}
                      <span class="font-medium text-slate-800 dark:text-slate-200">
                        {exportPreview.formatName}
                      </span>
                      <span class="mx-1.5 text-slate-300 dark:text-slate-700">|</span>
                      <span>预计写入 {exportPreview.exportableCount.toLocaleString()} 条</span>
                      {#if exportPreview.truncated}
                        <span class="ml-1.5 text-slate-400">（下方展示前 {exportPreview.isBinary ? 20 : 40} 条样例）</span>
                      {/if}
                    {:else}
                      正在生成导出预览...
                    {/if}
                  </div>
                  {#if exportPreview && !exportPreview.isBinary && exportPreview.previewText}
                    <button type="button" class="ui-btn h-7 px-2 text-xs" onclick={copyPreviewText}>
                      {#if copiedPreview}
                        <Check class="h-3.5 w-3.5 text-emerald-600" />
                        已复制
                      {:else}
                        <Copy class="h-3.5 w-3.5" />
                        复制样例
                      {/if}
                    </button>
                  {/if}
                </div>

                <div class="min-h-0 flex-1 overflow-auto p-4">
                  {#if exportPreview?.error}
                    <div class="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                      {exportPreview.error}
                    </div>
                  {:else if exportPreview}
                    <pre class="whitespace-pre-wrap break-all rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200">{exportPreview.previewText || '（当前无可导出的内容）'}</pre>
                  {/if}
                </div>
              </div>
            {/if}
          </section>
        </div>
      </div>
    {/if}
  </main>

  <input
    bind:this={fileInput}
    type="file"
    multiple
    class="hidden"
    onchange={(e) => {
      const files = e.currentTarget.files;
      if (files && files.length > 0) void handleIncomingFiles(files);
      e.currentTarget.value = '';
    }}
  />

  <!-- 全局拖入高亮遮罩 -->
  {#if dragDepth > 0}
    <div class="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-indigo-600/12 backdrop-blur-[1px]">
      <div class="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-indigo-500 bg-white/95 px-10 py-8 text-center shadow-2xl dark:bg-slate-900/95">
        <FileUp class="h-9 w-9 text-indigo-600 dark:text-indigo-400" />
        <div class="text-base font-semibold">松手立即载入词库文件</div>
        <div class="text-xs text-slate-500">自动识别 {allFormats.length} 种格式，支持多文件合并</div>
      </div>
    </div>
  {/if}
</div>

<!-- 粘贴文本 / 自定义格式导入弹窗 -->
<Modal
  open={pasteOpen}
  title="粘贴词库文本"
  subtitle="默认自动识别常见格式，也可指定格式或使用自定义行模板"
  onClose={() => (pasteOpen = false)}
>
  <div class="space-y-3.5">
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label class="space-y-1">
        <span class="text-xs font-medium">来源名称</span>
        <input type="text" class="ui-input w-full" bind:value={pasteName} />
      </label>
      <label class="space-y-1">
        <span class="text-xs font-medium">文本格式</span>
        <select class="ui-select w-full" bind:value={pasteFormatId}>
          <option value="auto">自动识别</option>
          {#each importableFormats.filter((f) => !f.isBinary) as fmt}
            <option value={fmt.id}>{fmt.name}</option>
          {/each}
        </select>
      </label>
    </div>

    <textarea
      rows="7"
      class="ui-textarea w-full font-mono text-xs"
      bind:value={pasteText}
      placeholder="中国&#9;zhong guo&#9;9800&#10;人民&#9;ren min&#9;7600"
    ></textarea>

    {#if pasteFormatId === 'custom_text'}
      <CustomFormatBuilder
        direction="import"
        value={customImportOptions}
        sampleInput={pasteText}
        onChange={(next) => (customImportOptions = next)}
      />
    {/if}
  </div>

  {#snippet footer()}
    <button type="button" class="ui-btn" onclick={() => (pasteOpen = false)}>取消</button>
    <button type="button" class="ui-btn ui-btn-primary" onclick={handlePasteImport}>导入</button>
  {/snippet}
</Modal>

<!-- 切换已导入文件解析格式弹窗（使用文件真实前几行预览自定义模板） -->
<Modal
  open={reparseOpen}
  title={`切换解析格式：${reparseTargetName}`}
  subtitle="若自动识别不准确，可手动指定格式或按自定义纯文本模板重新解析"
  onClose={() => (reparseOpen = false)}
>
  <div class="space-y-3.5">
    <label class="block space-y-1">
      <span class="text-xs font-medium">目标解析格式</span>
      <select class="ui-select w-full" bind:value={reparseFormatId}>
        <option value="auto">自动识别</option>
        {#each importableFormats as fmt}
          <option value={fmt.id}>
            {fmt.name} ({fmt.extensions.join(', ')})
          </option>
        {/each}
      </select>
    </label>

    {#if reparseFormatId === 'custom_text'}
      <CustomFormatBuilder
        direction="import"
        value={reparseCustomOptions}
        sampleInput={reparseSampleInput}
        onChange={(next) => (reparseCustomOptions = next)}
      />
    {/if}
  </div>

  {#snippet footer()}
    <button type="button" class="ui-btn" onclick={() => (reparseOpen = false)}>取消</button>
    <button type="button" class="ui-btn ui-btn-primary" onclick={handleReparseSource}>
      重新解析
    </button>
  {/snippet}
</Modal>

<!-- 双拼方案查看与自定义编辑器 -->
<ShuangpinEditorModal
  open={shuangpinEditorOpen}
  selectedId={options.reencode.shuangpinId}
  customMaps={customShuangpinMaps}
  onClose={() => (shuangpinEditorOpen = false)}
  onChangeCustomMaps={handleChangeCustomShuangpinMaps}
  onSelectScheme={handleSelectShuangpinScheme}
/>
