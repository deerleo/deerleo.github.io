/* EduLab · 工匠学院 lab-gj-solar-pv.js — 光伏电站运维三维互动实训（清洁能源方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为光伏电站重建）。
   培训依据：〈光伏电站运维〉教学参考口径，国家职业标准文本未入库（光伏发电相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为光伏电站运维通用词）；
     组件温度 Tc = T + G×0.03（℃，NOCT 教学简化：G=辐照度 W/m²，T=环境温度 ℃）；
     阵列功率 P = 10 × (G/1000) × (1 − 0.004×(Tc−25))（kW，10kW 阵列教学口径，温度每升 1℃ 损失 0.4%）；
     热斑效应分支双向：注入热斑 → 单片组件电池红热+告警（直流拉弧烧毁风险）/ 复原 → 清警；
     页面读数为教学口径演示值（非真实电站参数表）。
   教学核心：光伏电站（组件阵列/逆变器/汇流箱/气象站）+ 辐照-温度-功率联动 + 热斑可视化。
   教学参数：辐照度 G 200~1000 W/m²（标称 600）；环境温度 T 0~45 ℃（标称 25）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|array-near|inverter-near|weather-near|hotspot-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  gMin: 200, gMax: 1000, gNom: 600,   // 辐照度 W/m²（标称 600）
  tMin: 0, tMax: 45, tNom: 25,         // 环境温度 ℃（标称 25）
  p0: 10,                               // 阵列标称功率 kW（教学口径）
};

const P = { g: SPEC.gNom, t: SPEC.tNom, hotspot: false };
const state = { alarm: null };

// 组件温度（教学式）：Tc = T + G×0.03（NOCT 简化）
const calcTc = () => +(P.t + P.g * 0.03).toFixed(1);
// 阵列功率（教学式）：P = 10 × (G/1000) × (1 − 0.004×(Tc−25))（kW）
const calcP = () => +(SPEC.p0 * (P.g / 1000) * (1 - 0.004 * (calcTc() - 25))).toFixed(2);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 光伏电站。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  panelCell: () => new THREE.MeshStandardMaterial({ color: 0x10233c, roughness: 0.15, metalness: 0.5 }),
  panelCellHot: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.3, emissive: 0x8a1a08, emissiveIntensity: 1.1 });
    m.userData.keepEmissive = true;
    return m;
  },
  frame: () => stdMat(0x9aa2ab, 0.4, 0.6),
  bracket: () => stdMat(0x565d64, 0.5, 0.5),
  inverter: () => stdMat(0xdfe3e8, 0.5, 0.25),
  inverterD: () => stdMat(0x2b3238, 0.5, 0.4),
  combiner: () => stdMat(0xd8b53a, 0.5, 0.3),
  pole: () => stdMat(0x565d64, 0.5, 0.6),
  sensorHead: () => stdMat(0x37c46f, 0.4, 0.1),
  weather: () => stdMat(0x2b3238, 0.45, 0.5),
  grass: () => stdMat(0x7a9a6a, 0.9, 0.0),
  dcLine: () => stdMat(0xd8453a, 0.5, 0.2),
  acLine: () => stdMat(0x3a6a9f, 0.5, 0.2),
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
  { key: 'array', name: '光伏组件阵列', anchor: [-1.2, 1.3, 0], desc: '光伏组件阵列：两排共 8 片组件，倾斜安装朝南——组件把光能变直流电；本页 10kW 阵列教学口径（真实电站百万瓦级）。' },
  { key: 'hotcell', name: '热斑组件（隐患件）', anchor: [1.5, 1.5, 0.7], desc: '热斑组件：局部被遮挡或电池片故障时电流内耗发热——红热区域会烧毁背板甚至引发直流拉弧（本页分支演示件）。' },
  { key: 'bracket', name: '支架基础', anchor: [-1.2, 0.35, 0], desc: '支架基础：预制桩+倾斜支架，倾角按当地纬度定——基础松动会让组件受风掀翻（巡检要点，教学口径）。' },
  { key: 'combiner', name: '汇流箱', anchor: [1.9, 1.5, 0], desc: '汇流箱：把多串组件直流并联汇流、配熔断与防雷——箱内接点松动是直流拉弧高发点（教学口径）。' },
  { key: 'inverter', name: '逆变器', anchor: [3.0, 1.0, -0.5], desc: '逆变器：把组件直流电变成交流电并网——直流输入/交流输出/散热风扇是运维三查点；本页白色柜体即逆变器。' },
  { key: 'weather', name: '气象站', anchor: [3.2, 1.8, 1.3], desc: '气象站：辐照表/风速仪/温度计——辐照度 G 与温度 T 是本页功率计算的两个输入（教学演示）。' },
  { key: 'dcline', name: '直流线缆', anchor: [2.2, 0.9, 0.4], desc: '直流线缆：组件→汇流箱→逆变器——直流侧永远带电，运维先断汇流箱开关再操作（安全红线，教学口径）。' },
  { key: 'screen', name: '电站监控屏', anchor: [4.0, 1.5, 0.4], desc: '电站监控屏：辐照度 G / 环温 T / 组件温度 Tc / 阵列功率 P 实时显示——热斑告警红字在此提示（教学口径）。' },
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
station.name = 'solar-pv';

let hotCellMesh = null;  // 热斑电池片
let screenMesh = null;   // 电站监控屏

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

function arrayBuild() {
  const g = partGroup(station, 'array');
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 4; i++) {
      const x = -2.4 + i * 1.3;
      const z = row === 0 ? -0.7 : 0.7;
      const panel = mesh(box(1.1, 0.06, 0.75), CM.panelCell(), { r: [0.42, 0, 0], p: [x, 1.35, z], cast: true, name: 'part-array' });
      g.add(panel);
      g.add(mesh(box(1.16, 0.04, 0.8), CM.frame(), { r: [0.42, 0, 0], p: [x, 1.33, z], cast: true, name: 'part-array' }));
      // 支腿
      g.add(mesh(cyl(0.04, 0.04, row === 0 ? 1.0 : 0.8, 8), CM.bracket(), { p: [x - 0.45, row === 0 ? 0.5 : 0.4, z - 0.28], cast: true, name: 'part-bracket' }));
      g.add(mesh(cyl(0.04, 0.04, 0.55, 8), CM.bracket(), { p: [x + 0.45, 0.28, z + 0.3], cast: true, name: 'part-bracket' }));
    }
  }
  // 草坪底色
  g.add(mesh(box(11, 0.06, 8), CM.grass(), { p: [0, -0.2, 0], recv: true, name: 'part-none' }));
}

function hotBuild() {
  const g = partGroup(station, 'hotcell');
  hotCellMesh = mesh(box(0.5, 0.05, 0.34), CM.panelCellHot(), { r: [0.42, 0, 0], p: [1.5, 1.4, 0.72], name: 'part-hotcell' });
  hotCellMesh.visible = false;
  g.add(hotCellMesh);
}

function inverterBuild() {
  const g = partGroup(station, 'inverter');
  g.add(mesh(box(0.9, 1.6, 0.6), CM.inverter(), { p: [3.0, 0.8, -0.5], cast: true, name: 'part-inverter' }));
  g.add(mesh(box(0.94, 0.12, 0.64), CM.inverterD(), { p: [3.0, 1.62, -0.5], cast: true, name: 'part-inverter' }));
  g.add(mesh(box(0.4, 0.5, 0.05), CM.inverterD(), { r: [0, 0.5, 0], p: [2.72, 0.9, -0.14], name: 'part-inverter' }));
  g.add(mesh(box(0.3, 0.1, 0.06), CM.handle(), { r: [0, 0.5, 0], p: [2.72, 0.6, -0.14], name: 'part-inverter' }));
  // 散热格栅
  for (const y of [1.15, 1.3, 1.45]) {
    g.add(mesh(box(0.92, 0.04, 0.05), CM.inverterD(), { p: [3.0, y, -0.17], name: 'part-inverter' }));
  }
}

function combinerBuild() {
  const g = partGroup(station, 'combiner');
  g.add(mesh(box(0.36, 0.5, 0.2), CM.combiner(), { p: [1.9, 1.5, 0], cast: true, name: 'part-combiner' }));
  g.add(mesh(cyl(0.05, 0.05, 1.3, 10), CM.pole(), { p: [1.9, 0.65, 0], cast: true, name: 'part-combiner' }));
  // 直流桥架（组件→汇流箱→逆变器）
  const gD = partGroup(station, 'dcline');
  const c1 = new THREE.CatmullRomCurve3([new THREE.Vector3(1.9, 1.28, 0.1), new THREE.Vector3(1.9, 0.6, 0.15), new THREE.Vector3(2.4, 0.35, -0.2), new THREE.Vector3(2.75, 0.5, -0.35)]);
  gD.add(mesh(new THREE.TubeGeometry(c1, 20, 0.035, 8, false), CM.dcLine(), { name: 'part-dcline' }));
  const c2 = new THREE.CatmullRomCurve3([new THREE.Vector3(2.1, 1.7, 0.05), new THREE.Vector3(2.6, 1.75, -0.2), new THREE.Vector3(2.9, 1.6, -0.4)]);
  gD.add(mesh(new THREE.TubeGeometry(c2, 16, 0.03, 8, false), CM.acLine(), { name: 'part-dcline' }));
}

function weatherBuild() {
  const g = partGroup(station, 'weather');
  g.add(mesh(cyl(0.04, 0.05, 2.0, 10), CM.pole(), { p: [3.2, 1.0, 1.3], cast: true, name: 'part-weather' }));
  g.add(mesh(box(0.18, 0.1, 0.18), CM.sensorHead(), { p: [3.2, 2.05, 1.3], cast: true, name: 'part-weather' }));
  for (const a of [0.8, 2.4, 4.0, 5.6]) {
    g.add(mesh(box(0.16, 0.02, 0.04), CM.weather(), { r: [0, a, 0.4], p: [3.2, 2.25, 1.3], name: 'part-weather' }));
  }
  g.add(mesh(box(0.14, 0.2, 0.14), CM.weather(), { p: [3.2, 1.75, 1.3], cast: true, name: 'part-weather' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.54, 0.44, 0.04), CM.screenFace(), { r: [0, -0.5, 0], p: [4.02, 1.5, 0.42], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.62, 0.52, 0.06), CM.panel(), { r: [0, -0.5, 0], p: [4.06, 1.48, 0.38], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.1, 1.0, 0.1), CM.pole(), { p: [4.1, 0.85, 0.3], cast: true, name: 'part-screen' }));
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
  ctx.fillText(`辐照度 G = ${P.g.toFixed(0)} W/m²`, 26, 58);
  ctx.fillText(`环温 T = ${P.t.toFixed(0)} ℃ · Tc = ${calcTc().toFixed(1)} ℃`, 26, 108);
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 38px sans-serif';
  ctx.fillText(`阵列功率 P = ${calcP().toFixed(2)} kW`, 26, 168);
  ctx.fillStyle = P.hotspot ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(P.hotspot ? '热斑效应 ⚠ 红热告警' : '组件状态 正常 ✓', 26, 226);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText('P = 10×(G/1000)×(1−0.004×(Tc−25)) kW 教学式', 26, 280);
  ctx.fillText('Tc = T + 0.03G（NOCT 教学简化）', 26, 324);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText('热斑告警', 330, 226);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  if (hotCellMesh) hotCellMesh.visible = P.hotspot;
}

function stepAnim(dt) {
  // 无持续动画；预留
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 热斑效应分支（双向） */
function setHotspot(v) {
  if (P.hotspot === v) return;
  P.hotspot = v;
  if (v) {
    setAlarm('热斑效应告警：单片组件电池红热（遮挡/电池片故障电流内耗）——直流拉弧与烧毁背板风险，立即排查该串（教学口径）');
  } else {
    clearAlarm();
    toast('✓ 热斑消除：组件温度恢复正常——继续发电', 'ok', 3200);
  }
  applyParams();
}

function checkEval() {
  const bad = P.hotspot;
  showEval('电站工况复核（教学口径）', [
    ['辐照度 G', `${P.g.toFixed(0)} W/m²`, false],
    ['环境温度 T', `${P.t.toFixed(0)} ℃`, false],
    ['组件温度 Tc', `${calcTc().toFixed(1)} ℃`, calcTc() > 60],
    ['阵列功率 P', `${calcP().toFixed(2)} kW`, false],
    ['逆变器 / 汇流箱', '运行 ✓（教学演示）', false],
    ['热斑效应', P.hotspot ? '红热 ⚠' : '无 ✓', P.hotspot],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在热斑告警——该串组件须排查遮挡与电池片故障（直流侧先断汇流箱开关，安全红线）。' : '电站窗口正常——辐照/温度/功率均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.g = SPEC.gNom; P.t = SPEC.tNom; P.hotspot = false;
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
  front: { pos: [0.4, 2.2, 8.2], tgt: [0.4, 1.1, 0] },
  side: { pos: [8.4, 2.4, 2.4], tgt: [1.6, 1.1, 0] },
  left: { pos: [-6.4, 2.6, 2.4], tgt: [-1.4, 1.2, 0] },
  right: { pos: [7.4, 3.0, -2.6], tgt: [1.8, 1.0, 0] },
  top: { pos: [0.6, 8.5, 0.9], tgt: [0.4, 0.3, 0] },
  near: { pos: [1.6, 1.9, 2.6], tgt: [0.6, 1.3, 0.3] },
  far: { pos: [-6.6, 4.4, 8.6], tgt: [1.0, 0.9, 0] },
  'array-near': { pos: [0.2, 2.0, 2.2], tgt: [-1.2, 1.35, -0.4] },
  'inverter-near': { pos: [2.2, 1.4, 0.7], tgt: [3.0, 0.9, -0.5] },
  'weather-near': { pos: [2.3, 2.0, 2.3], tgt: [3.2, 1.9, 1.3] },
  'hotspot-near': { pos: [1.7, 1.9, 1.85], tgt: [0.9, 1.42, 0.6] },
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
  { q: '组件温度 Tc = T + 0.03G，G=600、T=25℃ 时 Tc 是？', opts: ['25 ℃', '43 ℃——辐照让组件比环境热得多', '600 ℃', '18 ℃'], correct: 1, why: 'Tc = 25 + 600×0.03 = 43℃——太阳晒着的时候组件远比环境温度高（NOCT 教学简化，本页联动）。' },
  { q: '本页教学式 P = 10×(G/1000)×(1−0.004×(Tc−25))，温度每升 1℃ 功率损失约？', opts: ['0.04%', '0.4%', '4%', '40%'], correct: 1, why: '温度系数 −0.004/℃（教学口径）——组件越热发电越少，所以「凉快晴天」比「酷热晴天」发电量更高（教学式演示）。' },
  { q: '热斑效应的直接危害是？', opts: ['发电变多', '局部电流内耗发热——烧毁背板甚至引发直流拉弧', '组件变色好看', '降低组件温度'], correct: 1, why: '被遮挡或故障的电池片在串电流下变成「耗电器」——红热点会烧背板、引拉弧（本页分支演示）。' },
  { q: '运维人员要操作汇流箱内的开关/熔断器，安全红线是？', opts: ['戴墨镜操作', '先断汇流箱开关再操作——直流侧永远带电', '雨天作业更快', '徒手拔线'], correct: 1, why: '直流侧只要见光就带电——先断隔离再作业是光伏运维安全红线（本页直流线缆点选说明同口径）。' },
  { q: '逆变器的作用是？', opts: ['把交流变直流', '把组件直流电变成交流电并网', '储存电能', '跟踪太阳'], correct: 1, why: '组件发的是直流、电网要交流——逆变器是直流→交流的转换与并网保护核心（教学口径）。' },
  { q: '下列哪种天气组合发电量最高？', opts: ['酷热晴天 45℃', '凉爽晴天 15℃ 且辐照充足', '阴雨天', '沙尘暴天'], correct: 1, why: '辐照度要高、组件温度要低——凉爽晴天两项兼得（本页 G 与 T 双滑块的教学落点）。' },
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
  title: '岗位与光伏运维认知',
  lesson: `<p>光伏运维岗位（光伏发电·教学参考口径）的核心：会<b>读辐照、会算功率、会查热斑、会守直流安全红线</b>——「热斑与拉弧」是本页安全主线。</p><p>电站布局：组件阵列（2×4 片）→ 直流线缆 → 汇流箱 → 逆变器 → 并网；气象站提供 G 与 T 两个输入。<b>本页读数均为教学口径演示（10kW 阵列）</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['辐照度 G', 'g'], ['环温 T', 't'], ['组件温度', 'tc'], ['阵列功率', 'p'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('g', `${P.g.toFixed(0)} W/m²`);
      hud.set('t', `${P.t.toFixed(0)} ℃`);
      hud.set('tc', `${calcTc().toFixed(1)} ℃`);
      hud.set('p', `${calcP().toFixed(2)} kW`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.4, 2.3, 8.4], tgt: [0.4, 1.1, 0] },
});
CHAPTERS.push({
  title: '电站结构与部件',
  lesson: `<p>直流链：<b>组件阵列</b>（光→直流）→ <b>汇流箱</b>（多串并联+熔断防雷）→ <b>逆变器</b>（直流→交流并网）→ 电网；<b>气象站</b>提供辐照度与温度两个监测输入。</p><p>结构要点（教学口径）：组件倾角按纬度定、支架基础防风掀、直流线缆走桥架——每个部件都有对应的巡检项。点选各部件看说明。</p>`,
  mount(c) {
    const hud = hudCard([
      ['阵列', 'ar'], ['汇流箱', 'cb'], ['逆变器', 'iv'], ['气象站', 'ws'],
    ]);
    c.appendChild(hud.el);
    hud.set('ar', '2×4 片·倾角朝南');
    hud.set('cb', '并联汇流+防雷');
    hud.set('iv', '直流→交流并网');
    hud.set('ws', '辐照/风速/温度');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '电站七部件'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-4.2, 2.6, 4.4], tgt: [0.6, 1.1, 0] },
});
CHAPTERS.push({
  title: '光伏发电原理',
  lesson: `<p>光电效应链：<b>光子打在电池片 → 激发电子空穴对 → PN 结内建电场分离电荷 → 直流电输出</b>——辐照度 G 越高、激发的载流子越多，发电越多。</p><p>但温度升高会让开路电压下降——「辐照是朋友、高温是对手」：本页两滑块正是这对矛盾的 Inputs（教学口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['光电转换', 'pv'], ['载流子', 'cl'], ['温度损失', 'tl'], ['倾角', 'ang'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pv', '光子→直流');
      hud.set('cl', 'G 越大越多');
      hud.set('tl', `Tc−25=${(calcTc() - 25).toFixed(1)}℃×0.4%`);
      hud.set('ang', '按纬度定（教学口径）');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.6, 2.2, 3.2], tgt: [-0.4, 1.3, -0.2] },
});
CHAPTERS.push({
  title: '辐照-温度-功率联动',
  lesson: `<p>教学式：<b>Tc = T + 0.03G</b>；<b>P = 10×(G/1000)×(1−0.004×(Tc−25)) kW</b>。</p><p>拖滑块看联动：G600/T25 → Tc43℃、P5.57kW；G1000/T25 → Tc55℃、P8.80kW（辐照翻倍功率不到 2 倍——被高温吃掉一块）；G200/T0 → Tc6℃、P2.15kW（凉爽时温度损失为负增益）（教学式演示，node 复算一致）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '辐照度 G', min: SPEC.gMin, max: SPEC.gMax, step: 50, value: P.g, unit: ' W/m²', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ g: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '环境温度 T', min: SPEC.tMin, max: SPEC.tMax, step: 5, value: P.t, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ t: v }); this._sync(); } }));
    const hud = hudCard([
      ['G / T', 'gt'], ['组件温度 Tc', 'tc'], ['功率 P', 'p'], ['温度损失', 'tl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('gt', `${P.g.toFixed(0)} W/m² / ${P.t.toFixed(0)} ℃`);
      hud.set('tc', `${calcTc().toFixed(1)} ℃`);
      hud.set('p', `${calcP().toFixed(2)} kW`);
      hud.set('tl', `${(0.004 * (calcTc() - 25) * 100).toFixed(1)} %`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.0, 1.9, 2.0], tgt: [3.95, 1.45, 0.4] },
});
CHAPTERS.push({
  title: '热斑效应分支（双向）',
  lesson: `<p>热斑 = 单片电池被遮挡或故障后，在串电流下变成发热电阻——本页演示：<b>注入热斑 → 该片组件电池红热+告警</b>。</p><p><b>双向演示</b>：点「注入热斑」→ 第三排组件单片红热亮起+告警（拉弧烧毁风险）；点「消除热斑」→ 清警恢复。运维处置（教学口径）：先断该串汇流开关，再排查遮挡物/电池片故障——直流安全红线先行。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '无热斑（常态）'], ['hot', '注入热斑']], P.hotspot ? 'hot' : 'ok', (k) => { setHotspot(k === 'hot'); this._sync(); }));
    c.appendChild(mkWideBtn('电站工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['热斑', 'hs'], ['红热片', 'hc'], ['处置', 'cz'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('hs', P.hotspot ? '红热 ⚠' : '无 ✓');
      hud.set('hc', P.hotspot ? '第 3 排组件单片' : '—');
      hud.set('cz', P.hotspot ? '先断汇流再排查 ⚠' : '正常巡检');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.4, 1.9, 2.2], tgt: [1.5, 1.4, 0.6] },
});
CHAPTERS.push({
  title: '运维要点',
  lesson: `<p>光伏运维清单（教学口径）：组件清洁（灰尘损失可达 5%+）、热斑红外普查（无人机红外测温）、支架紧固与防风、汇流箱接点红外测温（拉弧预警）、逆变器散热与告警日志。</p><p>安全红线复述：直流侧见光带电——任何检修先断汇流开关、验电、挂牌（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('电站工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['功率 P', 'p'], ['辐照 G', 'g'], ['热斑', 'hs'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('p', `${calcP().toFixed(2)} kW`);
      hud.set('g', `${P.g.toFixed(0)} W/m²`);
      hud.set('hs', P.hotspot ? '红热 ⚠' : '无 ✓');
      hud.set('st', P.hotspot ? '带告警 ⚠' : '正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.6, 2.4, 4.0], tgt: [1.6, 1.1, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：组件温度计算、温度系数、热斑危害、直流安全红线、逆变器作用、最佳发电天气。六题全对，光伏运维岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('电站工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || P.hotspot ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-7.0, 4.6, 8.8], tgt: [1.0, 0.9, 0] },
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
    const key = 'edulab-gjsp-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'array-near', 'inverter-near', 'weather-near', 'hotspot-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ g: 1000, t: 25 });
    if (i === 4) setHotspot(true);
    if (i === 5) setLine({ g: 200, t: 0 });
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    if (SHOT === 'hotspot-near') setHotspot(true);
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

window.__gjSolarPv = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  setHotspot,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      g: P.g, t: P.t,
      tc: calcTc(), p: calcP(),
      hotspot: P.hotspot,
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
  arrayBuild();
  hotBuild();
  inverterBuild();
  combinerBuild();
  weatherBuild();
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
  window.__gjSolarPv.ready = true;
}

try {
  boot();
} catch (err) {
  console.error('[gj-solar-pv] boot failed:', err);
}

window.addEventListener('resize', onResize);
