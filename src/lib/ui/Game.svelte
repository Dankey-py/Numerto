<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { backOut, cubicOut } from 'svelte/easing';
  import { fly } from 'svelte/transition';
  import { isMuted, setMuted, sfx } from '../audio';
  import { candidates, getSpace, possibleDigits, randomSecret } from '../engine/codes';
  import { SKILL_MAX } from '../engine/match';
  import { digitsOf, rulesTags } from '../engine/rules';
  import { BOT_INFO, type ViewEvent } from '../engine/types';
  import { ringTarget } from '../engine/view';
  import { session } from '../session.svelte';
  import CodeInput from './CodeInput.svelte';
  import Curtain from './Curtain.svelte';
  import { HEX_KANJI, HEX_NAME } from './kanji';
  import Result from './Result.svelte';
  import Seg from './Seg.svelte';
  import SkillRail from './SkillRail.svelte';
  import Slam from './Slam.svelte';
  import Timer from './Timer.svelte';
  import Tracker from './Tracker.svelte';
  import type { Aim, SlamItem } from './types';
  import Vault from './Vault.svelte';

  let { onexit }: { onexit: () => void } = $props();

  const v = $derived(session.view!);
  const R = $derived(v.rules);
  const L = $derived(R.length);
  const digits = $derived(digitsOf(R));
  const space = $derived(getSpace(R));
  const me = $derived(v.players.find((p) => p.id === v.me) ?? null);
  const nameOf = (id: string | null | undefined) => (id === v.me ? 'You' : (v.players.find((p) => p.id === id)?.name ?? ''));
  const cur = $derived(v.players.find((p) => p.id === v.current) ?? null);
  const myTurn = $derived(v.phase === 'play' && !!me && me.alive && v.current === me.id && !v.waiting);
  const needSecret = $derived(v.phase === 'setcode' && !!me && !me.hasSecret);
  const opps = $derived(v.players.filter((p) => p.id !== v.me));
  const liveOpps = $derived(opps.filter((p) => p.alive));
  const columns = $derived(me ? [me, ...opps] : v.players);

  // ---------- clues, assist ----------
  const cluesAt = (tid: string) => v.log.filter((g) => g.target === tid && g.code && g.hits !== null).map((g) => ({ code: g.code!, hits: g.hits! }));
  const cands = $derived.by(() => {
    if (!R.assist) return null;
    const m: Record<string, Int32Array> = {};
    for (const p of v.players) m[p.id] = candidates(space, cluesAt(p.id));
    return m;
  });

  // ---------- target ----------
  let chosen = $state<string | null>(null);
  const forced = $derived(R.targeting === 'ring' || liveOpps.length <= 1);
  const target = $derived.by(() => {
    if (!me || !me.alive) return null;
    if (forced) return ringTarget(v.players, me.id);
    if (chosen && liveOpps.some((o) => o.id === chosen)) return chosen;
    if (cands) return [...liveOpps].sort((a, b) => cands[a.id].length - cands[b.id].length)[0]?.id ?? null;
    return liveOpps[0]?.id ?? null;
  });
  const possible = $derived(cands && target ? possibleDigits(space, cands[target]) : null);
  function cycleTarget(d: number) {
    if (forced || !liveOpps.length) return;
    const i = liveOpps.findIndex((o) => o.id === target);
    chosen = liveOpps[(i + d + liveOpps.length) % liveOpps.length].id;
    sfx.ui();
  }

  // ---------- skills ----------
  const skillsOn = $derived(R.hexes && !!me);
  const readyIn = $derived(me ? Math.max(0, me.skillReady - v.round) : 0);
  let aiming = $state<Aim | null>(null);
  let hotCast = $state<string | null>(null);
  const held = $derived(aiming && me ? (me.skills[aiming.slot] ?? null) : null);
  const castInfo = $derived(held ? { glyph: HEX_KANJI[held].glyph, name: HEX_NAME[held] } : null);
  $effect(() => {
    if (!myTurn || !held || readyIn > 0)
      untrack(() => {
        if (aiming) aiming = null;
        hotCast = null;
      });
  });
  function throwSkill(slot: number, pid: string) {
    aiming = null;
    hotCast = null;
    const err = session.throwSkill(slot, pid);
    if (err) bump(err);
  }

  // ---------- draft ----------
  let draft = $state<(number | null)[]>([]);
  let cursor = $state(0);
  let input = $state<CodeInput>();
  let locking = $state(false);
  let shake = $state(false);
  let notice = $state<string | null>(null);
  let marks = $state<Record<string, Record<string, boolean>>>({});
  let showTracker = $state(typeof matchMedia === 'undefined' || matchMedia('(min-width: 1081px)').matches);
  let muted = $state(isMuted());
  let confirmLeave = $state(false);
  let hurt = $state(false);
  $effect(() => {
    if (draft.length !== L) draft = Array.from({ length: L }, () => null);
  });

  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function bump(msg: string) {
    notice = msg;
    shake = true;
    sfx.dud();
    setTimeout(() => (shake = false), 450);
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = null), 2600);
  }
  $effect(() => {
    const n = session.notice;
    if (n) untrack(() => bump(n.text));
  });

  function lockAnim() {
    locking = true;
    for (let i = 0; i < L; i++) setTimeout(() => sfx.lock(i), i * 85);
    setTimeout(() => (locking = false), 520 + L * 85);
  }

  function submit() {
    if (!me || !me.alive) return;
    if (draft.some((d) => d === null)) return bump('Fill every slot first');
    const code = draft as number[];
    if (needSecret) {
      const err = session.submitSecret([...code]);
      if (err) return bump(err);
      lockAnim();
      setTimeout(() => input?.clear(), 600);
      return;
    }
    if (v.phase !== 'play') return;
    if (!myTurn) return bump(v.current === me.id ? 'Reveal your screen first' : `Wait for ${nameOf(v.current)}`);
    if (!target) return;
    const err = session.submitGuess(target, [...code]);
    if (err) return bump(err);
    lockAnim();
  }

  function randomize() {
    input?.fill(randomSecret(R));
    sfx.roll();
  }

  // ---------- reveal of my last result ----------
  interface Reveal {
    n: number;
    code: number[];
    hits: number | null;
    hidden: string | null;
    target: string;
    shown: number;
    done: boolean;
    streak: number;
    dry: number;
  }
  let reveal = $state<Reveal | null>(null);
  const PRAISE = ['', 'In place.', 'Two in a row.', 'Hat trick.', 'On fire.', 'Unstoppable.', 'Legendary.'];
  const praise = (s: number) => PRAISE[Math.min(s, PRAISE.length - 1)];
  let timers: ReturnType<typeof setTimeout>[] = [];
  const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms));
  onDestroy(() => timers.forEach(clearTimeout));

  function startReveal(g: { n: number; code: number[] | null; hits: number | null; hidden: string | null; target: string }) {
    const streak = me?.streak ?? 0;
    const r: Reveal = { n: g.n, code: g.code ?? [], hits: g.hits, hidden: g.hidden, target: g.target, shown: 0, done: false, streak, dry: me?.dry ?? 0 };
    reveal = r;
    if (g.hits === null) {
      later(() => reveal && reveal.n === r.n && ((reveal.done = true), sfx.hex()), 420);
      return;
    }
    const h = g.hits;
    if (h === 0) {
      later(() => {
        if (reveal?.n !== r.n) return;
        reveal.done = true;
        sfx.dud();
      }, 460);
      return;
    }
    for (let i = 1; i <= h; i++)
      later(() => {
        if (reveal?.n !== r.n) return;
        reveal.shown = i;
        sfx.hit(i - 1);
        if (i === h) reveal.done = true;
      }, 380 + i * 240);
  }

  // ---------- events → sound, slams, feed ----------
  let slams = $state<SlamItem[]>([]);
  let feed = $state<{ id: number; text: string; tone: string }[]>([]);
  let slamId = 0;
  let lastSeq = -1;
  const slam = (s: Omit<SlamItem, 'id'>) => slams.push({ id: ++slamId, ...s });
  const log = (text: string, tone = '') => {
    feed = [{ id: ++slamId, text, tone }, ...feed].slice(0, 7);
  };
  const HEX = {
    smoke: { big: 'Smoke.', you: 'Your next result is lost in the smoke.', them: (n: string) => `${n}'s next result is lost in the smoke.` },
    blind: { big: 'Blindfold.', you: 'One of your clues just went dark.', them: (n: string) => `One of ${n}'s clues just went dark.` },
    jam: { big: 'Jam.', you: 'You skip your next turn.', them: (n: string) => `${n} skips their next turn.` }
  };

  function handle(e: ViewEvent) {
    const meId = v.me;
    switch (e.type) {
      case 'start':
        slam({ big: 'Go.', small: `${nameOf(e.first)} ${e.first === meId ? 'move' : 'moves'} first.`, ms: 1300 });
        sfx.turn();
        break;
      case 'turn':
        if (e.who === meId) sfx.turn();
        break;
      case 'guess': {
        const g = e.g;
        if (g.by === meId) startReveal(g);
        else if (g.target === meId) {
          log(`${nameOf(g.by)} tried ${g.code?.join('')} on your lock: ${g.hits} in place`, g.hits && g.hits >= L - 1 ? 'red' : '');
          sfx.lock(1);
        } else log(`${nameOf(g.by)} guessed at ${nameOf(g.target)}'s vault${g.hits !== null ? `: ${g.hits} in place` : ''}`);
        break;
      }
      case 'skill': {
        const k = HEX_KANJI[e.hex];
        if (e.who === meId) {
          log(e.kept ? `×${e.streak}: ${k.glyph} ${HEX_NAME[e.hex]} joins your skills` : `×${e.streak}: ${k.glyph} ${HEX_NAME[e.hex]} lost, your skills are full`, e.kept ? 'blue' : '');
          if (e.kept) sfx.hit(3);
        } else if (e.kept) log(`${nameOf(e.who)} earned ${k.glyph} ${HEX_NAME[e.hex]}`);
        break;
      }
      case 'hex': {
        const h = HEX[e.hex];
        const small = e.target === meId ? (e.by === meId ? h.you : `${nameOf(e.by)} threw it at you. ${h.you}`) : e.by === meId ? h.them(nameOf(e.target)) : `${nameOf(e.by)} threw it at ${nameOf(e.target)}. ${h.them(nameOf(e.target))}`;
        const k = HEX_KANJI[e.hex];
        // Held long enough to read: about 2 s fully on screen.
        slam({ big: h.big, small, tone: e.target === meId ? 'ink' : 'blue', ms: 3300, kanji: k });
        log(`${k.glyph} ${h.big.replace('.', '')}: ${nameOf(e.by)} → ${nameOf(e.target)}`, 'blue');
        sfx.hex();
        break;
      }
      case 'heart':
        slam({ big: '−1 ♥', small: `${nameOf(e.who)} ${e.reason === 'dry' ? `missed every digit ${R.dryLimit} times in a row` : 'ran out of time'}. ${e.hearts} left.`, tone: 'red', ms: 1500 });
        log(`${nameOf(e.who)} lost a heart`, 'red');
        sfx.heart();
        if (e.who === meId) {
          hurt = true;
          later(() => (hurt = false), 650);
        }
        break;
      case 'out':
        slam({
          big: e.who === meId ? 'You are out.' : `${nameOf(e.who)} is out.`,
          small: e.reason === 'cracked' ? `Vault cracked by ${nameOf(e.by)}.` : 'Bled out.',
          tone: e.who === meId ? 'red' : 'ink',
          ms: 1700
        });
        log(e.reason === 'cracked' ? `${nameOf(e.by)} cracked ${nameOf(e.who)}` : `${nameOf(e.who)} bled out`, 'red');
        if (e.reason === 'cracked') sfx.crack();
        else sfx.out();
        break;
      case 'skip':
        log(`${nameOf(e.who)} is jammed and skips a turn`, 'blue');
        break;
      case 'timeout':
        log(`${nameOf(e.who)} ran out of time`, 'red');
        if (e.who === meId) sfx.dud();
        break;
      case 'over':
        later(() => (e.winner && e.winner === meId ? sfx.win() : sfx.lose()), 900);
        break;
    }
  }

  $effect(() => {
    const view = session.view;
    if (!view) return;
    untrack(() => {
      if (lastSeq < 0) {
        lastSeq = view.seq;
        return;
      }
      const fresh = view.events.filter((e) => e.seq > lastSeq);
      lastSeq = view.seq;
      for (const e of fresh) handle(e);
    });
  });

  // ---------- result overlay timing ----------
  let showResult = $state(false);
  let wasOver = false;
  $effect(() => {
    const over = v.phase === 'over';
    untrack(() => {
      if (over && !wasOver) later(() => (showResult = true), lastSeq < 0 ? 0 : 2000);
      if (!over) showResult = false;
      wasOver = over;
    });
  });

  // ---------- banner ----------
  const banner = $derived.by(() => {
    if (v.phase === 'over') return { key: 'over', text: v.winner === v.me ? 'You win.' : `${nameOf(v.winner)} wins.` };
    if (me && !me.alive) return { key: 'out' + v.current, text: 'You are out.' };
    if (!cur) return { key: 'none', text: '' };
    if (cur.id === v.me) return { key: 'me' + v.turn, text: 'Your turn.' };
    if (cur.kind === 'bot' || cur.autopilot) return { key: 'b' + v.turn, text: `${cur.name} is thinking`, dots: true };
    return { key: 'h' + v.turn, text: `${cur.name}'s turn.` };
  });
  const lockLabel = $derived(
    needSecret ? 'Lock in my code' : !me?.alive ? 'You are out' : myTurn ? `Guess ${target ? nameOf(target) + "'s" : ''} vault` : v.phase === 'play' ? `Waiting for ${nameOf(v.current)}` : 'Waiting'
  );

  // ---------- keyboard ----------
  function onkey(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (aiming && e.key === 'Escape') {
      aiming = null;
      e.preventDefault();
      return;
    }
    if (session.curtain) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        session.reveal();
      }
      return;
    }
    if (!me || !me.alive || v.phase === 'over' || (v.phase === 'setcode' && !needSecret)) return;
    const k = e.key;
    if (/^[0-9]$/.test(k)) input?.type(Number(k));
    else if (k === 'Backspace' || k === 'Delete') input?.erase();
    else if (k === 'ArrowLeft') input?.move(-1);
    else if (k === 'ArrowRight') input?.move(1);
    else if (k === 'ArrowUp') input?.roll(1);
    else if (k === 'ArrowDown') input?.roll(-1);
    else if (k === 'Escape') input?.clear();
    else if (k === '[' || k === ']') cycleTarget(k === ']' ? 1 : -1);
    else if (k === 'Enter') {
      if (t && t.tagName === 'BUTTON') return;
      submit();
    } else return;
    e.preventDefault();
  }

  function leave() {
    session.leave();
    onexit();
  }
</script>

<svelte:window onkeydown={onkey} />

<div class="game" class:hurt class:setcode={v.phase === 'setcode'} class:has-rail={skillsOn}>
  <header class="hud">
    <button class="logo" onclick={() => (confirmLeave = true)} aria-label="Numerto: leave match">Numerto</button>
    <span class="label b where">{v.phase === 'setcode' ? 'Setting codes' : v.phase === 'over' ? 'Match over' : `Round ${v.round} · Turn ${v.turn}`}</span>
    <div class="tags">{#each rulesTags(R) as t (t)}<span class="pill">{t}</span>{/each}</div>
    <div class="hud-r">
      {#if session.hotseat && me && v.phase === 'play' && v.current !== me.id && !session.passTo}
        <button class="pill" onclick={() => session.hideScreen()}>Hide my screen</button>
      {/if}
      <button class="pill" aria-pressed={!muted} onclick={() => { muted = !muted; setMuted(muted); sfx.ui(); }}>{muted ? 'Sound off' : 'Sound on'}</button>
      {#if confirmLeave}
        <span class="confirm fade-up">
          <span class="label b">Leave?</span>
          <button class="pill solid" onclick={leave}>Yes</button>
          <button class="pill" onclick={() => (confirmLeave = false)}>No</button>
        </span>
      {:else}
        <button class="pill" onclick={() => (confirmLeave = true)}>Leave</button>
      {/if}
    </div>
  </header>

  {#if v.phase === 'setcode'}
    <section class="sc">
      {#if needSecret}
        <p class="label fade-up">Step 1 · Your lock</p>
        <h2 class="display"><span class="mask"><span class="rise">Set your code.</span></span></h2>
        <p class="lede fade-up" style="animation-delay: 0.1s">
          {L} digits from {R.minDigit} to {R.maxDigit}{R.repeats ? '' : ', no repeats'}. Your rivals will try to crack it. Type, tap, or roll the slots.
        </p>
        <div class="sc-in fade-up" style="animation-delay: 0.15s">
          <CodeInput bind:this={input} bind:draft bind:cursor {digits} min={R.minDigit} {locking} {shake} big />
          <div class="sc-act">
            <button class="btn big" onclick={randomize}>Random <span class="arr">↻</span></button>
            <button class="btn solid big" onclick={submit}>Lock in my code <span class="arr">→</span></button>
          </div>
          {#if notice}<p class="notice" role="alert">{notice}</p>{/if}
        </div>
      {:else}
        <p class="label">Step 1 · Locks</p>
        <h2 class="display">{me ? 'Code locked.' : 'Setting codes.'}</h2>
        <ul class="ready">
          {#each v.players as p (p.id)}
            <li class:ok={p.hasSecret}><span class="nm">{p.id === v.me ? 'You' : p.name}</span><span class="label b">{p.hasSecret ? 'Locked' : 'Choosing…'}</span></li>
          {/each}
        </ul>
      {/if}
    </section>
  {:else}
    <section class="banner">
      <div class="bl">
        {#key banner.key}
          <h2 class="display line" class:red={me && !me.alive} in:fly={{ y: 50, duration: 600, easing: cubicOut }}>
            {banner.text}{#if banner.dots}<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>{/if}
          </h2>
        {/key}
        {#if v.phase === 'play' && me?.alive && target}
          <span class="label aim">{forced ? 'Your target' : 'Aiming at'} · <b>{nameOf(target)}</b>{#if cands} · {cands[target].length.toLocaleString()} codes fit{/if}</span>
        {/if}
      </div>
      {#if v.phase === 'play'}
        <Timer remainingMs={v.remainingMs} turnMs={v.turnMs} viewAt={session.viewAt} waiting={v.waiting} mine={myTurn} />
      {/if}
    </section>

    {#if skillsOn && me}
      <SkillRail
        skills={me.alive ? me.skills : []}
        max={SKILL_MAX}
        {readyIn}
        canThrow={myTurn}
        bind:aiming
        bind:hot={hotCast}
        onthrow={throwSkill}
        onblocked={bump}
      />
    {/if}

    <section class="board" style:--n={columns.length} aria-label="Vaults">
      {#each columns as p (p.id)}
        <Vault
          {p}
          view={v}
          rows={v.log.filter((g) => g.target === p.id)}
          isMe={p.id === v.me}
          isTarget={p.id === target}
          canTarget={!forced && !!me?.alive && p.alive && p.id !== v.me}
          codesLeft={cands ? cands[p.id].length : null}
          onselect={() => (chosen = p.id)}
          cast={castInfo && p.alive && p.id !== v.me ? castInfo : null}
          castHot={hotCast === p.id}
          oncast={() => aiming && throwSkill(aiming.slot, p.id)}
        />
      {/each}
    </section>

    <aside class="dock" aria-label="Your move">
      {#if reveal}
        {#key reveal.n}
          <div class="reveal" in:fly={{ x: 40, duration: 450, easing: backOut }}>
            <span class="label">Your guess at {nameOf(reveal.target)}</span>
            <div class="rv-row">
              <span class="rv-code">{reveal.code.join('')}</span>
              <span class="rv-arrow" aria-hidden="true">→</span>
              <span class="rv-n" class:zero={reveal.done && reveal.hits === 0} class:pop={reveal.shown > 0 || reveal.done}>{reveal.hits === null ? (reveal.done ? '?' : '') : reveal.shown > 0 || reveal.done ? reveal.shown : ''}</span>
            </div>
            <p class="rv-say" aria-live="polite">
              {#if !reveal.done}&nbsp;
              {:else if reveal.hits === null}{reveal.hidden === 'smoke' ? 'Lost in the smoke. Result hidden.' : 'Blindfolded.'}
              {:else if reveal.hits === L}Cracked.
              {:else if reveal.hits === 0}Dud. {#if R.blood}{reveal.dry === 0 ? 'That cost you a heart.' : `${reveal.dry}/${R.dryLimit} duds in a row.`}{/if}
              {:else}{reveal.hits} in place. {praise(reveal.streak)}
              {/if}
            </p>
          </div>
        {/key}
      {:else}
        <div class="reveal idle">
          <span class="label">The only clue</span>
          <p class="rv-say">How many digits sit in exactly the right place. Nothing else.</p>
        </div>
      {/if}

      {#if !forced && me?.alive && liveOpps.length > 1}
        <div class="aimsel">
          <span class="label">Target <span class="muted">[ ]</span></span>
          <Seg label="Target" options={liveOpps.map((o) => ({ value: o.id, label: o.name }))} value={target ?? ''} onchange={(id) => (chosen = id)} />
        </div>
      {/if}

      {#if me?.alive}
        <CodeInput bind:this={input} bind:draft bind:cursor {digits} min={R.minDigit} {possible} {locking} {shake} />
        <div class="lockrow">
          <button class="btn solid big lock" class:ready={myTurn} onclick={submit} disabled={!myTurn}>{lockLabel} <span class="arr">→</span></button>
          <button class="btn small" onclick={() => input?.clear()} aria-label="Clear the slots">Clear</button>
        </div>
        {#if notice}<p class="notice" role="alert">{notice}</p>{/if}
      {/if}

      {#if me?.alive && target}
        <div class="trk">
          <button class="label b trk-h" onclick={() => (showTracker = !showTracker)} aria-expanded={showTracker}>
            Tracker · {nameOf(target)} <span>{showTracker ? '−' : '+'}</span>
          </button>
          {#if showTracker}
            <Tracker
              {L}
              {digits}
              min={R.minDigit}
              {possible}
              bind:marks={() => marks[target!] ?? {}, (m) => (marks[target!] = m)}
            />
            <p class="hint">{R.assist ? 'Faded digits are ruled out by your clues. Tap to cross out more.' : 'Tap digits to cross them out.'}</p>
          {/if}
        </div>
      {/if}

      <ol class="feed" aria-label="Match feed" aria-live="polite">
        {#each feed as f (f.id)}
          <li class={f.tone} in:fly={{ y: -14, duration: 350 }}>{f.text}</li>
        {/each}
      </ol>
    </aside>
  {/if}

  <Slam bind:queue={slams} />

  {#if session.passTo}
    <div class="passbar" in:fly={{ y: 80, duration: 400, easing: backOut }}>
      <span class="label b">Done? Hand it over.</span>
      <button class="btn solid big" onclick={() => { sfx.ui(); session.passDevice(); }}>Pass to {session.passTo.name} <span class="arr">→</span></button>
    </div>
  {/if}

  {#if showResult}
    <Result
      view={v}
      isHost={session.isHost}
      onrematch={() => { showResult = false; lastSeq = -1; reveal = null; feed = []; session.rematch(); }}
      onlobby={() => { session.backToLobby(); }}
      onmenu={leave}
    />
  {/if}

  {#if session.mode === 'guest' && session.net === 'lost'}
    <div class="lost" role="alertdialog" aria-label="Connection lost">
      <h2 class="display">Disconnected.</h2>
      <p>{session.error ?? 'Lost the connection to the host.'}</p>
      <button class="btn solid big" onclick={leave}>Back to menu <span class="arr">→</span></button>
    </div>
  {/if}

  {#if session.curtain}
    <Curtain name={session.curtain.name} why={session.curtain.why} onreveal={() => session.reveal()} />
  {/if}
</div>

<style>
  .game {
    height: 100svh;
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(340px, 29vw, 430px);
    grid-template-rows: auto auto minmax(0, 1fr);
    grid-template-areas: 'hud hud' 'banner dock' 'board dock';
    overflow: hidden;
    transition: box-shadow 0.3s;
  }
  .game.has-rail { grid-template-columns: auto minmax(0, 1fr) clamp(340px, 29vw, 430px); grid-template-areas: 'hud hud hud' 'rail banner dock' 'rail board dock'; }
  .game.setcode { grid-template-columns: 1fr; grid-template-rows: auto 1fr; grid-template-areas: 'hud' 'sc'; }
  .game.hurt { animation: shake 0.45s var(--ease); box-shadow: inset 0 0 0 10px var(--red); }

  .hud { grid-area: hud; display: flex; align-items: center; gap: 14px; padding: 10px var(--pad); border-bottom: var(--rule) solid var(--blue); min-width: 0; }
  .logo { font-weight: 850; font-size: 22px; letter-spacing: -0.06em; color: var(--blue); }
  .where { white-space: nowrap; }
  .tags { display: flex; gap: 6px; overflow: hidden; flex: 1; min-width: 0; mask-image: linear-gradient(90deg, #000 85%, transparent); }
  .hud-r { display: flex; gap: 6px; align-items: center; margin-left: auto; }
  .confirm { display: inline-flex; gap: 6px; align-items: center; }

  .banner { grid-area: banner; padding: clamp(14px, 2.4vh, 26px) var(--pad) clamp(12px, 2vh, 20px); border-bottom: var(--rule) solid var(--blue); display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .bl { display: flex; flex-direction: column; gap: 8px; min-height: clamp(54px, 9vh, 100px); justify-content: flex-end; overflow: hidden; }
  .line { font-size: clamp(42px, 6.2vw, 104px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-bottom: 0.05em; }
  .line.red { color: var(--red-ink); }
  .dots i { font-style: normal; animation: pulse 1.2s infinite; }
  .dots i:nth-child(2) { animation-delay: 0.2s; }
  .dots i:nth-child(3) { animation-delay: 0.4s; }
  .aim b { font-weight: 800; }

  .board { grid-area: board; display: grid; grid-template-columns: repeat(var(--n), minmax(250px, 1fr)); overflow-x: auto; overflow-y: hidden; min-height: 0; scroll-snap-type: x proximity; }
  .board > :global(*) { scroll-snap-align: start; }

  .dock { grid-area: dock; border-left: var(--rule) solid var(--blue); padding: 16px clamp(14px, 1.6vw, 22px) 20px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; min-height: 0; }
  .dock > :global(*) { flex-shrink: 0; }
  .reveal { border: var(--rule) solid var(--blue); border-radius: 18px; padding: 12px 16px 14px; display: flex; flex-direction: column; gap: 4px; min-height: 128px; }
  .reveal.idle { border-style: dashed; border-color: var(--blue-line); justify-content: center; }
  .rv-row { display: flex; align-items: baseline; gap: 12px; }
  .rv-code { font-weight: 850; font-size: clamp(36px, 3.4vw, 50px); letter-spacing: 0.02em; line-height: 1; }
  .rv-arrow { font-size: 28px; opacity: 0.5; }
  .rv-n { font-weight: 900; font-size: clamp(52px, 5vw, 76px); letter-spacing: -0.06em; line-height: 0.9; margin-left: auto; min-width: 1ch; text-align: right; }
  .rv-n.pop { animation: pop 0.35s var(--spring); }
  .rv-n.zero { color: var(--red-ink); animation: shake 0.4s; }
  .rv-say { font-weight: 650; font-size: 16px; letter-spacing: -0.01em; min-height: 1.3em; }

  .aimsel { display: flex; flex-direction: column; gap: 6px; }
  .lockrow { display: flex; gap: 8px; align-items: stretch; }
  .lock { flex: 1; justify-content: space-between; font-size: 19px; overflow: hidden; text-overflow: ellipsis; }
  .lock.ready { animation: ready 2s var(--ease) infinite; }
  @keyframes ready { 0%, 100% { box-shadow: 0 0 0 0 rgba(20, 80, 168, 0.35); } 50% { box-shadow: 0 0 0 8px rgba(20, 80, 168, 0); } }
  .notice { color: var(--red-ink); font-weight: 650; font-size: 14px; }

  .trk { display: flex; flex-direction: column; gap: 8px; border-top: var(--rule) solid var(--blue); padding-top: 10px; }
  .trk-h { display: flex; justify-content: space-between; text-align: left; color: var(--blue); }
  .hint { font-size: 12px; opacity: 0.65; line-height: 1.3; }
  .feed { display: flex; flex-direction: column; gap: 0; border-top: var(--rule) solid var(--blue); margin-top: auto; }
  .feed li { padding: 7px 0; border-bottom: 1px solid var(--blue-line); font-size: 13.5px; font-weight: 560; letter-spacing: -0.005em; }
  .feed li.red { color: var(--red-ink); }
  .feed li.blue { font-weight: 760; }

  .sc { grid-area: sc; padding: clamp(20px, 5vh, 60px) var(--pad); display: flex; flex-direction: column; gap: 18px; overflow-y: auto; max-width: 980px; }
  .sc h2 { font-size: clamp(64px, 11vw, 170px); margin-left: -0.05em; }
  .lede { font-size: clamp(16px, 1.5vw, 21px); max-width: 48ch; line-height: 1.35; }
  .sc-in { display: flex; flex-direction: column; gap: 18px; max-width: 720px; }
  .sc-act { display: flex; gap: 10px; flex-wrap: wrap; }
  .ready { border-top: var(--rule) solid var(--blue); max-width: 720px; }
  .ready li { display: flex; justify-content: space-between; align-items: baseline; padding: 14px 0; border-bottom: var(--rule) solid var(--blue); opacity: 0.55; }
  .ready li.ok { opacity: 1; }
  .ready .nm { font-weight: 800; font-size: 28px; letter-spacing: -0.04em; }

  .passbar { position: fixed; left: 50%; bottom: 20px; translate: -50% 0; z-index: 45; display: flex; align-items: center; gap: 16px; padding: 12px 12px 12px 22px; background: var(--paper); border: var(--rule) solid var(--blue); border-radius: 999px; box-shadow: 0 18px 40px -18px rgba(13, 58, 130, 0.45); }
  .lost { position: fixed; inset: 0; z-index: 58; background: var(--paper); display: flex; flex-direction: column; justify-content: center; gap: 18px; padding: var(--pad); }
  .lost h2 { font-size: clamp(60px, 11vw, 170px); }

  @media (max-width: 1080px) {
    .game { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(150px, 1fr) auto; grid-template-areas: 'hud' 'banner' 'board' 'dock'; }
    .game.has-rail { grid-template-columns: auto minmax(0, 1fr); grid-template-areas: 'hud hud' 'rail banner' 'rail board' 'dock dock'; }
    .game.setcode { grid-template-columns: 1fr; grid-template-rows: auto 1fr; grid-template-areas: 'hud' 'sc'; }
    .board { grid-template-columns: repeat(var(--n), minmax(min(80vw, 330px), 1fr)); scroll-snap-type: x mandatory; }
    .dock { border-left: 0; border-top: var(--rule) solid var(--blue); max-height: 54svh; padding-top: 10px; gap: 10px; }
    .reveal { min-height: 0; padding: 6px 14px; display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 14px; border-radius: 14px; }
    .reveal > .label { display: none; }
    .reveal.idle { display: none; }
    .rv-row { gap: 8px; }
    .rv-n { font-size: 40px; }
    .rv-code { font-size: 26px; }
    .rv-arrow { font-size: 20px; }
    .rv-say { font-size: 14px; text-align: right; }
    .line { font-size: clamp(34px, 7vw, 64px); }
    .bl { min-height: 0; }
    .feed { display: none; }
    .tags { display: none; }
  }
  @media (max-width: 560px) {
    .hud { gap: 8px; padding: 8px 12px; }
    .where { display: none; }
    .banner { padding: 10px 14px; gap: 8px; }
    .bl { min-height: 44px; }
    .line { font-size: 40px; }
    .lock { font-size: 16px; }
    .passbar { left: 12px; right: 12px; translate: none; flex-direction: column; align-items: stretch; border-radius: 22px; }
  }
</style>
