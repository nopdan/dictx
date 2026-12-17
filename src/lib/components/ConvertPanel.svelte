<script lang="ts">
import {
  AlertTriangle,
  ChevronDown,
  Download,
  Info,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-svelte';
import {
  type ConvertOptions,
  type ConvertStats,
  countActiveCleanRules,
  type SourceRole,
} from '../core/convert.ts';
import { assessFormatLink } from '../core/format-link.ts';
import type { ExportDiagnosticSummary } from '../core/preflight.ts';
import type { EntrySection, MapTable } from '../core/types.ts';
import type { CustomTextOptions, FormatExportOptions } from '../formats/core/types.ts';
import { getFormat, getFormatSpec } from '../formats/index.ts';
import { LIBRARY_MAP_TABLES } from '../library/maps.ts';
import type {
  CustomCharsetMeta,
  CustomCharTableMeta,
  ExportPreviewResult,
  SourceFileMeta,
} from '../worker/protocol.ts';
import CleanTab from './CleanTab.svelte';
import CustomFormatBuilder from './CustomFormatBuilder.svelte';
import FormatPicker from './FormatPicker.svelte';
import Modal from './Modal.svelte';
import ReencodeTab from './ReencodeTab.svelte';

export type PanelTab = 'convert' | 'clean' | 'reencode';

interface Props {
  activeTab: PanelTab;
  sources: SourceFileMeta[];
  options: ConvertOptions;
  stats: ConvertStats | null;
  exportPreview: ExportPreviewResult | null;
  running: boolean;
  exportFormatId: string;
  exportFilename: string;
  customExportOptions: Partial<CustomTextOptions>;
  formatExportOptions: FormatExportOptions;
  customCharTable: CustomCharTableMeta | null;
  customCharset: CustomCharsetMeta | null;
  customShuangpinMaps: MapTable[];
  exporting: boolean;
  onTabChange: (tab: PanelTab) => void;
  onAddFiles: () => void;
  onOpenPaste: () => void;
  onOpenShuangpinEditor: () => void;
  onSetSourceRole: (id: string, role: SourceRole) => void;
  onSetSourceSections: (
    id: string,
    enabledSections: EntrySection[],
    blacklistAsSubtract?: boolean,
  ) => void;
  onReparseSource: (src: SourceFileMeta) => void;
  onRemoveSource: (id: string) => void;
  onClearSources: () => void;
  onOptionsChange: (next: ConvertOptions) => void;
  onFormatChange: (id: string) => void;
  onFilenameChange: (name: string) => void;
  onCustomExportChange: (next: Partial<CustomTextOptions>) => void;
  onFormatExportOptionsChange: (next: FormatExportOptions) => void;
  onUploadCharTable: (file: File) => void;
  onUploadCustomCharset: (file: File) => void;
  onInspectDiagnostic: (diag: ExportDiagnosticSummary) => void;
  onRunDiagnosticAction: (diag: ExportDiagnosticSummary) => void;
  onExport: () => void;
}

let {
  activeTab,
  sources,
  options,
  stats,
  exportPreview,
  running,
  exportFormatId,
  exportFilename,
  customExportOptions,
  formatExportOptions,
  customCharTable,
  customCharset,
  customShuangpinMaps,
  exporting,
  onTabChange,
  onAddFiles,
  onOpenPaste,
  onOpenShuangpinEditor,
  onSetSourceRole,
  onSetSourceSections,
  onReparseSource,
  onRemoveSource,
  onClearSources,
  onOptionsChange,
  onFormatChange,
  onFilenameChange,
  onCustomExportChange,
  onFormatExportOptionsChange,
  onUploadCharTable,
  onUploadCustomCharset,
  onInspectDiagnostic,
  onRunDiagnosticAction,
  onExport,
}: Props = $props();

const SECTION_LABELS: Record<EntrySection, string> = {
  main: '主词库',
  phrase: '短语区',
  english: '英文区',
  mixed: '混排区',
  blacklist: '黑名单',
  deleted: '已删除',
};

let customModalOpen = $state(false);

const selectedFmtMeta = $derived(getFormat(exportFormatId)?.meta);
const selectedFmtSpec = $derived(getFormatSpec(exportFormatId));
const primaryExt = $derived(selectedFmtMeta?.extensions[0] ?? '.txt');
const exportCount = $derived(exportPreview?.exportableCount ?? stats?.outputCount ?? 0);
const skippedCount = $derived(exportPreview?.skippedCount ?? 0);

const activeCleanCount = $derived(countActiveCleanRules(options));

const formatLink = $derived(
  assessFormatLink(sources, exportFormatId, options, stats?.emptyCodeCount ?? 0),
);

const reencodeBadge = $derived.by(() => {
  const mode = options.reencode.mode;
  if (mode === 'pinyin') return '全拼';
  if (mode === 'shuangpin') {
    return options.reencode.shuangpinStyle === 'fixed4' ? '双拼4码' : '双拼';
  }
  if (mode === 'char-table') return '五笔';
  return '';
});

const activeShuangpinName = $derived.by(() => {
  const id = options.reencode.shuangpinId;
  const custom = customShuangpinMaps.find((m) => m.id === id);
  if (custom) return custom.name;
  return LIBRARY_MAP_TABLES.find((m) => m.id === id)?.name ?? '双拼';
});

const supportsTextEncodingOpts = $derived(selectedFmtMeta ? !selectedFmtMeta.isBinary : false);

const defaultEncLabel = $derived.by(() => {
  const enc = selectedFmtSpec.ioDefaults.encoding;
  if (enc === 'utf-16le') return 'UTF-16 LE';
  if (enc === 'utf-8-bom') return 'UTF-8 BOM';
  return 'UTF-8';
});

const defaultEolLabel = $derived(selectedFmtSpec.ioDefaults.lineEnding === '\r\n' ? 'CRLF' : 'LF');

const hasFormatSpecificOptions = $derived(
  exportFormatId === 'rime_pinyin' ||
    exportFormatId === 'rime_wubi' ||
    exportFormatId === 'ms_wubi_lex' ||
    exportFormatId === 'gboard_zip' ||
    exportFormatId === 'wetype_leveldb' ||
    exportFormatId === 'sogou_scel' ||
    exportFormatId === 'qq_qcel' ||
    exportFormatId === 'ms_udp' ||
    exportFormatId === 'apple_plist' ||
    exportFormatId === 'duoduo_txt' ||
    exportFormatId === 'baidu_txt' ||
    exportFormatId === 'sogou_phrase',
);

const needsRankTip = $derived(
  selectedFmtSpec.orderSpec.supportsRank &&
    options.rankMode === 'none' &&
    (stats?.duplicateCount ?? 0) > 0,
);

const primaryDocMeta = $derived(sources.find((s) => s.role === 'merge' && s.docMeta)?.docMeta);

function patch(partial: Partial<ConvertOptions>) {
  onOptionsChange({ ...options, ...partial });
}

function patchFormatExport(partial: Partial<FormatExportOptions>) {
  onFormatExportOptionsChange({ ...formatExportOptions, ...partial });
}
</script>

<aside class="flex h-full w-full flex-col border-slate-200 bg-slate-50/70 lg:w-[388px] lg:shrink-0 lg:border-r dark:border-slate-800 dark:bg-slate-900/50">
  <!-- 顶部 3 标签切换条：主流程首屏直达，清洗与重编码独立舒展 -->
  <div class="shrink-0 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
    <div class="ui-seg" role="tablist" aria-label="工作台面板切换">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'convert'}
        class={`ui-seg-item h-7 text-xs ${activeTab === 'convert' ? 'ui-seg-active' : ''}`}
        onclick={() => onTabChange('convert')}
      >
        转换
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'clean'}
        class={`ui-seg-item h-7 text-xs ${activeTab === 'clean' ? 'ui-seg-active' : ''}`}
        onclick={() => onTabChange('clean')}
      >
        <span>清洗</span>
        {#if activeCleanCount > 0}
          <span class="rounded-full bg-indigo-100 px-1.5 py-0.25 font-mono text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            {activeCleanCount}
          </span>
        {/if}
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'reencode'}
        class={`ui-seg-item h-7 text-xs ${activeTab === 'reencode' ? 'ui-seg-active' : ''}`}
        onclick={() => onTabChange('reencode')}
      >
        <span>重编码</span>
        {#if reencodeBadge}
          <span class="rounded-full bg-indigo-100 px-1.5 py-0.25 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            {reencodeBadge}
          </span>
        {:else if formatLink.status === 'needs_recode'}
          <span
            class="h-1.5 w-1.5 rounded-full bg-amber-500"
            title={formatLink.headline}
          ></span>
        {/if}
      </button>
    </div>
  </div>

  <!-- 可滚动标签内容区 -->
  <div class="flex-1 overflow-y-auto p-3.5">
    {#if activeTab === 'convert'}
      <div class="space-y-4">
        <!-- 1. 词库来源 -->
        <section class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              1. 词库来源（{sources.length}）
            </span>
            <div class="flex items-center gap-1">
              <button type="button" class="ui-btn h-6 px-2 text-xs" onclick={onAddFiles}>
                <Plus class="h-3 w-3" />
                文件
              </button>
              <button type="button" class="ui-btn h-6 px-2 text-xs" onclick={onOpenPaste}>
                粘贴
              </button>
              <button
                type="button"
                class="inline-flex h-6 items-center gap-0.5 rounded px-1.5 text-xs text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                title="清空所有词源"
                onclick={onClearSources}
              >
                <Trash2 class="h-3 w-3" />
              </button>
            </div>
          </div>

          <div class="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
            {#each sources as src (src.id)}
              {@const sectionKeys = Object.keys(src.sectionStats ?? {}) as EntrySection[]}
              {@const hasMultiSections =
                sectionKeys.length > 1 ||
                sectionKeys.includes('blacklist') ||
                sectionKeys.includes('deleted')}
              <div
                class={`space-y-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                  src.role === 'subtract'
                    ? 'border-rose-200 bg-rose-50/80 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                    : src.role !== 'merge'
                      ? 'border-indigo-200 bg-indigo-50/60 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-200'
                }`}
              >
                <div class="flex items-center justify-between gap-1.5">
                  <div class="flex min-w-0 flex-1 items-center gap-1.5">
                    {#if sources.length > 1}
                      <select
                        class="ui-select h-6 w-22 shrink-0 px-1.5 text-[11px] font-medium"
                        title="选择该文件在转换中的角色"
                        value={src.role}
                        onchange={(e) =>
                          onSetSourceRole(src.id, e.currentTarget.value as SourceRole)}
                      >
                        <option value="merge">合并</option>
                        <option value="subtract">排除</option>
                        <option value="freq_ref">词频源</option>
                        <option value="pinyin_ref">读音源</option>
                        <option value="char_table">单字码表</option>
                        <option value="charset">字集白名单</option>
                      </select>
                    {/if}
                    <span class="truncate font-medium" title={src.name}>{src.name}</span>
                  </div>

                  <div class="flex shrink-0 items-center gap-1.5">
                    {#if src.canReparse}
                      <button
                        type="button"
                        class="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-indigo-950 dark:hover:text-indigo-300"
                        title="点击切换解析格式或自定义模板"
                        onclick={() => onReparseSource(src)}
                      >
                        <Settings2 class="h-2.5 w-2.5" />
                        <span class="max-w-[82px] truncate">{src.formatName}</span>
                      </button>
                    {:else}
                      <span class="text-[11px] text-slate-400">{src.formatName}</span>
                    {/if}
                    <span class="font-mono text-[11px] text-slate-400 tabular-nums">
                      {src.rowCount.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      class="text-slate-400 hover:text-rose-600"
                      aria-label={`移除 ${src.name}`}
                      onclick={() => onRemoveSource(src.id)}
                    >
                      <X class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {#if hasMultiSections}
                  <div class="flex flex-wrap items-center gap-1 pt-0.5">
                    {#each sectionKeys as sec}
                      {@const count = src.sectionStats?.[sec] ?? 0}
                      {#if sec === 'blacklist'}
                        <button
                          type="button"
                          class={`rounded px-1.5 py-0.5 text-[10px] transition ${
                            src.blacklistAsSubtract
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 text-slate-500 hover:bg-rose-100 hover:text-rose-700 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                          title="点击切换是否将黑名单词条作为排除规则生效"
                          onclick={() =>
                            onSetSourceSections(
                              src.id,
                              src.enabledSections ?? ['main'],
                              !src.blacklistAsSubtract,
                            )}
                        >
                          黑名单 {count}{src.blacklistAsSubtract ? '（已作排除）' : ''}
                        </button>
                      {:else}
                        {@const active = (src.enabledSections ?? ['main']).includes(sec)}
                        <button
                          type="button"
                          class={`rounded px-1.5 py-0.5 text-[10px] transition ${
                            active
                              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-400 line-through hover:text-slate-600 dark:bg-slate-800'
                          }`}
                          title={sec === 'deleted' ? '点击勾选恢复已删除词条' : '点击切换是否包含该分区'}
                          onclick={() => {
                            const cur = new Set<EntrySection>(src.enabledSections ?? ['main']);
                            if (cur.has(sec)) cur.delete(sec);
                            else cur.add(sec);
                            onSetSourceSections(src.id, Array.from(cur), src.blacklistAsSubtract);
                          }}
                        >
                          {SECTION_LABELS[sec]} {count}
                        </button>
                      {/if}
                    {/each}
                  </div>
                {:else if src.docMeta?.title}
                  <p class="truncate text-[11px] text-slate-400" title={src.docMeta.title}>
                    词库名：{src.docMeta.title}
                  </p>
                {:else if src.notices && src.notices.length > 0}
                  <p class="truncate text-[10.5px] text-slate-400" title={src.notices.join(' · ')}>
                    {src.notices.join(' · ')}
                  </p>
                {/if}
              </div>
            {/each}
          </div>

          {#if sources.length === 1}
            <p class="text-[11px] text-slate-400">
              可继续拖入文件作为排除表 / 词频源 / 读音源 / 单字码表 / 字集
            </p>
          {/if}
        </section>

        <hr class="border-slate-200 dark:border-slate-800" />

        <!-- 2. 目标输出格式（首屏完整可见） -->
        <section class="space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              2. 目标输出格式
            </span>
            <div class="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                class="text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
                onclick={() => onTabChange('clean')}
              >
                清洗{activeCleanCount > 0 ? `(${activeCleanCount})` : ''}
              </button>
              <span class="text-slate-300 dark:text-slate-700">·</span>
              <button
                type="button"
                class={`hover:text-indigo-600 dark:hover:text-indigo-400 ${
                  formatLink.status === 'needs_recode'
                    ? 'font-medium text-amber-600 dark:text-amber-400'
                    : reencodeBadge
                      ? 'font-medium text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
                onclick={() => onTabChange('reencode')}
              >
                {reencodeBadge
                  ? options.reencode.mode === 'shuangpin'
                    ? activeShuangpinName
                    : reencodeBadge
                  : '重编码'}
              </button>
            </div>
          </div>

          <FormatPicker value={exportFormatId} onChange={onFormatChange} />

          {#if exportFormatId === 'custom_text'}
            <div class="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/60 px-2.5 py-1.5 text-xs dark:border-indigo-900 dark:bg-indigo-950/40">
              <span class="truncate font-mono text-indigo-800 dark:text-indigo-200">
                {(customExportOptions.lineTemplate ?? '{word}\t{code}\t{freq}').replace(/\t/g, '\\t')}
              </span>
              <button
                type="button"
                class="ui-btn h-7 shrink-0 px-2 text-xs"
                onclick={() => (customModalOpen = true)}
              >
                <SlidersHorizontal class="h-3 w-3" />
                编辑模板
              </button>
            </div>
          {:else if selectedFmtMeta}
            <p class="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              {selectedFmtMeta.description}
            </p>
          {/if}

          <!-- 带扩展名后缀提示的文件名输入 -->
          <label class="block space-y-1">
            <span class="text-[11.5px] text-slate-500">导出文件名</span>
            <div class="flex items-stretch">
              <input
                type="text"
                class="ui-input h-8 min-w-0 flex-1 rounded-r-none border-r-0 text-xs"
                value={exportFilename}
                oninput={(e) => onFilenameChange(e.currentTarget.value)}
                placeholder="dictx-export"
              />
              <span class="inline-flex h-8 shrink-0 items-center rounded-r-lg border border-slate-300 bg-slate-100 px-2 font-mono text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                {primaryExt}
              </span>
            </div>
          </label>

          <!-- 按需折叠的格式专属参数与编码/换行符设置（保持首屏清爽） -->
          {#if hasFormatSpecificOptions || supportsTextEncodingOpts}
            <details class="ui-accordion group rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/60">
              <summary class="flex cursor-pointer items-center justify-between px-2.5 py-2 text-xs font-medium text-slate-600 select-none dark:text-slate-300">
                <span class="flex items-center gap-1.5">
                  <ChevronDown class="h-3.5 w-3.5 text-slate-400 transition-transform group-open:rotate-180" />
                  导出细节选项
                </span>
                <span class="font-mono text-[11px] font-normal text-slate-400">
                  {supportsTextEncodingOpts ? `${defaultEncLabel} · ${defaultEolLabel}` : '引擎参数'}
                </span>
              </summary>

              <div class="space-y-2.5 border-t border-slate-100 p-2.5 text-xs dark:border-slate-800">
                {#if exportFormatId === 'rime_pinyin' || exportFormatId === 'rime_wubi'}
                  <label class="flex items-center justify-between gap-2">
                    <span class="shrink-0 text-slate-500">YAML sort 头</span>
                    <select
                      class="ui-select h-7 w-40 text-xs"
                      value={formatExportOptions.rimeSortMode}
                      onchange={(e) =>
                        patchFormatExport({
                          rimeSortMode: e.currentTarget.value as 'by_weight' | 'original',
                        })}
                    >
                      <option value="by_weight">by_weight (词频)</option>
                      <option value="original">original (原序)</option>
                    </select>
                  </label>
                  <label class="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      class="h-3.5 w-3.5 rounded"
                      checked={formatExportOptions.rimeIncludeFreq}
                      onchange={(e) =>
                        patchFormatExport({ rimeIncludeFreq: e.currentTarget.checked })}
                    />
                    <span>输出第三列词频权重</span>
                  </label>
                  {#if formatExportOptions.rimeIncludeFreq}
                    <label class="flex items-center justify-between gap-2">
                      <span class="shrink-0 text-slate-500">词频尺度</span>
                      <select
                        class="ui-select h-7 w-40 text-xs"
                        value={formatExportOptions.rimeFreqScale}
                        onchange={(e) =>
                          patchFormatExport({
                            rimeFreqScale:
                              e.currentTarget.value as FormatExportOptions['rimeFreqScale'],
                          })}
                      >
                        <option value="keep">保持原始数值</option>
                        <option value="scale_100k">缩放至 10 万基准</option>
                        <option value="scale_1m">缩放至 100 万基准</option>
                      </select>
                    </label>
                  {/if}
                {:else if exportFormatId === 'ms_wubi_lex'}
                  <label class="flex items-center justify-between gap-2">
                    <span class="shrink-0 text-slate-500">倒序优先级</span>
                    <select
                      class="ui-select h-7 w-44 text-xs"
                      value={formatExportOptions.mswbPriorityMode}
                      onchange={(e) =>
                        patchFormatExport({
                          mswbPriorityMode:
                            e.currentTarget.value as FormatExportOptions['mswbPriorityMode'],
                        })}
                    >
                      <option value="invertFreq">词频反演（高频靠前）</option>
                      <option value="byOrder">按同码顺位递增 (1,2...)</option>
                      <option value="preserveRaw">保留原 .lex 优先级</option>
                    </select>
                  </label>
                {:else if exportFormatId === 'gboard_zip'}
                  <label class="flex items-center justify-between gap-2">
                    <span class="shrink-0 text-slate-500">语言标签</span>
                    <select
                      class="ui-select h-7 w-40 text-xs"
                      value={formatExportOptions.gboardLocaleMode}
                      onchange={(e) =>
                        patchFormatExport({
                          gboardLocaleMode: e.currentTarget.value as 'preserve' | 'override',
                        })}
                    >
                      <option value="preserve">保留逐条原标签</option>
                      <option value="override">统一覆写为默认</option>
                    </select>
                  </label>
                  <label class="flex items-center justify-between gap-2">
                    <span class="shrink-0 text-slate-500">默认语言</span>
                    <select
                      class="ui-select h-7 w-40 text-xs"
                      value={formatExportOptions.gboardLocale}
                      onchange={(e) =>
                        patchFormatExport({
                          gboardLocale:
                            e.currentTarget.value as FormatExportOptions['gboardLocale'],
                        })}
                    >
                      <option value="zh-CN">zh-CN（简体中文）</option>
                      <option value="zh-TW">zh-TW（繁体中文）</option>
                      <option value="">留空（全部语言）</option>
                      <option value="auto">按汉字自动判断</option>
                    </select>
                  </label>
                {:else if exportFormatId === 'wetype_leveldb'}
                  <label class="flex items-center justify-between gap-2">
                    <span class="shrink-0 text-slate-500">目标平台</span>
                    <select
                      class="ui-select h-7 w-44 text-xs"
                      value={formatExportOptions.wetypeVariant}
                      onchange={(e) =>
                        patchFormatExport({
                          wetypeVariant: e.currentTarget.value as 'windows' | 'macos',
                        })}
                    >
                      <option value="windows">Windows（DictDir2/v5）</option>
                      <option value="macos">macOS（userDict/v5）</option>
                    </select>
                  </label>
                  <p class="text-[11px] leading-relaxed text-slate-400">
                    导出为标准 LevelDB 目录压缩包（含 CURRENT / MANIFEST / .log），请退出微信输入法后解压替换账户目录。
                  </p>
                {:else if exportFormatId === 'sogou_scel' || exportFormatId === 'qq_qcel'}
                  <label class="flex items-center justify-between gap-2">
                    <span class="shrink-0 text-slate-500">表外音节</span>
                    <select
                      class="ui-select h-7 w-44 text-xs"
                      value={formatExportOptions.scelUnknownSyllable}
                      onchange={(e) =>
                        patchFormatExport({
                          scelUnknownSyllable: e.currentTarget.value as 'phrase' | 'skip',
                        })}
                    >
                      <option value="phrase">自动写入原生短语区</option>
                      <option value="skip">严格跳过表外词条</option>
                    </select>
                  </label>
                  <label class="flex items-center justify-between gap-2">
                    <span class="shrink-0 text-slate-500">词库名称</span>
                    <input
                      type="text"
                      class="ui-input h-7 w-44 px-2 text-xs"
                      placeholder={primaryDocMeta?.title || 'dictx 导出词库'}
                      value={formatExportOptions.scelDictName ?? ''}
                      oninput={(e) =>
                        patchFormatExport({ scelDictName: e.currentTarget.value || undefined })}
                    />
                  </label>
                {:else if exportFormatId === 'ms_udp'}
                  <label class="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      class="h-3.5 w-3.5 rounded"
                      checked={formatExportOptions.msudpAutoRank}
                      onchange={(e) => patchFormatExport({ msudpAutoRank: e.currentTarget.checked })}
                    />
                    <span>同码冲突时自动顺延候位（1~9 防覆盖）</span>
                  </label>
                {:else if exportFormatId === 'apple_plist'}
                  <label class="flex items-center justify-between gap-2">
                    <span class="shrink-0 text-slate-500">重复触发码</span>
                    <select
                      class="ui-select h-7 w-40 text-xs"
                      value={formatExportOptions.macPlistDuplicateMode}
                      onchange={(e) =>
                        patchFormatExport({
                          macPlistDuplicateMode:
                            e.currentTarget.value as FormatExportOptions['macPlistDuplicateMode'],
                        })}
                    >
                      <option value="keepMaxFreq">去重保留高频/靠前</option>
                      <option value="keepFirst">去重保留首条</option>
                      <option value="keepAll">原样保留（可能覆盖）</option>
                    </select>
                  </label>
                {:else if exportFormatId === 'duoduo_txt'}
                  <label class="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      class="h-3.5 w-3.5 rounded"
                      checked={formatExportOptions.duoduoIncludeFreq}
                      onchange={(e) =>
                        patchFormatExport({ duoduoIncludeFreq: e.currentTarget.checked })}
                    />
                    <span>输出第三列词频（词\t码\t频）</span>
                  </label>
                {:else if exportFormatId === 'baidu_txt'}
                  <label class="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      class="h-3.5 w-3.5 rounded"
                      checked={formatExportOptions.baiduTrailingApostrophe}
                      onchange={(e) =>
                        patchFormatExport({ baiduTrailingApostrophe: e.currentTarget.checked })}
                    />
                    <span>拼音末尾附带撇号 '（百度官方规范）</span>
                  </label>
                {:else if exportFormatId === 'sogou_phrase'}
                  <label class="flex items-center justify-between gap-2">
                    <span class="text-slate-500">短语行格式</span>
                    <select
                      class="ui-select h-7 w-44 text-xs"
                      value={formatExportOptions.userPhraseStyle}
                      onchange={(e) =>
                        patchFormatExport({
                          userPhraseStyle: e.currentTarget.value as
                            | 'code_rank_eq_word'
                            | 'word_code_rank',
                        })}
                    >
                      <option value="code_rank_eq_word">编码,候位=词条（搜狗/QQ）</option>
                      <option value="word_code_rank">词条,编码,候位（逗号）</option>
                    </select>
                  </label>
                {/if}

                {#if supportsTextEncodingOpts}
                  <div class="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                    <label class="space-y-1">
                      <span class="text-[11px] text-slate-500">文件编码</span>
                      <select
                        class="ui-select h-7 w-full text-xs"
                        value={formatExportOptions.textEncoding}
                        onchange={(e) =>
                          patchFormatExport({
                            textEncoding:
                              e.currentTarget.value as FormatExportOptions['textEncoding'],
                          })}
                      >
                        <option value="formatDefault">默认 ({defaultEncLabel})</option>
                        <option value="utf-8">UTF-8</option>
                        <option value="utf-8-bom">UTF-8 BOM</option>
                        <option value="utf-16le">UTF-16 LE</option>
                      </select>
                    </label>
                    <label class="space-y-1">
                      <span class="text-[11px] text-slate-500">换行符</span>
                      <select
                        class="ui-select h-7 w-full text-xs"
                        value={
                          formatExportOptions.textLineEnding === 'formatDefault'
                            ? 'default'
                            : formatExportOptions.textLineEnding === '\r\n'
                              ? 'crlf'
                              : 'lf'
                        }
                        onchange={(e) => {
                          const v = e.currentTarget.value;
                          patchFormatExport({
                            textLineEnding:
                              v === 'default' ? 'formatDefault' : v === 'crlf' ? '\r\n' : '\n',
                          });
                        }}
                      >
                        <option value="default">默认 ({defaultEolLabel})</option>
                        <option value="lf">LF (\n)</option>
                        <option value="crlf">CRLF (\r\n)</option>
                      </select>
                    </label>
                  </div>
                {/if}
              </div>
            </details>
          {/if}

          {#if needsRankTip}
            <div class="flex items-center justify-between gap-2 rounded-lg bg-indigo-50/80 px-2.5 py-1.5 text-xs text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
              <span>存在重码，建议开启同码候位排序</span>
              <button
                type="button"
                class="shrink-0 rounded bg-indigo-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-indigo-500"
                onclick={() => patch({ rankMode: 'autoByCode' })}
              >
                开启
              </button>
            </div>
          {/if}

          <!-- 格式编码不兼容快捷提示（当没有更细的 Preflight 诊断卡时兜底显示） -->
          {#if formatLink.status === 'needs_recode' && (!exportPreview || exportPreview.diagnostics.length === 0)}
            <div class="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/85 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              <div class="flex items-start gap-1.5">
                <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div class="font-medium leading-snug">{formatLink.headline}</div>
              </div>
              {#if formatLink.primaryAction || formatLink.secondaryAction}
                <div class="flex flex-wrap gap-1.5 pl-5">
                  {#if formatLink.primaryAction}
                    <button
                      type="button"
                      class="rounded bg-amber-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-amber-700"
                      onclick={() =>
                        onOptionsChange({
                          ...options,
                          reencode: { ...options.reencode, ...formatLink.primaryAction!.patch },
                        })}
                    >
                      {formatLink.primaryAction.label}
                    </button>
                  {/if}
                  {#if formatLink.secondaryAction}
                    <button
                      type="button"
                      class="rounded border border-amber-300 bg-white/80 px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-white dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200"
                      onclick={() =>
                        onOptionsChange({
                          ...options,
                          reencode: { ...options.reencode, ...formatLink.secondaryAction!.patch },
                        })}
                    >
                      {formatLink.secondaryAction.label}
                    </button>
                  {/if}
                </div>
              {/if}
            </div>
          {/if}

          <!-- 导出前真实 Preflight 体检诊断（支持点击在右侧表格定位异常行 + 一键智能桥接修复） -->
          {#if exportPreview && exportPreview.diagnostics.length > 0}
            <div class="space-y-1.5">
              {#each exportPreview.diagnostics as diag (diag.id)}
                <div
                  class={`space-y-1.5 rounded-lg border px-2.5 py-2 text-xs ${
                    diag.severity === 'error'
                      ? 'border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200'
                      : diag.severity === 'warn'
                        ? 'border-amber-200 bg-amber-50/80 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200'
                        : 'border-sky-200 bg-sky-50/80 text-sky-800 dark:border-sky-900/70 dark:bg-sky-950/40 dark:text-sky-200'
                  }`}
                >
                  <div class="flex items-start gap-1.5">
                    {#if diag.severity === 'info'}
                      <Info class="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {:else}
                      <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {/if}
                    <div class="min-w-0 flex-1 space-y-0.5">
                      <div class="leading-snug font-medium">{diag.title}</div>
                      <p class="text-[11px] leading-snug opacity-85">{diag.detail}</p>
                    </div>
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5 pl-5">
                    {#if diag.hasRows}
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 rounded bg-white/80 px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-300/80 hover:bg-white dark:bg-slate-900/80 dark:text-slate-200 dark:ring-slate-700"
                        onclick={() => onInspectDiagnostic(diag)}
                      >
                        <Search class="h-3 w-3" />
                        定位 {diag.count} 条
                      </button>
                    {/if}
                    {#if diag.actionKind && diag.actionLabel}
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-500"
                        onclick={() => onRunDiagnosticAction(diag)}
                      >
                        <Sparkles class="h-3 w-3" />
                        {diag.actionLabel}
                      </button>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </section>
      </div>
    {:else if activeTab === 'clean'}
      <CleanTab
        {options}
        {stats}
        {sources}
        {customCharset}
        targetSupportsRank={formatLink.targetSupportsRank}
        {onOptionsChange}
        {onUploadCustomCharset}
      />
    {:else}
      <ReencodeTab
        {options}
        link={formatLink}
        {sources}
        {customCharTable}
        {customShuangpinMaps}
        {onOptionsChange}
        {onOpenShuangpinEditor}
        {onUploadCharTable}
      />
    {/if}
  </div>

  <!-- 底部固定导出按钮 -->
  <div class="shrink-0 border-t border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
    <button
      type="button"
      class="ui-btn ui-btn-primary h-9.5 w-full text-[13.5px] font-semibold"
      disabled={exporting || running || exportCount === 0}
      onclick={onExport}
    >
      <Download class="h-4 w-4" />
      {#if exporting}
        正在生成导出文件...
      {:else if running}
        正在处理词库...
      {:else}
        导出下载（{exportCount.toLocaleString()} 条{skippedCount > 0 ? ` · 跳过 ${skippedCount}` : ''}）
      {/if}
    </button>
  </div>
</aside>

<!-- 自定义导出模板弹窗 -->
<Modal
  open={customModalOpen}
  title="自定义纯文本导出模板"
  subtitle={'支持行模板（如 {code},{rank}={word}）与按列分隔模式，附实时样例预览'}
  onClose={() => (customModalOpen = false)}
>
  <CustomFormatBuilder
    direction="export"
    value={customExportOptions}
    onChange={onCustomExportChange}
  />
  {#snippet footer()}
    <button type="button" class="ui-btn ui-btn-primary" onclick={() => (customModalOpen = false)}>
      完成
    </button>
  {/snippet}
</Modal>
