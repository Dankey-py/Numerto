<script lang="ts">
  import { sfx } from '../audio';

  let {
    L,
    digits,
    min,
    possible = null,
    marks = $bindable({})
  }: {
    L: number;
    digits: number[];
    min: number;
    possible?: boolean[][] | null;
    marks?: Record<string, boolean>;
  } = $props();

  function toggle(p: number, d: number) {
    const k = `${p}:${d}`;
    marks = { ...marks, [k]: !marks[k] };
    sfx.key();
  }
</script>

<div class="tracker" style:--k={digits.length} role="grid" aria-label="Digit tracker">
  <div class="r head" role="row">
    <span class="ph"></span>
    {#each digits as d (d)}<span class="ch" role="columnheader">{d}</span>{/each}
  </div>
  {#each Array.from({ length: L }, (_, p) => p) as p (p)}
    {@const row = possible?.[p]}
    {@const left = row ? digits.filter((d) => row[d - min] && !marks[`${p}:${d}`]).length : -1}
    <div class="r" role="row">
      <span class="ph" role="rowheader">{p + 1}</span>
      {#each digits as d (d)}
        {@const logic = row ? !row[d - min] : false}
        {@const mark = !!marks[`${p}:${d}`]}
        <button
          class="c"
          class:logic
          class:mark
          class:only={left === 1 && !logic && !mark}
          role="gridcell"
          aria-label={`Position ${p + 1}, digit ${d}: ${logic ? 'ruled out by clues' : mark ? 'crossed out' : 'possible'}`}
          onclick={() => toggle(p, d)}>{d}</button
        >
      {/each}
    </div>
  {/each}
</div>

<style>
  .tracker { display: flex; flex-direction: column; gap: 3px; }
  .r { display: grid; grid-template-columns: 22px repeat(var(--k), minmax(0, 1fr)); gap: 3px; align-items: center; }
  .head .ch { text-align: center; font-size: 11px; font-weight: 650; opacity: 0.55; }
  .ph { font-size: 11px; font-weight: 700; opacity: 0.55; }
  .c {
    height: 28px;
    border-radius: 7px;
    font-size: 14px;
    font-weight: 720;
    color: var(--blue);
    background: var(--blue-wash);
    position: relative;
    transition: background 0.2s, color 0.2s, opacity 0.2s, transform 0.15s var(--spring);
  }
  .c:hover { transform: scale(1.08); }
  .c.logic { background: transparent; opacity: 0.22; }
  .c.mark { background: transparent; color: var(--red-ink); }
  .c.mark::after, .c.logic::after { content: ''; position: absolute; left: 18%; right: 18%; top: 50%; height: 2px; background: currentColor; transform: rotate(-35deg); }
  .c.only { background: var(--blue); color: var(--paper); }
</style>
