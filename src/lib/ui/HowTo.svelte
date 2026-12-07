<script lang="ts">
  import Halftone from './Halftone.svelte';
  import { HEX_KANJI } from './kanji';

  let { onback, onplay }: { onback: () => void; onplay: () => void } = $props();

  const secret = [4, 0, 2, 4];
  const examples = [
    { g: [4, 4, 4, 4], note: 'The 4s in slots 1 and 4 are in place. The other two 4s are not.' },
    { g: [0, 4, 4, 2], note: 'Every digit is in the code, none in the right slot. Wrong place counts for nothing.' },
    { g: [4, 0, 9, 9], note: 'Two in place. You never learn which two.' }
  ];
  const hits = (g: number[]) => g.filter((d, i) => d === secret[i]).length;
  const hexes = [
    { at: '×3', name: 'Smoke', k: HEX_KANJI.smoke, what: 'Their next result is hidden from them.' },
    { at: '×4', name: 'Blindfold', k: HEX_KANJI.blind, what: 'One of their clues goes dark.' },
    { at: '×5', name: 'Jam', k: HEX_KANJI.jam, what: 'They skip a turn.' }
  ];
</script>

<main class="how">
  <header class="bar">
    <button class="btn small" onclick={onback}><span aria-hidden="true">←</span> Menu</button>
    <span class="pill">How to play</span>
  </header>

  <h1 class="display"><span class="mask"><span class="rise">One clue.</span></span></h1>

  <section class="s">
    <span class="no">01</span>
    <div>
      <h2 class="headline">The lock</h2>
      <p>Every player hides a secret code: 4 digits, 0 to 9, repeats allowed. The host can change all of that, for example only digits 1 to 6, 3 or 5 slots, or no repeats.</p>
    </div>
  </section>

  <section class="s">
    <span class="no">02</span>
    <div>
      <h2 class="headline">The only clue</h2>
      <p>Guess a rival’s code. You are told how many digits are right <b>and</b> in the right place. That is all you get.</p>
      <div class="ex">
        <div class="secret"><span class="label">Secret</span><span class="big">{secret.join('')}</span></div>
        {#each examples as e (e.g.join(''))}
          <div class="exr">
            <span class="g">{#each e.g as d, i (i)}<span class:hit={d === secret[i]}>{d}</span>{/each}</span>
            <span class="eq">→</span>
            <span class="n" class:zero={hits(e.g) === 0}>{hits(e.g)}</span>
            <span class="note">{e.note}</span>
          </div>
        {/each}
      </div>
    </div>
  </section>

  <section class="s">
    <span class="no">03</span>
    <div>
      <h2 class="headline">Crack it</h2>
      <p>Get every digit in place and that vault is cracked: its owner is out. Play 1v1, 1v1v1 or 1v1v1v1. The last vault standing wins. With three or more, choose your target each turn (free aim) or always hit the next player (ring).</p>
    </div>
  </section>

  <section class="s">
    <span class="no">04</span>
    <div>
      <h2 class="headline">Streaks earn skills</h2>
      <p>A streak is guesses in a row with at least one digit in place. Each step of the ladder drops a skill ball into your skill column:</p>
      <ul class="hexes">
        {#each hexes as h (h.name)}
          <li>
            <span class="kj" lang="ja" style:--n={[...h.k.glyph].length}>{h.k.glyph}</span>
            <span class="hx">
              <span><b>{h.at} {h.name}.</b> {h.what}</span>
              <span class="rd"><span lang="ja">{h.k.kana}</span> · {h.k.romaji} · “{h.k.meaning}”</span>
            </span>
          </li>
        {/each}
      </ul>
      <p class="note">On your turn, drag a ball onto any rival to throw it (or tap the ball, then the rival). Hold three at most. After a throw, wait two rounds before the next. Past ×5, every second pick earns another. Each skill flashes its Japanese word when it lands.</p>
    </div>
  </section>

  <section class="s blood">
    <span class="no">05</span>
    <div>
      <h2 class="headline">Blood mode</h2>
      <p>Everyone gets hearts. Miss every digit too many times in a row (the host picks 2 to 6), or let the clock run out, and you lose a heart. Each lost heart cuts your think time by 20%. No hearts left: you bleed out.</p>
    </div>
  </section>

  <section class="s">
    <span class="no">06</span>
    <div>
      <h2 class="headline">Controls</h2>
      <ul class="keys">
        <li><kbd>0–9</kbd> type a digit</li>
        <li><kbd>←</kbd><kbd>→</kbd> move between slots</li>
        <li><kbd>↑</kbd><kbd>↓</kbd> or scroll: roll a slot</li>
        <li><kbd>Enter</kbd> lock in</li>
        <li><kbd>[</kbd><kbd>]</kbd> switch target</li>
        <li><kbd>Esc</kbd> clear</li>
      </ul>
    </div>
  </section>

  <footer class="end">
    <div class="faces" aria-hidden="true">
      <Halftone figure="dicey" size={90} />
      <Halftone figure="penny" size={90} />
      <Halftone figure="combo" size={90} />
      <Halftone figure="abacus" size={90} />
    </div>
    <button class="btn solid big" onclick={onplay}>Play solo <span class="arr">→</span></button>
  </footer>
</main>

<style>
  .how { padding: var(--pad); max-width: 1280px; margin: 0 auto; }
  .bar { display: flex; justify-content: space-between; align-items: center; }
  h1 { font-size: clamp(80px, 15vw, 230px); margin: clamp(24px, 6vh, 70px) 0 clamp(20px, 4vh, 48px) -0.05em; }
  .s { display: grid; grid-template-columns: minmax(60px, 2fr) minmax(0, 10fr); gap: 20px; padding: 26px 0 30px; border-top: var(--rule) solid var(--blue); }
  .no { font-weight: 850; font-size: clamp(36px, 4vw, 60px); letter-spacing: -0.05em; line-height: 0.9; }
  .headline { font-size: clamp(32px, 3.6vw, 56px); margin-bottom: 12px; }
  p { font-size: clamp(16px, 1.45vw, 21px); line-height: 1.4; max-width: 60ch; font-weight: 460; }
  .ex { margin-top: 22px; border-top: 1px solid var(--blue-line); }
  .secret { display: flex; align-items: baseline; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--blue-line); }
  .big { font-weight: 850; font-size: clamp(44px, 5vw, 72px); letter-spacing: 0.02em; line-height: 1; color: var(--ink); }
  .exr { display: grid; grid-template-columns: auto auto auto minmax(0, 1fr); gap: 16px; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--blue-line); }
  .g { font-weight: 850; font-size: clamp(36px, 4vw, 56px); letter-spacing: 0.03em; line-height: 1; }
  .g .hit { color: var(--paper); background: var(--blue); border-radius: 6px; }
  .eq { font-size: 26px; opacity: 0.5; }
  .n { font-weight: 900; font-size: clamp(40px, 4.4vw, 64px); letter-spacing: -0.05em; line-height: 1; }
  .n.zero { color: var(--red-ink); }
  .note { font-size: 15px; line-height: 1.35; opacity: 0.85; max-width: 44ch; }
  .keys { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; font-size: clamp(16px, 1.45vw, 20px); }
  .hexes { margin-top: 16px; border-top: 1px solid var(--blue-line); font-size: clamp(16px, 1.45vw, 20px); }
  .hexes li { display: grid; grid-template-columns: clamp(96px, 11vw, 150px) minmax(0, 1fr); align-items: center; gap: 18px; padding: 12px 0; border-bottom: 1px solid var(--blue-line); }
  .hexes .kj { font-weight: 800; font-size: calc(clamp(56px, 6.4vw, 92px) / max(1, var(--n) * 0.62)); line-height: 1; white-space: nowrap; }
  .hx { display: flex; flex-direction: column; gap: 4px; line-height: 1.35; }
  .rd { font-size: 0.8em; font-weight: 650; letter-spacing: 0.03em; opacity: 0.75; }
  .note { margin-top: 12px; font-size: 15px; opacity: 0.8; }
  .blood .headline { color: var(--red-ink); }
  kbd { display: inline-block; min-width: 2em; text-align: center; padding: 3px 7px; margin-right: 4px; border: var(--rule) solid var(--blue); border-radius: 8px; font-family: inherit; font-weight: 700; font-size: 0.85em; }
  .end { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 30px 0 60px; border-top: var(--rule) solid var(--blue); flex-wrap: wrap; }
  .faces { display: flex; gap: 8px; }
  @media (max-width: 700px) {
    .s { grid-template-columns: 1fr; gap: 8px; }
    .exr { grid-template-columns: auto auto auto; }
    .note { grid-column: 1 / -1; }
  }
</style>
