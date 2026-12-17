<script lang="ts">
import { X } from 'lucide-svelte';
import type { Snippet } from 'svelte';

interface Props {
  open: boolean;
  title: string;
  subtitle?: string;
  wide?: boolean;
  onClose: () => void;
  children: Snippet;
  footer?: Snippet;
}

let { open, title, subtitle, wide = false, onClose, children, footer }: Props = $props();
let dialogEl: HTMLDialogElement | undefined = $state();
const titleId = `modal-title-${Math.random().toString(36).slice(2, 8)}`;

$effect(() => {
  const el = dialogEl;
  if (!el) return;
  if (open && !el.open) {
    el.showModal();
  } else if (!open && el.open) {
    el.close();
  }
});

let pressedOutside = false;

function isOutsideDialog(e: PointerEvent, el: HTMLDialogElement): boolean {
  const rect = el.getBoundingClientRect();
  return (
    e.clientX < rect.left ||
    e.clientX > rect.right ||
    e.clientY < rect.top ||
    e.clientY > rect.bottom
  );
}

/** Safari 兼容回退：按下与抬起均落在内容框外才关闭，避免拖选文本到遮罩时误关 */
function handleBackdropPointerDown(e: PointerEvent) {
  const el = dialogEl;
  if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
  pressedOutside = isOutsideDialog(e, el);
}

function handleBackdropPointerUp(e: PointerEvent) {
  const el = dialogEl;
  if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
  if (pressedOutside && isOutsideDialog(e, el)) {
    el.close();
  }
  pressedOutside = false;
}
</script>

<dialog
  bind:this={dialogEl}
  class="dictx-modal"
  style={wide ? 'max-width: min(94vw, 960px);' : undefined}
  aria-labelledby={titleId}
  onclose={() => {
    if (open) onClose();
  }}
  onpointerdown={handleBackdropPointerDown}
  onpointerup={handleBackdropPointerUp}
  {...({ closedby: 'any' } as Record<string, string>)}
>
  <div
    class="flex max-h-[86dvh] w-[min(92vw,720px)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    style={wide ? 'width: min(94vw, 940px);' : undefined}
  >
    <div class="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
      <div class="min-w-0">
        <h2 id={titleId} class="text-base font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h2>
        {#if subtitle}
          <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        {/if}
      </div>
      <button
        type="button"
        class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        aria-label="关闭弹窗"
        onclick={onClose}
      >
        <X class="h-4 w-4" />
      </button>
    </div>

    <div class="flex-1 overflow-y-auto px-6 py-5">
      {@render children()}
    </div>

    {#if footer}
      <div class="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900/80">
        {@render footer()}
      </div>
    {/if}
  </div>
</dialog>
