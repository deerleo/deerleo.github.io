/* EduLab · 工匠学院 lab-gj-stamping-die.js — 冲压模具三维互动实训（冷冲压方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为冲压模架重建）。
   培训依据：〈冷冲压模具加工〉教学参考口径，国家职业标准文本未入库（冲压工相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为冷冲压通用词）；
     最优间隙 Co = 0.06×t（mm，t=料厚，教学式——单边间隙约为料厚 6%）；
     毛刺高度 H = 0.04×t + 1.2×|C − Co|（mm，教学式 U 形曲线——间隙偏离最优值毛刺增大）；
     行程次数 SPM = round(600 ÷ (D+2))（次/min，D=行程深度，教学式）；
     卡模保护分支双向：行程深度 D > 8mm → 超行程卡模告警+滑块停于下止点 / 回窗 → 清警回升；
     页面读数为教学口径演示值（非真实模具参数表）。
   教学核心：冲压模架剖视（上模座/凸模/凹模/下模座/导柱/卸料板/模柄/带料）+
     冲裁-回程-送料循环动画（滑块下行→冲孔→回程卸料→带料进给）+ 冲孔逐个出现。
   教学参数：料厚 t 1~4 mm（标称 2）；冲压间隙 C 0.04~0.30 mm（标称 0.12）；行程深度 D 4~12 mm（标称 6，卡模阈值 8）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|die-near|punch-near|guide-near|strip-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 ≈ 0.25 m（模架放大教学尺度）
const SPEC = {
  tMin: 1, tMax: 4, tNom: 2,         // 料厚 mm（标称 2）
  cMin: 0.04, cMax: 0.30, cNom: 0.12,// 冲压间隙 mm（标称 0.12）
  dMin: 4, dMax: 12, dNom: 6,        // 行程深度 mm（标称 6）
  dLimit: 8,                          // 卡模教学阈值 mm
};

const P = { t: SPEC.tNom, c: SPEC.cNom, d: SPEC.dNom, holes: 0, run: false, stuck: false };
const state = { alarm: null };

// 最优间隙（教学式）：Co = 0.06 × t
const calcCo = () => +(0.06 * P.t).toFixed(2);
// 毛刺高度（教学式 U 形）：H = 0.04×t + 1.2×|C − Co|
const calcH = () => +(0.04 * P.t + 1.2 * Math.abs(P.c - 0.06 * P.t)).toFixed(2);
// 行程次数（教学式）：SPM = round(600 ÷ (D+2))
const calcSPM = () => Math.round(600 / (P.d + 2));
// 超行程判定
const overStroke = () => P.d > SPEC.dLimit;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 冲压模架。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  upperDie: () => stdMat(0x9aa2ab, 0.4, 0.6),
  lowerDie: () => stdMat(0x8d949c, 0.4, 0.6),
  punchM: () => stdMat(0xd8b53a, 0.3, 0.75),
  cavity: () => stdMat(0x14181c, 0.85, 0.1),
  strip: () => stdMat(0x7fa0b8, 0.35, 0.55),
  hole: () => stdMat(0x10151a, 0.9, 0.05),
  spring: () => stdMat(0xd8453a, 0.5, 0.2),
  guide: () => stdMat(0xc9ced6, 0.25, 0.9),
  panel: () => stdMat(0xe8e4d8, 0.6, 0.1),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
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
  { key: 'ram', name: '压力机滑块', anchor: [0, 2.0, 0], desc: '压力机滑块：带动上模上下运动提供冲裁力——滑块导向精度直接影响凸凹模间隙均匀性（教学口径）。' },
  { key: 'shank', name: '模柄', anchor: [0, 1.7, 0], desc: '模柄：上模座与滑块的连接件——压板固定后要复核垂直度，歪斜会啃伤刃口。' },
  { key: 'upper', name: '上模座', anchor: [0, 1.42, 0], desc: '上模座：安装凸模与卸料螺钉的上基础板——与导套过盈配合，随导柱上下导向。' },
  { key: 'punch', name: '凸模（冲头）', anchor: [0, 0.95, 0], desc: '凸模：冲孔的「阳模」，刃口尺寸=孔的尺寸——间隙留在凹模上；细长凸模要加护套防折断（教学口径）。' },
  { key: 'stripper', name: '卸料板', anchor: [0, 0.86, 0.28], desc: '卸料板：回程时把带料从凸模上刮下——卸料力不足会带料翻起（打料）；本页弹性卸料板带红色弹簧演示。' },
  { key: 'strip', name: '带料（条料）', anchor: [0.5, 0.73, 0], desc: '带料：连续送料冲孔的原材料——送料步距决定孔距精度；本页每冲一次带料前进一步。' },
  { key: 'lower', name: '凹模 + 下模座', anchor: [0, 0.62, 0], desc: '凹模：冲孔的「阴模」，刃口尺寸=孔尺寸+2×间隙——漏料孔要通畅否则废料堵塞会胀裂凹模（教学口径）。' },
  { key: 'guidepost', name: '导柱导套', anchor: [-0.34, 0.9, 0.24], desc: '导柱导套：上下模的导向副，保证间隙均匀——导柱磨损或缺油会造成啃刃口、间隙跑偏（巡检重点）。' },
  { key: 'screen', name: '工艺参数屏', anchor: [-1.5, 1.45, 0.3], desc: '工艺参数屏：设定料厚/冲压间隙/行程深度——间隙决定毛刺高度（U 形曲线），行程超限触发卡模保护（本页教学）。' },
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
station.name = 'stamping-die';

let ramGroup = null;      // 滑块+上模组（运动）
let punchMesh = null;     // 凸模（相对 ramGroup 运动）
let stripGroup = null;    // 带料
let holeMeshes = [];      // 冲孔（逐个出现）
let screenMesh = null;    // 工艺参数屏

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

function pressBuild() {
  // 压力机 C 形机身（简化：工作台+立柱+顶梁）
  station.add(mesh(box(2.4, 0.3, 1.5), CM.bedIron(), { p: [0.2, 0.35, 0], cast: true, recv: true, name: 'part-ram' }));
  station.add(mesh(box(0.5, 2.6, 0.7), CM.shell(), { p: [-1.15, 1.6, 0], cast: true, name: 'part-ram' }));
  station.add(mesh(box(2.2, 0.45, 0.75), CM.shell(), { p: [0.25, 2.72, 0], cast: true, name: 'part-ram' }));
}

function dieBuild() {
  // 下模座
  const gL = partGroup(station, 'lower');
  gL.add(mesh(box(0.95, 0.14, 0.65), CM.lowerDie(), { p: [0, 0.57, 0], cast: true, name: 'part-lower' }));
  // 凹模（带漏料孔剖视）
  gL.add(mesh(box(0.44, 0.1, 0.32), CM.lowerDie(), { p: [0, 0.69, 0], cast: true, name: 'part-lower' }));
  gL.add(mesh(box(0.1, 0.04, 0.1), CM.cavity(), { p: [0, 0.72, 0], name: 'part-lower' }));
  gL.add(mesh(cyl(0.03, 0.03, 0.14, 12), CM.cavity(), { p: [0, 0.64, 0], name: 'part-lower' }));
  // 导柱 ×2（下模固定）
  const gG = partGroup(station, 'guidepost');
  for (const z of [0.26, -0.26]) {
    gG.add(mesh(cyl(0.028, 0.028, 0.42, 14), CM.guide(), { p: [-0.36, 0.85, z], cast: true, name: 'part-guidepost' }));
    gG.add(mesh(cyl(0.045, 0.045, 0.05, 14), CM.steelD(), { p: [-0.36, 0.66, z], name: 'part-guidepost' }));
  }
  // 带料（条料）+ 冲孔
  const gS = partGroup(station, 'strip');
  stripGroup = mesh(box(1.3, 0.035, 0.3), CM.strip(), { p: [0.55, 0.745, 0], cast: true, recv: true, name: 'part-strip' });
  gS.add(stripGroup);
  for (let i = 0; i < 8; i++) {
    const h = mesh(cyl(0.045, 0.045, 0.048, 16), CM.hole(), { p: [0.18 - i * 0.14, 0.745, 0], name: 'part-strip' });
    h.visible = i === 0;
    holeMeshes.push(h);
    gS.add(h);
  }
  // 卸料板（固定于下模侧，带弹簧）
  const gT = partGroup(station, 'stripper');
  gT.add(mesh(box(0.4, 0.05, 0.28), CM.steelD(), { p: [0, 0.83, 0], cast: true, name: 'part-stripper' }));
  for (const z of [0.12, -0.12]) {
    gT.add(mesh(cyl(0.02, 0.02, 0.16, 10), CM.spring(), { p: [-0.16, 0.95, z], cast: true, name: 'part-stripper' }));
    gT.add(mesh(cyl(0.02, 0.02, 0.16, 10), CM.spring(), { p: [0.16, 0.95, z], cast: true, name: 'part-stripper' }));
  }
}

function upperBuild() {
  const g = partGroup(station, 'upper');
  ramGroup = new THREE.Group();
  ramGroup.position.set(0, 0, 0);
  // 上模座
  ramGroup.add(mesh(box(0.55, 0.12, 0.45), CM.upperDie(), { p: [0, 1.42, 0], cast: true, name: 'part-upper' }));
  // 凸模固定板+凸模
  ramGroup.add(mesh(box(0.2, 0.1, 0.16), CM.steelD(), { p: [0, 1.28, 0], cast: true, name: 'part-punch' }));
  punchMesh = mesh(box(0.07, 0.3, 0.07), CM.punchM(), { p: [0, 1.08, 0], cast: true, name: 'part-punch' });
  ramGroup.add(punchMesh);
  // 模柄（加长到滑块底）
  ramGroup.add(mesh(cyl(0.05, 0.06, 0.55, 14), CM.steel(), { p: [0, 1.75, 0], cast: true, name: 'part-shank' }));
  // 导套 ×2
  for (const z of [0.26, -0.26]) {
    ramGroup.add(mesh(cyl(0.05, 0.05, 0.14, 14), CM.steelD(), { p: [-0.36, 1.4, z], cast: true, name: 'part-guidepost' }));
  }
  g.add(ramGroup);
  // 滑块（压力机）
  const gR = partGroup(station, 'ram');
  gR.add(mesh(box(0.8, 0.6, 0.6), CM.shell(), { p: [0, 2.2, 0], cast: true, name: 'part-ram' }));
  ramGroup.userData.ramRef = gR;
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.5, 0.4, 0.04), CM.screenFace(), { r: [0, -0.7, 0], p: [-1.48, 1.48, 0.32], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.58, 0.48, 0.06), CM.panel(), { r: [0, -0.7, 0], p: [-1.43, 1.46, 0.28], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.08, 0.4, 0.08), CM.steelD(), { p: [-1.32, 0.9, 0.2], name: 'part-screen' }));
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
  ctx.fillText(`t = ${P.t.toFixed(1)} mm · C = ${P.c.toFixed(2)} mm`, 26, 58);
  ctx.fillText(`最优间隙 Co = ${calcCo().toFixed(2)} mm`, 26, 108);
  ctx.fillText(`毛刺高度 H = ${calcH().toFixed(2)} mm`, 26, 158);
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`SPM = ${calcSPM()} 次/min`, 26, 212);
  ctx.fillStyle = P.stuck ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(P.stuck ? '卡模保护 ⚠ 停于下止点' : '行程窗口 正常 ✓', 26, 268);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText(`冲孔 ${P.holes} 件 · D = ${P.d.toFixed(0)} mm（阈值 8）`, 26, 320);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText('超行程卡模', 330, 268);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  // 凸模行程深度可视化：ramGroup y 随 D 微调（教学示意）
  if (ramGroup && !P.run && !P.stuck) ramGroup.position.y = 0;
}

/* 冲裁循环状态机：down→cut→up→feed→idle */
const press = { on: false, phase: 'idle', t: 0 };
const RAM_TOP = 0, RAM_BOT = -0.42;

function startPress() {
  if (press.on) return;
  if (P.stuck || state.alarm) { toast('⚠ 卡模保护激活中——把行程深度调回 ≤8mm 再启动', 'warn', 3200); return; }
  press.on = true; press.phase = 'down'; press.t = 0;
  toast('冲裁循环：滑块下行 → 冲孔 → 回程卸料 → 带料进给（教学演示）', '', 3600);
}
function stepPress(dt) {
  if (!press.on) return;
  press.t += dt;
  if (press.phase === 'down') {
    const k = Math.min(1, press.t / 1.2);
    ramGroup.position.y = RAM_TOP + (RAM_BOT - RAM_TOP) * k;
    if (k >= 1) { press.phase = 'cut'; press.t = 0; }
  } else if (press.phase === 'cut') {
    if (press.t > 0.4) {
      holeMeshes[P.holes % 8].visible = true;
      P.holes += 1;
      press.phase = 'up'; press.t = 0;
      applyParams();
    }
  } else if (press.phase === 'up') {
    const k = Math.min(1, press.t / 1.0);
    ramGroup.position.y = RAM_BOT + (RAM_TOP - RAM_BOT) * k;
    if (k >= 1) { press.phase = 'feed'; press.t = 0; toast('回程完成：卸料板把带料从凸模刮下', '', 2600); }
  } else if (press.phase === 'feed') {
    const k = Math.min(1, press.t / 0.8);
    stripGroup.position.x = 0.55 - 0.14 * k;
    if (k >= 1) {
      press.on = false; press.phase = 'idle';
      stripGroup.position.x = 0.55;
      for (const h of holeMeshes) h.position.x += 0.14;
      toast('✓ 带料进给一步——可继续下一模（教学演示）', 'ok', 3000);
      applyParams();
    }
  }
}

function stepAnim(dt) {
  stepPress(dt);
}

function setLine(o) {
  Object.assign(P, o);
  // 卡模保护分支（双向）：D 超限 → 告警+滑块停于下止点；回窗 → 清警回升
  if (overStroke() && !(state.alarm && state.alarm.includes('卡模'))) {
    P.stuck = true;
    setAlarm('超行程卡模告警：行程深度 D = ' + P.d.toFixed(0) + 'mm 超过卡模教学阈值 ' + SPEC.dLimit + 'mm——凸模过深卡在条料中，滑块停于下止点，回窗后回升');
    if (press.on) { press.on = false; }
    ramGroup.position.y = RAM_BOT;
  } else if (!overStroke() && state.alarm && state.alarm.includes('卡模')) {
    P.stuck = false;
    clearAlarm();
    ramGroup.position.y = RAM_TOP;
    toast('✓ 行程回窗：滑块回升至上止点——可重新启动循环', 'ok', 3200);
  }
  applyParams();
}

function checkEval() {
  const bad = !!state.alarm || P.stuck;
  showEval('冲压工况复核（教学口径）', [
    ['料厚 t', `${P.t.toFixed(1)} mm`, false],
    ['冲压间隙 C', `${P.c.toFixed(2)} mm`, false],
    ['最优间隙 Co', `${calcCo().toFixed(2)} mm`, false],
    ['毛刺高度 H', `${calcH().toFixed(2)} mm`, calcH() > 0.25],
    ['行程深度 D', `${P.d.toFixed(0)} mm`, P.stuck],
    ['行程次数 SPM', `${calcSPM()} 次/min`, false],
    ['冲孔计数', `${P.holes} 件`, false],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在卡模告警——把行程深度 D 调回 ≤8mm；毛刺偏大时把间隙 C 调向最优值 Co=0.06t（教学式）。' : '行程窗口正常——间隙与行程均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.t = SPEC.tNom; P.c = SPEC.cNom; P.d = SPEC.dNom;
  P.holes = 0; P.run = false; P.stuck = false;
  press.on = false; press.phase = 'idle';
  ramGroup.position.y = RAM_TOP;
  stripGroup.position.x = 0.55;
  holeMeshes.forEach((h, i) => { h.visible = i === 0; h.position.x = 0.18 - i * 0.14; });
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
  front: { pos: [1.9, 1.6, 3.1], tgt: [0.1, 1.0, 0] },
  side: { pos: [3.4, 1.9, -1.7], tgt: [0.0, 1.0, 0] },
  left: { pos: [-2.9, 2.3, 1.9], tgt: [-0.6, 1.1, 0] },
  right: { pos: [3.0, 2.1, 1.6], tgt: [0.2, 1.05, 0] },
  top: { pos: [2.2, 4.0, 1.9], tgt: [0.4, 0.65, 0] },
  near: { pos: [1.2, 1.4, 1.8], tgt: [0.0, 0.9, 0] },
  far: { pos: [5.6, 3.3, 5.6], tgt: [0.1, 1.0, 0] },
  'die-near': { pos: [0.95, 1.15, 1.35], tgt: [0, 0.72, 0] },
  'punch-near': { pos: [0.75, 1.6, 1.15], tgt: [0, 1.15, 0] },
  'guide-near': { pos: [-0.1, 1.3, 1.15], tgt: [-0.36, 0.85, 0.25] },
  'strip-near': { pos: [1.15, 1.2, 1.2], tgt: [0.5, 0.74, 0] },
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
  { q: '冲裁三要素中，「间隙」通常留在哪一侧？（教学口径）', opts: ['留在凸模上', '凹模刃口=孔尺寸+2×间隙，间隙留在凹模侧', '上下各一半且与尺寸无关', '留在卸料板上'], correct: 1, why: '冲孔时孔的尺寸由凸模决定——凹模刃口要在孔尺寸上加 2×单边间隙，即「间隙留凹模」（教学口径）。' },
  { q: '本页教学式 H = 0.04×t + 1.2×|C−Co|，间隙偏离最优值时毛刺将？', opts: ['不变', '增大——U 形曲线，C 无论偏大偏小毛刺都变高', '单调减小', '先增后减再增'], correct: 1, why: '间隙过小二次撕裂、间隙过大塌角拉伸——两头都让毛刺变高，最优值 Co=0.06t 时毛刺最小（教学式演示）。' },
  { q: '本页超行程卡模保护在 D>8mm 时触发停机，属于哪类防护逻辑？', opts: ['质量抽检', '行程限位保护——防凸模过深卡死在条料中', '润滑提醒', '计数器清零'], correct: 1, why: '行程深度超限会让凸模过深插入条料/凹模，卡死后滑块憋停（本页双向演示：超限停于下止点/回窗回升）。' },
  { q: '卸料板的作用是？', opts: ['给模具加热', '回程时把带料从凸模上刮下（卸料）', '固定凹模', '引导滑块'], correct: 1, why: '卸料板在回程时压住带料、把材料从凸模上刮下——卸料力不足会「带料」翻起打料（本页弹簧卸料演示）。' },
  { q: '导柱导套磨损后最先出现的质量问题是？', opts: ['冲床功率上升', '间隙不均→啃刃口、毛刺忽大忽小', '带料变宽', '冲孔数量减少'], correct: 1, why: '导向副磨损让凸凹模对不准，间隙跑偏——轻则毛刺忽大忽小，重则啃刃口崩刃（教学口径巡检重点）。' },
  { q: '料厚 t 从 2mm 加到 4mm，最优间隙 Co=0.06t 将？', opts: ['不变', '从 0.12mm 加大到 0.24mm——间隙随料厚线性放大', '减半', '归零'], correct: 1, why: 'Co = 0.06×t：料越厚间隙越大（0.12→0.24mm）——换厚度材料必须同步调间隙，否则毛刺超差（教学式演示）。' },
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

/* ============================== 章节内容（7 章） ============================== */

CHAPTERS.push({
  title: '岗位与冲压认知',
  lesson: `<p>冲压岗位（冲压工·教学参考口径）的核心：会<b>装模调间隙、会判断面质量、会防卡模、会保养导向</b>——毛刺与卡模是两条质量安全主线。</p><p>工位布局：压力机（机身/滑块）+ 冲裁模架（上模座/凸模/凹模/下模座/导柱/卸料板/带料）。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['料厚', 't'], ['间隙', 'c'], ['毛刺 H', 'h'], ['冲孔数', 'n'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.t.toFixed(1)} mm`);
      hud.set('c', `${P.c.toFixed(2)} mm`);
      hud.set('h', `${calcH().toFixed(2)} mm`);
      hud.set('n', `${P.holes} 件`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.0, 1.7, 3.2], tgt: [0.1, 1.0, 0] },
});
CHAPTERS.push({
  title: '模架结构与剖视',
  lesson: `<p>冲裁模架自下而上：<b>下模座+凹模</b>（刃口=孔尺寸+2×间隙）→ <b>带料+卸料板</b>（弹簧卸料）→ <b>凸模</b>（刃口=孔尺寸）→ <b>上模座+模柄</b> → 滑块；两侧<b>导柱导套</b>保证上下模对中。</p><p>凹模中心剖视可见<b>漏料孔</b>——冲落的废料从孔中漏下，堵塞会胀裂凹模刃口（教学口径）。点选各部件看说明。</p>`,
  mount(c) {
    const hud = hudCard([
      ['凹模', 'lw'], ['凸模', 'ph'], ['导柱', 'gd'], ['卸料板', 'st'],
    ]);
    c.appendChild(hud.el);
    hud.set('lw', '刃口+漏料孔');
    hud.set('ph', '刃口=孔尺寸');
    hud.set('gd', '上下模导向');
    hud.set('st', '弹簧卸料');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '模架九大件'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-2.2, 2.0, 2.6], tgt: [0, 0.9, 0] },
});
CHAPTERS.push({
  title: '冲裁-回程-送料循环',
  lesson: `<p>一个冲裁循环四步：<b>滑块下行</b>（凸模切入带料）→ <b>冲孔</b>（废料落漏料孔）→ <b>回程卸料</b>（卸料板刮料）→ <b>带料进给</b>（一步一个孔距）。</p><p>点「冲裁循环」看全过程：冲孔在带料上逐个出现——本页演示 8 孔循环；行程次数 SPM = round(600÷(D+2))，行程越短冲得越快（教学式演示）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('冲裁循环（单次）', () => startPress(), true));
    const hud = hudCard([
      ['阶段', 'ph'], ['滑块', 'rm'], ['冲孔', 'hl'], ['带料', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const names = { idle: '待机', down: '下行', cut: '冲孔', up: '回程', feed: '送料' };
      hud.set('ph', names[press.phase] || press.phase);
      hud.set('rm', ramGroup.position.y < -0.2 ? '下止点' : '上止点');
      hud.set('hl', `${P.holes} 件`);
      hud.set('st', press.phase === 'feed' ? '进给中' : '定位');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.35, 1.45, 2.0], tgt: [0.05, 0.95, 0] },
});
CHAPTERS.push({
  title: '冲压间隙与毛刺联动',
  lesson: `<p>教学式：<b>最优间隙 Co = 0.06×t</b>（单边间隙约为料厚 6%）；<b>毛刺高度 H = 0.04×t + 1.2×|C−Co|</b>（U 形曲线）。</p><p>拖滑块看联动：C 恰在 Co 时毛刺最小（H=0.04t）；C 偏小→二次撕裂毛刺高、C 偏大→塌角拉伸毛刺也高——「两头都坏、中间最好」。料厚加大，最优间隙同步放大（教学式演示）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '料厚 t', min: SPEC.tMin, max: SPEC.tMax, step: 0.5, value: P.t, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ t: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '冲压间隙 C', min: SPEC.cMin, max: SPEC.cMax, step: 0.01, value: P.c, unit: ' mm', fmt: (v) => v.toFixed(2), onInput: (v) => { setLine({ c: v }); this._sync(); } }));
    const hud = hudCard([
      ['C / Co', 'cc'], ['毛刺 H', 'h'], ['判定', 'jd'], ['t', 't'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cc', `${P.c.toFixed(2)} / ${calcCo().toFixed(2)} mm`);
      hud.set('h', `${calcH().toFixed(2)} mm`);
      hud.set('jd', calcH() > 0.25 ? '毛刺超差 ⚠' : calcH() > 0.15 ? '偏大' : '窗口内 ✓');
      hud.set('t', `${P.t.toFixed(1)} mm`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.1, 1.7, 1.5], tgt: [-1.45, 1.46, 0.3] },
});
CHAPTERS.push({
  title: '超行程卡模分支（双向）',
  lesson: `<p>卡模 = 凸模过深插入后无法回升（教学口径主因：<b>行程超限</b>、叠料、废料堵塞）。本页演示<b>行程超限</b>这一条：<b>D &gt; 8mm → 卡模告警+滑块停于下止点</b>。</p><p><b>双向演示</b>：把 D 拖到 10mm → 屏显「卡模保护⚠停于下止点」；拖回 ≤8mm → 滑块回升、清警恢复。真实机床卡模要手动盘车脱模——防超行程比事后盘车安全得多。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '行程深度 D（卡模阈值 8mm）', min: SPEC.dMin, max: SPEC.dMax, step: 1, value: P.d, unit: ' mm', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ d: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('启动冲裁循环', () => { startPress(); this._sync(); }, true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['D 判定', 'jd'], ['滑块', 'rm'], ['SPM', 'sp'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('jd', P.stuck ? '超限卡模 ⚠' : '行程窗口 ✓');
      hud.set('rm', P.stuck ? '停于下止点 ⚠' : ramGroup.position.y < -0.2 ? '下止点' : '上止点');
      hud.set('sp', `${calcSPM()} 次/min`);
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.95, 1.5, 1.7], tgt: [0, 1.2, 0] },
});
CHAPTERS.push({
  title: '工艺要点与运维',
  lesson: `<p>工艺要点（教学）：毛刺大 → 查间隙是否偏离 Co；断面双光带+二次撕裂 → 间隙偏小；塌角大 → 间隙偏大；孔距超差 → 送料步距与定位。点「冲裁循环」连冲看毛刺读数稳定。</p><p>运维要点（教学口径）：刃口崩刃巡检、导柱加油、漏料孔通畅检查、卸料弹簧疲劳更换、模柄压板复查——「毛刺忽大忽小先查导向」。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('冲裁循环', () => { startPress(); this._sync(); }, true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['毛刺 H', 'h'], ['SPM', 'sp'], ['冲孔', 'hl'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('h', `${calcH().toFixed(2)} mm`);
      hud.set('sp', `${calcSPM()} 次/min`);
      hud.set('hl', `${P.holes} 件`);
      hud.set('st', P.stuck ? '卡模保护 ⚠' : press.on ? press.phase : '待机');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.5, 1.4, 2.2], tgt: [0.15, 0.85, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：间隙留哪侧、毛刺 U 形曲线、卡模保护性质、卸料板作用、导柱磨损后果、料厚与最优间隙。六题全对，冲压模具岗位的要点就算过关（教学口径）。</p>`,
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
      hud.set('wc', state.alarm || P.stuck ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.8, 3.1, 4.8], tgt: [0.1, 1.0, 0] },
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
    const key = 'edulab-gjsd-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'die-near', 'punch-near', 'guide-near', 'strip-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { ramGroup.position.y = RAM_BOT; P.holes = 3; holeMeshes[1].visible = true; holeMeshes[2].visible = true; }
    if (i === 3) setLine({ t: 2, c: 0.28 });
    if (i === 4) setLine({ d: 10 });
    if (i === 5) { P.holes = 5; for (let k = 1; k < 5; k++) holeMeshes[k].visible = true; }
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

window.__gjStampingDie = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  startPress,
  fastForward(sec) { const n = Math.round((sec || 1) / 0.05); for (let i = 0; i < n; i++) stepAnim(0.05); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      t: P.t, c: P.c, d: P.d,
      co: calcCo(), h: calcH(), spm: calcSPM(),
      holes: P.holes,
      stuck: P.stuck,
      ramY: ramGroup ? ramGroup.position.y : 0,
      phase: press.phase,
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
  pressBuild();
  dieBuild();
  upperBuild();
  screenBuild();
  drawScreenInit();
  bindParts(station);
  scene.add(station);
  P.stuck = overStroke();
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
  window.__gjStampingDie.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-stamping-die] boot failed:', err);
}

window.addEventListener('resize', onResize);
