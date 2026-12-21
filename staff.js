// 협동 동료(직원) 사람 모델 — tools/build_staff.py 로 만든 models/staff_1~4.glb (1·3 남자, 2·4 여자)
import * as THREE from './lib/three.module.js';
import { clone as skClone } from './lib/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from './lib/addons/loaders/GLTFLoader.js';
const _e = new THREE.Euler(), qE = (x, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(_e.set(x, y, z));
const SRC = {};
// 그 판에 있는 사람 것만 불러옴(1개 약 2.4MB)
export async function loadStaff(n) { if (!SRC[n]) SRC[n] = new GLTFLoader().loadAsync(`models/staff_${n}.glb?v=12211600`).then(g => g.scene); return SRC[n]; }

// ── 협동 동료(직원) 사람 모델: 대표님과 같은 뼈대(game_engine)로 걷기·뛰기 ──
export function makeStaff(src) {
  const G = new THREE.Group(), inner = skClone(src); G.add(inner);
  const bones = {};
  inner.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) { o.frustumCulled = false; for (const m of [].concat(o.material)) { m.metalness = 0; if (m.roughness < 0.55) m.roughness = 0.55; m.transparent = false; m.depthWrite = true; if (/lash|brow|hair|short|bob|long|pony|braid/i.test(m.name + o.name)) { m.alphaTest = 0.5; m.polygonOffset = true; m.polygonOffsetFactor = -1; } } }
  });
  G.updateMatrixWorld(true);
  const restW = {}; for (const n in bones) restW[n] = bones[n].getWorldQuaternion(new THREE.Quaternion());
  const wp = n => bones[n].getWorldPosition(new THREE.Vector3()), side = n => Math.sign(wp(n).x) || 1;
  const down = {}, downL = {};   // 차렷 자세: 윗팔·아래팔 각각 실제 방향 → 곧게 아래(살짝 바깥)로 돌리는 값(아래팔도 따로 — 안 하면 팔꿈치가 늘 45° 굽어 보임)
  for (const s of ['l', 'r']) { if (!bones['lowerarm_' + s] || !bones['hand_' + s]) continue;
    const du = wp('lowerarm_' + s).sub(wp('upperarm_' + s)).normalize(), dl = wp('hand_' + s).sub(wp('lowerarm_' + s)).normalize();
    const tg = new THREE.Vector3(Math.sign(du.x) * Math.sin(0.1), -Math.cos(0.1), 0).normalize(), tl = new THREE.Vector3(Math.sign(du.x) * Math.sin(0.06), -Math.cos(0.06), 0).normalize();
    down[s] = new THREE.Quaternion().setFromUnitVectors(du, tg); downL[s] = new THREE.Quaternion().setFromUnitVectors(dl, tl); }
  const gq = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  function setW(n, D) { const b = bones[n]; if (!b) return; G.getWorldQuaternion(gq); b.parent.getWorldQuaternion(q1); q1.premultiply(q2.copy(gq).invert()); b.quaternion.copy(q1.invert()).multiply(q2.copy(D).multiply(restW[n])); }
  const legN = ['thigh_l', 'thigh_r'].sort((a, b) => side(a) - side(b)), armN = ['l', 'r'].sort((a, b) => side('upperarm_' + a) - side('upperarm_' + b));
  let ph = 0;
  const api = { group: G, setPhase(p) { ph = p; }, dbg(n, x) { setW(n, qE(x)); },
    // 관절 방향(실측): 모델은 +Z 를 봄, X축 + 회전 = 팔다리가 «뒤로». 무릎은 + 로만(뒤로) 굽고, 팔꿈치는 − 로만(앞으로) 굽음
    update(dt, speed, pitch = 0, running = speed > 4.4) {   // speed m/s (걷기 3.3 · 뛰기 5.6) · running = Shift 로 뛰는 중
      const run = running, mv = Math.min(1, speed / (run ? 4.5 : 2.5));   // 멈출 때 동작이 부드럽게 줄어듦
      ph += dt * speed * (run ? 2.25 : 2.9);   // 한 걸음 길이: 걷기 약 1.1m · 뛰기 1.4m → 발 미끄러짐 적게
      const s = Math.sin(ph), c = Math.cos(ph);
      const lean = (run ? 0.16 : 0.04) * mv, tw = s * (run ? 0.12 : 0.07) * mv;   // 앞으로 기울기 · 상체 비틀기(팔과 같은 쪽)
      const Db = qE(lean, tw);
      setW('spine_01', qE(lean * 0.5, tw * 0.5)); setW('spine_03', Db);
      for (let i = 0; i < 2; i++) {
        const si = i ? -s : s, ci = i ? -c : c;   // 두 다리는 반 박자 차이
        // 허벅지: 앞으로 더 많이(−), 뒤로는 조금(+)
        const th = -(si > 0 ? si * (run ? 0.8 : 0.42) : si * (run ? 0.5 : 0.32)) * mv;
        // 무릎: 다리가 앞으로 넘어오는 동안(ci>0) 크게 굽힘, 디딘 다리는 살짝
        const kn = ((run ? 0.3 : 0.08) + Math.max(0, ci) * (run ? 1.45 : 0.85) + Math.max(0, -si) * (run ? 0.15 : 0.1)) * mv;
        const T = qE(th), K = T.clone().multiply(qE(kn));
        setW(legN[i], T); setW(legN[i].replace('thigh', 'calf'), K);
        // 발목: 발바닥이 땅과 거의 평평하게(앞꿈치 살짝 들기)
        const fA = -(th + kn) * 0.85 - Math.max(0, si) * 0.12 * mv;
        setW(legN[i].replace('thigh', 'foot'), K.clone().multiply(qE(fA)));
        // 팔: 같은 쪽 다리와 반대로 흔듦, 팔꿈치는 앞으로만 굽힘
        const sd = armN[i]; if (!down[sd]) continue;
        const ua = si * (run ? 0.6 : 0.32) * mv + (run ? 0.1 : 0.04) * mv, el = -((run ? 1.35 : 0.22) + Math.max(0, -si) * (run ? 0.2 : 0.25)) * mv - 0.08;
        const Ua = Db.clone().multiply(qE(ua)); setW('upperarm_' + sd, Ua.clone().multiply(down[sd])); setW('lowerarm_' + sd, Ua.multiply(qE(el)).multiply(downL[sd]));
      }
      setW('head', qE(Math.max(-0.6, Math.min(0.6, -pitch)) * 0.8 + lean * 0.3));   // 머리는 비틀지 않고 앞을 봄
      inner.position.y = (run ? Math.abs(s) * 0.05 - 0.05 : Math.abs(c) * 0.025 - 0.01) * mv;   // 걷기: 디딘 다리 위에서 높게 · 뛰기: 공중에서 높게, 무릎 굽힌 만큼 낮게
    } };
  api.update(0, 0, 0);
  return api;
}
