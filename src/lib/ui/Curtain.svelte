<script lang="ts">
  import { fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { sfx } from '../audio';

  let { name, why, onreveal }: { name: string; why: 'secret' | 'turn'; onreveal: () => void } = $props();
  let btn: HTMLButtonElement;
  $effect(() => {
    btn?.focus();
  });
</script>

<div class="curtain" role="dialog" aria-modal="true" aria-label={`Pass the device to ${name}`} in:fly={{ y: '-100%', duration: 650, easing: cubicOut, opacity: 1 }} out:fly={{ y: '-100%', duration: 500, easing: cubicOut, opacity: 1 }}>
  <p class="label">Pass the device to</p>
  <h2 class="display nm"><span class="mask"><span class="rise">{name}.</span></span></h2>
  <p class="sub">{why === 'secret' ? 'Set your secret code. Nobody else should look.' : 'Your turn. The clock starts when you reveal.'}</p>
  <button bind:this={btn} class="btn big reveal" onclick={() => { sfx.turn(); onreveal(); }}>I am {name}, reveal <span class="arr">→</span></button>
</div>

<style>
  .curtain {
    position: fixed; inset: 0; z-index: 60; background: var(--blue); color: var(--paper);
    display: flex; flex-direction: column; justify-content: center; gap: 22px; padding: var(--pad);
  }
  .nm { font-size: clamp(72px, 15vw, 240px); margin-left: -0.05em; overflow-wrap: anywhere; }
  .sub { font-size: clamp(17px, 1.8vw, 24px); max-width: 32ch; font-weight: 480; }
  .reveal { align-self: flex-start; border-color: var(--paper); color: var(--paper); }
  .reveal::before { background: var(--paper); }
  .reveal:hover, .reveal:focus-visible { color: var(--blue) !important; }
</style>
