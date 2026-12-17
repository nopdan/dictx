<script lang="ts">
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  FileUp,
  Info,
  SlidersHorizontal,
} from 'lucide-svelte';
import type { ConvertOptions, ReencodeMode } from '../core/convert.ts';
import type { FormatLinkAssessment } from '../core/format-link.ts';
import type { MapTable } from '../core/types.ts';
import { LIBRARY_MAP_TABLES } from '../library/maps.ts';
import type { CustomCharTableMeta, SourceFileMeta } from '../worker/protocol.ts';
import SegmentedControl from './SegmentedControl.svelte';

interface Props {
  options: ConvertOptions;
  link: FormatLinkAssessment;
  sources: SourceFileMeta[];
  customCharTable: CustomCharTableMeta | null;
  customShuangpinMaps: MapTable[];
  onOptionsChange: (next: ConvertOptions) => void;
  onOpenShuangpinEditor: () => void;
  onUploadCharTable: (file: File) => void;
}

let {
  options,
  link,
  sources,
  customCharTable,
  customShuangpinMaps,
  onOptionsChange,
  onOpenShuangpinEditor,
  onUploadCharTable,
}: Props = $props();

let charTableInput: HTMLInputElement | undefined = $state();

const inlineCharTables = $derived(sources.filter((s) => s.role === 'char_table'));
const shuangpinMaps = LIBRARY_MAP_TABLES.filter((m) => m.mode === 'syllable');

function patchReencode(partial: Partial<ConvertOptions['reencode']>) {
  onOptionsChange({
    ...options,
    reencode: { ...options.reencode, ...partial },
  });
}

function handleModeChange(mode: ReencodeMode) {
  if (mode === 'shuangpin' && options.reencode.mode !== 'shuangpin') {
    patchReencode({
      mode,
      shuangpinStyle: link.recommendedShuangpinStyle,
    });
    return;
  }
  if (mode === 'pinyin' && options.reencode.mode !== 'pinyin') {
    patchReencode({
      mode,
      codeSep: 'auto',
    });
    return;
  }
  patchReencode({ mode });
}

function handleShuangpinChange(id: string) {
  const custom = customShuangpinMaps.find((m) => m.id === id);
  patchReencode({
    shuangpinId: id,
    customShuangpinMap: custom,
  });
}

const showSeparatorControl = $derived(
  options.reencode.mode === 'pinyin' ||
    options.reencode.mode === 'none' ||
    (options.reencode.mode === 'shuangpin' && options.reencode.shuangpinStyle === 'sentence'),
);

const missingOptions = [
  { value: 'empty', label: '置空标缺' },
  { value: 'keepOriginal', label: '保留原码' },
  { value: 'keepChar', label: '保留原词' },
  { value: 'drop', label: '直接丢弃' },
] as const;
</script>

<div class="space-y-3.5">
  <!-- 格式编码联动状态卡 -->
  <div
    class={`rounded-xl border p-3 text-xs ${
      link.status === 'needs_recode'
        ? 'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200'
        : link.status === 'no_code_needed'
          ? 'border-slate-200 bg-slate-100/80 text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300'
          : 'border-emerald-200/80 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
    }`}
  >
    <div class="flex items-start gap-2">
      {#if link.status === 'needs_recode'}
        <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      {:else if link.status === 'no_code_needed'}
        <Info class="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
      {:else}
        <CheckCircle2 class="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      {/if}
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex flex-wrap items-center gap-1 text-[11px] opacity-80">
          <span class="truncate">{link.sourceLabel}</span>
          <ArrowRight class="h-3 w-3 shrink-0" />
          <span class="truncate font-medium">{link.targetLabel}</span>
        </div>
        <div class="leading-snug font-medium">{link.headline}</div>
        {#if link.detail}
          <div class="text-[11px] opacity-75">{link.detail}</div>
        {/if}
        {#if link.primaryAction || link.secondaryAction}
          <div class="flex flex-wrap gap-1.5 pt-1">
            {#if link.primaryAction}
              <button
                type="button"
                class="rounded-md bg-amber-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-amber-700"
                onclick={() => patchReencode(link.primaryAction!.patch)}
              >
                {link.primaryAction.label}
              </button>
            {/if}
            {#if link.secondaryAction}
              <button
                type="button"
                class="rounded-md border border-amber-300 bg-white/80 px-2 py-1 text-[11.5px] font-medium text-amber-900 hover:bg-white dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200"
                onclick={() => patchReencode(link.secondaryAction!.patch)}
              >
                {link.secondaryAction.label}
              </button>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </div>

  {#if link.targetAllowsRecode}
    <!-- 主模式切换：4 态分段控件 -->
    <div class="space-y-1.5">
      <span class="text-xs font-semibold text-slate-600 dark:text-slate-300">重编码模式</span>
      <SegmentedControl
        ariaLabel="重编码模式"
        value={options.reencode.mode}
        options={[
          { value: 'none', label: '保留原码' },
          { value: 'pinyin', label: '全拼' },
          { value: 'shuangpin', label: '双拼' },
          { value: 'char-table', label: '五笔 4码' },
        ]}
        onChange={handleModeChange}
      />
    </div>

    <!-- 详细配置卡片 -->
    <section class="space-y-3 rounded-xl border border-slate-200/90 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60">
      {#if options.reencode.mode === 'none'}
        <p class="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          保持源词库原有编码不变，导出时自动按目标格式要求处理分隔符与编码结构。
        </p>
      {:else if options.reencode.mode === 'pinyin'}
        <div class="space-y-1">
          <span class="text-[11.5px] text-slate-500">注音范围</span>
          <SegmentedControl
            ariaLabel="注音范围"
            size="sm"
            value={options.reencode.pinyinScope}
            options={[
              { value: 'fillEmpty', label: '补全缺失' },
              { value: 'segmentCompact', label: '还原连拼' },
              { value: 'overwrite', label: '全部重注' },
            ]}
            onChange={(v) => patchReencode({ pinyinScope: v })}
          />
          <p class="text-[11px] text-slate-400">
            {#if options.reencode.pinyinScope === 'fillEmpty'}
              优先保留源词库与读音参考源中的多音字读法，仅对空码自动注音。
            {:else if options.reencode.pinyinScope === 'segmentCompact'}
              仅将 Gboard / 微软短语等连写拼音还原为空格/撇号音节，保留原读音。
            {:else}
              忽略原有编码，按词条全部重新标注拼音（适合形码转拼音）。
            {/if}
          </p>
        </div>

        <div class="space-y-1">
          <span class="text-[11.5px] text-slate-500">拼音风格</span>
          <SegmentedControl
            ariaLabel="拼音风格"
            size="sm"
            value={options.reencode.pinyinStyle}
            options={[
              { value: 'normal', label: '标准全拼' },
              { value: 'toneNum', label: '数字声调' },
              { value: 'initials', label: '首字母简拼' },
            ]}
            onChange={(v) => patchReencode({ pinyinStyle: v })}
          />
        </div>

        <div class="space-y-1">
          <span class="text-[11.5px] text-slate-500">üe 写法（lv / nv 恒为 v）</span>
          <SegmentedControl
            ariaLabel="üe 写法"
            size="sm"
            value={options.reencode.pinyinUmlaut}
            options={[
              { value: 'auto', label: `跟随格式 (${link.resolvedUmlaut === 'u' ? 'lue/nue' : 'lve/nve'})` },
              { value: 'v', label: 'lve / nve' },
              { value: 'u', label: 'lue / nue' },
            ]}
            onChange={(v) => patchReencode({ pinyinUmlaut: v })}
          />
        </div>

        <details class="ui-accordion group rounded-lg border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40">
          <summary class="flex cursor-pointer items-center justify-between px-2.5 py-2 text-xs font-medium text-slate-600 select-none dark:text-slate-300">
            <span class="flex items-center gap-1.5">
              <ChevronDown class="h-3.5 w-3.5 text-slate-400 transition-transform group-open:rotate-180" />
              混合词非汉字处理
            </span>
            <span class="text-[11px] font-normal text-slate-400">英 / 数 / 标点</span>
          </summary>
          <div class="space-y-2.5 border-t border-slate-200/80 p-2.5 text-xs dark:border-slate-800">
            <div class="flex flex-wrap gap-1.5">
              <button
                type="button"
                class={`ui-toggle-chip ${options.reencode.mixedKeepEnglish ? 'ui-toggle-chip-active' : ''}`}
                aria-pressed={options.reencode.mixedKeepEnglish}
                onclick={() =>
                  patchReencode({ mixedKeepEnglish: !options.reencode.mixedKeepEnglish })}
              >
                保留英文
              </button>
              <button
                type="button"
                class={`ui-toggle-chip ${options.reencode.mixedKeepPunctuation ? 'ui-toggle-chip-active' : ''}`}
                aria-pressed={options.reencode.mixedKeepPunctuation}
                onclick={() =>
                  patchReencode({ mixedKeepPunctuation: !options.reencode.mixedKeepPunctuation })}
              >
                保留标点
              </button>
            </div>
            <div class="space-y-1">
              <span class="text-[11.5px] text-slate-500">数字处理</span>
              <SegmentedControl
                ariaLabel="数字处理"
                size="sm"
                value={options.reencode.mixedNumberMode}
                options={[
                  { value: 'keep', label: '保留数字' },
                  { value: 'toChinese', label: '转中文读音' },
                  { value: 'drop', label: '忽略数字' },
                ]}
                onChange={(v) => patchReencode({ mixedNumberMode: v })}
              />
            </div>
          </div>
        </details>
      {:else if options.reencode.mode === 'shuangpin'}
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-[11.5px] text-slate-500">双拼方案</span>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              onclick={onOpenShuangpinEditor}
            >
              <SlidersHorizontal class="h-3 w-3" />
              自定义 / 查看键位
            </button>
          </div>
          <select
            class="ui-select h-8 w-full text-xs"
            aria-label="选择双拼方案"
            value={options.reencode.shuangpinId}
            onchange={(e) => handleShuangpinChange(e.currentTarget.value)}
          >
            {#if customShuangpinMaps.length > 0}
              <optgroup label="我的自定义方案">
                {#each customShuangpinMaps as m (m.id)}
                  <option value={m.id}>{m.name}</option>
                {/each}
              </optgroup>
            {/if}
            <optgroup label="主流内置双拼">
              {#each shuangpinMaps as m (m.id)}
                <option value={m.id}>{m.name}</option>
              {/each}
            </optgroup>
          </select>
        </div>

        <div class="space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[11.5px] text-slate-500">双拼形态</span>
            <span class="text-[10.5px] text-slate-400">
              当前目标推荐：{link.recommendedShuangpinStyle === 'fixed4' ? '4 码定长' : '整句双拼'}
            </span>
          </div>
          <SegmentedControl
            ariaLabel="双拼形态"
            value={options.reencode.shuangpinStyle}
            options={[
              { value: 'sentence', label: '整句双拼' },
              { value: 'fixed4', label: '4 码定长' },
            ]}
            onChange={(v) => patchReencode({ shuangpinStyle: v })}
          />
          <p class="text-[11px] text-slate-400">
            {#if options.reencode.shuangpinStyle === 'sentence'}
              逐字输出双拼音节（如 <code class="font-mono">vs go</code>），适合 Rime 等整句方案。
            {:else}
              1字2码、2字4码、3字首声+二声+末双、4+字取一二三末声母，适合码表/短语格式。
            {/if}
          </p>
        </div>

        <div class="space-y-1">
          <span class="text-[11.5px] text-slate-500">多键 / 飞键策略</span>
          <SegmentedControl
            ariaLabel="双拼多键策略"
            size="sm"
            value={options.reencode.shuangpinMultiKey}
            options={[
              { value: 'first', label: '仅取首键' },
              { value: 'expand', label: '展开全部多键' },
            ]}
            onChange={(v) => patchReencode({ shuangpinMultiKey: v })}
          />
        </div>
      {:else if options.reencode.mode === 'char-table'}
        <div class="space-y-1.5">
          <span class="text-[11.5px] text-slate-500">五笔单字表</span>
          <SegmentedControl
            ariaLabel="五笔单字表"
            size="sm"
            value={options.reencode.charTableSource}
            options={[
              { value: 'lib_wubi86', label: '86 版' },
              { value: 'lib_wubi98', label: '98 版' },
              { value: 'lib_wubi06', label: '新世纪' },
              { value: 'custom', label: '自定义' },
            ]}
            onChange={(v) => patchReencode({ charTableSource: v })}
          />

          {#if options.reencode.charTableSource === 'custom'}
            <div class="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900/50">
              {#if inlineCharTables.length > 0}
                <span class="truncate text-emerald-700 dark:text-emerald-300">
                  已用词源单字表：{inlineCharTables[0]!.name}
                </span>
              {:else if customCharTable}
                <span class="truncate text-indigo-700 dark:text-indigo-300">
                  {customCharTable.name}（{customCharTable.codedCharCount.toLocaleString()} 字）
                </span>
              {:else}
                <span class="text-slate-500">导入自定义五笔单字码表</span>
              {/if}
              <button
                type="button"
                class="ui-btn h-6 shrink-0 px-2 text-[11px]"
                onclick={() => charTableInput?.click()}
              >
                <FileUp class="h-3 w-3" />
                {customCharTable ? '更换' : '上传'}
              </button>
            </div>
          {/if}
          <input
            bind:this={charTableInput}
            type="file"
            class="hidden"
            onchange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) onUploadCharTable(f);
              e.currentTarget.value = '';
            }}
          />
        </div>

        <div class="space-y-1">
          <span class="text-[11.5px] text-slate-500">4 码组词规则</span>
          <SegmentedControl
            ariaLabel="4 码组词规则"
            value={options.reencode.charRuleStyle}
            options={[
              { value: 'shape4', label: '标准 ABCC' },
              { value: 'shape4_aabc', label: '三字 AABC' },
            ]}
            onChange={(v) => patchReencode({ charRuleStyle: v })}
          />
          <p class="text-[11px] text-slate-400">
            {#if options.reencode.charRuleStyle === 'shape4'}
              2字：前二+前二 · 3字：一+二+末二 · 4+字：一+二+三+末
            {:else}
              2字：前二+前二 · 3字：首二+二+三 · 4+字：一+二+三+末
            {/if}
          </p>
        </div>

        <div class="space-y-1">
          <span class="text-[11.5px] text-slate-500">一字多码</span>
          <SegmentedControl
            ariaLabel="一字多码策略"
            size="sm"
            value={options.reencode.charMultiCode}
            options={[
              { value: 'first', label: '仅取首码' },
              { value: 'expand', label: '展开全部多码' },
            ]}
            onChange={(v) => patchReencode({ charMultiCode: v })}
          />
        </div>
      {/if}

      <!-- 统一编码分隔符（仅保留原码 / 全拼 / 整句双拼展示，绝不冲突） -->
      {#if showSeparatorControl}
        <div class="space-y-1 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11.5px] text-slate-500">编码分隔符</span>
            {#if options.reencode.codeSep === 'auto'}
              <span class="truncate text-[10.5px] text-slate-400">
                {options.reencode.mode === 'none' ? '导出时按目标格式自动处理' : link.resolvedSepLabel}
              </span>
            {/if}
          </div>
          <SegmentedControl
            ariaLabel="编码分隔符"
            size="sm"
            value={options.reencode.codeSep}
            options={[
              { value: 'auto', label: '跟随格式' },
              { value: ' ', label: '空格' },
              { value: "'", label: "撇号 '" },
              { value: '', label: '无分隔' },
            ]}
            onChange={(v) => patchReencode({ codeSep: v })}
          />
        </div>
      {/if}

      <!-- 统一缺码回退（全拼 / 双拼 / 五笔共用，不再重复） -->
      {#if options.reencode.mode !== 'none'}
        <div class="space-y-1 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <span class="text-[11.5px] text-slate-500">缺字 / 缺码处理</span>
          <SegmentedControl
            ariaLabel="缺码处理"
            size="sm"
            value={options.reencode.onMissing}
            options={missingOptions}
            onChange={(v) => patchReencode({ onMissing: v })}
          />
        </div>
      {/if}
    </section>
  {/if}
</div>
