<script lang="ts">
import { createEntry } from '../core/types.ts';
import type { CustomFieldSpec, CustomTextOptions } from '../formats/core/types.ts';
import { formatCustomTextEntries, parseCustomTextString } from '../formats/generic/custom-text.ts';

interface Props {
  direction: 'import' | 'export';
  value: Partial<CustomTextOptions>;
  sampleInput?: string;
  onChange: (next: Partial<CustomTextOptions>) => void;
}

let { direction, value, sampleInput = '', onChange }: Props = $props();

const SAMPLE_ENTRIES = [
  createEntry('中国', 'zg', 9800, { rank: 1, cols: { py: ['zhong guo'] } }),
  createEntry('人民', 'rm', 7600, { rank: 2, cols: { py: ['ren min'] } }),
  createEntry('输入法', 'srf', 5400, { rank: 1, cols: { py: ['shu ru fa'] } }),
  createEntry('自定义短语', 'zdy', 1200, { rank: 3, cols: { py: ['zi ding yi duan yu'] } }),
];

const DEFAULT_IMPORT_SAMPLE = `zg,1=中国
rm,2=人民
srf,1=输入法
zdy,3=自定义短语`;

let mode = $derived(value.mode ?? 'template');
let lineTemplate = $derived(
  value.lineTemplate ??
    (direction === 'export' ? '{word}\t{code}\t{freq}' : '{code},{rank}={word}'),
);
let delimiter = $derived(value.delimiter ?? '\t');
let fields = $derived<CustomFieldSpec[]>(
  value.fields && value.fields.length > 0
    ? value.fields
    : [{ type: 'word' }, { type: 'code' }, { type: 'frequency' }],
);
let encoding = $derived(value.encoding ?? (direction === 'export' ? 'utf-8' : 'auto'));

function update(patch: Partial<CustomTextOptions>) {
  onChange({
    ...value,
    mode,
    lineTemplate,
    delimiter,
    fields,
    encoding,
    ...patch,
  });
}

const QUICK_TEMPLATES = [
  { label: '多多/Rime (词\\t码\\t频)', tpl: '{word}\t{code}\t{freq}' },
  { label: '纯词码 (词\\t码)', tpl: '{word}\t{code}' },
  { label: '极点/码在前 (码\\t词)', tpl: '{code}\t{word}' },
  { label: '自定义短语 (码,位=词)', tpl: '{code},{rank}={word}' },
  { label: 'Gboard (码\\t词\\tzh-CN)', tpl: '{code}\t{word}\tzh-CN' },
];

let exportPreview = $derived.by(() => {
  if (direction !== 'export') return '';
  return formatCustomTextEntries(SAMPLE_ENTRIES, {
    ...value,
    mode,
    lineTemplate,
    delimiter,
    fields,
    encoding: encoding === 'auto' ? 'utf-8' : encoding,
  });
});

let importPreview = $derived.by(() => {
  if (direction !== 'import') return [];
  const text = sampleInput.trim()
    ? sampleInput.split(/\r?\n/).slice(0, 6).join('\n')
    : DEFAULT_IMPORT_SAMPLE;
  return parseCustomTextString(text, {
    ...value,
    mode,
    lineTemplate,
    delimiter,
    fields,
  }).slice(0, 5);
});

function setFieldType(idx: number, type: CustomFieldSpec['type']) {
  const next = fields.map((f, i) => (i === idx ? { ...f, type } : f));
  update({ fields: next });
}
</script>

<div class="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex items-center gap-2">
      <button
        type="button"
        class={`ui-btn h-8 px-3 text-xs ${mode === 'template' ? 'ui-btn-primary' : ''}`}
        onclick={() => update({ mode: 'template' })}
      >
        行模板模式
      </button>
      <button
        type="button"
        class={`ui-btn h-8 px-3 text-xs ${mode === 'columns' ? 'ui-btn-primary' : ''}`}
        onclick={() => update({ mode: 'columns' })}
      >
        按列分隔模式
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
        <span>字符编码</span>
        <select
          class="ui-select h-8 text-xs"
          value={encoding}
          onchange={(e) => update({ encoding: e.currentTarget.value as CustomTextOptions['encoding'] })}
        >
          {#if direction === 'import'}
            <option value="auto">自动探测</option>
          {/if}
          <option value="utf-8">UTF-8</option>
          <option value="utf-8-bom">UTF-8 BOM</option>
          <option value="utf-16le">UTF-16 LE</option>
          {#if direction === 'import'}
            <option value="gb18030">GB18030</option>
          {/if}
        </select>
      </label>

      {#if direction === 'export'}
        <label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>换行符</span>
          <select
            class="ui-select h-8 text-xs"
            value={value.lineEnding ?? '\n'}
            onchange={(e) => update({ lineEnding: e.currentTarget.value as '\n' | '\r\n' })}
          >
            <option value={'\n'}>LF (\n)</option>
            <option value={'\r\n'}>CRLF (\r\n)</option>
          </select>
        </label>
      {/if}
    </div>
  </div>

  {#if mode === 'template'}
    <div class="space-y-2.5">
      <label class="block space-y-1.5">
        <span class="text-xs font-medium text-slate-600 dark:text-slate-400">
          行模板（支持占位符：<code class="rounded bg-slate-200 px-1 dark:bg-slate-800">{'{word}'}</code>
          <code class="rounded bg-slate-200 px-1 dark:bg-slate-800">{'{code}'}</code>
          <code class="rounded bg-slate-200 px-1 dark:bg-slate-800">{'{freq}'}</code>
          <code class="rounded bg-slate-200 px-1 dark:bg-slate-800">{'{rank}'}</code>
          <code class="rounded bg-slate-200 px-1 dark:bg-slate-800">{'{pinyin}'}</code>）
        </span>
        <input
          type="text"
          class="ui-input w-full font-mono"
          value={lineTemplate.replace(/\t/g, '\\t')}
          oninput={(e) => update({ lineTemplate: e.currentTarget.value.replace(/\\t/g, '\t') })}
          placeholder="{'{code},{rank}={word}'}"
        />
      </label>

      <div class="flex flex-wrap gap-1.5">
        {#each QUICK_TEMPLATES as qt}
          <button
            type="button"
            class="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            onclick={() => update({ mode: 'template', lineTemplate: qt.tpl })}
          >
            {qt.label}
          </button>
        {/each}
      </div>
    </div>
  {:else}
    <div class="space-y-3">
      <div class="flex flex-wrap items-center gap-3">
        <label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>列分隔符</span>
          <input
            type="text"
            class="ui-input h-8 w-24 font-mono text-xs"
            value={delimiter === '\t' ? '\\t' : delimiter}
            oninput={(e) => update({ delimiter: e.currentTarget.value.replace(/\\t/g, '\t') })}
          />
        </label>
        <button
          type="button"
          class="ui-btn h-8 px-2.5 text-xs"
          onclick={() => update({ fields: [...fields, { type: 'ignore' }] })}
        >
          + 添加列
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        {#each fields as f, i}
          <div class="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
            <span class="text-xs text-slate-400">第 {i + 1} 列</span>
            <select
              class="bg-transparent text-xs font-medium text-slate-800 outline-none dark:text-slate-100"
              value={f.type}
              onchange={(e) => setFieldType(i, e.currentTarget.value as CustomFieldSpec['type'])}
            >
              <option value="word">词条</option>
              <option value="code">编码</option>
              <option value="frequency">词频</option>
              <option value="rank">候位</option>
              <option value="pinyin">拼音</option>
              <option value="ignore">忽略</option>
            </select>
            {#if fields.length > 1}
              <button
                type="button"
                class="ml-1 text-xs text-slate-400 hover:text-rose-500"
                onclick={() => update({ fields: fields.filter((_, idx) => idx !== i) })}
              >
                ×
              </button>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <details class="rounded-lg border border-slate-200/80 bg-white/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
    <summary class="cursor-pointer text-xs font-medium text-slate-600 dark:text-slate-400">
      高级选项（注释前缀 / 跳过行 / 文件头尾）
    </summary>
    <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label class="space-y-1">
        <span class="text-xs text-slate-500">注释前缀（如 # 或 ;）</span>
        <input
          type="text"
          class="ui-input h-8 w-full font-mono text-xs"
          value={value.commentPrefix ?? ''}
          oninput={(e) => update({ commentPrefix: e.currentTarget.value })}
        />
      </label>
      <label class="space-y-1">
        <span class="text-xs text-slate-500">跳过开头行数</span>
        <input
          type="number"
          min="0"
          class="ui-input h-8 w-full text-xs"
          value={value.skipLines ?? 0}
          oninput={(e) => update({ skipLines: Math.max(0, Number(e.currentTarget.value) || 0) })}
        />
      </label>
      {#if direction === 'export'}
        <label class="space-y-1 sm:col-span-2">
          <span class="text-xs text-slate-500">文件头文本（可选，如 Rime YAML 头）</span>
          <textarea
            rows="2"
            class="ui-textarea w-full font-mono text-xs"
            value={value.header ?? ''}
            oninput={(e) => update({ header: e.currentTarget.value })}
          ></textarea>
        </label>
      {/if}
    </div>
  </details>

  <!-- 实时预览 -->
  <div class="space-y-1.5">
    <div class="text-xs font-medium text-slate-500 dark:text-slate-400">
      实时样例预览
    </div>
    {#if direction === 'export'}
      <pre class="overflow-x-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">{exportPreview}</pre>
    {:else}
      <div class="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <table class="w-full text-left text-xs">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <th class="px-3 py-2">词条</th>
              <th class="px-3 py-2">编码</th>
              <th class="px-3 py-2">候位</th>
              <th class="px-3 py-2">词频</th>
            </tr>
          </thead>
          <tbody>
            {#each importPreview as r}
              <tr class="border-b border-slate-100 last:border-0 dark:border-slate-800">
                <td class="px-3 py-1.5 font-medium">{r.word}</td>
                <td class="px-3 py-1.5 font-mono text-indigo-600 dark:text-indigo-400">{r.code || '—'}</td>
                <td class="px-3 py-1.5 font-mono">{r.rank ?? '—'}</td>
                <td class="px-3 py-1.5 font-mono">{r.frequency ?? '—'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>
