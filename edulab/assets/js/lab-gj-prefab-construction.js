/* EduLab · 工匠学院 lab-gj-prefab-construction.js — 装配式建筑施工三维互动实训（建筑工业化方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为预制墙板吊装工位重建）。
   培训依据：〈装配式建筑施工〉教学参考口径，国家职业标准文本未入库（装配式相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为装配式建筑施工通用词）；
     套筒灌浆锚固力 F = g × 0.9（kN，g=灌浆饱满度%，教学式）；达标线 F ≥ 60 kN（即 g ≥ 67%）；
     漏灌浆分支双向：注入漏灌 → 连接失效告警（墙板锚固不足）/ 恢复满灌 → 清警；
     吊装顺序排序双向：挂钩→起吊→就位→临时斜撑→摘钩→灌浆（错序 → 顺序告警）；
     页面读数为教学口径演示值（非真实工程参数表）。
   教学核心：预制墙板吊装（塔机吊钩/墙板/灌浆套筒/斜支撑/楼面）+ 吊装动画 + 灌浆饱满度联动。
   教学参数：灌浆饱满度 g 0~100%（标称 80）；吊装六步排序。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|panel-near|grout-near|brace-near|hook-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  gMin: 0, gMax: 100, gNom: 80,       // 灌浆饱满度 %（标称 80）
  fLimit: 60,                           // 锚固力达标线 kN
};

const P = { g: SPEC.gNom, grout: 'full', sort: [], sortDone: false };
const state = { alarm: null };

// 锚固力（教学式）：F = g × 0.9（kN）
const calcF = () => +(P.g * 0.9).toFixed(1);
// 锚固达标判定
const overF = () => calcF() >= SPEC.fLimit;
// 吊装正确顺序
const SORT_SEQ = ['hook', 'lift', 'place', 'brace', 'unhook', 'grout'];
const SORT_LABEL = { hook: '挂钩（吊点检查）', lift: '起吊（试吊离地 30cm）', place: '就位（对准套筒）', brace: '装临时斜撑', unhook: '摘钩', grout: '灌浆（套筒注浆）' };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 装配式吊装工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  panelM: () => stdMat(0xd8d2c4, 0.85, 0.05),
  panelHot: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.6, emissive: 0x6a0d05, emissiveIntensity: 0.7 });
    m.userData.keepEmissive = true;
    return m;
  },
  groutSleeve: () => stdMat(0xd8b53a, 0.5, 0.3),
  groutLeak: () => stdMat(0x8a4a20, 0.85, 0.1),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  hook: () => stdMat(0xd8453a, 0.4, 0.4),
  cable: () => stdMat(0x1d2126, 0.75, 0.1),
  brace: () => stdMat(0x3a6a9f, 0.45, 0.5),
  rebar: () => stdMat(0x8a6a4a, 0.7, 0.2),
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
  { key: 'panel', name: '预制墙板', anchor: [0, 1.6, 0], desc: '预制墙板：工厂预制的混凝土墙板，运到现场吊装——本页 3m×2.5m 教学墙板，底部预埋灌浆套筒连接钢筋（教学口径）。' },
  { key: 'hook', name: '塔机吊钩', anchor: [0, 3.6, 0], desc: '塔机吊钩：吊装的动力源——挂钩前先查吊点、防脱钩装置与索具磨损；试吊离地 30cm 静停再正式起吊（教学口径）。' },
  { key: 'cable', name: '吊索', anchor: [0, 3.0, 0], desc: '吊索（四点索具）：连接吊钩与墙板预埋吊点——两绳夹角过大会让索具受力翻倍，本页垂直四点吊（教学口径）。' },
  { key: 'sleeve', name: '灌浆套筒', anchor: [-0.8, 0.35, 0.1], desc: '灌浆套筒：墙板底部预埋的连接件——下层预留钢筋插入套筒后注浆锚固，饱满度决定锚固力（本页联动对象）。' },
  { key: 'grout', name: '灌浆料与封浆', anchor: [0.9, 0.3, 0.2], desc: '灌浆料：坐浆封边后从注浆孔压力注入——漏浆/漏灌都是连接失效隐患；灌浆饱满度 g 是验收核心指标（教学口径）。' },
  { key: 'brace', name: '临时斜支撑', anchor: [1.3, 1.2, 0.3], desc: '临时斜支撑：墙板就位后立即安装、摘钩前必须装好——未装斜撑就摘钩是装配式施工的高发事故源（本页排序分支）。' },
  { key: 'rebar', name: '下层预留钢筋', anchor: [-0.8, 0.15, 0], desc: '下层预留钢筋：从楼板插筋伸出的连接钢筋——吊装就位时须对准插入套筒，错位会剔凿返工（教学口径）。' },
  { key: 'screen', name: '吊装作业屏', anchor: [-2.9, 1.6, 0.9], desc: '吊装作业屏：灌浆饱满度 g / 锚固力 F / 吊装顺序进度——F ≥ 60kN 达标线（g≥67%）与六步顺序在此显示（教学口径）。' },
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
station.name = 'prefab-construction';

let hookGroup = null;    // 吊钩+吊索（随吊装动画升降）
let panelGroup3d = null; // 墙板（随吊装动画）
let sleeveMeshes = [];   // 套筒
let screenMesh = null;   // 吊装作业屏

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

function siteBuild() {
  // 楼面（已浇筑层）+ 作业层
  station.add(mesh(box(7, 0.35, 4.2), CM.concrete(), { p: [0.3, 0.18, 0], recv: true, cast: true, name: 'part-rebar' }));
  // 下层预留钢筋 ×4
  const gR = partGroup(station, 'rebar');
  for (const dx of [-0.9, -0.3, 0.3, 0.9]) {
    gR.add(mesh(cyl(0.022, 0.022, 0.42, 10), CM.rebar(), { p: [0.3 + dx, 0.52, 0], cast: true, name: 'part-rebar' }));
  }
  // 就位线
  station.add(mesh(box(2.6, 0.02, 0.1), CM.line(), { p: [0.3, 0.37, 0.7], name: 'part-none' }));
}

function panelBuild() {
  const g = partGroup(station, 'panel');
  panelGroup3d = new THREE.Group();
  panelGroup3d.position.set(0.3, 1.65, 0); // 竖立就位（底部对准预留钢筋）
  const body = mesh(box(3.0, 2.5, 0.24), CM.panelM(), { cast: true, name: 'part-panel' });
  panelGroup3d.add(body);
  // 门窗洞示意
  panelGroup3d.add(mesh(box(0.8, 1.2, 0.26), CM.concrete(), { p: [0.9, -0.3, 0], cast: true, name: 'part-panel' }));
  // 吊点预埋件 ×2（顶缘）
  for (const dx of [-1.3, 1.3]) {
    panelGroup3d.add(mesh(cyl(0.06, 0.06, 0.1, 12), CM.steel(), { p: [dx, 1.22, 0], cast: true, name: 'part-panel' }));
  }
  // 底部套筒 ×4（装在墙板底缘）
  const gS = partGroup(station, 'sleeve');
  for (const dx of [-0.9, -0.3, 0.3, 0.9]) {
    const s = mesh(cyl(0.05, 0.05, 0.3, 10), CM.groutSleeve(), { p: [0.3 + dx, 0.5, 0.14], name: 'part-sleeve' });
    sleeveMeshes.push(s);
    gS.add(s);
  }
  g.add(panelGroup3d);
}

function hookBuild() {
  const g = partGroup(station, 'hook');
  hookGroup = new THREE.Group();
  hookGroup.position.set(0.3, 4.35, 0);
  hookGroup.add(mesh(cyl(0.09, 0.12, 0.3, 12), CM.steelD(), { cast: true, name: 'part-hook' }));
  hookGroup.add(mesh(box(0.08, 0.16, 0.08), CM.hook(), { p: [0, -0.2, 0], cast: true, name: 'part-hook' }));
  hookGroup.add(mesh(new THREE.TorusGeometry(0.09, 0.03, 8, 14, Math.PI * 1.2), CM.hook(), { r: [0, Math.PI / 2, 0], p: [0, -0.33, 0], cast: true, name: 'part-hook' }));
  // 吊索 ×2（V 形到墙板顶吊点，随钩组）
  hookGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -0.36, 0), new THREE.Vector3(-1.3, -1.52, 0)]), new THREE.LineBasicMaterial({ color: 0x1d2126 })));
  hookGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -0.36, 0), new THREE.Vector3(1.3, -1.52, 0)]), new THREE.LineBasicMaterial({ color: 0x1d2126 })));
  g.add(hookGroup);
}

function braceBuild() {
  const g = partGroup(station, 'brace');
  g.add(mesh(cyl(0.035, 0.035, 2.3, 10), CM.brace(), { r: [0, 0, 0.5], p: [1.75, 1.35, 0.45], cast: true, name: 'part-brace' }));
  g.add(mesh(box(0.2, 0.16, 0.2), CM.steelD(), { p: [2.62, 0.42, 0.45], cast: true, name: 'part-brace' }));
  g.add(mesh(box(0.2, 0.16, 0.2), CM.steelD(), { p: [0.95, 2.28, 0.45], cast: true, name: 'part-brace' }));
}

function groutBuild() {
  const g = partGroup(station, 'grout');
  // 灌浆料桶 + 封浆条
  g.add(mesh(cyl(0.22, 0.18, 0.5, 14), CM.groutSleeve(), { p: [1.6, 0.6, 0.3], cast: true, name: 'part-grout' }));
  g.add(mesh(box(2.6, 0.06, 0.12), CM.groutLeak(), { p: [0.3, 0.4, 0.24], name: 'part-grout' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.54, 0.44, 0.04), CM.screenFace(), { r: [0, 0.5, 0], p: [-2.85, 1.62, 0.88], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.62, 0.52, 0.06), CM.panel(), { r: [0, 0.5, 0], p: [-2.81, 1.6, 0.83], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.1, 1.1, 0.1), CM.steelD(), { p: [-2.9, 0.9, 0.95], cast: true, name: 'part-screen' }));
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
  ctx.fillText(`灌浆饱满度 g = ${P.g.toFixed(0)} %`, 26, 58);
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`套筒锚固力 F = ${calcF().toFixed(1)} kN`, 26, 112);
  ctx.fillStyle = overF() ? '#4ad07e' : '#ff6b57'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(overF() ? '锚固达标 ✓（≥60kN）' : '锚固不足 ⚠（<60kN）', 26, 162);
  ctx.fillStyle = P.grout === 'leak' ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(P.grout === 'leak' ? '漏灌 ⚠ 连接失效风险' : '灌浆饱满 正常 ✓', 26, 216);
  const names = { idle: '待吊装', hook: '挂钩', lift: '起吊', place: '就位', brace: '装斜撑', unhook: '摘钩', grout: '灌浆' };
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`吊装顺序：${names[SORT_SEQ[P.sort.length]] || '全对完成 ✓'}（${P.sort.length}/6）`, 26, 270);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText('F = g × 0.9 kN（教学式）· 达标线 60kN', 26, 322);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText('告警', 330, 216);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  // 套筒颜色随灌浆状态（漏灌深褐）
  for (const s of sleeveMeshes) {
    s.material = P.grout === 'leak' ? CM.groutLeak() : CM.groutSleeve();
  }
}

function stepAnim(dt) {
  // 无持续动画
}

function setLine(o) {
  Object.assign(P, o);
  if (P.grout === 'leak' && !(state.alarm && state.alarm.includes('漏灌'))) {
    setAlarm('漏灌告警：套筒灌浆不饱满/漏浆——墙板锚固不足有倒塌风险，须返工补灌并全数检查该批套筒（教学口径）');
  } else if (P.grout === 'full' && state.alarm && state.alarm.includes('漏灌')) {
    clearAlarm();
    toast('✓ 满灌恢复：套筒锚固力达标——连接可靠', 'ok', 3200);
  }
  applyParams();
}

/* 漏灌分支（双向） */
function setGrout(v) {
  if (P.grout === v) return;
  P.grout = v;
  setLine({ grout: v });
}

/* 吊装顺序排序（双向） */
function setSortStep(key) {
  if (P.sortDone) { toast('吊装流程已完成——重置后可再练', '', 2800); return; }
  const idx = P.sort.length;
  const want = SORT_SEQ[idx];
  if (key !== want) {
    setAlarm('吊装顺序告警：第 ' + (idx + 1) + ' 步应为「' + SORT_LABEL[want] + '」——' + (want === 'brace' ? '未装斜撑严禁摘钩！' : '按「挂钩→起吊→就位→斜撑→摘钩→灌浆」顺序执行（教学口径）'));
    return;
  }
  P.sort.push(key);
  clearAlarm();
  applyParams();
  if (P.sort.length === SORT_SEQ.length) {
    P.sortDone = true;
    toast('✓ 吊装六步顺序正确完成：墙板就位+斜撑+灌浆（教学口径）', 'ok', 4000);
  } else {
    toast('✓ 第 ' + P.sort.length + ' 步：' + SORT_LABEL[key] + '——下一步 ' + SORT_LABEL[SORT_SEQ[P.sort.length]], 'ok', 3200);
  }
}
function resetSort() {
  P.sort = []; P.sortDone = false;
  clearAlarm();
  applyParams();
}

function checkEval() {
  const bad = P.grout === 'leak' || !overF();
  showEval('吊装工况复核（教学口径）', [
    ['灌浆饱满度 g', `${P.g.toFixed(0)} %`, false],
    ['锚固力 F', `${calcF().toFixed(1)} kN`, !overF()],
    ['灌浆状态', P.grout === 'leak' ? '漏灌 ⚠' : '饱满 ✓', P.grout === 'leak'],
    ['吊装顺序', `${P.sort.length}/6${P.sortDone ? ' 全对 ✓' : ''}`, P.sort.length > 0 && !P.sortDone],
    ['临时斜撑', P.sort.length >= 4 ? '已装 ✓' : '未装', P.sort.length >= 3 && P.sort.length < 4],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在灌浆告警——饱满度 g 提到 ≥67% 使 F≥60kN，漏灌须返工补灌（教学口径）。' : '吊装窗口正常——灌浆与顺序均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.g = SPEC.gNom; P.grout = 'full';
  P.sort = []; P.sortDone = false;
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
  front: { pos: [0.8, 2.2, 8.0], tgt: [0.5, 1.4, 0] },
  side: { pos: [7.4, 2.4, 1.4], tgt: [0.6, 1.3, 0] },
  left: { pos: [-5.6, 2.4, 2.6], tgt: [-0.8, 1.3, 0.2] },
  right: { pos: [6.4, 2.6, -2.2], tgt: [0.8, 1.2, 0] },
  top: { pos: [0.6, 8.0, 0.8], tgt: [0.5, 0.3, 0] },
  near: { pos: [1.7, 1.8, 3.0], tgt: [0.5, 1.3, 0.2] },
  far: { pos: [-6.8, 4.6, 8.4], tgt: [0.5, 1.1, 0] },
  'panel-near': { pos: [2.2, 2.4, 2.6], tgt: [0.3, 1.6, 0] },
  'grout-near': { pos: [1.4, 1.3, 2.2], tgt: [0.3, 0.45, 0.3] },
  'brace-near': { pos: [2.8, 1.9, 2.3], tgt: [1.6, 1.3, 0.4] },
  'hook-near': { pos: [1.7, 3.9, 2.7], tgt: [0.3, 4.0, 0] },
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
  { q: '装配式墙板吊装的正确顺序是？', opts: ['摘钩→装斜撑→就位', '挂钩→起吊→就位→装临时斜撑→摘钩→灌浆', '灌浆→就位→挂钩', '就位→挂钩→灌浆→摘钩'], correct: 1, why: '六步铁序：斜撑必须装好才能摘钩——未撑先摘是高发事故源（本页排序分支双向演示）。' },
  { q: '本页教学式 F = g×0.9，锚固力达标线 60kN 对应饱满度 g 至少？', opts: ['40%', '67%（g≥67% 时 F≥60kN）', '80%', '90%'], correct: 1, why: '60÷0.9≈66.7%——饱满度不足 67% 锚固不达标（本页 g 滑块与 F 联动演示，node 复算一致）。' },
  { q: '漏灌（套筒灌浆不饱满）的最大风险是？', opts: ['墙面不平', '套筒锚固不足——墙板连接失效有倒塌风险', '造价升高', '工期变短'], correct: 1, why: '套筒连接靠灌浆料握裹传力——漏灌即锚固打折，震动下可能失效（本页双向分支演示）。' },
  { q: '试吊的规范动作是？', opts: ['直接吊到位', '试吊离地 30cm 静停观察，确认平稳再正式起吊', '吊到最高再落下', '边转臂边起吊'], correct: 1, why: '试吊验证吊点受力与索具平衡——离地 30cm 静停是发现隐患的最后机会（教学口径）。' },
  { q: '吊装就位时下层预留钢筋的作用是？', opts: ['装饰露出', '插入墙板底部灌浆套筒形成连接——错位会剔凿返工', '接地防雷', '挂安全网'], correct: 1, why: '套筒灌浆连接=预留钢筋插进套筒+注浆握裹——就位对孔是灌浆质量的前提（教学口径）。' },
  { q: '临时斜支撑拆除的正确时机是？', opts: ['摘钩后立刻拆', '灌浆达标且上层结构形成可靠连接后，按方案拆除', '当天下班就拆', '墙板看起来稳了就拆'], correct: 1, why: '斜撑是摘钩后的唯一稳定措施——灌浆未达标拆除等于撤走支撑（教学口径）。' },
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
  title: '岗位与装配式认知',
  lesson: `<p>装配式吊装岗位（装配式建筑施工·教学参考口径）的核心：会<b>排序吊装、会算锚固力、会查灌浆、会守「未撑不摘钩」铁律</b>——「漏灌与错序」是本页两条安全主线。</p><p>工位布局：楼面（预留钢筋）+ 预制墙板（待吊平放）+ 塔机吊钩吊索 + 临时斜支撑 + 灌浆料。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['饱满度 g', 'g'], ['锚固力 F', 'f'], ['吊装进度', 's'], ['灌浆', 'gr'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('g', `${P.g.toFixed(0)} %`);
      hud.set('f', `${calcF().toFixed(1)} kN`);
      hud.set('s', `${P.sort.length}/6`);
      hud.set('gr', P.grout === 'leak' ? '漏灌 ⚠' : '饱满 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.8, 2.3, 8.2], tgt: [0.5, 1.4, 0] },
});
CHAPTERS.push({
  title: '墙板与连接节点',
  lesson: `<p>墙板连接三要素：<b>下层预留钢筋</b>（楼板伸出）→ <b>灌浆套筒</b>（墙板底部预埋，钢筋插入）→ <b>灌浆料</b>（压力注浆握裹传力）——「套筒灌浆连接」是装配式结构安全的命门。</p><p>墙板上还有<b>预埋吊点×4</b>供吊索连接；门窗洞在工厂一次成型。点选各部件看说明（教学口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['墙板', 'pl'], ['套筒', 'sl'], ['钢筋', 'rb'], ['灌浆', 'gr'],
    ]);
    c.appendChild(hud.el);
    hud.set('pl', '3×2.5m 教学板');
    hud.set('sl', '底部预埋×4');
    hud.set('rb', '对准插入');
    hud.set('gr', '饱满度定锚固');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '吊装八件套'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-3.6, 2.3, 4.0], tgt: [0.2, 1.2, 0.2] },
});
CHAPTERS.push({
  title: '吊装流程排序（双向）',
  lesson: `<p>吊装六步铁序：<b>①挂钩</b>（吊点检查）→ <b>②起吊</b>（试吊离地 30cm）→ <b>③就位</b>（对准套筒）→ <b>④装临时斜撑</b> → <b>⑤摘钩</b> → <b>⑥灌浆</b>。</p><p><b>双向演示</b>：先点「摘钩」→ 顺序告警（未装斜撑严禁摘钩！）；重置后按 ①→⑥ 依次点击 → 六步全对、墙板立起就位。错一步停一步，顺序就是安全（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkChips(SORT_SEQ.map((k) => [k, SORT_LABEL[k]]), '', (k) => { setSortStep(k); this._sync(); }));
    c.appendChild(mkWideBtn('重置流程', () => { resetSort(); this._sync(); }, false));
    const hud = hudCard([
      ['进度', 'pg'], ['当前步骤', 'cs'], ['斜撑', 'br'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pg', `${P.sort.length}/6`);
      hud.set('cs', P.sortDone ? '全对完成 ✓' : (P.sort.length ? SORT_LABEL[SORT_SEQ[P.sort.length - 1]] + ' ✓' : '待开始'));
      hud.set('br', P.sort.length >= 4 ? '已装 ✓' : '未装');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.4, 2.6, 3.6], tgt: [0.4, 1.6, 0.2] },
});
CHAPTERS.push({
  title: '灌浆饱满度-锚固力联动',
  lesson: `<p>教学式：<b>锚固力 F = g × 0.9（kN）</b>；达标线 <b>F ≥ 60 kN ⇔ g ≥ 67%</b>。</p><p>拖滑块看联动：g=80 → F=72kN 达标；g=50 → F=45kN 不达标；g=100 → F=90kW 满锚固——饱满度就是锚固力，验收核心指标（教学式演示，node 复算一致）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '灌浆饱满度 g', min: SPEC.gMin, max: SPEC.gMax, step: 5, value: P.g, unit: ' %', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ g: v }); this._sync(); } }));
    const hud = hudCard([
      ['饱满度 g', 'g'], ['锚固力 F', 'f'], ['判定', 'jd'], ['达标线', 'lm'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('g', `${P.g.toFixed(0)} %`);
      hud.set('f', `${calcF().toFixed(1)} kN`);
      hud.set('jd', overF() ? '达标 ✓' : '不足 ⚠');
      hud.set('lm', 'F ≥ 60 kN');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.6, 1.9, 3.2], tgt: [-2.6, 1.6, 0.85] },
});
CHAPTERS.push({
  title: '漏灌浆分支（双向）',
  lesson: `<p>漏灌 = 套筒灌浆不饱满/漏浆——锚固打折、墙板连接失效风险。本页演示：<b>注入漏灌 → 套筒变深褐+连接失效告警</b>。</p><p><b>双向演示</b>：点「注入漏灌」→ 告警+套筒变色；点「恢复满灌」→ 清警。真实工程漏灌要<b>返工补灌并全数检查该批套筒</b>——验收靠饱满度检测（预埋传感器/钻孔取芯，教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkChips([['full', '满灌（常态）'], ['leak', '注入漏灌']], P.grout === 'leak' ? 'leak' : 'full', (k) => { setGrout(k); this._sync(); }));
    c.appendChild(mkWideBtn('吊装工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['灌浆状态', 'gr'], ['套筒', 'sl'], ['锚固力', 'f'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('gr', P.grout === 'leak' ? '漏灌 ⚠' : '饱满 ✓');
      hud.set('sl', P.grout === 'leak' ? '深褐失锚 ⚠' : '金黄锚固 ✓');
      hud.set('f', `${calcF().toFixed(1)} kN`);
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.5, 1.4, 2.6], tgt: [0.3, 0.6, 0.3] },
});
CHAPTERS.push({
  title: '验收与质量要点',
  lesson: `<p>装配式验收要点（教学口径）：灌浆饱满度检测（每批抽检）、坐浆强度、斜撑拆除时机（灌浆达标+上层连接形成）、墙板垂直度（2m 靠尺）、外挂墙板防脱落锚栓复紧。</p><p>资料线：吊装记录+灌浆施工记录+影像留痕——「墙板连得牢不牢，资料先说得清」（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('吊装工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['饱满度', 'g'], ['锚固力', 'f'], ['顺序', 's'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('g', `${P.g.toFixed(0)} %`);
      hud.set('f', `${calcF().toFixed(1)} kN`);
      hud.set('s', `${P.sort.length}/6`);
      hud.set('st', P.grout === 'leak' ? '带告警 ⚠' : '正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.4, 2.8, 4.4], tgt: [0.8, 1.3, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：吊装顺序、锚固力计算、漏灌风险、试吊动作、预留钢筋作用、斜撑拆除时机。六题全对，装配式吊装岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('吊装工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || P.grout === 'leak' ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-7.2, 4.8, 8.6], tgt: [0.5, 1.1, 0] },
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
    const key = 'edulab-gjpf-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'panel-near', 'grout-near', 'brace-near', 'hook-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ g: 50 });
    if (i === 4) setGrout('leak');
    if (i === 5) { P.sort = ['hook', 'lift', 'place', 'brace']; applyParams(); }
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

window.__gjPrefabConstruction = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  setGrout,
  setSortStep,
  resetSort,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      g: P.g,
      f: calcF(),
      grout: P.grout,
      sortLen: P.sort.length,
      sortDone: P.sortDone,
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
  siteBuild();
  panelBuild();
  hookBuild();
  braceBuild();
  groutBuild();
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
  window.__gjPrefabConstruction.ready = true;
}

try {
  boot();
} catch (err) {
  console.error('[gj-prefab-construction] boot failed:', err);
}

window.addEventListener('resize', onResize);
