/* EduLab · 工匠学院 lab-gj-elevator-assembly.js — 电梯装配调试三维互动实训（电梯装配调试工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《电梯装配调试工国家职业技能标准》（2025 年版·试行）职业编码 6-20-04-00（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「曳引系统（承重梁/曳引机架/曳引轮/盘车装置/曳引钢丝绳）/
     轿厢对重（轿架/对重框/补偿链）/ 导向系统（导轨支架/导轨直线度）/ 门系统（门扇/门套/门刀/光幕/层门锁）/
     安全保护（限速器–安全钳联动/限速器张紧装置/液压缓冲器）/ 安装调试（检修运行控制装置/控制柜调试）」层级，
     不编造条目号；术语与标准用词一致。
   教学核心：井道剖视 + 轿厢升降与层门联锁动画 + 曳引比/载重量→绳受力与平衡系数联动 + 安装调试流程 8 步排序
    （乱序点选拦截）+ 检修/快车模式切换联锁分支（错误拦截 + 正确放行双向冒烟断言）。
   教学参数：额定载重量 1000 kg、轿厢自重 1200 kg（教学值）、平衡系数 K=0.45（0.40~0.50 为工程常规范围）；
    不平衡力 F=(载重量+轿厢自重−对重侧配重)·g/曳引比（教学简化式，页面注明教学口径）。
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

// 安装调试流程排序练习（正确顺序即数组顺序）
const SORT_STEPS = [
  { key: 'beam',  name: '① 机房承重梁安装', reason: '承重梁未安装找正，曳引机没有承载基准，悬挂载荷无法传到建筑结构' },
  { key: 'hoist', name: '② 曳引机就位找正', reason: '承重梁未就位，曳引机无处安装；绳槽中心与轿厢/对重不对应会磨绳' },
  { key: 'rails', name: '③ 导轨安装校正', reason: '导轨未校正直线度，轿厢与对重没有运行导向基准，无法吊装' },
  { key: 'car',   name: '④ 轿厢组装就位', reason: '导轨未就位，轿架没有定位基准，无法组装轿厢' },
  { key: 'cw',    name: '⑤ 对重装置安装', reason: '对重应在轿厢就位后挂入对重导轨，顺序颠倒无法配重穿绳' },
  { key: 'rope',  name: '⑥ 曳引绳挂设', reason: '曳引绳须在轿厢与对重就位后挂设，绳头组合须按张力均分调整' },
  { key: 'doors', name: '⑦ 层门安装', reason: '层门须按平层标高安装并对位门刀，轿厢未定位就无法校门隙' },
  { key: 'test',  name: '⑧ 慢车调试（检修运行）', reason: '机械与联锁未完成就试运行属于严重违章；调试须先检修后快车' },
];

// 用户参数（跨章共享；重置复位）
const P = { load: 400, ratio: 2, kbal: 0.45 };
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
  { key: 'beam', name: '机房承重梁', anchor: [-2, 71.6, 5], desc: '机房承重梁承载曳引机与全部悬挂载荷，安装须找平找正；「曳引机的承重梁、曳引机架」是曳引系统装配的首要工作。' },
  { key: 'hoist', name: '曳引机（驱动主机）', anchor: [-2.2, 74.2, 0], desc: '电动机→减速箱→制动器→曳引轮的动力链；装配含「曳引轮、盘车装置」就位找正，盘车手轮用于断电手动移动轿厢。' },
  { key: 'sheave', name: '曳引轮', anchor: [-2.2, 76.4, 0], desc: '带绳槽的驱动轮，靠绳槽摩擦带动曳引钢丝绳；绳槽磨损会降低曳引能力，装配须对准轿厢/对重中心。' },
  { key: 'rope', name: '曳引钢丝绳', anchor: [-4.4, 56, 0], desc: '连接曳引轮—轿厢—对重的承载绳，装配含「曳引钢丝绳/包覆带」与绳头组合张力均分；补偿链/补偿绳平衡两侧悬挂重量差。' },
  { key: 'car', name: '轿厢（轿架+轿体）', anchor: [3.2, 24, 0], desc: '运载乘客与货物的部件，装配含「轿架、轿厢及附件」：轿架立柱/轿底/轿顶与导靴；顶部反绳轮配合 2:1 曳引比。' },
  { key: 'cw', name: '对重装置', anchor: [-5.4, 30, -0.6], desc: '平衡轿厢侧载荷的配重（对重框+对重块），装于对重导轨；调整对重块数量即调整平衡系数 K。' },
  { key: 'rail', name: '导轨与导轨支架', anchor: [0.9, 34, 0], desc: '轿厢导轨与对重导轨导向运行；「导轨支架现场装配」「导轨接头要求与修整」——直线度用导轨校导尺检查。' },
  { key: 'door', name: '层门（层站门）', anchor: [3.2, 11, 6.3], desc: '各层站出入口封闭门（门扇/门套），由门机联动开闭；层门锁未锁紧电梯不能启动运行——门锁装置是强制联锁。' },
  { key: 'lightcurtain', name: '门刀与光幕', anchor: [4.5, 23.6, 2.2], desc: '门刀拨动层门锁开闭；光幕在门口形成红外保护面，装配含「光幕装配」工艺，遮挡即门反转防夹。' },
  { key: 'governor', name: '限速器', anchor: [-6.5, 74.2, 3.5], desc: '轿厢超速时限速器动作，联动提拉安全钳夹住导轨制停轿厢；底坑侧为限速器张紧装置。' },
  { key: 'buffer', name: '液压缓冲器', anchor: [3.2, -3.4, 0], desc: '行程终端最后一道保护：轿厢/对重越程时耗能缓冲；装配含「限速器、液压缓冲器组件」。' },
  { key: 'cabinet', name: '控制柜', anchor: [6.5, 75, 2.5], desc: '机房电气控制核心；调试含「控制柜检修运行和额定速度运行」状态切换与电气接线检查。' },
  { key: 'inspect', name: '检修操纵装置', anchor: [-8.9, 24, 3], desc: '检修运行控制装置：调试「检修运行控制装置」用；检修状态下轿厢低速点动运行，是安装调试阶段的基本工作模式。' },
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
  sort: { progress: 0, done: false, lastWrong: null, msg: '按安装调试流程依次点选步骤（承重梁 → 曳引机 → 导轨 → 轿厢 → 对重 → 挂绳 → 层门 → 慢车调试）' },
  doorClosed: false,
  doorOpen: 0,
  doorTarget: 0,
  mode: 'slow',
  carY: 22, carTarget: 22, floor: 1,
  sheaveW: 0, sheaveRun: 0, govTripT: 0,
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
  beam: ['part-beam'], hoist: ['part-hoist'], rails: ['part-rail'], car: ['part-car'],
  cw: ['part-cw'], rope: ['part-rope'], doors: ['part-door'], test: [],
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
      s.msg = '✓ 安装调试流程全部完成——机械部分就位，可转入检修慢车调试。';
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
  state.sort.msg = '按安装调试流程依次点选步骤（承重梁 → 曳引机 → 导轨 → 轿厢 → 对重 → 挂绳 → 层门 → 慢车调试）';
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

function govTripDemo() {
  state.govTripT = 3;
  setAlarm('限速器动作演示：轿厢超速 → 限速器提拉安全钳夹住导轨制停轿厢');
}
function curtainTripDemo() {
  state.doorClosed = false;
  state.doorTarget = 1;
  for (const b of curtainBars) b.material = curtainMatBad;
  setAlarm('光幕遮挡告警：关门过程中检测到障碍，门立即反转重开（防夹保护）');
  setTimeout(() => { for (const b of curtainBars) b.material = curtainMatOk; clearAlarm(); }, 1800);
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
  { q: '电梯「曳引驱动」依靠什么把曳引轮的旋转变成轿厢的升降？', opts: ['绳槽与钢丝绳之间的摩擦力', '轮内齿轮直接咬合钢绳', '轿厢自重自动下滑', '液压缸顶升'], correct: 0, why: '曳引式的核心是曳引轮绳槽与曳引钢丝绳之间的摩擦：两侧悬挂轿厢与对重，摩擦力不足会打滑溜车（对应「曳引系统装配」知识）。' },
  { q: '工程上把平衡系数调到 0.40~0.50，主要手段是？', opts: ['更换曳引机', '增减对重装置里的对重块数量', '加粗钢丝绳', '升高井道'], correct: 1, why: '平衡系数 K=对重侧配重减轿厢自重后与额定载重量之比，靠增减对重块调整；K 合适则上/下行的电机负荷接近（对应「对重及附件装配」知识）。' },
  { q: '检修运行切快车（额定速度）前，必须满足的联锁条件是？', opts: ['乘客已下车', '层门全部关闭锁紧且轿厢平层', '曳引轮停止转动', '机房断电'], correct: 1, why: '层门锁未锁紧电梯不能启动；未平层时平层信号同样拦截切换——联锁是电梯调试的第一道安全边界（对应「检修运行控制装置调试」知识）。' },
  { q: '轿厢超速时，限速器动作后会联动哪个部件把轿厢制停？', opts: ['液压缓冲器', '安全钳（夹住导轨）', '曳引轮抱闸', '层门锁'], correct: 1, why: '限速器–安全钳联动：限速器提拉安全钳楔块夹住导轨制停轿厢；缓冲器只负责行程终端兜底（对应「安全钳及提拉装置装配」知识）。' },
  { q: '液压缓冲器安装在电梯的哪个部位？', opts: ['轿厢顶部', '底坑（轿厢/对重行程底部）', '机房地面', '层站门口'], correct: 1, why: '缓冲器装在底坑，轿厢或对重越过下极限位置时耗能缓冲；装配含「限速器、液压缓冲器组件」（对应「缓冲器装配」知识）。' },
  { q: '导轨装配质量的核心检查项目是？', opts: ['导轨颜色', '导轨直线度与接头平整度（导轨校导尺检查）', '导轨长度', '导轨重量'], correct: 1, why: '导轨直线度与接头修整质量决定运行平稳性，标准明确「导轨接头要求与修整」「导轨直线度」检查（对应「导轨支架现场装配」知识）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '曳引、平衡、门联锁、安全钳、缓冲器、调试流程六关都过了。' : '回看第 2/3/4/5/6 章，重点复习曳引系统与安全保护要点。'}</p></div>`;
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
  state.running = false;
  state.runW = 0;
  state.cleaned = false;
  state.press = null;
  sortActive = false;
  lastOverload = false;
  lastKbalBad = false;
  sortReset();
  carGroup.position.y = state.carY;
  cwGroup.position.y = 52 - state.carY;
  applyParams();
  applySortVis();
}
CHAPTERS.push({
  title: '电梯系统组成（井道剖视）',
  lesson: `<p>电梯由<b>机房、井道、层站、底坑</b>四大空间构成，机械侧分六大系统：曳引系统、导向系统、轿厢与对重、门系统、安全保护装置与电气控制。本实训以三层站曳引驱动电梯为剖视模型——正面剖开井道，能同时看到机房曳引机、井道内轿厢与对重、各层层门与底坑缓冲器。</p><p>左侧点选部件可查看名称与功能说明；右上「模型标签」一键标注全部部件。先建立整机概念，再逐章进入各系统。</p>`,
  mount(c) {
    c.appendChild(mkHint('左侧大纲切章 · 点选 3D 部件查看说明 · 拖动旋转视角'));
    const hud = hudCard([
      ['额定载重量', 'qn'], ['层站数', 'fl'], ['曳引比', 'ratio'], ['检修状态', 'mode'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) {
    h.set('qn', `${SPEC.qn} kg`);
    h.set('fl', `${SPEC.floorY.length} 层 ${SPEC.floorY.length} 站`);
    h.set('ratio', P.ratio === 2 ? '2:1（有反绳轮）' : '1:1（直挂）');
    h.set('mode', state.mode === 'slow' ? '检修运行' : '快车');
  },
  cam: { pos: [26, 28, 46], tgt: [0, 26, 0] },
});
CHAPTERS.push({
  title: '曳引系统：曳引机·曳引轮·钢丝绳',
  lesson: `<p>曳引机是驱动主机：电动机→减速箱→制动器→<b>曳引轮</b>。曳引钢丝绳绕在曳引轮绳槽上，一端悬轿厢、一端悬对重，靠<b>绳槽摩擦</b>传递牵引力；断电时用盘车手轮可手动移动轿厢。</p><p><b>曳引比</b>决定绳与轿厢的速度/力关系：1:1 直挂时绳速=轿速、绳力=悬挂力；2:1 穿绕反绳轮时绳速=2×轿速、每段绳受力减半。教学式：<b>F=(载重量+轿厢自重−对重侧配重)·g/曳引比</b>（教学口径）。改载重量与曳引比，观察不平衡力读数变化。</p>`,
  mount(c) {
    const chips = el('div', 'ctl');
    chips.appendChild(el('label', '', '曳引比'));
    const row = el('div', 'chip-row');
    [1, 2].forEach((r) => {
      const b = mkBtn(r === 1 ? '1:1 直挂' : '2:1 反绳轮', () => { P.ratio = r; applyParams(); this._sync(); }, P.ratio === r);
      b.dataset.ratio = r;
      row.appendChild(b);
    });
    chips.appendChild(row);
    c.appendChild(chips);
    c.appendChild(mkSlider({ label: '载重量', min: 0, max: 1600, step: 50, value: P.load, unit: ' kg', fmt: (v) => String(Math.round(v)), onInput: (v) => { P.load = v; applyParams(); this._sync(); } }));
    c.appendChild(mkWideBtn('曳引轮盘车演示', () => { state.sheaveRun = 4; }));
    const hud = hudCard([
      ['对重侧配重', 'cw'], ['不平衡力 F', 'f'], ['绳速 : 轿速', 'vr'], ['载荷比', 'lr'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      applyParams();
      hud.set('cw', `${Math.round(calcCwW())} kg`);
      hud.set('f', `${Math.round(calcF())} N（${calcF() > 0.5 ? '偏轿厢侧' : calcF() < -0.5 ? '偏对重侧' : '平衡'}）`);
      hud.set('vr', `${P.ratio} : 1`);
      hud.set('lr', `${Math.round(P.load / SPEC.qn * 100)}% 额定`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) {},
  cam: { pos: [-11, 83, 25], tgt: [-3, 75, 0] },
});
CHAPTERS.push({
  title: '轿厢与对重：升降·平衡系数',
  lesson: `<p>轿厢由<b>轿架</b>（立柱/轿底/轿顶）与轿体组成，轿顶反绳轮配合 2:1 曳引比；导靴抱住导轨导向。对重装置=对重框+对重块，装在<b>对重导轨</b>上与轿厢反向升降。</p><p><b>平衡系数 K</b> 是对重侧配重平衡额定载重量的比例：<b>K=(对重侧配重−轿厢自重)/额定载重量</b>，工程常规范围 <b>0.40~0.50</b>。K 合适则电梯空载/满载时电机负荷接近、能耗最小。调整下方平衡系数滑块（模拟增减对重块），观察检验结论；点平层按钮驱动轿厢升降，注意对重反向运动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '平衡系数（对重块）', min: 0.30, max: 0.60, step: 0.01, value: P.kbal, unit: '', fmt: (v) => v.toFixed(2), onInput: (v) => { P.kbal = v; applyParams(); this._sync(); } }));
    const row = el('div', 'chip-row');
    SPEC.floorY.forEach((_, i) => row.appendChild(mkBtn(`运行到 ${i + 1} 层`, () => gotoFloor(i), state.floor === i)));
    c.appendChild(row);
    c.appendChild(mkWideBtn('平衡系数检验', () => checkKbal(), true));
    const hud = hudCard([
      ['轿厢高度', 'cy'], ['对重高度', 'wy'], ['对重侧配重', 'cw'], ['平衡系数 K', 'k'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cy', `${(state.carY * 10).toFixed(0)} cm`);
      hud.set('wy', `${(cwY() * 10).toFixed(0)} cm`);
      hud.set('cw', `${Math.round(calcCwW())} kg`);
      hud.set('k', `${P.kbal.toFixed(2)} ${kbalAlarm() ? '⚠' : '✓'}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) {
    this._hud.set('cy', `${(state.carY * 10).toFixed(0)} cm`);
    this._hud.set('wy', `${(cwY() * 10).toFixed(0)} cm`);
  },
  cam: { pos: [21, 34, 27], tgt: [-1, 26, 0] },
});
CHAPTERS.push({
  title: '门系统：层门·门锁·光幕',
  lesson: `<p>门系统含<b>层门（门扇/门套）</b>、轿门与门机联动机构。层门是各层站出入口的封闭门，由轿厢上的<b>门刀</b>到站拨动<b>层门锁</b>才能开启——层门锁未锁紧，电梯控制系统不允许启动运行，这是强制联锁。</p><p><b>光幕</b>在门口形成红外保护面：关门过程中有人或物遮挡，门立即反转重开（防夹保护）。开关门练习中注意观察：只有轿厢所在层的层门联动开闭；遮挡光幕时门的动作。</p>`,
  mount(c) {
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('关门', () => setDoor(true)));
    row.appendChild(mkBtn('开门', () => setDoor(false), true));
    c.appendChild(row);
    c.appendChild(mkWideBtn('光幕遮挡演示（关门中遮挡→反转）', () => curtainTripDemo()));
    const hud = hudCard([
      ['层门状态', 'ds'], ['门开度', 'do'], ['轿厢所在层', 'fl'], ['门锁联锁', 'lk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ds', state.doorTarget > 0 ? '开启中' : state.doorClosed ? '关闭锁紧' : '关闭');
      hud.set('do', `${Math.round(state.doorOpen * 100)}%`);
      hud.set('fl', `${state.floor + 1} 层平层`);
      hud.set('lk', state.doorClosed ? '联锁满足' : '门开（不允许快车）');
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
  title: '安全保护装置：限速器·缓冲器·超载',
  lesson: `<p>电梯安全保护三层兜底：<b>限速器–安全钳</b>对付超速——限速器检测到轿厢超速即动作，提拉安全钳楔块夹住导轨把轿厢制停在导轨上；底坑侧设<b>限速器张紧装置</b>保持绳张力。<b>液压缓冲器</b>装在底坑，是轿厢/对重越过下极限的最后一道耗能缓冲。</p><p><b>超载保护</b>：载重量超过额定 110% 时超载开关动作，轿厢不响应运行指令并告警（控制柜红灯、光幕转红）。演示限速器联动与超载告警，观察部件状态变化。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '载重量（超载模拟）', min: 0, max: 1600, step: 50, value: P.load, unit: ' kg', fmt: (v) => String(Math.round(v)), onInput: (v) => { P.load = v; applyParams(); this._sync(); } }));
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('限速器联动演示', () => govTripDemo()));
    c.appendChild(row);
    c.appendChild(mkWideBtn('安全装置检查', () => checkSafe(), true));
    const hud = hudCard([
      ['超载状态', 'od'], ['限速器', 'gv'], ['缓冲器', 'bf'], ['控制柜红灯', 'rl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const od = overloadAlarm();
      hud.set('od', od ? `${Math.round(P.load)} kg ⚠ 超载` : `${Math.round(P.load)} kg 正常`);
      hud.set('gv', state.govTripT > 0 ? '动作中 ⚠' : '正常');
      hud.set('bf', '液压油位正常');
      hud.set('rl', od ? '点亮 ⚠' : '熄灭');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) {},
  cam: { pos: [24, 46, 46], tgt: [-1, 16, 0] },
});
CHAPTERS.push({
  title: '安装调试流程与模式切换',
  lesson: `<p>整机安装按<b>承重梁→曳引机→导轨→轿厢→对重→挂绳→层门→慢车调试</b>的次序推进：每一步都为下一步提供基准，跳序会导致返工甚至安全事故。下方排序练习按序点选，错序即时拦截并说明原因。</p><p>机械完成后进入电气调试，铁律是<b>先检修后快车</b>：检修运行控制装置使轿厢低速点动，切快车（额定速度）前必须<b>层门关闭锁紧+轿厢平层</b>，联锁不满足即拦截告警——用下方按钮体验错误切换与正确切换。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('关门', () => setDoor(true)));
    row.appendChild(mkBtn('开门', () => setDoor(false)));
    row.appendChild(mkBtn(`运行到 ${state.floor + 1} 层（平层）`, () => gotoFloor(state.floor)));
    c.appendChild(row);
    const row2 = el('div', 'chip-row');
    row2.appendChild(mkBtn('切检修运行', () => modeSwitch('slow')));
    row2.appendChild(mkBtn('切快车（额定速度）', () => modeSwitch('fast'), true));
    c.appendChild(row2);
    c.appendChild(mkWideBtn('切换条件检查', () => checkMode(), true));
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
  lesson: `<p>本页检测覆盖曳引原理、平衡系数、门锁联锁、限速器–安全钳、缓冲器与调试流程六个知识点，全部答对说明你已具备电梯装配调试的基本整机概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('完成 6 题单选，即时亮分并给出讲解'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [30, 34, 50], tgt: [0, 26, 0] },
});
function checkMode() {
  const dy = Math.abs(state.carY - SPEC.floorY[state.floor]);
  showEval('检修 / 快车切换检查', [
    ['当前模式', state.mode === 'slow' ? '检修运行' : '快车（额定速度）', false],
    ['层门状态', state.doorClosed ? '关闭并锁紧' : '开启', !state.doorClosed],
    ['平层偏差', `${(dy * 10).toFixed(0)} cm`, dy > 0.6],
    ['联锁结论', state.mode === 'fast' ? '快车放行' : '保持检修', false],
  ], state.mode === 'fast' ? '快车模式运行中，门锁与平层联锁条件满足。' : '切快车须：层门关闭锁紧 + 轿厢平层。先完成两项再切换。');
}

/* 排序练习 UI（乱序序列由固定种子驱动，保证每次呈现一致可复测） */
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
  wrap.appendChild(el('div', 'sort-head', `安装调试流程排序练习 <b id="gjSortCnt">${state.sort.progress}/${SORT_STEPS.length}</b>`));
  const steps = el('div', 'sort-steps');
  for (const key of shuffledDisplay()) {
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
    const key = 'edulab-gjela-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'hoist-near', 'car-near', 'door-near', 'cw-near', 'pit-near', 'cab-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) {
      const p = doorPanels[0];
      p.open = 0.5;
      p.l.position.x = -p.x0 - p.open * 1.9;
      p.r.position.x = p.x0 + p.open * 1.9;
      state.doorOpen = p.open;
    }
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

window.__gjElevator = {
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
  curtainTrip: () => curtainTripDemo(),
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
      cwW: Math.round(calcCwW()),
      fcar: Math.round(calcF()),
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
  window.__gjElevator.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-elevator-assembly] boot failed:', err);
}
window.addEventListener('resize', onResize);
