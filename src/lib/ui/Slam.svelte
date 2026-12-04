<script lang="ts">
  // Full-width typographic announcements: hexes, hearts, eliminations. They never block input.
  import type { SlamItem } from './types';

  let { queue = $bindable() }: { queue: SlamItem[] } = $props();
  const cur = $derived(queue[0]);

  $effect(() => {
    if (!cur) return;
    const id = cur.id;
    const t = setTimeout(() => {
      queue = queue.filter((q) => q.id !== id);
    }, cur.ms ?? 1500);
    return () => clearTimeout(t);
  });
</script>

{#if cur}
  {#key cur.id}
    <div class="slam {cur.tone ?? 'blue'}" style:--ms={`${cur.ms ?? 1500}ms`} role="status" aria-live="assertive">
      <div class="band"></div>
      <div class="txt">
        <h2 class="display big">{cur.big}</h2>
        {#if cur.small}<p class="small">{cur.small}</p>{/if}
      </div>
    </div>
  {/key}
{/if}

<style>
  .slam { position: fixed; inset: 0; z-index: 50; pointer-events: none; display: grid; align-items: center; overflow: hidden; }
  .band {
    position: absolute; left: 0; right: 0; top: 50%; height: clamp(180px, 34vh, 360px); translate: 0 -50%;
    background: var(--blue);
    animation: band var(--ms) var(--ease-out) both;
  }
  .red .band { background: var(--red); }
  .ink .band { background: var(--ink); }
  .txt { position: relative; color: var(--paper); padding: 0 var(--pad); animation: slide var(--ms) cubic-bezier(0.2, 0.9, 0.3, 1) both; white-space: nowrap; }
  .big { font-size: clamp(72px, 15vw, 230px); }
  .small { font-weight: 650; font-size: clamp(16px, 1.8vw, 26px); letter-spacing: -0.01em; margin-top: 10px; white-space: normal; max-width: 40ch; }
  @keyframes band {
    0% { clip-path: inset(0 100% 0 0); }
    18% { clip-path: inset(0 0 0 0); }
    80% { clip-path: inset(0 0 0 0); }
    100% { clip-path: inset(0 0 0 100%); }
  }
  @keyframes slide {
    0% { transform: translateX(40vw); opacity: 0; }
    16% { opacity: 1; }
    25% { transform: translateX(4vw); }
    78% { transform: translateX(0); opacity: 1; }
    100% { transform: translateX(-30vw); opacity: 0; }
  }
</style>
