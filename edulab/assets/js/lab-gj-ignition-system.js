/* EduLab · 工匠学院 lab-gj-ignition-system.js — 发动机点火系统三维互动实训（汽车维修工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由涡轮增压系统版复制改编（GJ-05 批）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部+交通运输部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（点火线圈/初级绕组/次级绕组/火花塞/电极间隙/击穿电压/跳火/失火/点火正时）与通用汽车电气教材一致。
   教学核心：点火系统专章（点火线圈剖视+火花塞放大+分电器+蓄电池全链路）——
     电极间隙/线圈初级电流双滑块 → 击穿电压与线圈输出电压读数联动（H-Q 式对比）；
     跳火演示（电极间电弧粒子闪烁动画+火花强度联动）；
     间隙过大失火分支（双向断言：间隙过大/电流不足→失火告警无火花 / 恢复→跳火重建）。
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
const P = { gap: 0.9, primary: 8 };   // 火花塞电极间隙 mm（0.7/0.9/1.1 档）/ 线圈初级电流 A（4~12）

// 击穿电压与线圈输出（教学近似）：breakdown ≈ 6 + gap×12（kV）；output ≈ 8 + primary×1.5（kV）
function calcBreakdown() { return 6 + P.gap * 12; }
function calcOutput() { return 8 + P.primary * 1.5; }
function calcSparkK() { return Math.min(1, calcOutput() / Math.max(calcBreakdown(), 1)) * (P.primary / 12); }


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
  { key: 'manifold', name: '发动机缸体（示意）', anchor: [-5.2, 3.4, 0], desc: '火花塞安装在缸盖上的安装基体：点火系统的最终作用对象就是缸内混合气。' },
  { key: 'turbine', name: '火花塞（放大剖面）', anchor: [-2.2, 3.2, 0], desc: '把高压电引入燃烧室：中心电极与侧电极之间跳火点燃混合气——电极间隙是点火系的关键参数。' },
  { key: 'shaft', name: '高压线（中央高压电缆）', anchor: [0, 3.2, 0], desc: '把线圈次级上万伏高压送到火花塞：耐压硅胶护套，接触不良会漏电失火。' },
  { key: 'compressor', name: '点火线圈（剖视）', anchor: [2.2, 3.2, 0], desc: '初级绕组通电储能、断电瞬间互感出上万伏次级高压——匝数比约 1:100。' },
  { key: 'intercooler', name: '蓄电池（12V 电源）', anchor: [5.0, 3.2, 0], desc: '点火系与整车电器的电源：初级电流由它提供，电压不足会削弱跳火能量。' },
  { key: 'wastegate', name: '点火控制模块（ECU 功率级）', anchor: [-2.2, 4.6, 0.6], desc: '按发动机转速与曲轴位置切断/导通初级电流——断电瞬间即跳火时刻（点火正时的执行者）。' },
  { key: 'oilfeed', name: '低压线束', anchor: [0.6, 4.3, 0], desc: '12V 低压电路：给线圈初级供电——线束接触电阻大会削弱初级电流。' },
  { key: 'oildrain', name: '接地线（搭铁）', anchor: [0.3, 2.2, 0], desc: '整车单线制回路：搭铁不良是电气故障高发点。' },
  { key: 'airfilter', name: '点火开关', anchor: [4.9, 4.4, 0], desc: '点火系总开关：ON 档给点火模块与线圈初级供电。' },
  { key: 'intake', name: '分电器（有分电器式示意）', anchor: [6.4, 3.2, -0.6], desc: '按点火顺序把高压电分配到各缸火花塞（老式车型）；本页聚焦单缸独立点火原理。' },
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
let sparkLight, sparkArc;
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
  g.add(bakedMesh(runners, CM.crankCase()));
  const coll = mesh(cyl(0.24, 0.24, 1.6, 16), CM.crankCase(), { p: [-5.0, 3.3, 0], r: [0, 0, Math.PI / 2], cast: true });
  g.add(coll);
  const link = mesh(cyl(0.24, 0.24, 2.4, 16), CM.crankCase(), { p: [-3.7, 3.24, 0], r: [0.06, 0, Math.PI / 2], cast: true });
  g.add(link);
  const volute = mesh(new THREE.TorusGeometry(0.58, 0.26, 14, 36), stdMat(0xe8e4da, 0.35, 0.05), { p: [TURB_X, SHAFT_Y + 0.4, 0], r: [Math.PI / 2, 0, 0], cast: true });
  g.add(volute);
  machine.add(g);

  turbineWheel = new THREE.Group();
  turbineWheel.name = 'part-turbine';
  turbineWheel.position.set(TURB_X, SHAFT_Y, 0);
  // 火花塞剖面（放大模型）：瓷绝缘体白柱 + 金属六角壳 + 螺纹段 + 中心电极杆
  turbineWheel.add(bakedMesh([
    [cyl(0.16, 0.19, 0.9, 20), 0, 0.72, 0],                       // 瓷绝缘体（上部）
    [cyl(0.24, 0.24, 0.34, 6), 0, 0.16, 0],                       // 六角金属壳
    [cyl(0.18, 0.18, 0.42, 20), 0, -0.16, 0],                     // 螺纹段
    [cyl(0.1, 0.1, 0.16, 16), 0, -0.44, 0],                       // 端子
  ], stdMat(0xe8e4da, 0.35, 0.05)));
  turbineWheel.add(bakedMesh([
    [cyl(0.21, 0.21, 0.62, 20), 0, 0.42, 0],
  ], CM.motor()));
  // 中心电极（细杆，向下伸出）+ 侧电极（L 形钩，从壳体弯下）
  turbineWheel.add(mesh(cyl(0.028, 0.028, 0.5, 10), stdMat(0xd8dade, 0.3, 0.85), { p: [0, -0.56, 0] }));
  turbineWheel.add(bakedMesh([
    [box(0.07, 0.34, 0.05), 0.1, -0.44, 0],
    [box(0.07, 0.05, 0.05), 0.045, -0.6, 0],
  ], stdMat(0xd8dade, 0.3, 0.85)));
  machine.add(turbineWheel);
  // 电弧光源（跳火时点亮，位于电极间隙处）
  sparkLight = new THREE.PointLight(0x9fd4ff, 0, 3.5, 2);
  sparkLight.position.set(TURB_X, SHAFT_Y - 0.62, 0);
  scene.add(sparkLight);
  machine.add(mesh(cyl(0.2, 0.2, 1.2, 14), CM.pipe(), { p: [TURB_X - 1.0, SHAFT_Y + 0.7, 0], r: [0, 0, Math.PI / 2 - 0.4], cast: true }));
}

/* 压气机侧：叶轮 + 扩压壳 + 空滤 */
function compressorBuild() {
  const g = partGroup('compressor');
  const volute = mesh(new THREE.TorusGeometry(0.58, 0.22, 14, 36), new THREE.MeshPhysicalMaterial({ color: 0x2e5f9f, roughness: 0.3, transparent: true, opacity: 0.32, depthWrite: false }), { p: [COMP_X, SHAFT_Y, 0], r: [Math.PI / 2, 0, 0], cast: true });
  g.add(volute);
  machine.add(g);
  compressorWheel = new THREE.Group();
  compressorWheel.name = 'part-compressor';
  compressorWheel.position.set(COMP_X, SHAFT_Y, 0);
  // 点火线圈剖视：铁芯 + 次级绕组（细密铜环带）+ 初级绕组（粗铝环带）
  compressorWheel.add(mesh(cyl(0.1, 0.1, 1.3, 16), stdMat(0x8a5a3a, 0.5, 0.3), { p: [0, 0, 0], cast: true }));
  const sec = [], pri = [];
  for (let i = 0; i < 14; i++) sec.push([new THREE.TorusGeometry(0.24, 0.022, 8, 22), 0, -0.58 + i * 0.085, 0, Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) pri.push([new THREE.TorusGeometry(0.3, 0.045, 8, 22), 0, -0.4 + i * 0.11, 0, Math.PI / 2, 0, 0]);
  compressorWheel.add(bakedMesh(sec, stdMat(0xc98a3a, 0.4, 0.5)));
  compressorWheel.add(bakedMesh(pri, stdMat(0xa8b2ba, 0.4, 0.6)));
  compressorWheel.add(bakedMesh([
    [cyl(0.34, 0.34, 1.5, 24, true), 0, 0, 0],
  ], new THREE.MeshPhysicalMaterial({ color: 0x2e3a46, roughness: 0.35, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })));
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
  ic.add(mesh(box(0.6, 1.0, 1.5), stdMat(0x1e242a, 0.5, 0.3), { p: [5.0, SHAFT_Y, 0], cast: true }));
  ic.add(bakedMesh([
    [cyl(0.06, 0.06, 0.12, 12), 4.75, SHAFT_Y + 0.56, 0.3],
    [cyl(0.06, 0.06, 0.12, 12), 5.25, SHAFT_Y + 0.56, 0.3],
  ], stdMat(0xc44238, 0.4, 0.4)));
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
    oilDots.push({ a: rnd() * Math.PI * 2, y: SHAFT_Y - 0.58, x0: TURB_X, v: 2 + rnd() * 3 });
  }
}


/* 电弧光条（中心电极→侧电极的跳火弧光） */
function arcBuild() {
  sparkArc = mesh(cyl(0.02, 0.02, 0.16, 8), new THREE.MeshBasicMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.8 }), { p: [TURB_X + 0.05, SHAFT_Y - 0.6, 0], r: [0, 0, 0.3] });
  sparkArc.visible = false;
  machine.add(sparkArc);
}

/* ============================== 运动学引擎 ============================== */

const sim = {
  alarm: null,
  running: true,       // 发动机运转（点火持续触发）
  spark: false,        // 当前跳火
  misfire: false,      // 失火（间隙过大/电流不足）
  breakdown: 0,        // 击穿电压读数 kV
  output: 0,           // 线圈输出电压 kV
  arcT: 0,             // 电弧动画相位
  sparksFired: 0,      // 跳火计数
};

/* 点火状态机：间隙/电流 → 击穿电压 vs 线圈输出 → 跳火/失火；电弧粒子闪烁 */
function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }
function stepIgnition(dt) {
  sim.breakdown = +calcBreakdown().toFixed(1);
  sim.output = +calcOutput().toFixed(1);
  const prevMis = sim.misfire;
  sim.misfire = sim.running && sim.breakdown > sim.output;
  const prevSpark = sim.spark;
  sim.spark = sim.running && !sim.misfire;
  sim.arcT += dt;
  // 失火/恢复告警（双向）
  if (sim.misfire && !prevMis) {
    setAlarm(`失火！击穿电压 ${sim.breakdown.toFixed(1)} kV 超过线圈输出 ${sim.output.toFixed(1)} kV——电极间隙过大或初级电流不足，火花塞无法跳火，混合气未被点燃`);
  } else if (!sim.misfire && prevMis) {
    clearAlarm();
    toast(`跳火恢复：线圈输出 ${sim.output.toFixed(1)} kV ≥ 击穿电压 ${sim.breakdown.toFixed(1)} kV——火花塞正常跳火`, 'ok', 3400);
  }
  // 跳火计数（上升沿）
  if (sim.spark && !prevSpark) sim.sparksFired += 1;
  // 电弧粒子（跳火时电极间隙闪烁；失火时消散）
  if (oilInst) {
    const dummy = new THREE.Object3D();
    let k = 0;
    for (const d of oilDots) {
      if (sim.spark) {
        d.a += d.v * dt * 3;
        dummy.position.set(TURB_X + (Math.random() - 0.5) * 0.14, SHAFT_Y - 0.58 + (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1);
        dummy.scale.setScalar(0.5 + Math.abs(Math.sin(sim.arcT * 40 + d.a)) * 0.8);
      } else {
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.001);
      }
      dummy.updateMatrix();
      oilInst.setMatrixAt(k++, dummy.matrix);
    }
    oilInst.instanceMatrix.needsUpdate = true;
  }
  // 电弧光条（电极间隙斜杆，跳火闪烁；颜色蓝白）
  if (sparkArc) {
    sparkArc.visible = sim.spark;
    const k2 = 0.55 + Math.abs(Math.sin(sim.arcT * 40)) * 0.45;
    sparkArc.material.opacity = k2 * 0.9;
    sparkLight.intensity = sim.spark ? 2.2 * k2 + 0.6 : 0;
  }
  // 点火模块信号杆（运转时按触发节奏摆动）
  const sig = sim.running ? Math.abs(Math.sin(sim.arcT * 6)) : 0;
  if (wgRod) wgRod.scale.y = 1 - sig * 0.3;
  if (wgLever) wgLever.rotation.z = -sig * 0.4;
}

/* 发动机运转/停止（点火持续触发开关） */
function toggleRun() {
  sim.running = !sim.running;
  toast(sim.running ? '发动机运转：点火模块按正时持续触发跳火' : '发动机停止：跳火停止', sim.running ? 'ok' : '');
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
  'piston-near': { pos: [3.6, 4.5, 3.4], tgt: [2.2, 3.2, 0] },      // 线圈特写
  'valve-near': { pos: [-3.3, 4.2, 3.0], tgt: [-2.2, 3.0, 0] },    // 火花塞特写
  'crank-near': { pos: [-3.1, 3.1, 2.3], tgt: [-2.2, 2.55, 0] },    // 电极间隙特写
  'belt-near': { pos: [7.2, 4.2, 2.6], tgt: [6.4, 3.2, -0.5] },    // 分电器特写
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
  { q: '点火线圈把 12V 低压变成上万伏高压，靠的是？', opts: ['初级绕组断电瞬间的互感升压（匝数比约 1:100）', '电容放电直接升压', '蓄电池串联', '发动机机械增压'], correct: 0, why: '初级通电储能（磁场），断电瞬间磁场快速衰减——在匝数比 1:100 的次级绕组感应出上万伏（本页剖视可见初级粗环带在外、次级细环带在内）。' },
  { q: '火花塞电极间隙越大，需要的击穿电压？', opts: ['越高（间隙大电场强度减弱，需更高电压击穿）', '越低', '不变', '先低后高再低'], correct: 0, why: '间隙越大电场越弱，击穿混合气需要的电压越高——本页拉间隙滑块（0.7→1.1mm）看击穿电压读数上升（6+gap×12 kV 教学式）。' },
  { q: '「失火」是指？', opts: ['火花塞没能跳火，混合气未被点燃', '发动机飞车', '机油泄漏', '水温过高'], correct: 0, why: '失火=该缸没有点燃：线圈输出电压低于击穿电压（间隙过大/初级电流不足/高压线漏电）——未燃混合气排入排气会导致尾气超标与催化器损坏。' },
  { q: '电极间隙过大导致失火，最直接的修复措施是？', opts: ['按规格校准间隙（如 0.9mm）并检查初级电流', '直接换发动机', '把间隙调到 2mm 更好', '提高油耗'], correct: 0, why: '用塞尺测量并按厂规校准间隙（本页 0.7/0.9/1.1 三档），同时检查初级电流（接线/点火模块）——两者共同决定能否可靠跳火。' },
  { q: '初级电流越大，跳火能量？', opts: ['越大（磁场储能 E=½LI²，火花更强劲）', '越小', '不变', '先大后小'], correct: 0, why: '线圈储能与初级电流平方成正比：电流大→断电瞬间次级电压高、火花强——但电流过大线圈发热，需在可靠跳火与发热间平衡（本页电流滑块联动）。' },
  { q: '点火正时是指？', opts: ['按曲轴位置在正确时刻触发跳火（通常压缩上止点前）', '火花塞拧紧力矩', '更换火花塞的周期', '高压线颜色顺序'], correct: 0, why: '跳火时刻太早易爆震、太晚功率损失——ECU 按曲轴/凸轮轴位置信号在压缩上止点前某曲轴转角触发（本页点火模块信号杆示意该触发节奏）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '线圈原理、间隙与击穿电压、失火判断都过关，可以上手点火诊断了。' : '回看第 3/5 章：击穿电压与线圈输出的博弈是点火诊断的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·涡轮增压系统情境） ============================== */

/* ============================== 章节（7 章·点火系统情境） ============================== */

CHAPTERS.push({
  title: '点火系统组成',
  cam: { pos: [-3.4, 5.2, 7.4], tgt: [0, 3.2, 0] },
  lesson: `<p>点火系统四件套：</p>
<ul><li><b>点火线圈</b>（右侧剖视）：初级通电储能、断电瞬间互感出上万伏高压（匝数比约 1:100）</li>
<li><b>高压线</b>：把次级高压送到火花塞（中央红色电缆）</li>
<li><b>火花塞</b>（左侧放大剖面）：中心/侧电极之间跳火点燃混合气</li>
<li><b>点火模块与蓄电池</b>：按正时切断初级电流（跳火时刻的指挥者）与 12V 供电</li></ul>
<p class="hl">核心参数一对：电极间隙（mm）决定「需要多少电压击穿」，初级电流决定「线圈能给多少电压」——失火就发生在这对供需失衡时。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认四件套，点击部件看说明；启动发动机看电弧跳火'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['发动机', 'rn', sim.running ? '运转' : '停'],
      ['间隙', 'gp', `${P.gap.toFixed(1)} mm`],
      ['击穿电压', 'bk', `${sim.breakdown.toFixed(1)} kV`],
      ['状态', 'st', sim.misfire ? '失火' : (sim.spark ? '跳火' : '待机')],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rn.innerHTML = sim.running ? '<span class="ev-good">运转</span>' : '停';
    c.gp.textContent = `${P.gap.toFixed(1)} mm`;
    c.bk.textContent = `${sim.breakdown.toFixed(1)} kV`;
    c.st.innerHTML = sim.misfire ? '<span class="ev-bad">失火</span>' : (sim.spark ? '<span class="ev-good">跳火</span>' : '待机');
  },
});

CHAPTERS.push({
  title: '点火线圈与高压电产生',
  cam: { pos: [4.4, 5.0, 4.2], tgt: [2.2, 3.2, 0] },
  lesson: `<p><b>互感升压</b>两步走：</p>
<ul><li><b>储能</b>：初级绕组通电（本页初级电流 4~12A），电流在铁芯磁场中储能 E=½LI²</li>
<li><b>释放</b>：点火模块切断初级电流——磁场快速衰减，次级绕组（匝数比约 1:100）感应出上万伏</li></ul>
<p>剖视三层：<span class="hl">中心铁芯、次级细绕组（内层铜色）、初级粗绕组（外层银色）</span>。输出电压 ≈ 8 + 初级电流×1.5（kV 教学式）——电流越大输出越高。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '线圈初级电流', min: 4, max: 12, step: 1, value: P.primary, unit: ' A', onInput: (v) => { P.primary = v; } }));
    c.appendChild(mkBtn('看线圈剖视特写', () => { flyTo(VIEW_CAMS['compressor-near'].pos, VIEW_CAMS['compressor-near'].tgt); setPicked('compressor'); }));
    c.appendChild(mkHint('拉电流滑块看「输出电压」读数变化——它是跳火的供给侧'));
  },
  hud(box) {
    const c = hudCard([
      ['初级电流', 'pc', `${P.primary.toFixed(0)} A`],
      ['线圈输出', 'op', `${sim.output.toFixed(1)} kV`],
      ['击穿需求', 'bk', `${sim.breakdown.toFixed(1)} kV`],
      ['供需', 'ud', sim.output >= sim.breakdown ? '满足' : '不足'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pc.textContent = `${P.primary.toFixed(0)} A`;
    c.op.textContent = `${sim.output.toFixed(1)} kV`;
    c.bk.textContent = `${sim.breakdown.toFixed(1)} kV`;
    c.ud.innerHTML = sim.output >= sim.breakdown ? '<span class="ev-good">满足</span>' : '<span class="ev-bad">不足</span>';
  },
});

CHAPTERS.push({
  title: '火花塞与电极间隙（核心）',
  cam: { pos: [-4.4, 5.0, 4.2], tgt: [-2.2, 3.1, 0] },
  lesson: `<p><b>击穿电压</b> ≈ 6 + 间隙×12（kV 教学式）：间隙越大、电场越弱，击穿混合气要的电压越高。</p>
<ul><li><b>0.7mm</b>：14.4 kV——间隙小易跳火，但火花弱（积碳敏感）</li>
<li><b>0.9mm</b>：16.8 kV——出厂标准位（本页默认）</li>
<li><b>1.1mm</b>：19.2 kV——要求线圈输出更高，否则失火</li></ul>
<p>拉「电极间隙」滑块看击穿电压读数上升；配合电流滑块对比「供需」。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '电极间隙', min: 0.7, max: 1.1, step: 0.1, value: P.gap, unit: ' mm', onInput: (v) => { P.gap = v; } }));
    c.appendChild(mkBtn('看火花塞特写', () => { flyTo(VIEW_CAMS['turbine-near'].pos, VIEW_CAMS['turbine-near'].tgt); setPicked('turbine'); }));
    c.appendChild(mkHint('间隙滑块是供给侧的对手——供需失衡即失火'));
  },
  hud(box) {
    const c = hudCard([
      ['间隙', 'gp', `${P.gap.toFixed(1)} mm`],
      ['击穿需求', 'bk', `${sim.breakdown.toFixed(1)} kV`],
      ['线圈输出', 'op', `${sim.output.toFixed(1)} kV`],
      ['跳火', 'sp', sim.spark ? '是' : '否'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.gp.textContent = `${P.gap.toFixed(1)} mm`;
    c.bk.textContent = `${sim.breakdown.toFixed(1)} kV`;
    c.op.textContent = `${sim.output.toFixed(1)} kV`;
    c.sp.innerHTML = sim.spark ? '<span class="ev-good">跳火</span>' : '<span class="ev-bad">未跳火</span>';
  },
});

CHAPTERS.push({
  title: '跳火演示与火花强度',
  cam: { pos: [-3.0, 4.6, 3.6], tgt: [-2.2, 3.0, 0] },
  lesson: `<p><b>跳火瞬间</b>：线圈高压击穿电极间隙——电弧（蓝白弧光+火花粒子）点燃混合气。火花强度由线圈储能决定（E=½LI²）。</p>
<p>拉「初级电流」滑块：<span class="hl">电流大→电弧更亮、跳火更可靠；电流小→火花弱，遇到大间隙就失火</span>。跳火计数器记录触发次数。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '线圈初级电流', min: 4, max: 12, step: 1, value: P.primary, unit: ' A', onInput: (v) => { P.primary = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('▶ 运转/停止', () => toggleRun(), true),
    );
    c.appendChild(row);
    c.appendChild(mkHint('看电极间隙的蓝白电弧闪烁与跳火计数'));
  },
  hud(box) {
    const c = hudCard([
      ['跳火', 'sp', sim.spark ? '跳火中' : '未跳火'],
      ['初级电流', 'pc', `${P.primary.toFixed(0)} A`],
      ['火花强度', 'sk', `${(Math.min(1, sim.output / Math.max(sim.breakdown, 1)) * (P.primary / 12) * 100).toFixed(0)} %`],
      ['跳火计数', 'cn', `${sim.sparksFired} 次`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.sp.innerHTML = sim.spark ? '<span class="ev-good">跳火中</span>' : '<span class="ev-bad">未跳火</span>';
    c.pc.textContent = `${P.primary.toFixed(0)} A`;
    c.sk.textContent = `${(Math.min(1, sim.output / Math.max(sim.breakdown, 1)) * (P.primary / 12) * 100).toFixed(0)} %`;
    c.cn.textContent = `${sim.sparksFired} 次`;
  },
});

CHAPTERS.push({
  title: '失火分支（双向）',
  cam: { pos: [-2.8, 4.4, 3.2], tgt: [-2.2, 3.0, 0] },
  lesson: `<p><b>失火链路</b>：间隙过大/初级电流不足 → 线圈输出 < 击穿电压 → 电极间无法建弧 → 混合气未点燃。</p>
<p>后果：未燃混合气排入排气——尾气 HC 超标、催化器过热损坏；动力明显抖动下降。</p>
<p class="hl">双向练习：拉间隙到 1.1mm+电流 6A（供需失衡失火）→ 恢复 0.9mm/8A（跳火重建告警清除）。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '正常：输出 ≥ 击穿需求——稳定跳火。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkSlider({ label: '电极间隙', min: 0.7, max: 1.1, step: 0.1, value: P.gap, unit: ' mm', onInput: (v) => { P.gap = v; } }));
    c.appendChild(mkSlider({ label: '线圈初级电流', min: 4, max: 12, step: 1, value: P.primary, unit: ' A', onInput: (v) => { P.primary = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('失火演示（1.1mm/6A）', () => { P.gap = 1.1; P.primary = 6; }, true),
      mkBtn('恢复规范（0.9mm/8A）', () => { P.gap = 0.9; P.primary = 8; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('看「供需」读数与电弧的生灭——诊断口诀：先量间隙、再测初级'));
  },
  hud(box) {
    const c = hudCard([
      ['线圈输出', 'op', `${sim.output.toFixed(1)} kV`],
      ['击穿需求', 'bk', `${sim.breakdown.toFixed(1)} kV`],
      ['状态', 'st', sim.misfire ? '失火' : (sim.spark ? '跳火' : '待机')],
      ['告警', 'al', sim.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.op.textContent = `${sim.output.toFixed(1)} kV`;
    c.bk.textContent = `${sim.breakdown.toFixed(1)} kV`;
    c.st.innerHTML = sim.misfire ? '<span class="ev-bad">失火</span>' : (sim.spark ? '<span class="ev-good">跳火</span>' : '待机');
    c.al.innerHTML = sim.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '点火正时与分电器',
  cam: { pos: [7.6, 4.8, 3.6], tgt: [6.4, 3.2, -0.5] },
  lesson: `<p><b>点火正时</b>：跳火时刻要在压缩上止点前某一曲轴转角（太早爆震、太晚无力）。</p>
<ul><li><b>老式</b>：分电器按点火顺序把高压分配到各缸（右侧部件）</li>
<li><b>现代</b>：ECU 按曲轴/凸轮轴位置信号直接控制各缸独立点火（本页点火模块信号杆即其示意）</li>
<li><b>正时错误</b>：爆震（早）/ 排温升高无力（晚）</li></ul>
<p class="hl">本页信号杆的摆动节奏就是「按正时切断初级」的示意——每次摆动对应一次跳火。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看分电器', () => { flyTo([8.2, 4.4, 2.6], [6.4, 3.2, -0.5]); setPicked('intake'); }));
    c.appendChild(mkBtn('看点火模块', () => { flyTo([-1.8, 5.6, 2.4], [-2.2, 4.6, 0.5]); setPicked('wastegate'); }));
  },
  hud(box) {
    const c = hudCard([
      ['运转', 'rn', sim.running ? '运转' : '停'],
      ['点火信号', 'sg', sim.running ? '按正时触发' : '停'],
      ['跳火计数', 'cn', `${sim.sparksFired} 次`],
      ['失火', 'mf', sim.misfire ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rn.innerHTML = sim.running ? '<span class="ev-good">运转</span>' : '停';
    c.sg.textContent = sim.running ? '按正时触发' : '停';
    c.cn.textContent = `${sim.sparksFired} 次`;
    c.mf.innerHTML = sim.misfire ? '<span class="ev-bad">有失火</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-2.0, 6.2, 10.4], tgt: [0.5, 3.4, 0] },
  lesson: `<p>点火系统作业安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>点火开关 ON 档<b>禁止拔插高压线</b>（上万伏触电）</div>
<div>运转中<b>禁止用火花塞试火靠近燃油</b></div>
<div>测间隙用<b>塞尺</b>，校准用专用工具勿撬侧电极根部</div>
<div>高压线<b>按缸序插回</b>，插到底听见卡扣</div>
<div>线圈<b>断电后放电</b>再拆装（残余高压）</div>
<div>火花塞<b>按热值规格</b>更换，勿混用</div>
<div>点火正时<b>按厂规曲轴转角</b>校准</div>
<div>漏电高压线<b>整根更换</b>，勿绝缘胶带缠裹</div>
<div>ECU 供电<b>极性防反接</b>，防烧模块</div>
<div>失火故障<b>先诊断后换件</b>，记录故障码</div>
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

function resetAll() {
  Object.assign(P, { gap: 0.9, primary: 8 });
  sim.running = true; sim.spark = false; sim.misfire = false;
  sim.breakdown = 0; sim.output = 0; sim.sparksFired = 0;
  clearAlarm();
  closeQuiz();
  stepIgnition(0.001);
  toast('已重置：标准间隙 0.9mm、初级电流 8A、跳火恢复', 'ok');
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
    const key = 'edulab-gjign-acc-' + acc.dataset.acc;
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
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { sim.running = true; }
    if (i === 3) { P.gap = 1.1; P.primary = 6; }   // 间隙章：大间隙低压临界
    if (i === 4) { P.gap = 0.9; P.primary = 12; }  // 跳火章：强火花态
    if (i === 5) { P.gap = 1.1; P.primary = 6; }   // 失火分支章：失火定格
    stepIgnition(0.05);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    stepIgnition(0.001);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  camera.lookAt(controls.target);
  controls.update();
  window.__gjIgnitionSystem.ready = true;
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
    stepIgnition(dt);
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

window.__gjIgnitionSystem = {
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
  toggleRun, setRunning: (v) => { sim.running = !!v; },
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
    getState() {
    return {
      chapter: currentCh + 1,
      gap: P.gap, primary: P.primary,
      breakdown: sim.breakdown, output: sim.output,
      spark: sim.spark, misfire: sim.misfire,
      running: sim.running, sparksFired: sim.sparksFired,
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
  arcBuild();
  bindParts(machine);
  scene.add(machine);
  sim.running = true;
  stepIgnition(0.05);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjIgnitionSystem.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-turbo-system] boot failed:', err);
}
