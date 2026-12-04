// Пустота (void-hunt) — тапай в самое пустое место
'use strict';

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const timerEl = document.getElementById('timer');
const levelEl = document.getElementById('level');
const comboEl = document.getElementById('combo');
const feedbackEl = document.getElementById('feedback');
const overlay = document.getElementById('overlay');
const finalScoreEl = document.getElementById('finalScore');
const startBtn = document.getElementById('startBtn');

let W, H, DPR;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * DPR; canvas.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---------- Звук (Web Audio API) ----------
let AC = null;
let noiseSrc = null, noiseGain = null;
function initAudio() {
  if (AC) return;
  AC = new (window.AudioContext || window.webkitAudioContext)();
  // розовый шум (гул поля)
  const len = AC.sampleRate * 2;
  const buf = AC.createBuffer(1, len, AC.sampleRate);
  const d = buf.getChannelData(0);
  let b0=0,b1=0,b2=0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886*b0 + w*0.0555179;
    b1 = 0.99332*b1 + w*0.0750759;
    b2 = 0.96900*b2 + w*0.1538520;
    d[i] = (b0+b1+b2+w*0.1848) * 0.12;
  }
  noiseSrc = AC.createBufferSource();
  noiseSrc.buffer = buf; noiseSrc.loop = true;
  noiseGain = AC.createGain(); noiseGain.gain.value = 0.01;
  noiseSrc.connect(noiseGain).connect(AC.destination);
  noiseSrc.start();
}
function tone(freq, dur, vol, type, slideTo) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, AC.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, AC.currentTime + dur);
  g.gain.setValueAtTime(vol, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
  o.connect(g).connect(AC.destination);
  o.start(); o.stop(AC.currentTime + dur);
}
function arpeggio(freqs, vol) {
  if (!AC) return;
  freqs.forEach((f, i) => {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, AC.currentTime + i*0.06);
    g.gain.exponentialRampToValueAtTime(vol, AC.currentTime + i*0.06 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + i*0.06 + 0.18);
    o.connect(g).connect(AC.destination);
    o.start(AC.currentTime + i*0.06); o.stop(AC.currentTime + i*0.06 + 0.2);
  });
}
const sfx = {
  hitVoid: (dist, maxD) => tone(600 + (dist/maxD)*600, 0.1, 0.06, 'sine'),
  hitDense: () => tone(200, 0.08, 0.07, 'triangle', 150),
  combo: () => arpeggio([500,700,900], 0.05),
  tick: () => tone(1000, 0.02, 0.03, 'sine'),
  round: () => arpeggio([400,600,800,1000], 0.05),
  gameOver: () => tone(120, 0.4, 0.07, 'sine', 50),
};

// ---------- Параметры уровней ----------
function levelParams(lv) {
  if (lv <= 2) return { n: 20, threshold: 60, speed: 12, flow: 0, flowChange: 0, twoFlows: false };
  if (lv <= 4) return { n: 30, threshold: 50, speed: 22, flow: 0, flowChange: 0, twoFlows: false };
  if (lv <= 6) return { n: 35, threshold: 45, speed: 28, flow: 14, flowChange: 10, twoFlows: false };
  return { n: 40, threshold: 40, speed: 34, flow: 18, flowChange: 8, twoFlows: true };
}

// ---------- Состояние ----------
let particles = [];
let running = false;
let score = 0, level = 1, streak = 0;
let timeLeft = 60, lastTime = 0, lastTickSec = -1;
let flowAngle = 0, flowTimer = 0;
let effects = []; // визуальные эффекты тапов

function spawnParticles(p) {
  particles = [];
  for (let i = 0; i < p.n; i++) {
    particles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random()-0.5) * p.speed,
      vy: (Math.random()-0.5) * p.speed,
      r: 6 + Math.random() * 4,
      flow: p.twoFlows ? (i % 2 === 0 ? 0 : Math.PI) : 0, // группа потока
      fake: Math.random() < 0.15, // «ложная пустота»: временно уйдёт
      fakeT: 0,
    });
  }
}

function startLevel(lv) {
  level = lv;
  const p = levelParams(lv);
  spawnParticles(p);
  timeLeft = 60;
  streak = 0;
  flowAngle = Math.random() * Math.PI * 2;
  flowTimer = 0;
  lastTickSec = -1;
  levelEl.textContent = 'ур. ' + lv;
  scoreEl.textContent = score;
}

function startGame() {
  initAudio();
  if (AC && AC.state === 'suspended') AC.resume();
  score = 0;
  startLevel(1);
  running = true;
  overlay.style.display = 'none';
  lastTime = performance.now();
}

function endGame() {
  running = false;
  sfx.gameOver();
  if (noiseGain) noiseGain.gain.value = 0;
  finalScoreEl.textContent = 'Счёт: ' + score + ' · ур. ' + level;
  overlay.style.display = 'flex';
  startBtn.textContent = 'Ещё раз';
}

function nextLevel() {
  sfx.round();
  startLevel(level + 1);
}

// ---------- Игровой цикл ----------
function update(dt) {
  const p = levelParams(level);
  // смена направления потока
  if (p.flowChange > 0) {
    flowTimer += dt;
    if (flowTimer >= p.flowChange) {
      flowTimer = 0;
      flowAngle += (Math.random() - 0.5) * Math.PI;
    }
  }
  const fx = Math.cos(flowAngle) * p.flow;
  const fy = Math.sin(flowAngle) * p.flow;

  for (const pt of particles) {
    // ложные пустоты: периодически «замирают» у края
    if (pt.fake) {
      pt.fakeT += dt;
      if (pt.fakeT > 6) {
        pt.fakeT = 0;
        // прыжок к краю (за пределы видимого поля)
        const a = Math.random() * Math.PI * 2;
        pt.vx = Math.cos(a) * 120;
        pt.vy = Math.sin(a) * 120;
      }
    }
    pt.x += (pt.vx + (pt.flow === 0 ? fx : -fx)) * dt;
    pt.y += (pt.vy + (pt.flow === 0 ? fy : -fy)) * dt;
    // случайное дрожание (Броун)
    pt.vx += (Math.random()-0.5) * 30 * dt;
    pt.vy += (Math.random()-0.5) * 30 * dt;
    // ограничение скорости
    const sp = Math.hypot(pt.vx, pt.vy);
    const maxSp = p.speed * 1.6;
    if (sp > maxSp) { pt.vx *= maxSp/sp; pt.vy *= maxSp/sp; }
    // обёртка по краю
    const m = 30;
    if (pt.x < -m) pt.x = W + m; if (pt.x > W + m) pt.x = -m;
    if (pt.y < -m) pt.y = H + m; if (pt.y > H + m) pt.y = -m;
  }

  // таймер
  timeLeft -= dt;
  const sec = Math.ceil(timeLeft);
  if (sec <= 10 && sec !== lastTickSec && sec > 0) {
    lastTickSec = sec;
    sfx.tick();
  }
  if (timeLeft <= 0) {
    if (score > 0) nextLevel();
    else endGame();
    return;
  }
  timerEl.textContent = sec;
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  // фон: лёгкий градиент
  const g = ctx.createRadialGradient(W/2, H/2, 0, W/2, H/2, Math.max(W,H)*0.7);
  g.addColorStop(0, '#101020');
  g.addColorStop(1, '#070710');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // частицы
  for (const pt of particles) {
    const pg = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pt.r * 2.2);
    pg.addColorStop(0, 'rgba(140,170,255,0.9)');
    pg.addColorStop(0.5, 'rgba(90,110,200,0.35)');
    pg.addColorStop(1, 'rgba(90,110,200,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // эффекты тапов
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.age += 1/60;
    const t = e.age / 0.5;
    if (t >= 1) { effects.splice(i, 1); continue; }
    ctx.strokeStyle = e.good ? `rgba(120,255,160,${1-t})` : `rgba(255,90,90,${1-t})`;
    ctx.lineWidth = 3 * (1 - t);
    ctx.beginPath();
    ctx.arc(e.x, e.y, 8 + t * 34, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function frame(now) {
  if (running) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt);
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- Ввод (тап) ----------
function onTap(x, y) {
  if (!running) return;
  const p = levelParams(level);
  let minD = Infinity;
  for (const pt of particles) {
    const d = Math.hypot(pt.x - x, pt.y - y);
    if (d < minD) minD = d;
  }
  const maxD = Math.hypot(W, H) / 2;
  if (minD > p.threshold) {
    // пустота!
    streak++;
    const mult = streak >= 5 ? 2 : 1;
    const pts = Math.round((minD / p.threshold) * 10 * mult);
    score += pts;
    sfx.hitVoid(minD, maxD);
    if (streak === 5) sfx.combo();
    comboEl.textContent = streak >= 5 ? `×${streak} серия ×2` : `серия ${streak}`;
    comboEl.style.opacity = 1;
    flash('+' + pts, '#7fda9f');
    effects.push({ x, y, age: 0, good: true });
  } else {
    // плотная зона
    streak = 0;
    comboEl.style.opacity = 0;
    score = Math.max(0, score - 15);
    sfx.hitDense();
    flash('-15', '#ff7f7f');
    effects.push({ x, y, age: 0, good: false });
  }
  scoreEl.textContent = score;
}
function flash(text, color) {
  feedbackEl.textContent = text;
  feedbackEl.style.color = color;
  feedbackEl.style.opacity = 1;
  feedbackEl.style.transform = 'translate(-50%,-60%)';
  setTimeout(() => { feedbackEl.style.opacity = 0; }, 400);
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  onTap(e.clientX - rect.left, e.clientY - rect.top);
});
startBtn.addEventListener('click', startGame);
