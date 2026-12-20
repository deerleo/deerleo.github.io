/* EduLab · 工匠学院 lab-gj-adas-sensors.js — ADAS 辅助驾驶传感器三维互动实训（智能汽车方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为 ADAS 感知工位重建）。
   培训依据：〈智能网联汽车检测维护〉教学参考口径，国家职业标准文本未入库（ADAS 相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为智能驾驶通用词）；
     碰撞时间 TTC = d ÷ (v/3.6)（s，教学式）：TTC>4s 正常 / 2~4s 预警 / <2s 紧急制动告警（AEB 教学触发线）；
     传感器污损失效分支双向：前视摄像头污损 → 摄像头告警+感知降级（视锥灰化）/ 复原 → 清警；
     页面读数为教学口径演示值（非真实车型参数表）。
   教学核心：三传感器布置（前视摄像头/毫米波雷达/激光雷达）+ 感知可视化（雷达波束/激光点云/相机视锥）+
     障碍车目标 + TTC 分级红绿灯 + 污损失效降级演示。
   教学参数：障碍物距离 d 5~120 m（标称 40）；车速 v 20~120 km/h（标称 60）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|lidar-near|radar-near|camera-near|target-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m（障碍物按教学压缩距离摆放）
const SPEC = {
  dMin: 5, dMax: 120, dNom: 40,      // 障碍物距离 m（标称 40）
  vMin: 20, vMax: 120, vNom: 60,     // 车速 km/h（标称 60）
  brakeTTC: 2, warnTTC: 4,            // AEB 教学触发线（s）
};

const P = { d: SPEC.dNom, v: SPEC.vNom, sensor: 'ok' };
const state = { alarm: null, level: 'normal' };

// 碰撞时间（教学式）：TTC = d ÷ (v/3.6)
const calcTTC = () => +(P.d / (P.v / 3.6)).toFixed(2);
// 告警分级
function calcLevel() {
  const ttc = P.d / (P.v / 3.6);
  return ttc < SPEC.brakeTTC ? 'brake' : ttc <= SPEC.warnTTC ? 'warn' : 'normal';
}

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D ADAS 感知工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 60, 160);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(8, 7, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 120;
  controls.target.set(6, 1, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(11, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -30; keyLight.shadow.camera.right = 30;
  keyLight.shadow.camera.top = 18; keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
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
  lane: () => stdMat(0xe8e4d8, 0.8, 0.0),
  carBody: () => stdMat(0x3a6a9f, 0.35, 0.65),
  carGlass: () => stdMat(0x18232e, 0.25, 0.5),
  tire: () => stdMat(0x14171a, 0.85, 0.05),
  rim: () => stdMat(0x9aa2ab, 0.4, 0.8),
  target: () => stdMat(0xd8863a, 0.45, 0.3),
  lidar: () => stdMat(0x2b3238, 0.4, 0.5),
  lidarGlass: () => new THREE.MeshStandardMaterial({ color: 0x35d8c8, roughness: 0.2, emissive: 0x0d4a44, emissiveIntensity: 0.9 }),
  radarM: () => stdMat(0x565d64, 0.4, 0.7),
  camM: () => stdMat(0x1d2126, 0.35, 0.6),
  beam: () => new THREE.MeshBasicMaterial({ color: 0x35d8c8, transparent: true, opacity: 0.35 }),
  beamGray: () => new THREE.MeshBasicMaterial({ color: 0x6d747c, transparent: true, opacity: 0.3 }),
  dot: () => new THREE.MeshBasicMaterial({ color: 0x7fe8dc }),
  dotGray: () => new THREE.MeshBasicMaterial({ color: 0x565d64 }),
  lampG: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x37c46f, roughness: 0.4, emissive: 0x0d4a20, emissiveIntensity: 0.25 });
    m.userData.keepEmissive = true;
    return m;
  },
  lampY: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8b53a, roughness: 0.4, emissive: 0x4a3808, emissiveIntensity: 0.25 });
    m.userData.keepEmissive = true;
    return m;
  },
  lampR: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 });
    m.userData.keepEmissive = true;
    return m;
  },
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  panel: () => stdMat(0xe8e4d8, 0.6, 0.1),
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
  { key: 'lidar', name: '激光雷达（LiDAR）', anchor: [0.2, 1.68, 0], desc: '激光雷达：车顶旋转扫描，发射激光测距生成 3D 点云——精度高（厘米级）但雨雾衰减、成本高；本页车顶圆筒即激光雷达（教学口径）。' },
  { key: 'camera', name: '前视摄像头', anchor: [0.9, 1.32, 0], desc: '前视摄像头：前风挡内侧安装，做车道线/交通标志/目标识别——怕脏怕逆光，污损即感知降级（本页失效分支演示件）。' },
  { key: 'radar', name: '毫米波雷达', anchor: [2.08, 0.62, 0], desc: '毫米波雷达：前保险杠内安装，测前车距离与相对速度——穿透雨雾能力强，但静止目标识别弱（需与视觉融合，教学口径）。' },
  { key: 'target', name: '障碍目标车', anchor: [10.5, 0.9, 0], desc: '障碍目标车（教学标靶）：距离 d 由毫米波雷达+点云共同测得——本页拖动距离滑块看告警分级变化。' },
  { key: 'beam', name: '雷达波束（可视化）', anchor: [6, 0.8, 0], desc: '雷达波束扇面（可视化示意）：实际为电磁波不可见——本页青色扇面表示雷达探测区，污损/失效时灰化。' },
  { key: 'pointcloud', name: '激光点云（可视化）', anchor: [9.8, 1.0, 0], desc: '激光点云（可视化示意）：打在目标车表面的采样点——点云稀疏或漂移说明 LiDAR 需标定（教学口径）。' },
  { key: 'lamp', name: 'TTC 分级灯', anchor: [-3.2, 2.1, 0.3], desc: 'TTC 分级灯：绿=正常（TTC>4s）/ 黄=预警（2~4s）/ 红=紧急制动告警（<2s，AEB 教学触发线）——本页随距离/速度滑块实时变化。' },
  { key: 'screen', name: '感知状态屏', anchor: [-3.2, 1.35, 0.3], desc: '感知状态屏：显示 d/v/TTC 与三传感器健康状态——摄像头污损时这里亮「感知降级」红字（教学演示）。' },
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
station.name = 'adas-sensors';

let lidarMesh = null;     // 激光雷达（旋转）
let beamMesh = null;      // 雷达波束扇面
let camFrustum = null;    // 相机视锥线组
let dots = [];            // 点云
let lampGMesh = null, lampYMesh = null, lampRMesh = null;
let screenMesh = null;
let targetGroup = null;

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
  station.add(mesh(box(40, 0.24, 14), mFloor, { p: [5, -0.12, 0], recv: true }));
  station.add(mesh(box(40, 5, 0.4), mWall, { p: [5, 2.5, -7.2], recv: true }));
  // 车道线
  for (const z of [-2.2, 2.2]) station.add(mesh(box(34, 0.02, 0.14), CM.lane(), { p: [6, 0.02, z], name: 'part-none' }));
  applySceneTheme();
}

function carBuild() {
  const g = partGroup(station, 'radar');
  g.add(mesh(box(4.2, 0.75, 1.8), CM.carBody(), { p: [0, 0.6, 0], cast: true, name: 'part-radar' }));
  g.add(mesh(box(2.4, 0.55, 1.7), CM.carBody(), { p: [-0.3, 1.22, 0], cast: true, name: 'part-camera' }));
  g.add(mesh(box(1.9, 0.3, 1.6), CM.carGlass(), { p: [-0.1, 1.3, 0], cast: true, name: 'part-camera' }));
  const tw = [[1.45, 0.9], [1.45, -0.9], [-1.45, 0.9], [-1.45, -0.9]];
  for (const [x, z] of tw) {
    g.add(mesh(cyl(0.34, 0.34, 0.24, 18), CM.tire(), { r: [0, 0, Math.PI / 2], p: [x, 0.35, z], cast: true, name: 'part-none' }));
    g.add(mesh(cyl(0.17, 0.17, 0.26, 12), CM.rim(), { r: [0, 0, Math.PI / 2], p: [x, 0.35, z], name: 'part-none' }));
  }
  // 毫米波雷达（前保险杠内）
  g.add(mesh(box(0.16, 0.14, 0.3), CM.radarM(), { p: [2.06, 0.62, 0], cast: true, name: 'part-radar' }));
}

function lidarBuild() {
  const g = partGroup(station, 'lidar');
  lidarMesh = new THREE.Group();
  lidarMesh.position.set(0.2, 1.62, 0);
  lidarMesh.add(mesh(cyl(0.09, 0.11, 0.16, 18), CM.lidar(), { cast: true, name: 'part-lidar' }));
  lidarMesh.add(mesh(cyl(0.075, 0.075, 0.03, 18), CM.lidarGlass(), { p: [0, 0.09, 0], name: 'part-lidar' }));
  g.add(lidarMesh);
}

function cameraBuild() {
  const g = partGroup(station, 'camera');
  g.add(mesh(box(0.14, 0.1, 0.24), CM.camM(), { p: [0.95, 1.32, 0], cast: true, name: 'part-camera' }));
  g.add(mesh(box(0.02, 0.06, 0.16), CM.lidarGlass(), { p: [1.02, 1.32, 0], name: 'part-camera' }));
  // 相机视锥（4 条线到目标，污损时灰化）
  camFrustum = new THREE.Group();
  const mk = (z) => {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(1.0, 1.32, z), new THREE.Vector3(9.6, 0.9, z * 1.5)]);
    return new THREE.Line(geo, CM.beam());
  };
  camFrustum.add(mk(0.4));
  camFrustum.add(mk(-0.4));
  camFrustum.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(1.0, 1.32, 0.4), new THREE.Vector3(1.0, 1.32, -0.4)]), CM.beam()));
  station.add(camFrustum);
}

function beamBuild() {
  const g = partGroup(station, 'beam');
  // 雷达波束扇面（三角面）
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array([2.1, 0.62, 0, 9.2, 0.45, 2.4, 9.2, 0.45, -2.4]), 3));
  shape.computeVertexNormals();
  beamMesh = new THREE.Mesh(shape, CM.beam());
  beamMesh.name = 'part-beam';
  g.add(beamMesh);
}

function targetBuild() {
  targetGroup = partGroup(station, 'target');
  targetGroup.add(mesh(box(2.2, 1.5, 1.6), CM.target(), { cast: true, name: 'part-target' }));
  targetGroup.add(mesh(box(1.4, 0.6, 1.5), CM.target(), { p: [-0.2, 0.9, 0], cast: true, name: 'part-target' }));
  targetGroup.add(mesh(box(1.2, 0.25, 1.4), CM.carGlass(), { p: [-0.2, 1.15, 0], cast: true, name: 'part-target' }));
  const tw = [[0.8, 0.75], [0.8, -0.75], [-0.8, 0.75], [-0.8, -0.75]];
  for (const [x, z] of tw) {
    targetGroup.add(mesh(cyl(0.3, 0.3, 0.22, 16), CM.tire(), { r: [0, 0, Math.PI / 2], p: [x, 0.32, z], cast: true, name: 'part-target' }));
  }
  // 点云（打在目标车面）
  const gP = partGroup(station, 'pointcloud');
  for (let i = 0; i < 18; i++) {
    const d = mesh(new THREE.SphereGeometry(0.045, 6, 5), CM.dot(), { name: 'part-pointcloud' });
    d.position.set(-1.1 + (i % 6) * 0.42, 0.4 + Math.floor(i / 6) * 0.42, 0.82);
    dots.push(d);
    gP.add(d);
  }
  targetGroup.add(gP);
}

function lampScreenBuild() {
  const g = partGroup(station, 'lamp');
  g.add(mesh(cyl(0.05, 0.06, 2.2, 10), CM.pole(), { p: [-3.2, 1.1, 0.3], cast: true, name: 'part-lamp' }));
  g.add(mesh(box(0.34, 1.0, 0.16), CM.dial ? CM.pole() : CM.pole(), { p: [-3.2, 2.1, 0.3], cast: true, name: 'part-lamp' }));
  lampGMesh = mesh(box(0.22, 0.24, 0.05), CM.lampG(), { p: [-3.2, 2.4, 0.39], name: 'part-lamp' });
  lampYMesh = mesh(box(0.22, 0.24, 0.05), CM.lampY(), { p: [-3.2, 2.1, 0.39], name: 'part-lamp' });
  lampRMesh = mesh(box(0.22, 0.24, 0.05), CM.lampR(), { p: [-3.2, 1.8, 0.39], name: 'part-lamp' });
  g.add(lampGMesh); g.add(lampYMesh); g.add(lampRMesh);
  const g2 = partGroup(station, 'screen');
  screenMesh = mesh(box(0.52, 0.42, 0.04), CM.screenFace(), { r: [0, 0.5, 0], p: [-3.14, 1.35, 0.3], name: 'part-screen' });
  g2.add(screenMesh);
  g2.add(mesh(box(0.6, 0.5, 0.06), CM.panel(), { r: [0, 0.5, 0], p: [-3.18, 1.33, 0.34], cast: true, name: 'part-screen' }));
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
  ctx.fillText(`d = ${P.d.toFixed(0)} m · v = ${P.v.toFixed(0)} km/h`, 26, 58);
  const names = { normal: '正常 ✓', warn: '预警 ⚠', brake: '紧急制动 ⚠' };
  ctx.fillStyle = state.level === 'brake' ? '#ff6b57' : state.level === 'warn' ? '#d8b53a' : '#4ad07e';
  ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`TTC = ${calcTTC().toFixed(2)} s`, 26, 116);
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(names[state.level], 26, 162);
  ctx.fillStyle = P.sensor === 'ok' ? '#4ad07e' : '#ff6b57'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(P.sensor === 'ok' ? '三传感器 正常 ✓' : '摄像头污损 感知降级 ⚠', 26, 216);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText('LiDAR ✓  Radar ✓  Camera ' + (P.sensor === 'ok' ? '✓' : '✗'), 26, 268);
  ctx.fillText('AEB 触发线：TTC < 2s（教学口径）', 26, 320);
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  state.level = calcLevel();
  drawScreen();
  // 灯与可视化联动
  if (lampGMesh) lampGMesh.material.emissive = lampGMesh.material.emissive || new THREE.Color();
  const brake = state.level === 'brake', warn = state.level === 'warn';
  if (lampRMesh) lampRMesh.material.emissiveIntensity = brake ? 1.4 : 0.25;
  if (lampYMesh) lampYMesh.material.emissiveIntensity = warn ? 1.2 : 0.25;
  if (lampGMesh) lampGMesh.material.emissiveIntensity = state.level === 'normal' ? 1.2 : 0.25;
  // 目标车与点云位置随距离
  const tx = 3.6 + P.d * 0.07;
  if (targetGroup) targetGroup.position.x = tx - 0.2;
  const degraded = P.sensor !== 'ok';
  const bmat = degraded ? CM.beamGray() : CM.beam();
  if (beamMesh) beamMesh.material = bmat;
  if (camFrustum) camFrustum.children.forEach((ln) => { ln.material = degraded ? CM.beamGray() : CM.beam(); });
  for (const d of dots) d.material = degraded ? CM.dotGray() : CM.dot();
}

function stepAnim(dt) {
  if (lidarMesh) lidarMesh.rotation.y += dt * 3.2;
}

function syncAlarm() {
  const lv = calcLevel();
  if (lv === 'brake' && !(state.alarm && state.alarm.includes('紧急'))) {
    setAlarm('紧急制动告警：TTC = ' + calcTTC().toFixed(2) + 's 低于 AEB 教学触发线 2s——立即制动（教学口径）');
  } else if (lv === 'warn' && !(state.alarm && state.alarm.includes('预警'))) {
    if (state.alarm) clearAlarm();
    setAlarm('碰撞预警：TTC = ' + calcTTC().toFixed(2) + 's 进入 2~4s 预警区间——提示减速（教学口径）');
  } else if (lv === 'normal' && state.alarm && (state.alarm.includes('紧急') || state.alarm.includes('预警'))) {
    clearAlarm();
    toast('✓ TTC 回到安全区：TTC = ' + calcTTC().toFixed(2) + 's > 4s——恢复正常跟车', 'ok', 3000);
  }
}

function setLine(o) {
  Object.assign(P, o);
  syncAlarm();
  applyParams();
}

/* 传感器污损失效分支（双向） */
function setSensor(v) {
  if (P.sensor === v) return;
  P.sensor = v;
  if (v === 'camera-fail') {
    setAlarm('摄像头污损失效：前视摄像头图像丢失——感知降级（视锥灰化），靠 Radar+LiDAR 融合兜底，尽快清洁或进站检修');
  } else {
    clearAlarm();
    toast('✓ 摄像头复原：图像恢复——三传感器融合正常', 'ok', 3200);
  }
  applyParams();
}

function checkEval() {
  const bad = !!state.alarm && state.alarm.includes('紧急');
  showEval('ADAS 感知工况复核（教学口径）', [
    ['障碍距离 d', `${P.d.toFixed(0)} m`, false],
    ['车速 v', `${P.v.toFixed(0)} km/h`, false],
    ['碰撞时间 TTC', `${calcTTC().toFixed(2)} s`, state.level === 'brake'],
    ['告警分级', { normal: '正常 ✓', warn: '预警 ⚠', brake: '紧急制动 ⚠' }[state.level], state.level === 'brake'],
    ['摄像头', P.sensor === 'ok' ? '正常 ✓' : '污损 ⚠', P.sensor !== 'ok'],
    ['LiDAR / Radar', '正常 ✓（教学演示）', false],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在紧急制动告警——TTC<2s 已到 AEB 教学触发线；实际驾驶保持安全车距（d 随 v 增大）。' : '感知窗口正常——距离/速度/TTC 均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  P.d = SPEC.dNom; P.v = SPEC.vNom; P.sensor = 'ok';
  state.alarm = null;
  syncAlarm();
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
  front: { pos: [-7.5, 3.4, 8.8], tgt: [1.8, 1.0, 0] },
  side: { pos: [5.5, 2.4, -6.2], tgt: [5, 1.0, 0] },
  left: { pos: [-5.5, 2.5, -6.0], tgt: [2, 1.0, 0] },
  right: { pos: [-4.0, 2.0, -6.5], tgt: [0, 1.0, 0] },
  top: { pos: [5, 14, 3.5], tgt: [5, 0.2, 0] },
  near: { pos: [3.2, 1.7, 4.2], tgt: [0.8, 1.0, 0] },
  far: { pos: [-8, 5.5, 14], tgt: [6, 1.0, 0] },
  'lidar-near': { pos: [1.3, 2.3, 1.4], tgt: [0.2, 1.62, 0] },
  'radar-near': { pos: [3.1, 1.1, 1.3], tgt: [2.08, 0.62, 0] },
  'camera-near': { pos: [1.8, 1.8, 1.2], tgt: [0.95, 1.32, 0] },
  'target-near': { pos: [12.2, 1.7, 2.6], tgt: [9.9, 0.9, 0] },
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
  { q: '三传感器中「测距测速强、穿透雨雾强、但怕静止目标」的是？', opts: ['前视摄像头', '毫米波雷达', '激光雷达', '超声波雷达'], correct: 1, why: '毫米波雷达测相对速度是强项、穿透雨雾，但对静止目标识别弱——所以要与视觉/激光融合兜底（教学口径）。' },
  { q: '本页 TTC = d ÷ (v/3.6)，d=40m、v=60km/h 时 TTC 是？', opts: ['0.67s', '2.40s——进入预警区间', '4.80s', '24s'], correct: 1, why: 'v/3.6=16.67m/s，TTC=40÷16.67≈2.40s——落在 2~4s 预警区间（本页双向联动演示）。' },
  { q: 'AEB 紧急制动的教学触发线是？', opts: ['TTC < 0.5s', 'TTC < 2s', 'TTC < 10s', '只要有大车就触发'], correct: 1, why: '本页口径：TTC<2s 触发紧急制动告警、2~4s 预警、>4s 正常——触发线是安全设计的核心参数（教学口径）。' },
  { q: '前视摄像头污损失效后，本页的降级表现是？', opts: ['整车停机不许开', '视锥灰化+点云灰化，靠 Radar+LiDAR 融合兜底并提示清洁检修', '自动洗车', '雷达也一起失效'], correct: 1, why: '单传感器失效不等于整车失效——降级运行+提醒处置是 ADAS 容错设计的基本思路（本页失效分支演示）。' },
  { q: '激光雷达的核心输出是？', opts: ['车道线语义', '3D 点云（厘米级测距）', '相对速度', '驾驶员图像'], correct: 1, why: 'LiDAR 旋转扫描输出 3D 点云、测距精度厘米级——点云稀疏或漂移说明需要标定（教学口径）。' },
  { q: '为什么 ADAS 要「多传感器融合」而不是只装一个？', opts: ['省成本', '各传感器优缺点互补：雷达穿透强、激光精度高、视觉语义强——互为冗余兜底', '法规只看数量', '让屏幕显示更多画面'], correct: 1, why: '单一传感器都有失效场景（污损/雨雾/静止目标）——融合互备才能覆盖全工况（本页失效分支的教学落点）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '三传感器分工/TTC 计算/污损降级/融合冗余四关都过了，ADAS 检测维护岗位的要点就算过关。' : '回看第 4/5 章，重点复查 TTC 分级与污损失效两条主线。'}</p></div>`;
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
  title: '岗位与 ADAS 认知',
  lesson: `<p>ADAS 检测维护岗位（智能网联汽车·教学参考口径）的核心：会<b>认传感器、会判感知状态、会查 TTC 分级、会处置污损失效</b>——感知可靠是辅助驾驶的第一道门。</p><p>工位布局：教学车辆（前视摄像头/毫米波雷达/车顶激光雷达）+ 障碍目标车 + TTC 分级灯与感知状态屏。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['距离 d', 'd'], ['车速 v', 'v'], ['TTC', 'ttc'], ['分级', 'lv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('d', `${P.d.toFixed(0)} m`);
      hud.set('v', `${P.v.toFixed(0)} km/h`);
      hud.set('ttc', `${calcTTC().toFixed(2)} s`);
      hud.set('lv', { normal: '正常 ✓', warn: '预警 ⚠', brake: '紧急 ⚠' }[state.level]);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-4.5, 2.3, 6.2], tgt: [4, 1.0, 0] },
});
CHAPTERS.push({
  title: '三传感器结构与布置',
  lesson: `<p>三传感器分工：<b>前视摄像头</b>（前风挡内侧：车道线/标志/目标识别）→ <b>毫米波雷达</b>（前保险杠内：测距测速、穿透雨雾）→ <b>激光雷达</b>（车顶：旋转扫描 3D 点云、厘米级测距）。</p><p>布置位置决定职责：摄像头高看远、雷达低贴保险杠、激光雷达要 360° 视野——装错位置是标定返工的高发原因（教学口径）。点选各传感器看说明。</p>`,
  mount(c) {
    const hud = hudCard([
      ['摄像头', 'cm'], ['雷达', 'rd'], ['LiDAR', 'ld'], ['布置', 'pos'],
    ]);
    c.appendChild(hud.el);
    hud.set('cm', '风挡内侧·语义识别');
    hud.set('rd', '保险杠内·测距测速');
    hud.set('ld', '车顶·3D 点云');
    hud.set('pos', '位置决定视野职责');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '三传感器+目标'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-1.6, 2.2, 3.6], tgt: [0.4, 1.2, 0] },
});
CHAPTERS.push({
  title: '感知可视化与点云',
  lesson: `<p>本页把不可见的感知画出来：<b>青色扇面</b>=雷达波束探测区；<b>车顶旋转</b>=激光雷达扫描；<b>目标车表面的青点</b>=激光点云采样；<b>四条视线</b>=摄像头视锥。</p><p>点云密度代表 LiDAR 健康——稀疏/漂移就要重新标定；波束灰化说明对应通道失效（下一章演示）。传感器自身状态也是维护对象（教学口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['波束', 'bm'], ['点云', 'pc'], ['视锥', 'fr'], ['LiDAR', 'ld'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const degraded = P.sensor !== 'ok';
      hud.set('bm', degraded ? '灰化 ⚠' : '青色正常');
      hud.set('pc', degraded ? '灰化 ⚠' : '18 点采样');
      hud.set('fr', degraded ? '灰化 ⚠' : '四线视锥');
      hud.set('ld', '旋转扫描中');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.4, 2.2, 5.2], tgt: [6.5, 0.9, 0] },
});
CHAPTERS.push({
  title: '距离-速度-TTC 分级联动',
  lesson: `<p>教学式：<b>TTC = d ÷ (v/3.6)</b>（碰撞时间）。分级口径：<b>TTC>4s 正常</b>（绿灯）/ <b>2~4s 预警</b>（黄灯，提示减速）/ <b><2s 紧急制动告警</b>（红灯，AEB 教学触发线）。</p><p>拖距离/速度滑块：d=80/v60→4.80s 正常；d=40/v60→2.40s 预警；d=20/v60→1.20s 紧急——车速翻倍 TTC 减半，「保持车距」的本质是保 TTC（教学式演示）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '障碍距离 d', min: SPEC.dMin, max: SPEC.dMax, step: 5, value: P.d, unit: ' m', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ d: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '车速 v', min: SPEC.vMin, max: SPEC.vMax, step: 10, value: P.v, unit: ' km/h', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ v: v }); this._sync(); } }));
    const hud = hudCard([
      ['d / v', 'dv'], ['TTC', 'ttc'], ['分级', 'lv'], ['AEB 线', 'ae'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dv', `${P.d.toFixed(0)} m / ${P.v.toFixed(0)} km/h`);
      hud.set('ttc', `${calcTTC().toFixed(2)} s`);
      hud.set('lv', { normal: '正常 ✓', warn: '预警 ⚠', brake: '紧急制动 ⚠' }[state.level]);
      hud.set('ae', 'TTC < 2s');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-5.2, 2.6, 4.6], tgt: [-3.0, 1.6, 0.3] },
});
CHAPTERS.push({
  title: '传感器污损失效分支（双向）',
  lesson: `<p>摄像头是最怕脏的传感器：泥污/雨滴/逆光都会让图像失效。本页演示<b>污损失效分支双向</b>：注入「摄像头污损」→ 感知降级（视锥灰化+点云灰化）+ 告警；切回「复原」→ 清警恢复融合。</p><p>降级不是停机：Radar+LiDAR 继续兜底测距测速——但语义识别（车道线/标志）缺失，应尽快清洁或进站检修（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '摄像头正常（常态）'], ['camera-fail', '注入摄像头污损']], P.sensor === 'camera-fail' ? 'camera-fail' : 'ok', (k) => { setSensor(k); this._sync(); }));
    c.appendChild(mkWideBtn('ADAS 工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['摄像头', 'cm'], ['波束/点云', 'vis'], ['融合', 'fu'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cm', P.sensor === 'ok' ? '正常 ✓' : '污损 ⚠');
      hud.set('vis', P.sensor === 'ok' ? '青色正常' : '灰化降级 ⚠');
      hud.set('fu', P.sensor === 'ok' ? '三传感器融合' : 'Radar+LiDAR 兜底');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.6, 2.4, 4.4], tgt: [3.6, 0.9, 0] },
});
CHAPTERS.push({
  title: 'AEB 与运维要点',
  lesson: `<p>AEB（自动紧急制动）的教学逻辑：LiDAR/Radar 测得 d 与相对速度 → 算 TTC → <b>TTC<2s 触发制动</b>（本页红灯）。运维要点（教学口径）：摄像头/雷达罩清洁与破损检查、LiDAR 点云标定复核、传感器安装位校准（换件后必标定）、TTC 告警路测复核。</p><p>「感知元部件脏了/歪了」是 ADAS 售后高发项——清洗传感器罩与重新标定是维修双件套（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('ADAS 工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['TTC', 'ttc'], ['分级', 'lv'], ['AEB', 'ae'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ttc', `${calcTTC().toFixed(2)} s`);
      hud.set('lv', { normal: '正常 ✓', warn: '预警 ⚠', brake: '紧急制动 ⚠' }[state.level]);
      hud.set('ae', state.level === 'brake' ? '触发 ⚠' : '待命');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-6.5, 2.8, 5.5], tgt: [-2.5, 1.4, 0.3] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：三传感器分工、TTC 计算、AEB 触发线、污损降级表现、LiDAR 输出、融合意义。六题全对，ADAS 检测维护岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('ADAS 工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || P.sensor !== 'ok' ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-9, 6, 13], tgt: [5, 1.0, 0] },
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
    const key = 'edulab-gjad-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'lidar-near', 'radar-near', 'camera-near', 'target-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ d: 40, v: 60 });
    if (i === 4) { setLine({ d: 20, v: 60 }); setSensor('camera-fail'); }
    if (i === 5) setLine({ d: 20, v: 60 });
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

window.__gjAdasSensors = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  setSensor,
  fastForward(sec) { const n = Math.round((sec || 1) / 0.05); for (let i = 0; i < n; i++) stepAnim(0.05); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      d: P.d, v: P.v,
      ttc: calcTTC(), level: state.level,
      sensor: P.sensor,
      targetX: targetGroup ? targetGroup.position.x : 0,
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
  carBuild();
  lidarBuild();
  cameraBuild();
  beamBuild();
  targetBuild();
  lampScreenBuild();
  drawScreenInit();
  bindParts(station);
  scene.add(station);
  state.level = calcLevel();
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
  window.__gjAdasSensors.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-adas-sensors] boot failed:', err);
}

window.addEventListener('resize', onResize);
