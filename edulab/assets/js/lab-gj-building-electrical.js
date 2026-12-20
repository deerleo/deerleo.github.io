/* EduLab · 工匠学院 lab-gj-building-electrical.js — 建筑电气敷设三维互动实训（建筑安装方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为住宅配电系统重建）。
   培训依据：〈建筑电气工程施工〉教学参考口径（GB 50303 教学简化），国家职业标准文本未入库（建筑电气相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为建筑电气施工通用词）；
     载流量 ampacity = S × 10（A，S=导线截面积 mm²，教学口径）；负载电流 I > ampacity → 过载告警（双向）；
     相线零线反接分支双向：注入反接 → 灯具外壳带电告警（触电风险）/ 恢复正接 → 清警；
     隐蔽工程验收排序双向：隐检申请→核线管敷设→绝缘电阻测试→签字验收→封闭覆盖（错序 → 顺序告警）；
     页面读数为教学口径演示值（非真实工程参数表）。
   教学核心：住宅配电（电表箱/配电箱/线管敷设/桥架/灯具）+ 导线选型联动 + 相零反接演示。
   教学参数：导线截面积 S 1.5~10 mm²（标称 2.5）；负载电流 I 5~60 A（标称 20）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|box-near|conduit-near|cable-near|meter-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  sMin: 1.5, sMax: 10, sNom: 2.5,   // 导线截面积 mm²（标称 2.5）
  iMin: 5, iMax: 60, iNom: 20,       // 负载电流 A（标称 20）
};

const P = { s: SPEC.sNom, i: SPEC.iNom, wire: 'ok', hidden: [], hiddenDone: false };
const state = { alarm: null };

// 载流量（教学口径）：ampacity = S × 10（A）
const calcAmp = () => +(P.s * 10).toFixed(1);
// 过载判定
const overI = () => P.i > P.s * 10;
// 电压降（教学式）：U = I×0.38/S（V，20m 回路教学口径）
const calcU = () => +(P.i * 0.38 / P.s).toFixed(1);
// 隐蔽验收正确顺序
const HID_SEQ = ['apply', 'check', 'megger', 'sign', 'cover'];
const HID_LABEL = { apply: '隐检申请（报验）', check: '核线管敷设', megger: '绝缘电阻测试', sign: '签字验收', cover: '封闭覆盖（抹灰/封槽）' };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 住宅配电系统。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  controls.minDistance = 1.6;
  controls.maxDistance = 60;
  controls.target.set(0, 1, 0);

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
  floor: () => stdMat(0x8f959b, 0.85, 0.05),
  wall: () => stdMat(0x6d747c, 0.9, 0.05),
  bedIron: () => stdMat(0x5d6a5e, 0.6, 0.35),
  concrete: () => stdMat(0xa8adb3, 0.9, 0.05),
  boxBody: () => stdMat(0xdfe3e8, 0.5, 0.25),
  boxDoor: () => stdMat(0x9fb0ba, 0.4, 0.5),
  mcb: () => stdMat(0x2b3238, 0.5, 0.4),
  mcbOn: () => stdMat(0x37c46f, 0.4, 0.1),
  wireL: () => stdMat(0xd8453a, 0.5, 0.1),
  wireN: () => stdMat(0x3a6a9f, 0.5, 0.1),
  wireE: () => stdMat(0xd8b53a, 0.5, 0.1),
  conduit: () => stdMat(0xe8e4d8, 0.6, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  tray: () => stdMat(0x9aa2ab, 0.5, 0.5),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0xfff6dd, roughness: 0.2, emissive: 0xfff2cc, emissiveIntensity: 0.9 }),
  lampBody: () => stdMat(0xdfe3e8, 0.5, 0.2),
  lampHot: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x8a1a08, emissiveIntensity: 1.1 });
    m.userData.keepEmissive = true;
    return m;
  },
  meter: () => stdMat(0xf4f6f8, 0.35, 0.1),
  meterFace: () => stdMat(0x18232e, 0.3, 0.2),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  panel: () => stdMat(0xe8e4d8, 0.6, 0.1),
  handle: () => stdMat(0x37c46f, 0.4, 0.1),
  dial: () => stdMat(0x2b3238, 0.5, 0.5),
  line: () => stdMat(0xe8e4d8, 0.8, 0.0),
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

/* 部件注册表（点选识别 + 标签，≥8） */
const partByKey = {};
const PARTS = [
  { key: 'meterbox', name: '电表箱', anchor: [-2.8, 1.5, -0.7], desc: '电表箱：供电部门计量表箱——电表后出线接户配电箱；表箱铅封不得私自拆动（教学口径）。' },
  { key: 'meter', name: '电能表', anchor: [-2.8, 1.5, -0.5], desc: '电能表：计量家庭用电——本页表盘显示累计用电；换表/移表由供电部门操作（教学演示）。' },
  { key: 'distbox', name: '配电箱（户箱）', anchor: [0.2, 1.5, -0.75], desc: '户配电箱：总开关+分路断路器（照明/插座/空调分路）——箱内接线相零地分明、留有余量（教学口径）。' },
  { key: 'conduit', name: '线管敷设（PVC）', anchor: [-1.2, 2.2, -0.55], desc: 'PVC 线管：暗敷在墙内保护导线——管内导线总截面≤管截面 40%，死弯会伤线（隐蔽工程对象，教学口径）。' },
  { key: 'cable', name: '导线（相/零/地）', anchor: [-0.3, 2.2, -0.45], desc: '导线三色：相线红/零线蓝/地线黄绿——相零反接会让灯具外壳带电（本页分支演示）；截面积决定载流量。' },
  { key: 'lamp', name: '照明灯具', anchor: [1.2, 2.35, 0.2], desc: '照明灯具：开关必须断在相线上——反接后关灯灯口仍带电，换灯泡触电风险（本页分支对象）。' },
  { key: 'tray', name: '桥架', anchor: [3.0, 2.3, -0.2], desc: '桥架：明敷线缆的托盘——盖板齐全、跨接接地；强弱电桥架分开敷设（教学口径）。' },
  { key: 'screen', name: '电气质量屏', anchor: [4.2, 1.6, 0.5], desc: '电气质量屏：导线截面积 S / 载流量 / 负载电流 / 电压降——I>载流量 触发过载告警（本页联动，教学口径）。' },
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

let station = new THREE.Group();
station.name = 'building-electrical';

let lampBulb = null;     // 灯具灯泡（反接红热）
let switchLever = null;  // 开关手柄
let screenMesh = null;   // 电气质量屏

let envMats = null;
function applySceneTheme() {
  if (!envMats) return;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  envMats.floor.color.set(dark ? 0x3a4048 : 0x8f959b);
  envMats.wall.color.set(dark ? 0x242a31 : 0x6d747c);
}
function floorBuild() {
  const mFloor = CM.floor(), mWall = CM.wall();
  envMats = { floor: mFloor, wall: mWall };
  station.add(mesh(box(10, 0.24, 8), mFloor, { p: [0, -0.12, 0], recv: true }));
  station.add(mesh(box(10, 5, 0.4), mWall, { p: [0, 2.5, -4.2], recv: true }));
  applySceneTheme();
}

function meterboxBuild() {
  const g = partGroup(station, 'meterbox');
  g.add(mesh(box(0.7, 0.9, 0.3), CM.boxBody(), { p: [-2.8, 1.5, -0.72], cast: true, name: 'part-meterbox' }));
  const gM = partGroup(station, 'meter');
  gM.add(mesh(box(0.4, 0.5, 0.06), CM.meter(), { r: [0, 0, 0], p: [-2.8, 1.5, -0.56], cast: true, name: 'part-meter' }));
  gM.add(mesh(box(0.3, 0.14, 0.02), CM.meterFace(), { p: [-2.8, 1.58, -0.52], name: 'part-meter' }));
  gM.add(mesh(box(0.28, 0.1, 0.02), CM.meterFace(), { p: [-2.8, 1.4, -0.52], name: 'part-meter' }));
}

function distboxBuild() {
  const g = partGroup(station, 'distbox');
  g.add(mesh(box(1.1, 0.8, 0.28), CM.boxBody(), { p: [0.2, 1.5, -0.72], cast: true, name: 'part-distbox' }));
  g.add(mesh(box(1.14, 0.84, 0.05), CM.boxDoor(), { r: [0, 0.9, 0], p: [0.75, 1.5, -0.5], cast: true, name: 'part-distbox' }));
  // 断路器排 ×4
  for (let i = 0; i < 4; i++) {
    g.add(mesh(box(0.12, 0.22, 0.12), CM.mcb(), { p: [-0.15 + i * 0.24, 1.6, -0.56], cast: true, name: 'part-distbox' }));
    g.add(mesh(box(0.04, 0.1, 0.05), CM.mcbOn(), { p: [-0.15 + i * 0.24, 1.62, -0.48], name: 'part-distbox' }));
  }
  // 零地排
  g.add(mesh(box(0.8, 0.04, 0.04), CM.wireN(), { p: [0.2, 1.28, -0.56], name: 'part-distbox' }));
  g.add(mesh(box(0.8, 0.04, 0.04), CM.wireE(), { p: [0.2, 1.2, -0.56], name: 'part-distbox' }));
}

function conduitBuild() {
  const g = partGroup(station, 'conduit');
  // 墙面暗敷线管（表箱→配电箱→灯具）
  g.add(mesh(cyl(0.045, 0.045, 3.2, 12), CM.conduit(), { r: [0, 0, Math.PI / 2], p: [-1.3, 1.5, -0.58], cast: true, name: 'part-conduit' }));
  g.add(mesh(cyl(0.045, 0.045, 0.85, 12), CM.conduit(), { p: [-1.3, 1.98, -0.58], cast: true, name: 'part-conduit' }));
  // 导线三色（管内引出段）
  const gC = partGroup(station, 'cable');
  gC.add(mesh(cyl(0.022, 0.022, 3.1, 10), CM.wireL(), { r: [0, 0, Math.PI / 2], p: [-1.3, 1.44, -0.5], name: 'part-cable' }));
  gC.add(mesh(cyl(0.022, 0.022, 3.1, 10), CM.wireN(), { r: [0, 0, Math.PI / 2], p: [-1.3, 1.5, -0.5], name: 'part-cable' }));
  gC.add(mesh(cyl(0.022, 0.022, 3.1, 10), CM.wireE(), { r: [0, 0, Math.PI / 2], p: [-1.3, 1.56, -0.5], name: 'part-cable' }));
  // 到灯具的支管
  gC.add(mesh(cyl(0.04, 0.04, 1.2, 12), CM.conduit(), { r: [Math.PI / 2, 0, 0.9], p: [0.75, 2.28, -0.35], cast: true, name: 'part-conduit' }));
}

function lampBuild() {
  const g = partGroup(station, 'lamp');
  g.add(mesh(box(0.5, 0.08, 0.2), CM.lampBody(), { p: [1.2, 2.4, 0.2], cast: true, name: 'part-lamp' }));
  lampBulb = mesh(cyl(0.05, 0.07, 0.12, 12), CM.lampG(), { p: [1.2, 2.3, 0.2], cast: true, name: 'part-lamp' });
  g.add(lampBulb);
  // 墙壁开关
  g.add(mesh(box(0.12, 0.16, 0.05), CM.panel(), { r: [0, 0.6, 0], p: [0.6, 1.4, 0.3], cast: true, name: 'part-lamp' }));
  switchLever = mesh(box(0.06, 0.07, 0.03), CM.mcbOn(), { r: [0, 0.6, 0], p: [0.62, 1.42, 0.33], name: 'part-lamp' });
  g.add(switchLever);
}

function trayBuild() {
  const g = partGroup(station, 'tray');
  g.add(mesh(box(1.6, 0.06, 0.3), CM.tray(), { p: [3.2, 2.3, -0.2], cast: true, name: 'part-tray' }));
  for (const dx of [-0.7, 0, 0.7]) {
    g.add(mesh(box(0.05, 0.24, 0.05), CM.steel(), { p: [3.2 + dx, 2.42, -0.2], cast: true, name: 'part-tray' }));
  }
  g.add(mesh(cyl(0.02, 0.02, 1.5, 8), CM.wireL(), { r: [0, 0, Math.PI / 2], p: [3.2, 2.24, -0.2], name: 'part-tray' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.54, 0.44, 0.04), CM.screenFace(), { r: [0, -0.6, 0], p: [4.16, 1.6, 0.48], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.62, 0.52, 0.06), CM.panel(), { r: [0, -0.6, 0], p: [4.2, 1.58, 0.44], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.1, 1.1, 0.1), CM.steelD(), { p: [4.24, 0.9, 0.4], cast: true, name: 'part-screen' }));
}
/* ============================== 状态与工艺动态 ============================== */

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`导线截面 S = ${P.s.toFixed(1)} mm² · 载流量 = ${calcAmp().toFixed(0)} A`, 24, 58);
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`负载电流 I = ${P.i.toFixed(0)} A`, 24, 116);
  ctx.fillStyle = overI() ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(overI() ? '过载 ⚠ I > 载流量' : '载流余量 正常 ✓', 24, 172);
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`电压降 U = ${calcU().toFixed(1)} V（≥5% 报警口径）`, 24, 226);
  ctx.fillStyle = P.wire === 'reversed' ? '#ff6b57' : '#4ad07e';
  ctx.fillText(P.wire === 'reversed' ? '相零反接 ⚠ 外壳带电' : '相零正接 正常 ✓', 24, 280);
  const names = { idle: '未开始', apply: '隐检申请（报验）', check: '核线管敷设', megger: '绝缘电阻测试', sign: '签字验收', cover: '封闭覆盖' };
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText(`隐蔽验收：${names[HID_SEQ[P.hidden.length]] || '全对完成 ✓'}（${P.hidden.length}/5）`, 24, 330);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText(state.alarm.includes('反接') ? '反接告警' : '过载告警', 330, 280);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  if (lampBulb) lampBulb.material = P.wire === 'reversed' ? CM.lampHot() : CM.lampG();
}

function stepAnim(dt) {
  // 静态场景
}

function setLine(o) {
  Object.assign(P, o);
  if (overI() && !(state.alarm && state.alarm.includes('过载'))) {
    setAlarm('过载告警：负载电流 ' + P.i.toFixed(0) + 'A 超过导线载流量 ' + calcAmp().toFixed(0) + 'A——加大截面 S 或降负载（教学口径）');
  } else if (!overI() && state.alarm && state.alarm.includes('过载')) {
    clearAlarm();
    toast('✓ 载流回窗：I ≤ 载流量——导线运行安全', 'ok', 3000);
  }
  applyParams();
}

/* 相零反接分支（双向） */
function setWire(v) {
  if (P.wire === v) return;
  P.wire = v;
  if (v === 'reversed') {
    setAlarm('相零反接告警：开关断在零线上——关灯后灯具外壳仍带电，换灯泡触电风险！调换相线进开关（教学口径）');
  } else {
    clearAlarm();
    toast('✓ 相零正接：开关断相线——灯具断电安全', 'ok', 3200);
  }
  applyParams();
}

/* 隐蔽验收排序（双向） */
function setHiddenStep(key) {
  if (P.hiddenDone) { toast('隐蔽验收已完成——重置后可再练', '', 2800); return; }
  const idx = P.hidden.length;
  const want = HID_SEQ[idx];
  if (key !== want) {
    setAlarm('隐蔽验收顺序告警：第 ' + (idx + 1) + ' 步应为「' + HID_LABEL[want] + '」——验收签字前严禁封闭覆盖，返工代价极高（教学口径）');
    return;
  }
  P.hidden.push(key);
  clearAlarm();
  applyParams();
  if (P.hidden.length === HID_SEQ.length) {
    P.hiddenDone = true;
    toast('✓ 隐蔽验收五步全对：资料+实体双合格才可封闭（教学口径）', 'ok', 4000);
  } else {
    toast('✓ 第 ' + P.hidden.length + ' 步：' + HID_LABEL[key] + '——下一步 ' + HID_LABEL[HID_SEQ[P.hidden.length]], 'ok', 3200);
  }
}
function resetHidden() {
  P.hidden = []; P.hiddenDone = false;
  clearAlarm();
  applyParams();
}

function checkEval() {
  const bad = overI() || P.wire === 'reversed';
  showEval('电气工况复核（教学口径）', [
    ['导线截面 S', `${P.s.toFixed(1)} mm²`, false],
    ['载流量', `${calcAmp().toFixed(0)} A`, false],
    ['负载电流 I', `${P.i.toFixed(0)} A`, overI()],
    ['电压降 U', `${calcU().toFixed(1)} V`, calcU() > 11],
    ['相零接线', P.wire === 'reversed' ? '反接 ⚠' : '正接 ✓', P.wire === 'reversed'],
    ['隐蔽验收', `${P.hidden.length}/5${P.hiddenDone ? ' 全对 ✓' : ''}`, P.hidden.length > 0 && !P.hiddenDone],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在过载/反接告警——加大截面或降负载、调换相线进开关（教学口径）。' : '电气窗口正常——载流与接线均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.s = SPEC.sNom; P.i = SPEC.iNom; P.wire = 'ok';
  P.hidden = []; P.hiddenDone = false;
  applyParams();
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


const camTween = { on: false, t: 0, dur: 1, p0: null, p1: null, g0: null, g1: null };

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
  front: { pos: [0.6, 1.9, 7.4], tgt: [0.4, 1.4, 0] },
  side: { pos: [8.2, 2.2, 1.8], tgt: [0.6, 1.4, 0] },
  left: { pos: [-6.4, 2.2, 2.6], tgt: [-1.4, 1.5, 0] },
  right: { pos: [6.6, 2.4, -2.2], tgt: [2.4, 1.5, 0] },
  top: { pos: [0.6, 7.4, 0.8], tgt: [0.4, 0.5, 0] },
  near: { pos: [1.5, 1.7, 2.8], tgt: [0.5, 1.5, -0.2] },
  far: { pos: [-7.6, 4.4, 8.0], tgt: [0.4, 1.2, 0] },
  'box-near': { pos: [1.4, 1.9, 1.4], tgt: [0.2, 1.5, -0.7] },
  'conduit-near': { pos: [-0.2, 2.3, 0.9], tgt: [-1.3, 2.0, -0.55] },
  'cable-near': { pos: [0.7, 1.9, 1.2], tgt: [-0.3, 1.5, -0.5] },
  'meter-near': { pos: [-1.7, 1.8, 0.9], tgt: [-2.8, 1.5, -0.55] },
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
    const hits = raycaster.intersectObjects(station.children, true);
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
  { q: '本页教学口径载流量 = S×10，2.5mm² 导线的载流量是？', opts: ['2.5A', '25A', '40A', '10A'], correct: 1, why: '载流量 = S×10：2.5mm²→25A——负载电流超过它就过载（本页联动演示）。' },
  { q: '相零反接的最大危害是？', opts: ['灯不够亮', '开关断在零线——关灯后灯具外壳仍带电，换灯泡触电', '电表倒转', '电压升高'], correct: 1, why: '开关必须断相线——反接后「关了灯」灯口仍然带电（本页反接分支+红热灯泡演示）。' },
  { q: '隐蔽工程验收的正确顺序是？', opts: ['封闭→签字→测试', '隐检申请→核线管敷设→绝缘电阻测试→签字验收→封闭覆盖', '测试→封闭→申请', '签字→隐检→封闭'], correct: 1, why: '签字验收前严禁封闭覆盖——一旦抹灰封槽再返工代价极高（本页排序分支双向演示）。' },
  { q: '绝缘电阻测试用的是什么仪表？', opts: ['普通万用表', '兆欧表（摇表）', '钳形电流表', '验电笔'], correct: 1, why: '兆欧表测绝缘电阻（MΩ 级）——万用表电压档测不出绝缘缺陷（教学口径）。' },
  { q: '导线三色的正确对应是？', opts: ['相红/零蓝/地黄绿', '相蓝/零红/地红', '相黄绿/零红/地蓝', '颜色随意'], correct: 0, why: '相线红（或黄/绿）、零线蓝、地线黄绿双色——颜色混用是接线事故源头（本页导线三色演示）。' },
  { q: '管内穿线的截面要求是？', opts: ['越满越好', '导线总截面≤管内截面 40%——留散热与换线余量', '不限', '只要能穿进去'], correct: 1, why: '40% 上限保证散热与后期可换线——穿满管会过热且死线（教学口径）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '间隙/毛刺/卡模/卸料/导柱/料厚六关都过了，冲压模具岗位的要点就算过关。' : '回看第 4/5 章，重点复查间隙-毛刺联动与卡模保护这条安全主线。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}


CHAPTERS.push({
  title: '岗位与建筑电气认知',
  lesson: `<p>电气安装岗位（建筑电气·教学参考口径）的核心：会<b>选导线、会算载流、会守「开关断相线」、会走隐蔽验收流程</b>——「过载与反接」是本页两条安全主线。</p><p>系统布局：电表箱 → 户配电箱（分路断路器）→ 线管暗敷导线 → 灯具/插座；桥架走明敷线缆。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['截面 S', 's'], ['载流量', 'amp'], ['负载 I', 'i'], ['接线', 'w'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('s', `${P.s.toFixed(1)} mm²`);
      hud.set('amp', `${calcAmp().toFixed(0)} A`);
      hud.set('i', `${P.i.toFixed(0)} A`);
      hud.set('w', P.wire === 'reversed' ? '反接 ⚠' : '正接 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.6, 2.0, 7.6], tgt: [0.4, 1.4, 0] },
});
CHAPTERS.push({
  title: '配电系统与部件',
  lesson: `<p>配电链路：<b>电表箱</b>（计量铅封）→ <b>户配电箱</b>（总开关+照明/插座/空调分路）→ <b>线管暗敷</b>（PVC 管，导线三色）→ <b>灯具与插座</b>；明敷线缆走<b>桥架</b>。</p><p>箱内接线规矩：相零地三排分明、留余量、回路标识——「打开箱门一眼看明白」是合格标准（教学口径）。点选各部件看说明。</p>`,
  mount(c) {
    const hud = hudCard([
      ['电表箱', 'mb'], ['配电箱', 'db'], ['线管', 'cd'], ['桥架', 'tr'],
    ]);
    c.appendChild(hud.el);
    hud.set('mb', '计量+铅封');
    hud.set('db', '分路断路器×4');
    hud.set('cd', '暗敷 PVC');
    hud.set('tr', '明敷+跨接接地');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '电气八件套'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-4.6, 2.3, 4.4], tgt: [0.0, 1.4, 0] },
});
CHAPTERS.push({
  title: '隐蔽工程验收排序（双向）',
  lesson: `<p>隐蔽验收五步：<b>①隐检申请</b>（报验）→ <b>②核线管敷设</b> → <b>③绝缘电阻测试</b>（兆欧表）→ <b>④签字验收</b> → <b>⑤封闭覆盖</b>（抹灰封槽）。</p><p><b>双向演示</b>：先点「封闭覆盖」→ 顺序告警（签字前严禁封闭！）；重置后按 ①→⑤ 依次点击 → 五步全对。隐蔽工程一旦封死，返工就是砸墙（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkChips(HID_SEQ.map((k) => [k, HID_LABEL[k]]), '', (k) => { setHiddenStep(k); this._sync(); }));
    c.appendChild(mkWideBtn('重置流程', () => { resetHidden(); this._sync(); }, false));
    const hud = hudCard([
      ['进度', 'pg'], ['当前步骤', 'cs'], ['绝缘测试', 'mg'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pg', `${P.hidden.length}/5`);
      hud.set('cs', P.hiddenDone ? '全对完成 ✓' : (P.hidden.length ? HID_LABEL[HID_SEQ[P.hidden.length - 1]] + ' ✓' : '待开始'));
      hud.set('mg', P.hidden.length >= 3 ? '已测 ✓' : '未测');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.6, 2.0, 3.4], tgt: [0.4, 1.6, -0.3] },
});
CHAPTERS.push({
  title: '导线选型-载流量联动',
  lesson: `<p>教学式：<b>载流量 = S×10（A）</b>；<b>电压降 U = I×0.38/S（V，20m 回路）</b>。</p><p>拖滑块看联动：S2.5/I20 → 25A 载流余量正常；S2.5/I30 → 过载告警；S4/I30 → 40A 恢复正常——「负载涨了先换线」，同时盯电压降（教学式演示，node 复算一致）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '导线截面积 S', min: SPEC.sMin, max: SPEC.sMax, step: 0.5, value: P.s, unit: ' mm²', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ s: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '负载电流 I', min: SPEC.iMin, max: SPEC.iMax, step: 5, value: P.i, unit: ' A', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ i: v }); this._sync(); } }));
    const hud = hudCard([
      ['S / I', 'si'], ['载流量', 'amp'], ['电压降 U', 'u'], ['判定', 'jd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('si', `${P.s.toFixed(1)} mm² / ${P.i.toFixed(0)} A`);
      hud.set('amp', `${calcAmp().toFixed(0)} A`);
      hud.set('u', `${calcU().toFixed(1)} V`);
      hud.set('jd', overI() ? '过载 ⚠' : '余量 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.2, 1.9, 2.2], tgt: [4.05, 1.55, 0.45] },
});
CHAPTERS.push({
  title: '相零反接分支（双向）',
  lesson: `<p>「开关断相线」是照明接线铁律：反接后关灯灯口仍带电。本页演示：<b>注入反接 → 灯泡红热告警（外壳带电）</b>。</p><p><b>双向演示</b>：点「注入反接」→ 灯泡变红热+告警；点「恢复正接」→ 清警。用试电笔验灯口是换灯前的保命动作（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '相零正接（常态）'], ['reversed', '注入反接']], P.wire === 'reversed' ? 'reversed' : 'ok', (k) => { setWire(k); this._sync(); }));
    c.appendChild(mkWideBtn('电气工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['接线', 'w'], ['灯泡', 'lb'], ['开关断', 'sw'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('w', P.wire === 'reversed' ? '反接 ⚠' : '正接 ✓');
      hud.set('lb', P.wire === 'reversed' ? '红热带电 ⚠' : '熄灭安全');
      hud.set('sw', P.wire === 'reversed' ? '断在零线 ⚠' : '断在相线 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.0, 2.4, 1.6], tgt: [1.2, 2.3, 0.2] },
});
CHAPTERS.push({
  title: '验收与安全要点',
  lesson: `<p>电气验收清单（教学口径）：绝缘电阻（兆欧表 0.5MΩ 线路）、导线截面与颜色、管内 40% 上限、相零地接线正确、漏保动作试验、等电位联结。安全红线：停电挂牌验电、带电作业禁止。</p><p>「隐蔽验收签了字才能封」——本页排序五步就是程序正义（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('电气工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['载流量', 'amp'], ['负载 I', 'i'], ['接线', 'w'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('amp', `${calcAmp().toFixed(0)} A`);
      hud.set('i', `${P.i.toFixed(0)} A`);
      hud.set('w', P.wire === 'reversed' ? '反接 ⚠' : '正接 ✓');
      hud.set('st', overI() || P.wire === 'reversed' ? '带告警 ⚠' : '正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.2, 2.6, 4.4], tgt: [1.8, 1.4, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：载流量计算、反接危害、隐蔽验收顺序、兆欧表、导线三色、管内 40%。六题全对，建筑电气岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('电气工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || P.wire === 'reversed' ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-7.8, 4.6, 8.2], tgt: [0.4, 1.2, 0] },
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
    const key = 'edulab-gjbe-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'box-near', 'conduit-near', 'cable-near', 'meter-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ s: 2.5, i: 30 });
    if (i === 4) setWire('reversed');
    if (i === 5) { P.hidden = ['apply', 'check', 'megger']; applyParams(); }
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
  drawScreen();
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
  stepLabels();
  renderer.render(scene, camera);
}
/* ============================== 启动 ============================== */

window.__gjBuildingElectrical = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  setWire,
  setHiddenStep,
  resetHidden,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      s: P.s, i: P.i,
      amp: calcAmp(), u: calcU(),
      over: overI(),
      wire: P.wire,
      hiddenLen: P.hidden.length,
      hiddenDone: P.hiddenDone,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  meterboxBuild();
  distboxBuild();
  conduitBuild();
  lampBuild();
  trayBuild();
  screenBuild();
  drawScreenInit();
  bindParts(station);
  scene.add(station);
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
  new MutationObserver(applySceneTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.__gjBuildingElectrical.ready = true;
}

try {
  boot();
} catch (err) {
  console.error('[gj-building-electrical] boot failed:', err);
}

window.addEventListener('resize', onResize);
