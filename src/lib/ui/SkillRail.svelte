<script lang="ts">
  // The skill column: balls earned from streaks. Drag one onto a rival's vault to throw it,
  // or tap it to pick it up and then tap the vault.
  import { backOut } from 'svelte/easing';
  import { scale } from 'svelte/transition';
  import { sfx } from '../audio';
  import type { Hex } from '../engine/types';
  import { HEX_KANJI, HEX_NAME } from './kanji';
  import type { Aim } from './types';

  let {
    skills,
    max,
    readyIn,
    canThrow,
    aiming = $bindable(null),
    hot = $bindable(null),
    onthrow,
    onblocked
  }: {
    skills: Hex[];
    max: number;
    /** Rounds left before another skill may be thrown (0 = ready). */
    readyIn: number;
    /** It is this player's turn. */
    canThrow: boolean;
    aiming?: Aim | null;
    hot?: string | null;
    onthrow: (slot: number, target: string) => void;
    onblocked: (why: string) => void;
  } = $props();

  const usable = $derived(canThrow && readyIn === 0);
  const slots = $derived(Array.from({ length: max }, (_, i) => skills[i] ?? null));

  interface Drag {
    slot: number;
    sx: number;
    sy: number;
    x: number;
    y: number;
    moved: boolean;
  }
  let drag = $state<Drag | null>(null);

  const targetAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-cast]')?.dataset.cast ?? null;

  function blockedWhy() {
    if (readyIn > 0) return `Skills recharge: ready in ${readyIn} round${readyIn === 1 ? '' : 's'}`;
    return 'Throw skills on your turn';
  }

  function down(e: PointerEvent, slot: number) {
    if (e.button !== 0) return;
    if (!usable) return onblocked(blockedWhy());
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { slot, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, moved: false };
  }

  function move(e: PointerEvent) {
    if (!drag) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.moved && Math.hypot(drag.x - drag.sx, drag.y - drag.sy) > 6) {
      drag.moved = true;
      aiming = { slot: drag.slot, dragging: true };
      sfx.ui();
    }
    if (drag.moved) hot = targetAt(e.clientX, e.clientY);
  }

  function up(e: PointerEvent) {
    const d = drag;
    if (!d) return;
    drag = null;
    if (d.moved) {
      const t = targetAt(e.clientX, e.clientY);
      aiming = null;
      hot = null;
      if (t) onthrow(d.slot, t);
    } else {
      // A tap picks the ball up (or puts it back); then tap a rival's vault.
      aiming = aiming?.slot === d.slot ? null : { slot: d.slot, dragging: false };
      sfx.ui();
    }
  }

  function cancel() {
    if (!drag) return;
    drag = null;
    aiming = null;
    hot = null;
  }

  // Keyboard: Enter or Space picks the ball up; the vaults then offer a throw button.
  function key(e: MouseEvent, slot: number) {
    if (e.detail !== 0) return;
    if (!usable) return onblocked(blockedWhy());
    aiming = aiming?.slot === slot ? null : { slot, dragging: false };
  }
</script>

<aside class="rail" class:cooling={readyIn > 0} aria-label="Your skills">
  <span class="label b head">Skills <span class="count">{skills.length}/{max}</span></span>

  <ol class="slots">
    {#each slots as h, i}
      <li class="slot">
        {#if h}
          {@const k = HEX_KANJI[h]}
          <button
            class="ball"
            class:ready={usable}
            class:armed={aiming?.slot === i}
            class:lifted={drag?.slot === i && drag.moved}
            style:--n={[...k.glyph].length}
            aria-pressed={aiming?.slot === i}
            aria-label={`${HEX_NAME[h]} (${k.glyph}, ${k.romaji}). ${usable ? 'Drag onto a rival to throw it.' : blockedWhy()}`}
            title={`${k.glyph} (${k.kana}, ${k.romaji}): ${k.meaning}`}
            onpointerdown={(e) => down(e, i)}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={cancel}
            onclick={(e) => key(e, i)}
            in:scale={{ start: 0.2, duration: 520, easing: backOut }}
          >
            <span class="kj" lang="ja">{k.glyph}</span>
          </button>
          <span class="nm">{HEX_NAME[h]}</span>
        {:else}
          <span class="empty" aria-hidden="true"></span>
        {/if}
      </li>
    {/each}
  </ol>

  <p class="state" aria-live="polite">
    {#if readyIn > 0}<b>{readyIn}</b> round{readyIn === 1 ? '' : 's'} to recharge
    {:else if !skills.length}Streak ×3 earns one
    {:else if aiming}Tap a rival
    {:else if canThrow}Drag onto a rival
    {:else}Throw on your turn
    {/if}
  </p>
</aside>

{#if drag?.moved}
  {@const h = skills[drag.slot]}
  {#if h}
    <div class="ghost" class:hot={!!hot} style:left={`${drag.x}px`} style:top={`${drag.y}px`} style:--n={[...HEX_KANJI[h].glyph].length} aria-hidden="true">
      <span class="kj" lang="ja">{HEX_KANJI[h].glyph}</span>
    </div>
  {/if}
{/if}

<style>
  .rail {
    grid-area: rail;
    width: 92px;
    border-right: var(--rule) solid var(--blue);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding: 14px 8px;
    min-height: 0;
    overflow: hidden;
  }
  .head { display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 10.5px; }
  .count { font-weight: 650; opacity: 0.6; letter-spacing: 0.04em; }
  .slots { display: flex; flex-direction: column; gap: 12px; }
  .slot { display: flex; flex-direction: column; align-items: center; gap: 4px; }

  .ball, .empty, .ghost { --d: 60px; width: var(--d); height: var(--d); border-radius: 50%; flex: none; }
  .empty { border: var(--rule) dashed var(--blue-line); }
  .ball {
    display: grid;
    place-items: center;
    background: var(--blue);
    color: var(--paper);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    cursor: not-allowed;
    box-shadow: inset 0 -6px 0 rgba(0, 0, 0, 0.18);
    transition: transform 0.3s var(--spring), opacity 0.3s, box-shadow 0.3s;
  }
  .ball.ready { cursor: grab; animation: glow 1.8s var(--ease-out) infinite; }
  .ball.ready:hover { transform: scale(1.07); }
  .ball.armed { transform: scale(1.1); box-shadow: inset 0 -6px 0 rgba(0, 0, 0, 0.18), 0 0 0 4px var(--paper), 0 0 0 7px var(--blue); animation: none; }
  .ball.lifted { opacity: 0.25; animation: none; }
  .cooling .ball { opacity: 0.4; filter: grayscale(0.5); }
  .kj { font-weight: 800; line-height: 1; white-space: nowrap; letter-spacing: 0; font-size: calc(30px / max(1, var(--n) * 0.72)); }
  .nm { font-size: 9.5px; font-weight: 760; text-transform: uppercase; letter-spacing: 0.08em; }

  .state { font-size: 11px; font-weight: 650; line-height: 1.25; text-align: center; max-width: 80px; opacity: 0.75; }
  .state b { display: block; font-size: 30px; font-weight: 850; letter-spacing: -0.04em; line-height: 1; opacity: 1; }

  .ghost {
    position: fixed;
    z-index: 60;
    pointer-events: none;
    display: grid;
    place-items: center;
    translate: -50% -50%;
    scale: 1.15;
    background: var(--blue);
    color: var(--paper);
    box-shadow: 0 18px 30px -12px rgba(13, 58, 130, 0.55), inset 0 -6px 0 rgba(0, 0, 0, 0.18);
    transition: scale 0.25s var(--spring);
  }
  .ghost.hot { scale: 1.35; background: var(--ink); }

  @keyframes glow {
    0%, 100% { box-shadow: inset 0 -6px 0 rgba(0, 0, 0, 0.18), 0 0 0 0 rgba(20, 80, 168, 0.4); }
    50% { box-shadow: inset 0 -6px 0 rgba(0, 0, 0, 0.18), 0 0 0 8px rgba(20, 80, 168, 0); }
  }

  @media (max-width: 1080px) {
    .rail { width: 66px; gap: 10px; padding: 10px 4px; }
    .ball, .empty, .ghost { --d: 46px; }
    .kj { font-size: calc(24px / max(1, var(--n) * 0.72)); }
    .slots { gap: 8px; }
    .nm { font-size: 8.5px; }
    .head { font-size: 9.5px; }
    .state { font-size: 10px; max-width: 60px; }
    .state b { font-size: 22px; }
  }
</style>
