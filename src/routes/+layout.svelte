<script lang="ts">
import '../app.css';
import { onMount } from 'svelte';
import { initColorSchemeSync } from '#lib/theme.ts';

let { children } = $props();

onMount(() => {
  return initColorSchemeSync();
});
</script>

<div class="h-dvh w-full overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
  {@render children()}
</div>
