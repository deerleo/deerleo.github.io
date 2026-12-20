/* EduLab · 工匠学院 lab-gj-indoor-env.js — 室内环境治理三维互动实训（室内环境治理员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为治理实训室重建）。
   培训依据：〈室内环境治理员〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（甲醛释放源/治理剂喷洒/通风稀释/CADC 浓度/居住限值/复检交付）为行业通用词；
     **本页浓度与治理率读数为教学口径演示值，非任何实测数据**。
   教学核心：治理实训室（甲醛检测仪立式屏/雾化机+喷洒粒子/通风窗开合/绿植/板式柜与布艺沙发释放源/浓度读数屏/治理剂桶）+
     CADC 浓度教学式：C = 0.12×exp(−0.25×通风时长) + 0.06×(1−治理率)（单位 mg/m³），治理率 = min(1, 喷洒剂量/60) +
     居住验收分支双向（浓度 >0.08 → 超标居住告警·检测仪红灯；通风+治理达标 ≤0.08 → 清警·复检通过）。
   教学参数：喷洒剂量 0~80（标称 40，剂量 60 即满治理率）、通风时长 0~12 h（标称 6）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|cabinet-near|sofa-near|window-near|fogger-near|detector-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  doseMin: 0, doseMax: 80, doseNom: 40,   // 治理剂喷洒剂量（标称 40，60 即满治理率）
  ventMin: 0, ventMax: 12, ventNom: 6,    // 通风时长 h（标称 6）
  limit: 0.08,                            // 居住限值 mg/m³（教学口径）
};

const P = { dose: SPEC.doseNom, vent: SPEC.ventNom, occupied: false };

// 治理率（教学式）：min(1, 喷洒剂量/60)
const calcRate = () => Math.min(1, P.dose / 60);
// CADC 浓度（教学式）：0.12×exp(−0.25×通风时长) + 0.06×(1−治理率)，单位 mg/m³
const calcConc = () => +(0.12 * Math.exp(-0.25 * P.vent) + 0.06 * (1 - calcRate())).toFixed(3);
// 超标判定：> 0.08 mg/m³ → 超标居住告警
const isOver = () => calcConc() > SPEC.limit;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 室内环境治理实训室。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 30, 90);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(8, 7, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 60;
  controls.target.set(0, 4, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(11, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 18; keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-10, 8, -9);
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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(20, 9), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(12, 10, 15); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  floor: () => stdMat(0x9aa2ac, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x6b7078, 0.9, 0.05),
  wood: () => stdMat(0x8a6a4a, 0.6, 0.1),
  woodD: () => stdMat(0x5f4632, 0.65, 0.08),
  fabric: () => stdMat(0x7a8a96, 0.95, 0),
  leaf: () => stdMat(0x3f7d4a, 0.8, 0),
  pot: () => stdMat(0xb26848, 0.7, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  shell: () => stdMat(0xdfe3e8, 0.5, 0.15),
  frame: () => stdMat(0x8d949c, 0.5, 0.4),
  glass: () => new THREE.MeshStandardMaterial({ color: 0x9fc8d8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.32 }),
  drum: () => stdMat(0x3f6ea8, 0.45, 0.35),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 }),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, roughness: 0.4, emissive: 0x0a3018, emissiveIntensity: 0.5 }),
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  btnBlue: () => new THREE.MeshStandardMaterial({ color: 0x2f6a8f, roughness: 0.35, emissive: 0x0a1a2c, emissiveIntensity: 0.5 }),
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
const partByKey = {};
const PARTS = [
  { key: 'detector', name: '甲醛检测仪（立式）', anchor: [-1.2, 2.3, 2.8], desc: '立式检测仪实时采集 CADC 浓度并亮灯判级：绿=达标、红=超标居住告警——「检测→判级→处置→复检」闭环的起点。' },
  { key: 'fogger', name: '雾化治理机', anchor: [-3, 1.2, -2], desc: '把治理剂雾化后喷向释放源与空间——喷洒剂量滑块联动治理率（教学式：治理率 = min(1, 剂量/60)），雾滴粒子为示意。' },
  { key: 'window', name: '通风窗（双扇可开合）', anchor: [2.5, 3.6, -7], desc: '自然通风的主要通道——通风时长滑块联动窗扇开合与浓度指数衰减（教学式含 exp(−0.25×时长) 项）。' },
  { key: 'plant', name: '绿植（辅助吸附示意）', anchor: [-5, 1.3, 4], desc: '绿植对少量残留异味有辅助改善作用，但无法替代通风与治理剂——教学中须避免「摆绿植=治理」的误区。' },
  { key: 'cabinet', name: '板式柜（甲醛释放源）', anchor: [-8.5, 1.1, -5], desc: '人造板材（密度板/胶合板）家具是室内甲醛的主要长期释放源——治理前先「识源」，喷洒与通风才有针对性。' },
  { key: 'sofa', name: '布艺沙发（释放源）', anchor: [7.5, 1, -5.2], desc: '织物与胶黏剂缓释异味，属布艺类释放源——治理剂喷洒重点覆盖面/布接触面（本页示意）。' },
  { key: 'screen', name: '浓度读数屏', anchor: [-4, 4.3, -6.8], desc: 'CADC 浓度/治理率/剂量/通风时长实时读数——0.08 mg/m³ 居住限值线是达标判据（教学口径演示值）。' },
  { key: 'barrel', name: '治理剂桶', anchor: [5.5, 0.6, 3], desc: '治理剂消耗量按面积与释放源等级核算——剂量滑块联动治理率与雾化机出雾强度（教学演示）。' },
];

function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}
/* ============================== 场景建模 ============================== */

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

let machine = new THREE.Group();
machine.name = 'indoor-env-room';

let lampRedMesh = null;    // 检测仪告警红灯（闪烁）
let screenMesh = null;     // 浓度读数屏
let sashR = null;          // 通风窗右扇（开合动画）
let animT = 0;

function floorBuild() {
  machine.add(mesh(box(26, 0.24, 18), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(7, 0.02, 5), CM.zoneA(), { p: [-3, 0.02, -2] }));
  machine.add(mesh(box(9, 0.02, 5), CM.zoneB(), { p: [-0.5, 0.013, -5] }));
  machine.add(mesh(box(6, 0.02, 5), CM.zoneC(), { p: [-2, 0.006, 3] }));
  machine.add(mesh(box(26, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
}

function cabinetBuild() {
  const g = partGroup(machine, 'cabinet');
  const body = mesh(box(2.4, 2.2, 0.9), CM.wood(), { p: [-8.5, 1.1, -5], cast: true, name: 'part-cabinet' });
  g.add(body);
  g.add(mesh(box(2.5, 0.1, 1.0), CM.woodD(), { p: [-8.5, 2.26, -5] })); // 顶板
  g.add(mesh(box(2.5, 0.12, 1.0), CM.woodD(), { p: [-8.5, 0.06, -5] })); // 底座
  for (let i = 0; i < 3; i++) {
    g.add(mesh(box(0.04, 1.9, 0.94), CM.woodD(), { p: [-9.4 + i * 0.9, 1.15, -5] })); // 板缝
  }
  for (let i = 0; i < 4; i++) {
    g.add(mesh(cyl(0.03, 0.03, 0.18, 8), CM.steelD(), { p: [-9.2 + i * 0.85, 1.5, -4.52] })); // 拉手
  }
}

function sofaBuild() {
  const g = partGroup(machine, 'sofa');
  g.add(mesh(box(3, 0.5, 1.2), CM.fabric(), { p: [7.5, 0.62, -5], cast: true, name: 'part-sofa' }));
  g.add(mesh(box(2.9, 0.2, 1.1), CM.woodD(), { p: [7.5, 0.3, -5] }));
  g.add(mesh(box(3, 0.8, 0.3), CM.fabric(), { p: [7.5, 1.24, -5.55], cast: true }));
  g.add(mesh(box(0.3, 0.7, 1.2), CM.fabric(), { p: [6.15, 0.97, -5], cast: true }));
  g.add(mesh(box(0.3, 0.7, 1.2), CM.fabric(), { p: [8.85, 0.97, -5], cast: true }));
  for (const [x, z] of [[6.3, -4.5], [8.7, -4.5], [6.3, -5.5], [8.7, -5.5]]) {
    g.add(mesh(cyl(0.05, 0.04, 0.2, 8), CM.woodD(), { p: [x, 0.1, z] })); // 脚
  }
}

function windowBuild() {
  const g = partGroup(machine, 'window');
  g.add(mesh(box(2.7, 1.9, 0.14), CM.frame(), { p: [2.5, 3.6, -6.62], cast: true, name: 'part-window' }));
  g.add(mesh(box(2.9, 0.14, 0.36), CM.frame(), { p: [2.5, 2.58, -6.62] })); // 窗台
  g.add(mesh(box(2.44, 1.7, 0.1), CM.glass(), { p: [2.5, 3.6, -6.53] }));  // 固定亮子玻璃（整片）
  g.add(mesh(box(2.44, 0.06, 0.1), CM.frame(), { p: [2.5, 3.6, -6.5] }));  // 中梃
  g.add(mesh(box(0.08, 1.7, 0.1), CM.frame(), { p: [1.3, 3.6, -6.5] }));   // 左边梃
  sashR = new THREE.Group();
  sashR.position.set(3.66, 3.6, -6.48);
  sashR.add(mesh(box(0.1, 1.66, 0.1), CM.frame(), { p: [-0.05, 0, 0] }));
  sashR.add(mesh(box(1.1, 1.5, 0.06), CM.glass(), { p: [-0.6, 0, 0.02] }));
  g.add(sashR);
}

function plantBuild() {
  const g = partGroup(machine, 'plant');
  g.add(mesh(cyl(0.35, 0.26, 0.5, 14), CM.pot(), { p: [-5, 0.25, 4], cast: true, name: 'part-plant' }));
  g.add(mesh(cyl(0.05, 0.08, 0.7, 8), CM.woodD(), { p: [-5, 0.85, 4] }));
  const c1 = mesh(new THREE.SphereGeometry(0.44, 14, 10), CM.leaf(), { p: [-5, 1.5, 4], s: [1, 0.9, 1], cast: true });
  const c2 = mesh(new THREE.SphereGeometry(0.32, 12, 8), CM.leaf(), { p: [-4.62, 1.28, 4.18], s: [1, 0.85, 1], cast: true });
  const c3 = mesh(new THREE.SphereGeometry(0.3, 12, 8), CM.leaf(), { p: [-5.35, 1.32, 3.85], s: [1, 0.85, 1], cast: true });
  g.add(c1, c2, c3);
}

function detectorBuild() {
  const g = partGroup(machine, 'detector');
  g.add(mesh(box(0.52, 0.12, 0.52), CM.steelD(), { p: [-1.2, 0.06, 2.8], cast: true, name: 'part-detector' }));
  g.add(mesh(cyl(0.06, 0.08, 1.9, 10), CM.pole(), { p: [-1.2, 1.1, 2.8], name: 'part-detector' }));
  g.add(mesh(box(0.5, 0.72, 0.26), CM.shell(), { p: [-1.2, 2.28, 2.8], cast: true, name: 'part-detector' }));
  g.add(mesh(box(0.36, 0.3, 0.03), CM.screenFace(), { p: [-1.2, 2.3, 2.94] }));
  g.add(mesh(cyl(0.03, 0.03, 0.16, 8), CM.steelD(), { p: [-1.2, 2.78, 2.8] })); // 采样头
  lampRedMesh = mesh(cyl(0.09, 0.1, 0.14, 12), CM.lampR(), { p: [-1.2, 2.95, 2.8], name: 'part-detector' });
  g.add(lampRedMesh);
}

function screenBuild() {
  const g = partGroup(machine, 'screen');
  g.add(mesh(box(3.3, 2.1, 0.16), CM.pole(), { p: [-4, 4.3, -6.8], cast: true, name: 'part-screen' }));
  screenMesh = mesh(box(3.0, 1.8, 0.06), CM.screenFace(), { p: [-4, 4.3, -6.7] });
  g.add(screenMesh);
  g.add(mesh(box(0.14, 2.2, 0.14), CM.steelD(), { p: [-4, 1.1, -6.8] })); // 支柱
}

function foggerBuild() {
  const g = partGroup(machine, 'fogger');
  g.add(mesh(box(1.0, 0.9, 0.8), CM.shell(), { p: [-3, 0.55, -2], cast: true, name: 'part-fogger' }));
  g.add(mesh(cyl(0.3, 0.34, 0.5, 14), CM.drum(), { p: [-3, 1.22, -2], cast: true, name: 'part-fogger' }));
  g.add(mesh(cyl(0.08, 0.11, 0.32, 10), CM.steel(), { p: [-3, 1.62, -2], name: 'part-fogger' }));
  g.add(mesh(box(0.5, 0.16, 0.2), CM.pole(), { p: [-3, 0.98, -1.62] })); // 把手
  for (const [x, z] of [[-3.35, -2.28], [-2.65, -2.28], [-3.35, -1.72], [-2.65, -1.72]]) {
    g.add(mesh(cyl(0.09, 0.09, 0.08, 10), CM.steelD(), { p: [x, 0.08, z] })); // 脚轮
  }
}

function barrelBuild() {
  const g = partGroup(machine, 'barrel');
  g.add(mesh(cyl(0.42, 0.42, 0.9, 16), CM.drum(), { p: [5.5, 0.45, 3], cast: true, name: 'part-barrel' }));
  g.add(mesh(cyl(0.43, 0.43, 0.22, 16), CM.lampG(), { p: [5.5, 0.52, 3], name: 'part-barrel' }));
  g.add(mesh(cyl(0.14, 0.14, 0.1, 12), CM.steelD(), { p: [5.5, 0.95, 3] })); // 桶口
}

/* 喷洒雾滴粒子（教学示意，伪随机确定性布点，挂 scene 不进点选） */
let spray = null;
const sprayVel = [];
function sprayInit() {
  const N = 96;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = -3 + Math.sin(i * 1.7) * 0.32;
    pos[i * 3 + 1] = 1.85 + ((i * 0.97) % 2.4);
    pos[i * 3 + 2] = -2 + Math.cos(i * 2.3) * 0.32;
    sprayVel.push(0.45 + (i % 5) * 0.14);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  spray = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9fd8e8, transparent: true, opacity: 0.45, size: 0.09, sizeAttenuation: true, depthWrite: false }));
  scene.add(spray);
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

let sashAngle = 0.12;   // 通风窗右扇当前开角（弧度）

function applyParams() {
  if (screenMesh) drawScreen();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8e8'; ctx.font = 'bold 46px sans-serif';
  ctx.fillText(`CADC ${calcConc().toFixed(3)} mg/m³`, 40, 84);
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`治理率 ${(calcRate() * 100).toFixed(0)} %`, 40, 152);
  ctx.fillText(`剂量 ${P.dose.toFixed(0)} · 通风 ${P.vent.toFixed(1)} h`, 40, 214);
  ctx.fillStyle = '#e0b34a'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`居住限值 0.08 mg/m³（教学）`, 40, 282);
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f';
  ctx.fillText(state.alarm ? '超标居住告警：暂缓入住' : (P.occupied ? '复检达标 ✓ 可交付' : '监测中'), 40, 350);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  animT += dt;
  // 通风窗右扇开合：通风>0 → 开到 0.95 rad，否则回落
  const target = P.vent > 0 ? 0.95 : 0.12;
  sashAngle += (target - sashAngle) * Math.min(1, dt * 2.4);
  if (sashR) sashR.rotation.y = -sashAngle;
  // 雾化喷洒粒子上升
  if (spray) {
    spray.material.opacity = P.dose > 0 ? 0.45 : 0.12;
    const arr = spray.geometry.attributes.position.array;
    for (let i = 0; i < arr.length / 3; i++) {
      arr[i * 3 + 1] += sprayVel[i] * dt * (P.dose > 0 ? 1 : 0.25);
      arr[i * 3] += Math.sin(arr[i * 3 + 1] * 2 + i) * dt * 0.22;
      if (arr[i * 3 + 1] > 4.4) {
        arr[i * 3] = -3 + Math.sin(i * 1.7) * 0.32;
        arr[i * 3 + 1] = 1.85;
        arr[i * 3 + 2] = -2 + Math.cos(i * 2.3) * 0.32;
      }
    }
    spray.geometry.attributes.position.needsUpdate = true;
  }
  // 检测仪告警红灯闪烁
  if (lampRedMesh) {
    lampRedMesh.material.emissiveIntensity = state.alarm ? 1.4 + Math.sin(animT * 7) * 1.1 : 0.3;
  }
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 居住验收分支（双向）：浓度 >0.08 → 超标居住告警；通风+治理达标 ≤0.08 → 清警复检通过 */
function occupancyCheck() {
  P.occupied = true;
  if (isOver()) {
    setAlarm(`浓度超标居住告警：CADC ${calcConc().toFixed(3)} mg/m³ 超过居住限值 0.08——人员暂缓入住，继续通风或补喷治理剂后复检`);
  } else {
    clearAlarm();
    toast(`✓ 复检达标：CADC ${calcConc().toFixed(3)} mg/m³ ≤ 0.08 居住限值，可出具治理交付单`, 'ok', 3600);
  }
  applyParams();
}

function leaveRoom() {
  P.occupied = false;
  toast('已退出验收工况（读数保留，可继续调参）', '', 2600);
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('治理交付复核（教学口径）', [
    ['CADC 浓度', `${calcConc().toFixed(3)} mg/m³`, isOver()],
    ['居住限值', '0.08 mg/m³', false],
    ['治理率', `${(calcRate() * 100).toFixed(0)} %`, false],
    ['喷洒剂量', `${P.dose.toFixed(0)}（剂量 60 满治理）`, false],
    ['通风时长', `${P.vent.toFixed(1)} h`, false],
    ['告警状态', state.alarm ? '超标居住告警 ⚠' : '达标 ✓', bad],
  ], bad ? '存在超标告警——继续通风（浓度随时长指数衰减）或补喷治理剂提高治理率，复检达标后再交付。' : '读数在居住限值以下——按「复检单 + 浓度曲线 + 治理剂用量记录」三项交付归档。');
}

function el(tag, cls, html) {
  const o = document.createElement(tag);
  if (cls) o.className = cls;
  if (html != null) o.innerHTML = html;
  return o;
}
function mkHint(text, warn) {
  return el('div', 'gj-hint' + (warn ? ' warn' : ''), `<i>提示</i><span>${text}</span>`);
}
function mkSlider({ label, min, max, step, value, unit = '', fmt, onInput }) {
  const wrap = el('div', 'ctl');
  const lab = el('label', '', label);
  const inp = document.createElement('input');
  inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
  const show = (v) => (fmt ? fmt(v) : v) + unit;
  const val = el('span', 'ctl-val', show(value));
  const apply = () => {
    const v = parseFloat(inp.value);
    val.textContent = show(v);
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



let screenCanvas = null;
function drawScreenInit() {
  if (!screenMesh) return;
  screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512; screenCanvas.height = 384;
  const tex = new THREE.CanvasTexture(screenCanvas);
  screenMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  screenMesh.material.map.image = screenCanvas;
  drawScreen();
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
  front: { pos: [0, 4.5, 17], tgt: [0, 2.2, 0] },
  side: { pos: [19, 5, 6], tgt: [0, 2, 0] },
  left: { pos: [-17, 6, 10], tgt: [-6, 1.8, -2] },
  right: { pos: [17, 6, 10], tgt: [6, 1.8, -2] },
  top: { pos: [0, 18, 4], tgt: [0, 0.5, 0] },
  near: { pos: [1.5, 2.8, 7], tgt: [-2.5, 1.3, -1] },
  far: { pos: [20, 11, 24], tgt: [0, 1.5, 0] },
  'cabinet-near': { pos: [-4.5, 2, 0.5], tgt: [-8.5, 1.2, -5] },
  'sofa-near': { pos: [4.5, 2.2, 0.5], tgt: [7.5, 1, -5] },
  'window-near': { pos: [2.5, 3.4, -0.8], tgt: [2.5, 3.5, -7] },
  'fogger-near': { pos: [0.2, 2, 1.4], tgt: [-3, 1.3, -2] },
  'detector-near': { pos: [1.2, 2.6, 6], tgt: [-1.2, 2.2, 2.8] },
};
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
  { q: '室内环境治理员接到「新房异味大」委托，第一步应做什么？', opts: ['直接大量喷治理剂', '先识别释放源（板式家具/布艺/胶黏剂）再定喷洒与通风方案', '建议业主立刻入住', '只摆放绿植'], correct: 1, why: '「先识源、后治理」是治理闭环的起点：板式柜（人造板材）与布艺沙发（织物胶黏剂）是最常见的两类长期释放源，本页第 2 章即源项认知。' },
  { q: '本页场景中两类主要甲醛释放源是？', opts: ['绿植与窗扇', '板式柜（人造板材）与布艺沙发（织物胶黏剂）', '检测仪与雾化机', '地板与天花板'], correct: 1, why: '人造板材的脲醛树脂胶与布艺胶黏剂缓释甲醛——治理剂喷洒应重点覆盖这两类源项，绿植只有辅助改善作用（本页部件说明已注明误区）。' },
  { q: '按本页教学式，喷洒剂量 60、通风 6 h 时 CADC 读数约是？', opts: ['0.027 mg/m³', '0.047 mg/m³', '0.060 mg/m³', '0.180 mg/m³'], correct: 0, why: '剂量 60 → 治理率 100%，浓度只剩通风项：0.12×exp(−0.25×6) = 0.12×0.223 ≈ 0.027 mg/m³（教学口径演示值）。' },
  { q: '通风窗在本页联动中体现的规律是？', opts: ['通风越久浓度越高', '浓度随通风时长按指数衰减（exp(−0.25×时长) 项）', '通风对浓度无影响', '只在夜间有效'], correct: 1, why: '教学式 C = 0.12×exp(−0.25×通风时长)+0.06×(1−治理率)：6 h 衰减到约 22%，12 h 衰减到约 5%——通风是最经济的衰减手段（第 4 章滑块可验证）。' },
  { q: '居住验收测得 CADC 0.12 mg/m³（限值 0.08），治理员首先应？', opts: ['让业主先住再观察', '出具超标居住告警：暂缓入住，继续通风/补喷治理剂后复检', '把检测仪关掉重测', '只在超标房间贴封条'], correct: 1, why: '本页双向分支的正向即此情形：超标 → 告警+暂缓入住；处置后复检 ≤0.08 才清警交付——闭环不能靠「先住再说」跳过。' },
  { q: '治理交付单至少应包含的要素是？', opts: ['只写「已治理」', '复检浓度值/治理剂用量/通风记录/复检时间与点位', '只放施工照片', '只写收费金额'], correct: 1, why: '交付可复核才有公信力：复检值对照限值、剂量与通风过程留痕、复检时间点位可追溯（本页第 6 章复核弹层即交付前自查）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '源项认知/剂量通风联动/超标分支/复检交付四关都过了，室内环境治理的要点就算过关。' : '回看第 2/3/5 章，重点复习剂量通风联动与超标处置分支。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}



/* ============================== 章节内容（7 章） ============================== */

CHAPTERS.push({
  title: '治理岗位认知与实训室总览',
  lesson: `<p>〈室内环境治理员〉（2025 年第七批新职业）：面向室内空气与释放源做<b>检测→治理→复检→交付</b>闭环。实训室布局：检测仪立式屏（前区）、雾化机与治理剂桶（中/右区）、板式柜与布艺沙发释放源（后区）、通风窗（后墙）、浓度读数屏（左墙）。</p><p><b>本页读数为教学口径演示值</b>：CADC 浓度 = 0.12×exp(−0.25×通风时长) + 0.06×(1−治理率)，治理率 = min(1, 喷洒剂量/60)，单位 mg/m³。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['剂量', 'ds'], ['通风', 'vt'], ['CADC', 'cc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ds', `${P.dose.toFixed(0)}`);
      hud.set('vt', `${P.vent.toFixed(1)} h`);
      hud.set('cc', `${calcConc().toFixed(3)} mg/m³`);
      hud.set('al', state.alarm ? '红灯 ⚠' : '绿灯 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 4.5, 17], tgt: [0, 2.2, 0] },
});
CHAPTERS.push({
  title: '甲醛释放源认知（板式+布艺）',
  lesson: `<p>两类典型释放源：<b>板式柜</b>——人造板材（密度板/胶合板）中的脲醛树脂胶缓释甲醛，释放周期可达 3~15 年；<b>布艺沙发</b>——织物整理剂与胶黏剂缓释异味。</p><p>治理前先「识源」：释放源等级决定治理剂用量与喷洒点位。本页后区即按源项布点（板式柜/沙发专有机位可特写观察）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['板式柜', 'a'], ['布艺沙发', 'b'], ['源项等级', 'g'], ['喷洒点位', 'pt'],
    ]);
    c.appendChild(hud.el);
    hud.set('a', '人造板材·长期');
    hud.set('b', '织物胶黏剂·中期');
    hud.set('g', '甲/乙两级（教学）');
    hud.set('pt', '柜内+接触面');
    this._hud = hud;
    this._sync = () => {};
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-0.5, 3.4, 4], tgt: [-0.5, 1.4, -5] },
});
CHAPTERS.push({
  title: '治理剂喷洒（剂量联动）',
  lesson: `<p><b>雾化机</b>把治理剂雾化后喷向释放源与空间；<b>喷洒剂量</b>决定治理率——教学式：<b>治理率 = min(1, 剂量/60)</b>，剂量 60 即满治理。</p><p>喷洒不是越多越好：过量会带来二次残留与成本浪费（教学式里治理率封顶 100%）。雾滴粒子上升路径覆盖柜体与沙发所在的后区。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '喷洒剂量', min: SPEC.doseMin, max: SPEC.doseMax, step: 5, value: P.dose, unit: '', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ dose: v }); this._sync(); } }));
    const hud = hudCard([
      ['剂量', 'ds'], ['治理率', 'rt'], ['出雾', 'fg'], ['覆盖区', 'cv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ds', `${P.dose.toFixed(0)}`);
      hud.set('rt', `${(calcRate() * 100).toFixed(0)} %`);
      hud.set('fg', P.dose > 0 ? '雾化中' : '待机');
      hud.set('cv', '柜体+沙发后区');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.5, 2.2, 1.8], tgt: [-3, 1.4, -2] },
});
CHAPTERS.push({
  title: '通风衰减（时长联动）',
  lesson: `<p><b>通风窗</b>是自然通风主通道：通风时长滑块联动窗扇开合与浓度<b>指数衰减</b>——教学式浓度项 0.12×exp(−0.25×时长)：6 h 衰到约 22%，12 h 衰到约 5%。</p><p>通风是最经济的衰减手段，但受户型与季节限制——「通风+治理剂」组合才是治理员的标配置（本页窗扇动画随滑块开合）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '通风时长', min: SPEC.ventMin, max: SPEC.ventMax, step: 1, value: P.vent, unit: ' h', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ vent: v }); this._sync(); } }));
    const hud = hudCard([
      ['时长', 'vt'], ['窗扇', 'ws'], ['衰减余量', 'dc'], ['CADC', 'cc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('vt', `${P.vent.toFixed(0)} h`);
      hud.set('ws', P.vent > 0 ? '开启' : '关闭');
      hud.set('dc', `${(Math.exp(-0.25 * P.vent) * 100).toFixed(0)} %`);
      hud.set('cc', `${calcConc().toFixed(3)} mg/m³`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.5, 3.4, 1.5], tgt: [2, 3.2, -6.8] },
});
CHAPTERS.push({
  title: '超标处置分支（双向）',
  lesson: `<p><b>居住验收分支双向</b>：点击「居住验收」——浓度 <b>&gt;0.08 mg/m³</b> → 检测仪红灯亮起+超标居住告警（暂缓入住）；调参使浓度 <b>≤0.08</b> 再验收 → 清警、复检通过。</p><p>处置顺序：超标 → 先通风（免费）→ 不足再补喷治理剂 → 复检。跳过复检直接交付是治理行业最典型的投诉来源。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '喷洒剂量', min: SPEC.doseMin, max: SPEC.doseMax, step: 5, value: P.dose, unit: '', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ dose: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '通风时长', min: SPEC.ventMin, max: SPEC.ventMax, step: 1, value: P.vent, unit: ' h', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ vent: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('居住验收（双向分支）', () => { occupancyCheck(); this._sync(); }, true));
    c.appendChild(mkWideBtn('退出验收工况', () => { leaveRoom(); this._sync(); }));
    c.appendChild(mkWideBtn('治理交付复核', () => checkEval(), true));
    const hud = hudCard([
      ['CADC', 'cc'], ['限值', 'lm'], ['验收态', 'oc'], ['状态灯', 'lp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cc', `${calcConc().toFixed(3)} mg/m³`);
      hud.set('lm', '0.08 mg/m³');
      hud.set('oc', P.occupied ? (state.alarm ? '超标 ⚠' : '达标 ✓') : '未验收');
      hud.set('lp', state.alarm ? '红 ⚠' : '绿 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.8, 2.8, 7.2], tgt: [-1.2, 2.1, 2.8] },
});
CHAPTERS.push({
  title: '复检交付',
  lesson: `<p>复检达标（≤0.08 mg/m³）后进入交付环节：交付单三要素——<b>复检浓度值</b>（对照限值）、<b>过程记录</b>（治理剂用量+通风时长）、<b>复检点位与时间</b>。</p><p>点击「治理交付复核」弹层逐项自查：任一告警未清即不得定稿交付——先清警、再出单。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('治理交付复核', () => checkEval(), true));
    const hud = hudCard([
      ['复检值', 'cc'], ['过程记录', 'rc'], ['点位', 'pt'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cc', `${calcConc().toFixed(3)} mg/m³`);
      hud.set('rc', `${P.dose.toFixed(0)}/${P.vent.toFixed(0)}h`);
      hud.set('pt', '客厅+卧室（示意）');
      hud.set('st', state.alarm ? '告警未清 ⚠' : '可交付 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10, 7, 13], tgt: [-1, 1.8, -1] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：治理闭环、释放源识别、浓度计算、通风衰减规律、超标处置与交付要素。六题全对，室内环境治理的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 16], tgt: [0, 2, 0] },
});

function resetAll() {
  clearAlarm();
  P.dose = SPEC.doseNom;
  P.vent = SPEC.ventNom;
  P.occupied = false;
  applyParams();
}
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
    const key = 'edulab-gjie-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'cabinet-near', 'sofa-near', 'window-near', 'fogger-near', 'detector-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.dose = 0; P.vent = 0; occupancyCheck(); }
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
  for (let k = 0; k < 90; k++) stepAnim(1 / 30); // 定步数收敛动画（分闸/开窗到位，相位确定）
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  stepAnim(STILL ? 0 : dt);
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjIndoorEnv = {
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
  setLine,
  occupancyCheck,
  leaveRoom,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      dose: P.dose,
      vent: P.vent,
      rate: calcRate(),
      conc: calcConc(),
      occupied: P.occupied,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
/* ============================== 启动 ============================== */

const camTween = { on: false, t: 0, dur: 1, p0: null, p1: null, g0: null, g1: null };

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  cabinetBuild();
  sofaBuild();
  windowBuild();
  plantBuild();
  detectorBuild();
  screenBuild();
  foggerBuild();
  barrelBuild();
  drawScreenInit();
  bindParts(machine);
  scene.add(machine);
  sprayInit();
  applyParams();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjIndoorEnv.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-indoor-env] boot failed:', err);
}

window.addEventListener('resize', onResize);
