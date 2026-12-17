<script lang="ts">
import { Check, ChevronDown, Search, X } from 'lucide-svelte';
import type { FormatMeta } from '../formats/core/types.ts';
import { CODE_KIND_LABELS, getFormatSpec, listFormats } from '../formats/index.ts';

interface Props {
  value: string;
  onChange: (id: string) => void;
}

let { value, onChange }: Props = $props();

const QUICK_CHIPS = [
  { id: 'rime_pinyin', label: 'Rime 拼音' },
  { id: 'rime_wubi', label: 'Rime 形码' },
  { id: 'ms_wubi_lex', label: '微软五笔' },
  { id: 'ms_udp', label: '微软短语' },
  { id: 'gboard_zip', label: 'Gboard' },
  { id: 'sogou_scel', label: '搜狗细胞' },
] as const;

const GROUP_META: Array<{ key: FormatMeta['category']; label: string }> = [
  { key: 'pinyin', label: '拼音词库' },
  { key: 'wubi', label: '形码 / 码表' },
  { key: 'phrase', label: '短语与多平台' },
  { key: 'words', label: '纯词表' },
  { key: 'generic', label: '通用与自定义' },
];

const exportableFormats = listFormats().filter((f) => f.canExport);

const currentFormat = $derived(exportableFormats.find((f) => f.id === value));
const currentSpec = $derived(getFormatSpec(value));

const popoverId = 'dictx-export-format-picker';
let popoverEl: HTMLDivElement | undefined = $state();
let searchEl: HTMLInputElement | undefined = $state();
let query = $state('');

const groupedFormats = $derived.by(() => {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? exportableFormats.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.id.toLowerCase().includes(q) ||
          f.extensions.some((ext) => ext.toLowerCase().includes(q)) ||
          f.description.toLowerCase().includes(q),
      )
    : exportableFormats;

  return GROUP_META.map((g) => ({
    ...g,
    items: filtered.filter((f) => f.category === g.key),
  })).filter((g) => g.items.length > 0);
});

function selectFormat(id: string) {
  onChange(id);
  query = '';
  if (popoverEl?.matches(':popover-open')) {
    popoverEl.hidePopover();
  }
}

function handleToggle(e: ToggleEvent) {
  if (e.newState === 'open') {
    query = '';
    requestAnimationFrame(() => searchEl?.focus());
  }
}
</script>

<div class="space-y-2">
  <!-- 高频格式快捷切换 -->
  <div class="flex flex-wrap gap-1.5">
    {#each QUICK_CHIPS as chip (chip.id)}
      <button
        type="button"
        class={`ui-btn h-7 px-2.5 text-xs ${value === chip.id ? 'ui-btn-primary' : ''}`}
        onclick={() => onChange(chip.id)}
      >
        {chip.label}
      </button>
    {/each}
  </div>

  <!-- 全部格式分组搜索选择器（原生 Popover + Anchor Positioning） -->
  <button
    type="button"
    popovertarget={popoverId}
    class="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-2.5 text-left text-xs text-slate-900 transition hover:border-slate-400 focus-visible:border-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500/20 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
    aria-label="选择目标导出格式"
  >
    <span class="flex min-w-0 items-center gap-1.5 truncate">
      <span class="truncate font-medium text-slate-900 dark:text-slate-100">
        {currentFormat?.name ?? value}
      </span>
      {#if currentFormat}
        <span class="shrink-0 font-mono text-[11px] text-slate-400">
          {currentFormat.extensions[0]}
        </span>
      {/if}
    </span>
    <span class="flex shrink-0 items-center gap-1.5">
      <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        {CODE_KIND_LABELS[currentSpec.codeSpec.kind]}
      </span>
      <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
    </span>
  </button>

  <div
    bind:this={popoverEl}
    id={popoverId}
    popover="auto"
    ontoggle={handleToggle}
    class="format-picker-popover"
  >
    <div class="flex flex-col">
      <div class="border-b border-slate-200 p-2 dark:border-slate-800">
        <div class="relative">
          <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            bind:this={searchEl}
            type="text"
            class="ui-input h-8 w-full pr-7 pl-8 text-xs"
            placeholder={`搜索 ${exportableFormats.length} 种可导出格式（名称 / 后缀）...`}
            bind:value={query}
          />
          {#if query}
            <button
              type="button"
              class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
              aria-label="清空格式搜索"
              onclick={() => (query = '')}
            >
              <X class="h-3.5 w-3.5" />
            </button>
          {/if}
        </div>
      </div>

      <div class="max-h-[340px] space-y-2 overflow-y-auto p-2">
        {#if groupedFormats.length === 0}
          <div class="py-6 text-center text-xs text-slate-400">没有匹配「{query}」的格式</div>
        {:else}
          {#each groupedFormats as group (group.key)}
            <div class="space-y-0.5">
              <div class="px-2 py-1 text-[11px] font-semibold tracking-wide text-slate-400">
                {group.label}（{group.items.length}）
              </div>
              {#each group.items as fmt (fmt.id)}
                {@const spec = getFormatSpec(fmt.id)}
                {@const active = fmt.id === value}
                <button
                  type="button"
                  class={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
                  }`}
                  onclick={() => selectFormat(fmt.id)}
                >
                  <span class="flex min-w-0 items-center gap-1.5">
                    <span class="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {#if active}
                        <Check class="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      {/if}
                    </span>
                    <span class="truncate font-medium">{fmt.name}</span>
                    <span class="shrink-0 font-mono text-[10.5px] text-slate-400">
                      {fmt.extensions[0]}
                    </span>
                  </span>
                  <span class="shrink-0 text-[10.5px] text-slate-400">
                    {CODE_KIND_LABELS[spec.codeSpec.kind]}
                  </span>
                </button>
              {/each}
            </div>
          {/each}
        {/if}
      </div>
    </div>
  </div>
</div>
