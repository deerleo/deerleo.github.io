/* EduLab · 工匠学院 lab-gj-plumbing.js — 建筑给排水安装三维互动实训（建筑安装方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为住宅给排水管路重建）。
   培训依据：〈建筑给排水及采暖工程〉教学参考口径（GB 50242 教学简化），国家职业标准文本未入库（管工相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为建筑给排水通用词）；
     排水流速 v = 0.65 × √(slope/25)（m/s，教学式：slope=横管坡度‰，标准坡度 25‰）；坡度 <8‰ → 排水过缓易堵告警（双向）；
     闭水试验排序双向：封堵→灌水→观察液面→静置 24h→查渗漏→拆除封堵（错序 → 顺序告警）；
     页面读数为教学口径演示值（非真实工程参数表）。
   教学核心：住宅给排水管路（给水立管/排水横管/存水弯/通气管）+ 水流演示 + 坡度联动 + 闭水试验。
   教学参数：排水坡度 slope 5~40‰（标称 25）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|riser-near|trap-near|vent-near|horizontal-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  sMin: 5, sMax: 40, sNom: 25,   // 排水坡度 ‰（标称 25 = 标准坡度）
  sLimit: 8,                      // 堵塞风险阈值 ‰
};

const P = { slope: SPEC.sNom, test: [], testDone: false };
const state = { alarm: null };

// 排水流速（教学式）：v = 0.65 × √(slope/25)（m/s）
const calcV = () => +(0.65 * Math.sqrt(P.slope / 25)).toFixed(2);
// 堵塞风险判定
const underS = () => P.slope < SPEC.sLimit;
// 闭水试验正确顺序
const TEST_SEQ = ['plug', 'fill', 'observe', 'wait', 'inspect', 'unplug'];
const TEST_LABEL = { plug: '封堵排水口', fill: '灌水至规定高度', observe: '观察液面', wait: '静置 24h', inspect: '查渗漏', unplug: '拆除封堵排空' };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 给排水管路。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  pvcW: () => stdMat(0xe8e4d8, 0.45, 0.1),
  pvcG: () => new THREE.MeshStandardMaterial({ color: 0xd8b53a, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.55 }),
  pvcR: () => stdMat(0xd8453a, 0.45, 0.1),
  water: () => new THREE.MeshStandardMaterial({ color: 0x3a8a96, roughness: 0.15, transparent: true, opacity: 0.45 }),
  waterBad: () => new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.3, transparent: true, opacity: 0.55 }),
  trap: () => stdMat(0xe8e4d8, 0.45, 0.1),
  vent: () => stdMat(0xe8e4d8, 0.45, 0.1),
  fixture: () => stdMat(0xf4f6f8, 0.3, 0.1),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  clamp: () => stdMat(0x565d64, 0.45, 0.6),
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
  { key: 'riser', name: '给水立管', anchor: [-2.6, 1.6, -0.6], desc: '给水立管：白色 PVC-U 立管，把水送到各层用水点——管卡固定间距与立管垂直度是安装验收要点（教学口径）。' },
  { key: 'drain', name: '排水立管（污）', anchor: [2.6, 1.8, -0.6], desc: '排水立管：黄色标识排水主管——立管最好靠近排水点集中布置，转弯用两个 45° 弯头代替 90° 急弯（教学口径）。' },
  { key: 'horizontal', name: '排水横管（坡度段）', anchor: [0.2, 0.55, -0.2], desc: '排水横管：按坡度敷设的自流管——标准坡度 25‰（本页联动对象）；坡度不足流水过缓易堵，过大则冲刷噪声（教学口径）。' },
  { key: 'trap', name: '存水弯（水封）', anchor: [-0.9, 0.4, 0.5], desc: '存水弯：P 型/P 弯存水形成水封，隔断管道臭气——水封深度 50~100mm；干涸失封就会返臭（教学口径）。' },
  { key: 'vent', name: '通气管（伸顶）', anchor: [2.6, 3.3, -0.6], desc: '通气管：排水立管伸出屋面——平衡管内气压、保护水封、排气防虹吸；通气帽防异物（教学口径）。' },
  { key: 'fixture', name: '卫生器具（洗手盆）', anchor: [-1.6, 0.9, 0.7], desc: '卫生器具：用水终端——器具排水口接存水弯再接横管；安装牢固与密封是渗漏第一道防线（教学口径）。' },
  { key: 'clamp', name: '管卡支架', anchor: [-1.2, 1.9, -0.55], desc: '管卡支架：固定管道的卡箍——间距按管径与材料定，漏装会让管道下垂积水（教学口径）。' },
  { key: 'screen', name: '安装质量屏', anchor: [4.1, 1.6, 0.5], desc: '安装质量屏：排水坡度/流速/闭水试验进度——坡度 <8‰ 触发堵塞风险告警（本页双向分支，教学口径）。' },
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
station.name = 'plumbing';

let slopeGroup = null;   // 横管（随坡度倾斜）
let waterMesh = null;    // 横管水流
let screenMesh = null;   // 安装质量屏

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

function riserBuild() {
  const g = partGroup(station, 'riser');
  g.add(mesh(cyl(0.07, 0.07, 3.2, 14), CM.pvcW(), { p: [-2.6, 1.75, -0.6], cast: true, name: 'part-riser' }));
  // 层间横支管 + 角阀
  g.add(mesh(cyl(0.05, 0.05, 1.6, 12), CM.pvcW(), { r: [0, 0, Math.PI / 2], p: [-1.8, 0.95, 0.3], name: 'part-riser' }));
  g.add(mesh(cyl(0.04, 0.04, 0.3, 10), CM.pvcW(), { p: [-1.6, 0.8, 0.45], name: 'part-riser' }));
  // 管卡 ×3
  const gC = partGroup(station, 'clamp');
  for (const y of [0.9, 1.9, 2.9]) {
    gC.add(mesh(new THREE.TorusGeometry(0.09, 0.02, 6, 14), CM.clamp(), { p: [-2.6, y, -0.6], cast: true, name: 'part-clamp' }));
  }
}

function drainBuild() {
  const g = partGroup(station, 'drain');
  g.add(mesh(cyl(0.09, 0.09, 3.6, 14), CM.pvcG(), { p: [2.6, 1.85, -0.6], cast: true, name: 'part-drain' }));
  // 伸顶通气管
  const gV = partGroup(station, 'vent');
  gV.add(mesh(cyl(0.09, 0.09, 0.7, 14), CM.vent(), { p: [2.6, 3.85, -0.6], cast: true, name: 'part-vent' }));
  gV.add(mesh(cyl(0.13, 0.09, 0.16, 14), CM.vent(), { p: [2.6, 4.26, -0.6], cast: true, name: 'part-vent' }));
  // 立管底部弯头接横管
  g.add(mesh(cyl(0.085, 0.085, 0.5, 14), CM.pvcG(), { r: [0, 0, 0.35], p: [2.35, 0.62, -0.35], cast: true, name: 'part-drain' }));
}

function horizontalBuild() {
  const g = partGroup(station, 'horizontal');
  slopeGroup = new THREE.Group();
  slopeGroup.position.set(0.2, 0.6, -0.2);
  // 横干管（排水方向 -x→x 落差）
  slopeGroup.add(mesh(cyl(0.08, 0.08, 4.4, 14), CM.pvcG(), { r: [0, 0, Math.PI / 2], cast: true, name: 'part-horizontal' }));
  // 管内水流（半透明带）
  waterMesh = mesh(cyl(0.045, 0.045, 4.2, 12), CM.water(), { r: [0, 0, Math.PI / 2], p: [0, 0.03, 0], name: 'part-horizontal' });
  slopeGroup.add(waterMesh);
  g.add(slopeGroup);
  // 接入三通（洗手盆排水）
  slopeGroup.add(mesh(cyl(0.05, 0.05, 0.5, 10), CM.pvcG(), { p: [-1.0, 0.24, 0.55], name: 'part-horizontal' }));
}

function trapBuild() {
  const g = partGroup(station, 'trap');
  // P 型存水弯（弯管简化：两段+弯）
  g.add(mesh(cyl(0.05, 0.05, 0.35, 12), CM.trap(), { p: [-1.45, 0.72, 0.55], cast: true, name: 'part-trap' }));
  g.add(mesh(new THREE.TorusGeometry(0.12, 0.05, 8, 16, Math.PI), CM.trap(), { r: [0, 0, -Math.PI / 2], p: [-1.57, 0.5, 0.55], cast: true, name: 'part-trap' }));
  g.add(mesh(cyl(0.05, 0.05, 0.2, 12), CM.trap(), { p: [-1.45, 0.35, 0.55], name: 'part-trap' }));
  // 洗手盆
  const gF = partGroup(station, 'fixture');
  gF.add(mesh(box(0.6, 0.18, 0.45), CM.fixture(), { p: [-1.6, 0.92, 0.75], cast: true, name: 'part-fixture' }));
  gF.add(mesh(box(0.16, 0.62, 0.14), CM.fixture(), { p: [-1.6, 0.52, 0.75], cast: true, name: 'part-fixture' }));
  gF.add(mesh(cyl(0.03, 0.03, 0.16, 10), CM.steel(), { p: [-1.45, 0.86, 0.62], name: 'part-fixture' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.54, 0.44, 0.04), CM.screenFace(), { r: [0, -0.6, 0], p: [4.06, 1.6, 0.48], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.62, 0.52, 0.06), CM.panel(), { r: [0, -0.6, 0], p: [4.1, 1.58, 0.44], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.1, 1.1, 0.1), CM.pole ? CM.pole() : CM.clamp(), { p: [4.14, 0.9, 0.4], cast: true, name: 'part-screen' }));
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
  ctx.fillText(`排水坡度 slope = ${P.slope.toFixed(0)} ‰`, 26, 58);
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`排水流速 v = ${calcV().toFixed(2)} m/s`, 26, 116);
  ctx.fillStyle = underS() ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(underS() ? '坡度不足 ⚠ 排水过缓易堵' : '自清流速 正常 ✓', 26, 172);
  const names = { idle: '未开始', plug: '封堵排水口', fill: '灌水至规定高度', observe: '观察液面', wait: '静置 24h', inspect: '查渗漏', unplug: '拆除封堵排空' };
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`闭水试验：${names[TEST_SEQ[P.test.length]] || '全对完成 ✓'}（${P.test.length}/6）`, 26, 228);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText('v = 0.65×√(slope/25)（教学式）· 标准坡度 25‰', 26, 282);
  ctx.fillText('液面 5min 不降 + 无渗漏 = 合格', 26, 328);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText('堵塞风险告警', 330, 172);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  // 横管随坡度倾斜（slope‰ → 转角）
  if (slopeGroup) {
    slopeGroup.rotation.z = -((P.slope / 1000) * 4.4) / 4.4 * 0.45;
  }
  // 水流颜色随流速
  if (waterMesh) waterMesh.material = underS() ? CM.waterBad() : CM.water();
}

function stepAnim(dt) {
  // 水流微粒可后续扩展；保持静态
}

function setLine(o) {
  Object.assign(P, o);
  if (underS() && !(state.alarm && state.alarm.includes('坡度'))) {
    setAlarm('坡度不足告警：排水坡度 ' + P.slope.toFixed(0) + '‰ 低于 8‰——流速过缓杂物淤积易堵，返工重排坡度（教学口径）');
  } else if (!underS() && state.alarm && state.alarm.includes('坡度')) {
    clearAlarm();
    toast('✓ 坡度回窗：自清流速恢复——排水通畅', 'ok', 3200);
  }
  applyParams();
}

/* 闭水试验排序（双向） */
function setTestStep(key) {
  if (P.testDone) { toast('闭水试验已完成——重置后可再练', '', 2800); return; }
  const idx = P.test.length;
  const want = TEST_SEQ[idx];
  if (key !== want) {
    setAlarm('闭水顺序告警：第 ' + (idx + 1) + ' 步应为「' + TEST_LABEL[want] + '」——先封堵再灌水，边灌边查；未封堵灌水直接漏光（教学口径）');
    return;
  }
  P.test.push(key);
  clearAlarm();
  applyParams();
  if (P.test.length === TEST_SEQ.length) {
    P.testDone = true;
    toast('✓ 闭水试验六步全对：液面不降无渗漏——合格（教学口径）', 'ok', 4000);
  } else {
    toast('✓ 第 ' + P.test.length + ' 步：' + TEST_LABEL[key] + '——下一步 ' + TEST_LABEL[TEST_SEQ[P.test.length]], 'ok', 3200);
  }
}
function resetTest() {
  P.test = []; P.testDone = false;
  clearAlarm();
  applyParams();
}

function checkEval() {
  const bad = underS();
  showEval('安装工况复核（教学口径）', [
    ['排水坡度', `${P.slope.toFixed(0)} ‰`, underS()],
    ['排水流速', `${calcV().toFixed(2)} m/s`, calcV() < 0.35],
    ['水封（存水弯）', '50~100mm ✓', false],
    ['通气管', '伸顶通气 ✓', false],
    ['闭水试验', `${P.test.length}/6${P.testDone ? ' 全对 ✓' : ''}`, P.test.length > 0 && !P.testDone],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在坡度不足告警——坡度调回 ≥8‰（标准 25‰）保证自清流速（教学式）。' : '安装窗口正常——坡度/流速均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.slope = SPEC.sNom;
  P.test = []; P.testDone = false;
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
  front: { pos: [0.4, 2.0, 7.6], tgt: [0.2, 1.4, 0] },
  side: { pos: [7.8, 2.2, 1.6], tgt: [0.4, 1.5, 0] },
  left: { pos: [-6.2, 2.2, 2.8], tgt: [-1.6, 1.4, 0.2] },
  right: { pos: [6.2, 2.4, -2.4], tgt: [1.6, 1.5, 0] },
  top: { pos: [0.4, 7.6, 0.8], tgt: [0.2, 0.4, 0] },
  near: { pos: [1.4, 1.6, 3.0], tgt: [0.2, 1.0, 0] },
  far: { pos: [-7.4, 4.4, 8.2], tgt: [0.2, 1.2, 0] },
  'riser-near': { pos: [-1.4, 2.0, 1.2], tgt: [-2.6, 1.8, -0.6] },
  'trap-near': { pos: [-0.7, 1.0, 1.8], tgt: [-1.5, 0.5, 0.55] },
  'vent-near': { pos: [3.6, 4.0, 0.9], tgt: [2.6, 3.9, -0.6] },
  'horizontal-near': { pos: [1.8, 1.2, 1.9], tgt: [0.2, 0.6, -0.2] },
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
  { q: '本页教学式 v = 0.65×√(slope/25)，坡度从 25‰ 降到 6.25‰ 时流速将？', opts: ['不变', '减半——0.65 降到 0.33m/s，过缓易堵', '加倍', '归零'], correct: 1, why: 'v 与 √slope 成正比：坡度降到 1/4 → 流速减半（0.65→0.33m/s）——低于自清流速杂物淤积（本页告警分支演示）。' },
  { q: '存水弯（水封）的核心作用是？', opts: ['增加水压', '存水隔断管道臭气——水封深 50~100mm', '过滤杂物', '升高水温'], correct: 1, why: '水封是室内与排水管道之间的「空气阀门」——干涸失封就会返臭（本页 P 型存水弯演示）。' },
  { q: '排水横管坡度不足 8‰ 时本页触发告警，正确处置是？', opts: ['不管它', '返工重排坡度至标准坡度（25‰）保证自清流速', '加大水量冲一冲', '加更多存水弯'], correct: 1, why: '坡度不足是结构性问题——靠冲水治标不治本，必须重排坡度（教学口径）。' },
  { q: '伸顶通气管的作用不包括？', opts: ['平衡排水管内气压', '保护水封不被虹吸破坏', '排气防臭', '给立管补水防干涸'], correct: 3, why: '通气管三作用：平衡气压/护水封/排气——「补水」不是它的功能（教学口径）。' },
  { q: '闭水试验的正确顺序是？', opts: ['灌水→封堵→观察', '封堵排水口→灌水至规定高度→观察液面→静置 24h→查渗漏→拆除封堵', '查渗漏→灌水→封堵', '观察→封堵→排空'], correct: 1, why: '先封堵再灌水——不封堵灌水直接漏光（本页排序分支双向演示）。' },
  { q: '排水立管转变方向时为什么推荐两个 45° 弯头代替一个 90° 急弯？', opts: ['省管件钱', '减小水流阻力与堵塞概率——急弯处最易堵', '美观', '方便涂胶'], correct: 1, why: '90° 急弯水阻大、杂物易卡——两只 45° 形成大弧转弯排水顺畅（教学口径）。' },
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
  title: '岗位与给排水认知',
  lesson: `<p>给排水安装岗位（管工·教学参考口径）的核心：会<b>排坡度、会装水封、会留通气、会做闭水</b>——「堵与漏」是本页两条质量主线。</p><p>系统布局：给水立管（白）→ 用水点；器具排水 → 存水弯 → 排水横管（坡度段）→ 排水立管（黄）→ 伸顶通气管。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['坡度', 'sl'], ['流速', 'v'], ['闭水进度', 't'], ['判定', 'jd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sl', `${P.slope.toFixed(0)} ‰`);
      hud.set('v', `${calcV().toFixed(2)} m/s`);
      hud.set('t', `${P.test.length}/6`);
      hud.set('jd', underS() ? '易堵 ⚠' : '通畅 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.4, 2.1, 7.8], tgt: [0.2, 1.4, 0] },
});
CHAPTERS.push({
  title: '系统组成与部件',
  lesson: `<p>两套系统一眼分清：<b>给水</b>（白色 PVC，有压）从立管到用水点；<b>排水</b>（黄色标识，无压自流）从器具经存水弯、横管坡度段到立管，顶部<b>伸顶通气管</b>平衡气压。</p><p>配件三小件：<b>管卡</b>（固定防下垂）、<b>存水弯</b>（水封防臭）、<b>通气帽</b>（防异物）——小件漏装都是返工点（教学口径）。点选各部件看说明。</p>`,
  mount(c) {
    const hud = hudCard([
      ['给水立管', 'rs'], ['排水立管', 'dr'], ['存水弯', 'tp'], ['通气管', 'vt'],
    ]);
    c.appendChild(hud.el);
    hud.set('rs', '白色·有压');
    hud.set('dr', '黄色·自流');
    hud.set('tp', '水封 50~100mm');
    hud.set('vt', '平衡气压');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '给排水八件'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-4.4, 2.3, 4.4], tgt: [0.0, 1.4, 0] },
});
CHAPTERS.push({
  title: '闭水试验排序（双向）',
  lesson: `<p>闭水试验六步：<b>①封堵排水口</b> → <b>②灌水至规定高度</b> → <b>③观察液面</b> → <b>④静置 24h</b> → <b>⑤查渗漏</b> → <b>⑥拆除封堵排空</b>——合格判据：液面 5min 不降+无渗漏。</p><p><b>双向演示</b>：先点「灌水」→ 顺序告警（未封堵灌水直接漏光）；重置后按 ①→⑥ 依次点击 → 六步全对。试验记录留照片（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkChips(TEST_SEQ.map((k) => [k, TEST_LABEL[k]]), '', (k) => { setTestStep(k); this._sync(); }));
    c.appendChild(mkWideBtn('重置流程', () => { resetTest(); this._sync(); }, false));
    const hud = hudCard([
      ['进度', 'pg'], ['当前步骤', 'cs'], ['液面', 'lv'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pg', `${P.test.length}/6`);
      hud.set('cs', P.testDone ? '全对完成 ✓' : (P.test.length ? TEST_LABEL[TEST_SEQ[P.test.length - 1]] + ' ✓' : '待开始'));
      hud.set('lv', P.test.length >= 2 ? '规定高度 ✓' : '—');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.6, 2.0, 3.6], tgt: [0.4, 0.9, 0] },
});
CHAPTERS.push({
  title: '坡度-流速联动',
  lesson: `<p>教学式：<b>排水流速 v = 0.65×√(slope/25)（m/s）</b>——标准坡度 25‰ 时自清流速 0.65m/s。</p><p>拖滑块看联动：slope25→0.65；slope10→0.41；slope6→0.32（<8‰ 红色易堵告警+水流浑浊变色）——「坡度是排水的命」，返工成本最高的隐蔽工程问题就在这（教学式演示，node 复算一致）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '排水坡度 slope', min: SPEC.sMin, max: SPEC.sMax, step: 1, value: P.slope, unit: ' ‰', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ slope: v }); this._sync(); } }));
    const hud = hudCard([
      ['坡度', 'sl'], ['流速 v', 'v'], ['自清判定', 'jd'], ['标准', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sl', `${P.slope.toFixed(0)} ‰`);
      hud.set('v', `${calcV().toFixed(2)} m/s`);
      hud.set('jd', underS() ? '过缓易堵 ⚠' : '通畅 ✓');
      hud.set('st', '25‰');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.2, 1.6, 2.6], tgt: [3.9, 1.5, 0.45] },
});
CHAPTERS.push({
  title: '坡度不足堵塞分支（双向）',
  lesson: `<p>坡度不足 = 排水过缓杂物淤积——最隐蔽的返工项（做完必须闭水+通球验证）。本页演示：<b>slope &lt; 8‰ → 堵塞风险告警+水流浑浊变色+横管下倾消失</b>。</p><p><b>双向演示</b>：拖坡度到 6‰ → 告警+水色变浑；拖回 25‰ → 清警水色恢复。真实工程坡度不足要掀开重排——隐蔽工程验收就是防这个（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '排水坡度 slope（阈值 8‰）', min: SPEC.sMin, max: SPEC.sMax, step: 1, value: P.slope, unit: ' ‰', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ slope: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('安装工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['坡度判定', 'jd'], ['水色', 'wc'], ['流速', 'v'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('jd', underS() ? '不足 ⚠' : '窗口内 ✓');
      hud.set('wc', underS() ? '浑浊淤积 ⚠' : '清澈通畅');
      hud.set('v', `${calcV().toFixed(2)} m/s`);
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.2, 1.3, 2.2], tgt: [0.2, 0.6, -0.2] },
});
CHAPTERS.push({
  title: '验收与运维要点',
  lesson: `<p>给排水验收清单（教学口径）：管道试压（给水 1.5 倍工作压力）、闭水试验（排水）、通球试验（立管）、坡度复测、管卡间距、水封深度。运维要点：地漏水封补水、存水弯清堵、通气帽巡查。</p><p>「堵与臭」的现场排查顺序：先查水封干涸→再查横管淤积→最后查立管通气（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('安装工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['坡度', 'sl'], ['流速', 'v'], ['闭水', 't'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sl', `${P.slope.toFixed(0)} ‰`);
      hud.set('v', `${calcV().toFixed(2)} m/s`);
      hud.set('t', `${P.test.length}/6`);
      hud.set('st', underS() ? '带告警 ⚠' : '正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.8, 2.6, 4.4], tgt: [1.4, 1.2, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：坡度流速计算、水封作用、坡度处置、通气管作用、闭水顺序、45° 弯头。六题全对，给排水安装岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('安装工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || underS() ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-7.6, 4.6, 8.4], tgt: [0.2, 1.2, 0] },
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
    const key = 'edulab-gjpb-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'riser-near', 'trap-near', 'vent-near', 'horizontal-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ slope: 10 });
    if (i === 4) setLine({ slope: 6 });
    if (i === 5) { P.test = ['plug', 'fill', 'observe']; applyParams(); }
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

window.__gjPlumbing = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  setTestStep,
  resetTest,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      slope: P.slope,
      v: calcV(),
      under: underS(),
      testLen: P.test.length,
      testDone: P.testDone,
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
  riserBuild();
  drainBuild();
  horizontalBuild();
  trapBuild();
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
  window.__gjPlumbing.ready = true;
}

try {
  boot();
} catch (err) {
  console.error('[gj-plumbing] boot failed:', err);
}

window.addEventListener('resize', onResize);
