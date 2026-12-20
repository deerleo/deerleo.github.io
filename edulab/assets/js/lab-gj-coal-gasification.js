/* EduLab · 工匠学院 lab-gj-coal-gasification.js — 煤制气工艺三维互动实训（煤制气工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-76 ctl-process 骨架上整编，场景为煤气化链重建）。
   培训依据：《煤制气工国家职业技能标准》（2025 年版·试行）职业编码 6-10-03-03（人社厅发〔2025〕35 号颁布）。
     职业定义「以煤为原料，操作煤气发生、净化、甲烷合成等装置，生产煤气（合成气）和甲烷的人员」；
     知识点对应「气化炉/洗涤塔/变换炉/甲烷化反应器识读与操作」「能处理反应器飞温（超温）」「工艺参数记录」
     等条目层级，不编造条目号；烧嘴/耐火砖衬/激冷室/氧煤比为气化行业通用工艺术语（标准文本为概括描述）。
   教学核心：煤气化链五单元（气化炉剖视→洗涤塔→变换炉→低温甲醇洗→甲烷化反应器）+
     氧煤比 → 炉温与合成气 CO/H₂ 比读数联动（教学式 T=1150+1000×(r−1.0)；比=1.35+0.8×(r−1.0)）+
     激冷水不足 → 激冷室超温告警分支（双向冒烟断言）。
   教学参数：氧煤比 0.8~1.4 Nm³/kg（窗口 0.95~1.15 ↔ 炉温 1100~1300 ℃，炉温硬窗口 1080~1300 ℃）；
     激冷室出口正常 220 ℃、超温 420 ℃ 告警（教学口径，页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 用户参数（煤气化工况，教学口径）
const SPEC = {
  rMin: 0.8, rMax: 1.4, rLo: 0.95, rHi: 1.15, rNom: 1.0, // 氧煤比 Nm³/kg
  tLo: 1080, tHi: 1300,                                   // 炉温窗口 ℃
};

const P = { ratio: 1.0, quenchLow: false }; // 氧煤比 / 激冷水不足注入

// 炉温（教学式）：T = 1150 + 1000×(r−1.0)
const calcT = () => Math.round(1150 + 1000 * (P.ratio - 1.0));
// CO/H₂ 比（教学式）：= 1.35 + 0.8×(r−1.0)
const calcRatio = () => +(1.35 + 0.8 * (P.ratio - 1.0)).toFixed(2);
// 激冷室出口温度：正常 220 ℃；激冷水不足 → 420 ℃
const calcQ = () => P.quenchLow ? 420 : 220;
const tOk = () => calcT() >= SPEC.tLo && calcT() <= SPEC.tHi;

/* ============================== DOM 基础 ============================== */

const $ = (id) => document.getElementById(id);
const els = {
  shell: $('gjShell'), stage: $('stage'), labels: $('gjLabels'),
  chapNav: $('chapNav'), chapCount: $('chapCount'), railNoL: $('railNoL'),
  detailNo: $('detailNo'), detailTitle: $('detailTitle'), railTitleR: $('railTitleR'),
  lesson: $('lesson'), controls: $('controls'), lcData: $('lcData'),
  resetBtn: $('resetBtn'), labelBtn: $('labelBtn'), viewBtn: $('viewBtn'),
  qualBtn: $('qualBtn'), bigBtn: $('bigBtn'), focusBtn: $('focusBtn'),
};

const params = new URLSearchParams(location.search);
const STILL = params.get('still') === '1';
const SHOT = params.get('shot') || 'front';
if (STILL) document.documentElement.classList.add('still');

/* ============================== 渲染基础 ============================== */

let renderer, scene, camera, controls;
let keyLight;
let qualityHi = true;
let disposed = false;

function initRenderer() {
  const test = document.createElement('canvas');
  if (!test.getContext('webgl2')) {
    const loader = $('gjLoader');
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 装置。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
    throw new Error('WebGL2 unavailable');
  }
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  els.stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x10161d, 42, 100);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 9, 17);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 5, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(13, 24, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -24; keyLight.shadow.camera.right = 24;
  keyLight.shadow.camera.top = 26; keyLight.shadow.camera.bottom = -22;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-14, 10, -12);
  scene.add(fill);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2b3a47');
  gr.addColorStop(0.45, '#1a242e');
  gr.addColorStop(1, '#0d1319');
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildEnv() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 128;
  const g2 = cv.getContext('2d');
  const gr = g2.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#e8eef4'); gr.addColorStop(0.5, '#9aa6b2'); gr.addColorStop(1, '#3d464e');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  plate: () => stdMat(0x2f363d, 0.62, 0.3),
};

function mesh(geo, mat, opts = {}) {
  const o = new THREE.Mesh(geo, mat);
  if (opts.p) o.position.set(...opts.p);
  if (opts.r) o.rotation.set(...opts.r);
  if (opts.s) o.scale.set(...(Array.isArray(opts.s) ? opts.s : [opts.s, opts.s, opts.s]));
  o.castShadow = !!opts.cast;
  o.receiveShadow = !!opts.recv;
  if (opts.name) o.name = opts.name;
  return o;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 32, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

function mergeGeos(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let off = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, off * 3);
    nor.set(g.attributes.normal.array, off * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, off * 2);
    off += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}
function bakedMesh(items, mat, name) {
  const parts = items.map(([g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
    m.setPosition(x, y, z);
    return g.clone().applyMatrix4(m);
  });
  const o = new THREE.Mesh(mergeGeos(parts), mat);
  o.castShadow = true;
  if (name) o.name = name;
  return o;
}

/* 部件注册表（点选识别 + 标签，≥8） */
const PARTS = [
  { key: 'gasifier', name: '气化炉（外壳剖视）', anchor: [-14, 7, -1], desc: '煤气发生装置核心（职业定义「操作煤气发生…装置」）：加压气流床气化炉，煤在炉膛内高温气化为粗合成气。' },
  { key: 'burner', name: '烧嘴（顶置）', anchor: [-14, 12.6, -1], desc: '烧嘴把氧气与煤浆/煤粉喷入炉膛：氧煤比决定炉温与合成气组成（本页参数联动的输入端）。' },
  { key: 'lining', name: '耐火砖衬', anchor: [-12.4, 7, -1], desc: '炉膛内耐火砖衬隔离 1300 ℃ 级高温保护炉壳——衬里侵蚀监测是气化炉维护要点。' },
  { key: 'quench', name: '激冷室', anchor: [-14, 1.6, -1], desc: '炉底激冷室用水浴急冷粗合成气并捕渣：激冷水不足会导致激冷室超温（本页分支演示）。' },
  { key: 'scrubber', name: '洗涤塔', anchor: [-6, 4, 0], desc: '标准设备链「气化炉、洗涤塔…」：水洗除尘除去粗煤气中的飞灰与未反应碳。' },
  { key: 'shift', name: '变换炉', anchor: [0, 4, 0], desc: '标准设备链「变换炉」：CO 与水蒸汽变换为 H₂ 并调整氢碳比——变换反应温度须防超温（标准「能处理反应器飞温」）。' },
  { key: 'wash', name: '低温甲醇洗（吸收塔）', anchor: [6, 5, 0], desc: '标准设备链「吸收塔」：低温甲醇洗涤脱除 H₂S/CO₂——净化是甲烷化催化剂的前提。' },
  { key: 'methanator', name: '甲烷化反应器', anchor: [12, 4.5, 0], desc: '标准设备链「甲烷化反应器」：净化气在镍催化剂上 CO/H₂ 合成甲烷——生产甲烷（职业定义产品）的终端反应。' },
  { key: 'pipe', name: '单元连接管廊', anchor: [-2, 8.8, -2.4], desc: '五单元连接管廊：工艺流程识读（「能识读气化炉、洗涤…」层级）的基础。' },
  { key: 'panel', name: '中央控制屏', anchor: [-3, 12, 1.8], desc: '氧煤比/炉温/CO:H₂/激冷室出口温度四读数：工艺参数记录与联锁告警显示终端。' },
  { key: 'flare', name: '火炬（放空）', anchor: [19, 10, 4], desc: '火炬放空系统：超压/异常工况安全泄放——「能处理火灾、爆炸」等事故的最后一道屏障。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 场景建模 ============================== */

const machine = new THREE.Group();
function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

/* ============================== 煤气化链建模 ============================== */

let flareFlame = null, quenchLamp = null, flameCore = null, waterMesh = null, screenCanvas = null, screenMesh = null;

/* 工位材质（独立表） */
const CME = {
  vessel: () => stdMat(0xa9b4bd, 0.35, 0.55),
  vesselDark: () => stdMat(0x6a7683, 0.45, 0.5),
  shellGhost: () => new THREE.MeshPhysicalMaterial({ color: 0x8fa8b8, roughness: 0.32, metalness: 0.4, clearcoat: 0.4, transparent: true, opacity: 0.28, depthWrite: false }),
  brick: () => { const m = stdMat(0x9c5a3c, 0.62, 0.12); m.transparent = true; m.opacity = 0.5; m.depthWrite = false; return m; },
  brickDark: () => { const m = stdMat(0x7c4028, 0.6, 0.12); m.transparent = true; m.opacity = 0.65; m.depthWrite = false; return m; },
  hot: () => new THREE.MeshStandardMaterial({ color: 0xd96a2a, emissive: 0x8a2c08, emissiveIntensity: 1.2, roughness: 0.5 }),
  flame: () => new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xc85810, emissiveIntensity: 2.0, roughness: 0.4, transparent: true, opacity: 0.85 }),
  pipe: () => stdMat(0x9aa4ac, 0.4, 0.6),
  rack: () => stdMat(0x565e66, 0.5, 0.5),
  water: () => new THREE.MeshStandardMaterial({ color: 0x3a7fc8, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.78 }),
  waterPipe: () => stdMat(0x4a86c8, 0.4, 0.3),
  flame2: () => new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xc86a10, emissiveIntensity: 2.0, roughness: 0.4, transparent: true, opacity: 0.85 }),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.4, roughness: 0.4 }),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
  screenBg: () => stdMat(0x0d1a14, 0.5, 0.1),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(50, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 气化炉剖视（外壳半透 + 耐火衬 + 炉膛火焰 + 激冷水浴） */
function gasifierBuild() {
  const g = partGroup(machine, 'gasifier');
  // 外壳（半透 ghost，剖视语义）
  g.add(mesh(cyl(2.7, 2.7, 9, 24), CME.shellGhost(), { p: [0, 7.5, 0] }));
  g.add(mesh(cyl(2.75, 2.75, 0.55, 24), CME.vesselDark(), { p: [0, 12.3, 0] }));
  // 耐火砖衬（上段炉膛区，厚壁圆筒 2 段错缝示意）
  const lg = partGroup(g, 'lining');
  lg.add(mesh(cyl(2.3, 2.3, 4.2, 24, true), CME.brick(), { p: [0, 9.4, 0] }));
  lg.add(mesh(cyl(2.1, 2.1, 4.2, 24, true), CME.brickDark(), { p: [0, 9.4, 0] }));
  lg.position.set(0, 0, 0);
  // 炉膛火焰锥（随炉温变色）
  flameCore = mesh(new THREE.ConeGeometry(1.35, 5.2, 14), CME.flame(), { p: [0, 9.6, 0], r: [Math.PI, 0, 0] });
  flameCore.material.userData.keepEmissive = true;
  g.add(flameCore);
  // 炉膛渣层过渡段
  g.add(mesh(cyl(1.7, 1.1, 1.6, 20), CME.vesselDark(), { p: [0, 5.0, 0] }));
  // 激冷室（下部水浴段）
  const qg = partGroup(g, 'quench');
  qg.add(mesh(cyl(2.0, 2.0, 3.4, 22), CME.vessel(), { p: [0, 2.4, 0], cast: true }));
  waterMesh = mesh(cyl(1.85, 1.85, 1.6, 22), CME.water(), { p: [0, 1.9, 0] });
  qg.add(waterMesh);
  qg.add(mesh(cyl(0.9, 0.5, 0.8, 16), CME.vesselDark(), { p: [0, 0.4, 0] })); // 排渣口锥
  qg.add(mesh(cyl(0.4, 0.4, 1.2, 10), CME.vesselDark(), { p: [0, -0.4, 0] }));
  // 激冷水进水管（侧面，蓝色）
  qg.add(mesh(cyl(0.3, 0.3, 2.6, 10), CME.waterPipe(), { p: [2.0, 2.6, 0], r: [0, 0, Math.PI / 2] }));
  // 超温告警灯
  quenchLamp = mesh(cyl(0.3, 0.3, 0.4, 12), CME.lampG(), { p: [-1.9, 4.4, 0] });
  quenchLamp.material.userData.keepEmissive = true;
  g.add(quenchLamp);
  g.position.set(-14, 0, -1);
}

/* 烧嘴（顶置，独立部件便于点选） */
function burnerBuild() {
  const g = partGroup(machine, 'burner');
  g.add(mesh(cyl(0.55, 0.85, 1.1, 14), CME.vesselDark(), { p: [0, 0.6, 0], cast: true }));
  g.add(mesh(cyl(0.3, 0.3, 2.4, 10), CME.pipe(), { p: [0, 2.2, 0] }));
  g.add(mesh(cyl(0.45, 0.45, 0.5, 12), CME.hot(), { p: [0, 0.05, 0] })); // 喷口
  // 氧气管（侧进）
  g.add(mesh(cyl(0.22, 0.22, 2.2, 8), CME.waterPipe(), { p: [1.1, 2.0, 0], r: [0, 0, Math.PI / 2] }));
  g.position.set(-14, 12.4, -1);
}

/* 洗涤塔 */
function scrubberBuild() {
  const g = partGroup(machine, 'scrubber');
  g.add(mesh(cyl(1.5, 1.5, 7, 20), CME.vessel(), { p: [0, 3.5, 0], cast: true }));
  g.add(mesh(cyl(1.55, 1.55, 0.4, 20), CME.vesselDark(), { p: [0, 7.2, 0] }));
  const trays = [];
  for (let i = 0; i < 3; i++) trays.push([new THREE.TorusGeometry(1.5, 0.07, 8, 22), 0, 2.6 + i * 1.6, 0, Math.PI / 2, 0, 0]);
  g.add(bakedMesh(trays, CME.vesselDark()));
  g.position.set(-6, 0, 0);
}

/* 变换热（卧式） */
function shiftBuild() {
  const g = partGroup(machine, 'shift');
  const body = mesh(cyl(1.5, 1.5, 5.6, 18), CME.vessel(), { p: [0, 2.2, 0], r: [0, 0, Math.PI / 2] });
  g.add(body);
  g.add(mesh(cyl(1.55, 1.55, 0.4, 18), CME.vesselDark(), { p: [2.9, 2.2, 0], r: [Math.PI / 2, 0, 0] }));
  g.add(mesh(cyl(1.55, 1.55, 0.4, 18), CME.vesselDark(), { p: [-2.9, 2.2, 0], r: [Math.PI / 2, 0, 0] }));
  // 支座
  const legs = [];
  for (const x of [-1.6, 1.6]) legs.push([box(0.5, 1.4, 2.2), x, 0.7, 0]);
  g.add(bakedMesh(legs, CME.rack()));
  g.position.set(0, 0, 0);
}

/* 低温甲醇洗吸收塔（细高塔） */
function washBuild() {
  const g = partGroup(machine, 'wash');
  g.add(mesh(cyl(1.3, 1.3, 9.5, 20), CME.vessel(), { p: [0, 4.75, 0], cast: true }));
  g.add(mesh(cyl(1.35, 1.35, 0.4, 20), CME.vesselDark(), { p: [0, 9.6, 0] }));
  const trays = [];
  for (let i = 0; i < 5; i++) trays.push([new THREE.TorusGeometry(1.31, 0.06, 8, 22), 0, 1.8 + i * 1.5, 0, Math.PI / 2, 0, 0]);
  g.add(bakedMesh(trays, CME.vesselDark()));
  g.position.set(6, 0, 0);
}

/* 甲烷化反应器（矮胖固定床） */
function methanatorBuild() {
  const g = partGroup(machine, 'methanator');
  g.add(mesh(cyl(1.9, 1.9, 6.5, 22), CME.vessel(), { p: [0, 3.25, 0], cast: true }));
  g.add(mesh(cyl(1.95, 1.95, 0.5, 22), CME.vesselDark(), { p: [0, 6.7, 0] }));
  // 催化剂床层段（内部色带示意）
  g.add(mesh(cyl(1.6, 1.6, 2.2, 18), CME.brickDark(), { p: [0, 3.0, 0] }));
  g.position.set(12, 0, 0);
}

/* 单元连接管廊 */
function pipeRackBuild() {
  const g = partGroup(machine, 'pipe');
  g.add(bakedMesh([
    [box(32, 0.35, 0.35), -1, 8.4, -2.4],
    [box(32, 0.35, 0.35), -1, 9.1, -2.4],
  ], CME.rack()));
  const posts = [];
  for (let i = 0; i < 6; i++) posts.push([box(0.3, 8.6, 0.3), -16 + i * 6.2, 4.3, -2.4]);
  g.add(bakedMesh(posts, CME.rack()));
  for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.32, 0.32, 30, 10), CME.pipe(), { p: [-1, 8.7 + i * 0.6, -2.4], r: [0, 0, Math.PI / 2] }));
}

/* 中央控制屏（CanvasTexture 四读数） */
function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(5.2, 3.6, 0.5), CME.rack(), { p: [0, 1.8, 0], cast: true }));
  screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256; screenCanvas.height = 96;
  const tex = new THREE.CanvasTexture(screenCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  screenMesh = mesh(box(4.4, 2.6, 0.12), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.5 }), { p: [0, 2.0, 0.3] });
  screenMesh.material.userData.keepEmissive = true;
  g.add(screenMesh);
  g.position.set(-3, 10.5, 1.8);
}

function drawScreen() {
  if (!screenCanvas) return;
  const c = screenCanvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = '#7d97a8';
  c.font = '10px sans-serif';
  c.fillText(`氧煤比=${P.ratio.toFixed(2)} Nm³/kg`, 12, 16);
  const t = calcT();
  c.font = '20px sans-serif';
  c.fillStyle = tOk() ? '#5ad0a0' : '#e06a5a';
  c.fillText(`炉温 ${t} ℃`, 12, 46);
  c.font = '14px sans-serif';
  c.fillStyle = '#8ab8d0';
  c.fillText(`CO:H₂ = ${calcRatio().toFixed(2)}`, 130, 46);
  c.font = '12px sans-serif';
  c.fillStyle = P.quenchLow ? '#e06a5a' : '#5ad0a0';
  c.fillText(P.quenchLow ? `激冷室 ${calcQ()}℃ ⚠ 激冷水不足` : `激冷室 ${calcQ()}℃ ✓`, 30, 80);
  if (screenMesh) screenMesh.material.map.needsUpdate = true;
}

/* 火炬 */
function flareBuild() {
  const g = partGroup(machine, 'flare');
  g.add(mesh(cyl(0.3, 0.4, 10, 12), CME.rack(), { p: [0, 5, 0] }));
  flareFlame = mesh(new THREE.SphereGeometry(1.1, 14, 12), CME.flame2(), { p: [0, 10.8, 0] });
  flareFlame.scale.set(1, 1.6, 1);
  g.add(flareFlame);
  g.position.set(19, 0, 4);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与工艺动态 ============================== */

const state = {
  alarm: null,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 激冷水不足分支（工单双向落点） */
function setQuenchLow(b) {
  P.quenchLow = !!b;
  if (quenchLamp) quenchLamp.material = b ? CME.lampR() : CME.lampG();
  if (waterMesh) waterMesh.scale.y = b ? 0.45 : 1.0;
  if (b) setAlarm(`激冷水不足：激冷室出口 ${calcQ()} ℃（正常 220 ℃）超温——加大激冷水流量并检查激冷水泵`);
  else { clearAlarm(); toast('✓ 激冷水恢复：激冷室出口回落 220 ℃', 'ok', 3000); }
  drawScreen();
  hudRefresh();
}

/* 工艺复核 */
function checkProcess() {
  const t = calcT();
  const bad = !tOk();
  showEval('气化炉工况复核（教学口径）', [
    ['氧煤比', `${P.ratio.toFixed(2)} Nm³/kg`, P.ratio < SPEC.rLo || P.ratio > SPEC.rHi],
    ['炉温', `${t} ℃`, bad],
    ['CO:H₂ 比', calcRatio().toFixed(2), false],
    ['激冷室出口', `${calcQ()} ℃`, P.quenchLow],
  ], bad ? '氧煤比偏离窗口——炉温超出 1080~1300 ℃，调整氧煤比。' : '氧煤比在窗口内——炉温与合成气组成正常，记录工艺参数。');
}

function stepGas(dt) {
  // 火炬火焰摆动
  if (flareFlame) flareFlame.scale.set(1 + Math.sin(performance.now() * 0.004) * 0.08, 1.6 + Math.sin(performance.now() * 0.006) * 0.2, 1);
  // 炉膛火焰随氧煤比呼吸（温度越高越旺）
  if (flameCore) {
    const k = 0.9 + 0.5 * (P.ratio - SPEC.rMin) / (SPEC.rMax - SPEC.rMin);
    const pulse = 1 + Math.sin(performance.now() * 0.005) * 0.06;
    flameCore.scale.set(k * pulse, 0.8 + k * 0.4 * pulse, k * pulse);
  }
  drawScreen();
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepGas(dtv);
}

function flyTo(pos, tgt, dur = 1.1) {
  camTween.on = true; camTween.t = 0; camTween.dur = STILL ? 0.001 : dur;
  camTween.p0 = camera.position.clone(); camTween.p1 = new THREE.Vector3(...pos);
  camTween.g0 = controls.target.clone(); camTween.g1 = new THREE.Vector3(...tgt);
}
function stepCamTween(dt) {
  if (!camTween.on) return;
  camTween.t += dt;
  const k = THREE.MathUtils.clamp(camTween.t / camTween.dur, 0, 1);
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  camera.position.lerpVectors(camTween.p0, camTween.p1, e);
  controls.target.lerpVectors(camTween.g0, camTween.g1, e);
  if (k >= 1) camTween.on = false;
}

const VIEW_CAMS = {
  front: { pos: [0, 13, 38], tgt: [-1, 7, 0] },
  side: { pos: [36, 13, 8], tgt: [-1, 6, 0] },
  left: { pos: [-30, 14, 20], tgt: [-6, 6, 0] },
  right: { pos: [30, 14, 20], tgt: [5, 6, 0] },
  top: { pos: [-2, 38, 6], tgt: [-1, 4, 0] },
  near: { pos: [-5, 11, 13], tgt: [-14, 6, -1] },
  far: { pos: [26, 24, 42], tgt: [-1, 6, 0] },
  'gas-near': { pos: [-7, 10, 12], tgt: [-14, 7.5, -1] },
  'burner-near': { pos: [-10, 17, 7], tgt: [-14, 13, -1] },
  'quench-near': { pos: [-8, 5, 8], tgt: [-14, 2, -1] },
  'shift-near': { pos: [3, 6, 9], tgt: [0, 2.5, 0] },
  'wash-near': { pos: [10, 9, 9], tgt: [6, 5, 0] },
  'meth-near': { pos: [16, 8, 9], tgt: [12, 4, 0] },
  'panel-near': { pos: [2, 14, 9], tgt: [-3, 12, 1.8] },
  'flare-near': { pos: [14, 13, 10], tgt: [19, 9, 4] },
};
function el(tag, cls, html) {
  const o = document.createElement(tag);
  if (cls) o.className = cls;
  if (html != null) o.innerHTML = html;
  return o;
}
function mkHint(text, warn) {
  return el('div', 'gj-hint' + (warn ? ' warn' : ''), `<i>提示</i><span>${text}</span>`);
}
function mkSlider({ label, min, max, step, value, unit = '', onInput }) {
  const wrap = el('div', 'ctl');
  const lab = el('label', '', label);
  const inp = document.createElement('input');
  inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
  const val = el('span', 'ctl-val', value + unit);
  const apply = () => {
    const v = parseFloat(inp.value);
    val.textContent = v + unit;
    onInput && onInput(v);
  };
  inp.addEventListener('input', apply);
  wrap.append(lab, inp, val);
  wrap.setValue = (v) => { inp.value = v; apply(); };
  return wrap;
}
function mkChips(items, current, onPick) {
  const wrap = el('div', 'mat-chips');
  const btns = [];
  for (const [key, label] of items) {
    const b = el('button', 'mat-chip' + (key === current ? ' on' : ''), label);
    b.type = 'button';
    b.addEventListener('click', () => { btns.forEach((x) => x.classList.remove('on')); b.classList.add('on'); onPick(key); });
    btns.push(b);
    wrap.appendChild(b);
  }
  wrap.setSel = (key) => btns.forEach((b, i) => b.classList.toggle('on', items[i][0] === key));
  return wrap;
}
function mkBtn(label, onClick, primary) {
  const b = el('button', 'ctl-btn' + (primary ? ' active' : ''), label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
function mkWideBtn(label, onClick, primary) {
  const b = mkBtn(label, onClick, primary);
  b.classList.add('wide');
  return b;
}
function hudCard(rows) {
  const c = el('div', 'hud-card');
  const refs = {};
  for (const [label, key, init] of rows) {
    const r = el('div', 'hud-row', `<span>${label}</span><b></b>`);
    refs[key] = r.querySelector('b');
    if (init != null) refs[key].textContent = init;
    c.appendChild(r);
  }
  const out = { el: c, set(k, v) { if (refs[k]) refs[k].innerHTML = v; } };
  Object.assign(out, refs);
  return out;
}

let toastTimer = null;
function toast(msg, kind = '', dur = 2600) {
  if (STILL) return;
  let t = document.querySelector('.gj-toast');
  if (!t) { t = el('div', 'gj-toast'); els.stage.appendChild(t); }
  t.textContent = msg;
  t.className = 'gj-toast show' + (kind ? ' ' + kind : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), dur);
}

/* 简易复核弹层 */
function showEval(title, rows, foot) {
  if (STILL) return;
  let ov = document.querySelector('.gj-eval');
  if (!ov) {
    ov = el('div', 'gj-eval');
    const card = el('div', 'gj-eval-card');
    ov.appendChild(card);
    els.stage.appendChild(ov);
    const close = el('button', 'ctl-btn', '关闭');
    close.type = 'button';
    close.addEventListener('click', () => ov.classList.remove('show'));
    card.appendChild(close);
  }
  const card = ov.querySelector('.gj-eval-card');
  let h = `<h3>${title}</h3><table class="gj-eval-t">`;
  for (const [k, v, bad] of rows) h += `<tr class="${bad ? 'bad' : 'ok'}"><td>${k}</td><td>${v}</td></tr>`;
  h += `</table><p>${foot}</p>`;
  const old = card.querySelector('.gj-eval-body');
  if (old) old.remove();
  const body = el('div', 'gj-eval-body', h);
  card.insertBefore(body, card.firstChild);
  ov.classList.add('show');
}

let hudApi = null;
let hudTimer = 0;
function setHud(chapter) {
  els.lcData.innerHTML = '';
  hudApi = chapter ? chapter.hud(els.lcData) : null;
}
function hudRefresh() {
  const ch = CHAPTERS[currentCh];
  if (hudApi && ch && ch.hudUpdate) ch.hudUpdate(hudApi);
}

/* ============================== 章节系统 ============================== */

const CHAPTERS = [];
let currentCh = 0;

function buildChapNav() {
  CHAPTERS.forEach((ch, i) => {
    const b = el('button', 'chap-btn' + (i === 0 ? ' on' : ''), `<span class="chap-n">${String(i + 1).padStart(2, '0')}</span><span class="chap-t">${ch.title}</span>`);
    b.type = 'button';
    b.addEventListener('click', () => gotoChapter(i));
    els.chapNav.appendChild(b);
  });
}
function gotoChapter(i, instant) {
  i = THREE.MathUtils.clamp(i, 0, CHAPTERS.length - 1);
  const prev = CHAPTERS[currentCh];
  if (prev && prev.leave && currentCh !== i) prev.leave();
  currentCh = i;
  const ch = CHAPTERS[i];
  [...els.chapNav.children].forEach((b, j) => b.classList.toggle('on', j === i));
  els.chapCount.textContent = `${String(i + 1).padStart(2, '0')}/0${CHAPTERS.length}`;
  els.railNoL.textContent = String(i + 1).padStart(2, '0');
  els.detailNo.textContent = String(i + 1).padStart(2, '0');
  els.detailTitle.textContent = ch.title;
  els.railTitleR.textContent = ch.title;
  setPicked(null);
  els.lesson.innerHTML = ch.lesson;
  els.controls.innerHTML = '';
  ch.mount(els.controls);
  setHud(ch);
  if (ch.enter) ch.enter();
  const cam = ch.cam;
  flyTo(cam.pos, cam.tgt, instant ? 0.001 : 1.1);
  if (STILL) window.__gjStillReady = true;
}

/* ============================== 拾取与标注 ============================== */

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pickedKey = null;
let downXY = null;

function initPicking() {
  const cv = renderer.domElement;
  cv.classList.add('grab');
  cv.addEventListener('pointerdown', (e) => { downXY = [e.clientX, e.clientY]; });
  cv.addEventListener('pointerup', (e) => {
    if (!downXY) return;
    if (Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 6) { downXY = null; return; }
    downXY = null;
    const r = cv.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(machine.children, true);
    const hit = hits.find((h) => h.object.visible);
    if (!hit) { setPicked(null); return; }
    let o = hit.object, key = null;
    while (o && !key) {
      const m = o.name && o.name.match(/^part-(\w+)$/);
      if (m && m[1] !== 'none') key = m[1];
      o = o.parent;
    }
    setPicked(key);
  });
}
function setPicked(key) {
  if (pickedKey && partByKey[pickedKey]) {
    for (const o of partByKey[pickedKey].objs) {
      o.traverse((c) => { if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0); });
    }
  }
  pickedKey = key;
  const card = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => { if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20); });
    }
    if (card) card.innerHTML = `<b>${p.name}</b>${p.desc}`;
  } else if (card) {
    card.innerHTML = '';
  }
}

const labelEls = new Map();
let labelsOn = true;
function initLabels() {
  for (const p of PARTS) {
    const d = el('div', 'gj-label', `<span class="lb-dot"></span>${p.name}`);
    els.labels.appendChild(d);
    d._anchor = new THREE.Vector3(...p.anchor);
    labelEls.set(p.key, d);
  }
  if (window.innerWidth <= 860) {
    labelsOn = false;
    els.labelBtn.classList.remove('on');
    els.labelBtn.setAttribute('aria-pressed', 'false');
  }
}
function stepLabels() {
  const show = labelsOn && !STILL;
  const v = new THREE.Vector3();
  for (const [key, d] of labelEls) {
    v.copy(d._anchor).project(camera);
    const behind = v.z > 1 || v.z < -1;
    const vis = show && !behind;
    d.style.display = vis ? 'block' : 'none';
    if (vis) {
      d.style.left = `${(v.x * 0.5 + 0.5) * els.stage.clientWidth}px`;
      d.style.top = `${(-v.y * 0.5 + 0.5) * els.stage.clientHeight}px`;
      d.classList.toggle('picked', pickedKey === key);
    }
  }
}
/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '煤制气生产链的正确流程顺序是？', opts: ['甲烷化→气化→净化', '气化→洗涤→变换→低温甲醇洗→甲烷化', '变换→气化→洗涤', '洗涤→气化→甲烷化'], correct: 1, why: '职业定义「操作煤气发生、净化、甲烷合成等装置，生产煤气和甲烷」——先气化产粗煤气，经洗涤/变换/甲醇洗净化，最后甲烷化合成甲烷。' },
  { q: '加大氧煤比（其余不变）对炉温与合成气组成的影响是？', opts: ['炉温升、CO:H₂ 比升', '炉温降、CO:H₂ 比降', '都不变', '炉温升、CO:H₂ 比降'], correct: 0, why: '教学式 T=1150+1000×(r−1.0)、比=1.35+0.8×(r−1.0)：氧多则炉温高、气化更彻底，CO 占比升（本页滑块联动）。' },
  { q: '激冷水不足的直接后果是？', opts: ['洗涤塔缺水', '激冷室超温、粗煤气带高温出炉', '甲烷化超温', '没有影响'], correct: 1, why: '激冷室靠水浴急冷粗煤气并捕渣——激冷水不足则出口超温（本页分支演示 420 ℃ 告警）。' },
  { q: '耐火砖衬的主要作用是？', opts: ['增加炉重', '隔离高温保护炉壳', '催化气化反应', '过滤灰尘'], correct: 1, why: '耐火砖衬隔离 1300 ℃ 级炉膛高温保护受压炉壳——衬里侵蚀监测是气化炉维护要点（本页剖视可见）。' },
  { q: '低温甲醇洗在流程中的作用是？', opts: ['增压缩', '脱除 H₂S/CO₂ 净化合成气', '合成甲烷', '回收热量'], correct: 1, why: '低温甲醇洗（吸收塔）脱硫脱碳——净化合格是甲烷化镍催化剂不被毒化的前提（标准设备链「吸收塔」）。' },
  { q: '甲烷化反应器的作用是？', opts: ['把 CO/H₂ 合成为甲烷（产品）', '除尘', '降低炉温', '分离渣'], correct: 0, why: '净化气在镍催化剂上 CO+3H₂→CH₄+H₂O——「甲烷化反应器」是标准设备链终端，产出职业定义产品甲烷。' },
];
const quiz = { open: false, idx: 0, score: 0, answered: false, best: 0 };
function quizOpen() {
  if (quiz.open) return;
  quiz.open = true; quiz.idx = 0; quiz.score = 0; quiz.answered = false;
  const panel = el('div', 'quiz-panel');
  panel.id = 'gjQuiz';
  const card = el('div', 'quiz-card');
  panel.appendChild(card);
  els.stage.appendChild(panel);
  quizRender();
}
function quizRender() {
  const card = document.querySelector('#gjQuiz .quiz-card');
  const q = QUESTIONS[quiz.idx];
  card.innerHTML = `<div class="q-progress">第 ${quiz.idx + 1} / ${QUESTIONS.length} 题 · 答对 ${quiz.score} 题</div><h3>${q.q}</h3>`;
  const opts = el('div', 'q-opts');
  q.opts.forEach((o, i) => {
    const b = el('button', 'quiz-opt', o);
    b.type = 'button';
    b.addEventListener('click', () => quizAnswer(i, b));
    opts.appendChild(b);
  });
  card.appendChild(opts);
  const foot = el('div', 'q-foot');
  foot.innerHTML = `<span class="q-score">当前 ${quiz.score}/${quiz.idx}</span>`;
  const ex = el('div', 'q-explain');
  card.appendChild(ex);
  const next = mkBtn(quiz.idx === QUESTIONS.length - 1 ? '查看成绩' : '下一题', quizNext);
  foot.appendChild(next);
  card.appendChild(foot);
}
function quizAnswer(i, btn) {
  if (quiz.answered) return;
  quiz.answered = true;
  const q = QUESTIONS[quiz.idx];
  const card = document.querySelector('#gjQuiz .quiz-card');
  [...card.querySelectorAll('.quiz-opt')].forEach((b, j) => {
    b.disabled = true;
    if (j === q.correct) b.classList.add('correct');
    else if (j === i) b.classList.add('wrong');
  });
  if (i === q.correct) quiz.score += 1;
  const ex = card.querySelector('.q-explain');
  ex.innerHTML = `${i === q.correct ? '✓ 答对了' : '✗ 再想想'}——${q.why}`;
  ex.classList.add('show');
  card.querySelector('.q-score').textContent = `当前 ${quiz.score}/${quiz.idx + 1}`;
}
function quizNext() {
  const card = document.querySelector('#gjQuiz .quiz-card');
  if (!quiz.answered) return;
  if (quiz.idx < QUESTIONS.length - 1) {
    quiz.idx += 1; quiz.answered = false;
    quizRender();
    return;
  }
  const pct = Math.round((quiz.score / QUESTIONS.length) * 100);
  quiz.best = Math.max(quiz.best, quiz.score);
  quiz.open = false;
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '剖视/联动/超温处置三关都过了，可以进入仿真系统练整线操作。' : '回看第 2/3/4/5 章，重点复习气化炉结构与激冷分支。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.ratio = SPEC.rNom;
  P.quenchLow = false;
  if (quenchLamp) quenchLamp.material = CME.lampG();
  if (waterMesh) waterMesh.scale.y = 1.0;
  drawScreen();
}
CHAPTERS.push({
  title: '煤制气工艺流程',
  lesson: `<p>煤气化链五单元：<b>气化炉</b>（煤→粗合成气）→ <b>洗涤塔</b>（水洗除尘）→ <b>变换炉</b>（CO 变换调氢）→ <b>低温甲醇洗</b>（脱硫脱碳）→ <b>甲烷化反应器</b>（CO/H₂→CH₄）。</p><p>职业定义「以煤为原料，操作煤气发生、净化、甲烷合成等装置，生产煤气和甲烷的人员」。左侧点选单元查看说明，气化炉为剖视（外壳半透）。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选单元查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['氧煤比', 'r'], ['炉温', 't'], ['CO:H₂', 'cr'], ['激冷室出口', 'q'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('r', `${P.ratio.toFixed(2)} Nm³/kg`);
      hud.set('t', `${calcT()} ℃`);
      hud.set('cr', calcRatio().toFixed(2));
      hud.set('q', `${calcQ()} ℃${P.quenchLow ? ' ⚠' : ''}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 13, 38], tgt: [-1, 7, 0] },
});
CHAPTERS.push({
  title: '气化炉剖视（烧嘴/耐火衬/激冷室）',
  lesson: `<p>气化炉三大内件：<b>烧嘴</b>（顶置，氧+煤入炉的输入端）、<b>耐火砖衬</b>（隔离 1300 ℃ 级炉膛高温保护炉壳）、<b>激冷室</b>（炉底水浴急冷粗合成气并捕渣，排渣口在底部）。</p><p>外壳做半透明剖视处理——点选烧嘴/耐火砖衬/激冷室分别查看说明。炉膛火焰亮度随氧煤比变化（下一章联动）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['烧嘴', 'b'], ['耐火衬', 'l'], ['炉膛', 'f'], ['激冷室', 'q'],
    ]);
    c.appendChild(hud.el);
    hud.set('b', '顶置三通道');
    hud.set('l', '砖衬两段');
    hud.set('f', `${calcT()} ℃`);
    hud.set('q', `水浴 ${calcQ()} ℃`);
  },
  hud(c) { const h = hudCard([['剖视', 'g'], ['内件', 'p']]); c.appendChild(h.el); h.set('g', '外壳半透'); h.set('p', '烧嘴/衬/激冷'); return h; },
  cam: { pos: [-6, 12, 10], tgt: [-14, 6, -1] },
});
CHAPTERS.push({
  title: '氧煤比与炉温联动',
  lesson: `<p><b>氧煤比</b>是气化炉第一操作参数：<b>炉温教学式</b> T = 1150 + 1000×(r−1.0)，<b>CO:H₂ 比教学式</b> = 1.35 + 0.8×(r−1.0)。窗口 0.95~1.15 Nm³/kg（炉温 1080~1300 ℃）。</p><p>氧多→炉温高、气化更彻底、CO 占比升；氧少→炉温跌、碳转化不完全。拖动滑块观察炉膛火焰亮度与中控屏读数联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '氧煤比', min: SPEC.rMin, max: SPEC.rMax, step: 0.05, value: P.ratio, unit: ' Nm³/kg', fmt: (v) => v.toFixed(2), onInput: (v) => { P.ratio = v; drawScreen(); this._sync(); } }));
    const hud = hudCard([
      ['氧煤比', 'r'], ['炉温', 't'], ['CO:H₂ 比', 'cr'], ['窗口判定', 'win'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('r', `${P.ratio.toFixed(2)} Nm³/kg`);
      hud.set('t', `${calcT()} ℃${tOk() ? '' : ' ⚠'}`);
      hud.set('cr', calcRatio().toFixed(2));
      hud.set('win', tOk() ? '合格 ✓' : '偏离 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-6, 12, 10], tgt: [-14, 6, -1] },
});
CHAPTERS.push({
  title: '激冷水不足超温分支',
  lesson: `<p><b>激冷室</b>靠水浴把 1000 ℃ 级粗煤气急冷到 220 ℃ 并捕集熔渣——<b>激冷水不足</b>则粗煤气带高温直冲后续单元，激冷室出口超温告警。</p><p><b>分支演示</b>：注入激冷水不足 → 出口 420 ℃、水位下降、红灯+告警「加大激冷水流量并检查激冷水泵」；解除 → 水位恢复 220 ℃ 清警。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '激冷水正常'], ['low', '注入激冷水不足']], P.quenchLow ? 'low' : 'ok', (k) => setQuenchLow(k === 'low')));
    c.appendChild(mkWideBtn('气化炉工况复核', () => checkProcess(), true));
    const hud = hudCard([
      ['激冷水', 'qw'], ['激冷室出口', 'q'], ['水位', 'lv'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('qw', P.quenchLow ? '不足 ⚠' : '正常 ✓');
      hud.set('q', `${calcQ()} ℃`);
      hud.set('lv', P.quenchLow ? '下降' : '正常');
      hud.set('act', P.quenchLow ? '加大流量/查泵' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-8, 6, 9], tgt: [-14, 2.2, -1] },
});
CHAPTERS.push({
  title: '净化与甲烷化链',
  lesson: `<p><b>洗涤塔</b>水洗除尘 → <b>变换炉</b> CO+H₂O→CO₂+H₂ 调氢碳比（变换炉超温同样是标准「能处理反应器飞温」的对象）→ <b>低温甲醇洗</b>脱 H₂S/CO₂ → <b>甲烷化反应器</b>镍催化剂上 CO+3H₂→CH₄+H₂O。</p><p>净化是甲烷化催化剂寿命的前提——硫中毒会让甲烷化活性不可逆衰减。</p>`,
  mount(c) {
    const hud = hudCard([
      ['洗涤塔', 'sc'], ['变换炉', 'sf'], ['甲醇洗', 'ws'], ['甲烷化', 'mt'],
    ]);
    c.appendChild(hud.el);
    hud.set('sc', '水洗除尘');
    hud.set('sf', '调氢碳比');
    hud.set('ws', '脱硫脱碳');
    hud.set('mt', '产甲烷终端');
  },
  hud(c) { const h = hudCard([['净化', 'p'], ['甲烷化', 'm']]); c.appendChild(h.el); h.set('p', '洗涤/变换/甲醇洗'); h.set('m', 'CO+H₂→CH₄'); return h; },
  cam: { pos: [6, 12, 20], tgt: [4, 4, 0] },
});
CHAPTERS.push({
  title: '工艺参数记录与中控屏',
  lesson: `<p>标准要求记录气化装置工艺参数：中控屏四读数（氧煤比/炉温/CO:H₂ 比/激冷室出口温度）按时段记录，异常波动追溯氧煤比与激冷水系统——记录是煤制气工的过程职责。</p><p>中控屏 CanvasTexture 实时呈现四读数与判定结论（窗口内/偏离/激冷超温）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['氧煤比记录', 'rr'], ['炉温记录', 'tr'], ['组成记录', 'cr'], ['频次', 'fq'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('rr', `${P.ratio.toFixed(2)} Nm³/kg`);
      hud.set('tr', `${calcT()} ℃`);
      hud.set('cr', calcRatio().toFixed(2));
      hud.set('fq', '每 1h 记录');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 14, 9], tgt: [-3, 12, 1.8] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：流程顺序、氧煤比联动、激冷超温、耐火衬、甲醇洗与甲烷化。六题全对，煤制气工艺的要点就算过关了（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 18, 38], tgt: [-1, 7, 0] },
});
function initTools() {
  els.resetBtn.addEventListener('click', () => resetAll());
  els.labelBtn.addEventListener('click', () => {
    labelsOn = !labelsOn;
    els.labelBtn.classList.toggle('on', labelsOn);
    els.labelBtn.setAttribute('aria-pressed', String(labelsOn));
  });
  els.labelBtn.classList.toggle('on', labelsOn);
  els.viewBtn.addEventListener('click', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); });
  els.qualBtn.addEventListener('click', () => {
    qualityHi = !qualityHi;
    renderer.setPixelRatio(qualityHi ? Math.min(devicePixelRatio || 1, 2) : 1);
    renderer.shadowMap.enabled = qualityHi;
    keyLight.castShadow = qualityHi;
    els.qualBtn.classList.toggle('on', qualityHi);
    els.qualBtn.textContent = qualityHi ? '画质优先' : '流畅优先';
  });
  els.bigBtn.addEventListener('click', () => {
    const on = document.body.classList.toggle('gj-big');
    els.bigBtn.classList.toggle('on', on);
    els.bigBtn.setAttribute('aria-pressed', String(on));
  });
  els.focusBtn.addEventListener('click', () => {
    const on = els.shell.classList.toggle('focus-mode');
    els.focusBtn.setAttribute('aria-pressed', String(on));
  });
  $('chapPrev').addEventListener('click', () => gotoChapter(currentCh - 1));
  $('chapNext').addEventListener('click', () => gotoChapter(currentCh + 1));
  const foldBtn = (btnId, cls, railBtnId) => {
    $(btnId).addEventListener('click', () => {
      const on = els.shell.classList.toggle(cls);
      $(btnId).setAttribute('aria-expanded', String(!on));
      if (railBtnId) $(railBtnId).setAttribute('aria-expanded', String(on));
    });
  };
  foldBtn('foldLBtn', 'fold-l', 'unfoldLBtn');
  foldBtn('unfoldLBtn', 'fold-l', 'foldLBtn');
  foldBtn('foldRBtn', 'fold-r', 'unfoldRBtn');
  foldBtn('foldRBtn', 'fold-r', 'foldRBtn');
  for (const acc of document.querySelectorAll('.acc')) {
    const head = acc.querySelector('.acc-head');
    const key = 'edulab-gjcg-acc-' + acc.dataset.acc;
    try { if (localStorage.getItem(key) === '0') acc.classList.add('closed'); } catch (e) {}
    head.addEventListener('click', () => {
      acc.classList.toggle('closed');
      try { localStorage.setItem(key, acc.classList.contains('closed') ? '0' : '1'); } catch (e) {}
      head.setAttribute('aria-expanded', String(!acc.classList.contains('closed')));
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.target && /input|textarea/i.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') gotoChapter(currentCh - 1);
    else if (e.key === 'ArrowRight') gotoChapter(currentCh + 1);
    else if (e.key === 'r' || e.key === 'R') els.viewBtn.click();
    else if (e.key === '[') $('foldLBtn').click();
    else if (e.key === ']') $('foldRBtn').click();
  });
}

/* ============================== still 截图协议 ============================== */

function applyStill() {
  if (!STILL) return;
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'gas-near', 'burner-near', 'quench-near', 'shift-near', 'wash-near', 'meth-near', 'panel-near', 'flare-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.quenchLow = true; if (quenchLamp) quenchLamp.material = CME.lampR(); if (waterMesh) waterMesh.scale.y = 0.45; drawScreen(); }
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  stepGas(0.001);
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepGas(dt);
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.25) { hudTimer = 0; hudRefresh(); }
  renderer.render(scene, camera);
}
function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjCoalGas = {
  ready: false,
  scene: () => scene,
  raycast: (px, py) => {
    const cv = renderer.domElement;
    const r = cv.getBoundingClientRect();
    pointer.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(scene.children, true).filter((h) => h.object.visible);
    return hits.slice(0, 3).map((h) => ({ name: h.object.name, type: h.object.type }));
  },
  gotoChapter,
  setParams(o) { Object.assign(P, o); drawScreen(); },
  setQuenchLow,
  checkProcess,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      ratio: P.ratio,
      temp: calcT(),
      tOk: tOk(),
      coH2: calcRatio(),
      quenchT: calcQ(),
      quenchLow: P.quenchLow,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  gasifierBuild();
  burnerBuild();
  scrubberBuild();
  shiftBuild();
  washBuild();
  methanatorBuild();
  pipeRackBuild();
  panelBuild();
  flareBuild();
  bindParts(machine);
  scene.add(machine);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjCoalGas.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-coal-gasification] boot failed:', err);
}
window.addEventListener('resize', onResize);
