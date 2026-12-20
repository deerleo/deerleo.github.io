/* EduLab · 工匠学院 lab-gj-vfd.js — 变频器应用三维互动实训（电工电子方向·变频调速与软启动）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由伺服驱动版复制改编（GJ-06 批 GJ-51）。
   培训依据：《电工国家职业技能标准》（2018 年版）职业编码 6-31-01-03（人力资源社会保障部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（变频器/U-f 曲线/软启动/加速时间/低频运行/载波频率/制动电阻）与通用变频器教材一致。
   教学核心：变频调速实验台（变频柜+三相电机+U-f 曲线板）——
     运行频率（10~50Hz）→ 电机转速与 U-f 工作点联动（n=60f/p）；
     加速时间 → 软启动电流对比（工频直启 6~7 倍 vs 变频限流）；
     分支：低频（≤15Hz）长期运行 → 电机过热告警（双向断言）。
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
const P = { loadKw: 15, inKey: 'C40', rcdKey: '30', leakMa: 0, freq: 30, accel: 10, lowRunMin: 0 }; // 变频层：运行频率 Hz（10~50）/ 加速时间 s / 低频累计 min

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
  { key: 'cabinet', name: '变频器（控制柜）', anchor: [0, 5.6, 0], desc: '变频器柜：整流-逆变主回路+面板设运行频率与加速时间——三级合闸送电联锁，母线电容断电后需放电再操作。' },
  { key: 'motor', name: '三相异步电机', anchor: [0.95, 1.7, 2.6], desc: '变频驱动电机：n=60f/p 随频率调速——自冷风扇同轴，低频运行散热不足会过热（本页第 6 章演示）。' },
  { key: 'uf', name: 'U/f 曲线板', anchor: [-4.6, 7.0, 0.6], desc: 'U/f=常数控制曲线：频率下降时电压同比例下降保持磁通恒定——橙色工作点随频率滑块实时移动。' },
  { key: 'fan', name: '散热风扇', anchor: [1.85, 1.7, 2.6], desc: '电机自冷风扇：与电机同轴，低频时转速过低散热不足——独立强迫风冷是低频长期运行的对策。' },
  { key: 'door', name: '变频器面板', anchor: [0, 7.2, 0.9], desc: '操作面板：频率设定、加速时间整定与运行状态显示——柜门联锁，开门禁合闸。' },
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
  // 进线段：三相 L1/L2/L3 经箱顶进线孔接到总断路器上端；N 沿左线槽下行到零排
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

/* 验电笔（挂墙侧钩位；验电时靠近带电体并点亮氖管） */
/* 伺服实验台：滚珠丝杠滑台 + 编码器反馈线（GJ-50 核心新增） */
let fanMesh = null, ufCanvas = null, ufTex = null, ufCtx = null;
const SLIDE_X0 = -1.6;
const SLIDE_TRAVEL = 4.4;
function vfdBuild() {
  const g = new THREE.Group();
  g.name = 'part-motor';
  const bz = 2.6, by = 1.05;
  // 电机台座（合并烘焙）
  g.add(bakedMesh([
    [box(3.2, 0.22, 1.3), 1.0, by, bz],
    [box(0.28, by, 0.3), -0.3, by / 2, bz],
    [box(0.28, by, 0.3), 2.3, by / 2, bz],
    [box(0.5, 0.3, 0.55), -0.15, by + 0.26, bz],
  ], CM.shellDark()));
  // 三相电机（带散热筋+风扇罩）
  const motorMat = CM.shell();
  g.add(bakedMesh([
    [box(1.5, 0.95, 0.95), 0.95, by + 0.62, bz],
    [box(1.56, 0.07, 1.0), 0.95, by + 0.28, bz],
    [box(1.56, 0.07, 1.0), 0.95, by + 0.55, bz],
    [box(1.56, 0.07, 1.0), 0.95, by + 0.82, bz],
  ], motorMat));
  g.add(mesh(cyl(0.1, 0.1, 0.5, 14), CM.terminal(), { r: [0, 0, Math.PI / 2], p: [0.15, by + 0.62, bz] }));
  fanMesh = new THREE.Group();
  fanMesh.position.set(1.85, by + 0.62, bz);
  const blades = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    blades.push([box(0.05, 0.4, 0.14), Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0, 0, 0, a]);
  }
  fanMesh.add(bakedMesh(blades, CM.contactor()));
  fanMesh.add(mesh(cyl(0.12, 0.12, 0.14, 16), CM.terminal(), { r: [0, 0, Math.PI / 2] }));
  fanMesh.rotation.y = Math.PI / 2;
  g.add(fanMesh);
  machine.add(g);
  // U/f 曲线板（CanvasTexture：0~50Hz 横轴 + 0~380V 纵轴，工作点标记）
  ufCanvas = document.createElement('canvas');
  ufCanvas.width = 320; ufCanvas.height = 200;
  ufCtx = ufCanvas.getContext('2d');
  ufTex = new THREE.CanvasTexture(ufCanvas);
  ufTex.colorSpace = THREE.SRGBColorSpace;
  const ug = new THREE.Group();
  ug.name = 'part-uf';
  const board = mesh(box(2.6, 1.7, 0.1), CM.shellDark(), { p: [-4.6, 7.0, 0.6], r: [0, 0.42, 0] });
  const face = mesh(new THREE.PlaneGeometry(2.5, 1.6), new THREE.MeshBasicMaterial({ map: ufTex }), { p: [-4.6 + Math.sin(0.42) * 0.06, 7.0, 0.6 + Math.cos(0.42) * 0.06], r: [0, 0.42, 0] });
  ug.add(board, face);
  ug.add(bakedMesh([
    [box(0.12, 6.2, 0.12), -5.4, 3.1, 1.1],
    [box(0.12, 6.2, 0.12), -3.8, 3.1, 1.1],
    [box(2.2, 0.14, 0.8), -4.6, 6.15, 0.6],
  ], CM.shellDark()));
  machine.add(ug);
  // 本变体新增件不投影（影子 pass 预算回收）
  g.traverse((o) => { o.castShadow = false; });
  ug.traverse((o) => { o.castShadow = false; });
  paintUfCurve();
}
/* U/f 曲线绘制：0~基频 50Hz 线性段 + 工作点标记 */
function paintUfCurve() {
  const g = ufCtx;
  g.fillStyle = '#131a21'; g.fillRect(0, 0, 320, 200);
  g.strokeStyle = '#3d4a55'; g.lineWidth = 2; g.strokeRect(3, 3, 314, 194);
  g.fillStyle = '#dfe8f0'; g.font = 'bold 14px sans-serif';
  g.fillText('U/f 曲线与工作点（V/f=常数）', 14, 22);
  const x0 = 40, x1 = 290, y0 = 168, y1 = 40;
  g.strokeStyle = '#5f6f7c'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0); g.lineTo(x1, y1); g.stroke();
  g.fillStyle = '#9fb0bd'; g.font = '11px sans-serif';
  g.fillText('0', x0 - 8, y0 + 14); g.fillText('50Hz', x1 - 20, y0 + 14);
  g.fillText('380V', x0 - 10, y1);
  // U/f 线性段（含低频转矩提升虚线）
  g.strokeStyle = '#7fc4ff'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  g.setLineDash([4, 4]);
  g.strokeStyle = '#e8b34a';
  g.beginPath(); g.moveTo(x0 + 8, y0 - 18); g.lineTo(x1, y1); g.stroke();
  g.setLineDash([]);
  // 工作点
  const k = Math.min(1, P.freq / 50);
  const px = x0 + (x1 - x0) * k, py = y0 - (y0 - y1) * k;
  g.fillStyle = '#ff8c3a';
  g.beginPath(); g.arc(px, py, 6, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffd9a8'; g.font = '12px sans-serif';
  g.fillText(`${P.freq}Hz`, px - 14, py - 12);
  if (ufTex) ufTex.needsUpdate = true;
}
/* 变频运行模型：n=60f/p（2 对极）；软启动电流=额定×1.2 平缓；低频≤15Hz 过热累积 */
function vfdStep(dt) {
  const target = sim.vfdRun ? Math.min(1, sim.startT / Math.max(P.accel * 0.12, 0.4)) : 0;
  if (sim.vfdRun && sim.startT < P.accel * 0.12) sim.startT += dt;
  sim.rpmNow += ((sim.vfdRun ? 60 * P.freq / 2 * target : 0) - sim.rpmNow) * Math.min(1, dt * 2.2);
  if (fanMesh) fanMesh.rotation.x = (sim.rpmNow / 60) * Math.PI * 2 * dt * 0.5 + fanMesh.rotation.x * 0.98;
  sim.runAmp = sim.vfdRun ? +(P.loadKw * 2.1 * (0.35 + 0.65 * target) * (P.freq / 50 + 0.3)).toFixed(1) : 0;
  sim.startAmp = sim.vfdRun ? +(P.loadKw * 2.1 * 1.25).toFixed(1) : 0;
  // 低频过热分支：≤15Hz 运行累计（演示秒按分钟加速）
  if (sim.vfdRun && P.freq <= 15) {
    sim.lowAccum += dt * 0.5;
    if (sim.lowAccum > 3 && !sim.lowWarned) {
      sim.lowWarned = true;
      setAlarm(`电机过热预警：${P.freq}Hz 低频运行累计，自冷风扇转速过低散热不足——长期低频应加独立强迫风冷或提高频率`);
    }
  } else if (P.freq > 15) {
    sim.lowAccum = Math.max(0, sim.lowAccum - dt * 0.2);
    if (sim.lowWarned) {
      sim.lowWarned = false;
      clearFault();
      toast('频率回升：散热恢复，过热预警解除', 'ok', 3200);
    }
  }
}
function vfdRun() {
  if (!livePath()) { setAlarm('变频器未上电：先关门合闸——总电源→漏保→分支三级全合'); return; }
  if (sim.vfdRun) { sim.vfdRun = false; toast('变频器停机', ''); return; }
  sim.vfdRun = true;
  sim.startT = 0;
  toast(`变频运行：目标 ${P.freq}Hz，加速时间 ${P.accel}s（软启动限流）`, 'ok', 3200);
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
  vfdRun: false, rpmNow: 0,      // 变频运行 / 当前转速
  startAmp: 0, runAmp: 0,        // 软启动峰值电流 / 稳态电流
  lowAccum: 0, lowWarned: false, // 低频累计（演示分钟） / 过热告警
  startT: 0,                     // 软启动进度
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
  'uf-near': { pos: [-2.6, 7.8, 3.4], tgt: [-4.6, 7.0, 0.6] },
  'motor-near': { pos: [3.4, 3.6, 5.4], tgt: [1.0, 1.7, 2.6] },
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
  { q: '变频调速同时按比例降电压（U/f=常数）的目的是？', opts: ['保持电机磁通恒定，转矩不塌', '省电', '提高转速', '降低噪音'], correct: 0, why: '磁通 Φ≈U/f：只降频不降压会让磁通饱和发热、转矩特性变差——U/f 曲线板上的线性段就是这个控制规律（本页第 3 章）。' },
  { q: '2 对极电机运行在 30Hz，同步转速是？', opts: ['900 rpm（n=60f/p=60×30/2）', '1500 rpm', '1800 rpm', '3000 rpm'], correct: 0, why: '同步转速 n=60f/p：f=30Hz、p=2 → 900rpm——50Hz 满频即 1500rpm（本页第 3 章转速读数联动）。' },
  { q: '变频软启动 compared 工频直启，启动电流大约是？', opts: ['1.2~1.5 倍额定（直启 6~7 倍）', '一样大', '0.2 倍额定', '10 倍额定'], correct: 0, why: '变频按加速时间斜坡升频限流：启动峰值约 1.2~1.5 倍额定——工频直启 6~7 倍冲击是跳闸与电网冲击根源（本页第 5 章对比读数）。' },
  { q: '电机长期运行在 10Hz 低频，最大的隐患是？', opts: ['自冷风扇转速过低散热不足，绕组过热', '转速太快', '电压太高', '没有隐患'], correct: 0, why: '自冷电机的风扇装在同一轴上：低频时散热能力随转速一起降——长期低频应加独立强迫风冷（本页第 6 章双向演示）。' },
  { q: '变频器断电后马上接线为什么危险？', opts: ['直流母线电容储能未放完，可能电击', '电机还在转', '程序会丢', '没有危险'], correct: 0, why: '母线大电容断电后仍存数百伏电压：等铭牌标注放电时间、验电确认后再操作（本页第 8 章安全十条首条）。' },
  { q: '快速减速时电机回馈能量使母线电压泵升，应配置？', opts: ['制动电阻（制动单元泄放能量）', '更大电容', '更高的运行频率', '更粗电缆'], correct: 0, why: '减速时电机变发电机向母线馈电：制动电阻把泵升能量泄放掉——大惯性负载快速停车必配（本页第 7 章外围要点）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? 'U/f 曲线、软启动与低频过热的要点都掌握了，可以上手变频柜了。' : '回看第 3/4 章：U-f 控制与软启动电流是变频应用的命门。'}</p></div>`;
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
  title: '变频器与变频调速系统',
  cam: { pos: [0, 5.5, 9.8], tgt: [0, 5.35, 0] },
  lesson: `<p>变频调速三件套：<b>变频器（柜）+ 三相电机 + U/f 曲线控制</b>。</p>
<ul><li><b>变频原理</b>：整流→逆变，把 50Hz 工频变成 0~50Hz 可调频率</li>
<li><b>U/f=常数</b>：变频同时按比例调压，保证电机磁通不变转矩不降</li>
<li>左侧立板是 <b>U/f 曲线板</b>：工作点随频率滑块实时移动</li></ul>
<p>点击部件看说明；「模型标签」一键标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认变频系统，点 U/f 曲线板看工作点'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看 U/f 曲线板', () => { flyTo([-3.4, 7.6, 3.6], [-4.6, 7.0, 0.6]); setPicked('uf'); }));
  },
  hud(box) {
    const c = hudCard([
      ['运行频率', 'fq', `${P.freq} Hz`],
      ['电机转速', 'rpm', `${Math.round(sim.rpmNow)} rpm`],
      ['运行', 'rn', sim.vfdRun ? '运行' : '停机'],
      ['电源', 'pw', livePath() ? '上电' : '断电'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fq.textContent = `${P.freq} Hz`;
    c.rpm.textContent = `${Math.round(sim.rpmNow)} rpm`;
    c.rn.innerHTML = sim.vfdRun ? '<span class="ev-good">运行</span>' : '停机';
    c.pw.innerHTML = livePath() ? '<span class="ev-good">上电</span>' : '断电';
  },
});

CHAPTERS.push({
  title: '变频器上电与三级合闸',
  cam: { pos: [3.6, 5.2, 6.2], tgt: [0.4, 5.2, 0.2] },
  lesson: `<p><b>上电流程</b>：关柜门 → 总电源 → 漏保 → 分支断路器——三级全合变频器才带电。</p>
<ul><li>变频器直流母线<b>有电容储能</b>：断电后需等放电（铭牌标注时间）再接线</li>
<li>运行频率与加速时间在面板预设，运行中也可修改（斜坡跟踪）</li></ul>
<p>三级合闸后，点「变频运行」看软启动。</p>`,
  mount(c) {
    c.appendChild(mkBtn('关/开柜门', () => toggleDoor()));
    c.appendChild(mkBtn('合/分主电源', () => toggleMain()));
    c.appendChild(mkBtn('合/分漏保', () => toggleRcd()));
    c.appendChild(mkBtn('合/分分支断路器', () => toggleBranch(0)));
    c.appendChild(mkHint('三级合闸顺序：柜门关 → 总电源 → 漏保 → 分支'));
  },
  hud(box) {
    const c = hudCard([
      ['柜门', 'dr', sim.doorOpen ? '开' : '关'],
      ['上电', 'pw', livePath() ? '是' : '否'],
      ['运行', 'rn', sim.vfdRun ? '运行' : '停机'],
      ['电流', 'am', `${sim.runAmp} A`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dr.innerHTML = sim.doorOpen ? '<span class="ev-bad">开</span>' : '<span class="ev-good">关</span>';
    c.pw.innerHTML = livePath() ? '<span class="ev-good">是</span>' : '否';
    c.rn.innerHTML = sim.vfdRun ? '<span class="ev-good">运行</span>' : '停机';
    c.am.textContent = `${sim.runAmp} A`;
  },
});

CHAPTERS.push({
  title: '频率设定与 U/f 曲线（核心联动）',
  cam: { pos: [-3.4, 7.6, 3.6], tgt: [-4.6, 7.0, 0.6] },
  lesson: `<p><b>U/f=常数控制</b>：频率 f 下降时电压 U 同比例下降，磁通 Φ≈U/f 保持恒定——电机转矩不塌。</p>
<ul><li><b>转速公式</b>：n = 60f/p（2 对极：30Hz → 900rpm，50Hz → 1500rpm）</li>
<li>低频段虚线 = <b>转矩提升</b>：零频时给起始电压补偿电阻损耗</li></ul>
<p>拖「运行频率」滑块：曲线板工作点移动、电机风扇转速联动、转速读数同步。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '运行频率', min: 10, max: 50, step: 5, value: P.freq, unit: ' Hz', onInput: (v) => { P.freq = v; paintUfCurve(); } }));
    c.appendChild(mkBtn('看电机特写', () => { flyTo([2.6, 3.4, 5.6], [1.0, 1.6, 2.6]); setPicked('motor'); }));
    c.appendChild(mkHint('U/f 板工作点（橙点）与风扇转速同步——这就是变频调速'));
  },
  hud(box) {
    const c = hudCard([
      ['频率', 'fq', `${P.freq} Hz`],
      ['同步转速', 'sn', `${60 * P.freq / 2} rpm`],
      ['电压', 'uu', `${Math.round(380 * P.freq / 50)} V`],
      ['工作点', 'wp', `${P.freq}/50`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fq.textContent = `${P.freq} Hz`;
    c.sn.textContent = `${60 * P.freq / 2} rpm`;
    c.uu.textContent = `${Math.round(380 * P.freq / 50)} V`;
    c.wp.textContent = `${P.freq}/50`;
  },
});

CHAPTERS.push({
  title: '软启动与加速时间（核心联动）',
  cam: { pos: [2.6, 3.4, 5.6], tgt: [1.0, 1.6, 2.6] },
  lesson: `<p><b>软启动</b>：变频器按「加速时间」斜坡升频——启动电流被限制在约 <b>1.2~1.5 倍额定</b>。</p>
<ul><li><b>工频直启</b>：冲击电流 6~7 倍额定（跳闸与电网冲击的根源）</li>
<li><b>变频软启</b>：加速时间越长电流越平缓（本页加速 5~30s 可调）</li></ul>
<p>设「加速时间 5s」和「30s」分别启动，对比启动峰值电流读数。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '加速时间', min: 5, max: 30, step: 5, value: P.accel, unit: ' s', onInput: (v) => { P.accel = v; } }));
    const row = el('div', 'lc-controls');
    row.append(mkBtn('▶ 变频运行/停机', () => vfdRun(), true));
    c.appendChild(row);
    c.appendChild(mkHint('启动瞬间看「启动峰值电流」读数——加速时间长峰值低'));
  },
  hud(box) {
    const c = hudCard([
      ['加速时间', 'ac', `${P.accel} s`],
      ['启动峰值', 'sa', `${sim.startAmp} A`],
      ['稳态电流', 'ra', `${sim.runAmp} A`],
      ['直启对比', 'ds', `${(P.loadKw * 2.1 * 6.5).toFixed(0)} A`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ac.textContent = `${P.accel} s`;
    c.sa.textContent = `${sim.startAmp} A`;
    c.ra.textContent = `${sim.runAmp} A`;
    c.ds.textContent = `${(P.loadKw * 2.1 * 6.5).toFixed(0)} A`;
  },
});

CHAPTERS.push({
  title: '低频运行过热分支（双向）',
  cam: { pos: [2.6, 3.4, 5.6], tgt: [1.0, 1.6, 2.6] },
  lesson: `<p><b>低频过热链路</b>：频率 ≤15Hz → 电机自冷风扇转速过低 → 散热不足 → 绕组温升累积 → <span class="hl">过热告警</span>。</p>
<p>对策：长期低频负载应加<b>独立强迫风冷</b>或提高运行频率。</p>
<p class="hl">双向练习：切 10Hz 运行 → 过热预警累积告警；升到 30Hz → 散热恢复预警解除。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先切 10Hz 运行看过热累积，再升频解除对比。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：10Hz 低频运行', () => { P.freq = 10; paintUfCurve(); if (!sim.vfdRun && livePath()) vfdRun(); }, true));
    c.appendChild(mkBtn('✓ 恢复：30Hz 运行', () => { P.freq = 30; paintUfCurve(); if (!sim.vfdRun && livePath()) vfdRun(); }));
    c.appendChild(mkHint('过热告警行出现后，升频即解除——低频时长就是热积累'));
  },
  hud(box) {
    const c = hudCard([
      ['频率', 'fq', `${P.freq} Hz`],
      ['低频累计', 'la', `${sim.lowAccum.toFixed(1)} min`],
      ['过热预警', 'lw', sim.lowWarned ? '有' : '无'],
      ['告警', 'al', sim.fault ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fq.textContent = `${P.freq} Hz`;
    c.la.textContent = `${sim.lowAccum.toFixed(1)} min`;
    c.lw.innerHTML = sim.lowWarned ? '<span class="ev-bad">有</span>' : '<span class="ev-good">无</span>';
    c.al.innerHTML = sim.fault ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '变频器外围与选型要点',
  cam: { pos: [2, 9.5, 17], tgt: [0, 5.2, 0] },
  lesson: `<p><b>变频器选型三看</b>：①容量按电机额定电流（不是只看功率）②负载类型（恒转矩/风机水泵降容曲线）③安装环境（散热空间、粉尘、海拔降容）。</p>
<ul><li><b>制动电阻</b>：快速减速时电机回馈能量，母线电压泵升需制动单元泄放</li>
<li><b>载波频率</b>：高→噪音小但损耗与干扰大；低→反之</li>
<li>输入侧加<b>电抗器</b>抑制谐波，输出侧视距离加滤波</li></ul>
<p class="hl">变频器不是「接上就用」——外围配置与参数整定同等重要。</p>`,
  mount(c) {
    c.appendChild(mkHint('本章为认知章：通读要点后进入随堂检测'));
    c.appendChild(mkBtn('▶ 试运行（30Hz 基准）', () => { P.freq = 30; paintUfCurve(); if (!sim.vfdRun && livePath()) vfdRun(); }, true));
  },
  hud(box) {
    const c = hudCard([
      ['运行频率', 'fq', `${P.freq} Hz`],
      ['电机转速', 'rpm', `${Math.round(sim.rpmNow)} rpm`],
      ['运行', 'rn', sim.vfdRun ? '运行' : '停机'],
      ['告警', 'al', sim.fault ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fq.textContent = `${P.freq} Hz`;
    c.rpm.textContent = `${Math.round(sim.rpmNow)} rpm`;
    c.rn.innerHTML = sim.vfdRun ? '<span class="ev-good">运行</span>' : '停机';
    c.al.innerHTML = sim.fault ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [4, 16, 40], tgt: [0, 6, 0] },
  lesson: `<p>变频器作业安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>直流母线电容<b>放电后</b>才能接线（等铭牌时间）</div>
<div>柜门<b>联锁有效</b>，三级合闸按序</div>
<div>接地端子<b>可靠接地</b>，防漏电与干扰</div>
<div>运行频率<b>勿低于工艺下限</b>，防低频过热</div>
<div>加速/减速时间<b>按负载惯性整定</b>，防过流过压跳闸</div>
<div>电机电缆<b>屏蔽层双端接地</b>，防谐波干扰</div>
<div>急停与<b>联锁信号</b>优先级最高，定期试验</div>
<div>参数修改<b>先记录后修改</b>，防飞车</div>
<div>散热风道<b>定期清尘</b>，过热报警即查</div>
<div>通电中<b>禁止触碰端子</b>，验电放电再操作</div>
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
  sim.vfdRun = false; sim.rpmNow = 0; sim.startAmp = 0; sim.runAmp = 0;
  sim.lowAccum = 0; sim.lowWarned = false; sim.startT = 0;
  clearFault();
  Object.assign(P, { loadKw: 15, inKey: 'C40', rcdKey: '30', leakMa: 0, freq: 30, accel: 10, lowRunMin: 0 });
  paintUfCurve();
  setWireBundle(4);
  if (penGroup) { penGroup.position.set(3.0, 5.3, -0.55); penGlow = false; }
  closeQuiz();
  const bx = $('gjEval');
  if (bx) bx.remove();
  toast('已重置：变频器断电停机、频率 30Hz/加速 10s 复位', 'ok');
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
    const key = 'edulab-gjvfd-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'breaker-near', 'rcd-near', 'terminal-near', 'door-open', 'uf-near', 'motor-near'];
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
    if (i === 2 || i === 4 || i === 5) { // U/f 曲线章与联动/外围章：运行态定格
      P.freq = 30; sim.vfdRun = true; sim.startT = 12; sim.rpmNow = 900; sim.runAmp = 15.2; sim.startAmp = 39.4;
      sim.mainOn = true; sim.rcdOn = true; sim.brOn = [true];
    }
    if (i === 4) { // 软启动章：加速中定格
      P.accel = 5; sim.startT = 2; sim.runAmp = 38; sim.startAmp = 39.4;
    }
    if (i === 3) { // 低频分支章：10Hz 过热定格
      P.freq = 10; sim.vfdRun = true; sim.rpmNow = 295; sim.lowAccum = 4.2; sim.lowWarned = true;
      setAlarm(`电机过热预警：${P.freq}Hz 低频运行累计，自冷风扇转速过低散热不足——长期低频应加独立强迫风冷或提高频率`);
    }
    paintUfCurve();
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
  vfdStep(dt);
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

window.__gjVfd = {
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
  startCycle: () => vfdRun(), setEnc: () => {},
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
      freq: P.freq, accel: P.accel, vfdRun: sim.vfdRun,
      rpmNow: Math.round(sim.rpmNow), startAmp: sim.startAmp, runAmp: sim.runAmp,
      lowAccum: +sim.lowAccum.toFixed(1), lowWarned: sim.lowWarned,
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
  vfdBuild();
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
  window.__gjVfd.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-vfd] boot failed:', err);
}
