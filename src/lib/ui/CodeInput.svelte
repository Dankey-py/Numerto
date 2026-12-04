<script lang="ts">
  import { backOut, cubicOut } from 'svelte/easing';
  import { fly } from 'svelte/transition';
  import { sfx } from '../audio';

  let {
    draft = $bindable(),
    cursor = $bindable(0),
    digits,
    min,
    possible = null,
    locking = false,
    shake = false,
    big = false
  }: {
    draft: (number | null)[];
    cursor?: number;
    digits: number[];
    min: number;
    /** possible[pos][digit - min]: false when the clues rule that digit out there. */
    possible?: boolean[][] | null;
    locking?: boolean;
    shake?: boolean;
    big?: boolean;
  } = $props();

  let dir = $state(1);
  const L = $derived(draft.length);

  export function type(d: number) {
    if (!digits.includes(d)) return;
    dir = 1;
    draft[cursor] = d;
    sfx.key();
    if (cursor < L - 1) cursor++;
  }
  export function erase() {
    if (draft[cursor] === null && cursor > 0) cursor--;
    draft[cursor] = null;
    sfx.erase();
  }
  export function move(dx: number) {
    cursor = (cursor + dx + L) % L;
    sfx.roll();
  }
  export function roll(dy: number, at = cursor) {
    const cur = draft[at];
    const i = cur === null ? (dy > 0 ? -1 : 0) : digits.indexOf(cur);
    const next = digits[(i + dy + digits.length) % digits.length];
    dir = dy > 0 ? 1 : -1;
    draft[at] = next;
    sfx.roll();
  }
  export function clear() {
    for (let i = 0; i < L; i++) draft[i] = null;
    cursor = 0;
    sfx.erase();
  }
  export function fill(code: number[]) {
    for (let i = 0; i < L; i++) draft[i] = code[i] ?? null;
    cursor = 0;
  }

  let wheelAcc = 0;
  function wheel(e: WheelEvent, i: number) {
    e.preventDefault();
    wheelAcc += e.deltaY;
    if (Math.abs(wheelAcc) < 40) return;
    cursor = i;
    roll(wheelAcc > 0 ? 1 : -1, i);
    wheelAcc = 0;
  }
</script>

<div class="ci" class:big>
  <div class="slots" class:shake style:--L={L} role="group" aria-label="Code slots">
    {#each draft as d, i (i)}
      {@const bad = d !== null && possible ? !possible[i][d - min] : false}
      <button
        type="button"
        class="slot"
        class:active={i === cursor}
        class:filled={d !== null}
        class:bad
        class:locking
        style:--i={i}
        aria-label={`Slot ${i + 1}: ${d ?? 'empty'}`}
        onclick={() => (cursor = i)}
        onwheel={(e) => wheel(e, i)}
      >
        <span class="arrow up" aria-hidden="true">▲</span>
        <span class="win">
          {#key d}
            <span
              class="dig"
              in:fly={{ y: -46 * dir, duration: 280, easing: backOut }}
              out:fly={{ y: 46 * dir, duration: 200, easing: cubicOut }}>{d ?? ''}</span
            >
          {/key}
        </span>
        <span class="arrow down" aria-hidden="true">▼</span>
        <span class="pos" aria-hidden="true">{i + 1}</span>
      </button>
    {/each}
  </div>

  <div class="keys" style:--k={digits.length + 1}>
    {#each digits as d (d)}
      {@const dead = possible ? !possible[cursor]?.[d - min] : false}
      <button type="button" class="key" class:dead onclick={() => type(d)} aria-label={`Digit ${d}`}>{d}</button>
    {/each}
    <button type="button" class="key del" onclick={erase} aria-label="Erase">⌫</button>
  </div>
</div>

<style>
  .ci { display: flex; flex-direction: column; gap: 12px; }
  .slots { display: grid; grid-template-columns: repeat(var(--L), minmax(0, 1fr)); gap: 8px; }
  .slot {
    position: relative;
    height: clamp(78px, 10vh, 104px);
    border: var(--rule) solid var(--blue-line);
    border-radius: 16px;
    background: var(--paper);
    color: var(--blue);
    display: grid;
    place-items: center;
    overflow: hidden;
    transition: border-color 0.2s, background 0.25s var(--ease), color 0.25s, transform 0.2s var(--spring);
  }
  .big .slot { height: clamp(96px, 16vh, 150px); border-radius: 22px; }
  .slot:hover { border-color: var(--blue); }
  .slot.active { border-color: var(--blue); border-width: 3px; transform: translateY(-3px); }
  .slot.filled { background: var(--blue-wash); }
  .slot.bad .dig { text-decoration: line-through; text-decoration-thickness: 4px; opacity: 0.55; }
  .win { position: relative; display: grid; place-items: center; width: 100%; height: 100%; }
  .dig { grid-area: 1 / 1; font-weight: 850; font-size: clamp(48px, 7vh, 68px); letter-spacing: -0.05em; line-height: 1; }
  .big .dig { font-size: clamp(64px, 11vh, 110px); }
  .pos { position: absolute; left: 9px; top: 6px; font-size: 11px; font-weight: 650; opacity: 0.5; }
  .arrow { position: absolute; left: 50%; translate: -50% 0; font-size: 9px; opacity: 0; transition: opacity 0.2s; }
  .arrow.up { top: 5px; }
  .arrow.down { bottom: 5px; }
  .slot.active .arrow, .slot:hover .arrow { opacity: 0.45; }
  .slot.locking { animation: lockflash 0.5s var(--ease) both; animation-delay: calc(var(--i) * 85ms); }
  @keyframes lockflash {
    0% { background: var(--blue-wash); }
    35% { background: var(--blue); color: var(--paper); transform: translateY(-6px) scale(1.04); }
    100% { background: var(--blue-wash); }
  }
  .shake { animation: shake 0.42s var(--ease); }

  .keys { display: grid; grid-template-columns: repeat(var(--k), minmax(0, 1fr)); gap: 5px; }
  .key {
    height: 46px;
    border-radius: 12px;
    border: var(--rule) solid var(--blue-line);
    font-weight: 780;
    font-size: 20px;
    color: var(--blue);
    transition: background 0.15s, color 0.15s, transform 0.1s, opacity 0.2s, border-color 0.2s;
  }
  .key:hover { border-color: var(--blue); }
  .key:active { background: var(--blue); color: var(--paper); transform: scale(0.92); }
  .key.dead { opacity: 0.32; text-decoration: line-through; }
  .key.del { font-size: 18px; }
  @media (max-width: 560px) {
    .key { height: 42px; font-size: 18px; border-radius: 10px; }
    .keys { gap: 4px; }
  }
</style>
