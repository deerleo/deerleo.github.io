/* EduLab · 工匠学院 lab-gj-ctl-process.js — 煤制油（费托合成）工艺三维互动实训（煤制油生产工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-75 mto-process 骨架上整编，场景为费托合成路线重建）。
   培训依据：《煤制油生产工国家职业技能标准》（2025 年版·试行）职业编码 6-10-03-02（人社厅发〔2025〕35 号颁布）。
     职业定义「以煤为原料，操作反应器、压缩机、精馏塔、吸收塔等设备，生产燃料油、石蜡及其他烃类产品、烃类衍生物的人员」；
     本页情境为煤间接液化费托（F-T）合成路线，对应标准工种「煤间接液化合成操作工 / 煤间接液化分离操作工」；
     知识点对应「反应温度控制调节」「判断反应器内催化剂（失活）」「处理反应器飞温」「工艺参数记录」等条目层级，
     不编造条目号；费托合成 / 链烷烃选择性 / 积碳失活 / 飞温为行业通用工艺术语。
   教学核心：费托路线四单元（气化炉→净化→压缩机→费托合成反应器→精制精馏→产品罐区）+
     反应温度/压力 → 链烷烃选择性读数联动（教学式 S = 88 − 0.12×|T−250| − 10×|p−25|/25）+
     催化剂积碳失活分支（失活 → 选择性下跌并告警切再生，双向冒烟断言）+
     反应器飞温分支（T>270 ℃ 飞温告警，双向）。
   教学参数：反应温度 220~300 ℃（窗口 235~265）；合成压力 15~40 bar（窗口 20~30）；
     链烷烃选择性 ≥84% 合格；失活注入 → 72%；飞温 → 告警（教学口径，页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 用户参数（费托低温合成工况，教学口径）
const SPEC = {
  tMin: 220, tMax: 300, tLo: 235, tHi: 265, tNom: 250,   // 反应温度 ℃
  pMin: 15, pMax: 40, pLo: 20, pHi: 30, pNom: 25,        // 合成压力 bar
  sOk: 84,                                               // 链烷烃选择性合格线 %
  tRun: 270,                                             // 飞温阈值 ℃
};

const P = { temp: 250, press: 25, deact: false }; // 反应温度 / 压力 / 失活注入

// 链烷烃选择性（教学式）：S = 88 − 0.12×|T−250| − 10×|p−25|/25；失活注入 → 72%
const calcS = () => P.deact ? 72.0 : +(88 - 0.12 * Math.abs(P.temp - SPEC.tNom) - 10 * Math.abs(P.press - SPEC.pNom) / 25).toFixed(1);
const sOk = () => calcS() >= SPEC.sOk;
const runTemp = () => P.temp > SPEC.tRun; // 飞温判定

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 装置。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 42, 100);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 9, 17);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 5, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(13, 24, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -26; keyLight.shadow.camera.right = 26;
  keyLight.shadow.camera.top = 26; keyLight.shadow.camera.bottom = -22;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-14, 10, -12);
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
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  plate: () => stdMat(0x2f363d, 0.62, 0.3),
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
const PARTS = [
  { key: 'gasifier', name: '气化炉', anchor: [-18, 6, -1], desc: '煤制油首环节：煤在气化炉中转化为粗煤气（CO+H₂）——职业定义设备链的源头，氧煤比与炉温是操作要点。' },
  { key: 'purifier', name: '净化单元（脱硫脱碳）', anchor: [-10, 3.6, 0], desc: '粗煤气脱硫脱碳：费托钴/铁催化剂对硫极敏感，净化不合格会导致催化剂中毒——「能判断原料、中间产品不合格」技能点。' },
  { key: 'compressor', name: '合成气压缩机组', anchor: [-4.5, 3, 0.5], desc: '职业定义设备「压缩机」：净化合成气增压至合成压力（本页 15~40 bar 滑块）后送费托反应器。' },
  { key: 'fts', name: '费托合成反应器', anchor: [2.5, 6.5, 0], desc: '费托（F-T）合成反应器（煤间接液化合成操作工）：列管式固定床，合成气在钴基催化剂上增链生长为长链烷烃——本页参数联动的核心。' },
  { key: 'refine', name: '精制精馏塔', anchor: [10.5, 6.5, 0], desc: '职业定义设备「精馏塔」：合成油品经精制与精馏分割出燃料油/石蜡馏分——煤间接液化分离操作工工作。' },
  { key: 'tank', name: '产品罐区', anchor: [17.5, 3.5, 0], desc: '燃料油、石蜡等产品储罐：渣蜡自燃是标准点名的工艺事故——罐区温度监测与氮封是储存要点。' },
  { key: 'pipe', name: '单元连接管廊', anchor: [0, 8.8, -2.4], desc: '四单元连接管廊：工艺流程识读（「能识读反应器、分…」条目）的基础。' },
  { key: 'panel', name: '中央控制屏（选择性）', anchor: [2.5, 12, 1.8], desc: '温度/压力/链烷烃选择性三读数：「能控制、调节反应温度、煤浆流量」+工艺参数记录的显示终端。' },
  { key: 'flare', name: '火炬（放空）', anchor: [23, 10, 4], desc: '火炬放空系统：超压/异常工况安全泄放——「能处理火灾、爆炸」等事故的最后一道屏障。' },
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
function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

/* ============================== 费托路线建模 ============================== */

let flareFlame = null, deactLamp = null, runLamp = null, screenCanvas = null, screenMesh = null;

/* 工位材质（独立表） */
const CME = {
  vessel: () => stdMat(0xa9b4bd, 0.35, 0.55),
  vesselDark: () => stdMat(0x6a7683, 0.45, 0.5),
  reactor: () => new THREE.MeshPhysicalMaterial({ color: 0x8fa8b8, roughness: 0.3, metalness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3, transparent: true, opacity: 0.42, depthWrite: false }),
  hot: () => new THREE.MeshStandardMaterial({ color: 0xd96a2a, emissive: 0x8a2c08, emissiveIntensity: 1.2, roughness: 0.5 }),
  pipe: () => stdMat(0x9aa4ac, 0.4, 0.6),
  rack: () => stdMat(0x565e66, 0.5, 0.5),
  flame: () => new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xc86a10, emissiveIntensity: 2.0, roughness: 0.4, transparent: true, opacity: 0.85 }),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampY: () => new THREE.MeshStandardMaterial({ color: 0xd0a030, emissive: 0x5a3c06, emissiveIntensity: 1.4, roughness: 0.4 }),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
  oil: () => new THREE.MeshStandardMaterial({ color: 0xc8a03a, roughness: 0.25, metalness: 0.35, transparent: true, opacity: 0.85 }),
  screenBg: () => stdMat(0x0d1a14, 0.5, 0.1),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(50, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 气化炉（立式大炉） */
function gasifierBuild() {
  const g = partGroup(machine, 'gasifier');
  g.add(mesh(cyl(2.6, 2.6, 10, 22), CME.vessel(), { p: [0, 5, 0], cast: true }));
  g.add(mesh(cyl(2.65, 2.65, 0.6, 22), CME.vesselDark(), { p: [0, 10.2, 0] }));
  g.add(mesh(cyl(1.0, 1.0, 1.4, 14), CME.vesselDark(), { p: [0, 11.0, 0] }));
  g.add(mesh(cyl(0.7, 0.7, 2.2, 10), CME.hot(), { p: [2.2, 1.6, 0], r: [0, 0, 1.0] })); // 进煤口
  g.add(mesh(cyl(0.5, 0.5, 2.0, 10), CME.pipe(), { p: [-2.2, 8.8, 0.8], r: [0.4, 0, 0.8] }));
  g.position.set(-18, 0, -1);
}

/* 净化单元（脱硫脱碳卧罐组） */
function purifierBuild() {
  const g = partGroup(machine, 'purifier');
  for (const x of [-1.6, 1.6]) {
    g.add(mesh(cyl(1.3, 1.3, 4.6, 18), CME.vessel(), { p: [x, 2.6, 0], cast: true }));
    g.add(mesh(cyl(1.35, 1.35, 0.4, 18), CME.vesselDark(), { p: [x, 4.7, 0] }));
  }
  g.add(mesh(cyl(0.4, 0.4, 3.2, 10), CME.pipe(), { p: [0, 3.6, 0], r: [0, 0, Math.PI / 2] }));
  g.position.set(-10, 0, 0);
}

/* 合成气压缩机组 */
function compressorBuild() {
  const g = partGroup(machine, 'compressor');
  g.add(mesh(box(3.4, 1.2, 1.6), CME.rack(), { p: [0, 0.6, 0], cast: true }));
  const comp = mesh(cyl(0.9, 0.9, 2.6, 16), CME.vesselDark(), { p: [0, 1.9, 0], r: [0, 0, Math.PI / 2] });
  g.add(comp);
  g.add(mesh(cyl(0.5, 0.5, 1.2, 12), CME.vesselDark(), { p: [1.9, 1.9, 0], r: [0, 0, Math.PI / 2] }));
  const motorM = mesh(box(1.2, 1.2, 1.2), new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.3 }), { p: [-2.2, 1.4, 0], cast: true });
  g.add(motorM);
  g.position.set(-4.5, 0, 0.5);
}

/* 费托合成反应器（列管式固定床） */
function ftsBuild() {
  const g = partGroup(machine, 'fts');
  g.add(mesh(cyl(2.4, 2.4, 9.5, 24), CME.reactor(), { p: [0, 4.75, 0], cast: true }));
  g.add(mesh(cyl(2.45, 2.45, 0.55, 24), CME.vesselDark(), { p: [0, 9.7, 0] }));
  g.add(mesh(cyl(1.6, 1.6, 1.6, 18), CME.vesselDark(), { p: [0, 10.6, 0] })); // 上部分离段
  // 列管束示意（半透壳内 7 根细管，合并烘焙一次成型）
  const tubes = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    tubes.push([cyl(0.28, 0.28, 7.2, 10), Math.cos(a) * 1.15, 4.2, Math.sin(a) * 1.15]);
  }
  g.add(bakedMesh(tubes, CME.pipe()));
  // 催化剂卸料口
  g.add(mesh(cyl(0.45, 0.45, 1.4, 10), CME.vesselDark(), { p: [1.6, 1.0, 1.0], r: [0.5, 0, 0.6] }));
  // 再生阀 lamps：失活红灯（deact）与飞温黄灯（run）
  deactLamp = mesh(cyl(0.3, 0.3, 0.4, 12), CME.lampG(), { p: [-1.5, 8.6, 1.6] });
  deactLamp.material.userData.keepEmissive = true;
  g.add(deactLamp);
  runLamp = mesh(cyl(0.3, 0.3, 0.4, 12), CME.lampG(), { p: [-0.8, 8.6, 1.6] });
  runLamp.material.userData.keepEmissive = true;
  g.add(runLamp);
  g.position.set(2.5, 0, 0);
}

/* 精制精馏塔（带塔板节段） */
function refineBuild() {
  const g = partGroup(machine, 'refine');
  g.add(mesh(cyl(1.8, 1.8, 11, 22), CME.vessel(), { p: [0, 5.5, 0], cast: true }));
  g.add(mesh(cyl(1.85, 1.85, 0.5, 22), CME.vesselDark(), { p: [0, 11.2, 0] }));
  // 塔板节段（外部半环示意 4 层）
  const trays = [];
  for (let i = 0; i < 4; i++) trays.push([new THREE.TorusGeometry(1.82, 0.07, 8, 24), 0, 3.2 + i * 2.0, 0, Math.PI / 2, 0, 0]);
  g.add(bakedMesh(trays, CME.vesselDark()));
  // 产品侧线
  g.add(mesh(cyl(0.35, 0.35, 2.4, 10), CME.oil(), { p: [1.4, 4.2, 0.4], r: [0, 0, 1.0] }));
  g.position.set(10.5, 0, 0);
}

/* 产品罐区（两立罐+一卧罐） */
function tankBuild() {
  const g = partGroup(machine, 'tank');
  for (const x of [-2.0, 0.4]) {
    g.add(mesh(cyl(1.5, 1.5, 5.2, 18), CME.vessel(), { p: [x, 2.6, 0], cast: true }));
    g.add(mesh(cyl(1.56, 1.56, 0.3, 18), CME.vesselDark(), { p: [x, 5.3, 0] }));
  }
  const lay = mesh(cyl(1.1, 1.1, 4.4, 16), CME.vesselDark(), { p: [3.4, 1.3, 0.6], r: [0, 0, Math.PI / 2] });
  g.add(lay);
  g.add(mesh(cyl(0.3, 0.3, 3.0, 8), CME.pipe(), { p: [-0.8, 6.0, 0] }));
  g.position.set(17.5, 0, 0);
}

/* 单元连接管廊 */
function pipeRackBuild() {
  const g = partGroup(machine, 'pipe');
  g.add(bakedMesh([
    [box(40, 0.35, 0.35), -2, 8.4, -2.4],
    [box(40, 0.35, 0.35), -2, 9.1, -2.4],
  ], CME.rack()));
  const posts = [];
  for (let i = 0; i < 7; i++) posts.push([box(0.3, 8.6, 0.3), -20 + i * 6.6, 4.3, -2.4]);
  g.add(bakedMesh(posts, CME.rack()));
  for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.32, 0.32, 38, 10), CME.pipe(), { p: [-2, 8.7 + i * 0.6, -2.4], r: [0, 0, Math.PI / 2] }));
}

/* 中央控制屏（选择性 CanvasTexture） */
function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(5.2, 3.6, 0.5), CME.rack(), { p: [0, 1.8, 0], cast: true }));
  screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256; screenCanvas.height = 96;
  const tex = new THREE.CanvasTexture(screenCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  screenMesh = mesh(box(4.4, 2.6, 0.12), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.5 }), { p: [0, 2.0, 0.3] });
  screenMesh.material.userData.keepEmissive = true;
  g.add(screenMesh);
  g.position.set(2.5, 10.5, 1.8);
}

function drawScreen() {
  if (!screenCanvas) return;
  const c = screenCanvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = '#7d97a8';
  c.font = '10px sans-serif';
  c.fillText(`T=${P.temp}℃  p=${P.press}bar`, 12, 16);
  const s = calcS();
  c.font = '22px sans-serif';
  c.fillStyle = sOk() ? '#5ad0a0' : '#e06a5a';
  c.fillText(`选择性 ${s.toFixed(1)}%`, 40, 52);
  c.font = '12px sans-serif';
  c.fillStyle = P.deact ? '#e06a5a' : (runTemp() ? '#e0a05a' : (sOk() ? '#5ad0a0' : '#e06a5a'));
  c.fillText(P.deact ? '催化剂积碳失活 ⚠ 切再生' : runTemp() ? '反应器飞温 ⚠ 降温泄压' : sOk() ? '工艺窗口内 ✓' : '偏离窗口，调整参数', 30, 80);
  if (screenMesh) screenMesh.material.map.needsUpdate = true;
}

/* 火炬 */
function flareBuild() {
  const g = partGroup(machine, 'flare');
  g.add(mesh(cyl(0.3, 0.4, 10, 12), CME.rack(), { p: [0, 5, 0] }));
  flareFlame = mesh(new THREE.SphereGeometry(1.1, 14, 12), CME.flame(), { p: [0, 10.8, 0] });
  flareFlame.scale.set(1, 1.6, 1);
  g.add(flareFlame);
  g.position.set(23, 0, 4);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与工艺动态 ============================== */

const state = {
  alarm: null,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 失活分支（工单双向落点） */
function setDeact(b) {
  P.deact = !!b;
  if (deactLamp) deactLamp.material = b ? CME.lampR() : CME.lampG();
  if (b) setAlarm(`催化剂积碳失活：选择性跌至 ${calcS().toFixed(1)}%（低于 ${SPEC.sOk}%）——切在线烧炭再生并降负荷`);
  else { clearAlarm(); toast('✓ 催化剂再生完成：活性恢复，选择性回升', 'ok', 3200); }
  drawScreen();
  hudRefresh();
}

/* 飞温分支（标准「能处理反应器飞温」，双向落点） */
function setRun(b) {
  if (b) {
    if (runLamp) runLamp.material = CME.lampY();
    setAlarm(`反应器飞温：床层 ${P.temp} ℃ 超过 ${SPEC.tRun} ℃ ——立即降负荷、加大急冷循环并手动泄压`);
  } else {
    if (runLamp) runLamp.material = CME.lampG();
    clearAlarm();
    toast('✓ 床层温度回落，飞温解除', 'ok', 2800);
  }
  drawScreen();
  hudRefresh();
}

/* 工艺复核 */
function checkProcess() {
  const s = calcS();
  const bad = !sOk();
  showEval('费托工艺参数复核（教学口径）', [
    ['反应温度', `${P.temp} ℃`, P.temp < SPEC.tLo || P.temp > SPEC.tHi],
    ['合成压力', `${P.press} bar`, P.press < SPEC.pLo || P.press > SPEC.pHi],
    ['链烷烃选择性', `${s.toFixed(1)} %`, bad],
    ['合格线', `≥ ${SPEC.sOk} %`, bad],
  ], bad ? '参数偏离窗口或催化剂失活——调整温度/压力，失活则切在线烧炭再生。' : '参数在工艺窗口内——选择性合格，记录工艺参数。');
}

function stepFts(dt) {
  // 火焰摆动
  if (flareFlame) flareFlame.scale.set(1 + Math.sin(performance.now() * 0.004) * 0.08, 1.6 + Math.sin(performance.now() * 0.006) * 0.2, 1);
  if (deactLamp) deactLamp.rotation.y += dt * 2;
  drawScreen();
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepFts(dtv);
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
  front: { pos: [2, 13, 38], tgt: [1, 7, 0] },
  side: { pos: [38, 13, 8], tgt: [2, 6, 0] },
  left: { pos: [-32, 14, 20], tgt: [-7, 6, 0] },
  right: { pos: [32, 14, 20], tgt: [8, 6, 0] },
  top: { pos: [2, 38, 6], tgt: [2, 4, 0] },
  near: { pos: [7, 12, 13], tgt: [2.5, 6, 0] },
  far: { pos: [28, 24, 42], tgt: [2, 6, 0] },
  'gas-near': { pos: [-10, 12, 10], tgt: [-18, 6, -1] },
  'fts-near': { pos: [10, 11, 14], tgt: [2.5, 5.5, 0] },
  'pipe-near': { pos: [8, 7, 10], tgt: [10.5, 5, 0] },
  'tank-near': { pos: [13, 8, 10], tgt: [17.5, 3.5, 0] },
  'comp-near': { pos: [0.5, 7, 9], tgt: [-4.5, 2.5, 0.5] },
  'panel-near': { pos: [7, 14, 9], tgt: [2.5, 12, 1.8] },
  'flare-near': { pos: [18, 13, 10], tgt: [23, 9, 4] },
  'pur-near': { pos: [-6, 7, 9], tgt: [-10, 3.5, 0] },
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

/* 简易复核弹层（showEval：独立实现，避免母版遗留引用） */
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
  { q: '煤制油费托合成路线的正确流程顺序是？', opts: ['合成→净化→气化', '气化→净化→压缩→费托合成→精制', '精制→合成→气化', '气化→合成→净化'], correct: 1, why: '职业定义「操作反应器、压缩机、精馏塔等设备，生产燃料油、石蜡」——煤先气化成粗煤气，净化后经压缩机增压，费托合成增链，最后精制分割馏分。' },
  { q: '粗煤气净化不合格（硫超标）对费托合成的直接影响是？', opts: ['没有影响', '催化剂中毒、选择性下降', '油品变白', '精馏塔结冰'], correct: 1, why: '费托钴/铁催化剂对硫极敏感——净化不合格导致催化剂中毒（本页净化单元讲解）。' },
  { q: '「反应器飞温」的正确处置方向是？', opts: ['继续升温提产', '降负荷、加大急冷循环并泄压', '停压缩机即可', '不必处理'], correct: 1, why: '标准技能点「能处理反应器飞温」——飞温须降负荷、加大循环冷却并泄压（本页飞温分支演示）。' },
  { q: '催化剂积碳失活后恢复活性的正确操作是？', opts: ['直接更换整炉催化剂', '切在线烧炭再生并降负荷', '提高压力', '加大空速'], correct: 1, why: '积碳失活切在线烧炭再生恢复活性（本页失活分支演示）——失活联锁告警提示处置。' },
  { q: '合成压力偏离窗口（20~30 bar）时链烷烃选择性如何变化？', opts: ['升高', '不变', '下降', '先降后升'], correct: 2, why: '教学式 S=88−0.12×|T−250|−10×|p−25|/25：偏离窗口越远选择性越低——参数须控在窗口内（本页双滑块联动）。' },
  { q: '关于渣蜡产品储存，标准点名的工艺事故风险是？', opts: ['结冰', '自燃', '变色', '挥发'], correct: 1, why: '标准工艺事故清单点名「渣蜡自燃」——罐区温度监测与氮封是储存要点（本页罐区讲解）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '流程/联锁/异常处置三关都过了，可以进入仿真系统练整线操作。' : '回看第 2/3/4/5 章，重点复习净化、参数窗口与失活处置。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.temp = SPEC.tNom;
  P.press = SPEC.pNom;
  P.deact = false;
  if (deactLamp) deactLamp.material = CME.lampG();
  if (runLamp) runLamp.material = CME.lampG();
  drawScreen();
}
CHAPTERS.push({
  title: '煤制油工艺流程（费托路线）',
  lesson: `<p>煤间接液化费托（F-T）路线：<b>气化炉</b>（煤→粗煤气）→ <b>净化</b>（脱硫脱碳）→ <b>压缩机组</b>（增压）→ <b>费托合成反应器</b>（增链生成烷烃）→ <b>精制精馏塔</b>（分割馏分）→ <b>产品罐区</b>（燃料油/石蜡）。</p><p>职业定义「以煤为原料，操作反应器、压缩机、精馏塔、吸收塔等设备，生产燃料油、石蜡及其他烃类产品」，含煤间接液化合成操作工、煤间接液化分离操作工等工种。左侧点选单元查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选单元查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['反应温度', 't'], ['合成压力', 'p'], ['链烷烃选择性', 's'], ['催化剂', 'cat'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.temp} ℃`);
      hud.set('p', `${P.press} bar`);
      hud.set('s', `${calcS().toFixed(1)} %`);
      hud.set('cat', P.deact ? '失活 ⚠' : '活性正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 13, 38], tgt: [1, 7, 0] },
});
CHAPTERS.push({
  title: '气化与净化',
  lesson: `<p><b>气化炉</b>把煤转化为粗煤气（CO+H₂）——炉温与氧煤比是操作要点。<b>净化单元</b>脱硫脱碳：费托催化剂对硫极敏感，净化把关不严会让硫一路带进反应器、直接毒化费托催化剂（第 4 章分支的源头之一）。</p><p>压缩机组把净化合成气增压到合成压力（15~40 bar）送入反应器——「压缩机」是职业定义点名的核心设备。</p>`,
  mount(c) {
    const hud = hudCard([
      ['气化温度', 'gt'], ['氧煤比', 'or'], ['脱硫塔', 'ds'], ['压缩出口', 'cp'],
    ]);
    c.appendChild(hud.el);
    hud.set('gt', '1300 ℃（示意）');
    hud.set('or', '工艺比值');
    hud.set('ds', '串行脱硫脱碳');
    hud.set('cp', `${P.press} bar 与反应器匹配`);
  },
  hud(c) { const h = hudCard([['气化', 'g'], ['净化', 'p']]); c.appendChild(h.el); h.set('g', '煤气化'); h.set('p', '脱硫脱碳'); return h; },
  cam: { pos: [-10, 12, 12], tgt: [-12, 5, 0] },
});
CHAPTERS.push({
  title: '费托反应器与参数联动',
  lesson: `<p><b>费托合成反应器</b>（列管式固定床）：合成气在钴基催化剂上发生增链反应，长链终止后得到链烷烃——<b>反应温度</b>（窗口 235~265 ℃）与<b>合成压力</b>（窗口 20~30 bar）决定链烷烃选择性。</p><p><b>选择性教学式</b>：S = 88 − 0.12×|T−250| − 10×|p−25|/25，≥84% 合格；T 超过 270 ℃ 触发<b>飞温告警</b>（标准技能点「能处理反应器飞温」）。调整双滑块观察中控屏联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '反应温度', min: SPEC.tMin, max: SPEC.tMax, step: 5, value: P.temp, unit: ' ℃', fmt: (v) => String(v), onInput: (v) => { P.temp = v; if (!runTemp() && runLamp) runLamp.material = CME.lampG(); drawScreen(); this._sync(); } }));
    c.appendChild(mkSlider({ label: '合成压力', min: SPEC.pMin, max: SPEC.pMax, step: 1, value: P.press, unit: ' bar', fmt: (v) => String(v), onInput: (v) => { P.press = v; drawScreen(); this._sync(); } }));
    const hud = hudCard([
      ['温度', 't'], ['压力', 'p'], ['链烷烃选择性', 's'], ['窗口判定', 'win'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.temp} ℃${runTemp() ? ' ⚠飞温' : ''}`);
      hud.set('p', `${P.press} bar`);
      hud.set('s', `${calcS().toFixed(1)} %`);
      hud.set('win', sOk() ? '合格 ✓' : '偏离 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [8, 12, 12], tgt: [2.5, 6, 0] },
});
CHAPTERS.push({
  title: '催化剂积碳失活分支',
  lesson: `<p><b>催化剂积碳失活</b>是费托合成核心风险：长链烃在催化剂孔道内积碳（或硫中毒）使活性下降、选择性跌破合格线。标准要求「能判断反应器内催化剂（失活）」——切<b>在线烧炭再生</b>并降负荷恢复活性。</p><p><b>分支演示</b>：注入失活 → 选择性跌至 72%、反应器红灯+告警「切在线烧炭再生」；解除 → 活性恢复绿灯+选择性回升。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '活性正常'], ['deact', '注入积碳失活']], P.deact ? 'deact' : 'ok', (k) => setDeact(k === 'deact')));
    c.appendChild(mkWideBtn('费托工艺参数复核', () => checkProcess(), true));
    const hud = hudCard([
      ['催化剂状态', 'cat'], ['链烷烃选择性', 's'], ['再生', 'rg'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cat', P.deact ? '积碳失活 ⚠' : '正常 ✓');
      hud.set('s', `${calcS().toFixed(1)} %`);
      hud.set('rg', P.deact ? '待切烧炭再生' : '备用');
      hud.set('act', P.deact ? '切再生+降负荷' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10, 11, 14], tgt: [2.5, 5.5, 0] },
});
CHAPTERS.push({
  title: '精制与产品罐区',
  lesson: `<p><b>精制精馏塔</b>把合成油品分割成燃料油/石蜡馏分（煤间接液化分离操作工）；<b>产品罐区</b>储存燃料油与石蜡——标准点名工艺事故「<b>渣蜡自燃</b>」，罐区须温度监测与氮封。</p><p>「能识读反应器、分（离）…设备」是职业能力基础——管廊把四单元连成完整流程。</p>`,
  mount(c) {
    const hud = hudCard([
      ['塔顶馏分', 'tp'], ['侧线石蜡', 'wax'], ['罐区氮封', 'n2'], ['渣蜡风险', 'risk'],
    ]);
    c.appendChild(hud.el);
    hud.set('tp', '燃料油馏分');
    hud.set('wax', '侧线采出');
    hud.set('n2', '氮封投用');
    hud.set('risk', '渣蜡自燃 ⚠ 需监测');
  },
  hud(c) { const h = hudCard([['精制', 'r'], ['罐区', 't']]); c.appendChild(h.el); h.set('r', '分割馏分'); h.set('t', '氮封储存'); return h; },
  cam: { pos: [16, 11, 13], tgt: [12, 5, 0] },
});
CHAPTERS.push({
  title: '工艺参数记录与中控屏',
  lesson: `<p>标准要求「能控制、调节反应温度」并记录工艺参数：中央控制屏三读数（反应温度/合成压力/链烷烃选择性）按时段记录，异常波动追溯原料与操作变化——记录是操作工的过程职责。</p><p>中控屏 CanvasTexture 实时呈现三读数与判定结论（合格/偏离窗口/失活切再生/飞温泄压）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['温度记录', 'tr'], ['压力记录', 'pr'], ['选择性记录', 'sr'], ['频次', 'fq'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tr', `${P.temp} ℃`);
      hud.set('pr', `${P.press} bar`);
      hud.set('sr', `${calcS().toFixed(1)} %`);
      hud.set('fq', '每 2h 记录');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7, 14, 9], tgt: [2.5, 12, 1.8] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：费托流程顺序、净化影响、飞温处置、失活再生、压力窗口与渣蜡储存。六题全对，煤制油费托路线的工艺要点就算过关了（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [8, 18, 38], tgt: [2, 7, 0] },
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
    const key = 'edulab-gjctl-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'gas-near', 'fts-near', 'pipe-near', 'tank-near', 'comp-near', 'panel-near', 'flare-near', 'pur-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.deact = true; if (deactLamp) deactLamp.material = CME.lampR(); drawScreen(); }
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
  stepFts(0.001);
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
  stepFts(dt);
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

window.__gjCtlProcess = {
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
  setParams(o) { Object.assign(P, o); drawScreen(); },
  setDeact,
  setRun,
  checkProcess,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      temp: P.temp,
      press: P.press,
      sel: calcS(),
      selOk: sOk(),
      deact: P.deact,
      run: runTemp(),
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
  gasifierBuild();
  purifierBuild();
  compressorBuild();
  ftsBuild();
  refineBuild();
  tankBuild();
  pipeRackBuild();
  panelBuild();
  flareBuild();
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
  window.__gjCtlProcess.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-ctl-process] boot failed:', err);
}
window.addEventListener('resize', onResize);
