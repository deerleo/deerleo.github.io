/* EduLab · 工匠学院 lab-gj-injection-molding.js — 注塑成型三维互动实训（塑料成型方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为注塑机重建）。
   培训依据：〈塑料制品成型加工〉教学参考口径，国家职业标准文本未入库（注塑成型相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为注塑成型通用词）；
     缩水率 S = 1.4 − 0.012×Ph + 0.008×Tm（%，教学式：保压越足缩水越小、模温越高收缩越大）；
     飞边当量 F = Ph − 0.4×Tm（MPa 教学口径），F > 62 → 飞边风险告警（双向）；
     循环时间 t = 6 + 0.05×Ph + max(2, 22 − 0.2×Tm)（s，教学式）；
     页面读数为教学口径演示值（非真实设备参数表）。
   教学核心：注塑机剖视（料斗/半透明料筒/螺杆/喷嘴/定模+动模/拉杆/合模缸/顶出托盘/控制屏）+
     注射-保压-冷却-开模-顶出-合模循环动画 + 螺杆推进 + 动模开合 + 制品顶出下落。
   教学参数：保压压力 Ph 40~90 MPa（标称 60）；模具温度 Tm 20~80 ℃（标称 40）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|mold-near|screw-near|hopper-near|screen-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  phMin: 40, phMax: 90, phNom: 60,    // 保压压力 MPa（标称 60）
  tmMin: 20, tmMax: 80, tmNom: 40,    // 模具温度 ℃（标称 40）
  fLimit: 62,                          // 飞边教学阈值（MPa 当量）
};

const P = { ph: SPEC.phNom, tm: SPEC.tmNom, cycle: 'idle', flash: false, product: false };
const state = { alarm: null };

// 缩水率（教学式）：S = 1.4 − 0.012×Ph + 0.008×Tm（%）
const calcS = () => +(1.4 - 0.012 * P.ph + 0.008 * P.tm).toFixed(2);
// 飞边当量（教学式）：F = Ph − 0.4×Tm（MPa）
const calcF = () => +(P.ph - 0.4 * P.tm).toFixed(1);
// 循环时间（教学式）：t = 6 + 0.05×Ph + max(2, 22 − 0.2×Tm)（s）
const calcT = () => +(6 + 0.05 * P.ph + Math.max(2, 22 - 0.2 * P.tm)).toFixed(1);
// 飞边风险判定
const overF = () => calcF() > SPEC.fLimit;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 注塑机。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  shell: () => stdMat(0xdfe3e8, 0.5, 0.25),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  moldSteel: () => stdMat(0x8d949c, 0.4, 0.6),
  cavity: () => stdMat(0x1a2026, 0.85, 0.1),
  barrel: () => new THREE.MeshStandardMaterial({ color: 0x9fb0ba, roughness: 0.35, metalness: 0.5, transparent: true, opacity: 0.42 }),
  screwM: () => stdMat(0xc9a24a, 0.35, 0.7),
  hopper: () => stdMat(0x6d747c, 0.5, 0.4),
  product: () => stdMat(0x3a6a9f, 0.45, 0.2),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  panel: () => stdMat(0xe8e4d8, 0.6, 0.1),
  dial: () => stdMat(0x2b3238, 0.5, 0.5),
  handle: () => stdMat(0x37c46f, 0.4, 0.1),
  heater: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.5, emissive: 0x8a1a08, emissiveIntensity: 0.9 });
    m.userData.keepEmissive = true;
    return m;
  },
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
  { key: 'hopper', name: '料斗', anchor: [-1.4, 1.66, 0], desc: '料斗：粒料原料入口（PP/ABS 等教学口径）——原料受潮会在制品上留下银纹，开机前须确认干燥工艺。' },
  { key: 'barrel', name: '料筒（剖视）', anchor: [-1.0, 1.15, 0], desc: '料筒：外部加热圈加热、内部螺杆塑化输送——本页剖视直接看得到螺杆；加热圈温度不足会塑化不良（冷料痕）。' },
  { key: 'screw', name: '螺杆', anchor: [-1.0, 1.15, 0.12], desc: '螺杆：旋转时输送并熔融粒料（塑化），注射时像柱塞一样前推——螺杆前进距离决定注射量（教学演示）。' },
  { key: 'nozzle', name: '喷嘴', anchor: [-0.4, 1.15, 0], desc: '喷嘴：料筒与模具主流道的接口——嘴口磨损会漏料挂料，温度过低会冷料堵塞。' },
  { key: 'cavity', name: '模具型腔（定模）', anchor: [0.06, 1.15, 0], desc: '型腔：制品成形的「阴模」——型腔表面划伤会复制到制品表面；排气槽堵塞会困气烧焦（教学口径）。' },
  { key: 'movhalf', name: '动模（合模机构侧）', anchor: [0.5, 1.15, 0], desc: '动模：随合模板开合的「阳模」——动定模分型面是飞边高发位置；顶出机构装在动模侧。' },
  { key: 'tiebar', name: '拉杆', anchor: [0.5, 1.48, 0.38], desc: '拉杆（四根）：承受锁模力并导向动模板——锁模力不足时分型面被顶开，熔料溢出即飞边。' },
  { key: 'clamp', name: '合模缸', anchor: [1.5, 1.05, 0], desc: '合模缸（液压/肘杆教学简化）：推动动模板锁模——锁模力须大于型腔内熔体涨开力，这是飞边校核的根。' },
  { key: 'tray', name: '顶出托盘', anchor: [0.55, 0.62, 0], desc: '顶出托盘：制品脱模后落下收纳——本页演示制品从型腔顶出落到托盘。' },
  { key: 'screen', name: '控制屏', anchor: [-1.62, 1.35, 0.3], desc: '控制屏：设定保压压力 Ph 与模具温度 Tm——两参数决定缩水与飞边（本页联动教学），循环时间实时显示。' },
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
station.name = 'injection-molding';

let screwGroup = null;   // 螺杆（注射推进）
let movGroup = null;     // 动模（开合）
let productMesh = null;  // 制品
let screenMesh = null;   // 控制屏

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

function bedBuild() {
  station.add(mesh(box(3.4, 0.5, 1.7), CM.bedIron(), { p: [0.1, 0.25, 0], cast: true, recv: true, name: 'part-clamp' }));
  station.add(mesh(box(3.1, 0.08, 1.5), CM.steelD(), { p: [0.1, 0.54, 0], name: 'part-clamp' }));
  // 注射座（导轨滑座）
  station.add(mesh(box(0.95, 0.32, 0.72), CM.shell(), { p: [-1.3, 0.7, 0], cast: true, name: 'part-screw' }));
}

function hopperBuild() {
  const g = partGroup(station, 'hopper');
  g.add(mesh(cyl(0.07, 0.18, 0.36, 20), CM.hopper(), { p: [-1.4, 1.6, 0], cast: true, name: 'part-hopper' }));
  g.add(mesh(cyl(0.19, 0.19, 0.04, 20), CM.steelD(), { p: [-1.4, 1.8, 0], name: 'part-hopper' }));
  g.add(mesh(box(0.1, 0.14, 0.08), CM.steelD(), { p: [-1.4, 1.35, 0], name: 'part-hopper' }));
}

function barrelBuild() {
  const g = partGroup(station, 'barrel');
  const b = mesh(cyl(0.1, 0.1, 1.1, 20), CM.barrel(), { r: [0, 0, Math.PI / 2], p: [-1.0, 1.15, 0], name: 'part-barrel' });
  g.add(b);
  // 加热圈 ×3（红热带）
  for (const x of [-1.32, -1.05, -0.78]) {
    g.add(mesh(cyl(0.115, 0.115, 0.1, 20), CM.heater(), { r: [0, 0, Math.PI / 2], p: [x, 1.15, 0], name: 'part-barrel' }));
  }
  // 喷嘴
  g.add(mesh(cyl(0.05, 0.018, 0.16, 14), CM.steel(), { r: [0, 0, -Math.PI / 2], p: [-0.4, 1.15, 0], name: 'part-nozzle' }));
}

function screwBuild() {
  const g = partGroup(station, 'screw');
  screwGroup = new THREE.Group();
  screwGroup.position.set(0, 1.15, 0);
  const core = mesh(cyl(0.042, 0.042, 1.0, 14), CM.screwM(), { r: [0, 0, Math.PI / 2], p: [-1.0, 0, 0], name: 'part-screw' });
  screwGroup.add(core);
  for (let i = 0; i < 7; i++) {
    screwGroup.add(mesh(new THREE.TorusGeometry(0.062, 0.02, 8, 18), CM.screwM(), { r: [0, Math.PI / 2, 0], p: [-1.42 + i * 0.13, 0, 0], name: 'part-screw' }));
  }
  g.add(screwGroup);
}

function moldBuild() {
  // 定模板（固定）
  const gF = partGroup(station, 'cavity');
  gF.add(mesh(box(0.14, 1.0, 0.9), CM.steel(), { p: [-0.16, 1.05, 0], cast: true, name: 'part-cavity' }));
  gF.add(mesh(box(0.24, 0.5, 0.45), CM.moldSteel(), { p: [0.0, 1.15, 0], cast: true, name: 'part-cavity' }));
  gF.add(mesh(box(0.14, 0.26, 0.32), CM.cavity(), { p: [0.1, 1.15, 0], name: 'part-cavity' }));
  // 动模（可开合组）
  const gM = partGroup(station, 'movhalf');
  movGroup = new THREE.Group();
  movGroup.position.set(0.44, 0, 0);
  movGroup.add(mesh(box(0.14, 1.0, 0.9), CM.steel(), { name: 'part-movhalf' }));
  movGroup.add(mesh(box(0.24, 0.5, 0.45), CM.moldSteel(), { p: [-0.18, 1.15, 0], cast: true, name: 'part-movhalf' }));
  movGroup.add(mesh(box(0.1, 0.2, 0.24), CM.moldSteel(), { p: [-0.32, 1.15, 0], cast: true, name: 'part-movhalf' }));
  gM.add(movGroup);
  // 制品
  const gP = partGroup(station, 'tray');
  productMesh = mesh(box(0.2, 0.14, 0.12), CM.product(), { p: [0.25, 1.15, 0], cast: true, name: 'part-tray' });
  productMesh.visible = false;
  gP.add(productMesh);
  // 顶出托盘
  gP.add(mesh(box(0.56, 0.05, 0.44), CM.steelD(), { p: [0.55, 0.6, 0], recv: true, name: 'part-tray' }));
  // 拉杆 ×4
  const gT = partGroup(station, 'tiebar');
  for (const [y, z] of [[0.64, 0.38], [0.64, -0.38], [1.46, 0.38], [1.46, -0.38]]) {
    gT.add(mesh(cyl(0.02, 0.02, 1.5, 12), CM.steel(), { r: [0, 0, Math.PI / 2], p: [0.52, y, z], cast: true, name: 'part-tiebar' }));
  }
  // 尾板 + 合模缸
  const gC = partGroup(station, 'clamp');
  gC.add(mesh(box(0.16, 1.0, 0.9), CM.steel(), { p: [1.3, 1.05, 0], cast: true, name: 'part-clamp' }));
  gC.add(mesh(cyl(0.17, 0.17, 0.6, 20), CM.steelD(), { r: [0, 0, Math.PI / 2], p: [1.02, 1.05, 0], cast: true, name: 'part-clamp' }));
  gC.add(mesh(cyl(0.05, 0.05, 0.6, 12), CM.steel(), { r: [0, 0, Math.PI / 2], p: [0.7, 1.05, 0], name: 'part-clamp' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.5, 0.4, 0.04), CM.screenFace(), { r: [0, -0.7, 0], p: [-1.58, 1.38, 0.32], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.58, 0.48, 0.06), CM.panel(), { r: [0, -0.7, 0], p: [-1.53, 1.36, 0.28], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.08, 0.3, 0.08), CM.steelD(), { p: [-1.45, 1.0, 0.22], name: 'part-screen' }));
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
  ctx.fillText(`Ph = ${P.ph.toFixed(0)} MPa · Tm = ${P.tm.toFixed(0)} ℃`, 26, 58);
  ctx.fillText(`缩水率 S = ${calcS().toFixed(2)} %`, 26, 108);
  ctx.fillText(`循环 t = ${calcT().toFixed(1)} s`, 26, 152);
  const names = { idle: '待机', inject: '注射', hold: '保压', cool: '冷却', open: '开模', eject: '顶出', close: '合模' };
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`阶段：${names[P.cycle] || P.cycle}`, 26, 210);
  ctx.fillStyle = P.flash ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(P.flash ? '飞边风险 ⚠ 停机' : '锁模窗口 正常 ✓', 26, 268);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText(`飞边当量 F = ${calcF().toFixed(1)} MPa（阈值 62）`, 26, 320);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText('飞边风险告警', 320, 268);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
}

/* 成型循环状态机：inject→hold→cool→open→eject→close→idle */
const mold = { on: false, phase: 'idle', t: 0 };
const MOV_CLOSED = 0.44, MOV_OPEN = 0.95;

function startMold() {
  if (mold.on) return;
  if (P.flash || state.alarm) { toast('⚠ 存在飞边告警——先调参数清警再启动', 'warn', 3200); return; }
  mold.on = true; mold.phase = 'inject'; mold.t = 0;
  P.cycle = 'inject';
  toast('成型循环开始：注射 → 保压 → 冷却 → 开模 → 顶出（教学演示）', '', 3800);
  applyParams();
}
function stepMold(dt) {
  if (!mold.on) return;
  mold.t += dt;
  if (mold.phase === 'inject') {
    screwGroup.position.x = Math.min(0.3, screwGroup.position.x + dt * 0.19);
    if (mold.t > 1.8) { mold.phase = 'hold'; mold.t = 0; P.cycle = 'hold'; toast(`保压：Ph = ${P.ph.toFixed(0)} MPa 补缩（防缩水关键段）`, '', 2800); applyParams(); }
  } else if (mold.phase === 'hold') {
    if (mold.t > 1.6) { mold.phase = 'cool'; mold.t = 0; P.cycle = 'cool'; toast('冷却：模温 Tm 决定冷却速率与周期长短', '', 2800); applyParams(); }
  } else if (mold.phase === 'cool') {
    if (mold.t > 2.2) { mold.phase = 'open'; mold.t = 0; P.cycle = 'open'; applyParams(); }
  } else if (mold.phase === 'open') {
    const k = Math.min(1, mold.t / 1.6);
    movGroup.position.x = MOV_CLOSED + (MOV_OPEN - MOV_CLOSED) * k;
    if (k >= 1) { mold.phase = 'eject'; mold.t = 0; P.cycle = 'eject'; toast('开模完成：顶出制品', '', 2400); applyParams(); }
  } else if (mold.phase === 'eject') {
    if (mold.t > 0.4) productMesh.visible = true;
    if (mold.t > 0.4 && mold.t <= 1.2) {
      const k = Math.min(1, (mold.t - 0.4) / 0.8);
      productMesh.position.set(0.25 + 0.3 * k, 1.15 - 0.53 * k * k, 0);
    }
    if (mold.t > 1.4) { mold.phase = 'close'; mold.t = 0; P.cycle = 'close'; P.product = true; applyParams(); }
  } else if (mold.phase === 'close') {
    const k = Math.min(1, mold.t / 1.6);
    movGroup.position.x = MOV_OPEN - (MOV_OPEN - MOV_CLOSED) * k;
    if (k >= 1) {
      mold.on = false; mold.phase = 'idle'; P.cycle = 'idle';
      toast('✓ 循环完成：制品落盘——锁模窗口内可连续生产（教学演示）', 'ok', 3400);
      applyParams();
    }
  }
}

function setLine(o) {
  Object.assign(P, o);
  P.flash = overF();
  // 飞边保护分支（双向）：F 超阈值 → 告警+中止循环；回窗 → 清警
  if (overF() && !(state.alarm && state.alarm.includes('飞边'))) {
    if (mold.on) { mold.on = false; P.cycle = 'idle'; }
    setAlarm('飞边风险告警：飞边当量 F = ' + calcF().toFixed(1) + ' MPa 超过飞边教学阈值 ' + SPEC.fLimit + '——分型面被涨开溢料，降 Ph 或校核锁模力');
  } else if (!overF() && state.alarm && state.alarm.includes('飞边')) {
    clearAlarm();
    toast('✓ 锁模窗口恢复：飞边当量回到安全区——可重新启动循环', 'ok', 3200);
  }
  applyParams();
}

function checkEval() {
  const bad = !!state.alarm || P.flash;
  showEval('注塑工况复核（教学口径）', [
    ['保压压力 Ph', `${P.ph.toFixed(0)} MPa`, false],
    ['模具温度 Tm', `${P.tm.toFixed(0)} ℃`, false],
    ['缩水率 S', `${calcS().toFixed(2)} %`, calcS() > 1.2],
    ['飞边当量 F', `${calcF().toFixed(1)} MPa`, P.flash],
    ['循环时间 t', `${calcT().toFixed(1)} s`, false],
    ['循环阶段', P.cycle === 'idle' ? (P.product ? '已完成 ✓' : '待机') : P.cycle, false],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在飞边告警——降保压压力 Ph 或校核锁模力后再启动；缩水偏大时优先升 Ph（教学式 S = 1.4 − 0.012Ph + 0.008Tm）。' : '锁模窗口正常——参数与循环均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.ph = SPEC.phNom; P.tm = SPEC.tmNom;
  P.cycle = 'idle'; P.flash = false; P.product = false;
  mold.on = false; mold.phase = 'idle';
  screwGroup.position.x = 0;
  movGroup.position.x = MOV_CLOSED;
  productMesh.visible = false;
  productMesh.position.set(0.25, 1.15, 0);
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
  front: { pos: [1.6, 1.8, 3.6], tgt: [0.1, 1.0, 0] },
  side: { pos: [3.6, 1.9, -1.9], tgt: [0.1, 1.05, 0] },
  left: { pos: [-3.2, 2.3, 2.0], tgt: [-1.0, 1.2, 0] },
  right: { pos: [3.3, 2.0, 1.8], tgt: [0.3, 1.05, 0] },
  top: { pos: [0.3, 4.6, 0.9], tgt: [0.1, 0.6, 0] },
  near: { pos: [1.3, 1.5, 1.9], tgt: [0.1, 1.05, 0] },
  far: { pos: [6.2, 3.4, 6.2], tgt: [0.1, 1.0, 0] },
  'mold-near': { pos: [1.35, 1.5, 1.45], tgt: [0.15, 1.15, 0] },
  'screw-near': { pos: [-0.6, 1.6, 1.2], tgt: [-1.05, 1.15, 0] },
  'hopper-near': { pos: [-0.5, 2.2, 1.1], tgt: [-1.4, 1.7, 0] },
  'screen-near': { pos: [-2.7, 1.85, 1.5], tgt: [-1.6, 1.38, 0.3] },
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
  { q: '注塑成型一个循环的正确顺序是？', opts: ['冷却→注射→保压→开模', '注射→保压→冷却→开模顶出', '保压→注射→冷却→合模', '开模→注射→冷却→顶出'], correct: 1, why: '顺序：螺杆注射充模 → 保压补缩（防缩水）→ 冷却固化 → 开模顶出——本页成型循环动画按此推进（教学演示）。' },
  { q: '本页教学式 S = 1.4 − 0.012×Ph + 0.008×Tm，保压压力 Ph 从 60 降到 40 MPa 时缩水率将？', opts: ['从 1.00% 升到 1.24%——保压不足缩水加重', '变小', '不变', '先小后大'], correct: 0, why: '保压补缩不足，冷却收缩得不到熔体补充，缩水坑加重（1.00%→1.24%）——「缩水先查保压」是现场口诀（教学式演示）。' },
  { q: '本页飞边当量 F = Ph − 0.4×Tm，出现飞边（F>62）的直接原因是？', opts: ['模温太低', '型腔熔体涨开力超过锁模余量，分型面溢料', '螺杆转速太快', '料斗原料太多'], correct: 1, why: '保压压力过高（扣除模温补偿后）把分型面顶开，熔料挤入缝隙即飞边——降 Ph 或校核锁模力（本页双向演示）。' },
  { q: '模具温度 Tm 对制品的主要影响是？', opts: ['只影响机器功耗', '模温低冷却快但易困气/熔接痕明显，模温高表面好但周期长', '模温越高缩水越小', '与缩水飞边都无关'], correct: 1, why: 'Tm 升高：表面复制性好、缩水率微升、冷却时间变长（本页 t = 6+0.05Ph+max(2,22−0.2Tm)）；Tm 太低会困气与冷料痕（教学口径）。' },
  { q: '螺杆在注塑机中的双重作用是？', opts: ['只负责注射', '旋转塑化输送熔料 + 前进注射（像柱塞）', '只负责合模', '负责顶出制品'], correct: 1, why: '螺杆旋转时塑化并输送熔料（料筒内前进后退「计量」），注射时整体前推把熔料注入型腔——本页剖视可看螺杆推进（教学演示）。' },
  { q: '制品出现缩水坑，优先调整的参数是？', opts: ['加大保压压力 Ph 或延长保压', '降低锁模力', '打开料斗盖散热', '提高螺杆转速'], correct: 0, why: '缩水主因是补缩不足——优先升 Ph/延长保压时间；本页教学式 S 随 Ph 升高而减小，与现场经验一致（教学口径）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '循环顺序/缩水/飞边/模温/螺杆五关都过了，注塑岗位的要点就算过关。' : '回看第 3/4/5 章，重点复查成型循环与缩水、飞边两条质量主线。'}</p></div>`;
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
  title: '岗位与注塑成型认知',
  lesson: `<p>注塑岗位（塑料制品成型·教学参考口径）的核心：会<b>设工艺参数、会判制品缺陷、会调缩水与飞边、会执行循环</b>——缩水与飞边是两条质量主线。</p><p>工位布局：卧式注塑机（料斗/料筒螺杆剖视/定模+动模/拉杆/合模缸/顶出托盘/控制屏）。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['保压压力', 'ph'], ['模具温度', 'tm'], ['缩水率', 's'], ['循环阶段', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ph', `${P.ph.toFixed(0)} MPa`);
      hud.set('tm', `${P.tm.toFixed(0)} ℃`);
      hud.set('s', `${calcS().toFixed(2)} %`);
      hud.set('st', P.cycle === 'idle' ? '待机' : P.cycle);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.7, 1.9, 3.7], tgt: [0.1, 1.0, 0] },
});
CHAPTERS.push({
  title: '注塑机结构与剖视',
  lesson: `<p>注塑机两大机构：<b>注射装置</b>（料斗→料筒加热圈→螺杆→喷嘴，本页料筒半透明剖视直接看螺杆）与<b>合模装置</b>（定模/动模/四根拉杆/合模缸）。</p><p>熔料路径：粒料从料斗进入 → 螺杆旋转塑化熔融 → 注射经喷嘴 → 模具主流道 → <b>型腔</b>成形制品。锁模力由四根拉杆承受——飞边校核的根就在这里（教学口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['料筒', 'bl'], ['螺杆', 'sw'], ['拉杆', 'tb'], ['合模缸', 'cl'],
    ]);
    c.appendChild(hud.el);
    hud.set('bl', '加热圈×3 塑化');
    hud.set('sw', '旋转塑化+前进注射');
    hud.set('tb', '四根·承受锁模力');
    hud.set('cl', '推动动模板锁模');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '注射+合模两大机构'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-2.4, 2.1, 2.8], tgt: [-0.6, 1.15, 0] },
});
CHAPTERS.push({
  title: '注射-保压-冷却-开模循环',
  lesson: `<p>一个循环六阶段：<b>注射</b>（螺杆前推充模）→ <b>保压</b>（补缩防缩水）→ <b>冷却</b>（固化）→ <b>开模</b>（动模后退）→ <b>顶出</b>（制品落盘）→ <b>合模</b>（进入下一模）。</p><p>点「成型循环」看全过程：螺杆推进 → 动模开合 → 制品从型腔落到托盘——循环时间 t 由 Ph 与 Tm 共同决定（教学式 t = 6 + 0.05Ph + max(2, 22−0.2Tm)）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('成型循环（注射→顶出全程）', () => startMold(), true));
    const hud = hudCard([
      ['阶段', 'ph'], ['螺杆', 'sw'], ['动模', 'mv'], ['制品', 'pr'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ph', P.cycle === 'idle' ? '待机' : P.cycle);
      hud.set('sw', P.cycle === 'inject' ? '推进中' : P.cycle === 'hold' ? '保压位' : '复位');
      hud.set('mv', movGroup.position.x > 0.6 ? '开启' : '闭合');
      hud.set('pr', P.product ? '已落盘 ✓' : productMesh.visible ? '顶出中' : '模内成形');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.5, 1.55, 2.0], tgt: [0.15, 1.1, 0] },
});
CHAPTERS.push({
  title: '保压/模温与缩水飞边联动',
  lesson: `<p>教学式：<b>缩水率 S = 1.4 − 0.012×Ph + 0.008×Tm（%）</b>；<b>循环 t = 6 + 0.05×Ph + max(2, 22−0.2×Tm)（s）</b>。</p><p>拖滑块看联动：<b>Ph 升 → S 降</b>（保压足缩水小）；<b>Tm 升 → S 微升且 t 缩短</b>（模温高冷却快？注意口径：Tm 高时冷却段基数变小但表面更好）——按图纸公差在缩水与周期之间取舍（教学式演示）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '保压压力 Ph', min: SPEC.phMin, max: SPEC.phMax, step: 5, value: P.ph, unit: ' MPa', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ ph: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '模具温度 Tm', min: SPEC.tmMin, max: SPEC.tmMax, step: 5, value: P.tm, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ tm: v }); this._sync(); } }));
    const hud = hudCard([
      ['Ph / Tm', 'pt'], ['缩水率 S', 's'], ['飞边当量 F', 'f'], ['循环 t', 't'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pt', `${P.ph.toFixed(0)} MPa / ${P.tm.toFixed(0)} ℃`);
      hud.set('s', `${calcS().toFixed(2)} %`);
      hud.set('f', `${calcF().toFixed(1)} MPa`);
      hud.set('t', `${calcT().toFixed(1)} s`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2.6, 1.9, 1.55], tgt: [-1.58, 1.38, 0.3] },
});
CHAPTERS.push({
  title: '飞边保护分支（双向）',
  lesson: `<p>飞边 = 熔料从分型面缝隙挤出（教学口径主因：<b>保压压力过高</b>、锁模力不足、分型面磨损）。本页演示<b>飞边当量超限</b>这一条：<b>F = Ph − 0.4×Tm &gt; 62 → 飞边风险告警 + 循环中止</b>。</p><p><b>双向演示</b>：把 Ph 拖到 90（F≈74）→ 屏显「飞边风险⚠停机」、循环禁止启动；拖回 60（F≈44）→ 清警恢复。真实生产飞边要修模/调锁模力——防飞边比事后修边省工时。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '保压压力 Ph（飞边阈值 62）', min: SPEC.phMin, max: SPEC.phMax, step: 5, value: P.ph, unit: ' MPa', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ ph: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('启动成型循环', () => { startMold(); this._sync(); }, true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['飞边当量', 'f'], ['判定', 'jd'], ['循环', 'cy'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('f', `${calcF().toFixed(1)} MPa`);
      hud.set('jd', P.flash ? '超限飞边 ⚠' : '锁模窗口 ✓');
      hud.set('cy', P.cycle === 'idle' ? '待机' : P.cycle);
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.9, 1.6, 2.0], tgt: [0.2, 1.15, 0] },
});
CHAPTERS.push({
  title: '工艺循环与运维要点',
  lesson: `<p>工艺优化思路（教学）：缩水大 → <b>升 Ph/延长保压</b>；飞边 → <b>降 Ph/校核锁模力</b>；周期长 → <b>升 Tm 或优化冷却</b>。点「成型循环」跑一遍看制品落盘。</p><p>运维要点（教学口径）：喷嘴漏料巡检、加热圈温度校验、拉杆与肘杆润滑、分型面清洁、顶针复位确认——银纹（水汽）/冷料痕（温度低）/烧焦（困气）是三大常见缺陷主线。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('成型循环', () => { startMold(); this._sync(); }, true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['缩水率', 's'], ['飞边当量', 'f'], ['循环 t', 't'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('s', `${calcS().toFixed(2)} %`);
      hud.set('f', `${calcF().toFixed(1)} MPa`);
      hud.set('t', `${calcT().toFixed(1)} s`);
      hud.set('st', P.product ? '已落盘 ✓' : P.cycle === 'idle' ? '待机' : P.cycle);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.65, 1.5, 2.3], tgt: [0.2, 1.05, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：循环顺序、缩水与保压关系、飞边成因、模温影响、螺杆双重作用、缩水调整优先级。六题全对，注塑岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || P.flash ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [5.2, 3.3, 5.2], tgt: [0.1, 1.0, 0] },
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
    const key = 'edulab-gjim-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'mold-near', 'screw-near', 'hopper-near', 'screen-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { P.cycle = 'cool'; }
    if (i === 3) setLine({ ph: 40, tm: 80 });
    if (i === 4) setLine({ ph: 90, tm: 40 });
    if (i === 5) { P.product = true; productMesh.visible = true; productMesh.position.set(0.55, 0.7, 0); movGroup.position.x = 0.7; }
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
function stepAnim(dt) {
  stepMold(dt);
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

window.__gjInjectionMolding = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  startMold,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      ph: P.ph, tm: P.tm,
      s: calcS(), f: calcF(), t: calcT(),
      cycle: P.cycle,
      flash: P.flash,
      product: P.product,
      openK: movGroup ? movGroup.position.x : 0,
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
  bedBuild();
  hopperBuild();
  barrelBuild();
  screwBuild();
  moldBuild();
  screenBuild();
  drawScreenInit();
  bindParts(station);
  scene.add(station);
  P.flash = overF();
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
  window.__gjInjectionMolding.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-injection-molding] boot failed:', err);
}

window.addEventListener('resize', onResize);
