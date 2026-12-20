/* EduLab · 工匠学院 lab-gj-ev-pack-assembly.js — 动力电池模组与电池包装配三维互动实训（电池制造工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-57 ev-battery 骨架上整编，场景为电池装配线重建）。
   培训依据：《电池制造工国家职业技能标准》（2025 年版·试行）职业编码 6-24-04-00（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「模组化工艺和主要设备常识」「电池单体装配」「电池系统装配
     （模组/电池簇/电池子系统）」「高低压组件绝缘」「绝缘电阻表使用」层级，不编造条目号；
     装配工艺术语（电芯堆叠/汇流排/拧紧扭矩/涂胶/激光清洗）为动力电池装配通用工艺语汇，绝缘测试对应标准
     「绝缘电阻表」「电池系统绝缘」用词，REPORT 已说明。
   教学核心：电池装配线三工段（电芯堆叠台→模组装配台→电池包总装台）+ 拧紧扭矩三态联动（欠扭/合格/过扭）+
     绝缘测试台（绝缘电阻表读数与测试电压联动）+ 绝缘不合格 → 禁止下线分支（双向冒烟断言）。
   教学参数：汇流排螺栓拧紧扭矩 15~35 N·m（工艺窗口 25±5）；绝缘测试 DC 500 V → 绝缘阻值
     合格 ≥500 Ω/V、注入失效 <100 Ω/V（教学简化分档，沿用 GJ-57 口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学参数：充电倍率档位（C-Rate）与充放电工况（教学口径）
const RATES = [
  { key: '0.5C', rate: 0.5, hours: 2, label: '0.5C 慢充（60A · 2h）', desc: '交流慢充常用倍率：发热小、温升低，对电池寿命最友好' },
  { key: '1C', rate: 1.0, hours: 1, label: '1C 标准充电（120A · 1h）', desc: '直流标准快充：1 小时充满额定容量，发热与温升可控' },
  { key: '2C', rate: 2.0, hours: 0.5, label: '2C 大倍率快充（240A · 0.5h）', desc: '大倍率快充：发热∝I² 急剧增大，温升快，需强冷却支撑' },
];
// 电池装配教学基准（教学口径）
const SPEC = {
  tqMin: 15, tqMax: 35, tqNom: 25,   // 拧紧扭矩 N·m（工艺窗口 25±5）
  insulOk: 500, insulBad: 100,       // 绝缘阻值合格线/失效线 Ω/V
};

const P = { tq: 25, insulTestV: 500, insulFail: false }; // 拧紧扭矩 / 绝缘测试电压 / 绝缘失效注入

// 扭矩三态：欠扭 <20 / 合格 20~30 / 过扭 >30
const tqState = () => (P.tq < 20 ? 'under' : P.tq <= 30 ? 'ok' : 'over');
// 绝缘阻值（教学）：合格 600 Ω/V；注入失效 80 Ω/V；测试电压升高阻值读数微降（绝缘吸收比示意）
const insulR = () => (P.insulFail ? Math.max(40, 80 - P.insulTestV * 0.02) : 600 - P.insulTestV * 0.1);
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器缺少 WebGL2 支持，3D 电池包渲染不可用。<br>请改用较新版本的 Chrome / Edge / Safari 打开本页。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 52, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(12, 15, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 1, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -30; keyLight.shadow.camera.right = 30;
  keyLight.shadow.camera.top = 30; keyLight.shadow.camera.bottom = -30;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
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
  const win = new THREE.Mesh(new THREE.PlaneGeometry(28, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(16, 14, 20); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  frame: () => stdMat(0x39424b, 0.6, 0.4),           // 电池包框架（深灰铝型材）
  rubber: () => stdMat(0x23282d, 0.9, 0.02),         // 密封条
  cellBlue: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb6c4, roughness: 0.36, metalness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3 }), // 方形铝壳电芯
  cellTop: () => stdMat(0xc2c9cf, 0.4, 0.7),         // 电芯顶盖（极柱侧）
  tabPos: () => stdMat(0xb08d3e, 0.35, 0.78),        // 正极极柱（铜排）
  tabNeg: () => stdMat(0xa9b4ba, 0.4, 0.75),         // 负极极柱（镍排）
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),         // 模组端板/支架（亮铝）
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),      // 深色金属件
  hvOrange: () => new THREE.MeshPhysicalMaterial({ color: 0xd97a2a, roughness: 0.5, metalness: 0.1, clearcoat: 0.3 }), // 高压线缆（EV 橙）
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),            // 冷却水管接头
  coolant: () => new THREE.MeshPhysicalMaterial({ color: 0x64c8e8, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.55 }), // 冷却液
  plate: () => stdMat(0xa5adb4, 0.42, 0.72),         // 液冷板铝板
  panel: () => stdMat(0x2f5a3c, 0.55, 0.2),          // BMS 采样板（绿）
  chip: () => stdMat(0x1c2126, 0.5, 0.3),            // BMS 芯片黑
  relayCase: () => new THREE.MeshPhysicalMaterial({ color: 0x8a6a3a, roughness: 0.5, metalness: 0.25, clearcoat: 0.3 }), // 高压配电盒外壳
  busbar: () => stdMat(0xb08d3e, 0.35, 0.82),        // 高压母排（铜）
  ion: () => new THREE.MeshStandardMaterial({ color: 0x7ee0d0, emissive: 0x2a8a7a, emissiveIntensity: 1.6, roughness: 0.25 }), // 锂离子粒子
  ghostBlock: () => new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  ghostHead: () => new THREE.MeshStandardMaterial({ color: 0xa8c0cc, roughness: 0.6, metalness: 0.04, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  blockEdge: () => stdMat(0x5f707c, 0.5, 0.35),
  rod: () => new THREE.MeshPhysicalMaterial({ color: 0xb8bec4, roughness: 0.34, metalness: 0.72, clearcoat: 0.5, clearcoatRoughness: 0.24 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
  screenBezel: () => stdMat(0x242a30, 0.5, 0.4),     // 显示屏边框
  lampGlow: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 }), // 继电器状态灯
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
  { key: 'conveyor', name: '装配输送线', anchor: [-4, 2.3, 0], desc: '模组与电池包的流转载体：工位间按节拍流转，「模组化工艺和主要设备常识」是标准基础知识。' },
  { key: 'cellstack', name: '电芯堆叠台', anchor: [-15, 3.4, 0], desc: '电芯按极性方向排列堆叠：堆叠精度直接影响模组一致性——电芯是模组的最小单元。' },
  { key: 'modstation', name: '模组装配台', anchor: [0, 4.2, 0], desc: '端板+侧板+电芯堆+汇流排组装成模组：激光清洗去除极柱氧化层、涂胶固定结构胶，随后扭矩枪拧紧。' },
  { key: 'packstation', name: '电池包总装台', anchor: [14, 4, 0], desc: '模组吊装入包壳、装 BMS 采样与液冷板后合盖：包体防护等级与绝缘防护是总装关键检查。' },
  { key: 'busbar', name: '汇流排（铜排连接）', anchor: [0, 6.5, -1.6], desc: '串联各电芯的铜排：拧紧扭矩不足会接触电阻增大发热，过大则滑丝——扭矩三态联动演示。' },
  { key: 'torquegun', name: '扭矩枪（拧紧机械臂）', anchor: [3.5, 8, 1.5], desc: '定扭矩拧紧：工艺窗口 25±5 N·m，欠扭/合格/过扭三态在控制屏与螺栓状态灯联动显示。' },
  { key: 'glue', name: '涂胶与激光清洗工位', anchor: [-3.5, 3.2, 1.8], desc: '激光清洗去除极柱表面氧化层、结构胶涂覆固定——涂胶轨迹与胶量是工艺参数检查项。' },
  { key: 'bms', name: 'BMS 采样与液冷板', anchor: [14, 6, -2], desc: '模组装入包体后接采样线束与液冷板：BMS 是电池系统的「大脑」（采样/SOC/保护）。' },
  { key: 'insultest', name: '绝缘测试台（绝缘电阻表）', anchor: [20, 3.4, 2], desc: '标准明确「使用绝缘电阻表」：施加 DC 测试电压测包体高压对壳绝缘——不合格禁止下线（本页第 6 章分支）。' },
  { key: 'packshell', name: '电池包壳体', anchor: [14, 2.5, 0], desc: '铝合金包壳+密封防护：下线前复检绝缘与气密——「高低压组件绝缘」是标准技能要求。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模（动力电池包剖视） ============================== */

const machine = new THREE.Group();
let relayBox, bmsBoard, coolingPlate, screenMat, screenCanvas;
let ionDots = [];
let pumpRotor = null;
const spinGroups = [];
function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

/* ============================== 电池装配线建模 ============================== */

let tqLamp = null, insulScreenMesh = null, insulScreenCanvas = null, glueArm = null;
let busBolt = null;

/* 装配线材质（独立表） */
const CME = {
  line: () => stdMat(0x4a545e, 0.5, 0.45),
  roller: () => stdMat(0x8d949b, 0.42, 0.6),
  cell: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb6c4, roughness: 0.36, metalness: 0.55, clearcoat: 0.4 }),
  cellTop: () => stdMat(0xc2c9cf, 0.4, 0.7),
  bus: () => stdMat(0xb08d3e, 0.35, 0.82),
  frame: () => stdMat(0x51616f, 0.5, 0.4),
  dark: () => stdMat(0x39434d, 0.55, 0.35),
  gun: () => new THREE.MeshPhysicalMaterial({ color: 0xd97a2a, roughness: 0.45, metalness: 0.2, clearcoat: 0.3 }),
  green: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.2, roughness: 0.4 }),
  amber: () => new THREE.MeshStandardMaterial({ color: 0xc79a3a, emissive: 0x4d3405, emissiveIntensity: 1.2, roughness: 0.4 }),
  red: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.2, roughness: 0.4 }),
  blue: () => new THREE.MeshStandardMaterial({ color: 0x3d6a94, emissive: 0x12293e, emissiveIntensity: 1, roughness: 0.4 }),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
  steel: () => stdMat(0x9aa4ac, 0.35, 0.8),
};

/* 地面与输送线 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(46, 48), stdMat(0x2a333c, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(mesh(box(44, 0.24, 18), CME.dark(), { p: [0, 0.12, 0], recv: true }));
  machine.add(g);
}

/* 输送线（辊道+三个随行工装板） */
function conveyorBuild() {
  const g = partGroup(machine, 'conveyor');
  g.add(bakedMesh([
    [box(40, 0.5, 0.7), 0, 1.9, 2.6],
    [box(40, 0.5, 0.7), 0, 1.9, -2.6],
    [box(40, 0.16, 5.4), 0, 1.7, 0],
  ], CME.line()));
  const items = [];
  for (let i = 0; i < 22; i++) items.push([cyl(0.7, 0.7, 5.0, 16), -18.9 + i * 1.8, 2.3, 0, Math.PI / 2, 0, 0]);
  g.add(bakedMesh(items, CME.roller()));
  for (const x of [-15, 0, 14]) g.add(mesh(box(6.5, 0.4, 5.2), CME.white(), { p: [x, 2.6, 0] })); // 工装板
}

/* 电芯堆叠台（4×3 电芯阵列+极性标） */
function cellStackBuild() {
  const g = partGroup(machine, 'cellstack');
  g.add(mesh(box(6.8, 1.8, 4.4), CME.frame(), { p: [0, 0.9, 0], cast: true }));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      g.add(mesh(box(0.9, 2.4, 1.15), CME.cell(), { p: [-2.25 + c * 1.5, 3.0, -1.35 + r * 1.35], cast: true }));
      g.add(mesh(box(0.9, 0.18, 1.15), CME.cellTop(), { p: [-2.25 + c * 1.5, 4.25, -1.35 + r * 1.35] }));
    }
  }
  g.add(mesh(box(6.8, 0.3, 0.4), CME.red0 ? CME.red0() : CME.frame(), { p: [0, 2.4, 2.0] })); // 极性方向标
  g.position.set(-15, 2.8, 0);
}

/* 模组装配台（端板/侧板+堆叠体+汇流排+螺栓） */
function modStationBuild() {
  const g = partGroup(machine, 'modstation');
  g.add(mesh(box(8.4, 1.6, 5.0), CME.frame(), { p: [0, 0.8, 0], cast: true }));
  // 端板×2
  g.add(mesh(box(0.5, 3.2, 3.4), CME.dark(), { p: [-3.4, 3.0, 0], cast: true }));
  g.add(mesh(box(0.5, 3.2, 3.4), CME.dark(), { p: [3.4, 3.0, 0], cast: true }));
  // 侧板×2
  g.add(mesh(box(6.3, 3.2, 0.4), CME.frame(), { p: [0, 3.0, -1.9], cast: true }));
  g.add(mesh(box(6.3, 3.2, 0.4), CME.frame(), { p: [0, 3.0, 1.9], cast: true }));
  // 电芯堆（4×2）
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 2; r++) {
      g.add(mesh(box(1.35, 2.9, 1.5), CME.cell(), { p: [-2.4 + c * 1.6, 2.9, -0.8 + r * 1.6], cast: true }));
    }
  }
  // 汇流排+状态螺栓（拧紧三态灯）
  g.add(mesh(box(5.6, 0.3, 1.2), CME.bus(), { p: [0, 4.6, -0.1], cast: true }));
  busBolt = mesh(cyl(0.22, 0.22, 0.5, 10), CME.green(), { p: [0, 5.0, -0.1] });
  busBolt.material.userData.keepEmissive = true;
  g.add(busBolt);
  g.position.set(0, 2.8, 0);
}

/* 涂胶与激光清洗工位（摆臂+清洗头+胶嘴） */
function glueBuild() {
  const g = partGroup(machine, 'glue');
  g.add(mesh(box(0.7, 4.4, 0.7), CME.frame(), { p: [0, 2.2, -1] }));
  glueArm = new THREE.Group();
  glueArm.add(mesh(box(3.4, 0.5, 0.5), CME.frame(), { p: [1.7, 0, 0] }));
  glueArm.add(mesh(cyl(0.22, 0.22, 1.2, 10), CME.gun(), { p: [3.4, -0.6, 0] }));
  glueArm.add(mesh(cyl(0.08, 0.08, 0.5, 8), CME.blue(), { p: [3.4, -1.4, 0] }));
  glueArm.position.set(-3.5, 5.2, 0.5);
  glueArm.rotation.z = 0.35;
  g.add(glueArm);
}

/* 扭矩枪（拧紧机械臂悬浮） */
function torqueBuild() {
  const g = partGroup(machine, 'torquegun');
  g.add(mesh(box(0.8, 5.6, 0.8), CME.frame(), { p: [0, 2.8, -1.2] }));
  const arm = new THREE.Group();
  arm.add(mesh(box(4.2, 0.55, 0.55), CME.frame(), { p: [-2.1, 0, 0] }));
  arm.add(mesh(box(0.7, 1.1, 0.7), CME.gun(), { p: [-4.2, -0.55, 0], cast: true }));
  arm.add(mesh(cyl(0.16, 0.16, 0.9, 10), CME.steel(), { p: [-4.2, -1.4, 0] }));
  tqLamp = mesh(cyl(0.14, 0.14, 0.5, 10), CME.green(), { p: [-4.2, -2.0, 0] });
  tqLamp.material.userData.keepEmissive = true;
  arm.add(tqLamp);
  arm.position.set(4.5, 7.4, 0);
  arm.rotation.y = Math.PI;
  g.add(arm);
}

/* 电池包总装台（包壳+模组示意+BMS+液冷板） */
function packStationBuild() {
  const g = partGroup(machine, 'packstation');
  g.add(mesh(box(7.0, 1.4, 4.6), CME.frame(), { p: [0, 0.7, 0], cast: true }));
  const shell = mesh(box(6.2, 2.6, 4.0), new THREE.MeshPhysicalMaterial({ color: 0x9fb4c4, roughness: 0.3, metalness: 0.5, clearcoat: 0.4, transparent: true, opacity: 0.28, depthWrite: false }), { p: [0, 2.6, 0] });
  g.add(shell);
  // 包内模组×2
  for (const x of [-1.6, 1.6]) {
    g.add(mesh(box(2.6, 1.7, 3.2), CME.cell(), { p: [x, 2.6, 0], cast: true }));
  }
  // 液冷板
  g.add(mesh(box(5.8, 0.25, 3.6), CME.dark(), { p: [0, 1.5, 0] }));
  // BMS 盒
  g.add(mesh(box(1.6, 0.9, 1.2), CME.dark(), { p: [2.4, 4.2, -1.2], cast: true }));
  g.add(mesh(box(1.0, 0.35, 0.1), CME.blue(), { p: [2.4, 4.2, -0.58] }));
  g.position.set(14, 2.6, 0);
}

/* 电池包壳体（随行工装上的盖板件） */
function packShellBuild() {
  const g = partGroup(machine, 'packshell');
  g.add(mesh(box(5.4, 0.5, 3.6), new THREE.MeshPhysicalMaterial({ color: 0x9fb4c4, roughness: 0.3, metalness: 0.5, clearcoat: 0.4 }), { p: [0, 0.25, 0], cast: true }));
  g.add(mesh(box(4.8, 0.2, 3.2), CME.dark(), { p: [0, 0.6, 0] }));
  g.position.set(14, 2.8, 0);
}

/* BMS 采样与液冷板（特写小台） */
function bmsBuild() {
  const g = partGroup(machine, 'bms');
  g.add(mesh(box(4.0, 0.5, 2.6), CME.frame(), { p: [0, 0.25, 0] }));
  for (let i = 0; i < 5; i++) g.add(mesh(box(0.5, 0.3, 0.3), CME.dark(), { p: [-1.4 + i * 0.7, 0.65, 0] }));
  g.add(mesh(box(3.4, 0.14, 2.0), new THREE.MeshPhysicalMaterial({ color: 0x64c8e8, roughness: 0.2, transparent: true, opacity: 0.5 }), { p: [0, 0.42, 0] }));
  g.position.set(14, 6.4, -2);
}

/* 绝缘测试台（绝缘电阻表+被测包+测试线） */
function insulTestBuild() {
  const g = partGroup(machine, 'insultest');
  g.add(mesh(box(3.6, 2.2, 2.6), CME.frame(), { p: [0, 1.1, 0], cast: true }));
  insulScreenCanvas = document.createElement('canvas');
  insulScreenCanvas.width = 256;
  insulScreenCanvas.height = 96;
  const tex = new THREE.CanvasTexture(insulScreenCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  insulScreenMesh = mesh(box(2.4, 1.3, 0.12), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.5 }), { p: [0, 1.7, 1.32] });
  insulScreenMesh.material.userData.keepEmissive = true;
  g.add(insulScreenMesh);
  // 测试线（表→包）
  g.add(mesh(cyl(0.09, 0.09, 4.2, 8), CME.red(), { p: [-2.6, 1.9, 0.6], r: [0, 0, Math.PI / 2.4] }));
  g.add(mesh(cyl(0.09, 0.09, 4.2, 8), CME.steel(), { p: [-2.6, 1.5, -0.6], r: [0, 0, Math.PI / 2.4] }));
  g.position.set(20, 2.8, 2);
}

function drawInsulScreen() {
  if (!insulScreenCanvas) return;
  const c = insulScreenCanvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = '#7d97a8';
  c.font = '10px sans-serif';
  c.fillText(`绝缘测试  DC ${P.insulTestV} V`, 12, 18);
  const r = insulR();
  c.font = '20px sans-serif';
  const ok = r >= SPEC.insulOk;
  c.fillStyle = ok ? '#5ad0a0' : '#e06a5a';
  c.fillText(`${r.toFixed(0)} Ω/V`, 60, 52);
  c.font = '12px sans-serif';
  c.fillStyle = ok ? '#5ad0a0' : '#e06a5a';
  c.fillText(ok ? 'PASS ≥500 合格' : 'FAIL 不合格 禁止下线', 48, 80);
  if (insulScreenMesh) insulScreenMesh.material.map.needsUpdate = true;
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与装配动态 ============================== */

const state = {
  alarm: null,
  mode: 'standby',
  soc: 55, temp: 26,
  tqDone: 0,          // 拧紧完成点数
  insulOn: false,     // 绝缘测试进行
  running2: false, runW: 0, cleaned: false, press: null,
  _lv: 0,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { state.alarm = null; }

/* 拧紧：按当前扭矩拧 1 点（欠扭/合格/过扭三态） */
function torqueOnce() {
  state.tqDone += 1;
  const st = tqState();
  const lampMat = st === 'ok' ? CME.green() : st === 'under' ? CME.amber() : CME.red();
  busBolt.material = lampMat;
  busBolt.material.userData.keepEmissive = true;
  if (st === 'under') setAlarm(`欠扭矩告警：${P.tq} N·m 低于工艺窗口下限 20 N·m——接触电阻增大运行发热`);
  else if (st === 'over') setAlarm(`过扭矩告警：${P.tq} N·m 超过工艺窗口上限 30 N·m——螺栓滑丝/端板变形`);
  else { clearAlarm(); toast(`✓ 拧紧合格：${P.tq} N·m 在窗口 20~30 内（第 ${state.tqDone} 点）`, 'ok', 2600); }
  hudRefresh();
}

/* 绝缘测试：施加测试电压读阻值（工单双向分支） */
function insulTestRun() {
  state.insulOn = true;
  drawInsulScreen();
  const r = insulR();
  if (r < SPEC.insulBad) setAlarm(`绝缘不合格：${r.toFixed(0)} Ω/V 低于失效线 ${SPEC.insulBad} Ω/V——高压对壳绝缘失效，禁止下线！`);
  else if (r < SPEC.insulOk) setAlarm(`绝缘临界：${r.toFixed(0)} Ω/V 低于合格线——排查高压线束破损后复测`);
  else { clearAlarm(); toast(`✓ 绝缘合格：${r.toFixed(0)} Ω/V ≥ ${SPEC.insulOk}——包体允许下线`, 'ok', 3400); }
}
function insulTestReset() { state.insulOn = false; drawInsulScreen(); }

function stepLine(dt) {
  // 涂胶臂摆动（激光清洗/涂胶工艺演示）
  if (glueArm) glueArm.rotation.z = 0.35 + Math.sin(performance.now() * 0.0012) * 0.18;
  drawInsulScreen();
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepLine(dtv);
}

function checkInsul() {
  const r = insulR();
  const bad = r < SPEC.insulBad;
  showEval('绝缘测试复核', [
    ['测试电压', `DC ${P.insulTestV} V`, false],
    ['绝缘阻值', `${r.toFixed(0)} Ω/V`, r < SPEC.insulOk],
    ['合格线', `≥ ${SPEC.insulOk} Ω/V`, r < SPEC.insulOk],
    ['下线判定', bad ? '禁止下线 ⚠' : '允许下线 ✓', bad],
  ], bad ? '高压对壳绝缘失效——不允许下线，排查线束破损/冷却液渗漏后返修复测。' : '绝缘合格——包体允许下线转final检查。');
}

/* 兼容保留（ev-battery 旧引用） */
function updatePack() {}
function drawPackScreen() {}
function ionsBuild() {}
function applyMode(m) { state.mode = m; }
function setRate() {}
function shiftTo(m) { applyMode(m); }
function stepSim(dt) { stepLine(dt); }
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
  front: { pos: [14, 13, 28], tgt: [3, 5, 0] },
  side: { pos: [34, 11, 6], tgt: [0, 5, 0] },
  left: { pos: [-28, 12, 18], tgt: [-4, 5, 0] },
  right: { pos: [28, 12, 18], tgt: [4, 5, 0] },
  top: { pos: [0, 30, 8], tgt: [0, 2, 0] },
  near: { pos: [6, 8, 10], tgt: [0, 4.5, 0] },
  far: { pos: [26, 20, 34], tgt: [0, 4, 0] },
  'cell-near': { pos: [-11, 7, 6], tgt: [-15, 4.5, 0] },
  'mod-near': { pos: [4, 8, 7], tgt: [0, 4.5, 0] },
  'tq-near': { pos: [8, 8.5, 6], tgt: [2.5, 5.2, -0.1] },
  'pack-near': { pos: [18, 8, 8], tgt: [14, 4, 0] },
  'insul-near': { pos: [16.5, 6, 7], tgt: [20, 4.5, 2] },
  'glue-near': { pos: [-1.5, 6.5, 4], tgt: [-3.5, 5, 1] },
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

/* ============================== 分章结构 ============================== */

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

/* ============================== 点选与标牌 ============================== */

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
  { q: '模组装配中「汇流排拧紧扭矩不足」的后果是？', opts: ['没有影响', '接触电阻增大，运行发热甚至热失控', '重量增加', '电压升高'], correct: 1, why: '欠扭矩使接触面压力不足、接触电阻增大，大电流通过时发热——扭矩须落在工艺窗口内（本页三态演示）。' },
  { q: '激光清洗在模组装配中的作用是？', opts: ['美观', '去除极柱表面氧化层，降低接触电阻', '给电芯充电', '降温'], correct: 1, why: '极柱氧化层增大接触电阻——激光清洗后再拧紧汇流排，是模组装配的关键前处理工序。' },
  { q: '绝缘电阻表测得电池包高压对壳阻值 80 Ω/V（失效线 100），正确处置是？', opts: ['合格下线', '禁止下线，排查线束破损后返修复测', '降低测试电压', '记录后放行'], correct: 1, why: '低于失效线说明高压系统对壳绝缘失效——禁止下线，排查破损/渗漏后返修复测（本页分支演示）。' },
  { q: '电芯堆叠最需要控制的参数是？', opts: ['堆叠高度', '极性方向一致与堆叠对齐精度', '堆叠速度', '环境噪音'], correct: 1, why: '极性反接会导致短路风险，堆叠错位影响汇流排连接——堆叠精度直接决定模组一致性。' },
  { q: '模组端板/侧板的作用是？', opts: ['导电', '夹紧电芯堆防鼓胀并定位', '散热', '采样电压'], correct: 1, why: '端板侧板+扎带/涂胶构成模组结构件：夹紧防电芯充放电鼓胀，同时提供装配定位基准。' },
  { q: 'BMS 采样线束在总装环节的检查重点是？', opts: ['颜色', '连接可靠性与插接到位（采样漂移会误告警）', '长度', '粗细'], correct: 1, why: '采样线接触不良造成电压/温度采样漂移与误保护——总装后须核对插接到位与线束走向固定。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? 'BMS/倍率/热失控/绝缘的要点都掌握了。' : '回看第 3/4/6 章，重点复习充放电原理与两大风险分支。'}</p></div>`;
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
  P.tq = 25;
  P.insulTestV = 500;
  P.insulFail = false;
  state.tqDone = 0;
  state.insulOn = false;
  busBolt.material = CME.green();
  busBolt.material.userData.keepEmissive = true;
  drawInsulScreen();
}
CHAPTERS.push({
  title: '电池装配线组成',
  lesson: `<p>动力电池装配线三工段：<b>电芯堆叠台</b>（极性排列堆叠）→ <b>模组装配台</b>（端板/侧板+汇流排+扭矩拧紧）→ <b>电池包总装台</b>（模组吊装+BMS+液冷板+合盖），末端 <b>绝缘测试台</b> 做下线前绝缘检测。</p><p>标准要求掌握「模组化工艺和主要设备常识」：左侧点选部件查看功能，右侧大纲逐章进入各工段。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['拧紧扭矩', 'tq'], ['扭矩状态', 'tqs'], ['绝缘阻值', 'ir'], ['下线判定', 'pass'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tq', `${P.tq} N·m`);
      hud.set('tqs', { under: '欠扭 ⚠', ok: '合格 ✓', over: '过扭 ⚠' }[tqState()]);
      hud.set('ir', `${insulR().toFixed(0)} Ω/V`);
      hud.set('pass', insulR() < SPEC.insulOk ? '禁止 ⚠' : '允许 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [16, 12, 26], tgt: [0, 5, 0] },
});
CHAPTERS.push({
  title: '电芯堆叠与模组装配',
  lesson: `<p><b>电芯堆叠</b>：按极性方向排列、堆叠对齐——极性反接有短路风险，堆叠错位影响汇流排连接。<b>模组装配</b>：端板+侧板夹紧电芯堆（防充放电鼓胀）、激光清洗极柱氧化层、涂结构胶、压汇流排后扭矩拧紧。</p><p>观察模组装配台：4×2 电芯堆+两端板+汇流排+状态螺栓——第 4 章演示扭矩三态。</p>`,
  mount(c) {
    const hud = hudCard([
      ['电芯排列', 'arr'], ['端板/侧板', 'plate'], ['清洗', 'cln'], ['涂胶', 'glue'],
    ]);
    c.appendChild(hud.el);
    hud.set('arr', '极性一致 4×2');
    hud.set('plate', '夹紧防鼓胀');
    hud.set('cln', '激光清洗氧化层');
    hud.set('glue', '结构胶定位');
  },
  hud(c) { const h = hudCard([['堆叠', 's'], ['夹紧', 'c']]); c.appendChild(h.el); h.set('s', '极性一致'); h.set('c', '端板+侧板'); return h; },
  cam: { pos: [-11, 7, 6], tgt: [-15, 4.5, 0] },
});
CHAPTERS.push({
  title: '涂胶与激光清洗工艺',
  lesson: `<p><b>激光清洗</b>：高能激光扫过极柱表面去除氧化层与镀层污染——接触电阻直接决定发热；<b>涂胶</b>：结构胶涂覆固定电芯与结构件，胶量与轨迹是工艺参数检查项。</p><p>本页演示涂胶臂摆动轨迹：清洗头/胶嘴沿模组极柱排布路径运动。工艺窗口验证靠首件检验与过程抽检。</p>`,
  mount(c) {
    const hud = hudCard([
      ['清洗目的', 'cln'], ['胶路检查', 'gl'], ['首件检验', 'fa'], ['过程抽检', 'sp'],
    ]);
    c.appendChild(hud.el);
    hud.set('cln', '去氧化层降接触电阻');
    hud.set('gl', '连续无断胶');
    hud.set('fa', '首件三检');
    hud.set('sp', '按批抽检');
  },
  hud(c) { const h = hudCard([['工艺', 'p'], ['检验', 'q']]); c.appendChild(h.el); h.set('p', '激光清洗+涂胶'); h.set('q', '首件三检'); return h; },
  cam: { pos: [-1.5, 6.5, 4], tgt: [-3.5, 5, 1] },
});
CHAPTERS.push({
  title: '拧紧扭矩三态联动',
  lesson: `<p>汇流排螺栓拧紧扭矩工艺窗口 <b>25±5 N·m</b>：<b>欠扭</b>（<20）接触电阻增大运行发热、<b>合格</b>（20~30）状态灯绿、<b>过扭</b>（>30）滑丝/端板变形。</p><p>调整扭矩滑块后点「拧紧一点」：扭矩枪状态灯与螺栓颜色三态切换（黄/绿/红），告警文案同步变化——扭矩枪须定期校准。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '拧紧扭矩', min: SPEC.tqMin, max: SPEC.tqMax, step: 1, value: P.tq, unit: ' N·m', fmt: (v) => String(v), onInput: (v) => { P.tq = v; this._sync(); } }));
    c.appendChild(mkWideBtn('拧紧一点（按当前扭矩）', () => torqueOnce(), true));
    const hud = hudCard([
      ['扭矩', 'tq'], ['状态', 'tqs'], ['已拧点数', 'dn'], ['状态灯', 'lamp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tq', `${P.tq} N·m`);
      hud.set('tqs', { under: '欠扭 ⚠', ok: '合格 ✓', over: '过扭 ⚠' }[tqState()]);
      hud.set('dn', `${state.tqDone} 点`);
      hud.set('lamp', { under: '黄', ok: '绿', over: '红' }[tqState()]);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.5, 6.5, 4], tgt: [3.5, 5.6, 0] },
});
CHAPTERS.push({
  title: '电池包总装',
  lesson: `<p>模组吊装入<b>包壳</b>、接 <b>BMS 采样线束</b>与<b>液冷板</b>、合盖密封：包体防护等级与「高低压组件绝缘」是总装关键检查。BMS 是电池系统「大脑」——采样漂移会误保护。</p><p>总装后下线前必做<b>绝缘测试</b>（下一章分支演示）与气密检查。观察总装台：半透明包壳内 2 模组+液冷板+BMS 盒。</p>`,
  mount(c) {
    const hud = hudCard([
      ['模组数', 'n'], ['液冷板', 'cl'], ['BMS', 'bms'], ['合盖密封', 'seal'],
    ]);
    c.appendChild(hud.el);
    hud.set('n', '2 模组/包');
    hud.set('cl', '满铺底板');
    hud.set('bms', '采样+保护');
    hud.set('seal', '密封条+气密检');
  },
  hud(c) { const h = hudCard([['总装', 'p'], ['检查', 'c']]); c.appendChild(h.el); h.set('p', '模组吊装+合盖'); h.set('c', '绝缘+气密'); return h; },
  cam: { pos: [18, 8, 8], tgt: [14, 4, 0] },
});
CHAPTERS.push({
  title: '绝缘测试与下线分支',
  lesson: `<p>下线前用<b>绝缘电阻表</b>施加 DC 测试电压测包体高压对壳绝缘：合格 ≥500 Ω/V、失效线 100 Ω/V（教学分档）。测试电压越高阻值读数略降（绝缘吸收比示意）。</p><p><b>分支演示</b>：注入绝缘失效 → 测试台红字「FAIL 不合格 禁止下线」+告警；解除注入 → PASS 合格放行。绝缘失效常见原因：高压线束破损、冷却液渗漏、密封破坏。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '绝缘测试电压', min: 250, max: 1000, step: 50, value: P.insulTestV, unit: ' V', fmt: (v) => String(v), onInput: (v) => { P.insulTestV = v; this._sync(); } }));
    c.appendChild(mkChips([['ok', '绝缘正常'], ['fail', '注入绝缘失效']], P.insulFail ? 'fail' : 'ok', (k) => { P.insulFail = k === 'fail'; this._sync(); }));
    const row = mkChips([['go', '开始绝缘测试'], ['reset', '复位测试']], null, (k) => (k === 'go' ? insulTestRun() : insulTestReset()));
    c.appendChild(row);
    c.appendChild(mkWideBtn('绝缘测试复核', () => checkInsul(), true));
    const hud = hudCard([
      ['测试电压', 'v'], ['绝缘阻值', 'ir'], ['判定', 'jd'], ['测试状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('v', `DC ${P.insulTestV} V`);
      hud.set('ir', `${insulR().toFixed(0)} Ω/V`);
      hud.set('jd', insulR() < SPEC.insulBad ? '禁止下线 ⚠' : insulR() < SPEC.insulOk ? '临界 ⚠' : '合格 ✓');
      hud.set('st', state.insulOn ? '测试中' : '待机');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [16.5, 6, 7], tgt: [20, 4.5, 2] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页检测覆盖欠扭矩后果、激光清洗作用、绝缘不合格处置、堆叠控制、端板作用与 BMS 采样检查六个知识点，全部答对说明你已具备电池装配的基本工艺概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('完成 6 题单选，即时亮分并给出讲解'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [20, 15, 30], tgt: [0, 4, 0] },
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
    const key = 'edulab-gjepa-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'cell-near', 'mod-near', 'tq-near', 'pack-near', 'insul-near', 'glue-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.tq = 32; busBolt.material = CME.red(); busBolt.material.userData.keepEmissive = true; }
    if (i === 5) { P.insulFail = true; state.insulOn = true; }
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
  stepLine(0.001);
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
  stepLine(dt);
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

window.__gjEvPack = {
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
  torqueOnce,
  insulTestRun,
  insulTestReset,
  checkInsul,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      tq: P.tq,
      tqState: tqState(),
      tqDone: state.tqDone,
      insulV: P.insulTestV,
      insulR: +insulR().toFixed(0),
      insulFail: P.insulFail,
      insulOn: state.insulOn,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
function checkMesh() {
  checkInsul();
}

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  conveyorBuild();
  cellStackBuild();
  modStationBuild();
  glueBuild();
  torqueBuild();
  packStationBuild();
  packShellBuild();
  bmsBuild();
  insulTestBuild();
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
  window.__gjEvPack.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-ev-pack-assembly] boot failed:', err);
}
window.addEventListener('resize', onResize);
