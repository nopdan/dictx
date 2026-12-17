<script lang="ts">
import { ArrowLeft, Check, Minus, Moon, Sun } from 'lucide-svelte';
import {
  CODE_KIND_LABELS,
  type FormatMeta,
  getFormatSpec,
  listFormats,
  ORDER_MECHANISM_LABELS,
  PARADIGM_LABELS,
  VERIFICATION_TIER_LABELS,
} from '#lib/formats/index.ts';
import { getEffectiveScheme, toggleColorScheme } from '#lib/theme.ts';

const formats = listFormats();
const groups: Array<{ key: FormatMeta['category']; title: string }> = [
  { key: 'pinyin', title: '拼音词库' },
  { key: 'wubi', title: '五笔与形码' },
  { key: 'phrase', title: '自定义短语' },
  { key: 'words', title: '纯词组' },
  { key: 'generic', title: '通用与自定义格式' },
];

let isDark = $state(false);
$effect(() => {
  isDark = getEffectiveScheme() === 'dark';
});
</script>

<svelte:head>
  <title>支持的词库格式与引擎能力矩阵 — dictx</title>
</svelte:head>

<div class="flex h-dvh flex-col overflow-hidden">
  <header class="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-950">
    <div class="flex min-w-0 items-center gap-2.5">
      <a href="/" class="ui-btn h-7 shrink-0 px-2.5 text-xs">
        <ArrowLeft class="h-3.5 w-3.5" />
        返回转换器
      </a>
      <h1 class="truncate text-sm font-semibold">词库格式与引擎能力矩阵（共 {formats.length} 种）</h1>
    </div>

    <div class="flex shrink-0 items-center gap-3">
      <span class="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
        100% 浏览器本地解析，不上传任何文件
      </span>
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
  </header>

  <main class="flex-1 overflow-y-auto px-6 py-8">
    <div class="mx-auto max-w-7xl space-y-8">
      {#each groups as group}
        {@const items = formats.filter((f) => f.category === group.key)}
        {#if items.length > 0}
          <section class="space-y-3">
            <h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
              {group.title}（{items.length}）
            </h2>
            <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table class="dict-table">
                <thead>
                  <tr>
                    <th>格式名称</th>
                    <th>引擎范式</th>
                    <th>编码形态</th>
                    <th>排序权重机制</th>
                    <th>默认编码</th>
                    <th class="text-center">导入</th>
                    <th class="text-center">导出</th>
                    <th>验证等级</th>
                    <th>说明与限制</th>
                  </tr>
                </thead>
                <tbody>
                  {#each items as fmt}
                    {@const spec = fmt.spec ?? getFormatSpec(fmt.id)}
                    <tr>
                      <td>
                        <div class="font-medium text-slate-900 dark:text-slate-100">{fmt.name}</div>
                        <div class="font-mono text-[11px] text-slate-400">
                          {fmt.id} · {fmt.extensions.join(', ')}
                        </div>
                      </td>
                      <td class="whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                        {PARADIGM_LABELS[spec.paradigm]}
                      </td>
                      <td class="whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                        {CODE_KIND_LABELS[spec.codeSpec.kind]}
                        {#if spec.codeSpec.maxLen}
                          <span class="ml-1 font-mono text-[11px] text-slate-400">
                            ≤{spec.codeSpec.maxLen}码
                          </span>
                        {/if}
                      </td>
                      <td class="whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                        {ORDER_MECHANISM_LABELS[spec.orderSpec.mechanism]}
                      </td>
                      <td class="whitespace-nowrap font-mono text-[11px] text-slate-500">
                        {fmt.isBinary
                          ? '二进制'
                          : `${spec.ioDefaults.encoding.toUpperCase()} / ${spec.ioDefaults.lineEnding === '\r\n' ? 'CRLF' : 'LF'}`}
                      </td>
                      <td class="text-center">
                        {#if fmt.canImport}
                          <Check class="mx-auto h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        {:else}
                          <Minus class="mx-auto h-4 w-4 text-slate-300 dark:text-slate-700" />
                        {/if}
                      </td>
                      <td class="text-center">
                        {#if fmt.canExport}
                          <Check class="mx-auto h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        {:else}
                          <Minus class="mx-auto h-4 w-4 text-slate-300 dark:text-slate-700" />
                        {/if}
                      </td>
                      <td class="whitespace-nowrap">
                        <span
                          class="inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium {fmt.verificationTier === 'L3'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : fmt.verificationTier === 'L2'
                              ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}"
                        >
                          {VERIFICATION_TIER_LABELS[fmt.verificationTier]}
                        </span>
                      </td>
                      <td class="text-xs text-slate-600 dark:text-slate-300">
                        <div>{fmt.description}</div>
                        {#if !fmt.canExport && spec.capabilities.exportLimitationReason}
                          <div class="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                            只读原因：{spec.capabilities.exportLimitationReason}
                          </div>
                        {/if}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </section>
        {/if}
      {/each}
    </div>
  </main>
</div>
