/* EduLab · 工匠学院 lab-gj-cnc-mill-macro.js — 数控铣床宏程序三维互动实训（数控铣工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为数控铣床宏程序工位重建）。
   培训依据：《数控铣工国家职业标准》，来源：人力资源社会保障部颁布
     （宏程序编程与铣削属数控铣工编程能力要求·教学口径；不编造标准条目号，术语为数控铣工通用词）；
     页面读数为教学口径演示值（宏参数按铣削工艺常识简化，非真实系统参数表）。
   教学核心：数控铣床宏程序工位（龙门架/立式主轴/圆柱铣刀/工作台/板料工件（顶面正弦曲线槽轨迹线）/宏程序屏）+
     铣刀沿轨迹往复铣削动画（主轴旋转+轨迹跟随）+ 教学式联动（正弦曲线槽 y = A×sin(2π×x/λ)，λ=120 mm）：
     幅值 A 2~10 mm → 槽轨迹起伏形态联动（TubeGeometry 轨迹线重建）；
     步进 Δ 0.5~5° → 折线段密度 N = 360/Δ 联动（Δ 越小轨迹越贴合理论曲线，加工时间越长 t = N×0.02 min）；
     除零保护分支双向（Δ=0 → 「#33 = 360/Δ 除零保护触发」程序停机告警 / Δ 回窗 → 清警恢复）。
   教学参数：幅值 A 2~10 mm（标称 5）；步进 Δ 0.5~5°（标称 2，0 触发除零保护）。
   教学夸大：轨迹/槽的正弦起伏按 1.8 倍放大呈现（页面已注明教学示意），数值读数仍按真实公式。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|spindle-near|track-near|macro-near|table-near|ch1..ch8[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m（工件区按 mm 标注教学）
const SPEC = {
  aMin: 2, aMax: 10, aNom: 5,        // 槽幅值 A mm（标称 5）
  stMin: 0.5, stMax: 5, stNom: 2,    // 步进 Δ 度（标称 2；0 触发除零保护）
  lambda: 120,                       // 正弦周期 λ mm
  len: 240,                          // 槽长 mm
};

const P = { a: SPEC.aNom, st: SPEC.stNom, run: false };
const state = { alarm: null };

// 折线段数（教学式）：N = 360 / Δ（Δ=0 触发除零保护）
const calcN = () => (P.st > 0 ? Math.round(360 / P.st) : 0);
// 铣削时间（教学式）：t = N × 0.02 min
const calcT = () => (P.st > 0 ? +(calcN() * 0.02).toFixed(2) : 0);
// 轨迹 y（mm）：y = A×sin(2π×x/λ)
const trackY = (xmm) => P.a * Math.sin((2 * Math.PI * xmm) / SPEC.lambda);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 数控铣床宏程序工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  frame: () => stdMat(0x3a6a8f, 0.55, 0.4),
  frameD: () => stdMat(0x2b3238, 0.55, 0.4),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  table: () => stdMat(0x5a6470, 0.45, 0.6),
  tableTop: () => stdMat(0x7a848e, 0.35, 0.75),
  work: () => stdMat(0xc8b89a, 0.45, 0.5),
  slot: () => stdMat(0x4a4f58, 0.6, 0.3),
  track: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x37c4e8, emissive: 0x0a4a5a, emissiveIntensity: 0.9, roughness: 0.4 });
    m.userData.keepEmissive = true;
    return m;
  },
  spindle: () => stdMat(0x9a4a3a, 0.5, 0.55),
  tool: () => stdMat(0x3a4a58, 0.25, 0.8),
  panelBody: () => stdMat(0x2b3238, 0.6, 0.3),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampR: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 });
    m.userData.keepEmissive = true;
    return m;
  },
  lampG: () => stdMat(0x37c46f, 0.4, 0),
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  chip: () => stdMat(0xd8b53a, 0.5, 0.4),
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
  { key: 'frame', name: '龙门架', anchor: [-1.05, 1.35, 0], desc: '龙门式框架支承主轴箱：立柱+横梁是主轴 Z 向与 Y 向运动的导向基础——宏程序轨迹的几何精度最终由机械导轨保证。' },
  { key: 'spindle', name: '立式主轴头', anchor: [0, 1.45, 0], desc: '主轴头装夹圆柱铣刀并沿横梁移动：宏程序逐段给出 X/Y 目标点，主轴头插补到位——本页铣刀沿正弦轨迹往复演示。' },
  { key: 'tool', name: '圆柱铣刀（φ8）', anchor: [0, 1.18, 0], desc: 'φ8 键槽铣刀铣削曲线槽：刀具半径影响槽宽不影响中心轨迹——宏程序按刀心编程，粗精分开留余量。' },
  { key: 'table', name: '工作台', anchor: [0, 0.72, 0], desc: '工作台面装夹板料工件（压板+螺栓）：宏程序加工前须对刀建立工件坐标系——X/Y 零点取工件左下角（教学口径）。' },
  { key: 'work', name: '板料工件（240×120）', anchor: [0, 0.86, 0], desc: '240×120 mm 铝板：顶面铣正弦曲线槽——y = A×sin(2π×x/λ)（λ=120 mm），幅值 A 由宏变量 #2 控制（本页滑块联动）。' },
  { key: 'track', name: '曲线槽轨迹线', anchor: [0.3, 0.93, 0], desc: '蓝色发光轨迹线即刀心路径：步进 Δ 越小、折线段数 N=360/Δ 越多，轨迹越贴合理论正弦曲线——本页 Δ 滑块联动轨迹重建。' },
  { key: 'macro', name: '宏程序屏（变量表）', anchor: [-0.3, 2.2, 0.35], desc: '宏程序变量表：#1=角度（0→360 步进 Δ）、#2=幅值 A、#33=360/Δ 换算系数——Δ=0 时 #33 除零，系统保护停机（本页分支）。' },
  { key: 'clamp', name: '压板夹具', anchor: [-0.55, 0.92, 0.32], desc: '压板+T 型螺栓夹紧工件：铣削力会把未夹紧的工件顶移——薄板件四角压紧、垫铁找平后再对刀。' },
  { key: 'panel', name: '告警灯柱', anchor: [1.55, 1.35, -1.1], desc: '三色灯柱：绿=程序运行正常、红=除零保护/报警停机——宏调试期间红灯即停止送刀排查变量。' },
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
machine.name = 'cnc-mill-macro';

let spindleGroup = null;   // 主轴头+铣刀（轨迹跟随）
let toolMesh = null;       // 铣刀（旋转）
let trackMesh = null;      // 轨迹线（重建）
let slotMesh = null;       // 已铣槽暗色 Tube（重建）
let lampRed = null;
let screenMesh = null;
let chips = [];            // 切屑粒子
let chipT = 0;
let trackPts = 0;          // 轨迹折线段数（联动断言用）

// 工件坐标系映射：工件中心 (0, 0.86, 0)，工件 240mm 长 → 0.8m 宽（X）、120mm → 0.4m（Z）
const W_X0 = -0.4, W_Z0 = -0.2, W_W = 0.8, W_D = 0.4;
const mmX = (xmm) => W_X0 + (xmm / 240) * W_W;
const mmZ = (ymm) => W_Z0 + (ymm / 120) * W_D;

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 16), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(5.5, 0.02, 4.2), CM.zone(), { p: [0, 0.02, 0] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -8.2], recv: true }));
}

function frameBuild() {
  const g = partGroup(machine, 'frame');
  g.add(mesh(box(0.28, 2.3, 0.5), CM.frame(), { p: [-1.05, 1.15, 0], cast: true, name: 'part-frame' }));
  g.add(mesh(box(0.28, 2.3, 0.5), CM.frame(), { p: [1.05, 1.15, 0], cast: true, name: 'part-frame' }));
  g.add(mesh(box(2.38, 0.3, 0.5), CM.frame(), { p: [0, 2.2, 0], cast: true, name: 'part-frame' }));
  g.add(mesh(box(2.0, 0.06, 0.16), CM.steelD(), { p: [0, 1.78, 0] }));
}

function tableBuild() {
  const g = partGroup(machine, 'table');
  g.add(mesh(box(1.7, 0.16, 1.0), CM.table(), { p: [0, 0.62, 0], cast: true, name: 'part-table' }));
  g.add(mesh(box(1.6, 0.05, 0.94), CM.tableTop(), { p: [0, 0.73, 0], name: 'part-table' }));
  for (const [x, z] of [[-0.7, -0.4], [0.7, -0.4], [-0.7, 0.4], [0.7, 0.4]]) {
    g.add(mesh(box(0.14, 0.5, 0.14), CM.frameD(), { p: [x, 0.31, z] }));
  }
}

function workBuild() {
  const g = partGroup(machine, 'work');
  g.add(mesh(box(W_W, 0.09, W_D), CM.work(), { p: [0, 0.80, 0], cast: true, name: 'part-work' }));
  // 「已铣槽」暗色 Tube 沿轨迹（随幅值/步进与轨迹线同步重建，rebuildTrack 内处理）
  // 压板夹具
  const gc = partGroup(machine, 'clamp');
  for (const [x, z] of [[-0.42, -0.28], [0.42, -0.28], [-0.42, 0.28], [0.42, 0.28]]) {
    gc.add(mesh(box(0.16, 0.03, 0.07), CM.steelD(), { p: [x, 0.865, z], r: [0, z > 0 ? 0.12 : -0.12, 0], name: 'part-clamp' }));
    gc.add(mesh(cyl(0.012, 0.012, 0.1, 8), CM.steel(), { p: [x, 0.93, z] }));
    gc.add(mesh(box(0.05, 0.04, 0.1), CM.frameD(), { p: [x, 0.95, z] }));
  }
}

function trackBuild() {
  const g = partGroup(machine, 'track');
  rebuildTrack(g);
}

function rebuildTrack(parent) {
  if (trackMesh) {
    trackMesh.parent.remove(trackMesh);
    trackMesh.geometry.dispose();
    trackMesh = null;
  }
  if (slotMesh) {
    slotMesh.parent.remove(slotMesh);
    slotMesh.geometry.dispose();
    slotMesh = null;
  }
  const pts = [];
  const n = Math.max(12, Math.min(200, calcN()));
  for (let i = 0; i <= n; i++) {
    const xmm = (i / n) * SPEC.len;
    pts.push(new THREE.Vector3(mmX(xmm), 0.872, mmZ(trackY(xmm) * 1.8))); // 起伏 1.8 倍教学夸大（页面已注明）
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  trackMesh = mesh(new THREE.TubeGeometry(curve, Math.min(180, n * 2), 0.008, 8), CM.track(), { name: 'part-track' });
  trackPts = pts.length;
  (parent || machine).add(trackMesh);
  // 已铣槽：同轨迹略低、略粗的暗色 Tube
  const pts2 = pts.map((v) => new THREE.Vector3(v.x, 0.858, v.z));
  slotMesh = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), Math.min(180, n * 2), 0.012, 8), CM.slot(), { name: 'part-work' });
  (parent || machine).add(slotMesh);
  // 重建后重绑点选高亮注册表（旧 Tube 已 dispose，objs 里留旧引用会高亮落空）
  for (const key of ['track', 'work']) {
    const p = PARTS.find((q) => q.key === key);
    if (p) { p.objs = []; machine.traverse((o) => { if (o.name === 'part-' + key) p.objs.push(o); }); }
  }
}

function spindleBuild() {
  const g = partGroup(machine, 'spindle');
  spindleGroup = new THREE.Group();
  // 滑座 + 主轴头
  spindleGroup.add(mesh(box(0.34, 0.34, 0.4), CM.frameD(), { p: [0, 1.56, 0], cast: true, name: 'part-spindle' }));
  spindleGroup.add(mesh(box(0.24, 0.3, 0.28), CM.spindle(), { p: [0, 1.28, 0], cast: true, name: 'part-spindle' }));
  // 铣刀（夹头+刃部）
  const tg = new THREE.Group();
  tg.position.set(0, 1.06, 0);
  tg.add(mesh(cyl(0.035, 0.035, 0.1, 14), CM.steel(), { name: 'part-tool' }));
  toolMesh = mesh(cyl(0.02, 0.02, 0.16, 12), CM.tool(), { p: [0, -0.12, 0], cast: true, name: 'part-tool' });
  tg.add(toolMesh);
  spindleGroup.add(tg);
  g.add(spindleGroup);
}

function panelBuild() {
  const g = partGroup(machine, 'macro');
  g.add(mesh(box(2.3, 1.35, 0.13), CM.panelBody(), { p: [-0.3, 2.2, 0.32], cast: true, name: 'part-macro' }));
  screenMesh = mesh(box(1.9, 1.02, 0.05), CM.screenFace(), { p: [-0.3, 2.2, 0.40] });
  g.add(screenMesh);
  // 告警灯柱
  const gp = partGroup(machine, 'panel');
  gp.add(mesh(box(0.08, 1.5, 0.08), CM.pole(), { p: [1.55, 0.75, -1.1] }));
  gp.add(mesh(cyl(0.08, 0.1, 0.14, 12), CM.lampG(), { p: [1.55, 1.56, -1.1] }));
  lampRed = mesh(cyl(0.08, 0.1, 0.14, 12), CM.lampR(), { p: [1.55, 1.72, -1.1] });
  gp.add(lampRed);
}

function chipsBuild() {
  for (let i = 0; i < 10; i++) {
    const c = mesh(box(0.02, 0.008, 0.02), CM.chip());
    c.visible = false;
    c.userData = { i };
    chips.push(c);
    machine.add(c);
  }
}
/* ============================== 状态与工艺动态 ============================== */

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 38px sans-serif';
  ctx.fillText(`#1 = 角度 0→360 步进 Δ`, 30, 76);
  ctx.fillText(`#2 = 幅值 A = ${P.a.toFixed(1)} mm`, 30, 134);
  ctx.fillText(`#33 = 360/Δ = ${P.st > 0 ? calcN() : '除零!'}`, 30, 192);
  ctx.fillText(`段数 N = ${P.st > 0 ? calcN() : '--'} · t = ${P.st > 0 ? calcT().toFixed(2) : '--'} min`, 30, 250);
  const bad = P.st <= 0;
  ctx.fillStyle = bad ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(bad ? '除零保护触发：程序停机' : `轨迹 y = A·sin(2πx/λ) 就绪`, 30, 316);
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  rebuildTrack();
  drawScreen();
  if (lampRed) lampRed.material.emissiveIntensity = (state.alarm || P.st <= 0) ? 1.3 : 0.3;
  hudRefresh();
}

function stepAnim(dt) {
  // 铣刀旋转 + 轨迹跟随（在窗内才走）
  if (P.st > 0) {
    chipT += dt;
    const speed = P.run ? 1.2 : 0.35;
    const ph = (chipT * speed) % 1;
    const xmm = ph * SPEC.len;
    if (spindleGroup) {
      spindleGroup.position.x = mmX(xmm);
      spindleGroup.position.z = mmZ(trackY(xmm) * 1.8) - 0.02;
    }
    if (toolMesh) toolMesh.rotation.y += dt * 9;
    // 切屑粒子（运行时飞溅）
    for (const c of chips) {
      if (P.run) {
        if (Math.random() < 0.06) {
          c.visible = true;
          c.userData.t = 0;
          c.position.set(spindleGroup.position.x + (Math.random() - 0.5) * 0.06, 1.1, spindleGroup.position.z + 0.02);
        }
        if (c.visible) {
          c.userData.t += dt;
          c.position.y -= dt * 0.6;
          if (c.userData.t > 0.5) c.visible = false;
        }
      } else c.visible = false;
    }
  }
}

function setLine(o) {
  Object.assign(P, o);
  // 除零保护分支（双向）：Δ=0 → 程序停机告警；回窗 → 清警
  if (P.st <= 0 && !state.alarm) {
    P.run = false;
    setAlarm('除零保护触发：#33 = 360/Δ 中 Δ = 0——宏程序保护停机；步进变量不能为零，改小步进或加下限保护语句');
  } else if (P.st > 0 && state.alarm && state.alarm.includes('除零')) {
    clearAlarm();
    toast('✓ 步进回窗（Δ=' + P.st.toFixed(1) + '°）：#33 = ' + calcN() + ' 计算正常，程序恢复', 'ok', 3400);
  }
  applyParams();
}

function setRun(r) {
  if (P.st <= 0 && r) {
    toast('⚠ 除零保护中：先恢复步进 Δ 再启动循环', 'warn', 3000);
    return;
  }
  P.run = r;
  toast(r ? '宏循环运行中：铣刀沿正弦轨迹逐段铣削（N=' + calcN() + ' 段）' : '循环暂停：主轴降速保持轨迹位', '', 3200);
}

function checkEval() {
  const bad = P.st <= 0 || state.alarm != null;
  showEval('宏程序复核（教学口径）', [
    ['幅值 A（#2）', `${P.a.toFixed(1)} mm`, false],
    ['步进 Δ', `${P.st.toFixed(1)}°`, P.st <= 0],
    ['#33 = 360/Δ', P.st > 0 ? `${calcN()}` : '除零 ⚠', P.st <= 0],
    ['折线段数 N', P.st > 0 ? `${calcN()} 段` : '--', false],
    ['铣削时间 t', P.st > 0 ? `${calcT().toFixed(2)} min` : '--', false],
    ['循环状态', P.run ? '运行中' : '暂停', false],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在除零保护告警——步进变量加下限保护（IF [#1 LT 0.5] THEN #1=0.5），恢复后重新对刀试切。' : '宏变量窗口正常——首件单段试切确认轨迹后再连打批量。');
}

function resetAll() {
  clearAlarm();
  P.a = SPEC.aNom; P.st = SPEC.stNom; P.run = false;
  chipT = 0;
  if (spindleGroup) { spindleGroup.position.x = 0; spindleGroup.position.z = -0.02; }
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
  front: { pos: [0, 1.8, 4.8], tgt: [0, 1.0, 0] },
  side: { pos: [3.8, 1.5, 1.8], tgt: [0, 1.0, 0] },
  left: { pos: [-3.6, 1.6, 2.4], tgt: [-0.5, 1.0, 0] },
  right: { pos: [3.6, 1.6, 2.4], tgt: [0.5, 1.0, 0] },
  top: { pos: [0, 4.4, 1.2], tgt: [0, 0.7, 0] },
  near: { pos: [0.8, 1.4, 2.0], tgt: [0.1, 0.9, 0] },
  far: { pos: [6.8, 4.0, 6.6], tgt: [0, 1.0, 0] },
  'spindle-near': { pos: [0.5, 1.7, 1.2], tgt: [0, 1.4, 0] },
  'track-near': { pos: [0.35, 1.35, 0.85], tgt: [0.25, 0.87, 0] },
  'macro-near': { pos: [-0.3, 2.2, 2.3], tgt: [-0.3, 2.2, 0.32] },
  'table-near': { pos: [-0.9, 1.5, 1.5], tgt: [-0.3, 0.82, 0.1] },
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
  { q: '宏程序的核心特征是？', opts: ['只能加工直线', '用变量与循环让同一程序适配不同参数（如 #2 控制幅值）', '必须手工逐段编程', '不能铣曲线'], correct: 1, why: '宏程序用 #变量+循环（本页 #1 角度步进、#2 幅值）让程序参数化：改幅值只改 #2，不用重写整段轨迹——这正是曲线族零件的高效编法。' },
  { q: '步进 Δ 从 5° 改为 0.5°，轨迹与节拍的变化是？', opts: ['轨迹更粗糙、更快', '轨迹更贴合理论曲线（N=360/Δ 增大）、加工时间变长', '没有变化', '幅值变大'], correct: 1, why: '段数 N = 360/Δ：Δ=5° → 72 段；Δ=0.5° → 720 段——折线更密更贴合曲线，但每段都要插补到位，节拍 t = N×0.02 变长（本页滑块联动）。' },
  { q: 'Δ = 0 时宏程序 #33 = 360/Δ 会发生什么？', opts: ['结果为 360', '结果为 0', '除零——数控系统保护性报错停机', '自动取 1'], correct: 1, why: '任何系统对除零都是保护性报错（本页除零保护分支）：成熟宏程序会加下限保护语句（IF [#1 LT 0.5] THEN #1=0.5）从源头防呆。' },
  { q: '正弦曲线槽的槽深波动由哪个宏变量控制？', opts: ['#33 换算系数', '#2 幅值 A——y = A·sin(2πx/λ) 的波峰谷高度', '刀具转速 S', '工作台行程'], correct: 1, why: '幅值 A 决定 y 的正负峰值（±A）：本页 A 滑块联动轨迹线形态——A 改变槽深波动，λ 改变疏密，两者是曲线槽的两个形状变量。' },
  { q: '宏程序首件调试的推荐方式是？', opts: ['直接批量加工', '单段试切——逐段确认轨迹与深度后再连打', '提高转速跳过验证', '换毛坯重试'], correct: 1, why: '宏程序变量多、逻辑复杂，首件必须单段（本页复核口径）：确认每段轨迹正确再连打——变量错位在首件上必然复现。' },
  { q: '铣削曲线槽时刀心轨迹与槽中心线的关系是？', opts: ['刀心偏离槽中心', '刀心沿槽中心线编程，刀具半径只放大槽宽', '必须用刀尖圆弧补偿', '没有关系'], correct: 1, why: '按刀心编程时 φ8 铣刀中心走蓝色轨迹线，槽宽 = 刀具直径——半径不影响中心线位置，粗加工留余量、精加工到位即可。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '变量循环/步进密度/除零保护/首件调试四关都过了，宏程序铣削的要点就算过关。' : '回看第 3/4/5 章，重点复查步进密度与除零保护分支。'}</p></div>`;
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
  title: '宏程序岗位认知与工位总览',
  lesson: `<p>《数控铣工国家职业标准》将<b>宏程序编程与曲线加工</b>列为数控铣削编程能力要求——曲线族零件（正弦槽/凸轮/椭圆）用宏程序一段顶普通程序百段。</p><p>工位布局：龙门架+立式主轴+φ8 铣刀、工作台+240×120 铝板（顶面蓝色轨迹线）、宏程序屏（变量表）、告警灯柱。<b>本页数值皆为教学演示口径</b>（非真实系统参数表）。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['幅值 A（#2）', 'a'], ['步进 Δ', 'st'], ['段数 N', 'n'], ['状态', 'st2'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('a', `${P.a.toFixed(1)} mm`);
      hud.set('st', `${P.st.toFixed(1)}°`);
      hud.set('n', P.st > 0 ? `${calcN()}` : '除零 ⚠');
      hud.set('st2', P.st <= 0 ? '保护停机 ⚠' : P.run ? '运行中' : '就绪');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 1.8, 4.8], tgt: [0, 1.0, 0] },
});
CHAPTERS.push({
  title: '宏变量与赋值',
  lesson: `<p>宏程序三要素：<b>#变量</b>（#1 角度、#2 幅值、#33 换算系数）、<b>算术运算</b>（#33 = 360/Δ）、<b>条件循环</b>（WHILE #1 LE 360 … ENDW）。</p><p>变量命名与系统相关（FANUS/HNC 语法略有差异但思路一致）：先把几何关系写成公式，再把公式里的常数换成变量——一段宏程序即可铣任意幅值/周期的正弦槽。</p>`,
  mount(c) {
    const hud = hudCard([
      ['#1 角度', 'v1'], ['#2 幅值', 'v2'], ['#33 系数', 'v3'], ['循环', 'lp'],
    ]);
    c.appendChild(hud.el);
    hud.set('v1', '0→360 步进 Δ');
    hud.set('v2', `${P.a.toFixed(1)} mm`);
    hud.set('v3', P.st > 0 ? `${calcN()}` : '除零 ⚠');
    hud.set('lp', 'WHILE #1 LE 360');
  },
  hud(c) { const h = hudCard([['变量', 'p'], ['循环', 'z']]); c.appendChild(h.el); h.set('p', '三变量两运算'); h.set('z', '条件循环'); return h; },
  cam: { pos: [-0.3, 2.2, 2.3], tgt: [-0.3, 2.2, 0.32] },
});
CHAPTERS.push({
  title: '循环步进与轨迹密度',
  lesson: `<p>循环步进 Δ 决定折线段数：<b>N = 360/Δ</b>——Δ=5° → 72 段（粗糙快）、Δ=0.5° → 720 段（精细慢）。节拍 t = N×0.02 min（教学口径）。</p><p>拖动 Δ 滑块观察蓝色轨迹线变化：段数越多、轨迹拐点越难察觉——这就是「步进越小越贴合理论曲线」的直观含义，代价是加工时间线性增长。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '步进 Δ', min: SPEC.stMin, max: SPEC.stMax, step: 0.5, value: P.st, unit: '°', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ st: v }); this._sync(); } }));
    const hud = hudCard([
      ['Δ', 'st'], ['N = 360/Δ', 'n'], ['t', 't'], ['轨迹段', 'tk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('st', `${P.st.toFixed(1)}°`);
      hud.set('n', P.st > 0 ? `${calcN()}` : '除零 ⚠');
      hud.set('t', P.st > 0 ? `${calcT().toFixed(2)} min` : '--');
      hud.set('tk', P.st > 0 ? `${Math.max(12, Math.min(160, calcN()))} 段显示` : '--');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.35, 1.45, 1.0], tgt: [0.2, 0.87, 0] },
});
CHAPTERS.push({
  title: '正弦曲线槽幅值联动',
  lesson: `<p>曲线槽几何（教学式）：<b>y = A×sin(2π×x/λ)</b>，λ=120 mm 固定——幅值 A 决定槽深波动（±A），周期 λ 决定疏密。</p><p>拖动幅值 A 滑块（2~10 mm）：轨迹线波峰波谷实时变化，#2 变量同步刷新——改 A 只改一个变量，正是宏程序「一段顶百段」的价值。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '幅值 A（#2）', min: SPEC.aMin, max: SPEC.aMax, step: 0.5, value: P.a, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ a: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('宏程序复核', () => checkEval(), true));
    const hud = hudCard([
      ['A', 'a'], ['波峰', 'pk'], ['波谷', 'vg'], ['周期 λ', 'ld'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('a', `${P.a.toFixed(1)} mm`);
      hud.set('pk', `+${P.a.toFixed(1)} mm`);
      hud.set('vg', `−${P.a.toFixed(1)} mm`);
      hud.set('ld', `${SPEC.lambda} mm`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.3, 1.5, 1.1], tgt: [0.15, 0.87, 0] },
});
CHAPTERS.push({
  title: '除零保护分支（双向）',
  lesson: `<p><b>#33 = 360/Δ</b> 在 Δ=0 时除零——数控系统保护性报错停机（本页红灯）。成熟宏程序从源头防呆：<b>IF [#1 LT 0.5] THEN #1=0.5</b>（下限保护语句）。</p><p><b>双向演示</b>：把 Δ 降到 0（滑块最小位下限保护失效场景）→ 除零告警+程序停机；Δ 回窗 → 清警恢复——变量边界检查是宏调试第一课。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', 'Δ=2°（正常）'], ['zero', 'Δ=0（演示除零）']], P.st <= 0 ? 'zero' : 'ok', (k) => { setLine({ st: k === 'zero' ? 0 : SPEC.stNom }); this._sync(); }));
    c.appendChild(mkWideBtn('宏程序复核', () => checkEval(), true));
    const hud = hudCard([
      ['步进 Δ', 'st'], ['#33', 'c33'], ['循环', 'run'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('st', `${P.st.toFixed(1)}°`);
      hud.set('c33', P.st > 0 ? `${calcN()}` : '除零 ⚠');
      hud.set('run', P.run ? '运行中' : P.st <= 0 ? '保护停机 ⚠' : '暂停');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.6, 1.6, 2.2], tgt: [-0.3, 1.6, -0.6] },
});
CHAPTERS.push({
  title: '铣削联动与切屑观察',
  lesson: `<p>点「循环运行」：铣刀沿蓝色轨迹线逐段铣削、切屑飞溅（教学演示）——段数 N 越大，每段进给越短，表面越平滑；段数过少时轨迹折线拐点会印到槽壁上。</p><p>观察要点：先单段慢走确认第一峰位置与深度，再连打全程——首件宏调试的标准节奏（本页循环按钮演示）。</p>`,
  mount(c) {
    c.appendChild(mkChips([['run', '循环运行'], ['stop', '循环暂停']], P.run ? 'run' : 'stop', (k) => { setRun(k === 'run'); this._sync(); }));
    c.appendChild(mkWideBtn('宏程序复核', () => checkEval(), true));
    const hud = hudCard([
      ['循环', 'run'], ['铣刀位 x', 'tx'], ['N', 'n'], ['切屑', 'cp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('run', P.run ? '运行中' : '暂停');
      hud.set('tx', spindleGroup ? `${((spindleGroup.position.x - W_X0) / W_W * 240).toFixed(0)} mm` : '--');
      hud.set('n', P.st > 0 ? `${calcN()}` : '除零 ⚠');
      hud.set('cp', P.run ? '飞溅中' : '静止');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.9, 1.4, 1.6], tgt: [0.1, 0.95, 0] },
});
CHAPTERS.push({
  title: '首件调试与变量归档',
  lesson: `<p>宏程序首件三查：<b>轨迹</b>（第一峰/谷位置）、<b>深度</b>（幅值 A 实测 vs #2）、<b>表面</b>（折线痕 vs 段数 N）——变量错误在首件上必然复现。</p><p>归档：宏程序号+变量初值+首件实测三件留痕——下次同族零件只改 #2/#3 即可复用（本页复核弹层收口）。曲线槽批量前记得回查刀补与磨损。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('宏程序复核', () => checkEval(), true));
    const hud = hudCard([
      ['轨迹首查', 'tk'], ['深度实测', 'dp'], ['表面折线', 'sf'], ['归档', 'rc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const bad = P.st <= 0 || !!state.alarm;
      hud.set('tk', bad ? '停机待查 ⚠' : '第一峰到位 ✓');
      hud.set('dp', `A=${P.a.toFixed(1)} mm`);
      hud.set('sf', P.st > 0 ? `N=${calcN()} 段` : '--');
      hud.set('rc', bad ? '暂缓' : '变量表已存 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 1.7, 3.4], tgt: [0, 1.0, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：宏程序特征、步进与轨迹、除零保护、幅值变量、首件调试与刀心轨迹。六题全对，宏程序铣削的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [4.4, 3.2, 4.4], tgt: [0, 0.9, 0] },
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
    const key = 'edulab-gjcmm-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'spindle-near', 'track-near', 'macro-near', 'table-near'];
  const chM = SHOT.match(/^ch([1-8])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) setLine({ st: 0 });
    if (i === 3) setLine({ a: 9 });   // 注入态走 setLine→applyParams（GJ-09 坑 7：防轨迹/屏面不刷新）
    if (i === 5) P.run = true;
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

window.__gjCncMillMacro = {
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
  setRun,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      a: P.a,
      st: P.st,
      run: P.run,
      n: P.st > 0 ? calcN() : 0,
      t: calcT(),
      trackPts,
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
  frameBuild();
  tableBuild();
  workBuild();
  trackBuild();
  spindleBuild();
  panelBuild();
  chipsBuild();
  drawScreenInit();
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
  window.__gjCncMillMacro.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cnc-mill-macro] boot failed:', err);
}

window.addEventListener('resize', onResize);
