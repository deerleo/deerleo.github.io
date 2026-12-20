/* EduLab · 工匠学院 lab-gj-wheel-alignment.js — 四轮定位实训三维互动（汽车维修工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由制动系统版复制改编（GJ-05 批）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部＋交通运输部颁布）。
     依据引用口径：只标注标准名称与编码；术语（前束角/外倾角/主销后倾/轮胎偏磨/跑偏/
     四轮定位仪/靶标）与通用汽车底盘教材一致。
   教学核心：3D 车辆俯视+四轮靶标（定位仪数据线连接四轮）——
     前束/外倾双滑块 → 前轮偏转可视化（rotation 联动）+轮胎偏磨部位着色（内侧/外侧/羽状）；
     定位失调分支（双向断言：外倾失调→偏磨告警着色 / 恢复规范→着色清除跑偏回正）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学参数
const SPEC = {
  wearLimit: 2.0,      // 摩擦片磨损极限 mm
  vKmh: 60,            // 初速基准 km/h
  bleedOrder: ['RR', 'LL', 'RF', 'LF'], // 定位调整顺序：右后→左后→右前→左前（X 型对角远端先排）
};
const WHEELS = {
  RF: { name: '右前', x: 16, z: -8 },
  LF: { name: '左前', x: 16, z: 8 },
  RR: { name: '右后', x: -16, z: -8 },
  LL: { name: '左后', x: -16, z: 8 },
};
const BLEED_STEPS = [
  { key: 'LL', reason: '调整顺序：先调后轮（后束设定基准），再调前轮' },
  { key: 'RR', reason: '调整顺序：后轮两侧依次完成（基准锁定）' },
  { key: 'LF', reason: '调整顺序：后轮基准锁定后才调前轮前束' },
  { key: 'RF', reason: '调整顺序：最后调右前轮，全程四轮定位完成' },
];

const P = { toe: 0.5, camber: -0.5 };  // 前束角 mm（-3~+3，正=外八）/ 外倾角 °（-2~+2，正=外倾）

// 定位调整练习状态
const SORT_STEPS = BLEED_STEPS;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 制动系统。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 52, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(12, 15, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 1, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -30; keyLight.shadow.camera.right = 30;
  keyLight.shadow.camera.top = 30; keyLight.shadow.camera.bottom = -30;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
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
  const win = new THREE.Mesh(new THREE.PlaneGeometry(28, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(16, 14, 20); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  frame: () => stdMat(0x39424b, 0.6, 0.4),
  rubber: () => stdMat(0x23282d, 0.9, 0.02),
  disc: () => stdMat(0xa8adb3, 0.34, 0.78),          // 制动盘（光面铸铁）
  discWorn: () => stdMat(0x8e9298, 0.52, 0.6),       // 磨损盘
  pad: () => stdMat(0x3c3a36, 0.85, 0.05),           // 摩擦片
  caliper: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.42, metalness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  drum: () => stdMat(0x7d848c, 0.5, 0.65),
  shoe: () => stdMat(0x9aa3ac, 0.55, 0.35),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),
  booster: () => stdMat(0x2e343a, 0.42, 0.5),
  master: () => stdMat(0x8f969d, 0.38, 0.72),
  fluid: () => stdMat(0xd9b23a, 0.3, 0.3),           // 制动液（琥珀色）
  reservoir: () => new THREE.MeshPhysicalMaterial({ color: 0xd9e6ee, roughness: 0.14, metalness: 0, transparent: true, opacity: 0.5 }),
  absPump: () => stdMat(0x3a4a5e, 0.44, 0.55),
  pedal: () => stdMat(0x2c3238, 0.55, 0.5),
  bubble: () => new THREE.MeshStandardMaterial({ color: 0xcfe8f5, emissive: 0x3a6a8a, emissiveIntensity: 0.6, transparent: true, opacity: 0.8, roughness: 0.2 }),
  flowDot: () => new THREE.MeshStandardMaterial({ color: 0xe8b23a, emissive: 0xa87818, emissiveIntensity: 1.4, roughness: 0.3 }),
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
  { key: 'caliper', name: '四轮靶标（定位仪）', anchor: [16, 4.3, 9.4], desc: '装在轮辋上的定位仪靶标：摄像头读取靶标反光面计算前束/外倾——数据线连主机实时显示。' },
  { key: 'vessel', name: '车辆（3D 俯视）', anchor: [3.4, 5.2, 0.6], desc: '被测车辆：四轮定位参数全部体现在车轮姿态上——前束看俯视、外倾看正视。' },
  { key: 'jacket', name: '举升平台', anchor: [-3.8, 4.6, 0.4], desc: '四轮定位专用举升平台：水平度是定位测量的前提——转角盘与滑板配合。' },
  { key: 'agitator', name: '前轮（转向轮）', anchor: [0, 3.6, 0.9], desc: '前轮承担转向与前束/外倾的调整：横拉杆调前束、减震器支座调外倾。' },
  { key: 'shaft', name: '转向横拉杆', anchor: [0, 7.4, 0.4], desc: '横拉杆长度决定前束：缩短信外束（正）、加长调内束（负）——两侧等量调整。' },
  { key: 'motor', name: '定位仪主机（显示器）', anchor: [0, 10.6, 0], desc: '接收四靶标数据计算定位角：屏幕显示前束/外倾/后倾实时值与标准范围对照。' },
  { key: 'safetyvalve', name: '转向盘固定器', anchor: [1.7, 10.9, 0.5], desc: '调前束时固定转向盘于直行位——方向盘偏移会让前束读数失真。' },
  { key: 'thermowell', name: '转角盘', anchor: [-3.9, 8.3, 1.2], desc: '前轮下的转角盘：测主销内倾/后倾时需转 20° 读数——滑动自如保证精度。' },
  { key: 'gauge', name: '调整螺钉（外倾调整）', anchor: [0, 11.4, 1.0], desc: '减震器支座与转向节连接螺栓：松开调整外倾角——本页滑块即模拟此调整。' },
  { key: 'feedvalve', name: '轮胎（偏磨观察对象）', anchor: [4.6, 10.2, -0.8], desc: '定位失调的受害者：外倾失调磨胎侧（内/外侧）、前束失调磨胎面（羽状）。' },
  { key: 'drainvalve', name: '数据线（靶标→主机）', anchor: [2.4, 0.6, 1.4], desc: '四靶标数据经线束/无线传主机——数据线流动光点表示实时采集。' },
  { key: 'reflux', name: '后轮（基准轮）', anchor: [-2.6, 12.2, -0.8], desc: '后轮推进线是前轮定位的基准：先调后轮（推进线锁定）再调前轮前束。' },
  { key: 'condenser', name: '定位仪摄像头塔', anchor: [-5.2, 12.0, -0.6], desc: '对准四轮靶标的摄像头塔：红外测距+图像识别计算车轮姿态角。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 整车建模 ============================== */

const machine = new THREE.Group();
let pedalGroup, masterPiston, padsFL = [], pistonFL, wheelSpinFL, drumGroup, shoesRR = [], flowDots, bubbleMesh;
const flowCurves = [];   // {curve, key}
const flowState = [];    // per-dot {curveIdx, t}
const bubbles = [];      // 空气泡 {mesh, curveIdx, t, on}
let bleedWheelMesh = null;

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(52, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -5; i <= 5; i++) {
    lines.push([box(0.04, 0.01, 24), i * 3.2, 0.02, 0]);
    lines.push([box(34, 0.01, 0.04), 0, 0.02, i * 2.4]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.32 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}

/* 车架（俯视沙盘） */
function frameBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  const W = 44, D = 17, t = 0.5, y = 1.1;
  g.add(bakedMesh([
    [box(W, 0.4, t), 0, y, D / 2],
    [box(W, 0.4, t), 0, y, -D / 2],
    [box(t, 0.4, D), W / 2 - 1, y, 0],
    [box(t, 0.4, D), -W / 2 + 1, y, 0],
    [box(6, 0.4, t), 15, y, 0],
    [box(6, 0.4, t), -14, y, 0],
  ], CM.frame()));
  machine.add(g);
}

/* 前部：踏板 + 助力器 + 主缸 + 储液罐 + ABS 泵 */
function frontBuild() {
  pedalGroup = partGroup(machine, 'pedal');
  pedalGroup.position.set(13.2, 1.6, 0);
  pedalGroup.add(mesh(box(0.3, 2.4, 1.6), CM.pedal(), { p: [0, 1.2, 0], cast: true }));       // 踏板臂
  pedalGroup.add(mesh(box(0.5, 2.2, 1.9), CM.pedal(), { p: [0.2, 1.1, 0], cast: true }));      // 踏板面（橡胶垫）
  pedalGroup.add(mesh(cyl(0.16, 0.16, 1.4, 12), CM.steel(), { p: [-0.6, 0.7, 0], r: [0, 0, Math.PI / 2] })); // 推杆

  const booster = partGroup(machine, 'booster');
  booster.add(mesh(cyl(1.5, 1.5, 1.0, 36), CM.booster(), { p: [11.4, 2.2, 0], r: [0, 0, Math.PI / 2], cast: true }));
  booster.add(mesh(cyl(1.2, 1.2, 0.3, 36), CM.steelDark(), { p: [10.9, 2.2, 0], r: [0, 0, Math.PI / 2] }));

  const master = partGroup(machine, 'master');
  masterPiston = mesh(cyl(0.28, 0.28, 2.8, 20), CM.master(), { p: [9.6, 2.4, 0], r: [0, 0, Math.PI / 2], cast: true });
  master.add(masterPiston);
  master.add(mesh(cyl(0.4, 0.4, 0.5, 20), CM.steelDark(), { p: [8.2, 2.4, 0], r: [0, 0, Math.PI / 2] }));

  const res = partGroup(machine, 'reservoir');
  res.add(mesh(box(1.2, 1.6, 2.2), CM.reservoir(), { p: [9.6, 4.3, 0], cast: true }));
  const fluid = mesh(box(1.0, 0.5, 2.0), CM.fluid(), { p: [9.6, 4.0, 0] }); // 液位（随液位参数变化）
  fluid.name = 'fluid-level';
  res.add(fluid);
  res.add(mesh(box(1.3, 0.14, 2.3), CM.steelDark(), { p: [9.6, 5.14, 0] })); // 盖

  const abs = partGroup(machine, 'abs');
  abs.add(mesh(box(1.8, 1.6, 1.6), CM.absPump(), { p: [8.2, 1.8, -3.4], cast: true }));
  abs.add(bakedMesh([
    [cyl(0.5, 0.5, 0.9, 20), 8.2, 3.0, -3.9],
    [cyl(0.5, 0.5, 0.9, 20), 8.2, 3.0, -2.9],
  ], CM.steel()));
}

/* 管路：主缸→ABS→四轮（TubeGeometry + 流动光点） */
function pipeBuild() {
  const g = new THREE.Group();
  g.name = 'part-pipe';
  const mkCurve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const hub = [8.0, 1.35, -3.4];
  const routes = [
    { key: 'RF', pts: [hub, [11, 1.3, -4.5], [14.5, 2.8, -6.8], [16, 4.0, -8]] },
    { key: 'LF', pts: [hub, [11, 1.3, -4.5], [14.5, 2.8, 6.8], [16, 4.0, 8]] },
    { key: 'RR', pts: [hub, [3, 1.3, -6.8], [-10, 1.3, -7.4], [-16, 4.0, -8]] },
    { key: 'LL', pts: [hub, [3, 1.3, 6.8], [-10, 1.3, 7.4], [-16, 4.0, 8]] },
  ];
  for (const r of routes) {
    const curve = mkCurve(r.pts);
    const tube = mesh(new THREE.TubeGeometry(curve, 48, 0.09, 10, false), CM.pipe());
    tube.userData.noPick = false;
    g.add(tube);
    flowCurves.push({ curve, key: r.key });
  }
  // 主缸→ABS 短管
  const c0 = mkCurve([[9.0, 1.9, 0], [8.6, 1.7, -1.8], hub]);
  g.add(mesh(new THREE.TubeGeometry(c0, 16, 0.09, 10, false), CM.pipe()));
  flowCurves.push({ curve: c0, key: 'M' });
  machine.add(g);

  // 流动光点（InstancedMesh）
  const N = 40;
  flowDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), CM.flowDot(), N);
  flowDots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flowDots.frustumCulled = false;
  scene.add(flowDots);
  for (let i = 0; i < N; i++) {
    flowState.push({ curveIdx: i % flowCurves.length, t: Math.random(), speed: 0.25 + Math.random() * 0.2, on: false });
  }
  // 空气泡（定位调整/错误分支演示）
  bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), CM.bubble(), 16);
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bubbleMesh.frustumCulled = false;
  scene.add(bubbleMesh);
  for (let i = 0; i < 16; i++) {
    bubbles.push({ curveIdx: 1 + (i % 4), t: Math.random(), speed: 0.18 + Math.random() * 0.15, on: false });
  }
}

/* 车轮 + 制动器（type: 'disc' 详做 | 'drum' 剖开详做 | 'simple' 简盘） */
function wheelBuild(key, type) {
  const w = WHEELS[key];
  const g = new THREE.Group();
  g.position.set(w.x, 3.3, w.z);
  // 轮胎 + 轮辋
  const wheel = partGroup(g, 'wheel');
  const tire = mesh(new THREE.TorusGeometry(2.5, 0.75, 16, 40), CM.rubber(), { cast: true });
  wheel.add(tire);
  wheel.add(mesh(cyl(2.0, 2.0, 1.1, 28, true), CM.steel(), { r: [Math.PI / 2, 0, 0] }));
  // 轮辐
  const spokes = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    spokes.push([box(0.28, 0.28, 1.24), Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0]);
  }
  wheel.add(bakedMesh(spokes, CM.steelDark()));
  if (type === 'disc') {
    const dg = partGroup(g, 'disc');
    dg.add(mesh(cyl(1.85, 1.85, 0.5, 44), CM.disc(), { r: [Math.PI / 2, 0, 0], cast: true }));
    dg.add(mesh(cyl(1.55, 1.55, 0.6, 44), CM.steelDark(), { r: [Math.PI / 2, 0, 0] }));
    // 摩擦片 ×2（可动，向盘夹紧）
    const pg = partGroup(g, 'pad');
    const padIn = mesh(box(0.5, 1.5, 1.5), CM.pad(), { p: [-0.95, 0, 0], cast: true });
    const padOut = mesh(box(0.5, 1.5, 1.5), CM.pad(), { p: [0.95, 0, 0], cast: true });
    padIn.userData.rest = -0.95;
    padOut.userData.rest = 0.95;
    pg.add(padIn, padOut);
    padsFL.push(padIn, padOut);
    // 卡钳
    const cg = partGroup(g, 'caliper');
    cg.add(mesh(new THREE.TorusGeometry(2.0, 0.5, 12, 20, Math.PI * 0.6), CM.caliper(), { r: [Math.PI / 2, 0, Math.PI * 0.7], cast: true }));
    cg.add(mesh(cyl(0.3, 0.3, 0.9, 16), CM.steel(), { p: [-1.15, 1.3, 0] })); // 轮缸壳
    const piston = mesh(cyl(0.26, 0.26, 0.5, 14), CM.steel(), { p: [-0.75, 1.15, 0], r: [0, 0, Math.PI / 2] });
    const wc = partGroup(g, 'wheelcyl');
    wc.add(piston);
    pistonFL = piston;
  } else if (type === 'drum') {
    const dg = partGroup(g, 'drum');
    // 制动鼓半剖（180° 壳体，开口朝外便于看到蹄片）
    const drumMesh = mesh(new THREE.CylinderGeometry(2.6, 2.6, 1.7, 40, 1, true, 0, Math.PI), CM.drum(), { r: [Math.PI / 2, 0, 0], cast: true });
    drumMesh.material.side = THREE.DoubleSide;
    dg.add(drumMesh);
    dg.add(mesh(cyl(2.3, 2.3, 0.3, 40, true, 0, Math.PI), CM.steelDark(), { r: [Math.PI / 2, 0, 0] }));
    dg.rotation.y = Math.PI / 2; // 开口朝 +Z（特写机位方向）
    // 制动蹄 ×2（剖视内可见）
    const sg = partGroup(g, 'shoe');
    const mkShoe = (a0, a1) => {
      const items = [];
      const N = 8;
      for (let i = 0; i <= N; i++) {
        const a = a0 + (a1 - a0) * (i / N);
        items.push([box(0.62, 0.62, 0.3), Math.cos(a) * 2.28, Math.sin(a) * 2.28, 0, 0, 0, -a]);
      }
      return bakedMesh(items, CM.shoe());
    };
    const s1 = mkShoe(Math.PI * 0.4, Math.PI * 1.05);
    const s2 = mkShoe(Math.PI * 1.35, Math.PI * 2.0);
    sg.add(s1, s2);
    shoesRR.push(s1, s2);
    // 轮缸（鼓顶部）
    const wc = partGroup(g, 'wheelcyl');
    wc.add(mesh(cyl(0.24, 0.24, 1.3, 14), CM.steel(), { p: [0, 2.4, 0], r: [0, 0, Math.PI / 2], cast: true }));
    drumGroup = dg;
  }
  // 车轮自转组
  const spin = new THREE.Group();
  spin.add(...g.children.filter((c) => c.name.startsWith('part-wheel')));
  g.add(spin);
  g.userData.spin = spin;
  machine.add(g);
  g.userData.key = key;
  return g;
}

/* ============================== 状态与工况 ============================== */

const state = {
  alarm: null,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按「右后→左后→右前→左前」顺序完成四轮定位调整（后轮基准优先）' },
  running: false,       // 滚动测试中（车轮慢滚演示磨损形成）
  wearSide: 'none',     // 偏磨部位 none / inner（内侧）/ outer（外侧）/ feather（羽状）
  pullDir: '直行',       // 跑偏方向
  wearK: 0,             // 偏磨程度 0..1（着色强度）
  alarm: null,
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

/* 四轮定位教学判定：
   外倾 |camber| > 1.2° → 侧壁偏磨（正外倾磨外侧、负外倾磨内侧）+ 单侧跑偏；
   前束 |toe| > 1.5mm → 羽状磨损（胎面锯齿）；
   失调判定为双向分支的核心（着色可视化 + 告警）。 */
function wearSideOf() {
  if (Math.abs(P.camber) > 1.2) return P.camber > 0 ? 'outer' : 'inner';
  if (Math.abs(P.toe) > 1.5) return 'feather';
  return 'none';
}
function pullOf() {
  if (Math.abs(P.camber) > 1.2) return P.camber > 0 ? '向右跑偏' : '向左跑偏';
  if (Math.abs(P.toe) > 1.5) return '方向盘不正/轮胎羽状磨';
  return '直行';
}

/* 传力动画：踩踏板 → 全链路 */
function applyBrake() {
  state.braking = true;
  state.brakeTarget = 1;
  toast(`液压建立：${calcPressure().toFixed(1)} MPa → 轮缸推出 → 摩擦片夹紧`, 'ok', 2800);
}
function releaseBrake() {
  state.braking = false;
  state.brakeTarget = 0;
  state.vCur = SPEC.vKmh;
  toast('松开踏板：液压泄压，车轮恢复转动', 'ok', 2200);
}
/* 四轮定位动态模型（每帧）：
   前轮偏转可视化：rotation.y = 前束换算角；rotation.z = 外倾角×系数（车身外倾示意）；
   偏磨判定：外倾 |camber|>1.2° 侧壁偏磨（正磨外侧/负磨内侧）；前束 |toe|>1.5mm 羽状磨损；
   跑偏方向联动；失调分支（双向）：外倾失调 → 偏磨告警+着色；恢复规范 → 着色清除回正。 */
let wheelFrontL = null, wheelFrontR = null;
function stepAlign(dt) {
  state.running = true;   // 常态滚动测试（慢滚演示磨损形成）
  // 前轮偏转可视化（前束→内八/外八；外倾→车身外倾）
  const toeRad = (P.toe / 100) * 0.9;      // mm → 场景偏转角（放大演示）
  const camRad = P.camber * 0.12;
  machine.traverse((o) => {
    if (o.name === 'wheel-front-L') { o.rotation.y = toeRad; o.rotation.x = camRad; wheelFrontL = o; }
    if (o.name === 'wheel-front-R') { o.rotation.y = -toeRad; o.rotation.x = camRad; wheelFrontR = o; }
  });
  // 偏磨判定与着色（轮胎材质色变：正常深灰 → 内磨偏蓝亮 / 外磨偏棕 / 羽状偏紫）
  const side = wearSideOf();
  state.wearSide = side;
  state.pullDir = pullOf();
  const target = side === 'none' ? 0 : Math.min(1, (Math.abs(P.camber) > 1.2 ? Math.abs(P.camber) : Math.abs(P.toe)) / 2);
  state.wearK += (target - state.wearK) * Math.min(1, dt * 1.5);
  const cNormal = new THREE.Color(0x2a2d31), cInner = new THREE.Color(0x4a6a9a), cOuter = new THREE.Color(0x8a5a3a), cFeather = new THREE.Color(0x6a4a8a);
  let cWear = cNormal;
  if (side === 'inner') cWear = cInner;
  else if (side === 'outer') cWear = cOuter;
  else if (side === 'feather') cWear = cFeather;
  const mixed = cNormal.clone().lerp(cWear, state.wearK);
  machine.traverse((o) => {
    if (o.userData && o.userData.isTire && o.material && !o.material.userData.shared) o.material.color.copy(mixed);
  });
  // 失调告警（双向）
  const mis = side !== 'none';
  if (mis && !state._wearAlarmed) {
    state._wearAlarmed = true;
    const msg = side === 'inner' ? `外倾失调告警：负外倾 ${P.camber.toFixed(1)}°——轮胎内侧偏磨（着色可见），车辆${pullOf()}`
      : side === 'outer' ? `外倾失调告警：正外倾 ${P.camber.toFixed(1)}°——轮胎外侧偏磨（着色可见），车辆${pullOf()}`
      : `前束失调告警：前束 ${P.toe.toFixed(1)}mm 超限——胎面羽状磨损（锯齿边），高速跑偏`;
    setAlarm(msg);
  } else if (!mis && state._wearAlarmed) {
    state._wearAlarmed = false;
    clearAlarm();
    toast('定位恢复正常：轮胎磨损趋势消除，车辆直行不跑偏', 'ok', 3400);
  }
  // 数据线光点（定位仪实时采集示意：常流动）
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const f of flowState) {
    f.t = (f.t + f.speed * dt * 0.6) % 1;
    const c = flowCurves[f.curveIdx].curve;
    const p = c.getPointAt(Math.min(0.999, f.t));
    dummy.position.copy(p);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    flowDots.setMatrixAt(k++, dummy.matrix);
  }
  flowDots.instanceMatrix.needsUpdate = true;
}

/* 滚动测试开关（偏磨形成的动态演示） */
function toggleRun() {
  state.running = !state.running;
  toast(state.running ? '滚动测试继续：车轮慢滚，磨损趋势持续形成' : '滚动测试暂停', state.running ? 'ok' : '');
}

/* ============================== 定位调整顺序排序练习（模板） ============================== */

function sortPick(key) {
  const s = state.sort;
  const next = SORT_STEPS[s.progress];
  if (!next) return;
  if (key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${WHEELS[key].name}轮定位调整完成（${s.progress}/${SORT_STEPS.length}）——靶标读数锁定`;
    targetFx(key);
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      s.msg = '✓ 四轮定位调整全流程完成：后轮基准锁定、前束到位';
      toast('四轮定位调整全流程正确！后轮基准 → 前轮前束', 'ok', 4200);
    } else {
      toast(`${WHEELS[key].name}轮调整完成`, 'ok', 2200);
    }
  } else {
    s.lastWrong = key;
    const w = BLEED_STEPS.find((x) => x.key === key);
    s.msg = `✗ 顺序错误：应先调 ${WHEELS[next.key].name}轮——${w ? w.reason : ''}`;
    toast('✗ ' + s.msg, 'warn', 4200);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort = { progress: 0, done: false, lastWrong: null, msg: '按「右后→左后→右前→左前」顺序完成四轮定位调整（后轮基准优先）' };
  refreshSortUI();
}
function refreshSortUI() {
  const boxEl = $('gjSort');
  if (!boxEl) return;
  const s = state.sort;
  boxEl.querySelectorAll('.sort-step').forEach((b) => {
    const idx = SORT_STEPS.findIndex((x) => x.key === b.dataset.key);
    b.classList.toggle('done', idx < s.progress);
  });
  const msgEl = boxEl.querySelector('.sort-msg');
  if (msgEl) {
    msgEl.textContent = s.msg;
    msgEl.className = 'sort-msg' + (s.lastWrong ? ' bad' : (s.progress > 0 ? ' good' : ''));
  }
  const cnt = boxEl.querySelector('.sort-head b');
  if (cnt) cnt.textContent = `${s.progress}/${SORT_STEPS.length}`;
}
/* 定位调整成功特效：该轮位冒气泡 */
function targetFx(key) {
  const cIdx = flowCurves.findIndex((f) => f.key === key);
  for (const bb of bubbles) bb.on = false;
  for (let i = 0; i < 4 && cIdx >= 0; i++) {
    bubbles[i].curveIdx = cIdx;
    bubbles[i].t = i * 0.22;
    bubbles[i].on = true;
  }
  setTimeout(() => { for (const bb of bubbles) bb.on = false; }, 3000);
}

/* 错误分支：先放气再补液 → 空气进入管路 */
function wrongOrderDemo() {
  state.airInPipe = true;
  state.fluidPct = 46;
  setAlarm('先放气后补液：储液罐液位过低，空气被吸进管路——踏板绵软，必须重新定位调整');
  toast('⚠ 空气已进入管路（红色气泡）：先补液再定位调整！', 'warn', 4200);
}
function refillFluid() {
  state.fluidPct = 100;
  state.airInPipe = false;
  clearAlarm();
  toast('储液罐已补满新制动液（DOT4），可以按序定位调整', 'ok', 3000);
}

/* ============================== 相机与章节机位 ============================== */

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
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
  front: { pos: [10, 15, 21], tgt: [0, 1, 0] },
  side: { pos: [22, 8, 6], tgt: [2, 1.5, 0] },
  left: { pos: [-24, 9, 10], tgt: [-6, 1.5, 0] },
  right: { pos: [24, 9, -10], tgt: [6, 1.5, 0] },
  top: { pos: [0, 34, 0.02], tgt: [0, 0, 0] },
  near: { pos: [-12, 6.0, -2.6], tgt: [-16, 3.3, -8] },
  far: { pos: [8, 24, 42], tgt: [0, 0, 0] },
  'disc-near': { pos: [11.6, 6.2, 13.6], tgt: [16, 3.3, 8] },
  'drum-near': { pos: [-10.8, 6.4, 13.4], tgt: [-16, 3.3, 8] },
  'pedal-near': { pos: [17.0, 4.6, 5.2], tgt: [12.4, 2.4, 0] },
  'pipe-near': { pos: [2, 6.5, 9], tgt: [3, 1.3, 4] },
};

/* ============================== UI 工厂 ============================== */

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
    v.copy(d._anchor);
    v.project(camera);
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
  { q: '四轮定位中「前束」的定义是？', opts: ['俯视时两前轮前端距离与后端距离之差', '车轮顶端向外倾斜的角度', '转向盘转角', '轮胎气压差'], correct: 0, why: '前束=俯视方向两轮前缘向内收拢（正前束/内八为负前束按口径）：单位 mm——本页拉前束滑块看前轮俯视偏转方向联动。' },
  { q: '「车轮外倾」是指？', opts: ['正视时车轮顶端向外或向内倾斜的角度', '前后轮距差', '主销轴线后倾角', '轮胎气压'], correct: 0, why: '外倾=正视方向车轮平面与地面的垂直夹角：正外倾顶端外倾、负外倾顶端内倾——外倾失调直接磨胎侧（本页着色演示）。' },
  { q: '负外倾失调（顶端内倾）会导致轮胎？', opts: ['内侧偏磨', '外侧偏磨', '胎面中央磨损', '不磨损'], correct: 0, why: '车轮内倾时轮胎接地重心偏向内侧——内侧偏磨（本页着色为偏蓝亮，配「向左跑偏」告警）。' },
  { q: '前束失调（超限）最典型的轮胎磨损形态是？', opts: ['羽状磨损（胎面锯齿边）', '胎侧鼓包', '胎面中央磨光', '胎圈开裂'], correct: 0, why: '前束失调时轮胎边滚动边横向滑移——胎面花纹出现锯齿状羽状磨损，用手斜摸能感觉毛边（本页着色偏紫）。' },
  { q: '调前束的正确作业顺序是？', opts: ['先调后轮锁定推进线基准，再调前轮前束（两侧等量）', '先调前轮再调后轮', '只调一侧即可', '顺序无所谓'], correct: 0, why: '后轮推进线是前轮对中的基准——基准未锁定前调前束会整体跑偏。两侧横拉杆必须等量调整（本页排序练习演示）。' },
  { q: '四轮定位仪靶标的作用是？', opts: ['供摄像头读取车轮姿态角（前束/外倾/后倾）实时计算', '配重平衡车轮', '给轮胎充气', '装饰轮辋'], correct: 0, why: '靶标反光面被摄像头塔识别：空间姿态反算出车轮角度——数据线/无线传主机显示实时值（本页数据线光点流动示意采集）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '前束外倾、偏磨判别、调整顺序都过关，可以上手定位仪了。' : '回看第 4/5 章：外倾磨胎侧、前束磨胎面——定位失调的两大后果。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* 评价卡 */
function showEval(kind, rows, note) {
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `<div class="ev-title">检查 · ${kind}</div>` +
    rows.map(([k, v, bad]) => `<div class="ev-row"><span>${k}</span><b class="${bad ? 'ev-bad' : 'ev-good'}">${v}</b></div>`).join('') +
    `<div class="ev-note">${note}</div>`;
}

/* ============================== 重置 ============================== */

function resetAll() {
  Object.assign(P, { toe: 0.5, camber: -0.5 });
  Object.assign(state, { wearSide: 'none', pullDir: '直行', wearK: 0 });
  state._wearAlarmed = false;
  state.sort = { progress: 0, done: false, lastWrong: null, msg: '按「右后→左后→右前→左前」顺序完成四轮定位调整（后轮基准优先）' };
  sortReset();
  clearAlarm();
  closeQuiz();
  stepAlign(0.001);
  toast('已重置：标准定位（前束 0.5mm/外倾 -0.5°）、偏磨复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '四轮定位参数认知',
  cam: { pos: [-2.0, 22, 16], tgt: [0, 2, 0] },
  lesson: `<p>四轮定位三主角：</p>
<ul><li><b>前束角</b>（俯视）：两前轮前端向内收拢/向外张开——单位 mm（正=外八？按厂商口径，本页正=前端外张）</li>
<li><b>外倾角</b>（正视）：车轮顶端向外（正）或向内（负）倾斜——单位度</li>
<li><b>主销后倾</b>：转向轴向后倾斜（本页简述）</li></ul>
<p><b>失调后果</b>：外倾失调磨<b>胎侧</b>（内/外侧）、前束失调磨<b>胎面</b>（羽状）——两者都伴随跑偏。</p>
<p class="hl">蓝色轮胎=正常；偏磨后轮胎变色（内磨偏蓝亮/外磨偏棕/羽状偏紫）——着色即磨损部位可视化。</p>`,
  mount(c) {
    c.appendChild(mkHint('俯视视角看四轮与靶标；蓝色轮胎为正常态'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['前束', 'toe', `${P.toe.toFixed(1)} mm`],
      ['外倾', 'cb', `${P.camber.toFixed(1)} °`],
      ['偏磨', 'ws', state.wearSide === 'none' ? '无' : state.wearSide === 'inner' ? '内侧' : state.wearSide === 'outer' ? '外侧' : '羽状'],
      ['跑偏', 'pl', state.pullDir],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.toe.textContent = `${P.toe.toFixed(1)} mm`;
    c.cb.textContent = `${P.camber.toFixed(1)} °`;
    c.ws.innerHTML = state.wearSide === 'none' ? '<span class="ev-good">无</span>' : `<span class="ev-bad">${state.wearSide === 'inner' ? '内侧' : state.wearSide === 'outer' ? '外侧' : '羽状'}</span>`;
    c.pl.textContent = state.pullDir;
  },
});

CHAPTERS.push({
  title: '四轮定位仪与靶标安装',
  cam: { pos: [14, 8, 12], tgt: [14, 4, 8] },
  lesson: `<p><b>定位仪四大件</b>：</p>
<ul><li><b>靶标</b>×4：装在轮辋上（本页红色靶标环）</li>
<li><b>摄像头塔</b>：红外识别靶标姿态反算车轮角度</li>
<li><b>主机显示器</b>：实时显示前束/外倾/后倾值与标准范围</li>
<li><b>转角盘+滑板</b>：前轮下各一块，测主销角时转 20°</li></ul>
<p>作业前提：<span class="hl">举升平台水平、胎压标准、转向盘固定器锁止</span>——否则读数失真。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看靶标特写', () => { flyTo([17, 5.6, 11], [16, 4.3, 8.6]); setPicked('caliper'); }));
    c.appendChild(mkBtn('看摄像头塔', () => { flyTo([-6.5, 13.5, 3.4], [-5.2, 12.0, -0.6]); setPicked('condenser'); }));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['靶标', 'tg', '4 只已装'],
      ['数据采集', 'dt', '实时流动'],
      ['平台水平', 'lv', '已校准'],
      ['转向盘', 'sw', '已固定'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '前束角演示（核心）',
  cam: { pos: [-2.0, 20, 12], tgt: [0, 2, 1] },
  lesson: `<p>拉「前束」滑块（−3~+3mm）：<b>两前轮在俯视方向偏转</b>——正前束前端外张、负前束前端内收（演示放大可视化）。</p>
<ul><li>|前束| ≤ 1.5mm：轮胎正常滚动（蓝色不变）</li>
<li>|前束| > 1.5mm：<b>胎面羽状磨损</b>（轮胎偏紫着色）+ 方向盘不正</li></ul>
<p class="hl">前束是最常调的定位参数：横拉杆两侧等量调整——本页排序练习演示「后轮基准→前轮前束」的作业顺序。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '前束角', min: -3, max: 3, step: 0.5, value: P.toe, unit: ' mm', onInput: (v) => { P.toe = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('正前束 +2.5mm', () => { P.toe = 2.5; }),
      mkBtn('负前束 −2.5mm', () => { P.toe = -2.5; }),
      mkBtn('规范 0.5mm', () => { P.toe = 0.5; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('俯视看前轮偏转方向联动；超限后轮胎变紫（羽状磨损着色）'));
  },
  hud(box) {
    const c = hudCard([
      ['前束', 'toe', `${P.toe.toFixed(1)} mm`],
      ['磨损形态', 'ws', state.wearSide === 'feather' ? '羽状' : '无'],
      ['跑偏', 'pl', state.pullDir],
      ['着色强度', 'wk', `${(state.wearK * 100).toFixed(0)} %`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.toe.textContent = `${P.toe.toFixed(1)} mm`;
    c.ws.innerHTML = state.wearSide === 'feather' ? '<span class="ev-bad">羽状磨损</span>' : '<span class="ev-good">无</span>';
    c.pl.textContent = state.pullDir;
    c.wk.textContent = `${(state.wearK * 100).toFixed(0)} %`;
  },
});

CHAPTERS.push({
  title: '外倾角与轮胎偏磨（着色）',
  cam: { pos: [10, 6, 14], tgt: [16, 4.2, 8] },
  lesson: `<p>拉「外倾」滑块（−2~+2°）：<b>车轮正视方向倾斜</b>（可视化）+ 轮胎侧壁偏磨着色：</p>
<ul><li>正外倾（顶端外倾）> 1.2°：<b>外侧偏磨</b>（轮胎偏棕）+ 向右跑偏</li>
<li>负外倾（顶端内倾）< −1.2°：<b>内侧偏磨</b>（轮胎偏蓝亮）+ 向左跑偏</li></ul>
<p>现代车多为<b>轻微负外倾</b>（过弯抓地）——长期超限负外倾同样磨内侧。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '外倾角', min: -2, max: 2, step: 0.1, value: P.camber, unit: ' °', onInput: (v) => { P.camber = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('正外倾 +1.8°', () => { P.camber = 1.8; }),
      mkBtn('负外倾 −1.8°', () => { P.camber = -1.8; }),
      mkBtn('规范 −0.5°', () => { P.camber = -0.5; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('正视看车轮倾斜方向；轮胎着色=偏磨部位（棕=外侧/蓝亮=内侧）'));
  },
  hud(box) {
    const c = hudCard([
      ['外倾', 'cb', `${P.camber.toFixed(1)} °`],
      ['偏磨部位', 'ws', state.wearSide === 'outer' ? '外侧' : state.wearSide === 'inner' ? '内侧' : '无'],
      ['跑偏', 'pl', state.pullDir],
      ['前束（对照）', 'toe', `${P.toe.toFixed(1)} mm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cb.textContent = `${P.camber.toFixed(1)} °`;
    c.ws.innerHTML = state.wearSide === 'outer' ? '<span class="ev-bad">外侧</span>' : state.wearSide === 'inner' ? '<span class="ev-bad">内侧</span>' : '<span class="ev-good">无</span>';
    c.pl.textContent = state.pullDir;
    c.toe.textContent = `${P.toe.toFixed(1)} mm`;
  },
});

CHAPTERS.push({
  title: '定位失调与跑偏（双向分支）',
  cam: { pos: [10, 5.4, 12], tgt: [15, 4.2, 8.5] },
  lesson: `<p><b>双向复现</b>定位失调分支：</p>
<ul><li><b>触发</b>：负外倾 −1.8°（超 1.2° 阈值）→ 内侧偏磨着色+「外倾失调告警」+向左跑偏</li>
<li><b>恢复</b>：调回规范 −0.5° → 着色清除、告警清除、直行不跑偏</li></ul>
<p>诊断口诀：<span class="hl">磨内侧查负外倾、磨外侧查正外倾、羽状查前束——跑偏方向与磨损侧对应</span>。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '定位正常：轮胎蓝色、直行不跑偏。');
    cap.id = 'gjAlCap';
    c.append(cap);
    c.appendChild(mkSlider({ label: '外倾角', min: -2, max: 2, step: 0.1, value: P.camber, unit: ' °', onInput: (v) => { P.camber = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('失调演示（−1.8°）', () => { P.camber = -1.8; }, true),
      mkBtn('恢复规范（−0.5°）', () => { P.camber = -0.5; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('失调 → 告警+着色；恢复 → 告警清除着色消退——双向可复现'));
  },
  hud(box) {
    const c = hudCard([
      ['外倾', 'cb', `${P.camber.toFixed(1)} °`],
      ['偏磨', 'ws', state.wearSide === 'none' ? '无' : state.wearSide === 'inner' ? '内侧' : state.wearSide === 'outer' ? '外侧' : '羽状'],
      ['告警', 'al', state.alarm ? '有' : '无'],
      ['跑偏', 'pl', state.pullDir],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cb.textContent = `${P.camber.toFixed(1)} °`;
    c.ws.innerHTML = state.wearSide === 'none' ? '<span class="ev-good">无</span>' : `<span class="ev-bad">${state.wearSide === 'inner' ? '内侧' : state.wearSide === 'outer' ? '外侧' : '羽状'}</span>`;
    c.al.innerHTML = state.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
    c.pl.textContent = state.pullDir;
  },
});

CHAPTERS.push({
  title: '定位调整作业（排序练习）',
  cam: { pos: [2, 26, 10], tgt: [0, 2, 0] },
  lesson: `<p><b>调整作业顺序</b>（后轮基准优先）：</p>
<ul><li>① 右后 → ② 左后（锁定后轮推进线基准）</li>
<li>③ 左前 → ④ 右前（基准锁定后调前轮前束）</li>
<li>每轮：松横拉杆锁紧螺母 → 旋转拉杆等量调整 → 锁紧 → 靶标读数确认</li></ul>
<p class="hl">顺序错误会被拦截并给原因——后轮基准未锁定前调前束，整车跑偏照旧。</p>`,
  mount(c) {
    c.appendChild(mkHint('按提示顺序点选四轮完成定位调整（后轮基准→前轮）'));
    const box = el('div', 'gj-sort');
    box.id = 'gjSort';
    c.appendChild(box);
    buildSortBoxInto(box);
  },
  hud(box) {
    const c = hudCard([
      ['调整进度', 'pg', `${state.sort.progress}/4`],
      ['当前应调', 'nx', SORT_STEPS[state.sort.progress] ? WHEELS[SORT_STEPS[state.sort.progress].key].name : '完成'],
      ['完成', 'dn', state.sort.done ? '是' : '否'],
      ['靶标', 'tg', '4 只在线'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${state.sort.progress}/4`;
    c.nx.textContent = SORT_STEPS[state.sort.progress] ? WHEELS[SORT_STEPS[state.sort.progress].key].name : '完成';
    c.dn.innerHTML = state.sort.done ? '<span class="ev-good">完成</span>' : '调整中';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [4, 26, 18], tgt: [0, 2, 0] },
  lesson: `<p>四轮定位作业安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>举升平台<b>水平校准</b>后再测量</div>
<div>胎压<b>调到标准值</b>再上靶标</div>
<div>转向盘<b>固定器锁止</b>防转动</div>
<div>调整前<b>松开锁紧螺母</b>，勿硬拧</div>
<div>横拉杆<b>两侧等量</b>调整防跑偏</div>
<div>锁紧后<b>复测靶标读数</b>确认</div>
<div>转角盘<b>滑动自如</b>，定期清理</div>
<div>作业中<b>禁止站到车下</b></div>
<div>靶标轻拿轻放，<b>跌落即校验</b></div>
<div>调试后<b>路试验证跑偏</b>与方向盘正位</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先通读左侧安全十条，点「开始随堂检测」——答完即时亮分'));
    c.appendChild(mkWideBtn('📝 开始随堂检测（6 题）', () => quizOpen(), true));
    if (quiz.best) c.appendChild(mkWideBtn('查看上次成绩', () => { toast(`最好成绩 ${quiz.best}/${QUESTIONS.length} 题`, 'ok'); }));
  },
  hud(box) {
    const c = hudCard([
      ['检测题数', 'total', `${QUESTIONS.length} 题`],
      ['最好成绩', 'best', quiz.best ? `${quiz.best} / ${QUESTIONS.length}` : '—'],
      ['及格线', 'pass', '80 分（答对 5 题）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

function applyStill() {
  if (!STILL) return;
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'piston-near', 'valve-near', 'crank-near', 'belt-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { P.toe = 2.5; P.camber = -0.5; }   // 前束章：大前束偏转可视化
    if (i === 3) { P.camber = 1.8; P.toe = 0; }       // 外倾章：正外倾外侧偏磨着色
    if (i === 4) { P.camber = -1.8; P.toe = 0; }      // 分支章：负外倾失调+内侧偏磨+告警定格
    if (i === 5) { P.toe = -2.2; P.camber = -0.5; }   // 调整章：前束羽状磨损演示
    stepAlign(0.05);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    stepAlign(0.001);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  camera.lookAt(controls.target);
  controls.update();
  window.__gjWheelAlignment.ready = true;
}

/* ============================== 主循环 ============================== */

const clock = new THREE.Clock();
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepAlign(dt);
  // 车轮旋转（前左与后右详做轮）
  machine.traverse((o) => {
    if (o.userData && o.userData.spin && o.userData.spin.isGroup) {
      o.userData.spin.rotation.z = -state.wheelSpin * 3;
    }
  });
  // 储液罐液位
  if (!window._resFluid) {
    machine.traverse((o) => { if (o.name === 'fluid-level') window._resFluid = o; });
  }
  const resFluid = window._resFluid;
  if (resFluid) {
    const h = 0.3 + 1.2 * (state.fluidPct / 100);
    resFluid.scale.y = h / 0.5;
    resFluid.position.y = 4.3 - 0.65 + h / 2;
  }
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjWheelAlignment = {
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
  toggleRun,
  setParams(o) { Object.assign(P, o); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  toggleRun,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
    getState() {
    return {
      chapter: currentCh + 1,
      toe: P.toe, camber: P.camber,
      wearSide: state.wearSide, pullDir: state.pullDir, wearK: +state.wearK.toFixed(2),
      alarm: state.alarm,
      sort: { progress: state.sort.progress, done: state.sort.done, lastWrong: state.sort.lastWrong, msg: state.sort.msg.slice(0, 60), next: null },
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

/* 确定性乱序（固定种子） */
function shuffledDisplay() {
  let seed = 20261121;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = SORT_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  return arr;
}

/* 定位调整顺序练习（排序模板：后轮基准→前轮前束） */
function buildSortBoxInto(box) {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `定位调整顺序练习 <b>${state.sort.progress}/${SORT_STEPS.length}</b>`));
  const steps = el('div', 'sort-steps');
  for (const key of shuffledDisplay()) {
    const st = SORT_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', `${WHEELS[key].name}轮调整`);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const s2 = state.sort;
      const isNext = SORT_STEPS[s2.progress] && SORT_STEPS[s2.progress].key === key;
      sortPick(key);
      if (!isNext) {
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      }
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg' + (state.sort.lastWrong ? ' bad' : ''), state.sort.msg));
  box.appendChild(wrap);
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
    const key = 'edulab-gjwa-acc-' + acc.dataset.acc;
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

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  frameBuild();
  frontBuild();
  pipeBuild();
  wheelBuild('RF', 'simple');
  wheelBuild('LF', 'disc');
  wheelBuild('RR', 'simple');
  wheelBuild('LL', 'drum');
  stepAlign(0.001);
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
  window.__gjWheelAlignment.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-brake-system] boot failed:', err);
}
window.addEventListener('resize', onResize);
