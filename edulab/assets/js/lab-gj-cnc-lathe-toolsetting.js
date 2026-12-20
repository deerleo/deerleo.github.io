/* EduLab · 工匠学院 lab-gj-cnc-lathe-toolsetting.js — 数控车床对刀深化三维互动实训（车工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为数控车床对刀工位重建）。
   培训依据：《车工国家职业技能标准》（2021 年版）职业编码 6-18-01-01，来源：人力资源社会保障部颁布
     （对刀与工件坐标系属数控车床操作能力要求·教学口径；不编造标准条目号，术语为车工通用词）；
     页面读数为教学口径演示值（对刀/刀补参数按车工工艺常识简化，非真实机床参数表）。
   教学核心：数控车床对刀工位（主轴箱/三爪卡盘/棒料毛坯/四方刀架 T01 外圆刀 T02 切槽刀/尾座/X·Z 导轨/对刀屏）+
     试切法对刀演示动画（选刀→主轴转→X 进刀试切→退刀停转→测量读数→刀补输入）+ 教学式联动：
     试切直径 D1 = 50 − 2×ap（ap 试切深度 mm）；刀补 X 应输入 D1；
     首件直径 D_first = D1 + 2×dx（dx 对刀输入偏差 mm，直径差 = 2×半径差）；
     台阶长度 L = 60 + dz（dz Z 向对刀偏差 mm）；|2×dx| > 0.1 → 首件超差告警（双向）；
     多刀对刀顺序分支双向（T02 先对 → Z 基准未建立告警 / T01 先对建立基准 → 清警并放行 T02）。
   教学参数：ap 0.5~2.0 mm（标称 1.0）；dx −0.5~+0.5 mm；dz −1.0~+1.0 mm。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|chuck-near|turret-near|tail-near|panel-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m（机床按实物比例 1:1 缩尺教学）
const SPEC = {
  apMin: 0.5, apMax: 2.0, apNom: 1.0,   // 试切深度 mm（标称 1.0）
  dxMin: -0.5, dxMax: 0.5, dxNom: 0,    // X 向对刀输入偏差 mm（标称 0）
  dzMin: -1.0, dzMax: 1.0, dzNom: 0,    // Z 向对刀偏差 mm（标称 0）
  stock: 50,                            // 毛坯直径 mm
  tol: 0.1,                             // 首件直径公差带 ±mm（教学口径）
};

const P = { ap: SPEC.apNom, dx: SPEC.dxNom, dz: SPEC.dzNom, seq: 't01', cutDone: false };
const state = { alarm: null };

// 试切直径（教学式）：D1 = 50 − 2×ap
const calcD1 = () => +(SPEC.stock - 2 * P.ap).toFixed(1);
// 首件直径：D_first = D1 + 2×dx
const calcFirst = () => +(calcD1() + 2 * P.dx).toFixed(2);
// 台阶长度：L = 60 + dz
const calcLen = () => +(60 + P.dz).toFixed(1);
// 超差判定：|直径差| > 0.1 或 |长度差| > 0.3（教学口径）
const overTol = () => Math.abs(2 * P.dx) > SPEC.tol || Math.abs(P.dz) > 0.3;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 数控车床对刀工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  bedIron: () => stdMat(0x4a5560, 0.6, 0.55),
  bedTop: () => stdMat(0x7a848e, 0.35, 0.8),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  head: () => stdMat(0x3a6a8f, 0.55, 0.4),
  chuck: () => stdMat(0x8a929c, 0.3, 0.85),
  jaw: () => stdMat(0x5a6470, 0.4, 0.7),
  stock: () => stdMat(0xc8b89a, 0.45, 0.6),
  cutFace: () => stdMat(0xd8c8a8, 0.3, 0.7),
  turret: () => stdMat(0x9a4a3a, 0.5, 0.55),
  toolShank: () => stdMat(0x4a5460, 0.4, 0.7),
  carbide: () => stdMat(0x3a4a58, 0.25, 0.8),
  tail: () => stdMat(0x3a6a8f, 0.55, 0.4),
  slide: () => stdMat(0x5a6470, 0.45, 0.6),
  panelBody: () => stdMat(0x2b3238, 0.6, 0.3),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampR: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 });
    m.userData.keepEmissive = true;
    return m;
  },
  lampG: () => stdMat(0x37c46f, 0.4, 0),
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  rail: () => stdMat(0x2b3238, 0.55, 0.4),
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
  { key: 'head', name: '主轴箱', anchor: [-1.15, 0.95, 0], desc: '主轴箱内装主轴与变速机构——主轴前端装三爪卡盘带动工件旋转；对刀时主轴转速取中低速（教学口径 S600），保证试切安全。' },
  { key: 'chuck', name: '三爪卡盘', anchor: [-0.72, 0.92, 0], desc: '三爪自定心卡盘夹持棒料毛坯（φ50）：装夹后先轻夹找正再夹紧；对刀前须确认工件夹紧无窜动——卡盘是 X/Z 坐标测量的装夹基准。' },
  { key: 'stock', name: '棒料毛坯（φ50）', anchor: [-0.3, 0.92, 0], desc: 'φ50 铝合金棒料：试切法对刀先车出一段已知直径的试切段，用实测直径反算刀补 X——试切段直径 D1 = 50 − 2×ap（教学式）。' },
  { key: 'tool1', name: 'T01 外圆刀（93°）', anchor: [0.28, 0.78, 0.18], desc: 'T01 外圆车刀：建立 X/Z 对刀基准的首把刀——先对 T01 再对其他刀，Z 基准由此传递（本页多刀顺序分支的基准刀）。' },
  { key: 'tool2', name: 'T02 切槽刀', anchor: [0.28, 0.78, -0.14], desc: 'T02 切槽刀：刀位点在左刀尖——与外圆刀 Z 向刀位点不重合，换刀后必须单独对刀补 Z；错用 T01 的 Z 值即台阶错位。' },
  { key: 'turret', name: '四方刀架（4 工位）', anchor: [0.15, 1.05, 0], desc: '四方刀架带 4 个刀位（T01~T04），转位换刀——刀架转位后各刀具的 X/Z 刀位点不同，每把刀都要有独立刀补号（本页 T01/T02）。' },
  { key: 'slide', name: '拖板与 X·Z 导轨', anchor: [0.15, 0.62, 0], desc: '床鞍沿 Z 导轨纵向移动、中拖板沿 X 横向进刀——试切进给即两轴插补；导轨间隙与拖板松动是重复定位误差的主要来源之一。' },
  { key: 'tail', name: '尾座', anchor: [0.95, 0.75, 0], desc: '尾座支承长轴类工件（顶尖）：装夹细长件时先校尾座中心高——尾座偏移会带来锥度误差，属于对刀之外的系统性误差。' },
  { key: 'panel', name: '对刀屏（刀补表）', anchor: [-0.2, 2.05, -1.3], desc: '对刀屏显示 X/Z 机械坐标与刀补表（#0001 号刀补 = 实测 D1）：试切测量后把 D1 输入对应刀补号——输入错位或符号反是超差高发原因（本页联动演示）。' },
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
machine.name = 'cnc-lathe-toolsetting';

let spindleGroup = null;   // 卡盘+毛坯（旋转）
let turretGroup = null;    // 刀架（转位/进给）
let slideGroup = null;     // 下拖板（Z 移动载体）
let cutMesh = null;        // 试切段（变色）
let lampRed = null;        // 告警红灯
let screenMesh = null;     // 对刀屏
let turretSpin = 0;

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 16), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(6.5, 0.02, 4.5), CM.zone(), { p: [-0.1, 0.02, 0] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -8.2], recv: true }));
}

function bedBuild() {
  // 床身 + 床腿 + 导轨
  const g = partGroup(machine, 'slide');
  g.add(mesh(box(3.0, 0.22, 0.62), CM.bedIron(), { p: [0, 0.5, 0], cast: true, name: 'part-slide' }));
  g.add(mesh(box(0.34, 0.36, 0.5), CM.bedIron(), { p: [-1.15, 0.17, 0] }));
  g.add(mesh(box(0.34, 0.36, 0.5), CM.bedIron(), { p: [1.0, 0.17, 0] }));
  g.add(mesh(box(2.5, 0.05, 0.08), CM.bedTop(), { p: [-0.05, 0.63, 0.2] }));
  g.add(mesh(box(2.5, 0.05, 0.08), CM.bedTop(), { p: [-0.05, 0.63, -0.2] }));
}

function headBuild() {
  const g = partGroup(machine, 'head');
  g.add(mesh(box(0.62, 0.62, 0.56), CM.head(), { p: [-1.18, 0.94, 0], cast: true, name: 'part-head' }));
  g.add(mesh(box(0.5, 0.16, 0.4), CM.steelD(), { p: [-1.18, 1.32, 0] }));
  g.add(mesh(box(0.4, 0.3, 0.05), CM.panelBody(), { p: [-1.2, 1.0, 0.3] }));
}

function chuckBuild() {
  const g = partGroup(machine, 'chuck');
  spindleGroup = new THREE.Group();
  spindleGroup.position.set(-0.72, 0.92, 0);
  spindleGroup.add(mesh(cyl(0.14, 0.14, 0.12, 24), CM.chuck(), { r: [0, 0, Math.PI / 2], cast: true, name: 'part-chuck' }));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    spindleGroup.add(mesh(box(0.16, 0.05, 0.06), CM.jaw(), { p: [0, Math.cos(a) * 0.09, Math.sin(a) * 0.09], r: [-a, 0, 0], name: 'part-chuck' }));
  }
  spindleGroup.add(mesh(cyl(0.14, 0.14, 0.05, 20), CM.chuck(), { r: [0, 0, Math.PI / 2], p: [-0.09, 0, 0], name: 'part-chuck' }));
  // 棒料毛坯（伸出卡盘右端）
  spindleGroup.add(mesh(cyl(0.025, 0.025, 0.75, 16), CM.stock(), { r: [0, 0, Math.PI / 2], p: [0.375, 0, 0], cast: true, name: 'part-stock' }));
  g.add(spindleGroup);
}

function cutZoneBuild() {
  const g = partGroup(machine, 'stock');
  // 试切段（X −0.10 处一段变色柱，直径随 ap 重算）
  cutMesh = mesh(cyl(0.024, 0.024, 0.16, 16), CM.cutFace(), { r: [0, 0, Math.PI / 2], p: [-0.12, 0.92, 0], name: 'part-stock' });
  cutMesh.visible = false;
  g.add(cutMesh);
}

function turretBuild() {
  const g = partGroup(machine, 'turret');
  slideGroup = new THREE.Group();
  slideGroup.position.set(0.15, 0, 0);
  // 下拖板（骑在导轨上）
  slideGroup.add(mesh(box(0.5, 0.14, 0.5), CM.slide(), { p: [0, 0.71, 0], cast: true, name: 'part-slide' }));
  slideGroup.add(mesh(box(0.36, 0.1, 0.4), CM.slide(), { p: [0, 0.82, 0], cast: true, name: 'part-slide' }));
  // 四方刀架（立体四方块 + T01/T02 两把刀）
  turretGroup = new THREE.Group();
  turretGroup.position.set(0, 0.9, 0);
  const body = mesh(box(0.24, 0.2, 0.24), CM.turret(), { cast: true, name: 'part-turret' });
  turretGroup.add(body);
  // 顶面中心柱
  turretGroup.add(mesh(cyl(0.04, 0.04, 0.1, 12), CM.steelD(), { p: [0, 0.14, 0] }));
  // T01 外圆刀（+Z 侧，伸出刀台）
  const t1 = new THREE.Group();
  t1.position.set(0, 0, 0.16);
  t1.add(mesh(box(0.12, 0.07, 0.05), CM.toolShank(), { name: 'part-tool1' }));
  t1.add(mesh(box(0.045, 0.035, 0.03), CM.carbide(), { p: [0.035, 0.028, 0.02], r: [0, -0.5, 0], name: 'part-tool1' }));
  turretGroup.add(t1);
  // T02 切槽刀（−Z 侧薄片）
  const t2 = new THREE.Group();
  t2.position.set(0, 0, -0.16);
  t2.add(mesh(box(0.1, 0.075, 0.022), CM.toolShank(), { name: 'part-tool2' }));
  t2.add(mesh(box(0.03, 0.04, 0.012), CM.carbide(), { p: [0.032, 0.03, -0.008], name: 'part-tool2' }));
  turretGroup.add(t2);
  // 顶面工位标记
  turretGroup.add(mesh(box(0.05, 0.01, 0.05), CM.steel(), { p: [0.06, 0.105, 0.06] }));
  turretGroup.add(mesh(box(0.05, 0.01, 0.05), CM.steel(), { p: [-0.06, 0.105, -0.06] }));
  slideGroup.add(turretGroup);
  g.add(slideGroup);
}

function tailBuild() {
  const g = partGroup(machine, 'tail');
  g.add(mesh(box(0.3, 0.24, 0.3), CM.tail(), { p: [1.0, 0.74, 0], cast: true, name: 'part-tail' }));
  g.add(mesh(box(0.24, 0.16, 0.22), CM.tail(), { p: [1.0, 0.92, 0], cast: true, name: 'part-tail' }));
  g.add(mesh(cyl(0.035, 0.035, 0.16, 12), CM.steel(), { r: [0, 0, Math.PI / 2], p: [0.9, 0.92, 0] }));
  g.add(mesh(cyl(0.02, 0.006, 0.06, 10), CM.carbide(), { r: [0, 0, -Math.PI / 2], p: [0.79, 0.92, 0] }));
  g.add(mesh(cyl(0.012, 0.012, 0.3, 8), CM.steelD(), { p: [1.0, 0.35, 0.2] }));
}

function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(2.7, 1.45, 0.14), CM.panelBody(), { p: [-0.2, 2.05, -1.5], cast: true, name: 'part-panel' }));
  screenMesh = mesh(box(2.25, 1.1, 0.05), CM.screenFace(), { p: [-0.2, 2.05, -1.42] });
  g.add(screenMesh);
  // 立柱 + 告警灯
  g.add(mesh(box(0.1, 1.4, 0.1), CM.pole(), { p: [1.9, 0.7, -1.2] }));
  g.add(mesh(cyl(0.09, 0.11, 0.16, 12), CM.lampG(), { p: [1.9, 1.48, -1.2] }));
  lampRed = mesh(cyl(0.09, 0.11, 0.16, 12), CM.lampR(), { p: [1.9, 1.66, -1.2] });
  g.add(lampRed);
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
  ctx.fillText(`试切直径 D1 = ${calcD1().toFixed(1)} mm`, 36, 78);
  ctx.fillText(`刀补偏差 dx ${P.dx >= 0 ? '+' : ''}${P.dx.toFixed(2)} mm`, 36, 134);
  ctx.fillText(`首件直径 ${calcFirst().toFixed(2)} mm`, 36, 190);
  ctx.fillText(`台阶长度 ${calcLen().toFixed(1)} mm`, 36, 246);
  const ov = overTol();
  ctx.fillStyle = (ov || P.seq !== 't01') ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(ov ? '首件超差：复核刀补' : (P.seq === 't01' ? '窗口正常 · T01→T02' : '顺序告警：先对T01'), 36, 322);
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  if (cutMesh) {
    // 试切段半径随 ap 重算（几何局部径向为 X/Z，轴向 Y）
    const k = (0.025 - P.ap / 1000) / 0.024;
    cutMesh.scale.set(k, 1, k);
  }
  drawScreen();
  if (lampRed) lampRed.material.emissiveIntensity = (state.alarm || overTol()) ? 1.3 : 0.3;
  hudRefresh();
}

function stepAnim(dt) {
  // 主轴旋转（试切时转）
  if (spindleGroup && demo.spin) spindleGroup.rotation.x += dt * 7;
  // 试切演示推进
  stepDemo(dt);
}

/* 试切法对刀演示动画（状态机：move→cut→retract→measure） */
const demo = { on: false, phase: 'idle', t: 0, spin: false, x0: 0, z0: 0 };
function startDemo() {
  if (demo.on) return;
  demo.on = true; demo.phase = 'approach'; demo.t = 0; demo.spin = true;
  demo.x0 = 0.15; demo.z0 = 0.15;
  toast('试切演示开始：T01 外圆刀 → 主轴起转 → X 向进刀试切（ap ' + P.ap.toFixed(1) + ' mm）', '', 3600);
}
function stepDemo(dt) {
  if (!demo.on) return;
  demo.t += dt;
  const tg = turretGroup, sl = slideGroup;
  if (demo.phase === 'approach') {
    // 进刀：刀架向 X−（朝毛坯）+ 纵向 Z 走 0.16 m
    const k = Math.min(1, demo.t / 2.2);
    if (tg) tg.position.z = 0.16 - k * 0.32;
    if (sl) sl.position.x = 0.15 - Math.min(k, 0.6) * 0.02 - (k > 0.6 ? (k - 0.6) / 0.4 * 0.012 : 0);
    if (k >= 1 && cutMesh) { cutMesh.visible = true; applyParams(); demo.phase = 'cutting'; demo.t = 0; }
  } else if (demo.phase === 'cutting') {
    if (demo.t > 0.8) { demo.phase = 'retract'; demo.t = 0; }
  } else if (demo.phase === 'retract') {
    const k = Math.min(1, demo.t / 1.0);
    if (tg) tg.position.z = -0.16;
    if (sl) sl.position.x = 0.15 - 0.032 * (1 - k);
    if (k >= 1) {
      demo.on = false; demo.phase = 'idle'; demo.spin = false;
      P.cutDone = true;
      toast('✓ 试切完成：实测 D1 = ' + calcD1().toFixed(1) + ' mm —— 按此值输入 T01 刀补 X', 'ok', 4200);
      applyParams();
    }
  }
}

function setLine(o) {
  Object.assign(P, o);
  // 首件超差告警（双向）：进入超差 → 告警；回窗 → 清警（只清「超差」类，不动顺序告警）
  if (overTol() && !state.alarm) {
    setAlarm('首件超差告警：直径差 ' + (2 * P.dx >= 0 ? '+' : '') + (2 * P.dx).toFixed(3) + ' mm 超出公差带 ±' + SPEC.tol.toFixed(2) + '——复核刀补表输入值与输入方向');
  } else if (!overTol() && state.alarm && state.alarm.includes('超差')) {
    clearAlarm();
    toast('✓ 参数回窗：首件判定恢复合格——修正后重加工首件三检', 'ok', 3400);
  }
  applyParams();
}

/* 多刀对刀顺序分支（双向）：T02 先对 → Z 基准未建立告警；T01 先对 → 清警并放行 T02 */
function setSeq(s) {
  if (P.seq === s) return;
  P.seq = s;
  if (s === 't02') {
    setAlarm('多刀顺序告警：T02 切槽刀先对刀——Z 基准尚未由 T01 建立，刀位点不重合将致台阶错位；先对 T01 外圆刀');
  } else {
    clearAlarm();
    toast('✓ T01 先对刀：Z 基准已建立——T02 切槽刀可沿用基准单独输入刀补 Z', 'ok', 3600);
  }
  applyParams();
}

function checkEval() {
  const bad = overTol() || state.alarm != null;
  showEval('对刀复核（教学口径）', [
    ['试切深度 ap', `${P.ap.toFixed(1)} mm`, false],
    ['试切直径 D1', `${calcD1().toFixed(1)} mm`, false],
    ['刀补 X 输入偏差 dx', `${P.dx >= 0 ? '+' : ''}${P.dx.toFixed(2)} mm`, Math.abs(P.dx) > 0.025],
    ['Z 向偏差 dz', `${P.dz >= 0 ? '+' : ''}${P.dz.toFixed(2)} mm`, Math.abs(P.dz) > 0.3],
    ['首件直径', `${calcFirst().toFixed(2)} mm（目标 45.00±${SPEC.tol}）`, Math.abs(2 * P.dx) > SPEC.tol],
    ['台阶长度', `${calcLen().toFixed(1)} mm（目标 60±0.3）`, Math.abs(P.dz) > 0.3],
    ['多刀顺序', P.seq === 't01' ? 'T01 先对 ✓' : 'T02 先对 ⚠', P.seq !== 't01'],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在超差或顺序告警——复核刀补输入值与输入方向（直径差 = 2×半径差），并按 T01→T02 顺序重建 Z 基准。' : '对刀窗口正常——刀补表已按实测值录入，首件加工三检后批量。');
}

function resetAll() {
  clearAlarm();
  P.ap = SPEC.apNom; P.dx = SPEC.dxNom; P.dz = SPEC.dzNom;
  P.seq = 't01'; P.cutDone = false;
  demo.on = false; demo.phase = 'idle'; demo.spin = false;
  if (turretGroup) turretGroup.position.z = 0.16;
  if (slideGroup) slideGroup.position.x = 0.15;
  if (cutMesh) cutMesh.visible = false;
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
  front: { pos: [0, 1.7, 4.4], tgt: [-0.1, 0.9, 0] },
  side: { pos: [4.6, 1.5, 1.6], tgt: [0, 0.85, 0] },
  left: { pos: [-4.2, 1.6, 2.6], tgt: [-0.7, 0.85, 0] },
  right: { pos: [4.2, 1.6, 2.6], tgt: [0.4, 0.85, 0] },
  top: { pos: [0, 4.6, 1.4], tgt: [-0.1, 0.6, 0] },
  near: { pos: [0.9, 1.3, 2.3], tgt: [0.1, 0.8, 0] },
  far: { pos: [7.5, 4.2, 7.2], tgt: [-0.1, 0.9, 0] },
  'chuck-near': { pos: [-0.9, 1.3, 1.35], tgt: [-0.62, 0.92, 0.05] },
  'turret-near': { pos: [0.7, 1.5, 1.3], tgt: [0.12, 0.95, 0] },
  'tail-near': { pos: [1.7, 1.4, 1.3], tgt: [0.95, 0.85, 0] },
  'panel-near': { pos: [-0.2, 2.1, 1.7], tgt: [-0.2, 2.05, -1.3] },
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
  { q: '试切法对刀中「测量试切段直径」的目的是？', opts: ['检查表面粗糙度', '用实测直径反算并输入 T01 刀补 X，建立工件坐标系', '测量毛坯长度', '检测主轴转速'], correct: 1, why: '试切段直径 D1 = 50 − 2×ap 是已知量与实测量的桥：把实测 D1 输入对应刀补号，系统即知道刀位点在工件坐标系的位置（本页试切演示）。' },
  { q: '对刀输入偏差 dx = +0.05 mm（半径方向）时，首件直径比目标是？', opts: ['小 0.05 mm', '大 0.10 mm——直径差是半径差的 2 倍', '不变', '大 0.05 mm'], correct: 1, why: '教学式 D_first = D1 + 2×dx：半径向偏差放大一倍体现在直径上（50→实际 45+0.10），直径差 = 2×半径差——所以公差带按直径算。' },
  { q: '多把刀使用时，Z 向对刀基准应由谁先建立？', opts: ['任意一把都行', 'T01 外圆刀先对，其他刀沿用基准输入各自刀补', '切槽刀先对更准', '尾座顶尖'], correct: 1, why: '基准刀先建立工件坐标系（本页 T01）：切槽刀刀位点是左刀尖、与外圆刀不重合——T02 先对会因基准未建而错位（本页顺序分支演示）。' },
  { q: '下列哪项不是对刀误差的主要来源？', opts: ['刀补输入方向弄反', '试切段测量读数不准', '主轴旋转方向', '导轨间隙与拖板松动'], correct: 1, why: '对刀误差来自测量、输入、机床几何（导轨间隙）等；主轴转向与对刀精度无关——但试切时主轴未停稳测量会引入误差。' },
  { q: '回参考点（回零）在对刀流程中的作用是？', opts: ['给机床上油', '建立机床坐标系的已知基准——之后手动移动才有可靠坐标读数', '让刀架转位', '更换卡盘爪'], correct: 1, why: '回参考点后机床坐标才有唯一基准，试切读数（X/Z 机械坐标）才可信——跳过回零直接对刀是坐标错位告警的典型原因。' },
  { q: '首件直径超差（2×dx 超 0.1）后的正确处置是？', opts: ['继续加工其余件', '停机复核刀补表输入值与方向，修正后重对首件三检', '把公差放宽', '换新毛坯了事'], correct: 1, why: '超差说明刀补输入有系统性偏差：复核输入值/符号（直径差=2×半径差）、修正刀补、重加工首件并三检——带病批量是质量事故源头。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '试切测量/误差联动/多刀顺序/超差处置四关都过了，数控车床对刀的要点就算过关。' : '回看第 3/4/5 章，重点复查试切法流程与对刀误差联动。'}</p></div>`;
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
  title: '对刀岗位认知与工位总览',
  lesson: `<p>《车工国家职业技能标准》（2021 年版）将<b>对刀与工件坐标系设定</b>列为数控车床操作的核心能力——刀补表录入不准，程序再对也加工不出合格件。</p><p>对刀工位布局：主轴箱+三爪卡盘+φ50 棒料毛坯、四方刀架（T01 外圆刀/T02 切槽刀）、尾座、对刀屏（X/Z 机械坐标+刀补表）。<b>本页读数皆为教学演示值</b>（非真实机床参数表）</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['试切深度 ap', 'ap'], ['试切直径 D1', 'd1'], ['首件直径', 'df'], ['对刀状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ap', `${P.ap.toFixed(1)} mm`);
      hud.set('d1', `${calcD1().toFixed(1)} mm`);
      hud.set('df', `${calcFirst().toFixed(2)} mm`);
      hud.set('st', P.cutDone ? '试切完成 ✓' : '待试切');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 1.7, 4.4], tgt: [-0.1, 0.9, 0] },
});
CHAPTERS.push({
  title: '机床坐标与回参考点',
  lesson: `<p>数控车床坐标：Z 轴沿主轴轴线（向尾座为正）、X 轴径向（刀架退出为正）。<b>回参考点</b>后机床坐标才有唯一基准——此后手动移动的坐标读数才可信。</p><p>对刀前置三查：工件夹紧无窜动、刀具装夹伸出量合适、回参考点完成——「先回零再对刀」是硬顺序，跳步即坐标错位。</p>`,
  mount(c) {
    const hud = hudCard([
      ['Z 轴', 'za'], ['X 轴', 'xa'], ['回零', 'ho'], ['前置三查', 'ck'],
    ]);
    c.appendChild(hud.el);
    hud.set('za', '沿主轴轴线');
    hud.set('xa', '径向·刀架退出为正');
    hud.set('ho', '回零后方可对刀');
    hud.set('ck', '夹紧/刀伸出/回零');
  },
  hud(c) { const h = hudCard([['坐标系', 'p'], ['回零', 'z']]); c.appendChild(h.el); h.set('p', '机床/工件两级'); h.set('z', '对刀前置'); return h; },
  cam: { pos: [-3.4, 1.6, 3.0], tgt: [-0.5, 0.9, 0] },
});
CHAPTERS.push({
  title: '试切法 X 向对刀',
  lesson: `<p>试切法四步（教学演示动画）：<b>选 T01 → 主轴起转 → X 进刀试切一段外圆（ap）→ X 退刀停转</b>；随后用外径千分尺实测试切段直径 D1 = 50 − 2×ap。</p><p>试切段是「已知直径的标定块」：点「试切演示」观看全过程——测量读数须在主轴停稳后进行，防旋转伤手。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '试切深度 ap', min: SPEC.apMin, max: SPEC.apMax, step: 0.1, value: P.ap, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ ap: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('试切演示', () => startDemo(), true));
    const hud = hudCard([
      ['ap', 'ap'], ['理论 D1', 'd1'], ['试切段', 'cz'], ['主轴', 'sp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ap', `${P.ap.toFixed(1)} mm`);
      hud.set('d1', `${calcD1().toFixed(1)} mm`);
      hud.set('cz', P.cutDone ? '已切出 ✓' : '待试切');
      hud.set('sp', demo.spin ? '旋转中' : '停止');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.9, 1.4, 2.2], tgt: [-0.05, 0.9, 0] },
});
CHAPTERS.push({
  title: 'Z 向对刀与刀补输入',
  lesson: `<p>试切端面时记下 Z 机械坐标，把「工件右端面」设为 Z0；X 向把实测 D1 输入刀补表对应刀补号——两轴输入完成，工件坐标系建立。</p><p>刀补输入两查：<b>数值</b>（直径值/半径值模式别搞混）与<b>方向</b>（输入反号即对称超差）——本页 dx 滑块模拟「输入偏差」，联动首件直径。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '刀补 X 输入偏差 dx', min: SPEC.dxMin, max: SPEC.dxMax, step: 0.01, value: P.dx, unit: ' mm', fmt: (v) => v.toFixed(2), onInput: (v) => { setLine({ dx: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: 'Z 向对刀偏差 dz', min: SPEC.dzMin, max: SPEC.dzMax, step: 0.05, value: P.dz, unit: ' mm', fmt: (v) => v.toFixed(2), onInput: (v) => { setLine({ dz: v }); this._sync(); } }));
    const hud = hudCard([
      ['刀补 X 应为', 'sx'], ['dx', 'dx'], ['dz', 'dz'], ['超差', 'ov'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sx', `${calcD1().toFixed(1)} mm`);
      hud.set('dx', `${P.dx >= 0 ? '+' : ''}${P.dx.toFixed(2)} mm`);
      hud.set('dz', `${P.dz >= 0 ? '+' : ''}${P.dz.toFixed(2)} mm`);
      hud.set('ov', overTol() ? '超差 ⚠' : '窗口内 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-0.2, 2.1, 1.7], tgt: [-0.2, 2.05, -1.3] },
});
CHAPTERS.push({
  title: '对刀误差→首件超差联动',
  lesson: `<p>教学式：<b>首件直径 = D1 + 2×dx</b>（半径差放大一倍）、<b>台阶长度 = 60 + dz</b>。公差带（教学口径）：直径 ±0.10、长度 ±0.3。</p><p>拖动 dx 滑块观察首件直径与告警灯：<b>|2×dx| &gt; 0.1 → 首件超差告警</b>——首件三检（自检/互检/专检）就是在批量前拦截这类系统性偏差。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '刀补 X 输入偏差 dx', min: SPEC.dxMin, max: SPEC.dxMax, step: 0.01, value: P.dx, unit: ' mm', fmt: (v) => v.toFixed(2), onInput: (v) => { setLine({ dx: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('对刀复核', () => checkEval(), true));
    const hud = hudCard([
      ['dx', 'dx'], ['首件直径', 'df'], ['直径差', 'dv'], ['判定', 'jd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dx', `${P.dx >= 0 ? '+' : ''}${P.dx.toFixed(2)} mm`);
      hud.set('df', `${calcFirst().toFixed(2)} mm`);
      hud.set('dv', `${(2 * P.dx >= 0 ? '+' : '') + (2 * P.dx).toFixed(3)} mm`);
      hud.set('jd', Math.abs(2 * P.dx) > SPEC.tol ? '超差 ⚠' : '合格 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.6, 1.6, 2.6], tgt: [0, 0.95, 0] },
});
CHAPTERS.push({
  title: '多刀对刀顺序分支（双向）',
  lesson: `<p>每把刀刀位点不同：T01 外圆刀以刀尖对刀，T02 切槽刀以<b>左刀尖</b>对刀——T02 的 Z 值不能抄 T01。<b>正确顺序</b>：T01 先对建立 Z 基准 → T02 沿用基准单独输入刀补 Z。</p><p><b>双向演示</b>：选「T02 先对」→ Z 基准未建立告警（红灯）；切回「T01 先对」→ 清警放行 T02。</p>`,
  mount(c) {
    c.appendChild(mkChips([['t01', 'T01 先对（正确）'], ['t02', 'T02 先对（演示错误）']], P.seq, (k) => { setSeq(k); this._sync(); }));
    c.appendChild(mkWideBtn('对刀复核', () => checkEval(), true));
    const hud = hudCard([
      ['顺序', 'sq'], ['Z 基准', 'zb'], ['T02 刀补 Z', 't2'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sq', P.seq === 't01' ? 'T01→T02 ✓' : 'T02 先 ⚠');
      hud.set('zb', P.seq === 't01' ? '已建立 ✓' : '未建立 ⚠');
      hud.set('t2', P.seq === 't01' ? '可录入' : '禁止录入');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.7, 1.5, 1.3], tgt: [0.12, 0.95, 0] },
});
CHAPTERS.push({
  title: '首件复核与批量放行',
  lesson: `<p>首件三检流程：自检（操作者按图纸量）→ 互检（同班组复核）→ 专检（质检员判批量放行）——对刀误差这一类<b>系统性偏差</b>在首件上必然复现，所以首件合格才有批量意义。</p><p>记录归档：对刀时刀补表快照、试切实测值、首件测量值三件留痕——出现批量超差时可以追溯是哪一刀补出的错（本页复核弹层收口）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('对刀复核', () => checkEval(), true));
    const hud = hudCard([
      ['自检', 'zj'], ['互检', 'hj'], ['专检', 'z2'], ['放行', 'rx'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const bad = overTol() || !!state.alarm;
      hud.set('zj', bad ? '超差待改 ⚠' : '合格 ✓');
      hud.set('hj', bad ? '暂停' : '通过');
      hud.set('z2', bad ? '不判批量' : '可判批量');
      hud.set('rx', bad ? '禁止放行 ⚠' : '可放行 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 1.7, 4.0], tgt: [-0.1, 0.9, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：试切法目的、直径差倍数、多刀顺序、误差来源、回参考点作用与超差处置。六题全对，对刀深化的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [5, 3.4, 5], tgt: [0, 1, 0] },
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
    const key = 'edulab-gjclts-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'chuck-near', 'turret-near', 'tail-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-8])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) setSeq('t02');
    if (i === 3) { P.dx = 0.08; }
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
  drawScreen();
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

window.__gjCncLatheToolsetting = {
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
  startDemo,
  setSeq,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      ap: P.ap,
      dx: P.dx,
      dz: P.dz,
      seq: P.seq,
      d1: calcD1(),
      first: calcFirst(),
      len: calcLen(),
      over: overTol(),
      cutDone: P.cutDone,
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
  bedBuild();
  headBuild();
  chuckBuild();
  cutZoneBuild();
  turretBuild();
  tailBuild();
  panelBuild();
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
  window.__gjCncLatheToolsetting.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cnc-lathe-toolsetting] boot failed:', err);
}

window.addEventListener('resize', onResize);
