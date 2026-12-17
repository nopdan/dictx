<script lang="ts">
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-svelte';
import {
  generateZeroInitialOverrides,
  parseSyllableMappingText,
  previewMapTableEntries,
  ZERO_INITIAL_SYLLABLES,
  type ZeroInitialStyle,
} from '../core/map-table.ts';
import type { MapTable } from '../core/types.ts';
import { LIBRARY_MAP_TABLES } from '../library/maps.ts';
import { cloneMapAsCustom, createBlankShuangpinMap } from '../shuangpin-storage.ts';
import Modal from './Modal.svelte';

interface Props {
  open: boolean;
  selectedId: string;
  customMaps: MapTable[];
  onClose: () => void;
  onChangeCustomMaps: (next: MapTable[]) => void;
  onSelectScheme: (id: string) => void;
}

let { open, selectedId, customMaps, onClose, onChangeCustomMaps, onSelectScheme }: Props = $props();

const BUILTIN_SCHEMES = LIBRARY_MAP_TABLES.filter((m) => m.mode === 'syllable');
const STANDARD_KEYS = [
  'q',
  'w',
  'e',
  'r',
  't',
  'y',
  'u',
  'i',
  'o',
  'p',
  'a',
  's',
  'd',
  'f',
  'g',
  'h',
  'j',
  'k',
  'l',
  ';',
  'z',
  'x',
  'c',
  'v',
  'b',
  'n',
  'm',
];

let activeId = $state('lib_map_xiaohe');
let activeTab = $state<'keys' | 'overrides' | 'preview'>('keys');
let newKeyChar = $state('');
let newOverrideSyl = $state('');
let newOverrideOut = $state('');
let previewFilter = $state<'all' | 'missing' | 'override' | 'multi'>('all');
let previewSearch = $state('');
let pasteBoxOpen = $state(false);
let pasteContent = $state('');
let statusMsg = $state('');
let errorMsg = $state('');
let jsonFileInput: HTMLInputElement | undefined = $state();

$effect(() => {
  if (open) {
    activeId = selectedId || 'lib_map_xiaohe';
    statusMsg = '';
    errorMsg = '';
  }
});

let allSchemes = $derived([...customMaps, ...BUILTIN_SCHEMES]);
let activeScheme = $derived(allSchemes.find((m) => m.id === activeId) ?? BUILTIN_SCHEMES[0]!);
let isCustom = $derived(customMaps.some((m) => m.id === activeScheme.id));

let allKeyList = $derived.by(() => {
  const keys = [...STANDARD_KEYS];
  for (const k of Object.keys(activeScheme.keyRules ?? {})) {
    if (!keys.includes(k)) keys.push(k);
  }
  return keys;
});

let overrideEntries = $derived(
  Object.entries(activeScheme.overrides ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
);

let previewRows = $derived(previewMapTableEntries(activeScheme));

let previewSummary = $derived.by(() => {
  let missing = 0;
  let multi = 0;
  let override = 0;
  for (const r of previewRows) {
    if (r.outputs.length === 0) missing++;
    if (r.outputs.length > 1) multi++;
    if (r.isOverride) override++;
  }
  return {
    total: previewRows.length,
    covered: previewRows.length - missing,
    missing,
    multi,
    override,
  };
});

let filteredPreviewRows = $derived.by(() => {
  const q = previewSearch.trim().toLowerCase();
  return previewRows.filter((r) => {
    if (previewFilter === 'missing' && r.outputs.length > 0) return false;
    if (previewFilter === 'override' && !r.isOverride) return false;
    if (previewFilter === 'multi' && r.outputs.length <= 1) return false;
    if (q && !r.input.includes(q) && !r.outputs.some((o) => o.toLowerCase().includes(q))) {
      return false;
    }
    return true;
  });
});

function updateActiveCustom(updater: (prev: MapTable) => MapTable) {
  if (!isCustom) return;
  const next = customMaps.map((m) =>
    m.id === activeScheme.id ? { ...updater(m), updatedAt: Date.now() } : m,
  );
  onChangeCustomMaps(next);
}

function handleCloneCurrent() {
  const cloned = cloneMapAsCustom(activeScheme);
  onChangeCustomMaps([cloned, ...customMaps]);
  activeId = cloned.id;
  statusMsg = `已克隆为自定义方案「${cloned.name}」，现在可以自由修改`;
  errorMsg = '';
}

function handleCreateBlank() {
  const blank = createBlankShuangpinMap(`自定义双拼 ${customMaps.length + 1}`);
  onChangeCustomMaps([blank, ...customMaps]);
  activeId = blank.id;
  activeTab = 'keys';
  statusMsg = `已新建空白方案「${blank.name}」`;
  errorMsg = '';
}

function handleDeleteCurrent() {
  if (!isCustom) return;
  const targetName = activeScheme.name;
  const next = customMaps.filter((m) => m.id !== activeScheme.id);
  onChangeCustomMaps(next);
  activeId = next[0]?.id ?? 'lib_map_xiaohe';
  if (selectedId === activeScheme.id) {
    onSelectScheme(activeId);
  }
  statusMsg = `已删除自定义方案「${targetName}」`;
}

function handleKeyInputChange(key: string, rawVal: string) {
  const parts = rawVal
    .split(/[\s,，/|]+/)
    .map((s) => s.trim().toLowerCase().replace(/ü/g, 'v'))
    .filter(Boolean);
  updateActiveCustom((m) => {
    const nextRules = { ...(m.keyRules ?? {}) };
    if (parts.length > 0) nextRules[key] = Array.from(new Set(parts));
    else delete nextRules[key];
    return { ...m, keyRules: nextRules };
  });
}

function handleAddExtraKey() {
  const k = newKeyChar.trim().toLowerCase();
  if (!k) return;
  if (k.length > 2) {
    errorMsg = '自定义按键请填写 1~2 个字符（例如 ; / , .）';
    return;
  }
  updateActiveCustom((m) => ({
    ...m,
    keyRules: { ...(m.keyRules ?? {}), [k]: m.keyRules?.[k] ?? [] },
  }));
  newKeyChar = '';
  errorMsg = '';
}

function handleApplyZeroPreset(style: ZeroInitialStyle) {
  updateActiveCustom((m) => {
    const generated = generateZeroInitialOverrides(m.keyRules ?? {}, style);
    return {
      ...m,
      overrides: { ...(m.overrides ?? {}), ...generated },
    };
  });
  statusMsg = '已根据当前韵母键位自动生成零声母规则';
}

function handleClearZeroOverrides() {
  updateActiveCustom((m) => {
    const next = { ...(m.overrides ?? {}) };
    for (const s of ZERO_INITIAL_SYLLABLES) {
      delete next[s];
    }
    return { ...m, overrides: next };
  });
  statusMsg = '已清空 12 个零声母覆写项';
}

function handleUpdateOverride(syl: string, rawVal: string) {
  const outs = rawVal
    .split(/[\s,，/|]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  updateActiveCustom((m) => {
    const next = { ...(m.overrides ?? {}) };
    if (outs.length > 0) next[syl] = Array.from(new Set(outs));
    else delete next[syl];
    return { ...m, overrides: next };
  });
}

function handleDeleteOverride(syl: string) {
  updateActiveCustom((m) => {
    const next = { ...(m.overrides ?? {}) };
    delete next[syl];
    return { ...m, overrides: next };
  });
}

function handleAddOverride() {
  const syl = newOverrideSyl.trim().toLowerCase().replace(/ü/g, 'v');
  const outs = newOverrideOut
    .split(/[\s,，/|]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!syl || outs.length === 0) {
    errorMsg = '请填写音节与对应的双拼编码';
    return;
  }
  updateActiveCustom((m) => ({
    ...m,
    overrides: { ...(m.overrides ?? {}), [syl]: Array.from(new Set(outs)) },
  }));
  newOverrideSyl = '';
  newOverrideOut = '';
  errorMsg = '';
}

function handleImportPasteTable() {
  const parsed = parseSyllableMappingText(pasteContent);
  const count = Object.keys(parsed).length;
  if (count === 0) {
    errorMsg = '未识别到有效行，请每行输入「全拼<空格或Tab>双拼」，例如 zhong vs';
    return;
  }
  if (isCustom) {
    updateActiveCustom((m) => ({
      ...m,
      overrides: { ...(m.overrides ?? {}), ...parsed },
    }));
    statusMsg = `已导入 ${count} 条音节映射到「${activeScheme.name}」`;
  } else {
    const created: MapTable = {
      id: `custom_sp_${Date.now().toString(36)}`,
      name: `粘贴双拼方案 ${customMaps.length + 1}`,
      description: `由文本批量导入（${count} 个音节）`,
      mode: 'syllable',
      keyRules: {},
      overrides: parsed,
      updatedAt: Date.now(),
    };
    onChangeCustomMaps([created, ...customMaps]);
    activeId = created.id;
    statusMsg = `已新建自定义方案「${created.name}」（导入 ${count} 个音节）`;
  }
  pasteContent = '';
  pasteBoxOpen = false;
  errorMsg = '';
}

function handleExportJson() {
  const payload = JSON.stringify(activeScheme, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${activeScheme.name.replace(/[\\/:*?"<>|]/g, '_')}.shuangpin.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function handleImportJsonFile(e: Event) {
  const input = e.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as Partial<MapTable>;
    if (!parsed || typeof parsed !== 'object' || (!parsed.keyRules && !parsed.overrides)) {
      throw new Error('JSON 缺少 keyRules 或 overrides 字段');
    }
    const imported: MapTable = {
      id: `custom_sp_${Date.now().toString(36)}`,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : file.name,
      description: typeof parsed.description === 'string' ? parsed.description : '导入的双拼方案',
      mode: 'syllable',
      keyRules: parsed.keyRules ?? {},
      overrides: parsed.overrides ?? {},
      updatedAt: Date.now(),
    };
    onChangeCustomMaps([imported, ...customMaps]);
    activeId = imported.id;
    statusMsg = `已导入自定义方案「${imported.name}」`;
    errorMsg = '';
  } catch (err) {
    errorMsg = `导入失败：${err instanceof Error ? err.message : String(err)}`;
  }
}

function handleConfirmUse() {
  onSelectScheme(activeScheme.id);
  onClose();
}
</script>

<Modal
  {open}
  wide={true}
  title="双拼方案管理与自定义"
  subtitle="查看全部内置双拼键位，或克隆/新建个人双拼方案（自动保存在本机浏览器）"
  {onClose}
>
  <div class="space-y-4">
    <!-- 方案切换与操作栏 -->
    <div class="flex flex-wrap items-center gap-2">
      <select
        class="ui-select h-8 min-w-[200px] flex-1 text-xs font-medium"
        value={activeScheme.id}
        onchange={(e) => {
          activeId = e.currentTarget.value;
          statusMsg = '';
          errorMsg = '';
        }}
      >
        {#if customMaps.length > 0}
          <optgroup label="我的自定义方案">
            {#each customMaps as m (m.id)}
              <option value={m.id}>{m.name}</option>
            {/each}
          </optgroup>
        {/if}
        <optgroup label="内置参考方案（只读）">
          {#each BUILTIN_SCHEMES as m (m.id)}
            <option value={m.id}>{m.name}</option>
          {/each}
        </optgroup>
      </select>

      <button type="button" class="ui-btn h-8 px-2.5 text-xs" onclick={handleCloneCurrent}>
        <Copy class="h-3.5 w-3.5" />
        克隆并修改
      </button>
      <button type="button" class="ui-btn h-8 px-2.5 text-xs" onclick={handleCreateBlank}>
        <Plus class="h-3.5 w-3.5" />
        新建空白
      </button>
      <button
        type="button"
        class="ui-btn h-8 px-2.5 text-xs"
        onclick={() => jsonFileInput?.click()}
      >
        <Upload class="h-3.5 w-3.5" />
        导入 JSON
      </button>
      <input
        bind:this={jsonFileInput}
        type="file"
        accept=".json,application/json"
        class="hidden"
        onchange={handleImportJsonFile}
      />
      <button type="button" class="ui-btn h-8 px-2.5 text-xs" onclick={handleExportJson}>
        <Download class="h-3.5 w-3.5" />
        导出
      </button>
      {#if isCustom}
        <button
          type="button"
          class="ui-btn h-8 border-rose-200 px-2.5 text-xs text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
          onclick={handleDeleteCurrent}
        >
          <Trash2 class="h-3.5 w-3.5" />
          删除
        </button>
      {/if}
    </div>

    {#if statusMsg}
      <p class="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
        <CheckCircle2 class="h-3.5 w-3.5 shrink-0" />
        <span>{statusMsg}</span>
      </p>
    {/if}

    {#if errorMsg}
      <p class="flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
        <AlertTriangle class="h-3.5 w-3.5 shrink-0" />
        <span>{errorMsg}</span>
      </p>
    {/if}

    <!-- 方案名称与说明 -->
    {#if isCustom}
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label class="space-y-1">
          <span class="text-xs text-slate-500">方案名称</span>
          <input
            type="text"
            class="ui-input h-8 w-full text-xs"
            value={activeScheme.name}
            oninput={(e) => {
              const val = e.currentTarget.value;
              updateActiveCustom((m) => ({ ...m, name: val }));
            }}
          />
        </label>
        <label class="space-y-1">
          <span class="text-xs text-slate-500">备注说明</span>
          <input
            type="text"
            class="ui-input h-8 w-full text-xs"
            placeholder="例如：自然码改 ing 到 ; 键"
            value={activeScheme.description ?? ''}
            oninput={(e) => {
              const val = e.currentTarget.value;
              updateActiveCustom((m) => ({ ...m, description: val }));
            }}
          />
        </label>
      </div>
    {:else}
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
        <span>{activeScheme.description || '内置参考双拼方案（只读）'}</span>
        <span class="text-[11px] text-slate-400">点击上方「克隆并修改」即可编辑</span>
      </div>
    {/if}

    <!-- 三标签导航 + 覆盖率摘要 -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
      <div class="inline-flex rounded-lg border border-slate-200 bg-slate-100/70 p-0.5 dark:border-slate-800 dark:bg-slate-950">
        <button
          type="button"
          class={`rounded-md px-3 py-1 text-xs font-medium ${
            activeTab === 'keys'
              ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
          }`}
          onclick={() => (activeTab = 'keys')}
        >
          1. 键位映射
        </button>
        <button
          type="button"
          class={`rounded-md px-3 py-1 text-xs font-medium ${
            activeTab === 'overrides'
              ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
          }`}
          onclick={() => (activeTab = 'overrides')}
        >
          2. 零声母与特例（{overrideEntries.length}）
        </button>
        <button
          type="button"
          class={`rounded-md px-3 py-1 text-xs font-medium ${
            activeTab === 'preview'
              ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
          }`}
          onclick={() => (activeTab = 'preview')}
        >
          3. 410 音节检验 & 粘贴导入
        </button>
      </div>

      <div class="flex items-center gap-2 text-xs">
        <span class="rounded bg-emerald-50 px-2 py-0.5 font-mono text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          覆盖 {previewSummary.covered}/{previewSummary.total}
        </span>
        {#if previewSummary.missing > 0}
          <button
            type="button"
            class="rounded bg-rose-50 px-2 py-0.5 font-mono text-rose-700 hover:underline dark:bg-rose-950/50 dark:text-rose-300"
            onclick={() => {
              activeTab = 'preview';
              previewFilter = 'missing';
            }}
          >
            漏配 {previewSummary.missing}
          </button>
        {/if}
        {#if previewSummary.multi > 0}
          <span class="rounded bg-amber-50 px-2 py-0.5 font-mono text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
            多键 {previewSummary.multi}
          </span>
        {/if}
      </div>
    </div>

    <!-- Tab 1: 键位映射 -->
    {#if activeTab === 'keys'}
      <div class="space-y-2.5">
        <p class="text-xs text-slate-500">
          每个按键填写所代表的声母与韵母，多个值用逗号或空格隔开（例如 <code class="font-mono">sh, u</code>）；同一韵母可放到多个键上实现飞键容错。
        </p>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {#each allKeyList as k (k)}
            <label class="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-950/50">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-200/80 font-mono text-xs font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {k}
              </span>
              <input
                type="text"
                class="ui-input h-7 min-w-0 flex-1 px-2 font-mono text-xs"
                disabled={!isCustom}
                placeholder="留空"
                value={(activeScheme.keyRules?.[k] ?? []).join(', ')}
                onchange={(e) => handleKeyInputChange(k, e.currentTarget.value)}
              />
            </label>
          {/each}
        </div>

        {#if isCustom}
          <div class="flex items-center gap-2 pt-1">
            <input
              type="text"
              class="ui-input h-7 w-28 font-mono text-xs"
              placeholder="新增键，如 ,"
              bind:value={newKeyChar}
              onkeydown={(e) => {
                if (e.key === 'Enter') handleAddExtraKey();
              }}
            />
            <button type="button" class="ui-btn h-7 px-2.5 text-xs" onclick={handleAddExtraKey}>
              <Plus class="h-3 w-3" />
              添加自定义符号键
            </button>
          </div>
        {/if}
      </div>

    <!-- Tab 2: 零声母与特例 -->
    {:else if activeTab === 'overrides'}
      <div class="space-y-3">
        {#if isCustom}
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-xs text-slate-500">零声母一键生成：</span>
            <button
              type="button"
              class="ui-btn h-7 px-2 text-xs"
              onclick={() => handleApplyZeroPreset('double')}
            >
              双字成键（小鹤/自然码）
            </button>
            <button
              type="button"
              class="ui-btn h-7 px-2 text-xs"
              onclick={() => handleApplyZeroPreset('prefix-o')}
            >
              O 引导（微软/搜狗/智能ABC/紫光）
            </button>
            <button
              type="button"
              class="ui-btn h-7 px-2 text-xs"
              onclick={() => handleApplyZeroPreset('first-letter-plus-key')}
            >
              首字母+韵键（拼音加加）
            </button>
            <button
              type="button"
              class="ui-btn h-7 px-2 text-xs text-slate-500"
              onclick={handleClearZeroOverrides}
            >
              清空零声母
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-950/50">
            <input
              type="text"
              class="ui-input h-7 w-28 font-mono text-xs"
              placeholder="音节，如 ang"
              bind:value={newOverrideSyl}
            />
            <span class="text-xs text-slate-400">→</span>
            <input
              type="text"
              class="ui-input h-7 min-w-[140px] flex-1 font-mono text-xs"
              placeholder="双拼码（逗号分隔多键），如 ah"
              bind:value={newOverrideOut}
              onkeydown={(e) => {
                if (e.key === 'Enter') handleAddOverride();
              }}
            />
            <button type="button" class="ui-btn-primary ui-btn h-7 px-3 text-xs" onclick={handleAddOverride}>
              <Plus class="h-3 w-3" />
              添加覆写
            </button>
          </div>
        {/if}

        {#if overrideEntries.length === 0}
          <p class="py-6 text-center text-xs text-slate-400">暂无零声母或特例覆写规则</p>
        {:else}
          <div class="grid max-h-[300px] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
            {#each overrideEntries as [syl, outs] (syl)}
              <div class="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 dark:border-slate-800 dark:bg-slate-950/70">
                <span class="w-12 shrink-0 font-mono text-xs font-medium text-slate-700 dark:text-slate-200">
                  {syl}
                </span>
                <input
                  type="text"
                  class="ui-input h-6 min-w-0 flex-1 px-1.5 font-mono text-xs"
                  disabled={!isCustom}
                  value={outs.join(', ')}
                  onchange={(e) => handleUpdateOverride(syl, e.currentTarget.value)}
                />
                {#if isCustom}
                  <button
                    type="button"
                    class="text-slate-400 hover:text-rose-600"
                    title="删除此覆写"
                    onclick={() => handleDeleteOverride(syl)}
                  >
                    <Trash2 class="h-3 w-3" />
                  </button>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </div>

    <!-- Tab 3: 410 音节预览与批量粘贴导入 -->
    {:else}
      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <div class="relative w-44">
              <Search class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                class="ui-input h-7 w-full pl-8 text-xs"
                placeholder="筛选音节或双拼..."
                bind:value={previewSearch}
              />
            </div>

            {#each [
              { id: 'all', label: `全部 (${previewSummary.total})` },
              { id: 'missing', label: `漏配 (${previewSummary.missing})` },
              { id: 'override', label: `覆写 (${previewSummary.override})` },
              { id: 'multi', label: `多键 (${previewSummary.multi})` },
            ] as chip (chip.id)}
              <button
                type="button"
                class={`rounded-md px-2 py-1 text-xs ${
                  previewFilter === chip.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
                onclick={() => (previewFilter = chip.id as typeof previewFilter)}
              >
                {chip.label}
              </button>
            {/each}
          </div>

          <button
            type="button"
            class="ui-btn h-7 px-2.5 text-xs"
            onclick={() => (pasteBoxOpen = !pasteBoxOpen)}
          >
            {pasteBoxOpen ? '收起批量粘贴' : '粘贴全拼→双拼映射表'}
          </button>
        </div>

        {#if pasteBoxOpen}
          <div class="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900 dark:bg-indigo-950/30">
            <p class="text-xs text-slate-600 dark:text-slate-300">
              每行一条，支持空格 / Tab / <code class="font-mono">=</code> 分隔（如 <code class="font-mono">zhong vs</code>、<code class="font-mono">shui uv,un</code>），直接兼容深蓝词库转换双拼表。
            </p>
            <textarea
              class="ui-textarea h-28 w-full font-mono text-xs"
              placeholder={"a\taa\nai\tai\nzhong\tvs\nguo\tgo"}
              bind:value={pasteContent}
            ></textarea>
            <div class="flex justify-end gap-2">
              <button
                type="button"
                class="ui-btn h-7 px-2.5 text-xs"
                onclick={() => (pasteBoxOpen = false)}
              >
                取消
              </button>
              <button
                type="button"
                class="ui-btn-primary ui-btn h-7 px-3 text-xs"
                onclick={handleImportPasteTable}
              >
                {isCustom ? '合并写入当前方案' : '新建为自定义方案'}
              </button>
            </div>
          </div>
        {/if}

        <div class="grid max-h-[300px] grid-cols-3 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-5 lg:grid-cols-6">
          {#each filteredPreviewRows as row (row.input)}
            <div
              class={`flex items-center justify-between gap-1 rounded border px-2 py-1 font-mono text-xs ${
                row.outputs.length === 0
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                  : row.isOverride
                    ? 'border-indigo-200 bg-indigo-50/60 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-200'
              }`}
            >
              <span class="truncate">{row.input}</span>
              <span class="shrink-0 font-semibold">
                {row.outputs.length > 0 ? row.outputs.join('/') : '缺'}
              </span>
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>

  {#snippet footer()}
    <button type="button" class="ui-btn h-8 px-3 text-xs" onclick={onClose}>关闭</button>
    <button type="button" class="ui-btn-primary ui-btn h-8 px-4 text-xs" onclick={handleConfirmUse}>
      使用「{activeScheme.name}」
    </button>
  {/snippet}
</Modal>
