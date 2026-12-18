// 대표님 3D 모델 v3 (도형으로 조립, 레퍼런스 사진 기준) — 흰 셔츠 + 청바지, 다부진 체격, 짧은 검은 머리(윗머리 볼륨), 둥근 얼굴, 안경 없음
// 실제 사람이라 괴물처럼은 X: 평소엔 «무서운 직장 상사», 쫓아올 때만 안경 너머 눈이 빨갛게 빛남
import * as THREE from './lib/three.module.js';
import { MODELS, part } from './models.js';
import { clone as skClone } from './lib/addons/utils/SkeletonUtils.js';

// ── 사람 모델(MPFB) 대표님: 뼈대를 그룹 기준 회전으로 움직임. 예전 도형 모델과 같은 api(group·head·update) ──
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3();
const qE = (x, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(_e.set(x, y, z));
function makeHuman(variant) {
  const slim = variant === 'slim', src = (slim && MODELS.H_slim) || MODELS.H_main;
  // 키 약 2.3m (사용자: 키가 너무 작다 → 1.32배, 마른 대표님 1.28배)
  const G = new THREE.Group(), inner = skClone(src), SC = slim ? 1.28 : 1.32; inner.scale.setScalar(SC); G.add(inner);
  const bones = {}, meshes = [];
  // 머리카락·눈썹은 polygonOffset 으로 두피에 묻히지 않게
  inner.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) { o.frustumCulled = false; meshes.push(o); for (const m of [].concat(o.material)) { m.metalness = 0; if (m.roughness < 0.55) m.roughness = 0.55; m.transparent = false; m.depthWrite = true; if (/lash|brow|short0/.test(o.name + m.name)) { m.alphaTest = 0.35; m.side = THREE.DoubleSide; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; } else { m.alphaTest = 0; m.opacity = 1; } } }
  });
  G.updateMatrixWorld(true);
  const restW = {}; for (const n in bones) restW[n] = bones[n].getWorldQuaternion(new THREE.Quaternion());
  const wp = n => bones[n].getWorldPosition(new THREE.Vector3());
  const side = n => Math.sign(wp(n).x) || 1;   // 모델 앞 = +z
  // A자 팔 → 차렷(살짝 벌어짐)으로 내리는 회전(z축)
  const down = {};
  for (const s of ['l', 'r']) {
    const d = wp('lowerarm_' + s).sub(wp('upperarm_' + s)), sx = Math.sign(d.x), a = 0.12;
    const tx = sx * Math.sin(a), ty = -Math.cos(a), L = Math.hypot(d.x, d.y);
    down[s] = qE(0, 0, Math.atan2(d.x / L * ty - d.y / L * tx, d.x / L * tx + d.y / L * ty));
  }
  const gq = new THREE.Quaternion();
  function setW(n, D) {   // 그룹 기준 회전 D 를 쉰 자세에 곱함
    const b = bones[n]; if (!b) return;
    G.getWorldQuaternion(gq); b.parent.getWorldQuaternion(_q); _q.premultiply(_q2.copy(gq).invert());   // 부모(그룹 기준)
    b.quaternion.copy(_q.invert()).multiply(_q2.copy(D).multiply(restW[n]));
  }
  // head = 게임이 고개 회전을 넣는 칸(다음 프레임에 뼈에 반영). localToWorld 는 얼굴 기준점(anchor)으로: (0,0.28,0.12) ≈ 얼굴 가운데
  const hb = bones.head, head = new THREE.Object3D(), anchor = new THREE.Object3D(); hb.add(anchor);
  { const fc = wp('head').add(new THREE.Vector3(0, 0.09 * SC, 0.1 * SC)); anchor.position.copy(hb.worldToLocal(fc.sub(new THREE.Vector3(0, 0.28, 0.12)))); anchor.quaternion.copy(restW.head).invert(); }
  head.localToWorld = v => anchor.localToWorld(v);
  // 눈: 쫓아올 때 빨갛게 빛나는 눈동자
  const eyeMesh = meshes.find(m => /low-poly|eye/i.test(m.name) && !/lash|brow/i.test(m.name)), eyes = [];
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2010, transparent: true, opacity: 0.95, depthTest: true });
  if (eyeMesh) {
    const pa = eyeMesh.geometry.attributes.position, acc = { l: [0, 0, 0, 0, -9], r: [0, 0, 0, 0, -9] };   // 실제(뼈 적용) 위치로 눈 중심 찾기
    for (let i = 0; i < pa.count; i++) { eyeMesh.getVertexPosition(i, _v); eyeMesh.localToWorld(_v); const k = _v.x > 0 ? 'l' : 'r', a = acc[k]; a[0] += _v.x; a[1] += _v.y; a[2] += _v.z; a[3]++; a[4] = Math.max(a[4], _v.z); }
    for (const k of ['l', 'r']) { const a = acc[k]; if (!a[3]) continue;
      const p = new THREE.Vector3(a[0] / a[3], a[1] / a[3], a[4] + 0.002);
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.0065 * SC, 10, 8), eyeMat); e.position.copy(hb.worldToLocal(p)); e.visible = false; hb.add(e); eyes.push(e); }
  }
  const glow = new THREE.PointLight(0xff2010, 1.4, 3.5, 2); { const p = wp('head').add(new THREE.Vector3(0, 0.1, 0.35)); glow.position.copy(hb.worldToLocal(p)); } hb.add(glow);
  if (slim) {   // 검은 뿔테 안경(눈 위치 기준)
    const fm = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.35 }), lens = new THREE.MeshStandardMaterial({ color: 0xa9c3d6, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.7 });
    const gl = new THREE.Group(); hb.add(gl);
    if (eyes.length === 2) { const c = eyes[0].position.clone().add(eyes[1].position).multiplyScalar(0.5); gl.position.copy(c); gl.quaternion.copy(restW.head.clone().invert()); }
    const M = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); gl.add(o); return o; }, bx = (a, b, c) => new THREE.BoxGeometry(a, b, c);
    for (const s of [-1, 1]) { const cx = s * 0.034 * SC, z = 0.018;
      M(bx(0.05, 0.007, 0.006), fm, cx, 0.016, z); M(bx(0.05, 0.005, 0.006), fm, cx, -0.014, z); M(bx(0.006, 0.03, 0.006), fm, cx - 0.025, 0, z); M(bx(0.006, 0.03, 0.006), fm, cx + 0.025, 0, z);
      M(bx(0.046, 0.026, 0.002), lens, cx, 0, z + 0.001); const t = M(bx(0.004, 0.006, 0.11), fm, s * 0.075 * SC, 0.012, z - 0.055); t.rotation.y = s * 0.12; }
    M(bx(0.02, 0.005, 0.006), fm, 0, 0.01, 0.02);
  }
  // 손에 든 결재 서류(반려 도장)
  { const hand = ['hand_l', 'hand_r'].find(n => side(n) > 0);
    if (hand) {
      setW('upperarm_' + hand.slice(-1), down[hand.slice(-1)]); G.updateMatrixWorld(true);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.01), new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(128, 170, (g, w, h) => {
        g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; g.font = '900 20px sans-serif'; g.textAlign = 'center'; g.fillText('결 재', w / 2, 30);
        g.fillStyle = '#999'; for (let y = 50; y < 150; y += 12) g.fillRect(14, y, w - 28 - (y * 7 % 30), 4);
        g.strokeStyle = '#c4141c'; g.lineWidth = 4; g.beginPath(); g.arc(96, 140, 16, 0, 6.3); g.stroke(); g.fillStyle = '#c4141c'; g.font = '900 14px sans-serif'; g.fillText('반려', 96, 145); }) }));
      p.position.copy(wp(hand)).add(new THREE.Vector3(0.02, -0.15, 0.07)); p.rotation.set(-0.15, 0, 0.05); G.add(p); bones[hand].attach(p);
    } }
  const legN = ['thigh_l', 'thigh_r'].sort((a, b) => side(a) - side(b)), armN = ['l', 'r'].sort((a, b) => side('upperarm_' + a) - side('upperarm_' + b));
  let ph = 0;
  const api = {
    group: G, head, eyes, glow,
    update(dt, speed, mode = 'walk', t = 0) {
      ph += dt * (speed * 2.6 + 0.0001);
      const amp = Math.min(1, speed / 2.2) * (mode === 'chase' ? 0.9 : 0.5);
      const bodyX = mode === 'chase' ? 0.3 : mode === 'lean' ? 0.5 : mode === 'stare' ? 1.2 : 0.14;
      const Db = qE(bodyX); setW('spine_01', Db);
      for (let i = 0; i < 2; i++) {   // i=0 → 왼쪽(-x)
        const lg = i ? -Math.sin(ph) * amp : Math.sin(ph) * amp, D = qE(lg);
        setW(legN[i], D); setW(legN[i].replace('thigh', 'calf'), _q2.copy(D).multiply(qE(Math.max(0, lg) * 1.1 + 0.03)).clone());
        const s = armN[i], sg = i ? -1 : 1;
        const ax = mode === 'chase' ? -1.2 + Math.sin(ph * 2 + i) * 0.15 : -sg * Math.sin(ph) * amp * 0.8, fx = mode === 'chase' ? -0.3 : -0.25;
        const Da = Db.clone().multiply(qE(ax)); setW('upperarm_' + s, Da.clone().multiply(down[s])); setW('lowerarm_' + s, Da.multiply(qE(fx)).multiply(down[s]));
      }
      setW('head', Db.clone().multiply(qE(head.rotation.x, head.rotation.y, head.rotation.z)));   // 지난 프레임 게임이 준 고개 회전까지
      inner.position.y = Math.abs(Math.cos(ph)) * 0.05 * amp;
      head.rotation.z = mode === 'stare' ? 0.25 + Math.sin(t * 0.8) * 0.06 : mode === 'lean' ? Math.sin(t * 2.2) * 0.35 : mode === 'chase' ? Math.sin(t * 9) * 0.1 : Math.sin(t * 0.7) * 0.05;
      head.rotation.x = mode === 'lean' ? -0.35 : mode === 'stare' ? -1.2 : -0.12;
      const red = mode === 'chase' || mode === 'lean' || mode === 'stare';
      for (const e of eyes) e.visible = red; glow.visible = red;
    },
  };
  api.update(0, 0, 'idle', 0);
  return api;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeBoss(variant = 'main') {
  if (MODELS.H_main) return makeHuman(variant);
  const slim = variant === 'slim';   // 두 번째 대표님: 마른 체형 + 검은 뿔테 안경(레퍼런스 사진)
  const P = (n, sx = 1, sz = sx) => { const o = part(n); if (slim) o.scale.set(sx, 1, sz); return o; };
  const G = new THREE.Group();
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
  const tee = std(0xf3f2ee, { roughness: 0.85 });   // 흰 셔츠
  const jean = new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#34507a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(20,35,60,.35)' : 'rgba(120,150,190,.25)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
  }) });
  const skin = std(0xe0b897, { roughness: 0.5 }), shoe = std(0x1a1a1a, { roughness: 0.5 }), sole = std(0xe8e8e8, { roughness: 0.6 });
  const hair = std(0x0d0d0f, { roughness: 0.35, metalness: 0.1 }), frame = std(0x050505, { roughness: 0.3, metalness: 0.5 });
  const dark = std(0x5a3a33, { roughness: 0.9 }), lip = std(0x6a3a34, { roughness: 0.7 }), belt = std(0x2a1d14, { roughness: 0.5 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a }), white = new THREE.MeshBasicMaterial({ color: 0xe8e6dc });
  const lens = new THREE.MeshStandardMaterial({ color: 0xa9c3d6, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.7 });
  const paper = new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(128, 170, (g, w, h) => {
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; g.font = '900 20px sans-serif'; g.textAlign = 'center'; g.fillText('결 재', w / 2, 30);
    g.fillStyle = '#999'; for (let y = 50; y < 150; y += 12) g.fillRect(14, y, w - 28 - (y * 7 % 30), 4);
    g.strokeStyle = '#c4141c'; g.lineWidth = 4; g.beginPath(); g.arc(96, 140, 16, 0, 6.3); g.stroke(); g.fillStyle = '#c4141c'; g.font = '900 14px sans-serif'; g.fillText('반려', 96, 145);
  }) });
  const M = (geo, mat, x, y, z, p) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; };
  const cyl = (a, b, h, s = 14) => new THREE.CylinderGeometry(a, b, h, s), box = (a, b, c) => new THREE.BoxGeometry(a, b, c), sph = (r, a = 18, b = 14) => new THREE.SphereGeometry(r, a, b);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 14);

  const useM = !!MODELS.B_torso;   // 블렌더 모델이 있으면 그걸로, 없으면 도형으로
  const hip = new THREE.Group(); hip.position.y = 1.02; G.add(hip);
  if (useM) {
    hip.add(P('B_pelvis', 0.84));
  } else {
  M(cyl(0.25, 0.23, 0.16), jean, 0, 0.02, 0, hip).scale.set(1, 1, 0.75);      // 골반
  M(cyl(0.255, 0.255, 0.05), belt, 0, 0.1, 0, hip).scale.set(1, 1, 0.75);
  }
  const legs = [];
  for (const s of [-1, 1]) {
    const L = new THREE.Group(); L.position.set(s * (slim ? 0.112 : 0.13), 0, 0); hip.add(L);
    if (useM) { L.add(P('B_leg_' + (s < 0 ? 'L' : 'R'), 0.8)); legs.push(L); continue; }
    M(cap(0.115, 0.45), jean, 0, -0.27, 0, L);
    M(cap(0.095, 0.42), jean, 0, -0.68, 0, L);
    M(box(0.18, 0.11, 0.34), shoe, 0, -0.96, 0.06, L);
    M(box(0.19, 0.035, 0.36), sole, 0, -1.0, 0.06, L);
    legs.push(L);
  }
  const body = new THREE.Group(); body.position.y = 0.1; hip.add(body);
  if (useM) body.add(P('B_torso', 0.74, 0.8)); else {
  // 역삼각형 상체: 넓은 가슴·좁은 허리
  M(cap(0.3, 0.42), tee, 0, 0.45, 0, body).scale.set(1.42, 1, 0.72);   // 넓은 가슴통
  M(cyl(0.26, 0.24, 0.3, 18), tee, 0, 0.12, 0, body).scale.set(1, 1, 0.75);
  for (const s of [-1, 1]) M(sph(0.15), tee, s * 0.2, 0.8, -0.02, body).scale.set(1.3, 0.6, 1);        // 승모근·어깨
  M(cyl(0.12, 0.13, 0.06), skin, 0, 0.86, 0.03, body);   // 열린 셔츠 목
  // 셔츠 디테일: 옷깃·단추 줄·왼쪽 가슴 주머니
  for (const s of [-1, 1]) { const c = M(box(0.12, 0.07, 0.02), tee, s * 0.075, 0.85, 0.14, body); c.rotation.set(-0.5, s * 0.35, s * 0.5); }
  M(box(0.025, 0.55, 0.01), std(0xdcdad3), 0, 0.5, 0.222, body);
  for (const y of [0.68, 0.54, 0.4, 0.26]) M(sph(0.012, 8, 6), std(0xcfcfcf), 0, y, 0.228, body);
  M(box(0.12, 0.12, 0.01), std(0xe4e2dc), 0.15, 0.58, 0.2, body);
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const A = new THREE.Group(); A.position.set(s * (slim ? 0.35 : 0.46), 0.76, 0); body.add(A);
    const F = new THREE.Group(); F.position.y = -0.56; A.add(F);
    if (useM) { A.add(P('B_upper_' + (s < 0 ? 'L' : 'R'), 0.72)); F.add(P('B_fore_' + (s < 0 ? 'L' : 'R'), 0.78)); }
    else {
    M(sph(0.135), tee, 0, 0, 0, A);                                             // 어깨
    M(cap(0.125, 0.32), tee, 0, -0.3, 0, A);                                    // 긴소매(두꺼운 팔)
    M(cap(0.105, 0.28), tee, 0, -0.18, 0, F);
    M(cyl(0.1, 0.1, 0.05), std(0xdcdad3), 0, -0.36, 0, F);                    // 소맷부리
    M(sph(0.085), skin, 0, -0.45, 0.01, F).scale.set(1, 1.2, 0.65);            // 큰 손
    }
    if (s > 0) { const p = M(box(0.25, 0.33, 0.02), paper, 0, -0.54, 0.12, F); p.rotation.set(-0.2, 0, 0.05); }
    arms.push({ A, F });
  }
  const head = new THREE.Group(); head.position.y = 0.92; body.add(head);
  if (useM) { head.add(P('B_head', 0.92, 0.96)); const hr = P('B_hair', 0.93, 0.97); if (slim) { hr.scale.y = 0.94; hr.position.y = 0.01; } head.add(hr); } else {
  M(cyl(0.12, 0.14, 0.16), skin, 0, 0.04, 0, head);                            // 굵은 목
  { // 얼굴 하나로: 구를 늘려 아래쪽(볼·턱)을 통통하게 — 도형을 겹치지 않아서 이음새가 없음
    const gq = new THREE.SphereGeometry(0.225, 40, 30), pa = gq.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const t = -y / 0.225;   // 아래로 갈수록 1
      const cheek = Math.exp(-((t - 0.35) ** 2) / 0.12) * 0.11;                     // 볼 위치에서 가장 넓게
      const k = 1 + cheek; x *= k; z *= 1 + cheek * 0.5;
      if (t > 0) y *= 1 - 0.08 * t * t;                                            // 턱 끝은 부드럽게 살짝 짧게
      pa.setXYZ(i, x, y * 1.08, z);
    }
    gq.computeVertexNormals();
    M(gq, skin, 0, 0.27, 0, head);
  }
  // 짧은 검은 머리: 옆은 짧게, 윗머리는 앞으로 살짝 올림
  const hcap = M(new THREE.SphereGeometry(0.232, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), hair, 0, 0.31, -0.01, head); hcap.scale.set(1.0, 1.15, 1.03); hcap.rotation.x = -0.18;
  M(sph(0.12), hair, 0, 0.5, 0.06, head).scale.set(1.5, 0.55, 1.1);            // 앞머리 볼륨
  M(sph(0.21), hair, 0, 0.29, -0.07, head).scale.set(1.04, 1.0, 0.85);         // 뒤통수
  for (const s of [-1, 1]) M(box(0.025, 0.12, 0.14), std(0x1c1c1e, { roughness: 0.9 }), s * 0.214, 0.33, -0.02, head);   // 짧은 옆머리
  for (const s of [-1, 1]) M(sph(0.05), skin, s * 0.222, 0.26, 0, head).scale.set(0.5, 1, 0.8);
  M(sph(0.04, 10, 8), skin, 0, 0.23, 0.235, head).scale.set(1.1, 0.8, 0.8);   // 뭉툭한 코
  }
  const eyes = [], brows = [];
  for (const s of [-1, 1]) {
    M(sph(0.03, 12, 10), white, s * 0.075, 0.29, 0.207, head).scale.set(1.1, 0.45, 0.6);   // 홑꺼풀 가는 눈
    eyes.push(M(sph(0.013, 10, 8), eyeMat, s * 0.075, 0.29, 0.222, head));
    M(sph(0.033, 14, 10), skin, s * 0.075, 0.302, 0.204, head).scale.set(1.15, 0.42, 0.62);   // 윗눈꺼풀(졸린 듯 내려온)
    let br; if (useM) { br = part('B_brow'); br.position.set(s * 0.078, 0.345, 0.218); br.scale.x = -s; head.add(br); } else br = M(box(0.1, 0.022, 0.03), hair, s * 0.078, 0.34, 0.214, head);
    brows.push([br, s]);
  }
  let mouth; if (useM) { mouth = part('B_mouth'); mouth.position.set(0, 0.168, 0.218); head.add(mouth); } else mouth = M(box(0.1, 0.014, 0.01), lip, 0, 0.165, 0.222, head);
  if (slim) {   // 검은 뿔테 안경
    const fm = std(0x0b0b0b, { roughness: 0.35 }), y = 0.292, z = 0.236;
    for (const s of [-1, 1]) {
      const cx = s * 0.072;
      M(box(0.082, 0.012, 0.012), fm, cx, y + 0.025, z, head); M(box(0.082, 0.009, 0.01), fm, cx, y - 0.024, z, head);
      M(box(0.01, 0.05, 0.012), fm, cx - 0.041, y, z, head); M(box(0.01, 0.05, 0.012), fm, cx + 0.041, y, z, head);
      M(box(0.072, 0.04, 0.003), lens, cx, y, z + 0.002, head);
      const tp = M(box(0.008, 0.01, 0.2), fm, s * 0.205, y + 0.02, z - 0.1, head); tp.rotation.y = s * 0.08;
    }
    M(box(0.03, 0.008, 0.01), fm, 0, y + 0.015, z + 0.003, head);
  }
  const glow = new THREE.PointLight(0xff2010, 1.4, 3.5, 2); glow.position.set(0, 0.28, 0.4); head.add(glow);

  let ph = 0;
  const api = {
    group: G, head, eyes, glow,
    // mode: 'walk' | 'chase' | 'lean' | 'idle'
    update(dt, speed, mode = 'walk', t = 0) {
      ph += dt * (speed * 2.6 + 0.0001);
      const amp = Math.min(1, speed / 2.2) * (mode === 'chase' ? 0.9 : 0.5);
      legs[0].rotation.x = Math.sin(ph) * amp; legs[1].rotation.x = -Math.sin(ph) * amp;
      hip.position.y = 1.02 + Math.abs(Math.cos(ph)) * 0.05 * amp;
      for (let i = 0; i < 2; i++) {
        const { A, F } = arms[i], sg = i ? -1 : 1;
        if (mode === 'chase') { A.rotation.x = -1.2 + Math.sin(ph * 2 + i) * 0.15; A.rotation.z = sg * 0.15; F.rotation.x = -0.3; }
        else { A.rotation.x = -sg * Math.sin(ph) * amp * 0.8; A.rotation.z = sg * 0.22; F.rotation.x = -0.2; }   // 근육 때문에 팔이 살짝 벌어짐
      }
      body.rotation.x = mode === 'chase' ? 0.3 : mode === 'lean' ? 0.5 : mode === 'stare' ? 1.2 : 0.14;    // 평소에도 살짝 구부정
      head.rotation.z = mode === 'stare' ? 0.25 + Math.sin(t * 0.8) * 0.06 : mode === 'lean' ? Math.sin(t * 2.2) * 0.35 : mode === 'chase' ? Math.sin(t * 9) * 0.1 : Math.sin(t * 0.7) * 0.05;
      head.rotation.x = mode === 'lean' ? -0.35 : mode === 'stare' ? -1.2 : -0.12;
      const red = mode === 'chase' || mode === 'lean' || mode === 'stare';
      eyeMat.color.setRGB(red ? 1 : 0.1, red ? 0.12 : 0.08, red ? 0.06 : 0.08); glow.visible = red;
      for (const [br, s] of brows) br.rotation.z = s * (red ? 0.4 : 0.2);
    },
  };
  api.update(0, 0, 'idle', 0);
  return api;
}
