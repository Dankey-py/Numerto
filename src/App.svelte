<script lang="ts">
  import { onMount } from 'svelte';
  import { session } from './lib/session.svelte';
  import Game from './lib/ui/Game.svelte';
  import HowTo from './lib/ui/HowTo.svelte';
  import Join from './lib/ui/Join.svelte';
  import Setup from './lib/ui/Setup.svelte';
  import Title from './lib/ui/Title.svelte';

  type Screen = 'title' | 'setup' | 'join' | 'howto';
  let screen = $state<Screen>('title');
  let joinCode = $state('');
  const inGame = $derived(!!session.view || !!session.curtain);
  const key = $derived(inGame ? 'game' : screen);

  function readInvite() {
    const m = location.hash.match(/join=([A-Za-z0-9]+)/);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (inGame) return;
    session.leave();
    joinCode = m[1];
    screen = 'join';
  }

  onMount(() => {
    readInvite();
    addEventListener('hashchange', readInvite);
    const warn = (e: BeforeUnloadEvent) => {
      if ((session.mode === 'host' && session.net === 'open') || (inGame && session.view?.phase === 'play')) {
        e.preventDefault();
      }
    };
    addEventListener('beforeunload', warn);
    return () => {
      removeEventListener('beforeunload', warn);
      removeEventListener('hashchange', readInvite);
    };
  });

  function go(d: 'solo' | 'local' | 'host' | 'join' | 'howto') {
    if (d === 'join') {
      session.leave();
      screen = 'join';
    } else if (d === 'howto') screen = 'howto';
    else {
      session.setup(d);
      screen = 'setup';
    }
    scrollTo(0, 0);
  }

  function home() {
    session.leave();
    screen = 'title';
    scrollTo(0, 0);
  }
</script>

{#key key}
  <div class="wipe" aria-hidden="true"></div>
{/key}

{#if inGame}
  <Game onexit={home} />
{:else if screen === 'setup'}
  <Setup onback={home} />
{:else if screen === 'join'}
  {#key joinCode}
    <Join onback={home} onjoined={() => (screen = 'setup')} initialCode={joinCode} />
  {/key}
{:else if screen === 'howto'}
  <HowTo onback={() => (screen = 'title')} onplay={() => go('solo')} />
{:else}
  <Title {go} />
{/if}

<style>
  .wipe {
    position: fixed;
    inset: 0;
    z-index: 100;
    background: var(--blue);
    pointer-events: none;
    animation: wipe 0.75s cubic-bezier(0.7, 0, 0.2, 1) both;
  }
  @keyframes wipe {
    0% { transform: translateY(0); }
    100% { transform: translateY(-101%); }
  }
  @media (prefers-reduced-motion: reduce) {
    .wipe { display: none; }
  }
</style>
