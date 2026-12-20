/* EduLab · 工匠学院 lab-gj-chemical-analysis.js — 化学检验三维互动实训（化学检验员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-17 reactor-batch 骨架上整编，场景为化验台重建）。
   培训依据：《化学检验员国家职业技能标准》（2025 年版·试行）职业编码 6-31-03-01（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「酸碱滴定法原理与操作」「分析天平使用」「玻璃仪器洗涤与干燥」
     「滴定管、移液管选用」「标准滴定溶液配制」「数据处理（平行样偏差）」层级，不编造条目号；
     术语（滴定管/锥形瓶/移液管/分析天平/通风柜/标准滴定溶液/指示剂/终点/平行样）与标准用词一致。
   教学核心：化验台场景（滴定管/锥形瓶/移液管/分析天平/通风柜/铁架台/试剂瓶）+ 滴定色变动画（终点粉红）+
     滴定速率/标准液浓度 → 终点体积与计算结果联动（V终 = c样×V样/c标，教学式）+ 平行样相对偏差（0.5% 判据）+
     玻璃仪器洗涤顺序 6 步排序（错序 → 污染告警，双向冒烟断言）。
   教学参数：试样浓度 c样=0.0980 mol/L（固定）、取样体积 V样=25.00 mL；V终 = 0.0980×25/c标：
     c标=0.1000 → V终=24.50 mL；c标=0.0900 → 27.22；c标=0.1100 → 22.27。平行样相对偏差 = |V1−V2|/V1×100%，
     注入偏差 0.8% > 0.5% 判超差（教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
// 化学检验教学基准（教学口径）
const SPEC = {
  cSample: 0.0980,   // 试样浓度 mol/L（固定）
  vSample: 25.00,    // 取样体积 mL
  devOk: 0.5,        // 平行样相对偏差合格线 %
};

// 玻璃仪器洗涤顺序排序练习（正确顺序即数组顺序；错序 → 污染告警）
const SORT_STEPS = [
  { key: 'tap',    name: '① 自来水冲去尘', reason: '先冲去表面灰尘与可溶杂质，防止洗液被稀释失效' },
  { key: 'soak',   name: '② 洗液浸泡', reason: '未冲尘就泡洗液，油污与颗粒会消耗洗液、降低洗涤效果' },
  { key: 'tap2',   name: '③ 自来水冲净洗液', reason: '洗液残留会污染后续实验，必须先冲净再润洗' },
  { key: 'dist',   name: '④ 蒸馏水润洗 2~3 次', reason: '自来水中钙镁离子会干扰滴定，须用蒸馏水润洗去除' },
  { key: 'rinse',  name: '⑤ 待测液润洗 3 次', reason: '管内残留蒸馏水会稀释待测液导致浓度偏低——滴定误差的主要来源' },
  { key: 'fill',   name: '⑥ 装液并排气泡', reason: '尖嘴有气泡会使体积读数偏大，装液后须排气泡调零' },
];

const P = { rate: 2.0, cStd: 0.1000, devInject: false }; // 滴定速率 mL/min / 标准液浓度 mol/L / 平行样偏差注入

// 教学式：V终 = c样 × V样 / c标
const calcVEnd = () => (SPEC.cSample * SPEC.vSample / P.cStd);
const calcCSample = () => (P.cStd * calcVEnd() / SPEC.vSample);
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 化验台。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  { key: 'burette', name: '滴定管（酸式）', anchor: [-5, 27, 1.5], desc: '滴定分析的核心量器：管身刻度读数至 0.01 mL，活塞控制流速；「滴定管、移液管选用」是标准技能要求。' },
  { key: 'flask', name: '锥形瓶（滴定瓶）', anchor: [-5, 16, 1.5], desc: '盛接试样与指示剂：滴定终点时瓶内溶液由无色变粉红（酚酞指示剂）且半分钟不褪色即为终点。' },
  { key: 'pipette', name: '移液管（25 mL）', anchor: [3, 18, -2], desc: '精确移取 25.00 mL 试样：放液后停留 15 s 并旋转，不得吹出残留液——移液误差直接进入结果。' },
  { key: 'balance', name: '分析天平', anchor: [9.5, 16, -2], desc: '称量至 0.0001 g：标准明确「能确认分析天平」状态；称量前调零、称量时关天平门防气流扰动。' },
  { key: 'hood', name: '通风柜', anchor: [0, 22, -10], desc: '处理挥发性试剂的必备通风设备：配制腐蚀性洗液与挥发性标准溶液应在通风柜内进行。' },
  { key: 'stand', name: '铁架台（滴定台）', anchor: [-5, 20, 3.2], desc: '固定滴定管的支架：底座稳固、滴定管垂直夹持，尖嘴伸入锥形瓶口内约 1 cm。' },
  { key: 'bottle', name: '标准滴定溶液瓶', anchor: [-12, 16.5, -1.5], desc: '盛装 NaOH 标准滴定溶液：浓度需定期标定；标签注明浓度、配制日期与有效期。' },
  { key: 'indic', name: '指示剂瓶（酚酞）', anchor: [-9, 15, 2.5], desc: '酚酞指示剂：pH 8.2~10.0 无色→粉红，酸碱滴定的终点判据；滴加 2~3 滴即可。' },
  { key: 'bench', name: '化验台', anchor: [0, 6, 0], desc: '实验操作台面：耐腐蚀理化板，仪器按「左取右放」习惯布置，台面保持干燥整洁。' },
  { key: 'waste', name: '废液缸', anchor: [14, 14.5, -1], desc: '废液分类收集：酸碱废液不得直接倒入下水道——「化学实验室废弃物管理」规范要求。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模 ============================== */

const machine = new THREE.Group();
let bubbles = [];
function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

/* ============================== 化验台建模 ============================== */

let buretteLiquid, flaskLiquid, flaskLiquid2, titrantDrop = null;
let stirBar = null, balanceDoor = null, hoodDoor = null;

/* 化验台材质（独立表） */
const CME = {
  bench: () => stdMat(0x5b636d, 0.55, 0.3),
  benchTop: () => stdMat(0x2f3a44, 0.35, 0.15),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0xcfe4ee, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  glassHi: () => new THREE.MeshPhysicalMaterial({ color: 0xdff0f8, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
  liquid: () => new THREE.MeshPhysicalMaterial({ color: 0xcfe8ef, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.5 }),
  pink: () => new THREE.MeshPhysicalMaterial({ color: 0xe87a9a, roughness: 0.2, transparent: true, opacity: 0.62 }),
  steel: () => stdMat(0x9aa4ac, 0.35, 0.8),
  steelDark: () => stdMat(0x565e66, 0.5, 0.6),
  hood: () => stdMat(0x51616f, 0.5, 0.4),
  label: () => stdMat(0xe8e4d8, 0.7, 0.02),
  brown: () => stdMat(0x6e4a32, 0.4, 0.2),
  redAct: () => stdMat(0xa8403a, 0.45, 0.3),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(46, 48), stdMat(0x2a333c, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 化验台（柜体+台面+柜门） */
function benchBuild() {
  const g = partGroup(machine, 'bench');
  g.add(mesh(box(38, 12, 15), CME.bench(), { p: [0, 6, 0], cast: true, recv: true }));
  g.add(mesh(box(38.4, 0.8, 15.4), CME.benchTop(), { p: [0, 12.2, 0], recv: true }));
  for (const x of [-9.5, 0, 9.5]) g.add(mesh(box(7.6, 9.6, 0.3), CME.steelDark(), { p: [x, 6, 7.55] })); // 柜门
  g.add(mesh(box(38.4, 0.24, 15.4), CME.steelDark(), { p: [0, 0.4, 0] })); // 踢脚
}

/* 通风柜（台后大柜，正面拉门 ghost） */
function hoodBuild() {
  const g = partGroup(machine, 'hood');
  g.add(bakedMesh([
    [box(21, 26, 0.6), 0, 13, -14.2],
    [box(0.6, 26, 9), -10.5, 13, -9.7],
    [box(0.6, 26, 9), 10.5, 13, -9.7],
    [box(21, 0.6, 9), 0, 26, -9.7],
    [box(21, 4, 9), 0, 2, -9.7],
  ], CME.hood()));
  hoodDoor = mesh(box(19.6, 18, 0.25), CME.glass(), { p: [0, 14, -9.6] });
  g.add(hoodDoor);
  g.add(mesh(box(8, 1.2, 0.5), CME.steelDark(), { p: [0, 24.5, -9.5] })); // 导风罩
  // 柜内台面与烧杯架（避免空柜）
  g.add(mesh(box(20, 0.6, 8.4), CME.steelDark(), { p: [0, 4.3, -9.7] }));
  for (const x of [-5, 0, 5]) {
    g.add(mesh(new THREE.CylinderGeometry(1.1, 1.3, 3.0, 16), CME.glassHi(), { p: [x, 6.2, -9.7] }));
    g.add(mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 12), CME.liquid(), { p: [x, 6.6, -9.7] }));
  }
}

/* 铁架台（立杆+底座+滴定管夹） */
function standBuild() {
  const g = partGroup(machine, 'stand');
  g.add(mesh(cyl(3.2, 3.6, 0.7, 24), CME.steelDark(), { p: [-5, 12.6, 3.2], cast: true }));
  g.add(mesh(cyl(0.28, 0.28, 22, 12), CME.steel(), { p: [-5, 23.5, 3.4] }));
  g.add(mesh(box(1.6, 0.5, 0.4), CME.steel(), { p: [-4.55, 26.5, 2.4], r: [0, 0, 0.5] })); // 滴定管夹
}

/* 滴定管（玻璃管+刻度+活塞+尖嘴+液面） */
function buretteBuild() {
  const g = partGroup(machine, 'burette');
  g.add(mesh(cyl(0.55, 0.55, 10.5, 16), CME.glass(), { p: [-5, 27.5, 1.5] }));
  buretteLiquid = mesh(cyl(0.42, 0.42, 9.2, 14), CME.liquid(), { p: [-5, 27.9, 1.5] });
  buretteLiquid.name = 'titrant-surface';
  g.add(buretteLiquid);
  g.add(mesh(cyl(0.24, 0.24, 1.0, 10), CME.steel(), { p: [-5, 21.6, 1.5] })); // 活塞
  g.add(mesh(box(0.16, 0.6, 0.16), CME.steel(), { p: [-5, 20.8, 1.5] })); // 手柄
  g.add(mesh(cyl(0.14, 0.05, 1.2, 10), CME.glass(), { p: [-5, 20.3, 1.5] })); // 尖嘴
  for (let i = 0; i < 8; i++) g.add(mesh(box(0.5, 0.06, 0.06), CME.white(), { p: [-4.62, 24 + i * 1.1, 1.5] })); // 刻度
}

/* 锥形瓶（锥体+颈口+试样液体） */
function flaskBuild() {
  const g = partGroup(machine, 'flask');
  const cone = mesh(new THREE.CylinderGeometry(0.95, 3.6, 7.2, 24), CME.glassHi(), { p: [-5, 15.9, 1.5] });
  g.add(cone);
  g.add(mesh(cyl(0.95, 0.95, 1.6, 18), CME.glassHi(), { p: [-5, 20.2, 1.5] }));
  g.add(mesh(new THREE.TorusGeometry(0.98, 0.09, 8, 20), CME.glassHi(), { p: [-5, 21.0, 1.5], r: [Math.PI / 2, 0, 0] })); // 瓶口卷边
  flaskLiquid = mesh(new THREE.CylinderGeometry(3.05, 3.5, 2.2, 22), CME.liquid(), { p: [-5, 14.4, 1.5] });
  g.add(flaskLiquid);
  flaskLiquid2 = mesh(new THREE.CylinderGeometry(2.2, 3.05, 2.6, 22), CME.liquid(), { p: [-5, 16.8, 1.5] });
  flaskLiquid2.visible = false;
  g.add(flaskLiquid2);
  stirBar = mesh(cyl(0.18, 0.18, 1.6, 8), CME.white(), { p: [-5, 13.4, 1.5], r: [0, 0, Math.PI / 2] });
  g.add(stirBar);
}

/* 移液管（架+管） */
function pipetteBuild() {
  const g = partGroup(machine, 'pipette');
  g.add(bakedMesh([
    [box(0.4, 8, 0.4), 0, 4, 0],
    [box(3.4, 0.4, 0.4), 0.9, 8.2, 0],
  ], CME.steelDark()));
  g.add(mesh(cyl(0.3, 0.3, 9.5, 14), CME.glass(), { p: [0.9, 16.6, -2] }));
  g.add(mesh(cyl(0.5, 0.5, 1.0, 14), CME.glass(), { p: [0.9, 21.2, -2] })); // 鼓肚
  g.position.set(3, 12, 0);
}

/* 分析天平（罩+秤盘+显示屏） */
function balanceBuild() {
  const g = partGroup(machine, 'balance');
  g.add(mesh(box(4.6, 3.6, 4.2), CME.white(), { p: [0, 1.8, 0], cast: true }));
  g.add(mesh(cyl(1.6, 1.6, 0.25, 20), CME.steel(), { p: [0, 3.7, 0] }));
  balanceDoor = mesh(box(4.0, 2.8, 3.2), CME.glass(), { p: [0, 4.4, 0] });
  g.add(balanceDoor);
  g.add(mesh(box(2.4, 1.0, 0.3), stdMat(0x1d3a2c, 0.4, 0.1), { p: [0, 2.2, 2.15] }));
  g.position.set(9.5, 12.6, -2);
}

/* 标准液试剂瓶 */
function bottleBuild() {
  const g = partGroup(machine, 'bottle');
  g.add(mesh(cyl(1.5, 1.7, 5.6, 18), CME.glass(), { p: [0, 2.8, 0], cast: true }));
  g.add(mesh(cyl(0.6, 0.6, 1.2, 12), CME.glass(), { p: [0, 6.1, 0] }));
  g.add(mesh(box(2.6, 2.0, 0.1), CME.label(), { p: [0, 3.2, 1.66] }));
  g.position.set(-12, 12.6, -1.5);
}

/* 指示剂瓶（棕色滴瓶） */
function indicBuild() {
  const g = partGroup(machine, 'indic');
  g.add(mesh(cyl(1.0, 1.1, 3.0, 16), CME.brown(), { p: [0, 1.5, 0], cast: true }));
  g.add(mesh(cyl(0.35, 0.35, 0.9, 10), CME.brown(), { p: [0, 3.4, 0] }));
  g.position.set(-9, 12.6, 2.5);
}

/* 废液缸 */
function wasteBuild() {
  const g = partGroup(machine, 'waste');
  g.add(mesh(cyl(2.6, 2.2, 3.6, 20), CME.white(), { p: [0, 1.8, 0], cast: true }));
  g.add(mesh(cyl(2.2, 2.2, 0.3, 20), CME.liquid(), { p: [0, 3.3, 0] }));
  g.position.set(14, 12.6, -1);
}

/* 滴定液滴（滴定时可见） */
function dropBuild() {
  titrantDrop = mesh(new THREE.SphereGeometry(0.16, 10, 8), CME.liquid(), { p: [-5, 20.0, 1.5] });
  titrantDrop.visible = false;
  titrantDrop.name = 'part-none';
  machine.add(titrantDrop);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与滴定动态 ============================== */

const state = {
  alarm: null,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按洗涤顺序依次点选步骤（自来水冲 → 洗液泡 → 冲净 → 蒸馏水润 → 待测液润 → 装液排气泡）' },
  running: false,        // 滴定进行中
  vDone: 0,              // 已滴定体积 mL
  atEnd: false,          // 到达终点（粉红）
  T: 24,                 // 台面温度（沿用温控读数位做室温）
  running2: false, runW: 0, cleaned: false, press: null,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 滴定启停 */
function titrateRun() { if (!state.atEnd) { state.running = true; } }
function titrateStop() { state.running = false; }
function titrateReset() { state.running = false; state.vDone = 0; state.atEnd = false; flaskLiquid.visible = true; flaskLiquid2.visible = false; applyLiquid(); }

/* 平行样偏差（教学注入：默认 0.42% 合格 / 注入 0.8% 超差） */
function devPercent() { return P.devInject ? 0.8 : 0.42; }

function applyLiquid() {
  // 滴定管液面：vDone 越多液面越低（0→9.2 顶满）
  const full = 9.2;
  const used = state.vDone / 30 * full;
  const h = Math.max(0.3, full - used);
  buretteLiquid.scale.set(1, h / full, 1);
  buretteLiquid.position.y = 23.3 + h / 2;
  // 锥形瓶色变：接近终点转粉红
  const near = state.vDone > calcVEnd() * 0.82;
  flaskLiquid.material = near ? CME.pink() : CME.liquid();
  if (state.atEnd && flaskLiquid2) { flaskLiquid.visible = true; }
}

function checkResult() {
  const v1 = calcVEnd();
  const dev = devPercent();
  const bad = dev > SPEC.devOk;
  const cBack = SPEC.cSample;
  showEval('滴定结果与平行样复核', [
    ['终点体积 V₁', `${v1.toFixed(2)} mL`, false],
    ['计算浓度', `${cBack.toFixed(4)} mol/L`, false],
    ['平行样相对偏差', `${dev.toFixed(2)} %`, bad],
    ['判定标准', '≤ 0.5 %', bad],
  ], bad ? `平行样相对偏差 ${dev.toFixed(2)}% 超差（>0.5%）——本次结果作废，重新标定/滴定。` : '平行样偏差合格——取两次平均值报出结果。');
}

function stepSim(dt) {
  // 滴定推进：速率 mL/min → 体积累加（教学加速 ×2）
  if (state.running) {
    state.vDone += P.rate / 60 * dt * 2;
    if (state.vDone >= calcVEnd()) {
      state.vDone = calcVEnd();
      state.running = false;
      state.atEnd = true;
      toast('✓ 到达滴定终点：溶液呈粉红且半分钟不褪色——读取终点体积', 'ok', 3600);
    }
    applyLiquid();
  }
  // 液滴动画
  if (titrantDrop) {
    titrantDrop.visible = state.running;
    if (state.running) {
      const t = (performance.now() % 900) / 900;
      titrantDrop.position.y = 20.0 - t * 4.6;
      titrantDrop.scale.setScalar(1 - t * 0.25);
    }
  }
  // 搅拌子缓转
  if (stirBar) stirBar.rotation.z += dt * (state.running ? 6 : 1.2);
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepSim(dtv);
}

/* 排序拦截（洗涤顺序） */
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
      s.msg = '✓ 洗涤流程全部完成——仪器洁净达标，可进行移液与滴定。';
      clearAlarm();
    }
  } else {
    const wrong = SORT_STEPS.find((x) => x.key === key);
    s.lastWrong = key;
    s.msg = `✗ 顺序错误：${wrong ? wrong.name.replace(/^[①-⑥] /, '') : key} —— ${wrong ? wrong.reason : '此刻不能执行'}`;
    setAlarm(`污染告警：${wrong ? wrong.name.replace(/^[①-⑥] /, '') : key}——${wrong ? wrong.reason : '洗涤顺序错误会污染仪器'}`);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort.progress = 0;
  state.sort.done = false;
  state.sort.lastWrong = null;
  state.sort.msg = '按洗涤顺序依次点选步骤（自来水冲 → 洗液泡 → 冲净 → 蒸馏水润 → 待测液润 → 装液排气泡）';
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

/* 兼容保留 */
function toggleStir() { state.running2 = !state.running2; }
function toggleHeat() {}
function toggleCooling() {}
function feedIn() {}
function drainOut() {}
function branchAction() {}
function updatePack() {}
function jacketInstBuild() {}
function stepJacket() {}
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
  front: { pos: [18, 20, 30], tgt: [-3, 18, 0] },
  side: { pos: [34, 22, 10], tgt: [-2, 17, 0] },
  left: { pos: [-28, 20, 20], tgt: [-4, 18, 0] },
  right: { pos: [28, 20, 20], tgt: [4, 17, 0] },
  top: { pos: [-2, 42, 6], tgt: [-2, 12, 0] },
  near: { pos: [4, 20, 14], tgt: [-5, 19, 1.5] },
  far: { pos: [30, 30, 40], tgt: [0, 14, 0] },
  'burette-near': { pos: [-0.5, 26, 8], tgt: [-5, 26, 1.5] },
  'flask-near': { pos: [0, 18, 9], tgt: [-5, 16, 1.5] },
  'balance-near': { pos: [13, 17, 4], tgt: [9.5, 15, -2] },
  'hood-near': { pos: [0, 22, 6], tgt: [0, 18, -10] },
  'pipette-near': { pos: [6, 18, 3], tgt: [3, 17, -2] },
  'waste-near': { pos: [17, 17, 4], tgt: [14, 14.5, -1] },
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
  const show = (v) => (fmt ? fmt(v) : v) + unit;
  const val = el('span', 'ctl-val', show(value));
  const apply = () => {
    const v = parseFloat(inp.value);
    val.textContent = show(v);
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
  { q: '滴定管装液后必须「排气泡」的原因是？', opts: ['美观', '尖嘴气泡会使体积读数偏大，造成正误差', '防止漏液', '加快流速'], correct: 1, why: '气泡占据刻度体积，滴定后被排出使 V终 读数偏大——装液后须排气泡并调零（对应「滴定管选用与操作」知识）。' },
  { q: '移液管放液后的正确操作是？', opts: ['把残留液吹出', '停留 15 s 并旋转，不吹出残留液', '甩两下', '倒置晾干'], correct: 1, why: '移液管按「停留 15 s、旋转放液」设计，残留液已在计量考虑内；吹出反而多取了体积（对应「移液管选用」知识）。' },
  { q: '洗涤顺序正确的是？', opts: ['洗液泡→自来水冲→蒸馏水润→待测液润', '蒸馏水润→洗液泡→自来水冲', '待测液润→蒸馏水润→洗液泡', '随便顺序，洗干净就行'], correct: 0, why: '自来水冲尘→洗液浸泡→冲净洗液→蒸馏水润洗→待测液润洗——跳步或倒序都会造成污染或稀释（对应「玻璃仪器洗涤」知识）。' },
  { q: '酸碱滴定到达终点的判据是？', opts: ['滴了固定体积', '指示剂变色且半分钟不褪色', 'pH 计读数=7', '瓶壁发热'], correct: 1, why: '酚酞终点：最后一滴滴入使溶液呈粉红且半分钟内不褪色即为终点——过量也会褪色判断失真。' },
  { q: '平行样相对偏差超过 0.5% 时应如何处理？', opts: ['取大的那个', '结果作废重新滴定', '直接报平均值', '修改造价'], correct: 1, why: '平行样超差说明操作或仪器存在系统问题——结果作废并重新滴定是数据处理的规范要求。' },
  { q: '标准滴定溶液浓度越低（其他条件不变），同一试样消耗的滴定体积？', opts: ['越少', '不变', '越大', '无法确定'], correct: 2, why: 'V终 = c样×V样/c标：c标 越小所需体积越大——浓度与体积成反比，体积过大会增加读数误差（教学式）。' },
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
  P.rate = 2.0;
  P.cStd = 0.1000;
  P.devInject = false;
  state.running = false;
  state.vDone = 0;
  state.atEnd = false;
  state.T = 24;
  state.running2 = false;
  state.runW = 0;
  state.cleaned = false;
  state.press = null;
  sortReset();
  flaskLiquid.visible = true;
  flaskLiquid2.visible = false;
  applyLiquid();
}
CHAPTERS.push({
  title: '化验室与玻璃仪器认知',
  lesson: `<p>化学检验的核心装备：<b>滴定管</b>（量器，读数至 0.01 mL）、<b>锥形瓶</b>（反应容器）、<b>移液管</b>（精确移取 25.00 mL）、<b>分析天平</b>（称量至 0.0001 g）与<b>通风柜</b>（挥发性试剂防护）。本页为酸碱滴定教学工位：NaOH 标准滴定溶液滴定试样。</p><p>左侧点选部件查看名称与功能；玻璃仪器属量器类，洗涤与使用规范直接决定数据准确性（第 3 章排序练习）。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['室温', 'T'], ['标准液浓度', 'c'], ['终点体积', 'v'], ['滴定状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('T', `${state.T.toFixed(0)} ℃`);
      hud.set('c', `${P.cStd.toFixed(4)} mol/L`);
      hud.set('v', `${calcVEnd().toFixed(2)} mL`);
      hud.set('st', state.atEnd ? '已到终点' : state.running ? '滴定中' : '待机');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [18, 20, 30], tgt: [-3, 18, 0] },
});
CHAPTERS.push({
  title: '分析天平与称量',
  lesson: `<p><b>分析天平</b>是定量分析起点：感量 0.0001 g。操作要点：称量前<b>调零</b>；称量中关闭天平门防气流扰动；被称物温度与室温一致；读数稳定后记录。标准明确「能确认分析天平」状态与「pH 计、分析天平故障」处置。</p><p>基准物质（如邻苯二甲酸氢钾）的准确称量是标定标准滴定溶液浓度的前提——称量误差会系统性带入全部滴定结果。</p>`,
  mount(c) {
    const hud = hudCard([
      ['感量', 'res'], ['称量前', 'pre'], ['气流干扰', 'air'], ['用途', 'use'],
    ]);
    c.appendChild(hud.el);
    hud.set('res', '0.0001 g');
    hud.set('pre', '调零 + 水平泡居中');
    hud.set('air', '关门读数');
    hud.set('use', '基准物质标定');
  },
  hud(c) { const h = hudCard([['天平状态', 's'], ['感量', 'g']]); c.appendChild(h.el); h.set('s', '正常'); h.set('g', '0.1 mg'); return h; },
  cam: { pos: [13, 17, 4], tgt: [9.5, 15, -2] },
});
CHAPTERS.push({
  title: '玻璃仪器洗涤（排序练习）',
  lesson: `<p>量器洗涤的铁律顺序：<b>① 自来水冲去尘 → ② 洗液浸泡 → ③ 自来水冲净洗液 → ④ 蒸馏水润洗 2~3 次 → ⑤ 待测液润洗 3 次 → ⑥ 装液排气泡</b>。跳步或倒序的后果：洗液残留污染实验、管内蒸馏水稀释待测液（滴定误差的主要来源）。</p><p>下方排序练习按正确顺序点选，错序即时拦截并弹「污染告警」说明原因——全部完成才可进入移液与滴定。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    const hud = hudCard([
      ['洗涤进度', 'sp'], ['内壁水膜', 'film'], ['污染告警', 'al'], ['下一步', 'nx'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sp', `${state.sort.progress}/${SORT_STEPS.length}`);
      hud.set('film', state.sort.progress >= 4 ? '均匀水膜（不挂珠）' : '待检');
      hud.set('al', state.sort.lastWrong ? '有（见提示）' : '无');
      hud.set('nx', SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].name.replace(/^[①-⑥] /, '') : '完成');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 20, 14], tgt: [-5, 19, 1.5] },
});
CHAPTERS.push({
  title: '移液与溶液制备',
  lesson: `<p>用 <b>25 mL 移液管</b>精确移取试样于锥形瓶：吸液后调零刻度→放液至接收容器→<b>停留 15 s 并旋转</b>（残留液已计量在内，不得吹出）。加酚酞指示剂 2~3 滴——过量指示剂本身消耗滴定剂引入误差。</p><p>标准滴定溶液（NaOH）浓度须定期用基准物质<b>标定</b>：本页教学取 c标 = 0.1000 mol/L。操作在通风柜内完成（挥发性/腐蚀性试剂防护）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['取样体积', 'v'], ['指示剂', 'ind'], ['滴定剂', 't'], ['移液管残留', 'r'],
    ]);
    c.appendChild(hud.el);
    hud.set('v', `${SPEC.vSample.toFixed(2)} mL`);
    hud.set('ind', '酚酞 2~3 滴');
    hud.set('t', `NaOH ${P.cStd.toFixed(4)} mol/L`);
    hud.set('r', '停留 15 s 不吹出');
  },
  hud(c) { const h = hudCard([['取样', 'v'], ['指示剂', 'i']]); c.appendChild(h.el); h.set('v', '25.00 mL'); h.set('i', '酚酞'); return h; },
  cam: { pos: [6, 18, 3], tgt: [3, 17, -2] },
});
CHAPTERS.push({
  title: '酸碱滴定操作（色变与终点）',
  lesson: `<p><b>滴定操作</b>：左手控制活塞流速、右手持瓶旋摇（磁搅拌），眼睛注视瓶内色变。开始可快滴（线状），近终点逐滴加入，最后一滴半滴加。</p><p>调整滴定速率与标准液浓度，点「开始滴定」：锥形瓶内溶液接近终点渐变<b>粉红</b>——到达 V终 且半分钟不褪色即为终点，读取终点体积（读数要求视线与弯月面最低点相切，估读至 0.01 mL）。教学式：<b>V终 = c样×V样/c标</b>。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '滴定速率', min: 0.5, max: 4.0, step: 0.1, value: P.rate, unit: ' mL/min', fmt: (v) => v.toFixed(1), onInput: (v) => { P.rate = v; this._sync(); } }));
    c.appendChild(mkSlider({ label: '标准液浓度 c标', min: 0.08, max: 0.12, step: 0.005, value: P.cStd, unit: ' mol/L', fmt: (v) => v.toFixed(4), onInput: (v) => { P.cStd = v; titrateReset(); this._sync(); } }));
    const row = mkChips([['go', '开始滴定'], ['stop', '停止'], ['reset', '重置滴定']], null, (k) => (k === 'go' ? titrateRun() : k === 'stop' ? titrateStop() : titrateReset()));
    c.appendChild(row);
    const hud = hudCard([
      ['已滴体积', 'v'], ['终点体积', 've'], ['瓶内颜色', 'col'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('v', `${state.vDone.toFixed(2)} mL`);
      hud.set('ve', `${calcVEnd().toFixed(2)} mL`);
      hud.set('col', state.atEnd ? '粉红（终点）' : state.vDone > calcVEnd() * 0.82 ? '浅粉（近终点）' : '无色');
      hud.set('st', state.atEnd ? '终点保持' : state.running ? '滴定中' : '待机');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 20, 10], tgt: [-5, 18, 1.5] },
});
CHAPTERS.push({
  title: '数据处理与平行样',
  lesson: `<p>定量分析要求<b>平行样</b>：同一试样平行测定两份，用相对偏差评价精密度——<b>相对偏差 = |V₁−V₂|/V₁ × 100%，应 ≤ 0.5%</b>。超差说明操作或仪器存在系统问题，结果作废重新滴定。</p><p>本页教学注入式演示：正常平行样偏差 0.42%（合格）；点「注入偏差超差」模拟 0.8% 超差情形，观察复核结论变化。计算结果保留 4 位有效数字。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '正常平行样（0.42%）'], ['bad', '注入偏差超差（0.8%）']], P.devInject ? 'bad' : 'ok', (k) => { P.devInject = k === 'bad'; this._sync(); }));
    c.appendChild(mkWideBtn('滴定结果与平行样复核', () => checkResult(), true));
    const hud = hudCard([
      ['V₁', 'v1'], ['相对偏差', 'dev'], ['判据', 'lim'], ['结论', 'con'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('v1', `${calcVEnd().toFixed(2)} mL`);
      hud.set('dev', `${devPercent().toFixed(2)} %`);
      hud.set('lim', '≤ 0.5 %');
      hud.set('con', devPercent() > SPEC.devOk ? '超差作废 ⚠' : '合格取平均 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [13, 17, 4], tgt: [9.5, 15, -2] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页检测覆盖排气泡、移液管操作、洗涤顺序、终点判据、平行样超差处置与浓度-体积关系六个知识点，全部答对说明你已具备酸碱滴定的基本操作概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('完成 6 题单选，即时亮分并给出讲解'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [22, 24, 34], tgt: [-3, 16, 0] },
});

/* 洗涤排序练习 UI */
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `玻璃仪器洗涤顺序练习 <b id="gjSortCnt">${state.sort.progress}/${SORT_STEPS.length}</b>`));
  let seed = 20261124;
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

function checkWash() {
  const done = state.sort.done;
  showEval('仪器洗涤复核', [
    ['洗涤进度', `${state.sort.progress}/${SORT_STEPS.length}`, !done],
    ['内壁水膜', done ? '均匀不挂珠' : state.sort.progress >= 4 ? '均匀水膜' : '待检', !done],
    ['污染告警', state.sort.lastWrong ? '发生过（已复位重练）' : '无', !!state.sort.lastWrong],
    ['可滴定', done ? '是' : '先完成洗涤', !done],
  ], done ? '仪器洁净达标——量器洗涤规范是滴定数据准确的前提。' : '按洗涤顺序完成 6 步后再进入移液滴定。');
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
    const key = 'edulab-gjrct-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'burette-near', 'flask-near', 'balance-near', 'hood-near', 'pipette-near', 'waste-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { state.vDone = calcVEnd(); state.atEnd = true; applyLiquid(); }
    if (i === 5) { state.sort.progress = 3; }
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

/* ============================== 调试 API ============================== */

window.__gjChemAnalysis = {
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
  setParams(o) { Object.assign(P, o); titrateReset(); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  titrateRun, titrateStop, titrateReset,
  checkResult, checkWash,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      rate: P.rate,
      cStd: P.cStd,
      vEnd: +calcVEnd().toFixed(2),
      vDone: +state.vDone.toFixed(2),
      atEnd: state.atEnd,
      running: state.running,
      dev: devPercent(),
      devInject: P.devInject,
      alarm: state.alarm,
      sort: { progress: state.sort.progress, done: state.sort.done, lastWrong: state.sort.lastWrong, msg: state.sort.msg.slice(0, 60) },
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
function checkMesh() {
  checkWash();
}

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  benchBuild();
  hoodBuild();
  standBuild();
  buretteBuild();
  flaskBuild();
  pipetteBuild();
  balanceBuild();
  bottleBuild();
  indicBuild();
  wasteBuild();
  dropBuild();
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
  window.__gjChemAnalysis.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-chemical-analysis] boot failed:', err);
}
window.addEventListener('resize', onResize);
