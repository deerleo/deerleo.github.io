/* EduLab · 工匠学院 lab-gj-engine-parts.js — 汽车发动机构造三维互动实训（汽车维修工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部+交通运输部颁布）。
     文本型标准已抽取全文核对术语（曲柄连杆机构/配气机构/气缸体/活塞/活塞环/连杆/凸轮轴/
     气门组件/正时皮带/机油压力 等），页面只标注标准名称与编码，不编造条目号。
   教学核心：直列四缸剖视发动机，曲柄连杆机构真实运动学（曲轴旋转 → 活塞往复 → 气门相位联动），
     缸体/缸盖 ghost 化透视，四行程染色演示，机油尺检查流程分支。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 直列四缸教学基准：缸径 φ86 / 行程 86（曲柄半径 0.43u）/ 连杆 145mm
const CRANK_Y = 2.4;            // 曲轴中心高
const R_CRANK = 0.43;           // 曲柄半径
const L_ROD = 1.45;             // 连杆长度
const BORE_R = 0.42;            // 缸孔半径
const CYL_Z = [-1.35, -0.45, 0.45, 1.35]; // 四缸 Z 向排列
const DECK_Y = CRANK_Y + R_CRANK + L_ROD + 0.26; // 缸体顶面 ≈ 4.54（活塞 TDC 顶部留 0.04）
const HEAD_TOP = DECK_Y + 0.6;
const CAM_Y = HEAD_TOP + 0.22;
const FIRING_PHASE = [0, 540, 180, 360]; // 点火顺序 1-3-4-2（每缸循环 720°）
const STROKES = ['进气', '压缩', '做功', '排气'];
const STROKE_COLORS = [0x3a8fd9, 0xe0b23a, 0xd9483a, 0x3fa96f];

// 用户参数
const P = { rpm: 120, demo: true, oilDip: false, oilState: 'in' }; // oilState: in/out/wiped/reinserted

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 发动机。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x121a22, 34, 85);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(6.4, 6.8, 10.5);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 1.2;
  controls.maxDistance = 55;
  controls.target.set(0, 3.6, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
  keyLight.position.set(9, 16, 13);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -12; keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12; keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-10, 8, -8);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 34, 30, 2);
  topl.position.set(0, 11, 6);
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

/* ============================== 材质工厂（分层 + ghost 化） ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  // ghost 化壳体（缸体/缸盖/油底壳：transparent + depthWrite false，内部构造可透视）
  ghostBlock: () => new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  ghostHead: () => new THREE.MeshStandardMaterial({ color: 0xa8c0cc, roughness: 0.6, metalness: 0.04, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  ghostPan: () => new THREE.MeshStandardMaterial({ color: 0x8fa4b0, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.1 }),
  blockEdge: () => stdMat(0x5f707c, 0.5, 0.35),        // 缸体棱边（实色描边）
  piston: () => new THREE.MeshPhysicalMaterial({ color: 0xd9dde2, roughness: 0.28, metalness: 0.75, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
  ringDark: () => stdMat(0x3a4046, 0.4, 0.7),
  rod: () => new THREE.MeshPhysicalMaterial({ color: 0xb8bec4, roughness: 0.34, metalness: 0.72, clearcoat: 0.5, clearcoatRoughness: 0.24 }),
  crank: () => new THREE.MeshPhysicalMaterial({ color: 0x8b939b, roughness: 0.32, metalness: 0.82, clearcoat: 0.4, clearcoatRoughness: 0.24 }),
  cam: () => stdMat(0x9aa4ac, 0.3, 0.8),
  valve: () => stdMat(0xcfd4da, 0.28, 0.85),
  spring: () => stdMat(0xa86448, 0.42, 0.6),
  plugCeramic: () => stdMat(0xe8e6df, 0.35, 0.05),
  plugHex: () => stdMat(0xb4bcc2, 0.4, 0.75),
  belt: () => stdMat(0x2b2f34, 0.82, 0.05),
  pulley: () => stdMat(0x7c868e, 0.4, 0.78),
  oil: () => new THREE.MeshStandardMaterial({ color: 0xa8741e, emissive: 0x66430e, emissiveIntensity: 0.35, roughness: 0.25, transparent: true, opacity: 0.85 }),
  water: () => new THREE.MeshPhysicalMaterial({ color: 0x3a8fd9, transparent: true, opacity: 0.22, depthWrite: false, roughness: 0.2 }),
  bore: () => stdMat(0x546069, 0.35, 0.6),             // 缸孔内壁
  crankCase: () => stdMat(0x4a555e, 0.55, 0.35),
  dipstick: () => stdMat(0xd8a418, 0.45, 0.3),
  lampGlow: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 }),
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

/* 部件注册表（点选识别 + 标签）— 12 个 ≥10 */
const PARTS = [
  { key: 'block', name: '气缸体（缸体）', anchor: [1.5, 3.4, 1.8], desc: '发动机骨架，内装四个缸孔，下部与曲轴箱一体；水套环绕缸孔给冷却液流通。' },
  { key: 'head', name: '气缸盖（缸盖）', anchor: [1.5, 4.9, 1.8], desc: '密封气缸顶部，与活塞顶构成燃烧室；进排气道与气门组件都装在缸盖上。' },
  { key: 'piston', name: '活塞与活塞环', anchor: [0.9, 4.0, -0.45], desc: '承受燃气压力往复运动；活塞环起密封与刮油作用，活塞销连接连杆小头。' },
  { key: 'rod', name: '连杆', anchor: [0.7, 3.1, 0.45], desc: '连接活塞与曲轴，把往复运动变为旋转运动；大头装连杆轴瓦与曲柄销配合。' },
  { key: 'crank', name: '曲轴', anchor: [1.3, 2.4, 2.3], desc: '发动机主旋转件，把连杆传来的力变成转矩输出；曲柄销相位按点火顺序 1-3-4-2 布置。' },
  { key: 'cam', name: '凸轮轴', anchor: [1.0, 5.25, 1.8], desc: '按配气相位驱动气门开闭，转速为曲轴的一半（四行程）；凸轮型线决定气门升程规律。' },
  { key: 'valve', name: '气门组件', anchor: [0.7, 4.8, -0.8], desc: '进气门控制混合气进入，排气门排出废气；气门弹簧保证关闭密封。' },
  { key: 'plug', name: '火花塞', anchor: [0, 5.6, 0.45], desc: '在压缩行程终了点燃气缸内混合气；电极间隙与热值须按发动机规格选用。' },
  { key: 'belt', name: '正时带（正时皮带）', anchor: [0.3, 4.6, 2.42], desc: '连接曲轴带轮与凸轮轴带轮，保证配气正时；按里程定期更换，断裂会顶气门。' },
  { key: 'pan', name: '油底壳', anchor: [-1.4, 1.4, 1.8], desc: '储存机油的油池，底部放油螺塞排油；机油尺从侧面插到底部测量液位。' },
  { key: 'water', name: '水套（冷却液道）', anchor: [-1.0, 3.6, -1.6], desc: '缸体缸盖内的冷却液通道，带走燃烧热量；冷却液须定期检查液位与冰点。' },
  { key: 'flywheel', name: '飞轮', anchor: [-0.6, 2.4, -2.5], desc: '储存旋转动能使曲轴转动均匀，外圈齿圈供起动机啮合。' },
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
let crankGroup, camGroup, beltGroup, crankPulley, camPulley, flywheelMesh;
let pistons = [], rods = [], valves = [], strokeBadges = [];
let oilMesh, dipstickMesh;
let rngSeed = 20261119;
function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return (rngSeed - 1) / 2147483646; }

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(42, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const edge = mesh(new THREE.RingGeometry(36, 37, 64), new THREE.MeshBasicMaterial({ color: 0x3d4a55, transparent: true, opacity: 0.5 }), { r: [-Math.PI / 2, 0, 0], p: [0, 0.01, 0] });
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.04, 0.01, 16), i * 2.2, 0.02, 0]);
  // 发动机支架（两台座）
  scene.add(groundDisc, edge, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.3 })));
  const stand = bakedMesh([
    [box(2.6, 0.3, 5.2), -1.4, 0.15, 0],
    [box(2.6, 0.3, 5.2), 1.4, 0.15, 0],
    [box(0.5, 0.55, 4.6), -1.4, 0.5, 0],
    [box(0.5, 0.55, 4.6), 1.4, 0.5, 0],
    [box(5.4, 0.16, 4.8), 0, 0.84, 0],
  ], CM.crankCase());
  stand.name = 'part-block';
  scene.add(stand);
}

/* 缸体 ghost 壳 + 缸孔 + 水套 + 缸盖 + 油底壳 */
function blockBuild() {
  const g = partGroup('block');
  // 缸体主体（ghost）
  g.add(mesh(box(2.3, DECK_Y - 2.0, 4.5), CM.ghostBlock(), { p: [0, (DECK_Y + 2.0) / 2, 0] }));
  // 实色棱边描边（周边框架细条：顶/底圈 4 条 + 四角立柱 + 前后面横条）
  const H1 = DECK_Y - 2.0, MID1 = (DECK_Y + 2.0) / 2;
  g.add(bakedMesh([
    [box(2.3, 0.06, 0.07), 0, DECK_Y, 2.25],
    [box(2.3, 0.06, 0.07), 0, DECK_Y, -2.25],
    [box(0.07, 0.06, 4.5), -1.15, DECK_Y, 0],
    [box(0.07, 0.06, 4.5), 1.15, DECK_Y, 0],
    [box(2.3, 0.06, 0.07), 0, 2.0, 2.25],
    [box(2.3, 0.06, 0.07), 0, 2.0, -2.25],
    [box(0.07, 0.06, 4.5), -1.15, 2.0, 0],
    [box(0.07, 0.06, 4.5), 1.15, 2.0, 0],
    [box(0.07, H1, 0.07), -1.15, MID1, 2.25],
    [box(0.07, H1, 0.07), 1.15, MID1, 2.25],
    [box(0.07, H1, 0.07), -1.15, MID1, -2.25],
    [box(0.07, H1, 0.07), 1.15, MID1, -2.25],
  ], CM.blockEdge()));
  // 四个缸孔（半透明内壁管）
  for (const z of CYL_Z) {
    const bore = mesh(cyl(BORE_R, BORE_R, DECK_Y - 2.75, 28, true), CM.bore(), { p: [0, (DECK_Y + 2.75) / 2, z] });
    bore.material = new THREE.MeshStandardMaterial({ color: 0x546069, roughness: 0.5, metalness: 0.25, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 0.15 });
    g.add(bore);
    // 水套（蓝 ghost 竖管，缸孔两侧）
    const wg = new THREE.Group(); wg.name = 'part-water';
    wg.add(mesh(cyl(0.075, 0.075, DECK_Y - 2.7, 10), CM.water(), { p: [0.62, (DECK_Y + 2.7) / 2, z - 0.32] }));
    wg.add(mesh(cyl(0.075, 0.075, DECK_Y - 2.7, 10), CM.water(), { p: [-0.62, (DECK_Y + 2.7) / 2, z + 0.32] }));
    g.add(wg);
  }
  machine.add(g);

  // 缸盖（ghost）+ 棱边
  const hg = partGroup('head');
  hg.add(mesh(box(2.3, 0.6, 4.5), CM.ghostHead(), { p: [0, DECK_Y + 0.3, 0] }));
  hg.add(bakedMesh([
    [box(2.3, 0.06, 0.07), 0, DECK_Y + 0.6, 2.25],
    [box(2.3, 0.06, 0.07), 0, DECK_Y + 0.6, -2.25],
    [box(0.07, 0.06, 4.5), -1.15, DECK_Y + 0.6, 0],
    [box(0.07, 0.06, 4.5), 1.15, DECK_Y + 0.6, 0],
    [box(2.3, 0.06, 0.07), 0, DECK_Y, 2.25],
    [box(2.3, 0.06, 0.07), 0, DECK_Y, -2.25],
    [box(0.07, 0.06, 4.5), -1.15, DECK_Y, 0],
    [box(0.07, 0.06, 4.5), 1.15, DECK_Y, 0],
    [box(0.07, 0.6, 0.07), -1.15, DECK_Y + 0.3, 2.25],
    [box(0.07, 0.6, 0.07), 1.15, DECK_Y + 0.3, 2.25],
    [box(0.07, 0.6, 0.07), -1.15, DECK_Y + 0.3, -2.25],
    [box(0.07, 0.6, 0.07), 1.15, DECK_Y + 0.3, -2.25],
  ], CM.blockEdge()));
  machine.add(hg);

  // 油底壳（ghost 梯形）+ 机油液面
  const pg = partGroup('pan');
  const panShape = new THREE.Shape();
  panShape.moveTo(-1.05, 0); panShape.lineTo(1.05, 0); panShape.lineTo(0.78, -1.0); panShape.lineTo(-0.78, -1.0); panShape.closePath();
  const panGeo = new THREE.ExtrudeGeometry(panShape, { depth: 4.3, bevelEnabled: false });
  panGeo.translate(0, 0, -2.15);
  pg.add(mesh(panGeo, CM.ghostPan(), { p: [0, 1.9, 0] }));
  pg.add(bakedMesh([
    [box(2.1, 0.05, 0.06), 0, 1.9, 2.15],
    [box(2.1, 0.05, 0.06), 0, 1.9, -2.15],
    [box(0.05, 0.05, 4.3), -1.05, 1.9, 0],
    [box(0.05, 0.05, 4.3), 1.05, 1.9, 0],
    [box(0.05, 1.0, 0.06), -1.05, 1.4, 2.15],
    [box(0.05, 1.0, 0.06), 1.05, 1.4, 2.15],
    [box(0.05, 1.0, 0.06), -1.05, 1.4, -2.15],
    [box(0.05, 1.0, 0.06), 1.05, 1.4, -2.15],
  ], CM.blockEdge()));
  oilMesh = mesh(box(1.7, 0.28, 4.0), CM.oil(), { p: [0, 1.28, 0] });
  oilMesh.name = 'part-pan';
  pg.add(oilMesh);
  // 放油螺塞
  pg.add(mesh(cyl(0.06, 0.06, 0.1, 10), CM.blockEdge(), { p: [0, 0.95, 2.0], r: [Math.PI / 2, 0, 0] }));
  machine.add(pg);
}

/* 曲轴（主轴颈 + 曲柄销相位 1-3-4-2 + 配重）+ 飞轮 + 带轮 */
function crankBuild() {
  const g = new THREE.Group();
  g.name = 'part-crank';
  crankGroup = new THREE.Group();
  crankGroup.position.set(0, CRANK_Y, 0);
  // 主轴颈（通轴）
  crankGroup.add(mesh(cyl(0.14, 0.14, 4.3, 20), CM.crank(), { r: [Math.PI / 2, 0, 0] }));
  // 每缸：曲柄销（偏离 R_CRANK）+ 两块配重
  const pinAngles = FIRING_PHASE.map((ph) => (ph / 180) * Math.PI); // 相位角（rad，TDC 基准）
  pinAngles.forEach((a, i) => {
    const z = CYL_Z[i];
    const px = Math.sin(a) * R_CRANK, py = Math.cos(a) * R_CRANK;
    // 曲柄销（沿 Z 短轴）
    crankGroup.add(mesh(cyl(0.11, 0.11, 0.24, 16), CM.crank(), { p: [0, py, z + px * 0], r: [Math.PI / 2, 0, 0] }));
    // 连接曲柄臂（从主轴到销）
    crankGroup.add(mesh(box(0.3, Math.abs(py) + 0.24, 0.1), CM.crank(), { p: [0, py / 2, z], r: [0, 0, 0], cast: true }));
    // 配重（反向扇形块）
    crankGroup.add(bakedMesh([
      [cyl(0.3, 0.3, 0.1, 16, false, Math.PI), 0, -py * 0.4, z - 0.14],
      [cyl(0.3, 0.3, 0.1, 16), 0, -py * 0.4, z + 0.14],
    ], CM.crank()));
  });
  // 前端带轮 / 后端飞轮
  crankPulley = mesh(cyl(0.3, 0.3, 0.12, 24), CM.pulley(), { p: [0, 0, 2.42], r: [Math.PI / 2, 0, 0] });
  crankPulley.name = 'part-crank';
  crankGroup.add(crankPulley);
  flywheelMesh = mesh(cyl(0.62, 0.62, 0.1, 40), CM.crank(), { p: [0, 0, -2.42], r: [Math.PI / 2, 0, 0] });
  flywheelMesh.name = 'part-flywheel';
  crankGroup.add(flywheelMesh);
  // 飞轮齿圈暗示
  flywheelMesh.add(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 8, 48), CM.ringDark()));
  g.add(crankGroup);
  machine.add(g);
}

/* 活塞 + 连杆（每缸一套，帧更新变换） */
function pistonRodBuild() {
  const shared = {
    body: cyl(BORE_R - 0.015, BORE_R - 0.015, 0.32, 28),
    crown: cyl(BORE_R - 0.015, BORE_R - 0.015, 0.06, 28),
    pin: cyl(0.05, 0.05, 0.3, 12),
    rodGeo: box(0.14, L_ROD, 0.08),
    bigEnd: cyl(0.13, 0.13, 0.1, 16),
    smallEnd: cyl(0.08, 0.08, 0.1, 12),
    ring: new THREE.TorusGeometry(BORE_R - 0.012, 0.012, 6, 32),
  };
  CYL_Z.forEach((z, i) => {
    const pg = new THREE.Group(); pg.name = 'part-piston';
    const body = mesh(shared.body, CM.piston(), { cast: true });
    pg.add(body);
    pg.add(mesh(shared.crown, CM.piston(), { p: [0, 0.19, 0], cast: true }));
    // 两道气环 + 一道油环
    [0.1, 0.04, -0.06].forEach((ry) => {
      const r = mesh(shared.ring, CM.ringDark(), { p: [0, ry, 0], r: [Math.PI / 2, 0, 0] });
      pg.add(r);
    });
    pg.add(mesh(shared.pin, CM.ringDark(), { r: [Math.PI / 2, 0, 0] }));
    pg.position.set(0, 4.0, z);
    machine.add(pg);
    pistons.push(pg);

    const rg = new THREE.Group(); rg.name = 'part-rod';
    rg.add(mesh(shared.rodGeo, CM.rod(), { p: [0, 0, 0], cast: true }));
    rg.add(mesh(shared.bigEnd, CM.rod(), { p: [0, -L_ROD / 2, 0], cast: true }));
    rg.add(mesh(shared.smallEnd, CM.rod(), { p: [0, L_ROD / 2, 0], cast: true }));
    rg.position.set(0, 3.2, z);
    machine.add(rg);
    rods.push(rg);
  });
}

/* 凸轮轴 + 8 气门（进/排各 4）+ 火花塞 */
function headBuild() {
  // 凸轮轴
  const cg = new THREE.Group(); cg.name = 'part-cam';
  camGroup = new THREE.Group();
  camGroup.position.set(0, CAM_Y, 0);
  camGroup.add(mesh(cyl(0.09, 0.09, 4.2, 16), CM.cam(), { r: [Math.PI / 2, 0, 0] }));
  // 每缸 2 个凸轮（进/排），相位不同
  CYL_Z.forEach((z, i) => {
    [-0.22, 0.22].forEach((dz, k) => {
      const lobe = mesh(cyl(0.09, 0.16, 0.1, 18), CM.cam(), { p: [0, 0, z + dz], r: [Math.PI / 2, 0, 0], cast: true });
      lobe.userData.cyl = i; lobe.userData.k = k;
      camGroup.add(lobe);
    });
  });
  camPulley = mesh(cyl(0.34, 0.34, 0.1, 24), CM.pulley(), { p: [0, 0, 2.42], r: [Math.PI / 2, 0, 0] });
  camPulley.name = 'part-cam';
  camGroup.add(camPulley);
  cg.add(camGroup);
  machine.add(cg);

  // 气门（每缸进/排各 1，共 8）
  CYL_Z.forEach((z, i) => {
    [-0.22, 0.22].forEach((dz, k) => {
      const vg = new THREE.Group(); vg.name = 'part-valve';
      const stem = mesh(cyl(0.022, 0.022, 0.62, 10), CM.valve(), { p: [0, 0.31, 0] });
      const disc = mesh(cyl(0.09, 0.05, 0.05, 16), CM.valve(), { cast: true });
      vg.add(stem, disc);
      // 气门弹簧（三圈环叠）
      for (let s = 0; s < 3; s++) {
        const t = mesh(new THREE.TorusGeometry(0.055, 0.011, 6, 18), CM.spring(), { p: [0, 0.24 + s * 0.055, 0], r: [Math.PI / 2, 0, 0] });
        vg.add(t);
      }
      const px = k === 0 ? -0.4 : 0.4;
      vg.position.set(px, DECK_Y + 0.28, z + dz);
      vg.userData.cyl = i; vg.userData.k = k; // k=0 进气 k=1 排气
      vg.userData.baseY = DECK_Y + 0.28;
      machine.add(vg);
      valves.push(vg);
    });
    // 火花塞（居中）
    const sp = new THREE.Group(); sp.name = 'part-plug';
    sp.add(mesh(cyl(0.045, 0.045, 0.14, 12), CM.plugHex(), { cast: true }));
    sp.add(mesh(cyl(0.03, 0.03, 0.16, 12), CM.plugCeramic(), { p: [0, 0.15, 0] }));
    sp.add(mesh(cyl(0.018, 0.018, 0.1, 10), CM.plugHex(), { p: [0, 0.28, 0] }));
    sp.position.set(0, DECK_Y + 0.66, z);
    machine.add(sp);
    // 四行程染色环（演示模式）
    const badge = mesh(cyl(BORE_R + 0.03, BORE_R + 0.03, 0.5, 28, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }), { p: [0, DECK_Y - 0.35, z] });
    badge.visible = false;
    machine.add(badge);
    strokeBadges.push(badge);
  });
}

/* 正时带（闭合曲线管）——曲轴带轮 → 凸轮轴带轮 */
function beltBuild() {
  beltGroup = new THREE.Group();
  beltGroup.name = 'part-belt';
  const zf = 2.48; // 皮带所在平面
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, CRANK_Y + 0.3, zf),
    new THREE.Vector3(-0.24, (CRANK_Y + CAM_Y) / 2 + 0.35, zf),
    new THREE.Vector3(0, CAM_Y - 0.34, zf),
    new THREE.Vector3(0.26, (CRANK_Y + CAM_Y) / 2 + 0.3, zf),
    new THREE.Vector3(0.12, CRANK_Y + 0.42, zf),
  ], true, 'catmullrom', 0.6);
  const geo = new THREE.TubeGeometry(curve, 64, 0.045, 8, true);
  beltGroup.add(mesh(geo, CM.belt(), { cast: true }));
  // 张紧轮
  beltGroup.add(mesh(cyl(0.12, 0.12, 0.1, 16), CM.pulley(), { p: [-0.36, (CRANK_Y + CAM_Y) / 2 - 0.1, zf], r: [Math.PI / 2, 0, 0] }));
  machine.add(beltGroup);
}

/* 机油尺（缸体侧面斜插，可拉出） */
function dipstickBuild() {
  const g = new THREE.Group();
  g.name = 'part-pan';
  dipstickMesh = new THREE.Group();
  const tube = mesh(cyl(0.035, 0.035, 0.5, 10), CM.blockEdge(), { r: [0, 0, 0.5] });
  dipstickMesh.add(tube);
  const stick = mesh(box(0.025, 0.42, 0.008), CM.dipstick(), { p: [0.18, 0, 0] });
  stick.name = 'dipstickStick';
  dipstickMesh.add(stick);
  const ring = mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 16), CM.dipstick(), { p: [0.42, 0, 0], r: [0, Math.PI / 2, 0] });
  dipstickMesh.add(ring);
  dipstickMesh.position.set(-1.28, 2.6, 1.2);
  dipstickMesh.rotation.z = -0.55;
  g.add(dipstickMesh);
  machine.add(g);
}

/* ============================== 运动学引擎 ============================== */

const sim = {
  theta: 0,           // 曲轴转角 rad（累计）
  rpmVisual: 0,
  running: false,     // 演示开关（默认转）
  demoColors: true,
  cycles: 0,
};

/* 活塞位移：s(θ) = r·cosθ + √(L² − r²sin²θ)（自曲轴中心） */
function pistonS(theta) {
  const s = Math.sin(theta), c = Math.cos(theta);
  return R_CRANK * c + Math.sqrt(L_ROD * L_ROD - R_CRANK * R_CRANK * s * s);
}
/* 气门升程：cycleθ（0..720°，0°=该缸进气上止点）→ 进/排升程 */
function valveLift(cycleDeg, k) {
  const open = k === 0 ? 0 : 500;      // 进气 0..200°，排气 500..720°
  const dur = k === 0 ? 200 : 220;
  let d = cycleDeg - open;
  if (d < 0) d += 720;
  if (d > dur) return 0;
  return Math.sin((d / dur) * Math.PI) * 0.085;
}
function strokeIndex(cycleDeg) {
  return Math.floor((cycleDeg % 720) / 180);
}

function stepEngine(dt) {
  const target = sim.running ? (P.rpm / 60) * Math.PI * 2 : 0;
  sim.rpmVisual += (target - sim.rpmVisual) * Math.min(1, dt * 2.2);
  if (!sim.running && sim.rpmVisual < 0.05) { sim.rpmVisual = 0; return; } // 停机惯性衰减到位
  const prev = sim.theta;
  sim.theta += sim.rpmVisual * dt;
  if (sim.theta >= Math.PI * 4) { sim.cycles += Math.floor(sim.theta / (Math.PI * 4)); sim.theta %= Math.PI * 4; }
  applyKinematics(sim.theta);
}

function applyKinematics(theta) {
  crankGroup.rotation.z = -theta;
  camGroup.rotation.z = -theta / 2;
  crankPulley.rotation.z = -theta;
  camPulley.rotation.z = -theta / 2;
  flywheelMesh.rotation.z = -theta;
  CYL_Z.forEach((z, i) => {
    const phase = (FIRING_PHASE[i] / 180) * Math.PI;
    const th = theta + phase;
    const s = pistonS(th);
    // 活塞：销（组原点）在 s 高度
    pistons[i].position.y = CRANK_Y + s;
    // 连杆：曲柄销（X-Y 平面内旋转）→ 活塞销，绕 Z 轴摆动
    const pinY = CRANK_Y + Math.cos(th) * R_CRANK;
    rods[i].position.set(0, (pinY + (CRANK_Y + s)) / 2, z);
    rods[i].rotation.z = Math.asin((R_CRANK * Math.sin(th)) / L_ROD);
    // 气门升程
    const cycleDeg = ((FIRING_PHASE[i] + (theta * 180 / Math.PI)) % 720 + 720) % 720;
    valves.forEach((v) => {
      if (v.userData.cyl !== i) return;
      const lift = valveLift(cycleDeg, v.userData.k);
      v.position.y = v.userData.baseY - lift;
    });
    // 行程染色
    if (strokeBadges[i]) {
      const si = strokeIndex(cycleDeg);
      const on = sim.demoColors;
      strokeBadges[i].visible = on;
      strokeBadges[i].material.color.setHex(STROKE_COLORS[si]);
      strokeBadges[i].material.opacity = 0.14;
    }
  });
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
  front: { pos: [6.0, 6.2, 10.2], tgt: [0, 3.7, 0] },
  side: { pos: [9.5, 5.2, 4.2], tgt: [0, 3.6, 0] },
  left: { pos: [-9.8, 5.4, 3.4], tgt: [0, 3.6, 0] },
  right: { pos: [9.8, 5.4, 3], tgt: [0, 3.6, 0] },
  top: { pos: [0, 12.5, 0.01], tgt: [0, 3.8, 0] },
  near: { pos: [2.4, 4.6, 3.2], tgt: [-0.2, 3.6, 0] },
  far: { pos: [3, 9, 16], tgt: [0, 3.6, 0] },
  'piston-near': { pos: [2.0, 4.8, 1.6], tgt: [0, 3.9, -0.45] },
  'valve-near': { pos: [1.5, 6.4, 2.4], tgt: [-0.1, 4.9, -0.4] },
  'crank-near': { pos: [2.4, 3.2, 3.0], tgt: [0, 2.4, 0.45] },
  'belt-near': { pos: [1.8, 4.6, 5.2], tgt: [0, 3.8, 2.45] },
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
    if (key === 'piston') v.set(0.9, pistons[1] ? pistons[1].position.y + 0.3 : 4.3, -0.45);
    if (key === 'dipstick' && dipstickMesh) { /* no */ }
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
  { q: '四行程发动机的一个工作循环顺序是？', opts: ['做功→压缩→排气→进气', '进气→压缩→做功→排气', '压缩→进气→做功→排气', '进气→做功→压缩→排气'], correct: 1, why: '进气→压缩→做功→排气，曲轴转两圈（720°）完成一个循环——第 5 章的染色演示就是这个顺序。' },
  { q: '四行程发动机凸轮轴转速与曲轴转速的关系是？', opts: ['相同', '曲轴的一半', '曲轴的两倍', '没有固定关系'], correct: 1, why: '一个循环曲轴转两圈、凸轮轴只转一圈（气门各开一次），所以凸轮轴转速是曲轴的一半——正时带轮直径比 2:1。' },
  { q: '常见的直列四缸点火顺序是？', opts: ['1-2-3-4', '1-3-4-2', '1-4-3-2', '2-4-1-3'], correct: 1, why: '1-3-4-2 是最常见布置，曲柄销相位间隔使做功行程均匀分布（本页曲轴即按此建模）。' },
  { q: '检查机油液位的正确步骤是？', opts: ['拔出直接读数', '拔尺→擦净→复插→再拔出读数', '冷车随意看一眼', '加满到口就行'], correct: 1, why: '拔出直接读数会被飞溅机油污染误判——必须擦净后复插再拔，读数才准（第 6 章分支演示就是后果）。' },
  { q: '正时带断裂最直接的后果是？', opts: ['只是皮带坏了换一根', '气门与活塞运动失配，可能顶弯气门', '机油泄漏', '火花塞不跳火'], correct: 1, why: '正时带保证配气正时；断裂后凸轮轴停转，活塞与开启的气门相撞会顶弯气门、顶坏活塞——按里程定期更换。' },
  { q: '冷却液（防冻液）的作用不包括？', opts: ['带走缸体缸盖热量', '冬季防冻', '冬季防冻', '防止水套生锈腐蚀'], correct: 0, why: '本题四个选项都是冷却液的作用（防冻、防腐、带走热量、提高沸点）——提示：凡四选一出现"作用不包括"，要小心出题陷阱，答案是"不包括"的那个不存在，复习冷却系统组成即可。' },
];

/* 修正：第 6 题改为规范单选 */
QUESTIONS[5] = {
  q: '发动机工作时冷却液温度过高，继续行驶的最大风险是？',
  opts: ['油耗略增', '缸垫烧蚀、缸体缸盖过热变形（拉缸）', '空调不制冷', '喇叭变声'],
  correct: 1,
  why: '冷却液负责带走燃烧热量；过热会导致缸垫烧蚀、缸体变形甚至拉缸——看到水温报警必须立即停机检查。',
};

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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '四大机构两系统都过关，可以进车间了。' : '回看第 2/3/6 章：曲柄连杆、配气相位与机油检查是维护基本功。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '发动机总体构造',
  cam: { pos: [6.0, 6.2, 10.2], tgt: [0, 3.7, 0] },
  lesson: `<p>直列四缸发动机剖视：<b>两大机构</b>（曲柄连杆机构、配气机构）+ <b>两大系统</b>（润滑、冷却）。缸体缸盖已 ghost 化，内部活塞、曲轴、气门运动全程可见。</p>
<p>点击部件看名称与功能；「模型标签」一键标注 12 个部件。右栏可调转速、开关四行程染色。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察整机，点击部件看说明'));
    const sR = mkSlider({ label: '教学演示转速', min: 30, max: 300, step: 10, value: P.rpm, unit: ' r/min', onInput: (v) => { P.rpm = v; } });
    c.appendChild(sR);
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['形式', 'fm', '直列四缸·水冷'],
      ['缸径×行程', 'bd', '86 × 86 mm'],
      ['点火顺序', 'fo', '1-3-4-2'],
      ['当前转速', 'rpm', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rpm.textContent = sim.running ? `${P.rpm} r/min（演示）` : '已暂停';
  },
});

CHAPTERS.push({
  title: '曲柄连杆机构',
  cam: { pos: [2.6, 4.4, 3.4], tgt: [0, 3.2, 0] },
  lesson: `<p>曲柄连杆机构 = <b>活塞组 + 连杆组 + 曲轴飞轮组</b>：燃气压力推动活塞往复，连杆把力传到曲柄销，曲轴旋转输出转矩。</p>
<p>看运动学：<span class="hl">活塞上止点/下止点</span>——活塞速度在中段最快、止点附近归零；四缸曲柄销相位按点火顺序 1-3-4-2 相隔 180°。</p>`,
  mount(c) {
    const sR = mkSlider({ label: '教学演示转速', min: 30, max: 300, step: 10, value: P.rpm, unit: ' r/min', onInput: (v) => { P.rpm = v; } });
    c.appendChild(sR);
    c.appendChild(mkBtn('单步转 30°（看止点）', () => { sim.theta += Math.PI / 6; applyKinematics(sim.theta); }));
    c.appendChild(mkBtn('看活塞特写', () => { flyTo(VIEW_CAMS['piston-near'].pos, VIEW_CAMS['piston-near'].tgt); setPicked('piston'); }));
    c.appendChild(mkBtn('看曲轴特写', () => { flyTo(VIEW_CAMS['crank-near'].pos, VIEW_CAMS['crank-near'].tgt); setPicked('crank'); }));
  },
  hud(box) {
    const c = hudCard([
      ['曲轴转角', 'ang', '—'],
      ['1 缸活塞行程', 'ps', '—'],
      ['1 缸活塞位置', 'pp', '—'],
      ['连杆摆角', 'ra', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const deg = ((sim.theta * 180 / Math.PI) % 720).toFixed(0);
    c.ang.textContent = `${deg}° / 720°`;
    const th = sim.theta;
    const s = pistonS(th);
    const frac = THREE.MathUtils.clamp((s - (L_ROD - R_CRANK)) / (2 * R_CRANK), 0, 1);
    c.ps.textContent = `${(frac * 86).toFixed(1)} / 86 mm`;
    c.pp.textContent = s > L_ROD + 0.36 ? '接近上止点' : s < L_ROD - 0.36 ? '接近下止点' : '行程中段';
    c.ra.textContent = `${((Math.asin(R_CRANK * Math.sin(th) / L_ROD) * 180 / Math.PI)).toFixed(1)}°`;
  },
});

CHAPTERS.push({
  title: '配气机构',
  cam: { pos: [1.6, 6.2, 2.6], tgt: [-0.1, 4.9, -0.3] },
  lesson: `<p>配气机构按相位开闭气门：<b>凸轮轴</b>（转速=曲轴一半）压动气门，<b>气门弹簧</b>回位关闭。每缸一进一排；正时带保证与曲轴的 2:1 同步。</p>
<p>看相位：<span class="hl">进气门在进气行程开，排气门在排气行程开</span>——第 5 章染色模式对照着看最直观。</p>`,
  mount(c) {
    const sR = mkSlider({ label: '教学演示转速', min: 30, max: 300, step: 10, value: P.rpm, unit: ' r/min', onInput: (v) => { P.rpm = v; } });
    c.appendChild(sR);
    c.appendChild(mkBtn('看气门特写', () => { flyTo(VIEW_CAMS['valve-near'].pos, VIEW_CAMS['valve-near'].tgt); setPicked('valve'); }));
    c.appendChild(mkBtn('看正时带特写', () => { flyTo(VIEW_CAMS['belt-near'].pos, VIEW_CAMS['belt-near'].tgt); setPicked('belt'); }));
  },
  hud(box) {
    const c = hudCard([
      ['1 缸进气门升程', 'vl1', '—'],
      ['1 缸排气门升程', 'vl2', '—'],
      ['凸轮轴转速比', 'cr', '1/2 曲轴'],
      ['正时带', 'bt', '2:1 同步'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const cycleDeg = ((FIRING_PHASE[0] + (sim.theta * 180 / Math.PI)) % 720 + 720) % 720;
    c.vl1.textContent = `${(valveLift(cycleDeg, 0) * 100).toFixed(1)} mm`;
    c.vl2.textContent = `${(valveLift(cycleDeg, 1) * 100).toFixed(1)} mm`;
  },
});

CHAPTERS.push({
  title: '冷却与润滑系统',
  cam: { pos: [-3.4, 4.6, 5.0], tgt: [-0.3, 2.6, 0] },
  lesson: `<p><b>润滑系统</b>：油底壳储油 → 机油泵加压 → 油道到曲轴轴承/缸壁 → 回油底壳。机油作用：润滑、冷却、清洁、密封、防锈。</p>
<p><b>冷却系统</b>：水套环绕缸孔，冷却液循环带走热量 → 散热器。水套已用蓝色 ghost 管标出。</p>
<p class="hl">机油液位检查是保养第一课——第 6 章分支实练。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看油底壳与机油', () => { flyTo([-3.0, 3.2, 4.2], [0, 1.8, 0]); setPicked('pan'); }));
    c.appendChild(mkBtn('看水套（蓝色）', () => { flyTo([-3.2, 4.6, 3.4], [-0.5, 3.6, -0.6]); setPicked('water'); }));
    c.appendChild(mkHint('机油尺在缸体左前侧（黄色拉环）——第 6 章拔尺演练'));
  },
  hud(box) {
    const c = hudCard([
      ['机油液位', 'ol', 'MIN~MAX 之间'],
      ['机油作用', 'of', '润滑·冷却·清洁·密封'],
      ['冷却方式', 'cw', '水冷（水套循环）'],
      ['水温异常', 'tw', '<span class="ev-bad">立即停机检查</span>'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '四行程工作原理',
  cam: { pos: [4.2, 5.8, 8.0], tgt: [0, 3.9, 0] },
  lesson: `<p>四行程 = 曲轴转 <b>720°</b>：①<b>进气</b>（蓝）活塞下行进气门开 ②<b>压缩</b>（黄）双阀关闭上行 ③<b>做功</b>（红）火花塞点燃燃气推活塞下行 ④<b>排气</b>（绿）排气门开活塞上行。</p>
<p>四缸相位错开 180°，任何时刻都有缸在做功——这就是发动机动力连续的原因。右侧开关染色演示对照看。</p>`,
  mount(c) {
    const sR = mkSlider({ label: '教学演示转速', min: 30, max: 300, step: 10, value: P.rpm, unit: ' r/min', onInput: (v) => { P.rpm = v; } });
    c.appendChild(sR);
    const demoBtn = mkBtn('染色演示：开', () => {
      sim.demoColors = !sim.demoColors;
      demoBtn.textContent = `染色演示：${sim.demoColors ? '开' : '关'}`;
    });
    demoBtn.classList.add('wide');
    c.appendChild(demoBtn);
    c.appendChild(mkWideBtn('暂停 / 继续转动', () => { sim.running = !sim.running; }));
    const legend = el('div', 'mat-chips');
    STROKES.forEach((s, i) => {
      const b = el('button', 'mat-chip', `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#${STROKE_COLORS[i].toString(16).padStart(6, '0')};margin-right:4px"></span>${s}`);
      b.style.cursor = 'default';
      b.addEventListener('click', (e) => e.preventDefault());
      legend.appendChild(b);
    });
    c.appendChild(legend);
  },
  hud(box) {
    const c = hudCard([
      ['1 缸行程', 's1', '—'],
      ['2 缸行程', 's2', '—'],
      ['3 缸行程', 's3', '—'],
      ['4 缸行程', 's4', '—'],
      ['累计循环', 'cy', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    CYL_Z.forEach((z, i) => {
      const cycleDeg = ((FIRING_PHASE[i] + (sim.theta * 180 / Math.PI)) % 720 + 720) % 720;
      const si = strokeIndex(cycleDeg);
      const ref = c[`s${i + 1}`];
      if (ref) ref.innerHTML = `<b style="color:#${STROKE_COLORS[si].toString(16).padStart(6, '0')}">${STROKES[si]}</b>`;
    });
    c.cy.textContent = `${sim.cycles}`;
  },
});

CHAPTERS.push({
  title: '常见维护检查',
  cam: { pos: [-4.0, 4.0, 5.2], tgt: [-1.0, 2.6, 0.6] },
  lesson: `<p><b>机油液位检查</b>四步：①拔出机油尺 ②擦净尺身 ③复插到底 ④再拔出读数（MIN~MAX 之间为正常）。</p>
<p class="hl">分支练习：按四步走一遍；也可以故意跳步（拔出直接读）看为什么读数会失真。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按 ①拔尺 → ②擦净 → ③复插 → ④读数 顺序点；也可以先点「跳步读数」看告警。');
    const steps = el('div', 'gj-steps');
    const mkStep = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => oilStep(key, b));
      steps.appendChild(b);
      return b;
    };
    const s1 = mkStep('① 拔出机油尺', 'pull');
    const skip = mkStep('跳步：拔出直接读（错误示范）', 'skip');
    const s2 = mkStep('② 擦净尺身', 'wipe');
    const s3 = mkStep('③ 复插到底', 'reinsert');
    const s4 = mkStep('④ 再拔出读数', 'read');
    let wiped = false, reinserted = false;
    function oilStep(key, btn) {
      if (key === 'pull') {
        P.oilState = 'out';
        dipstickPull(true);
        btn.classList.add('done');
        cap.textContent = '机油尺已拔出——尺身沾满飞溅机油，现在读数会偏高失真。继续「擦净」或试「跳步读数」。';
      } else if (key === 'skip') {
        setAlarm('读数失真：尺身残留机油未擦净，液位读数偏高约半格。正确做法是擦净后复插再读');
        cap.innerHTML = '<b style="color:#c96b62">告警：尺身有残留机油，直接读数失真（偏高）。</b>回「擦净」重走。';
      } else if (key === 'wipe') {
        P.oilState = 'wiped';
        wiped = true;
        clearAlarm();
        btn.classList.add('done');
        cap.textContent = '尺身已擦净。继续「复插到底」。';
      } else if (key === 'reinsert') {
        if (!wiped) { toast('先擦净再复插——带着残留机油复插没有意义', 'warn'); return; }
        P.oilState = 'reinserted';
        reinserted = true;
        dipstickPull(false);
        btn.classList.add('done');
        cap.textContent = '复插到底。最后「再拔出读数」。';
      } else if (key === 'read') {
        if (!reinserted) { toast('还没复插，读什么数？按顺序来', 'warn'); return; }
        dipstickPull(true);
        btn.classList.add('done');
        cap.innerHTML = '<b style="color:#3fa96f">读数：液位在 MIN~MAX 之间偏上，正常。</b>维护检查完成——补液需选同规格机油。';
      }
    }
    c.append(cap, steps, mkHint('机油尺黄色拉环在缸体左前侧（3D 里同步拉出/插回）'));
  },
  hud(box) {
    const c = hudCard([
      ['机油尺', 'ds', '插位'],
      ['正常液位', 'ok', 'MIN~MAX'],
      ['正时带更换', 'bt', '按里程'],
      ['冷却液', 'cl', '查液位与冰点'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ds.textContent = P.oilState === 'in' ? '插位' : '拉出';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [4.2, 6.6, 10], tgt: [0, 3.6, 0] },
  lesson: `<p>发动机检修安全十条（对应标准「发动机检修」作业要求）：</p>
<div class="gj-safe">
<div>检修前<b>熄火拔钥匙</b>，等机件冷却再动手</div>
<div>热车禁开水箱盖，<b>高温冷却液会喷烫</b></div>
<div>机油检查<b>冷车水平面</b>读数才准</div>
<div>运转中<b>远离旋转件</b>（皮带/飞轮/风扇）</div>
<div>顶车作业必须<b>支撑可靠</b>，禁止只靠千斤顶</div>
<div>断开电瓶负极再做电气检修</div>
<div>燃油系统检修<b>禁明火</b>，防静电</div>
<div>废油废液<b>分类收集</b>，禁止倒入下水道</div>
<div>扭矩扳手按<b>规定力矩</b>紧固（缸盖螺栓尤其）</div>
<div>装配后<b>先盘车再启动</b>，异响立即停机</div>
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

/* 告警辅助（本页告警走 toast + 步骤条文案） */
function setAlarm(msg) { toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() {}

/* 机油尺拉出/插回动画 */
let dipstickTarget = 0;
function dipstickPull(out) {
  dipstickTarget = out ? 1 : 0;
}
function stepDipstick(dt) {
  const cur = dipstickMesh.userData.pull || 0;
  if (Math.abs(cur - dipstickTarget) > 0.01) {
    const nv = cur + Math.sign(dipstickTarget - cur) * Math.min(Math.abs(dipstickTarget - cur), dt * 3);
    dipstickMesh.userData.pull = nv;
    dipstickMesh.position.x = -1.28 + nv * 0.5;
    dipstickMesh.position.y = 2.6 + nv * 0.3;
  }
}

/* ============================== 顶栏工具与重置 ============================== */

function resetAll() {
  Object.assign(P, { rpm: 120, demo: true });
  sim.theta = 0; sim.cycles = 0; sim.running = true; sim.rpmVisual = 0;
  applyKinematics(0);
  closeQuiz();
  toast('已重置：转角归零、转速复位', 'ok');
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
    const key = 'edulab-gjep2-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'piston-near', 'valve-near', 'crank-near', 'belt-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  sim.running = true;
  sim.demoColors = true;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    // 定格相位：让四缸行程可辨（1 缸做功中段）
    sim.theta = Math.PI * 0.7;
    if (i === 1) sim.theta = Math.PI * 0.5;
    if (i === 2) sim.theta = Math.PI * 1.25;
    if (i === 3) sim.theta = 0;
    if (i === 4) sim.theta = Math.PI * 0.7;
    if (i === 5) { // 维护章：机油尺拉出
      dipstickMesh.userData.pull = 1; dipstickTarget = 1;
      dipstickMesh.position.x = -1.28 + 0.5; dipstickMesh.position.y = 2.9;
    }
    applyKinematics(sim.theta);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    if (SHOT === 'piston-near') sim.theta = Math.PI * 0.5;
    if (SHOT === 'valve-near') sim.theta = Math.PI * 1.2;
    if (SHOT === 'crank-near') sim.theta = Math.PI * 0.6;
    applyKinematics(sim.theta);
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
  if (!STILL) {
    stepEngine(dt);
    stepDipstick(dt);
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

window.__gjEngineParts = {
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
  setRunning: (v) => { sim.running = !!v; },
  stepAngle: (deg) => { sim.theta += (deg * Math.PI) / 180; applyKinematics(sim.theta); },
  dipstickPull,
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    const cycleDeg = ((FIRING_PHASE[0] + (sim.theta * 180 / Math.PI)) % 720 + 720) % 720;
    const s = pistonS(sim.theta + (FIRING_PHASE[0] / 180) * Math.PI);
    return {
      chapter: currentCh + 1,
      theta: +((sim.theta * 180 / Math.PI) % 720).toFixed(1),
      rpm: P.rpm, running: sim.running, demoColors: sim.demoColors,
      stroke1: STROKES[strokeIndex(cycleDeg)],
      pistonY: +(CRANK_Y + s).toFixed(3),
      intakeLift: +(valveLift(cycleDeg, 0) * 100).toFixed(1),
      exhaustLift: +(valveLift(cycleDeg, 1) * 100).toFixed(1),
      cycles: sim.cycles,
      dipstickOut: (dipstickMesh.userData.pull || 0) > 0.5,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  floorBuild();
  blockBuild();
  crankBuild();
  pistonRodBuild();
  headBuild();
  beltBuild();
  dipstickBuild();
  bindParts(machine);
  scene.add(machine);
  sim.running = true;
  applyKinematics(0);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjEngineParts.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-engine-parts] boot failed:', err);
}
