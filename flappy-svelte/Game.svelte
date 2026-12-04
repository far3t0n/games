<script>
import { onMount, onDestroy } from 'svelte';
import { HUD, Overlay } from './components.svelte?module';

let score = 0;
let best = parseInt(localStorage.getItem('flappy_best') || '0');
let state = 'idle'; // idle | playing | over
let birdY = 200;
let vel = 0;

const W = 300, H = 400;
let canvas, ctx;
let pipes = [];
let lastTime = 0;
let animId;
let audioCtx;

function initAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function playFlap() {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.frequency.setValueAtTime(400, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(600, audioCtx.currentTime + 0.1);
  gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.1);
}

function playScore() {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.frequency.setValueAtTime(800, audioCtx.currentTime);
  gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.15);
}

function spawnPipe() {
  const gap = 140;
  const top = 60 + Math.random() * (H - gap - 120);
  pipes.push({ x: W, top, gap, scored: false });
}

function reset() {
  birdY = H / 2;
  vel = 0;
  pipes = [];
  score = 0;
  spawnPipe();
}

function start() {
  initAudio();
  reset();
  state = 'playing';
  lastTime = performance.now();
  animId = requestAnimationFrame(update);
}

function flap() {
  if (state === 'idle') { start(); return; }
  if (state === 'over') { reset(); state = 'idle'; return; }
  if (state === 'playing') {
    vel = -6;
    playFlap();
  }
}

function update(time) {
  if (state !== 'playing') return;
  const dt = Math.min((time - lastTime) / 16.67, 2);
  lastTime = time;

  vel += 0.35 * dt;
  birdY += vel * dt;

  for (const p of pipes) p.x -= 2.5 * dt;
  pipes = pipes.filter(p => p.x > -60);
  if (pipes.length < 2) spawnPipe();

  for (const p of pipes) {
    if (!p.scored && p.x + 50 < 50) {
      p.scored = true;
      score++;
      playScore();
    }
  }

  const bx = 50, br = 14;
  if (birdY + br > H || birdY - br < 0) return gameOver();
  for (const p of pipes) {
    if (bx + br > p.x && bx - br < p.x + 50) {
      if (birdY - br < p.top || birdY + br > p.top + p.gap) return gameOver();
    }
  }

  draw();
  animId = requestAnimationFrame(update);
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#44aaff';
  for (const p of pipes) {
    ctx.fillRect(p.x, 0, 50, p.top);
    ctx.fillRect(p.x, p.top + p.gap, 50, H - p.top - p.gap);
  }
  ctx.fillStyle = '#ffdd44';
  ctx.beginPath();
  ctx.arc(50, birdY, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0a0a0f';
  ctx.beginPath();
  ctx.arc(55, birdY - 4, 3, 0, Math.PI * 2);
  ctx.fill();
}

function gameOver() {
  state = 'over';
  cancelAnimationFrame(animId);
  if (score > best) {
    best = score;
    localStorage.setItem('flappy_best', best);
  }
  draw();
}

function handleInput(e) {
  e.preventDefault();
  flap();
}

onMount(() => {
  canvas = document.querySelector('#c');
  ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;
  draw();
  canvas.addEventListener('pointerdown', handleInput);
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') handleInput(e);
  });
});

onDestroy(() => {
  cancelAnimationFrame(animId);
});
</script>

<HUD {score} {best} />
<canvas id="c" style="width:100%; max-width:300px; border-radius:10px; border:2px solid var(--border); background:#0f0f1a; touch-action:none;"></canvas>
<Overlay {state} on:flap={flap} />
