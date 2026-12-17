<script lang="ts" generics="T extends string">
export interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  title?: string;
  disabled?: boolean;
}

interface Props<V extends string> {
  options: ReadonlyArray<SegmentedOption<V>>;
  value: V;
  onChange: (value: V) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
}

let { options, value, onChange, ariaLabel, size = 'md' }: Props<T> = $props();
</script>

<div class="ui-seg" role="radiogroup" aria-label={ariaLabel}>
  {#each options as opt (opt.value)}
    <button
      type="button"
      role="radio"
      aria-checked={value === opt.value}
      disabled={opt.disabled}
      title={opt.title}
      class={`ui-seg-item ${value === opt.value ? 'ui-seg-active' : ''} ${size === 'sm' ? 'h-6 text-[11.5px]' : ''}`}
      onclick={() => {
        if (!opt.disabled && value !== opt.value) {
          onChange(opt.value);
        }
      }}
    >
      {opt.label}
    </button>
  {/each}
</div>
