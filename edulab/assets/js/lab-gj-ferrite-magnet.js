/* EduLab · 工匠学院 lab-gj-ferrite-magnet.js — 铁氧体磁体制造三维互动实训（铁氧体磁体制造工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为铁氧体六工位生产线重建）。
   培训依据：〈铁氧体磁体制造工〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（配料/球磨/预烧/成型/烧结/充磁/剩磁 Br/磁通/升温速率/开裂）为行业通用词；
     页面读数为教学口径演示值（工艺参数窗口按铁氧体工艺常识简化，非真实产线工艺卡）。
   教学核心：六工位横列生产线（配料仓/球磨机滚筒旋转/预烧炉/成型压机/烧结炉剖视红色温区/充磁机线圈磁场弧线）+
     传送带串联 + 磁体坯件流动 + 教学式联动：
     剩磁 Br = 400 − 0.8×|烧结温度−1150|（mT）；磁通 = Br × min(1, 充磁电压/3.5) × 0.95（mT）+
     升温速率分支双向（快升 12℃/min → 磁体开裂告警：坯件红色裂纹+炉前红灯；缓升 3℃/min → 清警）。
   教学参数：烧结温度 1050~1250℃（标称 1150）、充磁电压 2~5 kV（标称 3.5）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|mill-near|kiln-near|press-near|magnet-near|belt-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  tMin: 1050, tMax: 1250, tNom: 1150, // 烧结温度 ℃（标称 1150）
  vMin: 2, vMax: 5, vNom: 3.5,        // 充磁电压 kV（标称 3.5）
};

const P = { t: SPEC.tNom, v: SPEC.vNom, rate: 'slow' }; // rate: slow=3℃/min fast=12℃/min
const state = { alarm: null };

// 剩磁（教学式）：Br = 400 − 0.8×|T−1150| mT
const calcBr = () => +(400 - 0.8 * Math.abs(P.t - 1150)).toFixed(1);
// 磁通（教学式）：flux = Br × min(1, V/3.5) × 0.95 mT
const calcFlux = () => +(calcBr() * Math.min(1, P.v / 3.5) * 0.95).toFixed(1);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 铁氧体产线。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0x8f959b, 0.85, 0.05),
  wall: () => stdMat(0x6d747c, 0.9, 0.05),
  zone: () => stdMat(0x4a7f9f, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  body: () => stdMat(0x3a6a8f, 0.55, 0.35),
  bodyD: () => stdMat(0x2b3238, 0.55, 0.4),
  hopper: () => stdMat(0x9a8a5a, 0.6, 0.3),
  drum: () => stdMat(0x5a6a75, 0.5, 0.55),
  kilnBody: () => stdMat(0x7d8894, 0.5, 0.45),
  heatGlow: () => new THREE.MeshStandardMaterial({ color: 0xd85a2a, emissive: 0xa83a10, emissiveIntensity: 1.3, roughness: 0.5 }),
  heatBar: () => new THREE.MeshStandardMaterial({ color: 0xe8682a, emissive: 0xb04a12, emissiveIntensity: 1.1, roughness: 0.5 }),
  flame: () => new THREE.MeshStandardMaterial({ color: 0xf0a02a, emissive: 0xc06010, emissiveIntensity: 1.5 }),
  coil: () => stdMat(0x8a5ac2, 0.5, 0.4),
  arc: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x37c4e8, emissive: 0x0a4a5a, emissiveIntensity: 1.0, roughness: 0.4, transparent: true, opacity: 0.85 });
    m.userData.keepEmissive = true;
    return m;
  },
  belt: () => stdMat(0x2b3238, 0.75, 0.1),
  blank: () => stdMat(0x6a7078, 0.6, 0.35),
  blankHot: () => new THREE.MeshStandardMaterial({ color: 0x8a5a3a, emissive: 0x7a2a08, emissiveIntensity: 0.55, roughness: 0.6 }),
  crack: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, emissive: 0xa82a18, emissiveIntensity: 0.9, roughness: 0.5 });
    m.userData.keepEmissive = true;
    return m;
  },
  lampR: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 });
    m.userData.keepEmissive = true;
    return m;
  },
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  lampG: () => stdMat(0x37c46f, 0.4, 0),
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
  { key: 'feeder', name: '配料仓', anchor: [-10.5, 1.8, -2.5], desc: '工位①配料：氧化铁红/碳酸锶/碳酸钡等原料按配比称量混配——配比偏差直接影响磁性能，配料是六工位的源头。' },
  { key: 'mill', name: '球磨机', anchor: [-6.3, 1.2, -2.5], desc: '工位②球磨：滚筒旋转带动钢球把混合料粉碎成均匀浆料（湿法球磨）——粒度分布决定后续烧结活性。' },
  { key: 'preKiln', name: '预烧炉', anchor: [-2.1, 1.4, -2.5], desc: '工位③预烧：约 900~1050℃ 下完成初步固相反应（生成铁氧体前驱体）——预烧料再经二次球磨后才能成型。' },
  { key: 'press', name: '成型压机', anchor: [2.1, 1.4, -2.5], desc: '工位④成型：粉料在模具中压制成坯件（各向同性/各向异性磁场成型）——坯件密度均匀性决定烧结变形量。' },
  { key: 'kiln', name: '烧结炉（剖视）', anchor: [6.3, 1.4, -2.5], desc: '工位⑤烧结：1050~1250℃ 高温致密化——温度过高过低温区都会损伤剩磁 Br；升温速率过快坯件内外温差大即开裂（本页分支）。' },
  { key: 'magnetizer', name: '充磁机', anchor: [10.5, 1.2, -2.5], desc: '工位⑥充磁：脉冲强磁场使磁体磁畴取向——充磁电压决定磁场强度，超过 3.5 kV 后磁通趋于饱和（教学式）。' },
  { key: 'belt', name: '传送带', anchor: [-1, 0.9, 0.6], desc: '工位间物料输送：坯件经传送带流转，出入炉段要控制温变速率——传送节奏与产线节拍联动。' },
  { key: 'blank', name: '磁体坯件', anchor: [6.3, 1, 0.6], desc: '灰色坯件：成型后为生坯，烧结后成磁体毛坯，充磁后即成品——开裂分支演示时坯件显示红色裂纹标记。' },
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
machine.name = 'ferrite-magnet-line';

let drumMesh = null;       // 球磨滚筒
let ramMesh = null;        // 压机滑块
let arcs = [];             // 充磁磁场弧线
let blanks = [];           // 传送带坯件
let crackMeshes = [];      // 开裂裂纹标记
let lampRed = null;        // 炉前红灯
let kilnGlow = null;       // 烧结炉温区
let pressT = 0, beltT = 0, arcT = 0;

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 16), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(26, 0.02, 5), CM.zone(), { p: [0, 0.02, -1.5] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -8.2], recv: true }));
}

function feederBuild() {
  const g = partGroup(machine, 'feeder');
  g.add(mesh(cyl(0.95, 0.95, 2.1, 16), CM.hopper(), { p: [-10.5, 2.05, -2.5], cast: true, name: 'part-feeder' }));
  g.add(mesh(cyl(0.95, 0.28, 0.9, 16), CM.hopper(), { p: [-10.5, 0.75, -2.5], cast: true, name: 'part-feeder' }));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    g.add(mesh(box(0.1, 1.0, 0.1), CM.steelD(), { p: [-10.5 + Math.cos(a) * 0.8, 0.5, -2.5 + Math.sin(a) * 0.8] }));
  }
  g.add(mesh(box(0.9, 0.7, 0.7), CM.steelD(), { p: [-9.2, 0.55, -2.2] }));
  g.add(mesh(box(0.9, 0.5, 0.7), CM.steelD(), { p: [-9.2, 0.45, -3.0] }));
}

function millBuild() {
  const g = partGroup(machine, 'mill');
  const dg = new THREE.Group();
  const drum = mesh(cyl(0.75, 0.75, 1.9, 20), CM.drum(), { r: [Math.PI / 2, 0, 0], cast: true, name: 'part-mill' });
  dg.add(drum);
  dg.add(mesh(cyl(0.95, 0.95, 0.12, 20), CM.steelD(), { r: [Math.PI / 2, 0, 0], p: [0, 0, 1.0] }));
  dg.add(mesh(cyl(0.95, 0.95, 0.12, 20), CM.steelD(), { r: [Math.PI / 2, 0, 0], p: [0, 0, -1.0] }));
  dg.position.set(-6.3, 1.05, -2.5);
  g.add(dg);
  drumMesh = dg;
  g.add(mesh(box(0.5, 0.9, 0.5), CM.steelD(), { p: [-7.4, 0.45, -2.5] }));
  g.add(mesh(box(0.5, 0.9, 0.5), CM.steelD(), { p: [-5.2, 0.45, -2.5] }));
  g.add(mesh(box(0.9, 0.6, 0.7), CM.bodyD(), { p: [-7.5, 0.4, -1.4] }));
}

function preKilnBuild() {
  const g = partGroup(machine, 'preKiln');
  g.add(mesh(box(2.2, 1.8, 1.6), CM.kilnBody(), { p: [-2.1, 0.9, -2.5], cast: true, name: 'part-preKiln' }));
  g.add(mesh(cyl(0.2, 0.28, 1.5, 12), CM.steelD(), { p: [-2.6, 2.5, -2.5] }));
  g.add(mesh(box(1.0, 0.6, 0.06), CM.flame(), { p: [-2.1, 0.75, -1.68] }));
  g.add(mesh(box(0.7, 0.3, 0.06), CM.steelD(), { p: [-2.1, 1.3, -1.68] }));
}

function pressBuild() {
  const g = partGroup(machine, 'press');
  g.add(mesh(box(1.8, 0.55, 1.4), CM.bodyD(), { p: [2.1, 0.28, -2.5], cast: true, name: 'part-press' }));
  g.add(mesh(box(0.9, 2.0, 0.9), CM.body(), { p: [2.1, 1.55, -3.0], cast: true, name: 'part-press' }));
  g.add(mesh(box(1.8, 0.7, 1.3), CM.body(), { p: [2.1, 2.6, -2.6], cast: true, name: 'part-press' }));
  ramMesh = mesh(box(1.1, 0.5, 1.0), CM.steelD(), { p: [2.1, 2.0, -2.4], name: 'part-press' });
  g.add(ramMesh);
  g.add(mesh(box(1.3, 0.22, 1.0), CM.steel(), { p: [2.1, 0.66, -2.4] }));
  g.add(mesh(cyl(0.09, 0.09, 1.9, 10), CM.steel(), { p: [1.7, 1.6, -2.45] }));
  g.add(mesh(cyl(0.09, 0.09, 1.9, 10), CM.steel(), { p: [2.5, 1.6, -2.45] }));
}

function kilnBuild() {
  const g = partGroup(machine, 'kiln');
  // 剖视外壳（背板/顶/底/两侧，正面开放）
  g.add(mesh(box(2.4, 0.2, 1.8), CM.kilnBody(), { p: [6.3, 0.2, -2.5], name: 'part-kiln' }));
  g.add(mesh(box(2.4, 0.2, 1.8), CM.kilnBody(), { p: [6.3, 2.6, -2.5], name: 'part-kiln' }));
  g.add(mesh(box(2.4, 2.6, 0.18), CM.kilnBody(), { p: [6.3, 1.4, -3.3], name: 'part-kiln' }));
  g.add(mesh(box(0.18, 2.6, 1.8), CM.kilnBody(), { p: [5.2, 1.4, -2.5], name: 'part-kiln' }));
  g.add(mesh(box(0.18, 2.6, 1.8), CM.kilnBody(), { p: [7.4, 1.4, -2.5], name: 'part-kiln' }));
  // 内部红色温区 + 加热管
  kilnGlow = mesh(box(2.0, 0.6, 1.3), CM.heatGlow(), { p: [6.3, 0.62, -2.55] });
  g.add(kilnGlow);
  for (let i = 0; i < 3; i++) {
    g.add(mesh(box(1.8, 0.07, 0.07), CM.heatBar(), { p: [6.3, 1.5 + i * 0.4, -3.05], r: [0, 0, 0] }));
  }
  // 炉内坯件
  g.add(mesh(box(0.5, 0.3, 0.35), CM.blankHot(), { p: [5.9, 1.05, -2.5] }));
  g.add(mesh(box(0.5, 0.3, 0.35), CM.blankHot(), { p: [6.7, 1.05, -2.45] }));
  // 炉前信号灯（开裂告警红灯）
  g.add(mesh(cyl(0.08, 0.1, 0.9, 10), CM.pole(), { p: [7.8, 0.45, -1.2] }));
  g.add(mesh(cyl(0.16, 0.16, 0.16, 12), CM.lampG(), { p: [7.8, 0.95, -1.2] }));
  lampRed = mesh(cyl(0.16, 0.16, 0.16, 12), CM.lampR(), { p: [7.8, 1.13, -1.2] });
  g.add(lampRed);
}

function magnetBuild() {
  const g = partGroup(machine, 'magnetizer');
  g.add(mesh(box(1.7, 0.75, 1.3), CM.bodyD(), { p: [10.5, 0.38, -2.5], cast: true, name: 'part-magnetizer' }));
  // 极头 + 线圈
  g.add(mesh(box(0.55, 0.55, 0.55), CM.steel(), { p: [10.5, 1.0, -2.5] }));
  for (let i = 0; i < 3; i++) {
    const coil = mesh(new THREE.TorusGeometry(0.4 + i * 0.1, 0.1, 10, 24), CM.coil(), { p: [10.5, 1.62 + i * 0.26, -2.5], r: [0, 0, 0], cast: true, name: 'part-magnetizer' });
    g.add(coil);
  }
  // 磁场弧线（脉冲）
  for (let i = 0; i < 3; i++) {
    const arc = mesh(new THREE.TorusGeometry(0.85, 0.03, 8, 32, Math.PI), CM.arc(), { p: [10.5, 1.0, -2.5], r: [0, 0, -Math.PI / 2 + (i - 1) * 0.5] });
    arcs.push(arc);
    g.add(arc);
  }
  g.add(mesh(box(0.9, 0.5, 0.7), CM.bodyD(), { p: [11.6, 0.35, -1.6] }));
}

function beltBuild() {
  const g = partGroup(machine, 'belt');
  g.add(mesh(box(24, 0.12, 0.85), CM.bodyD(), { p: [-1, 0.82, 0.6], name: 'part-belt' }));
  g.add(mesh(box(23.6, 0.05, 0.7), CM.belt(), { p: [-1, 0.9, 0.6], name: 'part-belt' }));
  for (let x = -12; x <= 10; x += 2.6) {
    g.add(mesh(box(0.14, 0.78, 0.14), CM.steelD(), { p: [x, 0.39, 0.25] }));
    g.add(mesh(box(0.14, 0.78, 0.14), CM.steelD(), { p: [x, 0.39, 0.95] }));
  }
  g.add(mesh(cyl(0.2, 0.2, 0.85, 14), CM.steel(), { p: [-12.9, 0.85, 0.6], r: [0, 0, Math.PI / 2] }));
  g.add(mesh(cyl(0.2, 0.2, 0.85, 14), CM.steel(), { p: [10.9, 0.85, 0.6], r: [0, 0, Math.PI / 2] }));
  // 流动坯件（两件挂 part-blank 名供点选）
  for (let i = 0; i < 6; i++) {
    const b = mesh(box(0.5, 0.3, 0.35), CM.blank(), { p: [-11 + i * 4, 1.08, 0.6], cast: true, name: i === 1 || i === 3 ? 'part-blank' : undefined });
    b.userData.x0 = -11 + i * 4;
    blanks.push(b);
    g.add(b);
  }
  // 出炉段坯件上的裂纹标记（默认隐藏，随坯件 3 移动）
  const c1 = mesh(box(0.56, 0.04, 0.08), CM.crack(), { p: [0, 0.18, 0] });
  const c2 = mesh(box(0.08, 0.04, 0.42), CM.crack(), { p: [-0.14, 0.18, 0] });
  c1.visible = false; c2.visible = false;
  crackMeshes.push(c1, c2);
  blanks[3].add(c1);
  blanks[3].add(c2);
}
/* ============================== 状态与工艺动态 ============================== */

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  if (kilnGlow) {
    // 温度读数 → 炉膛温区亮度
    const k = 0.7 + (P.t - SPEC.tMin) / (SPEC.tMax - SPEC.tMin) * 0.9;
    kilnGlow.material.emissiveIntensity = k;
  }
  hudRefresh();
}

function stepAnim(dt) {
  // 球磨滚筒旋转
  if (drumMesh) drumMesh.rotation.z += dt * 1.1;
  // 压机滑块往复
  pressT += dt * 1.4;
  if (ramMesh) ramMesh.position.y = 1.9 - (Math.sin(pressT) * 0.5 + 0.5) * 0.75;
  // 充磁磁场弧线脉冲
  arcT += dt * 3;
  arcs.forEach((a, i) => {
    a.material.emissiveIntensity = 0.55 + (Math.sin(arcT - i * 1.2) * 0.5 + 0.5) * 0.9;
  });
  // 传送带坯件流动（循环）
  beltT += dt * 0.85;
  blanks.forEach((b) => {
    b.position.x = -12.2 + ((b.userData.x0 + 12.2 + beltT) % 22.4);
  });
  // 开裂告警：裂纹闪烁 + 炉前红灯
  const bad = P.rate === 'fast';
  crackMeshes.forEach((c, i) => {
    c.visible = bad;
    c.material.emissiveIntensity = bad ? 0.8 + Math.sin(arcT * 2.4 - i) * 0.55 : 0.9;
  });
  if (lampRed) lampRed.material.emissiveIntensity = bad ? 1.3 + Math.sin(arcT * 5) * 1.0 : 0.3;
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 升温速率分支（双向）：快升 → 磁体开裂告警；缓升 → 清警 */
function setRate(r) {
  if (P.rate === r) return;
  P.rate = r;
  if (r === 'fast') {
    setAlarm('磁体开裂告警：升温速率 12℃/min 过快——坯件内外温差过大产生裂纹（红色标记），立即降速并隔离检查该批坯件');
  } else {
    clearAlarm();
    toast('✓ 缓升模式（3℃/min）：坯件内外温差受控，开裂风险解除', 'ok', 3200);
  }
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('工艺复核（教学口径）', [
    ['烧结温度', `${P.t.toFixed(0)} ℃`, Math.abs(P.t - 1150) > 60],
    ['剩磁 Br', `${calcBr().toFixed(1)} mT`, calcBr() < 352],
    ['充磁电压', `${P.v.toFixed(1)} kV`, false],
    ['磁通', `${calcFlux().toFixed(1)} mT`, calcFlux() < 250],
    ['升温速率', P.rate === 'fast' ? '12℃/min 快升 ⚠' : '3℃/min 缓升 ✓', P.rate === 'fast'],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', bad],
  ], bad ? '存在开裂告警——降速缓升、隔离裂纹坯件，确认炉温曲线后再恢复进料。' : '工艺窗口正常——按批次记录 Br/磁通读数，超窗批次返检。');
}

function resetAll() {
  clearAlarm();
  P.t = SPEC.tNom;
  P.v = SPEC.vNom;
  P.rate = 'slow';
  applyParams();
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
  front: { pos: [0, 6, 21], tgt: [0, 1.8, -1] },
  side: { pos: [22, 6, 6], tgt: [0, 1.6, -1] },
  left: { pos: [-22, 7, 8], tgt: [-6, 1.4, -1.5] },
  right: { pos: [22, 7, 8], tgt: [6, 1.4, -1.5] },
  top: { pos: [0, 22, 2], tgt: [0, 0.8, -0.5] },
  near: { pos: [-4, 3.4, 7], tgt: [-3, 1.2, -1] },
  far: { pos: [26, 13, 26], tgt: [0, 1.5, -1] },
  'mill-near': { pos: [-3.6, 2.6, 2.6], tgt: [-6.5, 1.1, -2] },
  'kiln-near': { pos: [6, 2.8, 2.6], tgt: [6.3, 1.3, -2.4] },
  'press-near': { pos: [1.4, 2.6, 1.6], tgt: [2.1, 1.3, -2.4] },
  'magnet-near': { pos: [7.5, 2.9, 1.7], tgt: [10.5, 1.6, -2.3] },
  'belt-near': { pos: [-1, 2.6, 4.4], tgt: [-1, 0.9, 0.6] },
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
  { q: '铁氧体磁体制造六工位的正确顺序是？', opts: ['配料→球磨→预烧→成型→烧结→充磁', '球磨→配料→成型→预烧→充磁→烧结', '预烧→配料→烧结→球磨→成型→充磁', '成型→配料→充磁→烧结→球磨→预烧'], correct: 1, why: '工艺主线（教学参考口径）：原料混配→粉碎成浆→固相反应预烧→压制成坯→高温致密化烧结→最后脉冲充磁——本页横列产线即此顺序。' },
  { q: '按本页教学式，烧结温度 1150℃ 时剩磁 Br 读数是？', opts: ['400.0 mT', '368.0 mT', '320.0 mT', '435.0 mT'], correct: 1, why: 'Br = 400 − 0.8×|1150−1150| = 400.0 mT：标称温度正好在工艺窗口中心（教学口径）。' },
  { q: '充磁电压 5 kV、Br 400 mT 时磁通读数是？', opts: ['435 mT', '380 mT', '542 mT', '217 mT'], correct: 1, why: '磁通 = Br × min(1, V/3.5) × 0.95 = 400×1×0.95 = 380 mT——电压超过 3.5 kV 后磁通饱和不再增长（教学式）。' },
  { q: '烧结升温速率过快（12℃/min）的首要风险是？', opts: ['炉子费电', '坯件内外温差过大导致开裂', '磁通饱和', '传送带打滑'], correct: 1, why: '快升时坯件表层先升温、内芯滞后，热应力超过坯件强度即开裂——本页快升分支即触发裂纹标记与告警。' },
  { q: '球磨工序的目的是？', opts: ['给原料加热', '把混合料粉碎成均匀细颗粒浆料', '给磁体充磁', '检测磁通'], correct: 1, why: '球磨决定粒度分布与烧结活性：浆料越均匀，预烧反应越充分、坯件致密化越一致（本页滚筒动画）。' },
  { q: '充磁工序应在什么时机执行？', opts: ['配料之前', '成型之后立刻进行', '烧结冷却后作为成品段最后一环', '球磨过程中'], correct: 1, why: '生坯与烧结中磁体无法有效充磁：烧结致密化并冷却后才具备饱和磁化的组织基础，充磁是最后一环（本页工位⑥）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '工位认知/温度联动/开裂分支/磁通判读四关都过了，铁氧体磁体制造的要点就算过关。' : '回看第 3/4/5 章，重点复查烧结温度窗口与升温速率分支。'}</p></div>`;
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
  title: '岗位认知与产线总览',
  lesson: `<p>〈铁氧体磁体制造工〉（2025 年第七批新职业）：操作配料/球磨/预烧/成型/烧结/充磁设备，把氧化物原料制成永磁铁氧体磁体。</p><p>产线布局：六工位沿横列展开，传送带串联坯件流动；烧结炉为剖视（内部红色温区），充磁机带磁场弧线示意。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['烧结温度', 't'], ['剩磁 Br', 'br'], ['充磁电压', 'v'], ['磁通', 'fx'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.t.toFixed(0)} ℃`);
      hud.set('br', `${calcBr().toFixed(1)} mT`);
      hud.set('v', `${P.v.toFixed(1)} kV`);
      hud.set('fx', `${calcFlux().toFixed(1)} mT`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 6, 21], tgt: [0, 1.8, -1] },
});
CHAPTERS.push({
  title: '六工位认知',
  lesson: `<p>从左到右：<b>配料</b>（按配比混料）→<b>球磨</b>（滚筒粉碎成浆）→<b>预烧</b>（固相反应生成前驱体）→<b>成型</b>（压机压制生坯）→<b>烧结</b>（高温致密化）→<b>充磁</b>（脉冲磁场取向）。</p><p>工位间以传送带衔接：坯件状态一路变化——生坯（灰）→炉内坯件（红热）→成品段坯件（充磁后出厂）。任何一工位参数偏窗都会传导到最终磁性能。</p>`,
  mount(c) {
    const hud = hudCard([
      ['工位①②', 'a'], ['工位③④', 'b'], ['工位⑤', 'k'], ['工位⑥', 'm'],
    ]);
    c.appendChild(hud.el);
    hud.set('a', '配料+球磨（粉体制备）');
    hud.set('b', '预烧+成型（反应与成坯）');
    hud.set('k', '烧结（致密化·剖视）');
    hud.set('m', '充磁（脉冲磁场）');
  },
  hud(c) { const h = hudCard([['产线', 'l'], ['节拍', 'p']]); c.appendChild(h.el); h.set('l', '六工位横列'); h.set('p', '传送带联动'); return h; },
  cam: { pos: [-5, 4.4, 9], tgt: [-1, 1.4, -1.5] },
});
CHAPTERS.push({
  title: '烧结温度联动（剩磁 Br）',
  lesson: `<p>烧结温度决定致密化程度（教学式）：<b>Br = 400 − 0.8×|T−1150|</b> mT——以 1150℃ 为中心，温度每偏离 10℃ Br 降 8 mT。</p><p>偏窗风险：温度过高晶粒异常长大、过低欠烧孔隙多，都会拖低剩磁——本页滑块联动炉膛温区亮度与 Br 读数。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '烧结温度', min: SPEC.tMin, max: SPEC.tMax, step: 10, value: P.t, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ t: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['温度', 't'], ['偏离量', 'dv'], ['剩磁 Br', 'br'], ['温区亮度', 'gl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.t.toFixed(0)} ℃`);
      hud.set('dv', `${(P.t - 1150 >= 0 ? '+' : '') + (P.t - 1150).toFixed(0)} ℃`);
      hud.set('br', `${calcBr().toFixed(1)} mT`);
      hud.set('gl', P.t >= 1100 && P.t <= 1200 ? '正常' : '偏窗 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6, 2.8, 2.6], tgt: [6.3, 1.3, -2.4] },
});
CHAPTERS.push({
  title: '充磁联动（磁通）',
  lesson: `<p>充磁是成品段最后一环（教学式）：<b>磁通 = Br × min(1, V/3.5) × 0.95</b> mT——电压 3.5 kV 前磁通随电压线性上升，之后磁路饱和不再增长。</p><p>操作要点：充磁前确认坯件已冷却、无裂纹；充磁后抽测磁通——低磁通批次先回查烧结温度窗口（Br 源头），再查充磁电压。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '充磁电压', min: SPEC.vMin, max: SPEC.vMax, step: 0.5, value: P.v, unit: ' kV', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ v: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['电压', 'v'], ['剩磁 Br', 'br'], ['磁通', 'fx'], ['磁路状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('v', `${P.v.toFixed(1)} kV`);
      hud.set('br', `${calcBr().toFixed(1)} mT`);
      hud.set('fx', `${calcFlux().toFixed(1)} mT`);
      hud.set('st', P.v >= 3.5 ? '饱和 ✓' : '线性区');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [8.4, 2.4, 0.8], tgt: [10.5, 1.2, -2.2] },
});
CHAPTERS.push({
  title: '开裂预防分支（双向）',
  lesson: `<p>烧结进炉段的升温速率是开裂的关键（教学演示）：<b>快升 12℃/min</b> → 坯件内外温差过大 → 红色裂纹标记 + 炉前红灯「磁体开裂告警」；<b>缓升 3℃/min</b> → 温差受控 → 清警。</p><p><b>双向反馈</b>：切快升 → 告警；切回缓升 → 清警。处置口径：降速、隔离裂纹批次、确认炉温曲线后再恢复进料。</p>`,
  mount(c) {
    c.appendChild(mkChips([['slow', '缓升 3℃/min'], ['fast', '快升 12℃/min']], P.rate, (k) => { setRate(k); this._sync(); }));
    c.appendChild(mkWideBtn('工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['升温速率', 'rt'], ['坯件状态', 'bk'], ['炉前灯', 'lp'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('rt', P.rate === 'fast' ? '12℃/min ⚠' : '3℃/min ✓');
      hud.set('bk', P.rate === 'fast' ? '裂纹 ⚠' : '完好 ✓');
      hud.set('lp', P.rate === 'fast' ? '红闪 ⚠' : '绿 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 4.5, 13], tgt: [3, 1.4, -1] },
});
CHAPTERS.push({
  title: '检测与包装',
  lesson: `<p>成品检测三件套：<b>磁通抽测</b>（充磁后逐批）、<b>外观检查</b>（裂纹/崩角/缺角）、<b>尺寸公差</b>（烧结收缩率补偿）——低磁通批次先回查 Br 源头。</p><p>包装防磁路短接：永磁体逐片隔磁包装、远离仪表与磁卡——出库前按批次粘贴磁性能标签，做到可追溯（本页复核弹层即批次放行口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['磁通抽测', 'fx'], ['外观检查', 'lk'], ['尺寸公差', 'dm'], ['批次放行', 'rl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fx', `${calcFlux().toFixed(1)} mT`);
      hud.set('lk', P.rate === 'fast' ? '裂纹批次隔离 ⚠' : '无裂纹 ✓');
      hud.set('dm', '收缩率补偿');
      hud.set('rl', state.alarm ? '暂停 ⚠' : '可放行 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 6, 19], tgt: [1, 1.6, -1] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：工位顺序、Br 计算、磁通计算、开裂风险、球磨目的与充磁时机。六题全对，铁氧体磁体制造的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 19], tgt: [0, 3, 0] },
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
    const key = 'edulab-gjfm-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'mill-near', 'kiln-near', 'press-near', 'magnet-near', 'belt-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) setRate('fast');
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
  stepAnim(0.001);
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

window.__gjFerriteMagnet = {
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
  setRate,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      t: P.t,
      v: P.v,
      rate: P.rate,
      br: calcBr(),
      flux: calcFlux(),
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
  feederBuild();
  millBuild();
  preKilnBuild();
  pressBuild();
  kilnBuild();
  magnetBuild();
  beltBuild();
  bindParts(machine);
  scene.add(machine);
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
  window.__gjFerriteMagnet.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-ferrite-magnet] boot failed:', err);
}

window.addEventListener('resize', onResize);
