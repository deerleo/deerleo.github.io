/* EduLab · 工匠学院 lab-gj-plc-control.js — PLC 控制三维互动实训（电工电子方向·启保停梯形图情境）
   由星三角降压启动控制柜复制改编（GJ-05 批）。
   本批改编点：PLC 控制柜（CPU 模块/扩展 DI·DO 模块/接线端子+梯形图 LCD 面板） /
   启保停回路通电视化（梯形图面板触点闭合高亮逐级传导） /
   定时器 T37 设定值/计数器 C0 设定值 → 输出动作时序联动 /
   输入点接线错误分支（启动按钮错接 I0.3 → 程序读 I0.1 无响应告警） / 热继过载联动保留。
   培训依据：《电工国家职业技能标准》（2018 年版）职业编码 6-31-01-03（人社部颁布）。
     依据引用口径：只标标准名称与编码，不落具体条目号；术语（梯形图/软元件/I/O 分配/
     自锁/定时器/计数器/扫描周期）与职业通用教材一致。
   教学参数：15kW 风机电机 380V，额定电流约 29A；梯形图三梯级（启保停/TON 延时/计数器）；
     T37 默认整定 5s；C0 设定 3 次；热继整定 34A（教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 教学基准：三相 380V 风机/水泵电机回路，模数宽度 18mm
const U_LL = 380;               // 线电压 V
const COS_PHI = 0.85;           // 功率因数×效率（教学合并取值）
const MODULE_W = 0.18;          // 一个模数宽度（场景单位，1u=100mm）
const T37_DEFAULT = 5;          // 定时器 T37 默认设定值（s，用户可调 1~10）
const C0_DEFAULT = 3;           // 计数器 C0 设定值（用户可调 1~9）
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
const P = { loadKw: 15, inKey: 'C40', rcdKey: '30', leakMa: 0, tSet: T37_DEFAULT, cSet: C0_DEFAULT };

// 器件在导轨上的安装位（场景单位；y 为行高，x 为中心）
const RAIL1_Y = 6.55;           // 上排导轨（器件行）
const ROW2_Y = 4.6;             // 下排导轨（端子排/零排）
const DEV_Z = -0.35;            // 器件安装面 z（安装板 -0.68）
const DEV_H = 0.85;             // 模数器件高度 85mm

const LAYOUT = {
  main:    { x: -1.45, w: 0.54 },   // 总断路器（3 模数，PLC 电源进线）
  rcd:     { x: -0.83, w: 0.54 },   // 漏电保护器
  plcCpu:  { x: -0.18, w: 0.72 },   // PLC CPU 模块（4 模数：RUN/ERR 灯+模式开关）
  ioDi:    { x: 0.42,  w: 0.36 },   // 扩展 DI 模块（数字量输入 I0.0~I0.7）
  ioDo:    { x: 0.82,  w: 0.36 },   // 扩展 DO 模块（数字量输出 Q0.0~Q0.7）
  brCtl:   { x: 1.05, w: 0.18 },    // 控制回路保护断路器（1 模数）
  km1:     { x: -1.2,  w: 0.47, row: 2 },  // 输出接触器 KM1（DO Q0.0 驱动，下排）
  thermal: { x: -0.62, w: 0.35, row: 2 },  // 热继电器 FR（过载保护，辅助触点→I0.2，下排）
  ladder:  { x: 1.5, y: 7.32, w: 1.0, h: 0.6 }, // 梯形图 LCD 面板（上排右侧空区）
  terminal: { x: -1.2, w: 1.3 },    // 接线端子排
  nBar:    { x: 0.05, w: 0.9 },     // 零排
  peBar:   { x: 1.15, w: 0.9 },     // 地排
  motor:   { x: 2.9, y: 5.2 },      // 被控三相鼠笼电机（风机，柜外右侧墙装）
  sb:      { x: 3.0, y: 3.1 },      // 按钮盒 SB1 启动/SB2 停止（墙装）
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
  { key: 'cabinet', name: 'PLC 控制柜柜体', anchor: [1.9, 3.4, 0.5], desc: 'PLC 控制柜柜体：保护带电部件并给出防护等级；柜体应可靠接 PE，门盖完整方可送电。' },
  { key: 'door', name: '柜门（带观察窗）', anchor: [0.5, 7.3, 1.1], desc: '柜门开着禁止合闸送电；透过观察窗可巡视指示灯与梯形图面板通断状态。' },
  { key: 'main', name: '总断路器（3P）', anchor: [-1.45, 7.3, 0.5], desc: 'PLC 电源总开关，过载/短路时自动跳闸切断电源；合闸前必须关好柜门。' },
  { key: 'rcd', name: '漏电保护器', anchor: [-0.83, 7.3, 0.5], desc: '检测漏电电流，超过额定动作电流（如 30mA）迅速动作切断电源；每月按试验按钮试跳一次。' },
  { key: 'plcCpu', name: 'PLC CPU 模块', anchor: [-0.18, 7.25, 0.5], desc: '控制器核心：循环扫描梯形图程序（读输入→解逻辑→写输出）；RUN/ERR 双灯指示工作状态，模式开关切 RUN/STOP。' },
  { key: 'ioDi', name: '扩展 DI 输入模块', anchor: [0.42, 7.25, 0.5], desc: '数字量输入 I0.0~I0.7：按钮/热继/开关类现场信号进 PLC 的门户——每点对应一枚输入 LED。' },
  { key: 'ioDo', name: '扩展 DO 输出模块', anchor: [0.82, 7.25, 0.5], desc: '数字量输出 Q0.0~Q0.7：程序运算结果驱动现场执行器（接触器/阀/灯）——每点一枚输出 LED。' },
  { key: 'km1', name: '输出接触器 KM1', anchor: [-1.2, 3.65, 0.5], desc: 'DO Q0.0 驱动的执行元件：小电流线圈控制大电流主触点——PLC 不直接带电机功率，强弱电在此隔离。' },
  { key: 'ladder', name: '梯形图显示面板', anchor: [1.5, 7.32, 0.5], desc: '程序可视化窗口：三梯级启保停+定时器+计数器实时渲染，触点闭合时电流路径逐级点亮（绿色）。' },
  { key: 'motor', name: '三相鼠笼电机（风机）', anchor: [2.9, 5.2, 0.4], desc: '被控三相异步风机电机（15kW）：Q0.0→KM1→FR→电机；首启必须试转确认转向，转向看风扇端。' },
  { key: 'sb', name: '按钮盒 SB1/SB2', anchor: [3.0, 3.1, 0.45], desc: '现场输入元件：SB1 启动（常开→I0.1）、SB2 停止（常闭→I0.0）——接线错误即输入无响应。' },
  { key: 'thermal', name: '热继电器 FR', anchor: [-0.62, 3.65, 0.5], desc: '电机过载保护：电流长时间超整定值（34A）热元件弯曲动作；辅助触点接 I0.2——程序里常闭断开即停机。' },
  { key: 'terminal', name: '接线端子排', anchor: [-1.2, 5.15, 0.5], desc: '导线分接与过渡连接的组件；I/O 线全部经端子排过渡，压接牢固、线号与图纸一致。' },
  { key: 'nBar', name: '零排（N 排）', anchor: [0.05, 4.95, 0.5], desc: '中性线汇流排，淡蓝色标识；工作零线不得与保护线混接。' },
  { key: 'peBar', name: '地排（PE 排）', anchor: [1.15, 4.25, 0.5], desc: '保护接地汇流排，黄绿双色标识；柜体、门盖跨接线均可靠接 PE。' },
  { key: 'duct', name: '线槽', anchor: [-1.78, 5.5, 0.5], desc: '电线电缆在柜内敷设的通道；强弱线分槽、出线口平滑不伤绝缘层。' },
  { key: 'lamps', name: '指示灯组', anchor: [0, 7.6, 0.4], desc: '电源（绿）/运行（黄）/故障（红）状态指示，巡检第一眼。' },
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
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.04, 0.01, 16), i * 2.2, 0.02, 0]);
  const edgeGeo = new THREE.RingGeometry(40, 41, 64);
  edgeGeo.rotateX(-Math.PI / 2);
  edgeGeo.translate(0, 0.012, 0);
  lines.push([edgeGeo, 0, 0, 0]);
  scene.add(groundDisc, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x3d4a55, transparent: true, opacity: 0.32 })));
  // 背墙（箱体挂墙）
  const wall = mesh(box(26, 14, 0.5), CM.wall(), { p: [0, 6.2, -1.15], recv: true });
  wall.userData.noPick = true;
  scene.add(wall);
  // 踢脚线
  const skirt = mesh(box(26, 0.5, 0.56), CM.wall(), { p: [0, 0.25, -0.92] });
  skirt.userData.noPick = true;
  scene.add(skirt);
}

/* 箱体（外壳，开口前脸） */
function cabinetBuild() {
  const g = partGroup('cabinet');
  // 五面板开口壳（背/顶/底/左右侧），前脸开放装门——同材质合并烘焙回收 draw call
  const shellBake = bakedMesh([
    [box(4.4, 4.9, 0.08), 0, 5.4, -0.9],
    [box(4.4, 0.08, 1.3), 0, 7.82, -0.28],
    [box(4.4, 0.08, 1.3), 0, 2.98, -0.28],
    [box(0.08, 4.9, 1.3), -2.16, 5.4, -0.28],
    [box(0.08, 4.9, 1.3), 2.16, 5.4, -0.28],
  ], CM.shell());
  shellBake.receiveShadow = true;
  g.add(shellBake);
  // 器件安装板（标准做法：电器装安装板再固定于箱体）
  const plate = mesh(box(3.9, 4.3, 0.05), stdMat(0xd2d6d8, 0.5, 0.08), { p: [0, 5.5, -0.7], recv: true });
  plate.userData.noPick = true;
  g.add(plate);
  // 箱顶进线孔缝 + 铭牌（孔缝并入下方门框烘焙组，回收 draw call）
  g.add(bakedMesh([
    [box(0.6, 0.06, 0.4), -1.45, 7.8, -0.5],
    [box(0.2, 4.9, 0.14), -2.1, 5.4, 0.44],
    [box(0.2, 4.9, 0.14), 2.1, 5.4, 0.44],
    [box(4.4, 0.2, 0.14), 0, 7.75, 0.44],
    [box(4.4, 0.2, 0.14), 0, 3.05, 0.44],
  ], CM.seam()));
  g.add(mesh(box(1.2, 0.44, 0.05), CM.plate(), { p: [1.45, 3.3, 0.5] }));
  g.add(mesh(box(1.02, 0.32, 0.06), CM.plate(), { p: [1.45, 3.3, 0.52] }));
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
  doorGroup.add(mesh(box(0.1, 0.65, 0.14), CM.seam(), { p: [3.95, -0.3, 0.1], cast: true }));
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
    [box(3.0, 0.12, 0.1), 0, 3.22, DEV_Z],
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

  /* —— PLC CPU 模块（4 模数：本体+RUN/ERR 灯+模式开关+状态小屏） —— */
  const cpuG = partGroup('plcCpu');
  const cx0 = LAYOUT.plcCpu.x;
  cpuG.add(bakedMesh([
    [box(LAYOUT.plcCpu.w, DEV_H, 0.7), cx0, RAIL1_Y, DEV_Z + 0.12],
  ], stdMat(0x2c343c, 0.45, 0.3)));
  // 品牌条+状态小屏+模式开关+安装螺丝（同色合并烘焙回收 draw call）
  cpuG.add(bakedMesh([
    [box(LAYOUT.plcCpu.w - 0.08, 0.1, 0.04), cx0, RAIL1_Y + 0.36, DEV_Z + 0.48],
  ], stdMat(0x3f8fbf, 0.4, 0.2)));
  cpuG.add(bakedMesh([
    [box(LAYOUT.plcCpu.w - 0.14, 0.34, 0.04), cx0, RAIL1_Y + 0.14, DEV_Z + 0.47],
  ], stdMat(0x10151a, 0.3, 0.1)));
  cpuG.add(bakedMesh([
    [box(0.16, 0.12, 0.1), cx0 + 0.16, RAIL1_Y - 0.12, DEV_Z + 0.46],
    [box(0.05, 0.09, 0.09), cx0 - 0.3, RAIL1_Y + 0.42, DEV_Z + 0.44],
    [box(0.05, 0.09, 0.09), cx0 + 0.3, RAIL1_Y + 0.42, DEV_Z + 0.44],
    [box(0.06, 0.09, 0.09), cx0 - 0.3, RAIL1_Y - 0.42, DEV_Z + 0.44],
    [box(0.06, 0.09, 0.09), cx0 + 0.3, RAIL1_Y - 0.42, DEV_Z + 0.44],
  ], CM.screw()));
  // RUN / ERR 指示灯（材质动态切换，保持独立 mesh）
  plcRunLamp = mesh(cyl(0.032, 0.032, 0.05, 14), CM.lampOff(), { p: [cx0 - 0.18, RAIL1_Y - 0.1, DEV_Z + 0.48], r: [Math.PI / 2, 0, 0] });
  plcErrLamp = mesh(cyl(0.032, 0.032, 0.05, 14), CM.lampFaultOff(), { p: [cx0 - 0.08, RAIL1_Y - 0.1, DEV_Z + 0.48], r: [Math.PI / 2, 0, 0] });
  cpuG.add(plcRunLamp, plcErrLamp);

  /* —— 扩展 DI / DO 模块（I/O LED 排） —— */
  const mkIo = (key, lx, w, ledMat, tag) => {
    const g2 = partGroup(key);
    g2.add(bakedMesh([
      [box(w, DEV_H, 0.66), lx, RAIL1_Y, DEV_Z + 0.1],
    ], stdMat(0x333b43, 0.45, 0.3)));
    g2.add(bakedMesh([
      [box(w - 0.06, 0.08, 0.04), lx, RAIL1_Y + 0.36, DEV_Z + 0.44],
    ], tag));
    const leds = [];
    for (let i = 0; i < 8; i++) leds.push([box(0.028, 0.05, 0.03), lx - (w - 0.12) / 2 + i * (w - 0.12) / 7, RAIL1_Y + 0.2, DEV_Z + 0.46]);
    ioLedMeshes[key] = bakedMesh(leds, ledMat);
    g2.add(ioLedMeshes[key]);
    g2.add(bakedMesh([
      [box(0.05, 0.09, 0.09), lx - w / 2 + 0.06, RAIL1_Y - 0.42, DEV_Z + 0.42],
      [box(0.05, 0.09, 0.09), lx + w / 2 - 0.06, RAIL1_Y - 0.42, DEV_Z + 0.42],
    ], CM.screw()));
    return g2;
  };
  mkIo('ioDi', LAYOUT.ioDi.x, LAYOUT.ioDi.w, stdMat(0x22331f, 0.4, 0.1), stdMat(0x4a9a56, 0.4, 0.2));
  mkIo('ioDo', LAYOUT.ioDo.x, LAYOUT.ioDo.w, stdMat(0x33331f, 0.4, 0.1), stdMat(0xc9a23a, 0.4, 0.2));

  /* —— 梯形图 LCD 面板（安装板右侧，CanvasTexture 动态绘制） —— */
  const lg2 = partGroup('ladder');
  ladderCanvas = document.createElement('canvas');
  ladderCanvas.width = 256; ladderCanvas.height = 160;
  ladderCtx = ladderCanvas.getContext('2d');
  ladderTex = new THREE.CanvasTexture(ladderCanvas);
  ladderTex.colorSpace = THREE.SRGBColorSpace;
  lg2.add(mesh(box(LAYOUT.ladder.w + 0.1, LAYOUT.ladder.h + 0.1, 0.07), CM.mcbBody(), { p: [LAYOUT.ladder.x, LAYOUT.ladder.y, DEV_Z + 0.06], cast: true }));
  const lcd = mesh(new THREE.PlaneGeometry(LAYOUT.ladder.w, LAYOUT.ladder.h), new THREE.MeshBasicMaterial({ map: ladderTex }), { p: [LAYOUT.ladder.x, LAYOUT.ladder.y, DEV_Z + 0.1] });
  lg2.add(lcd);

  /* —— 导轨2：输出接触器 KM1 + 热继 FR —— */
  const kmG = partGroup('km1');
  const kx = LAYOUT.km1.x, ky2 = 3.65;
  kmG.add(bakedMesh([
    [box(LAYOUT.km1.w, DEV_H, 0.62), kx, ky2, DEV_Z + 0.1],
  ], CM.contactor()));
  kmG.add(bakedMesh([
    [box(LAYOUT.km1.w - 0.08, 0.5, 0.1), kx, ky2 + 0.12, DEV_Z + 0.42],
  ], stdMat(0x23282e, 0.6, 0.2)));
  kmG.add(bakedMesh([
    [box(LAYOUT.km1.w - 0.12, 0.14, 0.03), kx, ky2 - 0.3, DEV_Z + 0.42],
    [box(0.07, 0.1, 0.09), kx - 0.13, ky2 + 0.48, DEV_Z + 0.36],
    [box(0.07, 0.1, 0.09), kx + 0.13, ky2 + 0.48, DEV_Z + 0.36],
    [box(0.06, 0.09, 0.08), kx - 0.16, ky2 - 0.36, DEV_Z + 0.36],
    [box(0.06, 0.09, 0.08), kx + 0.16, ky2 - 0.36, DEV_Z + 0.36],
  ], stdMat(0x2e7d4f, 0.5, 0.1)));

  const thG = partGroup('thermal');
  const tx = LAYOUT.thermal.x, ty2 = 3.65;
  thG.add(bakedMesh([
    [box(LAYOUT.thermal.w, DEV_H * 0.72, 0.5), tx, ty2 - 0.08, DEV_Z + 0.06],
  ], CM.thermal()));
  thG.add(bakedMesh([
    [box(0.12, 0.1, 0.06), tx - 0.09, ty2 + 0.2, DEV_Z + 0.3],
    [box(0.06, 0.09, 0.08), tx - 0.1, ty2 - 0.32, DEV_Z + 0.3],
    [box(0.06, 0.09, 0.08), tx + 0.1, ty2 - 0.32, DEV_Z + 0.3],
  ], CM.seam()));
  thG.add(mesh(cyl(0.075, 0.075, 0.07, 18), CM.thermalKnob(), { p: [tx + 0.08, ty2 + 0.2, DEV_Z + 0.32], r: [Math.PI / 2, 0, 0] }));

  /* —— 墙装按钮盒 SB1 启动（绿）/ SB2 停止（红） —— */
  const sbG = partGroup('sb');
  const sx = LAYOUT.sb.x, sy = LAYOUT.sb.y;
  sbG.add(bakedMesh([
    [box(0.5, 0.72, 0.24), sx, sy, -0.72],
  ], CM.shell()));
  sbG.add(mesh(cyl(0.09, 0.09, 0.1, 18), CM.lampOn(), { p: [sx - 0.12, sy + 0.18, -0.58], r: [Math.PI / 2, 0, 0], cast: true }));
  sbG.add(mesh(cyl(0.09, 0.09, 0.1, 18), CM.lampFaultOn(), { p: [sx + 0.12, sy + 0.18, -0.58], r: [Math.PI / 2, 0, 0], cast: true }));
  sbG.add(bakedMesh([
    [cyl(0.07, 0.07, 0.08, 16), sx - 0.12, sy - 0.18, -0.58, Math.PI / 2, 0, 0],
    [cyl(0.07, 0.07, 0.08, 16), sx + 0.12, sy - 0.18, -0.58, Math.PI / 2, 0, 0],
  ], CM.mcbLeverOff()));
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

/* 三相鼠笼电机（柜外右侧墙装）+ 转向箭头 + 告警闪光灯（输入错误时 ERR 闪） */
let motorFan, motorArrow, scLight;
let plcRunLamp, plcErrLamp;                       // CPU RUN/ERR 灯
let ladderCanvas, ladderCtx, ladderTex;           // 梯形图面板
const ioLedMeshes = {};                           // DI/DO 模块 LED 排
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
  g.add(mesh(box(0.55, 0.4, 0.4), CM.shellDark(), { p: [MX - 0.2, MY + 0.95, 0.3], cast: true }));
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
  motorFan.add(mesh(cyl(0.14, 0.14, 0.18, 16), CM.thermalKnob(), { r: [0, 0, Math.PI / 2] }));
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
  // 进线段：三相 L1/L2/L3 由柜顶进线孔引入总断路器上端子；N 沿左线槽下行到零排
  [['L1', -1.60], ['L2', -1.45], ['L3', -1.30]].forEach(([ph, px]) => {
    groups.in.push(mk(ph, [[-1.45 + (px + 1.45) * 0.6, 7.72, -0.6], [px, 7.5, -0.3], [px, RY + 0.62, Z + 0.42]]));
  });
  groups.in.push(mk('N', [[-1.1, 7.72, -0.6], [-1.75, 7.3, -0.3], [-1.9, 5.6, -0.28], [-1.75, R2 + 0.3, -0.3], [0.05 - 0.28, R2 + 0.25, Z + 0.2], [-0.2, R2 + 0.12, Z + 0.16]]));
  // 总开下端 → 漏保上端（L1→L，N→N 两根跨线）+ L2/L3 封堵预留套管
  groups.mainrcd.push(mk('L1', [[-1.60, RY - 0.5, Z + 0.42], [-1.6, RY - 0.66, Z + 0.3], [-0.905, RY - 0.66, Z + 0.3], [-0.905, RY - 0.5, Z + 0.42]]));
  groups.mainrcd.push(mk('N', [[-1.30, RY - 0.5, Z + 0.42], [-1.3, RY - 0.74, Z + 0.22], [-0.755, RY - 0.74, Z + 0.22], [-0.755, RY - 0.5, Z + 0.42]]));
  // 漏保出线 → PLC CPU 电源端子（L1/N 两根）+ → 控制回路断路器
  groups.dist.push(mk('L1', [[-0.905, RY - 0.5, Z + 0.42], [-0.9, RY - 0.72, Z + 0.24], [-0.44, RY - 0.72, Z + 0.2], [-0.42, RY - 0.46, Z + 0.4]], 0.019));
  groups.dist.push(mk('N', [[-0.755, RY - 0.5, Z + 0.42], [-0.75, RY - 0.82, Z + 0.18], [-0.16, RY - 0.82, Z + 0.16], [-0.14, RY - 0.46, Z + 0.4]], 0.019));
  groups.dist.push(mk('L1', [[-0.905, RY - 0.5, Z + 0.42], [-0.9, RY - 0.92, Z + 0.2], [1.52, RY + 0.5, Z + 0.24], [1.52, RY + 0.5, Z + 0.42]]));
  // DO Q0.0 → KM1 线圈（控制线，细）+ KM1 主触点 → FR → 端子排 → 电机
  groups.load.push(mk('L2', [[0.82, RY - 0.46, Z + 0.4], [0.8, RY - 0.9, Z + 0.16], [-1.28, ROW2_Y - 0.15, Z + 0.18], [-1.28, ROW2_Y - 0.35 + 0.3, Z + 0.32]], 0.016));
  const K1 = ['-1.35', '-1.2', '-1.05'], FRin = ['-0.68', '-0.6', '-0.52'];
  const km1Cols = ['L1', 'L2', 'L3'];
  const KY2 = 3.65;
  K1.forEach((x1, i) => {
    const t = mk(km1Cols[i], [[parseFloat(x1), KY2 - 0.5, Z + 0.36], [parseFloat(x1), KY2 - 0.72, Z + 0.2], [parseFloat(FRin[i]) - 0.02, KY2 + 0.5, Z + 0.24], [parseFloat(FRin[i]), KY2 + 0.32, Z + 0.3]], 0.02);
    t.material.transparent = true;
    groups.load.push(t);
  });
  // FR 下端 → 端子排 → 出柜右墙 → 电机接线盒
  groups.load.push(mk('L2', [[-0.6, KY2 - 0.42, Z + 0.36], [-0.6, KY2 - 0.72, Z + 0.24], [-0.9, R2 + 0.4, Z + 0.2], [-0.95, R2 + 0.14, Z + 0.16]]));
  const motorFeed = [
    mk('L1', [[-0.7, R2 + 0.1, Z + 0.16], [1.6, R2 - 0.4, Z + 0.1], [2.35, 4.85, 0.25], [2.62, 4.85, 0.3]], 0.024),
    mk('L2', [[-0.68, R2 + 0.06, Z + 0.16], [1.65, R2 - 0.52, Z + 0.06], [2.38, 4.78, 0.22], [2.64, 4.82, 0.3]], 0.024),
    mk('L3', [[-0.66, R2 + 0.02, Z + 0.16], [1.7, R2 - 0.64, Z + 0.02], [2.41, 4.71, 0.2], [2.66, 4.79, 0.3]], 0.024),
  ];
  motorFeed.forEach((t) => { t.material.transparent = true; groups.load.push(t); });
  // 信号段：按钮盒 SB1/SB2 → 端子排右端 → DI 模块（控制信号，细线）
  groups.load.push(mk('L1', [[3.0, LAYOUT.sb.y + 0.1, -0.58], [1.9, 4.6, -0.35], [0.35, R2 + 0.34, Z + 0.16], [0.35, R2 + 0.12, Z + 0.14]], 0.013));
  groups.load.push(mk('L2', [[3.12, LAYOUT.sb.y - 0.1, -0.58], [2.0, 4.45, -0.35], [0.5, R2 + 0.3, Z + 0.16], [0.5, R2 + 0.12, Z + 0.14]], 0.013));
  // N：漏保 N 出线 → 零排；PE：地排 → 端子排末节
  groups.npe.push(mk('PE', [[0.8, R2 - 0.58, Z + 0.16], [0.2, R2 - 0.85, Z + 0.24], [-1.5, R2 - 0.6, Z + 0.2], [-1.52, R2 + 0.1, Z + 0.16]]));
  // 同相色线束合并烘焙（draw call 优化：本批新增 CPU/IO 部件后需回收预算）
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
/* 验电笔（挂墙侧钩位；验电作业移到柜体，接触带电体时笔尖氖泡亮起） */
function penBuild() {
  penGroup = new THREE.Group();
  penGroup.position.set(3.0, 5.3, -0.55);
  penGroup.rotation.z = -0.85;
  const body = bakedMesh([
    [cyl(0.05, 0.055, 0.7, 14), 0, 0, 0],
    [new THREE.ConeGeometry(0.02, 0.1, 10), 0, 0.4, 0],
  ], stdMat(0xd7dadb, 0.4, 0.1));
  body.castShadow = true;
  penGroup.add(body);
  penGroup.add(bakedMesh([
    [cyl(0.045, 0.045, 0.08, 12), 0, -0.38, 0],
  ], stdMat(0x2e343a, 0.5, 0.3)));
  penTipMat = new THREE.MeshStandardMaterial({ color: 0x4a2a10, emissive: 0xff8a30, emissiveIntensity: 0, roughness: 0.3 });
  const neon = mesh(new THREE.SphereGeometry(0.035, 12, 10), penTipMat, { p: [0, 0.3, 0] });
  penGroup.add(neon);
  // 挂钩
  const hook = mesh(box(0.05, 0.5, 0.05), CM.seam(), { p: [3.0, 5.85, -0.62] });
  hook.userData.noPick = true;
  hook.castShadow = false;
  scene.add(hook);
  machine.add(penGroup);
}

/* ============================== 仿真引擎 ============================== */

const sim = {
  doorOpen: false, doorAngle: 0, doorTarget: 0, // 角度 0=关
  mainOn: false, rcdOn: false, brOn: [false],
  mainTripped: false, rcdTripped: false, fault: null,
  plcRun: false,               // PLC 模式开关：RUN（扫描程序）/ STOP
  iStart: false,               // I0.1 启动按钮（瞬时输入）
  iStop: false,                // I0.0 停止按钮（常闭按下=断）
  latch: false,                // Q0.0 自锁软元件
  q0: false, q1: false,        // 输出位：Q0.0 主输出 / Q0.1 延时输出
  t37t: 0, t37Done: false,     // T37 计时与到位标志
  c0: 0, q1Prev: false,        // C0 计数值与 Q0.1 上升沿检测
  wireErr: false,              // 输入点接线错误分支（启动按钮错接 I0.3）
  errFlash: 0,                 // 输入无响应告警闪光
  rungE: [false, false, false],// 三个梯级通电状态（面板渲染用）
  iNow: 0,                     // 电机电流读数（A）
  motorDir: 1, motorW: 0,
  thermalTripped: false,
  overloadT: 0,
  wireDemoStep: 0,
  lastAlarm: null,
};

// 电流教学公式：I额定 = P/(√3·U·cosφ·η)；电机功率回路 = Q0.0→KM1→FR→电机
const calcI = () => (P.loadKw * 1000) / (Math.sqrt(3) * U_LL * COS_PHI);
const calcIn = () => BREAKER_RATINGS.find((r) => r.key === P.inKey).amp;
const calcRcdMa = () => RCD_SETTINGS.find((r) => r.key === P.rcdKey).ma;
const livePath = () => sim.mainOn && sim.rcdOn && sim.brOn.some(Boolean);
const motorRunning = () => sim.q0 && livePath() && !sim.thermalTripped;
/* 梯形图每扫描周期求解：三梯级（启保停 / TON 延时 / 计数）——通电状态写 rungE 供面板渲染 */
function scanLadder(dt) {
  if (!sim.plcRun || !livePath()) {
    sim.q0 = sim.q1 = sim.latch = false;
    sim.t37t = 0; sim.t37Done = false;
    sim.rungE = [false, false, false];
    return;
  }
  // 梯级1 启保停：Q0.0 = (I0.1 OR Q0.0自锁) AND I0.0常闭 AND I0.2常闭
  const stopClosed = !sim.iStop;
  const frClosed = !sim.thermalTripped;
  const rung1 = (sim.iStart || sim.latch) && stopClosed && frClosed;
  sim.rungE[0] = rung1;
  sim.q0 = rung1;
  sim.latch = rung1;
  // 梯级2 TON 定时器 T37：IN=Q0.0，计时到 tSet → Q0.1
  if (sim.q0) {
    sim.t37t += dt;
    sim.t37Done = sim.t37t >= P.tSet;
  } else { sim.t37t = 0; sim.t37Done = false; }
  const rung2 = sim.q0 && sim.t37Done;
  sim.rungE[1] = rung2;
  sim.q1 = rung2;
  // 梯级3 计数器 C0：Q0.1 上升沿 +1（累计延时输出动作次数）
  if (sim.q1 && !sim.q1Prev) sim.c0 += 1;
  sim.q1Prev = sim.q1;
  sim.rungE[2] = sim.q0; // 计数梯级随主输出使能显示
}
const plcInput = (key, down) => {
  if (down) {
    if (!sim.plcRun) { setAlarm('PLC 在 STOP 模式——先拨到 RUN，程序才会扫描输入'); return; }
    if (!livePath()) { setAlarm('PLC 未上电：先合总断路器/漏保/控制回路断路器'); return; }
    if (key === 'start') {
      if (sim.wireErr) {
        sim.errFlash = 1.6;
        setAlarm('输入点无响应！启动按钮实际接到了 I0.3——程序读的是 I0.1，梯形图 I0.1 不闭合、输出无动作（查端子排接线）');
        return;
      }
      if (sim.thermalTripped) { setAlarm('I0.2 热继输入已断开（FR 动作）——梯形图常闭触点断，先复位热继'); return; }
      sim.iStart = true;
    } else if (key === 'stop') sim.iStop = true;
  } else {
    if (key === 'start') sim.iStart = false;
    else if (key === 'stop') sim.iStop = false;
  }
};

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
  if (plcRunLamp) plcRunLamp.material = sim.plcRun ? CM.lampOn() : CM.lampOff();
  if (plcErrLamp) plcErrLamp.material = sim.fault || sim.errFlash > 0 ? CM.lampFaultOn() : CM.lampFaultOff();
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
  const msg = ['', '① 进线段：三相 L1/L2/L3 + N 从柜顶引入总断路器上端子',
    '② 主配段：总断路器 → 漏保 → PLC CPU/扩展模块电源端子与控制回路断路器',
    '③ 负载段：DO Q0.0 → 接触器 KM1 线圈（控制）；KM1 主触点 → 热继 FR → 电机绕组',
    '④ 信号段：按钮盒 SB1/SB2 → 端子排 → DI I0.1/I0.0；FR 辅助触点 → I0.2'][step];
  toast(msg, 'ok', 4200);
}

/* PLC 操作流（本变体核心）：按钮瞬时输入 + 循环扫描 + 自锁保持 */
function plcStart() {
  plcInput('start', true);
  if (!sim.wireErr && sim.plcRun && livePath() && !sim.thermalTripped) {
    clearFault();
    toast(`启动按钮 I0.1 闭合 → 梯级1 导通，Q0.0 置位并自锁；T37 开始计时 ${P.tSet.toFixed(1)}s`, 'ok', 3800);
  }
}
function plcStartRelease() { plcInput('start', false); }
function plcStop() {
  plcInput('stop', true);
  const stopped = sim.q0;
  setTimeout(() => plcInput('stop', false), 220);
  if (!sim.plcRun || !livePath()) return;
  if (stopped) toast('停止按钮 I0.0 按下（常闭断开）→ 梯级1 断，Q0.0 复位、自锁解除——电机失电', 'ok', 3600);
  else toast('输出已停止', '', 2200);
}
function plcToggleRun() {
  sim.plcRun = !sim.plcRun;
  toast(sim.plcRun ? 'PLC 拨到 RUN：开始循环扫描梯形图程序' : 'PLC 拨到 STOP：停止扫描，输出全部复位', sim.plcRun ? 'ok' : '');
}
function setWireErr(bad) {
  sim.wireErr = !!bad;
  if (bad) toast('演示模式：启动按钮接线错位（实接 I0.3，程序读 I0.1）', 'warn', 3600);
  else { clearFault(); toast('接线已恢复正确：按钮 → I0.1', 'ok', 2800); }
}

/* ============================== 梯形图面板渲染（CanvasTexture） ============================== */
/* 画布 256×192，三梯级：启保停 / TON 延时 / 计数器。通电通路绿色高亮逐级点亮。 */
function drawLadder() {
  if (!ladderCtx) return;
  const g = ladderCtx;
  const W = 256, H = 160;
  g.fillStyle = '#0b1116';
  g.fillRect(0, 0, W, H);
  const LIVE = '#3fd47f', DEAD = '#4a5866', TXT = '#9fb3c0', HI = '#e8f4ea';
  const LX = 18, RX = W - 30;   // 左右母线 x
  // 母线
  g.strokeStyle = LIVE; g.lineWidth = 2;
  g.beginPath(); g.moveTo(LX, 10); g.lineTo(LX, H - 10); g.stroke();
  g.strokeStyle = DEAD;
  g.beginPath(); g.moveTo(RX, 10); g.lineTo(RX, H - 10); g.stroke();
  g.fillStyle = TXT; g.font = '9px monospace';
  g.fillText('L', LX - 10, 16); g.fillText('N', RX + 4, 16);
  const rowY = [40, 92, 136];
  const energized = sim.rungE;
  // —— 梯级1 启保停：I0.1 常开 ∥ Q0.0自锁 — I0.0 常闭 — I0.2 常闭 — ( Q0.0 ) ——
  const y1 = rowY[0];
  const live1 = energized[0];
  const lineCol1 = live1 ? LIVE : DEAD;
  // 主干：I0.1 触点 → 节点A；Q0.0 自锁支路并联 → I0.0 常闭 → I0.2 常闭 → 线圈
  g.strokeStyle = lineCol1; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(LX, y1); g.lineTo(40, y1); g.stroke();
  drawContact(g, 40, y1, live1 || sim.iStart, false, 'I0.1');
  g.beginPath(); g.moveTo(56, y1); g.lineTo(64, y1); g.stroke();
  // 自锁支路（Q0.0 常开，从节点 A 上方绕回）
  const bY = y1 - 18;
  g.beginPath(); g.moveTo(64, y1); g.lineTo(64, bY); g.lineTo(82, bY); g.stroke();
  drawContact(g, 82, bY, sim.q0, false, 'Q0.0');
  g.beginPath(); g.moveTo(98, bY); g.lineTo(110, bY); g.lineTo(110, y1); g.stroke();
  g.beginPath(); g.moveTo(110, y1); g.lineTo(116, y1); g.stroke();
  drawContact(g, 116, y1, !sim.iStop, true, 'I0.0');
  g.beginPath(); g.moveTo(132, y1); g.lineTo(138, y1); g.stroke();
  drawContact(g, 138, y1, !sim.thermalTripped, true, 'I0.2');
  g.beginPath(); g.moveTo(154, y1); g.lineTo(171, y1); g.stroke();
  drawCoil(g, 180, y1, sim.q0, 'Q0.0');
  g.beginPath(); g.moveTo(189, y1); g.lineTo(RX, y1); g.stroke();
  // —— 梯级2 TON：Q0.0 常开 — [T37 TON tSet] — ( Q0.1 ) ——
  const y2 = rowY[1];
  const live2 = energized[1];
  g.strokeStyle = live2 ? LIVE : DEAD;
  g.beginPath(); g.moveTo(LX, y2); g.lineTo(40, y2); g.stroke();
  drawContact(g, 40, y2, sim.q0, false, 'Q0.0');
  g.beginPath(); g.moveTo(56, y2); g.lineTo(64, y2); g.stroke();
  drawTimer(g, 64, y2, live2, `T37  ${sim.t37t.toFixed(1)}/${P.tSet.toFixed(0)}s`);
  g.beginPath(); g.moveTo(132, y2); g.lineTo(171, y2); g.stroke();
  drawCoil(g, 180, y2, sim.q1, 'Q0.1');
  g.beginPath(); g.moveTo(189, y2); g.lineTo(RX, y2); g.stroke();
  // —— 梯级3 计数：Q0.1 上升沿 — [C0 计数 cSet] ——
  const y3 = rowY[2];
  const live3 = energized[2];
  g.strokeStyle = live3 ? LIVE : DEAD;
  g.beginPath(); g.moveTo(LX, y3); g.lineTo(40, y3); g.stroke();
  drawContact(g, 40, y3, sim.q1, false, 'Q0.1');
  g.beginPath(); g.moveTo(56, y3); g.lineTo(64, y3); g.stroke();
  drawTimer(g, 64, y3, live3, `C0  ${sim.c0}/${P.cSet}`);
  g.beginPath(); g.moveTo(132, y3); g.lineTo(RX, y3); g.stroke();
  g.fillStyle = TXT; g.font = '10px monospace';
  g.fillText('启保停', RX - 44, y1 - 26);
  g.fillText('TON 延时', RX - 50, y2 + 26);
  // 模式条
  g.fillStyle = sim.plcRun ? '#16351f' : '#3a1d1d';
  g.fillRect(0, H - 14, W, 14);
  g.fillStyle = sim.plcRun ? LIVE : '#e07a6a';
  g.font = '10px monospace';
  g.fillText(sim.plcRun ? 'RUN  循环扫描中' : 'STOP  程序停止', 8, H - 4);
  if (sim.wireErr) { g.fillStyle = '#e07a6a'; g.fillText('I0.1 接线错位→I0.3', 120, H - 4); }
  ladderTex.needsUpdate = true;
}
/* 触点符号：常开 ―| |― / 常闭 ―|/|― */
function drawContact(g, x, y, closed, nc, label) {
  const live = closed;
  g.strokeStyle = live ? '#3fd47f' : '#4a5866';
  g.lineWidth = 1.6;
  if (nc) {
    g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x, y + 8); g.stroke();
    g.beginPath(); g.moveTo(x - 8, y - 8); g.lineTo(x + 8, y + 8); g.stroke();
    if (closed) { g.beginPath(); g.moveTo(x - 8, y - 8); g.lineTo(x + 8, y + 8); g.strokeStyle = '#0b1116'; g.lineWidth = 2.4; g.stroke(); }
    g.strokeStyle = live ? '#3fd47f' : '#4a5866'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x + 8, y - 8); g.lineTo(x + 8, y + 8); g.stroke();
  } else {
    g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x, y + 8); g.stroke();
    g.beginPath(); g.moveTo(x + 8, y - 8); g.lineTo(x + 8, y + 8); g.stroke();
    if (closed) { g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 8, y + 8); g.stroke(); }
  }
  g.fillStyle = live ? '#bfe8cd' : '#9fb3c0';
  g.font = '9px monospace';
  g.fillText(label, x - 6, y + 20);
}
/* 定时器/计数器功能框 */
function drawTimer(g, x, y, live, text) {
  g.strokeStyle = live ? '#3fd47f' : '#4a5866';
  g.lineWidth = 1.4;
  g.strokeRect(x, y - 14, 68, 28);
  g.fillStyle = live ? '#bfe8cd' : '#9fb3c0';
  g.font = '9px monospace';
  g.fillText(text, x + 5, y + 3);
}
/* 线圈符号 ―( )― */
function drawCoil(g, x, y, on, label) {
  g.strokeStyle = on ? '#3fd47f' : '#4a5866';
  g.lineWidth = 1.6;
  g.beginPath(); g.arc(x, y, 9, -Math.PI / 2, Math.PI / 2); g.stroke();
  g.beginPath(); g.arc(x, y, 9, Math.PI / 2, Math.PI * 1.5); g.stroke();
  if (on) { g.fillStyle = '#3fd47f'; g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = on ? '#bfe8cd' : '#9fb3c0';
  g.font = '9px monospace';
  g.fillText(label, x - 10, y - 14);
}
function thermalReset() {
  if (!sim.thermalTripped) { toast('热继电器未动作'); return; }
  sim.thermalTripped = false;
  sim.overloadT = 0;
  clearFault();
  toast('热继电器已复位：可重新启动电机', 'ok');
}

/* 每帧物理：梯形图扫描 / 热继过载累积 / 漏电瞬时跳闸 / 告警闪光衰减 / 电机转向 */
const THERMAL_SET = 34; // 热继整定电流 A（15kW 电机额定 29A 的 1.15 倍左右教学值）
function stepSim(dt) {
  scanLadder(dt);
  // 输出动作 toast（定时器到位一次性提示）
  if (sim.q1 && !sim.q1Prev && !sim._q1ToastDone) {
    toast(`T37 计时到（${P.tSet.toFixed(1)}s）→ Q0.1 置位；C0 计数 ${sim.c0}/${P.cSet}`, 'ok', 3200);
    sim._q1ToastDone = true;
    setTimeout(() => { sim._q1ToastDone = false; }, 1500);
  }
  // 电机电流：Q0.0 吸合 KM1 → 稳态额定（软启动冲击从简）
  if (motorRunning()) {
    sim.iNow += (calcI() - sim.iNow) * Math.min(1, dt * 2.0);
    const I = Math.max(sim.iNow, calcI());
    if (I > THERMAL_SET) {
      sim.overloadT += dt;
      if (sim.overloadT > 3.0) {
        sim.thermalTripped = true;
        sim.latch = false; sim.q0 = sim.q1 = false;
        setAlarm(`热继电器动作：电机电流 ${I.toFixed(1)} A 超过整定值 ${THERMAL_SET} A——FR 辅助触点断开，I0.2=0，梯形图常闭断→Q0.0 复位`);
        sim.overloadT = 0;
      }
    } else sim.overloadT = Math.max(0, sim.overloadT - dt * 1.5);
    if (P.leakMa > calcRcdMa() && !sim.rcdTripped) {
      sim.rcdTripped = true;
      sim.latch = false; sim.q0 = sim.q1 = false;
      setAlarm(`漏电动作：漏电电流 ${P.leakMa} mA 超过额定动作电流 ${calcRcdMa()} mA，漏电保护器瞬间跳闸`);
    }
  } else { sim.iNow = 0; sim.overloadT = 0; }
  // 输入无响应告警闪光（ERR 灯区点光闪两下衰减）
  if (sim.errFlash > 0) {
    sim.errFlash -= dt;
    scLight.intensity = Math.max(0, Math.sin(sim.errFlash * 40) * 80 * sim.errFlash);
  } else scLight.intensity = 0;
  // 电机转速视觉
  const wTarget = motorRunning() ? sim.motorDir * 9 : 0;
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
  'cpu-near': { pos: [0.2, 7.3, 2.4], tgt: [-0.15, 6.55, 0] },
  'terminal-near': { pos: [-0.3, 5.3, 2.3], tgt: [-1.2, 4.6, 0] },
  'ladder-near': { pos: [1.6, 7.8, 3.8], tgt: [1.5, 7.32, 0] },
  'door-open': { pos: [3.6, 5.2, 6.2], tgt: [0.4, 5.2, 0.2] },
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
  { q: 'PLC 运行用户程序的基本方式是？', opts: ['循环扫描：读输入→解逻辑→写输出周而复始', '只在上电时执行一次', '按钮按下才执行对应一行', '人工点运行键逐条执行'], correct: 0, why: 'PLC 采用循环扫描工作方式：每个扫描周期读一遍全部输入、解一遍全部梯级、写一遍全部输出——本页第 4 章面板能看到通电状态随扫描实时更新。' },
  { q: '启保停回路里实现「自锁」靠的是？', opts: ['输出线圈的常开触点并联在启动按钮触点两端', '停止按钮改成常开', '定时器延时闭合', '接触器辅助触点串入输出回路'], correct: 0, why: 'Q0.0 线圈 own 常开触点与 I0.1 并联：按钮松开 I0.1 断开，但 Q0.1=1 使并联支路仍通——「启动」记忆住（本页梯级1 左侧并联支路）。' },
  { q: 'TON 定时器 T37（IN=Q0.0，设定 5s）的行为是？', opts: ['IN 通电期间计时，到 5s 其定时触点闭合驱动 Q0.1；IN 断开即复位', '上电就计时', '计满后即使 IN 断开也保持', 'IN 断开后计时值保留'], correct: 0, why: 'TON（通电延时）IN 有效才开始计时，到设定值输出触点动作；IN 一断开计时值与输出立即复位——本页梯级2 拉滑块可看到计时值与 Q0.1 联动。' },
  { q: 'PLC 输出点 Q0.0 不直接接电机，而是先驱动接触器 KM1 线圈，原因是？', opts: ['用小电流控制大电流，实现强弱电隔离与扩大容量', 'PLC 输出电压太低带不动电机', '接触器能代替熔断器', '为了让电机反转'], correct: 0, why: 'PLC 输出点容量只有 2A 级，且是控制电平；接触器线圈仅百毫安级，主触点却可带几十安功率回路——强弱电隔离、小控大，是 PLC 控制的标准接法。' },
  { q: '启动按钮误接到 I0.3（程序读 I0.1），按按钮时最直接的现象是？', opts: ['程序里 I0.1 始终为 0，梯形图不导通、输出无任何动作', 'PLC 报硬件故障停机', '输出 Q0.0 直接置 1', '电机反转'], correct: 0, why: 'PLC 只认程序里写的地址：I0.3 有信号不影响 I0.1 的状态——梯级1 的 I0.1 触点不闭合、自锁建立不起来，输出无响应（本页第 6 章分支演示）。' },
  { q: '停止按钮为什么惯例用常闭触点接入输入点？', opts: ['断线时等效于按下停止——故障导向安全', '常闭按钮便宜', 'PLC 只能读常闭', '为了省一个输入点'], correct: 0, why: '常闭接法下线路断线或按钮接触不良时 I0.0 变 0，梯形图里常闭断开、输出立即停止——「无信号即停机」符合故障安全原则；若用常闭接常开语义，断线反而启动不了也停不了机。' },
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
  title: 'PLC 控制系统认知',
  cam: { pos: [1.6, 6.4, 9.6], tgt: [0.4, 5.6, 0] },
  lesson: `<p>传统继电器柜的「逻辑」藏在触点连线里，改逻辑要重新接线；<b>PLC 把逻辑变成程序</b>——改控制流程只改梯形图，不动硬件。<b>CPU 循环扫描</b>：读输入 → 解梯形图 → 写输出，周而复始（毫秒级一轮）。</p>
<ul><li><b>CPU 模块</b>：RUN/ERR 双灯 + RUN/STOP 模式开关——STOP 时不扫描程序，输出全复位</li>
<li><b>扩展 DI 模块</b>（I0.0~I0.7）：按钮/热继等现场信号进来；<b>扩展 DO 模块</b>（Q0.0~Q0.7）：运算结果出去驱动接触器/灯</li>
<li><b>梯形图面板</b>：本柜程序三梯级——启保停 / TON 延时 / 计数器，通电路径实时高亮</li></ul>
<p class="hl">PLC 输出不直接带电机：Q0.0 → 接触器 KM1 线圈 → 主触点 → 热继 FR → 电机——小电流控大电流。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认 PLC 柜四大件：CPU / 扩展 IO / 梯形图面板 / 输出接触器，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['PLC 模式', 'md', sim.plcRun ? 'RUN' : 'STOP'],
      ['输出 Q0.0', 'q0', sim.q0 ? '1（吸合）' : '0'],
      ['电机功率', 'pw', `${P.loadKw.toFixed(1)} kW`],
      ['额定电流 I', 'ii', `${calcI().toFixed(1)} A`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.md.innerHTML = sim.plcRun ? '<span class="ev-good">RUN</span>' : '<span class="ev-bad">STOP</span>';
    c.q0.innerHTML = sim.q0 ? '<span class="ev-good">1（KM1 吸合）</span>' : '0';
  },
});

CHAPTERS.push({
  title: '送电操作与 PLC 电源',
  cam: { pos: [-0.4, 6.6, 4.4], tgt: [-0.4, 6.3, 0] },
  lesson: `<p>送电顺序：<b>关柜门 → 合总断路器 → 合漏电保护器 → 合控制回路断路器</b>（顺序错会被拒）。</p>
<p>PLC 与传统柜共用一套供电链路：<b>总断路器 → 漏保 → CPU/扩展模块电源端子</b>；控制回路断路器专给 DO 输出回路与接触器线圈供电——<b>PLC 上电 ≠ 程序在跑</b>，还要把模式开关拨到 RUN。</p>
<p class="hl">输入侧（按钮/热继触点）不经开关直接进 DI 模块——上电即采集。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', 'PLC 控制柜 READY\n总闸:分  漏保:分  控制回路:分  PLC:STOP');
    lcd.id = 'gjLcd';
    const row = el('div', 'pn-row');
    const mkP = (label, fn) => {
      const b = el('button', 'gj-pbtn', label);
      b.type = 'button';
      b.addEventListener('click', () => { fn(); });
      return b;
    };
    row.append(mkP('合/分 总断路器', () => toggleMain()), mkP('合/分 漏保', () => toggleRcd()), mkP('合/分 控制回路', () => toggleBranch(0)), mkP('PLC RUN/STOP', () => plcToggleRun()));
    wrap.append(lcd, row);
    c.appendChild(wrap);
    c.appendChild(mkHint('柜门开着合总闸会被拒——先「关柜门」再送电；送电后记得拨 RUN'));
    c.appendChild(mkBtn('开/关 柜门', () => toggleDoor()));
  },
  hud(box) {
    const c = hudCard([
      ['总闸', 'mn', sim.mainOn ? '合' : '分'],
      ['漏保', 'rc', sim.rcdOn ? '合' : '分'],
      ['控制回路', 'br', sim.brOn[0] ? '合' : '分'],
      ['PLC', 'md', sim.plcRun ? 'RUN' : 'STOP'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mn.innerHTML = sim.mainOn ? '<span class="ev-good">合</span>' : '分';
    c.rc.innerHTML = sim.rcdOn ? '<span class="ev-good">合</span>' : '分';
    c.br.innerHTML = sim.brOn[0] ? '<span class="ev-good">合</span>' : '分';
    c.md.innerHTML = sim.plcRun ? '<span class="ev-good">RUN</span>' : '<span class="ev-bad">STOP</span>';
  },
});

CHAPTERS.push({
  title: '梯形图基础与 I/O 分配',
  cam: { pos: [2.0, 8.0, 2.8], tgt: [1.5, 7.32, 0] },
  lesson: `<p><b>梯形图</b>沿继电器电路图演化而来：左右两条<b>母线</b>（L/N）之间若干<b>梯级</b>，每级从左母线出发经触点串并联到右母线（线圈）。</p>
<p>本柜 I/O 分配（点击梯形图面板看符号）：</p>
<ul><li><b>I0.0 停止按钮 SB2</b>（常闭接入）· <b>I0.1 启动按钮 SB1</b>（常开）· <b>I0.2 热继 FR</b>（常闭）</li>
<li><b>Q0.0</b> → KM1 线圈（主输出，带自锁）· <b>Q0.1</b> → T37 延时输出</li>
<li><b>T37</b>：TON 通电延时 · <b>C0</b>：计数器（Q0.1 上升沿 +1）</li></ul>
<p class="hl">符号约定：—| |—常开触点、—|/|—常闭触点、—( )—线圈、功能框是定时器/计数器。</p>`,
  mount(c) {
    c.appendChild(mkHint('对照面板读三梯级符号；绿色=该通路当前导通'));
    c.appendChild(mkBtn('看梯形图面板特写', () => { flyTo([2.0, 8.0, 2.8], [1.5, 7.32, 0]); setPicked('ladder'); }));
    c.appendChild(mkBtn('看 DI/DO 模块', () => { flyTo([1.2, 7.3, 2.6], [0.62, 6.55, 0]); setPicked('ioDi'); }));
  },
  hud(box) {
    const c = hudCard([
      ['梯级1', 'r1', energizedTxt(0)],
      ['梯级2', 'r2', energizedTxt(1)],
      ['梯级3', 'r3', energizedTxt(2)],
      ['I/O', 'io', '3 入 / 2 出'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.r1.innerHTML = energizedTxt(0);
    c.r2.innerHTML = energizedTxt(1);
    c.r3.innerHTML = energizedTxt(2);
  },
});

CHAPTERS.push({
  title: '启保停回路通电视化（核心）',
  cam: { pos: [1.2, 7.3, 4.4], tgt: [0.6, 6.7, 0] },
  lesson: `<p><b>启保停</b>是 PLC 控制的第一课：<b>启</b>（I0.1 按下）—<b>保</b>（Q0.0 own 常开触点并联自锁）—<b>停</b>（I0.0 常闭串入）。</p>
<p>按住 SB1：<span class="hl">I0.1 闭合 → 梯级1 通路点亮（绿色逐级传导）→ Q0.0 线圈得电 → KM1 吸合 → 电机转</span>；松开按钮 I0.1 断开，但自锁支路维持通路——这就是「保」。</p>
<p>按 SB2：I0.0 常闭断开 → 整条梯级断 → Q0.0 复位、自锁解除、电机停。</p>
<p class="hl">模式开关必须在 RUN——STOP 时程序不扫描，按钮按了也白按。</p>`,
  mount(c) {
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电 + RUN', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) { sim.mainTripped = false; toggleMain(); } if (!sim.rcdOn) toggleRcd(); if (!sim.brOn[0]) toggleBranch(0); if (!sim.plcRun) plcToggleRun(); }, true),
      mkBtn('SB1 启动（按住）', () => plcStart()),
      mkBtn('SB1 松开', () => plcStartRelease()),
      mkBtn('SB2 停止', () => plcStop()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('流程：送电+RUN → SB1 按住看梯级1 点亮 → 松开看自锁保持 → SB2 停止看通路熄灭'));
  },
  hud(box) {
    const c = hudCard([
      ['I0.1 启动', 'is', sim.iStart ? '按下' : '松开'],
      ['梯级1 通路', 'r1', energizedTxt(0)],
      ['Q0.0 / 自锁', 'q0', `${sim.q0 ? 1 : 0} / ${sim.latch ? '已建立' : '未'}`],
      ['电机', 'mo', motorRunning() ? '运转' : '停'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.is.innerHTML = sim.iStart ? '<span class="ev-good">按下</span>' : '松开';
    c.r1.innerHTML = energizedTxt(0);
    c.q0.textContent = `${sim.q0 ? 1 : 0} / ${sim.latch ? '已建立' : '未'}`;
    c.mo.innerHTML = motorRunning() ? '<span class="ev-good">运转</span>' : '停';
  },
});

CHAPTERS.push({
  title: '定时器与计数器时序',
  cam: { pos: [2.4, 7.0, 4.6], tgt: [1.2, 6.3, 0] },
  lesson: `<p><b>TON 定时器 T37</b>（梯级2）：IN=Q0.0 通电期间计时，到设定值触点闭合 → <b>Q0.1</b> 输出；IN 断开立即复位（计时值清零）。<b>计数器 C0</b>（梯级3）：Q0.1 每次上升沿 +1，累计延时输出动作次数。</p>
<p>拉右侧滑块改 <b>T37 设定值</b>与 <b>C0 设定值</b>，看输出时序联动：T37 设定越小 Q0.1 越早动作。</p>
<p class="hl">生产应用：T37 做风机延时启动（主电机先转、延时后辅助设备投入）；C0 统计动作次数做维护计数。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: 'T37 定时设定', min: 1, max: 10, step: 0.5, value: P.tSet, unit: ' s', fmt: (v) => v.toFixed(1), onInput: (v) => { P.tSet = v; } }));
    c.appendChild(mkSlider({ label: 'C0 计数设定', min: 1, max: 9, step: 1, value: P.cSet, unit: ' 次', onInput: (v) => { P.cSet = Math.round(v); } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电 + RUN', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) { sim.mainTripped = false; toggleMain(); } if (!sim.rcdOn) toggleRcd(); if (!sim.brOn[0]) toggleBranch(0); if (!sim.plcRun) plcToggleRun(); }),
      mkBtn('SB1 启动', () => plcStart(), true),
      mkBtn('SB2 停止', () => plcStop()),
      mkBtn('C0 清零', () => { sim.c0 = 0; toast('计数器 C0 已清零', 'ok'); }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('启动后看 T37 计时爬升 → Q0.1 置位 → C0 +1；再停止/启动一轮看 C0 累计'));
  },
  hud(box) {
    const c = hudCard([
      ['T37 计时', 't3', sim.q0 ? `${sim.t37t.toFixed(1)} / ${P.tSet.toFixed(1)}s` : '—'],
      ['Q0.1', 'q1', sim.q1 ? '1（延时到）' : '0'],
      ['C0 计数', 'c0', `${sim.c0} / ${P.cSet}`],
      ['梯级2', 'r2', energizedTxt(1)],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.t3.textContent = sim.q0 ? `${sim.t37t.toFixed(1)} / ${P.tSet.toFixed(1)}s` : '—';
    c.q1.innerHTML = sim.q1 ? '<span class="ev-good">1（Q0.1 得电）</span>' : '0';
    c.c0.textContent = `${sim.c0} / ${P.cSet}`;
    c.r2.innerHTML = energizedTxt(1);
  },
});

CHAPTERS.push({
  title: '输入点接线错误分支',
  cam: { pos: [1.2, 7.0, 4.2], tgt: [0.4, 6.3, 0] },
  lesson: `<p><b>PLC 只认程序里写的地址</b>：梯形图读 I0.1，按钮却错接到 I0.3——按按钮时 I0.1 始终为 0，<span class="hl">梯级1 不导通、输出无任何动作</span>，PLC 也不报错（对程序而言 I0.1 就是没信号）。</p>
<p>排查口诀：<b>一查 LED</b>（按按钮时 DI 模块对应输入点 LED 亮不亮）→ <b>二对线号</b>（端子排 I0.1 与图纸）→ <b>三量通断</b>。接线正确后无需改程序。</p>
<p class="hl">分支练习：切「接线错误」按 SB1——看输入无响应告警；切回「接线正确」恢复正常启动。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '接线正确：SB1 → I0.1 → 梯级1 导通——输出正常。');
    cap.id = 'gjWireCap';
    const chips = mkChips([['ok', '接线正确（规范）'], ['bad', '接线错误（错接 I0.3）']], 'ok', (k) => {
      setWireErr(k === 'bad');
      const cap2 = $('gjWireCap');
      if (cap2) cap2.innerHTML = k === 'ok'
        ? '接线正确：SB1 → I0.1 → 梯级1 导通——输出正常。'
        : '<b style="color:#c94b62">接线错误：按钮实接 I0.3，程序读 I0.1——按 SB1 输出无响应！</b>';
    });
    chips.id = 'gjWireChips';
    c.append(cap, chips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电 + RUN', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) { sim.mainTripped = false; toggleMain(); } if (!sim.rcdOn) toggleRcd(); if (!sim.brOn[0]) toggleBranch(0); if (!sim.plcRun) plcToggleRun(); }),
      mkBtn('SB1 启动', () => plcStart()),
      mkBtn('SB2 停止', () => plcStop()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('错误模式按 SB1 触发「输入点无响应」告警（ERR 灯闪）；切回正确模式重新启动验证'));
  },
  hud(box) {
    const c = hudCard([
      ['接线', 'we', sim.wireErr ? '错误（I0.3）' : '正确（I0.1）'],
      ['I0.1 状态', 'i1', sim.wireErr ? '恒 0' : (sim.iStart ? '1' : '0')],
      ['梯级1', 'r1', energizedTxt(0)],
      ['故障', 'ft', sim.fault ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.we.innerHTML = sim.wireErr ? '<span class="ev-bad">错误（I0.3）</span>' : '<span class="ev-good">正确（I0.1）</span>';
    c.i1.textContent = sim.wireErr ? '恒 0' : (sim.iStart ? '1' : '0');
    c.r1.innerHTML = energizedTxt(0);
    c.ft.innerHTML = sim.fault ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2.6, 7.6, 12], tgt: [0.6, 5.4, 0] },
  lesson: `<p>PLC 控制柜安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>柜门开着<b>禁止合闸</b>送电</div>
<div>程序调试<b>先 STOP 再改线</b>，带电禁止插拔模块</div>
<div>停止按钮<b>必须常闭接入</b>——故障导向安全</div>
<div>输入点接线<b>对线号核对</b>，先点动后联动</div>
<div>热继动作后<b>先查过载原因</b>再复位</div>
<div>DO 输出<b>禁止短路</b>，感性负载并联吸收回路</div>
<div>电机接线盒<b>相序核对</b>，PE 可靠连接</div>
<div>首启必须<b>试转确认转向</b>（风机反转打风）</div>
<div>程序修改<b>先备份</b>、改后仿真验证再下装</div>
<div>异常声响/焦味<b>立即急停</b>报告</div>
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

/* 梯级通电状态文案 */
function energizedTxt(i) {
  return sim.rungE[i] ? '<span class="ev-good">导通</span>' : '断开';
}

function resetAll() {
  sim.mainOn = false; sim.rcdOn = false; sim.brOn = [true];
  sim.mainTripped = false; sim.rcdTripped = false;
  sim.plcRun = false;
  sim.iStart = false; sim.iStop = false;
  sim.latch = false; sim.q0 = false; sim.q1 = false;
  sim.t37t = 0; sim.t37Done = false;
  sim.c0 = 0; sim.q1Prev = false;
  sim.wireErr = false; sim.errFlash = 0;
  sim.rungE = [false, false, false];
  sim.iNow = 0;
  sim.motorW = 0;
  sim.thermalTripped = false;
  sim.overloadT = 0;
  sim.doorOpen = false; sim.doorTarget = 0;
  sim.wireDemoStep = 0;
  clearFault();
  Object.assign(P, { loadKw: 15, inKey: 'C40', rcdKey: '30', leakMa: 0, tSet: T37_DEFAULT, cSet: C0_DEFAULT });
  setWireBundle(4);
  if (penGroup) { penGroup.position.set(3.0, 5.3, -0.55); penGlow = false; }
  closeQuiz();
  const bx = $('gjEval');
  if (bx) bx.remove();
  toast('已重置：控制柜断电、PLC 转 STOP、输出复位、参数复位', 'ok');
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
    const key = 'edulab-gjplc-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'breaker-near', 'cpu-near', 'terminal-near', 'ladder-near', 'door-open'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  // 本变体教学对象在柜内：still 一律开门（含 door-open 视角原生开门）
  sim.doorOpen = true; sim.doorTarget = -1.9; sim.doorAngle = -1.9;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { // 梯形图/启保停/时序/接线/安全章：送电+RUN 预置
      sim.mainOn = true; sim.rcdOn = true; sim.brOn = [true]; sim.plcRun = true;
    }
    if (i === 2) { /* 梯形图基础：默认态（梯级全断），面板符号清晰 */ }
    if (i === 3) { // 启保停章：自锁建立运行态（梯级1 通电定格）
      sim.latch = true; sim.q0 = true; sim.rungE[0] = true; sim.iNow = 29;
    }
    if (i === 4) { // 定时器章：T37 计时到 Q0.1 置位（梯级1/2 通电）
      sim.latch = true; sim.q0 = true; sim.rungE[0] = true;
      sim.t37t = P.tSet; sim.t37Done = true; sim.q1 = true; sim.rungE[1] = true;
      sim.c0 = 1; sim.iNow = 29;
    }
    if (i === 5) { // 接线错误章：错接态+无响应告警定格
      sim.wireErr = true; sim.errFlash = 0.8;
      setAlarm('输入点无响应！启动按钮实际接到了 I0.3——程序读的是 I0.1，梯形图 I0.1 不闭合、输出无动作（查端子排接线）');
    }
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
  drawLadder();
  updateLamps();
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
  }
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); drawLadder(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjPlcControl = {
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
  plcStart, plcStartRelease, plcStop, plcToggleRun, thermalReset,
  setWireErr,
  setTimer: (t) => { P.tSet = t; },
  setCounter: (c) => { P.cSet = Math.round(c); },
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
      visibleWires: wireGroups.filter((g) => g.meshes[0].visible).length,
      quizBest: quiz.best,
      plcRun: sim.plcRun, iStart: sim.iStart, latch: sim.latch,
      q0: sim.q0, q1: sim.q1, t37t: +sim.t37t.toFixed(1), tSet: P.tSet,
      c0: sim.c0, cSet: P.cSet, wireErr: sim.wireErr, thermalTripped: sim.thermalTripped,
      rungE: [...sim.rungE],
      iNow: +sim.iNow.toFixed(0), iRated: +calcI().toFixed(1),
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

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
  bindParts(machine);
  scene.add(machine);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjPlcControl.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-motor-reversing] boot failed:', err);
}
