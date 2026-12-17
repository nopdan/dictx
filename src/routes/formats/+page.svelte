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
import { resolve } from '$app/paths';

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
      <a href={resolve('/')} class="ui-btn h-7 shrink-0 px-2.5 text-xs">
        <ArrowLeft class="h-3.5 w-3.5" />
        返回转换器
      </a>
      <h1 class="truncate text-sm font-semibold">词库格式与引擎能力矩阵（共 {formats.length} 种）</h1>
    </div>

    <div class="flex shrink-0 items-center gap-3">
      <span class="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
        100% 浏览器本地解析，不上传任何文件
      </span>
      <a
        href="https://github.com/nopdan/dictx"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
        aria-label="GitHub 仓库"
        title="GitHub 仓库"
      >
        <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
        </svg>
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
