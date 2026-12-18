// 메인 메뉴 배경: 비 오는 밤, 불 꺼진 회사 건물 — 딱 한 층 한 칸만 불이 켜져 있다(야근 중)
import * as THREE from './lib/three.module.js';

function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function makeMenuScene() {
  const S = new THREE.Scene();
  S.background = tex(16, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#02040a'); gr.addColorStop(0.55, '#0c1730'); gr.addColorStop(1, '#1a2438'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  S.fog = new THREE.FogExp2(0x0a1222, 0.018);
  const C = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 400);
  const amb = new THREE.HemisphereLight(0x5a70a0, 0x0a0a10, 0.8); S.add(amb);
  const moon = new THREE.DirectionalLight(0x8aa4d6, 0.9); moon.position.set(-20, 30, 10); S.add(moon);

  // 건물: 레퍼런스(유리 커튼월 고층 오피스) — 초록빛 유리 층띠 + 오른쪽 회색 석재 기둥(간판) + 왼쪽 계단식 테라스 + 옥상 루버
  const FL = 16, COLS = 9, lit = { r: 9, c: 6 };   // 위에서 r번째 층, c번째 칸만 불 켜짐(야근)
  const W_ = 30, H_ = 52, D_ = 16, BX = 2, BZ = -26;
  const glassT = tex(1024, 1536, (g, w, h) => {
    const rh = h / FL, cw = w / COLS;
    for (let r = 0; r < FL; r++) {
      const y = r * rh;
      const gr = g.createLinearGradient(0, y, 0, y + rh * 0.72); gr.addColorStop(0, '#1d3a3c'); gr.addColorStop(1, '#0f2224'); g.fillStyle = gr; g.fillRect(0, y, w, rh * 0.72);   // 유리
      g.fillStyle = '#6d7479'; g.fillRect(0, y + rh * 0.72, w, rh * 0.28);   // 층 사이 회색 띠
      g.fillStyle = '#545b60'; g.fillRect(0, y + rh * 0.72, w, 4);
      for (let c = 0; c < COLS; c++) {
        const x = c * cw; let col = null;
        if (r === lit.r && c === lit.c) col = '#ffd994'; else if (Math.random() < 0.05) col = 'rgba(90,120,150,.45)';
        if (col) { g.fillStyle = col; g.fillRect(x + 4, y + 4, cw - 8, rh * 0.72 - 8); }
        if (r === lit.r && c === lit.c) { g.fillStyle = 'rgba(40,25,10,.6)'; g.fillRect(x + cw * 0.55, y + rh * 0.25, cw * 0.16, rh * 0.47); }   // 창가 사람 그림자
        g.fillStyle = '#3b4246'; g.fillRect(x, y, 5, rh * 0.72);   // 세로 멀리언
      }
      g.fillStyle = 'rgba(160,200,200,.07)'; g.fillRect(0, y, w, rh * 0.2);   // 유리 반사
    }
  });
  const glassE = tex(1024, 1536, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const rh = h / FL, cw = w / COLS; g.fillStyle = '#ffcc77'; g.fillRect(lit.c * cw + 4, lit.r * rh + 4, cw - 8, rh * 0.72 - 8); });
  const glassM = new THREE.MeshStandardMaterial({ map: glassT, emissiveMap: glassE, emissive: 0xffffff, emissiveIntensity: 1.7, roughness: 0.25, metalness: 0.55 });
  const side = new THREE.MeshStandardMaterial({ color: 0x2a3034, roughness: 0.6, metalness: 0.3 });
  const stoneT = tex(256, 1024, (g, w, h) => { g.fillStyle = '#8b9196'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) { g.fillStyle = '#7b8186'; g.fillRect(0, y, w, 2); } for (let x = 0; x < w; x += 64) { g.fillStyle = '#80868b'; g.fillRect(x, 0, 2, h); }
    for (let y = 70; y < h - 40; y += 64) { g.fillStyle = '#1a2326'; g.fillRect(w * 0.42, y, w * 0.16, 34); } });
  const stoneM = new THREE.MeshStandardMaterial({ map: stoneT, roughness: 0.85 });
  const main = new THREE.Mesh(new THREE.BoxGeometry(W_, H_, D_), [side, side, side, side, glassM, side]); main.position.set(BX, H_ / 2, BZ); S.add(main);
  const col = new THREE.Mesh(new THREE.BoxGeometry(7, H_ + 3, D_ + 1.5), [stoneM, stoneM, stoneM, stoneM, stoneM, stoneM]); col.position.set(BX + W_ / 2 + 2.5, (H_ + 3) / 2, BZ + 0.75); S.add(col);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 6.2), new THREE.MeshBasicMaterial({ transparent: true, map: tex(256, 284, (g, w, h) => {
    g.fillStyle = '#1f5fbf'; g.beginPath(); g.arc(w / 2, 52, 34, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.font = '900 30px sans-serif'; g.textAlign = 'center'; g.fillText('야근', w / 2, 63);
    g.fillStyle = '#f2f4f8'; g.font = '900 58px "Malgun Gothic"'; g.fillText('IT', w / 2, 150); g.font = '900 44px "Malgun Gothic"'; g.fillText('TOWER', w / 2, 205); g.font = '800 30px serif'; g.fillText('Ⅱ', w / 2, 248); }) }));
  sign.position.set(BX + W_ / 2 + 2.5, H_ - 5, BZ + D_ / 2 + 1.55); S.add(sign);
  const signL = new THREE.PointLight(0xdde8ff, 25, 9, 1.6); signL.position.set(BX + W_ / 2 + 2.5, H_ - 5, BZ + D_ / 2 + 4); S.add(signL);
  // 왼쪽 계단식 테라스(층마다 튀어나온 슬래브)
  for (let r = 0; r < FL; r++) { const y = H_ - (r + 1) * (H_ / FL) + 0.9; const sl = new THREE.Mesh(new THREE.BoxGeometry(3 + (r % 3) * 0.6, 0.35, D_ - 2), side); sl.position.set(BX - W_ / 2 - 1.2, y, BZ); S.add(sl);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, D_ - 2), new THREE.MeshStandardMaterial({ color: 0x5a7072, transparent: true, opacity: 0.6, roughness: 0.2 })); rail.position.set(BX - W_ / 2 - 2.6 - (r % 3) * 0.3, y + 0.6, BZ); S.add(rail); }
  // 옥상 루버(세로 핀)
  for (let i = 0; i < 12; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4 + (i % 4 === 0 ? 1.5 : 0), 3), stoneM); f.position.set(BX - W_ / 2 + 2 + i * 2.4, H_ + 2, BZ + D_ / 2 - 1.5); S.add(f); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(W_ + 2, 0.8, D_ + 2), side); top.position.set(BX, H_ + 0.2, BZ); S.add(top);
  // 1층 로비 불빛
  const lobby = new THREE.Mesh(new THREE.PlaneGeometry(W_ - 4, 3), new THREE.MeshBasicMaterial({ color: 0x3a3424 })); lobby.position.set(BX, 1.6, BZ + D_ / 2 + 0.02); S.add(lobby);
  // 야근 칸에서 새어 나오는 빛
  const wx = BX - W_ / 2 + (lit.c + 0.5) * (W_ / COLS), wy = H_ - (lit.r + 0.36) * (H_ / FL);
  const wl = new THREE.PointLight(0xffc27a, 90, 16, 1.5); wl.position.set(wx, wy, BZ + D_ / 2 + 2); S.add(wl);
  // 입구 가로등
  const lampL = new THREE.PointLight(0xffb060, 60, 18, 1.5); lampL.position.set(-9, 11.6, -6); S.add(lampL);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 12), side); pole.position.set(-9.6, 6, -6); S.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), side); arm.position.set(-9, 12, -6); S.add(arm);
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.35), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); bulb.position.set(-8.4, 11.85, -6); S.add(bulb);
  // 땅·나무 실루엣
  const gnd = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: 0x0d1014, roughness: 0.35, metalness: 0.3 })); gnd.rotation.x = -Math.PI / 2; S.add(gnd);
  const leaf = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 1 });
  for (let i = 0; i < 26; i++) {
    const x = Math.random() < 0.5 ? -34 + Math.random() * 18 : 26 + Math.random() * 16, z = -4 - Math.random() * 26, s = 2 + Math.random() * 3.5;
    const t = new THREE.Group(); t.position.set(x, 0, z); S.add(t);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * s / 2, 0.25 * s / 2, s * 1.4), leaf); tr.position.y = s * 0.7; t.add(tr);
    for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s * (0.6 + Math.random() * 0.4), 1), leaf); b.position.set((Math.random() - 0.5) * s, s * 1.5 + Math.random() * s, (Math.random() - 0.5) * s); t.add(b); }
  }
  // 비
  const N = 2600, pos = new Float32Array(N * 6), vel = new Float32Array(N);
  for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 70, y = Math.random() * 40, z = -Math.random() * 45 + 8; pos.set([x, y, z, x + 0.06, y - 0.9, z], i * 6); vel[i] = 26 + Math.random() * 10; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9fb4d8, transparent: true, opacity: 0.35 })); S.add(rain);
  let flashT = 6 + Math.random() * 6, fl = 0;
  return {
    scene: S, cam: C,
    update(dt, t) {
      const a = rg.attributes.position.array;
      for (let i = 0; i < N; i++) { const o = i * 6, dy = vel[i] * dt; a[o + 1] -= dy; a[o + 4] -= dy; a[o] += dy * 0.06; a[o + 3] += dy * 0.06; if (a[o + 1] < 0) { const x = (Math.random() - 0.5) * 70; a[o] = x; a[o + 3] = x + 0.06; a[o + 1] = 40; a[o + 4] = 39.1; } }
      rg.attributes.position.needsUpdate = true;
      flashT -= dt; if (flashT <= 0) { fl = 1; flashT = 7 + Math.random() * 9; }   // 번개
      fl = Math.max(0, fl - dt * 3.2); amb.intensity = 0.8 + (fl > 0.6 || (fl > 0.2 && fl < 0.35) ? 2.2 : 0);
      wl.intensity = 60 * (0.92 + Math.sin(t * 13) * 0.03 + (Math.random() < 0.01 ? -0.5 : 0));   // 형광등 떨림
      C.aspect = innerWidth / innerHeight; C.updateProjectionMatrix();
      C.position.set(-10 + Math.sin(t * 0.07) * 2, 2.5 + Math.sin(t * 0.11) * 0.3, 26); C.lookAt(8 + Math.sin(t * 0.05) * 1.2, 24, -26);
    },
  };
}
