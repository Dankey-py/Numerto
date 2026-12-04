<script lang="ts">
  import { untrack } from 'svelte';
  import { sfx } from '../audio';
  import { cleanRoomCode } from '../net/transport';
  import { savedName, session } from '../session.svelte';
  import Halftone from './Halftone.svelte';

  let { onback, onjoined, initialCode = '' }: { onback: () => void; onjoined: () => void; initialCode?: string } = $props();

  let code = $state(untrack(() => cleanRoomCode(initialCode)));
  let name = $state(savedName());
  const busy = $derived(session.net === 'joining');

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    sfx.lock();
    if (await session.join(code, name)) onjoined();
  }
</script>

<main class="join">
  <header class="bar">
    <button class="btn small" onclick={() => { session.leave(); onback(); }}><span aria-hidden="true">←</span> Menu</button>
    <span class="pill solid">Online guest</span>
  </header>

  <div class="grid">
    <div class="l">
      <h1 class="display"><span class="mask"><span class="rise">Join.</span></span></h1>
      <p class="lede fade-up" style="animation-delay: 0.12s">Ask the host for the room code on their screen, or open their invite link.</p>
      <form onsubmit={submit} class="fade-up" style="animation-delay: 0.2s">
        <label class="f">
          <span class="label b">Room code</span>
          <input
            class="code display"
            bind:value={code}
            oninput={() => (code = cleanRoomCode(code))}
            maxlength="6"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            placeholder="K7Q2M"
            required
          />
        </label>
        <label class="f">
          <span class="label b">Your name</span>
          <input class="name" bind:value={name} maxlength="16" placeholder="Your name" autocomplete="nickname" />
        </label>
        <button class="btn solid big" type="submit" disabled={busy || code.length < 4}>
          {busy ? 'Connecting…' : 'Join the room'} <span class="arr">→</span>
        </button>
        {#if session.error}<p class="error" role="alert">{session.error}</p>{/if}
      </form>
    </div>
    <div class="r" aria-hidden="true">
      <Halftone figure="lock" size={520} cell={5} fit />
    </div>
  </div>
</main>

<style>
  .join { min-height: 100svh; padding: var(--pad); display: flex; flex-direction: column; }
  .bar { display: flex; justify-content: space-between; align-items: center; }
  .grid { flex: 1; display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 32px; align-items: center; }
  h1 { font-size: clamp(80px, 15vw, 240px); margin-left: -0.05em; }
  .lede { font-size: clamp(16px, 1.5vw, 21px); max-width: 40ch; margin: 18px 0 28px; line-height: 1.35; }
  form { display: flex; flex-direction: column; gap: 20px; max-width: 560px; }
  .f { display: flex; flex-direction: column; gap: 6px; border-bottom: var(--rule) solid var(--blue); padding-bottom: 6px; }
  .code { font-size: clamp(56px, 8vw, 110px); letter-spacing: 0.02em; width: 100%; text-transform: uppercase; }
  .code::placeholder, .name::placeholder { color: var(--blue-line); }
  .name { font-weight: 800; font-size: clamp(26px, 2.6vw, 38px); letter-spacing: -0.04em; width: 100%; }
  form .btn { align-self: flex-start; }
  .error { color: var(--red-ink); font-weight: 650; }
  .r { width: 100%; max-width: 520px; justify-self: end; animation: fadeUp 1s var(--ease-out) 0.2s both; }
  @media (max-width: 800px) {
    .grid { grid-template-columns: 1fr; }
    .r { display: none; }
  }
</style>
