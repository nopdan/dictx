<script lang="ts">
import { ChevronDown, FileUp, Plus, RotateCcw, Trash2 } from 'lucide-svelte';
import {
  type ConvertFilterOptions,
  type ConvertNormalizeOptions,
  type ConvertOptions,
  type ConvertStats,
  createDefaultFilterOptions,
  createDefaultNormalizeOptions,
  type RegexFilterRule,
} from '../core/convert.ts';
import { OPENCC_MODES } from '../opencc.ts';
import type { CustomCharsetMeta, SourceFileMeta } from '../worker/protocol.ts';
import SegmentedControl from './SegmentedControl.svelte';

interface Props {
  options: ConvertOptions;
  stats: ConvertStats | null;
  sources: SourceFileMeta[];
  customCharset: CustomCharsetMeta | null;
  targetSupportsRank: boolean;
  onOptionsChange: (next: ConvertOptions) => void;
  onUploadCustomCharset: (file: File) => void;
}

let {
  options,
  stats,
  sources,
  customCharset,
  targetSupportsRank,
  onOptionsChange,
  onUploadCustomCharset,
}: Props = $props();

let customCharsetInput: HTMLInputElement | undefined = $state();

const inlineCharsetSources = $derived(sources.filter((s) => s.role === 'charset'));
const drops = $derived(stats?.stageDrops);
const filterDropTotal = $derived((drops?.filteredWord ?? 0) + (drops?.filteredCode ?? 0));

const wordLenInvalid = $derived(
  options.minWordLen !== undefined &&
    options.maxWordLen !== undefined &&
    options.minWordLen > options.maxWordLen,
);
const freqInvalid = $derived(
  options.filters.minFreq !== undefined &&
    options.filters.maxFreq !== undefined &&
    options.filters.minFreq > options.filters.maxFreq,
);
const codeLenInvalid = $derived(
  options.filters.minCodeLen !== undefined &&
    options.filters.maxCodeLen !== undefined &&
    options.filters.minCodeLen > options.filters.maxCodeLen,
);

const activeRegexCount = $derived(
  options.filters.regexRules.filter((r) => r.enabled && r.pattern.length > 0).length,
);

const sortHint = $derived.by(() => {
  switch (options.sortBy) {
    case 'code':
      return '按编码升序，同码按词频降序';
    case 'freq-desc':
      return '按词频降序，同频按编码升序';
    case 'wordLen':
      return '按字数升序，同字数按词频降序';
    default:
      return '保持导入时的原始顺序';
  }
});

function patch(partial: Partial<ConvertOptions>) {
  onOptionsChange({ ...options, ...partial });
}

function patchFilters(partial: Partial<ConvertFilterOptions>) {
  onOptionsChange({
    ...options,
    filters: { ...options.filters, ...partial },
  });
}

function patchNormalize(partial: Partial<ConvertNormalizeOptions>) {
  onOptionsChange({
    ...options,
    normalize: { ...options.normalize, ...partial },
  });
}

function resetCleanOptions() {
  onOptionsChange({
    ...options,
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
  });
}

function addRegexRule() {
  const nextRule: RegexFilterRule = {
    id: `re_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    enabled: true,
    target: 'word',
    action: 'exclude',
    pattern: '',
    replacement: '',
  };
  patchFilters({ regexRules: [...options.filters.regexRules, nextRule] });
}

function updateRegexRule(id: string, p: Partial<RegexFilterRule>) {
  patchFilters({
    regexRules: options.filters.regexRules.map((r) => (r.id === id ? { ...r, ...p } : r)),
  });
}

function removeRegexRule(id: string) {
  patchFilters({
    regexRules: options.filters.regexRules.filter((r) => r.id !== id),
  });
}

function parseOptionalInt(raw: string, minVal = 0): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const n = Number(t);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(minVal, Math.floor(n));
}
</script>

<div class="space-y-4">
  <div class="flex items-center justify-between">
    <span class="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
      按执行顺序整理词条与词频
    </span>
    <button
      type="button"
      class="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
      title="恢复默认清洗选项"
      onclick={resetCleanOptions}
    >
      <RotateCcw class="h-3 w-3" />
      重置清洗
    </button>
  </div>

  <!-- 1. 去重与文本规范 -->
  <section class="space-y-2.5 rounded-xl border border-slate-200/90 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60">
    <div class="flex items-center justify-between">
      <h3 class="text-xs font-semibold text-slate-700 dark:text-slate-200">1. 去重与文本规范</h3>
      {#if (drops?.deduped ?? 0) > 0}
        <span class="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          去重 −{drops!.deduped.toLocaleString()}
        </span>
      {/if}
    </div>

    <div class="space-y-1">
      <span class="text-[11.5px] text-slate-500">去重方式</span>
      <SegmentedControl
        ariaLabel="去重方式"
        value={options.dedupe}
        options={[
          { value: 'word+code', label: '词 + 编码' },
          { value: 'word', label: '仅按词条' },
          { value: 'none', label: '不去重' },
        ]}
        onChange={(v) => patch({ dedupe: v })}
      />
    </div>

    {#if options.dedupe !== 'none'}
      <label class="flex items-center justify-between gap-2 text-xs">
        <span class="shrink-0 text-slate-500">重复项词频处理</span>
        <select
          class="ui-select h-8 w-44 text-xs"
          value={options.dedupeKeep}
          onchange={(e) =>
            patch({ dedupeKeep: e.currentTarget.value as ConvertOptions['dedupeKeep'] })}
        >
          <option value="maxFreq">保留最高词频</option>
          <option value="sumFreq">累加合并词频</option>
          <option value="first">保留首条出现</option>
          <option value="last">保留末条出现</option>
        </select>
      </label>
    {/if}

    <label class="flex items-center justify-between gap-2 text-xs">
      <span class="shrink-0 text-slate-500">繁简转换</span>
      <select
        class="ui-select h-8 w-44 text-xs"
        value={options.opencc}
        onchange={(e) => patch({ opencc: e.currentTarget.value as ConvertOptions['opencc'] })}
      >
        <option value="">不转换</option>
        {#each OPENCC_MODES as m (m.id)}
          <option value={m.id}>{m.label}</option>
        {/each}
      </select>
    </label>

    <div class="space-y-1 pt-0.5">
      <span class="text-[11.5px] text-slate-500">文本规范化</span>
      <div class="flex flex-wrap gap-1.5">
        <button
          type="button"
          class={`ui-toggle-chip ${options.normalize.trimWord ? 'ui-toggle-chip-active' : ''}`}
          aria-pressed={options.normalize.trimWord}
          onclick={() => patchNormalize({ trimWord: !options.normalize.trimWord })}
        >
          去首尾空白
        </button>
        <button
          type="button"
          class={`ui-toggle-chip ${options.normalize.fullWidthToHalf ? 'ui-toggle-chip-active' : ''}`}
          aria-pressed={options.normalize.fullWidthToHalf}
          onclick={() => patchNormalize({ fullWidthToHalf: !options.normalize.fullWidthToHalf })}
        >
          全角转半角
        </button>
        <button
          type="button"
          class={`ui-toggle-chip ${options.normalize.lowercaseCode ? 'ui-toggle-chip-active' : ''}`}
          aria-pressed={options.normalize.lowercaseCode}
          onclick={() => patchNormalize({ lowercaseCode: !options.normalize.lowercaseCode })}
        >
          编码转小写
        </button>
      </div>
    </div>
  </section>

  <!-- 2. 筛选与过滤 -->
  <section class="space-y-2.5 rounded-xl border border-slate-200/90 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60">
    <div class="flex items-center justify-between">
      <h3 class="text-xs font-semibold text-slate-700 dark:text-slate-200">2. 筛选与过滤</h3>
      {#if filterDropTotal > 0}
        <span class="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          过滤 −{filterDropTotal.toLocaleString()}
        </span>
      {/if}
    </div>

    <!-- 快捷开关胶囊 -->
    <div class="flex flex-wrap gap-1.5">
      <button
        type="button"
        class={`ui-toggle-chip ${options.onlyCharset8105 ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.onlyCharset8105}
        onclick={() => patch({ onlyCharset8105: !options.onlyCharset8105 })}
      >
        通规 8105 字
      </button>
      <button
        type="button"
        class={`ui-toggle-chip ${options.filters.onlyHan ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.filters.onlyHan}
        onclick={() => patchFilters({ onlyHan: !options.filters.onlyHan })}
      >
        仅纯汉字
      </button>
      <button
        type="button"
        class={`ui-toggle-chip ${options.dropEmptyCode ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.dropEmptyCode}
        onclick={() => patch({ dropEmptyCode: !options.dropEmptyCode })}
      >
        过滤空编码
      </button>
      <button
        type="button"
        class={`ui-toggle-chip ${options.filters.dropEnglish ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.filters.dropEnglish}
        onclick={() => patchFilters({ dropEnglish: !options.filters.dropEnglish })}
      >
        去英文
      </button>
      <button
        type="button"
        class={`ui-toggle-chip ${options.filters.dropNumbers ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.filters.dropNumbers}
        onclick={() => patchFilters({ dropNumbers: !options.filters.dropNumbers })}
      >
        去数字
      </button>
      <button
        type="button"
        class={`ui-toggle-chip ${options.filters.dropPunctuation ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.filters.dropPunctuation}
        onclick={() => patchFilters({ dropPunctuation: !options.filters.dropPunctuation })}
      >
        去标点
      </button>
      <button
        type="button"
        class={`ui-toggle-chip ${options.filters.dropSpaces ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.filters.dropSpaces}
        onclick={() => patchFilters({ dropSpaces: !options.filters.dropSpaces })}
      >
        去空白
      </button>
      <button
        type="button"
        class={`ui-toggle-chip ${options.filters.firstCharHan ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.filters.firstCharHan}
        onclick={() => patchFilters({ firstCharHan: !options.filters.firstCharHan })}
      >
        首字汉字
      </button>
      <button
        type="button"
        class={`ui-toggle-chip ${options.filters.onlyAlphaCode ? 'ui-toggle-chip-active' : ''}`}
        aria-pressed={options.filters.onlyAlphaCode}
        onclick={() => patchFilters({ onlyAlphaCode: !options.filters.onlyAlphaCode })}
      >
        纯字母编码
      </button>
    </div>

    <!-- 数值区间 2×2 -->
    <div class="grid grid-cols-2 gap-2 pt-1 text-xs">
      <label class="space-y-1">
        <span class="text-[11.5px] text-slate-500">字数范围</span>
        <div class="flex items-center gap-1">
          <input
            type="text"
            inputmode="numeric"
            class={`ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs ${wordLenInvalid ? 'border-rose-400' : ''}`}
            placeholder="最少"
            value={options.minWordLen ?? ''}
            oninput={(e) => patch({ minWordLen: parseOptionalInt(e.currentTarget.value, 1) })}
          />
          <span class="text-slate-400">~</span>
          <input
            type="text"
            inputmode="numeric"
            class={`ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs ${wordLenInvalid ? 'border-rose-400' : ''}`}
            placeholder="不限"
            value={options.maxWordLen ?? ''}
            oninput={(e) => patch({ maxWordLen: parseOptionalInt(e.currentTarget.value, 1) })}
          />
        </div>
      </label>

      <label class="space-y-1">
        <span class="text-[11.5px] text-slate-500">编码长度</span>
        <div class="flex items-center gap-1">
          <input
            type="text"
            inputmode="numeric"
            class={`ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs ${codeLenInvalid ? 'border-rose-400' : ''}`}
            placeholder="最短"
            value={options.filters.minCodeLen ?? ''}
            oninput={(e) => patchFilters({ minCodeLen: parseOptionalInt(e.currentTarget.value, 1) })}
          />
          <span class="text-slate-400">~</span>
          <input
            type="text"
            inputmode="numeric"
            class={`ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs ${codeLenInvalid ? 'border-rose-400' : ''}`}
            placeholder="不限"
            value={options.filters.maxCodeLen ?? ''}
            oninput={(e) => patchFilters({ maxCodeLen: parseOptionalInt(e.currentTarget.value, 1) })}
          />
        </div>
      </label>

      <label class="space-y-1">
        <span class="text-[11.5px] text-slate-500">词频范围</span>
        <div class="flex items-center gap-1">
          <input
            type="text"
            inputmode="numeric"
            class={`ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs ${freqInvalid ? 'border-rose-400' : ''}`}
            placeholder="最低"
            value={options.filters.minFreq ?? ''}
            oninput={(e) => patchFilters({ minFreq: parseOptionalInt(e.currentTarget.value, 0) })}
          />
          <span class="text-slate-400">~</span>
          <input
            type="text"
            inputmode="numeric"
            class={`ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs ${freqInvalid ? 'border-rose-400' : ''}`}
            placeholder="不限"
            value={options.filters.maxFreq ?? ''}
            oninput={(e) => patchFilters({ maxFreq: parseOptionalInt(e.currentTarget.value, 0) })}
          />
        </div>
      </label>

      <div class="space-y-1">
        <span class="text-[11.5px] text-slate-500">词频截取 (Top)</span>
        <div class="flex items-center gap-1">
          <input
            type="text"
            inputmode="numeric"
            class="ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs"
            placeholder="前%"
            title="按词频降序保留前 N%"
            value={options.filters.topPercent ?? ''}
            oninput={(e) => {
              const v = parseOptionalInt(e.currentTarget.value, 1);
              patchFilters({ topPercent: v !== undefined ? Math.min(100, v) : undefined });
            }}
          />
          <input
            type="text"
            inputmode="numeric"
            class="ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs"
            placeholder="前N条"
            title="按词频降序保留前 N 条"
            value={options.filters.topCount ?? ''}
            oninput={(e) => patchFilters({ topCount: parseOptionalInt(e.currentTarget.value, 1) })}
          />
        </div>
      </div>
    </div>

    {#if wordLenInvalid || freqInvalid || codeLenInvalid}
      <p class="text-[11.5px] text-rose-600 dark:text-rose-400">
        范围下限大于上限，当前筛选结果将为空
      </p>
    {/if}

    <!-- 次级折叠：自定义字集与正则 -->
    <details
      class="ui-accordion group rounded-lg border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40"
      open={options.filters.useCustomCharset || activeRegexCount > 0}
    >
      <summary class="flex cursor-pointer items-center justify-between px-2.5 py-2 text-xs font-medium text-slate-600 select-none dark:text-slate-300">
        <span class="flex items-center gap-1.5">
          <ChevronDown class="h-3.5 w-3.5 text-slate-400 transition-transform group-open:rotate-180" />
          自定义字集与正则规则
        </span>
        {#if options.filters.useCustomCharset || activeRegexCount > 0 || inlineCharsetSources.length > 0}
          <span class="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10.5px] font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            {(options.filters.useCustomCharset || inlineCharsetSources.length > 0 ? 1 : 0) + activeRegexCount} 项生效
          </span>
        {/if}
      </summary>

      <div class="space-y-3 border-t border-slate-200/80 p-2.5 text-xs dark:border-slate-800">
        <!-- 自定义字集白名单 -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <label class="flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                class="h-3.5 w-3.5 rounded"
                checked={options.filters.useCustomCharset || inlineCharsetSources.length > 0}
                disabled={inlineCharsetSources.length > 0}
                onchange={(e) => patchFilters({ useCustomCharset: e.currentTarget.checked })}
              />
              <span>自定义字集白名单</span>
            </label>
            <button
              type="button"
              class="ui-btn h-6 px-2 text-[11px]"
              onclick={() => customCharsetInput?.click()}
            >
              <FileUp class="h-3 w-3" />
              {customCharset ? '更换' : '上传字表'}
            </button>
            <input
              bind:this={customCharsetInput}
              type="file"
              class="hidden"
              onchange={(e) => {
                const f = e.currentTarget.files?.[0];
                if (f) onUploadCustomCharset(f);
                e.currentTarget.value = '';
              }}
            />
          </div>
          {#if inlineCharsetSources.length > 0}
            <p class="text-[11px] text-emerald-700 dark:text-emerald-300">
              已绑定词源中的字集表：{inlineCharsetSources.map((s) => s.name).join('、')}
            </p>
          {:else if customCharset}
            <p class="text-[11px] text-indigo-600 dark:text-indigo-400">
              {customCharset.name}（{customCharset.charCount.toLocaleString()} 字）
            </p>
          {/if}
        </div>

        <!-- 正则规则 -->
        <div class="space-y-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
          <div class="flex items-center justify-between">
            <span class="text-slate-500">正则过滤 / 替换</span>
            <button
              type="button"
              class="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              onclick={addRegexRule}
            >
              <Plus class="h-3 w-3" />
              添加规则
            </button>
          </div>

          {#if options.filters.regexRules.length === 0}
            <p class="text-[11px] text-slate-400">
              支持按正则排除、保留或替换词条与编码内容。
            </p>
          {:else}
            <div class="space-y-1.5">
              {#each options.filters.regexRules as rule (rule.id)}
                <div class="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-950/70">
                  <div class="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      class="h-3.5 w-3.5 shrink-0 rounded"
                      checked={rule.enabled}
                      onchange={(e) => updateRegexRule(rule.id, { enabled: e.currentTarget.checked })}
                    />
                    <select
                      class="ui-select h-7 w-18 text-[11.5px]"
                      value={rule.target}
                      onchange={(e) =>
                        updateRegexRule(rule.id, {
                          target: e.currentTarget.value as 'word' | 'code',
                        })}
                    >
                      <option value="word">词条</option>
                      <option value="code">编码</option>
                    </select>
                    <select
                      class="ui-select h-7 flex-1 text-[11.5px]"
                      value={rule.action}
                      onchange={(e) =>
                        updateRegexRule(rule.id, {
                          action: e.currentTarget.value as 'exclude' | 'include' | 'replace',
                        })}
                    >
                      <option value="exclude">匹配则排除</option>
                      <option value="include">仅保留匹配</option>
                      <option value="replace">正则替换</option>
                    </select>
                    <button
                      type="button"
                      class="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                      aria-label="删除正则规则"
                      onclick={() => removeRegexRule(rule.id)}
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <input
                      type="text"
                      class="ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs"
                      placeholder="正则表达式，如 ^[0-9]+$"
                      value={rule.pattern}
                      oninput={(e) => updateRegexRule(rule.id, { pattern: e.currentTarget.value })}
                    />
                    {#if rule.action === 'replace'}
                      <input
                        type="text"
                        class="ui-input h-7 w-22 px-2 font-mono text-xs"
                        placeholder="替换为"
                        value={rule.replacement ?? ''}
                        oninput={(e) =>
                          updateRegexRule(rule.id, { replacement: e.currentTarget.value })}
                      />
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      </div>
    </details>
  </section>

  <!-- 3. 排序与词频 -->
  <section class="space-y-2.5 rounded-xl border border-slate-200/90 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60">
    <h3 class="text-xs font-semibold text-slate-700 dark:text-slate-200">3. 排序与词频</h3>

    <div class="space-y-1">
      <span class="text-[11.5px] text-slate-500">排序规则</span>
      <SegmentedControl
        ariaLabel="排序规则"
        value={options.sortBy}
        options={[
          { value: 'none', label: '原序' },
          { value: 'code', label: '编码 ↑' },
          { value: 'freq-desc', label: '词频 ↓' },
          { value: 'wordLen', label: '字数 ↑' },
        ]}
        onChange={(v) => patch({ sortBy: v })}
      />
      <p class="text-[11px] text-slate-400">{sortHint}</p>
    </div>

    <div class="space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
      <span class="text-[11.5px] text-slate-500">词频批处理</span>
      <SegmentedControl
        ariaLabel="词频批处理"
        size="sm"
        value={options.normalize.freqMode}
        options={[
          { value: 'keep', label: '保持原样' },
          { value: 'fillMissing', label: '补默认值' },
          { value: 'setAll', label: '全设固定' },
          { value: 'clear', label: '清空' },
        ]}
        onChange={(v) => patchNormalize({ freqMode: v })}
      />
      {#if options.normalize.freqMode === 'fillMissing' || options.normalize.freqMode === 'setAll'}
        <label class="flex items-center justify-between gap-2 pt-0.5 text-xs">
          <span class="text-slate-500">默认词频值</span>
          <input
            type="text"
            inputmode="numeric"
            class="ui-input h-7 w-28 px-2 font-mono text-xs"
            value={options.normalize.defaultFreq}
            oninput={(e) =>
              patchNormalize({
                defaultFreq: parseOptionalInt(e.currentTarget.value, 0) ?? 1,
              })}
          />
        </label>
      {/if}
    </div>

    {#if targetSupportsRank || options.rankMode !== 'none'}
      <div class="space-y-1 border-t border-slate-100 pt-2.5 dark:border-slate-800">
        <div class="flex items-center justify-between">
          <span class="text-[11.5px] text-slate-500">候位（Rank）编排</span>
          {#if targetSupportsRank}
            <span class="text-[10.5px] text-indigo-600 dark:text-indigo-400">当前目标格式支持</span>
          {/if}
        </div>
        <SegmentedControl
          ariaLabel="候位编排"
          size="sm"
          value={options.rankMode}
          options={[
            { value: 'none', label: '保持原样' },
            { value: 'autoByCode', label: '同码顺延 (1,2...)' },
            { value: 'clear', label: '清空候位' },
          ]}
          onChange={(v) => patch({ rankMode: v })}
        />
      </div>
    {/if}
  </section>
</div>
