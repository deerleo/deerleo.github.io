/* EduLab · 工匠学院 lab-gj-servo-drive.js — 伺服驱动三维互动实训（电工电子方向·闭环定位与丢步）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由 Y-Δ 降压启动版复制改编（GJ-06 批 GJ-50）。
   培训依据：《电工国家职业技能标准》（2018 年版）职业编码 6-31-01-03（人力资源社会保障部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（伺服驱动器/编码器/闭环/开环/丢步/电子齿轮比/滚珠丝杠/定位精度）与通用伺服教材一致。
   教学核心：伺服驱动实验台（驱动器+伺服电机+编码器反馈+滚珠丝杠滑台）——
     脉冲频率/电子齿轮比 → 滑台速度与位移联动（教学式 v=0.1×脉冲/齿轮比）；
     闭环 vs 开环对比：编码器断开 → 丢步累积、定位超差告警（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 教学基准：三相 380V 风机/水泵电机回路，模数宽度 18mm
const U_LL = 380;               // 线电压 V
const COS_PHI = 0.85;           // 功率因数×效率（教学合并取值）
const MODULE_W = 0.18;          // 一个模数宽度（场景单位，1u=100mm）
const KT_SECONDS = 4;           // 时间继电器整定（Y 段时长，视觉秒）
const START_FACTOR = 6.5;       // 全压直接启动冲击倍数
const BREAKER_RATINGS = [
  { key: 'C16', label: 'C16', amp: 16 },
  { key: 'C20', label: 'C20', amp: 20 },
  { key: 'C25', label: 'C25', amp: 25 },
  { key: 'C32', label: 'C32', amp: 32 },
  { key: 'C40', label: 'C40', amp: 40 },
];
const RCD_SETTINGS = [
  { key: '30', label: '30 mA', ma: 30 },
  { key: '100', label: '100 mA', ma: 100 },
  { key: '300', label: '300 mA', ma: 300 },
];

// 用户参数（跨章共享）
const P = { loadKw: 15, inKey: 'C40', rcdKey: '30', leakMa: 0, pulseFreq: 30, gearRatio: 1, encOn: true, targetPos: 100 }; // 伺服层：脉冲频率 kpps / 电子齿轮比 / 编码器反馈 / 目标位置 mm

// 器件在导轨上的安装位（场景单位；y 为行高，x 为中心）
const RAIL1_Y = 6.55;           // 上排导轨（器件行）
const ROW2_Y = 4.6;             // 下排导轨（端子排/零排）
const DEV_Z = -0.35;            // 器件安装面 z（安装板 -0.68）
const DEV_H = 0.85;             // 模数器件高度 85mm

const LAYOUT = {
  main:    { x: -1.45, w: 0.54 },   // 总断路器（3 模数）
  rcd:     { x: -0.83, w: 0.54 },   // 漏电保护器
  kmMain:  { x: -0.26, w: 0.47 },   // 接触器 KM主（电源）
  kmY:     { x: 0.26,  w: 0.47 },   // 接触器 KM-Y（星形）
  kmD:     { x: 0.72,  w: 0.47 },   // 接触器 KM-Δ（三角形）
  timer:   { x: 1.03, w: 0.18 },    // 时间继电器 KT（1 模数）
  thermal: { x: 1.28, w: 0.35 },    // 热继电器（过载保护）
  brCtl:   { x: 1.52, w: 0.18 },    // 控制回路保护断路器（1 模数）
  terminal: { x: -1.2, w: 1.3 },    // 接线端子排
  nBar:    { x: 0.05, w: 0.9 },     // 零排
  peBar:   { x: 1.15, w: 0.9 },     // 地排
  motor:   { x: 2.9, y: 5.2 },      // 三相鼠笼电机（风机，柜外右侧墙装）
};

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
  { key: 'cabinet', name: '伺服驱动器（控制柜）', anchor: [0, 5.6, 0], desc: '伺服驱动器：接收上位脉冲指令，经功率放大驱动电机——面板可调脉冲频率与电子齿轮比，主电源开关带送电联锁。' },
  { key: 'slide', name: '滚珠丝杠滑台', anchor: [1.7, 1.4, 2.6], desc: '滚珠丝杠把电机旋转变成直线运动（导程 5mm）：丝杠转一圈滑台走一个导程——传动效率高、定位精度可达 0.05mm。' },
  { key: 'encoder', name: '编码器反馈线', anchor: [-2.2, 1.2, 2.3], desc: '编码器装在电机尾部实时回传位置：闭环控制的眼睛——断开即开环运行，丢步累积定位超差（本页第 6 章演示）。' },
  { key: 'motor', name: '伺服电机', anchor: [-1.75, 1.4, 2.3], desc: '交流永磁伺服电机：跟随脉冲指令精确转位，尾部同轴编码器——过载/失步都会被闭环立刻发现。' },
  { key: 'door', name: '驱动器面板', anchor: [0, 7.2, 0.9], desc: '驱动器操作面板：上电联锁（先关柜门）、状态显示与参数调整入口。' },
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
let doorGroup, doorPivotX = -2.1;
let levers = {};            // {main, rcd, br0, br1, br2} → 手柄 mesh
let lampPower, lampRun, lampFault;
let wireGroups = [];        // {phase:'in'|'main-rcd'|'dist'|'load'|'n'|'pe', meshes:[...]}
let penGroup, penTipMat;    // 验电笔
let wireBundleState = 0;    // 布线演示进度（0 全隐 1..3 分段显示，4 全显）

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(46, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const edge = mesh(new THREE.RingGeometry(40, 41, 64), new THREE.MeshBasicMaterial({ color: 0x3d4a55, transparent: true, opacity: 0.5 }), { r: [-Math.PI / 2, 0, 0], p: [0, 0.01, 0] });
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.04, 0.01, 16), i * 2.2, 0.02, 0]);
  scene.add(groundDisc, edge, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.3 })));
  // 背墙（箱体挂墙）
  const wall = mesh(box(26, 14, 0.5), CM.wall(), { p: [0, 6.2, -1.15], recv: true });
  wall.userData.noPick = true;
  scene.add(wall);
  // 踢脚线
  const skirt = mesh(box(26, 0.5, 0.56), stdMat(0x565c60, 0.8, 0.05), { p: [0, 0.25, -0.92] });
  skirt.userData.noPick = true;
  scene.add(skirt);
}

/* 箱体（外壳，开口前脸） */
function cabinetBuild() {
  const g = partGroup('cabinet');
  // 五面板开口壳（背/顶/底/左右侧），前脸开放装门
  g.add(mesh(box(4.4, 4.9, 0.08), CM.shell(), { p: [0, 5.4, -0.9], cast: true, recv: true }));       // 背板
  g.add(mesh(box(4.4, 0.08, 1.3), CM.shell(), { p: [0, 7.82, -0.28], cast: true }));                  // 顶
  g.add(mesh(box(4.4, 0.08, 1.3), CM.shell(), { p: [0, 2.98, -0.28], cast: true }));                  // 底
  g.add(mesh(box(0.08, 4.9, 1.3), CM.shell(), { p: [-2.16, 5.4, -0.28], cast: true }));               // 左侧
  g.add(mesh(box(0.08, 4.9, 1.3), CM.shell(), { p: [2.16, 5.4, -0.28], cast: true }));                // 右侧
  // 器件安装板（标准做法：电器装安装板再固定于箱体）
  const plate = mesh(box(3.9, 4.3, 0.05), stdMat(0xd2d6d8, 0.5, 0.08), { p: [0, 5.5, -0.7], recv: true });
  plate.userData.noPick = true;
  g.add(plate);
  // 门框前脸边
  g.add(bakedMesh([
    [box(0.2, 4.9, 0.14), -2.1, 5.4, 0.44],
    [box(0.2, 4.9, 0.14), 2.1, 5.4, 0.44],
    [box(4.4, 0.2, 0.14), 0, 7.75, 0.44],
    [box(4.4, 0.2, 0.14), 0, 3.05, 0.44],
  ], CM.shell()));
  // 箱顶进线孔 + 铭牌
  g.add(bakedMesh([
    [box(0.6, 0.06, 0.4), -1.45, 7.8, -0.5],
  ], CM.seam()));
  g.add(mesh(box(1.2, 0.44, 0.05), CM.plate(), { p: [1.45, 3.3, 0.5] }));
  g.add(mesh(box(1.02, 0.32, 0.06), CM.shell(), { p: [1.45, 3.3, 0.52] }));
}

/* 箱门（左铰链，可开合；带观察窗与把手） */
function doorBuild() {
  doorGroup = new THREE.Group();
  doorGroup.name = 'part-door';
  doorGroup.position.set(doorPivotX, 5.4, 0.5);
  const panel = mesh(box(4.15, 4.85, 0.09), CM.shell(), { p: [2.07, 0, 0], cast: true });
  doorGroup.add(panel);
  // 观察窗（玻璃，无拾取）
  const win = mesh(box(1.5, 2.0, 0.05), CM.glass(), { p: [2.2, 1.1, 0] });
  win.userData.noPick = true;
  doorGroup.add(win);
  doorGroup.add(bakedMesh([
    [box(1.66, 0.1, 0.1), 2.2, 2.15, 0],
    [box(1.66, 0.1, 0.1), 2.2, 0.05, 0],
    [box(0.1, 2.2, 0.1), 1.4, 1.1, 0],
    [box(0.1, 2.2, 0.1), 3.0, 1.1, 0],
  ], CM.seam()));
  // 把手 + 锁孔
  doorGroup.add(mesh(box(0.1, 0.65, 0.14), CM.shellDark(), { p: [3.95, -0.3, 0.1], cast: true }));
  doorGroup.add(mesh(cyl(0.05, 0.05, 0.1, 14), CM.screw(), { p: [3.95, -0.75, 0.08], r: [Math.PI / 2, 0, 0] }));
  // 门内侧跨接 PE 线（黄绿蛇形线至箱体）
  const peCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(3.9, -1.0, 0.05),
    new THREE.Vector3(4.1, -1.7, 0.02),
    new THREE.Vector3(3.85, -2.3, 0.05),
  ]);
  doorGroup.add(makeTube(peCurve, 0.024, WIRE_COLORS.PE));
  machine.add(doorGroup);
}

/* 上排：总断路器 / 漏保 / 分支×3 / 接触器 / 热继 */
function devicesBuild() {
  const g = new THREE.Group();
  // 两条 DIN 导轨（银色凹槽型材）
  g.add(bakedMesh([
    [box(3.3, 0.12, 0.1), 0, RAIL1_Y - DEV_H / 2 - 0.02, DEV_Z],
    [box(3.0, 0.12, 0.1), 0, ROW2_Y - 0.35, DEV_Z],
  ], CM.dinRail()));

  /* —— 总断路器（3 模数，三手柄联动杆） —— */
  const mainG = partGroup('main');
  buildMcb(mainG, LAYOUT.main.x, LAYOUT.main.w, 'main', 3);

  /* —— 漏电保护器（带试验按钮与测试线） —— */
  const rcdG = partGroup('rcd');
  buildMcb(rcdG, LAYOUT.rcd.x, LAYOUT.rcd.w, 'rcd', 2);
  rcdG.add(mesh(cyl(0.045, 0.045, 0.06, 16), CM.rcdTest(), { p: [LAYOUT.rcd.x + 0.14, RAIL1_Y + 0.28, DEV_Z + 0.32], r: [Math.PI / 2, 0, 0] }));
  rcdG.add(bakedMesh([
    [box(0.3, 0.14, 0.04), LAYOUT.rcd.x - 0.1, RAIL1_Y + 0.1, DEV_Z + 0.34],
    [box(0.06, 0.02, 0.16), LAYOUT.rcd.x + 0.14, RAIL1_Y + 0.28, DEV_Z + 0.4],
  ], CM.rcdTest()));

  /* —— 控制回路保护断路器（1 模数） —— */
  const brG = partGroup('branch');
  buildMcb(brG, LAYOUT.brCtl.x, MODULE_W, 'br0', 1);

  /* —— 接触器 KM1（正转）+ KM2（反转换相） —— */
  const mkContactor = (key, lx, w, tagColor) => {
    const ctG = partGroup(key);
    const cy = RAIL1_Y, cx = lx;
    ctG.add(mesh(box(w, DEV_H, 0.62), CM.contactor(), { p: [cx, cy, DEV_Z + 0.1], cast: true }));
    ctG.add(mesh(box(w - 0.08, 0.5, 0.1), stdMat(0x23282e, 0.6, 0.2), { p: [cx, cy + 0.12, DEV_Z + 0.42] }));
    ctG.add(mesh(box(w - 0.12, 0.14, 0.03), tagColor, { p: [cx, cy - 0.3, DEV_Z + 0.42] })); // KM 标签条
    ctG.add(bakedMesh([
      [box(0.07, 0.1, 0.09), cx - 0.13, cy + 0.48, DEV_Z + 0.36],
      [box(0.07, 0.1, 0.09), cx, cy + 0.48, DEV_Z + 0.36],
      [box(0.07, 0.1, 0.09), cx + 0.13, cy + 0.48, DEV_Z + 0.36],
      [box(0.06, 0.09, 0.08), cx - 0.16, cy - 0.36, DEV_Z + 0.36],
      [box(0.06, 0.09, 0.08), cx + 0.16, cy - 0.36, DEV_Z + 0.36],
    ], CM.screw()));
    return ctG;
  };
  mkContactor('kmMain', LAYOUT.kmMain.x, LAYOUT.kmMain.w, stdMat(0x2e7d4f, 0.5, 0.1)); // KM主
  mkContactor('kmY', LAYOUT.kmY.x, LAYOUT.kmY.w, stdMat(0x2e6f9f, 0.5, 0.1));      // KM-Y（蓝标签）
  mkContactor('kmD', LAYOUT.kmD.x, LAYOUT.kmD.w, stdMat(0xc9803a, 0.5, 0.1));      // KM-Δ（橙标签）

  /* —— 时间继电器 KT（通电延时，带延时动作指示灯） —— */
  const ktG = partGroup('timer');
  ktG.add(mesh(box(LAYOUT.timer.w, DEV_H, 0.62), CM.mcbBody(), { p: [LAYOUT.timer.x, RAIL1_Y, DEV_Z + 0.1], cast: true }));
  ktG.add(mesh(box(LAYOUT.timer.w - 0.06, 0.3, 0.05), stdMat(0x35424e, 0.55, 0.15), { p: [LAYOUT.timer.x, RAIL1_Y + 0.2, DEV_Z + 0.42] }));
  ktG.add(mesh(cyl(0.04, 0.04, 0.06, 14), CM.lampRunOn(), { p: [LAYOUT.timer.x, RAIL1_Y + 0.38, DEV_Z + 0.4], r: [Math.PI / 2, 0, 0] }));
  ktG.add(bakedMesh([
    [box(0.05, 0.08, 0.08), LAYOUT.timer.x - 0.05, RAIL1_Y + 0.5, DEV_Z + 0.36],
    [box(0.05, 0.08, 0.08), LAYOUT.timer.x + 0.05, RAIL1_Y + 0.5, DEV_Z + 0.36],
  ], CM.screw()));

  /* —— 热继电器 —— */
  const thG = partGroup('thermal');
  const tx = LAYOUT.thermal.x, ty = RAIL1_Y;
  thG.add(mesh(box(LAYOUT.thermal.w, DEV_H * 0.72, 0.5), CM.thermal(), { p: [tx, ty - 0.08, DEV_Z + 0.06], cast: true }));
  thG.add(mesh(cyl(0.075, 0.075, 0.07, 18), CM.thermalKnob(), { p: [tx + 0.08, ty + 0.2, DEV_Z + 0.32], r: [Math.PI / 2, 0, 0] }));
  thG.add(mesh(box(0.12, 0.1, 0.06), CM.seam(), { p: [tx - 0.09, ty + 0.2, DEV_Z + 0.3] }));
  thG.add(bakedMesh([
    [box(0.06, 0.09, 0.08), tx - 0.1, ty - 0.32, DEV_Z + 0.3],
    [box(0.06, 0.09, 0.08), tx + 0.1, ty - 0.32, DEV_Z + 0.3],
  ], CM.screw()));
  machine.add(g);
}

/* 模数断路器通用构建（DZ47 型）：本体 + 手柄（可翻）+ 接线柱 */
function buildMcb(parent, cx, w, leverKey, poles) {
  parent.add(mesh(box(w, DEV_H, 0.62), CM.mcbBody(), { p: [cx, RAIL1_Y, DEV_Z + 0.1], cast: true }));
  // 前脸凹槽 + 手柄槽
  parent.add(mesh(box(w - 0.05, 0.4, 0.05), stdMat(0xd3d7d3, 0.5, 0.05), { p: [cx, RAIL1_Y + 0.22, DEV_Z + 0.4] }));
  // 手柄（DZ47 式跨极全宽杆，绕自身下沿翻转；共享几何体各自缩放）
  if (!buildMcb.leverGeo) {
    buildMcb.leverGeo = box(0.11, 0.3, 0.1);
    buildMcb.leverGeo.translate(0, 0.15, 0); // 枢轴在下沿
  }
  const lever = mesh(buildMcb.leverGeo, CM.mcbLever(), { cast: true });
  lever.scale.set((w - 0.1) / 0.11, 1, 1);
  lever.position.set(cx, RAIL1_Y + 0.05, DEV_Z + 0.42);
  lever.userData.dev = leverKey;
  parent.add(lever);
  levers[leverKey] = lever;
  // 手柄槽框（凹槽暗示）
  parent.add(bakedMesh([
    [box(w - 0.04, 0.36, 0.03), cx, RAIL1_Y + 0.2, DEV_Z + 0.38],
  ], stdMat(0xc9cdca, 0.5, 0.05)));
  // 接线柱（按极数）
  const items = [];
  const n = poles === 3 ? 3 : poles === 2 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const px = cx + (i - (n - 1) / 2) * 0.15;
    items.push([box(0.07, 0.1, 0.09), px, RAIL1_Y + 0.5, DEV_Z + 0.36]);
    items.push([box(0.07, 0.1, 0.09), px, RAIL1_Y - 0.5, DEV_Z + 0.36]);
  }
  parent.add(bakedMesh(items, CM.screw()));
  // 标签条（顶部品牌色条）
  parent.add(mesh(box(w - 0.12, 0.08, 0.03), leverKey === 'rcd' ? CM.rcdTest() : CM.mcbLever(), { p: [cx, RAIL1_Y + 0.4, DEV_Z + 0.4] }));
}

/* 下排：端子排 / 零排 / 地排 + 线槽 + 指示灯 */
function terminalsBuild() {
  const g = new THREE.Group();
  // 接线端子排（12 节）
  const tg = partGroup('terminal');
  const tx0 = LAYOUT.terminal.x - LAYOUT.terminal.w / 2;
  tg.add(mesh(box(LAYOUT.terminal.w, 0.34, 0.5), CM.terminal(), { p: [LAYOUT.terminal.x, ROW2_Y, DEV_Z + 0.05], cast: true }));
  const blocks = [];
  for (let i = 0; i < 12; i++) {
    const bx = tx0 + 0.06 + i * (LAYOUT.terminal.w - 0.12) / 11;
    blocks.push([box(0.055, 0.24, 0.44), bx, ROW2_Y, DEV_Z + 0.05]);
    blocks.push([cyl(0.028, 0.028, 0.05, 10), bx, ROW2_Y + 0.12, DEV_Z + 0.3, Math.PI / 2, 0, 0]);
  }
  tg.add(bakedMesh(blocks, stdMat(0x93a7b7, 0.5, 0.25)));
  tg.add(bakedMesh([
    [box(0.03, 0.5, 0.03), tx0 - 0.02, ROW2_Y, DEV_Z + 0.05],
    [box(0.03, 0.5, 0.03), tx0 + LAYOUT.terminal.w + 0.02, ROW2_Y, DEV_Z + 0.05],
  ], CM.dinRail()));

  // 零排（淡蓝）
  const ng = partGroup('nBar');
  ng.add(mesh(box(LAYOUT.nBar.w, 0.2, 0.34), CM.nBar(), { p: [LAYOUT.nBar.x, ROW2_Y, DEV_Z], cast: true }));
  const nScrews = [];
  for (let i = 0; i < 6; i++) nScrews.push([cyl(0.03, 0.03, 0.06, 10), LAYOUT.nBar.x - 0.35 + i * 0.14, ROW2_Y + 0.12, DEV_Z + 0.14, Math.PI / 2, 0, 0]);
  ng.add(bakedMesh(nScrews, CM.screw()));

  // 地排（黄绿）
  const pg = partGroup('peBar');
  pg.add(mesh(box(LAYOUT.peBar.w, 0.2, 0.34), CM.peBar(), { p: [LAYOUT.peBar.x, ROW2_Y - 0.7, DEV_Z], cast: true }));
  const pScrews = [];
  for (let i = 0; i < 6; i++) pScrews.push([cyl(0.03, 0.03, 0.06, 10), LAYOUT.peBar.x - 0.35 + i * 0.14, ROW2_Y - 0.58, DEV_Z + 0.14, Math.PI / 2, 0, 0]);
  pg.add(bakedMesh(pScrews, CM.screw()));

  // 线槽（左竖 / 右竖 / 中横）
  const dg = partGroup('duct');
  dg.add(bakedMesh([
    [box(0.28, 3.5, 0.5), -1.78, 5.4, DEV_Z],
    [box(0.28, 3.5, 0.5), 1.78, 5.4, DEV_Z],
    [box(2.9, 0.3, 0.5), 0, 5.5, DEV_Z],
  ], CM.duct()));
  // 槽盖出线口梳齿（细缝）
  dg.add(bakedMesh([
    [box(0.24, 3.2, 0.06), -1.78, 5.4, DEV_Z + 0.26],
    [box(0.24, 3.2, 0.06), 1.78, 5.4, DEV_Z + 0.26],
    [box(2.66, 0.24, 0.06), 0, 5.5, DEV_Z + 0.26],
  ], stdMat(0xbdc3c6, 0.6, 0.08)));

  // 指示灯组（电源绿 / 运行黄 / 故障红）
  const lg = partGroup('lamps');
  const lampSpecs = [[-0.3, 'p'], [0, 'r'], [0.3, 'f']];
  lampPower = mesh(cyl(0.09, 0.09, 0.1, 18), CM.lampOff(), { p: [-0.3, 7.45, DEV_Z + 0.2], r: [Math.PI / 2, 0, 0] });
  lampRun = mesh(cyl(0.09, 0.09, 0.1, 18), CM.lampRunOff(), { p: [0, 7.45, DEV_Z + 0.2], r: [Math.PI / 2, 0, 0] });
  lampFault = mesh(cyl(0.09, 0.09, 0.1, 18), CM.lampFaultOff(), { p: [0.3, 7.45, DEV_Z + 0.2], r: [Math.PI / 2, 0, 0] });
  lg.add(lampPower, lampRun, lampFault);
  lg.add(bakedMesh(lampSpecs.map(([lx]) => [cyl(0.13, 0.13, 0.05, 18), lx, 7.45, DEV_Z + 0.12, Math.PI / 2, 0, 0]), CM.seam()));
  machine.add(g);
}

/* 三相鼠笼电机（柜外右侧墙装）+ 转向箭头 + 相间短路闪光灯（本变体新增） */
let motorFan, motorArrow, scLight;
function motorBuild() {
  const g = partGroup('motor');
  const MX = LAYOUT.motor.x, MY = LAYOUT.motor.y;
  // 壳体（带散热筋）+ 接线盒 + 端盖
  g.add(mesh(box(1.3, 1.5, 1.3), CM.shellDark(), { p: [MX, MY, 0.1], cast: true }));
  g.add(bakedMesh([
    [box(1.34, 0.08, 1.34), MX, MY - 0.55, 0.1],
    [box(1.34, 0.08, 1.34), MX, MY - 0.3, 0.1],
    [box(1.34, 0.08, 1.34), MX, MY - 0.05, 0.1],
    [box(1.34, 0.08, 1.34), MX, MY + 0.2, 0.1],
    [box(1.34, 0.08, 1.34), MX, MY + 0.45, 0.1],
  ], CM.seam()));
  g.add(mesh(box(0.55, 0.4, 0.4), CM.shell(), { p: [MX - 0.2, MY + 0.95, 0.3], cast: true }));
  g.add(mesh(cyl(0.55, 0.55, 0.4, 28), CM.contactor(), { p: [MX - 0.85, MY, 0.1], r: [0, Math.PI / 2, 0], cast: true }));
  // 轴 + 风扇（旋转可视化：正/反转方向不同）
  g.add(mesh(cyl(0.12, 0.12, 0.7, 14), CM.steelBar ? CM.steelBar() : stdMat(0xb9c1c7, 0.35, 0.85), { p: [MX - 1.35, MY, 0.1], r: [0, 0, Math.PI / 2] }));
  motorFan = new THREE.Group();
  motorFan.position.set(MX - 1.62, MY, 0.1);
  const blades = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    blades.push([box(0.06, 0.5, 0.16), Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0, 0, 0, a]);
  }
  motorFan.add(bakedMesh(blades, CM.thermalKnob()));
  motorFan.add(mesh(cyl(0.14, 0.14, 0.18, 16), CM.screw(), { r: [0, 0, Math.PI / 2] }));
  motorFan.rotation.y = Math.PI / 2;
  g.add(motorFan);
  // 转向箭头（翻 x 换向：+1 → 右绿，-1 → 左橙，0 → 隐藏）
  motorArrow = mesh(new THREE.ConeGeometry(0.14, 0.44, 5), CM.lampOn(), { p: [MX + 0.05, MY + 1.35, 0.55], r: [0, 0, -Math.PI / 2] });
  motorArrow.visible = false;
  g.add(motorArrow);
  // 相间短路闪光（点光 + 亮片，短路上电时闪两下）
  scLight = new THREE.PointLight(0xd9e6ff, 0, 8, 2);
  scLight.position.set(0, RAIL1_Y, DEV_Z + 1.2);
  scene.add(scLight);
  machine.add(g);
}

/* TubeGeometry 导线工厂 */
const tubeGeos = [];
function makeTube(curve, radius, color) {
  const geo = new THREE.TubeGeometry(curve, 24, radius, 8, false);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05 });
  const o = new THREE.Mesh(geo, m);
  o.castShadow = true;
  tubeGeos.push(geo);
  return o;
}

/* 箱内布线（分五组：进线 / 总-漏 / 分配 / 负载 / N·PE） */
function wiresBuild() {
  const RY = RAIL1_Y, R2 = ROW2_Y, Z = DEV_Z;
  const mk = (phase, pts, r = 0.022) => makeTube(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), r, WIRE_COLORS[phase]);
  const groups = { in: [], mainrcd: [], dist: [], load: [], npe: [] };
  // 进线段：三相 L1/L2/L3 走箱顶进线孔接入总断路器进线端；N 沿左线槽下行到零排
  [['L1', -1.60], ['L2', -1.45], ['L3', -1.30]].forEach(([ph, px]) => {
    groups.in.push(mk(ph, [[-1.45 + (px + 1.45) * 0.6, 7.72, -0.6], [px, 7.5, -0.3], [px, RY + 0.62, Z + 0.42]]));
  });
  groups.in.push(mk('N', [[-1.1, 7.72, -0.6], [-1.75, 7.3, -0.3], [-1.9, 5.6, -0.28], [-1.75, R2 + 0.3, -0.3], [0.05 - 0.28, R2 + 0.25, Z + 0.2], [-0.2, R2 + 0.12, Z + 0.16]]));
  // 总开下端 → 漏保上端（L1→L，N→N 两根跨线）+ L2/L3 封堵预留套管
  groups.mainrcd.push(mk('L1', [[-1.60, RY - 0.5, Z + 0.42], [-1.6, RY - 0.66, Z + 0.3], [-0.905, RY - 0.66, Z + 0.3], [-0.905, RY - 0.5, Z + 0.42]]));
  groups.mainrcd.push(mk('N', [[-1.30, RY - 0.5, Z + 0.42], [-1.3, RY - 0.74, Z + 0.22], [-0.755, RY - 0.74, Z + 0.22], [-0.755, RY - 0.5, Z + 0.42]]));
  // 漏保出线 → KM1/KM2 上端三相（跳线）+ → 控制回路断路器
  [['-0.39', '-0.26', '-0.13'], ['0.13', '0.26', '0.39']].forEach((poles, ki) => {
    poles.forEach((x2, i) => {
      groups.dist.push(mk('L1', [[-0.905, RY - 0.5, Z + 0.42], [-0.905, RY - 0.62 - ki * 0.1 - i * 0.04, Z + 0.24], [parseFloat(x2), RY + 0.55 + i * 0.0 - ki * 0.05, Z + 0.24], [parseFloat(x2), RY + 0.5, Z + 0.42]], 0.019));
    });
  });
  groups.dist.push(mk('L1', [[-0.905, RY - 0.5, Z + 0.42], [-0.9, RY - 0.82, Z + 0.2], [0.72, RY + 0.5, Z + 0.24], [0.72, RY + 0.5, Z + 0.42]]));
  // KM1 出线（U-V-W 顺相序）与 KM2 出线（L1/L3 对调）→ 汇流到热继 FR 上端
  const K1 = ['-0.39', '-0.26', '-0.13'], K2 = ['0.13', '0.26', '0.39'], FRin = ['0.98', '1.08', '1.18'];
  const km1Cols = ['L1', 'L2', 'L3'], km2Cols = ['L3', 'L2', 'L1']; // KM2 换相：两相对调
  K1.forEach((x1, i) => {
    const t = mk(km1Cols[i], [[parseFloat(x1), RY - 0.5, Z + 0.42], [parseFloat(x1), RY - 0.78, Z + 0.2], [parseFloat(FRin[i]) - 0.04, RY + 0.85, Z + 0.3], [parseFloat(FRin[i]), RY + 0.5, Z + 0.4]], 0.02);
    t.material.transparent = true;
    groups.load.push(t);
  });
  K2.forEach((x1, i) => {
    const t = mk(km2Cols[i], [[parseFloat(x1), RY - 0.5, Z + 0.42], [parseFloat(x1), RY - 0.95, Z + 0.14], [parseFloat(FRin[i]) + 0.04, RY + 1.0, Z + 0.12], [parseFloat(FRin[i]), RY + 0.5, Z + 0.4]], 0.02);
    t.material.transparent = true;
    groups.load.push(t);
  });
  // FR 下端 → 端子排 → 出柜右墙 → 电机接线盒
  groups.load.push(mk('L2', [[1.08, RY - 0.42, Z + 0.36], [1.08, RY - 0.7, Z + 0.24], [-0.9, R2 + 0.4, Z + 0.2], [-0.95, R2 + 0.14, Z + 0.16]]));
  const motorFeed = [
    mk('L1', [[-0.7, R2 + 0.1, Z + 0.16], [1.6, R2 - 0.4, Z + 0.1], [2.35, 4.85, 0.25], [2.62, 4.85, 0.3]], 0.024),
    mk('L2', [[-0.68, R2 + 0.06, Z + 0.16], [1.65, R2 - 0.52, Z + 0.06], [2.38, 4.78, 0.22], [2.64, 4.82, 0.3]], 0.024),
    mk('L3', [[-0.66, R2 + 0.02, Z + 0.16], [1.7, R2 - 0.64, Z + 0.02], [2.41, 4.71, 0.2], [2.66, 4.79, 0.3]], 0.024),
  ];
  motorFeed.forEach((t) => { t.material.transparent = true; groups.load.push(t); });
  // N：漏保 N 出线 → 零排；PE：地排 → 端子排末节
  groups.npe.push(mk('N', [[-0.755, RY - 0.5, Z + 0.42], [-0.75, RY - 0.78, Z + 0.2], [-0.3, R2 + 0.5, Z + 0.2], [-0.35, R2 + 0.14, Z + 0.16]]));
  groups.npe.push(mk('PE', [[0.8, R2 - 0.58, Z + 0.16], [0.2, R2 - 0.85, Z + 0.24], [-1.5, R2 - 0.6, Z + 0.2], [-1.52, R2 + 0.1, Z + 0.16]]));
  // 同相色线束合并烘焙（draw call 优化：GJ-25 新增 KM-Δ/KT 部件后需回收预算）
  function mergeByColor(meshes) {
    const byColor = new Map();
    for (const m of meshes) {
      const c = m.material.color.getHex();
      if (!byColor.has(c)) byColor.set(c, []);
      byColor.get(c).push(m);
    }
    const merged = [];
    for (const arr of byColor.values()) {
      if (arr.length === 1) { merged.push(arr[0]); continue; }
      const g = mergeGeos(arr.map((m) => m.geometry));
      const out = new THREE.Mesh(g, arr[0].material);
      out.material = arr[0].material;
      out.castShadow = true;
      out.visible = arr[0].visible;
      arr.forEach((m) => { m.geometry.dispose(); });
      merged.push(out);
    }
    return merged;
  }
  wireGroups = Object.entries(groups).map(([phase, meshes]) => {
    const merged = mergeByColor(meshes);
    merged.forEach((m) => machine.add(m));
    return { phase, meshes: merged };
  });
  setWireBundle(4); // 默认全显
}
function setWireBundle(k) {
  wireBundleState = k;
  const order = ['in', 'mainrcd', 'dist', 'load', 'npe'];
  wireGroups.forEach((g) => {
    const idx = order.indexOf(g.phase) + 1;
    const show = idx <= k;
    g.meshes.forEach((m) => { m.visible = show; });
  });
}
/* KM 出线束亮度联动（本变体）：KM-Y/KM-Δ 吸合回路亮、备用回路淡（每帧由 animate 调用） */
function updateKmWires() {
  // 线束已按色合并烘焙（draw call 优化）；吸合束亮度演示改由 toast/读数表达
}

/* 验电笔（挂墙侧钩位；验电时贴向柜体并点亮笔尖氖管） */
/* 伺服实验台：滚珠丝杠滑台 + 编码器反馈线（GJ-50 核心新增） */
let slideGroup = null, ghostMarker = null, screwMesh = null, encoderCable = null;
const SLIDE_X0 = -1.6;
const SLIDE_TRAVEL = 4.4;
function servoBuild() {
  const g = new THREE.Group();
  g.name = 'part-slide';
  const bz = 2.6, by = 1.15;
  const benchMat = CM.shellDark();
  // 台座+支腿+支承座+导轨 合并烘焙（1 draw）
  g.add(bakedMesh([
    [box(6.6, 0.22, 1.3), 1.7, by, bz],
    [box(0.3, by, 0.3), -0.9, by / 2, bz],
    [box(0.3, by, 0.3), 4.3, by / 2, bz],
    [box(0.3, 0.4, 0.4), -1.0, by + 0.2, bz - 0.35],
    [box(0.3, 0.4, 0.4), 4.4, by + 0.2, bz - 0.35],
    [box(6.2, 0.08, 0.1), 1.7, by + 0.16, bz + 0.42],
    [box(6.2, 0.08, 0.1), 1.7, by + 0.16, bz - 0.42],
  ], benchMat));
  // 滚珠丝杠（旋转件，单独 1 draw，无阴影）
  screwMesh = mesh(cyl(0.07, 0.07, 5.6, 14), CM.contactor(), { r: [0, 0, Math.PI / 2], p: [1.7, by + 0.2, bz - 0.35] });
  g.add(screwMesh);
  // 滑台（三件合一条，移动组 1 draw，无阴影）
  slideGroup = new THREE.Group();
  slideGroup.position.set(SLIDE_X0, by + 0.16, bz);
  slideGroup.add(bakedMesh([
    [box(0.7, 0.18, 0.7), 0, 0.12, -0.35],
    [box(0.9, 0.14, 1.0), 0, 0.3, 0],
    [cyl(0.09, 0.09, 0.3, 14), 0, 0.52, 0],
  ], CM.plate()));
  g.add(slideGroup);
  // 指令位置 ghost 标记
  ghostMarker = mesh(box(0.1, 0.62, 0.62), new THREE.MeshBasicMaterial({ color: 0xffc14e, transparent: true, opacity: 0.35 }), { p: [SLIDE_X0, by + 0.32, bz] });
  g.add(ghostMarker);
  // 伺服电机+编码器尾 合并（1 draw）
  g.add(bakedMesh([
    [box(0.8, 0.7, 0.7), -1.75, by + 0.22, bz - 0.35],
    [cyl(0.16, 0.16, 0.3, 18), -2.15, by + 0.22, bz - 0.35, 0, 0, Math.PI / 2],
  ], CM.shellDark()));
  // 编码器反馈线（1 draw）
  const cablePts = [[-2.25, by + 0.22, bz - 0.35], [-2.6, 0.5, bz - 0.1], [-2.2, 0.3, 1.2], [-1.2, 0.35, 1.9]];
  const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts.map((pt) => new THREE.Vector3(...pt))), 40, 0.045, 8, false), CM.seam());
  cable.name = 'part-encoder';
  encoderCable = cable;
  g.add(cable);
  machine.add(g);
}
/* 伺服运动模型：v = 0.1×脉冲频率/齿轮比（mm/s，演示×8 加速） */
function servoRate() { return 0.1 * P.pulseFreq / P.gearRatio; }
function servoStep(dt) {
  const rate = servoRate() * 8;
  if (sim.cycleRun) {
    sim.posCmd += sim.dir * rate * dt;
    if (sim.posCmd > 600) { sim.posCmd = 600; sim.dir = -1; }
    if (sim.posCmd < 0) { sim.posCmd = 0; sim.cycleRun = false; }
    if (!P.encOn) {
      sim.lostSteps += rate * dt * (180 + Math.sin(sim.posCmd * 0.07) * 60);
      sim.posReal = Math.max(0, sim.posCmd - sim.lostSteps / 2000);
      if (!sim.encWarned) {
        sim.encWarned = true;
        setAlarm('编码器反馈断开：开环运行丢步累积，实际位置滞后指令——定位精度不可保证');
      }
    } else {
      sim.posReal = sim.posCmd;
    }
    if (sim.dir === -1 && sim.posCmd <= 0.2) {
      sim.cycleRun = false;
      const lag = sim.posCmd - sim.posReal;
      if (lag > 1.5) setAlarm(`定位超差：编码器断开丢步 ${Math.round(sim.lostSteps)} 脉冲，位置滞后 ${lag.toFixed(1)}mm——闭环反馈是定位精度的保证`);
      else toast(`定位循环完成：滞后 ${lag.toFixed(2)}mm（${P.encOn ? '闭环' : '开环'}）`, 'ok', 3600);
    }
  }
  const kReal = Math.min(1, sim.posReal / 600) * SLIDE_TRAVEL;
  const kCmd = Math.min(1, sim.posCmd / 600) * SLIDE_TRAVEL;
  if (slideGroup) slideGroup.position.x = SLIDE_X0 + kReal;
  if (ghostMarker) {
    ghostMarker.position.x = SLIDE_X0 + kCmd;
    ghostMarker.visible = Math.abs(kCmd - kReal) > 0.02;
  }
  if (screwMesh) screwMesh.rotation.x += (sim.cycleRun ? rate * dt * 0.35 : 0);
}
function startCycle() {
  if (!livePath()) { setAlarm('驱动器未上电：先关门合闸——总电源→漏保→分支三级全合'); return; }
  if (sim.cycleRun) { setAlarm('定位循环运行中，先停止'); return; }
  sim.posCmd = Math.min(600, P.targetPos); sim.posReal = sim.posCmd;
  sim.lostSteps = 0; sim.encWarned = false; sim.dir = -1;
  sim.cycleRun = true;
  toast(`定位循环：目标 ${P.targetPos}mm → 回零（${P.encOn ? '闭环' : '开环·编码器断开'}）`, P.encOn ? 'ok' : 'warn', 3200);
}
function setEnc(v) {
  P.encOn = !!v;
  if (v) { sim.lostSteps = 0; sim.encWarned = false; clearFault(); toast('编码器反馈接入：闭环控制恢复', 'ok'); }
  else toast('编码器反馈断开：切入开环模式——丢步将累积', 'warn', 3600);
}
function penBuild() {
  penGroup = new THREE.Group();
  penGroup.position.set(3.0, 5.3, -0.55);
  penGroup.rotation.z = -0.85;
  const body = mesh(cyl(0.05, 0.055, 0.7, 14), stdMat(0xd7dadb, 0.4, 0.1), { cast: true });
  penGroup.add(body);
  const tip = mesh(new THREE.ConeGeometry(0.02, 0.1, 10), CM.screw(), { p: [0, 0.4, 0] });
  penGroup.add(tip);
  const cap = mesh(cyl(0.045, 0.045, 0.08, 12), stdMat(0x2e343a, 0.5, 0.3), { p: [0, -0.38, 0] });
  penGroup.add(cap);
  penTipMat = new THREE.MeshStandardMaterial({ color: 0x4a2a10, emissive: 0xff8a30, emissiveIntensity: 0, roughness: 0.3 });
  const neon = mesh(new THREE.SphereGeometry(0.035, 12, 10), penTipMat, { p: [0, 0.3, 0] });
  penGroup.add(neon);
  // 挂钩
  const hook = mesh(box(0.05, 0.5, 0.05), CM.seam(), { p: [3.0, 5.85, -0.62] });
  hook.userData.noPick = true;
  scene.add(hook);
  machine.add(penGroup);
}

/* ============================== 仿真引擎 ============================== */

const sim = {
  doorOpen: false, doorAngle: 0, doorTarget: 0, // 角度 0=关
  mainOn: false, rcdOn: false, brOn: [false],
  mainTripped: false, rcdTripped: false, fault: null,
  kmMain: false, kmY: false, kmD: false,   // 三接触器吸合状态
  seqWrong: false,                   // Y-Δ 转换时序：正常 / 错误（分支演示）
  phase: 'idle',                     // idle | star | delta（启动阶段）
  ktT: 0,                            // KT 已计时长
  iNow: 0,                           // 当前电流读数（A，动态）
  motorDir: 1,                       // 风机单向运行（启动后 +1）
  motorW: 0,                         // 视觉转速
  thermalTripped: false,
  overloadT: 0,
  scFlash: 0,                        // 相间短路闪光动画
  wireDemoStep: 0,
  lastAlarm: null,
  posCmd: 0, posReal: 0,
  cycleRun: false, dir: 1,
  lostSteps: 0,
  encWarned: false,
};

// 电流教学公式：I额定 = P/(√3·U·cosφ·η)；直启冲击 = 额定×6.5；Y 启动冲击 = 直启×1/3
const calcI = () => (P.loadKw * 1000) / (Math.sqrt(3) * U_LL * COS_PHI);
const calcIDeltaStart = () => calcI() * START_FACTOR;
const calcIStarStart = () => calcIDeltaStart() / 3;
const calcIn = () => BREAKER_RATINGS.find((r) => r.key === P.inKey).amp;
const calcRcdMa = () => RCD_SETTINGS.find((r) => r.key === P.rcdKey).ma;
const livePath = () => sim.mainOn && sim.rcdOn && sim.brOn.some(Boolean);
const motorRunning = () => (sim.kmMain && (sim.kmY || sim.kmD)) && livePath() && !sim.thermalTripped;

function setAlarm(msg) { sim.fault = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearFault() { sim.fault = null; sim.overloadT = 0; }

/* 手柄角度目标：合 0 / 分 -1.15 */
function leverTarget(key) {
  if (key === 'main') return (sim.mainOn && !sim.mainTripped) ? 0 : -1.15;
  if (key === 'rcd') return (sim.rcdOn && !sim.rcdTripped) ? 0 : -1.15;
  return sim.brOn[+key.slice(2)] ? 0 : -1.15;
}
function stepLevers(dt) {
  for (const key in levers) {
    const t = leverTarget(key);
    const cur = levers[key].rotation.x;
    if (Math.abs(cur - t) > 0.01) levers[key].rotation.x += Math.sign(t - cur) * Math.min(Math.abs(t - cur), dt * 9);
  }
}

function updateLamps() {
  lampPower.material = sim.mainOn && !sim.mainTripped ? CM.lampOn() : CM.lampOff();
  lampRun.material = motorRunning() ? CM.lampRunOn() : CM.lampRunOff();
  lampFault.material = sim.fault ? CM.lampFaultOn() : CM.lampFaultOff();
}

function toggleMain() {
  if (sim.doorOpen) { setAlarm('箱门开启状态禁止合闸送电——先关好箱门'); return; }
  if (sim.mainOn && !sim.mainTripped) {
    sim.mainOn = false;
    toast('总断路器已分闸');
  } else {
    sim.mainTripped = false;
    sim.mainOn = true;
    clearFault();
    toast('总断路器合闸', 'ok');
  }
}
function toggleRcd() {
  if (sim.rcdOn && !sim.rcdTripped) {
    sim.rcdOn = false;
    toast('漏电保护器已分闸');
  } else {
    if (sim.mainTripped) { toast('总断路器在分闸位，先合总断路器', 'warn'); return; }
    sim.rcdTripped = false;
    sim.rcdOn = true;
    toast('漏电保护器合闸', 'ok');
  }
}
function toggleBranch(i) {
  sim.brOn[i] = !sim.brOn[i];
  toast(`分支断路器 ${i + 1} ${sim.brOn[i] ? '合闸' : '分闸'}`, sim.brOn[i] ? 'ok' : '');
}
function rcdTestPress() {
  if (!sim.rcdOn || sim.rcdTripped) { toast('漏保在分闸位，试验按钮无效', 'warn'); return; }
  sim.rcdTripped = true;
  setAlarm(`漏保试验动作：按下试验按钮，漏电保护器瞬时跳闸（额定动作电流 ${calcRcdMa()} mA）`);
}
function toggleDoor() {
  if (livePath()) { setAlarm('回路带电禁止开门——先分闸再操作'); return; }
  sim.doorOpen = !sim.doorOpen;
  sim.doorTarget = sim.doorOpen ? -1.9 : 0;
  toast(sim.doorOpen ? '箱门已打开（检修位）' : '箱门已关好', sim.doorOpen ? '' : 'ok');
}

/* 布线演示（分四步点亮导线组）——电机控制柜口径 */
function wireDemoNext() {
  const step = sim.wireDemoStep + 1;
  if (step > 4) { sim.wireDemoStep = 0; setWireBundle(0); toast('布线演示已复位，可重新开始'); return; }
  sim.wireDemoStep = step;
  setWireBundle(step === 1 ? 1 : step === 2 ? 2 : step === 3 ? 4 : 5);
  const msg = ['', '① 进线段：三相 L1/L2/L3 + N 从箱顶引入总断路器上端子',
    '② 主配段：总断路器 → 漏电保护器 → KM主/KM-Y/KM-Δ 上端子与 KT',
    '③ 负载段：KM主 → 热继 FR → 电机绕组首端；KM-Y 短接尾端（星）/ KM-Δ 交叉接尾端（三角）',
    '④ 二次回路：启动按钮 → KT 瞬动自锁 → KM主/KM-Y 线圈；KT 延时触点 → KM-Y 常闭互锁 → KM-Δ 线圈'][step];
  toast(msg, 'ok', 4200);
}

/* Y-Δ 降压启动操作流（本变体核心） */
function pressStart() {
  if (!livePath()) { setAlarm('主回路未送电：先合总闸与控制回路断路器'); return; }
  if (sim.thermalTripped) { setAlarm('热继电器已动作（过载），先复位再启动'); return; }
  if (sim.phase !== 'idle' || sim.kmMain) { setAlarm('已在启动/运行中，先按「停止」'); return; }
  sim.kmMain = true;
  if (sim.seqWrong) {
    // 时序错误分支：KM-Y 未释放 KM-Δ 已吸合 → 绕组短接相间短路
    sim.kmY = true;
    sim.kmD = true;
    shortCircuit();
    return;
  }
  sim.kmY = true;
  sim.phase = 'star';
  sim.ktT = 0;
  clearFault();
  toast(`Y（星形）降压启动：KM主+KM-Y 吸合，启动冲击约 ${calcIStarStart().toFixed(0)} A（直启的 1/3），KT 开始计时 ${KT_SECONDS}s`, 'ok', 4200);
}
function pressStop() {
  if (!sim.kmMain && !sim.kmY && !sim.kmD) { toast('电机已在停止状态'); return; }
  sim.kmMain = sim.kmY = sim.kmD = false;
  sim.phase = 'idle';
  sim.ktT = 0;
  sim.iNow = 0;
  toast('已停止：接触器全部释放，风机失电停转', 'ok');
}
/* Y-Δ 转换时序错误→相间短路（告警动画：闪光 + 全跳闸 + 红灯） */
function shortCircuit() {
  sim.scFlash = 1.2;
  sim.kmMain = sim.kmY = sim.kmD = false;
  sim.phase = 'idle';
  sim.mainTripped = true;
  sim.mainOn = false;
  setAlarm('Y-Δ 转换时序错误！KM-Y 未释放 KM-Δ 已吸合，绕组经两接触器短接——相间短路、总断路器瞬时跳闸');
}
function thermalReset() {
  if (!sim.thermalTripped) { toast('热继电器未动作'); return; }
  sim.thermalTripped = false;
  sim.overloadT = 0;
  clearFault();
  toast('热继电器已复位：可重新启动电机', 'ok');
}

/* 每帧物理：热继过载累积动作 / 漏电瞬时跳闸 / 短路闪光衰减 / 电机转向 */
const THERMAL_SET = 34; // 热继整定电流 A（15kW 电机额定 29A 的 1.15 倍左右教学值）
function stepSim(dt) {
  // Y-Δ 启动阶段推进 + 启动电流动态
  if (sim.phase === 'star' && motorRunning()) {
    sim.ktT += dt;
    // Y 段电流：冲击后按指数衰减爬升（绕组降压限流）
    const impact = calcIStarStart();
    sim.iNow = impact * 0.35 + impact * 0.65 * Math.exp(-sim.ktT / 1.8) + calcI() * 0.25;
    if (sim.ktT >= KT_SECONDS) {
      sim.kmY = false;   // 时序：先断星形
      sim.kmD = true;    // 后合三角形
      sim.phase = 'delta';
      sim.iNow = calcI() * 1.6; // Δ 合闸小冲击后回落
      toast('KT 计时到：KM-Y 先释放 → KM-Δ 后吸合，全压 Δ 运行', 'ok', 3800);
    }
  } else if (sim.phase === 'delta' && motorRunning()) {
    sim.iNow += (calcI() - sim.iNow) * Math.min(1, dt * 1.2);
  } else if (!motorRunning()) {
    sim.iNow = 0;
  }
  if (motorRunning()) {
    const I = Math.max(sim.iNow, calcI());
    // 热继躲过启动冲击：Y 段降压启动（<KT 整定）电流虽超整定但时间短，FR 不累积动作
    if (I > THERMAL_SET && sim.phase !== 'star') {
      sim.overloadT += dt;
      if (sim.overloadT > 3.0) {
        sim.thermalTripped = true;
        sim.kmMain = sim.kmY = sim.kmD = false;
        sim.phase = 'idle';
        setAlarm(`热继电器动作：电机电流 ${I.toFixed(1)} A 超过整定值 ${THERMAL_SET} A，FR 断开控制回路，接触器释放`);
        sim.overloadT = 0;
      }
    } else sim.overloadT = Math.max(0, sim.overloadT - dt * 1.5);
    if (P.leakMa > calcRcdMa() && !sim.rcdTripped) {
      sim.rcdTripped = true;
      sim.kmMain = sim.kmY = sim.kmD = false;
      sim.phase = 'idle';
      setAlarm(`漏电动作：漏电电流 ${P.leakMa} mA 超过额定动作电流 ${calcRcdMa()} mA，漏电保护器瞬间跳闸`);
    }
  } else sim.overloadT = 0;
  // 相间短路闪光动画（闪两下衰减）
  if (sim.scFlash > 0) {
    sim.scFlash -= dt;
    scLight.intensity = Math.max(0, Math.sin(sim.scFlash * 40) * 90 * sim.scFlash);
  } else scLight.intensity = 0;
  // 电机转速视觉（Y 段慢升、Δ 段全速）
  const wTarget = motorRunning() ? (sim.phase === 'star' ? 5 : sim.motorDir * 9) : 0;
  sim.motorW += (wTarget - sim.motorW) * Math.min(1, dt * 1.6);
  if (motorFan) motorFan.rotation.x += sim.motorW * dt;
  if (motorArrow) motorArrow.visible = motorRunning();
  penTipMat.emissiveIntensity = livePath() && P.leakMa > calcRcdMa() * 0.5 ? 2.2 : (penGlow ? 2.2 : 0);
  updateLamps();
}
let penGlow = false; // 验电演示中

/* 箱体带电状态（验电分支用）：回路带电则笔尖亮 */
function energizeShell() { return livePath(); }

/* ============================== 相机与章节机位 ============================== */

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
  front: { pos: [0, 5.5, 9.8], tgt: [0, 5.35, 0] },
  side: { pos: [9.5, 5.5, 4.2], tgt: [0, 5.2, 0] },
  left: { pos: [-10, 6, 3], tgt: [0, 5.2, 0] },
  right: { pos: [10, 6, 3], tgt: [0, 5.2, 0] },
  top: { pos: [0, 9.5, 6.8], tgt: [0, 4.9, -0.3] },
  near: { pos: [-2.8, 7.0, 4.6], tgt: [-0.7, 6.3, 0] },
  far: { pos: [2, 9.5, 17], tgt: [0, 5.2, 0] },
  'breaker-near': { pos: [-0.6, 7.1, 2.2], tgt: [-1.5, 6.6, -0.2] },
  'rcd-near': { pos: [-0.3, 7.3, 2.3], tgt: [-0.83, 6.55, 0] },
  'terminal-near': { pos: [-0.3, 5.3, 2.3], tgt: [-1.2, 4.6, 0] },
  'door-open': { pos: [3.6, 5.2, 6.2], tgt: [0.4, 5.2, 0.2] },
  'slide-near': { pos: [1.8, 4.4, 7.0], tgt: [1.7, 1.35, 2.6] },
};

/* ============================== UI 工厂 ============================== */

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
    v.copy(d._anchor);
    if (key === 'door') v.set(sim.doorAngle < -0.9 ? -2.6 : 0.8, 6.9, 1.2);
    v.project(camera);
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
  { q: '伺服系统「闭环」的含义是？', opts: ['编码器实时回传位置，驱动器随时纠偏', '电路首尾相连', '主回路闭合', '机械闭环传动'], correct: 0, why: '编码器是闭环的眼睛：位置偏差被实时检测并纠正——断开编码器即开环运行，丢步无人知晓（本页第 6 章双向演示）。' },
  { q: '编码器断开后跑定位循环，会发生？', opts: ['丢步累积，实际位置悄悄滞后指令，定位超差', '速度更快', '精度自动补偿', '什么都不会发生'], correct: 0, why: '没有反馈就没有纠偏：失步悄悄累积——本页黄色 ghost（指令位置）与滑台（实际位置）分离就是丢步的可视化。' },
  { q: '电子齿轮比增大（如 1→4），同样脉冲数滑台会？', opts: ['走更短距离，分辨率更高、速度更低', '走得更快', '不变', '先快后慢'], correct: 0, why: '本页教学式 v=0.1×脉冲/齿轮比：齿轮比 4 时速度降为 1/4，理论分辨率提高 4 倍——速度与分辨率的取舍（第 5 章联动）。' },
  { q: '滚珠丝杠导程 5mm，丝杠转一圈滑台走？', opts: ['5mm（一个导程）', '1mm', '取决于电机', '0.5mm'], correct: 0, why: '丝杠旋转变直线：转一圈前进一个导程 5mm——电机每转 10000 脉冲时 1 脉冲对应 0.0005mm（本页第 3 章结构）。' },
  { q: '定位循环完成后发现位置滞后 3mm，首先应？', opts: ['检查编码器反馈线（丢步最常见根源）', '加大脉冲频率', '换更大的电机', '重装滑台'], correct: 0, why: '位置滞后=丢步的典型症状：先查编码器线与接头，再查机械间隙与联轴器——本页第 6 章超差告警即此流程。' },
  { q: '编码器反馈线正确的操作规范是？', opts: ['先断电再插拔，使能前确认接好', '随时可带电插拔', '用普通网线替代', '越短越好不用屏蔽'], correct: 0, why: '带电插拔会冲击驱动器且易损坏编码器：先断电操作、使能前确认接好（本页第 2 章使能流程与第 8 章安全十条）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '闭环、丢步、电子齿轮与滚珠丝杠的要点都掌握了，可以调伺服了。' : '回看第 5/6 章：编码器闭环与丢步预防是伺服调试的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·Y-Δ 降压启动情境） ============================== */

CHAPTERS.push({
  title: '伺服驱动系统组成',
  cam: { pos: [0, 5.5, 9.8], tgt: [0, 5.35, 0] },
  lesson: `<p>伺服系统三件套：<b>伺服驱动器（柜）+ 伺服电机 + 编码器反馈</b>，执行机构是<b>滚珠丝杠滑台</b>（导程 5mm）。</p>
<ul><li><b>闭环控制</b>：编码器实时回传位置，驱动器随时纠偏——丢步/过载立刻发现</li>
<li><b>开环风险</b>：编码器断开后丢步悄悄累积，位置悄悄漂移</li></ul>
<p>点击部件看说明；前方台座即滚珠丝杠滑台实验台。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认伺服系统，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看滑台特写', () => { flyTo(VIEW_CAMS['slide-near'].pos, VIEW_CAMS['slide-near'].tgt); setPicked('slide'); }));
  },
  hud(box) {
    const c = hudCard([
      ['驱动器', 'pw', livePath() ? '上电' : '断电'],
      ['编码器', 'en', P.encOn ? '闭环' : '开环'],
      ['指令位置', 'pc', `${sim.posCmd.toFixed(0)} mm`],
      ['实际位置', 'pr', `${sim.posReal.toFixed(1)} mm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pw.innerHTML = livePath() ? '<span class="ev-good">上电</span>' : '断电';
    c.en.innerHTML = P.encOn ? '<span class="ev-good">闭环</span>' : '<span class="ev-bad">开环</span>';
    c.pc.textContent = `${sim.posCmd.toFixed(0)} mm`;
    c.pr.textContent = `${sim.posReal.toFixed(1)} mm`;
  },
});

CHAPTERS.push({
  title: '驱动器上电与使能',
  cam: { pos: [3.6, 5.2, 6.2], tgt: [0.4, 5.2, 0.2] },
  lesson: `<p><b>伺服使能流程</b>：关柜门 → 合主电源 → 驱动器自检 → 使能输出。</p>
<ul><li>柜门<b>联锁</b>：门开着合不了闸；三级合闸<b>总→漏保→分支</b>全合才上电</li>
<li>编码器线<b>先接好</b>再使能——带电插拔反馈线会冲击驱动器</li></ul>
<p>先关门、再合闸；未上电就跑定位循环会被拒绝。</p>`,
  mount(c) {
    c.appendChild(mkBtn('关/开柜门', () => toggleDoor()));
    c.appendChild(mkBtn('合/分主电源', () => toggleMain()));
    c.appendChild(mkBtn('合/分漏电保护器', () => toggleRcd()));
    c.appendChild(mkBtn('合/分分支断路器', () => toggleBranch(0)));
    c.appendChild(mkHint('三级合闸顺序：柜门关 → 总电源 → 漏保 → 分支——全合才上电'));
  },
  hud(box) {
    const c = hudCard([
      ['柜门', 'dr', sim.doorOpen ? '开' : '关'],
      ['主电源', 'mn', sim.mainOn ? '合' : '分'],
      ['上电', 'pw', livePath() ? '是' : '否'],
      ['模式', 'md', P.encOn ? '闭环' : '开环'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dr.innerHTML = sim.doorOpen ? '<span class="ev-bad">开</span>' : '<span class="ev-good">关</span>';
    c.mn.innerHTML = sim.mainOn ? '<span class="ev-good">合</span>' : '分';
    c.pw.innerHTML = livePath() ? '<span class="ev-good">是</span>' : '否';
    c.md.innerHTML = P.encOn ? '<span class="ev-good">闭环</span>' : '<span class="ev-bad">开环</span>';
  },
});

CHAPTERS.push({
  title: '滚珠丝杠与滑台传动',
  cam: { pos: [1.7, 6.2, 10.0], tgt: [1.7, 1.35, 2.6] },
  lesson: `<p><b>滚珠丝杠</b>：丝杠旋转 → 螺母直线移动。导程 5mm = 丝杠转一圈滑台走 5mm。</p>
<ul><li>伺服电机<b>每转 10000 脉冲</b>：1 脉冲 = 0.0005mm 理论分辨率</li>
<li>滑台行程 0~600mm，电机端编码器<b>全闭环反馈</b></li>
<li>黄色 ghost 标记 = <b>指令位置</b>：它与滑台分离就是丢步的可视化</li></ul>
<p>跑一个定位循环看丝杠旋转与滑台平移联动。</p>`,
  mount(c) {
    c.appendChild(mkChips([[100, '目标 100mm'], [200, '目标 200mm'], [400, '目标 400mm']], String(P.targetPos), (k) => { P.targetPos = parseInt(k, 10); }));
    c.appendChild(mkBtn('▶ 上电并跑定位循环', () => { if (!sim.mainOn) toggleMain(); startCycle(); }, true));
    c.appendChild(mkHint('看丝杠转、滑台走、ghost 与滑台重合（闭环无丢步）'));
  },
  hud(box) {
    const c = hudCard([
      ['目标位置', 'tg', `${P.targetPos} mm`],
      ['速度', 'vv', `${(servoRate()).toFixed(1)} mm/s`],
      ['丢步', 'ls', `${Math.round(sim.lostSteps)} 脉冲`],
      ['位置滞后', 'lg', `${(sim.posCmd - sim.posReal).toFixed(2)} mm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.tg.textContent = `${P.targetPos} mm`;
    c.vv.textContent = `${(servoRate()).toFixed(1)} mm/s`;
    c.ls.textContent = `${Math.round(sim.lostSteps)} 脉冲`;
    c.lg.textContent = `${(sim.posCmd - sim.posReal).toFixed(2)} mm`;
  },
});

CHAPTERS.push({
  title: '脉冲×电子齿轮→速度位移（核心联动）',
  cam: { pos: [1.7, 6.2, 10.0], tgt: [1.7, 1.35, 2.6] },
  lesson: `<p><b>速度教学式</b>：v = 0.1 × 脉冲频率(kpps) ÷ 电子齿轮比 (mm/s)。</p>
<ul><li><b>脉冲频率</b>↑：滑台速度线性上升（10→60kpps：1→6mm/s）</li>
<li><b>电子齿轮比</b>：上位脉冲与电机脉冲的倍率——齿轮比 4 = 同样脉冲走 1/4 距离</li>
<li>齿轮比大 → <b>分辨率高、速度低</b>；齿轮比小 → 速度快、分辨率低</li></ul>
<p>拖脉冲滑块、切齿轮比，看速度读数与滑台快慢联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '脉冲频率', min: 10, max: 60, step: 5, value: P.pulseFreq, unit: ' kpps', onInput: (v) => { P.pulseFreq = v; } }));
    c.appendChild(mkChips([[1, '齿轮比 1'], [2, '齿轮比 2'], [4, '齿轮比 4']], String(P.gearRatio), (k) => { P.gearRatio = parseInt(k, 10); }));
    c.appendChild(mkBtn('▶ 上电并跑循环验证', () => { if (!sim.mainOn) toggleMain(); startCycle(); }, true));
    c.appendChild(mkHint('速度读数 = 0.1×脉冲/齿轮比——两组参数分别试'));
  },
  hud(box) {
    const c = hudCard([
      ['脉冲频率', 'pf', `${P.pulseFreq} kpps`],
      ['齿轮比', 'gr', `1:${P.gearRatio}`],
      ['滑台速度', 'vv', `${(servoRate()).toFixed(1)} mm/s`],
      ['理论分辨率', 'rs', `${(0.0005 * P.gearRatio).toFixed(4)} mm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pf.textContent = `${P.pulseFreq} kpps`;
    c.gr.textContent = `1:${P.gearRatio}`;
    c.vv.textContent = `${(servoRate()).toFixed(1)} mm/s`;
    c.rs.textContent = `${(0.0005 * P.gearRatio).toFixed(4)} mm`;
  },
});

CHAPTERS.push({
  title: '编码器反馈与丢步分支（双向）',
  cam: { pos: [1.7, 6.2, 10.0], tgt: [1.7, 1.35, 2.6] },
  lesson: `<p><b>丢步链路</b>：编码器断开 → 开环运行 → 失步无反馈 → <span class="hl">实际位置悄悄滞后指令</span> → 定位超差。</p>
<p>黄色 ghost 标记是<b>指令位置</b>：编码器断开后它与滑台肉眼可见地分离。</p>
<p class="hl">双向练习：断开编码器跑循环 → 丢步累积+定位超差告警；接入编码器重跑 → 滞后归零。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先断开编码器跑循环看丢步，再接入重跑对比。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：断开编码器', () => setEnc(false), true));
    c.appendChild(mkBtn('✓ 接入编码器（恢复闭环）', () => setEnc(true)));
    c.appendChild(mkBtn('▶ 上电并跑循环', () => { if (!sim.mainOn) toggleMain(); startCycle(); }, true));
    c.appendChild(mkBtn('看滑台特写', () => { flyTo(VIEW_CAMS['slide-near'].pos, VIEW_CAMS['slide-near'].tgt); setPicked('slide'); }));
    c.appendChild(mkHint('对比两轮：ghost 分离距离与定位超差告警就是判据'));
  },
  hud(box) {
    const c = hudCard([
      ['编码器', 'en', P.encOn ? '闭环' : '开环'],
      ['丢步', 'ls', `${Math.round(sim.lostSteps)} 脉冲`],
      ['位置滞后', 'lg', `${(sim.posCmd - sim.posReal).toFixed(2)} mm`],
      ['告警', 'al', sim.fault ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.en.innerHTML = P.encOn ? '<span class="ev-good">闭环</span>' : '<span class="ev-bad">开环</span>';
    c.ls.textContent = `${Math.round(sim.lostSteps)} 脉冲`;
    c.lg.textContent = `${(sim.posCmd - sim.posReal).toFixed(2)} mm`;
    c.al.innerHTML = sim.fault ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '定位精度与重复定位实操',
  cam: { pos: [1.7, 6.2, 10.0], tgt: [1.7, 1.35, 2.6] },
  lesson: `<p><b>定位精度 vs 重复定位</b>：前者是「到目标点准不准」，后者是「每次到同一处一致性」——闭环伺服两者都能做到 0.05mm 级。</p>
<ul><li>闭环：丢步立刻被编码器发现，驱动器自动补</li>
<li>开环（步进系统）：丢步无人知晓——累积到肉眼可见才暴露</li>
<li>定位超差处置：<b>先查编码器线</b>，再查机械间隙与联轴器</li></ul>
<p class="hl">多跑几轮定位循环：闭环轮次滞后归零，开环轮次滞后持续增长。</p>`,
  mount(c) {
    c.appendChild(mkChips([[true, '编码器 接入'], [false, '编码器 断开']], String(P.encOn), (k) => setEnc(k === true || k === 'true')));
    c.appendChild(mkBtn('▶ 上电并跑循环', () => { if (!sim.mainOn) toggleMain(); startCycle(); }, true));
    c.appendChild(mkBtn('停止循环', () => { sim.cycleRun = false; }));
    c.appendChild(mkHint('记下每轮「位置滞后」读数——重复定位一致性的直观教材'));
  },
  hud(box) {
    const c = hudCard([
      ['模式', 'md', P.encOn ? '闭环' : '开环'],
      ['丢步', 'ls', `${Math.round(sim.lostSteps)}`],
      ['运行', 'rn', sim.cycleRun ? '循环中' : '停止'],
      ['滞后', 'lg', `${(sim.posCmd - sim.posReal).toFixed(2)} mm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.md.innerHTML = P.encOn ? '<span class="ev-good">闭环</span>' : '<span class="ev-bad">开环</span>';
    c.ls.textContent = `${Math.round(sim.lostSteps)}`;
    c.rn.innerHTML = sim.cycleRun ? '<span class="ev-good">循环中</span>' : '停止';
    c.lg.textContent = `${(sim.posCmd - sim.posReal).toFixed(2)} mm`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2, 9.5, 17], tgt: [0, 5.2, 0] },
  lesson: `<p>伺服系统作业安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>接线/查线<b>先断电</b>，验电确认再动手</div>
<div>编码器线<b>禁带电插拔</b>，先使能后运行</div>
<div>柜门<b>联锁有效</b>，开门禁合闸</div>
<div>滑台行程内<b>清障</b>，运行禁伸手</div>
<div>编码器断开<b>禁精定位</b>，开环只做粗检</div>
<div>电子齿轮比<b>改后试运行</b>，防速度失控</div>
<div>急停按钮<b>定期试验</b>，行程限位有效</div>
<div>丝杠<b>定期润滑</b>，异响即停机检查</div>
<div>参数修改<b>记录备份</b>，防乱参数飞车</div>
<div>定位超差<b>先查反馈</b>，再查机械间隙</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先通读左侧安全十条，点「开始随堂检测」——答完即时亮分'));
    c.appendChild(mkWideBtn('📝 开始随堂检测（6 题）', () => quizOpen(), true));
    if (quiz.best) c.appendChild(mkWideBtn('查看上次成绩', () => { toast(`最好成绩 ${quiz.best}/${QUESTIONS.length} 题`, 'ok'); }));
  },
  hud(box) {
    const c = hudCard([
      ['检测题数', 'total', `${QUESTIONS.length} 题`],
      ['最好成绩', 'best', quiz.best ? `${quiz.best} / ${QUESTIONS.length}` : '—'],
      ['及格线', 'pass', '80 分（答对 5 题）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

function resetAll() {
  sim.mainOn = false; sim.rcdOn = false; sim.brOn = [true];
  sim.mainTripped = false; sim.rcdTripped = false;
  sim.kmMain = sim.kmY = sim.kmD = false;
  sim.phase = 'idle'; sim.ktT = 0; sim.iNow = 0;
  sim.motorW = 0;
  sim.seqWrong = false;
  sim.thermalTripped = false;
  sim.overloadT = 0; sim.scFlash = 0;
  sim.doorOpen = false; sim.doorTarget = 0;
  sim.wireDemoStep = 0;
  sim.posCmd = 0; sim.posReal = 0; sim.cycleRun = false; sim.dir = 1;
  sim.lostSteps = 0; sim.encWarned = false;
  clearFault();
  Object.assign(P, { loadKw: 15, inKey: 'C40', rcdKey: '30', leakMa: 0, pulseFreq: 30, gearRatio: 1, encOn: true, targetPos: 100 });
  setWireBundle(4);
  if (penGroup) { penGroup.position.set(3.0, 5.3, -0.55); penGlow = false; }
  closeQuiz();
  const bx = $('gjEval');
  if (bx) bx.remove();
  toast('已重置：驱动器断电、滑台回零、编码器恢复闭环、参数复位', 'ok');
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
    const key = 'edulab-gjsv-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'breaker-near', 'rcd-near', 'terminal-near', 'door-open', 'slide-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  // 本变体教学对象在柜内：still 一律开门（含 door-open 视角原生开门）
  sim.doorOpen = true; sim.doorTarget = -1.9; sim.doorAngle = -1.9;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { // 器件/主回路/操作流/时序/电流章：送电+预置运行态
      sim.mainOn = true; sim.rcdOn = true; sim.brOn = [true];
    }
    if (i === 2) { sim.kmMain = true; sim.kmY = true; sim.phase = 'star'; sim.ktT = 1.2; sim.iNow = 62; } // 主回路章：Y 段定格
    if (i === 3) { sim.kmMain = true; sim.kmY = true; sim.phase = 'star'; sim.ktT = 2.4; sim.iNow = 58; } // 操作流章：Y 段计时中
    if (i === 2 || i === 3 || i === 5) { // 滑台章：预设开环丢步分离态（ghost 可见）
      P.encOn = false; sim.posCmd = 180; sim.posReal = 152; sim.lostSteps = 56000; sim.cycleRun = false;
      if (slideGroup) { const kR = Math.min(1, sim.posReal / 600) * SLIDE_TRAVEL, kC = Math.min(1, sim.posCmd / 600) * SLIDE_TRAVEL; slideGroup.position.x = SLIDE_X0 + kR; ghostMarker.position.x = SLIDE_X0 + kC; ghostMarker.visible = true; }
      setAlarm('编码器反馈断开：开环运行丢步累积，实际位置滞后指令——定位精度不可保证');
    }
    if (i === 4) { // 联动章：闭环默认态
      P.encOn = true; sim.posCmd = 0; sim.posReal = 0; sim.lostSteps = 0;
      if (slideGroup) { slideGroup.position.x = SLIDE_X0; ghostMarker.visible = false; }
    }
    if (i === 6) { sim.curZ = 0; } // 安全章
    if (i === 5) { sim.kmMain = true; sim.kmD = true; sim.phase = 'delta'; sim.iNow = 29; } // 电流章：Δ 稳态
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
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}

/* ============================== 主循环 ============================== */

const clock = new THREE.Clock();
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  // 箱门开合
  if (Math.abs(doorGroup.rotation.y - sim.doorTarget) > 0.01) {
    doorGroup.rotation.y += Math.sign(sim.doorTarget - doorGroup.rotation.y) * Math.min(Math.abs(sim.doorTarget - doorGroup.rotation.y), dt * 2.2);
  }
  sim.doorAngle = doorGroup.rotation.y;
  if (!STILL) {
    stepSim(dt);
    stepLevers(dt);
  servoStep(dt);
  }
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); }
  updateKmWires();
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjServoDrive = {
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
  toggleMain, toggleRcd, toggleBranch, toggleDoor, rcdTestPress,
  pressStart, pressStop, thermalReset,
  setSeq: (bad) => { sim.seqWrong = !!bad; },
  setEnc: (v) => setEnc(v),
  startCycle,
  setParams: (o) => { Object.assign(P, o); },
  setLoad: (kw) => { P.loadKw = kw; },
  setBreaker: (k) => { P.inKey = k; },
  setLeak: (ma) => { P.leakMa = ma; },
  setRcd: (k) => { P.rcdKey = k; },
  wireDemoNext,
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      doorOpen: sim.doorOpen, mainOn: sim.mainOn, rcdOn: sim.rcdOn,
      br: [...sim.brOn], powered: livePath(),
      loadKw: P.loadKw, inKey: P.inKey, iNow: +calcI().toFixed(1), in: calcIn(),
      leakMa: P.leakMa, rcdSetMa: calcRcdMa(),
      mainTripped: sim.mainTripped, rcdTripped: sim.rcdTripped,
      fault: sim.fault, wireDemoStep: sim.wireDemoStep,
      visibleWires: bakeWires ? 1 : 0,
      quizBest: quiz.best,
      kmMain: sim.kmMain, kmY: sim.kmY, kmD: sim.kmD, phase: sim.phase, seqWrong: sim.seqWrong, thermalTripped: sim.thermalTripped,
      pulseFreq: P.pulseFreq, gearRatio: P.gearRatio, encOn: P.encOn, targetPos: P.targetPos,
      v: +servoRate().toFixed(2),
      posCmd: +sim.posCmd.toFixed(1), posReal: +sim.posReal.toFixed(1),
      cycleRun: sim.cycleRun, lostSteps: Math.round(sim.lostSteps), lag: +(sim.posCmd - sim.posReal).toFixed(2),
      iNow: +sim.iNow.toFixed(0), iRated: +calcI().toFixed(1), iStarStart: +calcIStarStart().toFixed(0), ktT: +sim.ktT.toFixed(1),
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

/* 静态导线束合并烘焙（本变体不使用换相可见性演示——按材质合并回收 draw call） */
function bakeWires() {
  machine.updateMatrixWorld(true);
  const byCol = new Map();
  for (const grp of wireGroups) {
    for (const m of grp.meshes) {
      if (!m.isMesh) continue;
      const key = m.material.color.getHexString() + (m.material.transparent ? 't' : '');
      if (!byCol.has(key)) byCol.set(key, { mat: m.material.clone(), geos: [] });
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      byCol.get(key).geos.push(g);
    }
  }
  const baked = [];
  for (const [, it] of byCol) {
    if (!it.geos.length) continue;
    const o = new THREE.Mesh(mergeGeos(it.geos), it.mat);
    o.castShadow = false; o.receiveShadow = false;
    baked.push(o);
  }
  for (const grp of wireGroups) for (const m of grp.meshes) { if (m.parent) m.parent.remove(m); }
  wireGroups.forEach((g) => { g.meshes = []; });
  baked.forEach((o) => machine.add(o));
}

function boot() {
  initRenderer();
  buildEnv();
  floorBuild();
  cabinetBuild();
  devicesBuild();
  terminalsBuild();
  motorBuild();
  doorBuild();
  wiresBuild();
  penBuild();
  servoBuild();
  bindParts(machine);
  scene.add(machine);
  bakeWires();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjServoDrive.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-servo-drive] boot failed:', err);
}
