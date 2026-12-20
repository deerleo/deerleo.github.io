/* EduLab · 工匠学院 lab-gj-engine-cooling.js — 发动机冷却系统三维互动实训（汽车维修工方向）
   由 lab-gj-engine-parts.js（发动机构造旗舰版）复制改编：聚焦冷却子系统专章化。
   本批改编点：新增冷却部件群（散热器/水泵/节温器/风扇/膨胀壶/上下水管，程序化建模）/
     节温器开度-水温联动（<76℃ 全关小循环，76~90℃ 线性开，>90℃ 全开大循环，阀盘位移可视化）/
     循环路径实时联动（冷却液粒子按开度分配走散热器大循环 vs 旁路小循环）/
     开锅告警（>105℃）/ 冷却液更换排气六步排序（与制动排气顺序不同的分支练习）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部+交通运输部颁布）。
     页面只引用标准名称与编码作培训依据，不编造条目号；术语（散热器/水泵/节温器/大小循环/
     膨胀壶/排气螺塞/气阻/开锅/防冻液）与职业通用教材一致；温度阈值为教学口径，非真实工艺数据。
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

// 用户参数（本变体按冷却系统工况重设；母版 rpm 120 / 机油尺口径）
const P = { rpm: 90, coolantT: 88, fillLevel: 0.8 }; // 演示转速 r/min / 冷却液温度 ℃ / 膨胀壶液位

// 冷却液更换排气六步排序（与制动排气顺序不同：制动按「远轮→近轮+踩踏板」，冷却液核心是
// 「冷车前提 + 开排气螺塞 + 运转排气 + 复检补足」；正确顺序即数组顺序）
const SORT_STEPS = [
  { key: 'check', name: '① 冷车查液位', reason: '热车时冷却液高温高压，开散热器盖会喷烫伤人——冷却液作业必须冷车进行（与制动排气最大差异点）' },
  { key: 'drain', name: '② 排放旧液', reason: '不排旧液直接加注，新旧液混合后冰点/防腐性能不可控，等于白换' },
  { key: 'fill', name: '③ 加注新液', reason: '没排旧液就加新液没有意义；加注要从膨胀壶补到 MAX 刻度' },
  { key: 'bleed', name: '④ 开排气螺塞', reason: '螺塞不开就运转，气阻排不出来——水套存空气会造成局部过热甚至拉缸' },
  { key: 'run', name: '⑤ 怠速运转排气', reason: '不运转，节温器不开、气泡排不净；要运转到暖风出热风、上水管发烫' },
  { key: 'recheck', name: '⑥ 复检补足', reason: '排气后液位必然下降，不复检补足等于留气阻隐患返工' },
];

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
  { key: 'pan', name: '油底壳', anchor: [-1.4, 1.4, 1.8], desc: '储存机油的油池，底部放油螺塞排油；润滑与冷却互为补充，机油也带走部分活塞热量。' },
  { key: 'water', name: '水套（冷却液道）', anchor: [-1.0, 3.6, -1.6], desc: '缸体缸盖内的冷却液通道，环绕缸孔带走燃烧热量——冷却回路的「体内段」，从缸盖前出水口汇出。' },
  { key: 'flywheel', name: '飞轮', anchor: [-0.6, 2.4, -2.5], desc: '储存旋转动能使曲轴转动均匀，外圈齿圈供起动机啮合。' },
  { key: 'radiator', name: '散热器（水箱）', anchor: [0, 3.4, 3.3], desc: '大循环的散热核心：扁管+散热鳍片把冷却液热量吹散到大气；上水室进热水、下水室出凉水。' },
  { key: 'waterpump', name: '水泵', anchor: [0.6, 2.9, 2.75], desc: '冷却回路的心脏：叶轮由皮带带动，把冷却液泵入水套强制循环。水泵失效=水温立刻飙升。' },
  { key: 'thermostat', name: '节温器', anchor: [-0.3, 4.8, 2.72], desc: '大小循环的切换阀：蜡芯受热膨胀顶开阀盘。<76℃ 全关走小循环，>90℃ 全开走大循环（本页第 3 章联动演示）。' },
  { key: 'fan', name: '散热风扇', anchor: [0, 3.4, 2.95], desc: '低速/怠速时补足散热器风量：水温 >92℃ 启动旋转，降到 88℃ 以下停——发动机过热的第二道防线。' },
  { key: 'tank', name: '膨胀壶（副水箱）', anchor: [-1.7, 3.2, 2.6], desc: '缓冲冷却液热胀冷缩，液位在 MIN~MAX 之间；加注与复检都在这里做，冷车才准。' },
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

/* 机油尺（缸体侧面斜插，保留母版几何作机体部件） */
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

/* ============================== 冷却部件群（本变体新增） ============================== */

let fanGroup, thermoValve, pumpPulleyMesh;
let coolantInst = null;
const coolantDots = [];
const FLOW_BIG = 0, FLOW_BYPASS = 1; // 粒子路径：大循环（经散热器）/ 旁路（小循环）

function coolantMat() {
  return new THREE.MeshStandardMaterial({ color: 0x35a0d8, emissive: 0x1a5a86, emissiveIntensity: 0.9, roughness: 0.2, transparent: true, opacity: 0.95 });
}

function coolingBuild() {
  /* 散热器（水箱）：前方扁箱 + 鳍片格栅 + 上下水室 */
  const rg = partGroup('radiator');
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x3d4652, roughness: 0.6, metalness: 0.3 });
  rg.add(mesh(box(2.7, 1.5, 0.3), coreMat, { p: [0, 3.4, 3.35], cast: true, recv: true }));
  const fins = [];
  for (let i = 0; i < 14; i++) fins.push([box(0.06, 1.42, 0.34), -1.26 + i * 0.194, 3.4, 3.35]);
  rg.add(bakedMesh(fins, new THREE.MeshStandardMaterial({ color: 0x57626e, roughness: 0.5, metalness: 0.4 })));
  rg.add(bakedMesh([
    [box(2.7, 0.22, 0.4), 0, 4.28, 3.35],
    [box(2.7, 0.22, 0.4), 0, 2.52, 3.35],
  ], CM.blockEdge())); // 上下水室
  rg.add(mesh(cyl(0.09, 0.09, 0.12, 12), CM.blockEdge(), { p: [0.9, 4.44, 3.3] })); // 加水口颈
  machine.add(rg);

  /* 水泵：缸体前端，叶轮壳+皮带轮（与正时带同平面） */
  const pg = partGroup('waterpump');
  pg.add(mesh(cyl(0.26, 0.26, 0.3, 20), CM.pulley(), { r: [Math.PI / 2, 0, 0], p: [0.55, 2.9, 2.72], cast: true }));
  pg.add(mesh(cyl(0.17, 0.2, 0.22, 16), CM.blockEdge(), { r: [Math.PI / 2, 0, 0], p: [0.55, 2.9, 2.95] }));
  pumpPulleyMesh = pg.children[0];
  machine.add(pg);

  /* 节温器：缸盖前出水口（蜡芯壳+阀盘，阀盘位移∝开度） */
  const tg = partGroup('thermostat');
  tg.add(mesh(cyl(0.16, 0.19, 0.3, 16), CM.blockEdge(), { p: [-0.3, 4.85, 2.75], cast: true })); // 壳体（出水口）
  tg.add(mesh(cyl(0.1, 0.1, 0.16, 12), CM.dipstick(), { p: [-0.3, 4.85, 2.62] })); // 蜡芯
  thermoValve = mesh(cyl(0.15, 0.15, 0.05, 14), CM.valve(), { p: [-0.3, 4.85, 2.52] });
  tg.add(thermoValve);
  machine.add(tg);

  /* 散热风扇：散热器后侧，4 叶（旋转动画） */
  fanGroup = new THREE.Group();
  fanGroup.name = 'part-fan';
  fanGroup.add(mesh(cyl(0.16, 0.16, 0.1, 14), CM.blockEdge(), { r: [Math.PI / 2, 0, 0] }));
  const bladeGeo = box(0.5, 0.16, 0.02);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const b = mesh(bladeGeo, CM.plugHex(), { p: [Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0], r: [0.4, a, 0], cast: true });
    fanGroup.add(b);
  }
  fanGroup.add(mesh(new THREE.TorusGeometry(0.62, 0.025, 6, 36), CM.blockEdge(), { r: [0, 0, 0] })); // 护圈
  fanGroup.position.set(0, 3.4, 3.02);
  machine.add(fanGroup);

  /* 膨胀壶（副水箱）：半透明小壶 + 液位 */
  const eg = partGroup('tank');
  eg.add(mesh(cyl(0.22, 0.24, 0.5, 14, true), new THREE.MeshStandardMaterial({ color: 0xbfd8e2, transparent: true, opacity: 0.3, roughness: 0.3, side: THREE.DoubleSide }), { p: [-1.7, 3.1, 2.62] }));
  const lvl = mesh(cyl(0.19, 0.21, 0.34, 12), coolantMat(), { p: [-1.7, 2.98, 2.62] });
  lvl.scale.y = P.fillLevel;
  lvl.name = 'tankLevel';
  eg.add(lvl);
  eg.add(mesh(box(0.05, 0.02, 0.14), CM.dipstick(), { p: [-1.7, 3.3, 2.62] })); // MIN/MAX 刻度牌
  machine.add(eg);

  /* 管路：上水管（缸盖出水口→散热器上室）/ 下水管（散热器下室→水泵）/ 旁路管（节温器→水泵，小循环）
     半透明管壁——冷却液流动粒子可见（教学核心诉求） */
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0x2c333a, roughness: 0.7, metalness: 0.05, transparent: true, opacity: 0.45, depthWrite: false });
  const hg = new THREE.Group(); hg.name = 'part-radiator';
  const mkHose = (pts, r) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const h = mesh(new THREE.TubeGeometry(curve, 40, r, 10, false), hoseMat, { cast: true });
    h.userData.curve = curve;
    return h;
  };
  const upper = mkHose([[-0.3, 4.95, 2.85], [-0.1, 5.1, 3.3], [0.6, 4.6, 3.42], [1.2, 4.3, 3.36]], 0.09);
  const lower = mkHose([[0, 2.55, 3.3], [0.3, 2.7, 2.9], [0.5, 2.85, 2.72]], 0.09);
  const bypass = mkHose([[-0.52, 4.55, 2.62], [-0.95, 3.75, 2.5], [-0.5, 3.1, 2.6], [0.3, 2.95, 2.72]], 0.065);
  hg.add(upper, lower, bypass);
  machine.add(hg);
  sim.curvesBig = [upper.userData.curve, lower.userData.curve];
  sim.curveBypass = bypass.userData.curve;

  /* 冷却液粒子：44 粒按节温器开度分配路径 */
  coolantInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 8, 6), coolantMat(), 44);
  coolantInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coolantInst.frustumCulled = false;
  machine.add(coolantInst);
  for (let i = 0; i < 44; i++) {
    coolantDots.push({ path: i % 2, t: rnd(), v: 0.5 + rnd() * 0.6 });
  }
}

/* 冷却联动（水温 → 节温器开度/循环路径/风扇/开锅告警） */
function calcTstat(t) { return THREE.MathUtils.clamp((t - 76) / (90 - 76), 0, 1); }
function computeCooling() {
  const t = sim.coolantT;
  sim.tstatOpen = calcTstat(t);
  sim.fanOn = t > 92;
  const wasBoil = sim.boiling;
  sim.boiling = t > 105;
  if (sim.boiling && !wasBoil) setAlarm(`水温 ${t.toFixed(0)}℃ 已开锅：立即靠边停车怠速或熄火降温，严禁立即打开散热器盖（高温高压喷烫）`);
  if (!sim.boiling && wasBoil) clearAlarm();
  // 节温器阀盘位移可视化（蜡芯顶开 ∝ 开度）
  if (thermoValve) thermoValve.position.z = 2.52 - sim.tstatOpen * 0.16;
  // 粒子路径分配：开度越大走大循环的越多
  const nBig = Math.round(44 * (0.15 + 0.85 * sim.tstatOpen));
  coolantDots.forEach((d, i) => { d.path = i < nBig ? FLOW_BIG : FLOW_BYPASS; });
  // 冷却液色随温（青→橙红）
  const hot = THREE.MathUtils.clamp((t - 70) / 45, 0, 1);
  const c = new THREE.Color(0x35a0d8).lerp(new THREE.Color(0xd8563a), hot);
  if (coolantInst) coolantInst.material.color.copy(c);
  // 风扇旋转速度由 stepFan 处理
}
function stepCoolant(dt) {
  if (!coolantInst) return;
  const dummy = new THREE.Object3D();
  const speed = 0.35 + (P.rpm / 90) * 0.3;
  for (let i = 0; i < coolantDots.length; i++) {
    const d = coolantDots[i];
    d.t += dt * speed * (d.path === FLOW_BYPASS ? 1.25 : 1);
    if (d.t > 1) d.t -= 1;
    const big = d.path === FLOW_BIG;
    const curve = big ? sim.curvesBig[(i * 2) % sim.curvesBig.length] : sim.curveBypass;
    if (!curve) continue;
    curve.getPointAt(Math.min(d.t, 1), dummy.position);
    dummy.scale.setScalar(big ? 1 : 0.8);
    dummy.updateMatrix();
    coolantInst.setMatrixAt(i, dummy.matrix);
  }
  coolantInst.instanceMatrix.needsUpdate = true;
}
function stepFan(dt) {
  if (!fanGroup) return;
  const target = sim.fanOn ? 1 : 0;
  sim.fanW = (sim.fanW || 0) + (target - (sim.fanW || 0)) * Math.min(1, dt * 2);
  fanGroup.rotation.z += sim.fanW * dt * 9;
  if (pumpPulleyMesh) pumpPulleyMesh.rotation.x = -sim.theta;
}

/* ============================== 运动学引擎 ============================== */

const sim = {
  theta: 0,           // 曲轴转角 rad（累计）
  rpmVisual: 0,
  running: false,     // 演示开关（默认转）
  demoColors: true,
  cycles: 0,
  coolantT: 88,       // 冷却液温度 ℃（滑块驱动，本变体核心）
  tstatOpen: 1,       // 节温器开度 0..1
  fanOn: false,
  boiling: false,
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
  front: { pos: [5.4, 6.4, 11.2], tgt: [0.4, 3.5, 0.6] },
  side: { pos: [9.5, 5.2, 4.2], tgt: [0, 3.6, 0] },
  left: { pos: [-9.8, 5.4, 3.4], tgt: [0, 3.6, 0] },
  right: { pos: [9.8, 5.4, 3], tgt: [0, 3.6, 0] },
  top: { pos: [0, 12.5, 0.01], tgt: [0, 3.8, 0] },
  near: { pos: [2.4, 4.6, 3.2], tgt: [-0.2, 3.6, 0] },
  far: { pos: [3, 9, 16], tgt: [0, 3.6, 0] },
  'radiator-near': { pos: [3.4, 4.4, 7.2], tgt: [0, 3.5, 3.2] },
  'thermostat-near': { pos: [-4.6, 5.5, 4.9], tgt: [-0.3, 4.8, 2.7] },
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
  { q: '节温器在冷却系统中的作用是？', opts: ['给冷却液加压', '按水温控制大小循环切换', '降低冷却液冰点', '驱动散热风扇'], correct: 1, why: '节温器是大小循环的切换阀：蜡芯受热膨胀顶开阀盘——低温关（小循环暖机）、高温开（大循环散热），本页第 3 章滑块可看开度联动。' },
  { q: '冷车启动、水温 60℃ 时，冷却液走哪条路径？', opts: ['经散热器的大循环', '不经散热器的小循环', '两条路都不走', '只走膨胀壶'], correct: 1, why: '60℃ 低于节温器初开温度（约 76℃），阀盘关闭——冷却液只在水套与水泵间小循环，让发动机尽快暖机。' },
  { q: '节温器卡死在「全开」位置，最典型的后果是？', opts: ['水温立刻开锅', '冷车暖机慢、冬天暖风不热、油耗增加', '水泵停转', '风扇常转不停'], correct: 1, why: '常开=冷却液始终经散热器大循环，暖机阶段热量全被吹散——暖机慢、暖风不热、油耗升高（冬天特别明显）。' },
  { q: '行驶中水温表冲到 110℃（开锅），正确的第一处置是？', opts: ['立即打开散热器盖加水', '靠边停车怠速或熄火降温，等冷却后再处理', '继续行驶回家再修', '泼冷水给缸体降温'], correct: 1, why: '开锅时系统内高温高压，立即开盖会喷烫伤人；泼冷水会让缸体急剧变形。正确做法：靠边停车怠速降温或熄火，冷后再查液位与漏点。' },
  { q: '更换冷却液时打开排气螺塞的目的是？', opts: ['放出更多旧液', '排出水套内空气，防止气阻局部过热', '检查液位', '加快加注速度'], correct: 1, why: '水套高点存空气会形成气阻——局部接触不到冷却液而过热。排气要到流出连续液柱无气泡为止（第 5 章排序练习第 ④⑤ 步）。' },
  { q: '冷却液（防冻液）与普通水相比的优点是？', opts: ['只是颜色好看', '冰点更低、沸点更高、防腐防锈', '粘度更大散热更快', '不需要更换'], correct: 1, why: '乙二醇型冷却液冰点可到 -25℃ 以下、沸点 105℃ 以上，并含防腐剂——普通水冬天结冰夏天开锅还会腐蚀水套，按周期更换。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '节温器、大小循环、排气流程都过关，冷却系统检修可以上手了。' : '回看第 2/3/5 章：大小循环、节温器联动与排气排序是冷却维护基本功。'}</p></div>`;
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
  title: '冷却系统总体构造',
  cam: { pos: [6.4, 6.2, 11.0], tgt: [0.2, 3.7, 0.4] },
  lesson: `<p>水冷系统五件套：<b>水套</b>（缸体缸盖内的冷却液道）→ <b>水泵</b>（回路心脏）→ <b>节温器</b>（大小循环切换阀）→ <b>散热器+风扇</b>（散热主力）→ <b>膨胀壶</b>（热胀冷缩缓冲）。发动机本体为剖视，冷却液粒子沿回路流动可见。</p>
<p>点击部件看名称与功能（新增散热器/水泵/节温器/风扇/膨胀壶 5 个条目）；「模型标签」一键标注。</p>
<p class="hl">冷却系统的使命：把燃烧带走不了的 1/3 热量稳定送出车外，同时让发动机尽快暖机。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察冷却部件群，点击部件看说明'));
    const sR = mkSlider({ label: '教学演示转速', min: 30, max: 240, step: 10, value: P.rpm, unit: ' r/min', onInput: (v) => { P.rpm = v; } });
    c.appendChild(sR);
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['冷却方式', 'fm', '水冷（强制循环）'],
      ['冷却液', 'cf', '乙二醇型防冻液'],
      ['部件数', 'pc', '5 件套+水套'],
      ['当前水温', 'ct', `${sim.coolantT.toFixed(0)} ℃`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ct.textContent = `${sim.coolantT.toFixed(0)} ℃`;
  },
});

CHAPTERS.push({
  title: '冷却回路与大小循环',
  cam: { pos: [5.2, 5.4, 9.6], tgt: [0.3, 3.6, 1.2] },
  lesson: `<p>冷却液回路两条路径：<b>小循环</b> = 水套 → 节温器旁路 → 水泵（不经过散热器，暖机快）；<b>大循环</b> = 水套 → 上水管 → <b>散热器</b>吹散热量 → 下水管 → 水泵。</p>
<ul><li>节温器是两条路的<b>分水阀</b>：装在缸盖出水口</li>
<li>水泵叶轮由曲轴皮带带动，发动机转它就转</li>
<li>膨胀壶缓冲热胀冷缩，液位 MIN~MAX 之间</li></ul>
<p>看粒子：<span class="hl">细流走旁路（小循环）、主流经水箱（大循环）</span>——下一章拖水温滑块看分配变化。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看散热器特写', () => { flyTo(VIEW_CAMS['radiator-near'].pos, VIEW_CAMS['radiator-near'].tgt); setPicked('radiator'); }));
    c.appendChild(mkBtn('看节温器特写', () => { flyTo(VIEW_CAMS['thermostat-near'].pos, VIEW_CAMS['thermostat-near'].tgt); setPicked('thermostat'); }));
    c.appendChild(mkHint('青色粒子=冷却液流向；缸体前端皮带轮同轴的就是水泵'));
  },
  hud(box) {
    const c = hudCard([
      ['小循环', 'lp', '水套→旁路→水泵'],
      ['大循环', 'bp', '水套→散热器→水泵'],
      ['节温器位置', 'tp', '缸盖出水口'],
      ['水泵驱动', 'wp', '曲轴皮带'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '节温器开度与水温联动',
  cam: { pos: [4.2, 4.7, 6.2], tgt: [-0.2, 4.4, 1.8] },
  lesson: `<p>节温器是<b>温度驱动的自动阀门</b>（蜡芯热胀冷缩顶开阀盘）——本页核心联动：</p>
<ul><li><b>&lt;76℃</b>：全关 → 小循环（暖机）</li>
<li><b>76~90℃</b>：线性开 → 大小循环混合</li>
<li><b>&gt;90℃</b>：全开 → 大循环全力散热；<b>&gt;92℃</b> 风扇启动</li>
<li><b>&gt;105℃</b>：<span class="hl">开锅告警</span>——立即停车降温，严禁立即开盖</li></ul>
<p>拖动右侧水温滑块：看节温器<b>阀盘位移</b>、冷却液<b>路径分配</b>、风扇启停三样东西一起变。</p>`,
  mount(c) {
    const sT = mkSlider({ label: '冷却液温度', min: 20, max: 120, step: 1, value: sim.coolantT, unit: ' ℃', onInput: (v) => { sim.coolantT = v; computeCooling(); } });
    c.appendChild(sT);
    c.appendChild(mkBtn('看节温器特写', () => { flyTo(VIEW_CAMS['thermostat-near'].pos, VIEW_CAMS['thermostat-near'].tgt); setPicked('thermostat'); }));
    c.appendChild(mkHint('80℃ 看阀盘微开、88℃ 全开大循环、95℃ 风扇转、110℃ 开锅告警——一条滑块四档联动'));
  },
  enter() { computeCooling(); },
  hud(box) {
    const c = hudCard([
      ['水温', 'ct', `${sim.coolantT.toFixed(0)} ℃`],
      ['节温器开度', 'to', '—'],
      ['循环路径', 'fp', '—'],
      ['风扇', 'fn', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const t = sim.coolantT;
    c.ct.innerHTML = `${t.toFixed(0)} ℃${sim.boiling ? ' <span class="ev-bad">开锅!</span>' : t > 92 ? ' <span class="ev-bad">偏热</span>' : ''}`;
    c.to.innerHTML = `${(sim.tstatOpen * 100).toFixed(0)} %${sim.tstatOpen <= 0 ? '（关）' : sim.tstatOpen >= 1 ? '（全开）' : ''}`;
    c.fp.innerHTML = sim.tstatOpen <= 0 ? '<span class="ev-good">小循环</span>' : sim.tstatOpen >= 1 ? '<span class="ev-good">大循环</span>' : '混合';
    c.fn.innerHTML = sim.fanOn ? '<span class="ev-good">运转</span>' : '停';
  },
});

CHAPTERS.push({
  title: '散热器与风扇',
  cam: { pos: [4.6, 4.6, 8.2], tgt: [0, 3.4, 3.0] },
  lesson: `<p><b>散热器</b>（水箱）：扁管+鳍片结构，热水从上水室进、被风扇与行车气流吹冷后从下水室出去。<b>风扇</b>在低速/怠速时补足风量——行车风足够时它是停的。</p>
<ul><li>风扇启停逻辑：&gt;92℃ 启动、&lt;88℃ 停（留回差防频繁启停）</li>
<li>散热器盖是<b>压力阀</b>：系统压力升到限额才开，让冷却液沸点提到 105℃ 以上</li>
<li>膨胀壶补缩：热了多出来的冷却液存壶里，冷了吸回去</li></ul>
<p><span class="hl">拖水温滑块跨过 92℃：看风扇转起来——怠速堵车时它就是救命的。</span></p>`,
  mount(c) {
    const sT = mkSlider({ label: '冷却液温度', min: 20, max: 120, step: 1, value: sim.coolantT, unit: ' ℃', onInput: (v) => { sim.coolantT = v; computeCooling(); } });
    c.appendChild(sT);
    c.appendChild(mkBtn('看散热器特写', () => { flyTo(VIEW_CAMS['radiator-near'].pos, VIEW_CAMS['radiator-near'].tgt); setPicked('radiator'); }));
    c.appendChild(mkHint('散热器盖压力原理：压力越高沸点越高——所以热车绝不能直接开盖'));
  },
  enter() { computeCooling(); },
  hud(box) {
    const c = hudCard([
      ['风扇', 'fn', sim.fanOn ? '运转' : '停'],
      ['启动温度', 'on', '>92℃ 启动 / <88℃ 停'],
      ['盖压沸点', 'bp', '≈105℃+'],
      ['膨胀壶液位', 'tk', `${(P.fillLevel * 100).toFixed(0)} %`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fn.innerHTML = sim.fanOn ? '<span class="ev-good">运转</span>' : '停';
    c.tk.textContent = `${(P.fillLevel * 100).toFixed(0)} %`;
  },
});

/* ============================== 冷却液排气排序练习 ============================== */

const coolantSort = { progress: 0, done: false, lastWrong: null, msg: '按「冷车查液位→排旧液→加新液→开排气螺塞→运转排气→复检补足」顺序点选' };
function sortPick(key) {
  const s = coolantSort;
  const next = SORT_STEPS[s.progress];
  if (!next) return;
  if (key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${next.name} 完成（${s.progress}/${SORT_STEPS.length}）`;
    if (key === 'drain') { P.fillLevel = 0.15; toast('排放旧液：膨胀壶液位下降（回收旧液按规定处置）', 'ok', 2800); }
    if (key === 'fill') { P.fillLevel = 0.85; toast('加注新液至 MAX：乙二醇型防冻液，不可混加不同品牌', 'ok', 2800); }
    if (key === 'bleed') toast('排气螺塞已打开：水套高点空气开始排出', 'ok', 2600);
    if (key === 'run') { P.rpm = 90; sim.coolantT = Math.max(sim.coolantT, 82); computeCooling(); toast('怠速运转排气：暖风出热风、上水管发烫即气泡排净', 'ok', 3200); }
    if (key === 'recheck') { P.fillLevel = 0.8; toast('复检补足：液位回到 MIN~MAX 之间，排气作业完成', 'ok', 3000); }
    if (key === 'check') { sim.coolantT = Math.min(sim.coolantT, 35); computeCooling(); toast('冷车确认：水温已降到安全温度（<40℃）', 'ok', 2600); }
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      s.msg = '✓ 冷却液更换排气全流程顺序正确';
      toast('排气全流程正确：冷车→排旧→加新→开塞→运转→复检', 'ok', 4200);
    } else {
      toast(`${next.name} 完成`, 'ok', 2200);
    }
  } else {
    s.lastWrong = key;
    const w = SORT_STEPS.find((x) => x.key === key);
    s.msg = `✗ 顺序错误：${w ? w.name : key} 不能放在第 ${s.progress + 1} 步——${w ? w.reason : ''}。当前应做：${next.name}`;
    toast('✗ ' + s.msg, 'warn', 4200);
  }
  refreshSortUI();
}
function sortReset() {
  coolantSort.progress = 0; coolantSort.done = false; coolantSort.lastWrong = null;
  coolantSort.msg = '按「冷车查液位→排旧液→加新液→开排气螺塞→运转排气→复检补足」顺序点选';
  refreshSortUI();
}
function refreshSortUI() {
  const boxEl = $('gjSort');
  if (!boxEl) return;
  const s = coolantSort;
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
function shuffledDisplay() {
  let seed = 20261122;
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
  wrap.appendChild(el('div', 'sort-head', `冷却液排气顺序练习 <b>${coolantSort.progress}/${SORT_STEPS.length}</b>`));
  const steps = el('div', 'sort-steps');
  for (const key of shuffledDisplay()) {
    const st = SORT_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', st.name);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const s = coolantSort;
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
  wrap.appendChild(el('div', 'sort-msg' + (coolantSort.lastWrong ? ' bad' : ''), coolantSort.msg));
  return wrap;
}

CHAPTERS.push({
  title: '冷却液更换排气（排序练习）',
  cam: { pos: [-4.2, 4.2, 7.6], tgt: [-0.6, 3.2, 2.0] },
  lesson: `<p>冷却液更换排气六步（对应标准「发动机冷却系统维护」）——<b>与制动排气顺序逻辑不同</b>：制动排气按「远轮→近轮+两人踩踏板」；冷却液排气核心是<b>冷车前提 + 开排气螺塞 + 运转排气</b>：</p>
<ul><li><b>① 冷车查液位</b>：热车开盖会喷烫——冷却液作业铁律</li>
<li><b>② 排旧液 → ③ 加新液 → ④ 开排气螺塞 → ⑤ 怠速运转排气 → ⑥ 复检补足</b></li></ul>
<p><span class="hl">排序练习</span>：六步已打乱，按正确顺序点选，错序即时拦截并给原因。先点「⑤ 运转排气」试试拦截效果。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    c.appendChild(mkBtn('↺ 重排练习', () => sortReset()));
    c.appendChild(mkHint('注意 3D 反馈：排旧液/加新液时膨胀壶液位实时变化'));
  },
  enter() { refreshSortUI(); },
  hud(box) {
    const c = hudCard([
      ['排气进度', 'pg', '0/6'],
      ['膨胀壶液位', 'tk', `${(P.fillLevel * 100).toFixed(0)} %`],
      ['水温', 'ct', `${sim.coolantT.toFixed(0)} ℃`],
      ['作业状态', 'st', coolantSort.done ? '全流程正确' : '进行中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${coolantSort.progress}/6`;
    c.tk.textContent = `${(P.fillLevel * 100).toFixed(0)} %`;
    c.ct.textContent = `${sim.coolantT.toFixed(0)} ℃`;
    c.st.innerHTML = coolantSort.done ? '<span class="ev-good">全流程正确</span>' : '进行中';
  },
});

CHAPTERS.push({
  title: '开锅与水温异常处置',
  cam: { pos: [4.4, 5.4, 8.6], tgt: [0, 3.6, 2.4] },
  lesson: `<p>水温异常两类场景与处置（对应标准「发动机冷却系统故障判断」）：</p>
<ul><li><b>开锅（&gt;105℃）</b>：靠边停车怠速降温或熄火 → <b>严禁立即开盖</b>（系统高温高压）→ 冷车后查液位与漏点 → 补液或求援</li>
<li><b>液位低</b>：膨胀壶低于 MIN——冷车检查，查漏（水管/水泵/散热器）后补同型号液</li></ul>
<p><span class="hl">分支演练：先点「错误示范：热车立即开盖」看喷烫告警，再走正确处置路径。</span></p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先注入开锅工况，再做处置演练。');
    const steps = el('div', 'gj-steps');
    const mk = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        if (key === 'inject-boil') { sim.coolantT = 110; computeCooling(); cap.textContent = '开锅工况已注入：水温 110℃，告警已触发。先试「立即开盖」看后果。'; }
        else if (key === 'open-hot') { setAlarm('喷烫风险：系统内高温高压冷却液会瞬间喷出——热车严禁开盖！正确做法是先停车降温'); cap.innerHTML = '<b style="color:#c96b62">告警：高温高压冷却液喷出烫伤！</b>回到「靠边停车降温」走正确路径。'; }
        else if (key === 'pullover') { P.rpm = 30; sim.coolantT = 96; computeCooling(); clearAlarm(); cap.textContent = '靠边停车怠速降温：水温开始回落（风扇全开辅助散热）。等冷后再查液位。'; }
        else if (key === 'coldcheck') { sim.coolantT = 35; computeCooling(); P.fillLevel = 0.35; cap.textContent = '已冷车开盖检查：膨胀壶液位低于 MIN——沿水管/水泵/散热器查漏点后补液。'; }
        else if (key === 'refill') { P.fillLevel = 0.8; clearAlarm(); cap.innerHTML = '<b style="color:#3fa96f">补液完成：同型号冷却液补到 MIN~MAX 之间。</b>着车复察水温，必要时重复排气流程（第 5 章）。'; }
      });
      steps.appendChild(b);
      return b;
    };
    steps.append(
      mk('⚡ 注入工况：水温冲高开锅', 'inject-boil'),
      mk('✗ 错误示范：热车立即开盖', 'open-hot'),
      mk('✓ 靠边停车怠速降温', 'pullover'),
      mk('✓ 冷车开盖查液位', 'coldcheck'),
      mk('✓ 补液复检', 'refill'),
    );
    c.append(cap, steps, mkHint('处置完成后看 hud：水温回落、液位回到 MIN~MAX'));
  },
  hud(box) {
    const c = hudCard([
      ['水温', 'ct', `${sim.coolantT.toFixed(0)} ℃`],
      ['工况', 'st', sim.boiling ? '<span class="ev-bad">开锅</span>' : sim.coolantT > 92 ? '<span class="ev-bad">偏热</span>' : '正常'],
      ['膨胀壶液位', 'tk', `${(P.fillLevel * 100).toFixed(0)} %`],
      ['处置阶段', 'ph', P.fillLevel >= 0.7 ? '已补液' : '检查中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ct.innerHTML = `${sim.coolantT.toFixed(0)} ℃${sim.boiling ? ' <span class="ev-bad">开锅!</span>' : ''}`;
    c.st.innerHTML = sim.boiling ? '<span class="ev-bad">开锅</span>' : sim.coolantT > 92 ? '<span class="ev-bad">偏热</span>' : '<span class="ev-good">正常</span>';
    c.tk.textContent = `${(P.fillLevel * 100).toFixed(0)} %`;
    c.ph.textContent = P.fillLevel >= 0.7 ? '已补液' : '检查中';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [4.2, 6.6, 10], tgt: [0, 3.6, 0] },
  lesson: `<p>发动机冷却系统检修安全十条（对应标准「发动机检修」作业要求）：</p>
<div class="gj-safe">
<div>检修前<b>熄火拔钥匙</b>，等机件冷却再动手</div>
<div>热车禁开水箱盖，<b>高温冷却液会喷烫</b></div>
<div>冷却液作业<b>必须冷车</b>，液位看膨胀壶 MIN~MAX</div>
<div>运转中<b>远离旋转件</b>（皮带/飞轮/风扇）</div>
<div>不同型号防冻液<b>禁止混加</b>，补液选同规格</div>
<div>排气螺塞排净气泡再收工，防气阻局部过热</div>
<div>开锅先<b>停车降温</b>，严禁立即开盖与泼冷水</div>
<div>断开电瓶负极再做风扇/传感器电气检修</div>
<div>废旧冷却液<b>分类收集</b>，含乙二醇禁倒下水道</div>
<div>修后着车复察水温表，异动立即停机</div>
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
  Object.assign(P, { rpm: 90, coolantT: 88, fillLevel: 0.8 });
  sim.theta = 0; sim.cycles = 0; sim.running = true; sim.rpmVisual = 0;
  sim.coolantT = 88;
  sortReset();
  computeCooling();
  applyKinematics(0);
  closeQuiz();
  toast('已重置：水温/液位/排气练习复位', 'ok');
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
    const key = 'edulab-gjcool-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'radiator-near', 'thermostat-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  sim.running = true;
  sim.theta = Math.PI * 0.7;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { sim.coolantT = 82; }                       // 联动章：大循环开启中（开度~43%）
    if (i === 3) { sim.coolantT = 95; }                       // 散热器章：风扇运转态
    if (i === 4) { sim.coolantT = 32; P.fillLevel = 0.85; coolantSort.progress = 2; } // 排气章：加注后态
    if (i === 5) { sim.coolantT = 110; }                      // 处置章：开锅态
    computeCooling();
    applyKinematics(sim.theta);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    sim.coolantT = 88;
    computeCooling();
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
    stepCoolant(dt);
    stepFan(dt);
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

window.__gjEngineCooling = {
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
  setParams(o) {
    Object.assign(P, o);
    if (o.coolantT !== undefined) { sim.coolantT = o.coolantT; computeCooling(); }
    if (o.fillLevel !== undefined) { const lvl = machine.getObjectByName('tankLevel'); if (lvl) lvl.scale.y = P.fillLevel; }
  },
  setRunning: (v) => { sim.running = !!v; },
  setCoolantT: (t) => { sim.coolantT = t; computeCooling(); },
  stepAngle: (deg) => { sim.theta += (deg * Math.PI) / 180; applyKinematics(sim.theta); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      rpm: P.rpm, running: sim.running,
      coolantT: sim.coolantT,
      tstatOpen: +(sim.tstatOpen * 100).toFixed(0),
      fanOn: sim.fanOn,
      boiling: sim.boiling,
      fillLevel: +(P.fillLevel * 100).toFixed(0),
      sort: { progress: coolantSort.progress, done: coolantSort.done, lastWrong: coolantSort.lastWrong, msg: coolantSort.msg.slice(0, 60), next: SORT_STEPS[coolantSort.progress] ? SORT_STEPS[coolantSort.progress].key : null },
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
  coolingBuild();
  bindParts(machine);
  scene.add(machine);
  sim.running = true;
  computeCooling();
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
  window.__gjEngineCooling.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-engine-cooling] boot failed:', err);
}
