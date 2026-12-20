/* EduLab · 工匠学院 lab-gj-ev-charger.js — 新能源汽车充电桩三维互动实训（汽车维修方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为充电桩工位重建）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（新能源汽车充电方向·教学参考口径），
     来源：人力资源社会保障部颁布（不编造标准条目号，术语为新能源汽车维修通用词）；
     充电流程四阶段（握手-参数配置-充电-结束）为 GB/T 27930 教学简化口径，只作教学参考、不引条目号；
     页面读数为教学口径演示值（桩/车参数按充电常识简化，非真实设备参数表）。
   教学核心：充电桩工位（桩体/显示屏/急停按钮/状态指示灯/充电枪与线缆/车辆充电口/简化车身）+
     充电演示动画（插枪→握手→参数配置→恒流充电 SOC 上升→结束拔枪）+ 教学式联动：
     充电功率 P = I × 400V / 1000（kW，教学式 400V 平台口径）；
     预计充满时间 t = (100 − SOC0)/100 × 60Ah ÷ I（h）；
     电流超限 I > 100A → 降额告警（双向）；
     绝缘检测分支双向（注入绝缘故障 → 桩停机告警红光/恢复 → 清警）；
     急停流程排序（按下急停→车辆端停止→拔枪归位→记录上报，错序 → 告警双向）。
   教学参数：充电电流 I 16~120 A（标称 60）；起始 SOC 20~80%（标称 30）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|pile-near|inlet-near|estop-near|gun-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m（充电桩按实物比例教学缩尺）
const SPEC = {
  curMin: 16, curMax: 120, curNom: 60,   // 充电电流设定 A（标称 60）
  socMin: 20, socMax: 80, socNom: 30,    // 起始 SOC %（标称 30）
  cap: 60,                               // 电池容量 Ah（教学口径 60Ah）
  volt: 400,                             // 教学式平台电压 V
  curLimit: 100,                         // 枪线载流教学上限 A
};

const P = { cur: SPEC.curNom, soc0: SPEC.socNom, insul: 'ok', soc: SPEC.socNom, plugged: false, charging: false, charged: false, estop: [], estopDone: false };
const state = { alarm: null };

// 充电功率（教学式 400V 平台）：P = I × 400 / 1000（kW）
const calcP = () => +(P.cur * SPEC.volt / 1000).toFixed(1);
// 预计充满时间：t = (100 − SOC0)/100 × 60Ah ÷ I（h）
const calcT = () => +(((100 - P.soc0) / 100 * SPEC.cap) / P.cur).toFixed(2);
// 剩余待充容量（Ah）
const calcNeed = () => +((100 - P.soc) / 100 * SPEC.cap).toFixed(1);
// 电流超限判定（教学口径）
const overCur = () => P.cur > SPEC.curLimit;
// 急停流程正确顺序
const ESTOP_SEQ = ['press', 'vstop', 'unplug', 'report'];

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 新能源汽车充电桩工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0x8f959b, 0.85, 0.05),
  wall: () => stdMat(0x6d747c, 0.9, 0.05),
  slot: () => stdMat(0x4a7f9f, 0.9, 0.05),
  pileBody: () => stdMat(0xdfe3e8, 0.5, 0.25),
  pileDark: () => stdMat(0x2b3238, 0.6, 0.3),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  gunBody: () => stdMat(0x2f6a4f, 0.45, 0.35),
  gunHead: () => stdMat(0x3a4249, 0.4, 0.6),
  cableM: () => stdMat(0x1d2126, 0.75, 0.1),
  estopR: () => stdMat(0xd8453a, 0.4, 0.2),
  estopY: () => stdMat(0xd8b53a, 0.5, 0.2),
  lampG: () => stdMat(0x37c46f, 0.4, 0),
  lampR: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 });
    m.userData.keepEmissive = true;
    return m;
  },
  flow: () => new THREE.MeshStandardMaterial({ color: 0x35d8c8, roughness: 0.3, emissive: 0x0a4a44, emissiveIntensity: 1.4 }),
  carBody: () => stdMat(0x3a6a9f, 0.35, 0.65),
  carGlass: () => stdMat(0x18232e, 0.25, 0.5),
  tire: () => stdMat(0x14171a, 0.85, 0.05),
  rim: () => stdMat(0x9aa2ab, 0.4, 0.8),
  inletPanel: () => stdMat(0xc8ced6, 0.45, 0.5),
  socketM: () => stdMat(0x2b3238, 0.5, 0.5),
  line: () => stdMat(0xe8e4d8, 0.8, 0.0),
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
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
  { key: 'pile', name: '桩体（直流充电桩）', anchor: [0, 1.0, -1.2], desc: '直流充电桩桩体：内装功率模块/控制单元/计量计费单元，外壳防护与接地连续性是安装验收重点——桩体是充电工位的供电与控制核心。' },
  { key: 'screen', name: '显示屏（人机界面）', anchor: [0, 1.34, -0.98], desc: '显示屏：扫码启动/参数显示/充电状态与告警提示——本页屏实时显示电流、功率、预计充满时间与绝缘检测/急停流程状态（教学演示）。' },
  { key: 'estop', name: '急停按钮', anchor: [0.17, 1.05, -0.98], desc: '急停按钮（红色蘑菇头）：异常时第一时间按下切断输出——「按下急停→车辆端停止→拔枪归位→记录上报」是本页急停流程排序的教学顺序。' },
  { key: 'lamp', name: '状态指示灯', anchor: [-0.17, 1.05, -0.98], desc: '状态指示灯：绿灯常态/红灯告警——绝缘检测失败即转红灯并闭锁输出，恢复后清警复归绿灯（本页绝缘分支双向联动）。' },
  { key: 'gun', name: '充电枪（车辆端连接器）', anchor: [0.34, 0.98, -1.0], desc: '充电枪：插拔时握持枪体、严禁拉拽线缆——枪头锁止与温度监测是充电安全关键点；本页演示插枪到位后才开始流程。' },
  { key: 'cable', name: '充电线缆', anchor: [0.3, 0.6, -1.05], desc: '充电线缆：内含动力线+通信线+检测线——线缆截面积决定载流能力（本页电流超 100A 降额告警的教学依据，教学口径）。' },
  { key: 'inlet', name: '车辆充电口', anchor: [0.52, 0.95, 0.9], desc: '车辆充电口（直流接口）：插枪前确认口盖内无异物与烧蚀痕迹——充电口端子烧蚀是新能源维修高发故障点。' },
  { key: 'vehicle', name: '车辆（简化车身）', anchor: [2.1, 0.9, 0.9], desc: '待充电车辆（简化车身示意）：充电前车辆须停稳下电、驻车制动——车辆端配合是充电流程「车辆端停止」步骤的对象。' },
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
station.name = 'ev-charger';

let gunGroup = null;      // 充电枪（可插拔移动）
let cableMesh = null;     // 线缆（随枪重建）
let cableCurve = null;
let lampRedMesh = null;   // 告警红灯
let screenMesh = null;    // 显示屏
let estopHead = null;     // 急停蘑菇头
let flowBalls = [];       // 充电能量流小球
let flowT = [0, 0.33, 0.66];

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
  station.add(mesh(box(24, 0.24, 14), mFloor, { p: [0, -0.12, 0], recv: true }));
  station.add(mesh(box(5.2, 0.02, 3.4), CM.slot(), { p: [1.2, 0.02, 0.3] }));
  station.add(mesh(box(24, 5, 0.4), mWall, { p: [0, 2.5, -7.2], recv: true }));
  applySceneTheme();
  // 车位边线
  station.add(mesh(box(5.0, 0.02, 0.12), CM.line(), { p: [1.2, 0.03, -1.35] }));
  station.add(mesh(box(5.0, 0.02, 0.12), CM.line(), { p: [1.2, 0.03, 1.95] }));
  station.add(mesh(box(0.12, 0.02, 3.2), CM.line(), { p: [3.7, 0.03, 0.3] }));
}

function pileBuild() {
  const g = partGroup(station, 'pile');
  g.add(mesh(box(0.55, 1.7, 0.42), CM.pileBody(), { p: [0, 0.85, -1.2], cast: true, name: 'part-pile' }));
  g.add(mesh(box(0.6, 0.1, 0.5), CM.pileDark(), { p: [0, 1.76, -1.2], cast: true, name: 'part-pile' }));
  g.add(mesh(box(0.46, 0.62, 0.03), CM.pileDark(), { p: [0, 1.36, -0.985], name: 'part-pile' }));
  // 侧面检修口与铭牌
  g.add(mesh(box(0.03, 0.5, 0.3), CM.pileDark(), { p: [0.29, 0.5, -1.2], name: 'part-pile' }));
  g.add(mesh(box(0.02, 0.16, 0.22), CM.steel(), { p: [-0.285, 0.62, -1.2], name: 'part-pile' }));
  // 基础墩
  g.add(mesh(box(0.7, 0.12, 0.56), CM.steelD(), { p: [0, 0.06, -1.2], recv: true, name: 'part-pile' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.38, 0.42, 0.03), CM.screenFace(), { p: [0, 1.34, -0.972], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.44, 0.06, 0.06), CM.steelD(), { p: [0, 1.09, -0.99], name: 'part-screen' }));
}

function estopBuild() {
  const g = partGroup(station, 'estop');
  g.add(mesh(box(0.11, 0.14, 0.03), CM.estopY(), { p: [0.17, 1.05, -0.982], name: 'part-estop' }));
  g.add(mesh(cyl(0.042, 0.048, 0.028, 16), CM.estopR(), { r: [Math.PI / 2, 0, 0], p: [0.17, 1.05, -0.965], name: 'part-estop' }));
  estopHead = g.children[g.children.length - 1];
  g.add(mesh(box(0.02, 0.03, 0.008), CM.steel(), { p: [0.17, 1.135, -0.975], name: 'part-estop' }));
}

function lampBuild() {
  const g = partGroup(station, 'lamp');
  g.add(mesh(box(0.11, 0.14, 0.03), CM.pileDark(), { p: [-0.17, 1.05, -0.982], name: 'part-lamp' }));
  g.add(mesh(box(0.07, 0.05, 0.02), CM.lampG(), { p: [-0.17, 1.08, -0.966], name: 'part-lamp' }));
  lampRedMesh = mesh(box(0.07, 0.05, 0.02), CM.lampR(), { p: [-0.17, 1.015, -0.966], name: 'part-lamp' });
  g.add(lampRedMesh);
}

function gunBuild() {
  const g = partGroup(station, 'gun');
  gunGroup = new THREE.Group();
  gunGroup.position.set(0.36, 0.98, -1.0);
  gunGroup.rotation.set(0, -Math.PI / 2, 0);
  gunGroup.add(mesh(box(0.09, 0.2, 0.07), CM.gunBody(), { cast: true, name: 'part-gun' }));
  gunGroup.add(mesh(cyl(0.028, 0.038, 0.08, 12), CM.gunHead(), { r: [Math.PI / 2, 0, 0], p: [0, -0.13, 0], name: 'part-gun' }));
  gunGroup.add(mesh(box(0.05, 0.06, 0.045), CM.gunHead(), { p: [0, 0.12, 0.01], name: 'part-gun' }));
  g.add(gunGroup);
  // 枪座托架
  g.add(mesh(box(0.1, 0.03, 0.12), CM.steelD(), { p: [0.33, 0.86, -1.0], name: 'part-gun' }));
}

function cableBuild() {
  const g = partGroup(station, 'cable');
  cableMesh = null;
  rebuildCable(g);
}

function rebuildCable(g) {
  const parent = g || station;
  if (cableMesh) { cableMesh.geometry.dispose(); parent.remove(cableMesh); }
  const tail = new THREE.Vector3();
  gunGroup.getWorldPosition(tail);
  tail.y -= 0.08;
  const pts = [new THREE.Vector3(0.26, 0.5, -1.18), new THREE.Vector3(0.42, 0.28, -0.95), tail];
  cableCurve = new THREE.CatmullRomCurve3(pts);
  cableMesh = mesh(new THREE.TubeGeometry(cableCurve, 20, 0.02, 8, false), CM.cableM(), { cast: true, name: 'part-cable' });
  parent.add(cableMesh);
}

function inletBuild() {
  const g = partGroup(station, 'inlet');
  g.add(mesh(box(0.04, 0.34, 0.28), CM.inletPanel(), { p: [0.52, 0.95, 0.9], cast: true, name: 'part-inlet' }));
  g.add(mesh(cyl(0.05, 0.055, 0.05, 14), CM.socketM(), { r: [0, 0, Math.PI / 2], p: [0.52, 0.95, 0.9], name: 'part-inlet' }));
  g.add(mesh(box(0.03, 0.3, 0.24), CM.socketM(), { p: [0.5, 0.95, 0.9], name: 'part-inlet' }));
}

function vehicleBuild() {
  const g = partGroup(station, 'vehicle');
  g.add(mesh(box(3.2, 0.72, 1.5), CM.carBody(), { p: [2.1, 0.58, 0.9], cast: true, name: 'part-vehicle' }));
  g.add(mesh(box(1.9, 0.5, 1.36), CM.carBody(), { p: [1.95, 1.18, 0.9], cast: true, name: 'part-vehicle' }));
  g.add(mesh(box(1.62, 0.28, 1.2), CM.carGlass(), { p: [1.95, 1.25, 0.9], cast: true, name: 'part-vehicle' }));
  const tw = [[0.85, 1.56], [0.85, 0.24], [3.35, 1.56], [3.35, 0.24]];
  for (const [x, z] of tw) {
    g.add(mesh(cyl(0.32, 0.32, 0.22, 18), CM.tire(), { r: [0, 0, Math.PI / 2], p: [x, 0.34, z], cast: true, name: 'part-vehicle' }));
    g.add(mesh(cyl(0.16, 0.16, 0.24, 12), CM.rim(), { r: [0, 0, Math.PI / 2], p: [x, 0.34, z], name: 'part-vehicle' }));
  }
  g.add(mesh(box(3.2, 0.1, 1.52), CM.steelD(), { p: [2.1, 0.24, 0.9], name: 'part-vehicle' }));
}

function flowBuild() {
  const g = partGroup(station, 'cable');
  for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.SphereGeometry(0.03, 10, 8), CM.flow(), { name: 'part-cable' });
    b.visible = false;
    flowBalls.push(b);
    g.add(b);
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
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`电流 I = ${P.cur.toFixed(0)} A · ${calcP().toFixed(1)} kW`, 30, 62);
  ctx.fillText(`预计充满 t = ${calcT().toFixed(2)} h`, 30, 116);
  // SOC 曲线（恒流简化：从 soc0 线性到 100）
  ctx.strokeStyle = '#3a5a72'; ctx.strokeRect(40, 150, 240, 150);
  ctx.strokeStyle = '#35d8c8'; ctx.lineWidth = 3; ctx.beginPath();
  const y0 = 300 - (P.soc0 / 100) * 150;
  ctx.moveTo(40, y0); ctx.lineTo(280, 150); ctx.stroke(); ctx.lineWidth = 1;
  ctx.fillStyle = '#6f93a8'; ctx.font = '22px sans-serif';
  ctx.fillText(`SOC ${P.soc0.toFixed(0)}%→100%`, 292, 176);
  ctx.fillStyle = P.insul === 'ok' ? '#4ad07e' : '#ff6b57'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(P.insul === 'ok' ? '绝缘检测 正常 ✓' : '绝缘检测 失败 ⚠ 停机', 30, 342);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57';
    const a = state.alarm.includes('顺序') ? '急停顺序告警' : (state.alarm.includes('电流') ? '电流降额告警' : (state.alarm.includes('绝缘') ? '绝缘闭锁' : '告警'));
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(a, 318, 342);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  if (lampRedMesh) lampRedMesh.material.emissiveIntensity = (state.alarm || P.insul !== 'ok') ? 1.3 : 0.3;
  hudRefresh();
}

function stepAnim(dt) {
  // 能量流小球沿线缆滚动（充电中）
  if (P.charging && cableCurve) {
    for (let i = 0; i < flowBalls.length; i++) {
      flowT[i] = (flowT[i] + dt * 0.5) % 1;
      const pt = cableCurve.getPoint(flowT[i]);
      flowBalls[i].position.copy(pt);
      flowBalls[i].visible = true;
    }
  } else {
    for (const b of flowBalls) b.visible = false;
  }
  stepCharge(dt);
}

/* 充电演示动画（状态机：plug→shake→charge→finish→back） */
const demo = { on: false, phase: 'idle', t: 0 };
const GUN_HOME = { pos: [0.36, 0.98, -1.0], rot: [0, -Math.PI / 2, 0] };
const GUN_IN = { pos: [0.62, 0.95, 0.9], rot: [0, Math.PI / 2, 0] };

function startCharge() {
  if (demo.on) return;
  if (P.insul !== 'ok' || state.alarm) { toast('⚠ 存在告警（绝缘/电流/急停）——处置清警后再启动充电', 'warn', 3600); return; }
  if (P.charged) { toast('本次演示已充满——重置后可再来', '', 3000); return; }
  demo.on = true; demo.phase = 'plug'; demo.t = 0;
  toast('充电演示开始：插枪 → 握手 → 参数配置 → 恒流充电（GB/T 27930 教学简化）', '', 3800);
}
function stepCharge(dt) {
  if (!demo.on) return;
  demo.t += dt;
  const g = gunGroup;
  if (demo.phase === 'plug') {
    const k = Math.min(1, demo.t / 1.6);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    g.position.set(
      GUN_HOME.pos[0] + (GUN_IN.pos[0] - GUN_HOME.pos[0]) * e,
      GUN_HOME.pos[1] + (GUN_IN.pos[1] - GUN_HOME.pos[1]) * e + Math.sin(e * Math.PI) * 0.18,
      GUN_HOME.pos[2] + (GUN_IN.pos[2] - GUN_HOME.pos[2]) * e
    );
    g.rotation.y = GUN_HOME.rot[1] + (GUN_IN.rot[1] - GUN_HOME.rot[1]) * e;
    rebuildCable();
    if (k >= 1) { demo.phase = 'shake'; demo.t = 0; toast('握手阶段：枪头锁止 · 通信建立（教学简化）', '', 2600); }
  } else if (demo.phase === 'shake') {
    if (demo.t > 1.2) { demo.phase = 'charge'; demo.t = 0; P.plugged = true; P.charging = true; toast('参数配置完成：以 I=' + P.cur.toFixed(0) + ' A 恒流充电（教学式）', 'ok', 3000); applyParams(); }
  } else if (demo.phase === 'charge') {
    P.soc = +(P.soc + dt * 9).toFixed(2);
    if (P.soc >= 100) {
      P.soc = 100; P.charging = false; demo.phase = 'finish'; demo.t = 0;
      toast('✓ 充电完成：SOC 100%——结束阶段进入（记录→停机→拔枪）', 'ok', 3400);
      applyParams();
    }
  } else if (demo.phase === 'finish') {
    if (demo.t > 1.2) { demo.phase = 'back'; demo.t = 0; }
  } else if (demo.phase === 'back') {
    const k = Math.min(1, demo.t / 1.4);
    const e = k * k * (3 - 2 * k);
    g.position.set(
      GUN_IN.pos[0] + (GUN_HOME.pos[0] - GUN_IN.pos[0]) * e,
      GUN_IN.pos[1] + (GUN_HOME.pos[1] - GUN_IN.pos[1]) * e + Math.sin(e * Math.PI) * 0.18,
      GUN_IN.pos[2] + (GUN_HOME.pos[2] - GUN_IN.pos[2]) * e
    );
    g.rotation.y = GUN_IN.rot[1] + (GUN_HOME.rot[1] - GUN_IN.rot[1]) * e;
    rebuildCable();
    if (k >= 1) {
      demo.on = false; demo.phase = 'idle';
      P.plugged = false; P.charged = true;
      toast('✓ 演示结束：枪已归位——记录本次充电数据（教学演示）', 'ok', 3200);
      applyParams();
    }
  }
}

function setLine(o) {
  Object.assign(P, o);
  // 电流降额告警（双向）：超限 → 告警；回窗 → 只清电流类告警
  if (overCur() && !(state.alarm && state.alarm.includes('电流'))) {
    setAlarm('电流降额告警：I = ' + P.cur.toFixed(0) + ' A 超过枪线载流教学上限 ' + SPEC.curLimit + ' A——按设备铭牌降额设定（教学口径）');
  } else if (!overCur() && state.alarm && state.alarm.includes('电流')) {
    clearAlarm();
    toast('✓ 电流回窗：载流能力恢复余量——可继续充电', 'ok', 3000);
  }
  applyParams();
}

/* 绝缘检测分支（双向）：注入绝缘故障 → 桩停机闭锁告警红光；恢复 → 清警 */
function setInsul(v) {
  if (P.insul === v) return;
  P.insul = v;
  if (v === 'fail') {
    if (P.charging || demo.on) { demo.on = false; demo.phase = 'idle'; P.charging = false; }
    setAlarm('绝缘检测告警：直流绝缘检测不合格——桩体闭锁输出并停机（红光），排查枪线/车辆端绝缘后复位');
  } else {
    clearAlarm();
    toast('✓ 绝缘检测恢复：闭锁解除——绿灯复归，可重新启动充电', 'ok', 3400);
  }
  applyParams();
}

/* 急停流程排序（双向）：按下急停→车辆端停止→拔枪归位→记录上报；错序 → 告警 */
const ESTOP_LABEL = { press: '按下急停按钮', vstop: '车辆端停止充电', unplug: '拔枪归位', report: '记录与上报' };
function setEstopStep(key) {
  if (P.estopDone) { toast('急停流程已完成——重置后可再练', '', 2800); return; }
  const idx = P.estop.length;
  const want = ESTOP_SEQ[idx];
  if (key !== want) {
    setAlarm('急停顺序告警：第 ' + (idx + 1) + ' 步应为「' + ESTOP_LABEL[want] + '」——先断电再动枪，错序有电弧与带电插拔风险');
    return;
  }
  P.estop.push(key);
  if (key === 'press' && estopHead) estopHead.position.z = -0.952;
  if (key === 'unplug' && gunGroup && !demo.on) { gunGroup.position.set(...GUN_HOME.pos); gunGroup.rotation.set(...GUN_HOME.rot); rebuildCable(); }
  clearAlarm();
  if (P.estop.length === ESTOP_SEQ.length) {
    P.estopDone = true;
    toast('✓ 急停流程四步顺序正确完成：断电→停充→拔枪→记录（教学口径）', 'ok', 4000);
  } else {
    toast('✓ 第 ' + P.estop.length + ' 步：' + ESTOP_LABEL[key] + '——下一步 ' + ESTOP_LABEL[ESTOP_SEQ[P.estop.length]], 'ok', 3200);
  }
  applyParams();
}
function resetEstop() {
  P.estop = []; P.estopDone = false;
  if (estopHead) estopHead.position.z = -0.965;
  clearAlarm();
  applyParams();
}

function checkEval() {
  const bad = !!state.alarm || P.insul !== 'ok';
  showEval('充电工况复核（教学口径）', [
    ['充电电流 I', `${P.cur.toFixed(0)} A`, overCur()],
    ['充电功率 P', `${calcP().toFixed(1)} kW`, false],
    ['起始 SOC', `${P.soc0.toFixed(0)} %`, false],
    ['预计充满 t', `${calcT().toFixed(2)} h`, false],
    ['绝缘检测', P.insul === 'ok' ? '正常 ✓' : '失败 ⚠', P.insul !== 'ok'],
    ['急停流程', P.estopDone ? '四步全对 ✓' : `进度 ${P.estop.length}/4`, P.estop.length > 0 && !P.estopDone],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在告警或绝缘闭锁——按屏显告警处置：绝缘失败先排查枪线与车辆端、急停按「断电→停充→拔枪→记录」顺序重建流程。' : '充电窗口正常——流程与参数均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.cur = SPEC.curNom; P.soc0 = SPEC.socNom;
  P.insul = 'ok'; P.soc = SPEC.socNom;
  P.plugged = false; P.charging = false; P.charged = false;
  P.estop = []; P.estopDone = false;
  demo.on = false; demo.phase = 'idle';
  if (gunGroup) { gunGroup.position.set(...GUN_HOME.pos); gunGroup.rotation.set(...GUN_HOME.rot); rebuildCable(); }
  if (estopHead) estopHead.position.z = -0.965;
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
  front: { pos: [-2.9, 2.1, 5.2], tgt: [0.7, 0.9, 0.1] },
  side: { pos: [8.2, 2.2, 2.8], tgt: [1.2, 0.85, 0] },
  left: { pos: [-5.4, 2.1, 4.4], tgt: [0.3, 0.9, -0.4] },
  right: { pos: [7.8, 2.4, 4.6], tgt: [1.7, 0.8, 0.4] },
  top: { pos: [1.2, 7.2, 2.4], tgt: [1.2, 0.2, 0] },
  near: { pos: [2.8, 1.6, 4.4], tgt: [0.7, 1.0, -0.5] },
  far: { pos: [9.6, 5.2, 9.6], tgt: [1.2, 0.9, 0] },
  'pile-near': { pos: [0, 1.45, 1.15], tgt: [0, 1.15, -0.92] },
  'inlet-near': { pos: [-0.9, 1.3, 2.0], tgt: [0.5, 0.95, 0.9] },
  'estop-near': { pos: [0.72, 1.32, -0.1], tgt: [0.17, 1.05, -0.9] },
  'gun-near': { pos: [0.9, 1.15, 0.05], tgt: [0.36, 0.98, -1.0] },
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
  { q: 'GB/T 27930 直流充电流程四阶段的教学简化顺序是？', opts: ['充电→握手→配置→结束', '握手→参数配置→充电→结束', '绝缘检测→拔枪→握手→结束', '参数配置→结束→充电→握手'], correct: 1, why: '教学简化顺序：先握手（建立通信与确认）→ 参数配置（交换电压电流能力）→ 恒流/恒压充电 → 结束（记录停机拔枪）——本页演示动画按此四阶段推进。' },
  { q: '直流桩启动输出前必须做「绝缘检测」，其目的是？', opts: ['测量电价费率', '确认枪线与车辆高压回路绝缘正常，防止漏电触电', '检测轮胎气压', '校准显示屏亮度'], correct: 1, why: '绝缘检测不合格即闭锁输出（本页绝缘分支：失败→红光停机告警）——高压回路绝缘失效时带电输出有漏电与短路风险，检测是安全前置门。' },
  { q: '急停流程的正确顺序是？', opts: ['先拔枪再按急停', '按下急停按钮→车辆端停止充电→拔枪归位→记录上报', '先记录再按急停', '先拔枪再记录再停充'], correct: 1, why: '急停第一动作是按下急停按钮切断输出——「先断电再动枪」，错序（先拔枪）即带电插拔风险（本页排序分支：错序即告警）。' },
  { q: '充电电流设定从 60 A 提高到 120 A，预计充满时间将？', opts: ['延长一倍', '缩短一半——t = 待充容量 ÷ I，反比关系', '不变', '先缩短后延长'], correct: 1, why: '教学式 t = (100−SOC0)/100×60Ah ÷ I：SOC0=30 时 t 由 0.70h 变 0.35h——电流翻倍时间减半，但超过枪线载流上限（本页 100A 教学口径）须降额。' },
  { q: '本页「充电功率 P = I × 400V ÷ 1000」中 400 的含义是？', opts: ['电网频率', '教学式平台电压口径（V）——实际电压随车辆与桩协商动态变化', '电池温度', '线缆截面积'], correct: 1, why: '教学式把直流平台电压简化为 400V 恒定便于计算 P（I=60A→24kW）；真实充电电压由桩与车在参数配置阶段协商、随 SOC 变化——教学简化不引条目号。' },
  { q: '充电结束阶段（SOC 到 100%）的正确收尾是？', opts: ['直接拔枪走人', '记录数据→桩端停机→拔枪归位', '先拔枪再停机', '继续插枪保温'], correct: 1, why: '结束阶段先记录与正常停机再拔枪——与急停「先断电再动枪」同一原则的常态版；带载拔枪会拉电弧损伤枪头与充电口端子。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '四阶段/绝缘检测/急停顺序/电流联动四关都过了，充电桩岗位的要点就算过关。' : '回看第 4/5/6 章，重点复查充电曲线联动与绝缘、急停两条安全主线。'}</p></div>`;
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
  title: '岗位与充电桩认知',
  lesson: `<p>新能源汽车充电岗位（汽车维修工·教学参考口径）的核心：会<b>接桩、会操作、会判警、会急停</b>——充电安全是新能源维修的第一道门。</p><p>工位布局：直流充电桩（桩体/显示屏/急停按钮/状态指示灯/充电枪与线缆）+ 车位与待充车辆（车辆充电口在车身左侧）。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['充电电流', 'cur'], ['充电功率', 'pw'], ['预计充满', 't'], ['充电状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cur', `${P.cur.toFixed(0)} A`);
      hud.set('pw', `${calcP().toFixed(1)} kW`);
      hud.set('t', `${calcT().toFixed(2)} h`);
      hud.set('st', P.charged ? '已充满 ✓' : P.charging ? '充电中' : P.plugged ? '已插枪' : '待充电');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2.9, 2.1, 5.2], tgt: [0.7, 0.9, 0.1] },
});
CHAPTERS.push({
  title: '桩体结构与部件',
  lesson: `<p>直流充电桩五大件：<b>桩体</b>（功率模块/控制/计量）、<b>显示屏</b>（人机界面）、<b>急停按钮</b>（红色蘑菇头）、<b>状态指示灯</b>（绿常态/红告警）、<b>充电枪与线缆</b>；车辆侧对应<b>充电口</b>。</p><p>点选各部件看说明——急停按钮与状态灯的位置要形成肌肉记忆：异常发生时「先按急停」再想下一步。</p>`,
  mount(c) {
    const hud = hudCard([
      ['桩体', 'pl'], ['急停', 'es'], ['指示灯', 'lp'], ['枪线', 'gn'],
    ]);
    c.appendChild(hud.el);
    hud.set('pl', '功率/控制/计量');
    hud.set('es', '红蘑菇头·切断输出');
    hud.set('lp', '绿常态/红告警');
    hud.set('gn', '动力+通信+检测线');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '五大件+充电口'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [2.5, 2.3, 3.8], tgt: [0.35, 1.0, -0.7] },
});
CHAPTERS.push({
  title: '充电流程四阶段',
  lesson: `<p>GB/T 27930 教学简化四阶段：<b>握手</b>（插枪锁止、通信建立）→ <b>参数配置</b>（车桩交换电压/电流能力，确定本页 I）→ <b>充电</b>（恒流/恒压，SOC 上升）→ <b>结束</b>（记录→停机→拔枪）。</p><p>点「充电演示」看全过程：枪从桩侧移动到车辆充电口、握手后进入恒流充电、充满自动收枪归位——插枪后才有握手，拔枪永远在停机之后。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('充电演示（插枪→握手→充电→结束）', () => startCharge(), true));
    const hud = hudCard([
      ['阶段', 'ph'], ['SOC', 'soc'], ['枪状态', 'gn'], ['能量流', 'fl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const names = { idle: '待演示', plug: '插枪', shake: '握手', charge: '参数配置/充电', finish: '结束记录', back: '拔枪归位' };
      hud.set('ph', demo.on ? names[demo.phase] : (P.charged ? '已完成 ✓' : '待演示'));
      hud.set('soc', `${P.soc.toFixed(0)} %`);
      hud.set('gn', P.plugged ? '已插枪' : '在枪座');
      hud.set('fl', P.charging ? '线缆流动中' : '停止');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.95, 1.9, 1.75], tgt: [0.5, 0.95, 0.75] },
});
CHAPTERS.push({
  title: '充电曲线与参数联动',
  lesson: `<p>教学式：<b>功率 P = I × 400V ÷ 1000（kW）</b>；<b>预计充满 t = 待充容量 ÷ I = (100−SOC0)/100 × 60Ah ÷ I（h）</b>——电流翻倍、时间减半。</p><p>拖动电流/起始 SOC 滑块，屏上 SOC 曲线斜率与充满时间实时变化：<b>I &gt; 100A → 电流降额告警</b>（枪线载流教学上限）——「快充」不是无上限，受线缆与枪头载流能力约束。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '充电电流设定 I', min: SPEC.curMin, max: SPEC.curMax, step: 2, value: P.cur, unit: ' A', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ cur: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '起始 SOC', min: SPEC.socMin, max: SPEC.socMax, step: 5, value: P.soc0, unit: ' %', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ soc0: v }); this._sync(); } }));
    const hud = hudCard([
      ['电流 I', 'cur'], ['功率 P', 'pw'], ['充满 t', 't'], ['载流判定', 'jd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cur', `${P.cur.toFixed(0)} A`);
      hud.set('pw', `${calcP().toFixed(1)} kW`);
      hud.set('t', `${calcT().toFixed(2)} h`);
      hud.set('jd', overCur() ? '超限降额 ⚠' : '窗口内 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 1.45, 1.15], tgt: [0, 1.15, -0.92] },
});
CHAPTERS.push({
  title: '绝缘检测分支（双向）',
  lesson: `<p>直流桩每次输出前先做<b>绝缘检测</b>：检测枪线与车辆高压回路对地绝缘——不合格即<b>闭锁输出并停机</b>（状态灯转红）。</p><p><b>双向演示</b>：注入「绝缘故障」→ 桩停机告警红光、禁止启动充电；切回「绝缘正常」→ 清警复绿、恢复可充。排查顺序（教学）：枪头端子 → 线缆破损 → 车辆端高压回路。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '绝缘正常（常态）'], ['fail', '注入绝缘故障']], P.insul === 'fail' ? 'fail' : 'ok', (k) => { setInsul(k); this._sync(); }));
    c.appendChild(mkWideBtn('充电工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['绝缘检测', 'in'], ['输出闭锁', 'bl'], ['状态灯', 'lp'], ['启动充电', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('in', P.insul === 'ok' ? '正常 ✓' : '失败 ⚠');
      hud.set('bl', P.insul === 'ok' ? '解除 ✓' : '闭锁 ⚠');
      hud.set('lp', (P.insul === 'ok' && !state.alarm) ? '绿 ✓' : '红 ⚠');
      hud.set('st', P.insul === 'ok' && !state.alarm ? '可启动' : '禁止启动');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.85, 1.4, 0.4], tgt: [-0.1, 1.05, -0.95] },
});
CHAPTERS.push({
  title: '急停流程排序（双向）',
  lesson: `<p>急停流程四步（教学顺序）：<b>①按下急停按钮</b>（切断输出）→ <b>②车辆端停止充电</b> → <b>③拔枪归位</b> → <b>④记录与上报</b>——先断电再动枪是铁序。</p><p><b>双向演示</b>：先点「拔枪归位」→ 急停顺序告警（带电插拔风险）；点「重置流程」后按 ①→②→③→④ 依次点击 → 四步全对通过。</p>`,
  mount(c) {
    c.appendChild(mkChips([['press', '①按下急停'], ['vstop', '②车辆端停止'], ['unplug', '③拔枪归位'], ['report', '④记录上报']], '', (k) => { setEstopStep(k); this._sync(); }));
    c.appendChild(mkWideBtn('重置流程', () => { resetEstop(); this._sync(); }, false));
    const hud = hudCard([
      ['流程进度', 'pg'], ['当前步骤', 'cs'], ['断电', 'pw'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pg', `${P.estop.length}/4`);
      hud.set('cs', P.estopDone ? '全对完成 ✓' : (P.estop.length ? ESTOP_LABEL[ESTOP_SEQ[P.estop.length - 1]] + ' ✓' : '待开始'));
      hud.set('pw', P.estop.length >= 1 ? '已切断 ✓' : '未切断');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.72, 1.32, -0.05], tgt: [0.17, 1.05, -0.9] },
});
CHAPTERS.push({
  title: '运维要点与随堂检测',
  lesson: `<p>充电桩日常运维要点（教学）：枪头端子目检（烧蚀/异物）、线缆破损检查、屏显告警判读、急停按钮功能月检——绝缘告警与顺序告警是本页两条安全主线。</p><p>六道题依次检查：四阶段顺序、绝缘检测目的、急停顺序、电流-时间反比、教学式 400V 口径、结束收尾。六题全对，充电桩岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('充电工况复核', () => checkEval(), true));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || P.insul !== 'ok' ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7.0, 4.0, 6.5], tgt: [1.0, 0.9, 0] },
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
    const key = 'edulab-gjevc-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'pile-near', 'inlet-near', 'estop-near', 'gun-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.cur = 120; setLine({ cur: 120 }); }
    if (i === 4) setInsul('fail');
    if (i === 5) { P.estop = ['press', 'vstop']; if (estopHead) estopHead.position.z = -0.952; applyParams(); }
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
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjEvCharger = {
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
  setInsul,
  setEstopStep,
  resetEstop,
  startCharge,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      cur: P.cur,
      soc0: P.soc0,
      soc: P.soc,
      insul: P.insul,
      estopLen: P.estop.length,
      estopDone: P.estopDone,
      p: calcP(),
      t: calcT(),
      overCur: overCur(),
      plugged: P.plugged,
      charging: P.charging,
      charged: P.charged,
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
  pileBuild();
  screenBuild();
  estopBuild();
  lampBuild();
  gunBuild();
  cableBuild();
  inletBuild();
  vehicleBuild();
  flowBuild();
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
  window.__gjEvCharger.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-ev-charger] boot failed:', err);
}

window.addEventListener('resize', onResize);
