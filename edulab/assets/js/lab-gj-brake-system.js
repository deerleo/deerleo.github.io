/* EduLab · 工匠学院 lab-gj-brake-system.js — 汽车制动系统三维互动实训（汽车维修工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部＋交通运输部颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应标准「制动系统拆装 / 制动系统检修」职业功能
     （能拆装盘式制动器 / 能拆装鼓式制动器 / 能更换制动轮缸 / 能更换制动主缸 / 制动助力器 /
     制动系统组成与工作原理），不编造条目号；术语（制动主缸 / 制动助力器 / 盘式制动器 /
     鼓式制动器 / 制动轮缸（分泵）/ 制动踏板）与标准原文一致。
   教学核心：踩踏板液压传力全链路动画（踏板→主缸→管路油压粒子→轮缸→摩擦片夹紧→车轮减速）+
     摩擦片磨损→制动力矩/制动距离联动 + 制动液更换排气顺序排序练习（右后→左后→右前→左前，
     错序拦截）+「先放气再补液」错误分支→空气进入管路告警。
   教学参数：踏板力 100~500N → 液压压力≈力/50（MPa，教学简化）；制动力矩随压力×摩擦系数衰减；
    制动距离 v²/254φ（60km/h 基准，φ 为附着折算系数）；摩擦片磨损极限 2mm（公开维修手册口径）。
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
  bleedOrder: ['RR', 'LL', 'RF', 'LF'], // 排气顺序：右后→左后→右前→左前（X 型对角远端先排）
};
const WHEELS = {
  RF: { name: '右前', x: 16, z: -8 },
  LF: { name: '左前', x: 16, z: 8 },
  RR: { name: '右后', x: -16, z: -8 },
  LL: { name: '左后', x: -16, z: 8 },
};
const BLEED_STEPS = SPEC.bleedOrder.map((k) => ({
  key: k,
  name: `给${WHEELS[k].name}轮（${k === 'RF' || k === 'LF' ? '前' : '后'}）排气`,
  reason: '排气顺序错：应按「右后→左后→右前→左前」（X 型管路先排离主缸最远端），否则远端空气排不净',
}));

const P = { pedal: 260, wear: 0.4, fluid: 100 }; // 踏板力 N / 磨损 mm / 储液罐液位 %

// 排气练习状态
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
  { key: 'pedal', name: '制动踏板', anchor: [13.2, 2.6, 0.2], desc: '制动系统的输入端：踩下踏板经助力器推动制动主缸活塞建立油压。踏板行程与力度反映系统状态。' },
  { key: 'booster', name: '制动助力器', anchor: [11.4, 2.2, 0], desc: '真空助力器：利用发动机真空差放大踏板力（标准术语「制动助力器」）。助力器失效时踏板变硬、制动力下降。' },
  { key: 'master', name: '制动主缸', anchor: [9.6, 2.4, 0], desc: '双腔串联主缸：把踏板机械力转为液压（X 型双回路）。对应标准「能更换制动主缸」。' },
  { key: 'reservoir', name: '储液罐', anchor: [9.6, 4.3, 0], desc: '储存制动液并补偿液位。更换制动液先补满储液罐——「先补液后放气」，液位过低会把空气吸进管路。' },
  { key: 'abs', name: 'ABS 泵总成', anchor: [8.2, 1.8, -3.4], desc: 'ABS 液压单元：防抱死调节各轮压力。排空气时部分车型需进入 ABS 排气模式（对应「制动系统组成与工作原理」）。' },
  { key: 'pipe', name: '制动管路', anchor: [2, 1.2, 4.6], desc: '钢管＋软管把液压传到四个轮缸。管路里有空气会造成制动软、踏板绵软——排气就是排空气。' },
  { key: 'disc', name: '制动盘', anchor: [16, 3.3, 8], desc: '盘式制动器的旋转摩擦面（通风盘）。磨损极限内测量厚度，端面跳动超差会抖动。' },
  { key: 'pad', name: '摩擦片', anchor: [16, 3.3, 9.6], desc: '卡钳内两片摩擦材料，压紧制动盘产生制动力矩。磨损极限 2mm，超限必须更换。' },
  { key: 'caliper', name: '卡钳（制动钳）', anchor: [16, 4.3, 9.4], desc: '浮动式制动钳：轮缸推内侧摩擦片、反作用力拉动外侧片，把制动盘夹紧。' },
  { key: 'wheelcyl', name: '制动轮缸（分泵）', anchor: [-16, 4.9, 8], desc: '把液压转为活塞推力：盘式在卡钳内、鼓式在制动底板上（标准术语「制动轮缸」，对应「能更换制动轮缸」）。' },
  { key: 'drum', name: '制动鼓', anchor: [-16, 3.3, 8], desc: '鼓式制动器旋转件：内圆柱面与制动蹄摩擦。对应标准「能拆装鼓式制动器」。' },
  { key: 'shoe', name: '制动蹄', anchor: [-16.4, 3.3, 8.6], desc: '鼓式制动器摩擦组件：轮缸推开制动蹄压向制动鼓内壁，间隙靠调整机构保证。' },
  { key: 'wheel', name: '车轮总成', anchor: [16, 3.3, -6.2], desc: '轮胎＋轮辋：制动时减速率来自地面制动力，ABS 防止抱死滑移。' },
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
  // 空气泡（排气/错误分支演示）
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
  brakeK: 0,          // 0=松开 1=全刹（传力动画进度）
  wheelSpin: 0,       // 车轮视觉转速
  vCur: SPEC.vKmh,    // 当前车速（演示制动时衰减）
  braking: false,
  fluidPct: 100,
  airInPipe: false,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按「右后→左后→右前→左前」顺序点选排气轮位（先补液后放气）' },
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

// 教学公式：压力 = 踏板力/50（MPa）；制动力矩 = 压力×系数×μ×(1-磨损比)；制动距离 = v²/(254φ)
function calcPressure() { return P.pedal / 50; }
function calcWearRatio() { return Math.min(1, P.wear / SPEC.wearLimit); }
function calcTorque() { return calcPressure() * 42 * 0.38 * (1 - 0.5 * calcWearRatio()); } // N·m（四轮合计教学口径）
function calcPhi() { return 0.72 * (1 - 0.45 * calcWearRatio()); }
function calcDistance() { return (SPEC.vKmh * SPEC.vKmh) / (254 * calcPhi()); }
function wearAlarm() {
  if (P.wear > SPEC.wearLimit) return `摩擦片磨损 ${P.wear.toFixed(1)}mm 超限（极限 2mm），制动力衰减，必须更换`;
  return null;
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
function stepBrake(dt) {
  const tgt = state.brakeTarget || 0;
  state.brakeK += Math.sign(tgt - state.brakeK) * Math.min(Math.abs(tgt - state.brakeK), dt * 0.9);
  // 主缸活塞
  masterPiston.position.x = 9.6 + 0.5 * state.brakeK;
  // 轮缸活塞 + 摩擦片（静止位=磨损后退位，夹紧=向盘靠拢）
  if (pistonFL) pistonFL.position.x = -0.75 - 0.28 * state.brakeK;
  for (const p of padsFL) {
    const rest = p.userData.rest || Math.sign(p.position.x) * 0.95;
    const target = rest * (1 - 0.5 * state.brakeK);
    p.position.x += (target - p.position.x) * Math.min(1, dt * 8);
  }
  // 车轮减速
  if (state.brakeK > 0.05) {
    state.vCur = Math.max(0, state.vCur - dt * 26 * state.brakeK);
  }
  state.wheelSpin = state.vCur / SPEC.vKmh * 2.6;
  // 油压粒子显隐与推进
  const show = state.brakeK > 0.03;
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const f of flowState) {
    if (show) {
      f.t = (f.t + f.speed * dt * state.brakeK) % 1;
      const c = flowCurves[f.curveIdx].curve;
      const p = c.getPointAt(Math.min(0.999, f.t));
      dummy.position.copy(p);
      dummy.scale.setScalar(1);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    flowDots.setMatrixAt(k++, dummy.matrix);
  }
  for (; k < flowState.length; k++) {
    dummy.position.set(0, -50, 0);
    dummy.updateMatrix();
    flowDots.setMatrixAt(k, dummy.matrix);
  }
  flowDots.instanceMatrix.needsUpdate = true;
  // 空气泡
  let b = 0;
  for (const bb of bubbles) {
    if (bb.on || state.airInPipe) {
      bb.t = (bb.t + bb.speed * dt) % 1;
      const c = flowCurves[bb.curveIdx].curve;
      const p = c.getPointAt(Math.min(0.999, bb.t));
      dummy.position.copy(p);
      dummy.scale.setScalar(1);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    bubbleMesh.setMatrixAt(b++, dummy.matrix);
  }
  bubbleMesh.instanceMatrix.needsUpdate = true;
}

/* ============================== 排气顺序排序练习（模板） ============================== */

function sortPick(key) {
  const s = state.sort;
  const next = SORT_STEPS[s.progress];
  if (!next) return;
  if (key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${WHEELS[key].name}轮排气完成（${s.progress}/${SORT_STEPS.length}）——气泡排净、拧紧放气螺塞`;
    bleedFx(key);
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      s.msg = '✓ 排气全流程正确：管路空气排净，踏板脚感坚实';
      toast('排气全流程正确！右后 → 左后 → 右前 → 左前', 'ok', 4200);
    } else {
      toast(`${WHEELS[key].name}轮排气完成`, 'ok', 2200);
    }
  } else {
    s.lastWrong = key;
    const w = BLEED_STEPS.find((x) => x.key === key);
    s.msg = `✗ 顺序错误：${WHEELS[key].name}轮不能第 ${s.progress + 1} 个排——${w ? w.reason : ''}。当前应排：${WHEELS[next.key].name}轮`;
    toast('✗ ' + s.msg, 'warn', 4200);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort = { progress: 0, done: false, lastWrong: null, msg: '按「右后→左后→右前→左前」顺序点选排气轮位（先补液后放气）' };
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
/* 排气成功特效：该轮位冒气泡 */
function bleedFx(key) {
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
  setAlarm('先放气后补液：储液罐液位过低，空气被吸进管路——踏板绵软，必须重新排气');
  toast('⚠ 空气已进入管路（红色气泡）：先补液再排气！', 'warn', 4200);
}
function refillFluid() {
  state.fluidPct = 100;
  state.airInPipe = false;
  clearAlarm();
  toast('储液罐已补满新制动液（DOT4），可以按序排气', 'ok', 3000);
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
  { q: '踩下制动踏板时，液压首先在哪里建立？', opts: ['制动轮缸', '制动主缸', 'ABS 泵', '储液罐'], correct: 1, why: '踏板推杆推动制动主缸（双腔串联）活塞建立液压，再经管路传到各轮缸——对应标准「制动系统组成与工作原理」。' },
  { q: '制动助力器失效后，驾驶者的直接感受是？', opts: ['踏板变软有弹性', '踏板变硬、踩着费劲', '制动跑偏', '手刹拉不住'], correct: 1, why: '真空助力器失效后失去助力放大，踏板「变硬」但液压仍可建立（对应标准「制动助力器检修」知识）。踏板软弹通常是管路有空气。' },
  { q: '盘式制动器摩擦片磨损检查，正确的做法是？', opts: ['听声音就行', '测量摩擦片厚度，小于磨损极限（约 2mm 钢背余量）必须更换', '看里程不用拆', '摸盘面烫不烫'], correct: 1, why: '摩擦片厚度必须实测：磨损超限制动力衰减、制动盘划伤——本页把磨损拉过 2mm 能看到制动力矩与制动距离恶化。' },
  { q: '更换制动液排空气时，正确的顺序与前提是？', opts: ['先放气再补液，顺序随意', '先补满储液罐，再按「右后→左后→右前→左前」排气', '只排两个前轮', '从离主缸最近的轮开始'], correct: 1, why: '先补液保证液位，防止放气时空气吸入；X 型双回路先排最远端（右后）再对角排——本页第 6 章排序练习就是这条流程。' },
  { q: '制动踏板踩下去「绵软有弹性」，最可能的原因是？', opts: ['制动液太多', '制动管路中有空气', '轮胎气压高', '助力器真空太大'], correct: 1, why: '空气可压缩：管路有空气时踏板绵软、制动力下降，需要排气。排到「脚感坚实、气泡排净」为合格。' },
  { q: '关于 ABS 的作用，正确的是？', opts: ['缩短所有路面制动距离一半以上', '紧急制动时防止车轮抱死，保持转向能力', '代替手刹', '增加制动液压力'], correct: 1, why: 'ABS 通过调节各轮压力防抱死滑移，湿滑路上保持转向避让能力（对应「制动系统电子控制装置」知识）；常规路面制动距离主要取决于附着力。' },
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
  Object.assign(P, { pedal: 260, wear: 0.4, fluid: 100 });
  state.braking = false;
  state.brakeTarget = 0;
  state.vCur = SPEC.vKmh;
  state.fluidPct = 100;
  state.airInPipe = false;
  sortReset();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：制动工况/排气练习复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '制动系统总体构造',
  cam: { pos: [10, 15, 21], tgt: [0, 1, 0] },
  lesson: `<p>液压制动系统传力链：<b>制动踏板 → 制动助力器 → 制动主缸 → 制动管路（X 型双回路）→ 各轮制动轮缸（分泵）</b>：</p>
<ul><li>前轮<b>盘式制动器</b>：制动盘＋摩擦片＋卡钳</li>
<li>后轮<b>鼓式制动器</b>：制动鼓＋制动蹄＋轮缸</li>
<li><b>ABS 泵</b>调节各轮压力防抱死</li></ul>
<p>点击模型中任意部件看名称与功能；「模型标签」一键标注全部名称。</p>`,
  mount(c) {
    c.appendChild(mkHint('俯视沙盘：车头在右侧（踏板/主缸端），四轮布置管路走向'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['回路形式', 'lp', 'X 型双回路'],
      ['前/后制动器', 'fb', '盘式 / 鼓式'],
      ['制动液', 'bf', 'DOT4'],
      ['初速基准', 'v', '60 km/h'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '制动主缸与助力器',
  cam: { pos: [17.0, 4.6, 5.2], tgt: [12.4, 2.4, 0] },
  lesson: `<p>传力链第一段：<b>踏板 → 助力器 → 主缸</b>（对应标准「制动主缸和制动助力器检修」）：</p>
<ul><li><b>真空助力器</b>：膜片两侧真空差放大踏板力约 3~4 倍</li>
<li><b>双腔主缸</b>：一腔管 X 型交叉的两条回路，一路失效仍有半制动</li>
<li><b>储液罐</b>：液位低于 MIN 必须先补液</li></ul>
<p><span class="hl">点「踩下踏板」看推杆→主缸活塞→管路油压粒子的第一段传力。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('🦶 踩下制动踏板', () => applyBrake(), true));
    c.appendChild(mkBtn('松开踏板', () => releaseBrake()));
    c.appendChild(mkSlider({ label: '踏板力', min: 100, max: 500, step: 10, value: P.pedal, unit: ' N', onInput: (v) => { P.pedal = v; } }));
    c.appendChild(mkHint('踏板力越大→主缸油压越高；助力器把脚上的力放大后才到主缸'));
  },
  hud(box) {
    const c = hudCard([
      ['踏板力', 'pf', `${P.pedal} N`],
      ['主缸油压', 'pr', `${calcPressure().toFixed(1)} MPa`],
      ['助力比', 'bs', '≈3.5 : 1'],
      ['回路', 'lp', 'X 型双回路'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pf.textContent = `${P.pedal} N`;
    c.pr.textContent = `${calcPressure().toFixed(1)} MPa`;
  },
});

CHAPTERS.push({
  title: '盘式制动器',
  cam: { pos: [11.6, 6.2, 13.6], tgt: [16, 3.3, 8] },
  lesson: `<p>盘式制动器四件套（对应标准「能拆装盘式制动器」）：</p>
<ul><li><b>制动盘</b>：随车轮旋转的摩擦面</li>
<li><b>摩擦片</b>：两片，磨损极限 2mm</li>
<li><b>卡钳</b>：浮动钳体＋制动轮缸</li>
<li>原理：轮缸推内片→反作用力拉外片→<b>夹紧</b>制动盘</li></ul>
<p><span class="hl">拉「磨损量」滑块看制动力矩与制动距离恶化；超过 2mm 触发超限告警。</span></p>`,
  enter() { state.brakeTarget = 0.85; },
  leave() { state.brakeTarget = 0; },
  mount(c) {
    c.appendChild(mkSlider({ label: '摩擦片磨损量', min: 0, max: 3.2, step: 0.1, value: P.wear, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { P.wear = v; applyWear(); } }));
    c.appendChild(mkWideBtn('📐 测量摩擦片厚度', () => checkPad(), true));
    c.appendChild(mkHint('磨损让活塞行程变长、响应变慢——本页 3D 摩擦片随磨损后退'));
  },
  hud(box) {
    const c = hudCard([
      ['磨损量', 'wr', `${P.wear.toFixed(1)} mm`],
      ['磨损极限', 'lm', '2.0 mm'],
      ['制动力矩', 'tq', `${calcTorque().toFixed(0)} N·m`],
      ['制动距离(60km/h)', 'ds', `${calcDistance().toFixed(1)} m`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const bad = P.wear > SPEC.wearLimit;
    c.wr.innerHTML = `${P.wear.toFixed(1)} mm${bad ? ' <span class="ev-bad">超限</span>' : ''}`;
    c.tq.innerHTML = `${calcTorque().toFixed(0)} N·m${bad ? ' <span class="ev-bad">衰减</span>' : ''}`;
    c.ds.innerHTML = `${calcDistance().toFixed(1)} m${bad ? ' <span class="ev-bad">变长</span>' : ''}`;
  },
});

CHAPTERS.push({
  title: '鼓式制动器',
  cam: { pos: [-10.8, 6.4, 13.4], tgt: [-16, 3.3, 8] },
  lesson: `<p>鼓式制动器（对应标准「能拆装鼓式制动器」）：</p>
<ul><li><b>制动鼓</b>：旋转件，内圆柱面为摩擦面</li>
<li><b>制动蹄</b>：两片蹄片，轮缸推开压向鼓壁</li>
<li><b>制动轮缸</b>：双活塞同时向外推蹄（标准「能更换制动轮缸」）</li>
<li>特点：自增力、成本低；散热差、怕水，多用于后轮＋驻车</li></ul>
<p><span class="hl">后左轮做了半剖处理——能看到鼓内制动蹄与顶部轮缸。</span></p>`,
  mount(c) {
    c.appendChild(mkHint('对比第 3 章盘式：鼓式的摩擦面在内壁，间隙靠调整机构（标准要求调好蹄鼓间隙）'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['蹄鼓间隙', 'cl', '0.3 mm（调整后）'],
      ['自增力', 'sf', '领蹄/从蹄'],
      ['驻车联动', 'pb', '手拉索式'],
      ['拆装要点', 'pm', '回位弹簧先拆'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '制动管路与 ABS',
  cam: { pos: [2, 6.5, 9], tgt: [3, 1.3, 4] },
  lesson: `<p>管路与 ABS（对应标准「制动系统组成与工作原理」）：</p>
<ul><li><b>X 型双回路</b>：主缸两腔交叉供给对角两轮，一路失效仍有半制动</li>
<li><b>ABS 液压单元</b>：紧急制动时点调节各轮压力，防抱死保转向</li>
<li>管路空气 = 可压缩体 = 踏板绵软，必须排气</li></ul>
<p><span class="hl">点「全链路传力演示」：油压光点沿管路推进到四轮。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('🔴 全链路传力演示（踩踏板）', () => applyBrake(), true));
    c.appendChild(mkBtn('松开', () => releaseBrake()));
    c.appendChild(mkHint('金色光点=液压力传播方向；从主缸经 ABS 单元分四路到轮缸'));
  },
  enter() { releaseBrake(); },
  hud(box) {
    const c = hudCard([
      ['传力进度', 'bk', `${Math.round((state.brakeK || 0) * 100)} %`],
      ['油压', 'pr', `${calcPressure().toFixed(1)} MPa`],
      ['ABS 状态', 'abs', '待命'],
      ['管路空气', 'air', state.airInPipe ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bk.textContent = `${Math.round((state.brakeK || 0) * 100)} %`;
    c.pr.textContent = `${(calcPressure() * (state.brakeK || 0)).toFixed(1)} MPa`;
    c.abs.textContent = state.brakeK > 0.8 ? '调节中' : '待命';
    c.air.innerHTML = state.airInPipe ? '<span class="ev-bad">有空气</span>' : '无';
  },
});

CHAPTERS.push({
  title: '制动液更换与排气实训',
  cam: { pos: [2, 9, 11], tgt: [0, 1, 0] },
  lesson: `<p>制动液更换流程（对应标准「制动系统检修」）：旧液抽取 → <b>补满新液</b> → 按序排气 → 液位复核。</p>
<ul><li><b>排气顺序：右后 → 左后 → 右前 → 左前</b>（X 型管路先排最远端）</li>
<li>每轮：接软管→松放气螺塞→踩踏板→排气→拧紧→松踏板</li>
<li><span class="hl">错误示范</span>：先放气后补液 → 液位过低 → 空气吸进管路 → 全系统重新排气</li></ul>
<p><b>排序练习</b>：点选轮位按正确顺序排气，错序拦截并提示原因。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    c.appendChild(mkWideBtn('🧴 补满储液罐（先补液）', () => refillFluid(), true));
    c.appendChild(mkBtn('先放气不补液（错误示范）', () => wrongOrderDemo()));
    c.appendChild(mkBtn('↺ 重排练习', () => sortReset()));
    c.appendChild(mkHint('先点「错误示范」看空气进管路的后果，补液后再按序排气'));
  },
  enter() { releaseBrake(); },
  hud(box) {
    const c = hudCard([
      ['排气进度', 'pg', '0/4'],
      ['储液罐液位', 'fl', `${Math.round(state.fluidPct)} %`],
      ['管路空气', 'air', '—'],
      ['踏板脚感', 'fp', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${state.sort.progress}/4`;
    c.fl.innerHTML = `${Math.round(state.fluidPct)} %${state.fluidPct < 60 ? ' <span class="ev-bad">过低</span>' : ''}`;
    c.air.innerHTML = state.airInPipe ? '<span class="ev-bad">有空气</span>' : (state.sort.done ? '<span class="ev-good">已排净</span>' : '—');
    c.fp.innerHTML = state.sort.done ? '<span class="ev-good">坚实</span>' : (state.airInPipe ? '<span class="ev-bad">绵软</span>' : '—');
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [10, 20, 30], tgt: [0, 1, 0] },
  lesson: `<p>制动系统作业安全十条（对应标准「安全操作与劳动保护知识」）：</p>
<div class="gj-safe">
<div>举升车辆必须支撑稳固，禁止只靠举升机作业</div>
<div>制动液有毒有腐蚀，接触皮肤立即清水冲洗</div>
<div>制动液远离油漆面与明火（易燃）</div>
<div>排气用透明软管接瓶，废液统一回收</div>
<div>拆制动器前先松手刹、挡好前后轮</div>
<div>摩擦片粉尘勿用压缩空气吹，湿布擦拭</div>
<div>盘面测量用千分尺，禁用手感判断厚度</div>
<div>装复后必须<b>路试制动</b>，确认不跑偏不异响</div>
<div>制动警告灯亮禁止出车</div>
<div>作业完成后工具清点、 torque 扳手归零</div>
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

function applyWear() {
  const ja = wearAlarm();
  if (ja) setAlarm(ja);
  else clearAlarm();
  // 磨损 → 摩擦片静止位后退（活塞行程变长的视觉）
  for (const p of padsFL) {
    const dir = Math.sign(p.position.x) || 1;
    p.userData.rest = dir * (0.95 + 0.18 * calcWearRatio());
  }
}
function checkPad() {
  const bad = P.wear > SPEC.wearLimit;
  showEval('摩擦片厚度测量', [
    ['实测厚度余量', `${(4.5 - P.wear).toFixed(1)} mm`, bad],
    ['磨损极限', '2.0 mm', false],
    ['结论', bad ? '超限，必须更换摩擦片' : '合格', bad],
  ], bad ? '超限继续使用会划伤制动盘、制动力骤降。' : '厚度合格；装复后踩几脚踏板让活塞回位再复查液位。');
}

/* 排序练习 UI（确定性乱序） */
function shuffledDisplay() {
  let seed = 20261120;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = SORT_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  return arr;
}
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `排气顺序排序练习 <b>${state.sort.progress}/${SORT_STEPS.length}</b>`));
  const steps = el('div', 'sort-steps');
  for (const key of shuffledDisplay()) {
    const st = SORT_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', `${WHEELS[key].name}轮排气`);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const s = state.sort;
      const isNext = SORT_STEPS[s.progress] && SORT_STEPS[s.progress].key === key;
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
  return wrap;
}

/* ============================== 顶栏工具与快捷键 ============================== */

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
    const key = 'edulab-gjbrk-acc-' + acc.dataset.acc;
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
    if (i === 2) { state.brakeTarget = 0.85; state.brakeK = 0.85; }   // 盘式章：夹紧态截图
    if (i === 5) { state.sort.progress = 3; }                          // 排气章：进度 3/4 展示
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
  stepBrake(dt);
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

window.__gjBrakeSystem = {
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
  setParams(o) { Object.assign(P, o); applyWear(); },
  applyBrake,
  releaseBrake,
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  wrongOrderDemo,
  refillFluid,
  checkPad,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      pedal: P.pedal,
      wear: P.wear,
      pressure: +calcPressure().toFixed(1),
      torque: Math.round(calcTorque()),
      distance: +calcDistance().toFixed(1),
      brakeK: +(state.brakeK || 0).toFixed(2),
      vCur: +state.vCur.toFixed(1),
      fluidPct: Math.round(state.fluidPct),
      airInPipe: state.airInPipe,
      alarm: state.alarm,
      sort: {
        progress: state.sort.progress,
        done: state.sort.done,
        lastWrong: state.sort.lastWrong,
        msg: state.sort.msg.slice(0, 60),
        next: SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].key : null,
      },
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
  wheelBuild('RF', 'simple');
  wheelBuild('LF', 'disc');
  wheelBuild('RR', 'simple');
  wheelBuild('LL', 'drum');
  applyWear();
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
  window.__gjBrakeSystem.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-brake-system] boot failed:', err);
}
window.addEventListener('resize', onResize);
