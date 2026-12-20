/* EduLab · 工匠学院 lab-gj-hydraulic.js — 液压传动实训（制造业·液压机/升降平台情境，GJ-35）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由汽车制动系统版复制改编（GJ-05 批）。
   培训依据：《装配钳工国家职业技能标准》（2009 年修订）职业编码 6-31-01-02（人社部颁布）。
     说明：液压传动装置安装与调试对应钳工「液压传动」知识要点（乳化液/油压回路），
     页面只标标准名与职业编码、不落具体条目号；术语（液压泵/溢流阀/换向阀/液压缸/
     系统压力/推力/回油）与职业通用教材一致。
   教学核心：液压传动回路（油箱→液压泵→溢流阀→换向阀→液压缸→油箱）——换向阀切换
     活塞往复+油液粒子流向反转；溢流阀设定压力与负载联动（超载溢流分流+活塞不动告警，
     双向分支）；活塞推力=系统压力×缸面积。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学参数
const SPEC = {
  boreArea: 20,        // 液压缸有效面积 cm²（柱塞 φ160 → 20cm²）
  reliefMin: 1,        // 溢流阀设定下限 MPa
  reliefMax: 8,       // 溢流阀设定上限 MPa
  reliefFactory: 5,    // 出厂整定 MPa
};

const P = { relief: 5, load: 500, flow: 30 }; // 溢流阀设定 MPa / 负载 kg / 泵流量 %

/* 液压回路教学式：
   负载压力 pLoad = 负载力/缸面积 = load×9.8 / (boreArea×10⁻⁴) / 10⁶ → MPa（简化 load/81.6） */
function calcLoadPressure() { return (P.load * 9.8) / (SPEC.boreArea * 1e-4) / 1e6; }
function calcSysPressure() {
  const pl = calcLoadPressure();
  return Math.min(pl, P.relief); // 系统压力被溢流阀钳制：超载部分经溢流阀回油箱
}
function calcThrust() { return calcSysPressure() * 1e6 * SPEC.boreArea * 1e-4 / 1000; } // kN
function calcStrokeSpeed() {
  const pl = calcLoadPressure();
  return pl > P.relief ? 0 : P.flow * 0.45; // cm/s（溢流全开时活塞不动）
}
function overflowing() { return calcLoadPressure() > P.relief + 0.05; }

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
  { key: 'tank', name: '油箱', anchor: [9.6, 3.0, 0], desc: '储存液压油并散热沉淀杂质：液位过低泵会吸空产生气蚀——「先看油位再开机」。' },
  { key: 'pump', name: '液压泵', anchor: [7.2, 1.8, 0], desc: '把电机机械能转为油液压力能（本台柱塞泵）：吸油口从油箱吸油、出油口送压力油——系统压力源。' },
  { key: 'relief', name: '溢流阀', anchor: [5.4, 2.0, -3.4], desc: '系统安全阀：压力超过设定值时开口泄油回油箱，把系统压力钳制在整定值——超载保护的核心。' },
  { key: 'valve', name: '换向阀', anchor: [3.4, 2.0, 0], desc: '改变油液流动方向：手柄左位活塞伸出、右位缩回——活塞往复全靠它换向。' },
  { key: 'cylinder', name: '液压缸', anchor: [-6, 3.3, 0], desc: '把液压能转为直线推力：压力油进无杆腔推活塞杆伸出——推力=系统压力×缸有效面积。' },
  { key: 'load', name: '负载平台', anchor: [-11, 3.6, 0], desc: '被推动的负载（砝码+平台模拟升降台）：负载压力超过溢流阀整定值时活塞推不动。' },
  { key: 'pipe', name: '管路', anchor: [2, 1.2, 4.6], desc: '钢管把压力油从泵送到换向阀、液压缸，回油管接回油箱——管内油液流动方向由换向阀决定。' },
  { key: 'pressuregauge', name: '压力表', anchor: [1.6, 4.4, -1.2], desc: '读取系统压力：表读数被溢流阀钳制在整定值——看表即知系统是否溢流。' },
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
let pedalGroup, masterPiston, flowDots, bubbleMesh, pistonRod, loadTable, valveLever, fluidLevel;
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

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* 泵站：油箱 + 液压泵 + 溢流阀 + 换向阀 + 压力表（变体改编核心） */
function frontBuild() {
  // 油箱（原储液罐位放大）
  const res = partGroup(machine, 'tank');
  res.add(mesh(box(2.6, 3.0, 3.2), CM.reservoir(), { p: [9.6, 3.0, 0], cast: true }));
  fluidLevel = mesh(box(2.3, 1.4, 2.9), CM.fluid(), { p: [9.6, 2.2, 0] }); // 油位
  res.add(fluidLevel);
  res.add(mesh(box(2.7, 0.16, 3.3), CM.steelDark(), { p: [9.6, 4.6, 0] })); // 盖
  res.add(mesh(cyl(0.22, 0.22, 0.5, 14), CM.steel(), { p: [9.6, 4.9, 0] })); // 空气滤清器

  // 液压泵（柱塞泵：泵体+电机+旋转轴）
  const master = partGroup(machine, 'pump');
  masterPiston = mesh(cyl(0.5, 0.5, 2.2, 24), CM.master(), { p: [7.2, 1.8, 0], r: [0, 0, Math.PI / 2], cast: true });
  master.add(masterPiston);
  master.add(mesh(box(1.6, 1.6, 1.8), CM.absPump(), { p: [7.2, 1.8, -1.8], cast: true })); // 电机
  master.add(bakedMesh([
    [cyl(0.24, 0.24, 1.6, 14), 7.2, 1.8, -0.9],
  ], CM.steel()));

  // 溢流阀（阀块+调压弹簧+螺钉）
  const abs = partGroup(machine, 'relief');
  abs.add(mesh(box(1.6, 1.8, 1.6), CM.absPump(), { p: [5.4, 2.0, -3.4], cast: true }));
  abs.add(mesh(cyl(0.26, 0.26, 1.2, 14), CM.steel(), { p: [5.4, 3.2, -3.4] })); // 调压螺钉
  abs.add(mesh(cyl(0.44, 0.44, 0.24, 18), CM.dial ? CM.dial() : CM.steelDark(), { p: [5.4, 3.9, -3.4] })); // 锁紧螺母

  // 换向阀（阀块+左右位手柄）
  const vg = partGroup(machine, 'valve');
  vg.add(mesh(box(1.7, 1.4, 1.3), CM.absPump(), { p: [3.4, 2.0, 0], cast: true }));
  valveLever = partGroup(machine, 'valve-lever');
  valveLever.add(mesh(cyl(0.1, 0.1, 1.6, 10), CM.steel(), { r: [Math.PI / 2, 0, 0] }));
  valveLever.add(mesh(cyl(0.18, 0.18, 0.3, 12), CM.pad ? CM.pad() : CM.steelDark(), { p: [0, 0, 0.8] }));
  valveLever.position.set(3.4, 2.0, 0.2);
  valveLever.rotation.x = -0.35; // 初始左位（伸出）
  vg.add(valveLever);

  // 压力表（立在阀块旁小杆上）
  const pg = partGroup(machine, 'pressuregauge');
  pg.add(mesh(cyl(0.06, 0.06, 2.2, 10), CM.steel(), { p: [1.6, 2.2, -1.2] }));
  pg.add(mesh(cyl(0.55, 0.55, 0.16, 26), CM.steelDark(), { p: [1.6, 4.4, -1.2], r: [Math.PI / 2, 0, 0], cast: true }));
  pg.add(mesh(cyl(0.42, 0.42, 0.18, 26), CM.reservoir(), { p: [1.6, 4.4, -1.2], r: [Math.PI / 2, 0, 0] }));
}

/* 管路：泵→换向阀→液压缸→油箱 回路（TubeGeometry + 流动光点，方向随换向阀反转） */
function pipeBuild() {
  const g = new THREE.Group();
  g.name = 'part-pipe';
  const mkCurve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const routes = [
    { key: 'P', pts: [[7.2, 1.8, 0], [5.6, 1.7, 0.2], [3.4, 1.5, 0]] },        // 泵→换向阀
    { key: 'A', pts: [[3.4, 1.6, 0.6], [-1, 1.9, 0.6], [-4.8, 2.9, 0.2]] },     // 换向阀 A 口→缸无杆腔
    { key: 'B', pts: [[3.4, 1.4, -0.6], [-1, 1.2, -1.4], [-4.2, 1.2, -1.0], [-4.6, 2.4, -0.6]] }, // 换向阀 B 口→缸有杆腔
    { key: 'T', pts: [[3.0, 1.4, 0.4], [6.2, 1.1, 1.4], [8.8, 1.3, 0.8]] },     // 换向阀 T 口→油箱（回油）
    { key: 'D', pts: [[5.4, 2.0, -2.6], [5.0, 1.6, -1.6], [4.2, 1.5, -0.8]] },  // 溢流阀→换向阀 P 口（溢流分流）
    { key: 'S', pts: [[8.6, 1.6, 0], [8.6, 1.4, 0], [8.4, 1.5, 0]] },           // 泵吸油口→油箱
  ];
  for (const r of routes) {
    const curve = mkCurve(r.pts);
    const tube = mesh(new THREE.TubeGeometry(curve, 40, 0.09, 10, false), CM.pipe());
    g.add(tube);
    flowCurves.push({ curve, key: r.key });
  }
  machine.add(g);

  // 流动光点（InstancedMesh）
  const N = 44;
  flowDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), CM.flowDot(), N);
  flowDots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flowDots.frustumCulled = false;
  scene.add(flowDots);
  for (let i = 0; i < N; i++) {
    flowState.push({ curveIdx: i % flowCurves.length, t: Math.random(), speed: 0.25 + Math.random() * 0.2, on: false });
  }
  // 空气泡（气蚀示意）
  bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), CM.bubble(), 12);
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bubbleMesh.frustumCulled = false;
  scene.add(bubbleMesh);
  for (let i = 0; i < 12; i++) {
    bubbles.push({ curveIdx: 5 + (i % 2), t: Math.random(), speed: 0.18 + Math.random() * 0.15, on: false });
  }
}

/* 液压缸 + 活塞杆 + 负载平台（变体改编核心：替代四轮车辆） */
function wheelBuild(key, type) { // 保留函数名减少改动面：只在此处调用一次
  const g = new THREE.Group();
  g.name = 'part-none';
  // 缸体（卧式，尾部铰接在台面）
  const cg = partGroup(g, 'cylinder');
  cg.position.set(-6.0, 3.3, 0);
  cg.add(mesh(cyl(0.9, 0.9, 4.4, 32), CM.master(), { r: [0, 0, Math.PI / 2], cast: true }));
  cg.add(mesh(cyl(1.02, 1.02, 0.5, 32), CM.steelDark(), { p: [1.9, 0, 0], r: [0, 0, Math.PI / 2] })); // 缸头端盖
  cg.add(mesh(cyl(0.9, 0.9, 0.4, 32), CM.steelDark(), { p: [-1.95, 0, 0], r: [0, 0, Math.PI / 2] })); // 尾端盖
  cg.add(mesh(cyl(0.14, 0.14, 0.5, 10), CM.steel(), { p: [1.4, 0.95, 0.2] })); // 进油口
  // 活塞杆（伸出方向 +x：换向阀 dir 决定伸缩）
  pistonRod = new THREE.Group();
  pistonRod.name = 'part-cylinder';
  pistonRod.add(mesh(cyl(0.34, 0.34, 5.4, 20), CM.spindle ? CM.spindle() : CM.steel(), { r: [0, 0, Math.PI / 2], p: [2.7, 0, 0], cast: true }));
  pistonRod.position.set(-3.6, 3.3, 0);
  g.add(pistonRod);
  // 负载平台（砝码×3 + 平台板，随活塞杆平移）
  const lg = partGroup(g, 'load');
  loadTable = new THREE.Group();
  loadTable.add(mesh(box(3.4, 0.34, 2.6), CM.frame(), { p: [0, -0.5, 0], cast: true, recv: true }));
  loadTable.add(bakedMesh([
    [box(1.0, 0.8, 1.0), -0.8, 0.25, 0],
    [box(1.0, 0.8, 1.0), 0.5, 0.25, 0.2],
    [box(1.0, 0.8, 1.0), -0.1, 1.05, 0],
  ], CM.absPump()));
  loadTable.position.set(0.9, 4.1, 0);
  lg.add(loadTable);
  // 导向支座（滚轮导轨示意）
  lg.add(bakedMesh([
    [box(0.3, 0.3, 0.3), -1.4, -1.0, 0.9],
    [box(0.3, 0.3, 0.3), 1.4, -1.0, 0.9],
    [box(0.3, 0.3, 0.3), -1.4, -1.0, -0.9],
    [box(0.3, 0.3, 0.3), 1.4, -1.0, -0.9],
  ], CM.steelDark()));
  g.position.set(0, 0, 0);
  machine.add(g);
  return g;
}

/* ============================== 状态与工况 ============================== */

const state = {
  alarm: null,
  dir: 1,             // 换向阀位：1=左位（活塞伸出）-1=右位（缩回）
  strokeK: 0,         // 活塞行程 0~1（往复动画进度）
  moving: false,      // 泵供油中
  reliefFlow: false,  // 溢流分流显示
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

/* 换向阀切换（本变体核心交互）：左位伸出 / 右位缩回；油液粒子流向随 dir 反转 */
function toggleValve(dir) {
  state.dir = dir;
  state.moving = true;
  if (valveLever) valveLever.rotation.x = dir === 1 ? -0.35 : 0.35;
  const pl = calcLoadPressure();
  if (overflowing()) {
    state.reliefFlow = true;
    setAlarm(`溢流阀整定 ${P.relief.toFixed(1)} MPa < 负载压力 ${pl.toFixed(1)} MPa：溢流口全开泄油，活塞推不动负载`);
  } else {
    state.reliefFlow = false;
    clearAlarm();
    toast(`换向阀${dir === 1 ? '左位' : '右位'}：活塞${dir === 1 ? '伸出' : '缩回'}，系统压力 ${calcSysPressure().toFixed(1)} MPa 推力 ${calcThrust().toFixed(1)} kN`, 'ok', 3600);
  }
}
function stopPump() {
  state.moving = false;
  toast('泵停机：活塞保持原位（换向阀中位封闭）', 'ok', 2600);
}
function stepHydraulic(dt) {
  // 活塞往复：溢流时不动
  if (state.moving && !overflowing()) {
    const v = calcStrokeSpeed() * 0.06; // 显示速率
    state.strokeK = THREE.MathUtils.clamp(state.strokeK + state.dir * v * dt, 0, 1);
    if (state.strokeK >= 1 && state.dir === 1) { state.moving = false; toast('活塞到位（全行程伸出）', 'ok', 2600); }
    if (state.strokeK <= 0 && state.dir === -1) { state.moving = false; toast('活塞缩回原位', 'ok', 2600); }
  }
  if (pistonRod) pistonRod.position.x = -3.6 + state.strokeK * 2.6;
  if (loadTable) loadTable.position.x = 0.9 + state.strokeK * 2.6;
  if (valveLever) valveLever.rotation.x = state.dir === 1 ? -0.35 : 0.35;
  // 泵轴旋转（供油时）
  if (masterPiston) masterPiston.rotation.z += (state.moving ? dt * 6 : 0);
  // 油液粒子：供油时沿「供油回路」流动，方向随 dir 反转；溢流时 P/T 段高速分流
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const f of flowState) {
    const key = flowCurves[f.curveIdx].key;
    const supply = key === 'P' || key === (state.dir === 1 ? 'A' : 'B');
    const ret = key === (state.dir === 1 ? 'B' : 'A') || key === 'T';
    const reliefKey = key === 'D';
    const show = state.moving && (supply || ret || (state.reliefFlow && reliefKey));
    const spd = reliefKey ? f.speed * 2.4 : f.speed;
    if (show) {
      f.t = (f.t + spd * dt) % 1;
      if (ret && state.dir === -1) f.t = 1 - f.t; // 缩回时回油方向反转
      const c = flowCurves[f.curveIdx].curve;
      const p = c.getPointAt(Math.min(0.999, f.t));
      dummy.position.copy(p);
      dummy.scale.setScalar(reliefKey && state.reliefFlow ? 1.3 : 1);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    flowDots.setMatrixAt(k++, dummy.matrix);
  }
  flowDots.instanceMatrix.needsUpdate = true;
  // 气蚀气泡（吸空示意，液位低时……教学简化：常隐）
  let b = 0;
  for (const bb of bubbles) {
    dummy.position.set(0, -50, 0);
    dummy.scale.setScalar(0.001);
    dummy.updateMatrix();
    bubbleMesh.setMatrixAt(b++, dummy.matrix);
  }
  bubbleMesh.instanceMatrix.needsUpdate = true;
}

/* 溢流阀整定检查（双向分支核心） */
function reliefCheck() {
  if (overflowing()) {
    setAlarm(`溢流阀整定 ${P.relief.toFixed(1)} MPa 低于负载压力 ${calcLoadPressure().toFixed(1)} MPa——活塞推不动，请上调整定值或减小负载`);
    return false;
  }
  clearAlarm();
  return true;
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
  { q: '液压系统中溢流阀的主要作用是？', opts: ['提高泵的流量', '把系统压力钳制在整定值，超压泄油保护系统', '过滤油液杂质', '冷却液压油'], correct: 1, why: '溢流阀是系统安全阀：压力超过整定值即开口泄油回油箱，系统压力被钳在整定值——负载超载时活塞推不动但系统不过载（本页第 3 章可双向复现）。' },
  { q: '换向阀切换油口后，液压缸活塞会？', opts: ['停止不动', '改变运动方向（往复）', '自动加速', '失去压力'], correct: 1, why: '换向阀改变油路：压力油进无杆腔活塞伸出、进有杆腔缩回——活塞往复全靠换向阀换向（本页第 4 章可切换看油液粒子流向反转）。' },
  { q: '活塞推力的大小等于？', opts: ['泵的流量×油密度', '系统压力×缸有效面积', '负载重量', '溢流阀整定值×管长'], correct: 1, why: '推力 F = 系统压力 × 缸有效面积（本台 80cm²：9MPa 推力约 72kN）——压力被溢流阀钳制时推力也就封顶。' },
  { q: '溢流阀整定值低于负载所需压力时，活塞会？', opts: ['推得更快', '推不动负载，泵的油大部分经溢流阀回油箱', '压力自动升高顶开负载', '缸反向运动'], correct: 1, why: '负载压力=负载力/缸面积；溢流阀整定低于它时溢流口全开、系统压力被钳在整定值——推力不足推不动，油经溢流阀分流回油箱（本页分支可复现）。' },
  { q: '液压泵吸空（油箱液位过低）最直接的后果是？', opts: ['压力升高', '泵吸入空气产生气蚀、噪声振动并损坏泵', '油液变稠', '活塞自动缩回'], correct: 1, why: '液位过低泵吸油口露空，吸入空气产生气蚀——噪声振动、输出压力波动甚至损坏泵。开机前先看油位（本页油箱部件说明）。' },
  { q: '液压油在回路里的流动方向由什么决定？', opts: ['油箱位置', '换向阀的阀位', '管径粗细', '油液温度'], correct: 1, why: '换向阀切换 P→A 或 P→B 油口，决定压力油进无杆腔还是有杆腔——管内油液流向（回油方向）随之反转（本页粒子动画可见）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '主缸/助力器/盘鼓式/排气的要点都掌握了。' : '回看第 2/3/6 章，重点复习传力链路与排气顺序。'}</p></div>`;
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
  clearAlarm();
  Object.assign(P, { relief: SPEC.reliefFactory, load: 500, flow: 30 });
  state.dir = 1;
  state.strokeK = 0;
  state.moving = false;
  state.reliefFlow = false;
  if (pistonRod) pistonRod.position.x = -3.6;
  if (loadTable) loadTable.position.x = 0.9;
  if (valveLever) valveLever.rotation.x = -0.35;
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：液压工况复位（溢流 5MPa/负载 500kg）', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '液压传动回路总体构造',
  cam: { pos: [10, 15, 21], tgt: [0, 1, 0] },
  lesson: `<p>液压传动的本质：<b>泵把机械能转为油液压力能 → 阀控制方向与压力 → 液压缸把压力能转为直线推力</b>。本台回路：<b>油箱 → 液压泵 → 溢流阀 → 换向阀 → 液压缸 → 油箱</b>（回油管接回油箱循环）。</p>
<p>点击部件认一遍：<span class="hl">油箱（供油散热）、液压泵（压力源）、溢流阀（安全钳制）、换向阀（方向控制）、液压缸（执行）</span>——五个部件就是全部主线。</p>
<p class="hl">安全底线：系统带压时严禁拆管接头；检修先停泵卸压；油温超 60℃ 停机冷却。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认五大部件，点击看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['系统压力', 'sp', `${calcSysPressure().toFixed(1)} MPa`],
      ['负载压力', 'lp', `${calcLoadPressure().toFixed(1)} MPa`],
      ['溢流整定', 'rv', `${P.relief.toFixed(1)} MPa`],
      ['活塞状态', 'ps', state.moving ? '运动中' : '停止'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.sp.innerHTML = overflowing() ? `<span class="ev-bad">${calcSysPressure().toFixed(1)} MPa（溢流中）</span>` : `${calcSysPressure().toFixed(1)} MPa`;
    c.lp.textContent = `${calcLoadPressure().toFixed(1)} MPa`;
    c.ps.textContent = state.moving ? (overflowing() ? '<span class="ev-bad">憋压不动</span>' : (state.dir === 1 ? '伸出中' : '缩回中')) : '停止';
  },
});

CHAPTERS.push({
  title: '液压泵与油箱',
  cam: { pos: [9.5, 6.5, 6.5], tgt: [8.6, 2.2, 0] },
  lesson: `<p><b>液压泵</b>把电机机械能转为压力能（本台柱塞泵）：吸油口接油箱、出油口送压力油——注意泵的吸油是靠「负压+大气压」压进来的，<b>不是泵把油抽上来的</b>。</p>
<p><b>油箱</b>三大职能：储油、散热、沉淀杂质。液位过低泵吸空会产生<b>气蚀</b>（气泡进泵爆裂侵蚀）——<span class="hl">开机前先看油位，是液压工第一条纪律</span>。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看泵站特写', () => { flyTo([9.5, 5.2, 4.6], [8.8, 2.4, 0]); setPicked('pump'); }));
    c.appendChild(mkHint('泵的吸油靠大气压压入——所以油箱常带空气滤清器维持箱内气压'));
  },
  hud(box) {
    const c = hudCard([
      ['泵状态', 'pp', state.moving ? '供油中' : '停机'],
      ['油位', 'fl', '正常'],
      ['泵转速', 'pr', state.moving ? `${(P.flow * 14).toFixed(0)} r/min` : '0'],
      ['气蚀风险', 'cv', '低'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pp.innerHTML = state.moving ? '<span class="ev-good">供油中</span>' : '停机';
    c.pr.textContent = state.moving ? `${(P.flow * 14).toFixed(0)} r/min` : '0';
  },
});

CHAPTERS.push({
  title: '溢流阀与压力钳制（本页核心）',
  cam: { pos: [6.8, 5.4, 2.2], tgt: [5.4, 2.4, -2.6] },
  lesson: `<p><b>溢流阀</b>是液压系统的「保险丝」：压力超过整定值时阀口开启，把多余的油泄回油箱——<b>系统压力被钳制在整定值</b>。</p>
<p>关键关系：<b>负载压力 = 负载力 ÷ 缸面积</b>。负载 500kg 对应约 2.5MPa；若溢流阀只整定 1.5MPa，系统压力被钳在 1.5MPa → 推力不足 → <span class="hl">活塞推不动，油全部经溢流阀分流回油箱（粒子分流动画可见）</span>。</p>
<p class="hl">双向分支：把整定值拉到负载压力以下看憋压告警；拉回合理值活塞恢复动作。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', `当前：整定 ${P.relief.toFixed(1)} MPa / 负载压力 ${calcLoadPressure().toFixed(1)} MPa——${overflowing() ? '<b style="color:#c96b62">溢流分流中</b>' : '<b style="color:#3fa96f">压力裕度充足</b>'}。`);
    cap.id = 'gjDialCap';
    const sR = mkSlider({ label: '溢流阀整定压力', min: SPEC.reliefMin, max: SPEC.reliefMax, step: 0.5, value: P.relief, unit: ' MPa', onInput: (v) => {
      P.relief = v;
      reliefCheck();
      cap.innerHTML = `整定 ${P.relief.toFixed(1)} MPa / 负载压力 ${calcLoadPressure().toFixed(1)} MPa——${overflowing() ? '<b style="color:#c96b62">溢流分流中（推力不足）</b>' : '<b style="color:#3fa96f">压力裕度充足</b>'}。`;
    } });
    const sL = mkSlider({ label: '负载', min: 100, max: 900, step: 50, value: P.load, unit: ' kg', onInput: (v) => {
      P.load = v;
      reliefCheck();
      cap.innerHTML = `负载 ${P.load}kg（压力 ${calcLoadPressure().toFixed(1)} MPa）/ 整定 ${P.relief.toFixed(1)} MPa——${overflowing() ? '<b style="color:#c96b62">溢流分流中</b>' : '<b style="color:#3fa96f">充足</b>'}。`;
    } });
    c.append(cap, sR, sL);
    c.appendChild(mkHint('整定值×缸面积（20cm²）=最大推力封顶——「钳制」是溢流阀的全部秘密'));
  },
  hud(box) {
    const c = hudCard([
      ['溢流整定', 'rv', `${P.relief.toFixed(1)} MPa`],
      ['负载压力', 'lp', `${calcLoadPressure().toFixed(1)} MPa`],
      ['系统压力', 'sp', `${calcSysPressure().toFixed(1)} MPa`],
      ['溢流状态', 'of', overflowing() ? '分流中' : '关闭'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.of.innerHTML = overflowing() ? '<span class="ev-bad">分流中</span>' : '<span class="ev-good">关闭</span>';
    c.sp.innerHTML = overflowing() ? `<span class="ev-bad">${calcSysPressure().toFixed(1)} MPa</span>` : `${calcSysPressure().toFixed(1)} MPa`;
  },
});

CHAPTERS.push({
  title: '换向阀与活塞往复',
  cam: { pos: [3.8, 6.0, 5.0], tgt: [0.5, 3.0, 0] },
  lesson: `<p><b>换向阀</b>是回路的「方向盘」：手柄左位，压力油 P→A 进无杆腔，活塞<b>伸出</b>、B 口回油；手柄右位，P→B 进有杆腔，活塞<b>缩回</b>、A 口回油——管内油液流向随阀位反转。</p>
<p>看右侧粒子动画：<span class="hl">阀位切换瞬间，管内光点流向整体反转——这就是「换向」</span>。活塞杆推负载平台沿导轨平移。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const row = el('div', 'pn-row');
    const bE = el('button', 'gj-pbtn grn', '◀ 左位：活塞伸出');
    const bR = el('button', 'gj-pbtn', '右位：活塞缩回 ▶');
    const bS = el('button', 'gj-pbtn red', '泵停机');
    bE.type = bR.type = bS.type = 'button';
    bE.addEventListener('click', () => { reliefCheck() && toggleValve(1); });
    bR.addEventListener('click', () => { reliefCheck() && toggleValve(-1); });
    bS.addEventListener('click', () => stopPump());
    row.append(bE, bR, bS);
    wrap.append(row);
    c.appendChild(wrap);
    c.appendChild(mkHint('先在上一章把溢流阀整定调好（≥负载压力），否则换向阀一切换就憋压告警'));
  },
  hud(box) {
    const c = hudCard([
      ['阀位', 'vl', state.dir === 1 ? '左位（伸出）' : '右位（缩回）'],
      ['活塞行程', 'sk', `${Math.round(state.strokeK * 100)} %`],
      ['推力', 'th', `${calcThrust().toFixed(1)} kN`],
      ['运动状态', 'mv', state.moving ? '运动中' : '停止'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.vl.textContent = state.dir === 1 ? '左位（伸出）' : '右位（缩回）';
    c.sk.textContent = `${Math.round(state.strokeK * 100)} %`;
    c.th.textContent = `${calcThrust().toFixed(1)} kN`;
    c.mv.innerHTML = state.moving ? (overflowing() ? '<span class="ev-bad">憋压不动</span>' : '运动中') : '停止';
  },
});

CHAPTERS.push({
  title: '液压缸与推力计算',
  cam: { pos: [-4.5, 7.5, 6.5], tgt: [-7, 3.6, 0] },
  lesson: `<p><b>液压缸</b>把压力能转为直线推力：压力油进无杆腔推活塞杆——<b>推力 F = 系统压力 × 缸有效面积</b>。本台柱塞 φ160mm、面积 20cm²：</p>
<ul><li>压力 5MPa → 推力 10kN（约 1 吨）</li>
<li>压力 8MPa → 推力 16kN（约 1.6 吨）——<span class="hl">小缸大力的秘密就是「压力×面积」</span></li>
<li>活塞速度 v = 流量 ÷ 面积：负载越重溢流分流越多，速度越低甚至为 0</li></ul>
<p class="hl">改负载滑块看推力读数与活塞运动状态联动——「推不动」不是缸坏了，是溢流阀把力量封了顶。</p>`,
  mount(c) {
    const sL = mkSlider({ label: '负载', min: 100, max: 900, step: 50, value: P.load, unit: ' kg', onInput: (v) => { P.load = v; reliefCheck(); } });
    const sF = mkSlider({ label: '泵流量', min: 20, max: 100, step: 10, value: P.flow, unit: ' %', onInput: (v) => { P.flow = v; } });
    c.append(sL, sF);
    c.appendChild(mkHint('推力=压力×面积（80cm²）；活塞速度=流量/面积——流量决定快慢、压力决定力气'));
  },
  hud(box) {
    const c = hudCard([
      ['缸面积', 'ar', `${SPEC.boreArea} cm²`],
      ['系统压力', 'sp', `${calcSysPressure().toFixed(1)} MPa`],
      ['活塞推力', 'th', `${calcThrust().toFixed(1)} kN`],
      ['活塞速度', 'vd', `${overflowing() ? 0 : calcStrokeSpeed().toFixed(1)} cm/s`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.th.textContent = `${calcThrust().toFixed(1)} kN`;
    c.vd.textContent = `${overflowing() ? 0 : calcStrokeSpeed().toFixed(1)} cm/s`;
  },
});

CHAPTERS.push({
  title: '液压回路综合演练',
  cam: { pos: [2, 13, 20], tgt: [1, 2.5, 0] },
  lesson: `<p>综合演练：按<b>开机纪律</b>操作一遍完整回路——</p>
<ul><li><b>① 看油位</b>：油箱液位正常才允许启动泵</li>
<li><b>② 定整定</b>：溢流阀整定值 ≥ 负载压力 + 1MPa 裕度</li>
<li><b>③ 启泵换向</b>：泵供油 → 换向阀左位伸出 → 右位缩回 → 往复两次</li>
<li><b>④ 观察压力表</b>：憋压时表读数=溢流整定值（钳制效应）</li></ul>
<p class="hl">演练用右侧三个按钮：整定检查 → 左位伸出 → 右位缩回。</p>`,
  mount(c) {
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('① 整定检查（reliefCheck）', () => { const ok = reliefCheck(); if (ok) toast('整定值 ≥ 负载压力 +裕度：允许启动', 'ok'); }, true),
      mkBtn('② 左位伸出', () => { reliefCheck() && toggleValve(1); }),
      mkBtn('③ 右位缩回', () => { reliefCheck() && toggleValve(-1); }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('顺序错了（没检查整定直接换向）→ 憋压告警——真实系统的压力表会顶满溢流整定值'));
  },
  hud(box) {
    const c = hudCard([
      ['系统压力', 'sp', `${calcSysPressure().toFixed(1)} MPa`],
      ['溢流状态', 'of', overflowing() ? '分流中' : '关闭'],
      ['活塞行程', 'sk', `${Math.round(state.strokeK * 100)} %`],
      ['推力', 'th', `${calcThrust().toFixed(1)} kN`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.of.innerHTML = overflowing() ? '<span class="ev-bad">分流中</span>' : '<span class="ev-good">关闭</span>';
    c.sk.textContent = `${Math.round(state.strokeK * 100)} %`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-5, 14, 22], tgt: [0, 2.5, 0] },
  lesson: `<p>液压传动安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>开机前<b>先看油位</b>，液位过低泵吸空气蚀</div>
<div><b>溢流阀整定</b>须由专人核对，禁止随意调高</div>
<div>系统带压时<b>严禁拆管接头</b>，先停泵卸压</div>
<div>检修前<b>卸压并挂牌</b>，蓄能器存压要放净</div>
<div>高压油射流<b>可穿透皮肤</b>，查漏用纸板不用手</div>
<div>油温超 60℃<b>停机冷却</b>，查冷却器与油位</div>
<div>管路泄漏<b>及时清理</b>，地面油污防滑倒</div>
<div>负载行程内<b>严禁站人</b>，活塞下方加支撑</div>
<div>压力表<b>定期校验</b>，读数异常先停机</div>
<div>工作结束<b>停泵卸压</b>、活塞缩回、断开电源</div>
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
    const key = 'edulab-gjhy-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'disc-near', 'drum-near', 'pedal-near', 'pipe-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { state.strokeK = 0.55; state.dir = 1; }             // 换向章：伸出中
    if (i === 4) { state.strokeK = 0.8; state.dir = 1; state.moving = true; state.reliefFlow = false; } // 液压缸章：负载位
    if (i === 5) { state.reliefFlow = true; state.strokeK = 0.15; }   // 综合演练：憋压示意
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
    if (SHOT === 'disc-near') { state.strokeK = 0.7; state.dir = 1; }  // 缸特写：伸出位
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}

/* ============================== 主循环 ============================== */

const clock = new THREE.Clock();
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepHydraulic(dt);
  // 油箱液位（视觉）
  if (!window._resFluid) {
    machine.traverse((o) => { if (o.name === 'fluid-level') window._resFluid = o; });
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

window.__gjHydraulic = {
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
  setParams(o) { Object.assign(P, o); reliefCheck(); },
  pickIndex: () => {},
  toggleValve,
  stopPump,
  reliefCheck,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      relief: P.relief,
      load: P.load,
      flow: P.flow,
      dir: state.dir,
      strokeK: +(state.strokeK || 0).toFixed(2),
      sysPressure: +calcSysPressure().toFixed(1),
      loadPressure: +calcLoadPressure().toFixed(1),
      thrust: +calcThrust().toFixed(1),
      overflowing: overflowing(),
      moving: state.moving,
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
  frameBuild();
  frontBuild();
  pipeBuild();
  wheelBuild('CYL', 'cylinder'); // 液压缸+负载（单回路）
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
  window.__gjHydraulic.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-hydraulic] boot failed:', err);
}
window.addEventListener('resize', onResize);
