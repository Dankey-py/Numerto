<script lang="ts">
  import { onMount } from 'svelte';
  import { sfx } from '../audio';

  let {
    remainingMs,
    turnMs,
    viewAt,
    waiting = false,
    mine = false
  }: { remainingMs: number | null; turnMs: number; viewAt: number; waiting?: boolean; mine?: boolean } = $props();

  let left = $state(0);
  let lastSec = -1;

  onMount(() => {
    let raf = 0;
    const loop = () => {
      if (remainingMs !== null) {
        left = Math.max(0, remainingMs - (performance.now() - viewAt));
        const sec = Math.ceil(left / 1000);
        if (mine && sec !== lastSec && sec <= 3 && sec > 0) sfx.tick(sec <= 2);
        lastSec = sec;
      } else left = turnMs;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });

  const frac = $derived(turnMs ? Math.min(1, left / turnMs) : 0);
  const urgent = $derived(remainingMs !== null && left < 3200);
</script>

{#if turnMs > 0}
  <div class="timer" class:urgent class:waiting role="timer" aria-label={waiting ? 'Clock starts when you reveal' : `${Math.ceil(left / 1000)} seconds left`}>
    <div class="track"><div class="fill" style:transform={`scaleX(${waiting ? 1 : frac})`}></div></div>
    <span class="sec">{waiting ? '—' : String(Math.ceil(left / 1000)).padStart(2, '0')}<small>s</small></span>
  </div>
{/if}

<style>
  .timer { display: flex; align-items: center; gap: 14px; }
  .track { flex: 1; height: 10px; border-radius: 999px; background: var(--blue-wash); overflow: hidden; }
  .fill { height: 100%; background: var(--blue); transform-origin: left; border-radius: 999px; }
  .sec { font-weight: 850; font-size: 34px; letter-spacing: -0.05em; min-width: 2.4ch; text-align: right; line-height: 1; }
  .sec small { font-size: 0.45em; margin-left: 2px; letter-spacing: 0; }
  .urgent .fill { background: var(--red); }
  .urgent .sec { color: var(--red-ink); animation: shake 0.5s infinite; }
  .waiting .fill { opacity: 0.35; }
</style>
