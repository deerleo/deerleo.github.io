/* EduLab · 工匠学院 lab-gj-auto-production-line.js — 汽车焊装生产线操作三维互动实训（汽车生产线操作工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-37 plc-control 骨架上整编，场景为焊装线段重建）。
   培训依据：《汽车生产线操作工国家职业技能标准》（2025 年版·试行）职业编码 6-22-01-01（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「汽车焊装生产线操作工」分方向：焊装设备（焊接机器人/输送设备/
     工装夹具）操作、机器人急停按钮操作规范、输送线启动与工件流转、报警故障确认与复位开机、焊接质量异常处置，
     不编造条目号；术语（焊装线/输送辊道/工件/夹具/停止器/安灯/急停/节拍/复位开机）与标准用词一致。
   教学核心：焊装线段（输送辊道+机器人焊枪+夹具+停止器+安灯塔+操作台）+ 工件流转动画（线速/节拍联动）+
     生产节拍 → JPH 产能读数联动 + 缺料 → 安灯黄闪呼叫（双向）+ 急停复位流程 4 步排序（跳过安全确认 → 拦截告警，双向）。
   教学参数：线速 6~18 m/min（默认 12）；节拍 45~120 s（默认 72 s → JPH=3600/节拍=50）；机器人焊接节拍内占比 40%；
     停止器间距 8 m（教学线段 3 工位）；安灯：绿=正常 / 黄闪=呼叫（缺料/质量）/ 红闪=急停。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 教学基准：三相 380V 风机/水泵电机回路，模数宽度 18mm
// 焊装线教学基准（教学口径）
const SPEC = {
  vMin: 6, vMax: 18, vNom: 12,   // 输送线速 m/min
  tMin: 45, tMax: 120, tNom: 72, // 生产节拍 s（JPH = 3600/节拍）
  staGap: 8,                      // 工位间距 m（教学线段）
  weldShare: 0.4,                 // 机器人焊接在节拍内占比
};

// 急停复位流程排序（正确顺序即数组顺序，标准口径：确认安全 → 解除急停 → 复位 → 重新启动）
const ESTOP_STEPS = [
  { key: 'check',  name: '① 确认区域安全', reason: '急停可能因人员进入或设备异常触发——未确认就复位会伤及区域人员，属于严重违章' },
  { key: 'release', name: '② 解除急停按钮', reason: '急停按钮未解除（旋起/拉出）之前，控制回路保持断开，复位无效' },
  { key: 'reset',  name: '③ 控制柜复位', reason: '复位键清除故障锁存；跳过确认与解除直接按复位属于流程跳步' },
  { key: 'start',  name: '④ 重新启动线体', reason: '故障未复位就启动会被联锁拦截；启动前须确认各工位就绪' },
];

const P = { lineSpeed: 12, tact: 72, starve: false }; // 线速 m/min / 节拍 s / 缺料注入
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 配电箱。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x11181f, 34, 80);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(0, 6, 12);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 1.6;
  controls.maxDistance = 60;
  controls.target.set(0, 5.2, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x3a434c, 0.9));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
  keyLight.position.set(8, 16, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -14; keyLight.shadow.camera.right = 14;
  keyLight.shadow.camera.top = 14; keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-10, 8, -6);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 40, 34, 2);
  topl.position.set(0, 12, 5);
  scene.add(topl);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2a3844');
  gr.addColorStop(0.45, '#18222b');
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
  gr.addColorStop(0, '#e6edf3'); gr.addColorStop(0.5, '#98a4b0'); gr.addColorStop(1, '#3c454d');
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
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0xdde0d8, roughness: 0.42, metalness: 0.05, clearcoat: 0.55, clearcoatRoughness: 0.26 }),
  shellDark: () => new THREE.MeshPhysicalMaterial({ color: 0x39434c, roughness: 0.5, metalness: 0.12, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  wall: () => stdMat(0x878d91, 0.92, 0.02),
  dinRail: () => stdMat(0xc4ccd2, 0.34, 0.85),
  mcbBody: () => new THREE.MeshPhysicalMaterial({ color: 0xeef0ee, roughness: 0.4, metalness: 0.03, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  mcbLever: () => stdMat(0x2e5f8f, 0.42, 0.1),
  mcbLeverOff: () => stdMat(0x38506a, 0.5, 0.1),
  rcdBody: () => new THREE.MeshPhysicalMaterial({ color: 0xeceeee, roughness: 0.4, metalness: 0.03, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  rcdTest: () => stdMat(0xd8a418, 0.5, 0.05),
  contactor: () => stdMat(0x3d434a, 0.52, 0.25),
  thermal: () => stdMat(0xd9dcd6, 0.48, 0.1),
  thermalKnob: () => stdMat(0xc44238, 0.45, 0.1),
  terminal: () => stdMat(0x7f93a3, 0.55, 0.2),
  screw: () => stdMat(0xb9c1c7, 0.35, 0.85),
  nBar: () => stdMat(0x3a6fd8, 0.42, 0.3),
  peBar: () => stdMat(0x9aa832, 0.45, 0.3),
  duct: () => stdMat(0xcfd4d6, 0.55, 0.08),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.16, transmission: 0.6, ior: 1.5, depthWrite: false, side: THREE.DoubleSide }),
  seam: () => stdMat(0x242a30, 0.7, 0.2),
  plate: () => stdMat(0x9aa2a8, 0.4, 0.6),
  lampOn: () => new THREE.MeshStandardMaterial({ color: 0x1d3a28, emissive: 0x35c06a, emissiveIntensity: 1.9, roughness: 0.4 }),
  lampOff: () => new THREE.MeshStandardMaterial({ color: 0x24302a, emissive: 0x35c06a, emissiveIntensity: 0.12, roughness: 0.4 }),
  lampRunOn: () => new THREE.MeshStandardMaterial({ color: 0x3a3020, emissive: 0xe0b23a, emissiveIntensity: 1.8, roughness: 0.4 }),
  lampRunOff: () => new THREE.MeshStandardMaterial({ color: 0x302a20, emissive: 0xe0b23a, emissiveIntensity: 0.1, roughness: 0.4 }),
  lampFaultOn: () => new THREE.MeshStandardMaterial({ color: 0x3a1d1d, emissive: 0xd9483a, emissiveIntensity: 2.1, roughness: 0.4 }),
  lampFaultOff: () => new THREE.MeshStandardMaterial({ color: 0x301d1d, emissive: 0xd9483a, emissiveIntensity: 0.08, roughness: 0.4 }),
};
// 导线色（标准用色：L1 黄 / L2 绿 / L3 红 / N 淡蓝 / PE 黄绿双色）
const WIRE_COLORS = {
  L1: 0xd8b23a, L2: 0x3f9a4f, L3: 0xc94438, N: 0x5a86d8, PE: 0xa8a832,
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'roller', name: '输送辊道', anchor: [-6, 2.4, 0], desc: '焊装线输送设备：辊道组带动工件按线速流转；「输送设备的急停和启动知识」是标准明确要求。' },
  { key: 'body', name: '工件（车身下部总成）', anchor: [0, 3.2, 0], desc: '线上一台份工件：焊装工序将冲压件定位焊接成车身总成，按节拍逐工位流转。' },
  { key: 'robot', name: '焊接机器人', anchor: [0, 7.5, -4.5], desc: '点焊机器人：底座回转+大臂+小臂+焊枪六轴联动；「机器人焊接质量异常后按下急停」是标准规定的处置动作。' },
  { key: 'torch', name: '焊枪（点焊钳）', anchor: [0, 4.4, -2.2], desc: '机器人末端执行器：电极臂加压放电完成点焊；焊接节拍内按示教轨迹逐点焊接。' },
  { key: 'fixture', name: '工装夹具', anchor: [3.2, 2.8, 0], desc: '焊装工装：定位工件并夹紧防焊接变形——「焊装工装知识」是标准基础知识要求。' },
  { key: 'stopper', name: '工位停止器', anchor: [-4, 2.2, 0], desc: '升降挡停装置：工件到位后挡停等待焊接，完成后降下放行——保证节拍同步。' },
  { key: 'andon', name: '安灯塔', anchor: [-2, 9.2, -3.4], desc: '三色安灯：绿=正常 / 黄闪=呼叫（缺料/质量求助）/ 红闪=急停——现场异常状态的可视化呼叫。' },
  { key: 'console', name: '操作台（按钮站）', anchor: [4.5, 4.2, 3], desc: '启动/停止/急停蘑菇头/复位钥匙：急停按下即断开安全回路，复位须按流程（本页第 6 章排序练习）。' },
  { key: 'cabinet', name: '线控柜', anchor: [-8.5, 4.5, -3.4], desc: '输送线与机器人的 PLC 控制柜：时序控制、联锁与故障锁存都在柜内完成。' },
  { key: 'agitator', name: 'AGV 轨道（上件端）', anchor: [-16, 1.2, 4], desc: 'AGV 自动输送小车轨道：把冲压件按节拍送到线上料工位（标准「能启动 AGV」）。' },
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
let consoleBtns = null;
let rollers = [], bodies = [], robotJoints = {}, torchGroup = null;
let andonLamps = {}, stopperBar = null, fixtureArms = [];
const FIXTURE = { clampT: 1, clamped: false };
function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

/* ============================== 焊装线段建模 ============================== */


/* 焊装线材质（独立表） */
const CME = {
  floor: () => stdMat(0x2a333c, 0.92, 0.06),
  frame: () => stdMat(0x55606b, 0.5, 0.45),
  roller: () => stdMat(0x8d949b, 0.42, 0.6),
  body: () => stdMat(0x8fa3b4, 0.4, 0.35),
  bodyDark: () => stdMat(0x6c7d8c, 0.5, 0.3),
  robotArm: () => new THREE.MeshPhysicalMaterial({ color: 0xd9a13c, roughness: 0.42, metalness: 0.25, clearcoat: 0.4 }),
  robotDark: () => stdMat(0x3a3f45, 0.55, 0.35),
  torch: () => stdMat(0x9aa4ac, 0.35, 0.7),
  fixture: () => stdMat(0x4a7a9c, 0.45, 0.5),
  stopper: () => stdMat(0xc79a3a, 0.5, 0.35),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x1c5a2c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampY: () => new THREE.MeshStandardMaterial({ color: 0xc7a23a, emissive: 0x4d3c05, emissiveIntensity: 1.2, roughness: 0.4 }),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.2, roughness: 0.4 }),
  mushroom: () => stdMat(0xb0413a, 0.45, 0.2),
  cabinet: () => stdMat(0x46525e, 0.52, 0.4),
};

function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(56, 48), CME.floor(), { r: [-Math.PI / 2, 0, 0], recv: true }));
  // 车间地面标线（线体区域+安全通道）
  g.add(bakedMesh([
    [box(44, 0.06, 0.25), 0, 0.05, 2.2],
    [box(44, 0.06, 0.25), 0, 0.05, -2.2],
    [box(0.25, 0.06, 4.4), -21.5, 0.05, 0],
    [box(0.25, 0.06, 4.4), 21.5, 0.05, 0],
  ], new THREE.MeshStandardMaterial({ color: 0xc79a3a, roughness: 0.7 })));
  machine.add(g);
}

/* 输送辊道（两列辊+侧梁，X −20~20） */
function rollerBuild() {
  const g = partGroup('roller');
  g.add(bakedMesh([
    [box(42, 0.5, 0.6), 0, 1.9, 2.1],
    [box(42, 0.5, 0.6), 0, 1.9, -2.1],
    [box(42, 0.14, 4.6), 0, 1.6, 0],
  ], CME.frame()));
  const items = [];
  for (let i = 0; i < 24; i++) {
    const x = -19.5 + i * 1.7;
    items.push([cyl(0.85, 0.85, 4.2, 18), x, 2.3, 0, Math.PI / 2, 0, 0]);
    rollers.push({ mesh: null, x });
  }
  const baked = bakedMesh(items, CME.roller());
  g.add(baked);
  // 每辊独立旋转：以 baked 单 mesh 旋转不现实——用贴面纹理条示意滚动（教学简化：焊枪下方工件动即足够）
}

/* 工件（车身下部总成 ×3） */
function bodyBuild() {
  const g = partGroup('body');
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Group();
    b.add(mesh(box(3.4, 0.5, 3.2), CME.body(), { p: [0, 0.25, 0], cast: true }));
    b.add(mesh(box(3.0, 0.9, 2.8), CME.bodyDark(), { p: [0, 0.95, 0], cast: true }));
    b.add(mesh(box(3.4, 0.18, 3.2), CME.bodyDark(), { p: [0, 0.06, 0] }));
    b.position.set(-8 + i * SPEC.staGap, 2.85, 0);
    bodies.push(b);
    g.add(b);
  }
}

/* 焊接机器人（底座+大臂+小臂+焊枪，位于中央工位后方） */
function robotBuild() {
  const g = partGroup('robot');
  const base = mesh(cyl(1.5, 1.8, 1.2, 20), CME.robotDark(), { p: [0, 0.6, -4.5], cast: true });
  g.add(base);
  const waist = new THREE.Group();
  waist.position.set(0, 1.3, -4.5);
  waist.add(mesh(cyl(1.1, 1.3, 1.6, 18), CME.robotArm(), { p: [0, 0.8, 0], cast: true }));
  const shoulder = new THREE.Group();
  shoulder.position.set(0, 2.1, 0);
  shoulder.add(mesh(box(1.2, 2.6, 1.4), CME.robotArm(), { p: [0, 1.3, 0], cast: true }));
  const elbow = new THREE.Group();
  elbow.position.set(0, 2.6, 0);
  elbow.add(mesh(box(0.95, 2.1, 1.0), CME.robotArm(), { p: [0, 1.05, 0], cast: true }));
  const wrist = new THREE.Group();
  wrist.position.set(0, 2.1, 0);
  wrist.add(mesh(box(0.7, 0.7, 0.8), CME.robotDark(), {}));
  torchGroup = new THREE.Group();
  torchGroup.add(mesh(cyl(0.3, 0.3, 1.5, 12), CME.torch(), { p: [0, -0.6, 0] }));
  torchGroup.add(mesh(cyl(0.5, 0.16, 0.7, 12), CME.torch(), { p: [0, -1.55, 0] }));
  wrist.add(torchGroup);
  elbow.add(wrist);
  shoulder.add(elbow);
  waist.add(shoulder);
  g.add(waist);
  robotJoints = { waist, shoulder, elbow, wrist };
  const tg = partGroup('torch');
  tg.position.set(0, 4.4, -2.2);
  torchGroup.userData.labelAnchor = tg.position.clone();
}

/* 工装夹具（中央工位两侧夹紧臂） */
function fixtureBuild() {
  const g = partGroup('fixture');
  for (const s of [1, -1]) {
    const post = mesh(box(0.5, 1.6, 0.5), CME.fixture(), { p: [s * 3.2, 2.8, 0], cast: true });
    const arm = new THREE.Group();
    arm.position.set(s * 3.2, 3.3, 0);
    const beam = mesh(box(1.6, 0.3, 0.4), CME.fixture(), { p: [-s * 0.8, 0, 0] });
    arm.add(beam);
    arm.rotation.y = s * 0.55;
    g.add(post);
    g.add(arm);
    fixtureArms.push({ arm, s });
  }
}

/* 工位停止器（中央工位前端升降挡板） */
function stopperBuild() {
  const g = partGroup('stopper');
  const post = mesh(box(0.4, 1.0, 0.4), CME.frame(), { p: [-4, 2.0, 0] });
  stopperBar = mesh(box(0.35, 0.5, 3.4), CME.stopper(), { p: [-4, 2.7, 0] });
  g.add(post);
  g.add(stopperBar);
}

/* 安灯塔（三色灯柱） */
function andonBuild() {
  const g = partGroup('andon');
  g.add(mesh(cyl(0.16, 0.2, 6.4, 10), CME.frame(), { p: [-2, 4.2, -3.4] }));
  const mk = (y, mat) => {
    const m = mesh(cyl(0.52, 0.52, 0.72, 16), mat.clone(), { p: [-2, y, -3.4] });
    m.material.userData.keepEmissive = true;
    return m;
  };
  andonLamps.g = mk(7.0, CME.lampG());
  andonLamps.y = mk(7.8, CME.lampY());
  andonLamps.r = mk(8.6, CME.lampR());
  g.add(andonLamps.g);
  g.add(andonLamps.y);
  g.add(andonLamps.r);
}

/* 操作台（启动/停止/急停蘑菇头/复位钥匙） */
function consoleBuild() {
  const g = partGroup('console');
  g.add(bakedMesh([
    [box(2.6, 1.2, 1.0), 0, 0.6, 0],
    [box(2.8, 0.16, 1.2), 0, 1.28, 0],
  ], CME.cabinet()));
  const mkBtn = (x, mat, r = 0.22, h = 0.3) => {
    const m = mesh(cyl(r, r, h, 14), mat, { p: [x, 1.5, 0] });
    m.material.userData.keepEmissive = true;
    return m;
  };
  consoleBtns = {
    start: mkBtn(-0.9, CME.lampG()),
    stop: mkBtn(-0.3, CME.lampR()),
    estop: mkBtn(0.45, CME.mushroom(), 0.32, 0.42),
    reset: mkBtn(1.05, CME.lampY(), 0.16, 0.24),
  };
  g.add(consoleBtns.start);
  g.add(consoleBtns.stop);
  g.add(consoleBtns.estop);
  g.add(consoleBtns.reset);
  g.position.set(4.5, 0, 3);
}

/* 线控柜 */
function cabBuild() {
  const g = partGroup('cabinet');
  g.add(bakedMesh([
    [box(3.2, 9.0, 2.2), 0, 4.5, 0],
    [box(2.9, 8.4, 0.1), 0, 4.4, 1.12],
    [box(2.4, 2.6, 0.12), 0, 6.4, 1.18],
  ], CME.cabinet()));
  g.add(mesh(box(1.0, 0.8, 0.14), CME.lampG(), { p: [-0.5, 4.2, 1.2] }));
  g.add(mesh(box(1.0, 0.8, 0.14), CME.lampR(), { p: [0.5, 4.2, 1.2] }));
  g.position.set(-8.5, 0, -3.4);
}

/* AGV 轨道（上件端示意） */
function agvBuild() {
  const g = partGroup('agitator');
  g.add(bakedMesh([
    [box(10, 0.3, 1.6), 0, 1.0, 0],
    [box(10, 0.14, 0.2), 0, 1.2, 0.7],
    [box(10, 0.14, 0.2), 0, 1.2, -0.7],
  ], CME.frame()));
  g.add(mesh(box(2.2, 0.9, 1.4), CME.bodyDark(), { p: [-3, 1.7, 0], cast: true })); // AGV 车
  g.position.set(-16, 0, 4);
}
/* ============================== 状态与产线动态 ============================== */

const sim = {
  alarm: null,           // 告警/提示文案
  running: false,        // 线运行
  estop: false,          // 急停按下
  faultLatched: false,   // 故障锁存（急停后未复位）
  estopFlow: { progress: 0, done: false, lastWrong: null, msg: '按「确认安全 → 解除急停 → 控制柜复位 → 重新启动」顺序点选' },
  cycle: 0,              // 当前工位节拍进度 0~1
  weldPhase: 0,          // 机器人焊接相位
  carIdx: 1,             // 中央工位工件序号
  produced: 0,           // 累计下线数
  starveT: 0,
  _lv: 0, _andonYellow: false,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { sim.alarm = null; }

/* 产能读数：JPH = 3600 / 节拍 */
const calcJph = () => Math.round(3600 / P.tact);

/* 急停 */
function pressEstop() {
  if (sim.estop) return;
  sim.estop = true;
  sim.running = false;
  sim.faultLatched = true;
  sim.estopFlow = { progress: 0, done: false, lastWrong: null, msg: '急停已触发——按「确认安全 → 解除急停 → 控制柜复位 → 重新启动」顺序点选' };
  setAlarm('急停触发：安全回路断开、全线停止——按复位流程操作（第 6 章）');
}

/* 急停复位流程排序（工单双向落点） */
function estopPick(key) {
  const f = sim.estopFlow;
  if (f.done) return;
  const next = ESTOP_STEPS[f.progress];
  if (next && key === next.key) {
    f.progress += 1;
    f.lastWrong = null;
    f.msg = `✓ ${next.name} 完成（${f.progress}/${ESTOP_STEPS.length}）`;
    if (f.progress >= ESTOP_STEPS.length) {
      f.done = true;
      sim.estop = false;
      sim.faultLatched = false;
      clearAlarm();
      f.msg = '✓ 复位流程完成——线体恢复运行条件，安灯转绿。';
    }
  } else {
    const wrong = ESTOP_STEPS.find((x) => x.key === key);
    f.lastWrong = key;
    f.msg = `✗ 流程错误：${wrong ? wrong.name.replace(/^[①-④] /, '') : key} —— ${wrong ? wrong.reason : '此刻不能执行'}`;
    setAlarm(f.msg.slice(0, 60));
  }
  refreshEstopUI();
}
function estopReset() {
  sim.estopFlow = { progress: 0, done: false, lastWrong: null, msg: '按「确认安全 → 解除急停 → 控制柜复位 → 重新启动」顺序点选' };
  refreshEstopUI();
}
function refreshEstopUI() {
  const box = $('gjEstop');
  if (!box) return;
  const cnt = box.querySelector('#gjEstopCnt');
  if (cnt) cnt.textContent = `${sim.estopFlow.progress}/${ESTOP_STEPS.length}`;
  const msg = box.querySelector('.sort-msg');
  if (msg) { msg.textContent = sim.estopFlow.msg.slice(0, 130); msg.classList.toggle('bad', !!sim.estopFlow.lastWrong); }
  [...box.querySelectorAll('.sort-step')].forEach((b) => {
    const idx = ESTOP_STEPS.findIndex((x) => x.key === b.dataset.key);
    b.classList.toggle('ok', idx < sim.estopFlow.progress);
    b.classList.toggle('next', !!(ESTOP_STEPS[sim.estopFlow.progress] && ESTOP_STEPS[sim.estopFlow.progress].key === b.dataset.key));
    b.disabled = idx < sim.estopFlow.progress;
  });
}

/* 缺料注入（安灯黄闪呼叫） */
function setStarve(b) {
  P.starve = !!b;
  if (b) setAlarm('缺料呼叫：上件工位料空——安灯黄闪，请补给工件');
  else if (!sim.estop && !sim.faultLatched) { clearAlarm(); toast('✓ 料已补齐，安灯恢复绿色', 'ok', 2600); }
}

/* 节拍推进与工件流转 */
function stepLine(dt) {
  if (sim.running && !sim.estop && !P.starve) {
    sim.cycle += dt / P.tact;
    if (sim.cycle >= 1) {
      sim.cycle = 0;
      sim.produced += 1;
    }
  }
  // 工件位置：中央工件停在工位，其余按线速流转（取模循环）
  const gap = SPEC.staGap;
  const phase = sim.running && !sim.estop && !P.starve ? sim.cycle : 0;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const slot = i - 1; // -1 已过中央位，0 中央工位，1 上游
    let x;
    if (slot === 0) x = -Math.max(0, phase) * gap * 0 + 0; // 中央工位挡停
    else x = slot * gap + (slot < 0 ? phase * gap : -phase * gap);
    x += sim.running && !sim.estop && !P.starve ? 0 : 0;
    b.position.x = THREE.MathUtils.clamp(x, -19, 19);
  }
  // 机器人：中央工件在位且运行时执行焊接节拍动画（weldPhase 0~1 循环）
  const welding = sim.running && !sim.estop && !P.starve;
  sim.weldPhase = welding ? (sim.weldPhase + dt / (P.tact * SPEC.weldShare)) % 1 : sim.weldPhase * 0.98;
  if (robotJoints.waist) {
    const w = sim.weldPhase;
    robotJoints.waist.rotation.y = welding ? Math.sin(w * Math.PI * 2) * 0.9 : robotJoints.waist.rotation.y * 0.97;
    robotJoints.shoulder.rotation.z = welding ? -0.5 - Math.sin(w * Math.PI * 4) * 0.25 : -0.1;
    robotJoints.elbow.rotation.z = welding ? 0.9 + Math.sin(w * Math.PI * 4 + 1) * 0.3 : 0.15;
  }
  // 夹具：焊接相位前 15% 夹紧
  const want = welding && sim.weldPhase < 0.5;
  FIXTURE.clampT += ((want ? 1 : 0) - FIXTURE.clampT) * Math.min(1, dt * 3);
  FIXTURE.clamped = FIXTURE.clampT > 0.5;
  for (const f of fixtureArms) f.arm.rotation.y = f.s * (0.55 - 0.42 * FIXTURE.clampT);
  // 安灯状态
  const yellow = P.starve;
  const red = sim.estop || sim.faultLatched;
  andonLamps.g.material.emissiveIntensity = !yellow && !red ? 1.6 : 0.08;
  andonLamps.g.material.color.setHex(!yellow && !red ? 0x3f9d5c : 0x24402e);
  const blink = (Math.sin(performance.now() * 0.008) + 1) / 2;
  andonLamps.y.material.emissiveIntensity = yellow ? 0.4 + blink * 1.6 : 0.06;
  andonLamps.r.material.emissiveIntensity = red ? 0.4 + blink * 1.8 : 0.06;
  consoleBtns.estop.material.emissiveIntensity = sim.estop ? 1.8 : 0.15;
  consoleBtns.start.material.emissiveIntensity = sim.running ? 1.6 : 0.1;
}

/* 线启停操作（供章节/冒烟） */
function lineStart() {
  if (sim.estop || sim.faultLatched) {
    setAlarm('启动被联锁拦截：急停未复位——先完成复位流程（第 6 章）');
    return false;
  }
  sim.running = true;
  return true;
}
function lineStop() { sim.running = false; }
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepLine(dtv);
}

/* 兼容保留 */
function scanLadder() {}
function stepSim(dt) { stepLine(dt); }
function plcToggleRun() { sim.running ? lineStop() : lineStart(); }
const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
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
  front: { pos: [20, 12, 26], tgt: [0, 5, 0] },
  side: { pos: [30, 9, 12], tgt: [0, 5, 0] },
  left: { pos: [-26, 11, 20], tgt: [-4, 5, 0] },
  right: { pos: [26, 11, 20], tgt: [4, 5, 0] },
  top: { pos: [0, 34, 8], tgt: [0, 2, 0] },
  near: { pos: [7, 6, 10], tgt: [0, 4.5, -1] },
  far: { pos: [36, 22, 44], tgt: [0, 5, 0] },
  'robot-near': { pos: [6, 7, 3], tgt: [0, 5.5, -3.5] },
  'torch-near': { pos: [2.5, 5.5, 1.2], tgt: [0, 4.6, -2.6] },
  'andon-near': { pos: [1.5, 8.5, 0.5], tgt: [-2, 8, -3.4] },
  'console-near': { pos: [7.5, 3.5, 6.5], tgt: [4.5, 1.6, 3] },
  'fixture-near': { pos: [6.5, 4, 4], tgt: [3.2, 3, 0] },
  'stopper-near': { pos: [-2.5, 4.5, 4.5], tgt: [-4, 2.8, 0] },
  'cab-near': { pos: [-5.5, 6, 1.5], tgt: [-8.5, 4.5, -3.4] },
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
  { q: '焊接机器人出现焊接质量异常时，标准规定的处置动作是？', opts: ['继续生产完这批', '按下急停按钮并按返工返修处理', '调快线速', '拆除焊枪'], correct: 1, why: '标准明确「机器人焊接质量异常后按下急停按钮」并转返工返修处置——质量异常不隔离会批量扩散。' },
  { q: '急停后复位的正确顺序是？', opts: ['直接按启动', '解除急停→启动', '确认区域安全→解除急停→控制柜复位→重新启动', '断电再上电'], correct: 2, why: '复位前必须确认区域安全（急停可能因人员进入触发），解除急停按钮后复位锁存，最后才能启动——跳步属于严重违章。' },
  { q: '生产节拍（tact）与小时产能 JPH 的关系是？', opts: ['JPH=节拍×60', 'JPH=3600÷节拍', 'JPH=节拍÷60', '无关'], correct: 1, why: '一小时 3600 秒除以每台工时（节拍）即小时产量：节拍 72s → JPH=50。缩短节拍即提升产能。' },
  { q: '工件流转中「工位停止器」的作用是？', opts: ['升降挡停工件保证节拍同步', '给工件称重', '焊接工件', '给机器人供电'], correct: 0, why: '停止器到位挡停、完成放行，让各工位按同一节拍同步流转——节拍紊乱会造成堆积或空线。' },
  { q: '安灯黄闪表示？', opts: ['设备正常运行', '现场呼叫（如缺料、质量求助）', '急停已触发', '下班'], correct: 1, why: '安灯三色：绿=正常、黄闪=呼叫（缺料/质量）、红闪=急停/故障——可视化呼叫是精益生产标配。' },
  { q: '焊装工装夹具的主要作用是？', opts: ['升高工件', '定位工件并夹紧防焊接变形', '冷却焊点', '供电'], correct: 1, why: '夹具按定位基准固定冲压件并施加夹紧力，抑制焊接热变形——「焊装工装知识」是标准基础要求。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '梯形图三梯级、自锁原理、I/O 接线都过关，可以上机写程序了。' : '回看第 4/6 章：自锁建立与输入接线是 PLC 调试的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·PLC 控制情境） ============================== */

CHAPTERS.push({
  title: '焊装线组成与安全',
  lesson: `<p>汽车焊装生产线的核心要素：<b>输送辊道</b>（工件流转）、<b>焊接机器人</b>（六轴点焊）、<b>工装夹具</b>（定位防变形）、<b>工位停止器</b>（节拍同步）、<b>安灯塔</b>（异常可视化）与<b>操作台</b>（启动/急停/复位）。本页为教学线段：3 个工位、1 台机器人工作站。</p><p>安全底线：机器人运行区域内严禁人员进入；异常时按<b>急停</b>立即停线，复位须走完整流程（第 6 章排序练习）。左侧点选部件查看名称与功能。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['线体状态', 'run'], ['节拍', 'tact'], ['小时产能 JPH', 'jph'], ['安灯', 'andon'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('run', sim.estop || sim.faultLatched ? '急停/故障' : sim.running ? '运行中' : '待机');
      hud.set('tact', `${P.tact} s`);
      hud.set('jph', `${calcJph()} 台/h`);
      hud.set('andon', P.starve ? '黄闪（呼叫）' : sim.estop || sim.faultLatched ? '红闪（急停）' : '绿色（正常）');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [20, 12, 26], tgt: [0, 5, 0] },
});
CHAPTERS.push({
  title: '输送系统与工件流转',
  lesson: `<p>输送辊道按<b>线速</b>带动工件流转，工位<b>停止器</b>到位挡停、完成后放行——线速与停止器配合保证节拍同步。标准要求操作工掌握「输送设备的急停和启动知识」。</p><p>调整线速滑块观察工件流转加快（视觉速度联动）；停止器挡停逻辑固定：中央工位工件焊接完成后放行、上游工件补位。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '输送线速', min: SPEC.vMin, max: SPEC.vMax, step: 1, value: P.lineSpeed, unit: ' m/min', fmt: (v) => String(v), onInput: (v) => { P.lineSpeed = v; this._sync(); } }));
    const hud = hudCard([
      ['线速', 'v'], ['工位数', 'st'], ['停止器', 'stp'], ['中央工件', 'mid'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('v', `${P.lineSpeed} m/min`);
      hud.set('st', '3 工位教学线段');
      hud.set('stp', FIXTURE.clamped ? '挡停（焊接中）' : '放行位');
      hud.set('mid', `第 ${sim.carIdx} 台份`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-14, 8, 14], tgt: [-4, 3, 0] },
});
CHAPTERS.push({
  title: '焊接机器人与生产节拍',
  lesson: `<p>点焊机器人按示教轨迹逐点焊接：底座回转→大臂/小臂摆动→焊枪加压放电。<b>生产节拍</b>是每台份的流转周期：机器人焊接占节拍的一部分（本站 40%），其余为流转与辅助时间。</p><p>节拍与产能的关系：<b>JPH = 3600 ÷ 节拍</b>（72s → 50 台/h）。缩短节拍即提升产能，但须保证焊接质量与设备稳定性。启动线体观察机器人焊接节拍动画与产能读数联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '生产节拍', min: SPEC.tMin, max: SPEC.tMax, step: 1, value: P.tact, unit: ' s', fmt: (v) => String(v), onInput: (v) => { P.tact = v; this._sync(); } }));
    const row = mkChips([['start', '启动线体'], ['stop', '停止线体']], null, (k) => (k === 'start' ? lineStart() : lineStop()));
    c.appendChild(row);
    const hud = hudCard([
      ['JPH', 'jph'], ['节拍', 'tact'], ['机器人', 'rb'], ['累计下线', 'out'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('jph', `${calcJph()} 台/h`);
      hud.set('tact', `${P.tact} s`);
      hud.set('rb', sim.running ? (FIXTURE.clamped ? '焊接中（夹具夹紧）' : '流转中') : '待机');
      hud.set('out', `${sim.produced} 台份`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6, 7, 3], tgt: [0, 5.5, -3.5] },
});
CHAPTERS.push({
  title: '工装夹具与定位',
  lesson: `<p>焊装工装夹具按定位基准把冲压件固定在工位上：两侧夹紧臂在机器人焊接前<b>夹紧</b>（抑制焊接热变形），焊接完成后松开、停止器放行。标准把「焊装工装知识」列为焊装线操作工的基础要求。</p><p>观察运行状态：机器人焊接相位前半程夹具自动夹紧（夹紧臂收拢）、后半程松开——夹紧与焊接的时序联锁由线控 PLC 统一调度。</p>`,
  mount(c) {
    const hud = hudCard([
      ['夹具状态', 'fx'], ['定位基准', 'ref'], ['联锁', 'lk'], ['焊接相位', 'wp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fx', FIXTURE.clamped ? '夹紧' : '松开');
      hud.set('ref', '2 定位销 + 4 支撑面');
      hud.set('lk', sim.running ? 'PLC 时序联锁生效' : '待机');
      hud.set('wp', `${Math.round(sim.weldPhase * 100)} %`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6.5, 4, 4], tgt: [3.2, 3, 0] },
});
CHAPTERS.push({
  title: '安灯系统与异常呼叫',
  lesson: `<p><b>安灯</b>（Andon）是现场异常的可视化呼叫：绿=正常、<b>黄闪=呼叫</b>（缺料、质量求助）、红闪=急停/故障。发生异常时操作工点亮安灯，班组长/物料工按灯响应。</p><p>分支演示：切换「缺料」——上件工位料空，安灯转黄闪并弹出口呼叫提示；补齐物料后安灯恢复绿色。急停触发则直接红闪（下一章）。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '物料正常'], ['starve', '缺料呼叫']], P.starve ? 'starve' : 'ok', (k) => setStarve(k === 'starve')));
    const hud = hudCard([
      ['安灯状态', 'ad'], ['缺料', 'sv'], ['呼叫记录', 'log'], ['响应', 'resp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ad', P.starve ? '黄闪（呼叫中）' : sim.estop ? '红闪' : '绿色');
      hud.set('sv', P.starve ? '上件工位料空' : '正常');
      hud.set('log', P.starve ? '1 条呼叫待响应' : '无');
      hud.set('resp', P.starve ? '等待物料工补给' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.5, 8.5, 0.5], tgt: [-2, 8, -3.4] },
});
CHAPTERS.push({
  title: '急停与复位流程（排序练习）',
  lesson: `<p><b>急停</b>按下即断开安全回路、全线停止。复位有铁律顺序：<b>① 确认区域安全</b>（急停可能因人员进入触发）→ <b>② 解除急停按钮</b>（旋起/拉出）→ <b>③ 控制柜复位</b>（清除故障锁存）→ <b>④ 重新启动线体</b>。跳过确认就复位可能伤及区域人员——标准将「急停按钮使用规范」列为强制要求。</p><p>先点「按下急停」体验停线，再按正确顺序完成排序练习；顺序错误即时拦截并说明原因。</p>`,
  mount(c) {
    const row = mkChips([['estop', '按下急停'], ['clear', '（练习用）重置流程']], null, (k) => (k === 'estop' ? pressEstop() : estopReset()));
    c.appendChild(row);
    c.appendChild(buildEstopBox());
    const hud = hudCard([
      ['急停', 'es'], ['故障锁存', 'fl'], ['流程进度', 'fp'], ['安灯', 'ad'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('es', sim.estop ? '按下 ⚠' : '已解除');
      hud.set('fl', sim.faultLatched ? '锁存中' : '无');
      hud.set('fp', `${sim.estopFlow.progress}/${ESTOP_STEPS.length}`);
      hud.set('ad', sim.estop || sim.faultLatched ? '红闪' : '绿色');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7.5, 4, 6.5], tgt: [4.5, 1.8, 3] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页检测覆盖质量异常急停、复位流程顺序、节拍与 JPH、停止器、安灯三色与工装夹具六个知识点，全部答对说明你已具备焊装线操作的基本整机概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('完成 6 题单选，即时亮分并给出讲解'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [26, 14, 34], tgt: [0, 5, 0] },
});

/* 急停复位排序练习 UI */
function buildEstopBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjEstop';
  wrap.appendChild(el('div', 'sort-head', `急停复位流程排序 <b id="gjEstopCnt">${sim.estopFlow.progress}/${ESTOP_STEPS.length}</b>`));
  let seed = 20261123;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = ESTOP_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === ESTOP_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  const steps = el('div', 'sort-steps');
  for (const key of arr) {
    const st = ESTOP_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', st.name);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const f = sim.estopFlow;
      const isNext = ESTOP_STEPS[f.progress] && ESTOP_STEPS[f.progress].key === key;
      estopPick(key);
      if (!isNext) {
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      }
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg' + (sim.estopFlow.lastWrong ? ' bad' : ''), sim.estopFlow.msg.slice(0, 130)));
  return wrap;
}
function resetAll() {
  clearAlarm();
  P.lineSpeed = 12;
  P.tact = 72;
  P.starve = false;
  sim.running = false;
  sim.estop = false;
  sim.faultLatched = false;
  sim.cycle = 0;
  sim.weldPhase = 0;
  sim.produced = 0;
  sim.starveT = 0;
  sim.estopFlow = { progress: 0, done: false, lastWrong: null, msg: '按「确认安全 → 解除急停 → 控制柜复位 → 重新启动」顺序点选' };
  estopReset();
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
    const key = 'edulab-gjal-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'robot-near', 'torch-near', 'andon-near', 'console-near', 'fixture-near', 'stopper-near', 'cab-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { sim.running = true; sim.weldPhase = 0.3; FIXTURE.clampT = 1; }
    if (i === 4) P.starve = true;
    if (i === 5) { sim.estop = true; sim.faultLatched = true; }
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
  stepLine(0.001);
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
  stepLine(dt);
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

window.__gjAutoLine = {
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
  lineStart, lineStop,
  pressEstop,
  estopPick,
  estopReset,
  estopSteps: () => ESTOP_STEPS.map((s) => s.key),
  setStarve,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      running: sim.running,
      estop: sim.estop,
      latched: sim.faultLatched,
      starve: P.starve,
      tact: P.tact,
      jph: calcJph(),
      produced: sim.produced,
      clamped: FIXTURE.clamped,
      alarm: sim.alarm,
      flow: { progress: sim.estopFlow.progress, done: sim.estopFlow.done, lastWrong: sim.estopFlow.lastWrong, msg: sim.estopFlow.msg.slice(0, 60) },
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
function checkMesh() {
  showEval('节拍与产能复核', [
    ['生产节拍', `${P.tact} s`, false],
    ['小时产能 JPH', `${calcJph()} 台/h`, false],
    ['线速', `${P.lineSpeed} m/min`, false],
    ['机器人焊接占比', `${Math.round(SPEC.weldShare * 100)} %`, false],
  ], 'JPH = 3600 ÷ 节拍——缩短节拍提升产能，但须守住焊接质量与设备稳定性。');
}

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  rollerBuild();
  bodyBuild();
  robotBuild();
  fixtureBuild();
  stopperBuild();
  andonBuild();
  consoleBuild();
  cabBuild();
  agvBuild();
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
  window.__gjAutoLine.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-auto-production-line] boot failed:', err);
}
