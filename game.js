// 공포의 야근 탈출 3D — 1인칭 (Three.js)
// 흐름: 사무실 미로(열쇠 4개 + 비밀번호) → 엘리베이터 → 캐비닛 고르기(대표님이 1/3 확률로 내 칸) → 복도 추격전 → 탈출
import * as THREE from './lib/three.module.js';
import { makeBoss } from './boss.js';
import { makeStaff, loadStaff } from './staff.js?v=12211700';
import { loadModels, part, MODELS } from './models.js';
import { makeMenuScene } from './menuScene.js?v=12211700';
import { coopSession, setupLobby, connectGame, COLORS, cleanName } from './coop.js?v=12212400';
await loadModels();

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const TEST = Q.has('test');
let seed = +Q.get('seed') || ((Math.random() * 1e9) | 0);
const mul = a => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rnd = mul(seed), rr = (a, b) => a + rnd() * (b - a), pickR = arr => arr[(rnd() * arr.length) | 0];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;

// ───────── 상수
const CS = 3, WH = 3.1, PR = 0.36;               // 칸 크기, 벽 높이, 플레이어 반지름
const WALK = 3.3, RUN = 5.6, DRAIN = 4.2, REC = 4.6, REARM = 0.35;   // 달리기 4.2초(체력), 다 쓰면 35% 찰 때까지 못 뜀
// 난이도: 대표님 속도·눈·캐비닛 확인 확률·아이템·목숨·시간·엘베 옆 캐비닛 수·대표님 수 (어려움부터 대표님 두 명)
export const DIFFS = {
  easy:   { mw: 11, mh: 7, name: '쉬움',       lives: 5, time: 15, bp: 1.9, bc: 3.7, bs: 2.5, vis: 0.8,  insp: 0.5,  items: ['fb', 'fl', 'dc', 'fb', 'fl', 'dc', 'fb', 'fl', 'dc'], fb0: 2, hall: 4, bosses: 1, rboss: 1.24, dark: [55, 75] },
  normal: { mw: 12, mh: 8, name: '보통',       lives: 3, time: 12, bp: 2.15, bc: 4.2, bs: 2.8, vis: 0.95, insp: 0.8, items: ['fb', 'fl', 'dc', 'fb', 'fl', 'dc'], fb0: 1, hall: 3, bosses: 1, rboss: 1.32, dark: [40, 60] },
  hard:   { mw: 12, mh: 8, name: '어려움',     lives: 3, time: 12, bp: 2.2, bc: 4.35, bs: 2.9, vis: 1.0,  insp: 1.0,  items: ['fb', 'fl', 'dc', 'fb', 'dc'], fb0: 1, hall: 3, bosses: 2, boss2Fin: false, rboss: 1.36, dark: [35, 55] },
  vhard:  { mw: 12, mh: 8, name: '매우 어려움', lives: 2, time: 11, bp: 2.3, bc: 4.5, bs: 3.0, vis: 1.1,  insp: 1.15, items: ['fb', 'fl', 'dc', 'dc'], fb0: 1, hall: 3, bosses: 2, boss2Fin: true, rboss: 1.37, dark: [30, 50] },
};
const DKEY = DIFFS[Q.get('d')] ? Q.get('d') : (localStorage.getItem('ygDiff') in DIFFS ? localStorage.getItem('ygDiff') : 'normal'), DF = DIFFS[DKEY];
const MW = DF.mw, MH = DF.mh, W = MW * 2 + 1, H = MH * 2 + 1;   // 난이도별 맵 크기(칸 3m)
const B_PATROL = DF.bp, B_CHASE = DF.bc, B_SEARCH = DF.bs;
const TIME_LIMIT = DF.time * 60;
// 설정(브라우저에 저장)
const SET = Object.assign({ bgm: 0.7, sfx: 0.9, sens: 1, bright: 1, fov: 72, shake: true, look: 'mouse' }, JSON.parse(localStorage.getItem('ygSet') || '{}'));
const LINES = ['어디가노!', '퇴근은 무슨!', '일 다 했나?', '보고서 어딨노!', '야근이다!', '내일 아침까지!'];

// ───────── 렌더러·장면
const renderer = new THREE.WebGLRenderer({ antialias: true });
const MOBILE = Q.has('mobile') || (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches); if (MOBILE) document.body.classList.add('mobile');
// 협동(PC 전용): 로비에서 시작한 판이면 세션(방 코드·자리·이름·시드)을 읽음
const CO_S = Q.get('coop') === '1' ? coopSession() : null;
const CO = CO_S && CO_S.seed != null && +Q.get('seed') === CO_S.seed && !MOBILE ? { ...CO_S, host: !!CO_S.host, me: 'p' + CO_S.slot, n: Math.max(1, (CO_S.players || []).length), ps: {}, res: {}, sendT: 0, wT: 0, boardT: 0 } : null;
const CO_SP = CO ? 1 + 0.05 * (CO.n - 1) : 1, CO_VIS = CO ? 1 + 0.08 * (CO.n - 1) : 1, CO_INS = CO ? 1 + 0.12 * (CO.n - 1) : 1;   // 사람 1명 늘 때마다 대표님 속도 +5% · 시야 +8% · 캐비닛 확인 +12%
let MUTE = false;   // 방장이 다른 사람 기준으로 대표님을 계산하는 동안 내 화면 소리·글 끔
const STANDALONE = matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (MOBILE && !STANDALONE) {
  // 안드로이드 등: 첫 터치 때 전체화면(주소창 숨김). 아이폰 사파리는 웹에서 불가 → 안내
  const goFull = () => { const d = document.documentElement; if (!document.fullscreenElement && d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {}); };
  if (!IOS) addEventListener('touchend', goFull, { passive: true });
  const t = document.createElement('div'); t.id = 'homeTip'; t.innerHTML = IOS ? '💡 주소창 없애기: <b>가가 → 툴바 가리기</b> · 앱처럼: <b>공유 → 홈 화면에 추가</b>' : '💡 화면을 한 번 터치하면 전체 화면'; document.body.appendChild(t);
  if (IOS && !localStorage.getItem('ygIosTip')) {
    const g = document.createElement('div'); g.id = 'iosGuide';
    g.innerHTML = `<div><b>📱 꽉 찬 화면으로 하기</b><ol><li>주소창 왼쪽 <b>가가</b> → <b>툴바 가리기</b><br><small>바로 주소창이 사라져요</small></li><li>또는 <b>공유 ⬆️</b> → <b>홈 화면에 추가</b><br><small>아이콘으로 열면 앱처럼 꽉 차요</small></li></ol><button>알겠어요</button></div>`;
    document.body.appendChild(g); g.querySelector('button').onclick = () => { g.remove(); localStorage.setItem('ygIosTip', 1); };
  }
}
const mk = t => (MOBILE ? String(t).replace(/\(Space\)/g, '(화면 톡)').replace(/Space ?/g, '👆 톡 · ') : t);
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1 : 1.5)); renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x09090a); scene.fog = new THREE.FogExp2(0x0b0b0c, 0.07);
const cam = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 300); cam.rotation.order = 'YXZ'; scene.add(cam);
const flash = new THREE.SpotLight(0xf4f6ff, 40, 28, 0.52, 0.55, 1.4); flash.position.set(0.25, -0.2, 0.1); cam.add(flash); cam.add(flash.target); flash.target.position.set(0, -0.1, -1);
const near = new THREE.PointLight(0xb0b8ff, 0.55, 5, 2); cam.add(near);   // 주변 아주 조금
const hemi = new THREE.HemisphereLight(0xe8eaee, 0x202022, 0.2); scene.add(hemi);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); sizeScare(); });

// ───────── 캔버스 텍스처
function ctex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
const speck = (g, w, h, n, cols) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };
const T = {
  // 무채색 사무실: 흰 페인트 벽 + 회색 걸레받이, 회색 카펫 타일, 흰 천장 텍스(회색 격자)
  wall: ctex(256, 256, (g, w, h) => { g.fillStyle = '#d9d9d6'; g.fillRect(0, 0, w, h);
    speck(g, w, h, 2200, ['rgba(0,0,0,.05)', 'rgba(255,255,255,.18)']);
    for (let x = 0; x < w; x += 128) { g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(x, 0, 2, h - 22); }
    for (let i = 0; i < 2; i++) { const sx = Math.random() * w, gr = g.createLinearGradient(0, h * 0.55, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.12)'); g.fillStyle = gr; g.fillRect(sx, h * 0.55, 30 + Math.random() * 40, h * 0.45); }
    g.fillStyle = '#2b2b2d'; g.fillRect(0, h - 20, w, 20); g.fillStyle = '#4a4a4d'; g.fillRect(0, h - 22, w, 3); }),
  floor: ctex(256, 256, (g, w, h) => { g.fillStyle = '#5b5c5e'; g.fillRect(0, 0, w, h);
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) { g.fillStyle = (tx + ty) % 2 ? '#56575a' : '#606163'; g.fillRect(tx * 128, ty * 128, 128, 128); }
    speck(g, w, h, 12000, ['#525355', '#67686a', '#4c4d4f', '#707173']); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; for (let k = 0; k <= 256; k += 128) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, h); g.moveTo(0, k); g.lineTo(w, k); g.stroke(); }
    if (Math.random() < 0.7) { g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 26, 18, Math.random() * 3, 0, 7); g.fill(); } }, [1, 1]),
  ceil: ctex(128, 128, (g, w, h) => { g.fillStyle = '#e6e6e3'; g.fillRect(0, 0, w, h); speck(g, w, h, 1800, ['#d6d6d3', '#f0f0ee', '#c9c9c6']); g.strokeStyle = '#8c8c8c'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
    if (Math.random() < 0.3) { g.fillStyle = 'rgba(80,80,80,.2)'; g.beginPath(); g.ellipse(40 + Math.random() * 50, 40 + Math.random() * 50, 16, 11, 0, 0, 7); g.fill(); } }),
  wood: ctex(128, 128, (g, w, h) => { g.fillStyle = '#6b4a2e'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(${40 + Math.random() * 30},${25 + Math.random() * 20},10,.35)`; g.fillRect(0, y, w, 1); } }),
  metal: ctex(128, 256, (g, w, h) => { g.fillStyle = '#5d6b66'; g.fillRect(0, 0, w, h); speck(g, w, h, 800, ['#56635e', '#66746f']);
    g.fillStyle = '#2a302e'; for (let y = 30; y < 90; y += 8) g.fillRect(30, y, w - 60, 3); g.fillRect(w - 22, 120, 8, 40); g.strokeStyle = '#3a4340'; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8); }),
  elev: ctex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#8d949c'); gr.addColorStop(0.5, '#d4d9de'); gr.addColorStop(1, '#8d949c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#333'; g.fillRect(w / 2 - 2, 0, 4, h); g.fillStyle = '#111'; g.fillRect(w / 2 - 40, 10, 80, 26); g.fillStyle = '#ff4040'; g.font = '900 20px monospace'; g.textAlign = 'center'; g.fillText('B1 ▼', w / 2, 30); }),
};

// ───────── 소리 (WebAudio로 즉석 합성)
let AC = null, master = null, bgmG = null;
function ac() { if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.9 * SET.sfx; master.connect(AC.destination); bgmG = AC.createGain(); bgmG.gain.value = SET.bgm; bgmG.connect(AC.destination); startDrone(); } return AC; }
// ───────── 시작화면 BGM: 빗소리 + 낡은 오르골(단조) + 낮은 패드 + 먼 천둥. 브라우저 규칙상 첫 클릭·키 입력 때 시작, 게임 시작하면 서서히 꺼짐
const MB = { on: false }; window.__mb = MB;
function menuBgm(on) {
  const a = ac();
  if (on) {
    if (MB.on) return; MB.on = true;
    const g = a.createGain(); g.gain.setValueAtTime(0, a.currentTime); g.gain.linearRampToValueAtTime(1, a.currentTime + 2.5); g.connect(bgmG); MB.g = g;
    // 빗소리
    const len = a.sampleRate * 2, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const rn = a.createBufferSource(); rn.buffer = buf; rn.loop = true; const hp = a.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2400; hp.Q.value = 0.4; const rg = a.createGain(); rg.gain.value = 0.09; rn.connect(hp).connect(rg).connect(g); rn.start(); MB.rn = rn;
    // 패드
    MB.pad = [55, 82.4, 65.4].map((f, i) => { const o = a.createOscillator(), og = a.createGain(), lp = a.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = i * 7 - 7; lp.type = 'lowpass'; lp.frequency.value = 320; og.gain.value = 0.035; o.connect(lp).connect(og).connect(g); o.start(); return o; });
    // 오르골 메아리
    const dl = a.createDelay(1); dl.delayTime.value = 0.42; const fb = a.createGain(); fb.gain.value = 0.38; const dlp = a.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2200; dl.connect(dlp).connect(fb).connect(dl); dlp.connect(g); MB.dl = dl;
    const mel = [69, 72, 76, 75, 72, 69, 68, 71, 0, 69, 72, 76, 77, 76, 72, 74, 71, 0, 64, 69, 72, 71, 68, 64, 65, 64, 0, 0];
    let step = 0;
    const tick = () => { if (!MB.on) return; const n = mel[step % mel.length], t0 = a.currentTime + 0.02;
      if (n) { const f = 440 * Math.pow(2, (n - 69) / 12) * (1 + Math.sin(step * 1.7) * 0.004);   // 살짝 음 나간 오르골
        for (const [m, v] of [[1, 0.035], [3.01, 0.007], [5.98, 0.0035]]) { const o = a.createOscillator(), og = a.createGain(); o.type = 'sine'; o.frequency.value = f * m; og.gain.setValueAtTime(0, t0); og.gain.linearRampToValueAtTime(v, t0 + 0.005); og.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.8); o.connect(og); og.connect(g); og.connect(dl); o.start(t0); o.stop(t0 + 1.9); } }
      step++; MB.t1 = setTimeout(tick, step % 9 === 0 ? 1400 : 620); };
    MB.t1 = setTimeout(tick, 1200);
    // 먼 천둥
    const thunder = () => { if (!MB.on) return; const t0 = a.currentTime, s = a.createBufferSource(); s.buffer = buf; const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140; const tg = a.createGain(); tg.gain.setValueAtTime(0, t0); tg.gain.linearRampToValueAtTime(0.5, t0 + 0.4); tg.gain.exponentialRampToValueAtTime(0.001, t0 + 3.8); s.connect(lp).connect(tg).connect(g); s.start(t0); s.stop(t0 + 4); MB.t2 = setTimeout(thunder, 14000 + Math.random() * 12000); };
    MB.t2 = setTimeout(thunder, 5000);
  } else {
    if (!MB.on) return; MB.on = false; clearTimeout(MB.t1); clearTimeout(MB.t2); const t = a.currentTime, g = MB.g;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 1.5);
    const rn = MB.rn, pad = MB.pad; setTimeout(() => { try { rn.stop(); pad.forEach(o => o.stop()); g.disconnect(); } catch {} }, 1700);
  }
}
// ───────── 게임 중 BGM: 낮은 단조 패드 + 가끔 먼 피아노 한 음(잔향) — 조용히 깔림, 추격 땐 줄어듦
const GB = { on: false };
function gameBgm(on) {
  const a = ac();
  if (on) { if (GB.on) return; GB.on = true;
    const g = a.createGain(); g.gain.setValueAtTime(0, a.currentTime); g.gain.linearRampToValueAtTime(1, a.currentTime + 3); g.connect(bgmG); GB.g = g; GB.duck = a.createGain(); GB.duck.connect(g);
    GB.pad = [[55, 0.05], [65.4, 0.03], [82.4, 0.025], [110, 0.012]].map(([f, v], i) => { const o = a.createOscillator(), og = a.createGain(), lp = a.createBiquadFilter(); o.type = i % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.detune.value = (i - 1.5) * 6; lp.type = 'lowpass'; lp.frequency.value = 260; og.gain.value = v; o.connect(lp).connect(og).connect(GB.duck); o.start(); return o; });
    const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.35; lfo.connect(lg).connect(GB.duck.gain); lfo.start(); GB.lfo = lfo;
    const dl = a.createDelay(1.5); dl.delayTime.value = 0.9; const fb = a.createGain(); fb.gain.value = 0.45; const dlp = a.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 1500; dl.connect(dlp).connect(fb).connect(dl); dlp.connect(GB.duck);
    const notes = [57, 60, 64, 63, 57, 56, 59, 52, 53, 57, 60, 62];
    const tick = () => { if (!GB.on) return; if (!G.paused) { const n = notes[(Math.random() * notes.length) | 0], f = 440 * Math.pow(2, (n - 69) / 12), t0 = a.currentTime + 0.02;
        for (const [m, v] of [[1, 0.03], [2.01, 0.008], [3.98, 0.003]]) { const o = a.createOscillator(), og = a.createGain(); o.type = 'sine'; o.frequency.value = f * m; og.gain.setValueAtTime(0, t0); og.gain.linearRampToValueAtTime(v, t0 + 0.01); og.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.5); o.connect(og); og.connect(GB.duck); og.connect(dl); o.start(t0); o.stop(t0 + 3.6); } }
      GB.t1 = setTimeout(tick, 2600 + Math.random() * 4200); };
    GB.t1 = setTimeout(tick, 1500);
  } else { if (!GB.on) return; GB.on = false; clearTimeout(GB.t1); const t = a.currentTime, g = GB.g; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 1.2);
    const pad = GB.pad, lfo = GB.lfo; setTimeout(() => { try { pad.forEach(o => o.stop()); lfo.stop(); g.disconnect(); } catch {} }, 1400); }
}
function gameBgmDuck(chase) { if (GB.on && GB.g) GB.g.gain.setTargetAtTime(chase ? 0.35 : 1, AC.currentTime, 0.6); }
// 시작 BGM: 브라우저는 클릭 전 소리를 막음 → 열자마자 «화면을 클릭하세요» 첫 화면, 누르는 순간 음악 시작(이미 허용된 브라우저면 바로 재생)
const menuBgmKick = () => { if (G.phase === 'menu' && !TEST) menuBgm(true); const t = $('tapStart'); if (t) { t.classList.add('off'); setTimeout(() => t.remove(), 600); } };
addEventListener('pointerdown', menuBgmKick, true); addEventListener('keydown', menuBgmKick, true);
if (!TEST) { try { const a = ac(); if (a.state === 'running') menuBgmKick(); else { a.resume().then(() => { if (a.state === 'running') menuBgmKick(); }).catch(() => {}); } } catch {} }
if (TEST) { const t = $('tapStart'); if (t) t.remove(); }
function out(pan = 0) { const a = ac(); const p = a.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(master); return p; }
function tone(f, d, type = 'sine', v = 0.05, f2 = null, pan = 0, delay = 0) {
  if (MUTE) return;
  const a = ac(), t0 = a.currentTime + delay, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(g).connect(out(pan)); o.start(t0); o.stop(t0 + d + 0.02);
}
function noise(d, v = 0.1, lp = 1200, pan = 0, hp = 0) {
  if (MUTE) return;
  const a = ac(), n = (a.sampleRate * d) | 0, b = a.createBuffer(1, n, a.sampleRate), c = b.getChannelData(0);
  for (let i = 0; i < n; i++) c[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = a.createBufferSource(); s.buffer = b; const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; const g = a.createGain(); g.gain.value = v;
  let node = s.connect(f); if (hp) { const h = a.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp; node = node.connect(h); } node.connect(g).connect(out(pan)); s.start();
}
// 대표님 접근 테마: 가까워질수록 불협화음 현 소리가 커지고 높아짐, 추격이면 빠른 박동(둥둥) 추가 — 배경음 볼륨을 따름
const BT = { on: false }; window.__bt = BT;
function startBossTheme() {
  const a = AC; if (BT.on) return; BT.on = true;
  BT.g = a.createGain(); BT.g.gain.value = 0; BT.f = a.createBiquadFilter(); BT.f.type = 'lowpass'; BT.f.frequency.value = 400; BT.f.Q.value = 4;
  BT.os = [55, 58.3, 82.4, 116.5].map((fr, i) => { const o = a.createOscillator(); o.type = i % 2 ? 'sawtooth' : 'triangle'; o.frequency.value = fr; o.connect(BT.f); o.start(); return o; });
  const trem = a.createOscillator(), tg = a.createGain(); trem.frequency.value = 5.5; tg.gain.value = 0.35; trem.connect(tg); BT.amp = a.createGain(); BT.amp.gain.value = 0.65; tg.connect(BT.amp.gain); trem.start(); BT.trem = trem;
  BT.f.connect(BT.amp).connect(BT.g).connect(bgmG);
  BT.pulseT = 0;
}

const rr2 = (a, b) => a + Math.random() * (b - a), pick2 = a => a[(Math.random() * a.length) | 0], NT = n => 55 * Math.pow(2, n / 12);
function btRev() { if (BT.rev) return BT.rev; const a = AC, c = a.createConvolver(), n = (a.sampleRate * 3.5) | 0, b = a.createBuffer(2, n, a.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); } c.buffer = b; const g = a.createGain(); g.gain.value = 0.6; c.connect(g).connect(bgmG); BT.rev = c; return c; }
// 현악 한 음 = 톱니파 3개(살짝 어긋남) + 비브라토 + (떨림) → 필터 → 잔향
function strNote(t, f, dur, v, o = {}) {
  const a = AC, g = a.createGain(), bp = a.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = o.bright || 2600; bp.Q.value = 0.7;
  const att = o.att ?? dur * 0.4, rel = dur * 0.4;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + att); g.gain.setValueAtTime(v, t + Math.max(att, dur - rel)); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  let outN = g; if (o.trem) { const tg = a.createGain(), lf = a.createOscillator(), ld = a.createGain(); lf.frequency.value = o.trem; ld.gain.value = 0.5; tg.gain.value = 0.5; lf.connect(ld).connect(tg.gain); lf.start(t); lf.stop(t + dur + 0.1); g.connect(tg); outN = tg; }
  outN.connect(o.dry ? bgmG : btRev()); if (!o.dry) { const dg = a.createGain(); dg.gain.value = 0.45; outN.connect(dg).connect(bgmG); }
  [-7, 0, 6].forEach(c => { const os = a.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + dur); os.detune.value = c + rr2(-3, 3);
    const vb = a.createOscillator(), vd = a.createGain(); vb.frequency.value = rr2(4.5, 6); vd.gain.value = o.vib ?? 9; vb.connect(vd).connect(os.detune); vb.start(t); vb.stop(t + dur + 0.1); os.connect(bp); os.start(t); os.stop(t + dur + 0.1); });
  bp.connect(g);
}
function clusterSwell(t, chase, k) {
  const loud = 0.6 + 0.6 * k;
  if (!chase) { const base = pick2([NT(39), NT(40), NT(42)]); for (let i = 0; i < 4; i++) strNote(t + i * rr2(0.1, 0.6), base * Math.pow(2, i / 12), rr2(5, 8), 0.03 * loud, { to: base * Math.pow(2, (i + rr2(-0.4, 0.4)) / 12), bright: 1800 });
    if (Math.random() < 0.5) strNote(t + rr2(1, 3), NT(12), rr2(4, 6), 0.06 * loud, { to: NT(11), bright: 500, vib: 4, dry: 1 }); BT.n = t + lerp(8, 3.5, k) * rr2(0.75, 1.1); }
  else { const base = pick2([NT(51), NT(52), NT(54)]); for (let i = 0; i < 5; i++) strNote(t + i * rr2(0.02, 0.15), base * Math.pow(2, i / 12), rr2(2.2, 3.5), 0.036 * loud, { trem: rr2(9, 14), to: base * Math.pow(2, (i + rr2(0.3, 1.2)) / 12), att: 0.25 });
    strNote(t, NT(13), 3, 0.07 * loud, { bright: 600, trem: 8, dry: 1 }); BT.n = t + rr2(1.6, 3); }
}
function bossThemeTick(dt, d, chase) {
  if (!AC) return; if (!BT.on) { try { startBossTheme(); } catch { return; } }   // 핫픽스 12/21: 테마를 켜는 호출이 빠져 있어 대표님이 와도 음악이 안 났음
  gameBgmDuck(chase || d < 8);
  const k = d < 18 ? Math.pow(1 - d / 18, 1.6) : 0, now = AC.currentTime;   // 0(멀리) → 1(바로 옆)
  const vol = (chase ? 0.02 + 0.04 * k : 0.04 * k);   // 깔리는 웅웅은 작게(주인공은 클러스터)
  BT.g.gain.setTargetAtTime(vol, now, 0.25);
  BT.f.frequency.setTargetAtTime(300 + 2200 * k + (chase ? 600 : 0), now, 0.3);
  BT.os.forEach((o, i) => o.detune.setTargetAtTime(k * 60 * (i % 2 ? 1 : -1), now, 0.4));
  BT.trem.frequency.setTargetAtTime(4 + 8 * k + (chase ? 4 : 0), now, 0.3);
  // ⑤-A 불협 클러스터(사용자 선택 12/21): 박자 없이 반음 4~5음이 숨 쉬듯 부풀었다 꺼짐. 가까울수록 자주·크게, 들키면 높고 촘촘 + 떨림
  if (chase && !BT.wasChase) BT.n = 0; BT.wasChase = chase;
  if ((chase || k > 0.08) && now >= (BT.n || 0)) clusterSwell(now + 0.05, chase, k);
}
function startDrone() { const a = AC, o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 60; o2.type = 'sine'; o2.frequency.value = 120;   /* 형광등 웅— */ f.type = 'lowpass'; f.frequency.value = 180; g.gain.value = 0.035; o.connect(f); o2.connect(f); f.connect(g).connect(bgmG); o.start(); o2.start(); startBossTheme(); }
const S = {
  step: (v, pan) => { noise(0.12, v, 500, pan); tone(60, 0.12, 'sine', v * 0.6, 40, pan); },
  myStep: run => noise(0.07, run ? 0.05 : 0.025, 900),
  drawer: () => { noise(0.35, 0.12, 2500, 0, 300); tone(180, 0.2, 'triangle', 0.03, 120); },
  creak: (pan = 0) => { tone(320, 0.7, 'sawtooth', 0.025, 180, pan); noise(0.6, 0.03, 900, pan); },
  key: () => { tone(1320, 0.12, 'triangle', 0.06); tone(1760, 0.18, 'triangle', 0.05, null, 0, 0.1); },
  item: () => { tone(660, 0.1, 'square', 0.04); tone(990, 0.14, 'square', 0.04, null, 0, 0.08); },
  heart: v => { tone(55, 0.12, 'sine', v); tone(48, 0.14, 'sine', v * 0.8, null, 0, 0.16); },
  scream: () => { tone(900, 1.1, 'sawtooth', 0.12, 300); tone(1300, 0.9, 'square', 0.06, 500); noise(1.2, 0.35, 3500); },
  boom: () => { noise(0.8, 0.4, 600); tone(70, 0.6, 'sine', 0.25, 30); },
  flashbang: () => { noise(1.4, 0.35, 6000, 0, 1500); tone(3200, 1.5, 'sine', 0.05, 3000); },
  ring: pan => { for (let i = 0; i < 3; i++) { tone(1400, 0.08, 'square', 0.04, null, pan, i * 0.16); tone(1750, 0.08, 'square', 0.04, null, pan, i * 0.16 + 0.08); } },
  beep: () => tone(880, 0.07, 'square', 0.04),
  wrong: () => { tone(220, 0.35, 'sawtooth', 0.07); tone(160, 0.45, 'sawtooth', 0.07, null, 0, 0.2); },
  ding: () => { tone(988, 0.5, 'sine', 0.08); tone(784, 0.8, 'sine', 0.08, null, 0, 0.35); },
  thud: (v = 0.2, pan = 0) => { tone(65, 0.3, 'sine', v, 35, pan); noise(0.2, v * 0.6, 400, pan); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.07, null, 0, i * 0.12)),
};

// ───────── 맵 만들기
function genMap() {
  const g = Array.from({ length: H }, () => Array(W).fill(1));
  const st = [[1, 1]]; g[1][1] = 0;
  while (st.length) {
    const [cx, cy] = st[st.length - 1];
    const nb = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dx, dy]) => { const x = cx + dx, y = cy + dy; return x > 0 && y > 0 && x < W - 1 && y < H - 1 && g[y][x]; });
    if (!nb.length) { st.pop(); continue; }
    const [dx, dy] = pickR(nb); g[cy + dy / 2][cx + dx / 2] = 0; g[cy + dy][cx + dx] = 0; st.push([cx + dx, cy + dy]);
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] && ((x % 2 === 0) !== (y % 2 === 0)) && rnd() < 0.13) g[y][x] = 0;   // 순환 길
  const rooms = [[1, 1, 5, 3]];
  for (let k = 0; k < 4; k++) { const rw = 3 + ((rnd() * 3) | 0), rh = 3 + ((rnd() * 2) | 0); rooms.push([1 + ((rnd() * (W - rw - 2)) | 0), 1 + ((rnd() * (H - rh - 2)) | 0), rw, rh]); }
  for (const [rx, ry, rw, rh] of rooms) for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) g[y][x] = 0;
  return g;
}
function bfs(g, sx, sy, block) {
  const d = Array.from({ length: H }, () => Array(W).fill(-1)), q = [[sx, sy]]; d[sy][sx] = 0;
  for (let i = 0; i < q.length; i++) { const [x, y] = q[i]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (g[ny] && g[ny][nx] === 0 && d[ny][nx] < 0 && !(block && block(nx, ny))) { d[ny][nx] = d[y][x] + 1; q.push([nx, ny]); } } }
  return d;
}

// ───────── 게임 상태
const G = {
  phase: 'menu', t: 0, map: null, safe: new Set(), props: [], exit: null, world: null,
  p: { x: 0, z: 0, yaw: 0, pitch: 0, stm: 1, ex: false, lives: DF.lives, keys: 0, slots: 0, codeFound: false, it: { fb: DF.fb0, fl: 0, dc: 0 }, hide: -1, flash: true, bob: 0, stepT: 0 },
  boss: null, b: null, code: '', keysDown: {}, lit: 0, dark: 0, darkNext: 0, decoy: null, timeLeft: TIME_LIMIT, msgT: 0, scareT: 0, pad: null,
};
window.__g = G;
const cell = v => Math.floor(v / CS), cc = i => i * CS + CS / 2;
const isWall = (x, z) => { if (x < 0) return !(x > SM.ox + PR && Math.abs(z - SM.oz) < SW / 2); const cx = cell(x), cz = cell(z); return !G.map[cz] || G.map[cz][cx] !== 0; };
// ───────── 걸어서 오르내리는 계단(1층 방 ↔ 지하). 같은 모양 두 벌: 1층 쪽(위=0 → 아래=-3), 지하 쪽(위=+3 → 아래=0). 계단 중간에서 자연스럽게 바꿔 탐
const SW = 2.0, SLT = 1.2, SLR = 5.4, SLB = 1.8, SH = 3.0, SL = SLT + SLR + SLB, SMID = SLT + SLR / 2;
const SI = { ox: -100 + 10 / 2, oz: 0, base: 0 };          // 1층 쪽(방 오른쪽 벽에서 +x로 내려감)
const SM = { ox: -SL, oz: 1 * 3 + 3 / 2, base: SH };        // 지하 쪽(맵 왼쪽 바깥, 아래 끝이 x=0 → 첫 칸)
const stairH = u => u < SLT ? 0 : u < SLT + SLR ? -((u - SLT) / SLR) * SH : -SH;
const inShaft = (fr, x, z, m = 0) => x >= fr.ox - m && x <= fr.ox + SL + m && Math.abs(z - fr.oz) < SW / 2 + m;
function buildStair(parent, fr, endAt) {   // endAt: 'bottom'(1층 쪽 아래 끝은 어둠 문) | 'top'(지하 쪽 위 끝은 불 켜진 문)
  const g = new THREE.Group(); g.position.set(fr.ox, fr.base, fr.oz); parent.add(g);
  const wallM = new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.9 }), stepM = new THREE.MeshStandardMaterial({ color: 0x8e8f91, roughness: 0.8 }), noseM = new THREE.MeshStandardMaterial({ color: 0xe8c23a, roughness: 0.6 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(SLT, 0.1, SW), stepM); top.position.set(SLT / 2, -0.05, 0); g.add(top);
  const n = 18, run = SLR / n, rise = SH / n;
  for (let i = 0; i < n; i++) { const y = -(i + 1) * rise, st = new THREE.Mesh(new THREE.BoxGeometry(run, 0.1 + (i + 1) * rise, SW), stepM); st.position.set(SLT + (i + 0.5) * run, y + 0.05 - (0.1 + (i + 1) * rise) / 2 + 0.05, 0); g.add(st);
    const ns = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, SW - 0.1), noseM); ns.position.set(SLT + i * run + 0.03, y + 0.06, 0); g.add(ns); }
  const bot = new THREE.Mesh(new THREE.BoxGeometry(SLB, 0.1, SW), stepM); bot.position.set(SLT + SLR + SLB / 2, -SH - 0.05, 0); g.add(bot);
  for (const sd of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(SL, WH + SH, 0.2), wallM); w.position.set(SL / 2, (WH - SH) / 2, sd * (SW / 2 + 0.1)); g.add(w);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(SLR, SH), 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0x2b2b2d, metalness: 0.6, roughness: 0.4 })); rail.position.set(SLT + SLR / 2, -SH / 2 + 0.9, sd * (SW / 2 - 0.04)); rail.rotation.z = -Math.atan2(SH, SLR); g.add(rail); }
  const ce = new THREE.Mesh(new THREE.BoxGeometry(SL, 0.1, SW + 0.4), new THREE.MeshStandardMaterial({ color: 0xd8d8d6, roughness: 1 })); ce.position.set(SL / 2, WH + 0.05, 0); g.add(ce);
  const lt = new THREE.PointLight(0xe8f0ff, 3, 6, 1.6); lt.position.set(SLT + SLR / 2, WH - 0.6 - SH / 2, 0); g.add(lt);
  const em = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.2), new THREE.MeshBasicMaterial({ color: 0xe8f0ff })); em.rotation.x = Math.PI / 2; em.position.set(SLT + SLR / 2, WH - 0.01, 0); g.add(em);
  // 끝: 1층 쪽 아래 = 어두운 지하 문틀, 지하 쪽 위 = 불 켜진 1층 문틀(실제로는 그 전에 서로 바뀜)
  const endX = endAt === 'bottom' ? SL : 0, endY = endAt === 'bottom' ? -SH : 0;
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(SW, WH), new THREE.MeshBasicMaterial({ color: endAt === 'bottom' ? 0x050506 : 0xe9e6dc })); cap.position.set(endX + (endAt === 'bottom' ? 0.01 : -0.01), endY + WH / 2, 0); cap.rotation.y = endAt === 'bottom' ? -Math.PI / 2 : Math.PI / 2; g.add(cap);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.32), new THREE.MeshBasicMaterial({ map: ctex(220, 64, (c) => { c.fillStyle = '#12a150'; c.fillRect(0, 0, 220, 64); c.fillStyle = '#fff'; c.font = '900 28px "Malgun Gothic"'; c.textAlign = 'center'; c.fillText(endAt === 'bottom' ? '계단 ▼ 지하 1층' : '계단 ▲ 1층 (SAFE)', 110, 42); }) }));
  if (endAt === 'bottom') { sign.position.set(0.02, 2.6, 0); sign.rotation.y = Math.PI / 2; } else { sign.position.set(SL - 0.02, -SH + 2.6, 0); sign.rotation.y = -Math.PI / 2; }
  g.add(sign);
  return g;
}
const inSafe = (x, z) => G.safe.has(cell(z) * W + cell(x));

function build() {
  G.map = genMap(); const g = G.map;
  g[1][0] = 0; for (let y = 1; y <= 3; y++) for (let x = 0; x <= 5; x++) G.safe.add(y * W + x);
  const d0 = bfs(g, 2, 2);
  // 탈출구 = 길로 제일 먼 바닥 중 벽에 붙은 곳
  let ex = null, md0 = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === 0) md0 = Math.max(md0, d0[y][x]);
  { const cand = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === 0 && d0[y][x] >= md0 * 0.6 && !G.safe.has(y * W + x)) {
      const wd = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => g[y + dy][x + dx] === 1); if (wd.length) { const w0 = pickR(wd); cand.push({ x, y, dx: w0[0], dy: w0[1] }); } }
    ex = pickR(cand); }   // 엘리베이터 = 시작에서 먼 곳 중 랜덤
  G.exit = ex;
  // 세이프존 2곳 더(시작 포함 총 3곳): 시작·엘리베이터에서 멀고 서로 떨어진 2×2(안 되면 1×2) 빈 칸. 막아도 길이 끊기지 않는 곳만
  G.safeZones = [[3, 2]];
  { const dEx0 = bfs(g, ex.x, ex.y), nFloor = blk => { const s0 = bfs(g, ex.x, ex.y, blk); let n = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (s0[y][x] >= 0) n++; return n; };
    let base = nFloor((a, b) => G.safe.has(b * W + a));
    const shapes = [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0]], [[0, 0], [0, 1]]];
    for (let z = 0; z < 2; z++) { let best = null, bs = -1e9;
      for (const sh of shapes) { if (best && best.cells.length === 4) break;
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
          const cells = sh.map(([dx, dy]) => [x + dx, y + dy]); if (cells.some(([a, b]) => !g[b] || g[b][a] !== 0 || G.safe.has(b * W + a) || (a === ex.x && b === ex.y) || d0[b][a] < 6 || dEx0[b][a] < 5)) continue;
          const cx = cells.reduce((s1, c) => s1 + c[0], 0) / cells.length, cy = cells.reduce((s1, c) => s1 + c[1], 0) / cells.length;
          const md = Math.min(...G.safeZones.map(([a, b]) => Math.hypot(a - cx, b - cy)), Math.hypot(ex.x - cx, ex.y - cy) * 1.4); if (md < 5) continue;
          const sc0 = md + rnd() * 3; if (sc0 <= bs) continue;
          const set = new Set(cells.map(([a, b]) => b * W + a)), blk = (a, b) => G.safe.has(b * W + a) || set.has(b * W + a);
          if (nFloor(blk) < base - set.size) continue;   // 길이 끊기면(대표님이 못 지나감) 안 됨
          best = { cells, cx, cy }; bs = sc0; } }
      if (!best) break; for (const [a, b] of best.cells) G.safe.add(b * W + a); base -= best.cells.length; G.safeZones.push([best.cx, best.cy]); } }
  const W3 = new THREE.Group(); scene.add(W3); G.world = W3;
  // 바닥·천장
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W * CS, H * CS), new THREE.MeshStandardMaterial({ map: T.floor, roughness: 0.95 }));
  T.floor.repeat.set(W, H); fl.rotation.x = -Math.PI / 2; fl.position.set(W * CS / 2, 0, H * CS / 2); W3.add(fl);
  T.ceil.wrapS = T.ceil.wrapT = THREE.RepeatWrapping; T.ceil.repeat.set(W * 1.5, H * 1.5);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(W * CS, H * CS), new THREE.MeshStandardMaterial({ map: T.ceil, roughness: 1 })); ce.rotation.x = Math.PI / 2; ce.position.set(W * CS / 2, WH, H * CS / 2); W3.add(ce);
  // 벽 (인스턴스)
  let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x]) n++;
  const wm = new THREE.InstancedMesh(new THREE.BoxGeometry(CS, WH, CS), new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.9 }), n);
  const m4 = new THREE.Matrix4(); let i = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x]) { m4.makeTranslation(cc(x), WH / 2, cc(y)); wm.setMatrixAt(i++, m4); }
  W3.add(wm);
  // 형광등 (빛 안 내는 판 — 정전 때 꺼짐)
  G.panels = new THREE.MeshBasicMaterial({ color: 0xf4f6f8 }); G.flick = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === 0 && rnd() < 0.45) {
    const bad = rnd() < 0.25, mat = bad ? new THREE.MeshBasicMaterial({ color: 0xf4f6f8 }) : G.panels;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.5), mat); p.rotation.x = Math.PI / 2; p.position.set(cc(x), WH - 0.01, cc(y)); W3.add(p);
    if (bad) G.flick.push({ mat, ph: rnd() * 10, sp: rr(4, 13), x: cc(x), z: cc(y) });
  }
  // 잡동사니: 굴러다니는 의자·상자·서류 (분위기용, 부딪히지 않음)
  const junkM = [new THREE.MeshStandardMaterial({ color: 0x9a9a98, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.6 })], paperM = new THREE.MeshStandardMaterial({ color: 0xf0f0ee, roughness: 1, side: THREE.DoubleSide });
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { if (g[y][x] || G.safe.has(y * W + x) || rnd() > 0.22) continue;
    const ox = cc(x) + rr(-0.9, 0.9), oz = cc(y) + rr(-0.9, 0.9), k = rnd();
    if (k < 0.35) { for (let i = 0; i < 4; i++) { const pp = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.3), paperM); pp.rotation.set(-Math.PI / 2, 0, rnd() * 6); pp.position.set(ox + rr(-0.4, 0.4), 0.01 + i * 0.002, oz + rr(-0.4, 0.4)); W3.add(pp); } }
    else if (k < 0.8 && MODELS.chair) { const o = part(k < 0.6 ? 'box' : 'chair'); o.position.set(ox, 0, oz); o.rotation.y = rnd() * 6; if (k >= 0.6 && rnd() < 0.35) { o.rotation.z = Math.PI / 2; o.position.y = 0.3; } W3.add(o); }
    else if (k < 0.6) { const bx = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.4), junkM[0]); bx.position.set(ox, 0.175, oz); bx.rotation.y = rnd() * 3; W3.add(bx); }
    else if (k < 0.8) { const ch = new THREE.Group(); ch.position.set(ox, 0, oz); ch.rotation.y = rnd() * 6; W3.add(ch); const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.5), junkM[1]); seat.position.y = 0.48; ch.add(seat); const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.07), junkM[1]); back.position.set(0, 0.8, -0.22); ch.add(back); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.44), junkM[1]); pole.position.y = 0.22; ch.add(pole); if (rnd() < 0.4) { ch.rotation.z = Math.PI / 2; ch.position.y = 0.25; } }
  }
  // 넓은 곳 방해물: 빈 칸 4개가 만나는 모서리마다 기둥 또는 마주 보는 책상 섬(대표님은 칸 가운데로만 다녀 안 부딪힘)
  G.obst = [];
  { const pilM = new THREE.MeshStandardMaterial({ color: 0xcfcfcc, roughness: 0.85 }), baseM = new THREE.MeshStandardMaterial({ color: 0x2b2b2d, roughness: 0.6 });
    const free = (x, y) => x > 0 && y > 0 && x < W - 1 && y < H - 1 && g[y][x] === 0 && !G.safe.has(y * W + x);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (!(free(x, y) && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1))) continue;
      if (rnd() < 0.15) continue;
      const X = cc(x) + CS / 2, Z = cc(y) + CS / 2, k = rnd();
      if (k < 0.4) {   // 사각 기둥
        const pl = new THREE.Mesh(new THREE.BoxGeometry(0.8, WH, 0.8), pilM); pl.position.set(X, WH / 2, Z); W3.add(pl);
        const bs = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.84), baseM); bs.position.set(X, 0.06, Z); W3.add(bs);
        G.obst.push([X - 0.4, Z - 0.4, X + 0.4, Z + 0.4]);
      } else if (MODELS.desk) {   // 책상 2개 마주 보기 + 가운데 칸막이 + 의자
        const rot = rnd() < 0.5 ? 0 : Math.PI / 2, ax = Math.cos(rot), az = -Math.sin(rot);   // 책상 긴 방향
        for (const sd of [-1, 1]) {
          const nx = -az * sd, nz = ax * sd;   // 책상 앞쪽(사람 앉는 쪽) 방향
          const dk = part('desk'); dk.position.set(X + nx * 0.47, 0, Z + nz * 0.47); dk.rotation.y = Math.atan2(nx, nz); W3.add(dk);
          const mn = part('monitor'); mn.position.set(X + nx * 0.25, 0.78, Z + nz * 0.25); mn.rotation.y = Math.atan2(nx, nz); W3.add(mn);
          if (rnd() < 0.85) { const ch = part('chair'); ch.position.set(X + nx * 1.25 + ax * rr(-0.4, 0.4), 0, Z + nz * 1.25 + az * rr(-0.4, 0.4)); ch.rotation.y = Math.atan2(nx, nz) + Math.PI + rr(-0.6, 0.6); W3.add(ch); }
        }
        const pt = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3, 0.05), new THREE.MeshStandardMaterial({ color: 0x8d8f92, roughness: 0.9 })); pt.position.set(X, 0.65, Z); pt.rotation.y = rot; W3.add(pt);
        const hx = Math.abs(ax) * 0.92 + Math.abs(az) * 0.92, hz = Math.abs(az) * 0.92 + Math.abs(ax) * 0.92;
        const ex = rot ? 0.95 : 0.92, ez = rot ? 0.92 : 0.95; G.obst.push([X - ex, Z - ez, X + ex, Z + ez]);
      }
    } }
  // 안전구역 표시 (초록 바닥)
  // 세이프존: 바닥 살짝 밝게 + 경계에 흰 선
  const sm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false }), lm = new THREE.MeshBasicMaterial({ color: 0xf4f4f4 });
  for (const k of G.safe) { const x = k % W, y = (k / W) | 0; if (g[y][x]) continue;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(CS, CS), sm); p.rotation.x = -Math.PI / 2; p.position.set(cc(x), 0.015, cc(y)); W3.add(p);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (g[ny][nx] || G.safe.has(ny * W + nx)) continue;
      const ln = new THREE.Mesh(new THREE.PlaneGeometry(dx ? 0.09 : CS, dx ? CS : 0.09), lm); ln.rotation.x = -Math.PI / 2; ln.position.set(cc(x) + dx * (CS / 2 - 0.05), 0.02, cc(y) + dy * (CS / 2 - 0.05)); W3.add(ln); } }
  const safeLight = new THREE.PointLight(0xf6f8ff, 3, 9, 2); safeLight.position.set(cc(3), 2.6, cc(2)); W3.add(safeLight);
  // 엘리베이터
  { const { x, y, dx, dy } = ex, m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 0.12), new THREE.MeshStandardMaterial({ map: T.elev, metalness: 0.6, roughness: 0.35 }));
    const dc = document.createElement('canvas'); dc.width = 128; dc.height = 48; G.dispC = dc; G.dispT = new THREE.CanvasTexture(dc); setDisp('B1');
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.26), new THREE.MeshBasicMaterial({ map: G.dispT })); disp.position.set(0, 1.5, 0.07); m.add(disp);
    m.position.set(cc(x) + dx * (CS / 2 - 0.07), 1.3, cc(y) + dy * (CS / 2 - 0.07)); m.rotation.y = Math.atan2(dx, dy) + Math.PI; W3.add(m);
    const el = new THREE.PointLight(0x60ff90, 5, 7, 2); el.position.set(cc(x), 2.4, cc(y)); W3.add(el); G.exitLight = el; G.exitMesh = m; }
  // 서랍·캐비닛: 벽에 붙은 바닥 칸
  const dEx = bfs(g, ex.x, ex.y);
  const byWall = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (g[y][x] !== 0 || G.safe.has(y * W + x) || (x === ex.x && y === ex.y) || d0[y][x] < 3) continue;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => g[y + dy][x + dx] === 1); if (dirs.length) byWall.push([x, y, pickR(dirs)]);
  }
  byWall.sort(() => rnd() - 0.5);
  const used = [[ex.x, ex.y]], far = (x, y, r) => used.every(([a, b]) => Math.abs(a - x) + Math.abs(b - y) >= r);
  const drawers = [], cabs = [];
  // 엘리베이터 홀: 가장 가까운 벽 칸 3곳 = 숨을 캐비닛, 4~8칸 떨어진 곳 = 비상계단 문
  const nearEx = byWall.filter(([x, y]) => dEx[y][x] > 0 && dEx[y][x] <= 5).sort((a, b) => dEx[a[1]][a[0]] - dEx[b[1]][b[0]]);
  const stairC = byWall.filter(([x, y]) => dEx[y][x] >= 1 && dEx[y][x] <= 2 && far(x, y, 1)).sort((a, b) => dEx[a[1]][a[0]] - dEx[b[1]][b[0]])[0] || byWall.filter(([x, y]) => dEx[y][x] > 0 && far(x, y, 1)).sort((a, b) => dEx[a[1]][a[0]] - dEx[b[1]][b[0]])[0];
  used.push([stairC[0], stairC[1]]); G.stair = { x: stairC[0], y: stairC[1], dir: stairC[2] };   // 비상계단 문 = 엘리베이터 바로 옆(마지막에 대표님이 뛰어 들어감)
  for (const [x, y, dir] of nearEx) { if (cabs.length >= DF.hall) break; if (!far(x, y, 1)) continue; used.push([x, y]); cabs.push({ x, y, dir, hall: true }); }
  { let mdE = 0; for (const [x, y] of byWall) mdE = Math.max(mdE, dEx[y][x]);   // 발전기 = 엘리베이터에서 멀리(랜덤)
    const gc = byWall.filter(([x, y]) => dEx[y][x] >= Math.max(6, mdE * 0.55) && d0[y][x] >= 4 && far(x, y, 2)); const pk = gc.length ? pickR(gc) : byWall.filter(([x, y]) => far(x, y, 2)).sort((a, b) => dEx[b[1]][b[0]] - dEx[a[1]][a[0]])[0];
    used.push([pk[0], pk[1]]); G.genQ = { x: pk[0], y: pk[1], dir: pk[2] }; }
  for (const [x, y, dir] of byWall) { if (drawers.length >= (MW >= 12 ? 15 : MW >= 10 ? 13 : 11)) break; if (!far(x, y, 3)) continue; used.push([x, y]); drawers.push({ x, y, dir }); }
  for (const [x, y, dir] of byWall) { if (cabs.length >= 6 + DF.hall) break; if (!far(x, y, 2)) continue; used.push([x, y]); cabs.push({ x, y, dir }); }
  const byFar = drawers.slice().sort((a, b) => d0[b.y][b.x] - d0[a.y][a.x]).slice(0, 9).sort(() => rnd() - 0.5);
  byFar.slice(0, 4).forEach(q => (q.k = 'key'));
  const rest = drawers.filter(q => !q.k); if (rest.length) pickR(rest).k = 'code';
  drawers.filter(q => !q.k).sort(() => rnd() - 0.5).slice(0, DF.items.length).forEach((q, i) => (q.k = DF.items[i]));
  G.code = String((rnd() * 10000) | 0).padStart(4, '0'); $('noteCode').textContent = G.code;
  const woodM = new THREE.MeshStandardMaterial({ map: T.wood, roughness: 0.8 }), metalM = new THREE.MeshStandardMaterial({ map: T.metal, roughness: 0.5, metalness: 0.4 });
  const handle = new THREE.MeshStandardMaterial({ color: 0xc9c9c9, metalness: 0.9, roughness: 0.3 });
  const place = (q, w, h, dpt) => { const [dx, dy] = q.dir; q.cx = cc(q.x) + dx * (CS / 2 - dpt / 2 - 0.02); q.cz = cc(q.y) + dy * (CS / 2 - dpt / 2 - 0.02); q.face = [-dx, -dy];
    q.aabb = dx ? [q.cx - dpt / 2, q.cz - w / 2, q.cx + dpt / 2, q.cz + w / 2] : [q.cx - w / 2, q.cz - dpt / 2, q.cx + w / 2, q.cz + dpt / 2]; };
  for (const q of drawers) {
    place(q, 1.3, 0.85, 0.65); const grp = new THREE.Group(); grp.position.set(q.cx, 0, q.cz); grp.rotation.y = Math.atan2(q.face[0], q.face[1]); W3.add(grp);
    const dr = new THREE.Group(); dr.position.set(0, 0.55, 0.33); grp.add(dr);
    if (MODELS.drw_body) { grp.add(part('drw_body')); dr.add(part('drw_front')); }
    else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.65), woodM); body.position.y = 0.425; grp.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 0.7), woodM); top.position.y = 0.87; grp.add(top);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.04), new THREE.MeshStandardMaterial({ color: 0x8e9092, roughness: 0.6, metalness: 0.4 })); dr.add(fr);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.04), handle); hd.position.z = 0.04; dr.add(hd);
    }
    if (q.k) { const it = itemMesh(q.k); it.position.set(0, -0.07, -0.2); dr.add(it); q.item = it; }
    q.type = 'drawer'; q.open = false; q.dr = dr; q.grp = grp; G.props.push(q);
  }
  for (const q of cabs) {
    place(q, 1.0, 2.15, 0.75); const grp = new THREE.Group(); grp.position.set(q.cx, 0, q.cz); grp.rotation.y = Math.atan2(q.face[0], q.face[1]); W3.add(grp);
    const hinge = new THREE.Group(); hinge.position.set(-0.5, 1.075, 0.36);
    if (MODELS.cab_body) { grp.add(part('cab_body')); hinge.add(part('cab_door')); }
    else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.15, 0.72), metalM); body.position.set(0, 1.075, -0.02); grp.add(body);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.13, 0.04), metalM); door.position.x = 0.5; hinge.add(door);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.05), handle); hd.position.set(0.88, 0, 0.04); hinge.add(hd);
    }
    grp.add(hinge);
    q.type = 'cab'; q.grp = grp; q.hinge = hinge; q.doorT = 0; q.passAt = -99; G.props.push(q);
  }
  { // ⚡ 비상 발전기: 노란·검정 줄무늬 철제 본체 + 열쇠 구멍 4개(꽂으면 불) + 배기관 + 상태등
    const q = G.genQ; place(q, 1.7, 1.4, 1.0); const grp = new THREE.Group(); grp.position.set(q.cx, 0, q.cz); grp.rotation.y = Math.atan2(q.face[0], q.face[1]); W3.add(grp);
    const bodyM = new THREE.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.55, metalness: 0.6 }), yel = new THREE.MeshStandardMaterial({ color: 0xe6b31e, roughness: 0.6, metalness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 0.9), bodyM); body.position.y = 0.65; grp.add(body);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 1.0), yel); base.position.y = 0.05; grp.add(base);
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.16), new THREE.MeshBasicMaterial({ map: ctex(256, 26, (c) => { for (let i = -2; i < 20; i++) { c.fillStyle = i % 2 ? '#111' : '#f0b81c'; c.beginPath(); c.moveTo(i * 16, 26); c.lineTo(i * 16 + 16, 26); c.lineTo(i * 16 + 30, 0); c.lineTo(i * 16 + 14, 0); c.fill(); } }) })); stripe.position.set(0, 0.2, 0.452); grp.add(stripe);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.5), new THREE.MeshStandardMaterial({ roughness: 0.6, map: ctex(240, 100, (c) => { c.fillStyle = '#1b1e22'; c.fillRect(0, 0, 240, 100); c.fillStyle = '#f0b81c'; c.font = '900 20px "Malgun Gothic"'; c.textAlign = 'center'; c.fillText('⚡ 비상 발전기', 120, 26); c.fillStyle = '#aaa'; c.font = '700 13px "Malgun Gothic"'; c.fillText('KEY ×4 → 가동', 120, 92); }) })); panel.position.set(0, 0.86, 0.452); grp.add(panel);
    q.slotsM = [-0.39, -0.13, 0.13, 0.39].map(x => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), new THREE.MeshBasicMaterial({ color: 0x401010 })); m.position.set(x, 0.8, 0.456); grp.add(m); return m; });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 12), bodyM); pipe.position.set(0.55, 1.5, -0.2); grp.add(pipe);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2a2a })); lamp.position.set(-0.6, 1.27, 0.3); grp.add(lamp);
    const glow = new THREE.PointLight(0xffb020, 1.6, 5, 2); glow.position.set(0, 1.6, 0.8); grp.add(glow);
    q.type = 'gen'; q.grp = grp; q.lamp = lamp; q.glow = glow; G.gen = q; G.props.push(q); }
  G.drawers = drawers; G.cabs = cabs; G.hallCabs = cabs.filter(q => q.hall);
  // 사무실 책상 줄: 벽에 붙은 책상 + 모니터 + 의자 (가끔 칸막이)
  if (MODELS.desk) { const partM = new THREE.MeshStandardMaterial({ color: 0x8d8f92, roughness: 0.9 });
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { if (g[y][x] || G.safe.has(y * W + x) || used.some(([a, b2]) => Math.abs(a - x) + Math.abs(b2 - y) <= 1) || (x === G.stair.x && y === G.stair.y) || rnd() > 0.3) continue;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => g[y + dy][x + dx] === 1); if (!dirs.length) continue;
      const [dx, dy] = pickR(dirs), ry = Math.atan2(-dx, -dy), off = CS / 2 - 0.5, X = cc(x) + dx * off, Z = cc(y) + dy * off;
      const dk = part('desk'); dk.position.set(X, 0, Z); dk.rotation.y = ry; W3.add(dk);
      const mn = part('monitor'); mn.position.set(X + dx * 0.22, 0.78, Z + dy * 0.22); mn.rotation.y = ry; W3.add(mn);
      if (rnd() < 0.8) { const ch = part('chair'); ch.position.set(X - dx * 0.8 + rr(-0.2, 0.2), 0, Z - dy * 0.8); ch.rotation.y = ry + Math.PI + rr(-0.5, 0.5); W3.add(ch); }
      if (rnd() < 0.5) { const pt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.25, 0.95), partM); pt.rotation.y = ry; pt.position.set(X + Math.cos(ry) * 0.95, 0.62, Z - Math.sin(ry) * 0.95); W3.add(pt); }
    } }
  { // 비상계단 문 (초록 비상구 표시) — 마지막에만 열림
    const { x, y, dir: [dx, dy] } = G.stair, grp = new THREE.Group(); grp.position.set(cc(x) + dx * (CS / 2 - 0.07), 0, cc(y) + dy * (CS / 2 - 0.07)); grp.rotation.y = Math.atan2(-dx, -dy); W3.add(grp);
    const dh = new THREE.Group(); dh.position.x = -0.55; grp.add(dh); G.stair.hinge = dh;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x6a4a2e, roughness: 0.6, metalness: 0.3 })); door.position.set(0.55, 1.1, 0); dh.add(door);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.06), handle); bar.position.set(0.55, 1.05, 0.08); dh.add(bar);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.28), new THREE.MeshBasicMaterial({ map: ctex(140, 56, (c2) => { c2.fillStyle = '#ff7a1a'; c2.fillRect(0, 0, 140, 56); c2.fillStyle = '#fff'; c2.font = '900 22px sans-serif'; c2.textAlign = 'center'; c2.fillText('🏃 비상계단', 70, 36); }) }));
    sign.position.set(0, 2.55, 0.06); grp.add(sign);
    const sl = new THREE.PointLight(0xff8a2a, 2.5, 5, 2); sl.position.set(0, 2.4, 0.5); grp.add(sl);
    G.stair.cx = cc(x) + dx * (CS / 2 - 0.3); G.stair.cz = cc(y) + dy * (CS / 2 - 0.3); G.stair.light = sl; }
  buildStair(W3, SM, 'top');
  const safeTex = ctex(512, 192, (c) => { c.clearRect(0, 0, 512, 192); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 10; c.strokeRect(8, 8, 496, 176); c.fillStyle = 'rgba(255,255,255,.92)'; c.font = '900 120px "Arial Black", Arial'; c.textAlign = 'center'; c.fillText('SAFE', 256, 140); });
  const safeM = new THREE.MeshBasicMaterial({ map: safeTex, transparent: true, depthWrite: false, opacity: 1 });
  G.safeMat = safeM;
  for (const [zx, zy] of G.safeZones.slice(1)) { const t = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.98), safeM); t.rotation.x = -Math.PI / 2; t.position.set(zx * CS + CS / 2, 0.016, zy * CS + CS / 2); W3.add(t);
    const sl2 = new THREE.PointLight(0xf6f8ff, 2.4, 8, 2); sl2.position.set(zx * CS + CS / 2, 2.6, zy * CS + CS / 2); W3.add(sl2); }
  { const t = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.35), safeM); t.rotation.x = -Math.PI / 2; t.position.set(cc(3), 0.015, cc(2)); W3.add(t);
    const t2 = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), safeM); t2.rotation.x = -Math.PI / 2; t2.rotation.z = Math.PI / 2; t2.position.set(cc(0) + 0.3, 0.015, cc(1)); W3.add(t2); }
  // 플레이어 시작
  Object.assign(G.p, { x: cc(2), z: cc(2), yaw: Math.PI * 0.75, pitch: 0 });
  // 대표님
  const B = makeBoss(); W3.add(B.group); G.boss = B;
  let bc = [ex.x, ex.y], bdd = -1; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === 0 && !G.safe.has(y * W + x) && d0[y][x] > bdd && Math.hypot(x - ex.x, y - ex.y) > 6) { bdd = d0[y][x]; bc = [x, y]; }
  G.b = { x: cc(bc[0]), z: cc(bc[1]), yaw: 0, mode: 'patrol', path: [], tgt: null, repath: 0, pause: 6, lastSeen: -99, seenX: 0, seenZ: 0, stun: 0, stepT: 0, check: null, speed: 0 };
  G.darkNext = rr(30, 45);
  G.bosses = [{ b: G.b, B }];
  if (DF.bosses > 1) {   // 두 번째 대표님(마른 체형·안경): 첫 대표님과 멀리, 시작 구역과도 멀리
    const B2 = makeBoss('slim'); W3.add(B2.group); let c2 = null, bd2 = -1;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === 0 && !G.safe.has(y * W + x) && d0[y][x] > 8) { const dd = Math.hypot(x - bc[0], y - bc[1]); if (dd > bd2) { bd2 = dd; c2 = [x, y]; } }
    G.bosses.push({ b: { ...G.b, x: cc(c2[0]), z: cc(c2[1]), path: [], pause: 14 }, B: B2 });
  }
}
function tickBosses(dt) {   // 대표님마다 차례로 → 가장 가까운 대표님이 G.b(심장 소리·섬광탄 등 기준)
  const L = G.bosses;
  for (let i = 0; i < L.length; i++) {
    const o = L[i];
    if (i > 0 && (G.fin || G.phase !== 'play') && !(DF.boss2Fin && G.fin && G.fin.stage !== 'stairs')) { o.B.group.visible = false; continue; }
    o.B.group.visible = true; G.b = o.b; G.boss = o.B; bossTick(dt);
    if (G.scareT > 0) return;
  }
  let k = 0; if (!G.fin) { let bd = 1e9; L.forEach((o, i) => { if (!o.B.group.visible) return; const d = Math.hypot(o.b.x - G.p.x, o.b.z - G.p.z); if (d < bd) { bd = d; k = i; } }); }
  G.b = L[k].b; G.boss = L[k].B;
}

// ───────── 서랍 속 아이템 모양
function itemMesh(k) {
  const g = new THREE.Group(), M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, ...o });
  if (k === 'key') {   // 금색 열쇠 + 빨간 꼬리표
    const gold = M(0xd9b13b, { metalness: 0.9, roughness: 0.25 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 10, 24), gold); ring.rotation.x = Math.PI / 2; g.add(ring);
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.022), gold); sh.position.x = 0.09; g.add(sh);
    for (const [x, d] of [[0.12, 0.02], [0.14, 0.012]]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, d), gold); t.position.set(x, 0, 0.018); g.add(t); }
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.04), M(0xc4141c)); tag.position.set(-0.07, 0, 0.02); tag.rotation.y = 0.4; g.add(tag);
    g.scale.setScalar(1.6);
  } else if (k === 'code') {   // 노란 포스트잇 + 숫자
    const n = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.14), new THREE.MeshStandardMaterial({ roughness: 0.9, map: ctex(128, 128, (c) => { c.fillStyle = '#ffe45c'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#222'; c.font = '900 30px "Malgun Gothic"'; c.fillText('비번', 14, 44); c.font = '900 36px monospace'; c.fillText(G.code || '????', 12, 98); }) }));
    n.rotation.x = -Math.PI / 2; n.position.y = 0.005; g.add(n); g.userData.note = n;
  } else if (k === 'fb') {   // 섬광탄: 회색 원통 + 빨간 띠 + 핀
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.13, 18), M(0x6b6f73, { metalness: 0.6 })); b.rotation.z = Math.PI / 2; b.position.y = 0.035; g.add(b);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.02, 18), M(0xd0201c)); band.rotation.z = Math.PI / 2; band.position.set(0.02, 0.035, 0); g.add(band);
    const pin = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 8, 16), M(0xcfcfcf, { metalness: 0.9 })); pin.position.set(-0.08, 0.05, 0); g.add(pin);
  } else if (k === 'fl') {   // 내비: 검은 단말기 + 초록 화면 화살표
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.08), M(0x1a1a1c, { roughness: 0.35 })); b.position.y = 0.01; g.add(b);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.06), new THREE.MeshBasicMaterial({ map: ctex(64, 48, (c) => { c.fillStyle = '#0d3b1e'; c.fillRect(0, 0, 64, 48); c.fillStyle = '#5dff8a'; c.beginPath(); c.moveTo(32, 6); c.lineTo(46, 34); c.lineTo(32, 26); c.lineTo(18, 34); c.fill(); }) })); sc.rotation.x = -Math.PI / 2; sc.position.y = 0.021; g.add(sc);
    g.scale.setScalar(1.4);
  } else if (k === 'dc') {   // 미끼 폰: 검은 폰 + 켜진 화면
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.01, 0.15), M(0x111111, { roughness: 0.3 })); b.position.y = 0.005; g.add(b);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.135), new THREE.MeshBasicMaterial({ color: 0x66ccff })); sc.rotation.x = -Math.PI / 2; sc.position.y = 0.011; g.add(sc);
  }
  return g;
}

// ───────── 1층 시작 방(세이프존): 내 자리 + 화이트보드 매뉴얼 + 지하로 내려가는 계단 문
const IX = -100, IW = 10, ID = 7;   // 방 중심 x, 가로, 세로
// 내 모니터: 야근 중인 클로드 채팅창 → 오른쪽 아래에서 메신저 알림이 올라옴(pop 0~1)
const BOSS_MSG = ['너 혼자 퇴근 안 했네?', '그럼 나랑 같이 하루에', '영상 300개 만들까?', '거기로 갈게 ^^'];
function drawMon(pop, typed = 1) {
  const c = G.monC, g = c.getContext('2d'), w = c.width, h = c.height;
  g.fillStyle = '#262624'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1f1e1c'; g.fillRect(0, 0, 118, h);   // 왼쪽 대화 목록
  g.fillStyle = '#d97757'; g.font = '900 22px "Malgun Gothic"'; g.fillText('✳', 14, 34); g.fillStyle = '#eee'; g.font = '800 17px "Malgun Gothic"'; g.fillText('Claude', 38, 32);
  g.font = '600 11px "Malgun Gothic"'; g.fillStyle = '#9b9a95'; ['영상 기획 300개', '후킹 카피 뽑기', '소재 리사이징', '자막 검수'].forEach((t, i) => g.fillText(t, 14, 66 + i * 22));
  g.fillStyle = '#3a3936'; g.fillRect(118, 0, w - 118, 26); g.fillStyle = '#ccc'; g.font = '700 12px "Malgun Gothic"'; g.fillText('영상 기획 300개 — 23:47', 132, 18);
  const bub = (x, y, bw, lines, bg, fg) => { g.fillStyle = bg; g.beginPath(); g.roundRect(x, y, bw, 12 + lines.length * 19, 9); g.fill(); g.fillStyle = fg; g.font = '600 13px "Malgun Gothic"'; lines.forEach((t, i) => g.fillText(t, x + 10, y + 21 + i * 19)); };
  bub(300, 38, 260, ['남은 영상 287개… 대본 다 뽑아줘 ㅠㅠ'], '#3d3c38', '#eee');
  const ans = ['네! 1번부터 대본을 작성할게요.', '「첫 2초 후킹」 — 이거 모르면 손해!', '「문제 제기」 — 매일 밤 11시, 아직도…'];
  const n = Math.ceil(ans.length * typed); bub(132, 84, 330, ans.slice(0, n), '#30302d', '#e8e6e1');
  g.fillStyle = '#d97757'; g.font = '900 14px "Malgun Gothic"'; g.fillText('✳', 132, 172);
  g.fillStyle = '#30302d'; g.beginPath(); g.roundRect(132, h - 52, w - 150, 38, 12); g.fill(); g.fillStyle = '#8a8984'; g.font = '600 13px "Malgun Gothic"'; g.fillText('Claude에게 메시지 보내기…', 146, h - 28);
  if (pop > 0) {   // 메신저 알림창
    const pw = 400, ph = 172, px = 118 + (w - 118 - pw) / 2, py = (h - ph) / 2 + (1 - ease(pop)) * 30;   // 화면 정가운데
    g.save(); g.globalAlpha = ease(pop); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 14;
    g.fillStyle = '#fae100'; g.beginPath(); g.roundRect(px, py, pw, ph, 10); g.fill(); g.shadowBlur = 0;
    g.fillStyle = '#3c1e1e'; g.font = '900 16px "Malgun Gothic"'; g.fillText('💬 대표님', px + 12, py + 22); g.font = '600 11px "Malgun Gothic"'; g.fillText('지금', px + pw - 36, py + 22);
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(px + 10, py + 30, pw - 20, ph - 38, 8); g.fill();
    g.fillStyle = '#111'; g.font = '800 22px "Malgun Gothic"'; BOSS_MSG.forEach((t, i) => g.fillText(t, px + 22, py + 60 + i * 27)); g.restore();
  }
  if (G.monT) G.monT.needsUpdate = true;
}
function buildIntro() {
  const R0 = new THREE.Group(); scene.add(R0); G.intro = R0;
  const wallM = new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.9 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(IW, ID), new THREE.MeshStandardMaterial({ map: T.floor.clone(), roughness: 0.95 })); fl.material.map.repeat.set(IW / 3, ID / 3); fl.material.map.needsUpdate = true; fl.rotation.x = -Math.PI / 2; fl.position.set(IX, 0, 0); R0.add(fl);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(IW, ID), new THREE.MeshStandardMaterial({ map: T.ceil, roughness: 1 })); ce.rotation.x = Math.PI / 2; ce.position.set(IX, WH, 0); R0.add(ce);
  const wall = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, WH, 0.3), wallM); m.position.set(x, WH / 2, z); m.rotation.y = ry; R0.add(m); return m; };
  wall(IW, IX, -ID / 2 - 0.15, 0); wall(IW, IX, ID / 2 + 0.15, 0); wall(ID, IX - IW / 2 - 0.15, 0, Math.PI / 2); for (const sg of [-1, 1]) wall((ID - SW) / 2, IX + IW / 2 + 0.15, sg * (SW / 2 + (ID - SW) / 4), Math.PI / 2);
  { const lin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, SW), wallM); lin.position.set(IX + IW / 2 + 0.15, WH - 0.3, 0); R0.add(lin); }
  buildStair(R0, SI, 'bottom');
  { const st = ctex(512, 192, (c) => { c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 10; c.strokeRect(8, 8, 496, 176); c.fillStyle = 'rgba(255,255,255,.9)'; c.font = '900 120px "Arial Black", Arial'; c.textAlign = 'center'; c.fillText('SAFE', 256, 140); });
    const t = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.1), new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, opacity: 0.85 })); t.rotation.x = -Math.PI / 2; t.position.set(IX + 1.6, 0.012, 0.6); R0.add(t); }
  for (const x of [-2.5, 2.5]) { const pnl = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.35), new THREE.MeshBasicMaterial({ color: 0xf6f8fa })); pnl.rotation.x = Math.PI / 2; pnl.position.set(IX + x, WH - 0.01, 0); R0.add(pnl); }
  const lamp = new THREE.PointLight(0xf2f4f8, 14, 14, 1.4); lamp.position.set(IX, 2.8, 0); R0.add(lamp); G.introLamp = lamp;
  // 바닥 흰 선(세이프존 표시)
  const lm = new THREE.MeshBasicMaterial({ color: 0xf4f4f4 });
  for (const [w, h, x, z] of [[IW - 0.4, 0.09, 0, -ID / 2 + 0.2], [IW - 0.4, 0.09, 0, ID / 2 - 0.2], [0.09, ID - 0.4, -IW / 2 + 0.2, 0], [0.09, ID - 0.4, IW / 2 - 0.2, 0]]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lm); l.rotation.x = -Math.PI / 2; l.position.set(IX + x, 0.02, z); R0.add(l); }
  // 큰 공지판(스토리 + 할 일) — 정면 벽 왼쪽
  const bd = (w, h, cw, ch, draw, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ roughness: 0.5, map: ctex(cw, ch, draw) })); m.position.set(x, 1.62, z); m.rotation.y = ry; R0.add(m);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.03), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.6, roughness: 0.4 })); fr.position.set(x, 1.62, z); fr.rotation.y = ry; fr.translateZ(-0.02); R0.add(fr); return m; };
  bd(4.2, 2.3, 840, 460, (g2, w, h) => {
    g2.fillStyle = '#f7f7f2'; g2.fillRect(0, 0, w, h);
    g2.fillStyle = '#c4141c'; g2.font = '900 46px "Malgun Gothic"'; g2.fillText('📢 긴급 공지', 34, 66);
    g2.fillStyle = '#222'; g2.font = '800 30px "Malgun Gothic"'; g2.fillText('밤 11시 47분. 대표님이 아직 안 가셨다.', 34, 124);
    g2.fillStyle = '#c4141c'; g2.font = '900 34px "Malgun Gothic"'; g2.fillText('지금 탈출하지 못하면', 34, 186); g2.fillText('영영 갇혀서 소재를 뽑아야 한다…', 34, 230);
    g2.fillStyle = '#1b3d8f'; g2.font = '800 29px "Malgun Gothic"';
    ['① 지하 서랍에서 🔑 발전기 열쇠 4개', '② ⚡ 발전기에 꽂아 전기 켜기', '③ 📝 비번 → 🛗 엘리베이터 타고 탈출!'].forEach((t, k) => g2.fillText(t, 34, 300 + k * 48));
    g2.strokeStyle = '#c4141c'; g2.lineWidth = 4; g2.beginPath(); g2.moveTo(34, 248); g2.lineTo(560, 248); g2.stroke();
  }, IX - 1.4, -ID / 2 + 0.03, 0);
  // 조작법 보드 — 정면 벽 오른쪽(따로)
  bd(2.5, 2.3, 500, 460, (g2, w, h) => {
    g2.fillStyle = '#1d2a22'; g2.fillRect(0, 0, w, h);
    g2.fillStyle = '#ffe9a8'; g2.font = '900 36px "Malgun Gothic"'; g2.fillText('🎮 조작법', 24, 54);
    g2.font = '800 25px "Malgun Gothic"'; g2.fillStyle = '#ffffff';
    (MOBILE ? [['◯ 왼쪽', '끌어서 이동'], ['오른쪽', '밀어서 둘러보기'], ['🏃', '누르는 동안 달리기'], ['톡/🖐', '서랍·캐비닛·문'], ['🔦', '손전등'], ['💥', '섬광탄 (기절)'], ['🧭', '내비 (열쇠 방향)'], ['📱', '미끼폰 (유인)']] : [['WASD', '이동'], ['Shift', '달리기 (발소리 큼)'], ['Space', '서랍·캐비닛·문'], ['F', '손전등 켜고 끄기'], ['Q', '💥 섬광탄 (기절)'], ['E', '🧭 내비 (열쇠 방향)'], ['R', '📱 미끼폰 (유인)'], ['Esc', '일시정지']]).forEach(([k, t], n) => {
      g2.fillStyle = '#ffd966'; g2.fillText(k, 28, 98 + n * 38); g2.fillStyle = '#fff'; g2.fillText(t, 140, 98 + n * 38); });
    g2.fillStyle = '#7bd389'; g2.fillRect(28, 392, 120, 10); g2.fillStyle = '#cfe9d6'; g2.font = '800 20px "Malgun Gothic"';
    g2.fillText('초록 막대 = 체력, 쭉 4초 달림', 160, 404); g2.fillText('다 쓰면 잠깐 못 뜀 · 열쇠 찾을수록 대표님 빨라짐', 28, 438);
  }, IX + 2.6, -ID / 2 + 0.03, 0);
  // 내 책상
  const woodM = new THREE.MeshStandardMaterial({ map: T.wood, roughness: 0.8 });
  if (MODELS.desk) { const dk = part('desk'); dk.position.set(IX - 3, 0, 1.8); dk.rotation.y = Math.PI; R0.add(dk); const mn = part('monitor'); mn.position.set(IX - 3, 0.78, 2.1); mn.rotation.y = Math.PI; R0.add(mn); const ch = part('chair'); ch.position.set(IX - 3.2, 0, 0.95); ch.rotation.y = Math.PI + 0.4; R0.add(ch); }
  else { const desk = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.9), woodM); desk.position.set(IX - 3, 0.78, 1.8); R0.add(desk);
  for (const [dx, dz] of [[-0.8, -0.38], [0.8, -0.38], [-0.8, 0.38], [0.8, 0.38]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 0.06), woodM); l.position.set(IX - 3 + dx, 0.39, 1.8 + dz); R0.add(l); } }
  const monC = document.createElement('canvas'); monC.width = 576; monC.height = 334; G.monC = monC; G.monT = new THREE.CanvasTexture(monC); G.monT.colorSpace = THREE.SRGBColorSpace; drawMon(1);
  const mon = new THREE.Mesh(MODELS.monitor ? new THREE.PlaneGeometry(0.57, 0.33) : new THREE.BoxGeometry(0.7, 0.42, 0.05), new THREE.MeshBasicMaterial({ map: G.monT }));
  mon.position.set(IX - 3, MODELS.monitor ? 1.055 : 1.05, MODELS.monitor ? 2.077 : 2.1); mon.rotation.y = Math.PI; R0.add(mon);
  G.introBlocks = [[IX - 3.95, 1.3, IX - 2.05, 2.3]];
  // 창문(밤 풍경)
  const win = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.4), new THREE.MeshBasicMaterial({ map: ctex(300, 140, (g2, w, h) => { const gr = g2.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#050a1a'); gr.addColorStop(1, '#1a2238'); g2.fillStyle = gr; g2.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) { const bx = i * 22, bh = 40 + Math.random() * 80; g2.fillStyle = '#0a0d16'; g2.fillRect(bx, h - bh, 20, bh); for (let k = 0; k < 10; k++) if (Math.random() < 0.3) { g2.fillStyle = '#ffd98a'; g2.fillRect(bx + 3 + Math.random() * 12, h - bh + 6 + Math.random() * (bh - 10), 3, 3); } }
    g2.strokeStyle = '#555'; g2.lineWidth = 6; g2.strokeRect(0, 0, w, h); g2.beginPath(); g2.moveTo(w / 2, 0); g2.lineTo(w / 2, h); g2.stroke(); }) }));
  win.position.set(IX + 1.5, 1.7, ID / 2 - 0.01); win.rotation.y = Math.PI; R0.add(win);
  G.introDoor = { x: IX + IW / 2 + 1.0, z: 0 }; G.introBoard = { x: IX - 1.4, z: -ID / 2 + 0.4 }; G.introKeys = { x: IX + 2.6, z: -ID / 2 + 0.4 };
}
function introBlocked(x, z) {
  if (x > IX + IW / 2 - PR - 0.05 && Math.abs(z - SI.oz) < SW / 2 - PR) return x > SI.ox + SL - PR;   // 계단 통로(아래 끝 전까지)
  if (x < IX - IW / 2 + PR || x > IX + IW / 2 - PR || z < -ID / 2 + PR || z > ID / 2 - PR) return true;
  for (const a of G.introBlocks) if (x + PR > a[0] && x - PR < a[2] && z + PR > a[1] && z - PR < a[3]) return true;
  return false;
}
function goDown() {
  G.area = 'down'; S.creak(); const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;z-index:6;pointer-events:none;transition:opacity .5s'; document.body.appendChild(f);
  requestAnimationFrame(() => (f.style.opacity = 1));
  [0.6, 0.95, 1.3, 1.65, 2.0].forEach((t, i) => setTimeout(() => S.myStep(false), t * 1000));
  setTimeout(() => { G.area = 'maze'; G.intro.visible = false; G.world.visible = true; Object.assign(G.p, { x: cc(2), z: cc(2), yaw: Math.PI * 0.75, pitch: 0 }); G.b.pause = 6; f.style.opacity = 0; setTimeout(() => f.remove(), 600);
    toast('지하 1층, 불 꺼진 사무실\n어딘가에서 대표님 발소리가 들린다…', '#ddd', 3500); }, 2300);
}

// ───────── 충돌
function blockedAt(x, z, r = PR) {
  if (G.area === 'intro') return introBlocked(x, z);
  if (G.area === 'room') return roomBlocked(x, z);
  for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r], [0, -r], [0, r], [-r, 0], [r, 0]]) if (isWall(x + ox, z + oz)) return true;
  for (const q of G.props) { const a = q.aabb; if (x + r > a[0] && x - r < a[2] && z + r > a[1] && z - r < a[3]) return true; }
  for (const a of G.obst || []) if (x + r > a[0] && x - r < a[2] && z + r > a[1] && z - r < a[3]) return true;
  return false;
}
function los(ax, az, bx, bz) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.25); for (let i = 1; i < n; i++) { const t = i / n; if (isWall(lerp(ax, bx, t), lerp(az, bz, t))) return false; } return true; }

// ───────── 입력
const K = G.keysDown;
let locked = false;
{ const el = renderer.domElement, rq = el.requestPointerLock.bind(el);   // 시점 튐 방지: 가속 없는 원시 입력 → 안 되면 보통 잠금
  el.requestPointerLock = () => { let r; try { r = rq({ unadjustedMovement: true }); } catch { r = undefined; } if (r && r.catch) return r.catch(() => rq()); return r; }; }
let lockAt = 0;
addEventListener('blur', () => { for (const k in K) K[k] = false; });   // 창 전환 때 눌린 키가 안 떼져 계속 도는 것 방지
addEventListener('keydown', e => {
  if (CO && CO.chatOn) return;   // 채팅 입력 중 — 글자는 입력칸이 받음
  if (e.code === 'Backquote') { e.preventDefault(); return bossKey(); }
  if (!$('boss').classList.contains('hide')) return;
  K[e.code] = true;
  if (G.pad != null) return padKey(e);
  if (e.code === 'Escape' || e.code === 'KeyP') { if (G.paused) return pause(false); if (TEST || e.code === 'KeyP') return pause(true); }
  if (G.paused) return;
  if (e.code === 'KeyR' && G.phase === 'end') return restart();
  if (G.phase === 'pick' && /^Digit[123]$/.test(e.code)) return choose(+e.code.slice(5) - 1);
  if (G.phase === 'story') { if (['Enter', 'Space', 'Escape'].includes(e.code)) { e.preventDefault(); endStory(); } return; }
  if (G.phase === 'room') { if (e.code === 'Space') { e.preventDefault(); interact(); } if (e.code === 'KeyF') { G.p.flash = !G.p.flash; tone(1800, 0.03, 'square', 0.03); } return; }
  if (G.phase !== 'play') return;
  if (CO && (e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) { e.preventDefault(); coChatOpen(); return; }
  if (CO && e.code === 'KeyT' && !e.repeat) { CO.qc.classList.toggle('hide'); return; }
  if (CO && !CO.qc.classList.contains('hide') && /^Digit[1-4]$/.test(e.code)) { coSend({ t: 'qc', i: +e.code.slice(5) - 1 }); CO.qc.classList.add('hide'); return; }
  if (G.p.dead) { if (e.code === 'Space') { e.preventDefault(); coSpecNext(); } return; }
  // 픽셀톡 2D와 같은 키: Space 상호작용 · Q 섬광탄 · E 내비(가까운 열쇠 방향·거리) · R 미끼 (한글 자판 ㅂ/ㄷ/ㄱ도 그대로)
  if (e.code === 'Space') { e.preventDefault(); interact(); }
  if (e.code === 'KeyF') { G.p.flash = !G.p.flash; tone(1800, 0.03, 'square', 0.03); }
  if (e.code === 'KeyQ' && !e.repeat) useFlashbang();
  if (e.code === 'KeyE' && !e.repeat) useFlare();
  if (e.code === 'KeyR' && !e.repeat) useDecoy();
});
addEventListener('keyup', e => { K[e.code] = false; });
addEventListener('mousemove', e => {
  if (performance.now() - lockAt < 120 || Math.abs(e.movementX) > 180 || Math.abs(e.movementY) > 180) return;   // 잠금 직후·크롬 순간 튐 값 무시
  if (!(locked || TEST) || G.phase === 'menu' || G.phase === 'end' || G.phase === 'peek') return;
  if (G.paused) return; const k = 0.0022 * SET.sens; if (G.p.hide >= 0 || G.p.rHide) { G.p.peek = clamp((G.p.peek || 0) - e.movementX * k, -0.45, 0.45); G.p.peekP = clamp((G.p.peekP || 0) - e.movementY * k, -0.12, 0.1); return; } G.p.yaw -= e.movementX * k; G.p.pitch = clamp(G.p.pitch - e.movementY * k, -1.3, 1.3);
});
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === renderer.domElement; lockAt = performance.now(); if (!locked && !G.pad && !(CO && CO.chatOn)) pause(true); });
renderer.domElement.addEventListener('click', () => { if ((G.phase === 'play' || G.phase === 'chase' || G.phase === 'room') && !locked && !TEST && !MOBILE) renderer.domElement.requestPointerLock(); });
function startGame() { ac(); menuBgm(false); if (!TEST) setTimeout(() => gameBgm(true), 1200); if (MOBILE) { try { document.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {}); } catch {} } localStorage.setItem('ygDiff', DKEY); $('menu').classList.add('hide'); if ((!TEST || Q.has('story')) && !Q.has('nostory')) return startStory(); beginPlay(); }
function beginPlay() { $('menu').classList.add('hide'); $('hud').classList.add('on'); $('cross').style.display = 'block'; G.phase = 'play'; G.area = 'intro'; G.world.visible = false; Object.assign(G.p, { x: IX - 2.5, z: 0.3, yaw: 0.35, pitch: 0 }); if (!TEST && !MOBILE) renderer.domElement.requestPointerLock(); toast(`🔑 지하 서랍에서 발전기 열쇠 4개 → ⚡ 발전기 → 🛗 엘리베이터\n먼저 벽의 공지를 읽어 보자`, '#fff', 5000); }

// ───────── 메뉴: 게임 시작(난이도) · 설정 · 게임 종료 / 일시정지(Esc)
const panel = (id) => { for (const k of ['mMain', 'mDiff', 'mSet', 'mGo', 'mQuit', 'mPause', 'mCoop', 'mMode']) $(k).classList.toggle('hide', k !== id); G.menuPanel = id; };
let setBack = 'mMain';
$('startBtn').onclick = () => panel('mMode');
$('soloBtn').onclick = () => panel('mDiff');
$('setBtn').onclick = () => { setBack = 'mMain'; panel('mSet'); };
// 👀 눈치 모드: 작은 창으로 다시 열기(팝업) — 작은 창이면 글자·칸 자동 축소
const IN_APP = !!window.ptY3 || /Electron/.test(navigator.userAgent);   // 픽셀톡(일렉트론) 창 안
$('smallBtn').onclick = () => {
  if (IN_APP) {   // 픽셀톡 창: 새 창 말고 지금 창을 작게(창 2개·큰 창 끄면 작은 창도 꺼지던 것 X)
    if (window.ptY3 && window.ptY3.mini) { try { window.ptY3.mini(true); } catch {} }
    else { sessionStorage.setItem('ygBig', JSON.stringify([screenX, screenY, outerWidth, outerHeight])); try { resizeTo(736, 479); moveTo((screen.availLeft || 0) + screen.availWidth - 744, (screen.availTop || 0) + screen.availHeight - 487); } catch {} }   // 옛 픽셀톡(3.0.12 이하)
    location.href = `index.html?d=${DKEY}&small=1&pt=1`; return; }
  const w = window.open(`index.html?d=${DKEY}&small=1`, 'yg_small', 'width=720,height=440,menubar=no,toolbar=no,location=no,status=no'); if (!w) toast('팝업이 막혔어요 — 주소창 오른쪽에서 팝업 허용', '#ffd966', 3000); };
const fitSmall = () => document.body.classList.toggle('small', Q.has('small') || innerWidth < 900 || innerHeight < 560);
addEventListener('resize', fitSmall); fitSmall();
if (Q.has('small') && IN_APP) { const b = document.createElement('button'); b.id = 'bigBtn'; b.className = 't g'; b.innerHTML = '↗ 크게 보기 <small class="nm">눈치 모드 끝</small>'; $('smallBtn').after(b); b.onclick = () => { if (window.ptY3 && window.ptY3.mini) { try { window.ptY3.mini(false); } catch {} } else { try { const g = JSON.parse(sessionStorage.getItem('ygBig') || 'null') || [100, 80, 1280, 760]; resizeTo(g[2], g[3]); moveTo(g[0], g[1]); } catch {} } location.href = `index.html?d=${DKEY}`; }; }
if (Q.has('small')) { $('smallBtn').style.display = 'none'; SET.bgm = Math.min(SET.bgm, 0.35); SET.sfx = Math.min(SET.sfx, 0.5); }
// ` 키(물결표 키): 바로 엑셀처럼 보이는 화면 + 소리 끔 + 일시정지. 다시 누르면 돌아옴
{ const t = $('xlT'), cols = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], names = ['거래처', '품목', '수량', '단가', '공급가', '부가세', '합계', '비고'], co = ['(주)한빛상사', '대성물산', '미래로유통', '청솔산업', '동해무역', '세진테크', '하나로상회', '두리마켓', '신우팜', '정우솔루션'];
  let html = '<tr>' + cols.map(c => `<td>${c}</td>`).join('') + '</tr><tr><td>1</td>' + names.map(n => `<td><b>${n}</b></td>`).join('') + '</tr>';
  for (let r = 2; r < 40; r++) { const q = 10 + ((r * 37) % 90), u = 1200 + ((r * 731) % 8800), sup = q * u; html += `<tr><td>${r}</td><td>${co[r % co.length]}</td><td>품목-${100 + r}</td><td>${q}</td><td>${u.toLocaleString()}</td><td>${sup.toLocaleString()}</td><td>${Math.round(sup / 10).toLocaleString()}</td><td>${Math.round(sup * 1.1).toLocaleString()}</td><td>${r % 7 ? '' : '확인 필요'}</td></tr>`; }
  t.innerHTML = html; }
function bossKey() {
  const on = $('boss').classList.toggle('hide') === false;
  if (on) { if (AC) AC.suspend(); if (['play', 'chase', 'room', 'elev'].includes(G.phase) && !G.paused && G.scareT <= 0) pause(true); document.exitPointerLock && document.exitPointerLock(); document.title = '2026_4분기_매출정리_최종_진짜최종.xlsx - Excel'; }
  else { document.title = G.title0; if (AC && !G.paused) AC.resume(); }
}
G.title0 = document.title;
$('quitBtn').onclick = () => { if (window.electronAPI && window.electronAPI.quit) return window.electronAPI.quit(); window.close(); panel('mQuit'); };
document.querySelectorAll('[data-back]').forEach(b => (b.onclick = () => panel(b.dataset.back === 'set' ? setBack : b.dataset.back)));
document.querySelectorAll('#mDiff [data-d]').forEach(b => {
  if (b.dataset.d === DKEY) b.classList.add('cur');
  b.onclick = () => { const d = b.dataset.d; localStorage.setItem('ygDiff', d); if (d === DKEY) return startGame(); location.href = location.pathname + `?d=${d}&go=1` + (TEST ? '&test' : '') + (Q.get('seed') ? '&seed=' + Q.get('seed') : ''); };
});
if (Q.has('go')) { panel('mGo'); $('goT').textContent = `난이도: ${DF.name}`; }
if (CO) { $('goT').innerHTML = `👥 협동 ${CO.n}명 · ${DF.name}<small style="display:block;font-size:16px;color:#8a8f99;font-weight:600;margin-top:6px">방 ${CO.code} · 나: ${cleanName(CO.name)}${CO.host ? ' (방장)' : ''}</small>`; document.querySelector('#mGo [data-back]').style.display = 'none'; }
if (MOBILE) { $('coopBtn').disabled = true; $('coopBtn').style.opacity = 0.45; $('coopBtn').lastElementChild.textContent = 'PC에서만 할 수 있어요'; }
else { const cs = Q.get('coop') === 'lobby' ? coopSession() : null; setupLobby({ $, panel, DIFFS, TEST, auto: cs && cs.code ? cs : null }); $('coopBtn').onclick = () => panel('mCoop'); }
$('goBtn').onclick = () => startGame();
// 설정 슬라이더
const SETROWS = [['bgm', '배경음', 0, 1, 0.05, v => Math.round(v * 100) + '%'], ['sfx', '효과음', 0, 1, 0.05, v => Math.round(v * 100) + '%'], ['sens', '시선 감도', 0.3, 2.5, 0.05, v => v.toFixed(2) + '배'], ['bright', '밝기', 0.6, 1.8, 0.05, v => Math.round(v * 100) + '%'], ['fov', '시야각', 60, 95, 1, v => v + '°']];
$('setRows').innerHTML = SETROWS.map(([k, n, a, b, st]) => `<label>${n}<input type="range" min="${a}" max="${b}" step="${st}" data-k="${k}"><span data-v="${k}"></span></label>`).join('') + `<label>화면 흔들림<input type="checkbox" data-k="shake"><span></span></label>` + `<label>시선 조작<select data-k="look"><option value="mouse">🖱️ 마우스</option><option value="keys">⌨️ 방향키 ← ↑ ↓ →</option></select><span></span></label>`;
// 시선 조작: 마우스 / 방향키(← → 좌우, ↑ ↓ 위아래). 이동은 둘 다 WASD — 방향키 모드에선 방향키로 걷지 않음
function lookHelp() { const el = document.querySelector('#mMain .keys'); if (el) { const b = [...el.querySelectorAll('span')].find(x => /시점/.test(x.textContent)); if (b) b.innerHTML = SET.look === 'keys' ? '<b>← ↑ ↓ →</b> 시점' : '<b>마우스</b> 시점'; } }
function lookKeys(dt) {
  if (SET.look !== 'keys' || G.paused || (CO && CO.chatOn)) return;
  const h = (K.ArrowLeft ? 1 : 0) - (K.ArrowRight ? 1 : 0), v = (K.ArrowUp ? 1 : 0) - (K.ArrowDown ? 1 : 0); if (!h && !v) return;
  const k = dt * 2.3 * SET.sens, p = G.p;
  if (p.hide >= 0 || p.rHide) { p.peek = clamp((p.peek || 0) + h * k * 0.5, -0.45, 0.45); p.peekP = clamp((p.peekP || 0) + v * k * 0.3, -0.12, 0.1); return; }
  p.yaw += h * k; p.pitch = clamp(p.pitch + v * k * 0.7, -1.3, 1.3);
}
function applySet() {
  if (master) master.gain.value = 0.9 * SET.sfx; if (bgmG) bgmG.gain.value = SET.bgm;
  renderer.toneMappingExposure = 1.15 * SET.bright; cam.fov = SET.fov; cam.updateProjectionMatrix();
  for (const [k, , , , , f] of SETROWS) { const i = document.querySelector(`[data-k="${k}"]`); i.value = SET[k]; document.querySelector(`[data-v="${k}"]`).textContent = f(SET[k]); }
  document.querySelector('[data-k="shake"]').checked = SET.shake; document.querySelector('[data-k="look"]').value = SET.look === 'keys' ? 'keys' : 'mouse'; lookHelp();
  localStorage.setItem('ygSet', JSON.stringify(SET));
}
document.querySelectorAll('#setRows input, #setRows select').forEach(i => (i.oninput = i.onchange = () => { SET[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.tagName === 'SELECT' ? i.value : +i.value; applySet(); if (i.dataset.k === 'sfx') { ac(); tone(880, 0.08, 'sine', 0.05); } }));
$('setReset').onclick = () => { Object.assign(SET, { bgm: 0.7, sfx: 0.9, sens: 1, bright: 1, fov: 72, shake: true, look: 'mouse' }); applySet(); };
applySet();
// 일시정지: 게임 중 Esc(마우스 잠금 풀림) → 계속 / 설정 / 메인 메뉴
function pause(on) {
  if (on === !!G.paused || !['play', 'chase', 'room', 'elev'].includes(G.phase) || G.scareT > 0) return;
  G.paused = on; if (on && CO) for (const k in K) K[k] = false; $('menu').classList.toggle('hide', !on); $('menu').classList.toggle('paused', on); if (on) { panel('mPause'); setBack = 'mPause'; if (AC) AC.suspend(); } else { if (AC) AC.resume(); if (!TEST && !MOBILE) renderer.domElement.requestPointerLock(); }
}
$('resumeBtn').onclick = () => pause(false);
$('pSetBtn').onclick = () => { setBack = 'mPause'; panel('mSet'); };
$('toMainBtn').onclick = () => { location.href = location.pathname + (TEST ? '?test' : ''); };

$('againBtn').onclick = restart;
$('note').onclick = () => $('note').classList.add('hide');
document.querySelectorAll('#pad button').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); if (G.pad != null) padKey({ code: b.dataset.c }); }));
document.querySelectorAll('#pickbtns button').forEach(b => (b.onclick = () => choose(+b.dataset.i)));
function restart() { if (CO) return coToLobby(); location.href = location.pathname + `?d=${DKEY}&go=1` + (TEST ? '&test' : ''); }

// ───────── 미니맵 (왼쪽 아래, 가본 곳만 밝혀짐)
const mm = document.createElement('canvas'); mm.id = 'mini'; document.body.appendChild(mm); const mg = mm.getContext('2d');
function drawMini() {
  if (!G.seen) G.seen = new Set(); const p = G.p, px = cell(p.x), py = cell(p.z);
  if (G.phase === 'play' && G.area === 'maze') for (let y = py - 2; y <= py + 2; y++) for (let x = px - 2; x <= px + 2; x++) if (G.map[y] && G.map[y][x] != null && los(p.x, p.z, cc(x), cc(y))) G.seen.add(y * W + x);
  const u = Math.floor(200 / W); mm.width = W * u; mm.height = H * u;
  mg.fillStyle = 'rgba(0,0,0,.65)'; mg.fillRect(0, 0, mm.width, mm.height);
  for (const k of G.seen) { const x = k % W, y = (k / W) | 0; mg.fillStyle = G.map[y][x] ? '#5b5850' : G.safe.has(k) ? '#8d96a8' : '#262a33'; mg.fillRect(x * u, y * u, u, u); }
  for (const q of G.drawers) if (G.seen.has(q.y * W + q.x)) { mg.fillStyle = q.open ? '#555' : '#c8934f'; mg.fillRect(q.x * u + u * 0.3, q.y * u + u * 0.3, u * 0.4, u * 0.4); }
  for (const q of G.cabs) if (G.seen.has(q.y * W + q.x)) { mg.fillStyle = '#6f9e94'; mg.fillRect(q.x * u + u * 0.25, q.y * u + u * 0.15, u * 0.5, u * 0.7); }
  const e = G.exit; if (G.seen.has(e.y * W + e.x)) { mg.fillStyle = '#7bff9a'; mg.fillRect(e.x * u, e.y * u, u, u); }
  if (G.gen && (G.seen.has(G.gen.y * W + G.gen.x) || p.slots + p.keys >= 4)) { mg.fillStyle = G.genOn ? '#ffd23a' : ((G.t * 2) | 0) % 2 || p.slots + p.keys < 4 ? '#e6b31e' : '#fff2a8'; mg.fillRect(G.gen.x * u, G.gen.y * u, u, u); }
  if (G.decoy && G.decoy.landed) { mg.fillStyle = '#55bbff'; mg.beginPath(); mg.arc(G.decoy.x / CS * u, G.decoy.z / CS * u, u * 0.45 + Math.sin(G.t * 8) * 1.2, 0, 7); mg.fill(); }
  for (const o of G.bosses || []) if (o.B.group.visible && (G.lit > 0 || (o.b.mode === 'chase' && G.p.hide < 0))) { mg.fillStyle = '#ff2a2a'; mg.beginPath(); mg.arc(o.b.x / CS * u, o.b.z / CS * u, u * 0.45, 0, 7); mg.fill(); }   // 조명탄·추격 중에만 대표님 위치
  if (CO) coMini(mg, u);
  const ax = p.x / CS * u, ay = p.z / CS * u, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  mg.fillStyle = '#ffd966'; mg.beginPath(); mg.moveTo(ax + fx * u * 0.8, ay + fz * u * 0.8); mg.lineTo(ax - fz * u * 0.4 - fx * u * 0.3, ay + fx * u * 0.4 - fz * u * 0.3); mg.lineTo(ax + fz * u * 0.4 - fx * u * 0.3, ay - fx * u * 0.4 - fz * u * 0.3); mg.fill();
  mm.style.display = G.phase === 'play' && G.area === 'maze' ? 'block' : 'none';
}

// ───────── 친절한 안내 (큰 외침 + 지금 할 일 + 목표 화살표)
const obj = document.createElement('div'); obj.id = 'obj'; document.body.appendChild(obj);
const arrow = document.createElement('div'); arrow.id = 'arrow'; arrow.innerHTML = '<b>▲</b><span></span>'; document.body.appendChild(arrow);
let shoutT = 0;
function shout(txt, col = '#ff1f1f', ms = 2200, sub = '') {
  if (MUTE || G.scareT > 0 || G.phase === 'chase') return; const b = $('big');
  b.innerHTML = txt + (sub ? `<div style="font-size:24px;-webkit-text-stroke:0;color:#fff;text-shadow:0 2px 6px #000">${sub}</div>` : ''); b.style.color = col; b.style.top = '';
  clearTimeout(shoutT); shoutT = setTimeout(() => { b.textContent = ''; b.style.top = ''; b.style.color = ''; }, ms);
}
function guide() {
  const p = G.p, F = G.fin; let t = '', tgt = null;
  if (G.phase === 'room') { [t, tgt] = roomGuide(); }
  else if (G.area === 'intro') { t = G.readBoard ? '🚶 오른쪽 계단으로 걸어 내려가기 → 지하 1층' : '📢 벽의 공지를 읽어보자 (Space)'; tgt = G.readBoard ? G.introDoor : G.introBoard; }
  else if (G.area === 'maze') {
    if (p.dead) { const P = CO && CO.ps[CO.spec]; t = P ? `👻 관전 중: ${P.name} — Space 다른 동료 보기` : '👻 관전 중 — 살아 있는 동료를 기다리는 중'; }
    else if (F && F.stage === 'wait') t = '🛗 엘리베이터가 내려오는 중… 기다려';
    else if (F && F.stage === 'hide' && F.open && p.hide < 0) { t = '🏃 주황 «비상계단» 문으로!! (Space · 미니맵 주황 칸)'; tgt = { x: G.stair.cx, z: G.stair.cz }; }
    else if (F && F.stage === 'hide') { t = p.hide >= 0 ? '🤫 숨죽이고 기다려… 대표님이 지나갈 때까지' : '🗄️ 엘리베이터 옆 캐비닛에 숨으세요!! (Space)'; if (p.hide < 0) { let bd = 1e9; for (const q of G.hallCabs) { const d = Math.hypot(q.cx - p.x, q.cz - p.z); if (d < bd) { bd = d; tgt = { x: q.cx, z: q.cz }; } } } }
    else if (F && F.stage === 'escape') { t = p.hide >= 0 ? '🏃 Space로 캐비닛에서 나와서 → 주황 «비상계단» 문으로!' : '🏃 주황 «비상계단» 문으로!! (Space · 미니맵 주황 칸)'; tgt = { x: G.stair.cx, z: G.stair.cz }; }
    else if (G.b.mode === 'chase' && p.hide < 0) t = '😱 도망가세요!! 캐비닛에 숨거나 흰 선 안으로!';
    else if (G.elevOpen) { const bd = CO && CO.board; t = `🛗 초록 «탑승» 칸(엘리베이터 앞)으로! 모두 모이면 출발${bd ? ` (${bd[0]}/${bd[1]})` : ''}`; tgt = { x: cc(G.exit.x), z: cc(G.exit.y) }; }
    else if (G.navUntil > G.t && navKey()) { const q = navKey(); t = `🧭 내비: 가장 가까운 열쇠까지 (${Math.ceil(G.navUntil - G.t)}초)`; tgt = { x: q.cx, z: q.cz }; }
    else if (p.slots + p.keys < 4) t = `🔑 서랍을 뒤져 발전기 열쇠 찾기 (${p.slots + p.keys}/4)` + (p.codeFound ? '' : ' · 📝 비밀번호 포스트잇도');
    else if (!G.genOn) { t = '⚡ 발전기(미니맵 노란 칸)에 열쇠 4개 꽂기'; tgt = { x: G.gen.cx, z: G.gen.cz }; }
    else if (!p.codeFound) t = '📝 비밀번호 포스트잇 찾기 (서랍 어딘가)';
    else { t = '🛗 엘리베이터(미니맵 초록 칸)로 가서 Space'; tgt = { x: G.exitMesh.position.x, z: G.exitMesh.position.z }; }
  }
  obj.textContent = mk(t); obj.style.display = t && (G.phase === 'play' || G.phase === 'room') ? 'block' : 'none';
  if (tgt && (G.phase === 'play' || G.phase === 'room') && !$('big').textContent) {   // 큰 외침이 떠 있는 동안엔 화살표 숨김(겹침 방지)
    const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);   // 오른쪽이 +
    arrow.style.display = 'block'; arrow.firstChild.style.transform = `rotate(${ang}rad)`; arrow.lastChild.textContent = `${d.toFixed(0)}m`;
  } else arrow.style.display = 'none';
}

// ───────── 화면 글
let toastTimer = 0;
function toast(s, col = '#fff', ms = 1800) { if (MUTE) return; const t = $('toast'); t.textContent = mk(s); t.style.color = col; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.textContent = ''), ms); }
function hud() {
  const p = G.p; if (G.area === 'room') { $('stat').innerHTML = '🏢 1층 엘리베이터 홀'; $('items').innerHTML = `<div class="${p.flash ? '' : 'off'}">F 🔦</div>`; $('timer').textContent = ''; return; }
  if (G.area === 'run') { $('stat').innerHTML = '🏃 복도 — 정문 출구까지!'; $('items').innerHTML = ''; $('timer').textContent = ''; return; }
  if (G.area !== 'maze') { $('stat').innerHTML = '🏢 1층 내 자리 <span style="color:#7bd389">SAFE</span>'; $('items').innerHTML = ''; $('timer').textContent = ''; return; }
  $('stat').innerHTML = `🔑 ${p.keys}/4${p.slots ? ` <small>(꽂음 ${p.slots})</small>` : ''}<br>🔢 ${p.codeFound ? G.code : '????'}<br>${'❤️'.repeat(Math.max(0, p.lives))}${'🖤'.repeat(Math.max(0, DF.lives - p.lives))}${inSafe(p.x, p.z) ? '<br><span style="color:#7bd389">🟩 안전구역</span>' : ''}`;
  $('items').innerHTML = [['fb', 'Q 💥섬광탄'], ['fl', 'E 🧭내비'], ['dc', 'R 📱미끼']].map(([k, s]) => `<div class="${p.it[k] ? '' : 'off'}">${s} ×${p.it[k]}</div>`).join('') + `<div class="${p.flash ? '' : 'off'}">F 🔦</div>`;
  $('stam').firstElementChild.style.width = (p.stm * 100) + '%'; $('stam').classList.toggle('ex', p.ex);
  const s = Math.max(0, G.timeLeft | 0); $('timer').textContent = `⏰ ${String((s / 60) | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ───────── 상호작용
function facingProp() {
  const p = G.p, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  let best = null, bs = 1e9;
  if (G.area === 'intro') { for (const c of [{ q: { type: 'board' }, x: G.introBoard.x, z: G.introBoard.z }, { q: { type: 'keys' }, x: G.introKeys.x, z: G.introKeys.z }]) { const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz); if (d < 2.4 && (dx * fx + dz * fz) / d > 0.5 && d < bs) { bs = d; best = c.q; } } return best; }
  if (G.area !== 'maze') return null;
  const cands = G.props.filter(q => !(q.type === 'drawer' && q.open)).map(q => ({ q, x: q.cx, z: q.cz }));
  const e = G.exit; if (!G.fin) cands.push({ q: { type: 'exit' }, x: G.exitMesh.position.x, z: G.exitMesh.position.z });
  cands.push({ q: { type: 'stair' }, x: G.stair.cx, z: G.stair.cz });
  if (false) { const dx = G.stair.cx - p.x, dz = G.stair.cz - p.z, d = Math.hypot(dx, dz); if (d < 2.4 && (dx * fx + dz * fz) / d > 0.3) return { type: 'stair' }; }   // 탈출 때는 비상구 우선
  for (const c of cands) { const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz); if (d > 2.1) continue; const dot = (dx * fx + dz * fz) / d; if (dot < 0.6) continue; const s = d - dot; if (s < bs) { bs = s; best = c.q; } }
  return best;
}
function interact() {
  const p = G.p; if (G.phase === 'room') return roomInteract();
  if (p.dead) return;
  if (p.hide >= 0) return leaveCab();
  const q = facingProp(); if (!q) return;
  if (q.type === 'down') return goDown();
  if (q.type === 'board') { G.readBoard = 1; return toast('지금 탈출하지 못하면… 영영 소재를 뽑아야 한다\n🔑 열쇠 4개 → ⚡ 발전기 → 📝 비번 → 🛗 엘리베이터!', '#ffd966', 3800); }
  if (q.type === 'keys') return toast('조작법 확인! 준비되면 초록 계단 문으로', '#9fe0b0', 2200);
  if (q.type === 'drawer') {
    q.open = true; S.drawer(); makeNoise(p.x, p.z, 7); if (q.item) { q.pickT = G.t; }
    const k = q.k;
    if (k === 'key') { if (!CO) p.keys++; S.key(); toast(`🔑 열쇠 발견! (${p.keys + p.slots + (CO ? 1 : 0)}/4)`, '#ffd966'); }
    else if (k === 'code') { p.codeFound = true; S.item(); $('note').classList.remove('hide'); setTimeout(() => $('note').classList.add('hide'), 3500); }
    else if (k) { p.it[k]++; S.item(); toast({ fb: '💥 섬광탄 +1 (Q)', fl: '🧭 내비 +1 (E)', dc: '📱 미끼 폰 +1 (R)' }[k], '#7bd389'); }
    else toast('빈 서랍…', '#aaa', 900);
    if (CO) coSend({ t: 'drawer', i: G.drawers.indexOf(q) });
  } else if (q.type === 'cab') { if (CO && coCabTaken(G.cabs.indexOf(q))) return toast('🗄️ 동료가 이미 숨어 있다! 다른 캐비닛으로', '#ff9a3d', 1600); enterCab(q); }
  else if (q.type === 'stair') {
    return toast('🔒 비상계단 문이 잠겨 있다', '#ccc');
  }
  else if (q.type === 'gen') {
    if (G.genOn) return toast('⚡ 발전기 가동 중 — 🛗 엘리베이터로!', '#ffd23a');
    if (CO) { if (p.keys) coSend({ t: 'gen' }); else toast(`⚡ 열쇠 구멍이 4개… (${p.slots}/4) 서랍에서 더 찾자`, '#ccc', 2200); return; }
    if (p.keys) { p.slots += p.keys; p.keys = 0; S.key(); G.gen.slotsM.forEach((m, i) => m.material.color.set(i < p.slots ? 0xffd23a : 0x401010)); toast(`🔑 발전기에 열쇠를 꽂았다 (${p.slots}/4)`, '#ffd966'); }
    if (p.slots < 4) return toast(`⚡ 열쇠 구멍이 4개… (${p.slots}/4) 서랍에서 더 찾자`, '#ccc', 2200);
    startGen();
  }
  else if (q.type === 'exit') {
    if (!G.genOn) return toast('🔌 전기가 안 들어온다…\n⚡ 발전기에 열쇠 4개를 꽂아 먼저 돌려야 한다', '#ff9a3d', 2800);
    if (CO && G.elevOpen) return toast('🛗 문이 열려 있다 — 초록 «탑승» 칸에 모두 모이면 출발!', '#7bd389', 2400);
    openPad();
  }
}
function enterCab(q) { const p = G.p; p.hide = G.cabs.indexOf(q); p.hideFrom = { x: p.x, z: p.z }; p.hideT = G.t; q.hinge.rotation.y = 0; p.peek = 0; p.peekP = 0; q.stared = 0; q.seenHide = (G.bosses || [{ b: G.b }]).some(({ b }) => (b.mode === 'chase' && G.t - b.lastSeen < 1.5) || (Math.hypot(b.x - p.x, b.z - p.z) < 9 && los(b.x, b.z, p.x, p.z) && (facingDot(b, p) > 0.1 || Math.hypot(b.x - p.x, b.z - p.z) < 4))); q.passAt = -99; S.creak(); $('slit').classList.add('on'); toast(q.seenHide ? '🗄️ 숨는 걸 봤을지도… 숨죽여!' : '🗄️ 캐비닛 안 — 틈으로 밖을 살펴보자', q.seenHide ? '#ff9a3d' : '#ccc', 1800); if (CO && !CO.host) coSend({ t: 'hide', c: p.hide, s: q.seenHide ? 1 : 0 }); }
function leaveCab() { const p = G.p, q = G.cabs[p.hide]; p.hide = -1; p.leftAt = G.t; q.hinge.rotation.y = 0; p.x = q.cx + q.face[0] * 0.95; p.z = q.cz + q.face[1] * 0.95; S.creak(); $('slit').classList.remove('on'); }
function openPad() { G.pad = ''; $('padv').textContent = '____'; $('pad').classList.remove('hide'); if (!G.p.codeFound) toast('비밀번호를 모른다… 찍어볼까?', '#ff9a3d'); }
function padKey(e) {
  if (e.code === 'Escape') { G.pad = null; $('pad').classList.add('hide'); return; }
  const m = /^(Digit|Numpad)(\d)$/.exec(e.code);
  if (m && G.pad.length < 4) { G.pad += m[2]; S.beep(); }
  if (e.code === 'Backspace') G.pad = G.pad.slice(0, -1);
  $('padv').textContent = (G.pad + '____').slice(0, 4);
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && G.pad.length === 4) {
    if (G.pad === G.code) { $('pad').classList.add('hide'); G.pad = null; S.ding(); if (CO) coSend({ t: 'pass' }); else startFinale(); }
    else { S.wrong(); G.pad = ''; $('padv').textContent = '____'; toast('❌ 틀림! 대표님이 들었다!', '#ff4f4f'); alertBoss(G.p.x, G.p.z); }
  }
}
// 아이템
function useFlashbang() {
  const p = G.p, b = G.b; if (!p.it.fb) return; p.it.fb--; S.flashbang(); whiteFlash();
  const d = Math.hypot(b.x - p.x, b.z - p.z), fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), dot = ((b.x - p.x) * fx + (b.z - p.z) * fz) / (d || 1);
  if (d < 14 && dot > 0.6 && los(p.x, p.z, b.x, b.z)) { b.stun = 5; if (CO && !CO.host) coSend({ t: 'stun', bi: G.bosses.findIndex(o => o.b === b) }); toast('💥 대표님 기절! (5초)', '#ffd966'); } else toast('💥 …빗나갔다', '#aaa');
}
const navKey = () => { const p = G.p; let best = null, bd = 1e9; for (const q of G.drawers) if (q.k === 'key' && !q.open) { const d = Math.hypot(q.cx - p.x, q.cz - p.z); if (d < bd) { bd = d; best = q; } } return best; };
function useFlare() {   // E = 🧭 내비: 12초 동안 제일 가까운(직선 거리) 남은 열쇠 서랍 방향·거리 표시 + 그 서랍이 노랗게 깜빡
  const p = G.p; if (!p.it.fl) return; if (!navKey()) return toast(G.genOn ? '🔑 열쇠는 다 찾았다 → 🛗 엘리베이터로!' : '🔑 열쇠는 다 찾았다 → ⚡ 발전기로!', '#ffd966', 1600);
  p.it.fl--; G.navUntil = G.t + 12; tone(880, 0.08, 'square', 0.03); setTimeout(() => tone(1320, 0.1, 'square', 0.03), 110); toast('🧭 내비 켬 — 가장 가까운 열쇠 방향 (12초)', '#5dff8a', 1600);
}
function useDecoy() {
  const p = G.p; if (!p.it.dc) return; p.it.dc--;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); let x = p.x, z = p.z; for (let i = 0; i < 20; i++) { const nx = x + fx * 0.4, nz = z + fz * 0.4; if (isWall(nx, nz)) break; x = nx; z = nz; }
  // 잘 보이게: 폰이 포물선으로 날아가 떨어지고, 파란 불빛·퍼지는 링·벽 너머로도 보이는 📱 표시·미니맵 점
  const { grp, ph, lt, ring, tag } = decoyKit(); lt.intensity = 4; ph.rotation.set(0, 0, 0); ph.position.set(0, 0, 0); ring.scale.setScalar(1); ring.material.opacity = 0.8; tag.material.opacity = 1;
  const from = { x: p.x - Math.sin(p.yaw) * 0.4, z: p.z - Math.cos(p.yaw) * 0.4 };
  grp.position.set(from.x, 1.3, from.z); ring.visible = false; tag.visible = false;
  G.decoy = { x, z, until: G.t + 9.6, mesh: grp, ph, lt, ring, tag, from, t0: G.t, ringT: 0.6, landed: false };
  toast('📱 미끼 폰을 던졌다! 대표님이 소리 쪽으로 간다', '#7bd389', 2200);
}
// 조명 수가 바뀌면 three.js 가 모든 재질 셰이더를 다시 만들어 1~2초 멈춤 → 미끼 조명·재질은 게임 시작 때 한 벌 만들어 두고 켜고 끄기만
function decoyKit() {
  if (G.dk && G.dk.grp.parent === G.world) return G.dk;
  const grp = new THREE.Group(); G.world.add(grp);
  const ph = itemMesh('dc'); ph.scale.setScalar(2.2); grp.add(ph);
  const lt = new THREE.PointLight(0x55bbff, 0, 5, 1.6); lt.position.y = 0.3; grp.add(lt);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 40), new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; grp.add(ring);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: ctex(128, 128, (c) => { c.fillStyle = 'rgba(20,60,110,.85)'; c.beginPath(); c.arc(64, 64, 58, 0, 7); c.fill(); c.strokeStyle = '#8fd4ff'; c.lineWidth = 6; c.stroke(); c.font = '70px "Segoe UI Emoji"'; c.textAlign = 'center'; c.fillText('📱', 64, 88); }), depthTest: false, transparent: true }));
  tag.scale.set(0.55, 0.55, 1); tag.position.y = 1.3; tag.renderOrder = 9; grp.add(tag);
  grp.position.set(0, -60, 0);   // 평소엔 바닥 아래 숨김(보이는 상태 유지 → 셰이더 미리 만들어 둠)
  return (G.dk = { grp, ph, lt, ring, tag });
}
function decoyOff(dc) { dc.lt.intensity = 0; dc.mesh.position.set(0, -60, 0); dc.ring.visible = dc.tag.visible = true; dc.tag.material.opacity = 1; }
// 게임 시작 때 한 번: 나중에 생길 조명(미끼·내비·점프스케어)을 미리 넣고 셰이더를 미리 만들어 둠
function prewarm() {
  if (G.area === 'maze' && G.warmW !== G.world) { G.warmW = G.world; try { renderer.compile(scene, cam); } catch {} }   // 지하에 처음 들어갈 때 한 번 더(1층에선 지하가 숨겨져 있어서)
  if (G.navLt && G.navLt.parent === scene && G.dk && G.dk.grp.parent === G.world) return;
  if (!G.navLt || G.navLt.parent !== scene) { G.navLt = G.navLt || new THREE.PointLight(0xffd84a, 0, 3.5, 1.5); scene.add(G.navLt); }
  G.scareLight = G.scareLight || new THREE.PointLight(0xff2a14, 0, 4, 1.5); scene.add(G.scareLight);
  if (G.world) decoyKit();
  try { renderer.compile(scene, cam); } catch {}
}
function whiteFlash() { const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:5;pointer-events:none;transition:opacity 1.2s'; document.body.appendChild(f); requestAnimationFrame(() => requestAnimationFrame(() => (f.style.opacity = 0))); setTimeout(() => f.remove(), 1300); }

// ───────── 대표님 AI
function makeNoise(x, z, r, force) { if (CO && !CO.host) return coSend({ t: 'noise', x: r2(x), z: r2(z), r, force: force ? 1 : 0 }); if (G.bosses && !makeNoise.in) { makeNoise.in = 1; const keep = G.b; for (const o of G.bosses) { G.b = o.b; makeNoise(x, z, r, force); } G.b = keep; makeNoise.in = 0; return; } const b = G.b; if (b.mode === 'chase' && !force) return; if (Math.hypot(b.x - x, b.z - z) <= r) { b.mode = 'noise'; b.tgt = [cell(x), cell(z)]; b.path = []; b.repath = 0; b.noiseUntil = G.t + 9; } }
function alertBoss(x, z) { if (CO && !CO.host) return coSend({ t: 'alert', x: r2(x), z: r2(z) }); const b = G.b; b.mode = 'chase'; b.lastSeen = G.t; b.seenX = x; b.seenZ = z; b.path = []; b.repath = 0; }
function pathTo(b, tx, ty) {
  const g = G.map, sx = cell(b.x), sy = cell(b.z), d = bfs(g, tx, ty, (x, y) => G.safe.has(y * W + x));
  if (d[sy][sx] < 0) return [];
  const path = []; let x = sx, y = sy;
  while (d[y][x] > 0 && path.length < 200) { const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).find(([nx, ny]) => d[ny] && d[ny][nx] === d[y][x] - 1); if (!n) break; [x, y] = n; path.push(n); }
  return path;
}
function randomFloor() { for (let i = 0; i < 200; i++) { const x = 1 + ((rnd() * (W - 2)) | 0), y = 1 + ((rnd() * (H - 2)) | 0); if (G.map[y][x] === 0 && !G.safe.has(y * W + x)) return [x, y]; } return [cell(G.b.x), cell(G.b.z)]; }
function bossTick(dt) {
  const b = G.b, p = G.p, B = G.boss;
  if (b.pause > 0) { b.pause -= dt; B.update(dt, 0, 'idle', G.t); return; }
  if (b.stun > 0) { b.stun -= dt; B.update(dt, 0, 'idle', G.t); B.group.rotation.z = Math.sin(G.t * 6) * 0.05; return; }
  B.group.rotation.z = 0;
  const d = Math.hypot(b.x - p.x, b.z - p.z), hidden = p.hide >= 0, safe = inSafe(p.x, p.z);
  // 시야: 손전등 켬 16 · (시험용 lit) 14 · 그냥 어둠 7.9 · 정전 중 2.2 (어두운 데서 불 끄고 있으면 옆을 지나쳐도 못 봄)
  const vr = (p.flash ? 16 : G.lit > 0 ? 14 : G.dark > 0 ? 2.2 : 7.9) * DF.vis * CO_VIS;   // 평소(손전등 끔) 보통 7.5m = 2.5칸
  const sees = !hidden && !safe && b.mode !== 'inspect' && b.mode !== 'guard' && G.t - (p.leftAt || 0) > 1.0 && d < vr && los(b.x, b.z, p.x, p.z) && (b.mode === 'chase' || d < Math.min(vr, 3) || facingDot(b, p) > 0.25);
  if (sees) { if (b.mode !== 'chase') { if (CO && G.p.remote) coAlarm(G.p); tone(150, 0.5, 'sawtooth', 0.06, 90); shout('도망가세요!!', '#ff1f1f', 2200, '"' + pickR(LINES) + '" — 캐비닛에 숨거나 흰 선 안으로!'); } b.mode = 'chase'; b.lastSeen = G.t; b.seenX = p.x; b.seenZ = p.z; }
  else if (b.mode === 'chase' && (G.t - b.lastSeen > 5 || safe)) { b.mode = 'search'; b.tgt = [cell(b.seenX), cell(b.seenZ)]; b.path = []; b.repath = 0; b.searchUntil = G.t + 8; }
  if (!hidden && !safe && b.mode !== 'chase') { const run = p.running; if (run && d < 10) makeNoise(p.x, p.z, 10); }
  // 캐비닛 열어 보기(진행 중)
  if (b.mode === 'inspect') return inspectTick(dt, d);
  if (b.mode === 'guard') return guardTick(dt, d);
  // 숨는 걸 봤으면 → 무조건 그 캐비닛 앞으로 와서 틈을 들여다봄 (여는 건 낮은 확률)
  if (hidden && !G.fin && b.mode !== 'guard' && b.mode !== 'hunt') { const q = G.cabs[p.hide]; if (q.seenHide && !q.stared) { q.stared = 1; q.passAt = G.t;
    b.prevMode = 'search'; b.mode = 'inspect'; b.insp = { q, t0: -1, stare: rr(2.6, 3.6), open: rnd() < 0.2 * DF.insp * CO_INS }; b.path = []; return; } }
  // 지나가다 근처 캐비닛을 확률로 들여다봄(대부분 열어 봄)
  if (b.mode !== 'chase' && b.mode !== 'hunt') for (const q of G.cabs) {
    if (G.t - q.passAt < 20) continue; const dq = Math.hypot(q.cx - b.x, q.cz - b.z); if (dq > 2.6) continue;
    q.passAt = G.t; const mine = G.cabs[p.hide] === q;
    const pr = (b.mode === 'search' || b.mode === 'noise' ? 0.45 : 0.18) * DF.insp * CO_INS;
    if (rnd() < pr) { b.prevMode = b.mode === 'look' ? 'patrol' : b.mode; b.mode = 'inspect'; b.insp = { q, t0: -1, stare: mine ? rr(1.2, 2.0) : 0.4, open: true }; b.path = []; return; }
  }
  // 두리번거리기
  if (b.mode === 'look') {
    if (G.t > b.lookUntil) { if (b.afterLook === 'hallInspect') { b.prevMode = 'guard'; b.mode = 'inspect'; b.insp = { q: pickHallCab(), t0: -1 }; return; } b.mode = b.afterLook || 'patrol'; b.path = []; b.repath = 0; }
    else { b.yaw = b.lookBase + Math.sin((G.t - b.lookT0) * 1.5) * 1.3; B.group.rotation.y = lerpAngle(B.group.rotation.y, b.yaw, Math.min(1, dt * 5)); B.update(dt, 0, 'idle', G.t); B.head.rotation.y = Math.sin((G.t - b.lookT0) * 2.3) * 0.7;
      if (!hidden && !safe && d < 0.95 && b.stun <= 0) bossCatch(pickR(LINES)); return; }
  }
  B.head.rotation.y = 0;
  // 목표 정하기
  b.repath -= dt;
  if (b.repath <= 0) {
    b.repath = b.mode === 'chase' ? 0.35 : 1.0;
    if (b.mode === 'chase') b.path = pathTo(b, cell(p.x), cell(p.z));
    else if (b.mode === 'hunt') { if (!b.path.length && cell(b.x) === G.exit.x && cell(b.z) === G.exit.y) startLook(b, 2.6, 'hallInspect'); else if (!b.path.length) b.path = pathTo(b, G.exit.x, G.exit.y); }
    else if (b.mode === 'search' || b.mode === 'noise') {
      if ((b.mode === 'search' && G.t > b.searchUntil) || (b.mode === 'noise' && G.t > b.noiseUntil)) { b.mode = 'patrol'; b.path = []; }
      else if (!b.path.length && cell(b.x) === b.tgt[0] && cell(b.z) === b.tgt[1]) startLook(b, rr(3, 4.5), 'patrol');   // 소리 난 곳에 와서 멈춰 두리번
      else if (!b.path.length) b.path = pathTo(b, b.tgt[0], b.tgt[1]);
    }
    if (b.mode === 'patrol' && !b.path.length) { if (rnd() < 0.35) startLook(b, rr(2, 3.5), 'patrol'); else { const [tx, ty] = randomFloor(); b.path = pathTo(b, tx, ty); } }
  }
  const kf = 1 + 0.06 * Math.min(4, p.keys + p.slots);   // 열쇠 하나 찾을 때마다 6%씩 빨라짐 → 4개면 달려도 겨우 비슷
  const sp = (b.mode === 'chase' || b.mode === 'hunt' ? B_CHASE : b.mode === 'patrol' ? B_PATROL : B_SEARCH) * kf * CO_SP;
  let tx, tz;
  if (b.mode === 'chase' && d < CS * 1.1 && los(b.x, b.z, p.x, p.z) && !safe) { tx = p.x; tz = p.z; }
  else if (b.path.length) { tx = cc(b.path[0][0]); tz = cc(b.path[0][1]); if (Math.hypot(tx - b.x, tz - b.z) < 0.25) { b.path.shift(); } }
  let moved = 0;
  if (tx != null) {
    const dx = tx - b.x, dz = tz - b.z, dd = Math.hypot(dx, dz);
    if (dd > 0.01) { const st = Math.min(dd, sp * dt), nx = b.x + dx / dd * st, nz = b.z + dz / dd * st; if (!inSafe(nx, nz)) { b.x = nx; b.z = nz; moved = sp; } b.yaw = Math.atan2(dx, dz); }
  } else if (b.mode === 'search' || b.mode === 'noise') { b.yaw += dt * 1.2; }
  b.speed = moved;
  B.group.position.set(b.x, 0, b.z); B.group.rotation.y = lerpAngle(B.group.rotation.y, b.yaw, Math.min(1, dt * 8));
  B.update(dt, moved, b.mode === 'chase' ? 'chase' : 'walk', G.t);
  // 발소리 (거리·방향)
  if (moved) { b.stepT -= dt; if (b.stepT <= 0) { b.stepT = b.mode === 'chase' || b.mode === 'hunt' ? 0.3 : 0.5; if (d < 24) S.step(clamp(0.35 / (1 + d * 0.35), 0.01, 0.3), panOf(b.x, b.z)); } }
  if (!hidden && !safe && d < 0.95 && b.stun <= 0) bossCatch(pickR(LINES));
}
function startLook(b, dur, after) { b.mode = 'look'; b.lookT0 = G.t; b.lookUntil = G.t + dur; b.lookBase = b.yaw; b.afterLook = after; b.path = []; tone(90, 0.6, 'sine', 0.05, 70, panOf(b.x, b.z)); }
function inspectTick(dt, d) {
  const b = G.b, B = G.boss, I = b.insp, q = I.q, p = G.p, ST = I.stare ?? 0.4, OP = I.open ?? true;
  const near = ST > 1 ? 1.45 : 1.05;   // 쳐다볼 땐 틈 바로 앞까지 얼굴을 들이댐
  const fx = q.cx + q.face[0] * near, fz = q.cz + q.face[1] * near, dx = fx - b.x, dz = fz - b.z, dd = Math.hypot(dx, dz);
  if (I.t0 < 0) {   // 캐비닛 앞으로 걸어감
    if (dd > 0.08) { const st = Math.min(dd, B_PATROL * 0.8 * dt); b.x += dx / dd * st; b.z += dz / dd * st; b.yaw = Math.atan2(dx, dz); B.update(dt, B_PATROL * 0.8, 'walk', G.t); }
    else { I.t0 = G.t; b.yaw = Math.atan2(-q.face[0], -q.face[1]); if (G.cabs[p.hide] === q && ST > 1) { S.heart(0.3); shake(0.1); } }
  } else {
    const t = G.t - I.t0, mine = G.cabs[p.hide] === q;
    if (t < ST) {   // 틈을 뚫어지게 쳐다봄
      B.update(dt, 0, 'stare', G.t); q.hinge.rotation.y = 0;
      if (mine) { G.heartT = (G.heartT || 0) - dt; if (G.heartT <= 0) { G.heartT = 0.42; S.heart(0.28); } if (!I.said && t > ST * 0.45) { I.said = 1; tone(110, 0.4, 'sawtooth', 0.03, 80); toast('"…거기 누구 있나?"', '#ff9a3d', 1500); } }
    } else if (!OP) {   // 그냥 돌아감
      if (!I.done) { I.done = 1; if (mine) toast('…휴, 지나갔다', '#9fe0b0', 1600); }
      b.mode = 'search'; b.searchUntil = G.t + 4; b.tgt = randomFloor(); b.path = []; b.repath = 0; b.insp = null;
    } else {
      const u = t - ST;
      B.update(dt, 0, u < 1.6 ? 'lean' : 'idle', G.t);
      const open = u < 0.15 ? 0 : u < 0.5 ? (u - 0.15) / 0.35 : u < 1.6 ? 1 : Math.max(0, 1 - (u - 1.6) / 0.3);
      q.hinge.rotation.y = -open * 1.8;
      if (u > 0.15 && !I.snd) { I.snd = 1; S.creak(panOf(q.cx, q.cz)); }
      if (u > 0.5 && mine) { q.hinge.rotation.y = -1.8; return bossCatch('여기 있었네?'); }
      if (u > 1.9) { q.hinge.rotation.y = 0; S.thud(0.15, panOf(q.cx, q.cz)); b.mode = b.prevMode || 'patrol'; if (b.mode === 'inspect') b.mode = 'patrol'; b.path = []; b.repath = 0; b.insp = null; }
    }
  }
  B.group.position.set(b.x, 0, b.z); B.group.rotation.y = lerpAngle(B.group.rotation.y, b.yaw, Math.min(1, dt * 8));
}
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
function facingDot(b, p) { const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1; return (dx * fx + dz * fz) / d; }
function panOf(x, z) { const p = G.p, rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1; return (dx * rx + dz * rz) / d; }

// ───────── 잡힘(점프스케어)
const sc = $('scare'), sg = sc.getContext('2d');
function sizeScare() { sc.width = innerWidth; sc.height = innerHeight; }
sizeScare();
function caught(line, final = false, after) { if (G.pad != null) { G.pad = null; $('pad').classList.add('hide'); }
  if (G.scareT > 0) return;
  toast('', '#fff', 1); $('slit').classList.remove('on');
  const cB = G.boss, cb = G.b; G.scareBoss = cB;
  G.scareT = SCARE; G.scareLine = line; G.scareAfter = after || (() => {
    const p = G.p; p.lives--;
    if (p.lives <= 0) return CO ? coDie() : endGame(false, '대표님한테 잡혔다… 오늘은 야근 확정');
    if (p.hide >= 0) { p.hide = -1; $('slit').classList.remove('on'); }
    for (const q of G.cabs) q.hinge.rotation.y = 0; Object.assign(p, { x: cc(2), z: cc(2) }); const [bx, by] = randomFloor();
    G.world.add(cB.group); Object.assign(cb, { x: cc(bx), z: cc(by), mode: 'patrol', path: [], pause: 4, insp: null });
    if (G.fin) { G.fin = null; G.dark = 0; G.darkNext = G.t + 30; setDisp('B1'); G.stair.light.intensity = 2.5; }
    toast(`❤️ 목숨 ${p.lives}개 남음\n시작 구역에서 다시${p.slots >= 4 ? ' · 열쇠는 꽂혀 있어요' : ''}`, '#ff6b6b', 2800);
  });
  // 3D 점프스케어: 대표님 모델을 카메라 바로 앞으로 — 캐비닛 안이면 문이 열린 그 자리에서 덮침
  const B = G.boss; scene.add(B.group); B.group.visible = true; B.group.rotation.set(0, 0, 0);
  G.scareCam = { pos: cam.position.clone(), rot: cam.rotation.clone() }; G.scareCam.rot.x = 0; G.scareCam.rot.z = 0;
  G.scareHid = (G.props || []).filter(q => q.grp && q.grp.visible && Math.hypot(q.cx - cam.position.x, q.cz - cam.position.z) < 2.4); for (const q of G.scareHid) q.grp.visible = false;   // 얼굴을 가리는 가구는 잠깐 숨김
  { const hq = G.p.hide >= 0 ? G.cabs[G.p.hide] : G.p.rHide; if (hq) { G.scareCam.pos.set(hq.cx + hq.face[0] * 0.75, 1.62, hq.cz + hq.face[1] * 0.75); G.scareCam.rot.set(0, Math.atan2(-hq.face[0], -hq.face[1]), 0); if (hq.hinge) { hq.hinge.visible = true; hq.hinge.rotation.y = -1.8; } } }   // 캐비닛 안이면 문 밖으로 끌려 나온 시점(틀이 화면 가리지 않게)
  if (G.p.hide >= 0) { const q = G.cabs[G.p.hide]; q.hinge.rotation.y = -1.8; }
  $('slit').classList.remove('on'); G.scareLight = G.scareLight || new THREE.PointLight(0xff2a14, 0, 4, 1.5); scene.add(G.scareLight);
  S.scream(); S.boom(); shake(0.5);
}
const SCARE = 2.0;
function scareTick(dt) {
  const k = 1 - G.scareT / SCARE, B = G.boss, c = G.scareCam;
  cam.position.copy(c.pos); cam.rotation.copy(c.rot); if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }   // 점프스케어 동안 망원(얼굴 크게)
  const fx = -Math.sin(c.rot.y), fz = -Math.cos(c.rot.y);
  const lunge = k < 0.1 ? lerp(2.6, 0.34, k / 0.1) : 0.34 + Math.sin(G.t * 40) * 0.01;   // 얼굴이 화면을 꽉 채우게   // 0.2초 만에 얼굴이 코앞으로
  const jit = k < 0.6 ? 0.03 : 0.01;
  B.group.position.set(0, 0, 0); B.group.rotation.set(0, Math.atan2(-fx, -fz), 0);
  B.update(dt, 4, 'chase', G.t); B.head.rotation.z = Math.sin(G.t * 30) * 0.08; B.head.rotation.x = -0.38;   // 고개 들어 정면 응시
  // 얼굴 가운데가 카메라 눈높이·정면 lunge 거리에 오도록 몸 전체를 옮김(키·숙임과 상관없이 얼굴이 화면 가운데)
  B.group.updateMatrixWorld(true); const fc = B.head.localToWorld(new THREE.Vector3(0, 0.28, 0.12));
  B.group.position.set(c.pos.x + fx * lunge - fc.x + (Math.random() - 0.5) * jit, c.pos.y - 0.03 - fc.y + (Math.random() - 0.5) * jit, c.pos.z + fz * lunge - fc.z);
  // 컷씬은 항상 화면 정가운데: 두 눈 가운데를 정확히 바라봄
  { const em = new THREE.Vector3(); if (B.eyes && B.eyes.length === 2) { const a = B.eyes[0].getWorldPosition(new THREE.Vector3()), b2 = B.eyes[1].getWorldPosition(new THREE.Vector3()); em.copy(a).add(b2).multiplyScalar(0.5); } else B.head.localToWorld(em.set(0, 0.28, 0.12)); cam.lookAt(em); }
  G.scareLight.intensity = 3.5 + Math.random() * 2; G.scareLight.distance = 3; G.scareLight.position.set(c.pos.x + fx * 0.2, c.pos.y - 0.45, c.pos.z + fz * 0.2);   // 아래에서 붉게 비춤
  hemi.intensity = 0.02; flash.intensity = 0;
  cam.position.x += (Math.random() - 0.5) * 0.08 * (1 - k); cam.position.y += (Math.random() - 0.5) * 0.08 * (1 - k); cam.rotation.z = Math.sin(G.t * 50) * 0.03 * (1 - k);
  $('red').style.opacity = ((G.t * 14) | 0) % 2 ? 0.9 : 0.5;
  $('big').textContent = G.scareLine; $('big').style.transform = `translateX(-50%) translateY(-13vh) rotate(${Math.sin(G.t * 40) * 2}deg)`;
}
function scareEnd() { cam.fov = SET.fov; cam.updateProjectionMatrix(); for (const q of G.scareHid || []) q.grp.visible = true; G.scareHid = null; G.scareLight.intensity = 0; $('big').textContent = ''; $('big').style.transform = 'translateX(-50%)'; $('red').style.opacity = 0; cam.rotation.z = 0; }

// ───────── 마지막(한 공간에서 이어짐): 엘리베이터 호출 → 정전·대표님 달려옴 → 옆 캐비닛에 숨기 → 대표님이 하나 열어 봄(1/3) → 엘리베이터 앞을 지킴 → 비상계단으로
function setDisp(txt, col = '#ff4040') { const g2 = G.dispC.getContext('2d'); g2.fillStyle = '#080808'; g2.fillRect(0, 0, 128, 48); g2.fillStyle = col; g2.font = '900 34px monospace'; g2.textAlign = 'center'; g2.fillText(txt, 64, 37); G.dispT.needsUpdate = true; }
function finaleTick() {}   // (예전 흐름) — 새 흐름은 elevTick/roomTick
function pickHallCab() { return G.hallCabs.length ? G.hallCabs[(Math.random() * G.hallCabs.length) | 0] : G.cabs[0]; }   // 셋 중 하나 = 1/3
function guardTick(dt, d) {
  const b = G.b, B = G.boss, e = G.exit, p = G.p;
  const fx = G.exitMesh.position.x - e.dx * 1.0, fz = G.exitMesh.position.z - e.dy * 1.0, dx = fx - b.x, dz = fz - b.z, dd = Math.hypot(dx, dz);
  if (dd > 0.1) { const st = Math.min(dd, B_PATROL * dt); b.x += dx / dd * st; b.z += dz / dd * st; b.yaw = Math.atan2(dx, dz); B.update(dt, B_PATROL, 'walk', G.t); }
  else { b.yaw = Math.atan2(e.dx, e.dy); B.update(dt, 0, 'idle', G.t); B.head.rotation.y = Math.sin(G.t * 0.8) * 0.5; }   // 엘리베이터 쪽을 보며 가끔 고개만
  B.group.position.set(b.x, 0, b.z); B.group.rotation.y = lerpAngle(B.group.rotation.y, b.yaw, Math.min(1, dt * 6));
  // 지키는 중엔 아주 가까이(달리면 조금 더) 와야 눈치챔
  const front = facingDot(b, p) > 0.55, graceful = G.t - (p.leftAt || 0) < 2.0;   // 엘베 쪽을 보는 동안 등 뒤로 조용히 지나가면 못 봄, 캐비닛에서 막 나온 1.2초는 봐줌
  if (p.hide < 0 && !graceful && ((front && d < 2.0) || (p.running && d < 2.8)) && los(b.x, b.z, p.x, p.z)) { b.mode = 'chase'; b.lastSeen = G.t; shout('도망가세요!!', '#ff1f1f', 2000, '"거기 있었나!!" — 비상계단까지 뛰어!'); }
}
// ───────── (예전) 캐비닛 고르기 방 → 숨기 → 추격
const ROOM = new THREE.Vector3(0, 0, -200), RUNZ = -400;
function startPick() {
  G.phase = 'pick'; G.world.visible = false; G.p.hide = -1; $('slit').classList.remove('on');
  const R = new THREE.Group(); R.position.copy(ROOM); scene.add(R); G.room = R;
  const wallM = new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.9 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), new THREE.MeshStandardMaterial({ map: T.floor, roughness: 1 })); fl.rotation.x = -Math.PI / 2; R.add(fl);
  const back = new THREE.Mesh(new THREE.BoxGeometry(16, WH, 0.3), wallM); back.position.set(0, WH / 2, -4.6); R.add(back);
  const front = back.clone(); front.position.z = 5.5; R.add(front);
  for (const s of [-1, 1]) { const sw = new THREE.Mesh(new THREE.BoxGeometry(0.3, WH, 12), wallM); sw.position.set(s * 8, WH / 2, 0); R.add(sw); }
  const lamp = new THREE.PointLight(0xf0f2f6, 8, 14, 1.6); lamp.position.set(0, 2.9, 1); R.add(lamp); G.roomLamp = lamp;
  G.rcabs = [-3.2, 0, 3.2].map(x => { const g = new THREE.Group(); g.position.set(x, 0, -4.05); R.add(g);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.3, 0.8), new THREE.MeshStandardMaterial({ map: T.metal, roughness: 0.5, metalness: 0.4, side: THREE.BackSide })); body.position.y = 1.15; g.add(body);
    const hinge = new THREE.Group(); hinge.position.set(-0.7, 1.15, 0.41); g.add(hinge);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.3, 0.05), new THREE.MeshStandardMaterial({ map: T.metal, roughness: 0.5, metalness: 0.4 })); door.position.x = 0.7; hinge.add(door);
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: ctex(64, 64, (g2) => { g2.fillStyle = '#ffd966'; g2.fillRect(0, 0, 64, 64); g2.fillStyle = '#222'; g2.font = '900 48px sans-serif'; g2.textAlign = 'center'; g2.fillText(String([-3.2, 0, 3.2].indexOf(x) + 1), 32, 50); }) })); num.position.set(0.7, 0.75, 0.03); hinge.add(num);
    return { g, hinge, x }; });
  G.boss.group.removeFromParent(); R.add(G.boss.group); G.boss.group.position.set(-11, 0, 1.5); G.boss.group.visible = false;
  cam.position.set(ROOM.x, 1.7, ROOM.z + 4.2); G.p.yaw = 0; G.p.pitch = -0.08;
  G.pickSel = null; G.pickEnd = G.t + 5; $('pick').classList.remove('hide'); updPick();
  S.thud(0.4); tone(110, 0.9, 'sawtooth', 0.07, 55); toast('', '#fff', 1);
  if (document.pointerLockElement) document.exitPointerLock();
}
function choose(i) { if (G.phase !== 'pick') return; G.pickSel = i; S.beep(); updPick(); }
function updPick() { document.querySelectorAll('#pickbtns button').forEach((b, i) => b.classList.toggle('on', G.pickSel === i)); $('pickt').textContent = Math.max(0, Math.ceil(G.pickEnd - G.t)); }
function startPeek() {
  $('pick').classList.add('hide'); if (G.pickSel == null) G.pickSel = (rnd() * 3) | 0;
  G.phase = 'peek'; G.peekT0 = G.t; G.bossCab = (Math.random() * 3) | 0;   // 대표님이 열 캐비닛: 고른 것과 상관없이 1/3
  G.caughtCab = G.bossCab === G.pickSel; G.boss.group.visible = true; G.fs = {};
  const c = G.rcabs[G.pickSel]; cam.position.set(ROOM.x + c.x, 1.62, ROOM.z - 4.05 + 0.05); G.p.yaw = Math.PI; G.p.pitch = 0;
  G.p.yaw = 0; // 카메라는 캐비닛 안에서 바깥(+z)을 봄 → 회전 0은 -z라서 π
  G.p.yaw = Math.PI;
  $('slit').classList.add('on'); G.roomLamp.intensity = 2.5;
}
const once = (k, fn) => { if (!G.fs[k]) { G.fs[k] = 1; fn(); } };
function peekTick(dt) {
  const t = G.t - G.peekT0, B = G.boss, my = G.rcabs[G.pickSel], tgt = G.rcabs[G.bossCab], bg = B.group;
  if (t < 1.8) $('toast').textContent = '🤫 숨을 죽이세요…';
  [[0.7, 0.14], [1.35, 0.2], [1.95, 0.3], [2.5, 0.4]].forEach(([at, v], i) => { if (t > at) once('s' + i, () => S.thud(v, -0.6)); });
  let mode = 'walk', sp = 0;
  if (t < 2.2) { bg.position.set(-11, 0, 1.5); }
  else if (t < 3.2) { const k = (t - 2.2) / 1.0; bg.position.set(lerp(-9, my.x, k), 0, 1.4); bg.rotation.y = Math.PI / 2; sp = 3.2; $('toast').textContent = ''; }
  else if (t < 4.4) { bg.position.set(my.x + Math.sin(t * 2) * 0.3, 0, 1.4); bg.rotation.y = Math.PI; mode = 'lean'; }
  else if (t < 4.9) { const k = (t - 4.4) / 0.5; bg.position.set(lerp(my.x, tgt.x, k), 0, lerp(1.4, 1.0, k)); bg.rotation.y = Math.PI; sp = 2.5; }
  else { bg.position.set(tgt.x, 0, 1.0); bg.rotation.y = Math.PI; mode = 'lean'; once('open', () => S.creak(G.caughtCab ? 0 : clamp((tgt.x - my.x) / 3, -1, 1))); tgt.hinge.rotation.y = -Math.min(1.9, (t - 4.9) / 0.45 * 1.9) * (t < 6.1 || G.caughtCab ? 1 : Math.max(0, 1 - (t - 6.1) / 0.25)); }
  B.update(dt, sp, mode, G.t);
  if (G.caughtCab) {
    if (t > 4.9) $('slit').classList.remove('on');
    if (t > 5.35) once('scare', () => caught(pickR(LINES), true, () => endGame(false, '캐비닛에서 잡혔다… (1/3 확률에 걸림)')));
  } else {
    if (t > 6.1) once('slam', () => { S.thud(0.5, clamp((tgt.x - my.x) / 3, -1, 1)); });
    if (t > 4.9 && t < 6.2) $('toast').textContent = tgt.x < my.x ? '◀ 옆 캐비닛이 열린다…' : '옆 캐비닛이 열린다… ▶';
    if (t > 6.2) { $('toast').style.color = '#7bd389'; $('toast').textContent = '…살았다!'; }
    if (t > 7.4) { $('toast').textContent = ''; $('toast').style.color = '#fff'; startChase(); }
  }
}

// ═════════ 마지막(새 흐름) ═════════
// 발전기에 열쇠 4개 → 전기 → 엘리베이터(비번) → 문이 닫히는 사이 대표님이 달려오다 못 탈 걸 알고 옆 비상계단으로
// → 1층 엘리베이터 홀(대표님은 비상계단으로 따라 올라옴): 비상계단 문·복도 문(도어락) 잠김 + 캐비닛 N개 → 8초 안에 숨기
// → 대표님이 비상계단 문 열고 들어와 두리번 → 캐비닛 하나 열어 봄(1/N) → 엘리베이터 안을 살피는 사이 도어락 초록 → 복도로 탈출 → 추격
const HIDE_T = 8;
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
function startGen() {
  G.genOn = true; const g = G.gen, a = ac();
  S.boom(); tone(38, 1.8, 'sawtooth', 0.12, 75); setTimeout(() => noise(1.4, 0.1, 300), 250);
  { const o = a.createOscillator(), o2 = a.createOscillator(), lp = a.createBiquadFilter(), gn = a.createGain(); o.type = 'sawtooth'; o.frequency.value = 48; o2.type = 'square'; o2.frequency.value = 24.5; lp.type = 'lowpass'; lp.frequency.value = 220; gn.gain.value = 0; o.connect(lp); o2.connect(lp); lp.connect(gn).connect(master); o.start(); o2.start(); G.genHum = gn; }
  g.lamp.material.color.set(0x3dff6a); g.glow.color.set(0x9dffb0); g.glow.intensity = 3;
  G.dark = 0; G.darkNext = 1e9; setDisp('B1', '#7bd389'); if (G.exitLight) G.exitLight.intensity = 7;
  makeNoise(g.cx, g.cz, 24, true);   // 발전기 소리 듣고 대표님이 몰려옴
  shout('⚡ 발전기 가동!', '#ffd23a', 3400, '엘리베이터에 전기가 들어왔다 — 소리 듣고 대표님이 온다! 🛗 엘리베이터로');
}
// 엘리베이터 칸(안쪽에서 보이는 벽·바닥·천장 + 미닫이 문 2짝). 로컬 +z = 칸 안쪽
function makeCar() {
  const c = new THREE.Group(), mm = new THREE.MeshStandardMaterial({ color: 0x8f979f, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide });
  const pl = (w, h, x, y, z, rx, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mm); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); c.add(m); return m; };
  pl(1.8, 2.6, -1.0, 1.3, 0.9, 0, Math.PI / 2); pl(1.8, 2.6, 1.0, 1.3, 0.9, 0, -Math.PI / 2); pl(2.0, 2.6, 0, 1.3, 1.8, 0, Math.PI);
  const fl = pl(2.0, 1.8, 0, 0.006, 0.9, -Math.PI / 2, 0); fl.material = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.8, side: THREE.DoubleSide }); pl(2.0, 1.8, 0, 2.6, 0.9, Math.PI / 2, 0);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 0.05), mm); rail.position.set(0, 0.95, 1.74); c.add(rail);
  const dm = new THREE.MeshStandardMaterial({ color: 0xc3c9d0, metalness: 0.5, roughness: 0.6 });   // 덜 반짝(조명 번짐 방지)
  const dl = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.6, 0.05), dm), dr = dl.clone(); dl.position.set(-1.5, 1.3, 0.06); dr.position.set(1.5, 1.3, 0.06); c.add(dl, dr);
  const bp = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.5), new THREE.MeshBasicMaterial({ map: ctex(44, 100, (g2) => { g2.fillStyle = '#1a1a1a'; g2.fillRect(0, 0, 44, 100); ['1', 'B1', 'B2'].forEach((t, i) => { g2.fillStyle = i === 0 ? '#ffd23a' : '#777'; g2.beginPath(); g2.arc(22, 20 + i * 30, 10, 0, 7); g2.fill(); g2.fillStyle = '#000'; g2.font = '900 10px sans-serif'; g2.textAlign = 'center'; g2.fillText(t, 22, 24 + i * 30); }); }) }));
  bp.position.set(0.985, 1.25, 0.35); bp.rotation.y = -Math.PI / 2; c.add(bp);
  const lt = new THREE.PointLight(0xfff1d6, 2.6, 5, 2); lt.position.set(0, 2.4, 1.0); c.add(lt);
  c.userData = { dl, dr, lt }; return c;
}
const carDoors = (c, k) => { c.userData.dl.position.x = lerp(-1.5, -0.5, k); c.userData.dr.position.x = lerp(1.5, 0.5, k); };   // k: 0 열림 → 1 닫힘
function walkTo(b, B, tx, tz, sp, dt, anim = 'chase') { const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz); if (d > 0.05) { const st = Math.min(d, sp * dt); b.x += dx / d * st; b.z += dz / d * st; b.yaw = Math.atan2(dx, dz); B.update(dt, sp, anim, G.t); } else B.update(dt, 0, 'idle', G.t);
  B.group.position.set(b.x - (B.group.parent === G.room ? RM.ox : 0), 0, b.z - (B.group.parent === G.room ? RM.oz : 0)); B.group.rotation.y = lerpAngle(B.group.rotation.y, b.yaw, Math.min(1, dt * 10)); return d; }
// 엘리베이터 컷씬 전용 세트(12/21 재작업): 엘리베이터 앞 로비 + 긴 복도, 왼쪽에 비상구 문(초록 비상구 그림).
// 대표님이 복도 끝에서 전력으로 달려오다 → 문이 닫히는 걸 보고(아슬아슬하게 못 탈 것 같아) → 왼쪽 비상구로 방향을 꺾어 뛰어듦
const EL = { ox: 0, oz: -400 };
function exitPicto() {   // 비상구 픽토그램(초록 바탕 + 문으로 뛰어가는 사람 + «비상구»)
  return ctex(256, 128, (c) => {
    c.fillStyle = '#07913f'; c.fillRect(0, 0, 256, 128); c.strokeStyle = '#e9fff1'; c.lineWidth = 5; c.strokeRect(5, 5, 246, 118);
    c.fillStyle = '#fff'; c.fillRect(22, 18, 46, 92); c.fillStyle = '#07913f'; c.fillRect(30, 26, 30, 84);   // 문
    c.fillStyle = '#fff'; c.beginPath(); c.arc(104, 30, 11, 0, Math.PI * 2); c.fill();   // 머리
    c.strokeStyle = '#fff'; c.lineCap = 'round'; c.lineWidth = 11;
    c.beginPath(); c.moveTo(100, 44); c.lineTo(92, 76); c.stroke();                       // 몸
    c.beginPath(); c.moveTo(98, 52); c.lineTo(78, 62); c.moveTo(98, 52); c.lineTo(116, 66); c.stroke();   // 팔
    c.beginPath(); c.moveTo(92, 76); c.lineTo(74, 104); c.moveTo(92, 76); c.lineTo(112, 92); c.lineTo(122, 110); c.stroke();   // 다리
    c.fillStyle = '#fff'; c.font = '900 40px "Malgun Gothic"'; c.textAlign = 'left'; c.fillText('비상구', 136, 64); c.font = '800 24px sans-serif'; c.fillText('EXIT', 150, 100);
  });
}
function buildElevSet() {
  const S = new THREE.Group(); S.position.set(EL.ox, 0, EL.oz); scene.add(S); G.eset = S;
  const wallM = new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.9 }), concM = new THREE.MeshStandardMaterial({ color: 0x5d6064, roughness: 0.95 });
  const box = (w, h, d, x, y, z, m = wallM) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); S.add(o); return o; };
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 30), new THREE.MeshStandardMaterial({ map: T.floor.clone(), roughness: 1, color: 0xa8a8a8 })); fl.material.map.repeat.set(1.5, 10); fl.material.map.needsUpdate = true; fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0, -15); S.add(fl);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 30), concM); ce.rotation.x = Math.PI / 2; ce.position.set(0, WH, -15); S.add(ce);
  // 엘리베이터 쪽 벽(가운데 구멍) · 로비(폭 4.4, 깊이 8) · 그 뒤 복도(폭 3)
  box(1.2, WH, 0.3, -1.6, WH / 2, -0.15); box(1.2, WH, 0.3, 1.6, WH / 2, -0.15); box(2.0, WH - 2.6, 0.3, 0, 2.6 + (WH - 2.6) / 2, -0.15);
  box(0.3, WH, 8, 2.35, WH / 2, -4); box(0.3, WH, 3.0, -2.35, WH / 2, -1.5); box(0.3, WH, 3.8, -2.35, WH / 2, -6.1);   // 왼벽: z -3.0~-4.2 는 비상구 문 자리
  box(0.3, WH - 2.3, 1.2, -2.35, 2.3 + (WH - 2.3) / 2, -3.6);   // 문 위 벽
  box(0.8, WH, 0.3, -1.9, WH / 2, -8.15); box(0.8, WH, 0.3, 1.9, WH / 2, -8.15);   // 로비 → 복도 어깨
  box(0.3, WH, 22, -1.65, WH / 2, -19); box(0.3, WH, 22, 1.65, WH / 2, -19); box(3.6, WH, 0.3, 0, WH / 2, -30);   // 복도
  // 비상구 문(왼벽, z=-3.6 중심, 폭 1.2) + 위에 초록 비상구 표지
  const g = new THREE.Group(); g.position.set(-2.22, 0, -3.6); g.rotation.y = Math.PI / 2; S.add(g);
  const h = new THREE.Group(); h.position.x = -0.6; g.add(h);
  const dr = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.3, 0.08), new THREE.MeshStandardMaterial({ color: 0x5e6b5f, roughness: 0.55, metalness: 0.35 })); dr.position.set(0.6, 1.15, 0.04); h.add(dr);
  const frame = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, metalness: 0.6, roughness: 0.35 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), frame); bar.position.set(0.6, 1.05, 0.11); h.add(bar);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), new THREE.MeshBasicMaterial({ color: 0x0d1a12 })); win.position.set(0.6, 1.7, 0.085); h.add(win);
  const dk = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.3), new THREE.MeshBasicMaterial({ color: 0x010201 })); dk.position.set(0, 1.15, -0.25); g.add(dk);
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshBasicMaterial({ map: exitPicto() })); sg.position.set(-2.19, 2.62, -3.6); sg.rotation.y = Math.PI / 2; S.add(sg);
  const sgl = new THREE.PointLight(0x36ff8a, 1.6, 4, 2); sgl.position.set(-1.9, 2.5, -3.6); S.add(sgl);
  // 엘리베이터 칸(안에서 밖을 봄: 칸 로컬 -z 가 바깥)
  const car = makeCar(); car.position.set(0, 0, 0.0); S.add(car);
  // 조명: 로비 하얀 등 · 복도 중간 · 끝(깜빡)
  const L = (x, z, i, col = 0xdfe6ee) => { const l = new THREE.PointLight(col, i, 9, 2); l.position.set(x, WH - 0.25, z); S.add(l); const tb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.16), new THREE.MeshBasicMaterial({ color: 0xffffff })); tb.position.set(x, WH - 0.03, z); S.add(tb); return l; };
  L(0, -4, 4.5); L(0, -10, 4.0); L(0, -16, 3.6); L(0, -22, 3.2); G.esetFar = L(0, -27.5, 2.6, 0xffe2c4);
  // 복도로 튀어나온 매달림 비상구 표지(엘리베이터에서 정면으로 보임, 양면)
  const hs = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), new THREE.MeshBasicMaterial({ map: exitPicto(), side: THREE.DoubleSide })); hs.position.set(-1.68, 2.55, -3.0); S.add(hs);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.04), frame); arm.position.set(-1.68, 2.83, -3.0); S.add(arm);
  const hsl = new THREE.PointLight(0x36ff8a, 1.4, 3.5, 2); hsl.position.set(-1.6, 2.3, -2.6); S.add(hsl);
  S.visible = false;
  return { car, stair: { h, x: -2.22, z: -3.6 } };
}
function startFinale() {
  const L = G.bosses; G.b = L[0].b; G.boss = L[0].B; for (const o of L.slice(1)) o.B.group.visible = false;
  G.phase = 'elev'; $('big').textContent = ''; toast('', '#fff', 1); $('prompt').style.display = 'none'; obj.style.display = 'none'; arrow.style.display = 'none'; $('slit').classList.remove('on'); G.p.hide = -1;
  if (!G.eset) G.esetP = buildElevSet();
  const P = G.esetP; G.world.visible = false; G.eset.visible = true; carDoors(P.car, 0); P.stair.h.rotation.y = 0;
  G.fin = { stage: 'close', t0: G.t, car: P.car, th: 0, fs: {}, bst: 'run', kc: 0 };
  const B = G.boss; B.group.removeFromParent(); G.eset.add(B.group); B.group.visible = true; B.group.position.set(0.3, 0, -27); B.group.rotation.y = 0;
  Object.assign(G.b, { mode: 'cut', path: [], pause: 0, stun: 0, insp: null });
  G.fin.bx = 0.3; G.fin.bz = -27;
  S.ding();
}
function elevTick(dt) {
  const F = G.fin, t = G.t - F.t0, B = G.boss, car = F.car, P = G.esetP, once = (k, fn) => { if (!F.fs[k]) { F.fs[k] = 1; fn(); } };
  // 카메라: 칸 안쪽에서 문 틈 너머 복도 정면. 대표님이 꺾을 때 살짝 왼쪽으로 따라감
  F.pan = lerp(F.pan || 0, F.bst === 'veer' || F.bst === 'gone' ? 0.16 : 0, Math.min(1, dt * 2.5));
  cam.position.set(EL.ox, 1.62, EL.oz + 1.35); cam.rotation.set(-0.015 + Math.sin(t * 1.1) * 0.006, F.pan + Math.sin(t * 0.6) * 0.015, 0);
  hemi.intensity = 0.22 * SET.bright; flash.intensity = 0; scene.fog.density = 0.035;
  if (G.esetFar) G.esetFar.intensity = Math.random() < 0.06 ? 0.2 : 2.6;
  // 문: 대표님이 꺾기 전까지는 천천히(틈이 넓게 남음), 꺾어서 비상구로 사라지면 빠르게 닫힘
  const kt = F.bst === 'run' || F.bst === 'veer' ? 0.36 : 1, kr = kt < 1 ? 0.13 : 0.5;
  if (t > 0.5) F.kc = Math.min(kt, F.kc + kr * dt); carDoors(car, ease(F.kc));
  if (t > 0.25) once('btn', () => { S.beep(); toast('🛗 닫힘 버튼… 빨리, 빨리…!', '#ddd', 2000); });
  const mv = (tx, tz, sp) => { const dx = tx - F.bx, dz = tz - F.bz, d = Math.hypot(dx, dz); if (d > 0.05) { const st = Math.min(d, sp * dt); F.bx += dx / d * st; F.bz += dz / d * st; B.group.rotation.y = lerpAngle(B.group.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 10)); B.update(dt, sp, 'chase', G.t); } B.group.position.set(F.bx, 0, F.bz); return d; };
  if (F.bst === 'run' && t > 0.35) {
    mv(0.15, -6.8, 6.4);
    if (t > 1.2) once('yell', () => { tone(150, 0.5, 'sawtooth', 0.07, 90); toast('"거기 서!!!"', '#ff6b6b', 1400); });
    if (F.bz > -7.4) { F.bst = 'veer'; toast('…문이 닫힌다 — 대표님이 비상구로 방향을 튼다!', '#ffb36b', 2000); S.thud(0.15); }
    F.stepT = (F.stepT || 0) - dt; if (F.stepT <= 0) { F.stepT = 0.26; S.step(0.12 + 0.12 * clamp((F.bz + 27) / 18, 0, 1), 0); }
  } else if (F.bst === 'veer') {
    const d1 = Math.hypot(-2.2 - F.bx, -3.6 - F.bz);
    if (d1 < 2.2) P.stair.h.rotation.y = Math.max(-1.5, P.stair.h.rotation.y - dt * 7);   // 비상구 문 확 열림
    const d = F.bx > -1.7 ? mv(-1.8, -4.2, 5.6) : mv(-3.4, -3.6, 5.5);
    F.stepT = (F.stepT || 0) - dt; if (F.stepT <= 0) { F.stepT = 0.25; S.step(0.26, -0.4); }
    if (F.bx < -3.0) { F.bst = 'gone'; F.gone = t; B.group.visible = false; S.thud(0.3, -0.5); }
  } else if (F.bst === 'gone') { if (t - F.gone > 0.45) { P.stair.h.rotation.y = Math.min(0, P.stair.h.rotation.y + dt * 6); if (P.stair.h.rotation.y > -0.05) once('slam', () => { S.thud(0.55, -0.5); shake(0.12); }); } }
  if (F.bst === 'run' && t > 4.5) F.bst = 'veer';
  if (F.kc >= 1 && !F.shutT) { F.shutT = t; S.thud(0.4); shake(0.15); if (F.bst !== 'gone') { F.bst = 'gone'; F.gone = t; B.group.visible = false; } }
  const ts = F.shutT ? t - F.shutT : -1;
  if (ts > 0.4) { once('ride', () => { toast('🛗 B1 → 1층…\n아래 비상계단에서 발소리가 따라 올라온다', '#ddd', 3200); tone(55, 3.2, 'sine', 0.05, 50); });
    cam.position.x += (Math.random() - 0.5) * 0.012; cam.position.y += (Math.random() - 0.5) * 0.012;
    F.stepT = (F.stepT || 0) - dt; if (F.stepT <= 0) { F.stepT = 0.33; S.step(0.06 + (ts - 0.4) * 0.025, Math.sin(t * 3) * 0.6); } }
  if (ts > 3.6) once('arrive', () => { S.ding(); G.eset.visible = false; startRoom(); });
}
// 1층 엘리베이터 홀. 로컬: 가로 x -5..5, 세로 z -4..4, 엘리베이터 = 뒷벽(z=-4) 가운데
const RM = { ox: 0, oz: -200 };
function buildRoom() {
  const R = new THREE.Group(); R.position.set(RM.ox, 0, RM.oz); scene.add(R); G.room = R;
  const wallM = new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.9 }), concM = new THREE.MeshStandardMaterial({ color: 0x6d7074, roughness: 0.95 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), new THREE.MeshStandardMaterial({ map: T.floor.clone(), roughness: 1, color: 0xb8b8b8 })); fl.material.map.repeat.set(3.3, 2.7); fl.material.map.needsUpdate = true; fl.rotation.x = -Math.PI / 2; R.add(fl);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), concM); ce.rotation.x = Math.PI / 2; ce.position.y = WH; R.add(ce);
  const box = (w, h, d, x, y, z, m = wallM) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); R.add(o); return o; };
  box(4.15, WH, 0.3, -3.075, WH / 2, -4.15); box(4.15, WH, 0.3, 3.075, WH / 2, -4.15); box(2.0, WH - 2.6, 0.3, 0, 2.6 + (WH - 2.6) / 2, -4.15);   // 뒷벽(엘리베이터 구멍)
  box(10.6, WH, 0.3, 0, WH / 2, 4.15); box(0.3, WH, 8.6, -5.15, WH / 2, 0); box(0.3, WH, 8.6, 5.15, WH / 2, 0);
  const frame = new THREE.MeshStandardMaterial({ color: 0xa9b0b8, metalness: 0.7, roughness: 0.3 }); box(0.12, 2.6, 0.05, -1.06, 1.3, -3.99, frame); box(0.12, 2.6, 0.05, 1.06, 1.3, -3.99, frame); box(2.24, 0.12, 0.05, 0, 2.66, -3.99, frame);
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), new THREE.MeshBasicMaterial({ map: ctex(120, 44, (c) => { c.fillStyle = '#080808'; c.fillRect(0, 0, 120, 44); c.fillStyle = '#ff4040'; c.font = '900 30px monospace'; c.textAlign = 'center'; c.fillText('1F', 60, 34); }) })); disp.position.set(0, 2.88, -3.98); R.add(disp);
  const car = makeCar(); car.position.set(0, 0, -4.0); car.rotation.y = Math.PI; R.add(car); carDoors(car, 1); G.rcar = car;
  const sign = (txt, bg, w, x, y, z, ry, fg = '#fff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.3), new THREE.MeshBasicMaterial({ map: ctex(240, 72, (c) => { c.fillStyle = bg; c.fillRect(0, 0, 240, 72); c.fillStyle = fg; c.font = '900 30px "Malgun Gothic"'; c.textAlign = 'center'; c.fillText(txt, 120, 48); }) })); m.position.set(x, y, z); m.rotation.y = ry; R.add(m); return m; };
  sign('1F 로비', '#1d3d8f', 1.6, 4.98, 2.2, -2.2, -Math.PI / 2);
  // 비상계단 문(왼쪽 벽) — 대표님이 들어오는 문
  { const g = new THREE.Group(); g.position.set(-4.98, 0, -1.6); g.rotation.y = Math.PI / 2; R.add(g); const h = new THREE.Group(); h.position.x = 0.55; g.add(h);
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.08), new THREE.MeshStandardMaterial({ color: 0x6a4a2e, roughness: 0.6, metalness: 0.3 })); d.position.set(-0.55, 1.1, 0.04); h.add(d);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.06), frame); bar.position.set(-0.55, 1.05, 0.1); h.add(bar);
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.2), new THREE.MeshBasicMaterial({ color: 0x020203 })); dark.position.set(0, 1.1, -0.02); g.add(dark);
    sign('🏃 비상계단', '#ff7a1a', 0.8, -4.97, 2.5, -1.6, Math.PI / 2); G.rStair = { h, x: RM.ox - 4.6, z: RM.oz - 1.6 }; }
  // 복도 문(앞벽 오른쪽) + 도어락
  { const g = new THREE.Group(); g.position.set(3.3, 0, 3.98); g.rotation.y = Math.PI; R.add(g); const h = new THREE.Group(); h.position.x = -0.6; g.add(h);
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.25, 0.08), new THREE.MeshStandardMaterial({ color: 0x4c5560, roughness: 0.5, metalness: 0.5 })); d.position.set(0.6, 1.125, 0.04); h.add(d);
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.05), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.4 })); lock.position.set(1.02, 1.15, 0.1); h.add(lock);
    const led = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0xff2020 })); led.position.set(1.02, 1.22, 0.127); h.add(led);
    const ll = new THREE.PointLight(0xff2020, 0.8, 1.6, 2); ll.position.set(1.02, 1.22, 0.3); h.add(ll);
    sign('로비 → 정문 출구', '#2a2f36', 1.3, 1.85, 1.75, 3.97, Math.PI); G.rDoor = { h, led, ll, x: RM.ox + 3.3, z: RM.oz + 3.4 }; }
  // 캐비닛 N개(앞벽 왼쪽 줄) — 1/N
  const metalM = new THREE.MeshStandardMaterial({ map: T.metal, roughness: 0.5, metalness: 0.4 });
  G.rcabs = Array.from({ length: DF.hall }, (_, i) => { const x = -4.0 + i * 1.3, grp = new THREE.Group(); grp.position.set(x, 0, 3.6); grp.rotation.y = Math.PI; R.add(grp);
    const hinge = new THREE.Group(); hinge.position.set(-0.5, 1.075, 0.36);
    if (MODELS.cab_body) { grp.add(part('cab_body')); hinge.add(part('cab_door')); } else { const bd = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.15, 0.72), metalM); bd.position.set(0, 1.075, -0.02); grp.add(bd); const dr = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.13, 0.04), metalM); dr.position.x = 0.5; hinge.add(dr); }
    grp.add(hinge); return { cx: RM.ox + x, cz: RM.oz + 3.6, face: [0, -1], hinge, grp, i }; });
  // 조명: 깜빡이는 형광등 + 비상구 쪽 붉은 빛
  const lamp = new THREE.PointLight(0xdfe6ff, 6, 13, 1.6); lamp.position.set(0, 2.85, 0.5); R.add(lamp); G.rLamp = lamp;
  const tube = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.25), new THREE.MeshBasicMaterial({ color: 0xf2f4f8 })); tube.rotation.x = Math.PI / 2; tube.position.set(0, WH - 0.01, 0.5); R.add(tube); G.rTube = tube;
  const red = new THREE.PointLight(0xff5020, 1.5, 4, 2); red.position.set(-4.4, 2.4, -1.6); R.add(red);
  // 기둥·소화기
  box(0.6, WH, 0.6, 3.2, WH / 2, -1.0, concM);
  const ext = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 12), new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.4 })); ext.position.set(4.85, 0.3, 1.2); R.add(ext);
  G.rBlocks = [[RM.ox + 2.9, RM.oz - 1.3, RM.ox + 3.5, RM.oz - 0.7], ...G.rcabs.map(q => [q.cx - 0.5, q.cz - 0.4, q.cx + 0.5, q.cz + 0.45])];
}
function roomBlocked(x, z) {
  const lx = x - RM.ox, lz = z - RM.oz, R = G.rm;
  if (lz < -4 + PR) { if (Math.abs(lx) > 1 - PR || lz < -5.75 + PR) return true; if (lz > -4.2 && !(R && R.carOpen > 0.6)) return true; return false; }   // 엘리베이터 칸 안
  if (lx < -5 + PR || lx > 5 - PR || lz > 4 - PR) return true;
  for (const a of G.rBlocks) if (x + PR > a[0] && x - PR < a[2] && z + PR > a[1] && z - PR < a[3]) return true;
  return false;
}
function startRoom() {
  if (!G.room) buildRoom();
  const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;background:#000;opacity:1;z-index:6;pointer-events:none;transition:opacity .6s'; document.body.appendChild(f); setTimeout(() => { f.style.opacity = 0; setTimeout(() => f.remove(), 700); }, 120);
  G.world.visible = false; G.room.visible = true; G.phase = 'room'; G.area = 'room';
  for (const q of G.rcabs) { q.hinge.rotation.y = 0; q.hinge.visible = true; }
  G.rStair.h.rotation.y = 0; G.rDoor.led.material.color.set(0xff2020); G.rDoor.ll.color.set(0xff2020);
  G.boss.group.removeFromParent(); G.room.add(G.boss.group); G.boss.group.visible = false;
  const b = G.b; Object.assign(b, { x: RM.ox - 5.8, z: RM.oz - 1.6, yaw: Math.PI / 2, mode: 'cut' }); G.boss.group.position.set(-5.8, 0, -1.6);
  Object.assign(G.p, { x: RM.ox, z: RM.oz - 5.1, yaw: Math.PI, pitch: 0, rHide: null, hide: -1, stm: 1, ex: false });
  toast('', '#fff', 1);
  G.rm = { t0: G.t, st: 'wait', carOpen: 0, fs: {}, deadline: G.t + 1.0 + HIDE_T, unlock: false, N: G.rcabs.length };
}
function rEnter(q) { const p = G.p; p.rHide = q; p.peek = 0; p.peekP = 0; S.creak(); $('slit').classList.add('on'); q.hinge.visible = false; if (!G.rm.hidAt) G.rm.hidAt = G.t; toast('🗄️ 숨었다 — 틈으로 밖을 살피자 (마우스로 둘러보기)', '#ccc', 2000); }
function rLeave() { const p = G.p, q = p.rHide; p.rHide = null; p.leftAt = G.t; q.hinge.visible = true; p.x = q.cx; p.z = q.cz - 0.95; p.yaw = 0; S.creak(); $('slit').classList.remove('on'); }
function roomFacing() {
  const p = G.p, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); let best = null, bs = 1e9;
  const c = [...G.rcabs.map(q => ({ k: 'cab', q, x: q.cx, z: q.cz - 0.4 })), { k: 'door', x: G.rDoor.x, z: G.rDoor.z + 0.5 }, { k: 'stair', x: G.rStair.x - 0.3, z: G.rStair.z }];
  for (const o of c) { const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz); if (d > 1.9) continue; const dot = (dx * fx + dz * fz) / (d || 1); if (dot < 0.55) continue; if (d - dot < bs) { bs = d - dot; best = o; } }
  return best;
}
function roomInteract() {
  const p = G.p, R = G.rm; if (p.rHide) return rLeave(); if (G.t - R.t0 < 1.0) return;
  const o = roomFacing(); if (!o) return;
  if (o.k === 'cab') return rEnter(o.q);
  if (o.k === 'stair') return toast('대표님이 내려오는 쪽이다!! 그쪽은 안 돼', '#ff9a3d', 1800);
  if (o.k === 'door') { if (!R.unlock) return toast('🔒 도어락이 잠겨 있다 (빨간 불)', '#ccc', 1600); return toRun(); }
}
function toRun() {
  const R = G.rm; R.st = 'gone'; G.phase = 'trans'; S.creak(); S.thud(0.4); $('prompt').style.display = 'none'; obj.style.display = 'none'; arrow.style.display = 'none'; G.rDoor.h.rotation.y = 1.3;
  tone(150, 0.6, 'sawtooth', 0.08, 90); $('big').textContent = '"거기 서!!!"'; $('big').style.transform = 'translateX(-50%) translateY(30vh)';
  const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;z-index:6;pointer-events:none;transition:opacity .45s'; document.body.appendChild(f);
  requestAnimationFrame(() => (f.style.opacity = 1));
  setTimeout(() => { $('big').textContent = ''; $('big').style.transform = 'translateX(-50%)'; G.area = 'run'; startChase(); f.style.opacity = 0; setTimeout(() => f.remove(), 500); }, 650);
}
function roomTick(dt) {
  const R = G.rm, t = G.t - R.t0, p = G.p, b = G.b, B = G.boss, once = (k, fn) => { if (!R.fs[k]) { R.fs[k] = 1; fn(); } };
  const L = (x, z) => [RM.ox + x, RM.oz + z];   // 로컬 → 월드
  if (R.st === 'wait') R.carOpen = ease((t - 0.25) / 1.1);
  carDoors(G.rcar, 1 - R.carOpen);
  G.rLamp.intensity = (Math.sin(G.t * 23) > 0.93 || Math.sin(G.t * 3.1) > 0.985 ? 1.5 : 6) * SET.bright; G.rTube.visible = G.rLamp.intensity > 3 * SET.bright;
  hemi.intensity = 0.14 * SET.bright; scene.fog.density = 0.03; flash.intensity = p.flash && !p.rHide ? 20 : 0;
  if (!p.rHide && t > 1.0) moveP(dt, false); else p.running = false;
  if (t > 1.0) once('shout', () => shout('숨으세요!!', '#ff1f1f', 3600, '대표님이 비상계단으로 쫓아오는 중! 캐비닛에 숨으세요 ' + (MOBILE ? '(화면 톡)' : '(Space)')));
  G.boss.group.visible = R.st !== 'wait';
  const d = Math.hypot(b.x - p.x, b.z - p.z);
  bossThemeTick(dt, R.st !== 'wait' ? (p.rHide ? d * 0.8 : d) : 14 - Math.min(10, t), R.st === 'hunt');
  const catchNow = (line, why) => once('caught', () => { $('slit').classList.remove('on'); caught(line, true, () => endGame(false, why)); });
  if (R.st === 'wait') {
    R.stepT = (R.stepT || 0) - dt; if (R.stepT <= 0 && t > 1.2) { const k = clamp((t - 1) / HIDE_T, 0, 1); R.stepT = lerp(0.55, 0.28, k); S.step(0.05 + k * 0.25, panOf(G.rStair.x, G.rStair.z)); }
    const enterAt = R.hidAt ? Math.min(R.deadline, R.hidAt + 2.6) : R.deadline;
    if (G.t > enterAt - 1.0) once('rattle', () => { S.thud(0.3, panOf(G.rStair.x, G.rStair.z)); G.rStair.h.rotation.y = -0.06; });
    if (G.t >= enterAt) { G.rStair.h.rotation.y = -1.45; S.boom(); shake(0.2); [b.x, b.z] = L(-5.6, -1.6); b.yaw = Math.PI / 2; R.st = p.rHide ? 'enter' : 'hunt'; if (!p.rHide) { tone(150, 0.6, 'sawtooth', 0.08, 90); toast('"거기 있었나!!"', '#ff6b6b', 1500); } else toast('"…어디 갔어?"', '#ff9a3d', 1800); }
    return;
  }
  // 숨어 있지 않은데 대표님이 방에 있고, 엘리베이터 안을 보고 있는 게 아니면 → 들킴
  const busy = R.st === 'inElev' || (R.st === 'toElev' && b.z - RM.oz < -2.3) || R.st === 'openElev';
  if (!p.rHide && R.st !== 'hunt' && R.st !== 'gone' && !busy && G.t - (p.leftAt || 0) > 0.6) { R.st = 'hunt'; tone(150, 0.6, 'sawtooth', 0.08, 90); toast('"거기 있었나!!"', '#ff6b6b', 1500); }
  if (R.st === 'hunt') { const dd = walkTo(b, B, p.x, p.z, 6.0, dt); if (dd < 0.9) catchNow(pickR(LINES), p.rHide ? '캐비닛에서 잡혔다…' : (R.hidAt ? '대표님 앞에서 나와 버렸다…' : '8초 안에 숨지 못했다…')); return; }
  if (R.st === 'enter') { const [tx, tz] = L(-0.8, 0.6); if (walkTo(b, B, tx, tz, 2.4, dt, 'walk') < 0.1) { R.st = 'look'; R.l0 = G.t; } }
  else if (R.st === 'look') { B.update(dt, 0, 'idle', G.t); B.head.rotation.y = Math.sin((G.t - R.l0) * 2.2) * 0.8; b.yaw = Math.PI / 2 + Math.sin((G.t - R.l0) * 1.1) * 1.4; B.group.rotation.y = lerpAngle(B.group.rotation.y, b.yaw, Math.min(1, dt * 4));
    if (G.t - R.l0 > 2.8) { B.head.rotation.y = 0; R.st = 'toCab'; R.cab = G.rcabs[(Math.random() * R.N) | 0]; } }   // 고르는 캐비닛 = 1/N (내 것과 무관)
  else if (R.st === 'toCab') { const q = R.cab; if (walkTo(b, B, q.cx, q.cz - 1.25, 2.2, dt, 'walk') < 0.08) { R.st = 'cab'; R.c0 = G.t; b.yaw = 0; } }
  else if (R.st === 'cab') { const q = R.cab, u = G.t - R.c0, mine = p.rHide === q; B.group.rotation.y = lerpAngle(B.group.rotation.y, 0, Math.min(1, dt * 8));
    if (u < 1.0) { B.update(dt, 0, 'stare', G.t); if (mine) { G.heartT = (G.heartT || 0) - dt; if (G.heartT <= 0) { G.heartT = 0.4; S.heart(0.3); } } }
    else { B.update(dt, 0, u < 2.6 ? 'lean' : 'idle', G.t); once('creak' + q.i + R.st + (R.c0 | 0), () => S.creak(panOf(q.cx, q.cz))); const op = u < 1.4 ? (u - 1.0) / 0.4 : u < 2.4 ? 1 : Math.max(0, 1 - (u - 2.4) / 0.3); q.hinge.visible = true; q.hinge.rotation.y = -op * 1.8;
      if (mine && u > 1.3) { q.hinge.rotation.y = -1.8; return catchNow('여기 있었네?', `캐비닛에서 잡혔다… (${R.N}개 중 1개에 걸림)`); }
      if (!mine && u > 2.75) { q.hinge.rotation.y = 0; S.thud(0.15, panOf(q.cx, q.cz)); R.st = 'toElev'; if (p.rHide) toast('…휴, 옆 캐비닛이었다', '#9fe0b0', 1600); } } }
  else if (R.st === 'toElev') { const [tx, tz] = L(0, -2.7); if (walkTo(b, B, tx, tz, 2.4, dt, 'walk') < 0.08) { R.st = 'openElev'; R.o0 = G.t; S.beep(); } }
  else if (R.st === 'openElev') { b.yaw = Math.PI; B.group.rotation.y = lerpAngle(B.group.rotation.y, b.yaw, Math.min(1, dt * 8)); B.update(dt, 0, 'idle', G.t); R.carOpen = ease((G.t - R.o0 - 0.4) / 1.0); if (G.t - R.o0 > 0.4) once('ding2', () => S.ding());
    if (G.t - R.o0 > 1.5) { R.st = 'inElev'; R.i0 = G.t; } }
  else if (R.st === 'inElev') { const [tx, tz] = L(0, -5.0), dd = walkTo(b, B, tx, tz, 2.0, dt, 'walk');
    if (dd < 0.1) { b.yaw = Math.PI + Math.sin((G.t - R.i0) * 1.3) * 0.9; B.group.rotation.y = lerpAngle(B.group.rotation.y, b.yaw, Math.min(1, dt * 4)); B.update(dt, 0, 'idle', G.t); B.head.rotation.y = Math.sin((G.t - R.i0) * 2.4) * 0.6; }
    once('unlock', () => { R.unlock = true; G.rDoor.led.material.color.set(0x30ff60); G.rDoor.ll.color.set(0x30ff60); S.beep(); setTimeout(() => S.beep(), 160); shout('문을 열고 복도로 탈출하세요!', '#7bd389', 4200, '대표님이 엘리베이터 안을 살피는 중 — 지금! (도어락 초록불)'); });
    if (G.t - R.i0 > 8.5) { R.st = 'back'; B.head.rotation.y = 0; toast('"…여기도 없네"', '#ff9a3d', 1500); } }
  else if (R.st === 'back') { const [tx, tz] = L(0, -2.6); if (walkTo(b, B, tx, tz, 2.4, dt, 'walk') < 0.1) { R.st = p.rHide ? 'toMine' : 'hunt'; } }
  else if (R.st === 'toMine') { const q = p.rHide; if (!q) { R.st = 'hunt'; return; } if (walkTo(b, B, q.cx, q.cz - 1.25, 2.6, dt, 'walk') < 0.08) { R.cab = q; R.st = 'cab'; R.c0 = G.t; } }
}
function roomGuide() {
  const R = G.rm, p = G.p; if (!R) return ['', null];
  if (R.st === 'wait') { const n = Math.max(0, Math.ceil(R.deadline - G.t)); if (p.rHide) return ['🤫 숨죽이고 기다려… 대표님이 온다', null];
    let q0 = null, bd = 1e9; for (const q of G.rcabs) { const d = Math.hypot(q.cx - p.x, q.cz - p.z); if (d < bd) { bd = d; q0 = q; } } return [`🗄️ 캐비닛에 숨으세요!! ${MOBILE ? '(화면 톡)' : '(Space)'} — ${n}초`, q0 && { x: q0.cx, z: q0.cz - 0.4 }]; }
  if (R.unlock && R.st !== 'hunt') return p.rHide ? [`🏃 ${MOBILE ? '톡' : 'Space'}으로 나와서 → 복도 문(도어락 초록불)으로 탈출!`, null] : [`🏃 복도 문으로 탈출!! ${MOBILE ? '(화면 톡)' : '(Space)'}`, { x: G.rDoor.x, z: G.rDoor.z }];
  if (R.st === 'hunt') return ['😱 들켰다!!', null];
  return ['🤫 숨죽이고 기다려… 대표님이 둘러보는 중', null];
}

// ═════════ 시작 스토리 컷씬(건너뛰기 가능) ═════════
// 1층 내 자리 → 메신저 → 사무실 문 잠김·정전 → 지하 발전기로 엘리베이터를 살려 1층 로비로 → 지하로
const STORY = [
  { d: 4.8, sub: '밤 11시 47분.\n오늘도 클로드랑 야근이다…', mon: 'type', a: [-3.0, 1.055, 1.25], b: [-3.0, 1.055, 1.5], la: [-3.0, 1.055, 2.08], lb: [-3.0, 1.055, 2.08] },
  { d: 6.4, sub: '띵— 대표님한테서 메시지가 왔다.', sfx: 'ding', mon: 'pop', a: [-3.0, 1.055, 1.5], b: [-3.0, 1.055, 1.56], la: [-3.0, 1.055, 2.08], lb: [-3.0, 1.055, 2.08] },
  { d: 3.6, sub: '…거기로 온다고?', a: [-3.0, 1.055, 1.56], b: [-3.6, 1.45, 0.1], la: [-3.0, 1.055, 2.08], lb: [-3.0, 1.0, 2.08] },
  { d: 4.8, sub: '철컥. 자정이 되자 사무실 문이 잠겼다.\n열린 건 지하로 내려가는 계단뿐.', sfx: 'lock', a: [0.6, 1.6, 0.2], b: [0.9, 1.62, 1.0], la: [1.5, 1.7, 3.5], lb: [1.5, 1.6, 3.5] },
  { d: 5.0, sub: '…정전.\n엘리베이터도 멈췄다.', sfx: 'dark', a: [0.9, 1.62, 1.0], b: [-0.5, 1.6, 0.2], la: [1.5, 1.6, 3.5], lb: [-1.4, 1.6, -3.5] },
  { d: 5.6, sub: '지하 비상 발전기를 돌려 엘리베이터를 살리면 1층 로비로 나갈 수 있다.\n발전기 열쇠 4개는… 대표님이 지하 서랍 곳곳에 숨겨 뒀다.', a: [-1.4, 1.5, 0.6], b: [-1.4, 1.45, -0.3], la: [-1.4, 1.95, -3.5], lb: [-1.4, 1.95, -3.5] },
  { d: 5.0, sub: '지금 탈출하지 못하면…\n영영 갇혀서 소재를 뽑아야 한다.', sfx: 'steps', a: [2.0, 1.62, 0], b: [3.8, 1.5, 0], la: [8, 0.8, 0], lb: [9, 0.2, 0] },
  { d: 2.6, title: true },
];
function startStory() {
  G.phase = 'story'; G.area = 'intro'; G.intro.visible = true; G.world.visible = false; G.st = { i: -1, s0: G.t };
  const el = document.createElement('div'); el.id = 'story'; el.innerHTML = '<i class="bar t"></i><i class="bar b"></i><div class="sub"></div><div class="ttl"><em>공포의</em><b>야근탈출 3D</b></div><button id="skipBtn">건너뛰기 ▶▶ <small>Enter</small></button>'; document.body.appendChild(el);
  $('skipBtn').addEventListener('click', e => { e.stopPropagation(); endStory(); }); $('skipBtn').addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); endStory(); }, { passive: false });
  if (document.pointerLockElement) document.exitPointerLock();
}
function storyTick(dt) {
  const st = G.st, el = $('story'); if (!el) return;
  let acc = 0, i = 0; const t = G.t - st.s0; for (; i < STORY.length; i++) { if (t < acc + STORY[i].d) break; acc += STORY[i].d; }
  if (i >= STORY.length) return endStory();
  const sh = STORY[i], u = (t - acc) / sh.d;
  if (i !== st.i) { st.i = i; const sb = el.querySelector('.sub'); sb.classList.remove('on'); clearTimeout(st.tm); st.tm = setTimeout(() => { sb.textContent = sh.sub || ''; sb.classList.toggle('on', !!sh.sub); }, 180);
    el.querySelector('.ttl').classList.toggle('on', !!sh.title);
    if (sh.sfx === 'ding') { S.ding(); tone(1568, 0.12, 'triangle', 0.05, null, 0, 0.05); } if (sh.sfx === 'lock') { S.thud(0.4); tone(220, 0.08, 'square', 0.05); } if (sh.sfx === 'dark') { S.thud(0.5); S.boom(); } }
  if (sh.mon === 'type') drawMon(0, Math.min(1, u * 1.4)); else if (sh.mon === 'pop') drawMon(Math.min(1, u * 3.5));
  if (sh.sfx === 'steps') { st.stepT = (st.stepT || 0) - dt; if (st.stepT <= 0) { st.stepT = 0.7 - u * 0.25; S.step(0.04 + u * 0.12, 0.5); } }
  const lamp = G.introLamp; if (lamp) lamp.intensity = i < 3 ? 14 : i === 3 ? (u > 0.6 && Math.sin(G.t * 40) > 0 ? 3 : 14) : 2.2;   // «철컥» 컷에서 깜빡 → 비상등만   // 3번째 컷에서 깜빡 → 비상등만
  hemi.intensity = (i < 4 ? 0.5 : 0.16) * SET.bright; flash.intensity = 0; scene.fog.density = 0.02;
  if (sh.title) { cam.position.set(IX + 3.8, 1.5, 0); cam.lookAt(IX + 9, 0.2, 0); return; }
  const k = ease(u), P = (a, b2) => [lerp(a[0], b2[0], k), lerp(a[1], b2[1], k), lerp(a[2], b2[2], k)];
  const [px, py, pz] = P(sh.a, sh.b), [lx, ly, lz] = P(sh.la, sh.lb);
  cam.position.set(IX + px, py + Math.sin(G.t * 0.9) * 0.006, pz); cam.lookAt(IX + lx, ly, lz);
}
function endStory() {
  if (G.phase !== 'story') return; const el = $('story'); if (el) { el.classList.add('off'); setTimeout(() => el.remove(), 500); }
  clearTimeout(G.st.tm); if (G.introLamp) G.introLamp.intensity = 14; drawMon(1); beginPlay();
}

// 복도 추격전 (돌파 장애물: 틈이 매번 위아래로 크게 움직임)
const RL = 90, RW = 5, GAP = 1.7, R_SP = 4.4, R_RUN = 1.6, R_BOSS = DF.rboss, R_READY = 1.6, R_DELAY = 2.0;
function startChase() {
  G.phase = 'chase'; $('slit').classList.remove('on'); if (G.room) G.room.visible = false;
  const C = new THREE.Group(); C.position.set(0, 0, RUNZ); scene.add(C); G.run = C;
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(RL + 20, RW), new THREE.MeshStandardMaterial({ map: T.floor.clone(), roughness: 1 })); fl.material.map.repeat.set((RL + 20) / 3, 2); fl.material.map.needsUpdate = true; fl.rotation.x = -Math.PI / 2; fl.position.set(RL / 2, 0, 0); C.add(fl);
  const wallM = new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.9 });
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(RL + 20, WH, 0.4), wallM); w.position.set(RL / 2, WH / 2, s * (RW / 2 + 0.2)); C.add(w); }
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(RL + 20, RW), new THREE.MeshStandardMaterial({ color: 0x2a2a2a })); ce.rotation.x = Math.PI / 2; ce.position.set(RL / 2, WH, 0); C.add(ce);
  for (let x = 0; x < RL + 6; x += 6) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.35), new THREE.MeshBasicMaterial({ color: 0xff4040 })); p.rotation.x = Math.PI / 2; p.position.set(x, WH - 0.01, 0); C.add(p); }
  const exitM = new THREE.Mesh(new THREE.PlaneGeometry(RW, WH), new THREE.MeshBasicMaterial({ color: 0xd8ffe0 })); exitM.position.set(RL + 0.5, WH / 2, 0); exitM.rotation.y = -Math.PI / 2; C.add(exitM);
  const exL = new THREE.PointLight(0x80ff9a, 10, 16, 1.5); exL.position.set(RL - 1, 2.5, 0); C.add(exL);
  // 장애물
  const ob = [], cols = [0x8a8a88, 0x5d5e60, 0xc4c4c0]; let gy = (RW - GAP) / 2;
  for (let x = 9; x < RL - 6; x += 4.2) {
    const mx = RW - GAP, st = rr(1.3, 2.6), sg2 = rnd() < 0.5 ? -1 : 1; let ng = gy + sg2 * st; if (ng < 0 || ng > mx) ng = gy - sg2 * st; gy = clamp(ng, 0, mx);
    const parts = []; if (gy > 0.3) parts.push([0, gy]); if (RW - gy - GAP > 0.3) parts.push([gy + GAP, RW]);
    for (const [a, b] of parts) { const z0 = a - RW / 2, z1 = b - RW / 2, m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.9, z1 - z0), new THREE.MeshStandardMaterial({ color: pickR(cols), roughness: 0.8 })); m.position.set(x + 0.4, 0.95, (z0 + z1) / 2); C.add(m); ob.push({ x0: x, x1: x + 0.8, z0, z1, m, broken: false }); }
  }
  G.ob = ob; G.debris = [];
  G.boss.group.removeFromParent(); C.add(G.boss.group); G.boss.group.visible = true; G.boss.group.rotation.set(0, Math.PI / 2, 0);
  Object.assign(G.p, { x: 1.5, z: 0, yaw: -Math.PI / 2, pitch: -0.05, stm: 1, ex: false });
  G.bx = -2.5; G.go = G.t + R_READY; $('big').textContent = '';
  S.boom(); if (!TEST && !MOBILE) renderer.domElement.requestPointerLock();
}
function chaseTick(dt) {
  const p = G.p, B = G.boss;
  if (G.t < G.go) { $('big').textContent = '도망가세요!!!!!'; $('big').style.transform = `translateX(-50%) rotate(${Math.sin(G.t * 30) * 2}deg)`; }
  else if (G.t < G.go + 1.5) $('big').textContent = '도망가세요!!!!!'; else $('big').textContent = '';
  if (G.t >= G.go) moveP(dt, true);
  if (G.t >= G.go + R_DELAY) G.bx += R_SP * R_BOSS * dt;
  B.group.position.set(G.bx, 0, Math.sin(G.t * 1.3) * 0.6); B.update(dt, G.t >= G.go + R_DELAY ? 5 : 0, 'chase', G.t);
  for (const o of G.ob) if (!o.broken && G.bx + 1.0 >= o.x0) { o.broken = true; o.m.visible = false; S.boom(); shake(0.25);
    for (let k = 0; k < 10; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(rr(0.1, 0.35), rr(0.1, 0.35), rr(0.1, 0.35)), o.m.material); m.position.copy(o.m.position).add(new THREE.Vector3(0, rr(-0.8, 0.8), rr(o.z0 - o.m.position.z, o.z1 - o.m.position.z))); G.run.add(m); G.debris.push({ m, v: new THREE.Vector3(rr(3, 9), rr(1, 5), rr(-3, 3)), life: 1.6 }); } }
  for (const d of G.debris) { d.life -= dt; d.v.y -= 14 * dt; d.m.position.addScaledVector(d.v, dt); if (d.m.position.y < 0.1) { d.m.position.y = 0.1; d.v.multiplyScalar(0.5); } d.m.rotation.x += dt * 5; if (d.life <= 0) d.m.removeFromParent(); }
  G.debris = G.debris.filter(d => d.life > 0);
  const gapD = p.x - G.bx; $('red').style.opacity = clamp(1 - (gapD - 1) / 8, 0, 0.9);
  G.heartT = (G.heartT || 0) - dt; if (G.heartT <= 0) { G.heartT = clamp(gapD / 12, 0.28, 0.9); S.heart(0.18); S.step(0.25, -0.0); }
  if (G.t >= G.go + R_DELAY && G.bx >= p.x - 0.6) return caught(pickR(LINES), true, () => endGame(false, '복도에서 잡혔다… 조금만 더 뛰었으면!'));
  if (p.x >= RL - 0.8) { S.win(); endGame(true, '🚪 탈출 성공!! 오늘은 칼퇴다!'); }
}

// ───────── 플레이어 이동
let shakeK = 0; const shake = v => (MUTE ? 0 : (shakeK = Math.max(shakeK, v)));
// ───────── 📱 모바일: 왼쪽 조이스틱 이동 · 오른쪽 끌어서 시점 · 버튼(🖐 행동 🏃 달리기 🔦 💥 🧭 📱 ⏸)
if (MOBILE) {
  const tc = document.createElement('div'); tc.id = 'touch'; tc.innerHTML = `<div id="joy"><i></i></div>
    <button id="tAct">🖐</button><button id="tRun">🏃</button>
    <div id="tItems"><button id="tFb">💥<b></b></button><button id="tFl">🧭<b></b></button><button id="tDc">📱<b></b></button></div>
    <button id="tFlash">🔦</button><button id="tPause">⏸</button>`;
  document.body.appendChild(tc);
  const joy = $('joy'), knob = joy.firstChild; let jid = null, jc = null, lid = null, lx = 0, ly = 0; const tapS = {};
  const playing = () => (G.phase === 'play' || G.phase === 'chase' || G.phase === 'room') && !G.paused && G.pad == null;
  addEventListener('touchstart', e => { if (!playing()) return; for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('button')) continue;
    if (t.clientX < innerWidth * 0.42 && jid == null) { jid = t.identifier; jc = [t.clientX, t.clientY]; joy.style.left = t.clientX - 60 + 'px'; joy.style.top = t.clientY - 60 + 'px'; joy.classList.add('on'); G.joy = { x: 0, y: 0 }; }
    else if (lid == null) { lid = t.identifier; lx = t.clientX; ly = t.clientY; }
    tapS[t.identifier] = { x: t.clientX, y: t.clientY, t: performance.now() }; } }, { passive: true });
  addEventListener('touchmove', e => { for (const t of e.changedTouches) {
    if (t.identifier === jid) { let dx = t.clientX - jc[0], dy = t.clientY - jc[1]; const l = Math.hypot(dx, dy), m = 55; if (l > m) { dx *= m / l; dy *= m / l; } knob.style.transform = `translate(${dx}px,${dy}px)`; G.joy = { x: dx / m, y: dy / m }; }
    else if (t.identifier === lid && playing()) { const k = 0.0042 * SET.sens, mx = t.clientX - lx, my = t.clientY - ly; lx = t.clientX; ly = t.clientY; const p = G.p;
      if (p.hide >= 0 || p.rHide) { p.peek = clamp((p.peek || 0) - mx * k, -0.45, 0.45); p.peekP = clamp((p.peekP || 0) - my * k, -0.12, 0.1); }
      else { p.yaw -= mx * k; p.pitch = clamp(p.pitch - my * k, -1.2, 1.2); } } }
    if (playing()) e.preventDefault(); }, { passive: false });
  const tEnd = e => { for (const t of e.changedTouches) {
    const s0 = tapS[t.identifier]; delete tapS[t.identifier];
    if (s0 && e.type === 'touchend' && playing() && (G.phase === 'play' || G.phase === 'room') && performance.now() - s0.t < 350 && Math.hypot(t.clientX - s0.x, t.clientY - s0.y) < 14) interact();   // 화면 톡 = 🖐
    if (t.identifier === jid) { jid = null; G.joy = null; knob.style.transform = ''; joy.classList.remove('on'); } if (t.identifier === lid) lid = null; } };
  addEventListener('touchend', tEnd); addEventListener('touchcancel', tEnd);
  const tap = (id, fn) => $(id).addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); if (!G.paused) fn(); }, { passive: false });
  tap('tAct', () => { if (G.phase === 'play' || G.phase === 'room') interact(); });
  tap('tFlash', () => { G.p.flash = !G.p.flash; tone(1800, 0.03, 'square', 0.03); });
  tap('tFb', () => G.phase === 'play' && useFlashbang()); tap('tFl', () => G.phase === 'play' && useFlare()); tap('tDc', () => G.phase === 'play' && useDecoy());
  $('tPause').addEventListener('touchstart', e => { e.preventDefault(); pause(!G.paused); }, { passive: false });
  const run = $('tRun'); run.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); K.ShiftLeft = true; run.classList.add('on'); }, { passive: false });
  for (const ev of ['touchend', 'touchcancel']) run.addEventListener(ev, () => { K.ShiftLeft = false; run.classList.remove('on'); });
  setInterval(() => { const it = G.p.it; [['tFb', it.fb], ['tFl', it.fl], ['tDc', it.dc]].forEach(([id, n]) => { $(id).lastChild.textContent = n; $(id).classList.toggle('off', !n); });
    tc.classList.toggle('show', (G.phase === 'play' || G.phase === 'chase' || G.phase === 'room') && !G.paused); $('tItems').style.display = G.phase === 'play' ? '' : 'none'; $('tFlash').style.display = G.phase === 'chase' ? 'none' : ''; $('tAct').style.display = G.phase === 'chase' ? 'none' : ''; }, 150);
}
function moveP(dt, chase) {
  const p = G.p, jy = G.joy && Math.hypot(G.joy.x, G.joy.y) > 0.18 ? G.joy : null, AR = SET.look !== 'keys', f = jy ? -jy.y : (K.KeyW || (AR && K.ArrowUp) ? 1 : 0) - (K.KeyS || (AR && K.ArrowDown) ? 1 : 0), s = jy ? jy.x : (K.KeyD || (AR && K.ArrowRight) ? 1 : 0) - (K.KeyA || (AR && K.ArrowLeft) ? 1 : 0);
  const want = K.ShiftLeft || K.ShiftRight, moving = f || s, run = want && !p.ex && p.stm > 0 && moving;
  if (run) { p.stm = Math.max(0, p.stm - dt / DRAIN); if (!p.stm) p.ex = true; } else { p.stm = Math.min(1, p.stm + dt / REC); if (p.ex && p.stm >= REARM) p.ex = false; }
  p.running = run;
  const sp = chase ? R_SP * (run ? R_RUN : 1) : run ? RUN : WALK;
  if (!moving) return;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let vx = fx * f + rx * s, vz = fz * f + rz * s; const l = Math.hypot(vx, vz); vx /= l; vz /= l;
  const step = sp * dt;
  for (let k = 0; k < 3; k++) {
    const nx = p.x + vx * step / 3, nz = p.z + vz * step / 3;
    if (chase) { if (!runBlocked(nx, p.z)) p.x = nx; if (!runBlocked(p.x, nz)) p.z = nz; }
    else { if (!blockedAt(nx, p.z)) p.x = nx; if (!blockedAt(p.x, nz)) p.z = nz; }
  }
  p.bob += dt * (run ? 13 : 8.5); p.stepT -= dt; if (p.stepT <= 0) { p.stepT = run ? 0.3 : 0.48; S.myStep(run); }
}
function runBlocked(x, z) { if (x < PR - 3 || z < -RW / 2 + PR || z > RW / 2 - PR) return true; for (const o of G.ob) if (!o.broken && x + PR > o.x0 && x - PR < o.x1 && z + PR > o.z0 && z - PR < o.z1) return true; return false; }

// ───────── 정전·조명
function darkSched(dt) {
  if (G.dark > 0) { if (!G.fin) G.dark -= dt; if (G.dark <= 0) { G.darkNext = G.t + rr(35, 55); toast('💡 불이 들어왔다', '#ccc', 1200); } }
  else if (G.t > G.darkNext) { G.dark = rr(7, 10); S.thud(0.3); toast('⚡ 정전!', '#ff9a3d', 1400); }
}
function lightTick(dt) {
  if (G.lit > 0) G.lit -= dt;
  if (!CO) darkSched(dt);
  const flick = G.dark > 0 ? 0 : (Math.random() < 0.01 ? 0.3 : 1);
  // 손전등 끄면 눈이 어둠에 적응 → 형체는 희미하게 보임. 정전이면 거의 깜깜(그래도 윤곽은)
  G.eye = clamp((G.eye || 0) + (G.p.flash ? -dt * 2 : dt / 1.5), 0, 1);
  const base = G.dark > 0 ? lerp(0.03, 0.09, G.eye) : lerp(0.12, 0.34, G.eye) * flick;
  hemi.intensity = G.lit > 0 ? 1.3 : base;
  const pv = G.dark > 0 ? 0.05 : flick; G.panels.color.setRGB(0.42 * pv, 0.43 * pv, 0.44 * pv);
  for (const f of G.flick) { const on = G.dark > 0 ? 0.03 : (Math.sin(G.t * f.sp + f.ph) + Math.sin(G.t * f.sp * 2.7 + f.ph * 3)) > 0.4 ? 1 : 0.08; f.mat.color.setRGB(0.5 * on, 0.51 * on, 0.52 * on);
    if (on < 0.5 && Math.random() < 0.02 && Math.hypot(f.x - G.p.x, f.z - G.p.z) < 6) tone(120, 0.05, 'sawtooth', 0.012, null, panOf(f.x, f.z)); }
  scene.fog.density = G.lit > 0 ? 0.035 : G.dark > 0 ? 0.07 : lerp(0.06, 0.045, G.eye);
  flash.intensity = G.p.flash ? 40 * (0.96 + Math.random() * 0.04) : 0;
}

// ───────── 끝
function endGame(win, why) {
  G.phase = 'end'; if (document.pointerLockElement) document.exitPointerLock();
  $('endT').textContent = win ? '탈출 성공! 🎉' : '패배 💀'; $('endT').style.color = win ? '#7bd389' : '#ff4f4f';
  const used = TIME_LIMIT - G.timeLeft; $('endS').textContent = `${why}\n(${(used / 60) | 0}분 ${(used % 60) | 0}초)`; $('endS').style.whiteSpace = 'pre-line';
  $('end').classList.remove('hide'); $('big').textContent = ''; $('red').style.opacity = 0;
  if (CO) coEnd(win);
}

// ───────── 협동 (PC · 2~4명) — 방장이 대표님 AI·공유 상태(서랍·열쇠·발전기·엘리베이터·시간·정전)를 계산, 나머지는 자기 위치만 보냄
const CO_QC = ['🔑 열쇠 여기!', '🆘 도와줘!', '👔 대표님 온다!', '🛗 엘베로 와!'];
const coDummy = { id: 'dummy', dummy: true, remote: true, x: cc(2), z: cc(2), hide: -1, flash: false, running: false, leftAt: 0, keys: 0, slots: 0 };
const r2 = v => Math.round((v || 0) * 100) / 100;
const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const coSend = m => { if (!CO || !CO.net) return; if (CO.host) coHostMsg(m, CO.me); else CO.net.send(m); };
const coBcast = m => { if (!CO.host) return; CO.net.bcast(m); coApply(m); };   // 방장: 모두에게 + 나도 적용
const coName = id => (CO.ps[id] && CO.ps[id].name) || '동료';
const coPlayers = () => Object.values(CO.ps).filter(P => !P.gone);
const coInMaze = P => P.id === CO.me ? G.area === 'maze' && G.phase === 'play' : !P.gone && P.px.area === 'maze' && P.px.ph === 'play';
function coMyState() { const p = G.p; return { x: r2(p.x), z: r2(p.z), y: r2(p.y), yaw: +(p.yaw || 0).toFixed(3), pitch: +(p.pitch || 0).toFixed(3), hide: p.dead ? -1 : p.hide, flash: p.flash ? 1 : 0, area: G.area, ph: G.phase, dead: p.dead ? 1 : 0, lives: p.lives, run: p.running ? 1 : 0, ts: Date.now() }; }
function coopInit() {
  for (const pl of CO.players) { const id = 'p' + pl.slot; CO.ps[id] = { id, slot: pl.slot, name: pl.name, st: null, gone: id !== CO.me, px: { id, remote: true, x: cc(2), z: cc(2), hide: -1, flash: false, running: false, leftAt: 0, keys: 0, slots: 0, lives: DF.lives } }; }
  if (!CO.ps[CO.me]) CO.ps[CO.me] = { id: CO.me, slot: CO.slot, name: CO.name };
  Object.assign(CO.ps[CO.me], { px: G.p, gone: false });
  for (const P of Object.values(CO.ps)) if (P.id !== CO.me) P.av = coAvatar(P);   // 조명 수가 바뀌면 셰이더를 다시 만들어 끊기므로 처음에 다 만들어 둠
  for (const o of G.bosses) { const u = o.B.update.bind(o.B); o.B.update = (dt, sp, an, t) => { o.an = an; return u(dt, sp, an, t); }; o.ic = -1; }
  const h = document.createElement('div'); h.id = 'cohud'; document.body.appendChild(h); CO.hud = h;
  const qc = document.createElement('div'); qc.id = 'coqc'; qc.className = 'hide'; qc.innerHTML = CO_QC.map((s, i) => `<div><b>${i + 1}</b>${s}</div>`).join('') + '<small>T 닫기</small>'; document.body.appendChild(qc); CO.qc = qc;
  coChatInit();
  CO.net = connectGame(CO, coOnMsg, coOnPeer);
  // 탭이 뒤로 가거나 창이 다른 창에 가려져 화면 갱신이 멈춰도(알트탭·디스코드) 방장 계산·내 위치 보내기는 계속 — 워커 타이머
  try { const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' }))); let lt = performance.now();
    wk.onmessage = () => { const now = performance.now(), dt = Math.min(0.1, (now - lt) / 1000); lt = now; if (document.hidden || now - (CO.lastFrame || 0) > 150) { G.t += dt; coopTick(dt); } }; } catch {}
}
function coOnPeer(kind, id, m) {
  if (kind === 'join') { let P = CO.ps[id]; if (!P) { P = CO.ps[id] = { id, slot: +id.slice(1), name: cleanName(m && m.name) || '동료', st: null, px: { id, remote: true, x: cc(2), z: cc(2), hide: -1, leftAt: 0, keys: 0, slots: 0 } }; }
    P.gone = false; toast(`👥 ${P.name} 연결됨`, '#9fe0b0', 1600); CO.net.send(id, { t: 'sync', dr: G.drawers.map((q, i) => q.netOpen ? i : -1).filter(i => i >= 0), keys: G.p.keys, slots: G.p.slots, code: G.codeShared ? 1 : 0, gen: G.genOn ? 1 : 0, elev: G.elevOpen ? 1 : 0, dep: G.departed ? 1 : 0, res: CO.res }); }
  if (kind === 'leave') { const P = CO.ps[id]; if (P) P.gone = true; toast(`👋 ${coName(id)} 나감`, '#ff9a3d', 2000); }
  if (kind === 'up' && !CO.host) toast('👥 방장과 연결됨', '#9fe0b0', 1400);
  if (kind === 'down' && G.phase !== 'end') endGame(false, '방장과 연결이 끊겼어요');
  if (kind === 'fail') toast('⚠️ 방장에게 연결하지 못했어요 — 회사·학교 네트워크는 막혀 있을 수 있어요', '#ff6b6b', 6000);
}
function coOnMsg(m, from) { if (CO.host) return coHostMsg(m, from); if (m.t === 'w') return coWorld(m); coApply(m); }
// 방장: 받은 요청 처리(내 것도 여기로)
function coHostMsg(m, from) {
  const P = CO.ps[from]; if (!P) return;
  switch (m.t) {
    case 's': { if (from === CO.me) return; const px = P.px; if (px.hide >= 0 && m.hide < 0) px.leftAt = G.t;
      Object.assign(px, { x: m.x, z: m.z, y: m.y, yaw: m.yaw, hide: m.hide, flash: !!m.flash, running: !!m.run, area: m.area, ph: m.ph, dead: !!m.dead, lives: m.lives }); P.st = m; return; }
    case 'noise': return makeNoise(m.x, m.z, m.r, m.force);
    case 'alert': { const o = coNearestBoss(m.x, m.z); if (o) { const kb = G.b; G.b = o.b; alertBoss(m.x, m.z); G.b = kb; o.tid = from; } return; }
    case 'stun': { const o = G.bosses[m.bi]; if (o) o.b.stun = 5; return; }
    case 'hide': { const q = G.cabs[m.c]; if (q) { q.seenHide = !!m.s; q.stared = 0; q.passAt = -99; } return; }
    case 'drawer': { const q = G.drawers[m.i]; if (!q || q.netOpen) return; q.netOpen = 1; if (q.k === 'key') G.p.keys++; if (q.k === 'code') G.codeShared = 1;
      return coBcast({ t: 'drawer', i: m.i, by: from, keys: G.p.keys, slots: G.p.slots, key: q.k === 'key' ? 1 : 0, code: q.k === 'code' ? 1 : 0 }); }
    case 'gen': { if (G.genOn) return; if (G.p.keys) { G.p.slots += G.p.keys; G.p.keys = 0; } return coBcast({ t: 'keys', by: from, keys: G.p.keys, slots: G.p.slots, gen: G.p.slots >= 4 ? 1 : 0 }); }
    case 'pass': if (G.genOn && !G.elevOpen) coBcast({ t: 'elev', by: from }); return;
    case 'res': CO.res[from] = m.r; return coBcast({ t: 'res', res: CO.res });
    case 'qc': return coBcast({ t: 'qc', by: from, i: m.i | 0 });
    case 'chat': { const t = String(m.s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40); if (t) coBcast({ t: 'chat', by: from, s: t, d: m.d ? 1 : 0 }); return; }
  }
}
// 모두: 방장이 알린 일 적용
function coApply(m) {
  const p = G.p, mine = m.by === CO.me;
  switch (m.t) {
    case 'drawer': { const q = G.drawers[m.i]; if (q && !q.open) { q.open = true; if (q.item) q.pickT = G.t; } p.keys = m.keys; p.slots = m.slots;
      if (m.key && !mine) toast(`🔑 ${coName(m.by)}님이 열쇠 발견! (${p.keys + p.slots}/4)`, '#ffd966', 2200);
      if (m.code && !p.codeFound) { p.codeFound = true; if (!mine) toast(`📝 ${coName(m.by)}님이 비밀번호 발견 → ${G.code}`, '#ffd966', 3800); }
      return; }
    case 'keys': p.keys = m.keys; p.slots = m.slots; G.gen.slotsM.forEach((mm, i) => mm.material.color.set(i < p.slots ? 0xffd23a : 0x401010));
      if (m.gen) { if (!G.genOn) startGen(); }
      else { if (mine) S.key(); toast((mine ? '🔑 발전기에 열쇠를 꽂았다' : `🔑 ${coName(m.by)}님이 발전기에 열쇠를 꽂았다`) + ` (${p.slots}/4)` + (p.slots < 4 ? ' — 서랍에서 더 찾자' : ''), '#ffd966', 2400); }
      return;
    case 'elev': return coOpenElev(m.by);
    case 'depart': return coDepart();
    case 'caught': { if (G.scareT > 0 || p.dead || G.phase !== 'play' || G.area !== 'maze') return; const o = G.bosses[m.bi] || G.bosses[0]; G.b = o.b; G.boss = o.B; return caught(m.line); }
    case 'alarm': if (!p.dead && G.area === 'maze') { tone(150, 0.5, 'sawtooth', 0.06, 90); shout('도망가세요!!', '#ff1f1f', 2200, '"' + m.line + '" — 캐비닛에 숨거나 흰 선 안으로!'); } return;
    case 'over': CO.over = 1; if (G.phase !== 'end') endGame(false, m.why); return;
    case 'res': CO.res = m.res || {}; return coResRender();
    case 'chat': return coChatShow(m.by, m.s, m.d);
    case 'qc': { const P = CO.ps[m.by]; toast(`💬 ${coName(m.by)}: ${CO_QC[m.i] || ''}`, COLORS[P ? P.slot : 0], 2600); tone(1180, 0.08, 'triangle', 0.04); return; }
    case 'sync': for (const i of m.dr || []) { const q = G.drawers[i]; if (q && !q.open) { q.open = true; if (q.item) q.item.visible = false; } }
      p.keys = m.keys; p.slots = m.slots; G.gen.slotsM.forEach((mm, i) => mm.material.color.set(i < p.slots ? 0xffd23a : 0x401010));
      if (m.code) p.codeFound = true; if (m.gen && !G.genOn) startGen(); if (m.elev && !G.elevOpen) coOpenElev(); CO.res = m.res || {}; if (m.dep) coDepart(); return;
  }
}
// 나 아닌 사람: 방장이 보낸 세계 상태
function coWorld(m) {
  CO.wPrev = CO.wb; CO.wDt = CO.wTs ? clamp((m.ts - CO.wTs) / 1000, 0.03, 0.5) : 0.08; CO.wTs = m.ts; CO.wAt = performance.now();
  CO.wb = m.b; CO.board = m.bd || null; G.timeLeft = m.tl;
  if (G.area === 'maze' && G.phase === 'play' && !G.genOn) { if (m.dk > 0 && !(G.dark > 0)) { S.thud(0.3); toast('⚡ 정전!', '#ff9a3d', 1400); } else if (!(m.dk > 0) && G.dark > 0) toast('💡 불이 들어왔다', '#ccc', 1200); }
  G.dark = m.dk || 0;
  for (const [id, s] of Object.entries(m.ps || {})) { if (id === CO.me) continue; const P = CO.ps[id]; if (!P) continue; P.st = s; P.gone = false; }
  for (const P of Object.values(CO.ps)) if (P.id !== CO.me && !(P.id in (m.ps || {}))) P.gone = true;
}
function coWorldMsg() {
  const ps = {}; for (const P of Object.values(CO.ps)) if (P.st && (P.id === CO.me || !P.gone)) ps[P.id] = P.st;
  return { t: 'w', ts: Date.now(), tl: Math.round(G.timeLeft * 10) / 10, dk: G.dark > 0 ? +G.dark.toFixed(1) : 0, bd: CO.board || null, ps,
    b: G.bosses.map(o => { const b = o.b, I = b.mode === 'inspect' && b.insp ? b.insp : null, ic = I ? G.cabs.indexOf(I.q) : -1;
      return [r2(b.x), r2(b.z), +(b.yaw || 0).toFixed(3), r2(b.speed), o.an || 'idle', b.mode, b.stun > 0 ? +b.stun.toFixed(1) : 0, o.B.group.visible ? 1 : 0, ic, ic >= 0 ? r2(G.cabs[ic].hinge.rotation.y) : 0]; }) };
}
function coNearestBoss(x, z) { let r = null, bd = 1e9; for (const o of G.bosses) { const d = Math.hypot(o.b.x - x, o.b.z - z); if (d < bd) { bd = d; r = o; } } return r; }
function coNearest() { const o = coNearestBoss(G.p.x, G.p.z); if (o) { G.b = o.b; G.boss = o.B; } }
// 방장: 대표님마다 «주변 사람»(쫓던 사람 유지, 아니면 가장 가까운 사람)을 기준으로 원래 AI를 돌림
function coHostSim(dt) {
  if (G.departed || CO.over) return;
  const L = coPlayers(), live = L.filter(P => !P.px.dead), inMaze = live.filter(coInMaze);
  if (inMaze.length) { G.timeLeft -= dt; if (G.timeLeft <= 0) return coOver('출근 시간이 됐다… 다 같이 밤샘 확정'); if (!G.genOn) { MUTE = G.area !== 'maze'; darkSched(dt); MUTE = false; } }
  if (L.length && !live.length) return coOver('모두 잡혔다… 오늘은 다 같이 야근 확정');
  const me = G.p, team = { keys: me.keys, slots: me.slots }, valid = P => coInMaze(P) && !P.px.dead && !(P.px.inv > G.t);
  for (const o of G.bosses) {
    if (G.scareT > 0 && o.B === G.scareBoss) continue;
    o.B.group.visible = true;
    let T = o.tid && (o.b.mode === 'chase' || o.b.mode === 'inspect') ? L.find(P => P.id === o.tid && valid(P)) : null;
    if (!T) { let bd = 1e9; for (const P of L) if (valid(P)) { const d = Math.hypot(P.px.x - o.b.x, P.px.z - o.b.z); if (d < bd) { bd = d; T = P; } } }
    const tp = T ? T.px : coDummy; o.tid = T ? T.id : null; o.local = tp === me;
    if (tp !== me) Object.assign(tp, team);
    G.b = o.b; G.boss = o.B; G.p = tp; MUTE = tp !== me;
    try { bossTick(dt); } finally { G.p = me; MUTE = false; }
  }
  for (const P of L) { const px = P.px; if (!valid(P) || !px.running || px.hide >= 0 || inSafe(px.x, px.z)) continue; P.nT = (P.nT || 0) - dt; if (P.nT <= 0) { P.nT = 0.3; makeNoise(px.x, px.z, 10); } }   // 대상이 아닌 사람 뛰는 소리도 들림
  coNearest();
  if (G.elevOpen) { const e = G.exit, ins = live.filter(P => coInMaze(P) && P.px.hide < 0 && cell(P.px.x) === e.x && cell(P.px.z) === e.y);
    CO.board = [ins.length, live.length];
    if (live.length && ins.length === live.length) { CO.boardT += dt; if (CO.boardT > 1.5) coBcast({ t: 'depart' }); } else CO.boardT = 0; }
}
function coOver(why) { if (CO.over) return; CO.over = 1; coBcast({ t: 'over', why }); }
// 대표님한테 잡힘(방장 계산): 다른 사람이면 그 사람 화면에서 점프스케어
function bossCatch(line) { if (G.p.remote) { if (!G.p.dummy) coCatchRemote(G.p, line); return; } caught(line); }
function coCatchRemote(tp, line) {
  const bi = G.bosses.findIndex(o => o.b === G.b); CO.net.send(tp.id, { t: 'caught', line, bi }); tp.inv = G.t + 5;
  const [bx, by] = randomFloor(); Object.assign(G.b, { x: cc(bx), z: cc(by), mode: 'patrol', path: [], pause: 4, insp: null }); G.boss.group.position.set(G.b.x, 0, G.b.z);
  for (const q of G.cabs) q.hinge.rotation.y = 0;
}
function coAlarm(tp) { if (!tp.dummy) CO.net.send(tp.id, { t: 'alarm', line: pickR(LINES) }); }
// 나 아닌 사람: 대표님은 받은 대로 보여 줌
function coClientBosses(dt) {
  if (!CO.wb || G.departed) return;
  G.bosses.forEach((o, i) => {
    const s = CO.wb[i]; if (!s) return; const [x, z, yaw, sp, an, mode, stun, vis, ic, ih] = s, b = o.b;
    if (ic !== o.ic) { if (o.ic >= 0 && G.cabs[o.ic]) G.cabs[o.ic].hinge.rotation.y = 0; o.ic = ic; o.said = 0; }
    if (ic >= 0 && G.cabs[ic]) { G.cabs[ic].hinge.rotation.y = ih;
      if (G.p.hide === ic && an === 'stare') { G.heartT = (G.heartT || 0) - dt; if (G.heartT <= 0) { G.heartT = 0.42; S.heart(0.28); } if (!o.said) { o.said = 1; tone(110, 0.4, 'sawtooth', 0.03, 80); toast('"…거기 누구 있나?"', '#ff9a3d', 1500); } } }
    if (G.scareT > 0 && o.B === G.scareBoss) return;
    const pv = CO.wPrev && CO.wPrev[i]; let vx = 0, vz = 0;
    if (pv && Math.hypot(x - pv[0], z - pv[1]) < 3 && sp > 0) { vx = (x - pv[0]) / CO.wDt; vz = (z - pv[1]) / CO.wDt; const vl = Math.hypot(vx, vz), mx = Math.max(sp, 0.1) * 1.3; if (vl > mx) { vx *= mx / vl; vz *= mx / vl; } }
    const age = Math.min(0.2, (performance.now() - CO.wAt) / 1000), tx = x + vx * age, tz = z + vz * age;
    const ddx = tx - b.x, ddz = tz - b.z, dd = Math.hypot(ddx, ddz);   // 6m 넘는 진짜 순간이동(잡은 뒤 이동)만 바로, 나머지는 속도 제한 두고 미끄러지듯 따라감
    if (dd > 6) { b.x = tx; b.z = tz; } else if (dd > 1e-4) { const stp = Math.min(dd * Math.min(1, dt * 14), Math.max(5, (sp || 0) * 1.6, dd * 2.5) * dt); b.x += ddx / dd * stp; b.z += ddz / dd * stp; } b.yaw = yaw; b.mode = mode; b.stun = stun; b.speed = sp;
    const B = o.B; B.group.visible = !!vis; B.group.position.set(b.x, 0, b.z); B.group.rotation.y = lerpAngle(B.group.rotation.y, yaw, Math.min(1, dt * 8)); B.group.rotation.z = stun > 0 ? Math.sin(G.t * 6) * 0.05 : 0;
    B.update(dt, sp, an || 'idle', G.t);
  });
  coNearest();
}
function coSteps(dt) {   // 내 화면 기준이 아닌 대표님 발소리
  if (G.area !== 'maze' || G.phase !== 'play' || G.departed) return;
  for (const o of G.bosses) { if (o.local || !o.B.group.visible) continue; const b = o.b; if (!(b.speed > 0)) continue;
    const d = Math.hypot(b.x - G.p.x, b.z - G.p.z); o.stT = (o.stT || 0) - dt; if (o.stT <= 0) { o.stT = b.mode === 'chase' || b.mode === 'hunt' ? 0.3 : 0.5; if (d < 24) S.step(clamp(0.35 / (1 + d * 0.35), 0.01, 0.3), panOf(b.x, b.z)); } }
}
// 동료 모습: 색 몸통 + 이름표(벽 너머로도 보임) + 손전등 빛
function coAvatar(P) {
  const g = new THREE.Group(), col = new THREE.Color(COLORS[P.slot] || '#ffffff'), vis = new THREE.Group(); g.add(vis);   // vis = 몸(모델 불러오기 전엔 임시 캡슐)
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.72, 4, 10), new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, emissive: col, emissiveIntensity: 0.12 })); body.position.y = 0.95; vis.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), new THREE.MeshStandardMaterial({ color: 0xe8c4a0, roughness: 0.8 })); head.position.y = 1.58; vis.add(head);
  const lt = new THREE.SpotLight(0xf4f6ff, 0, 18, 0.45, 0.55, 1.4), tg = new THREE.Object3D(); lt.position.set(0.2, 1.45, -0.25); tg.position.set(0.2, 1.3, -5); lt.target = tg; g.add(lt, tg);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: ctex(256, 64, c => { c.font = '900 34px "Malgun Gothic"'; c.textAlign = 'center'; c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,.85)'; c.strokeText(P.name, 128, 45); c.fillStyle = COLORS[P.slot] || '#fff'; c.fillText(P.name, 128, 45); }), depthTest: false, transparent: true }));
  tag.scale.set(1.2, 0.3, 1); tag.position.y = 2.1; tag.renderOrder = 9; g.add(tag);
  g.position.set(0, -50, 0); scene.add(g); vis.visible = tag.visible = false;
  const A = { g, vis, body, head, lt, tg, tag, t: 0, on: 0, sp: 0 };
  const n = P.slot + 1; loadStaff(n).then(src => { A.st = makeStaff(src); A.st.group.rotation.y = Math.PI; body.visible = head.visible = false; vis.add(A.st.group); A.headTop = new THREE.Box3().setFromObject(A.st.group).max.y; tag.position.y = A.headTop + 0.22; }).catch(e => console.warn('동료 모델 실패', n, e));   // 1·3 남자, 2·4 여자 직원
  return A;
}
// ── 채팅: Enter 로 입력(입력 중엔 멈춤) · 보낸 말은 머리 위 말풍선 4초 + 왼쪽 아래 기록
function coChatInit() {
  const log = document.createElement('div'); log.id = 'coLog'; document.body.appendChild(log); CO.log = log;
  const box = document.createElement('div'); box.id = 'coChat'; box.className = 'hide';
  box.innerHTML = '<input id="coChatIn" maxlength="40" autocomplete="off" placeholder="할 말 입력 (Enter 보내기 · Esc 취소) — 입력 중엔 멈춰요">'; document.body.appendChild(box);
  const inp = box.querySelector('input'); CO.chatBox = box; CO.chatIn = inp;
  inp.addEventListener('keydown', e => {
    e.stopPropagation(); if (e.isComposing || e.keyCode === 229) return;   // 한글 조합 중 Enter 는 글자 확정
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); const t = inp.value.trim().slice(0, 40); if (t) coSend({ t: 'chat', s: t, d: G.p.dead ? 1 : 0 }); coChatClose(); }
    else if (e.code === 'Escape') { e.preventDefault(); coChatClose(); }
  });
  inp.addEventListener('blur', () => { if (CO.chatOn) setTimeout(() => CO.chatOn && inp.focus(), 0); });
}
function coChatOpen() {
  if (!CO.chatIn || G.phase === 'menu') return; for (const k in K) K[k] = false;   // 걷던 키 떼기
  CO.chatOn = 1; CO.qc.classList.add('hide'); CO.chatBox.classList.remove('hide'); CO.chatIn.value = ''; CO.chatIn.focus(); CO.log.classList.add('open');
}
function coChatClose() { CO.chatOn = 0; CO.chatBox.classList.add('hide'); CO.chatIn.blur(); CO.log.classList.remove('open'); if (!TEST && !MOBILE && !locked && G.phase === 'play') { try { const r = renderer.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} setTimeout(() => { if (!locked && !G.paused && G.phase === 'play') pause(true); }, 400); } }   // 마우스 잠금이 안 돌아오면 일시정지 화면(클릭해서 계속)
function coChatShow(by, text, dead) {
  const P = CO.ps[by], col = COLORS[P ? P.slot : 0] || '#fff', mine = by === CO.me;
  const row = document.createElement('div'), nm = document.createElement('b'), tx = document.createElement('span');
  nm.textContent = (dead ? '👻 ' : '') + coName(by) + (mine ? ' (나)' : ''); nm.style.color = col; tx.textContent = text; row.append(nm, tx); CO.log.appendChild(row);
  while (CO.log.children.length > 6) CO.log.firstChild.remove();
  setTimeout(() => row.classList.add('old'), 8000);
  if (!mine) tone(990, 0.06, 'triangle', 0.035);
  const A = P && P.av; if (!A || mine || dead) return;   // 말풍선: 살아 있는 동료 머리 위
  const lines = []; let cur = ''; for (const ch of text) { cur += ch; if (cur.length >= 14) { lines.push(cur); cur = ''; } } if (cur) lines.push(cur);
  const h = 30 + lines.length * 34;
  const tex = ctex(512, 160, c => { c.clearRect(0, 0, 512, 160); c.font = '800 28px "Malgun Gothic"'; const w = Math.min(500, Math.max(...lines.map(l => c.measureText(l).width)) + 36), x0 = 256 - w / 2, y0 = 160 - h - 14;
    c.fillStyle = 'rgba(255,255,255,.93)'; c.beginPath(); c.roundRect(x0, y0, w, h, 16); c.fill(); c.beginPath(); c.moveTo(246, y0 + h); c.lineTo(266, y0 + h); c.lineTo(256, y0 + h + 12); c.fill();
    c.fillStyle = '#111'; c.textAlign = 'center'; lines.forEach((l, i) => c.fillText(l, 256, y0 + 40 + i * 34)); });
  if (!A.bub) { A.bub = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true })); A.bub.scale.set(1.6, 0.5, 1); A.bub.renderOrder = 10; A.g.add(A.bub); }
  if (A.bub.material.map) A.bub.material.map.dispose(); A.bub.material.map = tex; A.bub.material.needsUpdate = true; A.bubUntil = performance.now() + 4500;
}
function coAvatars(dt) {
  for (const P of Object.values(CO.ps)) {
    const A = P.av; if (!A) continue; const s = P.st;
    const show = !!s && !P.gone && !s.dead && s.hide < 0 && s.ph === 'play' && G.phase === 'play' && s.area === G.area && (G.area === 'maze' || G.area === 'intro') && !G.departed && !(G.p.dead && CO.spec === P.id);
    A.vis.visible = A.tag.visible = show; if (A.bub) { A.bub.visible = show && performance.now() < A.bubUntil; A.bub.position.y = A.tag.position.y + 0.3; } if (show && A.st) A.tag.position.y = (A.headTop || 1.75) + 0.22 + A.st.group.parent.position.y; A.lt.intensity = show && s.flash ? 28 : 0;
    if (!show) { A.on = 0; continue; }
    if (A.last !== s) {   // 새 값: 직전 값과의 차이로 속도(텔레포트·리스폰은 0)
      const q = A.last, dts = q && s.ts && q.ts ? (s.ts - q.ts) / 1000 : 0;
      if (q && dts >= 0.03 && dts < 0.6 && Math.hypot(s.x - q.x, s.z - q.z) < 4) { A.vx = lerp(A.vx || 0, (s.x - q.x) / dts, 0.5); A.vz = lerp(A.vz || 0, (s.z - q.z) / dts, 0.5); }
      else { A.vx = A.vz = 0; if (!q || Math.hypot(s.x - q.x, s.z - q.z) >= 6) A.on = 0; }   // 끊겼다 다시 와도 미끄러지듯 따라감 · 리스폰 같은 6m+ 이동만 바로
      A.last = s; A.rxAt = performance.now();
    }
    const age = Math.min(0.4, (performance.now() - (A.rxAt || 0)) / 1000 + 0.05), tx = s.x + (A.vx || 0) * age, tz = s.z + (A.vz || 0) * age;
    const g = A.g;
    if (!A.on) g.position.set(tx, s.y || 0, tz);   // 처음 보일 때·6m+ 순간이동(리스폰)만 바로 그 자리
    else {   // 나머지는 걷는 속도 이상으로 튀지 않게 따라감(끊겼다 다시 와도 미끄러지듯)
      const dx = tx - g.position.x, dz = tz - g.position.z, d = Math.hypot(dx, dz), vmax = Math.max(4, Math.hypot(A.vx || 0, A.vz || 0) * 1.6, d * 2.5), st = Math.min(d, d * Math.min(1, dt * 24), vmax * dt);
      if (d > 1e-4) g.position.set(g.position.x + dx / d * st, lerp(g.position.y, s.y || 0, Math.min(1, dt * 14)), g.position.z + dz / d * st);
    }
    A.on = 1; g.rotation.y = lerpAngle(g.rotation.y, s.yaw, Math.min(1, dt * 14));
    A.sp = lerp(A.sp, Math.min(Math.hypot(A.vx || 0, A.vz || 0), 6.5), Math.min(1, dt * 8)); A.t += dt * A.sp * 2.4;
    if (A.st) A.st.update(dt, A.sp < 0.4 ? 0 : A.sp, s.pitch || 0, !!s.run && A.sp > 2);
    else { A.body.position.y = 0.95 + Math.abs(Math.sin(A.t)) * 0.05; A.head.position.y = A.body.position.y + 0.63; A.body.rotation.z = Math.sin(A.t) * 0.06; }
    A.tg.position.set(0.2, 1.45 + Math.tan(clamp(s.pitch || 0, -1.2, 1.2)) * 5, -5);
  }
}
function coMini(mg, u) {
  for (const P of Object.values(CO.ps)) { const s = P.st; if (P.id === CO.me || !s || P.gone || s.dead || s.area !== 'maze' || s.ph !== 'play') continue;
    mg.fillStyle = COLORS[P.slot] || '#fff'; mg.strokeStyle = '#000'; mg.lineWidth = 1.5; mg.beginPath(); mg.arc(s.x / CS * u, s.z / CS * u, u * 0.42, 0, 7); mg.fill(); mg.stroke(); }
}
function coHud() {
  const show = G.phase === 'play' || G.phase === 'end'; CO.hud.style.display = show ? 'flex' : 'none'; if (!show) return;
  const rows = Object.values(CO.ps).sort((a, b) => a.slot - b.slot).map(P => {
    const me = P.id === CO.me, s = me ? coMyState() : P.st, r = CO.res[P.id]; let t;
    if (!me && P.gone) t = '<span class="off">연결 안 됨</span>'; else if (r === 'win') t = '🎉 탈출'; else if (r === 'lose') t = '💀 잡힘'; else if (!s) t = '…'; else if (s.dead) t = '👻 관전';
    else if (s.ph === 'elev' || s.ph === 'room' || s.ph === 'chase') t = '🏃 탈출 중'; else if (s.ph !== 'play') t = '🎬 시작 전'; else if (s.area === 'intro') t = '🏢 1층'; else if (s.hide >= 0) t = '🗄️ 숨음'; else t = '❤️'.repeat(Math.max(0, s.lives));
    return `<div><i style="background:${COLORS[P.slot]}"></i><b>${escH(P.name)}${me ? ' (나)' : ''}</b><span>${t}</span></div>`;
  }).join('');
  CO.hud.innerHTML = rows + (G.elevOpen && CO.board && !G.departed ? `<div class="bd">🛗 탑승 ${CO.board[0]}/${CO.board[1]}</div>` : '') + (G.phase === 'play' && G.area === 'maze' ? '<div class="tip">Enter 채팅 · T 빠른 말</div>' : '');
}
// 엘리베이터: 비밀번호를 풀면 문 앞 칸이 «탑승» 칸 — 대표님은 못 들어옴, 살아 있는 사람이 모두 모이면 출발
function coOpenElev(by) {
  if (G.elevOpen) return; G.elevOpen = 1; const e = G.exit; G.safe.add(e.y * W + e.x);
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), new THREE.MeshBasicMaterial({ map: ctex(256, 256, c => { c.fillStyle = 'rgba(40,255,110,.22)'; c.fillRect(0, 0, 256, 256); c.strokeStyle = 'rgba(120,255,160,.95)'; c.lineWidth = 12; c.strokeRect(8, 8, 240, 240); c.fillStyle = '#c8ffd8'; c.font = '900 64px "Malgun Gothic"'; c.textAlign = 'center'; c.fillText('탑승', 128, 152); }), transparent: true, depthWrite: false }));
  pl.rotation.x = -Math.PI / 2; pl.rotation.z = Math.atan2(-e.dx, -e.dy); pl.position.set(cc(e.x), 0.02, cc(e.y)); G.world.add(pl);
  if (G.exitLight) { G.exitLight.color.set(0x5dff8a); G.exitLight.intensity = 9; }
  if (CO.host) for (const o of G.bosses) if (cell(o.b.x) === e.x && cell(o.b.z) === e.y) {
    const nx = e.x - e.dx, ny = e.y - e.dy, ok = G.map[ny] && G.map[ny][nx] === 0 && !G.safe.has(ny * W + nx), [fx, fy] = ok ? [nx, ny] : randomFloor();
    Object.assign(o.b, { x: cc(fx), z: cc(fy), path: [], mode: 'search', searchUntil: G.t + 4, tgt: [fx, fy], insp: null }); }
  S.ding(); if (!G.p.dead) shout('🛗 엘리베이터 문이 열렸다!', '#7bd389', 4000, (by && by !== CO.me ? coName(by) + '님이 비밀번호를 풀었다 · ' : '') + '모두 초록 «탑승» 칸에 모이면 출발 — 대표님은 못 들어온다');
}
function coDepart() {
  if (G.departed) return; G.departed = 1;
  for (const P of Object.values(CO.ps)) if (P.av) { P.av.vis.visible = P.av.tag.visible = false; P.av.lt.intensity = 0; }
  if (G.phase === 'end') return;
  if (G.p.dead || G.phase !== 'play') { endGame(false, '동료들이 엘리베이터를 탔다…\n결과를 기다리는 중'); $('endT').textContent = '👻 관전 끝'; $('endT').style.color = '#aaa'; return; }
  if (G.pad != null) { G.pad = null; $('pad').classList.add('hide'); }
  if (G.p.hide >= 0) leaveCab();
  startFinale();
}
// 목숨을 다 쓰면 관전
function coDie() {
  const p = G.p; p.dead = true; p.lives = 0; p.hide = -1; $('slit').classList.remove('on'); coSend({ t: 'res', r: 'dead' });
  toast('💀 목숨을 다 썼다…\n👻 관전 모드 — Space: 다른 동료 보기', '#ff6b6b', 4200); CO.spec = null; coSpecNext(true);
}
const coSpecCands = () => Object.values(CO.ps).filter(P => P.id !== CO.me && !P.gone && P.st && !P.st.dead && P.st.ph === 'play');
function coSpecNext(quiet) { const L = coSpecCands(); if (!L.length) { CO.spec = null; return; } const i = L.findIndex(P => P.id === CO.spec); CO.spec = L[(i + 1) % L.length].id; if (!quiet) toast(`👻 관전: ${coName(CO.spec)}`, COLORS[CO.ps[CO.spec].slot], 1400); }
function coSpecFollow() {
  let P = CO.ps[CO.spec]; if (!P || P.gone || !P.st || P.st.dead || P.st.ph !== 'play') { coSpecNext(true); P = CO.ps[CO.spec]; } if (!P) return;
  const s = P.st, p = G.p;
  if (s.area !== G.area && (s.area === 'maze' || s.area === 'intro')) { G.area = s.area; G.world.visible = s.area === 'maze'; G.intro.visible = s.area === 'intro'; }
  Object.assign(p, { x: s.x, z: s.z, y: s.y, yaw: s.yaw, pitch: s.pitch, hide: s.hide, flash: !!s.flash });
}
const coCabTaken = i => Object.values(CO.ps).some(P => P.id !== CO.me && !P.gone && P.st && !P.st.dead && P.st.ph === 'play' && P.st.hide === i);
function coEnd(win) {
  if (CO.ended) return; CO.ended = 1;
  if (!G.p.dead && !CO.over && G.phase === 'end') coSend({ t: 'res', r: win ? 'win' : 'lose' });
  let box = $('coRes'); if (!box) { box = document.createElement('div'); box.id = 'coRes'; $('endS').after(box); }
  $('againBtn').textContent = CO.host ? '👥 같은 방으로 다시 (R)' : '👥 방으로 돌아가기 (R)'; coResRender();
}
function coResRender() {
  const box = $('coRes'); if (!box) return; const L = Object.values(CO.ps).sort((a, b) => a.slot - b.slot);
  const lab = { win: '🎉 탈출!', lose: '💀 잡힘', dead: '💀 목숨 0' }, done = L.filter(P => CO.res[P.id]).length, w = L.filter(P => CO.res[P.id] === 'win').length;
  box.innerHTML = L.map(P => `<div><i style="background:${COLORS[P.slot]}"></i>${escH(P.name)} — ${lab[CO.res[P.id]] || (CO.over ? '💀' : '⏳ 진행 중')}</div>`).join('') + (done === L.length || CO.over ? `<div class="sum">👥 ${L.length}명 중 ${w}명 퇴근 성공!</div>` : '');
}
function coToLobby() { location.href = location.pathname + '?coop=lobby' + (TEST ? '&test' : ''); }
function coopTick(dt) {
  if (!CO.net) return;
  CO.sendT -= dt; if (CO.sendT <= 0) { CO.sendT = 1 / 30; const s = coMyState(); if (CO.host) CO.ps[CO.me].st = s; else CO.net.send({ t: 's', ...s }); }
  if (G.p.dead && G.phase === 'play') coSpecFollow();
  if (CO.host) { coHostSim(dt); CO.wT -= dt; if (CO.wT <= 0) { CO.wT = 1 / 20; CO.net.bcast(coWorldMsg()); } }
  else coClientBosses(dt);
  coAvatars(dt); coSteps(dt);
  CO.hudT = (CO.hudT || 0) - dt; if (CO.hudT <= 0) { CO.hudT = 0.25; coHud(); }
}
window.__co = CO;

// ───────── 메인 루프
build(); buildIntro(); G.area = 'menu'; hud();
if (CO) coopInit();
let last = performance.now(), hudT = 0;
let stepping = false, MS = null;
function frame(now) {
  if (!stepping) requestAnimationFrame(frame);
  const dt = stepping ? (window.__sdt || 0.05) : Math.min(0.05, (now - last) / 1000); last = now;
  if ((G.paused && !CO) || (window.__freeze && !stepping)) { if (window.__cam) { const c = window.__cam; cam.position.set(...c.p); cam.lookAt(...c.l); } if (G.phase === 'menu' && MS) renderer.render(MS.scene, MS.cam); else renderer.render(scene, cam); return; }   // __freeze = 시험 캡처 중 실시간 진행 멈춤
  G.t += dt;
  if (['play', 'chase', 'room', 'elev'].includes(G.phase) && !(G.scareT > 0)) lookKeys(dt);
  if (CO) { CO.lastFrame = performance.now(); coopTick(dt); }
  const p = G.p;
  if (G.scareT > 0) {
    G.scareT -= dt; scareTick(dt); $('prompt').style.display = 'none'; obj.style.display = 'none'; arrow.style.display = 'none'; renderer.render(scene, cam);
    if (G.scareT <= 0) { scareEnd(); const f = G.scareAfter; G.scareAfter = null; f && f(); }
    return;
  }
  if (G.phase === 'play') {
    const inMaze = G.area === 'maze';
    if (inMaze && !CO) { G.timeLeft -= dt; if (G.timeLeft <= 0) return endGame(false, '출근 시간이 됐다… 밤샘 확정'); }
    if (p.hide < 0 && G.pad == null && G.area !== 'down' && !p.dead) moveP(dt, false); else p.running = false;
    // 계단: 높이 + 중간에서 1층 ↔ 지하 바꿔 타기
    { const fr = G.area === 'intro' ? SI : SM, on = (G.area === 'intro' || G.area === 'maze') && inShaft(fr, p.x, p.z, 0.2);
      p.y = on ? fr.base + stairH(p.x - fr.ox) : 0;
      if (on && G.area === 'intro' && p.x - SI.ox > SMID + 0.3) { G.area = 'maze'; p.x += SM.ox - SI.ox; p.z += SM.oz - SI.oz; p.y = SM.base + stairH(p.x - SM.ox); G.intro.visible = false; G.world.visible = true;
        if (!G.wentDown) { G.wentDown = 1; G.b.pause = 6; toast('지하 1층, 불 꺼진 사무실\n어딘가에서 대표님 발소리가 들린다…', '#ddd', 3500); } }
      else if (on && G.area === 'maze' && p.x - SM.ox < SMID - 0.3 && !G.fin) { G.area = 'intro'; p.x += SI.ox - SM.ox; p.z += SI.oz - SM.oz; p.y = SI.base + stairH(p.x - SI.ox); G.intro.visible = true; G.world.visible = false; toast('1층 내 자리 — SAFE', '#9fe0b0', 1400); }
      G.stairK = on ? clamp((p.x - fr.ox) / SL, 0, 1) : null; }
    if (inMaze) { if (!CO) tickBosses(dt); lightTick(dt); if (G.fin) finaleTick(dt); } else { hemi.intensity = 0.5; flash.intensity = G.p.flash ? 20 : 0; scene.fog.density = 0.02; }
    if (G.stairK != null) { hemi.intensity = lerp(0.45, 0.12, G.stairK); scene.fog.density = lerp(0.02, 0.06, G.stairK); }
    if (G.genHum) G.genHum.gain.setTargetAtTime(inMaze ? clamp(0.07 / (1 + Math.hypot(G.gen.cx - p.x, G.gen.cz - p.z) * 0.3), 0, 0.07) : 0, AC.currentTime, 0.2);
    // 미끼 울림
    { const q = G.navUntil > G.t ? navKey() : null; prewarm(); if (q) { G.navLt.position.set(q.cx + q.face[0] * 0.6, 1.2, q.cz + q.face[1] * 0.6); G.navLt.intensity = 2 + Math.sin(G.t * 8) * 1.5; } else G.navLt.intensity = 0; }
    if (G.decoy) { const dc = G.decoy, u = G.t - dc.t0;
      if (u < 0.55) { const k = u / 0.55; dc.mesh.position.set(lerp(dc.from.x, dc.x, k), 1.3 + Math.sin(k * Math.PI) * 0.9 - 1.28 * k, lerp(dc.from.z, dc.z, k)); dc.ph.rotation.set(k * 9, k * 5, 0); }
      else { if (!dc.landed) { dc.landed = true; dc.mesh.position.set(dc.x, 0, dc.z); dc.ph.rotation.set(0, Math.random() * 6, 0); dc.ring.visible = dc.tag.visible = true; S.thud(0.12, panOf(dc.x, dc.z)); makeNoise(dc.x, dc.z, 99, true); }
        dc.ringT -= dt; if (dc.ringT <= 0) { dc.ringT = 0.9; dc.ringK = 0; S.ring(panOf(dc.x, dc.z)); }
        dc.ringK = (dc.ringK || 0) + dt; const rk = Math.min(1, dc.ringK / 0.9); dc.ring.scale.setScalar(1 + rk * 5); dc.ring.material.opacity = 0.85 * (1 - rk);
        dc.lt.intensity = 2.5 + Math.sin(G.t * 18) * 1.5; dc.ph.position.x = Math.sin(G.t * 40) * 0.01;   // 진동
        dc.tag.position.y = 1.3 + Math.sin(G.t * 3) * 0.08; dc.tag.material.opacity = dc.until - G.t < 2 ? 0.5 + 0.5 * Math.sin(G.t * 12) : 1; }
      if (G.t > dc.until) { decoyOff(dc); G.decoy = null; toast('📱 미끼 배터리 끝', '#aaa', 1000); } }
    // 심장 소리·붉은 테두리
    const d = inMaze ? Math.hypot(G.b.x - p.x, G.b.z - p.z) : 99;
    bossThemeTick(dt, p.hide >= 0 ? d * 0.8 : d, G.b.mode === 'chase' || G.b.mode === 'hunt');
    G.heartT = (G.heartT || 0) - dt; if (d < 13 && G.heartT <= 0) { G.heartT = lerp(0.32, 1.1, d / 13); S.heart(clamp(0.22 - d * 0.014, 0.03, 0.22)); }
    $('red').style.opacity = G.b.mode === 'chase' ? clamp(1 - d / 12, 0.15, 0.8) : clamp(0.5 - d / 16, 0, 0.4);
    // 카메라
    for (const cq of G.cabs) cq.hinge.visible = !(p.hide >= 0 && G.cabs[p.hide] === cq && Math.abs(cq.hinge.rotation.y) < 0.05);
    if (p.hide >= 0) { const q = G.cabs[p.hide]; const br = Math.sin(G.t * 1.6) * 0.004; cam.position.set(q.cx + q.face[0] * 0.28, 1.72 + br, q.cz + q.face[1] * 0.28); cam.rotation.set(p.peekP || 0, Math.atan2(-q.face[0], -q.face[1]) + (p.peek || 0), 0, 'YXZ'); flash.intensity = 0; }
    else { cam.position.set(p.x, 1.62 + (p.y || 0) + Math.sin(p.bob) * 0.045, p.z); cam.rotation.set(p.pitch, p.yaw, 0); }
    const q = p.hide < 0 && !p.dead ? facingProp() : null;
    $('prompt').style.display = !p.dead && (q || p.hide >= 0) ? 'block' : 'none';
    $('prompt').textContent = mk(p.hide >= 0 ? 'Space 나오기' : q ? (q.type === 'drawer' ? 'Space 서랍 열기' : q.type === 'cab' ? 'Space 캐비닛에 숨기' : q.type === 'stair' ? (G.fin && (G.fin.stage === 'escape' || G.fin.open) ? 'Space 비상계단으로!' : '🔒 비상계단 (잠김)') : q.type === 'down' ? 'Space 계단으로 지하 1층 내려가기' : q.type === 'board' ? 'Space 공지 읽기' : q.type === 'keys' ? 'Space 조작법 보기' : q.type === 'gen' ? (G.genOn ? '⚡ 발전기 가동 중' : p.keys ? `Space 발전기에 열쇠 꽂기 (${p.slots + p.keys}/4)` : `⚡ 발전기 — 열쇠 구멍 ${p.slots}/4`) : G.genOn ? 'Space 엘리베이터 (비밀번호)' : '🔌 엘리베이터 — 전기 없음 (발전기 먼저)') : '');
    // 열린 서랍 움직임
    for (const dq of G.drawers) if (dq.open && dq.dr.position.z < 0.62) dq.dr.position.z += dt * 1.5;
    for (const dq of G.drawers) if (dq.item && dq.pickT != null) { const u = G.t - dq.pickT; if (u > 0.35) { dq.item.position.y = -0.07 + Math.min(0.25, (u - 0.35) * 0.5); dq.item.rotation.y += dt * 2; } if (u > 1.6 && dq.k !== 'code') { dq.item.visible = false; } }
  } else if (G.phase === 'story') {
    storyTick(dt);
  } else if (G.phase === 'elev') {
    elevTick(dt);
  } else if (G.phase === 'room') {
    roomTick(dt); const p2 = G.p;
    if (p2.rHide) { const q = p2.rHide, br = Math.sin(G.t * 1.6) * 0.004; cam.position.set(q.cx + q.face[0] * 0.28, 1.72 + br, q.cz + q.face[1] * 0.28); cam.rotation.set(p2.peekP || 0, Math.atan2(-q.face[0], -q.face[1]) + (p2.peek || 0), 0); }
    else { cam.position.set(p2.x, 1.62 + Math.sin(p2.bob) * 0.045, p2.z); cam.rotation.set(p2.pitch, p2.yaw, 0); }
    const o = p2.rHide ? null : roomFacing(); $('prompt').style.display = o || p2.rHide ? 'block' : 'none';
    $('prompt').textContent = mk(p2.rHide ? 'Space 나오기' : o ? (o.k === 'cab' ? 'Space 캐비닛에 숨기' : o.k === 'door' ? (G.rm.unlock ? 'Space 복도로 탈출!' : '🔒 복도 문 (도어락 빨간 불)') : '🚫 비상계단 (대표님이 오는 쪽)') : '');
  } else if (G.phase === 'pick') {
    updPick(); cam.position.set(ROOM.x, 1.7, ROOM.z + 4.2); cam.rotation.set(-0.08, 0, 0);
    if (G.t >= G.pickEnd) startPeek();
  } else if (G.phase === 'peek') {
    peekTick(dt); cam.position.y = 1.62 + Math.sin(G.t * 2.2) * 0.01; cam.rotation.set(0, Math.PI, 0);   // 캐비닛 안에서 바깥(+z)을 봄
  } else if (G.phase === 'chase') {
    $('prompt').style.display = 'none';
    hemi.intensity = 0.22 + (Math.sin(G.t * 9) > 0.92 ? -0.1 : 0); scene.fog.density = 0.05; flash.intensity = p.flash ? 40 : 0;   // 복도: 비상등에 어슴푸레 보이게
    bossThemeTick(dt, Math.max(0, p.x - G.bx), G.t >= G.go); chaseTick(dt); cam.position.set(p.x, 1.62 + Math.sin(p.bob) * 0.06, RUNZ + p.z); cam.rotation.set(p.pitch, p.yaw, 0);
    flash.intensity = 40;
  } else if (G.phase === 'menu') {   // 메인 메뉴: 비 오는 밤의 회사 건물
    MS = MS || makeMenuScene(); MS.update(dt, G.t); renderer.render(MS.scene, MS.cam); return;
  }
  if (shakeK > 0) { cam.position.x += (Math.random() - 0.5) * shakeK; cam.position.y += (Math.random() - 0.5) * shakeK; shakeK = Math.max(0, shakeK - dt); }
  hudT -= dt; if (hudT <= 0) { hudT = 0.1; hud(); drawMini(); guide(); }
  if (window.__cam) { const c = window.__cam; cam.position.set(...c.p); cam.lookAt(...c.l); }   // 시험 캡처용 3인칭 카메라
  renderer.render(scene, cam);
}
requestAnimationFrame(frame);
window.__dbg = { startStory, startPick, startChase, caught, choose, enterCab: q => enterCab(q), startFinale, goDown, startGen, startRoom, endStory, rEnter: q => rEnter(q) };

// 시험용: 그림 없이 게임 시간을 sec 초 진행
window.__run = (sec) => { const r = renderer.render; renderer.render = () => {}; stepping = true; try { for (let i = 0; i < sec / 0.05; i++) frame(performance.now()); } finally { stepping = false; renderer.render = r; } return G.t; };
window.__K = K; window.__ren = renderer;
// 영상 캡처용: dt 초만큼 한 프레임 진행하고 그림(예고편 30fps = 1/30)
window.__step = (dt) => { window.__sdt = dt; stepping = true; try { frame(performance.now()); } finally { stepping = false; window.__sdt = 0; } return G.t; };
window.__ms = () => MS; window.__noise = (x, z) => makeNoise(x, z, 99, true); window.__los = los; window.__isWall = (x, z) => isWall(x, z);

// 시험용: 추격전 자동 달리기(다음 장애물의 빈틈을 향해 W+Shift)
window.__bot = (sec) => {
  const K = G.keysDown; for (const k in K) K[k] = false; K.KeyW = true; K.ShiftLeft = true;
  for (let i = 0; i < sec / 0.05 && G.phase === 'chase'; i++) {
    const p = G.p, nx = G.ob.filter(o => !o.broken && o.x1 > p.x - PR);
    if (nx.length) {
      const x0 = Math.min(...nx.map(o => o.x0)), same = nx.filter(o => o.x0 === x0).sort((a, b) => a.z0 - b.z0);
      let z = -RW / 2, best = [0, 0];
      for (const o of same) { if (o.z0 - z > best[1] - best[0]) best = [z, o.z0]; z = Math.max(z, o.z1); }
      if (RW / 2 - z > best[1] - best[0]) best = [z, RW / 2];
      const gz = (best[0] + best[1]) / 2, dx = Math.max(0.6, x0 - p.x), dz = gz - p.z;
      p.yaw = Math.atan2(-dx, -dz);
    } else p.yaw = -Math.PI / 2;
    window.__run(0.05);
  }
  K.KeyW = false; K.ShiftLeft = false; return [G.phase, p_x()];
};
const p_x = () => G.p.x.toFixed(1);
