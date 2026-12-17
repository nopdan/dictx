<script lang="ts">
import { X } from 'lucide-svelte';
import { onMount, tick, untrack } from 'svelte';
import { createEntry, type EntryRow } from '../core/types.ts';
import type { TableQueryResult } from '../worker/protocol.ts';

type EditCol = 'word' | 'code' | 'frequency' | 'rank';
const EDIT_COLS: EditCol[] = ['word', 'code', 'frequency', 'rank'];

interface Props {
  /** 数据集/搜索/筛选切换时变更，重置滚动条至顶部 */
  resetKey: string;
  /** 单行编辑/删除/撤销等原地变更时递增，保留当前滚动位置仅刷新缓存 */
  refreshKey?: number;
  /** 外部正在计算结果，避免初始阶段闪烁「没有匹配的词条」 */
  busy?: boolean;
  /** 按需拉取任意偏移量切片的查询函数 */
  fetchSlice: (offset: number, limit: number) => Promise<TableQueryResult>;
  /** 单元格原地保存回调 */
  onUpdateRow: (index: number, row: EntryRow) => Promise<void> | void;
  /** 行删除回调 */
  onDeleteRow: (index: number, row: EntryRow) => Promise<void> | void;
  emptyText?: string;
}

let {
  resetKey,
  refreshKey = 0,
  busy = false,
  fetchSlice,
  onUpdateRow,
  onDeleteRow,
  emptyText = '暂无词条',
}: Props = $props();

const ROW_HEIGHT = 32;
const CHUNK_SIZE = 200;
const OVERSCAN = 12;
const MAX_SPACER_HEIGHT = 14_000_000;

let scrollEl: HTMLDivElement | undefined = $state();
let scrollTop = $state(0);
let viewportHeight = $state(540);

let total = $state(0);
let hasLoadedOnce = $state(false);
let chunkVersion = $state(0);

// 可拖拽列宽（双击边线恢复默认）
let colWidths = $state<Record<string, number>>({});

// Excel 风格选中与原地编辑态（支持多行短语浮层 textarea 编辑）
let selectedCell = $state<{ slot: number; rowIndex: number; col: EditCol } | null>(null);
let editingCell = $state<{
  slot: number;
  rowIndex: number;
  col: EditCol;
  multiline?: boolean;
} | null>(null);
let editDraft = $state('');
let editInputEl: HTMLInputElement | undefined = $state();
let editTextareaEl: HTMLTextAreaElement | undefined = $state();
let committing = false;
let switchingToMultiline = false;

function widthOf(key: string, fallback: number): number {
  return colWidths[key] ?? fallback;
}

function resetColWidth(key: string) {
  if (key in colWidths) {
    const next = { ...colWidths };
    delete next[key];
    colWidths = next;
  }
}

function startResize(key: string, fallback: number, e: PointerEvent) {
  e.preventDefault();
  e.stopPropagation();
  const startX = e.clientX;
  const startW = widthOf(key, fallback);
  const prevCursor = document.body.style.cursor;
  const prevSelect = document.body.style.userSelect;
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';

  const onMove = (ev: PointerEvent) => {
    const next = Math.max(52, Math.min(560, startW + (ev.clientX - startX)));
    colWidths = { ...colWidths, [key]: next };
  };
  const onUp = () => {
    document.body.style.cursor = prevCursor;
    document.body.style.userSelect = prevSelect;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

const chunkCache = new Map<number, Array<{ index: number; row: EntryRow }>>();
const inFlight = new Set<number>();
let activeGeneration = 0;

onMount(() => {
  const el = scrollEl;
  if (!el) return;
  viewportHeight = el.clientHeight || 540;
  const ro = new ResizeObserver((entries) => {
    const h = entries[0]?.contentRect.height;
    if (h && h > 0) viewportHeight = h;
  });
  ro.observe(el);
  return () => ro.disconnect();
});

// 按总行数动态计算序号列宽，10 万/百万行绝不截断
let idxColWidth = $derived.by(() => {
  const digits = Math.max(3, String(Math.max(1, total)).length);
  return Math.max(48, digits * 8 + 20);
});

let rawTotalHeight = $derived(total * ROW_HEIGHT);
let spacerHeight = $derived(Math.min(rawTotalHeight, MAX_SPACER_HEIGHT));
let virtualScrollTop = $derived.by(() => {
  if (rawTotalHeight <= MAX_SPACER_HEIGHT) return scrollTop;
  const maxReal = Math.max(1, spacerHeight - viewportHeight);
  const maxVirtual = Math.max(1, rawTotalHeight - viewportHeight);
  return (scrollTop / maxReal) * maxVirtual;
});

async function loadChunk(chunkIdx: number, gen: number, resetOnArrive = false) {
  if (!resetOnArrive && (chunkCache.has(chunkIdx) || inFlight.has(chunkIdx))) return;
  inFlight.add(chunkIdx);
  try {
    const res = await fetchSlice(chunkIdx * CHUNK_SIZE, CHUNK_SIZE);
    if (gen !== activeGeneration) return;
    if (resetOnArrive) {
      chunkCache.clear();
      scrollTop = 0;
      if (scrollEl) scrollEl.scrollTop = 0;
    }
    total = res.total;
    hasLoadedOnce = true;
    chunkCache.set(chunkIdx, res.rows);
    if (chunkCache.size > 40) {
      const oldestKey = chunkCache.keys().next().value;
      if (oldestKey !== undefined && oldestKey !== chunkIdx) {
        chunkCache.delete(oldestKey);
      }
    }
    chunkVersion++;
  } finally {
    inFlight.delete(chunkIdx);
  }
}

// 硬重置（stale-while-revalidate：不清空闪白，拿到首块后无缝替换）
$effect(() => {
  const _k = resetKey;
  untrack(() => {
    activeGeneration++;
    const gen = activeGeneration;
    inFlight.clear();
    editingCell = null;
    selectedCell = null;
    void loadChunk(0, gen, true);
  });
});

// 软刷新：编辑/删除/撤销后原地拉取当前可见分块，保留滚动位置
let lastRefreshKey = 0;
$effect(() => {
  const rk = refreshKey;
  if (rk === lastRefreshKey) return;
  lastRefreshKey = rk;
  untrack(() => {
    activeGeneration++;
    const gen = activeGeneration;
    inFlight.clear();
    const firstChunk = Math.max(0, Math.floor(startIdx / CHUNK_SIZE));
    const lastChunk = Math.max(firstChunk, Math.floor(Math.max(0, endIdx - 1) / CHUNK_SIZE));
    // 保留旧缓存直到新分块到达，避免原地编辑闪白
    for (let c = firstChunk; c <= lastChunk; c++) {
      void (async () => {
        const res = await fetchSlice(c * CHUNK_SIZE, CHUNK_SIZE);
        if (gen !== activeGeneration) return;
        total = res.total;
        hasLoadedOnce = true;
        chunkCache.set(c, res.rows);
        chunkVersion++;
      })();
    }
  });
});

let startIdx = $derived(Math.max(0, Math.floor(virtualScrollTop / ROW_HEIGHT) - OVERSCAN));
let visibleCount = $derived(Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2);
let endIdx = $derived(Math.min(total, startIdx + visibleCount));

let translateY = $derived.by(() => {
  if (rawTotalHeight <= MAX_SPACER_HEIGHT) return startIdx * ROW_HEIGHT;
  return scrollTop - (virtualScrollTop - startIdx * ROW_HEIGHT);
});

$effect(() => {
  if (total === 0) return;
  const firstChunk = Math.floor(startIdx / CHUNK_SIZE);
  const lastChunk = Math.floor(Math.max(0, endIdx - 1) / CHUNK_SIZE);
  const gen = activeGeneration;
  for (let c = firstChunk; c <= lastChunk; c++) {
    if (!chunkCache.has(c) && !inFlight.has(c)) {
      void loadChunk(c, gen, false);
    }
  }
});

let visibleItems = $derived.by(() => {
  const _v = chunkVersion;
  const list: Array<{ slot: number; data?: { index: number; row: EntryRow } }> = [];
  for (let i = startIdx; i < endIdx; i++) {
    const cIdx = Math.floor(i / CHUNK_SIZE);
    const offsetInChunk = i - cIdx * CHUNK_SIZE;
    const chunk = chunkCache.get(cIdx);
    list.push({ slot: i, data: chunk?.[offsetInChunk] });
  }
  return list;
});

// 居中工作区右栏内均衡铺满：词条与编码按比例自适应吸收剩余宽度，避免单侧过空
let gridTemplateColumns = $derived.by(() => {
  const wordTrack = '_word' in colWidths ? `${colWidths._word}px` : 'minmax(190px, 0.85fr)';
  const codeTrack = '_code' in colWidths ? `${colWidths._code}px` : 'minmax(220px, 1.15fr)';
  const freqW = `${widthOf('_freq', 88)}px`;
  const rankW = `${widthOf('_rank', 60)}px`;
  return `${idxColWidth}px ${wordTrack} ${codeTrack} ${freqW} ${rankW} 38px`;
});

let visibleRangeText = $derived.by(() => {
  if (total === 0) return '0 条';
  const firstVis = Math.min(total, Math.floor(virtualScrollTop / ROW_HEIGHT) + 1);
  const lastVis = Math.min(total, Math.ceil((virtualScrollTop + viewportHeight) / ROW_HEIGHT));
  return `第 ${firstVis.toLocaleString()}–${lastVis.toLocaleString()} / 共 ${total.toLocaleString()} 条`;
});

function getItemAtSlot(slot: number): { index: number; row: EntryRow } | undefined {
  const cIdx = Math.floor(slot / CHUNK_SIZE);
  const offsetInChunk = slot - cIdx * CHUNK_SIZE;
  return chunkCache.get(cIdx)?.[offsetInChunk];
}

function readCellValue(row: EntryRow, col: EditCol): string {
  switch (col) {
    case 'word':
      return row.word;
    case 'code':
      return row.code;
    case 'frequency':
      return row.frequency !== undefined ? String(row.frequency) : '';
    case 'rank':
      return row.rank !== undefined ? String(row.rank) : '';
  }
}

async function beginEdit(slot: number, rowIndex: number, col: EditCol, row: EntryRow) {
  const initialVal = readCellValue(row, col);
  const useMultiline = col === 'word' && initialVal.includes('\n');
  selectedCell = { slot, rowIndex, col };
  editingCell = { slot, rowIndex, col, multiline: useMultiline };
  editDraft = initialVal;
  await tick();
  if (useMultiline) {
    editTextareaEl?.focus();
  } else {
    editInputEl?.focus();
    editInputEl?.select();
  }
}

async function commitEdit(move?: 'down' | 'next' | 'prev') {
  if (committing || !editingCell) return;
  committing = true;
  const { slot, rowIndex, col, multiline } = editingCell;
  const rawDraft = String(editDraft ?? '');
  // 多行短语保留内部换行符与必要格式，仅去掉纯空白输入；单行字段常规 trim
  const draft = multiline ? rawDraft.replace(/\r\n/g, '\n') : rawDraft.trim();
  const item = getItemAtSlot(slot);
  editingCell = null;

  try {
    if (item && item.index === rowIndex) {
      const cur = item.row;
      let changed = false;
      let nextWord = cur.word;
      let nextCode = cur.code;
      let nextFreq = cur.frequency;
      let nextRank = cur.rank;

      if (col === 'word') {
        if (draft.trim() && draft !== cur.word) {
          nextWord = draft;
          changed = true;
        }
      } else if (col === 'code') {
        if (draft !== cur.code) {
          nextCode = draft;
          changed = true;
        }
      } else if (col === 'frequency') {
        const parsed = draft === '' ? undefined : Math.round(Number(draft));
        if (parsed === undefined || Number.isFinite(parsed)) {
          if (parsed !== cur.frequency) {
            nextFreq = parsed;
            changed = true;
          }
        }
      } else if (col === 'rank') {
        const parsed = draft === '' ? undefined : Math.max(1, Math.floor(Number(draft)));
        if (parsed === undefined || Number.isFinite(parsed)) {
          if (parsed !== cur.rank) {
            nextRank = parsed;
            changed = true;
          }
        }
      }

      if (changed) {
        const updated = createEntry(nextWord, nextCode, nextFreq, {
          rank: nextRank,
          overridden: true,
        });
        // 乐观更新本地缓存，立刻可见不闪烁
        const cIdx = Math.floor(slot / CHUNK_SIZE);
        const off = slot - cIdx * CHUNK_SIZE;
        const chunk = chunkCache.get(cIdx);
        if (chunk?.[off]) {
          chunk[off] = { index: rowIndex, row: updated };
          chunkVersion++;
        }
        await onUpdateRow(rowIndex, updated);
      }
    }

    if (move === 'down' && slot + 1 < total) {
      const nextItem = getItemAtSlot(slot + 1);
      if (nextItem) selectedCell = { slot: slot + 1, rowIndex: nextItem.index, col };
    } else if (move === 'next' || move === 'prev') {
      const curColIdx = EDIT_COLS.indexOf(col);
      const delta = move === 'next' ? 1 : -1;
      let targetColIdx = curColIdx + delta;
      let targetSlot = slot;
      if (targetColIdx >= EDIT_COLS.length) {
        targetColIdx = 0;
        targetSlot = Math.min(total - 1, slot + 1);
      } else if (targetColIdx < 0) {
        targetColIdx = EDIT_COLS.length - 1;
        targetSlot = Math.max(0, slot - 1);
      }
      const targetItem = getItemAtSlot(targetSlot);
      if (targetItem) {
        await beginEdit(targetSlot, targetItem.index, EDIT_COLS[targetColIdx]!, targetItem.row);
      }
    }
  } finally {
    committing = false;
  }
}

async function switchToMultilineEdit() {
  if (editingCell?.col !== 'word' || editingCell.multiline) return;
  switchingToMultiline = true;
  editingCell = { ...editingCell, multiline: true };
  editDraft = editDraft.endsWith('\n') ? editDraft : `${editDraft}\n`;
  await tick();
  requestAnimationFrame(() => {
    if (editTextareaEl) {
      editTextareaEl.focus();
      const len = editTextareaEl.value.length;
      editTextareaEl.setSelectionRange(len, len);
    }
    switchingToMultiline = false;
  });
}

function handleEditInputKeydown(e: KeyboardEvent) {
  e.stopPropagation();
  if (e.key === 'Enter' && e.shiftKey && editingCell?.col === 'word') {
    e.preventDefault();
    void switchToMultilineEdit();
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    void commitEdit('down');
  } else if (e.key === 'Tab') {
    e.preventDefault();
    void commitEdit(e.shiftKey ? 'prev' : 'next');
  } else if (e.key === 'Escape') {
    e.preventDefault();
    cancelEdit();
  }
}

function handleTextareaKeydown(e: KeyboardEvent) {
  e.stopPropagation();
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    void commitEdit('down');
  } else if (e.key === 'Escape') {
    e.preventDefault();
    cancelEdit();
  }
}

function cancelEdit() {
  editingCell = null;
}

function handleTableKeydown(e: KeyboardEvent) {
  if (editingCell) return;
  if (!selectedCell) return;

  const { slot, rowIndex, col } = selectedCell;
  const item = getItemAtSlot(slot);

  if (e.key === 'Enter' || e.key === 'F2') {
    if (item) {
      e.preventDefault();
      void beginEdit(slot, item.index, col, item.row);
    }
    return;
  }
  if (e.key === 'Delete') {
    if (item) {
      e.preventDefault();
      selectedCell = null;
      void onDeleteRow(rowIndex, item.row);
    }
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const nextSlot = Math.max(0, Math.min(total - 1, slot + (e.key === 'ArrowDown' ? 1 : -1)));
    const nextItem = getItemAtSlot(nextSlot);
    if (nextItem) selectedCell = { slot: nextSlot, rowIndex: nextItem.index, col };
    return;
  }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    const idx = EDIT_COLS.indexOf(col);
    const nextCol =
      EDIT_COLS[
        Math.max(0, Math.min(EDIT_COLS.length - 1, idx + (e.key === 'ArrowRight' ? 1 : -1)))
      ]!;
    selectedCell = { slot, rowIndex, col: nextCol };
  }
}

function handleScroll(e: Event) {
  scrollTop = (e.currentTarget as HTMLDivElement).scrollTop;
}

function isSelected(slot: number, col: EditCol): boolean {
  return selectedCell?.slot === slot && selectedCell?.col === col;
}

function isEditing(slot: number, col: EditCol): boolean {
  return editingCell?.slot === slot && editingCell?.col === col;
}
</script>

<div class="flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-slate-950">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    bind:this={scrollEl}
    tabindex="0"
    role="grid"
    aria-label="词条数据表"
    class="relative min-h-0 flex-1 overflow-auto outline-none"
    onscroll={handleScroll}
    onkeydown={handleTableKeydown}
  >
    <div class="min-w-full w-max">
      <!-- 粘性紧凑表头 -->
      <div
        role="row"
        class="sticky top-0 z-10 grid border-b border-slate-200 bg-slate-50 text-[12.5px] font-semibold text-slate-600 select-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
        style={`grid-template-columns: ${gridTemplateColumns};`}
      >
        <div class="border-r border-slate-200/80 px-2 py-1.5 text-right font-mono tabular-nums dark:border-slate-800">
          #
        </div>

        <div class="relative border-r border-slate-200/80 px-2.5 py-1.5 dark:border-slate-800">
          词条
          <span
            role="separator"
            aria-orientation="vertical"
            title="拖拽调宽，双击恢复默认"
            class="absolute inset-y-0 right-0 w-1.5 cursor-col-resize hover:bg-indigo-400/60"
            onpointerdown={(e) => startResize('_word', 190, e)}
            ondblclick={() => resetColWidth('_word')}
          ></span>
        </div>

        <div class="relative border-r border-slate-200/80 px-2.5 py-1.5 dark:border-slate-800">
          编码
          <span
            role="separator"
            aria-orientation="vertical"
            title="拖拽调宽，双击恢复默认"
            class="absolute inset-y-0 right-0 w-1.5 cursor-col-resize hover:bg-indigo-400/60"
            onpointerdown={(e) => startResize('_code', 260, e)}
            ondblclick={() => resetColWidth('_code')}
          ></span>
        </div>

        <div class="relative border-r border-slate-200/80 px-2.5 py-1.5 text-right dark:border-slate-800">
          词频
          <span
            role="separator"
            aria-orientation="vertical"
            title="拖拽调宽，双击恢复默认"
            class="absolute inset-y-0 right-0 w-1.5 cursor-col-resize hover:bg-indigo-400/60"
            onpointerdown={(e) => startResize('_freq', 84, e)}
            ondblclick={() => resetColWidth('_freq')}
          ></span>
        </div>

        <div class="relative border-r border-slate-200/80 px-2 py-1.5 text-right dark:border-slate-800">
          候位
          <span
            role="separator"
            aria-orientation="vertical"
            title="拖拽调宽，双击恢复默认"
            class="absolute inset-y-0 right-0 w-1.5 cursor-col-resize hover:bg-indigo-400/60"
            onpointerdown={(e) => startResize('_rank', 60, e)}
            ondblclick={() => resetColWidth('_rank')}
          ></span>
        </div>

        <div class="px-1 py-1.5 text-center" aria-label="删除"></div>
      </div>

      <!-- 虚拟滚动主体 -->
      {#if !hasLoadedOnce && busy}
        <div class="px-5 py-10 text-center text-[13.5px] text-slate-400">正在处理词库...</div>
      {:else if total === 0}
        <div class="px-5 py-10 text-center text-[13.5px] text-slate-400">{emptyText}</div>
      {:else}
        <div class="relative" style={`height: ${spacerHeight}px;`}>
          <div
            class="absolute inset-x-0 top-0"
            style={`transform: translateY(${translateY}px);`}
          >
            {#each visibleItems as item (item.slot)}
              <div
                role="row"
                class="group grid items-stretch border-b border-slate-100 text-[13.5px] hover:bg-slate-50/90 dark:border-slate-800/70 dark:hover:bg-slate-800/35"
                style={`grid-template-columns: ${gridTemplateColumns}; height: ${ROW_HEIGHT}px;`}
              >
                {#if item.data}
                  {@const row = item.data.row}
                  {@const rowIdx = item.data.index}
                  <!-- 序号（自适应宽度，绝不截断） -->
                  <div class="flex items-center justify-end border-r border-slate-100 px-2 font-mono text-xs text-slate-400 tabular-nums select-none dark:border-slate-800/60">
                    {rowIdx + 1}
                  </div>

                  <!-- 词条（双击原地编辑） -->
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <div
                    role="gridcell"
                    tabindex="-1"
                    class={`relative flex min-w-0 cursor-cell items-center gap-1 border-r border-slate-100 px-2.5 font-medium text-slate-900 dark:border-slate-800/60 dark:text-slate-100 ${
                      isSelected(item.slot, 'word') && !isEditing(item.slot, 'word')
                        ? 'bg-indigo-50/50 ring-2 ring-inset ring-indigo-500/70 dark:bg-indigo-950/30'
                        : ''
                    }`}
                    title={`${row.word}（双击编辑；编辑时 Shift+Enter 可输入多行短语）`}
                    onclick={() => (selectedCell = { slot: item.slot, rowIndex: rowIdx, col: 'word' })}
                    ondblclick={() => void beginEdit(item.slot, rowIdx, 'word', row)}
                  >
                    {#if isEditing(item.slot, 'word')}
                      {#if editingCell?.multiline}
                        <div class="absolute top-0 left-0 z-30 w-72 rounded-lg border border-indigo-500 bg-white p-1.5 shadow-lg dark:bg-slate-900">
                          <textarea
                            bind:this={editTextareaEl}
                            rows="4"
                            class="w-full resize-y rounded border border-slate-200 bg-white px-2 py-1 text-xs leading-relaxed text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            bind:value={editDraft}
                            onblur={() => void commitEdit()}
                            onkeydown={handleTextareaKeydown}
                          ></textarea>
                          <div class="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                            <span>Enter 换行 · Ctrl+Enter 保存</span>
                            <span>Esc 取消</span>
                          </div>
                        </div>
                      {:else}
                        <input
                          bind:this={editInputEl}
                          type="text"
                          class="h-full w-full bg-white px-0.5 text-[13.5px] font-medium text-slate-900 outline-none ring-2 ring-inset ring-indigo-500 dark:bg-slate-900 dark:text-slate-100"
                          bind:value={editDraft}
                          onblur={() => {
                            if (!switchingToMultiline) void commitEdit();
                          }}
                          onkeydown={handleEditInputKeydown}
                        />
                      {/if}
                    {:else}
                      <span class="truncate">
                        {row.word.includes('\n') ? row.word.replace(/\r?\n/g, ' ↵ ') : row.word}
                      </span>
                      {#if row.word.includes('\n')}
                        <span
                          class="shrink-0 rounded bg-sky-100 px-1 text-[10px] text-sky-700 dark:bg-sky-950 dark:text-sky-300"
                          title="多行短语（双击可展开多行编辑）"
                        >
                          多行
                        </span>
                      {/if}
                      {#if row.missing}
                        <span
                          class="shrink-0 rounded bg-rose-100 px-1 text-[11px] text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                          title="重编码时单字表缺字"
                        >
                          缺
                        </span>
                      {/if}
                      {#if row.overridden}
                        <span
                          class="shrink-0 rounded bg-indigo-100 px-1 text-[11px] text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                          title="已手工修改"
                        >
                          改
                        </span>
                      {/if}
                    {/if}
                  </div>

                  <!-- 编码（双击原地编辑，弹性铺满剩余空间） -->
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <div
                    role="gridcell"
                    tabindex="-1"
                    class={`flex min-w-0 cursor-cell items-center border-r border-slate-100 px-2.5 font-mono text-[13px] text-indigo-700 dark:border-slate-800/60 dark:text-indigo-300 ${
                      isSelected(item.slot, 'code') && !isEditing(item.slot, 'code')
                        ? 'bg-indigo-50/50 ring-2 ring-inset ring-indigo-500/70 dark:bg-indigo-950/30'
                        : ''
                    }`}
                    title={`${row.code || '无编码'}（双击编辑）`}
                    onclick={() => (selectedCell = { slot: item.slot, rowIndex: rowIdx, col: 'code' })}
                    ondblclick={() => void beginEdit(item.slot, rowIdx, 'code', row)}
                  >
                    {#if isEditing(item.slot, 'code')}
                      <input
                        bind:this={editInputEl}
                        type="text"
                        class="h-full w-full bg-white px-0.5 font-mono text-[13px] text-indigo-700 outline-none ring-2 ring-inset ring-indigo-500 dark:bg-slate-900 dark:text-indigo-300"
                        bind:value={editDraft}
                        onblur={() => void commitEdit()}
                        onkeydown={handleEditInputKeydown}
                      />
                    {:else}
                      <span class="truncate">{row.code || '—'}</span>
                    {/if}
                  </div>

                  <!-- 词频（双击原地编辑） -->
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <div
                    role="gridcell"
                    tabindex="-1"
                    class={`flex min-w-0 cursor-cell items-center justify-end border-r border-slate-100 px-2.5 font-mono text-xs text-slate-500 tabular-nums dark:border-slate-800/60 dark:text-slate-400 ${
                      isSelected(item.slot, 'frequency') && !isEditing(item.slot, 'frequency')
                        ? 'bg-indigo-50/50 ring-2 ring-inset ring-indigo-500/70 dark:bg-indigo-950/30'
                        : ''
                    }`}
                    title="双击编辑词频"
                    onclick={() =>
                      (selectedCell = { slot: item.slot, rowIndex: rowIdx, col: 'frequency' })}
                    ondblclick={() => void beginEdit(item.slot, rowIdx, 'frequency', row)}
                  >
                    {#if isEditing(item.slot, 'frequency')}
                      <input
                        bind:this={editInputEl}
                        type="text"
                        inputmode="numeric"
                        class="h-full w-full bg-white px-0.5 text-right font-mono text-xs text-slate-900 outline-none ring-2 ring-inset ring-indigo-500 dark:bg-slate-900 dark:text-slate-100"
                        bind:value={editDraft}
                        onblur={() => void commitEdit()}
                        onkeydown={handleEditInputKeydown}
                      />
                    {:else}
                      <span class="truncate">{row.frequency ?? '—'}</span>
                    {/if}
                  </div>

                  <!-- 候位（双击原地编辑） -->
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <div
                    role="gridcell"
                    tabindex="-1"
                    class={`flex min-w-0 cursor-cell items-center justify-end border-r border-slate-100 px-2 font-mono text-xs text-slate-500 tabular-nums dark:border-slate-800/60 dark:text-slate-400 ${
                      isSelected(item.slot, 'rank') && !isEditing(item.slot, 'rank')
                        ? 'bg-indigo-50/50 ring-2 ring-inset ring-indigo-500/70 dark:bg-indigo-950/30'
                        : ''
                    }`}
                    title="双击编辑候位"
                    onclick={() => (selectedCell = { slot: item.slot, rowIndex: rowIdx, col: 'rank' })}
                    ondblclick={() => void beginEdit(item.slot, rowIdx, 'rank', row)}
                  >
                    {#if isEditing(item.slot, 'rank')}
                      <input
                        bind:this={editInputEl}
                        type="text"
                        inputmode="numeric"
                        class="h-full w-full bg-white px-0.5 text-right font-mono text-xs text-slate-900 outline-none ring-2 ring-inset ring-indigo-500 dark:bg-slate-900 dark:text-slate-100"
                        bind:value={editDraft}
                        onblur={() => void commitEdit()}
                        onkeydown={handleEditInputKeydown}
                      />
                    {:else}
                      <span class="truncate">{row.rank ?? '—'}</span>
                    {/if}
                  </div>

                  <!-- 独立行尾删除（仅 hover 浮现，不与编辑按钮相邻，删后可一键撤销） -->
                  <div class="flex items-center justify-center">
                    <button
                      type="button"
                      class="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 focus:opacity-100 group-hover:opacity-100 dark:hover:bg-rose-950/50"
                      title="删除此行（支持 Ctrl+Z 撤销）"
                      aria-label={`删除 ${row.word}`}
                      onclick={(e) => {
                        e.stopPropagation();
                        void onDeleteRow(rowIdx, row);
                      }}
                    >
                      <X class="h-3.5 w-3.5" />
                    </button>
                  </div>
                {:else}
                  <div class="flex items-center justify-end px-2 font-mono text-xs text-slate-300 dark:text-slate-700">
                    {item.slot + 1}
                  </div>
                  <div class="flex items-center px-2.5 text-xs text-slate-300 dark:text-slate-700">
                    加载中...
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>

  <!-- 轻薄底部状态条 -->
  <div class="flex h-7 shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
    <span class="tabular-nums">{visibleRangeText}</span>
    <span class="hidden sm:inline">双击单元格原地编辑 · Tab/Enter 切换 · Ctrl+Z 撤销</span>
  </div>
</div>
