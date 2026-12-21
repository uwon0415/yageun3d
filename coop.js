// 협동(PC · 2~4명): 로비(방 코드) + 게임 연결. PeerJS(WebRTC)로 브라우저끼리 바로 연결 — 서버 없음.
// 방장(slot 0)이 대표님 AI·공유 상태를 계산하고, 나머지는 자기 위치만 보내고 받은 걸 보여 준다.
const PFX = 'yg3d-v1-';
const PEER_OPT = { debug: 0 };
const JSON_OPT = { serialization: 'json', reliable: true };
export const COLORS = ['#ffd966', '#4fa3ff', '#ff8a3d', '#c77dff'];

export function coopSession() { try { return JSON.parse(sessionStorage.getItem('ygCoop') || 'null'); } catch { return null; } }
function saveSession(s) { sessionStorage.setItem('ygCoop', JSON.stringify(s)); }
const rid = n => Math.random().toString(36).slice(2, 2 + n);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const cleanName = s => String(s || '').replace(/[<>&"]/g, '').trim().slice(0, 8);

// ───────── 로비
export function setupLobby({ $, panel, DIFFS, TEST, auto }) {
  const st = { peer: null, conns: {}, players: [], host: false, code: '', slot: 0, d: localStorage.getItem('ygDiff') in DIFFS ? localStorage.getItem('ygDiff') : 'normal', tries: 0 };
  const nameI = $('cpName'); nameI.value = localStorage.getItem('ygName') || ('직원' + ((Math.random() * 90 + 10) | 0));
  const msg = (t, col = '#aaa') => { $('cpMsg').textContent = t; $('cpMsg').style.color = col; };
  const myName = () => { const n = cleanName(nameI.value) || '직원'; localStorage.setItem('ygName', n); return n; };
  const show = room => { $('cpJoin').classList.toggle('hide', room); $('cpRoom').classList.toggle('hide', !room); };
  // 픽셀톡 창에서 열렸을 때: 이름 = 픽셀톡 이름, 같은 픽셀톡 방 사람이 연 협동 방 목록, 내가 연 방은 알림
  const PT = window.ptY3 || null;
  const ptRoom = stt => { if (PT && st.host) try { PT.room({ st: stt, code: st.code, n: st.players.length, diff: (DIFFS[st.d] || {}).name || '' }); } catch {} };
  if (PT) {
    if (!localStorage.getItem('ygName')) PT.hello().then(h => { if (h && h.name && !localStorage.getItem('ygName')) nameI.value = cleanName(h.name) || nameI.value; }).catch(() => {});
    const box = document.createElement('div'); box.id = 'cpPt'; $('cpJoin').insertBefore(box, $('cpCreate'));
    const draw = rooms => {
      box.innerHTML = rooms.length ? '<div class="pth">💬 픽셀톡 동료가 연 방</div>' + rooms.map(r => `<button class="ptr" data-c="${esc(r.code)}">🔦 ${esc(r.name)}님 방 <small>${r.n}/4${r.diff ? ' · ' + esc(r.diff) : ''}</small><b>참가</b></button>`).join('') : '<div class="pth em">픽셀톡 동료가 연 방이 아직 없어요 · 방을 만들면 같은 방 사람들에게 알림이 가요</div>';
      box.querySelectorAll('.ptr').forEach(b => (b.onclick = () => { st.tries = 0; join(b.dataset.c); }));
    };
    setInterval(() => { if ($('mCoop').classList.contains('hide') || $('cpJoin').classList.contains('hide')) return; PT.rooms().then(draw).catch(() => {}); }, 1500);
    PT.rooms().then(draw).catch(() => {});
    setInterval(() => { if (st.host && st.peer && !st.started) ptRoom('open'); }, 15000);   // 방 열려 있음을 15초마다 다시 알림(픽셀톡은 45초 지나면 목록에서 뺌)
    addEventListener('beforeunload', () => { if (!st.started) ptRoom('closed'); });
    PT.onJoin(code => { if (!$('menu') || $('menu').classList.contains('hide') || st.started || !$('cpRoom').classList.contains('hide')) return; panel('mCoop'); st.tries = 0; join(String(code)); });
  }
  function render() {
    $('cpCodeV').textContent = st.code;
    $('cpList').innerHTML = st.players.map(p => `<li><i style="background:${COLORS[p.slot]}"></i>${esc(p.name)}${p.slot === 0 ? ' <small>방장</small>' : ''}${p.slot === st.slot ? ' <small>(나)</small>' : ''}</li>`).join('') + `<li class="em">${st.players.length}/4명</li>`;
    $('cpDiff').innerHTML = Object.entries(DIFFS).map(([k, v]) => `<button data-cd="${k}" class="cpd${k === st.d ? ' on' : ''}"${st.host ? '' : ' disabled'}>${v.name}</button>`).join('');
    if (st.host) $('cpDiff').querySelectorAll('button').forEach(b => (b.onclick = () => { st.d = b.dataset.cd; localStorage.setItem('ygDiff', st.d); bcast({ t: 'lobby', players: st.players, d: st.d }); render(); }));
    $('cpStart').classList.toggle('hide', !st.host); ptRoom('open');
    if (!st.host) msg('방장이 시작하기를 기다리는 중…', '#9fe0b0');
    else msg(st.players.length < 2 ? '친구에게 방 코드를 알려 주세요 (혼자서도 시작 가능)' : '모두 들어오면 ▶ 시작', '#9fe0b0');
  }
  const bcast = m => { for (const c of Object.values(st.conns)) try { c.send(m); } catch {} };
  function close() { try { st.peer && st.peer.destroy(); } catch {} st.peer = null; st.conns = {}; }
  function create(code) {
    close(); st.host = true; st.slot = 0; st.code = code || String(1000 + ((Math.random() * 9000) | 0));
    st.players = [{ slot: 0, name: myName() }]; msg('방 만드는 중…');
    const peer = st.peer = new window.Peer(PFX + 'lb-' + st.code, PEER_OPT);
    peer.on('open', () => { show(true); render(); });
    peer.on('error', e => { if (e.type === 'unavailable-id') { if (code && st.tries++ < 6) return setTimeout(() => create(code), 1500); return create(); } msg('연결 오류: ' + e.type, '#ff6b6b'); });
    peer.on('connection', conn => {
      conn.on('data', m => {
        if (m.t !== 'hello') return;
        const taken = s => st.players.some(p => p.slot === s);
        const slot = m.slot >= 1 && m.slot <= 3 && !taken(m.slot) ? m.slot : [1, 2, 3].find(s => !taken(s));   // 다시 하기로 돌아온 사람은 원래 자리
        if (slot == null) { conn.send({ t: 'full' }); return setTimeout(() => conn.close(), 300); }
        st.players = st.players.filter(p => p.slot !== slot).concat({ slot, name: cleanName(m.name) || '직원' }).sort((a, b) => a.slot - b.slot);
        conn.slot = slot; st.conns[slot] = conn; conn.send({ t: 'you', slot }); bcast({ t: 'lobby', players: st.players, d: st.d }); render();
      });
      conn.on('close', () => { if (conn.slot == null || st.conns[conn.slot] !== conn) return; delete st.conns[conn.slot]; st.players = st.players.filter(p => p.slot !== conn.slot); bcast({ t: 'lobby', players: st.players, d: st.d }); render(); });
    });
  }
  function join(code, slot) {
    close(); st.host = false; st.code = code; msg('방 찾는 중…');
    const peer = st.peer = new window.Peer(PEER_OPT);
    peer.on('error', e => {
      if (e.type === 'peer-unavailable') { if (st.tries++ < 8) { msg('방 찾는 중… (' + st.tries + ')'); return setTimeout(() => join(code, slot), 1500); } return msg('그 코드의 방이 없어요', '#ff6b6b'); }
      msg('연결 오류: ' + e.type, '#ff6b6b');
    });
    peer.on('open', () => {
      const conn = peer.connect(PFX + 'lb-' + code, JSON_OPT);
      conn.on('open', () => { st.tries = 0; conn.send({ t: 'hello', name: myName(), slot }); });
      conn.on('data', m => {
        if (m.t === 'full') return msg('방이 꽉 찼어요 (최대 4명)', '#ff6b6b');
        if (m.t === 'you') st.slot = m.slot;
        if (m.t === 'lobby') { st.players = m.players; st.d = m.d; show(true); render(); }
        if (m.t === 'start') { saveSession({ code, host: false, slot: st.slot, name: myName(), players: m.players, seed: m.seed, d: m.d, gid: m.gid }); go(m); }
      });
      conn.on('close', () => { if (!st.started) { msg('방장 연결이 끊겼어요', '#ff6b6b'); show(false); } });
    });
  }
  const go = m => { st.started = true; setTimeout(() => { location.href = location.pathname + `?coop=1&d=${m.d}&seed=${m.seed}&go=1` + (TEST ? '&test' : ''); }, st.host ? 500 : 50); };
  $('cpCreate').onclick = () => { st.tries = 0; create(); };
  $('cpJoinBtn').onclick = () => { const c = $('cpCode').value.replace(/\D/g, ''); if (c.length !== 4) return msg('방 코드 4자리를 넣어 주세요', '#ff9a3d'); st.tries = 0; join(c); };
  $('cpCode').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') $('cpJoinBtn').click(); };
  nameI.onkeydown = e => e.stopPropagation();
  $('cpStart').onclick = () => {
    if (!st.host) return; const seed = (Math.random() * 1e9) | 0, gid = rid(5), m = { t: 'start', seed, d: st.d, gid, players: st.players };
    ptRoom('closed'); bcast(m); saveSession({ code: st.code, host: true, slot: 0, name: myName(), players: st.players, seed, d: st.d, gid }); localStorage.setItem('ygDiff', st.d); msg('시작!', '#7bd389'); go(m);
  };
  $('cpBack').onclick = () => { ptRoom('closed'); close(); show(false); panel('mMode'); };
  const ptj = new URLSearchParams(location.search).get('ptjoin');
  if (!auto && ptj && /^\d{4}$/.test(ptj)) { panel('mCoop'); st.tries = 0; setTimeout(() => join(ptj), 300); }
  if (auto) {   // 다시 하기 → 같은 방 코드로 로비 복귀
    panel('mCoop'); st.tries = 0; if (auto.name) nameI.value = auto.name;
    if (auto.host) create(auto.code); else setTimeout(() => join(auto.code, auto.slot), 1200);
  }
  return st;
}

// ───────── 게임 연결 (로비에서 시작한 뒤 페이지를 새로 열고 다시 연결)
// onMsg(m, fromId) · onPeer(kind, id)  kind: join/leave/up/down
export function connectGame(S, onMsg, onPeer) {
  const hostId = PFX + 'g-' + S.code + '-' + S.gid, me = 'p' + S.slot;
  const N = { host: !!S.host, me, conns: {}, up: false };
  if (N.host) {
    const peer = N.peer = new window.Peer(hostId, PEER_OPT);
    peer.on('open', () => { N.up = true; onPeer('up', me); });
    peer.on('error', e => { if (e.type === 'unavailable-id') setTimeout(() => location.reload(), 1500); else console.warn('peer', e.type); });
    peer.on('connection', conn => {
      conn.on('data', m => {
        if (m.t === 'hello') { const id = 'p' + m.slot; const old = N.conns[id]; if (old && old !== conn) try { old.close(); } catch {} N.conns[id] = conn; conn.pid = id; onPeer('join', id, m); return; }
        if (conn.pid) onMsg(m, conn.pid);
      });
      conn.on('close', () => { if (conn.pid && N.conns[conn.pid] === conn) { delete N.conns[conn.pid]; onPeer('leave', conn.pid); } });
    });
    N.send = (id, m) => { const c = N.conns[id]; if (c && c.open) try { c.send(m); } catch {} };
    N.bcast = m => { for (const c of Object.values(N.conns)) if (c.open) try { c.send(m); } catch {} };
  } else {
    const peer = N.peer = new window.Peer(PEER_OPT); let tries = 0;
    const tryConn = () => {
      const conn = N.conn = peer.connect(hostId, JSON_OPT);
      conn.on('open', () => { N.up = true; tries = 0; conn.send({ t: 'hello', slot: S.slot, name: S.name }); onPeer('up', me); });
      conn.on('data', m => onMsg(m, 'p0'));
      conn.on('close', () => { if (N.up) { N.up = false; onPeer('down', 'p0'); } });
    };
    peer.on('open', tryConn);
    peer.on('error', e => { if (e.type === 'peer-unavailable' && tries++ < 25) return setTimeout(tryConn, 1200); if (!N.up) onPeer('fail', 'p0', e.type); });
    N.send = m => { if (N.conn && N.conn.open) try { N.conn.send(m); } catch {} };
    N.bcast = () => {};
  }
  return N;
}
