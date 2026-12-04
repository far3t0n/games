/* Виток (thread) — мозг + физика.
   N колец вращаются с разными ω и φ. Целевая пара подсвечивается.
   Тап = перехват, если штрихи целевой пары совпали по углу (< порога). */
(function(){
'use strict';

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const hLevel=$('h-level'), hRound=$('h-round'), hErr=$('h-err'), hScore=$('h-score');
const startEl=$('start'), overEl=$('over'), bStart=$('b-start'), bAgain=$('b-again'),
      overStats=$('over-stats'), hintEl=$('hint');

// ---------- размер ----------
let W=0,H=0,DPR=1;
function resize(){
  DPR = Math.min(window.devicePixelRatio||1, 2);
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W*DPR; cv.height = H*DPR;
  ctx.setTransform(DPR,0,0,DPR,0,0);
  layoutRings();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', ()=>setTimeout(resize,120));

// ---------- аудио (Web Audio API, без CDN) ----------
let AC=null, master=null, droneNodes=[];
function audioInit(){
  if(AC) return;
  try{ AC = new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ AC=null; return; }
  master = AC.createGain(); master.gain.value=0.5; master.connect(AC.destination);
}
function beep(freq, dur, type, gain, slideTo){
  if(!AC) return;
  const o=AC.createOscillator(), g=AC.createGain();
  o.type=type||'sine'; o.frequency.value=freq;
  if(slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1,slideTo), AC.currentTime+dur);
  g.gain.value=0; 
  g.gain.linearRampToValueAtTime(gain||0.2, AC.currentTime+0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime+dur);
  o.connect(g); g.connect(master);
  o.start(); o.stop(AC.currentTime+dur+0.03);
}
function arpeggio(freqs, step, gain){
  if(!AC) return;
  freqs.forEach((f,i)=> setTimeout(()=>beep(f,0.16,'triangle',gain||0.18), i*(step||50)));
}
function droneStart(rings){
  droneStop();
  if(!AC) return;
  rings.forEach((r,i)=>{
    const o=AC.createOscillator(), g=AC.createGain();
    o.type='sine';
    // частота ~ ω×100Hz, базовая октава
    const f = 110 + r.omega*95 + (i%3)*22;
    o.frequency.value = f;
    const isTarget = r.id===game.target[0] || r.id===game.target[1];
    g.gain.value = isTarget?0.015:0.006;
    o.connect(g); g.connect(master);
    o.start();
    droneNodes.push({o,g});
  });
}
function droneStop(){
  droneNodes.forEach(n=>{ try{n.o.stop();}catch(e){} });
  droneNodes=[];
}
function droneSetTargets(a,b){
  droneNodes.forEach(n=>{
    // не знаем id, обновим при следующем раунде; тут просто ничего
  });
}

// ---------- геометрия ----------
let rings=[];
function layoutRings(){
  if(!rings.length) return;
  const n=rings.length;
  const cx=W/2, cy=H/2+10;
  const maxR=Math.min(W,H)*0.46;
  // раскладываем кольца как концентрические, от внешнего к внутреннему
  const step=(maxR*0.86)/(n);
  rings.forEach((r,i)=>{
    r.r = maxR*0.9 - i*step*0.92;
    r.cx=cx; r.cy=cy;
  });
}

// ---------- игра ----------
const game = {
  level:1, round:1, maxRounds:5, errors:0, maxErrors:3,
  score:0, target:[0,1], rings:[], running:false, started:false,
  tapFx:null, flash:0, flashColor:'#4dd0a7',
  roundTimer:0, roundStart:0,
};

function levelConfig(lv){
  // кольца, ω-разброс, порог, целевых пар
  let nRings, spread, tolDeg, pairs;
  if(lv<=2){ nRings=6; spread=0.9; tolDeg=15; pairs=1; }
  else if(lv<=4){ nRings=8; spread=0.5; tolDeg=10; pairs=1; }
  else if(lv<=6){ nRings=9; spread=0.3; tolDeg=8; pairs=1; }
  else { nRings=10; spread=0.22; tolDeg=5; pairs=2; }
  return {nRings,spread,tolDeg,pairs};
}

function makeRings(cfg){
  const arr=[];
  const baseOmega = 0.8 + Math.random()*0.6; // центральный диапазон
  for(let i=0;i<cfg.nRings;i++){
    // ω в пределах ±spread от base, но гарантированно различимые
    let om = baseOmega + (Math.random()*2-1)*cfg.spread;
    om = Math.max(0.3, Math.min(2.5, om));
    arr.push({
      id:i, omega:om, phase:Math.random()*Math.PI*2,
      angle:Math.random()*Math.PI*2,
      cx:0,cy:0,r:40, isTarget:false,
      pulse:0, // эффект при перехвате
    });
  }
  return arr;
}

function pickTargets(cfg){
  // выбираем пару (или две) с заметным различием ω (чтобы совпадения были)
  const ids = rings.map(r=>r.id);
  const chosen=[];
  const need = cfg.pairs*2;
  // жадно берём пары с большим |Δω|
  let bestPairs=[];
  for(let a=0;a<rings.length;a++)
    for(let b=a+1;b<rings.length;b++){
      bestPairs.push({a:rings[a].id,b:rings[b].id,d:Math.abs(rings[a].omega-rings[b].omega)});
    }
  // цель: Δω ~1.0 рад/с (период совпадения ~6с — играбельно, но не тривиально).
  // не максимальный Δω (высокие уровни → редкие совпадения, скучно),
  // а ближайший к 1.0 среди доступных.
  bestPairs.sort((x,y)=> Math.abs(x.d-1.0)-Math.abs(y.d-1.0));
  const used=new Set();
  for(const p of bestPairs){
    if(chosen.length>=need) break;
    if(!used.has(p.a)&&!used.has(p.b)){
      chosen.push(p.a,p.b); used.add(p.a); used.add(p.b);
    }
  }
  // добираем случайным если мало
  for(const id of ids){
    if(chosen.length>=need) break;
    if(!used.has(id)){ chosen.push(id); used.add(id); }
  }
  // пары = (0,1),(2,3)...
  const pairs=[];
  for(let i=0;i<chosen.length-1;i+=2) pairs.push([chosen[i],chosen[i+1]]);
  game.targetPairs = pairs;
  rings.forEach(r=> r.isTarget = chosen.includes(r.id));
}

function startRound(){
  const cfg=levelConfig(game.level);
  game.roundStart=performance.now();
  game.roundTimer=0;
  game.tapFx=null;
  // обновляем isTarget-подсветку
  rings.forEach(r=> r.isTarget=false);
  game.targetPairs.forEach(p=>{ p.forEach(id=> rings[id].isTarget=true); });
  droneStop(); droneStart(rings);
  beep(660,0.06,'sine',0.1);
  updateHUD();
}

function newLevel(lv){
  game.level=lv; game.round=1;
  const cfg=levelConfig(lv);
  rings = makeRings(cfg);
  layoutRings();
  pickTargets(cfg);
  startRound();
}

function startGame(){
  audioInit();
  if(AC && AC.state==='suspended') AC.resume();
  game.level=1; game.round=1; game.errors=0; game.score=0;
  game.running=true; game.started=true;
  startEl.classList.add('hidden');
  overEl.classList.add('hidden');
  newLevel(1);
}

function endGame(){
  game.running=false;
  droneStop();
  beep(100,0.5,'sine',0.25,40);
  overStats.innerHTML =
    'Уровень: <b>'+game.level+'</b><br>Раунд: <b>'+game.round+'</b>/<b>'+game.maxRounds+'</b><br>Счёт: <b>'+game.score+'</b>';
  setTimeout(()=>overEl.classList.remove('hidden'), 500);
}

function updateHUD(){
  hLevel.textContent=game.level;
  hRound.textContent=game.round+'/'+game.maxRounds;
  hErr.textContent=game.errors+'/'+game.maxErrors;
  hScore.textContent=game.score;
}

// ---------- логика тапа ----------
function angleDiff(a,b){
  let d=(a-b)%(Math.PI*2);
  if(d>Math.PI) d-=Math.PI*2;
  if(d<-Math.PI) d+=Math.PI*2;
  return Math.abs(d);
}
function deg(x){ return x*180/Math.PI; }

function onTap(){
  if(!game.running) return;
  const cfg=levelConfig(game.level);
  const tol=cfg.tolDeg*Math.PI/180;
  // проверяем ВСЕ целевые пары; если хотя бы одна в совпадении — перехват
  let bestPair=null, bestDiff=Infinity;
  for(const p of game.targetPairs){
    const a=rings[p[0]].angle, b=rings[p[1]].angle;
    const d=angleDiff(a,b);
    if(d<bestDiff){ bestDiff=d; bestPair=p; }
  }
  if(bestDiff<=tol){
    // УСПЕХ: точность → очки
    const acc = 1 - (bestDiff/tol); // 0..1
    const fast = (performance.now()-game.roundStart)<1000;
    let pts = Math.round((40+60*acc)*game.level);
    if(fast) pts*=2;
    game.score+=pts;
    // гасим эту пару, она больше не считается
    game.targetPairs = game.targetPairs.filter(p=>p!==bestPair);
    rings[bestPair[0]].pulse=1; rings[bestPair[1]].pulse=1;
    game.flash=1; game.flashColor='#4dd0a7';
    game.tapFx={t:0, ok:true, pts, fast};
    arpeggio([500,700,1000],50,0.2);
    if(fast) beep(1400,0.08,'sine',0.15);
    updateHUD();
    if(game.targetPairs.length===0){
      // раунд пройден
      roundComplete();
    }
  } else {
    // ОШИБКА
    game.errors++;
    game.flash=1; game.flashColor='#ff5d6c';
    game.tapFx={t:0, ok:false};
    beep(150,0.18,'sine',0.22,80);
    updateHUD();
    if(game.errors>=game.maxErrors) endGame();
  }
}

function roundComplete(){
  droneStop();
  arpeggio([400,500,650,800,1000],55,0.2);
  game.round++;
  if(game.round>game.maxRounds){
    // уровень пройден → следующий
    const nl=game.level+1;
    beep(1200,0.1,'triangle',0.2);
    setTimeout(()=>{ newLevel(nl); }, 600);
  } else {
    setTimeout(()=>{ if(game.running) startRound(); }, 500);
  }
}

// ---------- ввод ----------
function pointerPos(e){
  const r=cv.getBoundingClientRect();
  const t=e.touches?e.touches[0]:e;
  return {x:t.clientX-r.left, y:t.clientY-r.top};
}
cv.addEventListener('pointerdown', (e)=>{ e.preventDefault(); onTap(); },{passive:false});
cv.addEventListener('touchstart', (e)=>{ e.preventDefault(); onTap(); },{passive:false});
bStart.addEventListener('click', startGame);
bAgain.addEventListener('click', startGame);

// ---------- цикл ----------
let last=performance.now();
function frame(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  if(game.running){
    for(const r of rings){
      r.angle += r.omega*dt;
      if(r.pulse>0) r.pulse=Math.max(0,r.pulse-dt*2.2);
    }
    if(game.tapFx) { game.tapFx.t+=dt; if(game.tapFx.t>0.6) game.tapFx=null; }
    if(game.flash>0) game.flash=Math.max(0,game.flash-dt*3);
  }
  render(now);
  requestAnimationFrame(frame);
}

function render(now){
  ctx.clearRect(0,0,W,H);
  // фон
  ctx.fillStyle='#0a0e14'; ctx.fillRect(0,0,W,H);

  // кольца
  const targetColor='#4dd0a7', normalColor='#24344a', brightNormal='#3a5675';
  for(const r of rings){
    const isT=r.isTarget;
    // ободок
    ctx.beginPath();
    ctx.arc(r.cx,r.cy,r.r,0,Math.PI*2);
    ctx.lineWidth = isT?2.5:1.2;
    ctx.strokeStyle = isT?targetColor: (r.pulse>0? '#7ff0c8' : normalColor);
    ctx.globalAlpha = isT?0.95:0.7;
    ctx.stroke();
    ctx.globalAlpha=1;

    // маркер-штрих
    const a=r.angle;
    const x1=r.cx+Math.cos(a)*(r.r-6);
    const y1=r.cy+Math.sin(a)*(r.r-6);
    const x2=r.cx+Math.cos(a)*(r.r+ (isT?14:8));
    const y2=r.cy+Math.sin(a)*(r.r+(isT?14:8));
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
    ctx.lineWidth=isT?4:2.5;
    ctx.lineCap='round';
    ctx.strokeStyle=isT?targetColor:(r.pulse>0?'#a8ffe0':brightNormal);
    if(isT){ ctx.shadowColor=targetColor; ctx.shadowBlur=12; }
    ctx.stroke();
    ctx.shadowBlur=0;

    // pulse-вспышка кольца
    if(r.pulse>0){
      ctx.beginPath(); ctx.arc(r.cx,r.cy,r.r,0,Math.PI*2);
      ctx.lineWidth=3; ctx.globalAlpha=r.pulse*0.6;
      ctx.strokeStyle='#a8ffe0'; ctx.stroke(); ctx.globalAlpha=1;
    }
  }

  // центр-точка
  ctx.beginPath(); ctx.arc(W/2,H/2+10,3,0,Math.PI*2);
  ctx.fillStyle='#3d4a5c'; ctx.fill();

  // вспышка экрана
  if(game.flash>0){
    ctx.globalAlpha=game.flash*0.18;
    ctx.fillStyle=game.flashColor; ctx.fillRect(0,0,W,H);
    ctx.globalAlpha=1;
  }

  // тап-эффект (текст очков)
  if(game.tapFx){
    const f=game.tapFx;
    const alpha=Math.max(0,1-f.t/0.6);
    ctx.globalAlpha=alpha;
    ctx.font='bold 22px "SF Mono",monospace';
    ctx.textAlign='center';
    ctx.fillStyle=f.ok?'#4dd0a7':'#ff5d6c';
    const txt = f.ok ? (f.fast?'+'+f.pts+' ×2':'+'+f.pts) : 'мимо';
    ctx.fillText(txt, W/2, H/2+10-30);
    ctx.globalAlpha=1;
  }

  // подпись целевой пары
  if(game.running && game.targetPairs.length){
    ctx.font='12px "SF Mono",monospace';
    ctx.textAlign='center';
    ctx.fillStyle='#5a6b80';
    ctx.fillText('цель: совпадение штрихов пар', W/2, 46);
  }
}

// ---------- старт ----------
resize();
requestAnimationFrame(frame);
// инициализируем превью-кольца для стартового экрана
(function preview(){
  const cfg=levelConfig(1);
  rings=makeRings(cfg);
  pickTargets(cfg);
  layoutRings();
})();

})();
