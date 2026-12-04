<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { backOut } from 'svelte/easing';
  import type { PlayerView } from '../engine/types';

  let { view, isHost, onrematch, onlobby, onmenu }: { view: PlayerView; isHost: boolean; onrematch: () => void; onlobby: () => void; onmenu: () => void } = $props();

  const ranked = $derived([...view.players].sort((a, b) => (a.place ?? 9) - (b.place ?? 9)));
  const winner = $derived(view.players.find((p) => p.id === view.winner));
  const iWon = $derived(!!view.me && view.winner === view.me);
  const title = $derived(winner ? (iWon ? 'You win.' : `${winner.name} wins.`) : 'No winner.');
  const name = (id: string | null) => (id === view.me ? 'you' : (view.players.find((p) => p.id === id)?.name ?? ''));
  const confetti = Array.from({ length: 46 }, () => ({
    d: Math.floor(Math.random() * 10),
    x: Math.random() * 100,
    delay: Math.random() * 1.6,
    dur: 2.6 + Math.random() * 2.4,
    r: Math.random() * 720 - 360,
    s: 0.6 + Math.random() * 1.6,
    ink: Math.random() < 0.3
  }));
</script>

<div class="result" role="dialog" aria-modal="true" aria-label="Match result" transition:fade={{ duration: 300 }}>
  {#if iWon}
    <div class="confetti" aria-hidden="true">
      {#each confetti as c, i (i)}
        <span class:ink={c.ink} style:left={`${c.x}%`} style:animation-delay={`${c.delay}s`} style:animation-duration={`${c.dur}s`} style:--r={`${c.r}deg`} style:font-size={`${c.s * 40}px`}>{c.d}</span>
      {/each}
    </div>
  {/if}
  <div class="inner">
    <p class="label">Match over · {view.round} round{view.round === 1 ? '' : 's'} · {view.log.length} guesses</p>
    <h2 class="display title"><span class="mask"><span class="rise">{title}</span></span></h2>

    <ol class="table">
      {#each ranked as p, i (p.id)}
        <li class:win={p.place === 1} in:fly={{ y: 30, duration: 500, delay: 300 + i * 110, easing: backOut }}>
          <span class="pl">{p.place ?? '–'}</span>
          <span class="nm">{p.name}{p.id === view.me && p.name !== 'You' ? ' (you)' : ''}</span>
          <span class="code">{p.secret ? p.secret.join('') : '••••'}</span>
          <span class="st label">{p.guesses} guesses · best streak ×{p.best}{view.rules.blood ? ` · ${p.hearts} ♥ left` : ''}</span>
          <span class="fate label b">{p.place === 1 ? 'Last vault standing' : p.out === 'cracked' ? `Cracked by ${name(p.outBy)}` : 'Bled out'}</span>
        </li>
      {/each}
    </ol>

    <div class="actions">
      {#if isHost}
        <button class="btn solid big" onclick={onrematch}>Rematch <span class="arr">→</span></button>
        <button class="btn big" onclick={onlobby}>Change rules</button>
      {:else}
        <span class="label pulse">Waiting for the host to start a rematch…</span>
      {/if}
      <button class="btn big" onclick={onmenu}>Menu</button>
    </div>
  </div>
</div>

<style>
  .result { position: fixed; inset: 0; z-index: 55; background: color-mix(in srgb, var(--paper) 94%, transparent); backdrop-filter: blur(6px); overflow-y: auto; }
  .inner { position: relative; min-height: 100%; padding: var(--pad); display: flex; flex-direction: column; justify-content: center; gap: 24px; max-width: 1200px; margin: 0 auto; }
  .title { font-size: clamp(64px, 11vw, 180px); margin-left: -0.05em; overflow-wrap: anywhere; }
  .table { border-top: var(--rule) solid var(--blue); }
  .table li { display: grid; grid-template-columns: 48px minmax(0, 1.4fr) auto minmax(0, 1.6fr) minmax(0, 1.2fr); gap: 16px; align-items: baseline; padding: 14px 0; border-bottom: var(--rule) solid var(--blue); }
  .table li.win { background: var(--blue); color: var(--paper); padding-left: 14px; padding-right: 14px; margin: 0 -14px; }
  .pl { font-weight: 850; font-size: 34px; letter-spacing: -0.05em; }
  .nm { font-weight: 800; font-size: clamp(20px, 2.2vw, 30px); letter-spacing: -0.04em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .code { font-weight: 850; font-size: clamp(24px, 2.6vw, 36px); letter-spacing: 0.05em; }
  .actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
  .pulse { animation: pulse 1.6s infinite; }
  .confetti { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
  .confetti span { position: absolute; top: -12%; font-weight: 900; color: var(--blue); animation: fall linear infinite; }
  .confetti span.ink { color: var(--ink); }
  @keyframes fall { to { transform: translateY(125vh) rotate(var(--r)); } }
  @media (max-width: 760px) {
    .table li { grid-template-columns: 36px 1fr auto; }
    .st, .fate { grid-column: 2 / -1; }
  }
</style>
