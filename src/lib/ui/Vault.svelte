<script lang="ts">
  import { flip } from 'svelte/animate';
  import { backOut } from 'svelte/easing';
  import { fade, fly } from 'svelte/transition';
  import { sfx } from '../audio';
  import { BOT_INFO, type PlayerView, type ViewGuess, type ViewPlayer } from '../engine/types';
  import { figureFor } from '../halftone';
  import Halftone from './Halftone.svelte';
  import { HEX_KANJI } from './kanji';
  const hint = (h: keyof typeof HEX_KANJI) => {
    const k = HEX_KANJI[h];
    return `${k.glyph} (${k.kana}, ${k.romaji}): ${k.meaning}`;
  };

  let {
    p,
    view,
    rows,
    isMe,
    isTarget,
    canTarget,
    codesLeft = null,
    onselect,
    cast = null,
    castHot = false,
    oncast
  }: {
    p: ViewPlayer;
    view: PlayerView;
    rows: ViewGuess[];
    isMe: boolean;
    isTarget: boolean;
    canTarget: boolean;
    codesLeft?: number | null;
    onselect?: () => void;
    /** A skill ball is lifted and this vault can take it. */
    cast?: { glyph: string; name: string } | null;
    /** The dragged ball is over this vault. */
    castHot?: boolean;
    oncast?: () => void;
  } = $props();

  let peek = $state(true);
  const L = $derived(view.rules.length);
  const name = (id: string) => view.players.find((q) => q.id === id)?.name ?? '?';
  const isCurrent = $derived(view.current === p.id && view.phase === 'play');
  const tag = $derived(
    isMe ? 'You' : p.kind === 'bot' ? `Bot · ${BOT_INFO[p.bot ?? 'pro'].level}` : p.autopilot ? 'Offline · bot plays' : p.owner === 'local' ? 'Player' : 'Online'
  );
  const showSecret = $derived(!!p.secret && (!isMe || peek || view.phase === 'over'));
  const ordered = $derived([...rows].reverse());
</script>

<article
  class="vault"
  class:me={isMe}
  class:target={isTarget}
  class:out={!p.alive}
  class:current={isCurrent}
  class:clickable={canTarget}
  aria-label={`${p.name}${isMe ? ' (you)' : ''}`}
>
  <svelte:element
    this={canTarget ? 'button' : 'div'}
    class="head"
    role={canTarget ? undefined : 'group'}
    onclick={canTarget ? () => { sfx.ui(); onselect?.(); } : undefined}
    aria-pressed={canTarget ? isTarget : undefined}
  >
    <div class="av">
      <Halftone figure={figureFor(p)} size={84} ink={isTarget ? '#e7e4df' : '#141414'} under={isTarget ? 'rgba(231,228,223,0.12)' : 'rgba(20,20,20,0.07)'} />
      {#if isCurrent}<span class="turn-dot" aria-label="Their turn"></span>{/if}
    </div>
    <div class="id">
      <span class="label">{tag}</span>
      <h3 class="nm">{p.name}</h3>
      <div class="status">
        {#if view.rules.blood}
          <span class="hearts" aria-label={`${p.hearts} hearts`}>
            {#each Array.from({ length: view.rules.hearts }, (_, i) => i) as i (i)}
              <svg class="h" class:lost={i >= p.hearts} viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21 2.5 11.3A5.6 5.6 0 0 1 12 3.6a5.6 5.6 0 0 1 9.5 7.7Z" /></svg>
            {/each}
          </span>
          {#if p.alive}
            <span class="dry" aria-label={`${p.dry} of ${view.rules.dryLimit} duds`} title="Duds in a row">
              {#each Array.from({ length: view.rules.dryLimit }, (_, i) => i) as i (i)}<i class:on={i < p.dry}></i>{/each}
            </span>
          {/if}
        {/if}
        {#if p.streak > 0}<span class="chip streak" title="Guesses in a row with a digit in place">×{p.streak}</span>{/if}
        {#if p.smoke}<span class="chip fx" title={hint('smoke')}><span class="kj" lang="ja">{HEX_KANJI.smoke.glyph}</span> Smoke</span>{/if}
        {#if p.jam}<span class="chip fx" title={hint('jam')}><span class="kj" lang="ja">{HEX_KANJI.jam.glyph}</span> Jammed</span>{/if}
        {#if !isMe && p.alive}
          {#each p.skills as h}<span class="orb" lang="ja" title={`Holding ${hint(h)}`}>{[...HEX_KANJI[h].glyph][0]}</span>{/each}
        {/if}
      </div>
    </div>
    {#if isTarget}<span class="pill tgt">Target</span>{/if}
  </svelte:element>

  <div class="code" aria-label={showSecret ? `Code ${p.secret?.join(' ')}` : 'Hidden code'}>
    {#each Array.from({ length: L }, (_, i) => i) as i (i)}
      <span class="cd" class:shown={showSecret} style:--i={i}>
        <span class="face back">?</span>
        <span class="face front">{p.secret?.[i] ?? ''}</span>
      </span>
    {/each}
    {#if isMe && p.secret && view.phase !== 'over'}
      <button class="peek label" onclick={() => (peek = !peek)} aria-pressed={!peek}>{peek ? 'Hide' : 'Show'}</button>
    {/if}
  </div>

  {#if codesLeft !== null && p.alive}
    <div class="left">
      <span class="label">{isMe ? 'Codes left on your lock' : 'Codes that fit your clues'}</span>
      <b>{codesLeft.toLocaleString()}</b>
    </div>
  {/if}

  <ol class="log" aria-label={isMe ? 'Guesses at your vault' : `Guesses at ${p.name}'s vault`}>
    {#each ordered as g (g.n)}
      <li class="row" class:mine={g.by === view.me} class:redacted={g.code === null} in:fly={{ y: -24, duration: 420, easing: backOut }} animate:flip={{ duration: 300 }}>
        <span class="n">{String(g.n).padStart(2, '0')}</span>
        <span class="by">{g.by === view.me ? 'You' : name(g.by)}</span>
        <span class="g">{g.code ? g.code.join('') : '•'.repeat(L)}</span>
        {#if g.hits !== null}
          <span class="res" class:zero={g.hits === 0} class:full={g.hits === L}>
            <span class="bars" aria-hidden="true">{#each Array.from({ length: L }, (_, i) => i) as i (i)}<i class:on={i < (g.hits ?? 0)}></i>{/each}</span>
            <b>{g.hits}</b>
          </span>
        {:else if g.hidden}
          <span class="res hidden" title={hint(g.hidden)}
            ><span class="kj" lang="ja">{HEX_KANJI[g.hidden].glyph}</span><span class="label">{g.hidden === 'smoke' ? 'Smoke' : 'Blind'}</span><b>?</b></span
          >
        {:else}
          <span class="res hidden"><span class="label">Private</span></span>
        {/if}
      </li>
    {:else}
      <li class="empty label">{isMe ? 'Nobody has tried your lock yet' : 'No guesses yet'}</li>
    {/each}
  </ol>

  {#if cast}
    <button class="cast" class:hot={castHot} data-cast={p.id} onclick={() => oncast?.()} transition:fade={{ duration: 140 }}>
      <span class="cast-k" lang="ja">{cast.glyph}</span>
      <span class="label b">Throw {cast.name} at {p.name}</span>
    </button>
  {/if}

  {#if !p.alive}
    <div class="stamp" aria-hidden="true"><span>{p.out === 'cracked' ? 'Cracked' : 'Bled out'}</span></div>
  {/if}
</article>

<style>
  .vault {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    border-right: var(--rule) solid var(--blue);
    background: var(--paper);
    transition: background 0.3s;
  }
  .head {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    gap: 12px;
    padding: 14px 14px 12px;
    text-align: left;
    color: var(--blue);
    position: relative;
    isolation: isolate;
    border-bottom: var(--rule) solid var(--blue);
    width: 100%;
    transition: color 0.3s var(--ease);
  }
  .head::before { content: ''; position: absolute; inset: 0; z-index: -1; background: var(--blue); transform: scaleY(0); transform-origin: top; transition: transform 0.45s var(--ease-out); }
  .target .head { color: var(--paper); }
  .target .head::before { transform: scaleY(1); }
  .clickable .head:hover::before { transform: scaleY(0.08); }
  .clickable.target .head:hover::before { transform: scaleY(1); }
  .av { position: relative; width: 84px; height: 84px; }
  .turn-dot { position: absolute; right: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--red); box-shadow: 0 0 0 3px var(--paper); animation: pulse 1s infinite; }
  .id { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .nm { font-weight: 820; font-size: clamp(22px, 2vw, 30px); letter-spacing: -0.045em; line-height: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .status { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; min-height: 20px; }
  .hearts { display: inline-flex; gap: 2px; }
  .h { width: 16px; height: 15px; fill: var(--red); stroke: var(--red); stroke-width: 2; transition: fill 0.3s, transform 0.4s var(--spring); }
  .h.lost { fill: transparent; opacity: 0.6; transform: scale(0.85); }
  .target .h { stroke: #ff8a75; fill: #ff8a75; }
  .target .h.lost { fill: transparent; }
  .dry { display: inline-flex; gap: 2px; }
  .dry i { width: 7px; height: 7px; border-radius: 50%; border: 1.5px solid currentColor; opacity: 0.6; }
  .dry i.on { background: var(--red); border-color: var(--red); opacity: 1; }
  .chip { font-size: 11px; font-weight: 760; text-transform: uppercase; letter-spacing: 0.06em; padding: 2px 8px; border-radius: 999px; border: 1.5px solid currentColor; }
  .chip.streak { background: currentColor; }
  .chip.streak { color: var(--blue); background: var(--blue); color: var(--paper); }
  .target .chip.streak { background: var(--paper); color: var(--blue); }
  .chip.fx { color: var(--red-ink); border-color: var(--red); animation: pulse 1.4s infinite; }
  .target .chip.fx { color: #ffd0c7; }
  .tgt { position: absolute; right: 12px; top: 12px; font-size: 10px; padding: 4px 9px; }

  .code { display: flex; gap: 6px; padding: 14px; align-items: center; border-bottom: 1px solid var(--blue-line); perspective: 600px; }
  .cd { position: relative; width: 44px; height: 54px; transform-style: preserve-3d; transition: transform 0.7s var(--spring); transition-delay: calc(var(--i) * 90ms); }
  .cd.shown { transform: rotateY(180deg); }
  .face { position: absolute; inset: 0; display: grid; place-items: center; border-radius: 10px; backface-visibility: hidden; font-weight: 850; font-size: 30px; letter-spacing: -0.04em; }
  .back { border: var(--rule) dashed var(--blue-line); color: var(--blue-line); }
  .front { transform: rotateY(180deg); background: var(--blue); color: var(--paper); }
  .me .front { background: var(--ink); }
  .peek { margin-left: auto; padding: 6px 10px; border-radius: 999px; border: 1.5px solid var(--blue-line); font-size: 10.5px; }
  .peek:hover { border-color: var(--blue); }

  .left { display: flex; justify-content: space-between; align-items: baseline; padding: 8px 14px; border-bottom: 1px solid var(--blue-line); }
  .left .label { font-size: 10.5px; opacity: 0.75; }
  .left b { font-weight: 820; font-size: 22px; letter-spacing: -0.04em; }

  .log { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 4px 0 18px; min-height: 80px; }
  .row { display: grid; grid-template-columns: 26px minmax(0, 1fr) auto auto; align-items: center; gap: 8px; padding: 7px 14px; border-bottom: 1px solid var(--blue-line); }
  .row.mine { background: var(--blue-wash); }
  .row.redacted { opacity: 0.55; }
  .n { font-size: 11px; font-weight: 650; opacity: 0.55; }
  .by { font-size: 12.5px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .g { font-weight: 820; font-size: 24px; letter-spacing: 0.04em; line-height: 1; }
  .res { display: inline-flex; align-items: center; gap: 7px; min-width: 64px; justify-content: flex-end; }
  .res b { font-weight: 850; font-size: 24px; letter-spacing: -0.04em; min-width: 16px; text-align: right; }
  .res.zero b { color: var(--red-ink); }
  .res.full b { color: var(--paper); background: var(--blue); border-radius: 6px; padding: 0 6px; }
  .bars { display: inline-flex; gap: 2px; }
  .bars i { width: 5px; height: 16px; border-radius: 2px; background: var(--blue-line); }
  .bars i.on { background: var(--blue); }
  .res.hidden .label { font-size: 10px; opacity: 0.7; }
  .res.hidden .kj { font-weight: 800; font-size: 13px; }
  .chip .kj { font-weight: 800; letter-spacing: 0; text-transform: none; }
  .empty { padding: 18px 14px; opacity: 0.5; font-size: 11px; }

  .orb { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--blue); color: var(--paper); font-size: 11px; font-weight: 800; }
  .target .orb { background: var(--paper); color: var(--blue); }

  .cast {
    position: absolute; inset: 6px; z-index: 3;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
    border: var(--rule) dashed var(--blue); border-radius: 18px;
    background: rgba(231, 228, 223, 0.88); color: var(--blue);
    transition: background 0.2s, color 0.2s, transform 0.25s var(--spring);
  }
  .cast:hover, .cast.hot { background: var(--blue); color: var(--paper); border-style: solid; transform: scale(0.985); }
  .cast-k { font-weight: 800; font-size: clamp(54px, 6vw, 96px); line-height: 1; }

  .out .head, .out .code, .out .log, .out .left { opacity: 0.45; filter: grayscale(0.4); }
  .stamp { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
  .stamp span {
    font-weight: 900; font-size: clamp(30px, 3.6vw, 52px); letter-spacing: -0.04em; text-transform: uppercase;
    color: var(--red); border: 4px solid var(--red); border-radius: 14px; padding: 6px 16px 4px;
    transform: rotate(-14deg); animation: stamp 0.55s var(--spring) both; background: rgba(231, 228, 223, 0.6);
  }
  @keyframes stamp { from { transform: rotate(-14deg) scale(2.4); opacity: 0; } to { transform: rotate(-14deg) scale(1); opacity: 1; } }
</style>
