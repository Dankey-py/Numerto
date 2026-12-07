<script lang="ts">
  import { sfx } from '../audio';
  import { DEFAULT_RULES, PRESETS, THINK_TIMES, digitCount, matchName, normalizeRules, rulesTags, secretCount, type Rules } from '../engine/rules';
  import { BOT_INFO, type BotLevel } from '../engine/types';
  import { figureFor } from '../halftone';
  import { session, type SeatKind } from '../session.svelte';
  import Halftone from './Halftone.svelte';
  import Seg from './Seg.svelte';

  let { onback }: { onback: () => void } = $props();

  const L = $derived(session.lobby);
  const R = $derived(session.lobby.rules);
  const ro = $derived(session.mode === 'guest');
  const n = $derived(L.seats.length);
  const title = $derived({ solo: 'Solo.', local: 'Pass & play.', host: 'Host.', guest: 'Lobby.' }[session.mode]);
  const lede = $derived(
    {
      solo: 'Pick your rivals and the house rules. Every bot plays fair: it only sees what its seat may see.',
      local: 'One device, passed around. Each player sets a secret code behind a curtain, and the clock waits until you reveal your screen.',
      host: 'Open a room, send the code to friends. Empty seats can be bots. You set the rules.',
      guest: 'You are in. The host is setting up the match.'
    }[session.mode]
  );
  let copied = $state(false);
  const invite = $derived(L.room ? `${location.origin}${location.pathname}#join=${L.room}` : '');
  const open = $derived(L.seats.filter((s) => s.kind === 'open').length);

  const BOTS = (['random', 'noob', 'pro', 'mega'] as BotLevel[]).map((b) => ({
    value: b,
    label: BOT_INFO[b].level,
    hint: `${BOT_INFO[b].name}: ${BOT_INFO[b].blurb}`
  }));
  const kinds = $derived<{ value: SeatKind; label: string }[]>(
    session.mode === 'local'
      ? [{ value: 'local', label: 'Human' }, { value: 'bot', label: 'Bot' }]
      : session.mode === 'host'
        ? [{ value: 'open', label: 'Open' }, { value: 'bot', label: 'Bot' }]
        : []
  );
  const onoff = [{ value: true, label: 'On' }, { value: false, label: 'Off' }];

  const presetOn = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    const want = normalizeRules({ ...DEFAULT_RULES, ...p.rules });
    return (['length', 'minDigit', 'maxDigit', 'thinkTime', 'blood', 'hearts', 'dryLimit'] as (keyof Rules)[]).every((k) => R[k] === want[k]);
  };

  function applyPreset(id: string) {
    const p = PRESETS.find((x) => x.id === id)!;
    sfx.ui();
    session.setRules({ ...DEFAULT_RULES, openClues: R.openClues, assist: R.assist, targeting: R.targeting, hexes: R.hexes, repeats: R.repeats, ...p.rules });
  }

  function pickDigit(d: number) {
    if (ro) return;
    sfx.key();
    let { minDigit: lo, maxDigit: hi } = R;
    if (d < lo) lo = d;
    else if (d > hi) hi = d;
    else if (d - lo <= hi - d) lo = d;
    else hi = d;
    if (hi - lo < 1) return;
    session.setRules({ minDigit: lo, maxDigit: hi });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(invite);
      copied = true;
      setTimeout(() => (copied = false), 1800);
    } catch {
      prompt('Copy this invite link', invite);
    }
  }

  function start() {
    sfx.lock();
    session.start();
  }
</script>

<main class="setup">
  <header class="bar">
    <button class="btn small" onclick={onback}><span aria-hidden="true">←</span> Menu</button>
    <div class="tags">
      <span class="pill">{matchName(n)}</span>
      <span class="pill solid">{{ solo: 'Solo', local: 'Pass & play', host: 'Online host', guest: 'Online guest' }[session.mode]}</span>
    </div>
  </header>

  <section class="head">
    <h1 class="display"><span class="mask"><span class="rise">{title}</span></span></h1>
    <p class="lede fade-up" style="animation-delay: 0.15s">{lede}</p>

    {#if session.mode === 'host' || session.mode === 'guest'}
      <div class="room fade-up" style="animation-delay: 0.2s">
        <span class="label">Room code</span>
        <span class="code display" aria-live="polite">{L.room ?? '·····'}</span>
        {#if session.mode === 'host'}
          {#if session.net === 'open'}
            <button class="btn small" onclick={copy}>{copied ? 'Invite link copied' : 'Copy invite link'} <span class="arr">↗</span></button>
            <span class="label">{open ? `Waiting for ${open} player${open > 1 ? 's' : ''}` : 'Everyone is here'}</span>
          {:else if session.net === 'opening'}
            <span class="label pulse">Opening the room…</span>
          {:else}
            <button class="btn small" onclick={() => session.openRoom()}>Try again <span class="arr">↻</span></button>
          {/if}
        {:else}
          <span class="label">{session.net === 'joined' ? 'Connected to the host' : 'Not connected'}</span>
        {/if}
      </div>
    {/if}
  </section>

  {#if session.error}
    <p class="error" role="alert">{session.error}</p>
  {/if}

  <div class="cols">
    <section class="players" aria-labelledby="players-h">
      <h2 id="players-h" class="label b sect">Players <span class="muted">· {matchName(n)}</span></h2>
      <ol>
        {#each L.seats as s, i (i)}
          {@const isMe = session.mode === 'guest' ? i === session.mySeat : i === 0 && session.mode !== 'local'}
          <li class="seat fade-up" class:open={s.kind === 'open'} style:animation-delay={`${0.1 + i * 0.06}s`}>
            <div class="av">
              {#if s.kind === 'open'}
                <span class="hole" aria-hidden="true">?</span>
              {:else}
                <Halftone figure={figureFor({ kind: s.kind === 'bot' ? 'bot' : 'human', bot: s.bot, seat: i })} size={64} />
              {/if}
            </div>
            <div class="who">
              <span class="label">{String(i + 1).padStart(2, '0')} · {s.kind === 'bot' ? BOT_INFO[s.bot].title : s.kind === 'open' ? 'Open seat' : s.kind === 'remote' ? 'Online' : 'Human'}{isMe ? ' · you' : ''}</span>
              {#if s.kind === 'local' && !ro}
                <input
                  class="name"
                  maxlength="16"
                  aria-label={`Name for player ${i + 1}`}
                  bind:value={session.lobby.seats[i].name}
                  oninput={() => session.touch()}
                  onfocus={(e) => (e.currentTarget as HTMLInputElement).select()}
                />
              {:else if s.kind === 'open'}
                <span class="name pulse">Waiting…</span>
              {:else}
                <span class="name">{s.name}{#if s.kind === 'remote' && !s.connected}<span class="pill red" style="margin-left:8px">Offline</span>{/if}</span>
              {/if}
            </div>
            <div class="ctl">
              {#if !ro && i > 0 && kinds.length && s.kind !== 'remote'}
                <Seg options={kinds} value={s.kind} label="Seat type" onchange={(k) => session.setSeatKind(i, k)} />
              {:else if !ro && s.kind === 'remote'}
                <button class="btn small" onclick={() => session.setSeatKind(i, 'open')}>Free seat</button>
              {/if}
              {#if s.kind === 'bot'}
                {#if ro}
                  <span class="pill">{BOT_INFO[s.bot].level}</span>
                {:else}
                  <Seg options={BOTS} value={s.bot} label="Bot level" onchange={(b) => session.setBot(i, b)} />
                {/if}
              {/if}
            </div>
            {#if !ro && i > 0 && n > 2}
              <button class="x" aria-label={`Remove seat ${i + 1}`} onclick={() => session.removeSeat(i)}>×</button>
            {/if}
          </li>
        {/each}
      </ol>
      {#if !ro && n < 4}
        <button class="add" onclick={() => { sfx.ui(); session.addSeat(); }}>
          <span>+ Add a player</span><span class="label">{matchName(n + 1)}</span>
        </button>
      {/if}
      {#if !ro && session.mode === 'host' && open > 0}
        <button class="btn small fill" onclick={() => session.fillOpenWithBots()}>Fill open seats with bots</button>
      {/if}
    </section>

    <section class="rules" aria-labelledby="rules-h">
      <h2 id="rules-h" class="label b sect">House rules {#if ro}<span class="muted">· set by the host</span>{/if}</h2>

      {#if !ro}
        <div class="presets">
          {#each PRESETS as p (p.id)}
            <button class="preset" class:on={presetOn(p.id)} onclick={() => applyPreset(p.id)}>
              <span class="pn">{p.name}</span><span class="label">{p.blurb}</span>
            </button>
          {/each}
        </div>
      {/if}

      <div class="row">
        <div class="k"><span class="label b">Digits</span><span class="hint">{digitCount(R)} keys · {secretCount(R).toLocaleString()} possible codes</span></div>
        <div class="v">
          <div class="digits" role="group" aria-label="Digit range">
            {#each Array.from({ length: 10 }, (_, d) => d) as d (d)}
              <button
                class="dg"
                class:in={d >= R.minDigit && d <= R.maxDigit}
                class:end={d === R.minDigit || d === R.maxDigit}
                disabled={ro}
                aria-pressed={d >= R.minDigit && d <= R.maxDigit}
                onclick={() => pickDigit(d)}>{d}</button
              >
            {/each}
          </div>
          {#if !ro}<span class="hint">Tap a digit to move the nearest end of the range.</span>{/if}
        </div>
      </div>

      <div class="row">
        <div class="k"><span class="label b">Code length</span></div>
        <div class="v"><Seg disabled={ro} label="Code length" options={[3, 4, 5].map((v) => ({ value: v, label: `${v} digits` }))} value={R.length} onchange={(v) => session.setRules({ length: v })} /></div>
      </div>

      <div class="row">
        <div class="k"><span class="label b">Repeats</span><span class="hint">In secret codes. Guesses may always repeat.</span></div>
        <div class="v"><Seg disabled={ro || digitCount(R) < R.length} label="Repeated digits" options={[{ value: true, label: 'Allowed' }, { value: false, label: 'No repeats' }]} value={R.repeats} onchange={(v) => session.setRules({ repeats: v })} /></div>
      </div>

      <div class="row">
        <div class="k"><span class="label b">Think time</span><span class="hint">Per turn. Run out and you lose the turn.</span></div>
        <div class="v"><Seg disabled={ro} label="Think time" options={THINK_TIMES.map((t) => ({ value: t, label: t ? `${t} s` : 'Off' }))} value={R.thinkTime} onchange={(v) => session.setRules({ thinkTime: v })} /></div>
      </div>

      <div class="row blood" class:on={R.blood}>
        <div class="k"><span class="label b">Blood mode</span><span class="hint">Hearts. Miss every digit too many times in a row, or run out of time, and you bleed.</span></div>
        <div class="v">
          <Seg disabled={ro} label="Blood mode" options={onoff} value={R.blood} onchange={(v) => session.setRules({ blood: v })} />
          {#if R.blood}
            <div class="sub fade-up">
              <span class="label">Hearts</span>
              <div class="hearts" role="group" aria-label="Hearts">
                {#each [1, 2, 3, 4, 5] as h (h)}
                  <button class="heart" class:full={h <= R.hearts} disabled={ro} aria-label={`${h} hearts`} onclick={() => { sfx.ui(); session.setRules({ hearts: h }); }}>
                    <svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21 2.5 11.3A5.6 5.6 0 0 1 12 3.6a5.6 5.6 0 0 1 9.5 7.7Z" /></svg>
                  </button>
                {/each}
              </div>
            </div>
            <div class="sub fade-up">
              <span class="label">Lose a heart after</span>
              <Seg disabled={ro} label="Duds in a row" options={[2, 3, 4, 5, 6].map((v) => ({ value: v, label: `${v} duds` }))} value={R.dryLimit} onchange={(v) => session.setRules({ dryLimit: v })} />
            </div>
            <div class="sub fade-up">
              <span class="label">Bleed</span>
              <Seg disabled={ro} label="Bleed" options={[{ value: true, label: 'Each lost heart: −20% time' }, { value: false, label: 'Off' }]} value={R.bleed} onchange={(v) => session.setRules({ bleed: v })} />
            </div>
          {/if}
        </div>
      </div>

      <div class="row">
        <div class="k"><span class="label b">Skills</span><span class="hint">Streaks of 3, 4, 5 earn smoke, blindfold, jam. Drag them onto a rival.</span></div>
        <div class="v"><Seg disabled={ro} label="Skills" options={onoff} value={R.hexes} onchange={(v) => session.setRules({ hexes: v })} /></div>
      </div>

      <div class="row">
        <div class="k"><span class="label b">Clues</span><span class="hint">Private: you only see your own results and guesses at your vault.</span></div>
        <div class="v"><Seg disabled={ro} label="Clue visibility" options={[{ value: false, label: 'Private' }, { value: true, label: 'Open table' }]} value={R.openClues} onchange={(v) => session.setRules({ openClues: v })} /></div>
      </div>

      <div class="row">
        <div class="k"><span class="label b">Assist</span><span class="hint">Digit tracker and “codes left” counter.</span></div>
        <div class="v"><Seg disabled={ro} label="Assist" options={onoff} value={R.assist} onchange={(v) => session.setRules({ assist: v })} /></div>
      </div>

      {#if n >= 3}
        <div class="row fade-up">
          <div class="k"><span class="label b">Targeting</span><span class="hint">Free aim: pick any vault each turn. Ring: always the next player.</span></div>
          <div class="v"><Seg disabled={ro} label="Targeting" options={[{ value: 'free' as const, label: 'Free aim' }, { value: 'ring' as const, label: 'Ring' }]} value={R.targeting} onchange={(v) => session.setRules({ targeting: v })} /></div>
        </div>
      {/if}
    </section>
  </div>

  <footer class="startbar">
    <div class="summary">
      {#each rulesTags(R) as t (t)}<span class="pill">{t}</span>{/each}
    </div>
    {#if ro}
      <span class="label pulse">Waiting for the host to start…</span>
    {:else}
      <button class="btn solid big" onclick={start} disabled={!!session.canStart} title={session.canStart ?? ''}>
        Start {matchName(n)} <span class="arr">→</span>
      </button>
    {/if}
  </footer>
</main>

<style>
  .setup { min-height: 100svh; padding: var(--pad) var(--pad) 0; display: flex; flex-direction: column; }
  .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .tags { display: flex; gap: 8px; }
  .head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'h room' 'l room';
    column-gap: 40px;
    row-gap: 18px;
    padding: clamp(20px, 5vh, 56px) 0 clamp(18px, 4vh, 40px);
    border-bottom: var(--rule) solid var(--blue);
  }
  .head h1 { grid-area: h; font-size: clamp(72px, 13vw, 210px); margin-left: -0.05em; }
  .lede { grid-area: l; max-width: 46ch; font-size: clamp(16px, 1.4vw, 20px); line-height: 1.35; font-weight: 480; letter-spacing: -0.01em; }
  .room { grid-area: room; align-self: end; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; border-left: var(--rule) solid var(--blue); padding-left: 24px; }
  .room .code { font-size: clamp(56px, 7vw, 108px); letter-spacing: -0.02em; line-height: 0.85; }
  .pulse { animation: pulse 1.6s ease-in-out infinite; }
  .error { margin-top: 16px; padding: 12px 16px; border: var(--rule) solid var(--red); color: var(--red-ink); border-radius: 14px; font-weight: 600; }

  .cols { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: clamp(24px, 4vw, 64px); padding: 28px 0 40px; flex: 1; }
  .sect { padding-bottom: 12px; border-bottom: var(--rule) solid var(--blue); margin-bottom: 4px; }

  .seat {
    position: relative;
    display: grid;
    grid-template-columns: 64px minmax(0, 1fr);
    grid-template-areas: 'av who' 'av ctl';
    column-gap: 16px;
    row-gap: 8px;
    padding: 16px 36px 16px 0;
    border-bottom: 1px solid var(--blue-line);
  }
  .av { grid-area: av; width: 64px; height: 64px; display: grid; place-items: center; }
  .hole { width: 56px; height: 56px; border-radius: 50%; border: var(--rule) dashed var(--blue); display: grid; place-items: center; font-weight: 800; font-size: 24px; animation: pulse 1.6s infinite; }
  .who { grid-area: who; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .name { font-weight: 800; font-size: clamp(22px, 2.2vw, 30px); letter-spacing: -0.04em; line-height: 1.05; border-bottom: var(--rule) solid transparent; width: 100%; padding: 2px 0; }
  input.name { border-bottom-color: var(--blue-line); transition: border-color 0.2s; }
  input.name:hover, input.name:focus { border-bottom-color: var(--blue); }
  .ctl { grid-area: ctl; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  .x { position: absolute; right: 0; top: 14px; width: 30px; height: 30px; border-radius: 50%; font-size: 22px; line-height: 1; color: var(--blue); transition: background 0.2s, color 0.2s, transform 0.2s; }
  .x:hover { background: var(--blue); color: var(--paper); transform: rotate(90deg); }
  .add { width: 100%; display: flex; justify-content: space-between; align-items: center; padding: 18px 2px; border-bottom: var(--rule) solid var(--blue); font-weight: 760; font-size: 20px; letter-spacing: -0.03em; color: var(--blue); transition: padding 0.3s var(--ease-out), background 0.3s; }
  .add:hover { padding-left: 12px; padding-right: 12px; background: var(--blue-wash); }
  .fill { margin-top: 16px; }

  .presets { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 14px 0 6px; }
  .preset { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 12px 14px; border: var(--rule) solid var(--blue-line); border-radius: 16px; text-align: left; color: var(--blue); transition: background 0.25s, color 0.25s, border-color 0.25s, transform 0.15s; }
  .preset:hover { border-color: var(--blue); transform: translateY(-2px); }
  .preset.on { background: var(--blue); color: var(--paper); border-color: var(--blue); }
  .pn { font-weight: 800; font-size: 19px; letter-spacing: -0.03em; }
  .preset .label { font-size: 10.5px; opacity: 0.85; }

  .row { display: grid; grid-template-columns: minmax(150px, 2fr) minmax(0, 5fr); gap: 16px; padding: 14px 0; border-bottom: 1px solid var(--blue-line); align-items: start; }
  .k { display: flex; flex-direction: column; gap: 4px; padding-top: 6px; }
  .hint { font-size: 13px; line-height: 1.3; opacity: 0.72; font-weight: 450; }
  .v { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
  .sub { display: flex; flex-direction: column; gap: 6px; }
  .row.blood.on { background: linear-gradient(90deg, rgba(224, 64, 42, 0.07), transparent 70%); }

  .digits { display: flex; gap: 4px; flex-wrap: wrap; }
  .dg { width: 40px; height: 48px; border-radius: 10px; border: var(--rule) solid var(--blue-line); font-weight: 800; font-size: 22px; color: var(--blue); transition: background 0.2s var(--ease), color 0.2s, transform 0.2s var(--spring), border-color 0.2s; }
  .dg.in { background: var(--blue-wash); border-color: var(--blue); }
  .dg.end { background: var(--blue); color: var(--paper); }
  .dg:not(:disabled):hover { transform: translateY(-3px); }

  .hearts { display: flex; gap: 6px; }
  .heart { width: 34px; height: 32px; display: grid; place-items: center; transition: transform 0.25s var(--spring); }
  .heart svg { width: 28px; height: 26px; fill: transparent; stroke: var(--red); stroke-width: 2; transition: fill 0.2s; }
  .heart.full svg { fill: var(--red); }
  .heart:not(:disabled):hover { transform: scale(1.18); }

  .startbar {
    position: sticky;
    bottom: 0;
    z-index: 5;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding: 16px 0 calc(16px + env(safe-area-inset-bottom));
    margin: 0 calc(var(--pad) * -1);
    padding-left: var(--pad);
    padding-right: var(--pad);
    background: color-mix(in srgb, var(--paper) 88%, transparent);
    backdrop-filter: blur(10px);
    border-top: var(--rule) solid var(--blue);
  }
  .summary { display: flex; flex-wrap: wrap; gap: 6px; }

  @media (max-width: 980px) {
    .cols { grid-template-columns: 1fr; }
    .presets { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 640px) {
    .head { grid-template-columns: 1fr; grid-template-areas: 'h' 'l' 'room'; }
    .room { border-left: 0; padding-left: 0; border-top: var(--rule) solid var(--blue); padding-top: 14px; }
    .row { grid-template-columns: 1fr; gap: 8px; }
    .startbar { flex-direction: column; align-items: stretch; }
    .summary { display: none; }
    .startbar .btn { justify-content: space-between; }
    .tags .pill:first-child { display: none; }
  }
</style>
