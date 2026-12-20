/* EduLab · 工匠学院 lab-gj-e-bike-assembly.js — 自行车与电动自行车装配三维互动实训（自行车与电动自行车装配工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（复用 GJ-61 reducer-assembly 装配骨架，场景为整车装配工位重建）。
   培训依据：《自行车与电动自行车装配工国家职业技能标准》（2025 年版·试行）职业编码 6-23-04-02（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「装配车架的上、下碗」「调整轮组」「卧式轮辋辐条锁紧」
     「装配电池组」「安装控制器」层级，不编造条目号；术语（车架/前叉/轮组/辐条/传动/电池组/控制器/刹车间隙）与标准用词一致。
   教学核心：整车装配工位（车架+前叉+前轮+后轮+传动链轮+电池组+控制器+车把+坐垫）+ 装配顺序 8 步排序
    （错序拦截双向）+ 辐条张力/刹车间隙参数联动 + 电池未锁止分支（上电告警，双向冒烟断言）。
   教学参数：辐条张力 800~1400 N（目标 1100±150）；刹车间隙 1~4 mm（合格 ≤2 mm）；电池组 48 V 锁止把手双位。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 电动车装配教学基准（教学口径）
const SPEC = {
  spokeMin: 800, spokeMax: 1400, spokeNom: 1100,  // 辐条张力 N
  gapOk: 2,                                        // 刹车间隙合格线 mm
  battV: 48,                                       // 电池组电压 V
};

// 装配顺序排序练习（正确顺序即数组顺序；错序 → 装配告警）
const SORT_STEPS = [
  { key: 'frame',  name: '① 车架上线', reason: '车架是装配基准——未上线其他部件无处安装' },
  { key: 'fork',   name: '② 前叉与车把', reason: '前叉未装无法装前轮，上下碗未压紧转向会旷量' },
  { key: 'wheelF', name: '③ 前轮安装', reason: '前叉未就位装前轮无法对中锁紧' },
  { key: 'wheelR', name: '④ 后轮与传动', reason: '后轮飞轮未与链轮对中就装链条会跳齿卡链' },
  { key: 'brake',  name: '⑤ 刹车与间隙调整', reason: '轮组未装好调刹车间隙无基准——间隙 ≤2 mm 合格' },
  { key: 'spoke',  name: '⑥ 辐条张力调校', reason: '张力不均轮辋失圆（目标 1100±150 N）——调校在轮组安装后进行' },
  { key: 'battery', name: '⑦ 电池组装入锁止', reason: '电池未锁止就上电，触点接触不良会拉弧（本页分支演示）' },
  { key: 'ctrl',   name: '⑧ 控制器接线与自检', reason: '控制器最后接线自检——先上电后接线会烧控制器' },
];

const P = { spoke: 1100, gap: 1.5, battLock: false }; // 辐条张力 N / 刹车间隙 mm / 电池锁止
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 整车装配工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x131920, 48, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(14, 11, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.4;
  controls.maxDistance = 90;
  controls.target.set(0, 6.5, 0);

  const hemi = new THREE.HemisphereLight(0xe0eaf2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -28; keyLight.shadow.camera.right = 28;
  keyLight.shadow.camera.top = 26; keyLight.shadow.camera.bottom = -26;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 90;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 60, 50, 2);
  topl.position.set(0, 18, 8);
  scene.add(topl);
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
  const win2 = win.clone();
  win2.position.set(-22, 9, -14); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  cast: () => new THREE.MeshPhysicalMaterial({ color: 0x6f8a7c, roughness: 0.6, metalness: 0.15, clearcoat: 0.3, clearcoatRoughness: 0.35, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), // 箱体铸件（剖视 ghost，减淡便于读内部）
  castHi: () => new THREE.MeshPhysicalMaterial({ color: 0x7c9a8c, roughness: 0.5, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.28, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  steel: () => stdMat(0xb9bfc6, 0.3, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  pinion: () => stdMat(0xc7a24e, 0.34, 0.7),   // 主动齿轮（合金钢发黄）
  gearBig: () => stdMat(0x3e5a72, 0.5, 0.55),  // 从动齿轮（暗蓝降饱和）
  bearing: () => stdMat(0x9aa2ab, 0.28, 0.88),
  rubberSeal: () => stdMat(0x2c3238, 0.85, 0.05),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),   // 油标/放油塞黄铜件
  bench: () => stdMat(0x51575e, 0.72, 0.25),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  wood: () => stdMat(0x8a6a44, 0.7, 0.05),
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'frame', name: '车架（上下碗）', anchor: [-2, 8, 0], desc: '装配基准件：上/下碗压入前管（标准「能装配车架的上、下碗」），车架编码刻印在五通下方。' },
  { key: 'fork', name: '前叉与车把', anchor: [-8.5, 12, 0], desc: '前叉入上下碗后锁紧碗组：转向旷量与把立交紧都在此工位确认。' },
  { key: 'wheelF', name: '前轮组', anchor: [-9, 4.2, 0], desc: '前轮组装入前叉端（标准「能调整轮组」）：轮辋圆跳动与轴间隙检查。' },
  { key: 'wheelR', name: '后轮组与飞轮', anchor: [7.5, 4.2, 0], desc: '后轮+飞轮：与链轮对中后装链条——错位会跳齿卡链。' },
  { key: 'drive', name: '传动（链轮+曲柄+链条）', anchor: [1.5, 5, 1.2], desc: '机械传动链：曲柄/链轮/链条传动效率检查（标准「机械传动基础知识」）。' },
  { key: 'brake', name: '刹车（碟刹卡钳）', anchor: [7.5, 4.2, 2.6], desc: '碟刹卡钳与刹车片：刹车间隙 ≤2 mm 合格（本页参数联动演示）。' },
  { key: 'spoke', name: '辐条（轮辋张力）', anchor: [-9, 4.2, -1.4], desc: '卧式轮辋辐条锁紧（标准用词）：张力 1100±150 N 均匀调校，失圆即骑行摆动。' },
  { key: 'battery', name: '电池组（48 V）', anchor: [-1.5, 8.2, -1.6], desc: '电池组装入电池盒并锁止（标准「能装配电池组」）：未锁止上电触点拉弧（本页分支演示）。' },
  { key: 'ctrl', name: '控制器与线束', anchor: [4.5, 7.5, -1.8], desc: '控制器安装与接线（标准「能安装控制器」）：最后接线自检，防止先上电后接线烧控制器。' },
  { key: 'saddle', name: '坐垫与座杆', anchor: [2.5, 12.5, 0], desc: '坐垫高度按人体调整后锁紧座杆夹——安全检查项。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 整车装配工位建模 ============================== */

const machine = new THREE.Group();
let battGroup = null, battLed = null, brakeLever = null, spokeTensionArc = null;
const EXPLODE = [];
let explodeK = 0, explodeTarget = 0;
const SPLIT_Y = 10;

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}
function registerExplode() {}
function applyExplode() { explodeK = explodeTarget; }

/* 工位材质（独立表） */
const CME = {
  frameBody: () => new THREE.MeshPhysicalMaterial({ color: 0x3d6a94, roughness: 0.35, metalness: 0.3, clearcoat: 0.5 }),
  rubber: () => stdMat(0x23282d, 0.9, 0.02),
  rim: () => stdMat(0xb8bec4, 0.3, 0.7),
  spokeM: () => stdMat(0x9aa4ac, 0.4, 0.7),
  drive: () => stdMat(0x8a94a0, 0.4, 0.6),
  batt: () => new THREE.MeshPhysicalMaterial({ color: 0x2e3a44, roughness: 0.4, metalness: 0.3, clearcoat: 0.4 }),
  ledG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.4, roughness: 0.4 }),
  ledR: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.4, roughness: 0.4 }),
  steel: () => stdMat(0x9aa4ac, 0.35, 0.8),
  steelDark: () => stdMat(0x39434d, 0.55, 0.4),
  seat: () => stdMat(0x2e343b, 0.7, 0.1),
};

/* 地面与工位台 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(42, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(mesh(box(30, 0.3, 12), stdMat(0x2f3844, 0.9, 0.03), { p: [0, 0.15, 0], recv: true })); // 工位地台
  machine.add(g);
}

/* 车架（主管+下管+座管+后叉） */
function frameBuild() {
  const g = partGroup(machine, 'frame');
  const tube = (p1, p2, r) => {
    const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2);
    const d = b.clone().sub(a);
    const t = mesh(new THREE.CylinderGeometry(r, r, d.length(), 14), CME.frameBody(), { p: a.clone().add(b).multiplyScalar(0.5) });
    t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return t;
  };
  g.add(tube([-8.5, 13, 0], [-2, 8.5, 0], 0.5));    // 上管
  g.add(tube([-8.5, 12.2, 0], [-1.2, 5.2, 0], 0.55)); // 下管
  g.add(tube([-2, 8.5, 0], [2, 5.4, 0], 0.5));        // 下管至五通
  g.add(tube([2, 5.4, 0], [1.8, 12.8, 0], 0.42));     // 座管
  g.add(tube([2, 5.4, 0], [7.6, 4.4, 0], 0.4));       // 后下叉
  g.add(tube([1.8, 12.8, 0], [7.5, 5.2, 0], 0.38));   // 后上叉
  g.add(mesh(cyl(1.1, 1.1, 1.2, 18), CME.steel(), { p: [-2, 8.6, 0] })); // 上碗
  g.add(mesh(cyl(1.2, 1.2, 0.9, 18), CME.steel(), { p: [-8.6, 12.6, 0] })); // 下碗（头管）
}

/* 前叉与车把 */
function forkBuild() {
  const g = partGroup(machine, 'fork');
  const t = (p1, p2, r) => {
    const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2);
    const d = b.clone().sub(a);
    const m = mesh(new THREE.CylinderGeometry(r, r, d.length(), 12), CME.steel(), { p: a.clone().add(b).multiplyScalar(0.5) });
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  };
  g.add(t([-8.7, 11.8, 0], [-9.3, 4.2, 0], 0.4));   // 前叉腿
  g.add(t([-8.3, 11.8, 0], [-8.7, 4.2, 0], 0.4));
  g.add(t([-9, 12.4, 0], [-9, 14.6, 0], 0.35));      // 把立
  g.add(mesh(box(3.2, 0.4, 0.4), CME.steelDark(), { p: [-9, 14.8, 0] })); // 车把横杆
  for (const x of [-10.3, -7.7]) g.add(mesh(cyl(0.3, 0.3, 0.7, 10), CME.rubber(), { p: [x, 14.8, 0], r: [0, 0, Math.PI / 2] })); // 把套
}

/* 前轮组（轮辋+胎+辐条+轮毂） */
function wheelBuild(x, key) {
  const g = partGroup(machine, key);
  const wheel = new THREE.Group();
  wheel.add(mesh(new THREE.TorusGeometry(3.9, 0.55, 12, 30), CME.rubber(), { r: [0, Math.PI / 2, 0] }));
  wheel.add(mesh(new THREE.TorusGeometry(3.1, 0.28, 10, 30), CME.rim(), { r: [0, Math.PI / 2, 0] }));
  const spokes = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    spokes.push([box(0.09, 2.9, 0.09), Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0, 0, 0, a]);
  }
  wheel.add(bakedMesh(spokes, CME.spokeM()));
  wheel.add(mesh(cyl(0.5, 0.5, 0.9, 14), CME.steel(), { r: [0, 0, Math.PI / 2] }));
  wheel.rotation.z = 0;
  wheel.position.set(x, 4.2, 0);
  wheel.name = 'wheel-spin';
  g.add(wheel);
}
function wheelFBuild() { wheelBuild(-9, 'wheelF'); }
function wheelRBuild() { wheelBuild(7.5, 'wheelR'); }

/* 传动（链轮+曲柄+链条示意） */
function driveBuild() {
  const g = partGroup(machine, 'drive');
  g.add(mesh(cyl(1.15, 1.15, 0.22, 22), CME.drive(), { p: [1.5, 5, 1.2], r: [0, 0, Math.PI / 2] }));
  for (const s of [1, -1]) g.add(mesh(box(0.35, 3.2, 0.35), CME.steel(), { p: [1.5, 5, s * 0.42], r: [0.35, 0, 0] })); // 曲柄
  g.add(mesh(cyl(0.55, 0.55, 0.18, 16), CME.drive(), { p: [7.5, 4.2, 1.15], r: [0, 0, Math.PI / 2] })); // 飞轮
  g.add(mesh(box(5.6, 0.16, 0.5), CME.steelDark(), { p: [4.5, 4.6, 1.18] })); // 链条上下段示意
}

/* 碟刹卡钳+间隙演示块 */
function brakeBuild() {
  const g = partGroup(machine, 'brake');
  g.add(mesh(box(1.5, 1.9, 0.7), CME.steelDark(), { p: [0, 0, 0], cast: true }));
  brakeLever = mesh(box(0.35, 1.1, 0.5), CME.ledR(), { p: [0, 0, 0.55] });
  brakeLever.material.userData.keepEmissive = true;
  g.add(brakeLever);
  g.position.set(7.5, 4.2, 2.6);
}

/* 辐条张力示意弧（前轮内侧张力弧+读数锚） */
function spokeTensionBuild() {
  const g = partGroup(machine, 'spoke');
  spokeTensionArc = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.14, 8, 36, Math.PI), CME.ledG());
  spokeTensionArc.position.set(-9, 4.2, -0.9);
  spokeTensionArc.rotation.z = 0;
  g.add(spokeTensionArc);
}

/* 电池组（电池盒内滑入式，可锁止） */
function batteryBuild() {
  const g = partGroup(machine, 'battery');
  g.add(mesh(box(2.2, 2.6, 1.0), CME.steelDark(), { p: [0, 0.1, 0] })); // 电池盒（下管上）
  battGroup = new THREE.Group();
  battGroup.add(mesh(box(1.9, 2.2, 0.8), CME.batt(), { p: [0, 0, 0], cast: true }));
  battLed = mesh(box(0.3, 0.3, 0.1), CME.ledR(), { p: [0.6, 0.7, 0.42] });
  battLed.material.userData.keepEmissive = true;
  battGroup.add(battLed);
  battGroup.position.set(-1.5, 8.4, -1.55);
  g.add(battGroup);
}

/* 控制器（五通上方盒+线束） */
function ctrlBuild() {
  const g = partGroup(machine, 'ctrl');
  g.add(mesh(box(1.8, 1.1, 1.2), CME.steelDark(), { p: [0, 0, 0], cast: true }));
  g.add(mesh(box(0.9, 0.4, 0.1), CME.ledG(), { p: [0, 0.15, 0.62] }));
  g.add(mesh(cyl(0.1, 0.1, 2.4, 8), CME.steelDark(), { p: [-0.9, -0.8, 0], r: [0.4, 0, 0.6] }));
  g.position.set(4.5, 7.5, -1.8);
}

/* 坐垫与座杆 */
function saddleBuild() {
  const g = partGroup(machine, 'saddle');
  g.add(mesh(cyl(0.32, 0.32, 4.4, 12), CME.steel(), { p: [1.8, 11.2, 0] }));
  g.add(mesh(box(2.6, 0.5, 1.1), CME.seat(), { p: [1.8, 13.4, 0], cast: true }));
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与装配动态 ============================== */

const state = {
  alarm: null,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按装配顺序依次点选步骤（车架上线 → 前叉车把 → 前轮 → 后轮传动 → 刹车 → 辐条调校 → 电池锁止 → 控制器自检）' },
  running: false, runW: 0, cleaned: false, press: null,
  wheelSpin: 0,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 电池锁止分支（工单双向落点） */
function setBattLock(b) {
  P.battLock = !!b;
  battLed.material = b ? CME.ledG() : CME.ledR();
  if (!b) setAlarm('电池未锁止告警：触点接触不良上电会拉弧——先推到底并转动锁止把手');
  else { clearAlarm(); toast('✓ 电池已锁止：触点到位，可以上电自检', 'ok', 3000); }
  hudRefresh();
}

function powerOn() {
  if (!P.battLock) {
    setAlarm('上电被拦截：电池未锁止——触点拉弧风险，先锁止电池组');
    return false;
  }
  toast('✓ 控制器自检通过：仪表亮起、电机通电', 'ok', 3200);
  return true;
}

/* 辐条张力/刹车间隙联动 */
function applyParams() {
  // 张力弧颜色：目标 1100±150 内绿、外红
  const ok = P.spoke >= SPEC.spokeNom - 150 && P.spoke <= SPEC.spokeNom + 150;
  spokeTensionArc.material = ok ? CME.ledG() : CME.ledR();
  // 刹车间隙：≤2 绿、超红
  brakeLever.material = P.gap <= SPEC.gapOk ? CME.ledG() : CME.ledR();
  hudRefresh();
}

function sortPick(key) {
  const s = state.sort;
  if (s.done) return;
  const next = SORT_STEPS[s.progress];
  if (next && key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${next.name} 完成（${s.progress}/${SORT_STEPS.length}）`;
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      clearAlarm();
      s.msg = '✓ 装配顺序全部完成——整车检查后可交付路试。';
    }
  } else {
    const wrong = SORT_STEPS.find((x) => x.key === key);
    s.lastWrong = key;
    s.msg = `✗ 顺序错误：${wrong ? wrong.name.replace(/^[①-⑧] /, '') : key} —— ${wrong ? wrong.reason : '此刻不能执行'}`;
    setAlarm(`装配告警：${s.msg.slice(7, 66)}`);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort.progress = 0;
  state.sort.done = false;
  state.sort.lastWrong = null;
  state.sort.msg = '按装配顺序依次点选步骤（车架上线 → 前叉车把 → 前轮 → 后轮传动 → 刹车 → 辐条调校 → 电池锁止 → 控制器自检）';
  refreshSortUI();
}
function refreshSortUI() {
  const cnt = $('gjSortCnt');
  if (cnt) cnt.textContent = `${state.sort.progress}/${SORT_STEPS.length}`;
  const box = $('gjSort');
  if (box) {
    const msg = box.querySelector('.sort-msg');
    if (msg) { msg.textContent = state.sort.msg.slice(0, 130); msg.classList.toggle('bad', !!state.sort.lastWrong); }
    [...box.querySelectorAll('.sort-step')].forEach((b) => {
      const idx = SORT_STEPS.findIndex((x) => x.key === b.dataset.key);
      b.classList.toggle('ok', idx < state.sort.progress);
      b.classList.toggle('next', !!(SORT_STEPS[state.sort.progress] && SORT_STEPS[state.sort.progress].key === b.dataset.key));
      b.disabled = idx < state.sort.progress;
    });
  }
}

/* 排序 UI */
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `整车装配顺序排序练习 <b id="gjSortCnt">${state.sort.progress}/${SORT_STEPS.length}</b>`));
  let seed = 20261127;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = SORT_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  const steps = el('div', 'sort-steps');
  for (const key of arr) {
    const st = SORT_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', st.name);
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
  wrap.appendChild(el('div', 'sort-msg' + (state.sort.lastWrong ? ' bad' : ''), state.sort.msg.slice(0, 130)));
  return wrap;
}

function checkBrake() {
  const bad = P.gap > SPEC.gapOk;
  showEval('刹车间隙复核', [
    ['刹车间隙', `${P.gap.toFixed(1)} mm`, bad],
    ['合格线', `≤ ${SPEC.gapOk} mm`, bad],
    ['辐条张力', `${P.spoke} N`, Math.abs(P.spoke - SPEC.spokeNom) > 150],
    ['张力目标', `${SPEC.spokeNom}±150 N`, Math.abs(P.spoke - SPEC.spokeNom) > 150],
  ], bad ? '刹车间隙超差——调整卡钳位置后复测，骑行安全第一。' : '刹车与轮组参数合格——整车可交付路试。');
}

function stepSim(dt) {
  // 车轮慢转（电池锁止后示意）
  const wTarget = P.battLock ? 1.6 : 0;
  state.wheelSpin += (wTarget - state.wheelSpin) * Math.min(1, dt * 1.5);
  const spinners = scene ? scene.getObjectByProperty('name', 'wheel-spin') : null;
  // 两个 wheel-spin 都转：遍历 rig 子树成本可控（每帧 30 个对象）
  if (state.wheelSpin > 0.01) {
    machine.traverse((o) => { if (o.name === 'wheel-spin') o.rotation.y += state.wheelSpin * dt * 3; });
  }
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepSim(dtv);
}

/* 兼容空转 */
function pressBearing() {}
function toggleRun() { state.running = !state.running; }
function markClean() { state.cleaned = true; }
function stepPress() {}
function stepExplode() {}
function toggleExplode() {}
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
  front: { pos: [-2, 12, 28], tgt: [-1, 8, 0] },
  side: { pos: [0, 11, 30], tgt: [-1, 8, 0] },
  left: { pos: [-24, 12, 16], tgt: [-2, 8, 0] },
  right: { pos: [22, 12, 16], tgt: [0, 8, 0] },
  top: { pos: [-2, 30, 6], tgt: [-2, 7, 0] },
  near: { pos: [3, 9, 12], tgt: [1, 8, 0] },
  far: { pos: [16, 18, 36], tgt: [-1, 7, 0] },
  'batt-near': { pos: [1, 10, 5], tgt: [-1.5, 8.4, -1.55] },
  'brake-near': { pos: [10, 6.5, 7], tgt: [7.5, 4.2, 2.6] },
  'spoke-near': { pos: [-13, 6.5, 6], tgt: [-9, 4.2, -0.9] },
  'drive-near': { pos: [4, 8, 7], tgt: [1.5, 5, 1.2] },
  'fork-near': { pos: [-13, 14, 7], tgt: [-9, 13, 0] },
  'frame-near': { pos: [-5, 11, 9], tgt: [-2, 8.5, 0] },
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
    const targets = [...rig.children, ...machine.children];
    const hits = raycaster.intersectObjects(targets, true);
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
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0);
      });
    }
  }
  pickedKey = key;
  const card = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20);
      });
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
  { q: '电动自行车装配的基准件是？', opts: ['电池组', '车架（先上线并压好上下碗）', '车把', '坐垫'], correct: 1, why: '车架是装配基准——上下碗压入前管后前叉才有安装基准（标准「能装配车架的上、下碗」）。' },
  { q: '辐条张力不均匀的后果是？', opts: ['更美观', '轮辋失圆骑行摆动，辐条早期疲劳断条', '变重', '省电'], correct: 1, why: '张力须均匀调校到目标范围（教学 1100±150 N）——「卧式轮辋辐条锁紧」是标准技能用词。' },
  { q: '电池组未锁止就上电的风险是？', opts: ['没有风险', '触点接触不良拉弧，甚至烧蚀触点', '速度变快', '省电'], correct: 1, why: '电池须推到底并转动锁止把手后再上电——本页分支演示「未锁止上电被拦截」。' },
  { q: '刹车间隙合格标准（教学口径）是？', opts: ['≤1 mm 都行', '≤2 mm 合格，过大刹车行程变长', '越大越安全', '不用调'], correct: 1, why: '间隙过大使刹车行程变长制动力下降——本页刹车滑块联动演示（≤2 mm 合格）。' },
  { q: '控制器接线的正确时序是？', opts: ['先上电后接线', '最后接线并自检——先上电后接线会烧控制器', '随意', '边通电边插拔'], correct: 1, why: '控制器最后接线自检是装配铁律（本页排序第 8 步），带电插拔会烧毁控制器。' },
  { q: '后轮飞轮与链轮未对中就装链条的后果是？', opts: ['更省力', '跳齿卡链，传动异响磨损', '更安静', '没有影响'], correct: 1, why: '后轮与飞轮须与链轮对中后再装链条——错位跳齿卡链（本页排序第 4 步）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '清洗、压装、预紧、间隙、紧固、试运转六关都过了。' : '回看第 3/4/5/6 章，重点复习装配工艺要点。'}</p></div>`;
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
  P.spoke = 1100;
  P.gap = 1.5;
  P.battLock = false;
  battLed.material = CME.ledR();
  state.running = false;
  state.runW = 0;
  state.cleaned = false;
  state.press = null;
  state.wheelSpin = 0;
  sortReset();
  applyParams();
}
CHAPTERS.push({
  title: '整车装配工位组成',
  lesson: `<p>自行车与电动自行车整车装配链：<b>车架上线</b>（压上下碗）→ <b>前叉车把</b> → <b>前后轮组</b> → <b>传动链条</b> → <b>刹车调整</b> → <b>辐条张力调校</b> → <b>电池组锁止</b> → <b>控制器接线自检</b>。</p><p>标准覆盖「装配车架的上下碗」「调整轮组」「卧式轮辋辐条锁紧」「装配电池组」「安装控制器」——本页沙盘按此链呈现，左侧点选部件查看功能。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件看说明 · 左侧切章 · 滑动浏览'));
    const hud = hudCard([
      ['辐条张力', 'sp'], ['刹车间隙', 'gap'], ['电池锁止', 'lock'], ['装配进度', 'fs'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sp', `${P.spoke} N`);
      hud.set('gap', `${P.gap.toFixed(1)} mm`);
      hud.set('lock', P.battLock ? '已锁止 ✓' : '未锁止 ⚠');
      hud.set('fs', `${state.sort.progress}/${SORT_STEPS.length}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2, 12, 28], tgt: [-1, 8, 0] },
});
CHAPTERS.push({
  title: '车架与前叉（上下碗）',
  lesson: `<p><b>车架</b>是装配基准：上/下碗压入前管（标准「能装配车架的上、下碗和中轴」），车架编码刻印在五通下方（标准「能刻印车架编码」）。<b>前叉</b>入碗后调整轴承预紧再锁紧把立——转向旷量过大或过紧都不合格。</p><p>观察沙盘：车架主管/下管/座管/后叉与上下碗、前叉腿、把立车把的装配关系。</p>`,
  mount(c) {
    const hud = hudCard([
      ['上下碗', 'cup'], ['转向旷量', 'pl'], ['把立交紧', 'stem'], ['编码刻印', 'code'],
    ]);
    c.appendChild(hud.el);
    hud.set('cup', '压入到位');
    hud.set('pl', '预紧合适');
    hud.set('stem', '力矩达标');
    hud.set('code', '五通下方');
  },
  hud(c) { const h = hudCard([['车架', 'f'], ['前叉', 'k']]); c.appendChild(h.el); h.set('f', '基准件'); h.set('k', '入碗锁紧'); return h; },
  cam: { pos: [-13, 14, 7], tgt: [-9, 13, 0] },
});
CHAPTERS.push({
  title: '轮组与辐条张力（参数联动）',
  lesson: `<p><b>轮组</b>装入前叉/后叉端（标准「能调整轮组」）；<b>辐条</b>按「卧式轮辋辐条锁紧」工艺锁紧并均匀调校张力（教学目标 <b>1100±150 N</b>）——张力不均轮辋失圆骑行摆动。</p><p><b>辐条张力滑块</b>联动张力弧颜色（绿=在目标区间/红=超差）；<b>刹车间隙滑块</b>（≤2 mm 合格）联动卡钳状态灯。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '辐条张力', min: SPEC.spokeMin, max: SPEC.spokeMax, step: 25, value: P.spoke, unit: ' N', fmt: (v) => String(v), onInput: (v) => { P.spoke = v; applyParams(); this._sync(); } }));
    c.appendChild(mkSlider({ label: '刹车间隙', min: 1, max: 4, step: 0.5, value: P.gap, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { P.gap = v; applyParams(); this._sync(); } }));
    const hud = hudCard([
      ['张力', 'sp'], ['张力状态', 'sps'], ['间隙', 'gap'], ['间隙状态', 'gps'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sp', `${P.spoke} N`);
      hud.set('sps', Math.abs(P.spoke - SPEC.spokeNom) <= 150 ? '合格 ✓' : '超差 ⚠');
      hud.set('gap', `${P.gap.toFixed(1)} mm`);
      hud.set('gps', P.gap <= SPEC.gapOk ? '合格 ✓' : '超差 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-13, 6.5, 6], tgt: [-9, 4.2, -0.9] },
});
CHAPTERS.push({
  title: '传动与刹车',
  lesson: `<p><b>传动链</b>：曲柄/链轮/链条/飞轮（标准「机械传动基础知识」）——后轮飞轮须与链轮对中后装链条，错位跳齿卡链。<b>碟刹</b>卡钳间隙 ≤2 mm 合格：间隙过大刹车行程变长制动力下降。</p><p>本页演示传动布置与刹车卡钳状态灯（绿=合格/红=超差），参数联动见上一章滑块。</p>`,
  mount(c) {
    const hud = hudCard([
      ['链轮对中', 'al'], ['链条张紧', 'tn'], ['间隙', 'gap'], ['路试', 'rt'],
    ]);
    c.appendChild(hud.el);
    hud.set('al', '对中合格');
    hud.set('tn', '适中');
    hud.set('gap', `${P.gap.toFixed(1)} mm`);
    hud.set('rt', '待整车检查');
  },
  hud(c) { const h = hudCard([['传动', 'd'], ['刹车', 'b']]); c.appendChild(h.el); h.set('d', '对中+张紧'); h.set('b', '碟刹 ≤2mm'); return h; },
  cam: { pos: [4, 8, 7], tgt: [1.5, 5, 1.2] },
});
CHAPTERS.push({
  title: '电池组锁止分支',
  lesson: `<p><b>电池组</b>推入电池盒后必须<b>推到底并转动锁止把手</b>（标准「能装配电池组」）：未锁止就上电，触点接触不良会拉弧烧蚀。</p><p><b>分支演示</b>：切「未锁止」→ 电池红灯+点「上电自检」被拦截告警；切「已锁止」→ 绿灯+自检通过（车轮缓转示意）。</p>`,
  mount(c) {
    c.appendChild(mkChips([['off', '未锁止'], ['on', '已锁止']], P.battLock ? 'on' : 'off', (k) => setBattLock(k === 'on')));
    c.appendChild(mkWideBtn('上电自检', () => powerOn(), true));
    const hud = hudCard([
      ['锁止状态', 'lk'], ['电池电压', 'v'], ['上电', 'pw'], ['自检', 'chk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('lk', P.battLock ? '已锁止 ✓' : '未锁止 ⚠');
      hud.set('v', `${SPEC.battV} V`);
      hud.set('pw', P.battLock ? '允许' : '拦截');
      hud.set('chk', P.battLock ? '通过' : '待锁止');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1, 10, 5], tgt: [-1.5, 8.4, -1.55] },
});
CHAPTERS.push({
  title: '装配顺序排序练习',
  lesson: `<p>整车装配 8 步铁律顺序：<b>① 车架上线 → ② 前叉车把 → ③ 前轮 → ④ 后轮与传动 → ⑤ 刹车间隙 → ⑥ 辐条调校 → ⑦ 电池锁止 → ⑧ 控制器自检</b>。跳步后果：无基准、对不上中、间隙失准、拉弧烧控制器。</p><p>排序练习按序点选，走错一步立刻弹出<b>装配告警</b>讲明原因——八步走完，整车就能交付路试。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    const hud = hudCard([
      ['装配进度', 'fp'], ['当前步', 'cur'], ['装配告警', 'al'], ['下一步', 'nx'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fp', `${state.sort.progress}/${SORT_STEPS.length}`);
      hud.set('cur', SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].name.replace(/^[①-⑧] /, '') : '已闭环');
      hud.set('al', state.sort.lastWrong ? '有（见提示）' : '无');
      hud.set('nx', SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].name.replace(/^[①-⑧] /, '') : '完成');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3, 9, 12], tgt: [1, 8, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题检查装配基准、辐条张力、电池锁止、刹车间隙、控制器时序与传动对中——全对即整车装配工艺过关。</p>`,
  mount(c) {
    c.appendChild(mkHint('随堂小测六题，答完即看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [12, 15, 30], tgt: [-1, 8, 0] },
});
function checkMesh() {
  checkBrake();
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
    const key = 'edulab-gjebk-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'batt-near', 'brake-near', 'spoke-near', 'drive-near', 'fork-near', 'frame-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 5) { P.battLock = false; battLed.material = CME.ledR(); }
    if (i === 6) { state.sort.progress = 5; }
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
  stepSim(dt);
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

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjEBike = {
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
  setParams(o) { Object.assign(P, o); applyParams(); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  setBattLock,
  powerOn,
  checkBrake,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      spoke: P.spoke,
      gap: P.gap,
      battLock: P.battLock,
      alarm: state.alarm,
      sort: { progress: state.sort.progress, done: state.sort.done, lastWrong: state.sort.lastWrong, msg: state.sort.msg.slice(0, 60) },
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
  forkBuild();
  wheelFBuild();
  wheelRBuild();
  driveBuild();
  brakeBuild();
  spokeTensionBuild();
  batteryBuild();
  ctrlBuild();
  saddleBuild();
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
  window.__gjEBike.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-e-bike-assembly] boot failed:', err);
}
window.addEventListener('resize', onResize);
