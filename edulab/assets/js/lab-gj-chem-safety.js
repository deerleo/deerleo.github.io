/* EduLab · 工匠学院 lab-gj-chem-safety.js — 化工安全员三维互动实训（化工安全员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-39 boiler 骨架上整编，场景为化工厂区俯视重建）。
   培训依据：《安全员（化工安全员）国家职业技能标准》（2025 年版·试行）职业编码 6-31-06-00（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「关键储罐排查」「消防设施检查与使用」「人员疏散组织」
     「特殊作业安全监护（动火作业）」「应急预案演练」层级，不编造条目号；
     术语（储罐区/围堰/泄漏扩散/警戒区/风向标/疏散路线/动火作业票/应急演练）与标准及通用安全管理用词一致。
   教学核心：化工厂区俯视（储罐区+围堰+装置区精馏塔/换热器/管廊+消防设施+风向标+疏散路线+警戒区）+
     泄漏扩散粒子云（沿风向漂移）+ 泄漏量/风速 → 扩散半径与警戒区半径联动（R=6√Q·(1+0.35v)，教学式）+
     动火作业票流程 8 步排序（漏项 → 违规告警，双向冒烟断言）。
   教学参数：泄漏量 0.5~10 kg/s（默认 3）、风速 0~12 m/s（默认 5）；R = 6×√Q×(1+0.35v)，
     Q=3/v=5 → R≈28.5 m，警戒半径 1.5R≈43 m（教学口径，真实扩散需专业模型）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// 化工安全教学基准（教学口径）
const SPEC = {
  qMin: 0.5, qMax: 10, qNom: 3,     // 泄漏量 kg/s
  vMin: 0, vMax: 12, vNom: 5,       // 风速 m/s
};

// 泄漏扩散教学式：R = 6×√Q×(1+0.35v)，警戒半径 = 1.5R（教学口径）
const calcR = () => 6 * Math.sqrt(P.leakRate) * (1 + 0.35 * P.wind);
const calcRWarn = () => calcR() * 1.5;

// 动火作业票流程排序（正确顺序即数组顺序；漏项 → 违规告警）
const FIRE_STEPS = [
  { key: 'risk',   name: '① 风险辨识', reason: '未辨识动火点周边可燃物与风险就开始作业，属于无证冒险（特殊作业危害辨识）' },
  { key: 'gas',    name: '② 气体检测', reason: '动火前必须进行可燃气体检测分析，检测不合格严禁动火' },
  { key: 'measure', name: '③ 安全措施确认', reason: '清理可燃物、配灭火器材、接斗防火花等措施未确认不得动火' },
  { key: 'approve', name: '④ 动火票审批签发', reason: '无动火作业票动火属于严重违章（特殊作业安全条件）' },
  { key: 'guard',  name: '⑤ 监护人到位', reason: '动火全程须有监护人持证在位，缺监护人不得作业' },
  { key: 'work',   name: '⑥ 动火作业', reason: '票未签发或监护缺位就动火，属于违章作业' },
  { key: 'accept', name: '⑦ 完工验收', reason: '作业完毕未检查现场余火与清理情况就撤人，易留下复燃隐患' },
  { key: 'close',  name: '⑧ 票据关闭', reason: '动火票须完工验收后关闭存档，闭环管理' },
];

const P = { leakRate: 3, wind: 5 };   // 泄漏量 kg/s / 风速 m/s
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 精馏装置。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x121a22, 30, 90);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(7.0, 6.6, 11.5);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 1.4;
  controls.maxDistance = 60;
  controls.target.set(0, 5.2, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.9));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
  keyLight.position.set(10, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 16; keyLight.shadow.camera.bottom = -16;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-11, 9, -8);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 50, 44, 2);
  topl.position.set(0, 12, 6);
  scene.add(topl);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2a3844');
  gr.addColorStop(0.45, '#17222b');
  gr.addColorStop(1, '#0c1218');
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
  gr.addColorStop(0, '#e6edf3'); gr.addColorStop(0.5, '#96a2ae'); gr.addColorStop(1, '#3b444c');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t })));
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0x9aa6b0, roughness: 0.38, metalness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide }),
  vessel: () => new THREE.MeshPhysicalMaterial({ color: 0xa6b2bc, roughness: 0.4, metalness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
  tray: () => stdMat(0x6e7a84, 0.5, 0.55),
  liquid: () => new THREE.MeshStandardMaterial({ color: 0x39a2c8, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.8 }),
  pipe: () => stdMat(0xa8b2ba, 0.42, 0.5),
  pipeSteam: () => stdMat(0xc4553a, 0.45, 0.35),
  pipeWater: () => stdMat(0x3a72b8, 0.45, 0.35),
  insulation: () => stdMat(0xb9c0c4, 0.6, 0.15),
  handwheel: () => stdMat(0xc44238, 0.45, 0.3),
  pumpBody: () => stdMat(0x3d6a8f, 0.45, 0.4),
  motor: () => stdMat(0x39424c, 0.5, 0.35),
  panel: () => new THREE.MeshPhysicalMaterial({ color: 0xe4e2da, roughness: 0.5, metalness: 0.05, clearcoat: 0.3 }),
  gaugeFace: () => stdMat(0xf2f0e8, 0.4, 0.02),
  gaugeRim: () => stdMat(0x39424c, 0.4, 0.5),
  flame: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffa840, emissiveIntensity: 1.2, roughness: 0.4 }),
  bubbles: () => new THREE.MeshBasicMaterial({ color: 0xdff2fb, transparent: true, opacity: 0.9 }),
  steel: () => stdMat(0x7c868e, 0.45, 0.7),
  rail: () => stdMat(0xc9a24a, 0.42, 0.6),
};

function mesh(geo, mat, opts = {}) {
  const o = new THREE.Mesh(geo, mat);
  if (opts.p) o.position.set(...opts.p);
  if (opts.r) o.rotation.set(...opts.r);
  o.castShadow = !!opts.cast;
  o.receiveShadow = !!opts.recv;
  if (opts.name) o.name = opts.name;
  return o;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 24, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

/* 管道工厂：沿 CatmullRom 曲线的 TubeGeometry */
function makePipe(pts, radius, mat) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, 40, radius, 10, false);
  const o = mesh(geo, mat, { cast: true });
  o.userData.curve = curve;
  return o;
}

/* 部件注册表（点选识别 + 标签）— 10 个 ≥8 */
const PARTS = [
  { key: 'tankfarm', name: '储罐区（3 立式储罐）', anchor: [-24, 5, 16], desc: '关键储罐是排查重点（标准「能排查关键储罐」）：罐体/安全阀/液位计定期检查，罐间距与储量须符合防火设计。' },
  { key: 'dike', name: '罐区围堰', anchor: [-22, 1.2, 28], desc: '围堰把泄漏液态物料圈在堰内防扩散：堰体完好无裂缝、导排口畅通是储罐区检查项。' },
  { key: 'tower', name: '精馏塔（装置区）', anchor: [0, 8, 6], desc: '装置区核心塔器：高处法兰/阀门是泄漏高发点，巡查走位与登高作业须执行特殊作业管理。' },
  { key: 'exchanger', name: '换热器（装置区）', anchor: [8, 1.6, -2], desc: '卧式换热器：壳程管程法兰密封点泄漏排查、区域通风是日常巡检内容。' },
  { key: 'rack', name: '管廊', anchor: [2, 4.5, -1], desc: '管廊架集中敷设工艺管线：腐蚀减薄与支撑锈蚀是隐患排查重点（风险隐患排查治理导则）。' },
  { key: 'leak', name: '泄漏点（1 号罐底）', anchor: [-26, 1.2, 16], desc: '模拟泄漏源：泄漏量与风速决定扩散范围——发现泄漏立即报警、组织疏散、设警戒区。' },
  { key: 'warnzone', name: '警戒区（扩散范围）', anchor: [-26, 0.2, 16], desc: '按扩散半径 1.5 倍设置警戒线：无关人员不得进入，警戒区随扩散范围动态调整。' },
  { key: 'route', name: '疏散路线', anchor: [-14, 0.3, -2], desc: '标准「能组织人员疏散」：沿上风向疏散至应急集合点，路线须保持畅通并定期演练。' },
  { key: 'fire', name: '消防设施（消火栓/灭火器箱）', anchor: [-10, 1.4, -8], desc: '标准「能检查消防设施、使用安全消防设施」：消火栓水压、灭火器压力表与有效期是检查项。' },
  { key: 'windsock', name: '风向标', anchor: [18, 6.5, 10], desc: '风向标指示实时风向：泄漏疏散必须向上风向撤离——应急决策的第一参考。' },
  { key: 'control', name: '控制室', anchor: [30, 3, -14], desc: '装置控制中心：应急状态下承担停车联锁与指挥通讯职能，应急演练脚本由安全员编制（标准要求）。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 场景建模 ============================== */

const machine = new THREE.Group();
function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

/* ============================== 化工厂区建模（俯视沙盘） ============================== */

let leakParticles = [], warnDisk = null, warnRing = null, windSock = null, routeMeshes = [];
let leakOn = false;

/* 厂区材质（独立表） */
const CME = {
  ground: () => stdMat(0x333d47, 0.95, 0.04),
  road: () => stdMat(0x2a323a, 0.9, 0.02),
  tank: () => stdMat(0xb8c2c9, 0.35, 0.55),
  tankDark: () => stdMat(0x8d979e, 0.4, 0.5),
  dike: () => stdMat(0x6a7480, 0.7, 0.2),
  tower: () => stdMat(0xa8b4bd, 0.35, 0.6),
  rack: () => stdMat(0x565e66, 0.5, 0.5),
  pipe: () => stdMat(0x9aa4ac, 0.4, 0.6),
  red: () => stdMat(0xb0413a, 0.5, 0.25),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
  water: () => new THREE.MeshPhysicalMaterial({ color: 0x3f7d9c, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.7 }),
  routeG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x1c5a2c, emissiveIntensity: 0.9, roughness: 0.5, transparent: true, opacity: 0.85 }),
  warn: () => new THREE.MeshStandardMaterial({ color: 0xc04338, emissive: 0x5a1210, emissiveIntensity: 0.55, roughness: 0.5, transparent: true, opacity: 0.3, depthWrite: false }),
  smoke: () => new THREE.MeshStandardMaterial({ color: 0x9aa8b2, transparent: true, opacity: 0.32, roughness: 0.8, depthWrite: false }),
};

/* 地面与道路 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(64, 48), CME.ground(), { r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(mesh(box(88, 0.08, 8), CME.road(), { p: [0, 0.06, -2], recv: true }));
  g.add(mesh(box(8, 0.08, 62), CME.road(), { p: [34, 0.06, 20], recv: true }));
  machine.add(g);
}

/* 储罐区：3 立罐 + 围堰 */
function tankBuild() {
  const g = partGroup('tankfarm');
  const tanks = [[-26, 21], [-26, 11], [-16, 16]];
  for (const [x, z] of tanks) {
    g.add(mesh(cyl(3.5, 3.5, 7, 24), CME.tank(), { p: [x, 3.5, z], cast: true }));
    g.add(mesh(cyl(3.55, 3.55, 0.5, 24), CME.tankDark(), { p: [x, 6.9, z] }));
    g.add(mesh(cyl(0.5, 0.5, 0.8, 10), CME.tankDark(), { p: [x, 7.4, z] }));
    g.add(mesh(box(0.6, 1.6, 0.4), CME.tankDark(), { p: [x + 3.3, 1.4, z] })); // 罐底进出口
  }
}
function dikeBuild() {
  const g = partGroup('dike');
  const w = 24, d = 26, cx = -21, cz = 16, h = 1.2;
  g.add(bakedMesh([
    [box(w, h, 0.9), cx, h / 2, cz - d / 2],
    [box(w, h, 0.9), cx, h / 2, cz + d / 2],
    [box(0.9, h, d), cx - w / 2, h / 2, cz],
    [box(0.9, h, d), cx + w / 2, h / 2, cz],
  ], CME.dike()));
}

/* 装置区：精馏塔 + 换热器 + 管廊 */
function towerBuild() {
  const g = partGroup('tower');
  g.add(mesh(cyl(1.5, 1.5, 14, 22), CME.tower(), { p: [0, 7, 6], cast: true }));
  g.add(mesh(cyl(1.55, 1.55, 0.5, 22), CME.tankDark(), { p: [0, 14.2, 6] }));
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.TorusGeometry(1.52, 0.06, 6, 22), CME.tankDark(), { p: [0, 2.5 + i * 3.2, 6], r: [Math.PI / 2, 0, 0] }));
  g.add(mesh(box(0.4, 0.4, 3), CME.pipe(), { p: [1.9, 2, 7.5] })); // 塔底管线
}
function exchangerBuild() {
  const g = partGroup('exchanger');
  const hx = mesh(cyl(1.0, 1.0, 4.4, 18), CME.tank(), { p: [0, 1.6, 0], r: [0, 0, Math.PI / 2], cast: true });
  g.add(hx);
  g.add(mesh(cyl(0.7, 0.7, 0.8, 14), CME.tankDark(), { p: [2.4, 1.6, 0] }));
  g.add(bakedMesh([
    [box(0.5, 1.2, 1.2), -1.6, 0.6, 0],
    [box(0.5, 1.2, 1.2), 1.6, 0.6, 0],
  ], CME.rack()));
  g.position.set(8, 0, -2);
}
function rackBuild() {
  const g = partGroup('rack');
  for (let i = 0; i < 5; i++) g.add(mesh(box(0.35, 4.2, 0.35), CME.rack(), { p: [-8 + i * 5, 2.1, -1] }));
  g.add(bakedMesh([
    [box(22, 0.3, 0.35), 0, 4.3, -1.5],
    [box(22, 0.3, 0.35), 0, 4.3, -0.5],
  ], CME.rack()));
  for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.28, 0.28, 22, 10), CME.pipe(), { p: [0, 4.8 + i * 0.62, -1], r: [0, 0, Math.PI / 2] }));
}

/* 泄漏点 */
function leakBuild() {
  const g = partGroup('leak');
  g.add(mesh(cyl(0.5, 0.5, 0.6, 12), CME.red(), { p: [-26, 1.3, 16] }));
  g.add(mesh(cyl(0.24, 0.24, 1.4, 8), CME.pipe(), { p: [-24.5, 1.6, 16], r: [0, 0, Math.PI / 2] }));
}

/* 警戒区（扩散范围盘+环，scale 联动） */
function warnBuild() {
  const g = partGroup('warnzone');
  warnDisk = mesh(new THREE.CircleGeometry(1, 40), CME.warn(), { p: [-26, 0.18, 16], r: [-Math.PI / 2, 0, 0] });
  warnRing = mesh(new THREE.RingGeometry(0.96, 1, 40), new THREE.MeshStandardMaterial({ color: 0xd8544a, emissive: 0x6a1410, emissiveIntensity: 0.9, transparent: true, opacity: 0.75, side: THREE.DoubleSide }), { p: [-26, 0.2, 16], r: [-Math.PI / 2, 0, 0] });
  g.add(warnDisk);
  g.add(warnRing);
}

/* 疏散路线（L 形发光条带） */
function routeBuild() {
  const g = partGroup('route');
  const segs = [
    [box(1.4, 0.06, 22), -26, 0.3, -3],
    [box(30, 0.06, 1.4), -11, 0.3, -9],
    [box(24, 0.06, 1.4), 16, 0.3, -9],
  ];
  for (const [geo, x, y, z] of segs) {
    const m = mesh(geo, CME.routeG(), { p: [x, y, z] });
    routeMeshes.push(m);
    g.add(m);
  }
}

/* 消防设施：消火栓×2 + 灭火器箱 + 消防池 */
function fireBuild() {
  const g = partGroup('fire');
  for (const [x, z] of [[-10, -8], [14, 18]]) {
    g.add(mesh(cyl(0.35, 0.45, 1.6, 12), CME.red(), { p: [x, 0.8, z], cast: true }));
    g.add(mesh(cyl(0.2, 0.2, 0.3, 10), CME.white(), { p: [x, 1.75, z] }));
  }
  g.add(mesh(box(1.2, 1.4, 0.7), CME.red(), { p: [8, 0.7, 6], cast: true }));
  g.add(mesh(box(0.9, 0.5, 0.1), CME.white(), { p: [8, 0.9, 6.38] }));
  g.add(mesh(box(10, 0.3, 7), CME.water(), { p: [-32, 0.3, -14] })); // 消防池
  g.add(mesh(box(10.4, 0.5, 7.4), CME.white(), { p: [-32, 0.25, -14] }));
}

/* 风向标（杆+风向袋） */
function windBuild() {
  const g = partGroup('windsock');
  g.add(mesh(cyl(0.22, 0.3, 10, 12), CME.rack(), { p: [18, 5, 10] }));
  windSock = new THREE.Group();
  windSock.add(mesh(cyl(0.5, 0.16, 2.6, 12), CME.red(), { p: [0, 0, 0], r: [Math.PI / 2, 0, 0] }));
  windSock.add(mesh(cyl(0.16, 0.4, 1.4, 12), CME.white(), { p: [0, 0, 1.6], r: [Math.PI / 2, 0, 0] }));
  windSock.position.set(18, 9.6, 10);
  g.add(windSock);
}

/* 控制室 */
function controlBuild() {
  const g = partGroup('control');
  g.add(bakedMesh([
    [box(7, 5.5, 4.5), 0, 2.75, 0],
    [box(7.4, 0.4, 4.9), 0, 5.6, 0],
  ], CME.white()));
  for (let i = 0; i < 3; i++) g.add(mesh(box(1.4, 1.1, 0.12), stdMat(0x25465e, 0.3, 0.1), { p: [-2.2 + i * 2.2, 3.2, 2.3] }));
  g.position.set(30, 0, -14);
}

/* 泄漏粒子云 */
function leakFxBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  for (let i = 0; i < 30; i++) {
    const d = mesh(new THREE.SphereGeometry(0.55 + (i % 4) * 0.18, 10, 8), CME.smoke(), {});
    d.visible = false;
    d.userData.t = Math.random();
    g.add(d);
    leakParticles.push(d);
  }
  machine.add(g);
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

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与应急动态 ============================== */

const state = {
  alarm: null,
  leak: false,           // 泄漏进行
  evac: false,           // 疏散高亮
  fireFlow: { progress: 0, done: false, lastWrong: null, msg: '按动火票流程依次点选（风险辨识 → 气体检测 → 措施确认 → 审批签发 → 监护到位 → 动火 → 验收 → 关票）' },
  T: 26, press: 0,
  running2: false, runW: 0, cleaned: false, press2: null,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 泄漏启停 */
function setLeak(b) {
  leakOn = !!b;
  state.leak = leakOn;
  if (leakOn) setAlarm(`泄漏发生：1 号罐底泄漏 ${P.leakRate} kg/s——立即报警、组织疏散、设警戒区（扩散半径 ${calcR().toFixed(0)} m）`);
  else clearAlarm();
}

/* 疏散演示 */
function evacDemo(b) {
  state.evac = !!b;
  if (b) toast('疏散路线高亮：沿上风向撤离至应急集合点', 'ok', 3200);
}

/* 动火票排序（工单双向落点） */
function firePick(key) {
  const f = state.fireFlow;
  if (f.done) return;
  const next = FIRE_STEPS[f.progress];
  if (next && key === next.key) {
    f.progress += 1;
    f.lastWrong = null;
    f.msg = `✓ ${next.name} 完成（${f.progress}/${FIRE_STEPS.length}）`;
    if (f.progress >= FIRE_STEPS.length) {
      f.done = true;
      clearAlarm();
      f.msg = '✓ 动火票流程闭环——票据关闭存档。';
    }
  } else {
    const wrong = FIRE_STEPS.find((x) => x.key === key);
    f.lastWrong = key;
    f.msg = `✗ 流程错误：${wrong ? wrong.name.replace(/^[①-⑧] /, '') : key} —— ${wrong ? wrong.reason : '此刻不能执行'}`;
    setAlarm(`违规告警：${f.msg.slice(7, 70)}`);
  }
  refreshFireUI();
}
function fireReset() {
  state.fireFlow = { progress: 0, done: false, lastWrong: null, msg: '按动火票流程依次点选（风险辨识 → 气体检测 → 措施确认 → 审批签发 → 监护到位 → 动火 → 验收 → 关票）' };
  refreshFireUI();
}
function refreshFireUI() {
  const box = $('gjFireSort');
  if (!box) return;
  const cnt = box.querySelector('#gjFireCnt');
  if (cnt) cnt.textContent = `${state.fireFlow.progress}/${FIRE_STEPS.length}`;
  const msg = box.querySelector('.sort-msg');
  if (msg) { msg.textContent = state.fireFlow.msg.slice(0, 130); msg.classList.toggle('bad', !!state.fireFlow.lastWrong); }
  [...box.querySelectorAll('.sort-step')].forEach((b) => {
    const idx = FIRE_STEPS.findIndex((x) => x.key === b.dataset.key);
    b.classList.toggle('ok', idx < state.fireFlow.progress);
    b.classList.toggle('next', !!(FIRE_STEPS[state.fireFlow.progress] && FIRE_STEPS[state.fireFlow.progress].key === b.dataset.key));
    b.disabled = idx < state.fireFlow.progress;
  });
}

/* 泄漏粒子与警戒区更新 */
function stepSafety(dt) {
  const R = calcR();
  warnDisk.scale.setScalar(R);
  warnRing.scale.setScalar(R);
  warnDisk.visible = warnRing.visible = leakOn;
  // 风向袋随风速抬升+微摆
  if (windSock) {
    const lift = THREE.MathUtils.clamp(P.wind / 12, 0, 1);
    windSock.rotation.x = -lift * 1.35 + Math.sin(performance.now() * 0.001 * (1 + P.wind * 0.3)) * 0.06;
    windSock.rotation.y = 0.4;
  }
  // 疏散高亮闪烁
  const blink = state.evac ? 0.55 + 0.45 * Math.sin(performance.now() * 0.005) : 0;
  for (const m of routeMeshes) { m.material.emissiveIntensity = state.evac ? 0.4 + blink * 1.8 : 0.9; }
  // 泄漏粒子
  for (const p of leakParticles) {
    if (!leakOn) { p.visible = false; continue; }
    p.visible = true;
    p.userData.t += dt * 0.12;
    if (p.userData.t > 1) p.userData.t = 0;
    const t = p.userData.t;
    const dir = new THREE.Vector3(1, 0, -0.25).normalize(); // 沿风向（+X 偏南）
    const spread = t * R * 0.85;
    p.position.set(
      -26 + dir.x * spread + (t * 14 - 7) * 0.22 * Math.sin(t * 9 + p.userData.t0 || 0) + (p.userData.seedX || 0) * t * 6,
      1.2 + Math.sin(t * Math.PI) * (3 + t * 4),
      16 + dir.z * spread + (p.userData.seedZ || (p.userData.seedZ = (Math.random() - 0.5) * 8)) * t * 0.8
    );
    p.material.opacity = 0.36 * (1 - t);
    p.scale.setScalar(0.6 + t * 2.4);
  }
  // 旧温控兼容
  state.T = 26;
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepSafety(dtv);
}

/* 排序 UI 构建（动火票） */
function buildFireBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjFireSort';
  wrap.appendChild(el('div', 'sort-head', `动火作业票流程排序 <b id="gjFireCnt">${state.fireFlow.progress}/${FIRE_STEPS.length}</b>`));
  let seed = 20261125;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = FIRE_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === FIRE_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  const steps = el('div', 'sort-steps');
  for (const key of arr) {
    const st = FIRE_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', st.name);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const f = state.fireFlow;
      const isNext = FIRE_STEPS[f.progress] && FIRE_STEPS[f.progress].key === key;
      firePick(key);
      if (!isNext) {
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      }
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg' + (state.fireFlow.lastWrong ? ' bad' : ''), state.fireFlow.msg.slice(0, 130)));
  return wrap;
}

function checkFireFacility() {
  showEval('消防设施检查', [
    ['消火栓水压', '正常（≥0.25 MPa）', false],
    ['灭火器压力表', '绿区 / 有效期内', false],
    ['消防池水位', '2/3 以上', false],
    ['通道畅通', '无占堵', false],
  ], '消防设施检查通过——「能检查消防设施」是安全员日常巡查的基本项。');
}

function checkLeak() {
  const R = calcR();
  showEval('泄漏扩散与警戒复核', [
    ['泄漏量', `${P.leakRate.toFixed(1)} kg/s`, false],
    ['风速', `${P.wind.toFixed(1)} m/s`, false],
    ['扩散半径 R', `${R.toFixed(0)} m`, false],
    ['警戒半径 1.5R', `${calcRWarn().toFixed(0)} m`, false],
  ], '扩散范围随风速增大——警戒区随扩散动态调整（教学式，真实场景以专业扩散模型为准）。');
}

/* 兼容保留（boiler 旧引用） */
function stepBoiler(dt) { stepSafety(dt); }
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
  front: { pos: [10, 34, 46], tgt: [-6, 0, 6] },
  side: { pos: [50, 30, 10], tgt: [0, 2, 4] },
  left: { pos: [-44, 30, 26], tgt: [-8, 2, 8] },
  right: { pos: [44, 30, 26], tgt: [4, 2, 4] },
  top: { pos: [-2, 66, 8], tgt: [-4, 0, 4] },
  near: { pos: [-14, 12, 32], tgt: [-24, 3, 16] },
  far: { pos: [28, 44, 58], tgt: [-6, 0, 6] },
  'tank-near': { pos: [-16, 10, 28], tgt: [-24, 4, 17] },
  'tower-near': { pos: [6, 12, 16], tgt: [0, 8, 6] },
  'fire-near': { pos: [-5, 5, -3], tgt: [-10, 1.5, -8] },
  'wind-near': { pos: [13, 11, 16], tgt: [18, 8, 10] },
  'route-near': { pos: [-16, 14, 12], tgt: [-14, 0, -4] },
  'warn-near': { pos: [-12, 16, 30], tgt: [-26, 1, 20] },
  'ctrl-near': { pos: [24, 8, -6], tgt: [30, 3, -14] },
};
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
  const val = el('span', 'ctl-val', (fmt ? fmt(value) : value) + unit);
  const apply = () => {
    const v = parseFloat(inp.value);
    val.textContent = (fmt ? fmt(v) : v) + unit;
    onInput && onInput(v);
  };
  inp.addEventListener('input', apply);
  wrap.append(lab, inp, val);
  wrap.setValue = (v) => { inp.value = v; apply(); };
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
    const hits = raycaster.intersectObjects(machine.children, true);
    const hit = hits.find((h) => {
      if (!h.object.visible) return false;
      let o = h.object;
      while (o) { if (o.userData && o.userData.noPick) return false; o = o.parent; }
      return true;
    });
    if (!hit) { setPicked(null); return; }
    let o = hit.object, key = null;
    while (o && !key) {
      const m = o.name && o.name.match(/^part-(\w+)$/);
      if (m) key = m[1];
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
    const ch = CHAPTERS[currentCh];
    if (ch.pickInfo) ch.pickInfo(p);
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
  { q: '泄漏发生后，人员疏散的正确方向是？', opts: ['下风向快速撤离', '向上风向（逆风）撤离至应急集合点', '原地等待', '往泄漏点查看'], correct: 1, why: '泄漏云团沿风向漂移——向上风向撤离才能脱离扩散范围；风向标是应急决策第一参考（标准「能组织人员疏散」）。' },
  { q: '动火作业前必须完成的首要步骤是？', opts: ['直接动火', '风险辨识与可燃气体检测分析', '通知班组', '清理工具'], correct: 1, why: '动火前须进行危害辨识与可燃气体检测分析，检测合格并履行审批后才可作业——无票动火属严重违章（特殊作业安全条件）。' },
  { q: '罐区围堰的主要作用是？', opts: ['美化厂区', '把泄漏液态物料圈在堰内防止扩散', '支撑罐体', '防雷'], correct: 1, why: '围堰容纳泄漏液体、限制流淌扩散，堰体完好与导排畅通是储罐区检查项（关键储罐排查）。' },
  { q: '其他条件不变，风速增大时泄漏扩散半径会？', opts: ['减小', '不变', '增大', '先减后增'], correct: 2, why: '教学式 R=6√Q×(1+0.35v)：风速 v 越大扩散范围越大，警戒半径（1.5R）随之扩大。' },
  { q: '灭火器压力表指针在红区表示？', opts: ['压力正常', '压力不足（失效），须更换或再充装', '过压', '已使用过'], correct: 1, why: '压力表红区=失压失效——「能检查消防设施」要求灭火器压力与有效期纳入日常巡查。' },
  { q: '应急预案演练脚本由谁编制并组织开展演练？', opts: ['操作工', '安全员', '门卫', '供货商'], correct: 1, why: '标准明确「能编制应急预案演练脚本，组织开展应急预案演练」——演练是应急能力的检验方式。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '疏散、动火票、扩散警戒、消防检查全过关，可以持证上岗了。' : '回看第 3/6 章：扩散警戒与动火票闭环是安全员的两条命。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·燃气锅炉运行情境） ============================== */

CHAPTERS.push({
  title: '厂区总平面与危险源辨识',
  lesson: `<p>化工厂区按功能分区：<b>储罐区</b>（西北角 3 座立式储罐+围堰）、<b>装置区</b>（精馏塔/换热器/管廊）、<b>辅助区</b>（控制室/消防设施）。安全员的第一课是<b>危险源辨识</b>：按「风险隐患排查治理导则」对关键储罐、大型容器、管廊逐项排查。</p><p>本页俯视沙盘标注全部重点部位——左侧点选部件查看检查要点；右侧大纲逐章进入泄漏应急、疏散路线与动火票管理。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看检查要点 · 左侧大纲切章'));
    const hud = hudCard([
      ['泄漏状态', 'lk'], ['扩散半径', 'r'], ['警戒半径', 'rw'], ['风速', 'v'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('lk', leakOn ? '泄漏中 ⚠' : '正常');
      hud.set('r', leakOn ? `${calcR().toFixed(0)} m` : '—');
      hud.set('rw', leakOn ? `${calcRWarn().toFixed(0)} m` : '—');
      hud.set('v', `${P.wind.toFixed(1)} m/s`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10, 34, 46], tgt: [-6, 0, 6] },
});
CHAPTERS.push({
  title: '储罐区与围堰',
  lesson: `<p><b>关键储罐</b>排查要点：罐体变形与腐蚀、安全阀/液位计附件完好、罐间距与防火堤（<b>围堰</b>）完好性。围堰把泄漏液态物料圈在堰内防流淌扩散，堰体裂缝与导排口堵塞是典型隐患。</p><p>罐底进出口阀门与法兰是泄漏高发点——本沙盘 1 号罐底设有模拟泄漏点（第 3 章演示）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['储罐数', 'n'], ['围堰', 'dike'], ['罐间距', 'gap'], ['附件', 'sub'],
    ]);
    c.appendChild(hud.el);
    hud.set('n', '3 座立罐');
    hud.set('dike', '完好无裂缝');
    hud.set('gap', '≥ 防火间距');
    hud.set('sub', '安全阀/液位计在检定期');
  },
  hud(c) { const h = hudCard([['储罐区', 's'], ['围堰', 'd']]); c.appendChild(h.el); h.set('s', '3 罐'); h.set('d', '完好'); return h; },
  cam: { pos: [-16, 10, 28], tgt: [-24, 4, 17] },
});
CHAPTERS.push({
  title: '泄漏扩散与警戒区（参数联动）',
  lesson: `<p>泄漏量与风速决定扩散范围。教学式：<b>R = 6×√Q×(1+0.35v)</b>（Q 泄漏量 kg/s、v 风速 m/s），<b>警戒半径 = 1.5R</b>。默认工况（Q=3、v=5）扩散半径约 28 m、警戒约 43 m。</p><p>调整泄漏量与风速滑块，观察红色警戒区实时缩放；点「发生泄漏」启动粒子云（沿风向漂移扩散）——警戒区随扩散动态调整，真实场景以专业扩散模型为准。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '泄漏量', min: SPEC.qMin, max: SPEC.qMax, step: 0.5, value: P.leakRate, unit: ' kg/s', fmt: (v) => v.toFixed(1), onInput: (v) => { P.leakRate = v; this._sync(); } }));
    c.appendChild(mkSlider({ label: '风速', min: SPEC.vMin, max: SPEC.vMax, step: 0.5, value: P.wind, unit: ' m/s', fmt: (v) => v.toFixed(1), onInput: (v) => { P.wind = v; this._sync(); } }));
    c.appendChild(mkChips([['go', '发生泄漏'], ['stop', '泄漏处置完毕']], null, (k) => setLeak(k === 'go')));
    c.appendChild(mkWideBtn('泄漏扩散与警戒复核', () => checkLeak(), true));
    const hud = hudCard([
      ['泄漏量', 'q'], ['风速', 'v'], ['扩散半径 R', 'r'], ['警戒半径', 'rw'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('q', `${P.leakRate.toFixed(1)} kg/s`);
      hud.set('v', `${P.wind.toFixed(1)} m/s`);
      hud.set('r', `${calcR().toFixed(0)} m`);
      hud.set('rw', `${calcRWarn().toFixed(0)} m`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-12, 16, 30], tgt: [-24, 2, 16] },
});
CHAPTERS.push({
  title: '风向与疏散路线',
  lesson: `<p><b>风向标</b>（厂区高杆）指示实时风向——泄漏疏散必须<b>向上风向</b>撤离至应急集合点。疏散路线沿厂区道路布置（绿色条带），应急状态下高亮闪烁引导。</p><p>标准要求安全员「能组织人员疏散」并「编制应急预案演练脚本、组织开展演练」——路线畅通与定期演练缺一不可。点「疏散路线高亮」查看引导状态。</p>`,
  mount(c) {
    c.appendChild(mkChips([['on', '疏散路线高亮'], ['off', '取消高亮']], null, (k) => evacDemo(k === 'on')));
    const hud = hudCard([
      ['风向', 'wd'], ['风速', 'v'], ['疏散方向', 'ev'], ['集合点', 'mp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wd', '东风（+X）');
      hud.set('v', `${P.wind.toFixed(1)} m/s`);
      hud.set('ev', state.evac ? '高亮引导中' : '按路线撤离');
      hud.set('mp', '厂门应急集合点');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-16, 14, 12], tgt: [-14, 0, -4] },
});
CHAPTERS.push({
  title: '消防设施检查',
  lesson: `<p>标准要求安全员「能检查消防设施、能使用安全消防设施」：<b>消火栓</b>（水压≥0.25 MPa、无渗漏）、<b>灭火器</b>（压力表绿区、有效期内、铅封完好）、<b>消防池</b>（水位 2/3 以上）、消防通道（无占堵）。</p><p>厂区布置消火栓×2、灭火器箱、消防池——点「消防设施检查」出复核卡。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('消防设施检查', () => checkFireFacility(), true));
    const hud = hudCard([
      ['消火栓', 'hyd'], ['灭火器', 'ext'], ['消防池', 'pool'], ['通道', 'way'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('hyd', '2 处 / 水压正常');
      hud.set('ext', '绿区 / 在有效期');
      hud.set('pool', '2/3 以上');
      hud.set('way', '畅通');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-5, 5, -3], tgt: [-10, 1.5, -8] },
});
CHAPTERS.push({
  title: '动火作业票流程（排序练习）',
  lesson: `<p>动火属<b>特殊作业</b>：票证管理闭环 8 步——<b>① 风险辨识 → ② 气体检测 → ③ 安全措施确认 → ④ 动火票审批签发 → ⑤ 监护人到位 → ⑥ 动火作业 → ⑦ 完工验收 → ⑧ 票据关闭</b>。无票动火、检测不合格动火、监护缺位动火均为严重违章。</p><p>下方排序练习按正确顺序点选，漏项或跳步即时<b>违规告警</b>并说明原因——全部完成票据闭环。</p>`,
  mount(c) {
    c.appendChild(buildFireBox());
    const hud = hudCard([
      ['流程进度', 'fp'], ['当前步', 'cur'], ['违规告警', 'al'], ['票据状态', 'tk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fp', `${state.fireFlow.progress}/${FIRE_STEPS.length}`);
      hud.set('cur', FIRE_STEPS[state.fireFlow.progress] ? FIRE_STEPS[state.fireFlow.progress].name.replace(/^[①-⑧] /, '') : '已闭环');
      hud.set('al', state.fireFlow.lastWrong ? '有（见提示）' : '无');
      hud.set('tk', state.fireFlow.done ? '已关闭' : '流转中');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [24, 8, -6], tgt: [30, 3, -14] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页检测覆盖疏散方向、动火票流程、围堰作用、扩散半径、灭火器检查与应急预案演练六个知识点，全部答对说明你已具备化工安全员的基本应急与作业管理概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('完成 6 题单选，即时亮分并给出讲解'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [14, 38, 50], tgt: [-6, 0, 6] },
});
function resetAll() {
  clearAlarm();
  P.leakRate = 3;
  P.wind = 5;
  leakOn = false;
  state.leak = false;
  state.evac = false;
  state.fireFlow = { progress: 0, done: false, lastWrong: null, msg: '按动火票流程依次点选（风险辨识 → 气体检测 → 措施确认 → 审批签发 → 监护到位 → 动火 → 验收 → 关票）' };
  fireReset();
  stepSafety(0.001);
}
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
    const key = 'edulab-gjcsa-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tank-near', 'tower-near', 'fire-near', 'wind-near', 'route-near', 'warn-near', 'ctrl-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { leakOn = true; state.leak = true; }
    if (i === 3) { state.evac = true; }
    if (i === 5) { state.fireFlow.progress = 4; }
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
  stepSafety(0.001);
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepSafety(dt);
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.25) { hudTimer = 0; hudRefresh(); }
  renderer.render(scene, camera);
}
function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjChemSafety = {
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
  setParams(o) { Object.assign(P, o); },
  setLeak,
  evacDemo,
  firePick,
  fireReset,
  fireSteps: () => FIRE_STEPS.map((s) => s.key),
  checkFireFacility, checkLeak,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      leak: state.leak,
      evac: state.evac,
      leakRate: P.leakRate,
      wind: P.wind,
      r: +calcR().toFixed(1),
      rWarn: +calcRWarn().toFixed(1),
      alarm: state.alarm,
      flow: { progress: state.fireFlow.progress, done: state.fireFlow.done, lastWrong: state.fireFlow.lastWrong, msg: state.fireFlow.msg.slice(0, 60) },
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
function checkMesh() {
  checkLeak();
}

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  tankBuild();
  dikeBuild();
  towerBuild();
  exchangerBuild();
  rackBuild();
  leakBuild();
  warnBuild();
  routeBuild();
  fireBuild();
  windBuild();
  controlBuild();
  leakFxBuild();
  bindParts(machine);
  scene.add(machine);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjChemSafety.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-distillation] boot failed:', err);
}
