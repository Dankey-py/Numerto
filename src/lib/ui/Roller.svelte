<script lang="ts">
  // Odometer digits: each column is a strip of 0–9 that slides to the current digit.
  let { value, delay = 70 }: { value: number[]; delay?: number } = $props();
</script>

<span class="roller" aria-label={value.join('')}>
  {#each value as d, i (i)}
    <span class="col" aria-hidden="true">
      <span class="strip" style:transform={`translateY(${-d * 10}%)`} style:transition-delay={`${i * delay}ms`}>
        {#each Array.from({ length: 10 }, (_, k) => k) as k (k)}<span class="n">{k}</span>{/each}
      </span>
    </span>
  {/each}
</span>

<style>
  .roller { display: inline-flex; }
  .col { display: inline-block; height: 0.92em; overflow: hidden; line-height: 0.92; }
  .strip { display: flex; flex-direction: column; transition: transform 0.9s var(--spring); will-change: transform; }
  .n { display: block; height: 0.92em; text-align: center; }
</style>
