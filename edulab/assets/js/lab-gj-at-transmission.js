/* EduLab · 工匠学院 lab-gj-at-transmission.js — 自动变速器（AT）结构三维互动实训（汽车维修工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由制动系统版复制改编（GJ-04 批）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部＋交通运输部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（液力变矩器/行星齿轮机构/太阳轮/行星架/齿圈/换挡执行元件（离合器·制动器）/
     锁止离合器/升挡点/打滑）与通用自动变速器教材一致。
   教学核心：行星齿轮变速机构剖视（太阳轮+行星轮×3+齿圈+行星架真实联动）+ 离合器片组结合高亮 +
     D1→D2→D3→D4 各挡动力传递路径（换挡切换速比动画）+ 液力变矩器锁止动画 +
     节气门开度/车速 → 升挡点换挡曲线联动；故障分支：换挡执行元件打滑 → 转速比异常告警。
   教学参数：四挡速比 3.60/2.10/1.40/0.98；节气门 10~100%；车速 0~120km/h；
     升挡点 = f(节气门)（教学简化线性）；打滑检测 输出转速 < 理论值×0.7。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学参数：四挡速比与换挡执行元件（教学口径）
const GEARS = [
  { key: 'D1', ratio: 3.60, elems: 'C1 + F（前进挡离合器+单向）', desc: '太阳轮输入、齿圈反向固定、行星架减速输出' },
  { key: 'D2', ratio: 2.10, elems: 'C1 + B2', desc: '太阳轮输入、齿圈制动、行星架输出（2 挡制动器）' },
  { key: 'D3', ratio: 1.40, elems: 'C1 + C2', desc: '太阳轮+齿圈同转（直接挡，行星组整体回转）' },
  { key: 'D4', ratio: 0.98, elems: 'C2 + B2', desc: '齿圈输入、行星架超速输出（超速挡）' },
];
const ENG_IDLE = 800;   // 发动机怠速 r/min
const ENG_MAX = 6000;

const P = { throttle: 30, vKmh: 30, slipping: false }; // 节气门 % / 车速 km/h / 打滑注入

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
  ghostBlock: () => new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  ghostHead: () => new THREE.MeshStandardMaterial({ color: 0xa8c0cc, roughness: 0.6, metalness: 0.04, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  blockEdge: () => stdMat(0x5f707c, 0.5, 0.35),
  rod: () => new THREE.MeshPhysicalMaterial({ color: 0xb8bec4, roughness: 0.34, metalness: 0.72, clearcoat: 0.5, clearcoatRoughness: 0.24 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
  motor: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  lampGlow: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 }),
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
  { key: 'case', name: '变速器壳体（剖视）', anchor: [0, 3.4, 2.2], desc: '铝壳包住全部换挡元件；剖视开口可见行星齿轮组与离合器片。' },
  { key: 'torqueconv', name: '液力变矩器', anchor: [-4.6, 3.2, 0], desc: '泵轮（壳）→ ATF 油液 → 涡轮的软连接：起步放大扭矩、缓冲冲击；锁止离合器高速时硬连接省油。' },
  { key: 'sun', name: '太阳轮', anchor: [0.2, 3.2, -0.5], desc: '行星轮系中心轮：D1/D2 由太阳轮输入动力——齿数最少转速最高。' },
  { key: 'planet', name: '行星轮 ×3 + 行星架', anchor: [0.9, 3.2, 0.7], desc: '行星轮绕太阳轮公转（行星架）又自转；行星架常作输出端——减速比的本质在行星几何。' },
  { key: 'ring', name: '齿圈（内齿环）', anchor: [1.6, 3.2, 0], desc: '内齿环包住行星组：被制动器固定（B2）或被离合器驱动（C2），不同挡位角色不同。' },
  { key: 'clutchC1', name: '前进挡离合器 C1', anchor: [-1.9, 3.2, 0], desc: '把变矩器涡轮动力传给太阳轮：D1/D2/D3 都要它结合——打滑则无前进挡。' },
  { key: 'clutchC2', name: '高挡离合器 C2', anchor: [-0.9, 3.2, 0], desc: '把动力传给齿圈：D3 与 D4 结合——与 C1 一起构成直接挡。' },
  { key: 'brakeB2', name: '制动器 B2', anchor: [1.5, 4.1, 0], desc: '把齿圈固定到壳体：D2 与 D4 结合——齿圈静止让行星架按比例减速（或超速）。' },
  { key: 'output', name: '输出轴', anchor: [5.2, 3.2, 0], desc: '行星架输出的动力轴：经主减速器最终到车轮；输出转速=发动机转速/当前速比。' },
  { key: 'valvebody', name: '阀体（液压控制）', anchor: [0, 5.4, 0], desc: '液压换挡指挥中枢：电磁阀按 TCU 指令切换油路驱动各离合器/制动器。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模（AT 变速器剖视） ============================== */

const machine = new THREE.Group();
let sunWheel, planetCarrier, planetGears = [], ringGear;
let tcShell, tcTurbine, tcStator, lockupDisc;
let clutchStacks = {};   // { C1: {…}, C2: {…}, B2: {…} }
let outputShaft, gearboxScreenMat, gearboxCanvas;
const spinGroups = [];   // 需要旋转的组

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(44, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.04, 0.01, 16), i * 2.4, 0.02, 0]);
  scene.add(groundDisc, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.32 })));
  scene.add(mesh(box(13, 0.8, 4.6), stdMat(0x3c444c, 0.6, 0.35), { p: [0, 0.4, 0], cast: true, recv: true }));
}

/* 变速器壳体（横置剖视：Lathe 半剖 ghost + 端盖） */
function caseBuild() {
  const g = partGroup(machine, 'case');
  const pts = [];
  pts.push(new THREE.Vector2(0.01, -4.9));
  pts.push(new THREE.Vector2(1.75, -4.7));
  pts.push(new THREE.Vector2(1.95, -3.4));
  pts.push(new THREE.Vector2(1.95, 3.2));
  pts.push(new THREE.Vector2(1.6, 4.4));
  pts.push(new THREE.Vector2(0.7, 4.9));
  pts.push(new THREE.Vector2(0.01, 4.95));
  const geo = new THREE.LatheGeometry(pts, 40, Math.PI / 6, (300 / 360) * Math.PI * 2);
  g.add(mesh(geo, CM.ghostBlock()));
  g.add(bakedMesh([
    [cyl(1.98, 1.98, 0.12, 40), 0, 4.42, 0],
    [cyl(1.98, 1.98, 0.12, 40), 0, -4.7, 0],
  ], CM.blockEdge()));
  machine.add(g);
}

/* 液力变矩器（左端：泵轮壳+涡轮+导轮+锁止片） */
function torqueConverterBuild() {
  const g = partGroup(machine, 'torqueconv');
  tcShell = new THREE.Group();
  tcShell.position.set(-4.6, 3.2, 0);
  tcShell.add(mesh(cyl(1.55, 1.55, 0.5, 36), CM.caliper(), { r: [0, 0, Math.PI / 2], cast: true }));
  tcShell.add(mesh(cyl(1.2, 1.2, 0.4, 32), CM.caliper(), { p: [-0.42, 0, 0], r: [0, 0, Math.PI / 2], cast: true }));
  const impBlades = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    impBlades.push([box(0.05, 0.4, 0.16), Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85, 0, -a, 0]);
  }
  tcShell.add(bakedMesh(impBlades, CM.steelDark()));
  g.add(tcShell);

  tcTurbine = new THREE.Group();
  tcTurbine.position.set(-4.0, 3.2, 0);
  tcTurbine.add(mesh(cyl(1.1, 1.1, 0.3, 32, true), CM.ghostHead(), { r: [0, 0, Math.PI / 2] }));
  const turBlades = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    turBlades.push([box(0.05, 0.36, 0.14), Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7, 0, -a + 0.4, 0]);
  }
  tcTurbine.add(bakedMesh(turBlades, CM.steel()));
  g.add(tcTurbine);

  tcStator = mesh(cyl(0.62, 0.62, 0.2, 24), CM.brass(), { p: [-3.6, 3.2, 0], r: [0, 0, Math.PI / 2], cast: true });
  g.add(tcStator);

  lockupDisc = mesh(cyl(0.95, 0.95, 0.06, 32), CM.pad(), { p: [-4.25, 3.2, 0], r: [0, 0, Math.PI / 2] });
  lockupDisc.name = 'lockup';
  lockupDisc.visible = false;
  g.add(lockupDisc);
  machine.add(g);
}

/* 行星齿轮组（太阳轮+3 行星+行星架+齿圈） */
function planetBuild() {
  const SUN_X = 0.2, RING_X = 1.5;
  const sg = partGroup(machine, 'sun');
  sunWheel = new THREE.Group();
  sunWheel.position.set(SUN_X, 3.2, 0);
  sunWheel.add(mesh(cyl(0.34, 0.34, 0.5, 24), CM.steel(), { r: [Math.PI / 2, 0, 0], cast: true }));
  const sunTeeth = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    sunTeeth.push([box(0.09, 0.1, 0.4), Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38, 0, -a, 0]);
  }
  sunWheel.add(bakedMesh(sunTeeth, CM.steelDark()));
  machine.add(sunWheel);
  spinGroups.push(sunWheel);

  const rg = partGroup(machine, 'ring');
  ringGear = new THREE.Group();
  ringGear.position.set(RING_X, 3.2, 0);
  ringGear.add(mesh(cyl(1.55, 1.55, 0.5, 48, true), CM.disc(), { r: [Math.PI / 2, 0, 0] }));
  const ringTeeth = [];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    ringTeeth.push([box(0.08, 0.09, 0.4), Math.cos(a) * 1.44, 0, Math.sin(a) * 1.44, 0, -a, 0]);
  }
  ringGear.add(bakedMesh(ringTeeth, CM.steelDark()));
  machine.add(ringGear);
  spinGroups.push(ringGear);

  const cg = partGroup(machine, 'planet');
  planetCarrier = new THREE.Group();
  planetCarrier.position.set(SUN_X, 3.2, 0);
  planetCarrier.add(mesh(cyl(0.24, 0.24, 0.34, 20), CM.steelDark(), { r: [Math.PI / 2, 0, 0] }));
  const arms = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    arms.push([box(0.14, 1.0, 0.28), Math.cos(a) * 0.52, 0, Math.sin(a) * 0.52, 0, 0, -a]);
  }
  planetCarrier.add(bakedMesh(arms, CM.steelDark()));
  machine.add(planetCarrier);
  spinGroups.push(planetCarrier);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const px = SUN_X + Math.cos(a) * 0.82;
    const pz = Math.sin(a) * 0.82;
    const pg = new THREE.Group(); pg.name = 'part-planet';
    pg.position.set(px, 3.2, pz);
    pg.add(mesh(cyl(0.3, 0.3, 0.4, 24), CM.rod(), { r: [Math.PI / 2, 0, 0], cast: true }));
    const pTeeth = [];
    for (let k = 0; k < 16; k++) {
      const b = (k / 16) * Math.PI * 2;
      pTeeth.push([box(0.07, 0.08, 0.34), Math.cos(b) * 0.33, 0, Math.sin(b) * 0.33, 0, -b, 0]);
    }
    pg.add(bakedMesh(pTeeth, CM.steelDark()));
    pg.rotation.y = -a;
    machine.add(pg);
    planetGears.push({ group: pg, orbA: a });
  }
}

/* 离合器片组（C1 / C2 堆叠）+ 制动器 B2 */
function clutchBuild() {
  const mkStack = (key, cx, tag) => {
    const g = partGroup(machine, key);
    g.add(mesh(cyl(1.15, 1.15, 0.6, 36), CM.steelDark(), { p: [cx, 3.2, 0], r: [0, 0, Math.PI / 2], cast: true }));
    const plates = [];
    for (let i = 0; i < 5; i++) {
      plates.push([cyl(1.02, 1.02, 0.05, 36), cx, 3.2, 0, Math.PI / 2, 0, 0]);
    }
    const stack = bakedMesh(plates, CM.pad());
    stack.name = 'clutch-plates';
    g.add(stack);
    const ring = mesh(new THREE.TorusGeometry(1.05, 0.05, 8, 36), CM.lampGlow(), { p: [cx, 3.2, 0], r: [Math.PI / 2, 0, 0] });
    ring.name = 'engage-ring';
    ring.visible = false;
    g.add(ring);
    clutchStacks[tag] = { group: g, ring, cx };
    machine.add(g);
  };
  mkStack('clutchC1', -1.9, 'C1');
  mkStack('clutchC2', -0.9, 'C2');

  const b2 = partGroup(machine, 'brakeB2');
  const band = mesh(new THREE.TorusGeometry(1.62, 0.14, 10, 40, Math.PI), CM.absPump(), { p: [1.5, 3.2, 0], r: [Math.PI / 2, 0, Math.PI], cast: true });
  b2.add(band);
  b2.add(mesh(cyl(0.14, 0.14, 0.9, 10), CM.steel(), { p: [1.5, 4.2, -1.5], r: [0.9, 0, 0] }));
  machine.add(b2);
  clutchStacks['B2'] = { group: b2, ring: null, cx: 1.5 };
}

/* 输出轴 + 阀体屏（换挡曲线 CanvasTexture） */
function outputBuild() {
  const og = partGroup(machine, 'output');
  outputShaft = mesh(cyl(0.22, 0.22, 3.2, 18), CM.steel(), { p: [3.4, 3.2, 0], r: [0, 0, Math.PI / 2], cast: true });
  og.add(outputShaft);
  og.add(mesh(cyl(0.5, 0.5, 0.2, 24), CM.steelDark(), { p: [4.9, 3.2, 0], r: [0, 0, Math.PI / 2] }));
  machine.add(og);

  const bg = partGroup(machine, 'valvebody');
  bg.add(mesh(box(0.5, 1.3, 2.6), CM.absPump(), { p: [0, 5.4, 0], cast: true }));
  gearboxCanvas = document.createElement('canvas');
  gearboxCanvas.width = 256; gearboxCanvas.height = 144;
  drawGearScreen();
  gearboxScreenMat = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(gearboxCanvas), emissive: 0x224433, emissiveIntensity: 0.3, roughness: 0.5 });
  gearboxScreenMat.map.colorSpace = THREE.SRGBColorSpace;
  bg.add(mesh(box(0.04, 1.0, 2.0), gearboxScreenMat, { p: [0, 5.4, 1.34] }));
  machine.add(bg);
}

function drawGearScreen() {
  const c = gearboxCanvas.getContext('2d');
  c.fillStyle = '#0e1a16';
  c.fillRect(0, 0, 256, 144);
  c.strokeStyle = '#24404e';
  c.strokeRect(3, 3, 250, 138);
  c.fillStyle = '#7ee08a';
  c.font = '16px ui-monospace, monospace';
  c.fillText('挡位: ' + (state.gear || 'N'), 12, 28);
  c.fillText('车速 ' + P.vKmh.toFixed(0) + ' km/h', 12, 56);
  c.fillText('节气门 ' + P.throttle.toFixed(0) + '%', 12, 84);
  c.fillStyle = '#ffd479';
  c.fillText('速比 ' + (state.ratio || 0).toFixed(2), 150, 28);
  c.fillText(state.slipping ? '打滑!' : state.locked ? '锁止ON' : '液力', 150, 56);
  c.fillStyle = '#ff6a4a';
  c.beginPath();
  const gy = state.gear === 'D4' ? 56 : state.gear === 'D3' ? 72 : state.gear === 'D2' ? 88 : 104;
  c.arc(210, gy, 7, 0, 7);
  c.fill();
  if (gearboxScreenMat && gearboxScreenMat.map) gearboxScreenMat.map.needsUpdate = true;
}

/* ============================== 状态与工况（AT 换挡状态机） ============================== */

const state = {
  alarm: null,
  gear: 'N',          // N | D1 | D2 | D3 | D4
  ratio: 0,           // 当前速比
  locked: false,      // 锁止离合器
  slipping: false,    // 打滑注入
  inRpm: ENG_IDLE,    // 输入（发动机）转速
  outRpm: 0,          // 输出转速
  sort: { progress: 0, done: false, lastWrong: null, msg: '按 D1→D2→D3→D4 升挡顺序逐挡切换（观察各挡结合元件）' },
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

// 换挡逻辑（教学简化）：升挡点 = 节气门线性映射（大节气门高转速升挡）
// 升挡车速阈值 ≈ 15 + throttle×0.75 km/h；降挡阈值 = 升挡点 − 12 km/h
function upshiftAt() { return 15 + P.throttle * 0.75; }

function applyGear(g) {
  const gi = GEARS.find((x) => x.key === g);
  if (!gi) return;
  state.gear = g;
  state.ratio = gi.ratio;
  // 结合元件高亮
  const elems = { C1: g !== 'D4', C2: g === 'D3' || g === 'D4', B2: g === 'D2' || g === 'D4' };
  for (const [tag, on] of Object.entries(elems)) {
    const st = clutchStacks[tag];
    if (st && st.ring) {
      st.ring.visible = on;
      st.ring.material.emissiveIntensity = on ? 1.6 : 0;
    }
  }
  updateRpm();
  drawGearScreen();
}
function updateRpm() {
  // 输出转速 = 车速换算轮端转速 × 主减速 3.9 / 当前速比 ≈ 发动机转速（打滑时输入虚高）
  const wheelRpm = (P.vKmh / 3.6 / 0.31) * 60 / (2 * Math.PI); // 轮端 r/min（半径 0.31m）
  const engTarget = THREE.MathUtils.clamp(wheelRpm * state.ratio / 3.9, ENG_IDLE, ENG_MAX);
  state.outRpm = Math.round(engTarget);
  state.inRpm = state.slipping ? Math.min(ENG_MAX, Math.round(engTarget * 1.8 + 500)) : Math.round(engTarget);
  // 锁止判定：D3/D4 且节气门 <60%
  state.locked = (state.gear === 'D3' || state.gear === 'D4') && P.throttle < 60;
  if (lockupDisc) lockupDisc.visible = state.locked;
}

function stepSim(dt) {
  // 换挡判定（D 挡区间自动升降挡）
  if (state.gear !== 'N') {
    const up = upshiftAt();
    const gi = GEARS.findIndex((x) => x.key === state.gear);
    if (P.vKmh > up && gi < GEARS.length - 1) {
      applyGear(GEARS[gi + 1].key);
      toast(`升挡 ${GEARS[gi + 1].key}：结合 ${GEARS[gi + 1].elems}，速比 ${state.ratio.toFixed(2)}`, 'ok', 3000);
    } else if (P.vKmh < up - 12 && gi > 0) {
      applyGear(GEARS[gi - 1].key);
      toast(`降挡 ${GEARS[gi - 1].key}：速比 ${state.ratio.toFixed(2)}`, 'ok', 2600);
    }
  }
  // 打滑检测：执行元件打滑 → 输入转速虚高、输出掉
  if (state.slipping && state.gear !== 'N') {
    if (!state._slipAlarmed) {
      state._slipAlarmed = true;
      setAlarm(`换挡执行元件打滑！${state.gear} 挡输入转速 ${state.inRpm} r/min 明显高于输出换算值——速比异常，检查离合器片`);
    }
  } else if (state._slipAlarmed) {
    state._slipAlarmed = false;
    clearAlarm();
  }
  updateRpm();
  // 行星轮系动画（示意性传动：按挡位方案给三元件配速）
  driveKinematics(dt);
  drawGearScreen();
}

/* 行星轮系示意旋转：
   D1: 太阳轮快转+、行星架慢转+（行星轮自转−）；D2: 太阳轮+、齿圈固定、行星架+；
   D3: 整体同转；D4: 齿圈输入快转+、行星架超速 */
function driveKinematics(dt) {
  const base = state.inRpm / 60 / 8; // 视觉角速度压缩
  let sunW = 0, ringW = 0, carrierW = 0, planetSpin = 0;
  if (state.gear === 'D1') { sunW = base * 3; carrierW = base * 0.8; planetSpin = -base * 2.2; }
  else if (state.gear === 'D2') { sunW = base * 2.2; carrierW = base * 1.0; planetSpin = -base * 1.2; }
  else if (state.gear === 'D3') { sunW = base * 1.2; ringW = base * 1.2; carrierW = base * 1.2; }
  else if (state.gear === 'D4') { ringW = base * 2.4; carrierW = base * 2.1; planetSpin = -base * 0.5; }
  if (sunWheel) sunWheel.rotation.z += sunW * dt;
  if (ringGear) ringGear.rotation.z += ringW * dt;
  if (planetCarrier) planetCarrier.rotation.z += carrierW * dt;
  for (const p of planetGears) {
    p.group.rotation.z += planetSpin * dt * 2;
    // 公转（绕太阳轮）——由行星架带动
  }
  if (planetCarrier) for (const pg of planetGears) pg.group.position.set(
    planetCarrier.position.x + Math.cos(planetCarrier.rotation.z + pg.orbA) * 0.82,
    3.2,
    Math.sin(planetCarrier.rotation.z + pg.orbA) * 0.82
  );
  if (outputShaft) outputShaft.rotation.x += carrierW * dt * 2;
  if (tcShell) tcShell.rotation.x += base * 1.4 * dt * 2;
  if (tcTurbine) tcTurbine.rotation.x += base * 1.1 * dt * 2;
  if (state.locked) {
    if (tcShell) tcShell.rotation.x = -state.shaftVis;
    if (tcTurbine) tcTurbine.rotation.x = -state.shaftVis;
    state.shaftVis = (state.shaftVis || 0) + base * 1.4 * dt * 2;
  }
  // 打滑抖动
  if (state.slipping) {
    if (tcTurbine) tcTurbine.position.y = 3.2 + Math.sin(Date.now() / 40) * 0.02;
  } else if (tcTurbine) tcTurbine.position.y = 3.2;
}

/* 挡位切换操作（供排序/章节调用） */
function shiftTo(g) {
  applyGear(g);
}

/* 打滑注入（故障分支双向之一向） */
function injectSlip(on) {
  state.slipping = on;
  if (!on) { state._slipAlarmed = false; clearAlarm(); }
  toast(on ? '已注入打滑：离合器片磨损打滑——观察转速比异常' : '打滑已解除', on ? 'warn' : 'ok', 3000);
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
  { q: '液力变矩器与手动挡离合器最大的区别是？', opts: ['变矩器靠 ATF 油液软连接，能起步放大扭矩', '变矩器更耐用', '变矩器不需要油', '没有区别'], correct: 0, why: '变矩器泵轮搅动 ATF 油液推动涡轮——软连接允许打滑（怠速蠕行），起步时扭矩放大可达 2 倍；高速时锁止离合器硬连接省油（第 2 章）。' },
  { q: '行星齿轮机构三元件是？', opts: ['太阳轮、行星轮（行星架）、齿圈', '主动轮、从动轮、惰轮', '输入轴、输出轴、中间轴', '钢片、摩擦片、活塞'], correct: 0, why: '太阳轮居中、行星轮架公转、齿圈内啮合——三元件不同组合固定/驱动，就得到不同速比的各个挡位（本页第 3 章 3D 演示）。' },
  { q: 'D4（超速挡）时速比 0.98<1，意味着？', opts: ['输出转速高于输入转速（超速），经济巡航', '动力反向传递', '变速器打滑', '发动机熄火'], correct: 0, why: '超速挡输出比输入转得更快：巡航时发动机转速低、油耗与噪音都下降——本页第 4 章 D4 换挡可验证输出转速。' },
  { q: '升挡点随节气门开度增大而如何变化？', opts: ['升挡车速提高（大节气门高转速才升挡）', '升挡车速降低', '不变', '直接跳到 D4'], correct: 0, why: '大节气门=动力需求大，晚升挡保持大速比输出更大牵引力；小节气门（缓加速）提前升挡省油——本页换挡曲线拖节气门滑块可见。' },
  { q: '换挡执行元件「打滑」的典型症状是？', opts: ['发动机转速升高但车速不升（转速比异常）', '换挡冲击变小', '油耗下降', '怠速更稳'], correct: 0, why: '离合器片磨损/油压不足时动力传递打滑：转速虚高而加速无力——TCU 检测速比异常会告警（本页打滑分支演示）。' },
  { q: 'AT 变速器换挡的动力来源是？', opts: ['液压阀体驱动离合器/制动器（TCU 控制电磁阀）', '驾驶员用手拨', '电机直接驱动齿轮', '不需要动力'], correct: 0, why: '阀体是液压指挥中枢：TCU 按车速/节气门发指令，电磁阀切换油路把油压送到对应离合器/制动器（本页阀体部件说明）。' },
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
  Object.assign(P, { throttle: 30, vKmh: 30 });
  state.slipping = false;
  state._slipAlarmed = false;
  applyGear('D1');
  stepSim(0.01);
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：D1 挡、车速 30km/h、打滑解除', 'ok');
}

/* ============================== 章节（7 章·AT 变速器情境） ============================== */

CHAPTERS.push({
  title: 'AT 变速器总体构造',
  cam: { pos: [10, 8, 15], tgt: [0, 3.4, 0] },
  lesson: `<p>自动变速器（AT）剖视三段：<b>液力变矩器（左）→ 行星齿轮变速机构（中）→ 输出轴（右）</b>，阀体悬挂在下方像「液压大脑」。</p>
<ul><li><b>变矩器</b>：泵轮-油液-涡轮软连接，起步放大扭矩</li>
<li><b>行星齿轮组</b>：太阳轮+行星轮×3+齿圈——不同组合得到不同速比</li>
<li><b>换挡执行元件</b>：离合器 C1/C2 + 制动器 B2 决定动力路径</li></ul>
<p>点击部件看名称与功能；「模型标签」一键标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角看三段布局：左变矩器-中行星组-右输出轴'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    const sV = mkSlider({ label: '车速', min: 0, max: 120, step: 5, value: P.vKmh, unit: ' km/h', onInput: (v) => { P.vKmh = v; stepSim(0.01); } });
    c.appendChild(sV);
  },
  hud(box) {
    const c = hudCard([
      ['挡位', 'g', state.gear],
      ['速比', 'rt', state.ratio.toFixed(2)],
      ['输入转速', 'in', `${state.inRpm} r/min`],
      ['输出转速', 'out', `${state.outRpm} r/min`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.g.innerHTML = state.gear === 'N' ? 'N' : `<span class="ev-good">${state.gear}</span>`;
    c.rt.textContent = state.ratio.toFixed(2);
    c.in.textContent = `${state.inRpm} r/min`;
    c.out.textContent = `${state.outRpm} r/min`;
  },
});

CHAPTERS.push({
  title: '液力变矩器与锁止',
  cam: { pos: [-6.2, 5.4, 6.0], tgt: [-4.4, 3.2, 0] },
  lesson: `<p>液力变矩器三件：<b>泵轮（壳）、涡轮、导轮</b>。发动机推泵轮搅动 ATF，油液推涡轮——软连接。</p>
<ul><li><b>起步放大</b>：涡轮静止时油液冲击最大，扭矩放大 ≈2 倍</li>
<li><b>锁止离合器</b>：高速巡航（D3/D4 且小节气门）时摩擦片压合=硬连接，消除打滑损耗</li></ul>
<p><span class="hl">切到 D3 或 D4 并保持小节气门，看锁止摩擦片出现（变矩器变硬连接）。</span></p>`,
  mount(c) {
    c.appendChild(mkBtn('看变矩器特写', () => { flyTo([-6.4, 5.2, 4.2], [-4.4, 3.2, 0]); setPicked('torqueconv'); }));
    c.appendChild(mkSlider({ label: '节气门', min: 10, max: 100, step: 5, value: P.throttle, unit: ' %', onInput: (v) => { P.throttle = v; stepSim(0.01); } }));
    c.appendChild(mkHint('锁止条件：D3/D4 挡 + 节气门 <60%——本页 HUD 实时判定'));
  },
  hud(box) {
    const c = hudCard([
      ['锁止状态', 'lk', state.locked ? '锁止 ON' : '液力传动'],
      ['锁止摩擦片', 'lp', state.locked ? '压合' : '分离'],
      ['变矩器打滑损耗', 'sl', state.locked ? '0' : '有'],
      ['阶段', 'ph', ['起步放大', '耦合', '锁止'][Math.min(2, state.gear === 'N' ? 0 : state.gear === 'D1' ? 0 : state.gear === 'D2' ? 1 : 2)]],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lk.innerHTML = state.locked ? '<span class="ev-good">锁止 ON（硬连接）</span>' : '液力传动';
    c.lp.innerHTML = state.locked ? '<span class="ev-good">压合</span>' : '分离';
    c.sl.textContent = state.locked ? '0' : '有（油液剪切）';
  },
});

CHAPTERS.push({
  title: '行星齿轮机构（核心演示）',
  cam: { pos: [2.4, 6.0, 4.4], tgt: [0.9, 3.2, 0] },
  lesson: `<p>行星齿轮组 = <b>太阳轮 + 行星轮×3（行星架）+ 齿圈</b>。三者谁输入、谁固定、谁输出，决定速比：</p>
<ul><li><b>D1</b>：太阳轮输入 → 行星架减速输出（齿圈反向固定）</li>
<li><b>D2</b>：太阳轮输入 + 齿圈制动 → 行星架输出</li>
<li><b>D3</b>：太阳轮+齿圈同转 → 整体回转（直接挡 1.4）</li>
<li><b>D4</b>：齿圈输入 → 行星架超速输出（0.98）</li></ul>
<p><span class="hl">切挡看三元件转速关系实时变化——行星轮自转方向都会翻转。</span></p>`,
  mount(c) {
    const chips = mkChips([['D1', 'D1 (3.60)'], ['D2', 'D2 (2.10)'], ['D3', 'D3 (1.40)'], ['D4', 'D4 (0.98)']], 'D1', (k) => { applyGear(k); stepSim(0.01); });
    c.append(chips);
    c.appendChild(mkBtn('看行星组特写', () => { flyTo([2.4, 6.0, 4.4], [0.9, 3.2, 0]); setPicked('planet'); }));
    c.appendChild(mkHint('太阳轮快转、行星架慢转、行星轮自转反向——这就是减速比的本质'));
  },
  hud(box) {
    const c = hudCard([
      ['挡位', 'g', state.gear],
      ['速比', 'rt', state.ratio.toFixed(2)],
      ['结合元件', 'el', state.gear === 'N' ? '—' : GEARS.find((x) => x.key === state.gear).elems],
      ['动力路径', 'pp', state.gear === 'N' ? '—' : GEARS.find((x) => x.key === state.gear).desc],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const gi = GEARS.find((x) => x.key === state.gear);
    c.el.textContent = gi ? gi.elems : '—';
    c.pp.textContent = gi ? gi.desc : '—';
  },
});

CHAPTERS.push({
  title: '升挡点与节气门联动',
  cam: { pos: [8.0, 6.6, 12], tgt: [0.5, 4.2, 0] },
  lesson: `<p>换挡逻辑（教学简化）：升挡车速阈值 = <b>15 + 节气门×0.75 km/h</b>——</p>
<ul><li>小节气门 20%：31 km/h 就升 D2（省油换挡策略）</li>
<li>大节气门 80%：75 km/h 才升 D2（动力优先，拉高转速）</li></ul>
<p>拖动两个滑块：车速变化自动升降挡，换挡曲线屏（阀体旁小屏）实时标出工作点。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '节气门开度', min: 10, max: 100, step: 5, value: P.throttle, unit: ' %', onInput: (v) => { P.throttle = v; stepSim(0.01); } }));
    c.appendChild(mkSlider({ label: '车速', min: 0, max: 120, step: 5, value: P.vKmh, unit: ' km/h', onInput: (v) => { P.vKmh = v; stepSim(0.01); } }));
    c.appendChild(mkBtn('看阀体换挡屏', () => { flyTo([2.0, 7.0, 4.0], [0, 5.4, 1.3]); setPicked('valvebody'); }));
    c.appendChild(mkHint('节气门 80% + 车速从 0 拉到 120：看 D1→D2→D3→D4 逐级升挡'));
  },
  hud(box) {
    const c = hudCard([
      ['节气门', 'th', `${P.throttle.toFixed(0)} %`],
      ['车速', 'v', `${P.vKmh.toFixed(0)} km/h`],
      ['升挡点', 'up', `${upshiftAt().toFixed(0)} km/h`],
      ['当前挡位', 'g', state.gear],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.g.innerHTML = `<span class="ev-good">${state.gear}</span>`;
  },
});

CHAPTERS.push({
  title: '换挡执行元件与打滑分支',
  cam: { pos: [3.0, 5.6, 5.0], tgt: [0, 3.4, 0] },
  lesson: `<p>换挡执行元件 = <b>离合器 C1/C2 + 制动器 B2</b>。打滑是 AT 最典型故障：</p>
<ul><li><b>症状</b>：发动机转速升高但车速不升——转速比异常</li>
<li><b>原因</b>：离合器片磨损、油压不足、ATF 劣化</li></ul>
<p class="hl">分支练习：注入打滑看输入转速虚高与告警；解除打滑恢复速比一致。</p>
<p>结合元件高亮环：当前挡位结合的离合器/制动器会亮——看各挡动力路径差异。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '打滑注入：发动机转速虚高、速比异常告警——解除后恢复。');
    cap.id = 'gjSlipCap';
    c.append(cap);
    const chips = mkChips([['D2', 'D2'], ['D3', 'D3']], 'D2', (k) => { applyGear(k); stepSim(0.01); });
    c.append(chips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('注入打滑', () => injectSlip(true)),
      mkBtn('解除打滑', () => injectSlip(false)),
    );
    c.appendChild(row);
    c.appendChild(mkHint('打滑时：输入转速=正常×1.8+500（虚高）——这正是离合器片磨损的转速比特征'));
  },
  hud(box) {
    const c = hudCard([
      ['打滑注入', 'sl', state.slipping ? '已注入' : '正常'],
      ['输入转速', 'in', `${state.inRpm} r/min`],
      ['输出换算', 'out', `${state.outRpm} r/min`],
      ['速比判定', 'rt', state.slipping ? '<span class="ev-bad">异常</span>' : '<span class="ev-good">正常</span>'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.sl.innerHTML = state.slipping ? '<span class="ev-bad">已注入</span>' : '<span class="ev-good">正常</span>';
    c.rt.innerHTML = state.slipping ? '<span class="ev-bad">转速比异常</span>' : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '换挡品质与锁止实操',
  cam: { pos: [7.2, 6.2, 10.5], tgt: [0.5, 3.8, 0] },
  lesson: `<p>换挡品质与锁止控制综合实操：</p>
<ul><li>车速从 0 拉到 120（节气门 30%）：D1→D2→D3→D4 自动逐级升挡</li>
<li>D3/D4 且小节气门：锁止离合器压合（变矩器硬连接）</li>
<li>大节气门降挡（kick-down）：超车时自动降 1~2 挡拉高转速</li></ul>
<p class="hl">结合元件高亮环随挡位切换——C1/C2/B2 的组合就是动力路径的「地图」。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '节气门开度', min: 10, max: 100, step: 5, value: P.throttle, unit: ' %', onInput: (v) => { P.throttle = v; stepSim(0.01); } }));
    c.appendChild(mkSlider({ label: '车速', min: 0, max: 120, step: 5, value: P.vKmh, unit: ' km/h', onInput: (v) => { P.vKmh = v; stepSim(0.01); } }));
    c.appendChild(mkHint('从低速到高速来回拖动：观察自动升降挡与锁止切换'));
  },
  hud(box) {
    const c = hudCard([
      ['挡位', 'g', state.gear],
      ['车速', 'v', `${P.vKmh.toFixed(0)} km/h`],
      ['锁止', 'lk', state.locked ? 'ON' : 'OFF'],
      ['输入转速', 'in', `${state.inRpm} r/min`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.g.innerHTML = `<span class="ev-good">${state.gear}</span>`;
    c.lk.innerHTML = state.locked ? '<span class="ev-good">ON</span>' : 'OFF';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-7, 12, 22], tgt: [0, 3.4, 0] },
  lesson: `<p>AT 变速器检修安全十条（对应标准「传动系统检修」作业要求）：</p>
<div class="gj-safe">
<div>检查 ATF 液位<b>热车怠速、各挡巡回</b>后读数</div>
<div>ATF 品质：发黑/烧焦味=离合器片磨损征兆</div>
<div>吊装变速器<b>支撑可靠</b>，防坠落</div>
<div>拆阀体前<b>泄压</b>，油路残压会喷油</div>
<div>离合器片装配<b>方向与间隙</b>按手册核对</div>
<div>螺栓紧固按<b>规定力矩</b>对角分遍</div>
<div> seals 密封圈<b>全部换新</b>，旧圈必漏</div>
<div>维修后<b>先空挡怠速</b>检查再挂挡试验</div>
<div>失速试验<b>时间 ≤5 秒</b>，防油温飙升</div>
<div>废 ATF<b>分类收集</b>，禁止混入其他油液</div>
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
    const key = 'edulab-gjat-acc-' + acc.dataset.acc;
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
    applyGear('D1');
    if (i === 2) { applyGear('D2'); P.vKmh = 40; }                        // 行星组章：D2 态
    if (i === 3) { applyGear('D3'); P.throttle = 30; P.vKmh = 60; }       // 升挡章：D3 态
    if (i === 4) { applyGear('D3'); state.slipping = true; state.inRpm = 5200; state.outRpm = 2400; } // 打滑分支章
    if (i === 5) { applyGear('D4'); P.throttle = 30; P.vKmh = 100; state.locked = true; if (lockupDisc) lockupDisc.visible = true; } // 锁止章：D4+锁止
    stepSim(0.05);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    applyGear('D1');
    stepSim(0.05);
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
  stepSim(dt);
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

window.__gjAtTransmission = {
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
  setParams(o) { Object.assign(P, o); },
  applyGear,
  injectSlip,
  shiftTo,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      gear: state.gear,
      ratio: +state.ratio.toFixed(2),
      throttle: P.throttle,
      vKmh: P.vKmh,
      inRpm: state.inRpm,
      outRpm: state.outRpm,
      locked: state.locked,
      slipping: state.slipping,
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
  caseBuild();
  torqueConverterBuild();
  planetBuild();
  clutchBuild();
  outputBuild();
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
  window.__gjAtTransmission.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-at-transmission] boot failed:', err);
}
window.addEventListener('resize', onResize);
