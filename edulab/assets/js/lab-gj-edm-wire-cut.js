/* EduLab · 工匠学院 lab-gj-edm-wire-cut.js — 慢走丝线切割三维互动实训（数控加工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为慢走丝机床重建）。
   培训依据：〈电火花线切割加工〉教学参考口径，国家职业标准文本未入库（电切削工相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为电火花线切割加工通用词）；
     表面粗糙度 Ra = 0.6 + 0.10×Ip + 0.08×Ton（µm，教学式）；
     切割速度 V = 40 + 6×Ip + 8×Ton（mm²/min，教学式——放电能量越大蚀除越快）；断面 30×20mm → t = 600/V（min）；
     断丝保护分支双向：Ton > 10µs（单脉冲放电能量过大）→ 断丝告警+停机保护 / 回窗 → 清警恢复；
     页面读数为教学口径演示值（非真实机床参数表）。
   教学核心：慢走丝机床（床身/立柱/丝筒/线架悬臂/上导轮/下导轮/工作液槽/工作台/工件剖视/脉冲电源屏）+
     放电蚀除粒子动画 + 丝筒旋转与走丝 + 切缝随进度生长 + 脉冲参数联动。
   教学参数：脉冲峰值电流 Ip 4~16 A（标称 8）；脉冲宽度 Ton 2~12 µs（标称 4）；断丝教学阈值 Ton ≤ 10µs。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|wire-near|tank-near|spool-near|workpiece-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  ipMin: 4, ipMax: 16, ipNom: 8,      // 脉冲峰值电流 A（标称 8）
  tonMin: 2, tonMax: 12, tonNom: 4,   // 脉冲宽度 µs（标称 4）
  tonLimit: 10,                       // 断丝教学阈值 µs
  section: 600,                       // 教学断面 30×20 = 600 mm²
};

const P = { ip: SPEC.ipNom, ton: SPEC.tonNom, cut: 0, run: false, broken: false };
const state = { alarm: null };

// 表面粗糙度（教学式）：Ra = 0.6 + 0.10×Ip + 0.08×Ton（µm）
const calcRa = () => +(0.6 + 0.10 * P.ip + 0.08 * P.ton).toFixed(2);
// 切割速度（教学式）：V = 40 + 6×Ip + 8×Ton（mm²/min）——放电能量越大蚀除越快
const calcV = () => Math.round(40 + 6 * P.ip + 8 * P.ton);
// 切割时间：t = 断面 ÷ V（min）
const calcT = () => +(SPEC.section / calcV()).toFixed(2);
// 断丝风险判定（教学口径：单脉冲能量过大）
const overTon = () => P.ton > SPEC.tonLimit;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 慢走丝机床。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  panel: () => stdMat(0xe8e4d8, 0.6, 0.1),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  work: () => stdMat(0x9aa2ab, 0.45, 0.5),
  brass: () => stdMat(0xc9a24a, 0.35, 0.7),
  tank: () => new THREE.MeshStandardMaterial({ color: 0x9fc4d0, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.28 }),
  liquid: () => new THREE.MeshStandardMaterial({ color: 0x3a8a96, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.3 }),
  kerf: () => stdMat(0x14181c, 0.9, 0.05),
  spark: () => new THREE.MeshStandardMaterial({ color: 0xffc14a, roughness: 0.3, emissive: 0xff8a1e, emissiveIntensity: 2.2 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  dial: () => stdMat(0x2b3238, 0.5, 0.5),
  handle: () => stdMat(0x37c46f, 0.4, 0.1),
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
  { key: 'spool', name: '丝筒（走丝机构）', anchor: [-1.1, 2.6, -0.55], desc: '丝筒：恒速旋转收放电极丝，新丝不断从丝筒走出经过加工区——慢走丝「单向走丝、用完即弃」是加工精度高的根本原因（丝速约 1~12 m/min 教学口径）。' },
  { key: 'arm', name: '线架悬臂（上导轮座）', anchor: [-0.45, 2.0, 0], desc: '线架悬臂：从立柱伸出托住上导轮，与工作台面共同决定电极丝的空间位置——悬臂刚性影响切割精度，检查时看悬臂是否松动。' },
  { key: 'guideU', name: '上导轮', anchor: [0, 1.9, 0], desc: '上导轮：精确定向电极丝的上端——导轮 V 形槽磨损会让丝抖动、切缝变宽，是精度巡检的重点件。' },
  { key: 'guideL', name: '下导轮', anchor: [0, 0.35, 0], desc: '下导轮：托住电极丝下端并引入走丝回路——下导轮浸在工作液中，磨损同样造成丝路漂移（教学口径）。' },
  { key: 'wire', name: '电极丝（黄铜丝）', anchor: [0, 1.15, 0], desc: '电极丝（常用黄铜丝 φ0.2~0.25mm 教学口径）：放电的「刀具」，本身不接触工件——丝与工件间保持微小放电间隙，靠脉冲放电蚀除金属。' },
  { key: 'work', name: '工件（钢板剖视）', anchor: [0, 0.78, 0], desc: '工件：固定在工作台上随 X-Y 轴进给——本页演示切缝沿进给方向逐渐生长，断丝保护时加工暂停、切缝停在此处。' },
  { key: 'tank', name: '工作液槽', anchor: [0, 0.42, 0.55], desc: '工作液槽（去离子水·慢走丝口径）：排除电蚀产物、冷却丝与工件、压缩放电通道——液面须淹没工件下缘，脏污后及时更换。' },
  { key: 'table', name: '工作台（X-Y 坐标台）', anchor: [0, 0.62, 0], desc: '工作台：伺服驱动按轨迹进给——切割速度 V 由台面进给与脉冲参数共同决定，本页教学式 V = 180 − 6×Ip − 8×Ton。' },
  { key: 'screen', name: '脉冲电源屏', anchor: [-0.8, 1.5, -0.2], desc: '脉冲电源屏：设定脉冲峰值电流 Ip 与脉冲宽度 Ton——两参数决定单脉冲放电能量，直接影响表面粗糙度 Ra 与断丝风险（本页联动教学）。' },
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
station.name = 'edm-wire-cut';

let spoolGroup = null;   // 丝筒（旋转）
let wireMesh = null;     // 电极丝
let kerfMesh = null;     // 切缝（随进度生长）
let screenMesh = null;   // 脉冲电源屏
let sparks = [];         // 放电火花粒子
let bubbles = [];        // 工作液气泡
let sparkT = [0, 0.37, 0.71, 0.11, 0.55, 0.9];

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
  // 床身
  station.add(mesh(box(3.0, 0.5, 2.0), CM.bedIron(), { p: [0, 0.25, 0], cast: true, recv: true, name: 'part-table' }));
  station.add(mesh(box(2.7, 0.1, 1.75), CM.steelD(), { p: [0, 0.53, 0], name: 'part-table' }));
  // 立柱
  station.add(mesh(box(0.55, 2.3, 0.6), CM.shell(), { p: [-1.1, 1.45, -0.55], cast: true, name: 'part-arm' }));
  station.add(mesh(box(0.65, 0.12, 0.7), CM.steelD(), { p: [-1.1, 2.66, -0.55], name: 'part-arm' }));
}

function spoolBuild() {
  const g = partGroup(station, 'spool');
  spoolGroup = new THREE.Group();
  spoolGroup.position.set(-1.1, 2.94, -0.55);
  spoolGroup.add(mesh(cyl(0.2, 0.2, 0.3, 24), CM.steel(), { r: [Math.PI / 2, 0, 0], cast: true, name: 'part-spool' }));
  spoolGroup.add(mesh(cyl(0.27, 0.27, 0.03, 24), CM.steelD(), { r: [Math.PI / 2, 0, 0], p: [0, 0, 0.17], name: 'part-spool' }));
  spoolGroup.add(mesh(cyl(0.27, 0.27, 0.03, 24), CM.steelD(), { r: [Math.PI / 2, 0, 0], p: [0, 0, -0.17], name: 'part-spool' }));
  g.add(spoolGroup);
  // 丝筒支座与传动罩
  g.add(mesh(box(0.4, 0.22, 0.44), CM.steelD(), { p: [-1.1, 2.44, -0.55], cast: true, name: 'part-spool' }));
  // 走丝导路（丝从丝筒引出到上导轮，Tube 沿曲线）
  const feed = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.1, 2.92, -0.55), new THREE.Vector3(-0.6, 2.3, -0.22), new THREE.Vector3(0, 1.94, 0)]);
  g.add(mesh(new THREE.TubeGeometry(feed, 24, 0.008, 6, false), CM.brass(), { name: 'part-wire' }));
}

function armBuild() {
  const g = partGroup(station, 'arm');
  g.add(mesh(box(1.5, 0.14, 0.24), CM.shell(), { p: [-0.42, 2.05, 0], cast: true, name: 'part-arm' }));
  g.add(mesh(box(0.1, 0.5, 0.1), CM.steelD(), { p: [-1.05, 1.85, 0], name: 'part-arm' }));
  // 张力配重块示意（贴立柱侧面，避开屏面）
  g.add(mesh(box(0.16, 0.24, 0.16), CM.steelD(), { p: [-1.28, 1.68, 0.1], cast: true, name: 'part-arm' }));
}

function guideUBuild() {
  const g = partGroup(station, 'guideU');
  g.add(mesh(box(0.14, 0.2, 0.18), CM.dial(), { p: [0, 1.92, 0], cast: true, name: 'part-guideU' }));
  g.add(mesh(cyl(0.055, 0.055, 0.06, 16), CM.steel(), { r: [Math.PI / 2, 0, 0], p: [0, 1.9, 0], name: 'part-guideU' }));
  g.add(mesh(box(0.03, 0.03, 0.05), CM.handle(), { p: [0.05, 1.99, 0], name: 'part-guideU' }));
}

function guideLBuild() {
  const g = partGroup(station, 'guideL');
  g.add(mesh(box(0.18, 0.16, 0.2), CM.dial(), { p: [0, 0.36, 0], name: 'part-guideL' }));
  g.add(mesh(cyl(0.05, 0.05, 0.055, 16), CM.steel(), { r: [Math.PI / 2, 0, 0], p: [0, 0.35, 0], name: 'part-guideL' }));
}

function wireBuild() {
  const g = partGroup(station, 'wire');
  wireMesh = mesh(cyl(0.006, 0.006, 1.55, 8), CM.brass(), { p: [0, 1.125, 0], name: 'part-wire' });
  g.add(wireMesh);
}

function tableBuild() {
  const g = partGroup(station, 'table');
  g.add(mesh(box(1.0, 0.08, 0.7), CM.steelD(), { p: [0, 0.62, 0], cast: true, recv: true, name: 'part-table' }));
  g.add(mesh(box(0.9, 0.02, 0.6), CM.steel(), { p: [0, 0.67, 0], name: 'part-table' }));
  // X-Y 拖板
  g.add(mesh(box(1.3, 0.06, 0.95), CM.bedIron(), { p: [0, 0.55, 0], name: 'part-table' }));
}

function workBuild() {
  const g = partGroup(station, 'work');
  g.add(mesh(box(0.5, 0.24, 0.35), CM.work(), { p: [0, 0.8, 0], cast: true, name: 'part-work' }));
  kerfMesh = mesh(box(0.014, 0.245, 0.352), CM.kerf(), { p: [0, 0.8, 0], name: 'part-work' });
  kerfMesh.scale.z = 0.01;
  g.add(kerfMesh);
  // 压板螺栓
  g.add(mesh(box(0.1, 0.03, 0.12), CM.steelD(), { p: [-0.24, 0.935, 0.1], name: 'part-work' }));
  g.add(mesh(box(0.1, 0.03, 0.12), CM.steelD(), { p: [0.24, 0.935, -0.1], name: 'part-work' }));
}

function tankBuild() {
  const g = partGroup(station, 'tank');
  const t = CM.tank();
  g.add(mesh(box(1.6, 0.02, 1.2), t, { p: [0, 0.25, 0], name: 'part-tank' }));
  g.add(mesh(box(1.6, 0.36, 0.03), t, { p: [0, 0.44, 0.585], name: 'part-tank' }));
  g.add(mesh(box(1.6, 0.36, 0.03), t, { p: [0, 0.44, -0.585], name: 'part-tank' }));
  g.add(mesh(box(0.03, 0.36, 1.2), t, { p: [0.785, 0.44, 0], name: 'part-tank' }));
  g.add(mesh(box(0.03, 0.36, 1.2), t, { p: [-0.785, 0.44, 0], name: 'part-tank' }));
  const lq = CM.liquid();
  g.add(mesh(box(1.5, 0.3, 1.1), lq, { p: [0, 0.42, 0], name: 'part-tank' }));
  // 液面工作灯带
  g.add(mesh(box(1.5, 0.015, 1.1), new THREE.MeshStandardMaterial({ color: 0x6fd8cc, roughness: 0.2, emissive: 0x0d4a42, emissiveIntensity: 0.6 }), { p: [0, 0.575, 0], name: 'part-tank' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.52, 0.42, 0.04), CM.screenFace(), { r: [0, 0.5, 0], p: [-0.78, 1.55, -0.2], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.6, 0.5, 0.06), CM.panel(), { r: [0, 0.5, 0], p: [-0.82, 1.53, -0.22], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.08, 0.08, 0.05), CM.handle(), { r: [0, 0.5, 0], p: [-0.62, 1.3, -0.16], name: 'part-screen' }));
}

function sparkBuild() {
  const g = partGroup(station, 'wire');
  for (let i = 0; i < 6; i++) {
    const s = mesh(new THREE.SphereGeometry(0.018 + (i % 3) * 0.006, 8, 6), CM.spark(), { name: 'part-wire' });
    s.visible = false;
    sparks.push(s);
    g.add(s);
  }
  const g2 = partGroup(station, 'tank');
  for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshStandardMaterial({ color: 0xbfe8e2, roughness: 0.1, transparent: true, opacity: 0.5 }), { name: 'part-tank' });
    b.visible = false;
    bubbles.push(b);
    g2.add(b);
  }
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
  ctx.fillText(`Ip = ${P.ip.toFixed(0)} A · Ton = ${P.ton.toFixed(0)} µs`, 26, 58);
  ctx.fillText(`Ra = ${calcRa().toFixed(2)} µm · V = ${calcV()}`, 26, 110);
  ctx.fillText(`t = ${calcT().toFixed(2)} min（30×20 断面）`, 26, 158);
  ctx.strokeStyle = '#3a5a72'; ctx.strokeRect(36, 190, 300, 60);
  ctx.fillStyle = '#35d8c8';
  const prog = Math.max(0.02, P.cut);
  ctx.fillRect(38, 192, 296 * prog, 56);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText(`切缝进度 ${(prog * 100).toFixed(0)}%`, 344, 230);
  ctx.fillStyle = P.broken ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(P.broken ? '断丝保护 ⚠ 停机' : '放电窗口 正常 ✓', 26, 330);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText(state.alarm.includes('断丝') ? '断丝风险告警' : '告警', 320, 330);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  if (kerfMesh) { kerfMesh.scale.z = Math.max(0.01, P.cut); kerfMesh.position.z = 0.175 - 0.175 * P.cut; }
}

function stepAnim(dt) {
  // 丝筒旋转 + 切缝进给
  if (P.run && !P.broken) {
    if (spoolGroup) spoolGroup.rotation.z += dt * 2.2;
    P.cut = Math.min(1, P.cut + dt * 0.045);
    if (P.cut >= 1 && !P._done) { P._done = true; P.run = false; toast('✓ 切割完成：30×20 断面走完——检验 Ra 与切缝宽度（教学演示）', 'ok', 3800); applyParams(); }
    applyParams();
  }
  // 放电火花（加工中闪烁）
  if (P.run && !P.broken) {
    for (let i = 0; i < sparks.length; i++) {
      sparkT[i] = (sparkT[i] + dt * (1.6 + i * 0.35)) % 1;
      sparks[i].position.set((Math.sin(i * 2.1) * 0.03), 0.8 + sparkT[i] * 0.16, (Math.cos(i * 1.7) * 0.03));
      sparks[i].visible = sparkT[i] < 0.75;
    }
    for (let i = 0; i < bubbles.length; i++) {
      bubbles[i]._t = ((bubbles[i]._t || 0) + dt * 0.5) % 1;
      bubbles[i].position.set(0.3 + i * 0.15, 0.3 + bubbles[i]._t * 0.26, -0.25 + i * 0.2);
      bubbles[i].visible = true;
    }
  } else {
    for (const s of sparks) s.visible = false;
    for (const b of bubbles) b.visible = false;
  }
}

function setLine(o) {
  Object.assign(P, o);
  P.broken = overTon();
  // 断丝保护分支（双向）：Ton 超限 → 告警+停机；回窗 → 清警
  if (overTon() && !(state.alarm && state.alarm.includes('断丝'))) {
    P.run = false;
    setAlarm('断丝保护告警：脉冲宽度 Ton = ' + P.ton.toFixed(0) + 'µs 超过断丝教学阈值 ' + SPEC.tonLimit + 'µs——单脉冲放电能量过大，电极丝烧损断丝，已停机保护');
  } else if (!overTon() && state.alarm && state.alarm.includes('断丝')) {
    clearAlarm();
    toast('✓ 脉冲宽度回窗：单脉冲能量回到安全区——可重新启动加工', 'ok', 3200);
  }
  applyParams();
}

function setRun(v) {
  if (v && P.broken) { toast('⚠ 断丝保护激活中——先把 Ton 调回 ≤10µs 再启动', 'warn', 3200); return; }
  if (v && P.cut >= 1) { toast('本件已切完——重置后可再加工', '', 3000); return; }
  P.run = v;
  if (v) toast('放电加工中：Ip=' + P.ip.toFixed(0) + 'A · Ton=' + P.ton.toFixed(0) + 'µs —— Ra 目标 ' + calcRa().toFixed(2) + 'µm', '', 3400);
  applyParams();
}

function checkEval() {
  const bad = !!state.alarm || P.broken;
  showEval('线切割工况复核（教学口径）', [
    ['峰值电流 Ip', `${P.ip.toFixed(0)} A`, false],
    ['脉冲宽度 Ton', `${P.ton.toFixed(0)} µs`, P.broken],
    ['表面粗糙度 Ra', `${calcRa().toFixed(2)} µm`, false],
    ['切割速度 V', `${calcV()} mm²/min`, false],
    ['切割时间 t', `${calcT().toFixed(2)} min`, false],
    ['切缝进度', `${(P.cut * 100).toFixed(0)} %`, false],
    ['断丝保护', P.broken ? '触发 ⚠' : '正常 ✓', P.broken],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在断丝保护告警——把脉冲宽度 Ton 调回 ≤10µs（教学阈值）再启动加工；Ra 偏大时优先减 Ton 或 Ip。' : '放电窗口正常——参数与进度均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.ip = SPEC.ipNom; P.ton = SPEC.tonNom;
  P.cut = 0; P.run = false; P._done = false; P.broken = false;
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
  front: { pos: [2.6, 1.7, 3.6], tgt: [0, 1.05, 0] },
  side: { pos: [-3.8, 1.7, 1.6], tgt: [-0.3, 1.15, 0] },
  left: { pos: [-3.4, 3.3, 2.3], tgt: [-0.35, 0.75, 0.05] },
  right: { pos: [3.4, 1.6, -2.4], tgt: [0.2, 1.0, -0.2] },
  top: { pos: [0.2, 4.6, 0.6], tgt: [0, 0.5, 0] },
  near: { pos: [1.4, 1.3, 1.9], tgt: [0, 0.8, 0] },
  far: { pos: [6.5, 3.6, 6.5], tgt: [0, 1.0, 0] },
  'wire-near': { pos: [0.75, 1.55, 0.85], tgt: [0, 1.25, 0] },
  'tank-near': { pos: [0.95, 1.05, 1.6], tgt: [0, 0.5, 0] },
  'spool-near': { pos: [-0.15, 2.75, 0.95], tgt: [-1.1, 2.55, -0.45] },
  'workpiece-near': { pos: [0.62, 1.12, 1.05], tgt: [0, 0.76, 0] },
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
  { q: '电火花线切割加工的原理是？', opts: ['高速铣削去除金属', '电极丝与工件间脉冲放电蚀除（非接触切割）', '激光熔化金属', '高压水冲蚀金属'], correct: 1, why: '线切割是电火花加工的一种：电极丝不接触工件，靠脉冲放电瞬时高温蚀除金属——「以柔克刚」，适合淬硬钢与复杂轮廓（教学口径）。' },
  { q: '本页教学式 Ra = 0.6 + 0.10×Ip + 0.08×Ton，Ip 从 8A 升到 16A 时 Ra 将？', opts: ['从 1.72µm 升到 2.52µm——放电能量越大表面越粗', '变小', '不变', '先变小后变大'], correct: 0, why: 'Ip 越大单脉冲蚀除坑越深越大，Ra 由 1.72µm 升到 2.52µm——要更光洁的表面就减小 Ip/Ton，代价是切割变慢（教学式演示）。' },
  { q: '本页断丝保护在 Ton > 10µs 时触发停机，主要原因是？', opts: ['工作液温度过高', '单脉冲放电能量过大，电极丝局部过热烧损', '丝筒转速太快', '工件太薄'], correct: 1, why: 'Ton（脉冲宽度）决定单脉冲放电时间——超限后放电能量集中，电极丝局部过热被烧断（本页双向演示：超限停机/回窗恢复）。' },
  { q: '工作液（慢走丝用去离子水）的作用不包括？', opts: ['排除电蚀产物', '冷却电极丝与工件', '压缩放电通道提高蚀除效率', '给工件表面镀铜增亮'], correct: 3, why: '工作液三大作用：排屑、冷却、压缩放电通道——「镀铜增亮」不是它的功能；脏污的工作液反而会拉低加工稳定性。' },
  { q: '慢走丝与快走丝的核心区别是？', opts: ['慢走丝单向低速走丝、丝一次性使用，精度更高', '慢走丝不用工作液', '快走丝精度更高', '两者只是颜色不同'], correct: 0, why: '慢走丝丝速低（约 1~12 m/min 教学口径）、单向走丝用完即弃，丝恒定新鲜所以轨迹精度高——快走丝往复使用、丝损耗后精度下降。' },
  { q: '想同时「切得快一点」且「不断丝」，合理的参数思路是？', opts: ['Ip 拉满 + Ton 拉满', '在断丝阈值内适度增大 Ip/Ton，并配合稳定的工作液', '只调工作液不动电参数', '把 Ton 调到 12µs 以上硬切'], correct: 1, why: 'V = 40 + 6×Ip + 8×Ton：Ip/Ton 越大切得越快（V 升 t 缩短）——但 Ton 超过 10µs 触发断丝保护，须在安全区内取效率上限（教学演示）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '放电原理/参数联动/断丝保护/工作液作用四关都过了，线切割岗位的要点就算过关。' : '回看第 3/4/5 章，重点复查脉冲参数联动与断丝保护这条安全主线。'}</p></div>`;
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
  title: '岗位与线切割认知',
  lesson: `<p>线切割岗位（电切削工·教学参考口径）的核心：会<b>装夹找正、会设脉冲参数、会判放电状态、会防断丝</b>——「以柔克刚」靠的是放电不是刀刃。</p><p>工位布局：慢走丝机床（丝筒/线架悬臂/上下导轮/工作液槽/工作台/脉冲电源屏）+ 待切工件（本页 30×20 断面演示）。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['峰值电流', 'ip'], ['脉冲宽度', 'ton'], ['粗糙度 Ra', 'ra'], ['加工状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ip', `${P.ip.toFixed(0)} A`);
      hud.set('ton', `${P.ton.toFixed(0)} µs`);
      hud.set('ra', `${calcRa().toFixed(2)} µm`);
      hud.set('st', P.broken ? '断丝保护 ⚠' : P.run ? '放电加工中' : '待机');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.8, 1.9, 4.0], tgt: [0, 1.1, 0] },
});
CHAPTERS.push({
  title: '机床结构与走丝路径',
  lesson: `<p>慢走丝机床五大件：<b>丝筒</b>（收放新丝）、<b>线架悬臂+上导轮</b>（丝上端定向）、<b>下导轮</b>（丝下端托住）、<b>工作液槽</b>（去离子水：排屑/冷却/压缩放电通道）、<b>工作台</b>（X-Y 进给）。</p><p>走丝路径：丝筒 → 导路 → 上导轮 → <b>加工区（穿工件）</b> → 下导轮 → 回丝筒收纳。单向走丝、用完即弃——丝恒定新鲜是慢走丝精度高的根本（教学口径）。点「走丝演示」看丝筒转动。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('走丝演示（丝筒旋转 8s）', () => { setRun(true); this._sync(); }, true));
    c.appendChild(mkWideBtn('停止', () => { setRun(false); this._sync(); }, false));
    const hud = hudCard([
      ['丝筒', 'sp'], ['走丝方向', 'dir'], ['导轮', 'gd'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sp', P.run && !P.broken ? '旋转中' : '停止');
      hud.set('dir', '单向（新丝持续供给）');
      hud.set('gd', '上/下导轮 V 形槽');
      hud.set('st', P.broken ? '断丝保护 ⚠' : P.run ? '走丝中' : '待机');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2.6, 2.2, 3.2], tgt: [-0.2, 1.3, 0] },
});
CHAPTERS.push({
  title: '放电蚀除原理',
  lesson: `<p>放电蚀除四要素：<b>脉冲电源</b>（Ip/Ton 决定单脉冲能量）→ <b>微小放电间隙</b>（丝与工件不接触）→ <b>工作液介质击穿</b>（通道压缩、能量集中）→ <b>瞬时高温蚀除</b>（表面留下放电坑）。</p><p>点「放电演示」看火花：火花出现在丝与工件切缝处，蚀除坑叠加成切缝——切缝宽度略大于丝径（放电间隙），这是配合尺寸设计要留的量（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('放电演示（火花+进给 12s）', () => { setRun(true); this._sync(); }, true));
    c.appendChild(mkWideBtn('停止', () => { setRun(false); this._sync(); }, false));
    const hud = hudCard([
      ['放电间隙', 'gap'], ['火花', 'sp'], ['蚀除产物', 'ch'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('gap', '微小（丝不接触工件）');
      hud.set('sp', P.run && !P.broken ? '切缝处闪烁' : '停止');
      hud.set('ch', P.run && !P.broken ? '工作液冲走' : '—');
      hud.set('st', P.broken ? '断丝保护 ⚠' : P.run ? '放电加工中' : '待机');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.25, 1.35, 1.95], tgt: [0, 0.85, 0] },
});
CHAPTERS.push({
  title: '脉冲参数与粗糙度联动',
  lesson: `<p>教学式：<b>Ra = 0.6 + 0.10×Ip + 0.08×Ton（µm）</b>；<b>V = 40 + 6×Ip + 8×Ton（mm²/min）</b>；<b>t = 600 ÷ V（min，30×20 断面）</b>。</p><p>拖动 Ip/Ton 滑块：参数越大 → 单脉冲能量越高 → <b>切得越快（V 升、t 缩短）但 Ra 越大越粗糙</b>；想要镜面（Ra≤1.0µm 级）就小参数慢切——粗糙度与效率是一对矛盾，按图纸公差选参数（教学式演示）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '脉冲峰值电流 Ip', min: SPEC.ipMin, max: SPEC.ipMax, step: 1, value: P.ip, unit: ' A', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ ip: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '脉冲宽度 Ton', min: SPEC.tonMin, max: SPEC.tonMax, step: 1, value: P.ton, unit: ' µs', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ ton: v }); this._sync(); } }));
    const hud = hudCard([
      ['Ip / Ton', 'pt'], ['Ra', 'ra'], ['速度 V', 'v'], ['时间 t', 't'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pt', `${P.ip.toFixed(0)} A / ${P.ton.toFixed(0)} µs`);
      hud.set('ra', `${calcRa().toFixed(2)} µm`);
      hud.set('v', `${calcV()} mm²/min`);
      hud.set('t', `${calcT().toFixed(2)} min`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-0.5, 1.75, 1.45], tgt: [-0.72, 1.5, -0.2] },
});
CHAPTERS.push({
  title: '断丝保护分支（双向）',
  lesson: `<p>断丝是线切割最常见故障（教学口径三大主因：<b>单脉冲能量过大</b>、丝张紧不当、工作液脏污短路）。本页演示<b>脉冲宽度超限</b>这一条：<b>Ton &gt; 10µs → 断丝保护告警 + 自动停机</b>。</p><p><b>双向演示</b>：拖 Ton 到 12µs → 屏显「断丝保护 ⚠ 停机」、丝筒停转、火花熄灭；拖回 ≤10µs → 清警恢复，可重新启动。真实机床断丝后要穿丝重定位——防断丝比断丝再接省一半工时。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '脉冲宽度 Ton（阈值 10µs）', min: SPEC.tonMin, max: SPEC.tonMax, step: 1, value: P.ton, unit: ' µs', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ ton: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('启动加工', () => { setRun(true); this._sync(); }, true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['Ton 判定', 'jd'], ['丝筒', 'sp'], ['火花', 'fl'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('jd', P.broken ? '超限断丝 ⚠' : '安全区 ✓');
      hud.set('sp', P.run && !P.broken ? '旋转中' : '停止');
      hud.set('fl', P.run && !P.broken ? '放电中' : '熄灭');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.9, 1.6, 1.7], tgt: [0, 1.15, 0] },
});
CHAPTERS.push({
  title: '加工循环与运维要点',
  lesson: `<p>切割循环（教学）：装夹找正 → 穿丝 → 开工作液 → 设脉冲参数 → 启动放电进给 → <b>切缝生长</b> → 切完检验。点「切割演示」看切缝从工件前缘逐渐长到后缘。</p><p>运维要点（教学口径）：导轮 V 形槽磨损巡检、工作液浓度/脏污更换、丝筒张力检查、导电块损耗更换——断丝告警与 Ra 超差是两条质量主线。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('切割演示（全程进给）', () => { setRun(true); this._sync(); }, true));
    c.appendChild(mkWideBtn('停止', () => { setRun(false); this._sync(); }, false));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['切缝进度', 'ck'], ['丝筒', 'sp'], ['Ra 目标', 'ra'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ck', `${(P.cut * 100).toFixed(0)} %`);
      hud.set('sp', P.run && !P.broken ? '旋转中' : '停止');
      hud.set('ra', `${calcRa().toFixed(2)} µm`);
      hud.set('st', P.cut >= 1 ? '已切完 ✓' : P.run && !P.broken ? '放电加工中' : '待机');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.05, 1.25, 1.95], tgt: [0, 0.75, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：放电蚀除原理、Ra 与 Ip 联动、断丝主因、工作液作用、慢/快走丝区别、参数取舍思路。六题全对，线切割岗位的要点就算过关（教学口径）。</p>`,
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
      hud.set('wc', state.alarm || P.broken ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [5.0, 3.2, 5.0], tgt: [0, 1.0, 0] },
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
    const key = 'edulab-gjwc-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'wire-near', 'tank-near', 'spool-near', 'workpiece-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ ip: 16, ton: 4 });
    if (i === 4) { setLine({ ton: 12 }); }
    if (i === 5) { P.cut = 0.6; applyParams(); setRun(true); }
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

window.__gjEdmWireCut = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  setRun,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      ip: P.ip, ton: P.ton,
      ra: calcRa(), v: calcV(), t: calcT(),
      cut: P.cut, run: P.run,
      broken: P.broken,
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
  spoolBuild();
  armBuild();
  guideUBuild();
  guideLBuild();
  wireBuild();
  tableBuild();
  workBuild();
  tankBuild();
  screenBuild();
  sparkBuild();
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
  window.__gjEdmWireCut.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-edm-wire-cut] boot failed:', err);
}

window.addEventListener('resize', onResize);
