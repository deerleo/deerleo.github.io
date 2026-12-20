/* EduLab · 工匠学院 lab-gj-elevator-maintenance.js — 电梯维保三维互动实训（电梯装配调试工方向·维保情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-61 elevator-assembly 骨架上整编，井道剖视场景复用+维保语义重建）。
   培训依据：《电梯装配调试工国家职业技能标准》（2025 年版·试行）职业编码 6-20-04-00（人社厅发〔2025〕35 号颁布）——
     本页为维保作业情境（工单指定同一职业标准复用）；知识点对应「检修运行控制装置」「限速器–安全钳联动试验」
     「曳引钢丝绳磨损检查与判废」「润滑与清洁」「维护保养流程」层级，不编造条目号；术语（制动器/绳槽/断丝/张紧装置/
     门锁啮合/缓冲器复位）与标准用词一致，判废口径按行业通用维保规程（教学口径，页面注明）。
   教学核心：装配→维保流程反转（8 步维保项目排序：设检修→曳引机→钢丝绳→层门→联动试验→缓冲器→润滑→恢复快车）+
     曳引绳磨损检测（断丝可视化→判废决策分支：更换恢复 / 拒换违规告警，双向冒烟断言）+
     限速器-安全钳联动试验交互（试验→制停告警 / 复位→恢复，双向）+ 检修/快车模式联锁（沿母版）。
   教学参数：额定载重量 1000 kg、不平衡力 F=(载重量+轿厢自重−对重侧配重)·g/曳引比（沿母版教学式，页面注明教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 电梯教学基准（教学口径）
const SPEC = {
  qn: 1000,             // 额定载重量 kg
  overK: 1.1,           // 超载保护整定（110% 额定）
  carW: 1200,           // 轿厢自重 kg（含轿架，教学值）
  kLo: 0.40, kHi: 0.50, // 平衡系数常规范围（对重平衡额定载荷的比例）
  floorY: [0, 22, 44],  // 三层站平层高度（场景单位，1u≈10cm 教学压缩）
  pit: 6, top: 70,      // 底坑深 / 井道顶
};

// 维保项目排序练习（工单改编：装配→维保流程反转；正确顺序即数组顺序）
const SORT_STEPS = [
  { key: 'lockstop', name: '① 设置检修停梯', reason: '维保作业前先切检修运行、通知用户并设警戒——带载快车状态下检查运动部件属于严重违章' },
  { key: 'hoist', name: '② 机房曳引机检查', reason: '制动器间隙/绳槽磨损/油位是驱动核心检查项——先机房后井道，基础未查不动绳系' },
  { key: 'rope', name: '③ 曳引钢丝绳检查', reason: '断丝/磨损/张力均分检查决定判废结论——悬挂承载件有隐患必须先处理' },
  { key: 'doors', name: '④ 层门与门锁检查', reason: '门锁啮合与门刀间隙是坠落/剪切事故第一道防线，须在安全装置试验前确认' },
  { key: 'govtest', name: '⑤ 限速器-安全钳联动试验', reason: '安全装置须定期试验验证动作可靠——门系统确认后方可做联动制停试验' },
  { key: 'buffer', name: '⑥ 底坑缓冲器检查', reason: '液压油位与复位检查在联动试验后进行——试验制停动作会用到缓冲行程' },
  { key: 'lube', name: '⑦ 润滑与清洁', reason: '导轨润滑/机房清洁在全部检查确认后进行——先查隐患再保养，避免掩盖故障' },
  { key: 'restore', name: '⑧ 恢复快车交付', reason: '层门关闭锁紧+平层确认后才能切快车——先检修后快车是维保交付铁律' },
];

// 用户参数（跨章共享；重置复位）
const P = { load: 400, ratio: 2, kbal: 0.45, wear: false };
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 电梯井道。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x131920, 60, 220);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(24, 30, 34);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.4;
  controls.maxDistance = 90;
  controls.target.set(0, 26, 12);

  const hemi = new THREE.HemisphereLight(0xe0eaf2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -28; keyLight.shadow.camera.right = 28;
  keyLight.shadow.camera.top = 26; keyLight.shadow.camera.bottom = -26;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 90;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 60, 50, 2);
  topl.position.set(0, 18, 8);
  scene.add(topl);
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
  const win2 = win.clone();
  win2.position.set(-22, 9, -14); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  cast: () => new THREE.MeshPhysicalMaterial({ color: 0x6f8a7c, roughness: 0.6, metalness: 0.15, clearcoat: 0.3, clearcoatRoughness: 0.35, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), // 箱体铸件（剖视 ghost，减淡便于读内部）
  castHi: () => new THREE.MeshPhysicalMaterial({ color: 0x7c9a8c, roughness: 0.5, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.28, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  steel: () => stdMat(0xb9bfc6, 0.3, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  pinion: () => stdMat(0xc7a24e, 0.34, 0.7),   // 主动齿轮（合金钢发黄）
  gearBig: () => stdMat(0x3e5a72, 0.5, 0.55),  // 从动齿轮（暗蓝降饱和）
  bearing: () => stdMat(0x9aa2ab, 0.28, 0.88),
  rubberSeal: () => stdMat(0x2c3238, 0.85, 0.05),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),   // 油标/放油塞黄铜件
  bench: () => stdMat(0x51575e, 0.72, 0.25),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  wood: () => stdMat(0x8a6a44, 0.7, 0.05),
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'beam', name: '机房承重梁', anchor: [-2, 71.6, 5], desc: '承载曳引机与全部悬挂载荷——维保时检查梁体有无异常变形与锈蚀，承载结构异常须立即停梯上报。' },
  { key: 'hoist', name: '曳引机（驱动主机）', anchor: [-2.2, 74.2, 0], desc: '维保核心检查对象：制动器间隙/铁芯行程、减速箱油位、绳槽磨损——「先机房后井道」的检查顺序。' },
  { key: 'sheave', name: '曳引轮', anchor: [-2.2, 76.4, 0], desc: '绳槽磨损会降低摩擦曳引能力——维保用绳槽卡尺/样板检查磨损量，超标须重车或换轮。' },
  { key: 'rope', name: '曳引钢丝绳', anchor: [-4.4, 56, 0], desc: '断丝/磨损检查是判废决策的依据（本页第 3 章分支）：一个捻距内断丝超标即判废更换，更换须整组同批。' },
  { key: 'car', name: '轿厢（轿架+轿体）', anchor: [3.2, 24, 0], desc: '检查轿架连接紧固、导靴磨损与间隙、轿顶反绳轮润滑——乘运安全的载体。' },
  { key: 'cw', name: '对重装置', anchor: [-5.4, 30, -0.6], desc: '对重块压紧与防松检查；平衡系数 K 变化时须增减对重块并复测。' },
  { key: 'rail', name: '导轨与导轨支架', anchor: [0.9, 34, 0], desc: '直线度复查与润滑（导轨油杯油位）——导轨润滑是「润滑与清洁」维保项目的主项。' },
  { key: 'door', name: '层门（层站门）', anchor: [3.2, 11, 6.3], desc: '门锁啮合深度≥7mm、门扇间隙与防扒开检查——层门锁是坠落事故第一道防线，强制联锁件。' },
  { key: 'lightcurtain', name: '门刀与光幕', anchor: [4.5, 23.6, 2.2], desc: '门刀与层门锁滚轮间隙检查；光幕遮挡试验验证关门防夹功能有效。' },
  { key: 'governor', name: '限速器', anchor: [-6.5, 74.2, 3.5], desc: '定期做限速器-安全钳联动试验（本页第 5 章交互）验证动作可靠；张紧装置张紧力检查同项进行。' },
  { key: 'buffer', name: '液压缓冲器', anchor: [3.2, -3.4, 0], desc: '底坑检查液压油位、柱塞复位与垂直度——越程兜底件，油位不足即失效。' },
  { key: 'cabinet', name: '控制柜', anchor: [6.5, 74.5, 2.5], desc: '接线紧固/触点烧蚀/三相电压检查；检修-快车切换联锁功能验证在本柜完成。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 电梯井道沙盘建模 ============================== */

const machine = new THREE.Group();  // 建筑环境（井道/机房/楼板，不参与装配显隐）
const rig = new THREE.Group();      // 电梯装配件（装配显隐与升降）
let carGroup, cwGroup;              // 升降组
let doorPanels = [];                // [{l, r, x0, open}]
let ropeSegs = [];                  // {mesh, a(), b()}
let sheaveWheel, govWheel;
let cabLamps = {};
let curtainBars = [];
let curtainMatOk, curtainMatBad;
const EXPLODE = [];                 // 兼容保留（本应用用装配显隐）
let explodeK = 0, explodeTarget = 0;
let sortActive = false;
const CAR_X = 3.2;                  // 轿厢中心 X
const CW_X = -5.4;                  // 对重中心 X
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const carY = () => carGroup.position.y;
const cwY = () => 52 - carGroup.position.y;

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}
function registerExplode() {}
function applyExplode() { explodeK = explodeTarget; }

/* 电梯材质扩展（独立表，不动 CM 工厂） */
const CME = {
  concrete: () => stdMat(0x4a545e, 0.92, 0.05),
  concreteDark: () => stdMat(0x39424c, 0.94, 0.04),
  ghost: () => new THREE.MeshPhysicalMaterial({ color: 0x8fb8d8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }),
  carWall: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb4c4, roughness: 0.3, metalness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.25, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
  carFloor: () => stdMat(0x6e5f4c, 0.62, 0.12),
  rail: () => stdMat(0xc4ccd4, 0.22, 0.9),
  rope: () => stdMat(0x8d949c, 0.5, 0.75),
  cable: () => stdMat(0x2e343b, 0.9, 0.05),
  doorLeaf: () => new THREE.MeshPhysicalMaterial({ color: 0x9fae97, roughness: 0.4, metalness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  frame: () => stdMat(0x6d7883, 0.55, 0.45),
  cwBlock: () => stdMat(0x8a7663, 0.78, 0.12),
  red: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1, roughness: 0.4 }),
  green: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1, roughness: 0.4 }),
  amber: () => new THREE.MeshStandardMaterial({ color: 0xc79a3a, emissive: 0x4d3405, emissiveIntensity: 1, roughness: 0.4 }),
};

/* 井道环境：底坑底 + 背墙 + 左墙 + 右侧剖视 ghost 墙 + 三层候梯楼板 + 井道顶 + 机房 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  const disc = mesh(new THREE.CircleGeometry(64, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], p: [0, -6.3, 0], recv: true });
  g.add(disc);
  g.add(mesh(box(21, 0.5, 13.6), CME.concreteDark(), { p: [0, -6.05, 0], recv: true }));
  g.add(mesh(box(21, 78, 0.8), CME.concrete(), { p: [0, 32, -6.7], recv: true }));
  g.add(mesh(box(0.5, 78, 14), CME.ghost(), { p: [-9.9, 32, 0] }));
  g.add(mesh(box(0.5, 78, 14), CME.ghost(), { p: [9.9, 32, 0] }));
  for (let i = 0; i < 3; i++) {
    g.add(mesh(box(14, 1.2, 6), CME.concreteDark(), { p: [0, SPEC.floorY[i] - 0.6, 9.0], recv: true }));
    g.add(bakedMesh([[box(20, 0.12, 0.5), 0, SPEC.floorY[i] + 0.05, 6.2]], new THREE.MeshStandardMaterial({ color: 0xc79a3a, emissive: 0x2a1e04, roughness: 0.6 })));
  }
  g.add(mesh(box(21, 0.6, 13.6), CME.ghost(), { p: [0, 70.3, 0] }));
  machine.add(g);
  const mr = new THREE.Group();
  mr.name = 'part-none';
  mr.add(mesh(box(21, 9, 0.6), CME.concrete(), { p: [0, 74.5, -6.7], recv: true }));
  mr.add(mesh(box(0.6, 9, 14), CME.concrete(), { p: [-10.2, 74.5, 0], recv: true }));
  mr.add(mesh(box(0.5, 9, 14), CME.ghost(), { p: [10.4, 74.5, 0] }));
  mr.add(mesh(box(21, 0.5, 14), CME.ghost(), { p: [0, 79.7, 0] }));
  machine.add(mr);
}

/* 承重梁 */
function beamBuild() {
  const g = partGroup(rig, 'beam');
  g.add(bakedMesh([
    [box(17, 0.8, 1.6), 0, 71.2, -2.2],
    [box(17, 0.8, 1.6), 0, 71.2, 2.2],
    [box(0.9, 0.9, 5.4), -8, 71.4, 0],
    [box(0.9, 0.9, 5.4), 8, 71.4, 0],
  ], CM.steelDark()));
}

/* 曳引机 + 曳引轮 + 盘车装置 */
function hoistBuild() {
  const g = partGroup(rig, 'hoist');
  g.add(bakedMesh([
    [box(7.4, 0.5, 3.4), -2.2, 72.2, 0],
    [box(2.0, 1.7, 2.3), -4.0, 73.6, 0],
    [box(0.9, 0.7, 1.7), -5.6, 73.3, 0],
  ], CM.steelDark()));
  g.add(mesh(cyl(0.95, 0.95, 3.0, 26), stdMat(0x51616f, 0.42, 0.6), { p: [-6.1, 73.4, 0], r: [0, 0, Math.PI / 2], cast: true }));
  g.add(mesh(cyl(0.72, 0.72, 0.28, 22), CM.handle(), { p: [-4.6, 73.4, 0], r: [0, 0, Math.PI / 2] }));
  g.add(mesh(cyl(0.5, 0.5, 0.16, 18), CME.frame(), { p: [-7.75, 73.4, 0], r: [0, 0, Math.PI / 2] }));
  const sw = partGroup(rig, 'sheave');
  sheaveWheel = new THREE.Group();
  sheaveWheel.add(mesh(cyl(1.45, 1.45, 0.85, 30), stdMat(0x6a7683, 0.4, 0.7), { cast: true }));
  sheaveWheel.add(bakedMesh([
    [new THREE.TorusGeometry(1.32, 0.055, 8, 30), 0, 0, 0.44],
    [new THREE.TorusGeometry(1.32, 0.055, 8, 30), 0, 0, 0],
    [new THREE.TorusGeometry(1.32, 0.055, 8, 30), 0, 0, -0.44],
  ], CM.steelDark()));
  sheaveWheel.position.set(-2.2, 76.2, 0);
  sheaveWheel.rotation.x = Math.PI / 2;
  sw.add(sheaveWheel);
  sw.add(mesh(cyl(0.28, 0.28, 2.6, 14), CME.rail(), { p: [-2.2, 76.2, 0], r: [Math.PI / 2, 0, 0] }));
  g.add(sw);
}

/* 导轨（轿厢 2+对重 2）与支架 */
function railBuild() {
  const g = partGroup(rig, 'rail');
  const items = [];
  for (const x of [0.9, 5.5]) {
    items.push([box(0.55, 76, 1.0), x, 32, 2.9]);
    items.push([box(0.55, 76, 1.0), x, 32, -2.9]);
  }
  for (const x of [-4.1, -6.7]) items.push([box(0.5, 76, 0.9), x, 32, -0.6]);
  g.add(bakedMesh(items, CME.rail()));
  const braces = [];
  for (let y = 4; y < 70; y += 12) {
    braces.push([box(0.2, 0.5, 5.8), 3.2, y, 0]);
    braces.push([box(0.2, 0.5, 5.8), -5.4, y, -0.6]);
  }
  g.add(bakedMesh(braces, CME.frame()));
}

/* 轿厢（可升降组）+ 门刀光幕 */
function carBuild() {
  carGroup = partGroup(rig, 'car');
  carGroup.add(bakedMesh([
    [box(4.6, 0.3, 4.2), 0, 0.15, 0],
    [box(4.8, 0.22, 4.4), 0, 4.5, 0],
    [box(4.8, 0.3, 0.3), 0, 4.8, 0],
    [box(0.25, 4.4, 0.25), -2.28, 2.3, -2.05],
    [box(0.25, 4.4, 0.25), 2.28, 2.3, -2.05],
    [box(0.25, 4.4, 0.25), -2.28, 2.3, 2.05],
    [box(0.25, 4.4, 0.25), 2.28, 2.3, 2.05],
  ], CM.steelDark()));
  carGroup.add(mesh(box(4.6, 0.14, 4.2), CME.carFloor(), { p: [0, 0.36, 0] }));
  carGroup.add(mesh(box(0.12, 3.9, 4.2), CME.carWall(), { p: [-2.24, 2.35, 0] }));
  carGroup.add(mesh(box(0.12, 3.9, 4.2), CME.carWall(), { p: [2.24, 2.35, 0] }));
  carGroup.add(mesh(box(4.6, 3.9, 0.12), CME.carWall(), { p: [0, 2.35, -2.08] }));
  carGroup.add(mesh(box(4.36, 0.9, 0.12), CME.carWall(), { p: [0, 3.9, 2.08] }));
  for (const x of [-1.3, 1.3]) carGroup.add(mesh(cyl(0.5, 0.5, 0.16, 20), CME.rail(), { p: [x, 5.0, -0.2], r: [Math.PI / 2, 0, 0] }));
  carGroup.add(bakedMesh([
    [box(0.5, 1.2, 1.6), -2.3, 2.2, 2.9],
    [box(0.5, 1.2, 1.6), 2.3, 2.2, 2.9],
    [box(0.5, 1.2, 1.6), -2.3, 2.2, -2.9],
    [box(0.5, 1.2, 1.6), 2.3, 2.2, -2.9],
  ], CME.frame()));
  const cur = partGroup(rig, 'lightcurtain');
  curtainMatOk = new THREE.MeshStandardMaterial({ color: 0x46b06a, emissive: 0x1c5a32, emissiveIntensity: 1.2, roughness: 0.35 });
  curtainMatBad = new THREE.MeshStandardMaterial({ color: 0xc04a40, emissive: 0x6a1610, emissiveIntensity: 1.5, roughness: 0.35 });
  for (const x of [-1.15, 1.15]) {
    const bar = mesh(box(0.1, 2.0, 0.1), curtainMatOk, { p: [x, 1.3, 2.25] });
    cur.add(bar);
    curtainBars.push(bar);
  }
  cur.add(mesh(box(0.16, 2.3, 0.3), CME.frame(), { p: [0, 1.4, 2.25] }));
  carGroup.add(cur);
  carGroup.position.set(3.2, 22, 0);
}

/* 对重装置（可升降组） */
function cwBuild() {
  cwGroup = partGroup(rig, 'cw');
  cwGroup.add(bakedMesh([
    [box(0.22, 5.2, 1.3), -1.25, 2.6, 0],
    [box(0.22, 5.2, 1.3), 1.25, 2.6, 0],
    [box(2.7, 0.3, 1.3), 0, 0.15, 0],
    [box(2.7, 0.3, 1.3), 0, 5.05, 0],
  ], CM.steelDark()));
  const blocks = [];
  for (let i = 0; i < 4; i++) blocks.push([box(2.0, 0.95, 1.0), 0, 0.75 + i * 1.05, 0]);
  cwGroup.add(bakedMesh(blocks, CME.cwBlock()));
  for (const x of [-0.4, 0.4]) cwGroup.add(mesh(cyl(0.42, 0.42, 0.14, 18), CME.rail(), { p: [x, 5.45, 0], r: [Math.PI / 2, 0, 0] }));
  cwGroup.position.set(-5.4, 30, -0.6);
}

/* 层门（3 层站：门框+双扇门板+呼梯盒+层门锁） */
function doorBuild() {
  for (let i = 0; i < 3; i++) {
    const y = SPEC.floorY[i];
    const g = partGroup(rig, 'door');
    const zx = 6.0;
    g.position.set(CAR_X, 0, 0);
    g.add(bakedMesh([
      [box(0.5, 3.2, 0.5), -2.55, y + 1.6, zx + 0.3],
      [box(0.5, 3.2, 0.5), 2.55, y + 1.6, zx + 0.3],
      [box(5.6, 0.45, 0.5), 0, y + 3.05, zx + 0.3],
      [box(5.8, 0.25, 0.9), 0, y + 0.1, zx + 0.45],
      [box(0.3, 0.9, 0.34), 0, y + 2.2, zx + 0.28],
    ], CME.frame()));
    const lp = mesh(box(0.36, 1.0, 0.14), CME.concreteDark(), { p: [3.3, y + 1.5, zx + 0.55] });
    lp.add(mesh(box(0.14, 0.14, 0.1), CME.amber(), { p: [0, 0.25, 0.06] }));
    lp.add(mesh(box(0.14, 0.14, 0.1), CME.green(), { p: [0, -0.1, 0.06] }));
    g.add(lp);
    const leafL = mesh(box(2.3, 2.75, 0.16), CME.doorLeaf(), { p: [-1.15, y + 1.55, zx], cast: true });
    const leafR = mesh(box(2.3, 2.75, 0.16), CME.doorLeaf(), { p: [1.15, y + 1.55, zx], cast: true });
    g.add(leafL);
    g.add(leafR);
    doorPanels.push({ l: leafL, r: leafR, x0: 1.15, open: 0 });
  }
}

/* 限速器 + 张紧装置 */
function governorBuild() {
  const g = partGroup(rig, 'governor');
  govWheel = mesh(cyl(0.62, 0.62, 0.18, 22), CME.rail(), { p: [-6.5, 74.4, 3.5], r: [Math.PI / 2, 0, 0] });
  g.add(govWheel);
  g.add(mesh(box(0.6, 0.9, 0.9), CME.frame(), { p: [-6.5, 73.6, 3.5] }));
  g.add(mesh(cyl(0.4, 0.4, 0.14, 18), CME.rail(), { p: [-6.5, 1.3, 3.5], r: [Math.PI / 2, 0, 0] }));
  g.add(mesh(box(0.5, 0.5, 0.6), CME.frame(), { p: [-6.5, 0.4, 3.5] }));
  g.add(mesh(cyl(0.07, 0.07, 73.1, 8), CME.rope(), { p: [-6.5, (74.4 + 1.3) / 2, 3.5] }));
}

/* 液压缓冲器 ×2（轿厢/对重） */
function bufferBuild() {
  const g = partGroup(rig, 'buffer');
  g.add(bakedMesh([
    [box(2.2, 0.5, 2.2), 3.2, -5.4, 0],
    [cyl(0.55, 0.7, 1.6, 18), 3.2, -4.4, 0],
    [cyl(0.3, 0.3, 1.5, 12), 3.2, -3.2, 0],
    [box(1.8, 0.5, 1.8), -5.4, -5.4, -0.6],
    [cyl(0.45, 0.6, 1.3, 16), -5.4, -4.5, -0.6],
    [cyl(0.24, 0.24, 1.2, 12), -5.4, -3.4, -0.6],
  ], CM.steelDark()));
}

/* 曳引绳 ×4 段 + 随行电缆（每帧动态更新） */
function ropeBuild() {
  const g = partGroup(rig, 'rope');
  const mk = (r, mat) => {
    const m = mesh(cyl(r, r, 1, 8), mat, {});
    m.geometry.translate(0, 0.5, 0);
    g.add(m);
    return m;
  };
  ropeSegs = [
    { mesh: mk(0.09, CME.rope()), a: () => V3(-7.8, 71.6, -0.6), b: () => V3(-5.0, cwY() + 5.45, -0.6) },
    { mesh: mk(0.09, CME.rope()), a: () => V3(-5.8, cwY() + 5.45, -0.6), b: () => V3(-3.65, 76.2, 0) },
    { mesh: mk(0.09, CME.rope()), a: () => V3(-0.75, 76.2, 0), b: () => V3(1.9, carY() + 5.0, -0.2) },
    { mesh: mk(0.09, CME.rope()), a: () => V3(4.5, carY() + 5.0, -0.2), b: () => V3(7.8, 71.6, -0.2) },
    { mesh: mk(0.16, CME.cable()), a: () => V3(8.4, 70.0, 0.6), b: () => V3(5.8, carY() + 4.6, 0.6) },
  ];
}


/* 断丝可视化标记（wear 注入时显示，跟随绳段） */
let wearGroup = null;
const wearMarks = [];
function wearMarksBuild() {
  wearGroup = partGroup(rig, 'wearmark');
  for (let i = 0; i < 5; i++) {
    const t = mesh(box(0.44, 0.14, 0.44), CME.red(), { r: [0, 0, 0.6] });
    t.visible = false;
    t.material.userData.keepEmissive = true;
    wearMarks.push(t);
    wearGroup.add(t);
  }
  wearGroup.visible = false;
}
function ropeWearMat() {
  return new THREE.MeshStandardMaterial({ color: 0xc05038, emissive: 0x4a120a, emissiveIntensity: 0.7, roughness: 0.6 });
}
function stepWearMarks() {
  if (!wearGroup || !P.wear || ropeSegs.length < 4) return;
  const place = (m, seg, t) => m.position.copy(seg.a().clone().lerp(seg.b(), t));
  place(wearMarks[0], ropeSegs[2], 0.3);
  place(wearMarks[1], ropeSegs[2], 0.62);
  place(wearMarks[2], ropeSegs[3], 0.42);
  place(wearMarks[3], ropeSegs[3], 0.72);
  place(wearMarks[4], ropeSegs[1], 0.5);
}
/* 控制柜（含状态灯）+ 检修操纵装置 */
function cabBuild() {
  const g = partGroup(rig, 'cabinet');
  g.add(bakedMesh([
    [box(3.2, 9.0, 2.2), 0, 4.5, 0],
    [box(2.9, 8.4, 0.1), 0, 4.4, 1.12],
    [box(2.4, 2.6, 0.12), 0, 6.4, 1.18],
  ], CM.steelDark()));
  const lamp = (mat, y) => {
    const m = mesh(box(0.5, 0.5, 0.16), mat, { p: [-0.8, y, 1.26] });
    m.material.userData.keepEmissive = true;
    return m;
  };
  cabLamps.g = lamp(CME.green(), 4.2);
  cabLamps.y = lamp(CME.amber(), 3.3);
  cabLamps.r = lamp(CME.red(), 2.4);
  g.add(cabLamps.g);
  g.add(cabLamps.y);
  g.add(cabLamps.r);
  g.position.set(6.5, 70.4, 2.5);
}
function inspectBuild() {
  const g = partGroup(rig, 'inspect');
  g.add(bakedMesh([
    [box(1.5, 2.2, 0.5), 0, 0, 0],
    [box(0.9, 1.5, 0.12), 0, 0.05, 0.28],
  ], CM.steelDark()));
  const bSlow = mesh(box(0.3, 0.3, 0.14), CME.amber(), { p: [-0.28, 0.35, 0.38] });
  const bFast = mesh(box(0.3, 0.3, 0.14), CME.green(), { p: [0.28, 0.35, 0.38] });
  bSlow.material.userData.keepEmissive = true;
  bFast.material.userData.keepEmissive = true;
  g.add(bSlow);
  g.add(bFast);
  g.position.set(-8.9, 23.0, 3.0);
}
/* ============================== 状态与参数联动 ============================== */

const state = {
  alarm: null,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按维保项目依次点选步骤（设检修 → 曳引机 → 钢丝绳 → 层门 → 联动试验 → 缓冲器 → 润滑 → 恢复快车）' },
  doorClosed: false,
  doorOpen: 0,
  doorTarget: 0,
  mode: 'slow',
  carY: 22, carTarget: 22, floor: 1,
  sheaveW: 0, sheaveRun: 0, govTripT: 0, govArmed: false,
  running: false, runW: 0, cleaned: false, press: null,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

const calcCwW = () => SPEC.carW + P.kbal * SPEC.qn;
const calcF = () => ((P.load + SPEC.carW - calcCwW()) * 9.8) / P.ratio;
function overloadAlarm() { return P.load > SPEC.qn * SPEC.overK ? `超载告警：${Math.round(P.load)} kg 超过额定 ${SPEC.qn} kg 的 110%，超载开关动作、轿厢不响应运行指令` : null; }
function kbalAlarm() { return (P.kbal < SPEC.kLo || P.kbal > SPEC.kHi) ? `平衡系数 ${P.kbal.toFixed(2)} 超出 0.40~0.50 常规范围，应增减对重块数量后复测` : null; }

let lastOverload = false;
let lastKbalBad = false;
function applyParams() {
  const bad = !!overloadAlarm();
  cabLamps.r.material.emissive.setHex(bad ? 0xd93a2c : 0x5a100c);
  cabLamps.r.material.color.setHex(bad ? 0xe05545 : 0xb8433a);
  for (const b of curtainBars) b.material = bad ? curtainMatBad : curtainMatOk;
  const kb = !!kbalAlarm();
  if (bad !== lastOverload) {
    lastOverload = bad;
    if (bad) setAlarm(overloadAlarm());
    else if (!kb) clearAlarm();
  }
  if (kb !== lastKbalBad) {
    lastKbalBad = kb;
    if (kb) setAlarm(kbalAlarm());
    else if (!bad) clearAlarm();
  }
  hudRefresh();
}

/* 装配显隐（排序练习逐步点亮部件） */
const SORT_VIS = {
  lockstop: [], hoist: ['part-hoist', 'part-cabinet'], rope: ['part-rope'], doors: ['part-door'],
  govtest: ['part-governor'], buffer: ['part-buffer'], lube: [], restore: [],
};
function applySortVis() {
  if (!sortActive) {
    for (const k of Object.keys(partByKey)) for (const o of partByKey[k].objs) o.visible = true;
    return;
  }
  const done = new Set();
  for (let i = 0; i < state.sort.progress; i++) done.add(SORT_STEPS[i].key);
  const hide = new Set();
  for (const st of SORT_STEPS) if (!done.has(st.key)) for (const v of SORT_VIS[st.key] || []) hide.add(v);
  for (const o of rig.children) {
    if (!o.name.startsWith('part-')) continue;
    if (o.name === 'part-inspect') continue;
    o.visible = !hide.has(o.name);
  }
}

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
      s.msg = '✓ 维保项目全部完成——联锁确认后可恢复快车交付。';
    }
    applySortVis();
  } else {
    const wrong = SORT_STEPS.find((x) => x.key === key);
    s.lastWrong = key;
    s.msg = `✗ 顺序错误：${wrong ? wrong.name.replace(/^[①-⑧] /, '') : key} —— ${wrong ? wrong.reason : '该步骤此刻不能执行'}`;
    setAlarm(s.msg.slice(0, 56));
  }
  refreshSortUI();
}
function sortReset() {
  state.sort.progress = 0;
  state.sort.done = false;
  state.sort.lastWrong = null;
  state.sort.msg = '按维保项目依次点选步骤（设检修 → 曳引机 → 钢丝绳 → 层门 → 联动试验 → 缓冲器 → 润滑 → 恢复快车）';
  applySortVis();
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

/* 门 / 升降 / 模式 */
function setDoor(closed) {
  state.doorClosed = !!closed;
  state.doorTarget = closed ? 0 : 1;
  hudRefresh();
}
function gotoFloor(i) {
  state.floor = i;
  state.carTarget = SPEC.floorY[i];
  hudRefresh();
}
function modeSwitch(m) {
  if (m === state.mode) { toast(m === 'slow' ? '当前已是检修运行模式' : '当前已是快车（额定速度）模式'); return; }
  if (m === 'fast') {
    if (!state.doorClosed || state.doorTarget > 0) {
      setAlarm('联锁失效告警：层门未关闭锁紧，检修→快车切换被门锁联锁拦截');
      return;
    }
    const dy = Math.abs(state.carY - SPEC.floorY[state.floor]);
    if (dy > 0.6) {
      setAlarm('联锁失效告警：轿厢未平层，检修→快车切换被平层信号拦截');
      return;
    }
    state.mode = 'fast';
    clearAlarm();
    toast('✓ 已切换快车（额定速度运行）；检修→快车须先关层门、确认平层', 'ok', 3200);
  } else {
    state.mode = 'slow';
    state.carTarget = SPEC.floorY[state.floor];
    toast('已切换检修运行模式（低速点动）');
  }
  hudRefresh();
}

/* 限速器-安全钳联动试验（工单交互落点，双向） */
function govTripDemo() {
  state.govTripT = 3;
  state.carTarget = state.carY; // 试验制停：目标冻结当前位置
  state.govArmed = true;
  setAlarm('限速器-安全钳联动试验：限速器动作 → 提拉安全钳夹住导轨制停轿厢——试验后须复位确认');
}
function govReset() {
  state.govArmed = false;
  state.govTripT = 0;
  clearAlarm();
  toast('✓ 安全钳复位：联动试验通过，轿厢恢复可运行', 'ok', 3000);
  hudRefresh();
}

/* 光幕遮挡演示（沿母版防夹逻辑，检查情境） */
function curtainTripDemo() {
  state.doorClosed = false;
  state.doorTarget = 1;
  for (const b of curtainBars) b.material = curtainMatBad;
  setAlarm('光幕检查告警：关门中检测到障碍门即反转——防夹功能有效');
  setTimeout(() => { for (const b of curtainBars) b.material = curtainMatOk; clearAlarm(); }, 1800);
}

/* 曳引绳磨损判废分支（工单双向落点） */
function setWear(b) {
  P.wear = !!b;
  if (wearGroup) wearGroup.visible = b;
  for (const sgm of ropeSegs) sgm.mesh.material = b ? ropeWearMat() : CME.rope();
  if (b) setAlarm('曳引绳检查：一个捻距内断丝超标——按判废标准须整组更换钢丝绳（绳头组合同步）');
  else { clearAlarm(); toast('✓ 曳引绳已更换：断丝消除，张力均分复测合格', 'ok', 3200); }
  hudRefresh();
}
function refuseReplace() {
  if (P.wear) setAlarm('违规提示：判废钢丝绳继续使用属于重大安全隐患——立即停梯更换，不得带病运行');
}
function stepElevator(dt) {
  const v = state.mode === 'fast' ? 6 : 1.6;
  const dy = state.carTarget - state.carY;
  state.carY += Math.sign(dy) * Math.min(Math.abs(dy), v * dt);
  carGroup.position.y = state.carY;
  cwGroup.position.y = 52 - state.carY;
  const nearFloor = SPEC.floorY.findIndex((fy) => Math.abs(fy - state.carY) < 0.8);
  const openAt = nearFloor >= 0 && state.doorTarget > 0 ? nearFloor : -1;
  for (let i = 0; i < doorPanels.length; i++) {
    const p = doorPanels[i];
    const t = i === openAt ? state.doorTarget : 0;
    p.open += Math.sign(t - p.open) * Math.min(Math.abs(t - p.open), dt * 1.6);
    p.l.position.x = -p.x0 - p.open * 1.9;
    p.r.position.x = p.x0 + p.open * 1.9;
    if (i === openAt) state.doorOpen = p.open;
  }
  if (openAt < 0) state.doorOpen = 0;
  const wT = state.sheaveRun > 0 ? 3.0 : 0;
  state.sheaveW += (wT - state.sheaveW) * Math.min(1, dt * 2.5);
  if (state.sheaveW > 0.01 && sheaveWheel) {
    sheaveWheel.rotation.z -= state.sheaveW * dt;
    state.sheaveRun = Math.max(0, state.sheaveRun - dt);
  }
  if (state.govTripT > 0) {
    state.govTripT -= dt;
    if (govWheel) govWheel.rotation.z += dt * 9;
  }
}
function stepRopes() {
  for (const s of ropeSegs) {
    const a = s.a(), b = s.b();
    const d = b.clone().sub(a);
    const len = Math.max(0.01, d.length());
    s.mesh.position.copy(a);
    s.mesh.scale.set(1, len, 1);
    s.mesh.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
  }
  stepWearMarks();
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepElevator(dtv);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };

/* 兼容空转（保持旧引用不炸） */
function pressBearing() {}
function toggleRun() { state.running = !state.running; }
function markClean() { state.cleaned = true; }
function stepExplode() {}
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
  front: { pos: [30, 42, 55], tgt: [0, 32, 0] },
  side: { pos: [48, 44, 12], tgt: [0, 34, 0] },
  left: { pos: [-42, 36, 30], tgt: [-2, 30, 0] },
  right: { pos: [42, 40, 28], tgt: [2, 32, 0] },
  top: { pos: [5, 104, 14], tgt: [0, 24, 0] },
  near: { pos: [13, 27, 19], tgt: [3.2, 24, 0] },
  far: { pos: [66, 74, 92], tgt: [0, 36, 0] },
  'hoist-near': { pos: [-7, 80, 15], tgt: [-2.2, 74.5, 0] },
  'car-near': { pos: [12, 26, 15], tgt: [3.2, 23, 0] },
  'door-near': { pos: [8.0, 8.6, 14.5], tgt: [3.1, 8.2, 6] },
  'cw-near': { pos: [-15, 30, 16], tgt: [-5.4, 28, -0.6] },
  'pit-near': { pos: [5, 12, 5], tgt: [3, -3.5, 0] },
  'cab-near': { pos: [15, 77, 15], tgt: [6.5, 74.5, 2.5] },
  'rope-near': { pos: [-12, 84, 24], tgt: [-3.5, 66, 0] },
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
    const targets = [...rig.children, ...machine.children];
    const hits = raycaster.intersectObjects(targets, true);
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
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0);
      });
    }
  }
  pickedKey = key;
  const card = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20);
      });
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
  { q: '进入井道/机房维保作业的第一步是？', opts: ['直接开始检查', '设置检修停梯、通知用户并设警戒', '先润滑导轨', '先做清洁'], correct: 1, why: '带载快车状态下检查运动部件属于严重违章——先切检修停梯并警戒是维保作业第一道程序（本页排序练习第①步）。' },
  { q: '曳引钢丝绳一个捻距内断丝超标的正确处置是？', opts: ['继续观察使用', '按判废标准整组更换钢丝绳', '只补钢丝绳油', '调低载重量'], correct: 1, why: '断丝超标即判废——悬挂承载件必须整组同批更换并复测张力均分（本页第 3 章判废分支）；拒换属重大安全隐患。' },
  { q: '限速器-安全钳联动试验的目的是？', opts: ['清洁绳槽', '验证超速时联动制停轿厢可靠', '测量平衡系数', '检查门锁间隙'], correct: 1, why: '试验验证限速器动作→提拉安全钳夹住导轨→制停轿厢的联动链可靠（本页第 5 章试验交互，试验后须复位确认）。' },
  { q: '维保完成恢复快车（交付）的联锁条件是？', opts: ['润滑完成即可', '层门关闭锁紧+轿厢平层', '清扫干净即可', '通知用户即可'], correct: 1, why: '先检修后快车是维保交付铁律——层门锁未锁紧或未平层都会被联锁拦截（本页第 6 章模式切换联锁）。' },
  { q: '底坑液压缓冲器的核心检查项是？', opts: ['外观颜色', '液压油位与柱塞复位', '螺栓数量', '标识字体'], correct: 1, why: '缓冲器是越程最后一道兜底——油位不足即失效，柱塞须能完全复位（本页排序第⑥步）。' },
  { q: '制动器间隙与绳槽磨损检查属于哪个维保项目？', opts: ['门系统检查', '机房曳引机检查', '底坑缓冲器检查', '润滑清洁'], correct: 1, why: '制动器与曳引轮同属曳引机（驱动主机）——「先机房后井道」（本页排序第②步）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '曳引、平衡、门联锁、安全钳、缓冲器、调试流程六关都过了。' : '回看第 2/3/4/5/6 章，重点复习钢丝绳判废与安全装置试验两章。'}</p></div>`;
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
  P.load = 400;
  P.ratio = 2;
  P.kbal = 0.45;
  P.wear = false;
  state.doorClosed = false;
  state.doorOpen = 0;
  state.doorTarget = 0;
  state.mode = 'slow';
  state.carY = 22;
  state.carTarget = 22;
  state.floor = 1;
  state.sheaveW = 0;
  state.sheaveRun = 0;
  state.govTripT = 0;
  state.govArmed = false;
  state.running = false;
  state.runW = 0;
  state.cleaned = false;
  state.press = null;
  sortActive = false;
  sortReset();
  if (wearGroup) wearGroup.visible = false;
  for (const sgm of ropeSegs) sgm.mesh.material = CME.rope();
  carGroup.position.y = state.carY;
  cwGroup.position.y = 52 - state.carY;
  applySortVis();
}
CHAPTERS.push({
  title: '电梯维保总览与安全准备',
  lesson: `<p>电梯维保与装配看的是同一台井道——但流程方向相反：装配是「把电梯建起来」，维保是「让电梯持续安全运行」。维保作业开工程序：<b>切检修停梯 → 通知用户 → 设置警戒</b>，然后按<b>机房→井道→底坑</b>顺序检查。</p><p>左侧点选部件查看维保检查要点（描述已全部换为维保口径）。注意本页铁律：任何检查都在检修状态下进行。</p>`,
  mount(c) {
    c.appendChild(mkHint('左侧大纲切章 · 点选 3D 部件查看维保要点'));
    const hud = hudCard([
      ['额定载重量', 'qn'], ['当前模式', 'mode'], ['维保排序', 'sp'], ['曳引绳', 'rw'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('qn', `${SPEC.qn} kg`);
      hud.set('mode', state.mode === 'slow' ? '检修运行 ✓' : '快车 ⚠ 应切检修');
      hud.set('sp', `${state.sort.progress}/${SORT_STEPS.length}`);
      hud.set('rw', P.wear ? '断丝超标 ⚠' : '正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [26, 28, 46], tgt: [0, 26, 0] },
});
CHAPTERS.push({
  title: '机房曳引机检查（参数联动）',
  lesson: `<p>「先机房后井道」：检查<b>制动器间隙</b>、<b>减速箱油位</b>、<b>绳槽磨损</b>。检查载荷关系用不平衡力读数：<b>F=(载重量+轿厢自重−对重侧配重)·g/曳引比</b>（教学式）——F 偏大说明平衡不佳，须复测平衡系数 K。</p><p>载重量与曳引比滑块联动读数变化（教学口径）；「曳引轮盘车演示」模拟断电盘车操作——盘车手轮是困人救援的基本功。</p>`,
  mount(c) {
    const chips = el('div', 'ctl');
    chips.appendChild(el('label', '', '曳引比'));
    const row = el('div', 'chip-row');
    [1, 2].forEach((r) => {
      const b = mkBtn(r === 1 ? '1:1 直挂' : '2:1 反绳轮', () => { P.ratio = r; this._sync(); }, P.ratio === r);
      b.dataset.ratio = r;
      row.appendChild(b);
    });
    chips.appendChild(row);
    c.appendChild(chips);
    c.appendChild(mkSlider({ label: '载重量', min: 0, max: 1600, step: 50, value: P.load, unit: ' kg', fmt: (v) => String(Math.round(v)), onInput: (v) => { P.load = v; this._sync(); } }));
    c.appendChild(mkWideBtn('曳引轮盘车演示', () => { state.sheaveRun = 4; }));
    const hud = hudCard([
      ['对重侧配重', 'cw'], ['不平衡力 F', 'f'], ['平衡系数 K', 'k'], ['载荷比', 'lr'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cw', `${Math.round(calcCwW())} kg`);
      hud.set('f', `${Math.round(calcF())} N（${calcF() > 0.5 ? '偏轿厢侧' : calcF() < -0.5 ? '偏对重侧' : '平衡'}）`);
      hud.set('k', `${P.kbal.toFixed(2)}（复测项）`);
      hud.set('lr', `${Math.round(P.load / SPEC.qn * 100)}% 额定`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) {},
  cam: { pos: [-11, 83, 25], tgt: [-3, 75, 0] },
});
CHAPTERS.push({
  title: '曳引绳磨损检测与判废分支',
  lesson: `<p>钢丝绳检查口诀：<b>一看断丝、二摸磨损、三测张力</b>。一个捻距内断丝超标即<b>判废</b>——判废绳必须<b>整组同批更换</b>并复测张力均分，绝不允许「带病运行」。</p><p><b>分支演示</b>：注入磨损 → 绳变红+断丝标记+判废告警；<b>决策一：更换</b> → 断丝消除清警恢复；<b>决策二：拒换</b> → 违规二次告警「立即停梯更换」。两种决策的后果都在本页体验。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '钢丝绳正常'], ['wear', '注入断丝超标']], P.wear ? 'wear' : 'ok', (k) => setWear(k === 'wear')));
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('决策：判废更换', () => setWear(false), true));
    row.appendChild(mkBtn('决策：拒换继续用', () => refuseReplace()));
    c.appendChild(row);
    const hud = hudCard([
      ['钢丝绳状态', 'rw'], ['断丝标记', 'wm'], ['处置', 'act'], ['风险', 'risk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('rw', P.wear ? '断丝超标 ⚠ 判废' : '正常 ✓');
      hud.set('wm', P.wear ? '5 处可见' : '—');
      hud.set('act', P.wear ? '整组更换' : '—');
      hud.set('risk', P.wear ? '拒换=重大隐患' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-12, 84, 24], tgt: [-3.5, 66, 0] },
});
CHAPTERS.push({
  title: '层门与门锁检查',
  lesson: `<p>层门是坠落事故第一道防线：检查<b>门锁啮合深度（≥7mm）</b>、门扇间隙、防扒开装置；<b>光幕</b>做遮挡试验验证关门防夹——门反转重开即功能有效。</p><p>开关门观察联锁逻辑：联动开启的只有轿厢所在层；门锁未锁紧电梯不允许启动运行（强制联锁）。</p>`,
  mount(c) {
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('关门', () => setDoor(true)));
    row.appendChild(mkBtn('开门', () => setDoor(false), true));
    c.appendChild(row);
    c.appendChild(mkWideBtn('光幕遮挡试验', () => curtainTripDemo()));
    const hud = hudCard([
      ['层门状态', 'ds'], ['门开度', 'do'], ['门锁啮合', 'lk'], ['轿厢所在层', 'fl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ds', state.doorTarget > 0 ? '开启中' : state.doorClosed ? '关闭锁紧' : '关闭');
      hud.set('do', `${Math.round(state.doorOpen * 100)}%`);
      hud.set('lk', '≥7mm 达标');
      hud.set('fl', `${state.floor + 1} 层平层`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) {
    h.set('do', `${Math.round(state.doorOpen * 100)}%`);
  },
  cam: { pos: [15, 13, 21], tgt: [3.2, 11, 5] },
});
CHAPTERS.push({
  title: '限速器-安全钳联动试验',
  lesson: `<p>安全装置须<b>定期试验</b>验证：触发限速器 → 提拉安全钳楔块<b>夹住导轨制停轿厢</b>——这是超速工况的最后机械防线。试验流程：检修低速下触发 → 确认制停 → <b>复位确认</b>后才能继续。</p><p><b>双向演示</b>：点「联动试验」→ 限速器轮转动+轿厢目标冻结+告警；点「复位确认」→ 清警恢复可运行。试验后不复位就交付属于漏项。</p>`,
  mount(c) {
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('限速器-安全钳联动试验', () => govTripDemo(), true));
    row.appendChild(mkBtn('复位确认', () => govReset()));
    c.appendChild(row);
    c.appendChild(mkWideBtn('安全装置检查复核', () => checkSafe(), true));
    const hud = hudCard([
      ['限速器', 'gv'], ['安全钳', 'sc'], ['轿厢目标', 'ct'], ['试验状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('gv', state.govTripT > 0 ? '动作中 ⚠' : '正常');
      hud.set('sc', state.govArmed ? '夹紧（试验）' : '松开');
      hud.set('ct', `${(state.carY * 10).toFixed(0)} cm（冻结）`);
      hud.set('st', state.govArmed ? '待复位 ⚠' : '就绪');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 88, 22], tgt: [-4.5, 74, 2] },
});
CHAPTERS.push({
  title: '维保项目排序与快车恢复',
  lesson: `<p>维保按<b>设检修→曳引机→钢丝绳→层门→联动试验→缓冲器→润滑→恢复快车</b>次序推进（与装配顺序相反方向收尾）：每一步为下一步提供安全前提，跳序=带着隐患作业。下方排序练习错序即时拦截并说明原因。</p><p>交付铁律<b>先检修后快车</b>：恢复快车前必须<b>层门关闭锁紧+轿厢平层</b>，联锁不满足即拦截告警。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('关门', () => setDoor(true)));
    row.appendChild(mkBtn(`运行到 ${state.floor + 1} 层（平层）`, () => gotoFloor(state.floor)));
    c.appendChild(row);
    const row2 = el('div', 'chip-row');
    row2.appendChild(mkBtn('保持检修', () => modeSwitch('slow')));
    row2.appendChild(mkBtn('恢复快车（交付）', () => modeSwitch('fast'), true));
    c.appendChild(row2);
    c.appendChild(mkWideBtn('交付条件检查', () => checkMode(), true));
    const hud = hudCard([
      ['当前模式', 'md'], ['层门状态', 'ds'], ['平层偏差', 'dy'], ['排序进度', 'sp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const dy = Math.abs(state.carY - SPEC.floorY[state.floor]) * 10;
      hud.set('md', state.mode === 'slow' ? '检修运行' : '快车');
      hud.set('ds', state.doorClosed ? '关闭锁紧' : '开启');
      hud.set('dy', `${dy.toFixed(0)} cm`);
      hud.set('sp', `${state.sort.progress}/${SORT_STEPS.length}`);
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) {
    const dy = Math.abs(state.carY - SPEC.floorY[state.floor]) * 10;
    h.set('md', state.mode === 'slow' ? '检修运行' : '快车');
    h.set('dy', `${dy.toFixed(0)} cm`);
    h.set('sp', `${state.sort.progress}/${SORT_STEPS.length}`);
  },
  enter() { sortActive = true; applySortVis(); },
  leave() { sortActive = false; applySortVis(); },
  cam: { pos: [27, 30, 45], tgt: [0, 24, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页检测覆盖维保开工程序、钢丝绳判废、联动试验目的、交付联锁、缓冲器检查与机房检查归属六个维保知识点，全部答对说明你已具备电梯维保的基本作业概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('完成 6 题单选，即时亮分并给出讲解'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [30, 34, 50], tgt: [0, 26, 0] },
});
function checkMode() {
  const dy = Math.abs(state.carY - SPEC.floorY[state.floor]);
  showEval('交付 / 快车恢复检查', [
    ['当前模式', state.mode === 'slow' ? '检修运行' : '快车（额定速度）', false],
    ['层门状态', state.doorClosed ? '关闭并锁紧' : '开启', !state.doorClosed],
    ['平层偏差', `${(dy * 10).toFixed(0)} cm`, dy > 0.6],
    ['交付结论', state.mode === 'fast' ? '快车放行' : '保持检修', false],
  ], state.mode === 'fast' ? '快车模式运行中，交付联锁条件满足。' : '恢复快车须：层门关闭锁紧 + 轿厢平层。先完成两项再交付。');
}
function checkKbal() {
  const bad = !!kbalAlarm();
  showEval('平衡系数复测（维保检查项）', [
    ['平衡系数 K', P.kbal.toFixed(2), bad],
    ['常规范围', '0.40 ~ 0.50', false],
    ['对重侧配重', `${Math.round(calcCwW())} kg`, false],
    ['复测结论', bad ? '增减对重块后复测' : '合格', bad],
  ], bad ? 'K 超出常规范围——增减对重块数量后复测（维保期平衡系数漂移常见诱因是轿厢装修增减重）。' : 'K 在常规范围内——电梯空载/满载电机负荷接近，复测通过。');
}
function checkSafe() {
  showEval('安全装置检查复核', [
    ['限速器', state.govTripT > 0 ? '动作中 ⚠' : '正常', state.govTripT > 0],
    ['安全钳', state.govArmed ? '夹紧（试验态，待复位）' : '松开（就绪）', state.govArmed],
    ['钢丝绳', P.wear ? '断丝超标 ⚠ 判废' : '正常', P.wear],
    ['缓冲器', '液压油位正常', false],
  ], state.govArmed ? '联动试验后须复位确认才能交付。' : P.wear ? '钢丝绳判废未处理不得交付。' : '安全装置状态正常，检查项闭环。');
}

/* 排序练习 UI（乱序序列由固定种子驱动，保证每次呈现一致可复测） */
function shuffledDisplay() {
  let seed = 20261123;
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
  wrap.appendChild(el('div', 'sort-head', `维保项目排序练习 <b id="gjSortCnt">${state.sort.progress}/${SORT_STEPS.length}</b>`));
  const steps = el('div', 'sort-steps');
  for (const key of shuffledDisplay()) {
    const st = SORT_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', st.name);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const s2 = state.sort;
      const isNext = SORT_STEPS[s2.progress] && SORT_STEPS[s2.progress].key === key;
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
/* ============================== 顶栏工具与快捷键 ============================== */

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
    const key = 'edulab-gjem-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'hoist-near', 'car-near', 'door-near', 'cw-near', 'pit-near', 'cab-near', 'rope-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { setWear(true); stepRopes(); }
    if (i === 3) {
      const p = doorPanels[0];
      p.open = 0.5;
      p.l.position.x = -p.x0 - p.open * 1.9;
      p.r.position.x = p.x0 + p.open * 1.9;
      state.doorOpen = p.open;
    }
    if (i === 4) { govTripDemo(); }
    if (i === 5) {
      sortActive = true;
      state.sort.progress = 4;
      applySortVis();
    }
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
  carGroup.position.y = state.carY;
  cwGroup.position.y = 52 - state.carY;
  stepRopes();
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
  stepElevator(dt);
  stepRopes();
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

window.__gjElevatorMaint = {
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
  setParams(o) { Object.assign(P, o); applyParams(); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  setDoor: (c) => { state.doorClosed = !!c; state.doorTarget = c ? 0 : 1; },
  gotoFloor,
  modeSwitch,
  runSheave: () => { state.sheaveRun = 4; },
  govTrip: () => govTripDemo(),
  govReset,
  curtainTrip: () => curtainTripDemo(),
  setWear,
  refuseReplace,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      load: P.load,
      ratio: P.ratio,
      kbal: P.kbal,
      wear: P.wear,
      cwW: Math.round(calcCwW()),
      fcar: Math.round(calcF()),
      govArmed: state.govArmed,
      overload: !!overloadAlarm(),
      kbalBad: !!kbalAlarm(),
      alarm: state.alarm,
      mode: state.mode,
      doorClosed: state.doorClosed,
      carY: +state.carY.toFixed(2),
      cwY: +cwY().toFixed(2),
      doorOpen: +state.doorOpen.toFixed(2),
      sort: {
        progress: state.sort.progress,
        done: state.sort.done,
        lastWrong: state.sort.lastWrong,
        msg: state.sort.msg.slice(0, 60),
        next: SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].key : null,
      },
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
  beamBuild();
  hoistBuild();
  railBuild();
  carBuild();
  cwBuild();
  doorBuild();
  governorBuild();
  bufferBuild();
  ropeBuild();
  wearMarksBuild();
  cabBuild();
  inspectBuild();
  machine.add(rig);
  bindParts(machine);
  scene.add(machine);
  applySortVis();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjElevatorMaint.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-elevator-maintenance] boot failed:', err);
}
window.addEventListener('resize', onResize);
