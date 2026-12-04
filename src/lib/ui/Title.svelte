<script lang="ts">
  import { onMount } from 'svelte';
  import { isMuted, setMuted, sfx } from '../audio';
  import type { Figure } from '../halftone';
  import Halftone from './Halftone.svelte';
  import Roller from './Roller.svelte';

  type Dest = 'solo' | 'local' | 'host' | 'join' | 'howto';
  let { go }: { go: (d: Dest) => void } = $props();

  let code = $state([4, 0, 2, 4]);
  let muted = $state(isMuted());
  let angle = $state(-18);
  let dialEl: HTMLDivElement;

  const items: { id: Dest; t: string; d: string }[] = [
    { id: 'solo', t: 'Solo', d: 'You against 1–3 bots' },
    { id: 'local', t: 'Pass & play', d: '2–4 players, one device' },
    { id: 'host', t: 'Host online', d: 'Open a room, share the code' },
    { id: 'join', t: 'Join online', d: 'Enter a room code' },
    { id: 'howto', t: 'How to play', d: 'The rules in one minute' }
  ];
  const faces: Figure[] = ['dicey', 'penny', 'combo', 'abacus'];

  // ---- the dial: drag it, flick it, it ticks at every digit ----
  let dragging = false;
  let lastA = 0;
  let vel = 0;
  let tickAcc = 0;
  const pointerAngle = (e: PointerEvent) => {
    const r = dialEl.getBoundingClientRect();
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
  };
  function turn(delta: number) {
    angle += delta;
    tickAcc += delta;
    if (Math.abs(tickAcc) >= 36) {
      tickAcc = 0;
      sfx.roll();
      const i = Math.floor(Math.random() * 4);
      code[i] = (code[i] + (delta > 0 ? 1 : 9)) % 10;
    }
  }
  function down(e: PointerEvent) {
    dragging = true;
    vel = 0;
    lastA = pointerAngle(e);
    dialEl.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const a = pointerAngle(e);
    let d = a - lastA;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    lastA = a;
    vel = d;
    turn(d);
  }
  function up() {
    dragging = false;
  }

  onMount(() => {
    let raf = 0;
    const loop = () => {
      if (!dragging) {
        if (Math.abs(vel) > 0.05) {
          turn(vel);
          vel *= 0.95;
        } else angle += 0.04;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const t = setInterval(() => {
      code = code.map(() => Math.floor(Math.random() * 10));
    }, 3200);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(t);
    };
  });
</script>

<main class="title">
  <div class="top">
    <span class="pill fade-up" style="animation-delay: 0.55s">2026</span>
    <button
      class="pill fade-up"
      style="animation-delay: 0.62s"
      aria-pressed={!muted}
      onclick={() => {
        muted = !muted;
        setMuted(muted);
        sfx.ui();
      }}>{muted ? 'Sound off' : 'Sound on'}</button
    >
  </div>

  <h1 class="word display" aria-label="Numerto">
    {#each 'Numerto'.split('') as ch, i (i)}<span class="mask" aria-hidden="true"
        ><span class="rise" style:animation-delay={`${0.04 * i}s`}>{ch}</span></span
      >{/each}
  </h1>

  <div class="hero display" aria-hidden="true">
    <span class="mask"><span class="rise" style="animation-delay: 0.32s"><Roller value={code} /></span></span>
  </div>

  <div
    class="dial"
    bind:this={dialEl}
    style:transform={`rotate(${angle}deg)`}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    role="presentation"
  >
    <Halftone figure="dial" size={620} cell={5} fit />
  </div>

  <div class="right">
    <p class="blurb label fade-up" style="animation-delay: 0.5s">
      A code-breaking duel<br />for 2 to 4 players
    </p>

    <nav class="menu" aria-label="Main menu">
      {#each items as it, i (it.id)}
        <button
          class="mi fade-up"
          style:animation-delay={`${0.6 + i * 0.07}s`}
          onclick={() => {
            sfx.ui();
            go(it.id);
          }}
        >
          <span class="no">{String(i + 1).padStart(2, '0')}</span>
          <span class="tx"><span class="t">{it.t}</span><span class="d label">{it.d}</span></span>
          <span class="arr" aria-hidden="true">→</span>
        </button>
      {/each}
    </nav>

    <footer class="credits fade-up" style="animation-delay: 1s">
      <div>
        <p class="label">Presented by</p>
        <p class="label b">Four rival bots</p>
      </div>
      <div class="faces">
        {#each faces as f (f)}<Halftone figure={f} size={58} />{/each}
      </div>
    </footer>
  </div>
</main>

<style>
  .title {
    --big: clamp(84px, min(18.5vw, 27svh), 300px);
    position: relative;
    min-height: 100svh;
    padding: var(--pad);
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    grid-template-rows: auto auto 1fr;
    column-gap: 20px;
    overflow: hidden;
  }
  .top {
    position: absolute;
    top: var(--pad);
    right: var(--pad);
    display: flex;
    gap: 8px;
    z-index: 3;
  }
  .top .pill { font-size: clamp(12px, 1.2vw, 17px); padding: 0.55em 1.3em 0.5em; }
  .word {
    grid-column: 1 / -1;
    grid-row: 1;
    font-size: var(--big);
    margin: 0 0 0 -0.045em;
    display: flex;
    position: relative;
    z-index: 1;
  }
  .hero {
    grid-column: 3 / 9;
    grid-row: 2;
    align-self: start;
    font-size: var(--big);
    margin-top: -0.07em;
    position: relative;
    z-index: 2;
    letter-spacing: -0.06em;
  }
  .dial {
    position: absolute;
    left: calc(var(--pad) * -1.4);
    top: calc(var(--pad) + var(--big) * 1.25);
    width: clamp(260px, min(36vw, 62svh), 640px);
    aspect-ratio: 1;
    z-index: 2;
    cursor: grab;
    touch-action: none;
    animation: dialIn 1.4s var(--ease-out) 0.25s both;
  }
  .dial:active { cursor: grabbing; }
  @keyframes dialIn { from { opacity: 0; translate: -30% 10%; } to { opacity: 1; translate: 0 0; } }
  .right {
    grid-column: 9 / -1;
    grid-row: 2 / 4;
    display: flex;
    flex-direction: column;
    gap: clamp(14px, 2.2vh, 26px);
    padding-top: clamp(8px, 2vh, 24px);
    position: relative;
    z-index: 3;
  }
  .blurb { font-size: clamp(13px, 1.45vw, 21px); letter-spacing: 0.07em; font-weight: 450; }
  .menu { display: flex; flex-direction: column; border-top: var(--rule) solid var(--blue); }
  .mi {
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-columns: 2.8em 1fr 1.4em;
    align-items: center;
    gap: 10px;
    padding: clamp(10px, 1.5vh, 16px) 4px;
    border-bottom: var(--rule) solid var(--blue);
    text-align: left;
    color: var(--blue);
    transition: color 0.25s var(--ease), padding 0.35s var(--ease-out);
  }
  .mi::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--blue);
    transform: scaleY(0);
    transform-origin: bottom;
    transition: transform 0.38s var(--ease-out);
    z-index: -1;
  }
  .mi:hover, .mi:focus-visible { color: var(--paper); padding-left: 14px; padding-right: 14px; }
  .mi:hover::before, .mi:focus-visible::before { transform: scaleY(1); }
  .no { font-weight: 600; font-size: 14px; letter-spacing: 0.02em; }
  .t { font-weight: 800; font-size: clamp(24px, 2.3vw, 36px); letter-spacing: -0.045em; line-height: 1; white-space: nowrap; }
  .tx { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .d { opacity: 0.75; font-size: 11px; }
  .arr { font-size: 22px; transition: transform 0.35s var(--ease-out); justify-self: end; }
  .mi:hover .arr { transform: translateX(4px); }
  .credits { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-top: auto; }
  .credits .label { font-size: clamp(12px, 1.2vw, 16px); }
  .faces { display: flex; gap: 2px; }

  @media (max-width: 1180px) {
    .hero { grid-column: 2 / 9; }
    .right { grid-column: 8 / -1; }
  }
  @media (max-width: 860px) {
    .title { --big: 22vw; grid-template-rows: auto auto auto auto; padding-top: calc(var(--pad) + 44px); }
    .hero { grid-column: 4 / -1; text-align: right; margin-top: -0.04em; }
    .dial { width: 54vw; top: calc(var(--pad) + 44px + 24vw); left: -10vw; }
    .right { grid-column: 1 / -1; grid-row: 4; padding-top: 30vw; }
    .blurb { text-align: right; }
  }
</style>
