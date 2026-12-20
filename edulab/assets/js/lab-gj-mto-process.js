/* EduLab · 工匠学院 lab-gj-mto-process.js — 煤制烯烃（MTO）工艺三维互动实训（煤制烯烃生产工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-17 reactor-cstr 骨架上整编，场景为 MTO 简化链重建）。
   培训依据：《煤制烯烃生产工国家职业技能标准》（2025 年版·试行）职业编码 6-10-03-01（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；职业定义「操作气化炉、多级压缩机组、反应器、急冷塔等设备，生产烯烃的人员」
     （含甲醇合成操作工、甲醇制烯烃操作工工种）；知识点对应「气化炉/反应器/急冷塔识读与操作」「催化剂失活辨识」
     「工艺参数记录」层级，不编造条目号；术语（气化/合成气/甲醇/烯烃/催化剂失活/转化率/空速）为 MTO 通用工艺术语。
   教学核心：MTO 简化链（气化炉→合成气净化→甲醇合成塔→MTO 反应塔→急冷塔，五单元流程沙盘）+
     反应温度/空速 → 烯烃转化率读数联动（教学式 X = 98 − 0.15×|T−470| − 8×|SV−1.5|/1.5）+
     催化剂失活分支（积碳失活 → 切换再生指令告警，双向冒烟断言）。
   教学参数：反应温度 420~520 ℃（窗口 460~480）；空速 0.5~3 h⁻¹（窗口 1.2~1.8）；
     转化率 ≥96% 合格；失活注入 → 转化率跌至 82% 并告警（教学口径，页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 开车三步排序练习（本变体：CSTR 切连续开车，顺序与间歇不同；正确顺序即数组顺序）
const SORT_STEPS = [
  { key: 'heat', name: '① 升温', reason: '釜未达操作温度就切连续，冷进料会直接拉低釜温——反应速率不足甚至「熄火」，温度怎么也建不起来' },
  { key: 'circ', name: '② 建立循环', reason: '循环未建立就切连续，釜内浓度与温度不均，稳态建立不起来，转化率波动' },
  { key: 'switch', name: '③ 切连续', reason: '升温与循环都未建立就切连续进料，等于冷态直冲——釜温掉底、产品全不合格' },
];

// 用户参数（跨章共享；本变体按 CSTR 工况重设，母版为 stir180/jacket25/feed8 间歇口径）
// MTO 工艺教学基准（教学口径）
const SPEC = {
  tMin: 420, tMax: 520, tLo: 460, tHi: 480, tNom: 470,  // 反应温度 ℃
  svMin: 0.5, svMax: 3, svLo: 1.2, svHi: 1.8, svNom: 1.5, // 空速 h⁻¹
  xOk: 96,                                                // 转化率合格线 %
};

const P = { temp: 470, sv: 1.5, deact: false }; // 反应温度 / 空速 / 失活注入

// 烯烃转化率（教学式）：X = 98 − 0.15×|T−470| − 8×|SV−1.5|/1.5；失活注入 → 82%
const calcX = () => P.deact ? 82.0 : +(98 - 0.15 * Math.abs(P.temp - SPEC.tNom) - 8 * Math.abs(P.sv - SPEC.svNom) / 1.5).toFixed(1);
const xOk = () => calcX() >= SPEC.xOk;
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 反应釜。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 42, 95);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 9, 17);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 80;
  controls.target.set(0, 5, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(13, 24, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -22; keyLight.shadow.camera.right = 22;
  keyLight.shadow.camera.top = 24; keyLight.shadow.camera.bottom = -22;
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
  vessel: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb4bd, roughness: 0.36, metalness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }), // 釜体剖视 ghost
  vesselEdge: () => stdMat(0x5f7580, 0.5, 0.4),
  jacket: () => new THREE.MeshPhysicalMaterial({ color: 0x4a7ba8, roughness: 0.3, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  flange: () => stdMat(0x889199, 0.4, 0.7),
  motor: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
  valveRed: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.25, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.2, transmission: 0.5, depthWrite: false }),
  liquid: () => new THREE.MeshStandardMaterial({ color: 0x5fa86e, roughness: 0.24, metalness: 0.05, transparent: true, opacity: 0.82 }),
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),
  steam: () => new THREE.MeshStandardMaterial({ color: 0xe8f2f8, emissive: 0x6a8a9a, emissiveIntensity: 0.5, transparent: true, opacity: 0.4, roughness: 0.4 }),
  bubble: () => new THREE.MeshStandardMaterial({ color: 0xd8f2e2, emissive: 0x2a6a48, emissiveIntensity: 0.4, transparent: true, opacity: 0.7, roughness: 0.15 }),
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

/* 部件注册表（点选识别 + 标签，≥10） */
const PARTS = [
  { key: 'gasifier', name: '气化炉', anchor: [-16, 6, -1], desc: '煤气化生产合成气（CO+H₂）：职业定义「操作气化炉」首环节——气化炉温度与氧煤比是操作要点。' },
  { key: 'purifier', name: '合成气净化单元', anchor: [-8, 4, 0], desc: '合成气脱硫脱碳净化：催化剂对硫敏感，净化不合格会导致 MTO 催化剂中毒失活。' },
  { key: 'methsyn', name: '甲醇合成塔', anchor: [0, 5, 0], desc: '合成气合成甲醇（甲醇合成操作工工种）：合成塔温度压力控制决定甲醇品质。' },
  { key: 'mtoreactor', name: 'MTO 反应塔', anchor: [9, 7, 0], desc: '甲醇制烯烃反应塔（甲醇制烯烃操作工工种）：催化剂流化床反应——温度/空速决定烯烃转化率（本页参数联动）。' },
  { key: 'quench', name: '急冷塔', anchor: [16, 4.5, 0], desc: '反应产物急冷塔：急冷水洗终止反应并分出烯烃气——急冷塔操作是职业定义末环节。' },
  { key: 'regen', name: '再生器（烧焦）', anchor: [9, 3, 3.2], desc: '催化剂再生器：空气烧焦恢复活性——失活催化剂须切再生（本页分支演示）。' },
  { key: 'pipe', name: '单元连接管廊', anchor: [0, 8.5, -2.2], desc: '五单元连接管廊：工艺流程识读（标准「能识读气化炉、洗涤…」）的基础。' },
  { key: 'panel', name: '中央控制屏（转化率）', anchor: [0, 12, 1.5], desc: '转化率/温度/空速三读数：工艺参数记录（标准要求）与联锁告警显示。' },
  { key: 'flare', name: '火炬（放空）', anchor: [20, 10, 4], desc: '火炬放空系统：异常工况安全泄压——火炬点燃示意。' },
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

/* ============================== MTO 简化链建模 ============================== */

let flareFlame = null, deactLamp = null, screenCanvas = null, screenMesh = null;
const EXPLODE = [];
let explodeK = 0, explodeTarget = 0;
const SPLIT_Y = 10;

function registerExplode() {}
function applyExplode() { explodeK = explodeTarget; }

/* MTO 工位材质（独立表） */
const CME = {
  vessel: () => stdMat(0xa9b4bd, 0.35, 0.55),
  vesselDark: () => stdMat(0x6a7683, 0.45, 0.5),
  hot: () => new THREE.MeshStandardMaterial({ color: 0xd96a2a, emissive: 0x8a2c08, emissiveIntensity: 1.2, roughness: 0.5 }),
  pipe: () => stdMat(0x9aa4ac, 0.4, 0.6),
  rack: () => stdMat(0x565e66, 0.5, 0.5),
  flame: () => new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xc86a10, emissiveIntensity: 2.0, roughness: 0.4, transparent: true, opacity: 0.85 }),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.4, roughness: 0.4 }),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
  screenBg: () => stdMat(0x0d1a14, 0.5, 0.1),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(48, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 气化炉（立式大炉） */
function gasifierBuild() {
  const g = partGroup(machine, 'gasifier');
  g.add(mesh(cyl(2.6, 2.6, 10, 22), CME.vessel(), { p: [0, 5, 0], cast: true }));
  g.add(mesh(cyl(2.65, 2.65, 0.6, 22), CME.vesselDark(), { p: [0, 10.2, 0] }));
  g.add(mesh(cyl(1.0, 1.0, 1.4, 14), CME.vesselDark(), { p: [0, 11.0, 0] }));
  g.add(mesh(cyl(0.7, 0.7, 2.2, 10), CME.hot(), { p: [2.0, 1.6, 0], r: [0, 0, 1.0] })); // 进煤口
  g.add(mesh(cyl(0.5, 0.5, 2.0, 10), CME.pipe(), { p: [-2.2, 8.8, 0.8], r: [0.4, 0, 0.8] }));
  g.position.set(-16, 0, -1);
}

/* 合成气净化单元（卧罐组） */
function purifierBuild() {
  const g = partGroup(machine, 'purifier');
  for (const x of [-1.6, 1.6]) {
    g.add(mesh(cyl(1.3, 1.3, 4.6, 18), CME.vessel(), { p: [x, 2.6, 0], cast: true }));
    g.add(mesh(cyl(1.35, 1.35, 0.4, 18), CME.vesselDark(), { p: [x, 4.7, 0] }));
  }
  g.add(mesh(cyl(0.4, 0.4, 3.2, 10), CME.pipe(), { p: [0, 3.6, 0], r: [0, 0, Math.PI / 2] }));
  g.position.set(-8, 0, 0);
}

/* 甲醇合成塔 */
function methSynBuild() {
  const g = partGroup(machine, 'methsyn');
  g.add(mesh(cyl(2.0, 2.0, 8, 22), CME.vessel(), { p: [0, 4, 0], cast: true }));
  g.add(mesh(cyl(2.05, 2.05, 0.5, 22), CME.vesselDark(), { p: [0, 8.2, 0] }));
  g.add(mesh(box(1.6, 2.2, 0.3), CME.screenBg(), { p: [1.4, 2.2, 1.2] }));
  g.position.set(0, 0, 0);
}

/* MTO 反应塔（流化床） */
function mtoBuild() {
  const g = partGroup(machine, 'mtoreactor');
  g.add(mesh(cyl(2.2, 1.6, 9, 22), CME.vessel(), { p: [0, 4.5, 0], cast: true }));
  g.add(mesh(cyl(2.25, 2.25, 0.5, 22), CME.vesselDark(), { p: [0, 9.2, 0] }));
  g.add(mesh(cyl(1.2, 1.2, 2.4, 16), CME.vesselDark(), { p: [0, 10.6, 0] }));
  g.add(mesh(cyl(0.9, 0.9, 3.0, 14), CME.pipe(), { p: [-2.6, 6.5, 0.5], r: [0.3, 0, 0.7] }));
  g.position.set(9, 0, 0);
}

/* 急冷塔 */
function quenchBuild() {
  const g = partGroup(machine, 'quench');
  g.add(mesh(cyl(1.7, 1.7, 7, 20), CME.vessel(), { p: [0, 3.5, 0], cast: true }));
  g.add(mesh(cyl(1.75, 1.75, 0.45, 20), CME.vesselDark(), { p: [0, 7.2, 0] }));
  g.add(mesh(box(1.4, 1.0, 0.3), CME.white(), { p: [0, 4.5, 1.75] }));
  g.position.set(16, 0, 0);
}

/* 再生器（烧焦） */
function regenBuild() {
  const g = partGroup(machine, 'regen');
  g.add(mesh(cyl(1.6, 1.6, 4.5, 20), CME.vesselDark(), { p: [0, 2.25, 0], cast: true }));
  g.add(mesh(cyl(0.55, 0.55, 2.6, 12), CME.pipe(), { p: [-1.2, 5.4, 0], r: [0.3, 0, 0.5] }));
  deactLamp = mesh(cyl(0.3, 0.3, 0.4, 12), CME.lampR(), { p: [1.4, 3.4, 0] });
  deactLamp.material.userData.keepEmissive = true;
  g.add(deactLamp);
  g.position.set(9, 0, 3.2);
}

/* 单元连接管廊 */
function pipeRackBuild() {
  const g = partGroup(machine, 'pipe');
  g.add(bakedMesh([
    [box(36, 0.35, 0.35), 0, 8.2, -2.2],
    [box(36, 0.35, 0.35), 0, 8.9, -2.2],
  ], CME.rack()));
  const posts = [];
  for (let i = 0; i < 6; i++) posts.push([box(0.3, 8.4, 0.3), -15 + i * 6.4, 4.2, -2.2]);
  g.add(bakedMesh(posts, CME.rack()));
  for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.32, 0.32, 34, 10), CME.pipe(), { p: [0, 8.5 + i * 0.6, -2.2], r: [0, 0, Math.PI / 2] }));
}

/* 中央控制屏（转化率 CanvasTexture） */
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
  g.position.set(0, 10.5, 1.5);
}

function drawScreen() {
  if (!screenCanvas) return;
  const c = screenCanvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = '#7d97a8';
  c.font = '10px sans-serif';
  c.fillText(`T=${P.temp}℃  SV=${P.sv.toFixed(1)}h⁻¹`, 12, 16);
  const x = calcX();
  c.font = '22px sans-serif';
  c.fillStyle = xOk() ? '#5ad0a0' : '#e06a5a';
  c.fillText(`转化率 ${x.toFixed(1)}%`, 40, 52);
  c.font = '12px sans-serif';
  c.fillStyle = xOk() ? '#5ad0a0' : '#e06a5a';
  c.fillText(P.deact ? '催化剂失活 ⚠ 切再生' : xOk() ? '工艺窗口内 ✓' : '偏离窗口，调整参数', 44, 80);
  if (screenMesh) screenMesh.material.map.needsUpdate = true;
}

/* 火炬 */
function flareBuild() {
  const g = partGroup(machine, 'flare');
  g.add(mesh(cyl(0.3, 0.4, 10, 12), CME.rack(), { p: [0, 5, 0] }));
  flareFlame = mesh(new THREE.SphereGeometry(1.1, 14, 12), CME.flame(), { p: [0, 10.8, 0] });
  flareFlame.scale.set(1, 1.6, 1);
  g.add(flareFlame);
  g.position.set(20, 0, 4);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与工艺动态 ============================== */

const state = {
  alarm: null,
  cycle: 0, temp: 24,
  press: null, running2: false, runW: 0, cleaned: false,
  _lv: 0, formed: false,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 失活分支（工单双向落点） */
function setDeact(b) {
  P.deact = !!b;
  if (deactLamp) deactLamp.material = b ? CME.lampR() : CME.lampG();
  if (b) setAlarm(`催化剂失活告警：转化率跌至 ${calcX().toFixed(1)}%（低于 ${SPEC.xOk}%）——切再生器烧焦再生`);
  else { clearAlarm(); toast('✓ 催化剂再生完成：活性恢复，转化率回升', 'ok', 3200); }
  drawScreen();
  hudRefresh();
}

/* 工艺复核 */
function checkProcess() {
  const x = calcX();
  const bad = !xOk();
  showEval('MTO 工艺参数复核（教学口径）', [
    ['反应温度', `${P.temp} ℃`, P.temp < SPEC.tLo || P.temp > SPEC.tHi],
    ['空速', `${P.sv.toFixed(1)} h⁻¹`, P.sv < SPEC.svLo || P.sv > SPEC.svHi],
    ['烯烃转化率', `${x.toFixed(1)} %`, bad],
    ['合格线', `≥ ${SPEC.xOk} %`, bad],
  ], bad ? '参数偏离窗口或催化剂失活——调整温度/空速，失活则切再生。' : '参数在工艺窗口内——转化率合格，记录工艺参数。');
}

function stepMTO(dt) {
  // 火焰摆动
  if (flareFlame) flareFlame.scale.set(1 + Math.sin(performance.now() * 0.004) * 0.08, 1.6 + Math.sin(performance.now() * 0.006) * 0.2, 1);
  // 炉膛热示意
  if (deactLamp) deactLamp.rotation.y += dt * 2;
  drawScreen();
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepMTO(dtv);
}

/* 兼容空转（reactor-cstr 旧引用） */
function stepSim(dt) { stepMTO(dt); }
function updateCstr() {}
function drawCstrScreen() {}
function ionsBuild() {}
function applyMode() {}
function setRate() {}
function shiftTo() {}
function jacketInstBuild() {}
function stepJacket() {}
function packBuild2() {}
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
  front: { pos: [2, 13, 36], tgt: [0, 7, 0] },
  side: { pos: [36, 13, 8], tgt: [0, 6, 0] },
  left: { pos: [-30, 14, 20], tgt: [-6, 6, 0] },
  right: { pos: [30, 14, 20], tgt: [6, 6, 0] },
  top: { pos: [0, 36, 6], tgt: [0, 4, 0] },
  near: { pos: [13, 12, 13], tgt: [9, 6, 0] },
  far: { pos: [26, 22, 40], tgt: [0, 6, 0] },
  'gas-near': { pos: [-8, 12, 10], tgt: [-16, 6, -1] },
  'mto-near': { pos: [4, 12, 12], tgt: [9, 6, 0] },
  'regen-near': { pos: [5, 7, 9], tgt: [9, 2.5, 3.2] },
  'quench-near': { pos: [12, 8, 9], tgt: [16, 4.5, 0] },
  'panel-near': { pos: [4, 14, 8], tgt: [0, 12, 1.5] },
  'flare-near': { pos: [15, 13, 10], tgt: [20, 9, 4] },
  'pur-near': { pos: [-5, 7, 9], tgt: [-8, 3.5, 0] },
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
  { q: '煤制烯烃（MTO）工艺的正确流程顺序是？', opts: ['甲醇→煤气化→合成气→烯烃', '煤气化→合成气→甲醇合成→MTO 反应→急冷', '烯烃→甲醇→合成气', '合成气→烯烃→甲醇'], correct: 1, why: '职业定义「操作气化炉、多级压缩机组、反应器、急冷塔等设备，生产烯烃」——煤先气化成合成气再合成甲醇，甲醇经 MTO 反应塔生成烯烃后急冷。' },
  { q: '合成气净化不合格（含硫超标）对 MTO 的直接影响是？', opts: ['没有影响', 'MTO 催化剂中毒失活', '甲醇变色', '急冷塔结垢'], correct: 1, why: '催化剂对硫敏感——净化不合格导致催化剂中毒失活、转化率下跌（本页失活分支演示）。' },
  { q: '催化剂失活后恢复活性的正确操作是？', opts: ['更换全部催化剂', '切再生器空气烧焦再生', '提高反应温度', '加大空速'], correct: 1, why: '积碳失活切再生器烧焦再生恢复活性（本页再生器分支演示）——失活联锁告警提示切换。' },
  { q: '反应温度偏离工艺窗口（460~480 ℃）时转化率如何变化？', opts: ['升高', '不变', '下降', '先升后稳'], correct: 2, why: '教学式 X=98−0.15×|T−470|−…：偏离窗口温度越远转化率越低——参数须控制在窗口内（本页滑块联动）。' },
  { q: '反应产物出 MTO 反应塔后为什么要进急冷塔？', opts: ['加压', '终止反应并分出烯烃气', '加热', '脱色'], correct: 1, why: '急冷水洗终止二次反应并分出烯烃气——「急冷塔」是职业定义末环节设备。' },
  { q: '工艺参数记录的要求是？', opts: ['不用记录', '按标准记录工艺参数（温度/空速/转化率等）', '只记报警', '年终汇总'], correct: 1, why: '标准要求工艺参数记录——本页中央控制屏三读数即记录来源。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '开车/联锁/异常处置三关都过了，可以在仿真系统上练整车操作。' : '回看第 2/3/5/6 章，重点复习开车顺序与联锁保护。'}</p></div>`;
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
  P.temp = 470;
  P.sv = 1.5;
  P.deact = false;
  if (deactLamp) deactLamp.material = CME.lampG();
  state.cycle = 0;
  state.temp = 24;
  state.press = null;
  state.running2 = false;
  state.runW = 0;
  state.cleaned = false;
  drawScreen();
}
CHAPTERS.push({
  title: 'MTO 工艺流程（五单元）',
  lesson: `<p>煤制烯烃简化链五单元：<b>气化炉</b>（煤→合成气）→ <b>净化</b>（脱硫脱碳）→ <b>甲醇合成塔</b> → <b>MTO 反应塔</b>（甲醇→烯烃）→ <b>急冷塔</b>（终止反应分烯烃气）+ 再生器与火炬辅助系统。</p><p>职业定义「操作气化炉、多级压缩机组、反应器、急冷塔等设备，生产烯烃的人员」，含甲醇合成操作工、甲醇制烯烃操作工两个工种。左侧点选单元查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选单元查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['反应温度', 't'], ['空速', 'sv'], ['转化率', 'x'], ['催化剂', 'cat'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.temp} ℃`);
      hud.set('sv', `${P.sv.toFixed(1)} h⁻¹`);
      hud.set('x', `${calcX().toFixed(1)} %`);
      hud.set('cat', P.deact ? '失活 ⚠' : '活性正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 13, 36], tgt: [0, 7, 0] },
});
CHAPTERS.push({
  title: '气化与净化',
  lesson: `<p><b>气化炉</b>把煤转化为合成气（CO+H₂）——气化温度与氧煤比是操作要点（标准「能识读气化炉、洗涤…」）。<b>净化单元</b>脱硫脱碳：MTO 催化剂对硫敏感，净化不合格直接导致催化剂中毒失活（第 5 章分支的源头）。</p><p>观察卧罐组净化单元与气化炉的连接管廊——工艺流程识读是操作工基础能力。</p>`,
  mount(c) {
    const hud = hudCard([
      ['气化温度', 'gt'], ['氧煤比', 'or'], ['脱硫', 'ds'], ['净化指标', 'pu'],
    ]);
    c.appendChild(hud.el);
    hud.set('gt', '1300 ℃（示意）');
    hud.set('or', '工艺比值');
    hud.set('ds', '脱硫塔串行');
    hud.set('pu', '硫含量达标');
  },
  hud(c) { const h = hudCard([['气化', 'g'], ['净化', 'p']]); c.appendChild(h.el); h.set('g', '煤气化'); h.set('p', '脱硫脱碳'); return h; },
  cam: { pos: [-8, 12, 10], tgt: [-16, 6, -1] },
});
CHAPTERS.push({
  title: '甲醇合成与 MTO 反应',
  lesson: `<p><b>甲醇合成塔</b>（甲醇合成操作工）：合成气在催化剂下合成甲醇。<b>MTO 反应塔</b>（甲醇制烯烃操作工）：甲醇在流化床催化剂上转化为烯烃——<b>反应温度</b>（窗口 460~480 ℃）与<b>空速</b>（窗口 1.2~1.8 h⁻¹）决定转化率。</p><p><b>转化率教学式</b>：X = 98 − 0.15×|T−470| − 8×|SV−1.5|/1.5，≥96% 合格。调整双滑块观察中央控制屏转化率联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '反应温度', min: SPEC.tMin, max: SPEC.tMax, step: 5, value: P.temp, unit: ' ℃', fmt: (v) => String(v), onInput: (v) => { P.temp = v; drawScreen(); this._sync(); } }));
    c.appendChild(mkSlider({ label: '空速', min: SPEC.svMin, max: SPEC.svMax, step: 0.1, value: P.sv, unit: ' h⁻¹', fmt: (v) => v.toFixed(1), onInput: (v) => { P.sv = v; drawScreen(); this._sync(); } }));
    const hud = hudCard([
      ['温度', 't'], ['空速', 'sv'], ['转化率', 'x'], ['窗口判定', 'win'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.temp} ℃`);
      hud.set('sv', `${P.sv.toFixed(1)} h⁻¹`);
      hud.set('x', `${calcX().toFixed(1)} %`);
      hud.set('win', xOk() ? '合格 ✓' : '偏离 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 12, 12], tgt: [9, 6, 0] },
});
CHAPTERS.push({
  title: '催化剂失活分支',
  lesson: `<p><b>催化剂失活</b>是 MTO 核心风险：积碳或硫中毒使活性下降、转化率跌破合格线。标准要求辨识失活并及时处理——失活催化剂切<b>再生器</b>空气烧焦再生恢复活性。</p><p><b>分支演示</b>：注入失活 → 转化率跌至 82%、再生器红灯+告警「切再生器烧焦再生」；解除 → 活性恢复绿灯+转化率回升。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '活性正常'], ['deact', '注入失活']], P.deact ? 'deact' : 'ok', (k) => setDeact(k === 'deact')));
    c.appendChild(mkWideBtn('MTO 工艺参数复核', () => checkProcess(), true));
    const hud = hudCard([
      ['催化剂状态', 'cat'], ['转化率', 'x'], ['再生器', 'rg'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cat', P.deact ? '失活 ⚠' : '正常 ✓');
      hud.set('x', `${calcX().toFixed(1)} %`);
      hud.set('rg', P.deact ? '待切再生' : '备用');
      hud.set('act', P.deact ? '切再生烧焦' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [5, 7, 9], tgt: [9, 2.5, 3.2] },
});
CHAPTERS.push({
  title: '急冷塔与火炬',
  lesson: `<p><b>急冷塔</b>水洗急冷终止二次反应、分出烯烃气去分离单元；<b>火炬</b>是异常工况安全泄放的最后一道屏障（点燃示意）。</p><p>中央控制屏（转化率/温度/空速三读数）按标准要求做工艺参数记录——记录是操作工的过程职责。</p>`,
  mount(c) {
    const hud = hudCard([
      ['急冷水', 'qw'], ['烯烃气', 'ol'], ['火炬', 'fl'], ['参数记录', 'rec'],
    ]);
    c.appendChild(hud.el);
    hud.set('qw', '循环水洗');
    hud.set('ol', '去分离单元');
    hud.set('fl', '点燃待命');
    hud.set('rec', '中控三读数记录');
  },
  hud(c) { const h = hudCard([['急冷', 'q'], ['火炬', 'f']]); c.appendChild(h.el); h.set('q', '终止反应'); h.set('f', '安全泄放'); return h; },
  cam: { pos: [12, 8, 9], tgt: [16, 4.5, 0] },
});
CHAPTERS.push({
  title: '工艺参数记录与中控屏',
  lesson: `<p>标准要求「记录烧结设备工艺参数、炉内温度」同类的过程记录职责同样适用于 MTO：中央控制屏三读数（反应温度/空速/转化率）按时段记录，异常波动追溯操作与原料变化。</p><p>记录是操作工的过程职责——中控屏 CanvasTexture 实时呈现三读数与判定结论（合格/偏离窗口/失活切再生）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['温度记录', 'tr'], ['空速记录', 'sr'], ['转化率记录', 'xr'], ['频次', 'fq'],
    ]);
    c.appendChild(hud.el);
    hud.set('tr', `${P.temp} ℃`);
    hud.set('sr', `${P.sv.toFixed(1)} h⁻¹`);
    hud.set('xr', `${calcX().toFixed(1)} %`);
    hud.set('fq', '每 2h 记录');
  },
  hud(c) { const h = hudCard([['中控屏', 's'], ['记录', 'r']]); c.appendChild(h.el); h.set('s', '三读数'); h.set('r', '按时段'); return h; },
  cam: { pos: [4, 14, 8], tgt: [0, 12, 1.5] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：MTO 流程顺序、净化影响、失活处置、温度窗口、急冷作用与参数记录。六题全对，煤制烯烃的工艺要点就算过关了（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 17, 34], tgt: [0, 7, 0] },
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
    const key = 'edulab-gjcstr-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'gas-near', 'mto-near', 'regen-near', 'quench-near', 'panel-near', 'flare-near', 'pur-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.deact = true; if (deactLamp) deactLamp.material = CME.lampR(); drawScreen(); }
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
  stepMTO(0.001);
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
  stepMTO(dt);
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

window.__gjMto = {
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
  checkProcess,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      temp: P.temp,
      sv: P.sv,
      x: calcX(),
      xOk: xOk(),
      deact: P.deact,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
function checkMesh() {
  checkProcess();
}

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  gasifierBuild();
  purifierBuild();
  methSynBuild();
  mtoBuild();
  quenchBuild();
  regenBuild();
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
  window.__gjMto.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-mto-process] boot failed:', err);
}
window.addEventListener('resize', onResize);
