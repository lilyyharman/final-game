
// --- Audio (lazy-initialized to comply with autoplay policies) ---
const AudioKit = (()=>{
	let ctx = null; let muted = false;
	function ensure(){ if(!ctx){ ctx = new (window.AudioContext||window.webkitAudioContext)(); } }
	function env(duration=0.15){ ensure(); const g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(0.7, ctx.currentTime+0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime+duration); return g }
	function tone(freq=600, dur=0.12, type='sine'){ if(muted) return; ensure(); const o=ctx.createOscillator(); o.type=type; o.frequency.value=freq; const g=env(dur); o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime+dur) }
	return {
		unlock(){ ensure(); if(ctx.state==='suspended') ctx.resume() },
		setMuted(v){ muted=v },
		droplet(){ tone(880, .10, 'sine'); setTimeout(()=>tone(1200,.08,'sine'), 40) },
		buzz(){ tone(160, .18, 'square'); setTimeout(()=>tone(120,.18,'square'), 40) },
		splash(){ tone(500,.10,'triangle'); setTimeout(()=>tone(700,.15,'triangle'), 60); setTimeout(()=>tone(320,.12,'triangle'), 120) }
	}
})();

// --- Game State ---
const gridEl = document.getElementById('grid');
const scoreEl = document.getElementById('score');
const streakEl = document.getElementById('streak');
const timeEl = document.getElementById('time');
const livesEl = document.getElementById('lives');
const feedbackEl = document.getElementById('feedback');

const modalWin = document.getElementById('modalWin');
const modalLose = document.getElementById('modalLose');

const DIFF = {
	easy:   { spawn: 1100, lifeMin: 2300, lifeMax: 4000, respawnMin: 1200, respawnMax: 2400 },
	normal: { spawn: 900,  lifeMin: 1800, lifeMax: 3200, respawnMin: 900,  respawnMax: 2000 },
	hard:   { spawn: 700,  lifeMin: 1400, lifeMax: 2600, respawnMin: 700,  respawnMax: 1600 },
};

const STATE = {
	rows: 3, cols: 3, // 3x3 whack space
	score:0, streak:0, lives:3, time:60, running:true, muted:false,
	twoX:false, twoXEnds:0, magnet:false, magnetEnds:0,
	difficulty:'normal',
	timers: new Set(),
	started:false,
};

// Milestones configuration (score threshold -> message)
const MILESTONES = [
	{score: 500, msg: 'Halfway there!'},
	{score: 250, msg: 'Nice progress!'},
	{score: 750, msg: 'Amazing! Keep going!'},
];

// Track which milestones have been triggered this run
STATE.milestonesTriggered = new Set();

// Power-up unlocks at specific scores (score -> powerup button id)
const POWERUP_MILESTONES = {
	200: 'pu2x',
	400: 'puTime',
	600: 'puMagnet',
	800: 'puLife'
};

// Hearts
function drawLives(){
	livesEl.innerHTML='';
	for(let i=0;i<STATE.lives;i++){
		const span=document.createElement('span');
		span.className='heart'; span.textContent='❤️';
		livesEl.appendChild(span);
	}
}

function setScore(n){
	const prev = STATE.score;
	STATE.score = n;
	scoreEl.textContent = n;
	// Check milestones (fire if crossing threshold and not yet triggered)
	for(const m of MILESTONES){
		if(prev < m.score && n >= m.score && !STATE.milestonesTriggered.has(m.score)){
			STATE.milestonesTriggered.add(m.score);
			toast(m.msg);
			AudioKit.splash();
		}
	}
	// Check power-up unlocks (these thresholds may be different from MILESTONES)
	for(const k in POWERUP_MILESTONES){
		const threshold = Number(k);
		if(prev < threshold && n >= threshold){
			const btnId = POWERUP_MILESTONES[k];
			const btn = document.getElementById(btnId);
			if(btn){ btn.disabled = false; toast('Power-up unlocked!'); }
		}
	}
	if(n>=1000) win();
}
function setStreak(n){ STATE.streak=n; streakEl.textContent=n }
function setTime(n){ STATE.time=n; timeEl.textContent=n }

function multiplier(){
	// Multiplier scales with streak; streak 10 => 5x (0.5 per can)
	const base = Math.max(1, 0.5 * STATE.streak);
	return STATE.twoX ? base*2 : base;
}

// Feedback toasts
function toast(msg){
	const t=document.createElement('span'); t.className='toast'; t.textContent=msg; feedbackEl.appendChild(t);
	setTimeout(()=>t.remove(), 900);
}

// Build Grid
const cells=[];
function buildGrid(){
	gridEl.innerHTML=''; cells.length=0;
	for(let r=0;r<STATE.rows;r++){
		for(let c=0;c<STATE.cols;c++){
			const cell=document.createElement('div');
			cell.className='cell';
			gridEl.appendChild(cell);
			cells.push({el:cell, busy:false, cooldown:0});
		}
	}
}

// Spawn logic
function rand(min,max){return Math.floor(Math.random()*(max-min+1))+min}
function pickFreeCell(){ const free=cells.filter(x=>!x.busy && performance.now()>x.cooldown); return free.length? free[rand(0,free.length-1)]: null }

function spawnItem(){
	const cfg = DIFF[STATE.difficulty];
	if(!STATE.running){ return schedule(spawnItem, cfg.spawn) }
	const cell = pickFreeCell();
	const life = rand(cfg.lifeMin, cfg.lifeMax);
	if(!cell){ return schedule(spawnItem, rand(120,220)) }

	cell.busy=true;
	const type = Math.random()<0.78 ? 'can' : 'pollutant';
	const item=document.createElement('div'); item.className=`item ${type}`;
		item.innerHTML = type==='can'
			? '<img src="img/water-can-transparent.png" alt="Water Can" style="width:48px;height:auto;display:block;margin:0 auto;" />'
			: '☣️';
	cell.el.appendChild(item);

	const hit=()=>{
		if(!STATE.running) return;
		clearTimeout(removeTimer);
		item.remove(); cell.busy=false; cell.cooldown = performance.now() + rand(cfg.respawnMin, cfg.respawnMax);
		if(type==='can'){
			STATE.streak += 1; setStreak(STATE.streak);
			const add = Math.round(10 * multiplier());
			setScore(STATE.score + add);
			toast(`Nice hit! +${add}`);
			AudioKit.droplet();
		}else{
			STATE.lives -= 1; drawLives();
			STATE.streak = 0; setStreak(0);
			toast('Pollutant! -1 life');
			AudioKit.buzz();
			if(STATE.lives<=0){ lose(); }
		}
	};

			// Make the entire cell clickable for both cans and hazards
			cell.el.addEventListener('pointerdown', function cellClick(e) {
				if (!item.isConnected) return;
				hit();
			}, { once: true });

	// Magnet power-up auto-collect
	if(STATE.magnet && type==='can'){
		setTimeout(()=> item.isConnected && item.dispatchEvent(new PointerEvent('pointerdown')), 120);
	}

	const removeTimer = setTimeout(()=>{
		if(!item.isConnected) return; item.remove(); cell.busy=false; cell.cooldown = performance.now() + rand(cfg.respawnMin, cfg.respawnMax);
	}, life);
	STATE.timers.add(removeTimer);

	// schedule next spawn with mild ramp based on score
	const ramp = Math.max(0.65, 1 - STATE.score/3000); // up to 35% faster by 1000+
	schedule(spawnItem, cfg.spawn * ramp);
}

function schedule(fn, delay){ const id=setTimeout(fn, delay); STATE.timers.add(id); return id }

// Timer countdown
function tick(){ const cfg=DIFF[STATE.difficulty]; if(!STATE.running) return schedule(tick, 1000); setTime(STATE.time-1); if(STATE.time<=0){ return lose() } schedule(tick, 1000) }

// Controls
function pause(){ STATE.running=false; document.getElementById('btnPause').textContent='▶️' }
function resume(){ STATE.running=true; document.getElementById('btnPause').textContent='⏸️' }

function restart(){
	// clear timers
	STATE.timers.forEach(id=>clearTimeout(id)); STATE.timers.clear();
	STATE.score = 0;
	STATE.streak = 0;
	STATE.lives = 3;
	STATE.time = 60; // Reset time to 60 on restart
	STATE.running = true;
	STATE.twoX = false;
	STATE.magnet = false;

	setScore(0); setStreak(0); setTime(60); drawLives();
	feedbackEl.innerHTML='';
 // reset milestones and powerups
 STATE.milestonesTriggered.clear();
 [pu2x, puTime, puMagnet, puLife].forEach(b => { if(b) b.disabled = true; });
	buildGrid();
	resume();
	spawnItem(); tick();
}

function openModal(which){ which.classList.add('show'); pause() }
function closeModals(){ modalWin.classList.remove('show'); modalLose.classList.remove('show'); }

function win(){
	openModal(modalWin);
	if (window.showConfetti) window.showConfetti();
}
function lose(){ openModal(modalLose) }

// Power-ups
const pu2x = document.getElementById('pu2x');
const puTime = document.getElementById('puTime');
const puMagnet = document.getElementById('puMagnet');
const puLife = document.getElementById('puLife');

// Start disabled until unlocked
[pu2x, puTime, puMagnet, puLife].forEach(b => { if(b) b.disabled = true; });

pu2x.addEventListener('click', ()=>{ STATE.twoX=true; const until=Date.now()+7000; STATE.twoXEnds=until; toast('2× points for 7s'); AudioKit.splash(); pu2x.disabled=true; const t=setInterval(()=>{ if(Date.now()>until){ STATE.twoX=false; clearInterval(t) } }, 200) })
puTime.addEventListener('click', ()=>{ setTime(STATE.time+10); toast('+10s'); AudioKit.splash(); puTime.disabled=true })
puMagnet.addEventListener('click', ()=>{ STATE.magnet=true; const until=Date.now()+5000; STATE.magnetEnds=until; toast('Magnet on (5s)'); AudioKit.splash(); puMagnet.disabled=true; const t=setInterval(()=>{ if(Date.now()>until){ STATE.magnet=false; clearInterval(t) } }, 200) })
puLife.addEventListener('click', ()=>{ STATE.lives=Math.min(5, STATE.lives+1); drawLives(); toast('+1 life'); AudioKit.splash(); puLife.disabled=true })

// Buttons
document.getElementById('btnPause').addEventListener('click', ()=>{ STATE.running? pause(): resume() })
document.getElementById('btnRestart').addEventListener('click', ()=> restart())
const soundBtn = document.getElementById('btnSound');
soundBtn.addEventListener('click', ()=>{ STATE.muted=!STATE.muted; AudioKit.setMuted(STATE.muted); soundBtn.textContent = STATE.muted? '🔇':'🔊' })

// Settings
const btnSettings = document.getElementById('btnSettings');
const settingsSheet = document.getElementById('settingsSheet');
btnSettings.addEventListener('click', ()=>{ settingsSheet.classList.toggle('show') })
document.addEventListener('click', (e)=>{ if(!settingsSheet.contains(e.target) && e.target!==btnSettings){ settingsSheet.classList.remove('show') } })
settingsSheet.addEventListener('click', (e)=>{
	const r = e.target.closest('input[type=radio]');
	if(r){ STATE.difficulty=r.value; toast(`Difficulty: ${r.value}`) }
})

// Modal actions
;[modalWin, modalLose].forEach(m=>{
	m.addEventListener('click', (e)=>{
		if(e.target.dataset.restart!==undefined){ closeModals(); restart() }
		if(e.target.dataset.close!==undefined || e.target===m){ closeModals(); resume() }
	})
})

// Start button -> unlock audio and start game
document.getElementById('btnPlay').addEventListener('click', ()=>{
	AudioKit.unlock();
	document.getElementById('starter').style.display='none';
	if(!STATE.started){
		STATE.started=true; drawLives(); buildGrid(); restart();
	} else {
		restart();
	}
});

// Initial draw (so hearts show behind starter if visible)
drawLives(); buildGrid();

// How-to-play toggle (accessible)
const btnHowTo = document.getElementById('btnHowTo');
const howtoPanel = document.getElementById('howtoPanel');
if(btnHowTo && howtoPanel){
	btnHowTo.addEventListener('click', ()=>{
		const shown = btnHowTo.getAttribute('aria-expanded') === 'true';
		btnHowTo.setAttribute('aria-expanded', String(!shown));
		if(shown){ howtoPanel.hidden = true; } else { howtoPanel.hidden = false; }
	});
}
