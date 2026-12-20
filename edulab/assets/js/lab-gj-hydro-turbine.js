/* EduLab · 工匠学院 lab-gj-hydro-turbine.js — 水电站机组三维互动实训（清洁能源方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为水轮发电机组重建）。
   培训依据：〈水电站运行维护〉教学参考口径，国家职业标准文本未入库（水电机组相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为水电站运行通用词）；
     出力 P = 9.81 × H × Q × η（kW，η=0.85 教学固定，H=水头 m，Q=流量 m³/s）；
     甩负荷飞逸分支双向：注入甩负荷 → 转速飞逸告警+转轮加速+导叶关闭 / 恢复带负荷 → 清警；
     页面读数为教学口径演示值（非真实机组参数表）。
   教学核心：水轮发电机组剖视（蜗壳/导水机构/转轮/发电机/尾水管）+ 水流动画 + 出力联动 + 飞逸保护。
   教学参数：水头 H 20~100 m（标称 60）；流量 Q 20~120 m³/s（标称 80）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|spiral-near|runner-near|generator-near|gate-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m（机组放大教学尺度）
const SPEC = {
  hMin: 20, hMax: 100, hNom: 60,      // 水头 m（标称 60）
  qMin: 20, qMax: 120, qNom: 80,       // 流量 m³/s（标称 80）
  eta: 0.85,                            // 教学固定效率
};

const P = { h: SPEC.hNom, q: SPEC.qNom, load: 'on', rpm: 0 };
const state = { alarm: null };

// 出力（教学式）：P = 9.81 × H × Q × η（kW）
const calcP = () => Math.round(9.81 * P.h * P.q * SPEC.eta);
// 额定转速（教学式）：n = 120 × f / 极对数 → 简化为与出力相关的转速读数
const calcRpm = () => Math.round(150 + (calcP() / 50000) * 100);
// 飞逸转速判定（教学口径：甩负荷时转速飙升超 160% 额定）
const overRun = () => P.load === 'reject';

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 水轮发电机组。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  spiral: () => stdMat(0x9aa2ab, 0.4, 0.55),
  runner: () => stdMat(0xb9bfc6, 0.3, 0.8),
  blade: () => stdMat(0xd8b53a, 0.35, 0.7),
  shaft: () => stdMat(0x8d949c, 0.25, 0.9),
  stator: () => stdMat(0x3a6a9f, 0.45, 0.4),
  rotor: () => stdMat(0xd8453a, 0.4, 0.4),
  water: () => new THREE.MeshStandardMaterial({ color: 0x3a8a96, roughness: 0.15, transparent: true, opacity: 0.4 }),
  waterFast: () => new THREE.MeshStandardMaterial({ color: 0x6fd8cc, roughness: 0.1, transparent: true, opacity: 0.5, emissive: 0x0d4a44, emissiveIntensity: 0.5 }),
  gate: () => stdMat(0x565d64, 0.4, 0.7),
  housing: () => stdMat(0xdfe3e8, 0.5, 0.25),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  panel: () => stdMat(0xe8e4d8, 0.6, 0.1),
  handle: () => stdMat(0x37c46f, 0.4, 0.1),
  dial: () => stdMat(0x2b3238, 0.5, 0.5),
  tailrace: () => stdMat(0x5d6a5e, 0.8, 0.05),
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
  { key: 'spiral', name: '蜗壳（螺旋形进水壳）', anchor: [-1.6, 1.2, 0], desc: '蜗壳：把压力水管的水沿螺旋均匀分配给导水机构——蜗壳剖面像蜗牛壳，断面向尾部逐渐变小（教学口径）。' },
  { key: 'gate', name: '导水机构（活动导叶）', anchor: [-0.7, 1.2, 0], desc: '导叶：一圈可转叶片，开度调节进水量 Q——甩负荷时快速关闭切断水流，是防飞逸的第一道保护（本页联动件）。' },
  { key: 'runner', name: '转轮', anchor: [0.4, 1.2, 0], desc: '转轮：水能→机械能的核心部件，水流推叶片旋转——本页混流式转轮（上冠+下环+扭曲叶片，教学简化）。' },
  { key: 'shaft', name: '主轴', anchor: [1.15, 1.4, 0], desc: '主轴：把转轮的旋转传给发电机——摆度与振动是巡检重点，超限要停机查轴承（教学口径）。' },
  { key: 'generator', name: '发电机（定子+转子）', anchor: [2.1, 1.4, 0], desc: '发电机：转子随主轴旋转、定子发三相电——本页蓝色定子+红色转子剖视；甩负荷时转子加速飞逸（本页分支对象）。' },
  { key: 'tailrace', name: '尾水管', anchor: [0.4, 0.4, 0], desc: '尾水管：回收转轮出口水流的剩余能量（恢复位能）——出口断面扩散形；堵塞或漏气会降效率（教学口径）。' },
  { key: 'draft', name: '尾水渠', anchor: [2.2, 0.2, 0.8], desc: '尾水渠：发电后的水排往下游——水位与下游河道衔接，本页右侧水绿色区即尾水（教学演示）。' },
  { key: 'screen', name: '机组运行屏', anchor: [-2.6, 1.6, 1.1], desc: '机组运行屏：水头 H / 流量 Q / 出力 P / 转速实时显示——P = 9.81×H×Q×η（kW，教学式）；甩负荷告警在此亮红字。' },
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
station.name = 'hydro-turbine';

let runnerGroup = null;   // 转轮+主轴（旋转）
let gateGroup = null;     // 导叶（开度联动）
let waterJet = null;      // 进流动画
let screenMesh = null;    // 机组运行屏
let rotSpeed = 0;         // 当前转速（动画用）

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

function spiralBuild() {
  // 蜗壳（渐开壳体简化：外圈半环+进口管）
  const g = partGroup(station, 'spiral');
  g.add(mesh(new THREE.TorusGeometry(0.85, 0.22, 12, 32, Math.PI * 1.35), CM.spiral(), { r: [Math.PI / 2, 0, 0.4], p: [-0.55, 1.2, 0], cast: true, name: 'part-spiral' }));
  g.add(mesh(cyl(0.2, 0.24, 0.8, 14), CM.spiral(), { r: [0, 0, Math.PI / 2], p: [-1.75, 1.2, 0], cast: true, name: 'part-spiral' }));
  g.add(mesh(cyl(0.26, 0.26, 0.1, 14), CM.gate(), { r: [0, 0, Math.PI / 2], p: [-2.16, 1.2, 0], name: 'part-spiral' }));
  // 混凝土蜗壳支座
  g.add(mesh(box(2.4, 0.5, 2.2), CM.concrete(), { p: [-0.5, 0.25, 0], recv: true, cast: true, name: 'part-spiral' }));
}

function runnerBuild() {
  // 导水机构 + 转轮 + 主轴
  const gG = partGroup(station, 'gate');
  gateGroup = new THREE.Group();
  gateGroup.position.set(0.15, 1.2, 0);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    gateGroup.add(mesh(box(0.1, 0.5, 0.03), CM.gate(), { r: [0, a, 0.2], p: [Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62], cast: true, name: 'part-gate' }));
  }
  gG.add(gateGroup);
  const gR = partGroup(station, 'runner');
  runnerGroup = new THREE.Group();
  runnerGroup.position.set(0.85, 1.2, 0);
  runnerGroup.add(mesh(cyl(0.24, 0.1, 0.16, 18), CM.runner(), { p: [0, 0.18, 0], cast: true, name: 'part-runner' }));
  runnerGroup.add(mesh(cyl(0.1, 0.24, 0.16, 18), CM.runner(), { p: [0, -0.18, 0], cast: true, name: 'part-runner' }));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const bl = mesh(box(0.05, 0.34, 0.26), CM.blade(), { r: [0.5, a, 0], p: [Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34], cast: true, name: 'part-runner' });
    runnerGroup.add(bl);
  }
  runnerGroup.add(mesh(cyl(0.07, 0.07, 1.5, 14), CM.shaft(), { r: [0, 0, Math.PI / 2], p: [0.85, 0, 0], cast: true, name: 'part-shaft' }));
  gR.add(runnerGroup);
  // 进流水柱（蜗壳→转轮）
  waterJet = mesh(box(0.5, 0.5, 0.4), CM.water(), { p: [-0.2, 1.2, 0], name: 'part-gate' });
  station.add(waterJet);
}

function generatorBuild() {
  const g = partGroup(station, 'generator');
  g.add(mesh(cyl(0.55, 0.55, 1.1, 22), CM.stator(), { r: [0, 0, Math.PI / 2], p: [2.3, 1.2, 0], cast: true, name: 'part-generator' }));
  g.add(mesh(cyl(0.34, 0.34, 0.8, 18), CM.rotor(), { r: [0, 0, Math.PI / 2], p: [2.3, 1.2, 0], cast: true, name: 'part-generator' }));
  // 剖视窗（定子半透明带）
  g.add(mesh(cyl(0.56, 0.56, 0.3, 22), CM.housing(), { r: [0, 0, Math.PI / 2], p: [1.85, 1.2, 0], cast: true, name: 'part-generator' }));
  // 发电机机坑
  g.add(mesh(box(1.6, 0.5, 1.5), CM.concrete(), { p: [2.3, 0.25, 0], recv: true, cast: true, name: 'part-generator' }));
  // 尾水管（扩散管向下）
  const gT = partGroup(station, 'tailrace');
  gT.add(mesh(cyl(0.5, 0.75, 0.7, 16), CM.tailrace(), { p: [0.85, 0.5, 0], cast: true, name: 'part-tailrace' }));
  gT.add(mesh(box(1.8, 0.3, 1.4), CM.water(), { p: [2.6, 0.18, 0.9], recv: true, name: 'part-tailrace' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.54, 0.44, 0.04), CM.screenFace(), { r: [0, 0.55, 0], p: [-2.55, 1.62, 1.08], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.62, 0.52, 0.06), CM.panel(), { r: [0, 0.55, 0], p: [-2.51, 1.6, 1.03], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.1, 1.0, 0.1), CM.gate(), { p: [-2.62, 0.85, 1.2], cast: true, name: 'part-screen' }));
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
  ctx.fillText(`水头 H = ${P.h.toFixed(0)} m · Q = ${P.q.toFixed(0)} m³/s`, 24, 58);
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 38px sans-serif';
  ctx.fillText(`出力 P = ${calcP()} kW`, 24, 116);
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(`转速 n = ${calcRpm()} r/min（η = 0.85）`, 24, 168);
  ctx.fillStyle = P.load === 'reject' ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(P.load === 'reject' ? '甩负荷 ⚠ 转速飞逸' : '并网带负荷 正常 ✓', 24, 224);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText(`P = 9.81 × H × Q × η（kW，教学式）`, 24, 276);
  ctx.fillText(P.load === 'reject' ? '保护动作：导叶关闭中——防飞逸' : '导叶开度随流量调节', 24, 324);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText('飞逸告警', 330, 224);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  // 导叶开度随流量（20~120 映射开度 0.25~1）
  if (gateGroup) {
    const k = 0.25 + (P.q - SPEC.qMin) / (SPEC.qMax - SPEC.qMin) * 0.75;
    gateGroup.scale.set(1, 1, Math.max(0.3, k));
  }
  // 尾水面高度随流量微调
}

function stepAnim(dt) {
  const target = P.load === 'reject' ? 3.4 : 1.2 + (calcP() / 50000) * 1.1;
  rotSpeed += (target - rotSpeed) * Math.min(1, dt * 1.6);
  if (runnerGroup) runnerGroup.rotation.x += rotSpeed * dt;
  if (waterJet) waterJet.material = P.load === 'reject' ? CM.water() : CM.waterFast();
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 甩负荷分支（双向）：reject → 飞逸告警+导叶关闭+转轮加速；on → 恢复并网 */
function setLoad(v) {
  if (P.load === v) return;
  P.load = v;
  if (v === 'reject') {
    setAlarm('甩负荷飞逸告警：机组负荷骤甩、转速飙升超过 160% 额定——导叶紧急关闭防飞逸（教学口径）');
  } else {
    clearAlarm();
    toast('✓ 重新并网带负荷：转速回到额定区间——飞逸解除', 'ok', 3400);
  }
  applyParams();
}

function checkEval() {
  const bad = P.load === 'reject';
  showEval('机组工况复核（教学口径）', [
    ['水头 H', `${P.h.toFixed(0)} m`, false],
    ['流量 Q', `${P.q.toFixed(0)} m³/s`, false],
    ['出力 P', `${calcP()} kW`, false],
    ['转速 n', `${calcRpm()} r/min`, P.load === 'reject'],
    ['导叶开度', `${((0.25 + (P.q - SPEC.qMin) / (SPEC.qMax - SPEC.qMin) * 0.75) * 100).toFixed(0)} %`, false],
    ['运行状态', P.load === 'reject' ? '甩负荷飞逸 ⚠' : '并网带负荷 ✓', P.load === 'reject'],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在飞逸告警——导叶紧急关闭中，恢复带负荷后转速回落（教学口径）。' : '机组窗口正常——水头/流量/出力均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.h = SPEC.hNom; P.q = SPEC.qNom; P.load = 'on';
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
  front: { pos: [1.0, 2.0, 6.2], tgt: [0.6, 1.1, 0] },
  side: { pos: [4.2, 2.0, -3.3], tgt: [0.8, 1.1, 0] },
  left: { pos: [-4.4, 2.2, 3.2], tgt: [-1.2, 1.2, 0] },
  right: { pos: [5.4, 2.2, 3.0], tgt: [1.8, 1.1, 0] },
  top: { pos: [0.6, 6.8, 0.8], tgt: [0.6, 0.4, 0] },
  near: { pos: [1.8, 1.8, 2.8], tgt: [0.8, 1.2, 0] },
  far: { pos: [5.0, 3.6, 6.0], tgt: [0.6, 1.0, 0] },
  'spiral-near': { pos: [0.6, 1.9, 2.3], tgt: [-1.3, 1.2, 0] },
  'runner-near': { pos: [1.9, 1.75, 1.75], tgt: [0.85, 1.2, 0] },
  'generator-near': { pos: [3.3, 1.9, 1.6], tgt: [2.3, 1.2, 0] },
  'gate-near': { pos: [1.1, 1.8, 1.9], tgt: [0.15, 1.2, 0] },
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
  { q: '蜗壳的作用是？', opts: ['把水排往下游', '沿螺旋均匀把压力水分配给导水机构', '冷却发电机', '提升水头'], correct: 1, why: '蜗壳断面沿程渐缩、让水流均匀进入导叶四周——「蜗牛壳」名字的由来（教学口径）。' },
  { q: '本页教学式 P = 9.81×H×Q×η，H=60m、Q=80m³/s、η=0.85 时出力是？', opts: ['4 007 kW', '40 025 kW——约 4 万千瓦', '400 240 kW', '4 800 kW'], correct: 1, why: '9.81×60×80×0.85 ≈ 40 025 kW（4 万 kW 级）——中型水电机组的量级（教学式演示，node 复算一致）。' },
  { q: '甩负荷时转速飞逸的第一道保护动作是？', opts: ['立刻停发电机', '导叶紧急关闭切断水流', '给转子加水冷', '打开尾水闸门'], correct: 1, why: '负荷骤甩后水能没了去处全变成转速——导叶快关切断水源是防飞逸第一道保护（本页双向演示）。' },
  { q: '导叶开度与流量的关系是？', opts: ['开度越大流量越小', '开度调节进水量——本页开度随 Q 滑块联动', '开度固定不可调', '只影响电压不影响流量'], correct: 1, why: '导叶像百叶窗：开度大开流量大、出力大——本页 Q 滑块直接联动导叶开度（教学演示）。' },
  { q: '尾水管的作用是？', opts: ['把水引到上游', '回收转轮出口水流的剩余能量（恢复位能）', '冷却轴承', '储存备用水'], correct: 1, why: '扩散形尾水管把出口动能转回位能、提升发电效率——堵塞漏气会降效率（教学口径）。' },
  { q: '混流式转轮的结构特点是？', opts: ['只有上冠没有叶片', '上冠+下环+扭曲叶片组成，水流径向进轴向出', '像螺旋桨裸露在水中', '没有旋转部件'], correct: 1, why: '本页转轮模型即「上冠+下环+9 叶片」的教学简化——水流径向进入、轴向流出（教学口径）。' },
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
  title: '岗位与水电运维认知',
  lesson: `<p>水电运维岗位（水电站运行维护·教学参考口径）的核心：会<b>监盘调负荷、会判水能转换、会防飞逸、会巡检轴承摆度</b>——「飞逸」是本页安全主线。</p><p>工位布局：蜗壳（进水）→ 导水机构 → 转轮 → 主轴 → 发电机 → 尾水管 → 尾水渠，横向剖视一字排开。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['水头 H', 'h'], ['流量 Q', 'q'], ['出力 P', 'p'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('h', `${P.h.toFixed(0)} m`);
      hud.set('q', `${P.q.toFixed(0)} m³/s`);
      hud.set('p', `${calcP()} kW`);
      hud.set('st', P.load === 'reject' ? '甩负荷 ⚠' : '并网带负荷 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.0, 2.1, 6.4], tgt: [0.6, 1.1, 0] },
});
CHAPTERS.push({
  title: '机组结构与剖视',
  lesson: `<p>水流路径：<b>压力水管 → 蜗壳</b>（螺旋分配）→ <b>导叶</b>（调流量）→ <b>转轮</b>（水能变机械能）→ <b>主轴</b> → <b>发电机</b>（机械能变电能）→ <b>尾水管</b>回收剩余能量 → 尾水渠。</p><p>本页横向剖视：蓝色定子+红色转子、金色转轮叶片、青色水流——发电机与水轮机同轴，「同轴转换」是水电站的核心结构（教学口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['蜗壳', 'sp'], ['导叶', 'gt'], ['转轮', 'rn'], ['发电机', 'gn'],
    ]);
    c.appendChild(hud.el);
    hud.set('sp', '螺旋均匀分配');
    hud.set('gt', '开度调流量');
    hud.set('rn', '水能→机械能');
    hud.set('gn', '机械能→电能');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '机组七大件'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-3.4, 2.3, 4.0], tgt: [0.2, 1.2, 0] },
});
CHAPTERS.push({
  title: '水能转换原理',
  lesson: `<p>水电站的能量链：<b>水位差（水头 H）× 流量（Q）= 水能</b> → 转轮把水能变成旋转机械能 → 发电机变成电能。效率 η 是链条损耗的合计（本页教学固定 0.85）。</p><p>观察进流水柱与转轮：导叶开度大→水流急→转轮快；「水头越高、流量越大，出力越大」就是下一章联动的物理基础（教学口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['水能', 'en'], ['转轮转速', 'rn'], ['进流', 'wj'], ['效率 η', 'et'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('en', `${P.h.toFixed(0)}m × ${P.q.toFixed(0)}m³/s`);
      hud.set('rn', `${calcRpm()} r/min`);
      hud.set('wj', P.load === 'reject' ? '导叶关闭中' : '导叶供水');
      hud.set('et', '0.85（教学固定）');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.6, 1.75, 2.3], tgt: [0.6, 1.2, 0] },
});
CHAPTERS.push({
  title: '水头流量-出力联动',
  lesson: `<p>教学式：<b>P = 9.81 × H × Q × η（kW，η=0.85）</b>。</p><p>拖滑块看联动：H60/Q80 → 40 025 kW；H40/Q40 → 13 342 kW；H100/Q120 → 100 062 kW——出力与水头、流量都成正比，「汛期满发、枯水限发」的根在这里（教学式演示，node 复算一致）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '水头 H', min: SPEC.hMin, max: SPEC.hMax, step: 5, value: P.h, unit: ' m', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ h: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '流量 Q', min: SPEC.qMin, max: SPEC.qMax, step: 5, value: P.q, unit: ' m³/s', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ q: v }); this._sync(); } }));
    const hud = hudCard([
      ['H / Q', 'hq'], ['出力 P', 'p'], ['转速 n', 'n'], ['导叶开度', 'gk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('hq', `${P.h.toFixed(0)} m / ${P.q.toFixed(0)} m³/s`);
      hud.set('p', `${calcP()} kW`);
      hud.set('n', `${calcRpm()} r/min`);
      hud.set('gk', `${((0.25 + (P.q - SPEC.qMin) / (SPEC.qMax - SPEC.qMin) * 0.75) * 100).toFixed(0)} %`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.4, 2.0, 3.2], tgt: [-2.3, 1.6, 0.6] },
});
CHAPTERS.push({
  title: '甩负荷飞逸分支（双向）',
  lesson: `<p>甩负荷 = 电网侧突然跳闸、负荷骤降到零——水流能量全打进转速，转速飙升（飞逸）可能损机组。本页演示：<b>注入甩负荷 → 飞逸告警+导叶关闭+转轮加速</b>。</p><p><b>双向演示</b>：点「注入甩负荷」→ 屏显红字+转轮狂转；点「恢复带负荷」→ 导叶重新供水、转速回落、清警并网。真实机组还有过速保护停机做第二道防线（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkChips([['on', '并网带负荷（常态）'], ['reject', '注入甩负荷']], P.load === 'reject' ? 'reject' : 'on', (k) => { setLoad(k); this._sync(); }));
    c.appendChild(mkWideBtn('机组工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['运行状态', 'st'], ['转速', 'rn'], ['导叶', 'gt'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('st', P.load === 'reject' ? '甩负荷飞逸 ⚠' : '并网带负荷 ✓');
      hud.set('rn', `${calcRpm()} r/min`);
      hud.set('gt', P.load === 'reject' ? '紧急关闭 ⚠' : '开度调节');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.1, 1.9, 2.4], tgt: [0.85, 1.2, 0] },
});
CHAPTERS.push({
  title: '运维要点',
  lesson: `<p>水电运维巡检要点（教学口径）：轴承温度与油位、主轴摆度与振动、导叶剪断销、蜗壳压力表、尾水渠水位与漂浮物——「听声音、看摆度、摸温度」三板斧。</p><p>汛期大发电前要试甩负荷保护、校验导叶关闭时间——飞逸保护演练是每台机的必修课（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('机组工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['出力 P', 'p'], ['转速 n', 'n'], ['尾水', 'tw'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('p', `${calcP()} kW`);
      hud.set('n', `${calcRpm()} r/min`);
      hud.set('tw', '排放正常 ✓');
      hud.set('st', P.load === 'reject' ? '甩负荷 ⚠' : '并网 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.0, 2.2, 3.4], tgt: [1.4, 1.1, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：蜗壳作用、出力计算、飞逸保护、导叶开度、尾水管作用、混流式转轮结构。六题全对，水电机组岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('机组工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || P.load === 'reject' ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.6, 3.4, 5.8], tgt: [0.6, 1.0, 0] },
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
    const key = 'edulab-gjht-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'spiral-near', 'runner-near', 'generator-near', 'gate-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ h: 100, q: 120 });
    if (i === 4) setLoad('reject');
    if (i === 5) setLine({ h: 40, q: 40 });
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

window.__gjHydroTurbine = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  setLoad,
  fastForward(sec) { const n = Math.round((sec || 1) / 0.05); for (let i = 0; i < n; i++) stepAnim(0.05); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      h: P.h, q: P.q,
      p: calcP(), rpm: calcRpm(),
      load: P.load,
      rot: rotSpeed,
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
  spiralBuild();
  runnerBuild();
  generatorBuild();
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
  window.__gjHydroTurbine.ready = true;
}

try {
  boot();
} catch (err) {
  console.error('[gj-hydro-turbine] boot failed:', err);
}

window.addEventListener('resize', onResize);
