<script lang="ts" generics="T">
  import { sfx } from '../audio';

  let {
    options,
    value,
    onchange,
    label = '',
    disabled = false
  }: {
    options: { value: T; label: string; hint?: string }[];
    value: T;
    onchange: (v: T) => void;
    label?: string;
    disabled?: boolean;
  } = $props();
</script>

<div class="seg" role="radiogroup" aria-label={label} class:disabled>
  {#each options as o (o.label)}
    <button
      type="button"
      role="radio"
      aria-checked={o.value === value}
      class:on={o.value === value}
      title={o.hint}
      {disabled}
      onclick={() => {
        if (o.value !== value) {
          sfx.ui();
          onchange(o.value);
        }
      }}>{o.label}</button
    >
  {/each}
</div>

<style>
  .seg { display: flex; flex-wrap: wrap; gap: 6px; }
  button {
    border: var(--rule) solid var(--blue-line);
    border-radius: 999px;
    padding: 7px 13px 6px;
    font-size: 14px;
    font-weight: 640;
    letter-spacing: -0.01em;
    color: var(--blue);
    transition: background 0.22s var(--ease), color 0.22s var(--ease), border-color 0.22s var(--ease), transform 0.12s var(--ease);
  }
  button:not(:disabled):hover { border-color: var(--blue); }
  button:not(:disabled):active { transform: scale(0.95); }
  button.on { background: var(--blue); border-color: var(--blue); color: var(--paper); }
  .disabled button:not(.on) { opacity: 0.45; }
  .disabled button.on { opacity: 0.85; }
</style>
