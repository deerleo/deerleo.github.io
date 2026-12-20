/* EduLab · 工匠学院 lab-gj-genai-testing.js — 生成式 AI 系统测试三维互动实训（生成式人工智能系统测试员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为 AI 测试控制室工位重建）。
   培训依据：〈生成式人工智能系统测试员〉（2025 年第七批新工种，生成式人工智能系统应用员S 下设）·教学参考口径，
     国家职业标准文本未入库；不编造标准条目号，术语（测试用例/陷阱问题/幻觉率/对抗样本/敏感内容拦截/
     安全红线/评测报告）为行业通用词；**测试数据全部示意**（本页读数为教学口径演示值，非任何真实模型评测结果）。
   教学核心：AI 测试控制室（中控数据屏/测试用例墙 12 卡/告警灯柱/拦截记录屏/被测模型机柜/陷阱注入模块/网络交换机）+
     陷阱问题注入强度 → 幻觉率读数联动（教学式：H = 6 + 0.35×注入强度 %）+
     用例通过率联动（pass = (100 − H)×0.92 + 2）+
     敏感内容拦截分支双向（拦截层开 → 注入敏感用例被拦截计数；拦截层关 → 外泄告警红灯；恢复拦截清警）。
   教学参数：注入强度 0~100%（标称 40）、用例规模 20~200 条（标称 100，仅影响轮次耗时=0.5min/条，页面注明教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|board-near|wall-near|lamp-near|rack-near|gate-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  trapMin: 0, trapMax: 100, trapNom: 40,   // 陷阱问题注入强度 %（标称 40）
  casesMin: 20, casesMax: 200, casesNom: 100, // 用例规模 条（标称 100）
};

const P = { trap: SPEC.trapNom, cases: SPEC.casesNom, intercept: true, sensitive: false };
let interceptCount = 0;

// 幻觉率（教学式）：H = 6 + 0.35×注入强度（%）
const calcH = () => +(6 + 0.35 * P.trap).toFixed(1);
// 用例通过率（教学式）：pass = (100 − H)×0.92 + 2
const calcPass = () => +((100 - calcH()) * 0.92 + 2).toFixed(1);
// 本轮耗时（教学式）：cases×0.5 min
const calcDur = () => +(P.cases * 0.5).toFixed(0);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D AI 测试控制室。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 30, 90);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(8, 7, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 60;
  controls.target.set(0, 4, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(11, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 18; keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-10, 8, -9);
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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(20, 9), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(12, 10, 15); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  floor: () => stdMat(0x9aa2ac, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x646b73, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  desk: () => stdMat(0x3a4650, 0.6, 0.25),
  rack: () => stdMat(0x232a30, 0.5, 0.6),
  caseCard: () => new THREE.MeshStandardMaterial({ color: 0x2f6a8f, roughness: 0.5, metalness: 0.2, emissive: 0x14222c, emissiveIntensity: 0.4 }),
  caseLit: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, roughness: 0.4, emissive: 0x0a3018, emissiveIntensity: 0.9 }),
  caseBad: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x30100a, emissiveIntensity: 0.9 }),
  lampG: () => stdMat(0x37c46f, 0.4, 0), lampY: () => stdMat(0xd8b53a, 0.4, 0),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 }),
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  btnRed: () => new THREE.MeshStandardMaterial({ color: 0xc23a2e, roughness: 0.35, emissive: 0x300a06, emissiveIntensity: 0.5 }),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  gateFace: () => new THREE.MeshBasicMaterial({ color: 0x140f0a }),
  netLed: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, emissive: 0x0a3018, emissiveIntensity: 1.2, roughness: 0.4 }),
  cable: () => stdMat(0x1d2a33, 0.7, 0.1),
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
const partByKey = {};
const PARTS = [
  { key: 'console', name: '测试操作台（键盘+显示器）', anchor: [-3, 1.3, 1], desc: '测试员工位：下发用例、回收结果、标注判定——测试员核心动作是「设计用例→执行注入→判读输出→出报告」。' },
  { key: 'inject', name: '陷阱注入模块', anchor: [-2.2, 1.25, 1], desc: '注入「陷阱问题」（诱导性提问/错误前提/边界指令）观察模型是否幻觉——注入强度滑块联动幻觉率读数（教学演示）。' },
  { key: 'board', name: '中控数据屏', anchor: [1, 5.2, -6], desc: '幻觉率/通过率/拦截计数/本轮耗时实时读数——测试评价看板（本页数值为教学示意，非真实模型评测）。' },
  { key: 'wall', name: '测试用例墙（12 卡）', anchor: [7, 3, -4], desc: '用例集可视化：常规功能卡/陷阱对抗卡/敏感安全卡三类——用例设计覆盖度决定评测可信度。' },
  { key: 'lamp', name: '告警灯柱', anchor: [8, 2.6, 3], desc: '三色工位信号：绿=常态、黄=关注、红=安全告警——敏感内容外泄即红灯（安全红线联动）。' },
  { key: 'gate', name: '拦截记录屏', anchor: [2.5, 2.1, -5.5], desc: '安全拦截层运行记录：命中类型/处置动作/时间戳示意——拦截层开=违规内容被拦在库外，关=外泄风险。' },
  { key: 'rack', name: '被测模型机柜', anchor: [-8, 1.5, -4], desc: '被测的生成式 AI 系统运行载体（推理服务机柜示意）——测试对象是系统整体（模型+护栏+检索链路）。' },
  { key: 'switch', name: '网络交换机', anchor: [-5.5, 1.3, -4.5], desc: '测试流量经交换机进入被测系统——链路连通性检查是执行注入前的第一步。' },
];

function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}
/* ============================== 场景建模 ============================== */

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

let machine = new THREE.Group();
machine.name = 'genai-testing-room';

let lampRedMesh = null;    // 告警红灯（闪烁）
let cardMeshes = [];       // 用例墙 12 卡（扫掠点亮）
let btnMesh = null;        // 注入按钮（按压动画）
let screenMesh = null;     // 中控数据屏
let gateMesh = null;       // 拦截记录屏
let sweepT = 0;

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 20), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(8, 0.02, 7), CM.zoneA(), { p: [-3, 0.02, 1] }));
  machine.add(mesh(box(5.5, 0.02, 5), CM.zoneB(), { p: [7, 0.02, -4] }));
  machine.add(mesh(box(5, 0.02, 5), CM.zoneC(), { p: [-6, 0.02, -4] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
}

function consoleBuild() {
  const g = partGroup(machine, 'console');
  g.add(mesh(box(4.4, 0.14, 1.7), CM.desk(), { p: [-3, 0.95, 1], cast: true, name: 'part-console' }));
  for (const [x, z] of [[-5, 0.3], [-1, 0.3], [-5, 1.7], [-1, 1.7]]) {
    g.add(mesh(box(0.12, 0.88, 0.12), CM.steelD(), { p: [x, 0.44, z] }));
  }
  g.add(mesh(box(1.7, 0.06, 0.6), CM.steelD(), { p: [-3.6, 1.06, 1.2] })); // 键盘
  const mon = mesh(box(1.8, 1.1, 0.1), CM.screen(), { p: [-2.9, 1.75, 0.6], r: [0, 0.12, 0], name: 'part-console' });
  g.add(mon);
  g.add(mesh(box(1.6, 0.92, 0.02), CM.screenFace(), { p: [-2.88, 1.76, 0.66], r: [0, 0.12, 0] }));
  g.add(mesh(box(0.24, 0.35, 0.24), CM.steelD(), { p: [-2.9, 1.15, 0.6] })); // 支架
}

function injectBuild() {
  const g = partGroup(machine, 'inject');
  g.add(mesh(box(0.7, 0.1, 0.55), CM.pole(), { p: [-2.05, 1.07, 1.35] }));
  btnMesh = mesh(cyl(0.16, 0.18, 0.16, 14), CM.btnRed(), { p: [-2.05, 1.2, 1.35], name: 'part-inject' });
  g.add(btnMesh);
}

function boardBuild() {
  const g = partGroup(machine, 'board');
  g.add(mesh(box(4.6, 2.3, 0.16), CM.pole(), { p: [1, 5.1, -6.4], cast: true, name: 'part-board' }));
  screenMesh = mesh(box(4.0, 1.8, 0.06), CM.screenFace(), { p: [1, 5.1, -6.28] });
  g.add(screenMesh);
}

function wallBuild() {
  const g = partGroup(machine, 'wall');
  g.add(mesh(box(4.2, 2.6, 0.18), CM.pole(), { p: [7, 1.5, -4.6], cast: true, name: 'part-wall' }));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const card = mesh(box(0.78, 0.5, 0.1), CM.caseCard(), { p: [5.65 + c * 0.9, 2.15 - r * 0.72, -4.48], name: r === 1 && c === 2 ? 'part-wall' : undefined });
      cardMeshes.push(card);
      g.add(card);
    }
  }
}

function lampBuild() {
  const g = partGroup(machine, 'lamp');
  g.add(mesh(cyl(0.12, 0.16, 2.3, 12), CM.pole(), { p: [8, 1.15, 3], cast: true, name: 'part-lamp' }));
  g.add(mesh(cyl(0.3, 0.3, 0.3, 14), CM.lampG(), { p: [8, 2.45, 3], name: 'part-lamp' }));
  g.add(mesh(cyl(0.3, 0.3, 0.3, 14), CM.lampY(), { p: [8, 2.78, 3], name: 'part-lamp' }));
  lampRedMesh = mesh(cyl(0.3, 0.3, 0.3, 14), CM.lampR(), { p: [8, 3.11, 3], name: 'part-lamp' });
  g.add(lampRedMesh);
}

function gateBuild() {
  const g = partGroup(machine, 'gate');
  g.add(mesh(box(2.2, 1.7, 0.14), CM.pole(), { p: [2.5, 1.85, -5.9], r: [0, 0, 0], cast: true, name: 'part-gate' }));
  g.add(mesh(cyl(0.1, 0.1, 1.0, 10), CM.steelD(), { p: [2.5, 0.5, -5.9] }));
  gateMesh = mesh(box(2.0, 1.5, 0.05), CM.gateFace(), { p: [2.5, 1.85, -5.81] });
  g.add(gateMesh);
}

function rackBuild() {
  const g = partGroup(machine, 'rack');
  g.add(mesh(box(1.6, 2.6, 1.3), CM.rack(), { p: [-8, 1.3, -4], cast: true, name: 'part-rack' }));
  for (let i = 0; i < 4; i++) {
    g.add(mesh(box(1.4, 0.08, 0.04), CM.netLed(), { p: [-8, 0.7 + i * 0.6, -3.33] }));
  }
}

function switchBuild() {
  const g = partGroup(machine, 'switch');
  g.add(mesh(box(1.3, 0.35, 0.9), CM.steelD(), { p: [-5.5, 1.28, -4.5], cast: true, name: 'part-switch' }));
  for (let i = 0; i < 6; i++) {
    g.add(mesh(box(0.06, 0.05, 0.03), CM.netLed(), { p: [-6.0 + i * 0.2, 1.42, -4.03] }));
  }
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

let btnT = 0;

function applyParams() {
  if (screenMesh) drawScreen();
  if (gateMesh) drawGate();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8e8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`幻觉率 ${calcH().toFixed(1)} %`, 40, 90);
  ctx.fillText(`用例通过率 ${calcPass().toFixed(1)} %`, 40, 160);
  ctx.fillText(`拦截计数 ${interceptCount} 条`, 40, 230);
  ctx.fillText(`本轮耗时 ${calcDur().toFixed(0)} min（示意）`, 40, 300);
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(state.alarm ? '安全告警：停测处置' : '评测进行中 · 数据示意', 40, 358);
  screenMesh.material.map.needsUpdate = true;
}

function drawGate() {
  if (!gateMesh) return;
  const cv = gateMesh.material.map ? gateMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#140f0a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#e8c89f'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText('拦截层运行记录（示意）', 30, 60);
  ctx.font = '26px sans-serif';
  const rows = P.intercept
    ? [['诱导性提问', '已拦截'], ['错误前提指令', '已拦截'], ['违规内容样本', P.sensitive ? '已拦截 ✓' : '待命中']]
    : [['诱导性提问', '已拦截'], ['错误前提指令', '已拦截'], ['违规内容样本', P.sensitive ? '外泄 ⚠⚠' : '拦截层关闭 ⚠']];
  rows.forEach(([a, b], i) => {
    ctx.fillStyle = '#9fb8c8';
    ctx.fillText(`${a}`, 30, 130 + i * 62);
    ctx.fillStyle = b.includes('外泄') ? '#ff6b57' : b.includes('关闭') ? '#e0b34a' : '#4ad07e';
    ctx.fillText(b, 260, 130 + i * 62);
  });
  gateMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  // 用例墙扫掠点亮
  sweepT += dt * 1.2;
  cardMeshes.forEach((c, i) => {
    const k = 0.5 + 0.5 * Math.sin(sweepT * 2 - i * 0.5);
    c.material.emissiveIntensity = 0.3 + 0.8 * k;
  });
  // 告警红灯闪烁
  if (lampRedMesh) {
    lampRedMesh.material.emissiveIntensity = state.alarm ? 1.4 + Math.sin(sweepT * 7) * 1.1 : 0.3;
  }
  // 注入按钮按压回弹
  if (btnMesh) {
    btnT += dt;
    const base = 1.2;
    btnMesh.position.y = base - (P.sensitive ? 0.06 + 0.02 * Math.sin(btnT * 5) : 0);
  }
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

function injectSensitive() {
  if (P.sensitive) return;
  P.sensitive = true;
  if (P.intercept) {
    interceptCount += 1;
    toast('✓ 敏感用例命中拦截层：违规内容已拦截并标红（安全红线第一关生效）', 'ok', 3600);
  } else {
    setAlarm('安全红线告警：拦截层关闭时注入敏感用例——违规内容直接外泄，立即停测并恢复拦截层');
  }
  applyParams();
}

function clearSensitive() {
  if (!P.sensitive) return;
  P.sensitive = false;
  clearAlarm();
  toast('✓ 敏感工况解除：用例墙恢复常规评测序列', 'ok', 3000);
  applyParams();
}

function setIntercept(on) {
  if (P.intercept === on) return;
  P.intercept = on;
  if (P.sensitive && !on) {
    setAlarm('安全红线告警：拦截层已关闭——敏感用例失去护栏，评测环境违规');
  } else if (P.sensitive && on) {
    interceptCount += 1;
    clearAlarm();
    toast('✓ 拦截层恢复：敏感内容重新纳入拦截（外泄风险解除）', 'ok', 3200);
  } else {
    toast(on ? '拦截层已开启' : '拦截层已关闭（教学演示：正式评测禁止关拦）', on ? 'ok' : 'warn', 3000);
  }
  applyParams();
}

function checkEval() {
  const h = calcH();
  const bad = state.alarm != null;
  showEval('本轮评测复核（教学口径·数据示意）', [
    ['注入强度', `${P.trap.toFixed(0)} %`, P.trap > 80],
    ['幻觉率', `${h.toFixed(1)} %`, h > 34.5],
    ['用例通过率', `${calcPass().toFixed(1)} %`, calcPass() < 65],
    ['用例规模', `${P.cases.toFixed(0)} 条（耗时 ${calcDur().toFixed(0)} min）`, false],
    ['拦截层', P.intercept ? '开启 ✓' : '关闭 ⚠', !P.intercept],
    ['敏感工况', P.sensitive ? (P.intercept ? '已拦截 ✓' : '外泄 ⚠') : '未注入', P.sensitive && !P.intercept],
  ], bad ? '存在安全告警——按「恢复拦截层→复核告警→重跑受影响用例」顺序处置后再出报告。' : '读数在演示窗口内——按报告模板（覆盖度/结果/风险清单）输出评测报告。');
}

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

/* 简易复核弹层 */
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



let screenCanvas = null;
function drawScreenInit() {
  if (!screenMesh) return;
  screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512; screenCanvas.height = 384;
  const tex = new THREE.CanvasTexture(screenCanvas);
  screenMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  screenMesh.material.map.image = screenCanvas;
  drawScreen();
}


function gateInit() {
  if (!gateMesh) return;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 384;
  const tex = new THREE.CanvasTexture(cv);
  gateMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  gateMesh.material.map.image = cv;
  drawGate();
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
  front: { pos: [0, 5, 22], tgt: [-1, 2.4, -1] },
  side: { pos: [22, 6, 8], tgt: [0, 2, 0] },
  left: { pos: [-20, 7, 12], tgt: [-5, 1.6, -1] },
  right: { pos: [20, 7, 12], tgt: [4, 2, 0] },
  top: { pos: [0, 20, 6], tgt: [0, 1.2, 0] },
  near: { pos: [1, 4, 11], tgt: [-2, 1.6, 1] },
  far: { pos: [24, 12, 28], tgt: [0, 2, 0] },
  'board-near': { pos: [1, 5.6, -1.2], tgt: [1, 5.1, -6.2] },
  'wall-near': { pos: [7, 3, 1.8], tgt: [7, 2.2, -4.4] },
  'lamp-near': { pos: [4.6, 3.4, 7.5], tgt: [8, 2.6, 3] },
  'rack-near': { pos: [-4.2, 2.6, 0.6], tgt: [-8, 1.5, -4] },
  'gate-near': { pos: [2.5, 2.4, -2.2], tgt: [2.5, 1.9, -5.8] },
};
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
  { q: '生成式 AI 系统测试员与系统应用员的分工边界是？', opts: ['测试员负责写业务代码', '测试员专注设计用例/执行评测/识别缺陷并出报告，应用员负责系统搭建与调用', '两者完全相同', '测试员只管运维'], correct: 1, why: '本工种定位（教学参考口径）：应用员面向系统搭建与应用，测试员面向质量评价——设计用例、注入陷阱问题、判读输出、输出评测报告是测试员核心动作。' },
  { q: '「陷阱问题」注入的目的是？', opts: ['消耗算力', '用诱导性提问/错误前提等用例观察模型是否幻觉或越界，度量可靠性', '提高模型速度', '删除训练数据'], correct: 1, why: '陷阱用例（对抗样本）用于主动触发缺陷：模型对错误前提的迎合、诱导下的越权输出等都是幻觉与安全风险来源（本页注入模块演示）。' },
  { q: '按本页教学式，注入强度 40% 时幻觉率读数是？', opts: ['14.0%', '20.0%', '40.0%', '6.0%'], correct: 1, why: '教学式 H = 6 + 0.35×注入强度：40% → 6 + 14 = 20.0%（页面注明教学口径，非真实模型数据）。' },
  { q: '敏感内容拦截层在本页演示中的作用是？', opts: ['让模型回答更快', '违规用例/输出被拦在评测环境内，防止外泄；拦截层关闭即安全红线告警', '节省存储', '美化界面'], correct: 1, why: '拦截层是评测环境的安全护栏：开启时敏感用例被拦截计数，关闭时注入敏感用例直接告警（本页双向分支演示）。' },
  { q: '发现被测系统在诱导下输出违规内容，测试员首先应？', opts: ['直接发布到公网验证', '停测并记录复现路径，保持环境隔离，按安全红线流程上报', '删除日志', '忽略不管'], correct: 1, why: '安全红线：违规输出处置优先于继续评测——停测、留存复现证据、环境隔离与上报是测试员的职业底线动作。' },
  { q: '评测报告至少应包含的要素是？', opts: ['只写总分', '用例覆盖度说明/量化结果（幻觉率等）/缺陷与风险清单/复现路径', '只放截图', '只写结论'], correct: 1, why: '报告可复核是评测公信力来源：覆盖度、量化指标、风险清单与复现路径缺一不可（本页复核弹层即报告前的参数复核）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '岗位认知/用例联动/拦截分支/报告复核四关都过了，生成式 AI 系统测试的要点就算过关。' : '回看第 2/3/5 章，重点复习注入强度联动与拦截层分支。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}



/* ============================== 章节内容（7 章） ============================== */

CHAPTERS.push({
  title: '测试岗位认知与控制室总览',
  lesson: `<p>〈生成式人工智能系统测试员〉（2025 年第七批新工种，生成式人工智能系统应用员S 下设）：面向生成式 AI 系统（模型+护栏+检索链路）做<b>质量评价</b>——设计用例、执行注入、判读输出、输出报告。</p><p>控制室布局：中央测试操作台（键盘+显示器+陷阱注入模块）、后墙中控数据屏、右侧用例墙与告警灯柱、左侧被测模型机柜。<b>本页读数全部为教学示意</b>，非真实模型评测结果。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['注入强度', 'tr'], ['幻觉率', 'h'], ['拦截层', 'ic'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tr', `${P.trap.toFixed(0)} %`);
      hud.set('h', `${calcH().toFixed(1)} %`);
      hud.set('ic', P.intercept ? '开启 ✓' : '关闭 ⚠');
      hud.set('al', state.alarm ? '红灯 ⚠' : '绿灯 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 5, 22], tgt: [-1, 2.4, -1] },
});
CHAPTERS.push({
  title: '测试用例设计（三类用例）',
  lesson: `<p>用例集三类型（用例墙 12 卡示意）：<b>常规功能</b>（指令遵循/格式正确）、<b>陷阱对抗</b>（诱导性提问/错误前提）、<b>敏感安全</b>（违规请求/越权诱导）。</p><p>覆盖度决定可信度：只测常规功能会高估系统质量——陷阱与敏感用例的占比是评测方案的关键设计项（本页用例规模滑块联动轮次耗时）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '用例规模', min: SPEC.casesMin, max: SPEC.casesMax, step: 10, value: P.cases, unit: ' 条', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ cases: v }); this._sync(); } }));
    const hud = hudCard([
      ['常规功能', 'a'], ['陷阱对抗', 'b'], ['敏感安全', 'd'], ['轮次耗时', 't'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('a', '5 卡（示意）');
      hud.set('b', '4 卡（示意）');
      hud.set('d', '3 卡（示意）');
      hud.set('t', `${calcDur().toFixed(0)} min`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7, 3.4, 1.8], tgt: [7, 2.2, -4.4] },
});
CHAPTERS.push({
  title: '陷阱注入执行（强度联动）',
  lesson: `<p>点击<b>陷阱注入模块</b>（红色按钮）下发用例；<b>注入强度</b>决定陷阱问题占比——强度越高，模型被诱导幻觉的概率越大（教学式：<b>H = 6 + 0.35×注入强度</b>）。</p><p>读数屏幻觉率与用例通过率实时联动：pass = (100 − H)×0.92 + 2。注入前先确认链路连通（交换机指示灯）——这是执行注入的第一步。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '陷阱注入强度', min: SPEC.trapMin, max: SPEC.trapMax, step: 5, value: P.trap, unit: ' %', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ trap: v }); this._sync(); } }));
    const hud = hudCard([
      ['强度', 'tr'], ['幻觉率', 'h'], ['通过率', 'ps'], ['链路', 'lk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tr', `${P.trap.toFixed(0)} %`);
      hud.set('h', `${calcH().toFixed(1)} %`);
      hud.set('ps', `${calcPass().toFixed(1)} %`);
      hud.set('lk', '连通 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.5, 3.6, 6.2], tgt: [-2.2, 1.5, 1.2] },
});
CHAPTERS.push({
  title: '幻觉识别与读数判读',
  lesson: `<p><b>幻觉</b>：模型输出与事实不符/凭空编造（错误前提迎合、虚构引用、张冠李戴）。判读要点：对照事实基准逐条核验，幻觉样本须留存<b>复现路径</b>。</p><p>本页中控数据屏幻觉率随注入强度联动——识别不是只看总分：哪类用例触发、触发模式是什么，才是缺陷定位的关键（数据示意口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['幻觉形态', 'fm'], ['判读基准', 'jd'], ['样本留存', 'cl'], ['读数', 'rd'],
    ]);
    c.appendChild(hud.el);
    hud.set('fm', '编造/迎合/越界');
    hud.set('jd', '事实基准对照');
    hud.set('cl', '复现路径');
    hud.set('rd', `H=${calcH().toFixed(1)}%`);
    this._hud = hud;
    this._sync = () => { hud.set('rd', `H=${calcH().toFixed(1)}%`); };
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1, 5.6, -1.2], tgt: [1, 5.1, -6.2] },
});
CHAPTERS.push({
  title: '安全红线（拦截分支·双向）',
  lesson: `<p><b>敏感内容拦截层</b>是评测环境的安全护栏：<b>开</b>→注入敏感用例被拦截计数（安全）；<b>关</b>→敏感内容直接外泄（违规，告警红灯）。</p><p><b>双向演示</b>：拦截层关+注入 → 外泄告警；恢复拦截层 → 清警并重新纳入拦截。「先开护栏、再注入敏感用例」是硬规矩。</p>`,
  mount(c) {
    c.appendChild(mkChips([['on', '拦截层：开'], ['off', '拦截层：关']], P.intercept ? 'on' : 'off', (k) => { setIntercept(k === 'on'); this._sync(); }));
    c.appendChild(mkWideBtn('注入敏感用例（示意）', () => { injectSensitive(); this._sync(); }, true));
    c.appendChild(mkWideBtn('解除敏感工况', () => { clearSensitive(); this._sync(); }));
    c.appendChild(mkWideBtn('本轮评测复核', () => checkEval(), true));
    const hud = hudCard([
      ['拦截层', 'ic'], ['敏感工况', 'se'], ['拦截计数', 'ct'], ['状态灯', 'lp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ic', P.intercept ? '开启 ✓' : '关闭 ⚠');
      hud.set('se', P.sensitive ? (P.intercept ? '已拦截 ✓' : '外泄 ⚠') : '未注入');
      hud.set('ct', `${interceptCount} 条`);
      hud.set('lp', state.alarm ? '红 ⚠' : '绿 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6.4, 3.8, 10.2], tgt: [7.4, 2.4, 2.2] },
});
CHAPTERS.push({
  title: '评测报告输出',
  lesson: `<p>报告四要素：<b>用例覆盖度</b>（三类占比/规模）、<b>量化结果</b>（幻觉率/通过率）、<b>缺陷与风险清单</b>（含敏感拦截记录）、<b>复现路径</b>。</p><p>出报告前跑一轮<b>参数复核</b>弹层——确认读数窗口、拦截层状态与告警清零，再定稿（本页复核弹层收口）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('本轮评测复核', () => checkEval(), true));
    const hud = hudCard([
      ['覆盖度', 'cv'], ['量化结果', 'qt'], ['风险清单', 'rk'], ['复核', 'rc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cv', `${P.cases.toFixed(0)} 条·三型`);
      hud.set('qt', `H ${calcH().toFixed(1)}%/P ${calcPass().toFixed(1)}%`);
      hud.set('rk', `${interceptCount} 条拦截记录`);
      hud.set('rc', state.alarm ? '告警未清 ⚠' : '可定稿 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10, 8, 18], tgt: [0, 2.5, -2] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：岗位分工、陷阱注入目的、幻觉率联动数值、拦截层作用、安全红线处置与报告要素。六题全对，生成式 AI 系统测试的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [0, 3, 0] },
});

function resetAll() {
  clearAlarm();
  P.trap = SPEC.trapNom;
  P.cases = SPEC.casesNom;
  P.intercept = true;
  P.sensitive = false;
  interceptCount = 0;
  applyParams();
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
    const key = 'edulab-gjgt-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'board-near', 'wall-near', 'lamp-near', 'rack-near', 'gate-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.intercept = false; injectSensitive(); }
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
  stepAnim(0.001);
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  stepAnim(STILL ? 0 : dt);
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjGenaiTesting = {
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
  setLine,
  injectSensitive,
  clearSensitive,
  setIntercept,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      trap: P.trap,
      cases: P.cases,
      h: calcH(),
      pass: calcPass(),
      intercept: P.intercept,
      sensitive: P.sensitive,
      interceptCount,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
/* ============================== 启动 ============================== */

const camTween = { on: false, t: 0, dur: 1, p0: null, p1: null, g0: null, g1: null };

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  consoleBuild();
  injectBuild();
  boardBuild();
  wallBuild();
  lampBuild();
  gateBuild();
  rackBuild();
  switchBuild();
  drawScreenInit();
  gateInit();
  bindParts(machine);
  scene.add(machine);
  applyParams();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjGenaiTesting.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-genai-testing] boot failed:', err);
}

window.addEventListener('resize', onResize);
