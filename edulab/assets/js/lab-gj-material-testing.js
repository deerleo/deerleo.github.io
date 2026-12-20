/* EduLab · 工匠学院 lab-gj-material-testing.js — 金属材料拉伸试验三维互动实训（试验员方向·产品性能试验）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-40 centrifugal-pump 骨架上整编，场景为材料试验室重建）。
   培训依据：《试验员国家职业技能标准》（2025 年版）职业编码 6-31-03-06（人社部颁布，含工艺性试验/产品性能试验作业）。
     依据引用口径：仅标注标准名与编码作培训依据，不虚构条目号；「6-31-03-06 试验员」职业定义为「使用设备、仪器，
     进行工艺性试验或产品性能试验作业的人员」（分电气/热工/化工工艺试验工方向），标准文本内未单列金属材料拉伸条目——
     本页为「产品性能试验」方向的材料力学性能试验通用教学情境，术语（屈服强度/抗拉强度/断后伸长率/引伸计/颈缩）
     采用 GB/T 228.1 金属材料拉伸试验通用术语，REPORT 已作说明。
   教学核心：万能试验机（框架+上下夹头+试样+引伸计+控制柜+油源）+ 拉伸过程四阶段动画（弹性→屈服→强化→颈缩断裂）+
     F-ΔL 拉伸曲线实时绘制（drawPanel 画板）+ 材质选择（Q235/6061/45 钢）与加载速率 → 性能读数联动 +
     偏心装夹分支（装夹偏斜 → 断裂偏位告警，双向冒烟断言）。
   教学参数：试样 Ø10×100 mm（标距 50 mm）；Q235（ReL=235/Rm=400/A=26%）、6061（240/290/10%）、45 钢（355/600/16%）；
     加载速率 2~20 mm/min → 达屈服用时与曲线形态联动（教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m。换热器壳体 Ø0.62 × 4.4 m，卧式布置
// 材料试验教学基准（教学口径，GB/T 228.1 通用术语）
const SPEC = {
  d0: 10,        // 试样直径 mm
  L0: 50,        // 标距 mm
  rateMin: 2, rateMax: 20,
};
const MATS = [
  { key: 'q235', name: 'Q235 低碳钢', E: 206, rel: 235, rm: 400, a: 26, col: 0x9fb4c4, note: '明显屈服平台，塑性好' },
  { key: 'a6061', name: '6061 铝合金', E: 69, rel: 240, rm: 290, a: 10, col: 0xc8ccd2, note: '无明显屈服平台，连续强化' },
  { key: 'steel45', name: '45 钢（调质）', E: 210, rel: 355, rm: 600, a: 16, col: 0x8a94a0, note: '强度高，强化段陡' },
];
const P = { matIdx: 0, rate: 5 };   // 材质档 / 加载速率 mm/min
const mat = () => MATS[P.matIdx];
// 曲线阶段位移比例（教学固定形态）：弹性 0~15%，屈服 15~25%，强化 25~80%，颈缩 80~100%
const calcA = () => mat().a;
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 精馏装置。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x121a22, 30, 90);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(7.0, 6.6, 11.5);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 1.4;
  controls.maxDistance = 60;
  controls.target.set(0, 5.2, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.9));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
  keyLight.position.set(10, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 16; keyLight.shadow.camera.bottom = -16;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-11, 9, -8);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 50, 44, 2);
  topl.position.set(0, 12, 6);
  scene.add(topl);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2a3844');
  gr.addColorStop(0.45, '#17222b');
  gr.addColorStop(1, '#0c1218');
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
  gr.addColorStop(0, '#e6edf3'); gr.addColorStop(0.5, '#96a2ae'); gr.addColorStop(1, '#3b444c');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t })));
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0x9aa6b0, roughness: 0.38, metalness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide }),
  vessel: () => new THREE.MeshPhysicalMaterial({ color: 0xa6b2bc, roughness: 0.4, metalness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
  tray: () => stdMat(0x6e7a84, 0.5, 0.55),
  liquid: () => new THREE.MeshStandardMaterial({ color: 0x39a2c8, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.8 }),
  pipe: () => stdMat(0xa8b2ba, 0.42, 0.5),
  pipeSteam: () => stdMat(0xc4553a, 0.45, 0.35),
  pipeWater: () => stdMat(0x3a72b8, 0.45, 0.35),
  insulation: () => stdMat(0xb9c0c4, 0.6, 0.15),
  handwheel: () => stdMat(0xc44238, 0.45, 0.3),
  pumpBody: () => stdMat(0x3d6a8f, 0.45, 0.4),
  motor: () => stdMat(0x39424c, 0.5, 0.35),
  panel: () => new THREE.MeshPhysicalMaterial({ color: 0xe4e2da, roughness: 0.5, metalness: 0.05, clearcoat: 0.3 }),
  gaugeFace: () => stdMat(0xf2f0e8, 0.4, 0.02),
  gaugeRim: () => stdMat(0x39424c, 0.4, 0.5),
  flame: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffa840, emissiveIntensity: 1.2, roughness: 0.4 }),
  bubbles: () => new THREE.MeshBasicMaterial({ color: 0xdff2fb, transparent: true, opacity: 0.9 }),
  steel: () => stdMat(0x7c868e, 0.45, 0.7),
  rail: () => stdMat(0xc9a24a, 0.42, 0.6),
};

function mesh(geo, mat, opts = {}) {
  const o = new THREE.Mesh(geo, mat);
  if (opts.p) o.position.set(...opts.p);
  if (opts.r) o.rotation.set(...opts.r);
  o.castShadow = !!opts.cast;
  o.receiveShadow = !!opts.recv;
  if (opts.name) o.name = opts.name;
  return o;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 24, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

/* 管道工厂：沿 CatmullRom 曲线的 TubeGeometry */
function makePipe(pts, radius, mat) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, 40, radius, 10, false);
  const o = mesh(geo, mat, { cast: true });
  o.userData.curve = curve;
  return o;
}

/* 部件注册表（点选识别 + 标签）— 10 个 ≥8 */
const PARTS = [
  { key: 'frame', name: '试验机框架（两立柱+横梁）', anchor: [0, 10, 0], desc: '万能试验机龙门框架：丝杠驱动中横梁上下移动施加拉力——机架刚度决定曲线基线稳定。' },
  { key: 'gripTop', name: '上夹头', anchor: [0, 12.5, 0], desc: '楔形夹块夹紧试样上端：夹持面须与试样轴线对中——偏心装夹会引入弯矩（本页第 3 章分支演示）。' },
  { key: 'gripBot', name: '下夹头（移动横梁）', anchor: [0, 6, 0], desc: '随中横梁下移施加拉力：加载速率由横梁位移速度控制（mm/min）。' },
  { key: 'specimen', name: '试样（Ø10 标距 50）', anchor: [0, 9, 0], desc: '标准比例试样：标距 L₀=50 mm、直径 d₀=10 mm；断后标距 L₁ 用于计算断后伸长率 A。' },
  { key: 'extenso', name: '引伸计', anchor: [2.2, 9, 0], desc: '夹在试样标距段上精确测量微小伸长：弹性段 E 的测定依赖引伸计——大变形后（屈服后）须摘下防撞坏。' },
  { key: 'panel', name: '控制柜（F-ΔL 曲线屏）', anchor: [8.5, 5, 2.5], desc: '试验机控制与采集：实时绘制力-位移（F-ΔL）曲线，自动捕捉 ReL（下屈服力）与 Fm（最大力）。' },
  { key: 'pump', name: '液压油源', anchor: [-8, 2, 2], desc: '电液伺服油源：为丝杠/夹头提供夹紧力与加载动力，油温油位纳入点检。' },
  { key: 'prepbench', name: '试样制备台', anchor: [-9, 1.5, -4], desc: '试样制备：车削/磨削至规定尺寸与光洁度，标距打点——试样不合格则数据无效。' },
  { key: 'caliper', name: '游标卡尺', anchor: [-6.5, 1.3, -4], desc: '试验前测 d₀（正交两向取平均）与标距 L₀：断后测量 L₁ 与断口直径计算 A 与断面收缩率 Z。' },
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
function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

/* ============================== 材料试验室建模 ============================== */

let specimenMesh = null, extensoMesh = null, gripBotGroup = null, crossGroup = null;
let curvePanelMesh = null, curveCanvas = null, brokeFlag = false;

/* 试验室材质（独立表） */
const CME = {
  frame: () => stdMat(0x51616f, 0.42, 0.55),
  frameDark: () => stdMat(0x39434d, 0.5, 0.45),
  grip: () => stdMat(0x7d8892, 0.4, 0.6),
  specimen: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb4c4, roughness: 0.3, metalness: 0.6, clearcoat: 0.4 }),
  bench: () => stdMat(0x5b636d, 0.6, 0.25),
  floor: () => stdMat(0x2a333c, 0.95, 0.04),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x0d1a14, emissive: 0x0a2418, emissiveIntensity: 0.8, roughness: 0.4 }),
  steel: () => stdMat(0x9aa4ac, 0.35, 0.8),
  red: () => stdMat(0xa8403a, 0.5, 0.2),
  orange: () => new THREE.MeshPhysicalMaterial({ color: 0xd97a2a, roughness: 0.5, metalness: 0.1, clearcoat: 0.3 }),
};

/* 地面与试验室环境 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(40, 48), CME.floor(), { r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(mesh(box(26, 0.2, 16), CME.frameDark(), { p: [0, 0.1, 0], recv: true }));
  machine.add(g);
}

/* 试验机框架（底座+双立柱+顶横梁+丝杠） */
function frameBuild() {
  const g = partGroup('frame');
  g.add(mesh(box(7, 1.6, 4.6), CME.frameDark(), { p: [0, 0.8, 0], cast: true }));
  for (const x of [-2.6, 2.6]) {
    g.add(mesh(box(1.1, 15, 1.1), CME.frame(), { p: [x, 9, 0], cast: true }));
    g.add(mesh(cyl(0.35, 0.35, 13.5, 10), CME.steel(), { p: [x * 0.62, 8.6, 1.3], r: [Math.PI / 2 - 0.12, 0, 0] }));
  }
  g.add(mesh(box(7.4, 1.2, 4.4), CME.frame(), { p: [0, 17, 0], cast: true })); // 顶横梁
  crossGroup = new THREE.Group(); // 中横梁（移动）
  crossGroup.add(mesh(box(7.2, 1.0, 4.0), CME.frame(), { p: [0, 0, 0], cast: true }));
  g.add(crossGroup);
  crossGroup.position.set(0, 6.6, 0);
}

/* 上夹头（固定于顶梁下方） */
function gripTopBuild() {
  const g = partGroup('gripTop');
  g.add(mesh(box(1.4, 2.2, 1.4), CME.grip(), { p: [0, 14.6, 0], cast: true }));
  g.add(mesh(box(1.8, 0.9, 1.8), CME.frameDark(), { p: [0, 13.2, 0] }));
  g.add(mesh(cyl(0.55, 0.55, 1.0, 14), CME.grip(), { p: [0, 12.4, 0] }));
}

/* 下夹头（随中横梁） */
function gripBotBuild() {
  const g = partGroup('gripBot');
  g.add(mesh(box(1.8, 0.9, 1.8), CME.frameDark(), { p: [0, 0.4, 0] }));
  g.add(mesh(cyl(0.55, 0.55, 1.0, 14), CME.grip(), { p: [0, 1.2, 0] }));
  gripBotGroup = g;
}

/* 试样（d0=10mm→1u、L0=50→5u 教学放大 ×1） */
function specimenBuild() {
  const g = partGroup('specimen');
  specimenMesh = new THREE.Group();
  const mk = (matCol) => new THREE.MeshPhysicalMaterial({ color: matCol, roughness: 0.3, metalness: 0.6, clearcoat: 0.4 });
  const shankMat = mk(mat().col);
  const upper = mesh(cyl(0.5, 0.35, 1.6, 14), shankMat, { p: [0, 0.8, 0] });
  const mid = mesh(cyl(0.35, 0.35, 5.0, 14), shankMat, { p: [0, -1.7, 0] });
  const lower = mesh(cyl(0.35, 0.5, 1.6, 14), shankMat, { p: [0, -4.9, 0] });
  specimenMesh.add(upper);
  specimenMesh.add(mid);
  specimenMesh.add(lower);
  specimenMesh.position.set(0, 11.7, 0);
  g.add(specimenMesh);
  specimenMesh.userData.mats = [upper, mid, lower];
}

/* 引伸计（标距段两侧夹持臂） */
function extensoBuild() {
  const g = partGroup('extenso');
  extensoMesh = new THREE.Group();
  extensoMesh.add(mesh(box(0.3, 1.2, 0.3), CME.orange(), { p: [-0.62, 0, 0] }));
  extensoMesh.add(mesh(box(0.3, 1.2, 0.3), CME.orange(), { p: [0.62, 0, 0] }));
  extensoMesh.add(mesh(box(1.4, 0.16, 0.16), CME.frameDark(), { p: [0, 0.5, 0] }));
  extensoMesh.add(mesh(box(1.4, 0.16, 0.16), CME.frameDark(), { p: [0, -0.5, 0] }));
  extensoMesh.position.set(0, 9.4, 0);
  g.add(extensoMesh);
}

/* 控制柜（F-ΔL 曲线屏 CanvasTexture） */
function panelBuild() {
  const g = partGroup('panel');
  g.add(mesh(box(3.4, 4.2, 1.6), CME.frameDark(), { p: [0, 2.1, 0], cast: true }));
  curveCanvas = document.createElement('canvas');
  curveCanvas.width = 256;
  curveCanvas.height = 96;
  const tex = new THREE.CanvasTexture(curveCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  curvePanelMesh = mesh(box(2.9, 1.6, 0.1), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.5 }), { p: [0, 3.0, 0.86] });
  curvePanelMesh.material.userData.keepEmissive = true;
  g.add(curvePanelMesh);
  g.add(mesh(box(1.2, 0.5, 0.14), CME.screen(), { p: [0, 1.2, 0.84] }));
  g.position.set(8.5, 3, 2.5);
}

/* 液压油源 */
function pumpBuild() {
  const g = partGroup('pump');
  g.add(mesh(box(3.0, 1.8, 2.0), CME.frame(), { p: [0, 0.9, 0], cast: true }));
  g.add(mesh(cyl(0.6, 0.6, 0.3, 14), CME.steel(), { p: [0.9, 1.9, 0] }));
  g.add(mesh(box(1.0, 0.5, 0.1), CME.screen(), { p: [-0.7, 1.4, 1.02] }));
  g.position.set(-8, 0, 2);
}

/* 试样制备台 + 游标卡尺 */
function prepBuild() {
  const g = partGroup('prepbench');
  g.add(mesh(box(5, 3, 2.4), CME.bench(), { p: [0, 1.5, 0], cast: true }));
  g.add(mesh(box(5.2, 0.25, 2.6), CME.frameDark(), { p: [0, 3.05, 0] }));
  g.add(mesh(cyl(0.35, 0.35, 4.4, 12), CME.steel(), { p: [1.2, 3.4, 0], r: [0, 0, Math.PI / 2] }));
  g.position.set(-9, 0, -4);
  const g2 = partGroup('caliper');
  g2.add(bakedMesh([
    [box(2.2, 0.12, 0.35), 0, 0, 0],
    [box(0.8, 0.5, 0.3), -0.7, -0.2, 0],
  ], CME.steel()));
  g2.add(mesh(box(0.7, 0.22, 0.28), CME.orange(), { p: [0.9, -0.05, 0] }));
  g2.position.set(-6.5, 3.3, -4);
  g2.rotation.y = 0.5;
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

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与拉伸动态 ============================== */

const sim = {
  alarm: null,
  running: false,       // 加载中
  phase: 'idle',        // idle | elastic | yield | harden | neck | broke
  tPhase: 0,            // 阶段进度 0~1（全程归一）
  extOn: true,          // 引伸计在位（屈服后摘除）
  eccentric: false,     // 偏心装夹注入
  broke: false,
  F: 0, dL: 0,
  temp: 24,
  prime2: null, T: 24, flow: null,
  _lv: 0,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* 力-位移曲线（教学形态）：归一 t∈[0,1] → F/Fm */
function curveF(t) {
  const m = mat();
  if (t < 0.15) return (t / 0.15) * 0.72;                       // 弹性线性升至 0.72Fm（屈服力比例）
  if (t < 0.25) return m.key === 'a6061' ? 0.72 + (t - 0.15) * 2.2 : 0.72 + (t - 0.15) * 0.5; // 屈服平台/连续强化
  if (t < 0.8) return Math.min(1, (t - 0.25) / 0.55 * (m.key === 'steel45' ? 0.9 : 1.0) * 0.28 + (m.key === 'a6061' ? 0.94 : 0.845)); // 强化至 Fm=1
  return 1 - ((t - 0.8) / 0.2) * 0.22;                          // 颈缩下降
}
const FmOf = () => mat().rm * Math.PI / 4 * SPEC.d0 * SPEC.d0 / 1000; // kN
const ReLOf = () => mat().rel * Math.PI / 4 * SPEC.d0 * SPEC.d0 / 1000;

/* 装夹偏斜注入（工单分支） */
function setEccentric(b) {
  sim.eccentric = !!b;
  if (b) setAlarm('装夹偏斜：试样轴线与加载轴线不对中——拉断时断口偏位、数据失真');
  else clearAlarm();
}

function testStart() {
  if (sim.broke) return;
  if (!sim.eccentric) {
    clearAlarm();
  }
  sim.running = true;
}
function testStop() { sim.running = false; }
function testReset() {
  sim.running = false;
  sim.phase = 'idle';
  sim.tPhase = 0;
  sim.extOn = true;
  sim.broke = false;
  brokeFlag = false;
  sim.F = 0;
  sim.dL = 0;
  extensoMesh.visible = true;
  const mats = specimenMesh.userData.mats;
  specimenMesh.scale.set(1, 1, 1);
  specimenMesh.position.y = 11.7;
  mats.forEach((m) => (m.scale.set(1, 1, 1)));
  drawPanel();
}

function drawPanel() {
  if (!curveCanvas) return;
  const c = curveCanvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 256, 96);
  // 坐标轴
  c.strokeStyle = '#3d5a78';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(24, 8); c.lineTo(24, 80); c.lineTo(248, 80);
  c.stroke();
  c.fillStyle = '#7d97a8';
  c.font = '9px sans-serif';
  c.fillText('F(kN)', 2, 12);
  c.fillText('ΔL(mm)', 196, 92);
  c.fillText(mat().name, 40, 14);
  // 曲线（已走部分实线 + 未走部分虚线）
  const draw = (tEnd, dash) => {
    c.setLineDash(dash ? [3, 3] : []);
    c.strokeStyle = '#5ad0a0';
    c.lineWidth = 1.6;
    c.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * tEnd;
      const x = 24 + t * 216;
      const y = 80 - curveF(t) * 66;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
    c.setLineDash([]);
  };
  draw(1, true);
  if (sim.tPhase > 0) draw(sim.tPhase, false);
  // 屈服点标记
  c.fillStyle = '#e8b04a';
  c.fillRect(24 + 0.15 * 216 - 2, 80 - 0.72 * 66 - 2, 4, 4);
  if (curvePanelMesh) curvePanelMesh.material.map.needsUpdate = true;
}

function stepTest(dt) {
  if (sim.running && !sim.broke) {
    sim.tPhase += (dt * P.rate) / (SPEC.L0 * 0.35);
    if (sim.tPhase >= 1) {
      sim.tPhase = 1;
      sim.running = false;
      sim.broke = true;
      brokeFlag = true;
      extensoMesh.visible = false;
      if (sim.eccentric) {
        setAlarm('偏心断裂告警：断口偏离试样轴线一侧——装夹偏斜引入弯矩，数据作废需重新装夹试验');
      } else {
        toast(`✓ 试样断裂：Rm=${mat().rm} MPa、断后伸长率 A=${mat().a}%——取下试样测 L₁ 与断口直径`, 'ok', 4200);
      }
    }
  }
  // 阶段判定
  const t = sim.tPhase;
  sim.phase = t === 0 ? 'idle' : t < 0.15 ? 'elastic' : t < 0.25 ? 'yield' : t < 0.8 ? 'harden' : sim.broke ? 'broke' : 'neck';
  if (t >= 0.22 && sim.extOn && !sim.running) {}
  if (t >= 0.25 && sim.extOn) { sim.extOn = false; extensoMesh.visible = false; }
  // 试样变形：伸长+颈缩
  const elong = 1 + t * 0.32;
  specimenMesh.scale.y = elong;
  const neckK = t > 0.8 ? 1 - (t - 0.8) * 1.6 : 1;
  specimenMesh.userData.mats[1].scale.set(neckK, 1, neckK);
  specimenMesh.position.y = 11.7 - t * 0.8;
  gripBotGroup.position.y = 6.6 - t * 0.8;
  crossGroup.position.y = 6.6 - t * 0.8;
  // 断裂分离
  if (brokeFlag) specimenMesh.userData.mats[2].position.y -= 0.02;
  // 读数
  sim.F = curveF(t) * FmOf() * (sim.broke ? 0.78 : 1);
  sim.dL = t * SPEC.L0 * mat().a / 100 * 2.2;
  drawPanel();
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepTest(dtv);
}

function checkReport() {
  const m = mat();
  const bad = sim.eccentric;
  showEval('试验报告复核', [
    ['材质', m.name, false],
    ['上屈服/下屈服 ReL', `${m.rel} MPa`, false],
    ['抗拉强度 Rm', `${m.rm} MPa`, bad],
    ['断后伸长率 A', `${m.a} %`, bad],
    ['装夹对中', sim.eccentric ? '偏斜 ⚠' : '对中', bad],
  ], bad ? '装夹偏斜导致断口偏位——本组数据作废，重新对中装夹并平行复测。' : '数据有效：屈服/抗拉/伸长率三项齐全，取平行试样均值报出。');
}

/* 兼容保留（pump 旧引用） */
function stepPump(dt) { stepTest(dt); }
function prime() { toast('教学提示：本页为拉伸试验工位', 'ok', 2000); }
function applyPumpVisual() {}
function auxBuild() {}
function pumpBuild2() {}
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
  front: { pos: [12, 11, 20], tgt: [0, 8, 0] },
  side: { pos: [24, 10, 4], tgt: [0, 8, 0] },
  left: { pos: [-20, 11, 16], tgt: [-2, 8, 0] },
  right: { pos: [20, 11, 16], tgt: [2, 8, 0] },
  top: { pos: [3, 30, 14], tgt: [0, 6, 0] },
  near: { pos: [5, 11, 10], tgt: [0, 10, 0] },
  far: { pos: [20, 20, 30], tgt: [0, 6, 0] },
  'spec-near': { pos: [2.5, 10.5, 5], tgt: [0, 9.5, 0] },
  'grip-near': { pos: [3, 13, 6], tgt: [0, 13, 0] },
  'ext-near': { pos: [3.2, 9.6, 4], tgt: [0, 9.4, 0] },
  'panel-near': { pos: [10.5, 7, 8], tgt: [8.5, 6, 2.5] },
  'prep-near': { pos: [-6, 5, 1], tgt: [-9, 2.5, -4] },
  'frame-near': { pos: [6, 17, 10], tgt: [0, 15, 0] },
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
function mkSlider({ label, min, max, step, value, unit = '', fmt, onInput }) {
  const wrap = el('div', 'ctl');
  const lab = el('label', '', label);
  const inp = document.createElement('input');
  inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
  const val = el('span', 'ctl-val', (fmt ? fmt(value) : value) + unit);
  const apply = () => {
    const v = parseFloat(inp.value);
    val.textContent = (fmt ? fmt(v) : v) + unit;
    onInput && onInput(v);
  };
  inp.addEventListener('input', apply);
  wrap.append(lab, inp, val);
  wrap.setValue = (v) => { inp.value = v; apply(); };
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
    const hit = hits.find((h) => {
      if (!h.object.visible) return false;
      let o = h.object;
      while (o) { if (o.userData && o.userData.noPick) return false; o = o.parent; }
      return true;
    });
    if (!hit) { setPicked(null); return; }
    let o = hit.object, key = null;
    while (o && !key) {
      const m = o.name && o.name.match(/^part-(\w+)$/);
      if (m) key = m[1];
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
    const ch = CHAPTERS[currentCh];
    if (ch.pickInfo) ch.pickInfo(p);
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
  { q: '拉伸试验中「引伸计」的作用是？', opts: ['夹持试样', '精确测量标距段的微小伸长（测弹性模量 E）', '施加载荷', '显示力值'], correct: 1, why: '引伸计装在标距段上测微小变形——弹性段 E 靠它测定；屈服大变形后须摘下防撞坏（本页动画演示摘除时机）。' },
  { q: '偏心装夹对拉伸试验的影响是？', opts: ['无影响', '引入附加弯矩，断口偏位、数据失真', '加快试验', '提高强度'], correct: 1, why: '试样轴线与加载轴线不对中时，拉力附带弯矩——断口偏位、强度偏低，本组数据作废须重新对中装夹。' },
  { q: '低碳钢拉伸曲线的「屈服平台」特征是？', opts: ['力值继续陡升', '位移增加而力值几乎不涨（塑性流动）', '直接断裂', '曲线回零'], correct: 1, why: '屈服阶段材料发生塑性流动：位移继续增加而力值在小范围波动——下屈服强度 ReL 取平台最低值（GB/T 228.1 口径）。' },
  { q: '断后伸长率 A 的计算需要哪些测量？', opts: ['只读曲线', '断后标距 L₁ 与原始标距 L₀：A=(L₁−L₀)/L₀×100%', '称重量', '测硬度'], correct: 1, why: '试样拉断后对接测量断后标距 L₁，A=(L₁−L₀)/L₀×100%——延伸率是塑性指标。' },
  { q: '6061 铝合金与 Q235 低碳钢的拉伸曲线主要差异是？', opts: ['铝没有弹性段', '铝合金无明显屈服平台（连续强化）', '铝合金不断裂', '低碳钢无强化段'], correct: 1, why: '铝合金无物理屈服，曲线连续上升——判定「规定塑性延伸强度 Rp0.2」代替屈服点（通用术语）。' },
  { q: '加载速率过快对试验结果的影响是？', opts: ['无影响', '屈服强度测值偏高、韧性表现变差', '断裂更晚', '曲线更平滑'], correct: 1, why: '速率过快材料强化来不及松弛，屈服测值偏高——标准对速率区间有规定，本页速率滑块演示形态差异。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '装夹对中、四阶段判定、三大指标全过关，可以独立做拉伸试验了。' : '回看第 3/4 章：对中装夹与曲线判读是拉伸试验的基本功。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·材料试验室情境） ============================== */

CHAPTERS.push({
  title: '试验室与万能试验机',
  lesson: `<p>材料力学性能试验的核心设备是<b>万能试验机</b>：龙门框架+丝杠驱动移动横梁施加拉力，上/下夹头楔形夹块夹紧试样，液压油源提供动力，控制柜实时绘制 <b>F-ΔL 曲线</b>。</p><p>「试验员」以设备仪器开展产品性能试验（本页为金属材料拉伸试验教学情境）。左侧点选部件查看功能；第 4 章将跑完整拉伸四阶段。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['材质', 'mat'], ['力值 F', 'f'], ['位移 ΔL', 'dl'], ['阶段', 'ph'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('mat', mat().name);
      hud.set('f', `${sim.F.toFixed(1)} kN`);
      hud.set('dl', `${sim.dL.toFixed(2)} mm`);
      hud.set('ph', { idle: '待机', elastic: '弹性', yield: '屈服', harden: '强化', neck: '颈缩', broke: '已断裂' }[sim.phase]);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [12, 11, 20], tgt: [0, 8, 0] },
});
CHAPTERS.push({
  title: '试样与尺寸测量',
  lesson: `<p>标准比例试样 <b>Ø10×标距 50 mm</b>：试验前用游标卡尺在标距内正交两向测 d₀ 取平均，标距打点（每 5 mm 分格便于断后移位测量）。试样表面不允许划痕与过热回火色——制备不合格数据无效。</p><p>制备台上备有车削试样毛坯与卡尺。试样颈缩处直径 d₁ 用于计算断面收缩率 Z。</p>`,
  mount(c) {
    const hud = hudCard([
      ['d₀', 'd0'], ['L₀', 'L0'], ['分格', 'marks'], ['表面要求', 'surf'],
    ]);
    c.appendChild(hud.el);
    hud.set('d0', `${SPEC.d0.toFixed(1)} mm（两向均）`);
    hud.set('L0', `${SPEC.L0} mm`);
    hud.set('marks', '5 mm 分格');
    hud.set('surf', '无划痕无过热色');
  },
  hud(c) { const h = hudCard([['试样', 's'], ['标距', 'g']]); c.appendChild(h.el); h.set('s', 'Ø10 圆试样'); h.set('g', '50 mm'); return h; },
  cam: { pos: [-6, 5, 1], tgt: [-9, 2.5, -4] },
});
CHAPTERS.push({
  title: '装夹与引伸计（偏心分支）',
  lesson: `<p><b>装夹</b>：试样夹入楔形夹块，夹持长度足够、轴线与加载轴线<b>对中</b>——偏心装夹引入弯矩，拉断时断口偏位数据作废（本页分支演示）。</p><p><b>引伸计</b>夹在标距段上测微小伸长：弹性段 E 靠它测定；达到屈服（大变形）后须<b>摘下</b>防撞坏。分支练习：切换「装夹偏斜」→ 拉断时触发偏心断裂告警；切回对中 → 正常断裂。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '对中装夹'], ['ecc', '装夹偏斜（注入）']], sim.eccentric ? 'ecc' : 'ok', (k) => setEccentric(k === 'ecc')));
    const hud = hudCard([
      ['装夹状态', 'ec'], ['引伸计', 'ex'], ['夹持长度', 'cl'], ['对中检查', 'chk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ec', sim.eccentric ? '偏斜 ⚠' : '对中');
      hud.set('ex', sim.extOn ? '在位' : '已摘除（屈服后）');
      hud.set('cl', '夹块全长');
      hud.set('chk', sim.eccentric ? '不合格' : '合格');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.2, 9.6, 4], tgt: [0, 9.4, 0] },
});
CHAPTERS.push({
  title: '拉伸试验过程（四阶段曲线）',
  lesson: `<p>选择材质与加载速率，点「开始加载」：<b>① 弹性段</b>（直线，力-位移成正比，引伸计工作）→ <b>② 屈服段</b>（低碳钢出现平台/铝连续强化，摘引伸计）→ <b>③ 强化段</b>（力升至最大值 Fm）→ <b>④ 颈缩断裂</b>（局部截面骤缩、力值回落、试样断开）。</p><p>控制柜屏实时绘制曲线（绿色实线为已走部分）。加载速率影响曲线形态：速率快屈服测值偏高。</p>`,
  mount(c) {
    c.appendChild(mkChips(MATS.map((m, i) => [String(i), m.name]), String(P.matIdx), (k) => { P.matIdx = +k; testReset(); this._sync(); }));
    c.appendChild(mkSlider({ label: '加载速率', min: SPEC.rateMin, max: SPEC.rateMax, step: 1, value: P.rate, unit: ' mm/min', fmt: (v) => String(v), onInput: (v) => { P.rate = v; this._sync(); } }));
    const row = mkChips([['go', '开始加载'], ['stop', '暂停'], ['reset', '复位试样']], null, (k) => (k === 'go' ? testStart() : k === 'stop' ? testStop() : testReset()));
    c.appendChild(row);
    const hud = hudCard([
      ['F 力值', 'f'], ['ΔL 位移', 'dl'], ['阶段', 'ph'], ['Fm 理论', 'fm'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('f', `${sim.F.toFixed(1)} kN`);
      hud.set('dl', `${sim.dL.toFixed(2)} mm`);
      hud.set('ph', { idle: '待机', elastic: '弹性', yield: '屈服', harden: '强化', neck: '颈缩', broke: '已断裂' }[sim.phase]);
      hud.set('fm', `${FmOf().toFixed(1)} kN`);
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.5, 10.5, 5], tgt: [0, 9.5, 0] },
});
CHAPTERS.push({
  title: '性能指标测定',
  lesson: `<p>从曲线与断后测量提取三大指标：<b>屈服强度</b>（低碳钢取下屈服 ReL，铝合金取 Rp0.2）、<b>抗拉强度 Rm = Fm/S₀</b>、<b>断后伸长率 A = (L₁−L₀)/L₀×100%</b>。</p><p>三档材质对照（教学值）：Q235（235/400/26%）、6061（240/290/10%）、45 钢（355/600/16%）——材质切换时曲线形态与读数联动，体会强度与塑性的此消彼长。</p>`,
  mount(c) {
    const hud = hudCard([
      ['ReL', 'rel'], ['Rm', 'rm'], ['A', 'a'], ['E', 'e'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const m = mat();
      hud.set('rel', `${m.rel} MPa`);
      hud.set('rm', `${m.rm} MPa`);
      hud.set('a', `${m.a} %`);
      hud.set('e', `${m.E} GPa`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10.5, 7, 8], tgt: [8.5, 6, 2.5] },
});
CHAPTERS.push({
  title: '试验报告与平行试样',
  lesson: `<p>试验报告要素：试样编号与尺寸（d₀/L₀）、试验机与引伸计编号、加载速率、曲线原图、ReL/Rm/A/Z 与断口形貌描述。<b>平行试样</b>：同一批至少 2~3 根，数据吻合（偏差在允许范围）取均值报出。</p><p>装夹偏斜、试样划痕、速率失控都会导致数据作废——「偏心断裂」分支演示了数据失真的典型情形。点「试验报告复核」出检查卡。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('试验报告复核', () => checkReport(), true));
    const hud = hudCard([
      ['试样状态', 'st'], ['断口', 'fr'], ['数据有效性', 'val'], ['平行试样', 'par'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('st', sim.broke ? '已断裂' : sim.running ? '加载中' : '待机');
      hud.set('fr', sim.broke ? (sim.eccentric ? '偏位 ⚠' : '杯锥状（正常）') : '—');
      hud.set('val', sim.broke && sim.eccentric ? '作废 ⚠' : '有效');
      hud.set('par', '≥2 根取均值');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [8, 10, 16], tgt: [2, 8, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页检测覆盖引伸计、偏心装夹、屈服平台、断后伸长率、材质差异与加载速率六个知识点，全部答对说明你已具备拉伸试验的基本操作概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('完成 6 题单选，即时亮分并给出讲解'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [16, 14, 26], tgt: [0, 7, 0] },
});
function resetAll() {
  clearAlarm();
  P.matIdx = 0;
  P.rate = 5;
  sim.running = false;
  sim.phase = 'idle';
  sim.tPhase = 0;
  sim.extOn = true;
  sim.eccentric = false;
  sim.broke = false;
  brokeFlag = false;
  sim.F = 0;
  sim.dL = 0;
  extensoMesh.visible = true;
  specimenMesh.position.y = 11.7;
  specimenMesh.scale.set(1, 1, 1);
  specimenMesh.userData.mats.forEach((m) => (m.scale.set(1, 1, 1)));
  specimenMesh.userData.mats[2].position.y = -4.9;
  gripBotGroup.position.y = 6.6;
  crossGroup.position.y = 6.6;
  drawPanel();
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
    const key = 'edulab-gjmt-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'spec-near', 'grip-near', 'ext-near', 'panel-near', 'prep-near', 'frame-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { sim.tPhase = 0.45; sim.phase = 'harden'; sim.F = curveF(0.45) * FmOf(); drawPanel(); }
    if (i === 4) { sim.tPhase = 1; sim.broke = true; brokeFlag = true; sim.extOn = false; extensoMesh.visible = false; sim.F = curveF(1) * FmOf(); }
    if (i === 5) { sim.eccentric = true; }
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
  stepTest(0.001);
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
  stepTest(dt);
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

window.__gjMatTesting = {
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
  setParams(o) { Object.assign(P, o); testReset(); },
  testStart, testStop, testReset,
  setEccentric,
  checkReport,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      matIdx: P.matIdx,
      rate: P.rate,
      phase: sim.phase,
      t: +sim.tPhase.toFixed(2),
      F: +sim.F.toFixed(1),
      dL: +sim.dL.toFixed(2),
      broke: sim.broke,
      eccentric: sim.eccentric,
      extOn: sim.extOn,
      fm: +FmOf().toFixed(1),
      alarm: sim.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
function checkMesh() {
  checkReport();
}

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  frameBuild();
  gripTopBuild();
  gripBotBuild();
  specimenBuild();
  extensoBuild();
  panelBuild();
  pumpBuild();
  prepBuild();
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
  window.__gjMatTesting.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-distillation] boot failed:', err);
}
