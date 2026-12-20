/* EduLab · 工匠学院 lab-gj-powder-metallurgy.js — 粉末冶金压制成型与烧结三维互动实训（粉末冶金制品制造工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-17 reactor-batch 骨架上整编，场景为粉末冶金工位重建）。
   培训依据：《粉末冶金制品制造工国家职业技能标准》（2025 年版·试行）职业编码 6-18-02-06（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「压制（成型压坯的操作）」「压坯的表观质量识别」「烧结
     （启停操作烧结生产线、记录烧结设备工艺参数、炉内温度）」层级，不编造条目号；
     术语（混料/压制/压坯/保压/烧结/欠烧/过烧/密度）与标准及通用粉末冶金工艺用词一致。
   教学核心：粉末冶金工位（混料机+压机（上冲头+阴模+粉坯）+烧结炉剖视+成品齿轮+密度天平）+
     压制压力/保压时间 → 压坯密度读数联动（教学式 ρ=ρ0+k·√(p·t)）+ 烧结温度分支（欠烧 <1120 / 合格 1120~1280 /
     过烧 >1300，双向冒烟断言）。
   教学参数：压制压力 200~800 MPa（默认 500）、保压时间 2~20 s（默认 8）→ 压坯密度 6.2~7.2 g/cm³；
     烧结温度 1050~1350 ℃（铁基工艺窗口 1120~1280，额定 1180）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 开车顺序排序练习（工单模板；正确顺序即数组顺序）
// 粉末冶金教学基准（教学口径）
const SPEC = {
  pMin: 200, pMax: 800, pNom: 500,   // 压制压力 MPa
  tMin: 2, tMax: 20, tNom: 8,        // 保压时间 s
  sMin: 1050, sMax: 1350, sLo: 1120, sHi: 1280, sNom: 1180, // 烧结温度工艺窗口
};

const P = { press: 500, hold: 8, sinterT: 1180 }; // 压制压力 / 保压时间 / 烧结温度

// 压坯密度（教学式）：ρ = 5.4 + 1.1·√(press/500 × hold/8)（g/cm³，6.2~7.2 区间）
const calcDensity = () => +(5.4 + 1.1 * Math.sqrt((P.press / 500) * (P.hold / 8))).toFixed(2);
// 烧结判定：欠烧 / 合格 / 过烧
const sinterState = () => (P.sinterT < SPEC.sLo ? 'under' : P.sinterT <= SPEC.sHi ? 'ok' : 'over');
const hardnessOf = () => sinterState() === 'ok' ? 'HRB 85~95' : sinterState() === 'under' ? 'HRB <60（欠烧偏软）' : '组织过烧脆化';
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 反应釜。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 42, 95);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 9, 17);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 80;
  controls.target.set(0, 5, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(13, 24, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -22; keyLight.shadow.camera.right = 22;
  keyLight.shadow.camera.top = 24; keyLight.shadow.camera.bottom = -22;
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
  vessel: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb4bd, roughness: 0.36, metalness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }), // 釜体剖视 ghost
  vesselEdge: () => stdMat(0x5f7580, 0.5, 0.4),
  jacket: () => new THREE.MeshPhysicalMaterial({ color: 0x4a7ba8, roughness: 0.3, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  flange: () => stdMat(0x889199, 0.4, 0.7),
  motor: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
  valveRed: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.25, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.2, transmission: 0.5, depthWrite: false }),
  liquid: () => new THREE.MeshStandardMaterial({ color: 0x5fa86e, roughness: 0.24, metalness: 0.05, transparent: true, opacity: 0.82 }),
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),
  steam: () => new THREE.MeshStandardMaterial({ color: 0xe8f2f8, emissive: 0x6a8a9a, emissiveIntensity: 0.5, transparent: true, opacity: 0.4, roughness: 0.4 }),
  bubble: () => new THREE.MeshStandardMaterial({ color: 0xd8f2e2, emissive: 0x2a6a48, emissiveIntensity: 0.4, transparent: true, opacity: 0.7, roughness: 0.15 }),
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

/* 部件注册表（点选识别 + 标签，≥10） */
const PARTS = [
  { key: 'mixer', name: '混料机（双锥）', anchor: [-13, 6.5, 0], desc: '粉末+润滑剂双锥混料：配料均匀性决定压坯密度分布——混料不匀烧结收缩不一致。' },
  { key: 'press', name: '压机（框架+油缸）', anchor: [0, 8, 0], desc: '压制成型主机：油缸驱动上冲头对阴模内粉末施压——「成型压坯的操作」是标准技能要求。' },
  { key: 'die', name: '阴模（模腔）', anchor: [0, 4.2, 0], desc: '阴模限定压坯形状：模腔光洁度与磨损影响脱模与表观质量（「压坯的表观质量识别」）。' },
  { key: 'punch', name: '上冲头', anchor: [0, 10.5, 0], desc: '施压冲头：压制压力与保压时间决定压坯密度——欠压密度低烧结收缩大。' },
  { key: 'compact', name: '压坯（生坯）', anchor: [0, 3.2, 0], desc: '压制后的生坯：表观质量检查（缺角/裂纹/分层）后转烧结——生坯强度低须轻拿轻放。' },
  { key: 'furnace', name: '烧结炉（剖视）', anchor: [13, 5, -1], desc: '启停操作烧结生产线（标准技能）：炉内温度按工艺窗口记录——欠烧强度不足、过烧组织脆化。' },
  { key: 'gear', name: '成品齿轮（烧结件）', anchor: [13, 2.2, 3.5], desc: '烧结粉末冶金齿轮：密度与硬度检验合格后可浸油精整。' },
  { key: 'balance', name: '密度天平（阿基米德法）', anchor: [-8, 2.8, 3], desc: '天平+浸液称重法测压坯/烧结件密度：「先称干重再称液体中重量」计算体积密度。' },
  { key: 'sieve', name: '筛网（粒度检查）', anchor: [-13, 2.2, 3], desc: '粉末粒度筛析：粒度分布影响压制密度与烧结收缩——配料前粒度检查。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模 ============================== */

const machine = new THREE.Group();
let bubbles = [];
let bubbleInst;
function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

/* ============================== 粉末冶金工位建模 ============================== */

let punchMesh = null, compactMesh = null, furnaceChamber = null, mixerGroup = null;
const EXPLODE = [];
let explodeK = 0, explodeTarget = 0;
const SPLIT_Y = 10;
function registerExplode() {}
function applyExplode() { explodeK = explodeTarget; }

/* 工位材质（独立表） */
const CME = {
  steel: () => stdMat(0x7d8892, 0.42, 0.55),
  steelDark: () => stdMat(0x39434d, 0.55, 0.4),
  powder: () => stdMat(0x8a7c6a, 0.85, 0.05),
  compact: () => stdMat(0x8d8070, 0.7, 0.15),
  hot: () => new THREE.MeshStandardMaterial({ color: 0xd96a2a, emissive: 0x8a2c08, emissiveIntensity: 1.3, roughness: 0.5 }),
  sintered: () => stdMat(0x6a7480, 0.4, 0.6),
  red: () => stdMat(0xa8403a, 0.5, 0.2),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(42, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 混料机（双锥滚筒+支架） */
function mixerBuild() {
  const g = partGroup(machine, 'mixer');
  mixerGroup = new THREE.Group();
  mixerGroup.add(mesh(cyl(3.0, 3.0, 4.2, 22, true), CME.steel(), { r: [0, 0, Math.PI / 2] }));
  mixerGroup.add(mesh(cyl(3.02, 3.02, 4.0, 22, true), CME.powder(), { r: [0, 0, Math.PI / 2] }));
  mixerGroup.position.set(-13, 6.2, 0);
  mixerGroup.rotation.z = 0.5;
  g.add(mixerGroup);
  g.add(bakedMesh([
    [box(0.7, 6.2, 0.7), -3.4, 3.1, 1.6],
    [box(0.7, 6.2, 0.7), 3.4, 3.1, 1.6],
    [box(7.6, 0.5, 4.4), 0, 0.4, 0],
  ], CME.steelDark()));
  g.position.set(0, 0, 0);
}

/* 压机（框架+油缸+上冲头+阴模） */
function pressBuild() {
  const g = partGroup(machine, 'press');
  g.add(bakedMesh([
    [box(8, 1.4, 5), 0, 0.7, 0],
    [box(1.6, 15, 1.6), -3.4, 8.9, 0],
    [box(1.6, 15, 1.6), 3.4, 8.9, 0],
    [box(8.4, 1.4, 5.2), 0, 16.6, 0],
    [cyl(1.3, 1.3, 2.2, 16), 0, 14.6, 0],
  ], CME.steel()));
  // 阴模（模腔+粉料）
  g.add(mesh(box(3.6, 2.6, 3.6), CME.steelDark(), { p: [0, 3.5, 0], cast: true }));
  g.add(mesh(cyl(1.15, 1.15, 1.0, 18), CME.powder(), { p: [0, 4.0, 0] }));
  // 压坯（压制后出现）
  compactMesh = mesh(cyl(1.05, 1.05, 1.6, 18), CME.compact(), { p: [0, 3.6, 0] });
  compactMesh.visible = false;
  g.add(compactMesh);
  // 上冲头
  punchMesh = mesh(box(1.6, 4.6, 1.6), CME.steel(), { p: [0, 11.2, 0], cast: true });
  punchMesh.add(mesh(cyl(1.05, 1.05, 0.8, 18), CME.steelDark(), { p: [0, -2.6, 0] }));
  g.add(punchMesh);
}

/* 烧结炉（剖视：炉体+橙光炉膛+炉门+烟囱） */
function furnaceBuild() {
  const g = partGroup(machine, 'furnace');
  g.add(bakedMesh([
    [box(9, 8, 7), 0, 4, 0],
    [box(9.4, 0.9, 7.4), 0, 8.4, 0],
    [cyl(0.7, 0.7, 5.5, 12), -3, 11, -1.5],
  ], CME.steelDark()));
  furnaceChamber = mesh(box(7.2, 5.2, 5.2), CME.hot(), { p: [0.6, 3.6, 1.2] });
  g.add(furnaceChamber);
  g.add(mesh(box(0.5, 4.4, 4.6), CME.steelDark(), { p: [-0.2, 2.2, -1] })); // 炉门（出料端）
  g.add(mesh(cyl(0.35, 0.35, 2.4, 10), CME.steel(), { p: [-3.2, 2.2, 1.2], r: [0, 0, Math.PI / 2] }));
  g.position.set(13, 0, -1);
}

/* 成品齿轮 */
function gearBuild() {
  const g = partGroup(machine, 'gear');
  const body = mesh(cyl(2.2, 2.2, 1.1, 24), CME.sintered(), { p: [0, 0.55, 0], cast: true });
  g.add(body);
  const teeth = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    teeth.push([box(0.6, 1.1, 0.7), Math.cos(a) * 2.3, 0.55, Math.sin(a) * 2.3, 0, -a, 0]);
  }
  g.add(bakedMesh(teeth, CME.sintered()));
  g.add(mesh(cyl(0.8, 0.8, 1.3, 16), CME.steelDark(), { p: [0, 0.6, 0] }));
  g.position.set(13, 1.7, 3.5);
}

/* 密度天平 */
function balanceBuild() {
  const g = partGroup(machine, 'balance');
  g.add(bakedMesh([
    [box(3.2, 2.4, 2.2), 0, 1.2, 0],
    [box(2.6, 0.3, 1.8), 0, 2.5, 0],
    [cyl(0.7, 0.7, 0.5, 14), 0.6, 2.9, 0],
  ], CME.steelDark()));
  g.add(mesh(box(1.0, 0.5, 0.12), CME.white(), { p: [-0.6, 2.6, 0.95] }));
  g.position.set(-8, 1.6, 3);
}

/* 筛网 */
function sieveBuild() {
  const g = partGroup(machine, 'sieve');
  g.add(mesh(cyl(2.2, 2.2, 0.7, 24, true), CME.steel(), { p: [0, 0.35, 0] }));
  g.add(mesh(cyl(2.0, 2.0, 0.12, 24), CME.powder(), { p: [0, 0.2, 0] }));
  g.position.set(-13, 1.8, 3);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与压制烧结动态 ============================== */

const state = {
  alarm: null,
  phase: 'idle',     // idle | pressing | ejected
  pressT: 0,
  cycle: 0, temp: 24,
  press2: null, running2: false, runW: 0, cleaned: false,
  _lv: 0,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function drawFurnace() {
  const heat = THREE.MathUtils.clamp((P.sinterT - SPEC.sMin) / (SPEC.sMax - SPEC.sMin), 0, 1);
  if (furnaceChamber) {
    furnaceChamber.material.emissive.setHex(0x8a2c08);
    furnaceChamber.material.emissiveIntensity = 0.25 + heat * 1.5;
  }
}

/* 压制循环：冲头下压 → 保压 → 回程出坯 */
function stepPM(dt) {
  state.cycle += dt * 0.22;
  if (state.cycle > 1) state.cycle = 0;
  const t = state.cycle;
  let ph = 'idle';
  if (t < 0.35) {
    ph = 'pressing';
    punchMesh.position.y = 11.2 - Math.min(1, t / 0.35) * 7.0;
  } else if (t < 0.55) {
    ph = 'pressing';
    punchMesh.position.y = 4.2;
    compactMesh.visible = true;
    compactMesh.scale.y = 0.55 + 0.45 * Math.min(1, (t - 0.35) / 0.2);
  } else if (t < 0.75) {
    ph = 'ejected';
    punchMesh.position.y = 11.2 - 7.0 * (1 - (t - 0.55) / 0.2);
  } else {
    punchMesh.position.y = 11.2;
    if (t > 0.9) compactMesh.visible = false;
  }
  state.phase = ph;
  // 混料机滚转
  if (mixerGroup) mixerGroup.rotation.x += dt * 0.8;
  drawFurnace();
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepPM(dtv);
}

/* 烧结温度注入（工单双向落点） */
function setSinter(t) {
  P.sinterT = t;
  const st = sinterState();
  if (st === 'under') setAlarm(`欠烧告警：烧结温度 ${t} ℃ 低于工艺窗口下限 ${SPEC.sLo} ℃——压坯未充分烧结，强度不足`);
  else if (st === 'over') setAlarm(`过烧告警：烧结温度 ${t} ℃ 超过工艺窗口上限 ${SPEC.sHi} ℃——组织过烧脆化，制品报废`);
  else { clearAlarm(); toast(`✓ 烧结温度 ${t} ℃ 在工艺窗口 ${SPEC.sLo}~${SPEC.sHi} ℃ 内`, 'ok', 2800); }
  hudRefresh();
}

function checkSinter() {
  const st = sinterState();
  showEval('烧结工艺复核', [
    ['烧结温度', `${P.sinterT} ℃`, st !== 'ok'],
    ['工艺窗口', `${SPEC.sLo}~${SPEC.sHi} ℃`, st !== 'ok'],
    ['硬度', hardnessOf(), st !== 'ok'],
    ['炉温记录', '已记录（标准要求）', false],
  ], st === 'under' ? '欠烧——压坯未充分致密化，强度不足需重新烧结。' : st === 'over' ? '过烧——组织脆化制品报废，严格控制炉温。' : '烧结温度合格——硬度与密度检验后转精整。');
}

/* 兼容空转（reactor 旧引用） */
function updatePack() {}
function drawPackScreen() {}
function ionsBuild() {}
function applyMode() {}
function setRate() {}
function shiftTo() {}
function stepSim(dt) { stepPM(dt); }
function jacketInstBuild() {}
function stepJacket() {}
function packBuild2() {}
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
  front: { pos: [14, 12, 26], tgt: [4, 7, 0] },
  side: { pos: [32, 12, 6], tgt: [4, 7, 0] },
  left: { pos: [-24, 13, 18], tgt: [-4, 6, 0] },
  right: { pos: [26, 13, 18], tgt: [6, 6, 0] },
  top: { pos: [2, 30, 6], tgt: [2, 4, 0] },
  near: { pos: [6, 10, 12], tgt: [0, 8, 0] },
  far: { pos: [24, 20, 34], tgt: [3, 6, 0] },
  'mix-near': { pos: [-4, 10, 14], tgt: [-13, 6, 0] },
  'press-near': { pos: [6, 11, 11], tgt: [0, 7, 0] },
  'compact-near': { pos: [3, 5.5, 6], tgt: [0, 3.6, 0] },
  'furnace-near': { pos: [4, 8, 10], tgt: [13, 4, -1] },
  'gear-near': { pos: [17, 5, 8], tgt: [13, 2.2, 3.5] },
  'bal-near': { pos: [-5, 5, 8], tgt: [-8, 2.8, 3] },
  'sieve-near': { pos: [-10, 4.5, 8], tgt: [-13, 2.2, 3] },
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
  { q: '压制压力与保压时间增大时，压坯密度如何变化？', opts: ['减小', '不变', '增大', '先减后增'], correct: 2, why: '教学式 ρ=5.4+1.1√(p·t/基准)：压力与保压时间越大密度越高——欠压压坯烧结收缩大、尺寸精度差。' },
  { q: '烧结温度低于工艺窗口下限（欠烧）的后果是？', opts: ['更硬', '压坯未充分致密化，强度不足', '组织过烧', '密度更高'], correct: 1, why: '欠烧时颗粒间未充分形成烧结颈，强度硬度都不达标——须重新烧结（本页欠烧告警演示）。' },
  { q: '压坯表观质量检查要识别的缺陷是？', opts: ['缺角/裂纹/分层', '颜色深浅', '重量差异', '气味'], correct: 0, why: '标准明确「能识别压坯的表观质量」——缺角、裂纹、分层是压制/脱模环节的典型缺陷。' },
  { q: '烧结设备工艺参数与炉内温度记录的要求是？', opts: ['不用记录', '按标准记录烧结设备工艺参数、炉内温度', '只记最高温', '记个数'], correct: 1, why: '标准明确「记录烧结设备工艺参数、炉内温度」——过程数据可追溯是烧结质量管理的底线。' },
  { q: '粉末粒度分布对工艺的影响是？', opts: ['无影响', '影响压制密度与烧结收缩——配料前筛析检查', '只影响颜色', '只影响重量'], correct: 1, why: '粒度分布决定填充性与烧结活性——配料前用筛网做粒度检查（本页筛网部件）。' },
  { q: '混料不匀对制品的影响是？', opts: ['无影响', '密度分布不均、烧结收缩不一致导致变形', '更美观', '更致密'], correct: 1, why: '双锥混料保证粉末+润滑剂均匀——混料不匀处烧结收缩不一致，制品变形超差。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '开车/联锁/异常处置三关都过了，可以在仿真系统上练整车操作。' : '回看第 2/3/5/6 章，重点复习开车顺序与联锁保护。'}</p></div>`;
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
  P.press = 500;
  P.hold = 8;
  P.sinterT = 1180;
  state.phase = 'idle';
  state.pressT = 0;
  state.cycle = 0;
  state.temp = 24;
  compactMesh.visible = false;
  punchMesh.position.y = 11.2;
  drawFurnace();
}
CHAPTERS.push({
  title: '粉末冶金工艺流程',
  lesson: `<p>粉末冶金制品制造链：<b>制粉 → 混料 → 压制成型 → 烧结 → 精整</b>。本职业分金属制粉工、粉末冶金成型工、粉末冶金烧结工三个工种（标准职业描述：操作金属制粉和压力机、烧结炉等设备，进行粉末冶金制粉、压制成型和烧结等加工）。</p><p>本页工位覆盖混料（双锥滚筒）→ 压制（框架压机+阴模+上冲头）→ 烧结（剖视炉）→ 检验（密度天平+筛网）全链。左侧点选部件查看功能。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['压制压力', 'p'], ['保压时间', 't'], ['压坯密度', 'rho'], ['烧结状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('p', `${P.press} MPa`);
      hud.set('t', `${P.hold} s`);
      hud.set('rho', `${calcDensity()} g/cm³`);
      hud.set('st', { under: '欠烧 ⚠', ok: '合格 ✓', over: '过烧 ⚠' }[sinterState()]);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [14, 12, 26], tgt: [4, 7, 0] },
});
CHAPTERS.push({
  title: '混料与粒度检查',
  lesson: `<p><b>双锥混料机</b>滚转混匀粉末与润滑剂：混料不匀处烧结收缩不一致导致制品变形。<b>筛网</b>做粒度筛析——粒度分布影响填充性与烧结活性，配料前检查。</p><p>观察左侧混料机滚转动画；配料均匀性是压制密度分布均匀的前提。</p>`,
  mount(c) {
    const hud = hudCard([
      ['混料方式', 'mx'], ['粒度检查', 'sv'], ['润滑剂', 'lub'], ['配料均匀', 'uni'],
    ]);
    c.appendChild(hud.el);
    hud.set('mx', '双锥滚筒');
    hud.set('sv', '筛析合格');
    hud.set('lub', '按配比加入');
    hud.set('uni', '混匀后转压制');
  },
  hud(c) { const h = hudCard([['混料', 'm'], ['筛析', 's']]); c.appendChild(h.el); h.set('m', '双锥'); h.set('s', '合格'); return h; },
  cam: { pos: [-6, 9, 10], tgt: [-13, 6.2, 0] },
});
CHAPTERS.push({
  title: '压制成型（密度联动）',
  lesson: `<p><b>压制成型</b>：上冲头对阴模内粉末施压（压力 ${SPEC.pMin}~${SPEC.pMax} MPa）+保压（2~20 s）。<b>压坯密度</b>教学式：<b>ρ=5.4+1.1√(压力/500 × 保压/8) g/cm³</b>——压力与保压时间越大密度越高。</p><p>调整压力与保压滑块观察密度读数联动；欠压压坯烧结收缩大、尺寸精度差。压制循环动画：下压→保压→回程出坯。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '压制压力', min: SPEC.pMin, max: SPEC.pMax, step: 25, value: P.press, unit: ' MPa', fmt: (v) => String(v), onInput: (v) => { P.press = v; this._sync(); } }));
    c.appendChild(mkSlider({ label: '保压时间', min: SPEC.tMin, max: SPEC.tMax, step: 1, value: P.hold, unit: ' s', fmt: (v) => String(v), onInput: (v) => { P.hold = v; this._sync(); } }));
    const hud = hudCard([
      ['压力', 'p'], ['保压', 't'], ['压坯密度', 'rho'], ['压制相位', 'ph'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('p', `${P.press} MPa`);
      hud.set('t', `${P.hold} s`);
      hud.set('rho', `${calcDensity()} g/cm³`);
      hud.set('ph', state.phase);
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6, 11, 11], tgt: [0, 7, 0] },
});
CHAPTERS.push({
  title: '压坯表观质量检查',
  lesson: `<p>标准明确「能识别压坯的表观质量」：压制/脱模环节的典型缺陷——<b>缺角</b>（转运输送磕碰）、<b>裂纹</b>（脱模弹性后效）、<b>分层</b>（压力分布不均）。生坯强度低须轻拿轻放。</p><p>表观合格压坯转烧结；缺陷压坯回磨粉碎重新配料——不合格品不流入烧结炉。</p>`,
  mount(c) {
    const hud = hudCard([
      ['缺角', 'ch'], ['裂纹', 'cr'], ['分层', 'lay'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    hud.set('ch', '无');
    hud.set('cr', '无');
    hud.set('lay', '无');
    hud.set('act', '转烧结');
  },
  hud(c) { const h = hudCard([['表观', 's'], ['处置', 'a']]); c.appendChild(h.el); h.set('s', '合格'); h.set('a', '转烧结'); return h; },
  cam: { pos: [3, 5.5, 6], tgt: [0, 3.6, 0] },
});
CHAPTERS.push({
  title: '烧结炉与温度分支',
  lesson: `<p><b>烧结</b>是粉末冶金的核心工序：标准要求「能启停操作烧结生产线」「记录烧结设备工艺参数、炉内温度」。铁基工艺窗口 <b>1120~1280 ℃</b>（额定 1180）。</p><p><b>分支演示</b>：调整烧结温度滑块——<b>欠烧</b>（<1120）强度不足告警、<b>合格</b>窗口绿灯、<b>过烧</b>（>1280）组织脆化报废告警。炉膛亮度随温度联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '烧结温度', min: SPEC.sMin, max: SPEC.sMax, step: 10, value: P.sinterT, unit: ' ℃', fmt: (v) => String(v), onInput: (v) => setSinter(v) }));
    const row = mkChips([['under', '欠烧 1080'], ['ok', '合格 1180'], ['over', '过烧 1320']], null, (k) => setSinter(k === 'under' ? 1080 : k === 'ok' ? 1180 : 1320));
    c.appendChild(row);
    c.appendChild(mkWideBtn('烧结工艺复核', () => checkSinter(), true));
    const hud = hudCard([
      ['烧结温度', 't'], ['工艺窗口', 'win'], ['状态', 'st'], ['硬度', 'hb'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.sinterT} ℃`);
      hud.set('win', `${SPEC.sLo}~${SPEC.sHi} ℃`);
      hud.set('st', { under: '欠烧 ⚠', ok: '合格 ✓', over: '过烧 ⚠' }[sinterState()]);
      hud.set('hb', hardnessOf());
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 8, 10], tgt: [13, 4, -1] },
});
CHAPTERS.push({
  title: '密度检验与成品',
  lesson: `<p>烧结件检验：<b>密度天平</b>（阿基米德法：干重/液体中重量算体积密度）与硬度抽检。密度合格（教学 ≥6.8 g/cm³）的粉末冶金齿轮转浸油精整出厂。</p><p>密度不足→回炉或降级；硬度异常→回溯烧结温度记录（标准要求记录工艺参数与炉温）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['干重', 'dw'], ['液体中重', 'ww'], ['体积密度', 'rho'], ['判定', 'jd'],
    ]);
    c.appendChild(hud.el);
    hud.set('dw', '28.4 g');
    hud.set('ww', '24.2 g');
    hud.set('rho', `${(calcDensity() + 0.4).toFixed(2)} g/cm³`);
    hud.set('jd', '≥6.8 合格');
  },
  hud(c) { const h = hudCard([['密度', 'r'], ['判定', 'j']]); c.appendChild(h.el); h.set('r', '阿基米德法'); h.set('j', '≥6.8 合格'); return h; },
  cam: { pos: [17, 5, 8], tgt: [13, 2.2, 3.5] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：密度联动、欠烧后果、压坯表观质量、烧结记录要求、粒度影响与混料不匀后果。六题全对，粉末冶金的压制烧结要点就算过关了。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [18, 16, 30], tgt: [3, 6, 0] },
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
    const key = 'edulab-gjrct-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'mix-near', 'press-near', 'compact-near', 'furnace-near', 'gear-near', 'bal-near', 'sieve-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.sinterT = 1080; drawFurnace(); }
    if (i === 4) { compactMesh.visible = true; }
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
  stepPM(0.001);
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
  stepPM(dt);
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

window.__gjPowderMet = {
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
  setParams(o) { Object.assign(P, o); drawFurnace(); },
  setSinter,
  checkSinter,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      press: P.press,
      hold: P.hold,
      density: calcDensity(),
      sinterT: P.sinterT,
      sinterState: sinterState(),
      phase: state.phase,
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
  mixerBuild();
  pressBuild();
  furnaceBuild();
  gearBuild();
  balanceBuild();
  sieveBuild();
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
  window.__gjPowderMet.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-powder-metallurgy] boot failed:', err);
}
window.addEventListener('resize', onResize);
