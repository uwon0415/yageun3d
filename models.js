// 블렌더로 만든 모델(models/*.glb) 불러오기 — tools/build_models.py 로 다시 만들 수 있음
import { GLTFLoader } from './lib/addons/loaders/GLTFLoader.js';
export const MODELS = {};
export async function loadModels() {
  const L = new GLTFLoader();
  // 대표님 = MPFB(MakeHuman) 사람 모델(tools/build_human.py), 사물 = props
  await Promise.all([['boss_h', 'H_main'], ['boss_h_slim', 'H_slim']].map(async ([f, k]) => {
    try { MODELS[k] = (await L.loadAsync(`models/${f}.glb`)).scene; } catch (e) { console.warn('모델 불러오기 실패', f, e); }
  }));
  for (const f of MODELS.H_main ? ['props'] : ['boss', 'props']) {
    try { const g = await L.loadAsync(`models/${f}.glb`); for (const c of [...g.scene.children]) MODELS[c.name] = c; }
    catch (e) { console.warn('모델 불러오기 실패', f, e); }
  }
  return MODELS;
}
// 원점(관절·경첩)을 0으로 맞춘 복제본
export function part(name) { const m = MODELS[name]; if (!m) return null; const c = m.clone(); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1); return c; }
