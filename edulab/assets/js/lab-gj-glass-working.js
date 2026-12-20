/* EduLab · 工匠学院 lab-gj-glass-working.js — 玻璃制品热加工三维互动实训（玻璃制品加工工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-39 boiler 骨架上整编，场景为玻璃热加工工位重建）。
   培训依据：《玻璃制品加工工国家职业技能标准》（2025 年版·试行）职业编码 6-15-03-04（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「玻璃制品热加工工：退火（按规程操作退火炉）」「精密退火、
     压铸等热加工操作」「能使用应力仪测量热加工玻璃制品的应力」「辨别热加工玻璃产品应力级别」层级，不编造条目号。
   教学核心：热加工工位（退火窑剖视+供料机+料滴滴落+压制模具+退火曲线屏+应力仪）+ 窑温/退火速率 →
     应力残留读数联动 + 急冷分支（冷却过快 → 炸裂告警，双向冒烟断言）。
   教学参数：窑温 1050~1450 ℃（成形段 1150）；退火速率 1~20 ℃/min（工艺 ≤5）；退火点 Tg≈540 ℃；
     应力残留：缓冷 ≤5 级合格 / 急冷 >10 级不合格（应力级别教学分档，页面注明教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// 玻璃热加工教学基准（教学口径）
const SPEC = {
  tMin: 1050, tMax: 1450, tForm: 1150,  // 窑温区间与成形段
  tg: 540,                              // 退火点 Tg ℃
  rateMin: 1, rateMax: 20, rateNom: 4,  // 退火速率 ℃/min（工艺 ≤5）
};

const P = { kilnT: 1150, rate: 4, quench: false }; // 窑温 / 退火速率 / 急冷注入

// 应力级别（教学分档）：速率 ≤5 且无急冷 → 3 级合格；速率超 → 6~9 级；急冷 → 12 级不合格
const stressLevel = () => P.quench ? 12 : (P.rate <= 5 ? 3 : Math.min(10, 5 + Math.round((P.rate - 5) * 0.7)));
const stressOk = () => stressLevel() <= 5;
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 精馏装置。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x121a22, 30, 90);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(7.0, 6.6, 11.5);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 1.4;
  controls.maxDistance = 60;
  controls.target.set(0, 5.2, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.9));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
  keyLight.position.set(10, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 16; keyLight.shadow.camera.bottom = -16;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-11, 9, -8);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 50, 44, 2);
  topl.position.set(0, 12, 6);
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

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0x9aa6b0, roughness: 0.38, metalness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide }),
  vessel: () => new THREE.MeshPhysicalMaterial({ color: 0xa6b2bc, roughness: 0.4, metalness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
  tray: () => stdMat(0x6e7a84, 0.5, 0.55),
  liquid: () => new THREE.MeshStandardMaterial({ color: 0x39a2c8, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.8 }),
  pipe: () => stdMat(0xa8b2ba, 0.42, 0.5),
  pipeSteam: () => stdMat(0xc4553a, 0.45, 0.35),
  pipeWater: () => stdMat(0x3a72b8, 0.45, 0.35),
  insulation: () => stdMat(0xb9c0c4, 0.6, 0.15),
  handwheel: () => stdMat(0xc44238, 0.45, 0.3),
  pumpBody: () => stdMat(0x3d6a8f, 0.45, 0.4),
  motor: () => stdMat(0x39424c, 0.5, 0.35),
  panel: () => new THREE.MeshPhysicalMaterial({ color: 0xe4e2da, roughness: 0.5, metalness: 0.05, clearcoat: 0.3 }),
  gaugeFace: () => stdMat(0xf2f0e8, 0.4, 0.02),
  gaugeRim: () => stdMat(0x39424c, 0.4, 0.5),
  flame: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffa840, emissiveIntensity: 1.2, roughness: 0.4 }),
  bubbles: () => new THREE.MeshBasicMaterial({ color: 0xdff2fb, transparent: true, opacity: 0.9 }),
  steel: () => stdMat(0x7c868e, 0.45, 0.7),
  rail: () => stdMat(0xc9a24a, 0.42, 0.6),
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

/* 管道工厂：沿 CatmullRom 曲线的 TubeGeometry */
function makePipe(pts, radius, mat) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, 40, radius, 10, false);
  const o = mesh(geo, mat, { cast: true });
  o.userData.curve = curve;
  return o;
}

/* 部件注册表（点选识别 + 标签）— 10 个 ≥8 */
const PARTS = [
  { key: 'kiln', name: '退火窑（剖视）', anchor: [-9, 4, -1], desc: '按规程操作退火炉（标准技能）：窑内温度按退火曲线缓降，消除成型残余应力——急冷是炸裂首因。' },
  { key: 'feeder', name: '供料机', anchor: [0, 10, -2], desc: '供料机剪料形成料滴：料滴重量与温度决定压制件质量——料温过低填充不满模腔。' },
  { key: 'gob', name: '料滴（熔融玻璃）', anchor: [0, 7.2, 0], desc: '熔融玻璃料滴（橙红发光）：落入压模后由冲头压制成型——可见其由亮红渐冷变色。' },
  { key: 'mold', name: '压制模具（上下模）', anchor: [3.5, 3.4, 0], desc: '压制成型模具：冲头下压使料滴在模腔内成形；模具清洁保养是标准检查项（工模具清洁保养知识）。' },
  { key: 'product', name: '成品杯（退火后）', anchor: [10.5, 3.2, 0], desc: '退火合格的压制杯：经应力仪检验合格后包装出厂。' },
  { key: 'stressgauge', name: '应力仪', anchor: [15, 3.6, 1.5], desc: '标准「能使用应力仪测量热加工玻璃制品的应力」「辨别应力级别」：偏光下观察应力色环定级。' },
  { key: 'curvepanel', name: '退火曲线屏', anchor: [-9, 8, 3.2], desc: '退火曲线（温度-时间）：成形→缓冷过 Tg→均温→缓降到室温——速率超标应力残留超标。' },
  { key: 'water', name: '模具冷却水路', anchor: [3.5, 1.2, 2.6], desc: '模具冷却水路：控制模温防止粘模——冷却过急也属急冷工况需规避。' },
  { key: 'belt', name: '出料输送带', anchor: [10.5, 1.6, 0], desc: '出料网带：制品经网带进退火窑缓冷——网带速度即退火速率的执行环节。' },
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

/* ============================== 玻璃热加工工位建模 ============================== */

let gobMesh = null, gobT = 1, moldTop = null, stressLamp = null;
let kilnDoor = null;
const EXPLODE = [];
let explodeK = 0, explodeTarget = 0;
const SPLIT_Y = 10;
function registerExplode() {}
function applyExplode() { explodeK = explodeTarget; }

/* 工位材质（独立表） */
const CME = {
  kiln: () => stdMat(0x5d4a42, 0.6, 0.25),
  kilnHot: () => new THREE.MeshStandardMaterial({ color: 0xd96a2a, emissive: 0x8a2c08, emissiveIntensity: 1.4, roughness: 0.5 }),
  steel: () => stdMat(0x7d8892, 0.42, 0.55),
  steelDark: () => stdMat(0x39434d, 0.55, 0.4),
  gob: () => new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xb83c08, emissiveIntensity: 1.8, roughness: 0.3 }),
  gobCool: () => new THREE.MeshPhysicalMaterial({ color: 0xa8ccd8, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.65, clearcoat: 0.6 }),
  mold: () => stdMat(0x4a555e, 0.5, 0.5),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0xa8ccd8, roughness: 0.05, transparent: true, opacity: 0.5, clearcoat: 0.5 }),
  red: () => stdMat(0xa8403a, 0.5, 0.2),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(42, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 退火窑（剖视：窑体+窑膛橙光+窑门） */
function kilnBuild() {
  const g = partGroup('kiln');
  g.add(bakedMesh([
    [box(11, 7.5, 8), -9, 3.9, -1],
    [box(11.4, 0.8, 8.4), -9, 7.9, -1],
    [box(11.4, 0.7, 8.4), -9, 0.35, -1],
  ], CME.kiln()));
  const chamber = mesh(box(9.4, 5.2, 4.2), CME.kilnHot(), { p: [-9, 3.9, 1.8] });
  chamber.name = 'kiln-chamber';
  g.add(chamber);
  kilnDoor = mesh(box(0.6, 5.6, 6.8), CME.steelDark(), { p: [-14.8, 3.9, -1] });
  g.add(kilnDoor);
  g.add(mesh(box(2.2, 1.6, 0.3), CME.red(), { p: [-9, 8.4, 3.2] })); // 铭牌
}

/* 供料机（料盆+剪料口+料滴通道） */
function feederBuild() {
  const g = partGroup('feeder');
  g.add(bakedMesh([
    [box(4.4, 2.6, 3.4), 0, 1.3, -2],
    [box(3.0, 1.6, 2.2), 0, 3.4, -2],
    [cyl(0.55, 0.55, 3.4, 12), 0, 6.4, -0.2, 0.35, 0, 0],
  ], CME.steel()));
  g.add(mesh(cyl(0.85, 0.55, 1.6, 14), CME.steelDark(), { p: [0, 8.2, 0.4] })); // 料盆口
}

/* 料滴（滴落动画本体） */
function gobBuild() {
  const g = partGroup('gob');
  gobMesh = mesh(new THREE.SphereGeometry(0.85, 18, 14), CME.gob(), { p: [0, 6.8, 0] });
  gobMesh.scale.set(1, 1.5, 1);
  g.add(gobMesh);
}

/* 压制模具（下模座+上冲头+导柱） */
function moldBuild() {
  const g = partGroup('mold');
  g.add(mesh(cyl(2.6, 2.9, 1.6, 22), CME.mold(), { p: [0, 0.8, 0], cast: true }));
  g.add(mesh(cyl(2.2, 2.2, 1.2, 22), CME.steelDark(), { p: [0, 2.0, 0] })); // 模腔
  moldTop = mesh(cyl(1.7, 1.7, 2.6, 20), CME.steel(), { p: [0, 6.4, 0], cast: true }); // 冲头
  g.add(moldTop);
  for (const x of [-2.2, 2.2]) g.add(mesh(cyl(0.3, 0.3, 5.4, 10), CME.steel(), { p: [x, 4.0, -2.2] })); // 导柱
  g.position.set(3.5, 2.4, 0);
}

/* 成品杯 */
function productBuild() {
  const g = partGroup('product');
  const body = mesh(new THREE.CylinderGeometry(1.5, 1.1, 2.6, 20), CME.glass(), { p: [0, 1.5, 0] });
  g.add(body);
  g.add(mesh(new THREE.TorusGeometry(1.2, 0.12, 8, 20), CME.glass(), { p: [0, 2.9, 0], r: [Math.PI / 2, 0, 0] }));
  g.position.set(10.5, 2, 0);
}

/* 应力仪（偏光观察箱） */
function stressBuild() {
  const g = partGroup('stressgauge');
  g.add(mesh(box(3.4, 3.2, 3.0), CME.steelDark(), { p: [0, 1.6, 0], cast: true }));
  stressLamp = mesh(box(2.2, 1.2, 0.12), CME.red(), { p: [0, 2.1, 1.55] });
  stressLamp.material.userData.keepEmissive = true;
  g.add(stressLamp);
  g.add(mesh(box(1.4, 0.6, 0.14), CME.white(), { p: [0, 0.9, 1.56] }));
  g.position.set(15, 2, 1.5);
}

/* 退火曲线屏（CanvasTexture） */
function curveBuild() {
  const g = partGroup('curvepanel');
  g.add(mesh(box(4.6, 3.4, 0.5), CME.steelDark(), { p: [0, 1.7, 0], cast: true }));
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 96;
  cv.dataset.panel = 'curve';
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const scr = mesh(box(4.0, 2.6, 0.12), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.5 }), { p: [0, 1.8, 0.3] });
  scr.material.userData.keepEmissive = true;
  scr.name = 'curve-screen';
  g.add(scr);
  g.position.set(-9, 7.6, 3.2);
}

/* 模具冷却水路（管+阀） */
function waterBuild() {
  const g = partGroup('water');
  g.add(mesh(cyl(0.3, 0.3, 5.2, 10), CME.steel(), { p: [3.5, 1.0, 2.6], r: [0, 0, Math.PI / 2] }));
  g.add(mesh(cyl(0.5, 0.5, 0.8, 12), CME.red(), { p: [1.6, 1.6, 2.6] })); // 阀
}

/* 出料输送带 */
function beltBuild() {
  const g = partGroup('belt');
  g.add(mesh(box(9, 0.4, 2.4), CME.steelDark(), { p: [0, 1.4, 0] }));
  g.add(mesh(box(9, 0.12, 2.0), CME.steel(), { p: [0, 1.68, 0] }));
  for (const x of [-4, 0, 4]) g.add(mesh(cyl(0.5, 0.5, 2.0, 12), CME.steelDark(), { p: [x, 0.7, 0], r: [0, 0, Math.PI / 2] }));
  g.position.set(10.5, 0.8, 0);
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

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与热加工动态 ============================== */

const state = {
  alarm: null,
  cycle: 0,        // 成型循环相位 0~1
  gobPhase: 0,
  temp: 24,
  press2: null, running2: false, runW: 0, cleaned: false,
  _lv: 0, formed: false,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function drawCurve() {
  const scr = scene.getObjectByName('curve-screen');
  if (!scr) return;
  const cv = scr.material.map.image;
  const c = cv.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 256, 96);
  c.strokeStyle = '#3d5a78';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(28, 8); c.lineTo(28, 78); c.lineTo(248, 78);
  c.stroke();
  c.fillStyle = '#7d97a8';
  c.font = '9px sans-serif';
  c.fillText('温度℃', 2, 12);
  c.fillText('时间', 210, 92);
  c.fillText(`窑温 ${P.kilnT}℃ · 退火 ${P.rate}℃/min`, 36, 14);
  // 退火曲线：1150 → 缓冷过 Tg540 → 均温 → 降至 60
  const pts = [[0, 1150], [0.22, 1150], [0.38, SPEC.tg + 60], [0.5, SPEC.tg], [0.72, SPEC.tg - 120], [1, 60]];
  const drawSeg = (tEnd, dash, hot) => {
    c.setLineDash(dash ? [3, 3] : []);
    c.strokeStyle = hot ? '#e06a4a' : '#5ad0a0';
    c.lineWidth = 1.6;
    c.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * tEnd;
      let x = t;
      let y = 60;
      for (let k = 0; k < pts.length - 1; k++) {
        if (t >= pts[k][0] && t <= pts[k + 1][0]) {
          const f = (t - pts[k][0]) / (pts[k + 1][0] - pts[k][0]);
          y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f;
          break;
        }
      }
      const px = 28 + x * 212;
      const py = 78 - ((y - 40) / (1200 - 40)) * 68;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.stroke();
    c.setLineDash([]);
  };
  drawSeg(1, true, false);
  // Tg 线
  c.setLineDash([2, 3]);
  c.strokeStyle = '#e8b04a';
  c.beginPath();
  c.moveTo(28, 78 - ((SPEC.tg - 40) / (1200 - 40)) * 68);
  c.lineTo(240, 78 - ((SPEC.tg - 40) / (1200 - 40)) * 68);
  c.stroke();
  c.setLineDash([]);
  scr.material.map.needsUpdate = true;
}

/* 压制+急冷分支（工单双向落点） */
function setQuench(b) {
  P.quench = !!b;
  if (b) setAlarm(`急冷告警：冷却速率超过工艺上限——应力残留 ${stressLevel()} 级（>10 不合格），制品炸裂风险`);
  else { clearAlarm(); toast(`✓ 恢复缓冷工艺：应力残留 ${stressLevel()} 级（≤5 合格）`, 'ok', 3200); }
  hudRefresh();
}

function checkStress() {
  const lv = stressLevel();
  const bad = lv > 5;
  showEval('应力仪检验复核', [
    ['退火速率', `${P.rate} ℃/min`, P.rate > 5],
    ['工艺上限', '≤ 5 ℃/min', P.rate > 5],
    ['应力级别', `${lv} 级`, bad],
    ['判定', bad ? '不合格（炸裂风险）' : '合格', bad],
  ], bad ? `应力级别 ${lv} 级超限——退火速率或急冷工况所致，回炉重新退火。` : '应力级别合格——制品可包装出厂。');
}

function stepGlass(dt) {
  // 料滴滴落循环：供料口 → 模腔
  gobT += dt * 0.5;
  if (gobT > 1) gobT = 0;
  if (gobMesh) {
    const t = gobT;
    gobMesh.visible = true;
    gobMesh.position.set(t < 0.25 ? 0 : 3.5 * Math.min(1, (t - 0.25) / 0.2), 6.8 - Math.max(0, t - 0.25) * 9.5, 0);
    const cool = Math.min(1, t * 1.2);
    gobMesh.material = cool > 0.7 ? CME.gobCool() : CME.gob();
    gobMesh.material.emissiveIntensity = 1.8 * (1 - cool);
    gobMesh.scale.set(1, 1.5 - t * 0.5, 1);
  }
  // 冲头压制循环
  if (moldTop) {
    const press = gobT > 0.5 && gobT < 0.8 ? 1 - (gobT - 0.5) / 0.3 * 0.8 : 0.2;
    moldTop.position.y = 2.8 + press * 3.6;
  }
  // 应力灯
  if (stressLamp) stressLamp.material = stressOk() ? CME.white() : CME.red();
  // 兼容温控
  state.temp = 24;
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepGlass(dtv);
}

/* 兼容空转（boiler 旧引用） */
function stepBoiler(dt) { stepGlass(dt); }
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
  front: { pos: [14, 11, 24], tgt: [2, 5, 0] },
  side: { pos: [30, 10, 5], tgt: [2, 5, 0] },
  left: { pos: [-22, 11, 18], tgt: [-4, 5, 0] },
  right: { pos: [26, 11, 18], tgt: [6, 5, 0] },
  top: { pos: [2, 26, 6], tgt: [2, 2, 0] },
  near: { pos: [8, 7, 12], tgt: [3.5, 4, 0] },
  far: { pos: [22, 18, 32], tgt: [2, 4, 0] },
  'gob-near': { pos: [4, 9, 7], tgt: [0, 6, 0] },
  'mold-near': { pos: [7, 6, 6], tgt: [3.5, 3.4, 0] },
  'kiln-near': { pos: [-3, 7, 8], tgt: [-9, 4, -1] },
  'stress-near': { pos: [12, 6, 6], tgt: [15, 3.6, 1.5] },
  'curve-near': { pos: [-5, 9, 8], tgt: [-9, 8, 3.2] },
  'product-near': { pos: [13, 5, 4], tgt: [10.5, 3.2, 0] },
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
  { q: '玻璃成型后为什么要退火？', opts: ['上色', '消除成型残余应力，防止自爆', '增加重量', '杀菌'], correct: 1, why: '成型过程内外温差不均产生残余应力——按退火曲线缓冷过 Tg 使应力松弛（标准「按规程操作退火炉」）。' },
  { q: '「急冷」（冷却过快）的直接后果是？', opts: ['更结实', '应力残留超限，制品炸裂风险', '更透明', '省能源'], correct: 1, why: '急冷使表层与内层收缩不同步，应力级别超 10 级不合格——本页急冷分支演示炸裂告警。' },
  { q: '退火点 Tg 的含义是？', opts: ['玻璃熔化温度', '玻璃由塑性转弹性的参考温度，退火曲线在此附近缓冷', '室温', '窑内最高温'], correct: 1, why: 'Tg（约 540 ℃）附近玻璃分子可缓慢松弛——退火曲线在 Tg 附近缓冷段最重要（本页曲线屏黄线）。' },
  { q: '应力仪检查的是玻璃制品的什么？', opts: ['厚度', '残余应力级别（偏光下应力色环）', '颜色', '重量'], correct: 1, why: '标准「能使用应力仪测量热加工玻璃制品的应力」「辨别应力级别」——偏光色环定级判定合格/回炉。' },
  { q: '料滴温度过低的后果是？', opts: ['成型更好', '填充不满模腔，制品缺料', '更光亮', '加快成型'], correct: 1, why: '料温低黏度大流动性差——压制成型填充不满产生缺料废品，料滴重量与温度是压制质量前提。' },
  { q: '模具冷却水路的作用是？', opts: ['冷却模具控制模温防粘模', '冷却车间', '给玻璃上色', '清洗模具'], correct: 0, why: '模温过高会粘模拉丝——冷却水路控制模温；但冷却过急对制品属急冷工况，需平衡控制。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '水位联锁、安全阀、给水平衡都过关，可以持证司炉了。' : '回看第 5/6 章：缺水联锁与超压保护是锅炉的两条命。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·燃气锅炉运行情境） ============================== */

CHAPTERS.push({
  title: '热加工工位组成',
  lesson: `<p>玻璃制品热加工工位链：<b>供料机</b>剪出料滴 → <b>压制模具</b>冲压成型 → <b>出料输送带</b>进<b>退火窑</b>缓冷 → <b>应力仪</b>检验 → 合格成品包装。玻璃制品热加工工从事「退火、钢化、预成型玻璃坯」等热加工操作（标准职业描述）。</p><p>左侧点选部件查看功能；退火曲线屏实时呈现窑温与退火速率下的工艺曲线。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['窑温', 't'], ['退火速率', 'rate'], ['应力级别', 'lv'], ['急冷', 'q'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.kilnT} ℃`);
      hud.set('rate', `${P.rate} ℃/min`);
      hud.set('lv', `${stressLevel()} 级`);
      hud.set('q', P.quench ? '急冷 ⚠' : '缓冷 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [14, 11, 24], tgt: [2, 5, 0] },
});
CHAPTERS.push({
  title: '料滴与压制成型',
  lesson: `<p><b>供料机</b>剪料形成料滴（橙红发光体）——料滴重量与温度决定压制质量：料温过低填充不满模腔产生缺料废品。料滴落入<b>压制模具</b>，冲头下压在模腔内成形，冷却后脱模。</p><p>观察料滴滴落与冲头压制的循环动画：料滴由亮红渐冷变色（温度降低的直观信号）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['料滴温度', 'gt'], ['料滴重量', 'gw'], ['冲头行程', 'ps'], ['模温', 'mt'],
    ]);
    c.appendChild(hud.el);
    hud.set('gt', '1150 ℃（成形段）');
    hud.set('gw', '标准料滴');
    hud.set('ps', '压制循环中');
    hud.set('mt', '冷却水路控温');
  },
  hud(c) { const h = hudCard([['料滴', 'g'], ['压制', 'p']]); c.appendChild(h.el); h.set('g', '橙红熔融'); h.set('p', '冲头循环'); return h; },
  cam: { pos: [4, 9, 7], tgt: [0, 6, 0] },
});
CHAPTERS.push({
  title: '退火曲线（参数联动）',
  lesson: `<p><b>退火曲线</b>（温度-时间）：成形 1150 ℃ → 缓冷<b>过退火点 Tg≈540 ℃</b> → 均温 → 缓降至室温。曲线在 Tg 附近最关键：玻璃分子在此温度区间可缓慢松弛应力。</p><p><b>退火速率</b>工艺上限 5 ℃/min：速率超标（滑块演示 6~20）应力残留级别上升。调整滑块观察曲线屏读数与应力级别联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '窑温', min: SPEC.tMin, max: SPEC.tMax, step: 10, value: P.kilnT, unit: ' ℃', fmt: (v) => String(v), onInput: (v) => { P.kilnT = v; this._sync(); } }));
    c.appendChild(mkSlider({ label: '退火速率', min: SPEC.rateMin, max: SPEC.rateMax, step: 1, value: P.rate, unit: ' ℃/min', fmt: (v) => String(v), onInput: (v) => { P.rate = v; this._sync(); } }));
    const hud = hudCard([
      ['窑温', 't'], ['速率', 'rate'], ['Tg', 'tg'], ['应力级别', 'lv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.kilnT} ℃`);
      hud.set('rate', `${P.rate} ℃/min`);
      hud.set('tg', `${SPEC.tg} ℃`);
      hud.set('lv', `${stressLevel()} 级 ${stressOk() ? '✓' : '⚠'}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-5, 9, 8], tgt: [-9, 8, 3.2] },
});
CHAPTERS.push({
  title: '应力仪检验',
  lesson: `<p>标准要求「能使用应力仪测量热加工玻璃制品的应力」「辨别应力级别」：偏光下观察制品应力色环定级——<b>≤5 级合格</b>，超限回炉重新退火。</p><p>点「应力仪检验复核」出检查卡：退火速率、工艺上限、应力级别与判定四项联动。急冷工况（下一章）应力直接 12 级不合格。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('应力仪检验复核', () => checkStress(), true));
    const hud = hudCard([
      ['偏光观察', 'pl'], ['应力色环', 'ring'], ['级别判定', 'lv'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const lv = stressLevel();
      hud.set('pl', '偏光场开启');
      hud.set('ring', lv <= 5 ? '色环淡（低应力）' : '色环浓密（高应力）');
      hud.set('lv', `${lv} 级`);
      hud.set('act', lv > 5 ? '回炉退火' : '出厂');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [12, 6, 6], tgt: [15, 3.6, 1.5] },
});
CHAPTERS.push({
  title: '急冷分支（炸裂告警）',
  lesson: `<p><b>急冷</b>是玻璃炸裂首因：冷却速率超过工艺上限，表层与内层收缩不同步产生高应力——应力级别直冲 12 级不合格，制品炸裂风险。</p><p><b>分支演示</b>：切「急冷注入」→ 炸裂告警+应力级别超标；切回「缓冷工艺」→ 应力合格。窑温与速率滑块联合演示（低温+急冷是最恶劣工况组合）。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '缓冷工艺'], ['quench', '急冷注入']], P.quench ? 'quench' : 'ok', (k) => setQuench(k === 'quench')));
    const hud = hudCard([
      ['冷却工况', 'q'], ['应力级别', 'lv'], ['炸裂风险', 'rk'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('q', P.quench ? '急冷 ⚠' : '缓冷 ✓');
      hud.set('lv', `${stressLevel()} 级`);
      hud.set('rk', stressOk() ? '低' : '高 ⚠');
      hud.set('act', stressOk() ? '出厂' : '回炉/报废');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [11, 6.5, 7], tgt: [15, 3.6, 1.5] },
});
CHAPTERS.push({
  title: '模具保养与出厂',
  lesson: `<p>标准要求「工模具及工具的清洁保养」：压模模腔光洁度、冷却水路畅通、导柱润滑纳入班前点检。退火合格制品经应力仪复检后包装出厂。</p><p>工位全流程回顾：料滴→压制→网带进窑→按曲线缓冷→应力仪检验→出厂。每一环的工艺参数（料温/模温/窑温/速率）都在曲线与读数里留痕。</p>`,
  mount(c) {
    const hud = hudCard([
      ['模腔光洁度', 'sf'], ['水路', 'wt'], ['导柱润滑', 'lub'], ['出厂判定', 'pass'],
    ]);
    c.appendChild(hud.el);
    hud.set('sf', '无拉痕积碳');
    hud.set('wt', '畅通');
    hud.set('lub', '已点检');
    hud.set('pass', stressOk() ? '合格出厂' : '回炉');
  },
  hud(c) { const h = hudCard([['保养', 'm'], ['出厂', 'p']]); c.appendChild(h.el); h.set('m', '班前点检'); h.set('p', '应力合格'); return h; },
  cam: { pos: [13, 5, 4], tgt: [10.5, 3.2, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：退火目的、急冷后果、退火点 Tg、应力仪检查、料滴温度与模具水路。六题全对，玻璃热加工的工艺要点就算过关了。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [18, 14, 28], tgt: [2, 5, 0] },
});
function resetAll() {
  clearAlarm();
  P.kilnT = 1150;
  P.rate = 4;
  P.quench = false;
  state.cycle = 0;
  state.gobPhase = 0;
  state.temp = 24;
  drawCurve();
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
    const key = 'edulab-gjgw-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'gob-near', 'mold-near', 'kiln-near', 'stress-near', 'curve-near', 'product-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.rate = 12; }
    if (i === 5) { P.quench = true; }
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
  drawCurve();
  stepGlass(0.001);
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepGlass(dt);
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

/* ============================== 调试 API ============================== */

window.__gjGlass = {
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
  setParams(o) { Object.assign(P, o); drawCurve(); },
  setQuench,
  checkStress,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      kilnT: P.kilnT,
      rate: P.rate,
      quench: P.quench,
      stress: stressLevel(),
      stressOk: stressOk(),
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
function checkMesh() {
  checkStress();
}

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  kilnBuild();
  feederBuild();
  gobBuild();
  moldBuild();
  productBuild();
  stressBuild();
  curveBuild();
  waterBuild();
  beltBuild();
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
  window.__gjGlass.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-glass-working] boot failed:', err);
}
