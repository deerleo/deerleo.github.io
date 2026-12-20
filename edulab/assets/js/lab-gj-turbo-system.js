/* EduLab · 工匠学院 lab-gj-turbo-system.js — 废气涡轮增压系统三维互动实训（汽车维修工方向·柴油机）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由发动机构造版复制改编（GJ-04 批）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部+交通运输部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（废气涡轮增压器/压气机叶轮/涡轮叶轮/中间冷却器/旁通阀 wastegate/浮油膜轴承/
     涡轮迟滞/增压压力）与通用涡轮增压教材一致。
   教学核心：涡轮增压系统专章（排气歧管→涡轮叶轮→同轴→压气机叶轮→中冷器→进气歧管全链路）——
     转速滑块 → 增压压力读数 + 旁通阀开度联动（超压→旁通阀推杆开启动画）；
     机油供油/回油回路可视化（轴承浮油膜粒子示意）；
     机油压力不足故障分支（双向断言：缺油→轴承磨损告警+叶轮抖动 / 压力正常→浮油膜稳定）。
   教学参数：涡轮转速 20~160 krpm 滑块；增压压力 ≈1.0+(rpm/160)²×1.3 bar；旁通阈值 1.2 bar；
     机油压力正常 3.0~5.0 bar，<2.0 bar 触发缺油磨损（教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 涡轮增压系统布局基准（单位 1u≈0.1m）
const SHAFT_Y = 3.2;            // 涡轮轴中心高
const TURB_X = -2.2;            // 涡轮侧（废气端）x
const COMP_X = 2.2;             // 压气机侧（进气端）x
const BOOST_MAX = 1.2;          // 旁通阀开启阈值 bar
const OIL_OK_LO = 2.0;          // 机油压力下限 bar（低于=缺油磨损）

// 用户参数：涡轮转速 krpm / 机油压力 bar
const P = { rpm: 90, oilPress: 3.5 };

// 增压压力与旁通开度（教学近似：boost ≈ 1.0+(rpm/160)²×1.3）
function calcBoost() { return 1.0 + Math.pow(P.rpm / 160, 2) * 1.3; }
function calcWgOpen() { return THREE.MathUtils.clamp((calcBoost() - BOOST_MAX) / 0.5, 0, 1); }
function oilLow() { return P.oilPress < OIL_OK_LO; }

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
  pipeSteam: () => stdMat(0xb04a38, 0.42, 0.35),   // 排气高温管（红热）
  pipeWater: () => stdMat(0x3a72b8, 0.42, 0.35),   // 增压/水管（蓝）
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),          // 通用管
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  motor: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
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
  { key: 'manifold', name: '排气歧管', anchor: [-5.2, 3.4, 0], desc: '汇集各缸高温废气引入涡轮：废气是增压系统的能量来源，温度可达 700°C 以上。' },
  { key: 'turbine', name: '涡轮叶轮（废气侧）', anchor: [-2.2, 3.2, 0], desc: '废气推动的径流式叶轮：把废气能量变成轴旋转——涡轮侧工作温度极高（红热示意）。' },
  { key: 'shaft', name: '涡轮轴（同轴）', anchor: [0, 3.2, 0], desc: '连接涡轮与压气机的全浮动轴承轴：转速可达 160krpm，靠机油浮油膜支承。' },
  { key: 'compressor', name: '压气机叶轮（进气侧）', anchor: [2.2, 3.2, 0], desc: '与涡轮同轴同转速：把空气压缩后送入中冷器——增压压力的来源。' },
  { key: 'intercooler', name: '中冷器（中间冷却器）', anchor: [5.0, 3.2, 0], desc: '冷却压缩后的热空气：空气降温→密度增大→进气量更多，还能防爆震。' },
  { key: 'wastegate', name: '旁通阀（wastegate）', anchor: [-2.2, 4.6, 0.6], desc: '增压超压时打开，让废气绕过涡轮直接排走——增压压力的执行保护器，推杆开度随压力联动。' },
  { key: 'oilfeed', name: '机油供油管', anchor: [0.6, 4.3, 0], desc: '向中央轴承供高压机油：轴承在油膜上「全浮动」——油膜是唯一的支承与降温手段。' },
  { key: 'oildrain', name: '机油回油管', anchor: [0.3, 2.2, 0], desc: '轴承座回油靠重力流回油底壳——回油不畅会漏油。' },
  { key: 'airfilter', name: '空气滤清器', anchor: [4.9, 4.4, 0], desc: '压气机进气的前置过滤：异物吸入叶轮会打坏叶片。' },
  { key: 'intake', name: '进气歧管', anchor: [6.4, 3.2, -0.6], desc: '中冷后的增压空气分配到各缸——进气密度增大，发动机功率提升。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 场景建模（涡轮增压系统） ============================== */

const machine = new THREE.Group();
let turbineWheel, compressorWheel, shaftGroup, wgRod, wgLever;
let oilDots = [], oilInst = null;
let rngSeed = 20261121;
function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return (rngSeed - 1) / 2147483646; }

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(38, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.04, 0.01, 14), i * 2.0, 0.02, 0]);
  scene.add(groundDisc, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.3 })));
  const stand = bakedMesh([
    [box(11, 0.3, 3.2), 0, 0.15, 0],
    [box(10.6, 0.16, 3.0), 0, 0.36, 0],
  ], CM.crankCase());
  scene.add(stand);
}

/* 涡轮侧：排气歧管 + 蜗壳 + 涡轮叶轮（红热） */
function turbineBuild() {
  const g = partGroup('turbine');
  const runners = [];
  [[-6.6, 3.9], [-6.6, 3.5], [-6.6, 3.1], [-6.6, 2.7]].forEach(([mx, my]) => {
    runners.push([cyl(0.17, 0.17, 1.4, 16), mx, my, 0, 0, Math.PI / 2, 0]);
  });
  g.add(bakedMesh(runners, CM.pipeSteam()));
  const coll = mesh(cyl(0.24, 0.24, 1.6, 16), CM.pipeSteam(), { p: [-5.0, 3.3, 0], r: [0, 0, Math.PI / 2], cast: true });
  g.add(coll);
  const link = mesh(cyl(0.24, 0.24, 2.4, 16), CM.pipeSteam(), { p: [-3.7, 3.24, 0], r: [0.06, 0, Math.PI / 2], cast: true });
  g.add(link);
  const volute = mesh(new THREE.TorusGeometry(0.58, 0.26, 14, 36), CM.pipeSteam(), { p: [TURB_X, SHAFT_Y, 0], r: [Math.PI / 2, 0, 0], cast: true });
  g.add(volute);
  machine.add(g);

  turbineWheel = new THREE.Group();
  turbineWheel.name = 'part-turbine';
  turbineWheel.position.set(TURB_X, SHAFT_Y, 0);
  turbineWheel.add(mesh(cyl(0.14, 0.14, 0.3, 20), CM.crank(), { cast: true }));
  const tBlades = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    tBlades.push([box(0.04, 0.44, 0.2), Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28, 0, -a + 0.5, 0]);
  }
  turbineWheel.add(bakedMesh(tBlades, CM.pipeSteam()));
  machine.add(turbineWheel);
  machine.add(mesh(cyl(0.2, 0.2, 1.2, 14), CM.pipe(), { p: [TURB_X - 1.0, SHAFT_Y + 0.7, 0], r: [0, 0, Math.PI / 2 - 0.4], cast: true }));
}

/* 压气机侧：叶轮 + 扩压壳 + 空滤 */
function compressorBuild() {
  const g = partGroup('compressor');
  const volute = mesh(new THREE.TorusGeometry(0.55, 0.24, 14, 36), CM.motor(), { p: [COMP_X, SHAFT_Y, 0], r: [Math.PI / 2, 0, 0], cast: true });
  g.add(volute);
  machine.add(g);
  compressorWheel = new THREE.Group();
  compressorWheel.name = 'part-compressor';
  compressorWheel.position.set(COMP_X, SHAFT_Y, 0);
  compressorWheel.add(mesh(cyl(0.13, 0.13, 0.28, 20), CM.steel(), { cast: true }));
  const cBlades = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    cBlades.push([box(0.035, 0.42, 0.18), Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26, 0, -a - 0.6, 0]);
  }
  compressorWheel.add(bakedMesh(cBlades, CM.steel()));
  machine.add(compressorWheel);
  const af = partGroup('airfilter');
  af.add(mesh(cyl(0.55, 0.62, 0.8, 28), CM.motor(), { p: [4.9, 4.4, 0], cast: true }));
  af.add(mesh(cyl(0.24, 0.24, 0.9, 14), CM.pipe(), { p: [3.9, 4.0, 0], r: [0.5, 0, Math.PI / 2], cast: true }));
  machine.add(af);
}

/* 中央轴+轴承座+中冷器+进气歧管+旁通阀+机油回路 */
function auxBuild() {
  const sg = partGroup('shaft');
  shaftGroup = new THREE.Group();
  shaftGroup.position.set(0, SHAFT_Y, 0);
  shaftGroup.add(mesh(cyl(0.09, 0.09, 4.3, 14), CM.steel(), { r: [0, 0, Math.PI / 2] }));
  sg.add(shaftGroup);
  sg.add(mesh(box(0.6, 0.85, 0.6), CM.crankCase(), { p: [0, SHAFT_Y, 0], cast: true }));
  sg.add(mesh(cyl(0.19, 0.19, 0.1, 18), CM.brass(), { p: [0, SHAFT_Y - 0.34, 0] }));
  machine.add(sg);
  sg.add(mesh(box(0.4, SHAFT_Y - 0.5, 0.4), CM.crankCase(), { p: [0, (SHAFT_Y - 0.5) / 2 + 0.4, 0], cast: true }));

  const ic = partGroup('intercooler');
  ic.add(mesh(box(0.5, 1.15, 2.0), CM.motor(), { p: [5.0, SHAFT_Y, 0], cast: true }));
  const fins = [];
  for (let i = 0; i < 12; i++) {
    fins.push([box(0.54, 0.03, 1.95), 5.0, SHAFT_Y - 0.55 + i * 0.1, 0]);
  }
  ic.add(bakedMesh(fins, CM.steelDark()));
  ic.add(mesh(cyl(0.16, 0.16, 1.6, 12), CM.pipeWater(), { p: [3.9, SHAFT_Y + 0.4, 0], r: [0, 0, Math.PI / 2], cast: true }));
  ic.add(mesh(cyl(0.16, 0.16, 1.2, 12), CM.pipeWater(), { p: [6.1, SHAFT_Y, 0], r: [0, 0, Math.PI / 2], cast: true }));
  machine.add(ic);
  const im = partGroup('intake');
  im.add(mesh(cyl(0.22, 0.22, 1.6, 16), CM.pipeWater(), { p: [7.3, SHAFT_Y, -0.3], r: [0.35, 0, Math.PI / 2], cast: true }));
  machine.add(im);

  const wg = partGroup('wastegate');
  wg.add(mesh(cyl(0.3, 0.3, 0.5, 18), CM.pipeSteam(), { p: [TURB_X + 0.4, SHAFT_Y + 1.1, 0.35], cast: true }));
  wg.add(mesh(cyl(0.38, 0.38, 0.35, 22), CM.motor(), { p: [TURB_X + 0.4, SHAFT_Y + 1.9, 0.35], cast: true }));
  wgLever = mesh(box(0.06, 0.7, 0.06), CM.steel(), { p: [TURB_X + 0.4, SHAFT_Y + 1.5, 0.35] });
  wg.add(wgLever);
  wgRod = mesh(cyl(0.035, 0.035, 0.62, 10), CM.steel(), { p: [TURB_X + 0.4, SHAFT_Y + 1.45, 0.35] });
  wgRod.name = 'wg-rod';
  wg.add(wgRod);
  machine.add(wg);

  const of = partGroup('oilfeed');
  of.add(mesh(cyl(0.09, 0.09, 1.9, 12), CM.pipeWater(), { p: [0.62, SHAFT_Y + 0.85, 0], cast: true }));
  of.add(mesh(cyl(0.11, 0.11, 0.12, 12), CM.brass(), { p: [0.62, SHAFT_Y + 1.82, 0] }));
  machine.add(of);
  const od = partGroup('oildrain');
  od.add(mesh(cyl(0.12, 0.12, 1.7, 12), CM.pipe(), { p: [0.3, SHAFT_Y - 0.95, 0], cast: true }));
  machine.add(od);
}

/* 机油浮油膜粒子（轴承座内环绕轴的油膜点，缺油时消散） */
function oilBuild() {
  oilInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), CM.oil(), 26);
  oilInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  oilInst.frustumCulled = false;
  scene.add(oilInst);
  for (let i = 0; i < 26; i++) {
    oilDots.push({ a: rnd() * Math.PI * 2, y: SHAFT_Y + (rnd() - 0.5) * 0.5, x0: (rnd() - 0.5) * 0.7, v: 2 + rnd() * 3 });
  }
}


/* ============================== 运动学引擎 ============================== */

const sim = {
  alarm: null,
  rpmVisual: 0,        // 视觉转速（krpm）
  shaftAngle: 0,       // 轴旋转角
  running: true,
  wear: 0,             // 轴承磨损累积 0..1
  oilFailing: false,
  jitter: 0,           // 缺油抖动相位
};

/* 涡轮状态机：转速/增压/旁通/缺油磨损 */
function stepEngine(dt) {
  const target = sim.running ? P.rpm / 25 : 0; // 视觉角速度（krpm→rad/s 压缩）
  sim.rpmVisual += (target - sim.rpmVisual) * Math.min(1, dt * 1.6);
  sim.shaftAngle += sim.rpmVisual * dt;
  if (shaftGroup) shaftGroup.rotation.y = -sim.shaftAngle;
  if (turbineWheel) turbineWheel.rotation.y = -sim.shaftAngle;
  if (compressorWheel) compressorWheel.rotation.y = -sim.shaftAngle;
  // 缺油判定与磨损累积
  if (oilLow() && sim.rpmVisual > 1) {
    sim.wear = Math.min(1, sim.wear + dt * 0.12);
    sim.jitter += dt * 30;
    if (sim.wear > 0.35 && !sim.oilFailing) {
      sim.oilFailing = true;
      setAlarm(`机油压力仅 ${P.oilPress.toFixed(1)} bar——浮油膜破裂，涡轮轴承磨损加剧（叶轮抖动可见）！`);
    }
  } else {
    sim.wear = Math.max(0, sim.wear - dt * 0.05);
    if (sim.wear < 0.1 && sim.oilFailing) {
      sim.oilFailing = false;
      clearAlarm();
      toast('机油压力恢复：浮油膜重建，轴承运转恢复平稳', 'ok', 3600);
    }
  }
  // 缺油抖动（叶轮径向抖动）
  const jitter = sim.oilFailing ? Math.sin(sim.jitter * 4) * 0.02 * sim.wear : 0;
  if (turbineWheel) turbineWheel.position.x = TURB_X + jitter;
  if (compressorWheel) compressorWheel.position.x = COMP_X - jitter;
  // 旁通阀推杆动画
  const wgOpen = calcWgOpen();
  if (wgRod) wgRod.scale.y = 1 - wgOpen * 0.4;
  if (wgLever) wgLever.rotation.z = -wgOpen * 0.5;
  // 油膜粒子
  stepOil(dt);
}

/* 机油浮油膜粒子（正常时绕轴环绕，缺油时消散） */
function stepOil(dt) {
  if (!oilInst) return;
  const dummy = new THREE.Object3D();
  const on = !sim.oilFailing;
  let k = 0;
  for (const d of oilDots) {
    if (on) {
      d.a += d.v * dt;
      dummy.position.set(d.x0 + Math.sin(d.a * 0.7) * 0.06, d.y, Math.cos(d.a) * 0.2);
      dummy.scale.setScalar(0.9);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    oilInst.setMatrixAt(k++, dummy.matrix);
  }
  oilInst.instanceMatrix.needsUpdate = true;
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
    if (key === 'turbine') v.set(TURB_X, SHAFT_Y + 1.1, 0);
    if (key === 'compressor') v.set(COMP_X, SHAFT_Y + 1.1, 0);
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
  { q: '废气涡轮增压器的工作能量来自？', opts: ['发动机的废气热能与排气压力', '电瓶电力', '发动机机油压力', '曲轴直接机械驱动'], correct: 0, why: '高温废气推动涡轮叶轮旋转，同轴带动压气机压缩进气——它是「吃废气」的能量回收装置，不消耗发动机有效功（比机械增压效率高）。' },
  { q: '压气机出来的压缩空气为什么要经过中冷器？', opts: ['降温增密：空气冷了密度大，进气量更多且防爆震', '让空气更干净', '给空气加湿', '降低排气噪音'], correct: 0, why: '压缩会升温（压缩热），热空气密度小充气量打折扣且易爆震——中冷器把增压空气降下来，密度增大、动力提升更安全（本页第 3 章）。' },
  { q: '旁通阀（wastegate）打开时会发生什么？', opts: ['部分废气绕过涡轮直接排走，限制增压压力继续升高', '给涡轮加机油', '切断压气机进气', '打开中冷器风扇'], correct: 0, why: '增压压力超过阈值（本页 1.2 bar）时旁通阀开度联动开大，废气绕流——涡轮卸载，增压压力不再上升（第 4 章推杆动画可见）。' },
  { q: '涡轮轴承为什么必须用机油「全浮动」润滑？', opts: ['转速极高（十万转级），刚性接触会瞬间烧毁轴承', '为了静音', '省轴承成本', '防止叶轮共振'], correct: 0, why: '涡轮轴工作转速达十万转级，靠压力机油在轴与轴承间形成浮油膜支承——油膜既是润滑也是降温介质，断油几十秒就能烧轴（第 5 章分支）。' },
  { q: '机油压力不足继续运转涡轮，最直接的后果是？', opts: ['浮油膜破裂、轴承磨损烧蚀', '增压压力升高', '中冷器堵塞', '没有影响'], correct: 0, why: '油压低→油膜承载不足→轴与轴承干摩擦，几十秒内磨损烧蚀（本页缺油分支可见叶轮抖动与磨损告警）——涡轮异响前必查机油。' },
  { q: '急踩油门后增压压力要过一小会儿才上来，这个现象叫？', opts: ['涡轮迟滞（turbo lag）', '爆震', '排温过高', '机油稀释'], correct: 0, why: '涡轮转速建立需要废气能量累积，低速大负荷瞬间响应滞后——这就是涡轮迟滞；旁通阀与变截面涡轮（VGT）都是为缓解它设计的。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '增压、中冷、旁通、润滑四关都过了，可以上增压器台架了。' : '回看第 3/5 章：中冷与浮油膜润滑是涡轮的保命知识。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·涡轮增压系统情境） ============================== */

CHAPTERS.push({
  title: '涡轮增压系统组成',
  cam: { pos: [6.0, 6.2, 10.2], tgt: [0, 3.4, 0] },
  lesson: `<p>废气涡轮增压系统全链路：<b>排气歧管（废气）→ 涡轮叶轮 → 同轴 → 压气机叶轮 → 中冷器 → 进气歧管（增压空气）</b>，旁通阀负责超压保护，机油回路负责轴承润滑。</p>
<p>看布局：<span class="hl">左红（废气高温侧）右蓝（进气冷却侧）</span>——同轴两端，废气能量驱动压气机压缩进气。</p>
<p>点击部件看名称与功能；「模型标签」一键标注 10 个部件。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角看全链路布局，左废气右进气'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    const sR = mkSlider({ label: '涡轮转速', min: 20, max: 160, step: 5, value: P.rpm, unit: ' krpm', onInput: (v) => { P.rpm = v; } });
    c.appendChild(sR);
  },
  hud(box) {
    const c = hudCard([
      ['涡轮转速', 'rpm', `${P.rpm} krpm`],
      ['增压压力', 'bo', `${calcBoost().toFixed(2)} bar`],
      ['旁通阀开度', 'wg', `${Math.round(calcWgOpen() * 100)}%`],
      ['机油压力', 'op', `${P.oilPress.toFixed(1)} bar`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rpm.textContent = `${P.rpm} krpm`;
    c.bo.textContent = `${calcBoost().toFixed(2)} bar`;
    c.wg.textContent = `${Math.round(calcWgOpen() * 100)}%`;
    c.op.innerHTML = oilLow() ? `<span class="ev-bad">${P.oilPress.toFixed(1)} bar 偏低</span>` : `<span class="ev-good">${P.oilPress.toFixed(1)} bar</span>`;
  },
});

CHAPTERS.push({
  title: '涡轮与压气机（同轴双叶轮）',
  cam: { pos: [2.6, 4.8, 4.4], tgt: [0, 3.2, 0] },
  lesson: `<p>增压器的核心是<b>一根轴两颗叶轮</b>：废气侧涡轮叶轮（径流式，红热高温）与进气侧压气机叶轮（离心式）同轴同转速。</p>
<ul><li>废气推涡轮 → 轴转 → 压气机把空气甩出去增压</li>
<li>涡轮侧工作温度 700°C+（本页红热示意），轴承靠全浮油膜</li>
<li>转速可达 <b>160 krpm</b>——比发动机转速高一个数量级</li></ul>
<p>拖动转速滑块看叶轮加速：两颗叶轮完全同步。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '涡轮转速', min: 20, max: 160, step: 5, value: P.rpm, unit: ' krpm', onInput: (v) => { P.rpm = v; } }));
    c.appendChild(mkBtn('看涡轮叶轮特写', () => { flyTo([-1.2, 4.2, 2.4], [-2.2, 3.2, 0]); setPicked('turbine'); }));
    c.appendChild(mkBtn('看压气机叶轮特写', () => { flyTo([1.2, 4.2, 2.4], [2.2, 3.2, 0]); setPicked('compressor'); }));
  },
  hud(box) {
    const c = hudCard([
      ['涡轮侧温度', 'tt', '≈700°C（红热）'],
      ['同轴转速', 'sp', `${P.rpm} krpm`],
      ['轴承形式', 'bd', '全浮油膜'],
      ['叶轮直径', 'wd', '≈50~70 mm'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '中冷器：降温增密',
  cam: { pos: [6.2, 4.4, 5.4], tgt: [5.0, 3.2, 0] },
  lesson: `<p>空气被压缩后会升温（压缩热），<b>热空气密度小、充气效率低且易爆震</b>。中冷器像小散热器：增压空气穿过散热翅片降温后再进歧管。</p>
<ul><li>进气温度每降 10°C，密度约增 3%——同样增压压力下充气量更多</li>
<li>进气温度高还会提高爆震倾向（柴油机为工作粗暴）</li></ul>
<p>看翅片阵列：增压空气走箱内，外部气流掠过翅片带走热量。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看中冷器特写', () => { flyTo([6.2, 4.0, 3.0], [5.0, 3.2, 0]); setPicked('intercooler'); }));
    c.appendChild(mkHint('中冷器堵塞/漏气是增压不足的常见原因——巡检要查进出气温差'));
  },
  hud(box) {
    const c = hudCard([
      ['增压空气温度', 'at', '≈90~110°C 未中冷'],
      ['中冷后温度', 'ac', '≈45~60°C'],
      ['密度增益', 'dg', '≈+15~25%'],
      ['中冷方式', 'ct', '风冷（空-空中冷）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '旁通阀与增压压力保护',
  cam: { pos: [-2.2, 5.0, 4.4], tgt: [-2.0, 4.0, 0.2] },
  lesson: `<p>增压压力随转速平方上升，失控会超压爆发动机。<b>旁通阀（wastegate）</b>是增压压力的执行保护器：</p>
<ul><li>压力低于阈值（本页 1.2 bar）→ 旁通阀关闭，全部废气驱动涡轮</li>
<li>压力超阈值 → <b>推杆伸出、阀开启</b>，部分废气绕过涡轮排走 → 增压不再上升</li></ul>
<p>把转速拉到 130 krpm 以上（增压超 1.2 bar）——看推杆伸出动画与开度读数联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '涡轮转速', min: 20, max: 160, step: 5, value: P.rpm, unit: ' krpm', onInput: (v) => { P.rpm = v; } }));
    c.appendChild(mkBtn('看旁通阀特写', () => { flyTo([-1.4, 5.2, 3.0], [-1.8, 4.4, 0.35]); setPicked('wastegate'); }));
    c.appendChild(mkHint('推杆伸出量 = 旁通开度：这是增压压力的「泄压安全阀」'));
  },
  hud(box) {
    const c = hudCard([
      ['增压压力', 'bo', `${calcBoost().toFixed(2)} bar`],
      ['旁通阈值', 'th', `${BOOST_MAX} bar`],
      ['旁通开度', 'wg', `${Math.round(calcWgOpen() * 100)}%`],
      ['阀状态', 'vs', calcWgOpen() > 0.02 ? '开启卸压' : '关闭'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bo.innerHTML = `${calcBoost().toFixed(2)} bar${calcBoost() > BOOST_MAX ? ' <span class="ev-bad">超阈值</span>' : ''}`;
    c.wg.textContent = `${Math.round(calcWgOpen() * 100)}%`;
    c.vs.innerHTML = calcWgOpen() > 0.02 ? '<span class="ev-good">开启卸压</span>' : '关闭';
  },
});

CHAPTERS.push({
  title: '机油润滑与浮油膜（分支）',
  cam: { pos: [0.6, 4.6, 3.4], tgt: [0.4, 3.4, 0] },
  lesson: `<p>涡轮轴十万转级转速，轴承靠<b>压力机油全浮油膜</b>支承：轴完全「漂」在油膜上，油膜同时承担润滑与散热。</p>
<p class="hl">故障分支</p>：机油压力 <2 bar（缺油/油路堵塞）→ 浮油膜破裂 → 轴承干摩擦磨损加剧。
<p>双向实验：把机油压力拉到 1.5 bar 看油膜消散+叶轮抖动+磨损告警；再恢复 3.5 bar 看油膜重建。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '机油压力正常（≥2 bar）：油膜稳定环绕轴承。');
    cap.id = 'gjOilCap';
    c.append(cap);
    c.appendChild(mkSlider({ label: '机油压力', min: 0.5, max: 6, step: 0.5, value: P.oilPress, unit: ' bar', fmt: (v) => v.toFixed(1), onInput: (v) => { P.oilPress = v; } }));
    c.appendChild(mkBtn('看轴承座特写', () => { flyTo([1.4, 4.4, 2.2], [0, 3.2, 0]); setPicked('shaft'); }));
    c.appendChild(mkHint('缺油分支：油膜粒子消散、叶轮径向抖动、磨损告警——恢复压力全部复原'));
  },
  hud(box) {
    const c = hudCard([
      ['机油压力', 'op', `${P.oilPress.toFixed(1)} bar`],
      ['浮油膜', 'fm', oilLow() ? '破裂' : '稳定'],
      ['磨损累积', 'wr', `${Math.round(sim.wear * 100)}%`],
      ['轴承状态', 'bd', oilLow() ? '干摩擦' : '全浮动'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.op.innerHTML = oilLow() ? `<span class="ev-bad">${P.oilPress.toFixed(1)} bar</span>` : `<span class="ev-good">${P.oilPress.toFixed(1)} bar</span>`;
    c.fm.innerHTML = oilLow() ? '<span class="ev-bad">破裂</span>' : '<span class="ev-good">稳定</span>';
    c.wr.innerHTML = sim.wear > 0.3 ? `<span class="ev-bad">${Math.round(sim.wear * 100)}%</span>` : `${Math.round(sim.wear * 100)}%`;
    c.bd.innerHTML = oilLow() ? '<span class="ev-bad">干摩擦</span>' : '<span class="ev-good">全浮动</span>';
  },
});

CHAPTERS.push({
  title: '转速-增压联动实操',
  cam: { pos: [5.6, 5.6, 9.0], tgt: [0.5, 3.4, 0] },
  lesson: `<p>把全链路跑起来：拉转速滑块 → 叶轮加速 → 增压压力按平方上升 → 过 1.2 bar 旁通阀开 → 压力封顶。</p>
<ul><li>读数联动：转速/增压/旁通开度/机油压力四表同屏</li>
<li>涡轮迟滞：转速建立需要时间——急加速瞬间增压滞后就是这个原理</li>
<li>故障联动：缺油状态下高转速磨损累积飞快</li></ul>
<p class="hl">综合实验：160krpm+缺油=最恶劣工况；90krpm+3.5bar=健康工况。</p>`,
  mount(c) {
    const sR = mkSlider({ label: '涡轮转速', min: 20, max: 160, step: 5, value: P.rpm, unit: ' krpm', onInput: (v) => { P.rpm = v; } });
    c.appendChild(sR);
    const sO = mkSlider({ label: '机油压力', min: 0.5, max: 6, step: 0.5, value: P.oilPress, unit: ' bar', fmt: (v) => v.toFixed(1), onInput: (v) => { P.oilPress = v; } });
    c.appendChild(sO);
    c.appendChild(mkWideBtn('暂停 / 继续运转', () => { sim.running = !sim.running; }));
    c.appendChild(mkHint('观察：转速↑→增压↑→旁通开度↑；缺油+高转=磨损告警'));
  },
  hud(box) {
    const c = hudCard([
      ['涡轮转速', 'rpm', `${P.rpm} krpm`],
      ['增压压力', 'bo', `${calcBoost().toFixed(2)} bar`],
      ['旁通开度', 'wg', `${Math.round(calcWgOpen() * 100)}%`],
      ['磨损累积', 'wr', `${Math.round(sim.wear * 100)}%`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bo.innerHTML = `${calcBoost().toFixed(2)} bar${calcBoost() > BOOST_MAX ? ' <span class="ev-bad">旁通卸压中</span>' : ''}`;
    c.wr.innerHTML = sim.wear > 0.3 ? `<span class="ev-bad">${Math.round(sim.wear * 100)}%</span>` : `${Math.round(sim.wear * 100)}%`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [4.2, 6.6, 10], tgt: [0, 3.4, 0] },
  lesson: `<p>涡轮增压系统检修安全十条（对应标准「发动机检修」作业要求）：</p>
<div class="gj-safe">
<div>停机后<b>待涡轮冷却</b>再拆解（壳体余温可烫伤）</div>
<div>运转中<b>远离叶轮与排气管</b>（高温+高速旋转件）</div>
<div>机油压力报警<b>立即停机</b>，禁止继续运转</div>
<div>检查回油管<b>是否通畅</b>，回油不畅会漏油</div>
<div>拆装叶轮<b>禁止磕碰</b>，叶片微小变形即失衡</div>
<div>旁通阀推杆<b>行程定期检查</b>，卡滞会超压</div>
<div>进气管路<b>卡箍全部锁紧</b>，防增压空气泄漏</div>
<div>冷机检查机油<b>液位与品质</b>，按里程更换</div>
<div>中冷器翅片<b>清理积尘</b>，保证冷却效率</div>
<div>异响/烟色异常<b>立即停机</b>查增压管路</div>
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
function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* （机油尺检查已由机油压力监控取代） */

/* ============================== 顶栏工具与重置 ============================== */

function resetAll() {
  Object.assign(P, { rpm: 90, oilPress: 3.5 });
  sim.rpmVisual = 0; sim.shaftAngle = 0; sim.running = true; sim.wear = 0; sim.oilFailing = false;
  clearAlarm();
  closeQuiz();
  toast('已重置：转速/机油压力复位、磨损清零', 'ok');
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
    const key = 'edulab-gjts-acc-' + acc.dataset.acc;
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
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 1) { sim.shaftAngle = 0.9; P.rpm = Math.max(P.rpm, 90); }
    if (i === 3) { P.rpm = 145; }   // 旁通章：超压态（推杆伸出）
    if (i === 4) { P.oilPress = 1.0; sim.wear = 0.6; sim.oilFailing = true; } // 缺油分支：磨损态
    stepEngine(0.05);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    if (SHOT === 'piston-near') sim.shaftAngle = 1.6;
    if (SHOT === 'valve-near') sim.shaftAngle = 2.4;
    if (SHOT === 'crank-near') sim.shaftAngle = 0.9;
    stepEngine(0.05);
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

window.__gjTurboSystem = {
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
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      rpm: P.rpm, running: sim.running,
      boost: +calcBoost().toFixed(2),
      wgOpen: +calcWgOpen().toFixed(2),
      oilPress: P.oilPress, oilLow: oilLow(),
      wear: +(sim.wear * 100).toFixed(0),
      oilFailing: sim.oilFailing,
      alarm: sim.alarm,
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
  turbineBuild();
  compressorBuild();
  auxBuild();
  oilBuild();
  bindParts(machine);
  scene.add(machine);
  sim.running = true;
  stepEngine(0.05);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjTurboSystem.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-turbo-system] boot failed:', err);
}
