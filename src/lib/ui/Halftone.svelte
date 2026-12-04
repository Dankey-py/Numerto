<script lang="ts">
  import { onMount } from 'svelte';
  import { renderHalftone, type Figure } from '../halftone';

  let {
    figure,
    size = 120,
    cell = undefined,
    ink = '#141414',
    under = 'rgba(20,20,20,0.07)',
    fit = false,
    label = '',
    class: cls = ''
  }: {
    figure: Figure;
    size?: number;
    cell?: number;
    ink?: string;
    under?: string;
    /** Let CSS size the canvas (size is then only the render resolution). */
    fit?: boolean;
    label?: string;
    class?: string;
  } = $props();

  let canvas: HTMLCanvasElement;
  const draw = () => canvas && renderHalftone(canvas, figure, { size, cell, ink, under });

  $effect(() => {
    void [figure, size, cell, ink, under];
    draw();
  });

  onMount(() => {
    // Numerals and dial digits use the web font: redraw once it has loaded.
    document.fonts?.ready.then(draw);
  });
</script>

<canvas
  bind:this={canvas}
  class={cls}
  style:width={fit ? undefined : `${size}px`}
  style:height={fit ? undefined : `${size}px`}
  role={label ? 'img' : undefined}
  aria-label={label || undefined}
  aria-hidden={label ? undefined : 'true'}
></canvas>

<style>
  canvas { display: block; max-width: 100%; }
</style>
