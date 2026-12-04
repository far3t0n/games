<script>
export let state = 'idle';
import { createEventDispatcher } from 'svelte';
const dispatch = createEventDispatcher();
</script>

{#if state === 'idle'}
<div class="overlay">
  <h2>🐦 Flappy (Svelte)</h2>
  <p>Тап/клик/пробел — взмах</p>
  <button class="btn" on:click={() => dispatch('flap')}>Старт</button>
</div>
{/if}
{#if state === 'over'}
<div class="overlay">
  <h2>💀 Конец</h2>
  <p>Тапни, чтобы начать заново</p>
</div>
{/if}

<style>
.overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: rgba(10,10,15,0.85);
  border-radius: 10px;
  z-index: 2;
}
h2 { font-size: 26px; color: var(--acc); margin-bottom: 8px; }
p { font-size: 15px; color: var(--fg); margin-bottom: 16px; }
.btn {
  padding: 14px 36px;
  background: var(--acc);
  color: var(--bg);
  border: none;
  border-radius: 10px;
  font-size: 18px;
  font-weight: bold;
  cursor: pointer;
}
.btn:active { transform: scale(0.96); }
</style>
