/* EduLab · 工匠学院 lab-gj-tower-crane.js — 塔式起重机安全三维互动实训（建筑方向·起重机械操作）
   three.js r170 程序化建模，无外部资产与模型文件；本版在脚手架版骨架上整编（GJ-06 批）。
   培训依据：《砌筑工国家职业标准》（2023 年版）职业编码 6-29-01-01（建筑工种兜底口径·塔吊作业安全），
     与模板/钢筋/浇筑版同口径引用；术语（力矩限制器/起重量限制器/幅度/变幅/回转/超载切断/
     吊索/试吊/十不吊）与通用塔式起重机安全操作教材一致（GB5144 教学口径）。
   教学核心：塔吊整体模型（塔身标准节桁架+回转平台+驾驶室+起重臂+平衡臂配重+小车吊钩滑轮组+
     力矩限制器）——吊装作业流程排序练习（班前检查→试运转→挂钩→试吊→变幅→回转→就位→卸钩，
     十步打乱点选、错序拦截+正确全流程双向断言）；
     超载分支 → 力矩限制器报警切断起升（双向：卸载复位解除）；
     幅度（10/20/30m）→ 额定起重量曲线读数联动（力矩恒定 M=Q×R 教学式）；
     起升/变幅/回转三机构联动动画+吊重摆动示意。
   教学参数：额定力矩 60 t·m（教学值）；幅度 10/20/30m → 额定吊重 6/3/2t；
     吊重档 1/2.5/4t；10 不吊安全红线（超载/指挥不明/捆扎不牢…）。
   截图协议：?still=1&shot=视角名或章节号，theme 可选 light|dark（共 7 基准 + 4 特写 + 7 章） */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：教学缩尺（塔身高 55u，标注口径按教学缩尺模型表述）
const MAST_H = 55;          // 塔身高度
const JIB_LEN = 50;         // 起重臂长（x 2→52）
const COUNTER_LEN = 20;     // 平衡臂长（x -2→-22）
const TROLLEY_MIN = 8;      // 小车最近幅度（x）
const TROLLEY_MAX = 48;     // 小车最远幅度（x）
const HOOK_UP = 50;         // 吊钩高位 y
const HOOK_DOWN = 10;       // 吊钩低位 y

// 幅度三档与额定起重量（力矩恒定 M=Q×R=60 t·m 教学式）
const REACHES = [
  { m: 10, cap: 6.0 },   // x = 16u
  { m: 20, cap: 3.0 },   // x = 32u
  { m: 30, cap: 2.0 },   // x = 48u
];
// 吊重三档
const LOADS = [
  { t: 1.0, label: '1.0 t（轻载）' },
  { t: 2.5, label: '2.5 t（中载）' },
  { t: 4.0, label: '4.0 t（重载）' },
];
const RATED_MOMENT = 60; // 额定力矩 t·m

const P = { reachIdx: 1, loadIdx: 1 }; // 幅度档 / 吊重档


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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 砌筑沙盘。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
    throw new Error('WebGL2 unavailable');
  }
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  els.stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x141a20, 60, 240);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 6.5, 17);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.0;
  controls.maxDistance = 80;
  controls.target.set(0, 1.8, 0);

  const hemi = new THREE.HemisphereLight(0xe3ecf3, 0x3a424b, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(12, 22, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -26; keyLight.shadow.camera.right = 26;
  keyLight.shadow.camera.top = 22; keyLight.shadow.camera.bottom = -22;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xc9d9e8, 0.5);
  fill.position.set(-14, 10, -10);
  scene.add(fill);
  const topl = new THREE.PointLight(0xeef4fb, 46, 44, 2);
  topl.position.set(-2, 14, 8);
  scene.add(topl);
}

/* 深青渐变棚拍背景（程序化） */
function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2e3a41');
  gr.addColorStop(0.45, '#1b242b');
  gr.addColorStop(1, '#0e1418');
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* 程序化环境贴图（PMREM）：金属件反射来源 */
function buildEnv() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 128;
  const g2 = cv.getContext('2d');
  const gr = g2.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#eaeff4'); gr.addColorStop(0.5, '#9ba7b2'); gr.addColorStop(1, '#414a52');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  const win2 = win.clone();
  win2.position.set(-21, 9, -13); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  mast: () => new THREE.MeshPhysicalMaterial({ color: 0xd8a02a, roughness: 0.45, metalness: 0.45, clearcoat: 0.3 }), // 塔身标准节（工程黄）
  jib: () => new THREE.MeshPhysicalMaterial({ color: 0xd8a02a, roughness: 0.45, metalness: 0.45, clearcoat: 0.3 }),  // 起重臂（工程黄）
  steel: () => stdMat(0xb7bcc2, 0.32, 0.82),
  steelDark: () => stdMat(0x4b535b, 0.5, 0.6),
  cab: () => new THREE.MeshPhysicalMaterial({ color: 0x3a6a9a, roughness: 0.4, metalness: 0.3, clearcoat: 0.4 }),    // 驾驶室
  cabGlass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4dd, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.55 }),
  counter: () => stdMat(0x8a8e94, 0.85, 0.1),                        // 配重块（混凝土）
  rope: () => stdMat(0x555b61, 0.6, 0.5),                            // 钢丝绳
  hook: () => stdMat(0xc4453a, 0.5, 0.4),                            // 吊钩（红）
  loadBlock: () => stdMat(0x6b6560, 0.9, 0.05),                      // 吊重块（混凝土试块）
  trolley: () => new THREE.MeshPhysicalMaterial({ color: 0x8a4a2a, roughness: 0.5, metalness: 0.4 }), // 变幅小车
  limiterBox: () => stdMat(0x2e343a, 0.5, 0.4),                      // 力矩限制器盒
  lampGreen: () => new THREE.MeshStandardMaterial({ color: 0x2a5a3a, emissive: 0x2fe08a, emissiveIntensity: 1.2, roughness: 0.4 }),
  lampRed: () => new THREE.MeshStandardMaterial({ color: 0x5a2a2a, emissive: 0xff3a2a, emissiveIntensity: 0, roughness: 0.4 }),
  ground: () => stdMat(0x2b3239, 0.95, 0.04),
  bed: () => stdMat(0x6a6e72, 0.9, 0.05),
  concretePad: () => stdMat(0x9aa0a4, 0.92, 0.02),                   // 塔基混凝土
  chalkBlue: () => new THREE.MeshBasicMaterial({ color: 0x4a8ab4 }),
  chalkRed: () => new THREE.MeshBasicMaterial({ color: 0xd94a3a }),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4 }),
  woodDark: () => stdMat(0x6e4a2a, 0.68, 0.05),
  swing: () => new THREE.MeshStandardMaterial({ color: 0xd8d4cc, emissive: 0x8a8478, emissiveIntensity: 0.2, roughness: 0.6 }), // 吊索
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

/* 极简几何合并：同类小细节合一个 mesh 控 draw call */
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
  { key: 'mast', name: '塔身标准节桁架', anchor: [0, 28, 0], desc: '截面 4 主弦杆+斜腹杆的标准节拼接：塔身的垂直度与基础预埋直接决定整机安全——附墙之后可随建筑升高。' },
  { key: 'base', name: '塔基混凝土基础', anchor: [0, 0.6, 0], desc: '预埋节+钢筋混凝土基础：承受塔吊全部倾覆力矩——地基不实是倒塔事故第一祸根。' },
  { key: 'slewing', name: '回转平台与驾驶室', anchor: [3.5, 57, 1.5], desc: '上支座回转机构带动起重臂全回转；驾驶室在臂根侧——司机视野覆盖吊钩全程。' },
  { key: 'jib', name: '起重臂（三角桁架）', anchor: [25, 62, 0], desc: '上弦拉杆受拉、下弦受压的三角截面臂：小车沿下弦走——臂长与幅度决定额定吊重。' },
  { key: 'counter', name: '平衡臂与配重块', anchor: [-12, 60, 0], desc: '配重平衡起重臂力矩：配重缺失或移位会让整机失衡——加减配重必须按说明书。' },
  { key: 'tiebar', name: '塔帽拉杆', anchor: [18, 68, 0], desc: '塔帽到臂前的拉杆把臂的弯矩转为拉力：拉杆松弛会让臂下垂——班前必须目检。' },
  { key: 'trolley', name: '变幅小车', anchor: [32, 58, 0], desc: '小车沿起重臂下弦行走改变幅度：幅度越大额定吊重越小——变幅前先看力矩曲线。' },
  { key: 'hookGroup', name: '吊钩滑轮组', anchor: [32, 30, 0], desc: '钢丝绳倍率滑轮组+防脱钩装置：吊索夹角过大吊索受力翻倍——捆扎前先算吊索角。' },
  { key: 'limiter', name: '力矩限制器', anchor: [1.5, 52, 2.2], desc: '塔吊的安全核心：实测力矩达额定 90% 预警、100% 切断起升与变幅——每次报警都要查明原因再复位。' },
  { key: 'loadBlock', name: '吊重（试块箱）', anchor: [32, 8, 0], desc: '吊物捆扎「十不吊」红线：超载/指挥不明/捆扎不牢/吊物上站人——一条不满足就不吊。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模（塔吊整机） ============================== */

const machine = new THREE.Group();
let craneParts = [];        // {group, stepKey}
let slewingGroup = null;    // 回转组（起重臂+平衡臂+驾驶室——rotation.y 回转）
let trolleyMesh = null;     // 小车（x 动态）
let ropeMesh = null;        // 钢丝绳（scale.y 动态）
let hookGroup2 = null;      // 吊钩组（y 动态）
let loadMesh = null;        // 吊重块（跟随吊钩）
let swingGroup = null;      // 吊重摆动组
let limiterLamp = null;     // 力矩限制器状态灯
let overloadLamp = null;    // 超载红灯材质实例

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(44, 64), CM.ground(), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -4; i <= 4; i++) {
    lines.push([box(0.04, 0.01, 18), i * 2.8, 0.02, 1]);
    lines.push([box(24, 0.01, 0.04), 0, 0.02, i * 2.2 + 1]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x36424c, transparent: true, opacity: 0.3 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}

/* 塔基（base 步：混凝土基础+预埋节+压重） */
function baseBuild() {
  const g = partGroup('base');
  g.add(mesh(box(10, 1.2, 10), CM.concretePad(), { p: [0, 0.6, 0], cast: true, recv: true }));
  g.add(mesh(box(6, 0.8, 6), CM.bed(), { p: [0, 1.6, 0], cast: true }));
  machine.add(g);
  craneParts.push({ group: g, stepKey: 'base' });
}

/* 塔身标准节桁架（mast 步：4 主弦+交叉腹杆 baked） */
function mastBuild() {
  const g = partGroup('mast');
  const N = 8;             // 标准节数
  const secH = MAST_H / N; // 每节高
  const chords = [], webs = [];
  for (const sx of [-2, 2]) for (const sz of [-2, 2]) {
    chords.push([cyl(0.22, 0.22, MAST_H, 10), sx, MAST_H / 2, sz]);
  }
  const webGeoItems = [];
  for (let i = 0; i < N; i++) {
    const y0 = i * secH, y1 = (i + 1) * secH;
    for (const [x0, z0, x1, z1] of [[-2, -2, 2, 2], [2, -2, -2, 2], [-2, -2, -2, 2], [2, -2, 2, 2], [-2, 2, 2, -2], [2, 2, -2, -2]]) {
      const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
      const geo = new THREE.CylinderGeometry(0.1, 0.1, len, 6);
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(
        Math.atan2(z1 - z0, y1 - y0), Math.atan2(x1 - x0, y1 - y0), 0));
      m.setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      webGeoItems.push([geo.clone().applyMatrix4(m)]);
    }
  }
  g.add(bakedMesh(chords, CM.mast()));
  g.add(bakedMesh(webGeoItems, CM.mast()));
  machine.add(g);
  craneParts.push({ group: g, stepKey: 'mast' });
}

/* 回转组（slewing 步）：平台+驾驶室+塔帽+起重臂桁架+平衡臂+配重+拉杆 */
function slewingBuild() {
  slewingGroup = new THREE.Group();
  slewingGroup.name = 'part-slewing';
  slewingGroup.position.set(0, MAST_H, 0);
  // 回转平台
  slewingGroup.add(mesh(box(7, 2.2, 7), CM.steelDark(), { p: [0, 1.1, 0], cast: true }));
  // 驾驶室（x+ 侧）
  const cab = new THREE.Group();
  cab.name = 'part-cab';
  cab.position.set(4.6, 3.2, 0);
  cab.add(mesh(box(3.2, 3.4, 3.2), CM.cab(), { cast: true }));
  cab.add(mesh(box(2.6, 2.2, 0.2), CM.cabGlass(), { p: [0, -0.2, 1.7] }));
  slewingGroup.add(cab);
  // 塔帽
  slewingGroup.add(mesh(cyl(0.35, 0.6, 16, 10), CM.mast(), { p: [0, 10, 0], cast: true }));
  // 起重臂三角桁架（x 2→52）
  const jib = new THREE.Group();
  jib.name = 'part-jib';
  const upper = [], lower = [], webs = [];
  for (let i = 0; i <= 10; i++) {
    const x = 2 + i * (JIB_LEN - 2) / 10;
    upper.push([cyl(0.16, 0.16, (JIB_LEN - 2) / 10 + 0.4, 8), x, 3.6, 0, 0, 0, Math.PI / 2]);
    lower.push([cyl(0.16, 0.16, (JIB_LEN - 2) / 10 + 0.4, 8), x, 1.6, -1.4, 0, 0, Math.PI / 2]);
    lower.push([cyl(0.16, 0.16, (JIB_LEN - 2) / 10 + 0.4, 8), x, 1.6, 1.4, 0, 0, Math.PI / 2]);
  }
  jib.add(bakedMesh(upper, CM.jib()));
  jib.add(bakedMesh(lower, CM.jib()));
  for (let i = 0; i < 10; i++) {
    const x0 = 2 + i * (JIB_LEN - 2) / 10, x1 = x0 + (JIB_LEN - 2) / 10;
    const len = Math.hypot(x1 - x0, 2, 1.4);
    webs.push([cyl(0.09, 0.09, len, 6), (x0 + x1) / 2, 2.6, -1.4, 0, 0, Math.atan2(2, (x1 - x0)) * (i % 2 ? 1 : -1)]);
    webs.push([cyl(0.09, 0.09, len, 6), (x0 + x1) / 2, 2.6, 1.4, 0, 0, Math.atan2(2, (x1 - x0)) * (i % 2 ? -1 : 1)]);
  }
  jib.add(bakedMesh(webs.map(([g2, x, y, z, rx, ry, rz]) => {
    const geo = new THREE.CylinderGeometry(0.09, 0.09, Math.hypot((JIB_LEN - 2) / 10, 2.4), 6);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
    m.setPosition(x, y, z);
    return geo.clone().applyMatrix4(m);
  }).map((g2) => [g2]), CM.jib()));
  slewingGroup.add(jib);
  // 平衡臂+配重
  const cb = new THREE.Group();
  cb.name = 'part-counter';
  cb.add(mesh(box(COUNTER_LEN, 1.4, 2.6), CM.jib(), { p: [-2 - COUNTER_LEN / 2, 1.6, 0], cast: true }));
  cb.add(mesh(box(3.5, 4.0, 3.5), CM.counter(), { p: [-2 - COUNTER_LEN + 3, 3.6, 0], cast: true }));
  slewingGroup.add(cb);
  // 拉杆（塔帽顶→臂前 2/3 点；塔帽顶→平衡臂端）
  const ties = [];
  ties.push([cyl(0.1, 0.1, 34, 8), 16, 12.6, 0, 0, 0, Math.atan2(34 - 6, 33)]);
  ties.push([cyl(0.1, 0.1, 16, 8), -10, 10, 0, 0, 0, -Math.atan2(16 - 6, 10)]);
  slewingGroup.add(bakedMesh(ties, CM.rope()));
  // 力矩限制器（塔身顶部侧面+双状态灯）
  const lim = new THREE.Group();
  lim.name = 'part-limiter';
  lim.position.set(2.2, -3, 2.2);
  lim.add(mesh(box(2.4, 3.2, 1.6), CM.limiterBox(), { cast: true }));
  limiterLamp = mesh(cyl(0.28, 0.28, 0.3, 12), CM.lampGreen(), { p: [0, 1.2, 0.9], r: [Math.PI / 2, 0, 0] });
  overloadLamp = mesh(cyl(0.28, 0.28, 0.3, 12), CM.lampRed(), { p: [0, 0.2, 0.9], r: [Math.PI / 2, 0, 0] });
  lim.add(limiterLamp, overloadLamp);
  slewingGroup.add(lim);
  machine.add(slewingGroup);
  craneParts.push({ group: slewingGroup, stepKey: 'slewing' });
}

/* 小车+吊钩滑轮组+钢丝绳+吊重（hook 步起可见；位置动态） */
function trolleyHookBuild() {
  const tg = partGroup('trolley');
  trolleyMesh = new THREE.Group();
  trolleyMesh.name = 'part-trolley';
  trolleyMesh.position.set(32, MAST_H + 1.6, 0);
  trolleyMesh.add(mesh(box(3, 1.4, 2.6), CM.trolley(), { cast: true }));
  tg.add(trolleyMesh);
  machine.add(tg);
  craneParts.push({ group: tg, stepKey: 'trolley' });

  const hg = partGroup('hookGroup');
  hookGroup2 = new THREE.Group();
  hookGroup2.name = 'part-hookGroup';
  hookGroup2.position.set(32, HOOK_UP, 0);
  // 滑轮壳+钩
  hookGroup2.add(mesh(box(2.2, 2.4, 1.6), CM.steelDark(), { p: [0, 1.2, 0], cast: true }));
  hookGroup2.add(mesh(new THREE.TorusGeometry(0.9, 0.24, 10, 20, Math.PI), CM.hook(), { p: [0, -0.6, 0], r: [0, Math.PI / 2, Math.PI / 2] }));
  // 吊重摆动组（摆动示意）
  swingGroup = new THREE.Group();
  swingGroup.position.set(0, -2.2, 0);
  const sw = new THREE.Group();
  sw.name = 'part-loadBlock';
  sw.add(mesh(box(4, 3, 3), CM.loadBlock(), { p: [0, -1.8, 0], cast: true }));
  // 吊索（两条斜绳）
  sw.add(bakedMesh([
    [cyl(0.07, 0.07, 4.2, 6), -1.2, 0.6, 0, 0, 0, 0.55],
    [cyl(0.07, 0.07, 4.2, 6), 1.2, 0.6, 0, 0, 0, -0.55],
  ], CM.swing()));
  swingGroup.add(sw);
  loadMesh = sw;
  hookGroup2.add(swingGroup);
  hg.add(hookGroup2);
  machine.add(hg);
  craneParts.push({ group: hg, stepKey: 'hook' });

  // 钢丝绳（小车→吊钩，scale.y 动态）
  const rg = partGroup('rope');
  ropeMesh = mesh(cyl(0.08, 0.08, 1, 8), CM.rope(), { p: [32, (MAST_H + 1.6 + HOOK_UP) / 2, 0] });
  ropeMesh.scale.y = MAST_H + 1.6 - HOOK_UP;
  rg.add(ropeMesh);
  machine.add(rg);
}

/* 全量重建 */
function craneRebuild() {
  for (const it of craneParts) machine.remove(it.group);
  craneParts = [];
  baseBuild();
  mastBuild();
  slewingBuild();
  trolleyHookBuild();
  applyProgress(state.stepIdx);
  applyPose(true);
}

/* 三机构位姿应用（幅度/吊重档位+超载态） */
const pose = { trolleyX: 32, hookY: 14, slew: 0, overloaded: false };
function applyPose(instant) {
  const reachX = [16, 32, 48][P.reachIdx];
  pose.trolleyX = reachX;
  trolleyMesh.position.x = reachX;
  ropeMesh.position.x = reachX;
  hookGroup2.position.x = reachX;
  // 超载判定：当前吊重 × 幅度 > 额定力矩
  const load = LOADS[P.loadIdx].t;
  const reach = REACHES[P.reachIdx].m;
  pose.overloaded = load * reach > RATED_MOMENT;
  // 超载态吊钩落在低位（起升被切断）+ 红灯
  pose.hookY = pose.overloaded ? HOOK_DOWN : (instant ? HOOK_UP : pose.hookY);
  hookGroup2.position.y = pose.hookY;
  const ropeLen = MAST_H + 1.6 - pose.hookY;
  ropeMesh.scale.y = ropeLen;
  ropeMesh.position.y = (MAST_H + 1.6 + pose.hookY) / 2;
  loadMesh.position.y = 0;
  if (overloadLamp) {
    overloadLamp.material.emissiveIntensity = pose.overloaded ? 1.6 : 0;
    limiterLamp.material.emissiveIntensity = pose.overloaded ? 0 : 1.2;
  }
}

/* 吊装作业流程步序 */
const STEP_ORDER = ['check', 'power', 'base', 'mast', 'slewing', 'trolley', 'hook', 'swing', 'place', 'release'];
function applyProgress(nSteps) {
  const upto = STEP_ORDER.slice(0, nSteps);
  for (const it of craneParts) {
    if (it.stepKey === 'rope') continue; // 钢丝绳跟随吊钩
    it.group.visible = upto.includes(it.stepKey);
  }
  // 钢丝绳跟随 trolley/hook 任一步出现
  const ropeOn = upto.includes('trolley') || upto.includes('hook');
  for (const it of craneParts) {
    if (it.stepKey === 'rope') it.group.visible = ropeOn;
  }
}

/* 超载分支（双向）：超载起吊 → 力矩限制器报警切断；卸载复位解除 */
function overloadDemo() {
  P.loadIdx = 2; // 4t
  P.reachIdx = 2; // 30m
  applyPose(true);
  state.overloadOn = true;
  overloadLamp.material.emissiveIntensity = 1.6;
  limiterLamp.material.emissiveIntensity = 0;
  setAlarm(`力矩超限！${LOADS[2].t}t × ${REACHES[2].m}m = ${Math.round(LOADS[2].t * REACHES[2].m)} t·m 已超额定 ${RATED_MOMENT} t·m——力矩限制器报警切断起升与变幅，必须卸载后查明原因`);
}
function overloadReset() {
  state.overloadOn = false;
  P.loadIdx = 0; // 1t
  applyPose(true);
  clearAlarm();
  toast('已卸载复位：力矩回额定范围内，力矩限制器绿灯恢复', 'ok');
}

/* 幅度/吊重档切换（参数联动） */
function setReach(idx) {
  P.reachIdx = idx;
  applyPose(true);
  drawCraneScreen();
}
function setLoad(idx) {
  P.loadIdx = idx;
  applyPose(true);
  drawCraneScreen();
  const load = LOADS[P.loadIdx].t;
  const reach = REACHES[P.reachIdx].m;
  if (load * reach > RATED_MOMENT) {
    setAlarm(`力矩超限！${load}t × ${reach}m = ${Math.round(load * reach)} t·m 超额定 ${RATED_MOMENT} t·m——拒绝起吊（力矩限制器会切断）`);
  }
}

function drawCraneScreen() {} // 读数走 HUD

/* 力矩读数（教学式 M=Q×R） */
function momentReadings() {
  const load = LOADS[P.loadIdx].t;
  const reach = REACHES[P.reachIdx].m;
  const cap = REACHES[P.reachIdx].cap;
  const moment = load * reach;
  return { load, reach, cap, moment, ok: moment <= RATED_MOMENT && load <= cap };
}


/* ============================== 吊装作业状态机 ============================== */

const state = {
  alarm: null,
  stepIdx: 0,           // 已完成作业步骤数（STEP_ORDER 序）
  overloadOn: false,    // 超载注入
  steps: [
    { key: 'check', name: '① 班前检查（力矩限制器/限位/钢丝绳）' },
    { key: 'power', name: '② 接通电源·空载试运转' },
    { key: 'base', name: '③ 确认基础与垂直度' },
    { key: 'mast', name: '④ 确认塔身与附墙状态' },
    { key: 'slewing', name: '⑤ 确认回转/制动正常' },
    { key: 'trolley', name: '⑥ 变幅小车试运行' },
    { key: 'hook', name: '⑦ 挂钩·吊索检查（十不吊）' },
    { key: 'swing', name: '⑧ 缓慢试吊离地（吊索受力确认）' },
    { key: 'place', name: '⑨ 变幅回转·吊运就位' },
    { key: 'release', name: '⑩ 缓慢下落·卸钩复位' },
  ],
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { state.alarm = null; }

function applyProgressTo(n) {
  state.stepIdx = n;
  applyProgress(n);
}

/* 吊重摆动动画（animate 主循环驱动）+ 超载态抖动 */
function stepCraneAnimation(dt) {
  if (STILL) return;
  if (swingGroup) {
    const amp = pose.overloaded ? 0.02 : 0.06;
    swingGroup.rotation.x = Math.sin(Date.now() / 420) * amp;
    swingGroup.rotation.z = Math.cos(Date.now() / 500) * amp * 0.6;
  }
  if (pose.overloaded && overloadLamp) {
    overloadLamp.material.emissiveIntensity = 1.2 + Math.sin(Date.now() / 160) * 0.6;
  }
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
  front: { pos: [40, 50, 65], tgt: [10, 33, 0] },
  side: { pos: [58, 30, 16], tgt: [20, 24, 0] },
  left: { pos: [-30, 28, 30], tgt: [-12, 20, 0] },
  right: { pos: [46, 26, 24], tgt: [26, 22, 0] },
  top: { pos: [6, 95, 14], tgt: [4, 0.4, 0.4] },
  near: { pos: [44, 64, 18], tgt: [32, 56, 0] },
  far: { pos: [36, 55, 80], tgt: [10, 34, 0] },
  'cab-near': { pos: [14, 66, 10], tgt: [4.6, 58, 0] },
  'hook-near': { pos: [40, 58, 10], tgt: [32, 50, 0] },
  'limiter-near': { pos: [9, 58, 8], tgt: [2.2, 52, 2.2] },
  'counter-near': { pos: [-24, 68, 16], tgt: [-19, 61, 0] },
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
  const wrap = el('div', 'gj-chips');
  const btns = [];
  for (const [key, label] of items) {
    const b = el('button', 'gj-chip' + (key === current ? ' on' : ''), label);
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
let hudTick = 0;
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


/* ============================== 章节（7 章·塔吊作业情境） ============================== */

CHAPTERS.push({
  title: '塔吊整机组成',
  cam: { pos: [34, 30, 48], tgt: [6, 22, 0] },
  lesson: `<p>塔式起重机六大系统：<b>塔身标准节桁架 + 回转平台（驾驶室）+ 起重臂（三角桁架）+ 平衡臂配重 + 小车吊钩滑轮组 + 力矩限制器</b>。</p>
<ul><li><b>塔身</b>：标准节拼接，垂直度靠基础与附墙</li>
<li><b>起重臂/平衡臂</b>：配重平衡臂力矩——整机失衡就是倒塔</li>
<li><b>力矩限制器</b>：塔吊的安全核心，超载自动切断</li></ul>
<p>本页为教学缩尺模型。点选部件看名称与用途；「模型标签」开关整体标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('拖转视角看整机：塔身居中、臂伸向右、配重在左'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['额定力矩', 'rm', `${RATED_MOMENT} t·m`],
      ['幅度档', 'rc', `${REACHES[P.reachIdx].m} m`],
      ['额定吊重', 'cp', `${REACHES[P.reachIdx].cap} t`],
      ['当前吊重', 'ld', LOADS[P.loadIdx].label],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rc.textContent = `${REACHES[P.reachIdx].m} m`;
    c.cp.textContent = `${REACHES[P.reachIdx].cap} t`;
    c.ld.textContent = LOADS[P.loadIdx].label;
  },
});

CHAPTERS.push({
  title: '班前检查与试运转',
  cam: { pos: [8, 60, 12], tgt: [2, 52, 2.2] },
  lesson: `<p>班前检查三件套（缺一不开机）：</p>
<ul><li><b>安全装置试敏</b>：力矩限制器、起重量限制器、幅度限位、起升高度限位、回转限位——逐项动作确认</li>
<li><b>钢丝绳</b>：断丝/磨损/变形超标的立即换——绳是「命绳」</li>
<li><b>空载试运转</b>：起升/变幅/回转三机构全程空跑一遍，听异响看制动</li></ul>
<p class="hl">安全装置失效的塔吊=没有安全装置——限位失灵必须停机报修，禁止「先干着」。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看力矩限制器特写', () => { flyTo([8, 60, 12], [2, 52, 2.2]); setPicked('limiter'); }));
    c.appendChild(mkBtn('看驾驶室', () => { flyTo([12, 66, 9], [4.6, 58, 0]); setPicked('slewing'); }));
    c.appendChild(mkHint('力矩限制器双灯：绿灯=正常，红灯闪=力矩超限已切断'));
  },
  hud(box) {
    const c = hudCard([
      ['力矩限制器', 'lm', pose.overloaded ? '<span class="ev-bad">红灯（超限）</span>' : '<span class="ev-good">绿灯（正常）</span>'],
      ['限位装置', 'ls', '5 项班前试敏'],
      ['钢丝绳', 'rp', '断丝/磨损目检'],
      ['空载试运转', 'nr', '三机构全程'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '吊装作业排序练习（核心）',
  cam: { pos: [40, 34, 52], tgt: [8, 24, 0] },
  lesson: `<p>吊装作业十步主链：<b>班前检查 → 试运转 → 基础/塔身/回转确认 → 小车试运行 → 挂钩（十不吊）→ 试吊 → 吊运就位 → 卸钩复位</b>。</p>
<ul><li><b>先试吊后吊运</b>：离地 20~30cm 停一停，吊索受力、重心、制动全部确认</li>
<li><b>十不吊红线</b>：超载/指挥不明/捆扎不牢/吊物站人/斜拉斜吊——一条不满足就不吊</li></ul>
<p><span class="hl">排序练习</span>：十步已打乱，按作业先后逐一点选；点错当场拦下并说明理由。每做对一步，整机就绪一级。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按作业先后点选吊装步骤，错序会被拦截。');
    cap.id = 'gjSortCap';
    const steps = el('div', 'gj-steps');
    steps.id = 'gjSortSteps';
    const shuffled = [...state.steps].map((x) => x.key);
    let seed = 20261125;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = t;
    }
    if (shuffled[0] === 'check') { const t2 = shuffled[0]; shuffled[0] = shuffled[1]; shuffled[1] = t2; }
    for (const key of shuffled) {
      const st = state.steps.find((x) => x.key === key);
      const b = el('button', 'gj-step', st.name);
      b.type = 'button';
      b.dataset.key = key;
      b.addEventListener('click', () => sortPick(key, b));
      steps.appendChild(b);
    }
    c.append(cap, steps);
    c.appendChild(mkHint('可以先点「⑩ 卸钩复位」体验一下拦截——再按作业先后走一遍'));
  },
  enter() {
    applyProgressTo(state.stepIdx);
    refreshSortUI();
  },
  hud(box) {
    const c = hudCard([
      ['作业进度', 'pg', '0/10'],
      ['幅度', 'rc', `${REACHES[P.reachIdx].m} m`],
      ['吊重', 'ld', `${LOADS[P.loadIdx].t} t`],
      ['流程状态', 'st', '进行中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = state.stepIdx + '/' + STEP_ORDER.length;
    c.rc.textContent = `${REACHES[P.reachIdx].m} m`;
    c.ld.textContent = `${LOADS[P.loadIdx].t} t`;
    c.st.innerHTML = state.stepIdx >= STEP_ORDER.length ? '<span class="ev-good">全流程正确</span>' : '进行中';
  },
});

CHAPTERS.push({
  title: '幅度-起重量曲线联动（核心）',
  cam: { pos: [58, 72, 26], tgt: [30, 58, 0] },
  lesson: `<p>塔吊按<b>恒力矩</b>设计：M = Q × R ≤ 额定力矩——幅度越大、允许吊重越小：</p>
<ul><li><b>幅度 10m</b>：额定 6t</li>
<li><b>幅度 20m</b>：额定 3t</li>
<li><b>幅度 30m</b>：额定 2t</li></ul>
<p>切幅度档看小车沿臂行走+额定读数变化；再切吊重档试力矩判定。</p>
<p class="hl">变幅之前先看力矩曲线——「臂端吊重物」是塔吊倾覆的第一诱因。</p>`,
  mount(c) {
    const chips = mkChips([['0', '10m'], ['1', '20m'], ['2', '30m']], String(P.reachIdx), (k) => setReach(parseInt(k, 10)));
    c.append(chips);
    const chips2 = mkChips([['0', '1.0t'], ['1', '2.5t'], ['2', '4.0t']], String(P.loadIdx), (k) => setLoad(parseInt(k, 10)));
    c.append(chips2);
    c.appendChild(mkBtn('看小车吊钩特写', () => { flyTo([42, 68, 16], [32, 56, 0]); setPicked('trolley'); }));
    c.appendChild(mkHint('力矩=吊重×幅度：两档组合超 60 t·m 立即告警'));
  },
  hud(box) {
    const c = hudCard([
      ['幅度', 'rc', `${momentReadings().reach} m`],
      ['吊重', 'ld', `${momentReadings().load} t`],
      ['额定吊重', 'cp', `${momentReadings().cap} t`],
      ['力矩判定', 'mt', momentReadings().ok ? '<span class="ev-good">合格</span>' : '<span class="ev-bad">超限</span>'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const r = momentReadings();
    c.rc.textContent = `${r.reach} m`;
    c.ld.textContent = `${r.load} t`;
    c.cp.textContent = `${r.cap} t`;
    c.mt.innerHTML = r.ok ? `<span class="ev-good">${r.moment.toFixed(1)} t·m 合格</span>` : `<span class="ev-bad">${r.moment.toFixed(1)} t·m 超限</span>`;
  },
});

CHAPTERS.push({
  title: '超载与力矩限制器分支',
  cam: { pos: [52, 66, 20], tgt: [30, 52, 0] },
  lesson: `<p><b>超载起吊的后果链</b>：力矩超限 → 塔身弯矩骤增 → 结构失稳/倒塔——力矩限制器是最后一道防线：</p>
<ul><li><b>90% 额定</b>：预警（提示灯+蜂鸣）</li>
<li><b>100% 额定</b>：切断起升上升与变幅向外（下降和向内仍允许——把吊物往安全处收）</li>
<li><b>报警后</b>：查明原因（吊重超载/幅度过大/限制器失灵）才能复位，禁止「复位了继续吊」</li></ul>
<p class="hl">分支练习（双向）：注入 4t@30m 超载看红灯切断告警；卸载复位后绿灯恢复。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '分支演示：4t×30m=120 t·m 超额定 → 力矩限制器报警切断；卸载复位解除。');
    cap.id = 'gjBulgeCap';
    c.append(cap);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('⚠ 注入：4t@30m 超载起吊', () => overloadDemo(), true),
      mkBtn('↺ 卸载复位（1t）', () => overloadReset()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('红灯闪烁=切断中：起升与向外变幅被锁——只允许下落和向内收'));
  },
  hud(box) {
    const c = hudCard([
      ['吊重×幅度', 'lm', `${momentReadings().load}×${momentReadings().reach}m`],
      ['当前力矩', 'mt', `${momentReadings().moment.toFixed(0)} t·m`],
      ['力矩限制器', 'lm2', pose.overloaded ? '<span class="ev-bad">红灯切断</span>' : '<span class="ev-good">绿灯正常</span>'],
      ['告警', 'al', state.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const r = momentReadings();
    c.lm.textContent = `${r.load}×${r.reach}m`;
    c.mt.innerHTML = r.ok ? `<span class="ev-good">${r.moment.toFixed(0)} t·m</span>` : `<span class="ev-bad">${r.moment.toFixed(0)} t·m 超限</span>`;
    c.lm2.innerHTML = pose.overloaded ? '<span class="ev-bad">红灯切断</span>' : '<span class="ev-good">绿灯正常</span>';
    c.al.innerHTML = state.alarm ? '<span class="ev-bad">有告警</span>' : '无';
  },
});

CHAPTERS.push({
  title: '十不吊红线',
  cam: { pos: [30, 42, 44], tgt: [8, 22, 0] },
  lesson: `<p>吊装「<b>十不吊</b>」安全红线（现场口诀化）：一条不满足，司机有权拒绝吊运。</p>
<div class="gj-safe">
<div><b>超载</b>或重量不明不吊</div>
<div><b>指挥信号不明</b>不吊</div>
<div><b>捆扎不牢</b>不吊</div>
<div><b>吊物上站人</b>不吊</div>
<div><b>安全装置失灵</b>不吊</div>
<div><b>光线昏暗视线不清</b>不吊</div>
<div><b>斜拉斜吊</b>不吊</div>
<div><b>棱角物无衬垫</b>不吊</div>
<div><b>埋在地下物件</b>不吊</div>
<div><b>六级以上大风</b>不吊</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('十不吊是司机「拒吊权」的依据——指挥也不能强令违章吊运'));
    c.appendChild(mkBtn('看吊钩组特写', () => { flyTo([38, 62, 12], [32, 54, 0]); setPicked('hookGroup'); }));
  },
  hud(box) {
    const c = hudCard([
      ['红线数量', 'rt', '10 条'],
      ['司机拒吊权', 'rf', '有（法规保障）'],
      ['常见违反', 'cv', '捆扎不牢/斜拉'],
      ['大风界限', 'wd', '六级以上停吊'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [34, 30, 48], tgt: [6, 22, 0] },
  lesson: `<p>塔吊作业安全十条（按起重机械作业常见风险整理，对应职业标准通用安全要求）：</p>
<div class="gj-safe">
<div>司机/指挥/司索<b>持证上岗</b>，人证相符</div>
<div>班前<b>安全装置试敏</b>，失灵即停机</div>
<div>基础与垂直度<b>定期观测</b>，附墙按说明</div>
<div><b>十不吊</b>红线一条不破</div>
<div>试吊<b>离地 20~30cm</b> 确认再吊</div>
<div>吊运路线<b>避开人员</b>，禁止越过头顶</div>
<div>信号不明<b>立即停止</b>，恢复后再动</div>
<div>风速<b>六级停吊</b>，四级限速回转</div>
<div>报警<b>查明原因</b>才复位，禁反复强吊</div>
<div>作业结束<b>吊钩收起</b>、臂杆顺风向自由旋转</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先读完左侧安全十条，再进入检测作答——每题当场亮对错'));
    c.appendChild(mkWideBtn('📝 进入随堂检测（本页共 6 题）', () => quizOpen(), true));
    if (quiz.best) c.appendChild(mkWideBtn('回看最近成绩', () => { toast(`历史最佳 ${quiz.best}/${QUESTIONS.length} 题`, 'ok'); }));
  },
  hud(box) {
    const c = hudCard([
      ['题目总数', 'total', `${QUESTIONS.length} 题`],
      ['历史最佳', 'best', quiz.best ? `${quiz.best} / ${QUESTIONS.length}` : '—'],
      ['合格线', 'pass', '80 分（须对 5 题）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

/* 排序练习动作 */
function sortPick(key, btn) {
  const expected = STEP_ORDER[state.stepIdx];
  if (key === expected) {
    state.stepIdx += 1;
    applyProgressTo(state.stepIdx);
    const st = state.steps.find((x) => x.key === key);
    toast('✓ ' + st.name + ' 完成（' + state.stepIdx + '/' + STEP_ORDER.length + '）', 'ok', 2200);
    if (state.stepIdx >= STEP_ORDER.length) {
      toast('吊装全流程正确！整机就绪、按十不吊红线执行吊运', 'ok', 4200);
    }
    if (btn) btn.classList.add('done');
  } else {
    const w = state.steps.find((x) => x.key === key);
    const expStep = state.steps.find((x) => x.key === expected);
    toast('✗ 顺序错误：' + w.name + ' 不能放在第 ' + (state.stepIdx + 1) + ' 步——「' + expStep.name + '」还没做', 'warn', 4200);
    if (btn) {
      btn.classList.add('shake');
      setTimeout(() => btn.classList.remove('shake'), 500);
    }
  }
  refreshSortUI();
}
function refreshSortUI() {
  const boxEl = $('gjSortSteps');
  if (!boxEl) return;
  boxEl.querySelectorAll('.gj-step').forEach((b) => {
    const key = b.dataset.key;
    const idx = STEP_ORDER.indexOf(key);
    b.classList.toggle('done', idx < state.stepIdx);
  });
  const cap = $('gjSortCap');
  if (cap) cap.textContent = '作业进度 ' + state.stepIdx + '/' + STEP_ORDER.length + '——试吊确认后才允许吊运。';
}

/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '塔吊「力矩限制器」的作用是？', opts: ['实测吊重力矩达额定 90% 预警、100% 自动切断起升与变幅', '只显示重量数字', '控制回转速度', '给驾驶室照明'], correct: 0, why: '力矩=吊重×幅度：力矩限制器是塔吊安全核心，超载时自动切断危险动作——每次报警必须查明原因再复位（本页第 4 章联动）。' },
  { q: '幅度 30m 处额定吊重 2t，现在要吊 4t，正确做法是？', opts: ['拒绝吊运：把小车收回小幅度或减小吊重再吊', '强行起吊慢速操作', '拆掉力矩限制器', '加配重就能吊'], correct: 0, why: '力矩=4t×30m=120 t·m 远超额定 60 t·m——任何「绕过安全装置」的操作都是倒塔事故的直接原因（本页第 5 章分支）。' },
  { q: '塔吊作业「十不吊」红线不包括哪一条？', opts: ['吊物重量刚好等于额定吊重', '指挥信号不明', '吊物上站人', '捆扎不牢'], correct: 0, why: '十不吊红线：超载/指挥不明/捆扎不牢/吊物站人/斜拉斜吊等——满负荷临界吊运必须有专项方案，不属于日常作业（本页第 6 章）。' },
  { q: '起吊离地时的正确操作是？', opts: ['缓慢试吊离地 20~30cm，确认吊索受力与制动后再继续', '直接快速拉到最高', '边回转边起升', '先回转再挂钩'], correct: 0, why: '试吊是最后一道动载检查：离地瞬间吊索受力、重心偏移、制动状态全部暴露——有问题立刻放下重来（本页第 3 章）。' },
  { q: '幅度增大时额定起重量如何变化？', opts: ['减小：力矩恒定 M=Q×R，幅度 R 越大允许吊重 Q 越小', '增大', '不变', '按司机经验定'], correct: 0, why: '塔吊按恒力矩设计：幅度 10m 额定 6t、30m 只有 2t——变幅前必看力矩曲线（本页第 4 章联动演示）。' },
  { q: '塔吊司机班前检查的重点是？', opts: ['力矩限制器/起重量限制器/限位器灵敏有效，钢丝绳无断丝', '只看油量', '只试喇叭', '看天气就行'], correct: 0, why: '安全装置失效的塔吊等于没有安全装置：班前逐项试敏确认——限位失灵必须停机报修（本页第 2 章）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '力矩限制器、幅度曲线、试吊、十不吊的要点都掌握了。' : '回看第 2/4/5 章，重点复习班前检查与超载红线。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* 质量检查评价卡 */
function showEval(kind, rows, note) {
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `<div class="ev-title">质量检查 · ${kind}</div>` +
    rows.map(([k, v, bad]) => `<div class="ev-row"><span>${k}</span><b class="${bad ? 'ev-bad' : 'ev-good'}">${v}</b></div>`).join('') +
    `<div class="ev-note">${note}</div>`;
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.reachIdx = 1;
  P.loadIdx = 1;
  state.overloadOn = false;
  state.stepIdx = 0;
  applyPose(true);
  applyProgressTo(0);
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：幅度 20m/吊重 2.5t/工序全部复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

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
    const key = 'edulab-gjtc-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'cab-near', 'hook-near', 'limiter-near', 'counter-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    applyProgressTo(0);
    if (i >= 1) { applyProgressTo(8); }                   // 班前检查章起整机在位
    if (i === 1) { applyProgressTo(5); }                  // 检查章：班前状态
    if (i === 3) { setReach(2); }                         // 曲线章：30m 幅度
    if (i === 4) { applyProgressTo(STEP_ORDER.length); overloadDemo(); } // 超载章：红灯切断态
    if (i === 6) { applyProgressTo(STEP_ORDER.length); }  // 验收章：满流程
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    applyProgressTo(8);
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
let hudTimer = 0;
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();

  stepLabels();
  stepCraneAnimation(dt);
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

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjTowerCrane = {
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
  applyProgressTo,
  overloadDemo,
  overloadReset,
  sortPick,
  setReach,
  setLoad,
  setParams: (o) => { Object.assign(P, o); applyPose(true); applyProgressTo(state.stepIdx); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      stepIdx: state.stepIdx,
      stepsTotal: STEP_ORDER.length,
      reachIdx: P.reachIdx,
      reachM: REACHES[P.reachIdx].m,
      capT: REACHES[P.reachIdx].cap,
      loadIdx: P.loadIdx,
      loadT: LOADS[P.loadIdx].t,
      moment: momentReadings().moment,
      momentOk: momentReadings().ok,
      overloaded: pose.overloaded,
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
  onResize(); // 启动时按舞台实际尺寸对齐画布与相机宽高比（防默认 300×150 拉伸失真）
  floorBuild();
  craneRebuild();
  bindParts(machine);
  scene.add(machine);
  applyProgressTo(0);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjTowerCrane.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-tower-crane] boot failed:', err);
}
window.addEventListener('resize', onResize);
