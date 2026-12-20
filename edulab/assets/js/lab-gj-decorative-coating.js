/* EduLab · 工匠学院 lab-gj-decorative-coating.js — 内墙面艺术涂装三维互动实训（装饰装修工·艺术涂装师方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-20 masonry 骨架上整编，场景为内墙面涂装重建）。
   培训依据：《装饰装修工（艺术涂装师）国家职业技能标准》（2025 年版·试行）职业编码 6-29-04-01（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「清除涂装面基层灰尘」「基层的平整度和垂直度检查」「批刮、打磨
     基层腻子」「平面刷涂、滚涂」层级，不编造条目号；术语（基层/腻子/底漆/面漆/滚涂/流挂/橘皮/涂布量）为涂装通用术语。
   教学核心：内墙面涂层剖视（基层墙+腻子层+底漆层+面漆层四层剖视）+ 滚涂轨迹动画（滚筒沿墙面运动+漆膜生长）+
     涂布量/环境湿度 → 流挂/橘皮缺陷联动（涂布过量+高湿 → 流挂告警；滚速不当 → 橘皮，双向冒烟断言）+
     涂装工序排序（基层清理→腻子批刮打磨→底漆→面漆，错序拦截）。
   教学参数：涂布量 80~200 g/m²（面漆推荐 120~150）；环境湿度 30~85 %RH（施工上限 75）；
     流挂阈值：涂布量 >160 且湿度 >75 触发流挂；橘皮：滚涂速率档不当（快速干皮）触发。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
// 艺术涂装教学基准（教学口径）
const SPEC = {
  spreadMin: 80, spreadMax: 200, spreadNom: 130, // 涂布量 g/m²
  humMax: 75,                                     // 施工湿度上限 %RH
  sagThresh: 160,                                 // 流挂阈值涂布量
};

const P = { spread: 130, humid: 55, rollerFast: false, layer: 0 }; // 涂布量 / 湿度 / 快滚注入 / 当前涂层序

// 缺陷判定：涂布量 >160 且湿度 >75 → 流挂；快滚 → 橘皮
const sagAlarm = () => P.spread > SPEC.sagThresh && P.humid > SPEC.humMax;
const orangePeel = () => P.rollerFast;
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
  scene.fog = new THREE.Fog(0x141a20, 40, 95);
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
  brick: () => new THREE.MeshStandardMaterial({ color: 0xb2603f, roughness: 0.82, metalness: 0.02 }),
  brickDing: () => new THREE.MeshStandardMaterial({ color: 0xa75838, roughness: 0.84, metalness: 0.02 }),
  brickCut: () => new THREE.MeshStandardMaterial({ color: 0xc97a55, roughness: 0.9, metalness: 0.02 }),
  mortar: () => stdMat(0x59514a, 0.94, 0.02),   // 砂浆/灰缝
  bed: () => stdMat(0x6a6e72, 0.9, 0.05),       // 混凝土垫层
  ground: () => stdMat(0x2b3239, 0.95, 0.04),
  wood: () => stdMat(0x9a6b3f, 0.72, 0.04),     // 皮数杆木杆
  woodDark: () => stdMat(0x6e4a2a, 0.68, 0.05),
  steel: () => stdMat(0xb7bcc2, 0.32, 0.82),    // 靠尺金属面
  steelDark: () => stdMat(0x4b535b, 0.5, 0.6),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  blade: () => stdMat(0xc4cad0, 0.28, 0.85),    // 大铲钢刃
  plasticTub: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.46, metalness: 0.08, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  lineNylon: () => new THREE.MeshBasicMaterial({ color: 0xf2c14e }),
  chalk: () => new THREE.MeshBasicMaterial({ color: 0x8e2f3a }),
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'wallbase', name: '基层墙体（剖视）', anchor: [-2, 8, -2.4], desc: '涂装面基层：施工前清除灰尘油污、检查平整度与垂直度（标准「能清除涂装面基层」「基层的平整度和垂直度」）。' },
  { key: 'putty', name: '腻子层（批刮打磨）', anchor: [-2, 9.5, -2.0], desc: '批刮基层腻子并打磨（标准「能批刮、打磨基层腻子」）：平整基层为底漆面漆提供基础。' },
  { key: 'primer', name: '底漆层', anchor: [-2, 10.5, -1.6], desc: '底漆封闭基层增强面漆附着：底漆未干透就上面漆会返底发花。' },
  { key: 'topcoat', name: '面漆层（艺术涂装）', anchor: [-2, 11.5, -1.2], desc: '面漆艺术涂装（平面刷涂、滚涂，标准 2.2.3）：涂布量与手法决定最终质感。' },
  { key: 'roller', name: '滚筒（滚涂辊）', anchor: [4, 11.5, 1.5], desc: '滚涂辊具：蘸漆均匀、滚涂走位「W 形」——快滚干皮易橘皮（本页分支演示）。' },
  { key: 'tray', name: '涂料托盘', anchor: [7, 1.6, 2.2], desc: '涂料托盘：滚筒蘸漆刮匀——蘸漆过多直接导致涂布量超标流挂。' },
  { key: 'sagdemo', name: '流挂缺陷样板', anchor: [-7.5, 6, 1.5], desc: '流挂缺陷样板：涂布过量+高湿环境漆膜下坠成泪痕状——「涂布量」超标的第一缺陷。' },
  { key: 'orangedemo', name: '橘皮缺陷样板', anchor: [-4.5, 4.5, 1.5], desc: '橘皮缺陷样板：快滚/干皮滚涂表面呈橘皮纹——手法不当典型缺陷。' },
  { key: 'hygro', name: '温湿度计', anchor: [9, 9, 1.5], desc: '环境温湿度计：湿度 >75 %RH 施工易流挂发白——施工环境检查项。' },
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
function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

/* ============================== 内墙面涂装工位建模 ============================== */

let rollerMesh = null, rollerT = 0, filmMesh = null, sagStreak = [], rollerGroup = null;
let kilnDummy = null;
const EXPLODE = [];
let explodeK = 0, explodeTarget = 0;
const SPLIT_Y = 10;

function registerExplode() {}
function applyExplode() { explodeK = explodeTarget; }

/* 涂装工位材质（独立表） */
const CME = {
  brick: () => stdMat(0x8a7a68, 0.85, 0.02),
  putty: () => stdMat(0xe8e4da, 0.9, 0.0),
  primer: () => stdMat(0xd8d4c8, 0.75, 0.0),
  top: () => new THREE.MeshPhysicalMaterial({ color: 0xbfd4e2, roughness: 0.25, clearcoat: 0.55, clearcoatRoughness: 0.25 }),
  roller: () => stdMat(0xd9a13c, 0.5, 0.05),
  rollerCore: () => stdMat(0x39434d, 0.5, 0.4),
  tray: () => stdMat(0x6a7480, 0.6, 0.2),
  paint: () => new THREE.MeshPhysicalMaterial({ color: 0xbfd4e2, roughness: 0.3, clearcoat: 0.4 }),
  sag: () => stdMat(0x8fb4c8, 0.45, 0.0),
  orange: () => stdMat(0xa8b8a0, 0.8, 0.0),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
  steelDark: () => stdMat(0x39434d, 0.55, 0.4),
  red: () => stdMat(0xb8433a, 0.5, 0.25),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(40, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 基层墙体（砖砌+剖视） */
function wallBaseBuild() {
  const g = partGroup('wallbase');
  g.add(mesh(box(16, 14, 1.6), CME.brick(), { p: [0, 7, -2.4], recv: true }));
  // 砖缝示意
  const lines = [];
  for (let y = 2; y < 14; y += 1.6) lines.push([box(16, 0.1, 0.05), 0, y, -1.58]);
  g.add(bakedMesh(lines, CME.steelDark()));
}

/* 四层剖视（腻子/底漆/面漆三层叠加在墙面前） */
function layersBuild() {
  const g1 = partGroup('putty');
  g1.add(mesh(box(15.4, 13.4, 0.22), CME.putty(), { p: [0, 7, -1.45], recv: true }));
  const g2 = partGroup('primer');
  g2.add(mesh(box(14.8, 12.8, 0.14), CME.primer(), { p: [0, 7, -1.28] }));
  const g3 = partGroup('topcoat');
  filmMesh = mesh(box(14.2, 12.2, 0.1), CME.top(), { p: [0, 7, -1.14] });
  filmMesh.visible = false;
  g3.add(filmMesh);
}

/* 滚筒（辊架+滚轮，滚涂动画本体） */
function rollerBuild() {
  const g = partGroup('roller');
  rollerGroup = new THREE.Group();
  const roll = mesh(cyl(0.55, 0.55, 3.2, 18), CME.roller(), { r: [Math.PI / 2, 0, 0] });
  rollerGroup.add(roll);
  rollerGroup.add(mesh(box(0.12, 0.12, 1.2), CME.rollerCore(), { p: [0.7, 0.55, 0], r: [0, 0.3, 0] }));
  rollerGroup.add(mesh(box(0.14, 1.6, 0.14), CME.rollerCore(), { p: [1.05, 1.2, 0], r: [0, 0, -0.25] }));
  rollerGroup.position.set(4, 11.5, 1.0);
  rollerGroup.rotation.y = -0.25;
  g.add(rollerGroup);
}

/* 涂料托盘 */
function trayBuild() {
  const g = partGroup('tray');
  g.add(mesh(box(3.4, 0.5, 2.4), CME.tray(), { p: [0, 0.25, 0], cast: true }));
  g.add(mesh(box(2.6, 0.16, 1.7), CME.paint(), { p: [-0.3, 0.5, 0] }));
  g.add(mesh(box(0.9, 0.22, 1.7), CME.steelDark(), { p: [1.1, 0.55, 0] })); // 刮匀斜坡
  g.position.set(7, 1.4, 2.2);
}

/* 缺陷样板 ×2（流挂/橘皮） */
function demoBuild() {
  const g1 = partGroup('sagdemo');
  g1.add(mesh(box(2.6, 3.6, 0.24), CME.putty(), { p: [0, 1.8, 0], cast: true }));
  for (let i = 0; i < 4; i++) sagStreak.push(mesh(box(0.28, 1.6 - i * 0.15, 0.1), CME.sag(), { p: [-0.9 + i * 0.6, 2.2 - i * 0.1, 0.16] }));
  for (const st of sagStreak) g1.add(st);
  g1.position.set(-7.5, 4.2, 1.5);
  g1.rotation.y = 0.35;
  const g2 = partGroup('orangedemo');
  g2.add(mesh(box(2.4, 2.8, 0.24), CME.putty(), { p: [0, 1.4, 0], cast: true }));
  const bumps = [];
  for (let i = 0; i < 24; i++) bumps.push([new THREE.SphereGeometry(0.14, 8, 6), -0.9 + (i % 6) * 0.36, 0.5 + Math.floor(i / 6) * 0.45, 0.14]);
  g2.add(bakedMesh(bumps, CME.orange()));
  g2.position.set(-4.5, 3.1, 1.5);
  g2.rotation.y = 0.2;
}

/* 温湿度计 */
function hygroBuild() {
  const g = partGroup('hygro');
  g.add(mesh(box(1.6, 2.4, 0.35), CME.white(), { p: [0, 0, 0], cast: true }));
  g.add(mesh(box(1.1, 0.9, 0.1), CME.steelDark(), { p: [0, 0.5, 0.2] }));
  g.add(mesh(box(1.1, 0.7, 0.1), CME.rollerCore(), { p: [0, -0.45, 0.2] }));
  g.position.set(9, 9, 1.4);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与涂装动态 ============================== */

const state = {
  alarm: null,
  rolling: false,       // 滚涂进行
  rollerX: -5.5, rollerDir: 1,
  paintedRows: 0,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按涂装工序依次点选步骤（基层清理 → 批刮腻子 → 打磨 → 底漆 → 面漆滚涂）' },
  temp: 24, press: null, running2: false, runW: 0, cleaned: false,
  _lv: 0,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 缺陷联动（工单双向落点） */
function applyDefects() {
  const sag = sagAlarm();
  const op = orangePeel();
  // 面漆膜状态：正常/流挂/橘皮
  if (filmMesh && filmMesh.visible) {
    filmMesh.material = sag ? CME.sag() : op ? CME.orange() : CME.top();
  }
  // 缺陷样板高亮
  for (const st of sagStreak) st.material = sag ? CME.red() : CME.sag();
  if (sag) setAlarm(`流挂告警：涂布量 ${P.spread} g/m² 超标且湿度 ${P.humid}%RH >75%——漆膜下坠成泪痕状`);
  else if (op) setAlarm('橘皮告警：滚涂速率过快漆面干皮——表面呈橘皮纹，改慢滚匀速走位');
  else if (!state.sort.lastWrong) clearAlarm();
  hudRefresh();
}

/* 滚涂动画 */
function rollPaint(b) {
  state.rolling = !!b;
  filmMesh.visible = true;
}

function stepCoat(dt) {
  if (state.rolling && rollerGroup) {
    state.rollerX += state.rollerDir * dt * 3.2;
    if (state.rollerX > 6) { state.rollerX = 6; state.rollerDir = -1; }
    if (state.rollerX < -6) { state.rollerX = -6; state.rollerDir = 1; }
    rollerGroup.position.x = state.rollerX;
    rollerGroup.position.y = 11.5 - Math.abs(state.rollerX) * 0.12;
    filmMesh.visible = true;
  }
  if (rollerGroup) rollerGroup.rotation.x = -performance.now() * 0.0012;
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepCoat(dtv);
}

/* 涂装工序排序（工单要求） */
const SORT_STEPS = [
  { key: 'clean', name: '① 基层清理', reason: '基层灰尘油污未清除，腻子附着不牢成片脱落' },
  { key: 'putty', name: '② 批刮腻子', reason: '基层不平整就批刮，腻子厚薄不匀开裂' },
  { key: 'sand',  name: '③ 打磨腻子', reason: '未打磨平整就上底漆，漆面映影不平' },
  { key: 'primer', name: '④ 底漆封闭', reason: '底漆未封闭直接上面漆，返底发花附着差' },
  { key: 'top',   name: '⑤ 面漆滚涂', reason: '底漆未干透就滚面漆会返底——工序时序颠倒' },
];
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
      s.msg = '✓ 涂装工序闭环——漆膜养护后交付。';
    }
  } else {
    const wrong = SORT_STEPS.find((x) => x.key === key);
    s.lastWrong = key;
    s.msg = `✗ 顺序错误：${wrong ? wrong.name.replace(/^[①-⑤] /, '') : key} —— ${wrong ? wrong.reason : '此刻不能执行'}`;
    setAlarm(`工序告警：${s.msg.slice(7, 64)}`);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort.progress = 0;
  state.sort.done = false;
  state.sort.lastWrong = null;
  state.sort.msg = '按涂装工序依次点选步骤（基层清理 → 批刮腻子 → 打磨 → 底漆 → 面漆滚涂）';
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
  wrap.appendChild(el('div', 'sort-head', `涂装工序排序练习 <b id="gjSortCnt">${state.sort.progress}/${SORT_STEPS.length}</b>`));
  let seed = 20261128;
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

function checkDefect() {
  const sag = sagAlarm();
  const op = orangePeel();
  showEval('漆膜缺陷复核', [
    ['涂布量', `${P.spread} g/m²`, P.spread > SPEC.sagThresh],
    ['环境湿度', `${P.humid} %RH`, P.humid > SPEC.humMax],
    ['滚涂手法', op ? '快滚（干皮）' : '匀速走位', op],
    ['漆膜判定', sag ? '流挂 ⚠' : op ? '橘皮 ⚠' : '合格 ✓', sag || op],
  ], sag ? '涂布量超标+高湿 → 流挂：降低涂布量、除湿后重滚。' : op ? '快滚干皮 → 橘皮：改慢滚匀速走位修复。' : '漆膜合格——无流挂无橘皮。');
}

/* 兼容空转（masonry 旧引用） */
function stepSim(dt) { stepCoat(dt); }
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
  front: { pos: [2, 11, 24], tgt: [0, 8, -1] },
  side: { pos: [26, 11, 8], tgt: [0, 8, -1] },
  left: { pos: [-22, 11, 14], tgt: [-2, 8, 0] },
  right: { pos: [22, 11, 14], tgt: [2, 8, 0] },
  top: { pos: [0, 26, 6], tgt: [0, 8, 0] },
  near: { pos: [6, 12, 9], tgt: [0, 10, -1] },
  far: { pos: [16, 18, 30], tgt: [0, 7, 0] },
  'roller-near': { pos: [7, 13, 8], tgt: [4, 11.5, 1] },
  'layer-near': { pos: [4, 10, 6], tgt: [0, 8, -1.2] },
  'sag-near': { pos: [-4, 7, 6.5], tgt: [-7.5, 6, 1.5] },
  'orange-near': { pos: [-2, 5.5, 6], tgt: [-4.5, 4.5, 1.5] },
  'hygro-near': { pos: [11, 11, 6.5], tgt: [9, 9, 1.4] },
  'tray-near': { pos: [9, 4, 7], tgt: [7, 1.6, 2.2] },
  'wall-near': { pos: [3, 8, 8], tgt: [0, 6, -1.6] },
};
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
  { q: '涂装施工前对基层的第一个动作是？', opts: ['直接滚面漆', '清除基层灰尘油污并检查平整度垂直度', '打蜡', '喷水'], correct: 1, why: '标准「能清除涂装面基层灰尘」「基层的平整度和垂直度」检查——基层处理是涂装质量的前提。' },
  { q: '涂布量超标且环境湿度 >75% 时，漆膜会出现什么缺陷？', opts: ['橘皮', '流挂（漆膜下坠成泪痕状）', '粉化', '变色'], correct: 1, why: '涂布量超标+高湿使漆膜无法及时流平干固——下坠成流挂泪痕（本页双向分支演示）。' },
  { q: '滚涂速率过快（快滚干皮）的典型缺陷是？', opts: ['流挂', '橘皮纹', '针孔', '起鼓'], correct: 1, why: '快滚使漆面来不及流平即干皮——表面呈橘皮纹：改慢滚匀速走位可修复（本页分支演示）。' },
  { q: '底漆在涂装体系中的作用是？', opts: ['装饰主色', '封闭基层增强面漆附着', '防水', '打磨'], correct: 1, why: '底漆封闭基层、均衡吸收、增强面漆附着——底漆未干透就上面漆会返底发花。' },
  { q: '腻子批刮后的下一道工序是？', opts: ['直接滚面漆', '打磨腻子至平整后再上底漆', '贴壁纸', '勾缝'], correct: 1, why: '批刮→打磨是基层处理连续工序（标准「能批刮、打磨基层腻子」）——未打磨漆面映影不平。' },
  { q: '滚筒蘸漆过多直接导致？', opts: ['涂布量超标易流挂', '颜色更艳', '省漆', '干燥更快'], correct: 0, why: '蘸漆过多单遍涂布量超标——配合高湿环境即触发流挂（本页涂布量滑块演示）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '组砌、皮数杆、灰缝、挂线的要点都掌握了。' : '回看第 2/4/6 章，重点复习组砌型式与质量检查。'}</p></div>`;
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
  P.spread = 130;
  P.humid = 55;
  P.rollerFast = false;
  state.rolling = false;
  state.rollerX = -5.5;
  state.rollerDir = 1;
  state.paintedRows = 0;
  state.temp = 24;
  state.press = null;
  state.running2 = false;
  state.runW = 0;
  state.cleaned = false;
  filmMesh.visible = false;
  for (const st of sagStreak) st.material = CME.sag();
  sortReset();
  applyDefects();
}
CHAPTERS.push({
  title: '内墙涂装工位组成',
  lesson: `<p>内墙面艺术涂装的层次体系：<b>基层墙体 → 腻子层 → 底漆层 → 面漆层</b>（本页四层剖视呈现）。工具链：滚筒+托盘+温湿度计；缺陷样板（流挂/橘皮）对照教学。</p><p>标准覆盖「清除涂装面基层灰尘」「批刮打磨基层腻子」「平面刷涂、滚涂」——左侧点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['涂布量', 'sp'], ['湿度', 'hu'], ['漆膜判定', 'fm'], ['工序进度', 'fs'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sp', `${P.spread} g/m²`);
      hud.set('hu', `${P.humid} %RH`);
      hud.set('fm', sagAlarm() ? '流挂 ⚠' : orangePeel() ? '橘皮 ⚠' : filmMesh.visible ? '合格 ✓' : '未涂');
      hud.set('fs', `${state.sort.progress}/${SORT_STEPS.length}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 11, 24], tgt: [0, 8, -1] },
});
CHAPTERS.push({
  title: '基层处理与腻子批刮',
  lesson: `<p><b>基层处理</b>两步走：清除灰尘油污（标准「能清除涂装面基层灰尘」）→ 检查平整度垂直度（标准同条）→ <b>批刮基层腻子</b>并打磨（标准「能批刮、打磨基层腻子」）。</p><p>剖视可见：砖墙基层上 1.45 深度处是腻子层——腻子把砖缝与不平整处找平，打磨后为底漆提供平整基础。阴阳角处理（标准「基层面阴阳角的处理」）在墙角收边条辅助下完成。</p>`,
  mount(c) {
    const hud = hudCard([
      ['基层清理', 'cl'], ['平整度', 'fl'], ['腻子批刮', 'pt'], ['打磨', 'sd'],
    ]);
    c.appendChild(hud.el);
    hud.set('cl', '灰尘油污清除');
    hud.set('fl', '2m 靠尺 ≤3mm');
    hud.set('pt', '两遍批刮');
    hud.set('sd', '240 目打磨');
  },
  hud(c) { const h = hudCard([['基层', 'b'], ['腻子', 'p']]); c.appendChild(h.el); h.set('b', '清理+查平'); h.set('p', '批刮+打磨'); return h; },
  cam: { pos: [3, 8, 8], tgt: [0, 6, -1.6] },
});
CHAPTERS.push({
  title: '底漆与面漆（层次剖视）',
  lesson: `<p><b>底漆</b>封闭基层、均衡吸收、增强面漆附着；<b>面漆</b>呈现最终艺术质感（平面刷涂、滚涂——标准 2.2.3）。底漆未干透就上面漆会<b>返底发花</b>。</p><p>剖视层次：腻子层（-1.45）→ 底漆层（-1.28）→ 面漆层（-1.14，滚涂后显示）。层间依附关系即工序时序的物理基础——第 6 章排序练习的原理。</p>`,
  mount(c) {
    const hud = hudCard([
      ['腻子层', 'pt'], ['底漆层', 'pr'], ['面漆层', 'tp'], ['返底风险', 'rb'],
    ]);
    c.appendChild(hud.el);
    hud.set('pt', '找平基层');
    hud.set('pr', '封闭增强附着');
    hud.set('tp', '艺术质感呈现');
    hud.set('rb', '底漆干透再上面漆');
  },
  hud(c) { const h = hudCard([['底漆', 'p'], ['面漆', 't']]); c.appendChild(h.el); h.set('p', '封闭层'); h.set('t', '质感层'); return h; },
  cam: { pos: [4, 10, 6], tgt: [0, 8, -1.2] },
});
CHAPTERS.push({
  title: '滚涂工艺与缺陷联动',
  lesson: `<p><b>滚涂参数双滑块</b>：<b>涂布量</b>（80~200 g/m²，面漆推荐 120~150）与<b>环境湿度</b>（施工上限 75 %RH）。缺陷判定：<b>涂布量 >160 且湿度 >75 → 流挂告警</b>（漆膜下坠泪痕状）；<b>快滚注入 → 橘皮告警</b>（干皮橘皮纹）。</p><p>点「开始滚涂」看滚筒沿墙面走位+面漆膜生长；参数调整后漆膜材质实时切换（正常/流挂/橘皮三态）。缺陷样板对照学习。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '涂布量', min: SPEC.spreadMin, max: SPEC.spreadMax, step: 5, value: P.spread, unit: ' g/m²', fmt: (v) => String(v), onInput: (v) => { P.spread = v; applyDefects(); this._sync(); } }));
    c.appendChild(mkSlider({ label: '环境湿度', min: 30, max: 85, step: 5, value: P.humid, unit: ' %RH', fmt: (v) => String(v), onInput: (v) => { P.humid = v; applyDefects(); this._sync(); } }));
    const row = mkChips([['ok', '匀速慢滚'], ['fast', '快滚（干皮注入）']], P.rollerFast ? 'fast' : 'ok', (k) => { P.rollerFast = k === 'fast'; applyDefects(); this._sync(); });
    c.appendChild(row);
    const row2 = mkChips([['go', '开始滚涂'], ['stop', '停止']], null, (k) => rollPaint(k === 'go'));
    c.appendChild(row2);
    c.appendChild(mkWideBtn('漆膜缺陷复核', () => checkDefect(), true));
    const hud = hudCard([
      ['涂布量', 'sp'], ['湿度', 'hu'], ['缺陷判定', 'df'], ['滚涂状态', 'rl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sp', `${P.spread} g/m²`);
      hud.set('hu', `${P.humid} %RH`);
      hud.set('df', sagAlarm() ? '流挂 ⚠' : orangePeel() ? '橘皮 ⚠' : '合格 ✓');
      hud.set('rl', state.rolling ? '滚涂中' : '停止');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7, 13, 8], tgt: [4, 11.5, 1] },
});
CHAPTERS.push({
  title: '缺陷样板对照',
  lesson: `<p>两块缺陷样板对照教学：<b>流挂样板</b>——涂布过量+高湿下漆膜下坠成泪痕状（蓝色条纹）；<b>橘皮样板</b>——快滚干皮表面橘皮纹（颗粒凸起）。</p><p>调整第 4 章参数滑块时，样板条纹会同步变红警示对应缺陷工况——缺陷识别是艺术涂装师的核心能力。</p>`,
  mount(c) {
    const hud = hudCard([
      ['流挂样板', 'sg'], ['橘皮样板', 'op'], ['当前工况', 'cd'], ['修复方式', 'fx'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sg', sagAlarm() ? '警示中 ⚠' : '对照参考');
      hud.set('op', orangePeel() ? '警示中 ⚠' : '对照参考');
      hud.set('cd', sagAlarm() ? '过量+高湿' : orangePeel() ? '快滚干皮' : '正常');
      hud.set('fx', sagAlarm() ? '降涂布量除湿' : orangePeel() ? '慢滚走位' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-4, 7, 6.5], tgt: [-7.5, 6, 1.5] },
});
CHAPTERS.push({
  title: '涂装工序排序练习',
  lesson: `<p>涂装工序五步铁律：<b>① 基层清理 → ② 批刮腻子 → ③ 打磨 → ④ 底漆封闭 → ⑤ 面漆滚涂</b>。跳步后果：附着不牢成片脱落、腻子开裂、漆面映影不平、返底发花。</p><p>下方排序练习按正确顺序点选，错序即时<b>工序告警</b>并说明原因——全部完成漆膜养护后交付。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    const hud = hudCard([
      ['工序进度', 'fp'], ['当前步', 'cur'], ['工序告警', 'al'], ['下一步', 'nx'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fp', `${state.sort.progress}/${SORT_STEPS.length}`);
      hud.set('cur', SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].name.replace(/^[①-⑤] /, '') : '已闭环');
      hud.set('al', state.sort.lastWrong ? '有（见提示）' : '无');
      hud.set('nx', SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].name.replace(/^[①-⑤] /, '') : '完成');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6, 12, 9], tgt: [0, 10, -1] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：基层处理、流挂成因、橘皮成因、底漆作用、腻子工序与蘸漆过量。六题全对，艺术涂装的工艺要点就算过关了。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [8, 14, 28], tgt: [0, 8, 0] },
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
    const key = 'edulab-gjmas-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'roller-near', 'layer-near', 'sag-near', 'orange-near', 'hygro-near', 'tray-near', 'wall-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { filmMesh.visible = true; P.spread = 170; P.humid = 80; }
    if (i === 5) { state.sort.progress = 4; }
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
  applyDefects();
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
let hudTimer = 0;
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepCoat(dt);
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

window.__gjDecoCoating = {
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
  setParams(o) { Object.assign(P, o); applyDefects(); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  rollPaint,
  setRollerFast: (b) => { P.rollerFast = !!b; applyDefects(); },
  checkDefect,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      spread: P.spread,
      humid: P.humid,
      sag: sagAlarm(),
      orange: orangePeel(),
      rolling: state.rolling,
      film: filmMesh ? filmMesh.visible : false,
      alarm: state.alarm,
      sort: { progress: state.sort.progress, done: state.sort.done, lastWrong: state.sort.lastWrong, msg: state.sort.msg.slice(0, 60) },
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
function checkMesh() {
  checkDefect();
}

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  wallBaseBuild();
  layersBuild();
  rollerBuild();
  trayBuild();
  demoBuild();
  hygroBuild();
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
  window.__gjDecoCoating.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-decorative-coating] boot failed:', err);
}
window.addEventListener('resize', onResize);
