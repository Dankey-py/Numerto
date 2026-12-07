<script lang="ts">
  // Full-width typographic announcements: hexes, hearts, eliminations. They never block input.
  // A hex also carries its Japanese word, brushed in big beside its name.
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
    <div
      class="slam {cur.tone ?? 'blue'}"
      class:has-kanji={!!cur.kanji}
      style:--ms={`${cur.ms ?? 1500}ms`}
      style:--n={cur.kanji ? [...cur.kanji.glyph].length : 1}
      role="status"
      aria-live="assertive"
    >
      {#if cur.kanji}<span class="ghost" lang="ja" aria-hidden="true">{cur.kanji.glyph}</span>{/if}
      <div class="band"></div>
      <div class="txt">
        {#if cur.kanji}<span class="glyph" lang="ja" aria-hidden="true">{cur.kanji.glyph}</span>{/if}
        <div class="words">
          <h2 class="display big">{cur.big}</h2>
          {#if cur.small}<p class="small">{cur.small}</p>{/if}
        </div>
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
  .has-kanji .band { height: clamp(250px, 46vh, 470px); }
  .red .band { background: var(--red); }
  .ink .band { background: var(--ink); }
  .txt { position: relative; color: var(--paper); padding: 0 var(--pad); animation: slide var(--ms) cubic-bezier(0.2, 0.9, 0.3, 1) both; white-space: nowrap; }
  .has-kanji .txt { display: flex; align-items: center; gap: clamp(20px, 3.5vw, 64px); }
  .big { font-size: clamp(72px, 15vw, 230px); }
  .has-kanji .big { font-size: clamp(64px, 11vw, 180px); }
  .small { font-weight: 650; font-size: clamp(16px, 1.8vw, 26px); letter-spacing: -0.01em; margin-top: 10px; white-space: normal; max-width: 40ch; }

  /* the kanji, brushed in top to bottom */
  .glyph {
    flex: none;
    font-weight: 800;
    font-size: min(clamp(130px, 27vh, 300px), calc(40vw / var(--n)));
    line-height: 1;
    animation: brush calc(var(--ms) * 0.3) cubic-bezier(0.3, 0.7, 0.2, 1) both;
  }

  /* an outline of the kanji, far too big, drifting behind everything */
  .ghost {
    position: absolute; left: 50%; top: 50%;
    font-weight: 800; line-height: 1; white-space: nowrap;
    font-size: min(118vh, calc(150vw / var(--n)));
    color: transparent;
    -webkit-text-stroke: 2px var(--blue);
    opacity: 0;
    animation: ghost var(--ms) ease-out both;
  }
  .red .ghost { -webkit-text-stroke-color: var(--red); }
  .ink .ghost { -webkit-text-stroke-color: var(--ink); }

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
  @keyframes brush {
    0% { clip-path: inset(0 0 100% 0); transform: scale(1.35) rotate(-4deg); filter: blur(8px); }
    60% { filter: blur(0); }
    100% { clip-path: inset(0 0 0 0); transform: none; filter: none; }
  }
  @keyframes ghost {
    0% { opacity: 0; transform: translate(-50%, -50%) scale(1.25) rotate(6deg); }
    20% { opacity: 0.16; }
    80% { opacity: 0.12; }
    100% { opacity: 0; transform: translate(-50%, -50%) scale(1) rotate(0deg); }
  }

  @media (max-width: 700px) {
    .has-kanji .txt { flex-direction: column; align-items: flex-start; gap: 6px; white-space: normal; }
    .glyph { font-size: min(17vh, calc(66vw / var(--n))); }
    .has-kanji .big { font-size: clamp(48px, 15vw, 80px); }
    .small { font-size: 15px; }
  }
</style>
