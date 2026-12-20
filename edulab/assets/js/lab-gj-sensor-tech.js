/* EduLab · 工匠学院 lab-gj-sensor-tech.js — 传感器与检测技术三维互动实训（电工电子方向）
   由低压配电箱实训复制改编（GJ-05 批）。
   本批改编点：传感器实训台（电感式接近开关/光电开关/温度传感器/压力传感器四类阵列） /
   被测物滑轨移动 → 各传感器按原理触发响应对比（触发 LED 对比显示） /
   检测距离/灵敏度滑块 → 触发阈值联动 /
   选型错误分支（温度通道误装电感式 → 热靶靠近无响应告警）。
   培训依据：《电工国家职业技能标准》（2018 年版）职业编码 6-31-01-03（人社部颁布）。
     页面只标标准名称与培训编码作依据，不落具体条目号；术语（接近开关/光电对射/检测距离/灵敏度/
     开关量/模拟量/选型）与职业通用教材一致。
   教学核心：四通道触发对比（电感式认金属/光电认遮挡/温度认热靶/压力认按压），
     滑轨被测物扫描演示，选型匹配原则。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 教学基准：单相 220V 负载回路，模数宽度 18mm
const U_PH = 220;               // 相电压 V
const COS_PHI = 0.9;            // 功率因数（教学取值）
const MODULE_W = 0.18;          // 一个模数宽度（场景单位，1u=100mm）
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
const P = { senseDist: 0.7, photoGain: 1.0, rcdKey: '30', leakMa: 0 };

// 器件在导轨上的安装位（场景单位；y 为行高，x 为中心）
const RAIL1_Y = 6.55;           // 上排导轨（器件行）
const ROW2_Y = 4.6;             // 下排导轨（端子排/零排）
const DEV_Z = -0.35;            // 器件安装面 z（安装板 -0.68）
const DEV_H = 0.85;             // 模数器件高度 85mm

const LAYOUT = {
  main:    { x: -1.45, w: 0.54 },   // 总断路器（3 模数，实训台供电）
  rcd:     { x: -0.83, w: 0.54 },   // 漏电保护器
  sensors: [
    { key: 'ind',   x: -1.05, w: 0.44, label: '电感式接近开关' },
    { key: 'photo', x: -0.45, w: 0.44, label: '光电开关（对射）' },
    { key: 'temp',  x: 0.15,  w: 0.44, label: '温度传感器' },
    { key: 'press', x: 0.75,  w: 0.44, label: '压力传感器' },
  ],                                    // 四类传感器模块阵列（上排导轨）
  terminal: { x: -1.2, w: 1.3 },    // 接线端子排
  nBar:    { x: 0.05, w: 0.9 },     // 零排
  peBar:   { x: 1.15, w: 0.9 },     // 地排
  railX0: -1.7, railX1: 1.7, railY: 4.15, railZ: 0.95,  // 被测物滑轨（传感器正下方外伸）
  sliderX: -1.4,                       // 被测物初始位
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 传感器实训台。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  { key: 'cabinet', name: '传感器实训台台体', anchor: [1.9, 3.4, 0.5], desc: '实训台台体：安装传感器阵列与滑轨；台体应可靠接地（PE 连接），供电回路门盖完整方可送电。' },
  { key: 'door', name: '台门（带观察窗）', anchor: [0.5, 7.3, 1.1], desc: '台门开启状态禁止合闸送电；观察窗可在不开门时巡视传感器触发 LED 与滑块位置。' },
  { key: 'main', name: '总断路器（3P）', anchor: [-1.45, 7.3, 0.5], desc: '实训台供电总开关，过载/短路时自动跳闸；合闸前必须关好台门。' },
  { key: 'rcd', name: '漏电保护器', anchor: [-0.83, 7.3, 0.5], desc: '检测漏电电流，超过额定动作电流（如 30mA）迅速动作切断电源；每月按试验按钮试跳一次。' },
  { key: 'ind', name: '电感式接近开关', anchor: [-1.05, 7.25, 0.5], desc: '利用涡流原理检测金属：振荡电路在金属接近时衰减→触发信号输出。只认金属，对塑料/温度无响应——检测距离几毫米级。' },
  { key: 'photo', name: '光电开关（对射式）', anchor: [-0.45, 7.25, 0.5], desc: '发射端与接收端对射：光束被不透光物体遮挡即触发。与材质颜色无关，只认遮挡——对射距离内有效。' },
  { key: 'temp', name: '温度传感器', anchor: [0.15, 7.25, 0.5], desc: '热电阻/热电偶原理：感知温度变化输出模拟量。只认温度不认金属——热靶靠近读数上升，冷靶无变化。' },
  { key: 'press', name: '压力传感器', anchor: [0.75, 7.25, 0.5], desc: '压阻/应变原理：感受压力输出信号，需机械按压动作——靠近或遮挡都不触发。' },
  { key: 'slider', name: '被测物滑块（滑轨）', anchor: [-1.4, 4.15, 0.5], desc: '金属滑块沿滑轨移动：扫过各传感器检测区对比触发响应；可加热（热靶）/按压（压力检测）。' },
  { key: 'terminal', name: '接线端子排', anchor: [-1.2, 5.15, 0.5], desc: '传感器信号线全部经端子排过渡；屏蔽线屏蔽层单端接地，防干扰。' },
  { key: 'nBar', name: '零排（N 排）', anchor: [0.05, 4.95, 0.5], desc: '中性线汇流排，淡蓝色标识；工作零线不得与保护线混接。' },
  { key: 'peBar', name: '地排（PE 排）', anchor: [1.15, 4.25, 0.5], desc: '保护接地汇流排，黄绿双色标识；台体、屏蔽层均可靠接 PE。' },
  { key: 'duct', name: '线槽', anchor: [-1.78, 5.5, 0.5], desc: '信号线在台内敷设的通道；信号线与动力线分槽，出线口平滑不伤屏蔽层。' },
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
let sliderMesh, sliderBodyMat;              // 被测物滑块
const sensorLeds = {};                       // 四通道触发 LED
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

  /* —— 四类传感器模块阵列（同色分组烘焙回收 draw call） —— */
  const tagMats = { ind: stdMat(0x3a6fa8, 0.4, 0.2), photo: stdMat(0xc0503c, 0.4, 0.2), temp: stdMat(0xd08a2e, 0.4, 0.2), press: stdMat(0x4a9a56, 0.4, 0.2) };
  for (const sp of LAYOUT.sensors) {
    const sg = partGroup(sp.key);
    const sx = sp.x;
    // 模块本体（深灰）+ 标签条（各通道色）+ 安装螺丝（银）——三组烘焙
    sg.add(bakedMesh([[box(sp.w, DEV_H, 0.6), sx, RAIL1_Y, DEV_Z + 0.1]], stdMat(0x333b43, 0.45, 0.3)));
    sg.add(bakedMesh([[box(sp.w - 0.06, 0.12, 0.04), sx, RAIL1_Y + 0.34, DEV_Z + 0.42]], tagMats[sp.key]));
    sg.add(bakedMesh([
      [box(0.05, 0.09, 0.09), sx - sp.w / 2 + 0.06, RAIL1_Y - 0.4, DEV_Z + 0.42],
      [box(0.05, 0.09, 0.09), sx + sp.w / 2 - 0.06, RAIL1_Y - 0.4, DEV_Z + 0.42],
    ], CM.screw()));
    // 感应面（各原理特征形）+ 触发 LED（动态材质，独立 mesh）
    if (sp.key === 'ind') {
      sg.add(bakedMesh([
        [cyl(0.11, 0.11, 0.24, 18), sx, RAIL1_Y - 0.6, DEV_Z + 0.2],
      ], stdMat(0x4a7fb8, 0.35, 0.4)));
    } else if (sp.key === 'photo') {
      sg.add(bakedMesh([
        [box(0.1, 0.18, 0.08), sx - 0.1, RAIL1_Y - 0.62, DEV_Z + 0.2],
        [box(0.1, 0.18, 0.08), sx + 0.1, RAIL1_Y - 0.62, DEV_Z + 0.2],
      ], stdMat(0x6a2a24, 0.4, 0.2)));
    } else if (sp.key === 'temp') {
      sg.add(bakedMesh([
        [cyl(0.05, 0.05, 0.3, 12), sx, RAIL1_Y - 0.66, DEV_Z + 0.2],
      ], stdMat(0xb56a1e, 0.45, 0.3)));
    } else {
      sg.add(bakedMesh([
        [cyl(0.14, 0.14, 0.08, 20), sx, RAIL1_Y - 0.62, DEV_Z + 0.2],
      ], stdMat(0x3a8a46, 0.4, 0.3)));
    }
    sensorLeds[sp.key] = mesh(box(0.09, 0.05, 0.04), CM.lampOff(), { p: [sx, RAIL1_Y + 0.18, DEV_Z + 0.46] });
    sg.add(sensorLeds[sp.key]);
  }

  /* —— 被测物滑轨 + 金属滑块（台面前方） —— */
  const rg = new THREE.Group();
  const RX0 = LAYOUT.railX0, RX1 = LAYOUT.railX1, RY = LAYOUT.railY, RZ = LAYOUT.railZ;
  // 滑轨本体（两根导杆）+ 端部挡块 + 刻度齿——烘焙
  rg.add(bakedMesh([
    [box(RX1 - RX0 + 0.3, 0.07, 0.07), (RX0 + RX1) / 2, RY + 0.06, RZ],
    [box(RX1 - RX0 + 0.3, 0.07, 0.07), (RX0 + RX1) / 2, RY - 0.06, RZ],
    [box(0.09, 0.32, 0.3), RX0 - 0.1, RY, RZ],
    [box(0.09, 0.32, 0.3), RX1 + 0.1, RY, RZ],
  ], CM.dinRail()));
  // 底座条 + 两个 L 形托架（连到台体前脸，防悬空）
  rg.add(bakedMesh([
    [box(RX1 - RX0 + 0.5, 0.1, 0.5), (RX0 + RX1) / 2, RY - 0.18, RZ],
    [box(0.12, 0.14, 0.9), RX0 + 0.35, RY - 0.1, (RZ + 0.5) / 2],
    [box(0.12, 0.14, 0.9), RX1 - 0.35, RY - 0.1, (RZ + 0.5) / 2],
  ], stdMat(0x4a545c, 0.6, 0.2)));
  // 滑块（金属，可移动；加热时 emissive 红热）
  sliderMesh = new THREE.Group();
  sliderMesh.name = 'part-slider';
  sliderBodyMat = stdMat(0xb9c1c7, 0.35, 0.75);
  const sb = mesh(box(0.42, 0.4, 0.42), sliderBodyMat, { cast: true });
  sliderBodyMat.userData.keepEmissive = true;
  sliderMesh.add(sb);
  const grip = bakedMesh([[box(0.46, 0.07, 0.14), 0, 0.24, 0]], stdMat(0x2e343a, 0.5, 0.3));
  sliderMesh.add(grip);
  sliderMesh.position.set(LAYOUT.sliderX, RY + 0.22, RZ);
  rg.add(sliderMesh);
  machine.add(g);
  machine.add(rg);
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
  // 进线：电源线由台顶进线孔接入总闸上端子；N 沿左线槽下行至零排
  [['L1', -1.60], ['L2', -1.45], ['L3', -1.30]].forEach(([ph, px]) => {
    groups.in.push(mk(ph, [[-1.45 + (px + 1.45) * 0.6, 7.72, -0.6], [px, 7.5, -0.3], [px, RY + 0.62, Z + 0.42]]));
  });
  groups.in.push(mk('N', [[-1.1, 7.72, -0.6], [-1.75, 7.3, -0.3], [-1.9, 5.6, -0.28], [-1.75, R2 + 0.3, -0.3], [0.05 - 0.28, R2 + 0.25, Z + 0.2], [-0.2, R2 + 0.12, Z + 0.16]]));
  // 总开下端 → 漏保上端（L1→L，N→N 两根跨线）+ L2/L3 封堵预留套管
  groups.mainrcd.push(mk('L1', [[-1.60, RY - 0.5, Z + 0.42], [-1.6, RY - 0.66, Z + 0.3], [-0.905, RY - 0.66, Z + 0.3], [-0.905, RY - 0.5, Z + 0.42]]));
  groups.mainrcd.push(mk('N', [[-1.30, RY - 0.5, Z + 0.42], [-1.3, RY - 0.74, Z + 0.22], [-0.755, RY - 0.74, Z + 0.22], [-0.755, RY - 0.5, Z + 0.42]]));
  // 漏保出线 → 三个分支断路器上端（跳线）+ → 接触器上端 L
  [['-0.34', '0.10'], ['-0.10', '0.06'], ['0.14', '0.02']].forEach(([x2, dy], i) => {
    groups.dist.push(mk('L1', [[-0.905, RY - 0.5, Z + 0.42], [-0.905, RY - 0.6 - i * 0.04, Z + 0.24], [parseFloat(x2), RY + parseFloat(dy), Z + 0.24], [parseFloat(x2), RY + parseFloat(dy), Z + 0.42]], 0.019));
  });
  groups.dist.push(mk('L1', [[-0.905, RY - 0.5, Z + 0.42], [-0.9, RY - 0.7, Z + 0.2], [0.42, RY + 0.62, Z + 0.3], [0.42, RY + 0.5, Z + 0.4]]));
  // 接触器 → 热继（三根顶部弧线）→ 端子排（经中线槽下行）
  [['0.42', '0.98'], ['0.55', '1.05'], ['0.68', '1.12']].forEach(([x1, x2]) => {
    groups.load.push(mk('L2', [[parseFloat(x1), RY + 0.5, Z + 0.4], [parseFloat(x1), RY + 0.68, Z + 0.3], [parseFloat(x2), RY + 0.68, Z + 0.3], [parseFloat(x2), RY + 0.26, Z + 0.36]], 0.019));
  });
  groups.load.push(mk('L2', [[1.05, RY - 0.26, Z + 0.36], [1.05, RY - 0.6, Z + 0.24], [0, 5.5, Z + 0.2], [-0.8, R2 + 0.35, Z + 0.2], [-0.85, R2 + 0.14, Z + 0.16]]));
  groups.load.push(mk('L3', [[1.12, RY - 0.26, Z + 0.36], [1.15, RY - 0.64, Z + 0.2], [0.1, 5.45, Z + 0.16], [-0.65, R2 + 0.32, Z + 0.16], [-0.7, R2 + 0.14, Z + 0.16]]));
  // N：漏保 N 出线 → 零排；PE：地排 → 端子排末节
  groups.npe.push(mk('N', [[-0.755, RY - 0.5, Z + 0.42], [-0.75, RY - 0.78, Z + 0.2], [-0.3, R2 + 0.5, Z + 0.2], [-0.35, R2 + 0.14, Z + 0.16]]));
  groups.npe.push(mk('PE', [[0.8, R2 - 0.58, Z + 0.16], [0.2, R2 - 0.85, Z + 0.24], [-1.5, R2 - 0.6, Z + 0.2], [-1.52, R2 + 0.1, Z + 0.16]]));
  wireGroups = Object.entries(groups).map(([phase, meshes]) => {
    meshes.forEach((m) => machine.add(m));
    return { phase, meshes };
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

/* 验电笔（挂墙侧钩位；验电作业移到箱体，接触带电体时笔尖氖泡亮起） */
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
  mainOn: false, rcdOn: false,
  mainTripped: false, rcdTripped: false, fault: null,
  targetX: -1.4,            // 被测物位置（场景 x）
  targetUX: 20,             // 被测物位置显示值（mm 口径：滑轨 -120~120mm 映射）
  heated: false,            // 滑块加热（热靶）
  pressing: false,          // 按压动作（压力检测）
  trig: { ind: false, photo: false, temp: false, press: false },
  tempRead: 25,             // 温度通道读数 ℃
  tempWrong: false,         // 温度通道选型错误（误装电感式）
  errFlash: 0,
  overloadT: 0,
  wireDemoStep: 0,
  lastAlarm: null,
};

const calcRcdMa = () => RCD_SETTINGS.find((r) => r.key === P.rcdKey).ma;
const livePath = () => sim.mainOn && sim.rcdOn;
/* 传感器触发判定（每帧）：滑块位置 x 对各通道检测区求值 */
const SX = { ind: -1.05, photo: -0.45, temp: 0.15, press: 0.75 };  // 各传感器对应滑轨检测点
function scanSensors() {
  const x = sim.targetX;
  const powered = livePath();
  // 电感式：金属滑块进入检测距离圈（灵敏度滑块可调）
  sim.trig.ind = powered && Math.abs(x - SX.ind) <= P.senseDist;
  // 光电对射：滑块遮挡光束（检测点 ±0.22 视为遮挡）
  sim.trig.photo = powered && Math.abs(x - SX.photo) <= 0.22;
  // 温度：热靶靠近 → 读数上升并触发；选型错误（电感式）→ 无温度响应
  const nearTemp = Math.abs(x - SX.temp) <= 0.42;
  if (!powered) { sim.trig.temp = false; sim.tempRead = 25; }
  else if (sim.tempWrong) {
    sim.trig.temp = false;
    sim.tempRead = 25;
    if (sim.heated && nearTemp && sim.errFlash <= 0) {
      sim.errFlash = 1.6;
      setAlarm('温度通道无响应！该通道误装了电感式接近开关——电感式只认金属靠近，不感知温度（热靶靠近读数仍 25℃），按选型原则更换温度传感器');
    }
  } else {
    sim.tempRead = sim.heated && nearTemp ? 82 : (nearTemp ? 31 : 25);
    sim.trig.temp = sim.heated && nearTemp;
  }
  // 压力：滑块就位 + 按压动作
  sim.trig.press = powered && sim.pressing && Math.abs(x - SX.press) <= 0.28;
}

function setAlarm(msg) { sim.fault = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearFault() { sim.fault = null; sim.overloadT = 0; }

/* 手柄角度目标：合 0 / 分 -1.15 */
function leverTarget(key) {
  if (key === 'main') return (sim.mainOn && !sim.mainTripped) ? 0 : -1.15;
  return (sim.rcdOn && !sim.rcdTripped) ? 0 : -1.15;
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
  lampRun.material = livePath() ? CM.lampRunOn() : CM.lampRunOff();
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
/* 传感器实训操作：被测物移动 / 加热 / 按压 / 选型切换 */
function setTargetX(mm) {
  // mm 口径 -120~120 → 场景 x -1.44~1.44（滑轨量程 240mm，5 倍教学放大 1u=80mm）
  sim.targetUX = Math.round(mm);
  sim.targetX = mm / 100;
}
function setHeated(b) {
  sim.heated = !!b;
  toast(sim.heated ? '滑块已通电加热（热靶模式，表面约 80℃）' : '滑块加热已关闭', sim.heated ? 'ok' : '');
}
function setPressing(b) {
  sim.pressing = !!b;
  if (b) toast('按压动作保持中——压力传感器膜片受压', 'ok');
}
function setTempWrong(bad) {
  sim.tempWrong = !!bad;
  if (bad) toast('演示模式：温度通道误装了电感式接近开关（原理不匹配）', 'warn', 3600);
  else { clearFault(); toast('温度通道已换装温度传感器——选型匹配', 'ok', 2800); }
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

/* 布线演示（分四步点亮导线组） */
function wireDemoNext() {
  const step = sim.wireDemoStep + 1;
  if (step > 4) { sim.wireDemoStep = 0; setWireBundle(0); toast('布线演示已复位，可重新开始'); return; }
  sim.wireDemoStep = step;
  setWireBundle(step === 1 ? 1 : step === 2 ? 2 : step === 3 ? 4 : 5);
  const msg = ['', '① 进线段：L/N 两根电源线由台顶进线孔引入总闸上端子',
    '② 主配段：总闸下端子跨接到漏电保护器——实训台供电链路成形',
    '③ 信号段：四类传感器电源端子与信号输出线→接线端子排过渡',
    '④ N/PE 段：工作零线接零排，保护线与屏蔽层接地排——N 与 PE 严禁混接'][step];
  toast(msg, 'ok', 4200);
}

/* 每帧物理：传感器扫描 / 漏电瞬时跳闸 / 告警闪光衰减 */
function stepSim(dt) {
  scanSensors();
  // 滑块视觉：位置同步 + 加热红热色
  if (sliderMesh) sliderMesh.position.x = sim.targetX;
  if (sliderBodyMat) {
    sliderBodyMat.emissive.setHex(sim.heated ? 0xc04020 : 0x000000);
    sliderBodyMat.emissiveIntensity = sim.heated ? 0.55 : 0;
  }
  // 四通道触发 LED
  for (const k of ['ind', 'photo', 'temp', 'press']) {
    if (sensorLeds[k]) sensorLeds[k].material = sim.trig[k] ? CM.lampOn() : CM.lampOff();
  }
  if (livePath()) {
    if (P.leakMa > calcRcdMa() && !sim.rcdTripped) {
      sim.rcdTripped = true;
      setAlarm(`漏电动作：漏电电流 ${P.leakMa} mA 超过额定动作电流 ${calcRcdMa()} mA，漏电保护器瞬间跳闸`);
    }
  }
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
  front: { pos: [0, 5.5, 10.4], tgt: [0, 5.2, 0.2] },
  side: { pos: [9.5, 5.5, 4.2], tgt: [0, 5.2, 0] },
  left: { pos: [-10, 6, 3], tgt: [0, 5.2, 0] },
  right: { pos: [10, 6, 3], tgt: [0, 5.2, 0] },
  top: { pos: [0, 9.5, 6.8], tgt: [0, 4.9, -0.3] },
  near: { pos: [-2.8, 7.0, 4.6], tgt: [-0.7, 6.3, 0] },
  far: { pos: [2, 9.5, 17], tgt: [0, 5.2, 0] },
  'breaker-near': { pos: [-0.6, 7.1, 2.2], tgt: [-1.5, 6.6, -0.2] },
  'sensor-near': { pos: [0, 7.6, 2.6], tgt: [-0.15, 6.55, 0] },
  'slider-near': { pos: [-0.6, 5.1, 4.0], tgt: [-0.6, 4.2, 0.9] },
  'terminal-near': { pos: [-0.3, 5.3, 2.3], tgt: [-1.2, 4.6, 0] },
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
  { q: '电感式接近开关的工作原理是？', opts: ['金属接近使振荡电路衰减而触发，只对金属有效', '任何物体靠近都能触发', '感知温度变化触发', '感知压力变化触发'], correct: 0, why: '电感式利用涡流效应：导电金属接近时振荡回路能量被吸收而衰减，触发开关信号——塑料/液体/温度变化都不响应（本页第 3 章可对比验证）。' },
  { q: '对射式光电开关的触发条件是？', opts: ['光束被不透光物体遮挡', '物体必须由金属制成', '物体温度升高', '物体必须接触感应面'], correct: 0, why: '对射式=发射端打光+接收端收光，光路被遮挡即动作——与物体材质颜色无关、无需接触，只要求遮挡光路（本页滑块扫过光电位即触发）。' },
  { q: '要把「热靶靠近」转化为开关信号，应选哪类传感器？', opts: ['温度传感器（热电阻/热电偶）', '电感式接近开关', '压力传感器', '随便哪种都行'], correct: 0, why: '按被测物理量选型：测温度用温度传感器。电感式只认金属、压力传感器只认按压——选型错配直接无响应（本页第 6 章分支演示）。' },
  { q: '电感式接近开关铭牌上的「检测距离 4mm」指？', opts: ['金属目标进入感应面 4mm 内可靠触发', '任何物体 4mm 内都触发', '开关到障碍物安装间距', '输出信号电压 4mm 对应值'], correct: 0, why: '检测距离是「标准检测体（钢）进入感应面能可靠动作的距离」——本页灵敏度滑块可体会：距离设得越大，滑块越早触发。' },
  { q: '接近开关输出的是「开关量」信号，含义是？', opts: ['只有通/断两种状态', '连续变化的电压值', '温度数值', '压力数值'], correct: 0, why: '开关量=通断两态（如本页触发 LED 亮/灭）；要输出连续读数（如温度 25→82℃）需模拟量输出的传感器——两类信号后端处理方式不同。' },
  { q: '传感器信号线与动力线同槽敷设的主要风险是？', opts: ['动力线电磁干扰导致传感器误动作', '线不够长', '端子排装不下', '没有任何影响'], correct: 0, why: '动力线负载电流大、通断瞬间的电磁干扰会耦合进信号线——引起误触发/读数跳变。信号线应单独走槽或用屏蔽线且屏蔽层单端接地。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '选型原则、检测距离、四通道对比都过关，可以上手调试产线传感器了。' : '回看第 4/6 章：按被测物理量选型是检测系统的生命线。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·传感器检测情境） ============================== */

/* 滑块位置-毫米口径换算展示 */
const uxTxt = () => `${sim.targetUX >= 0 ? '+' : ''}${sim.targetUX} mm`;

CHAPTERS.push({
  title: '传感器认知与实训台',
  cam: { pos: [1.2, 6.4, 9.6], tgt: [0.3, 5.4, 0] },
  lesson: `<p>自动控制的第一步是<b>感知</b>：把温度/位置/遮挡/压力等物理量变成电信号。本台装了四类最常用的开关型传感器：</p>
<ul><li><b>电感式接近开关</b>：涡流原理，只认<b>金属</b>，检测距离毫米级</li>
<li><b>光电开关（对射）</b>：光束被遮挡即触发，与材质无关</li>
<li><b>温度传感器</b>：感知温度变化（热靶靠近读数上升）</li>
<li><b>压力传感器</b>：需机械按压动作</li></ul>
<p><b>选型原则：按被测物理量选原理</b>——这是本章的死规矩。</p>
<p class="hl">下方滑轨放金属滑块：移动它扫过各传感器，看四通道触发 LED 的对比。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认四类传感器与滑轨，点击部件看原理说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['供电', 'pw', livePath() ? '已送电' : '未送电'],
      ['被测物位置', 'tx', uxTxt()],
      ['触发通道', 'tg', `${['ind', 'photo', 'temp', 'press'].filter((k) => sim.trig[k]).length}/4`],
      ['选型', 'tp', sim.tempWrong ? '温度通道错误' : '正确'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pw.innerHTML = livePath() ? '<span class="ev-good">已送电</span>' : '未送电';
    c.tx.textContent = uxTxt();
    c.tg.textContent = `${['ind', 'photo', 'temp', 'press'].filter((k) => sim.trig[k]).length}/4`;
  },
});

CHAPTERS.push({
  title: '实训台供电与信号接线',
  cam: { pos: [-0.4, 6.6, 4.4], tgt: [-0.4, 6.3, 0] },
  lesson: `<p>供电顺序：<b>关台门 → 合总断路器 → 合漏电保护器</b>（顺序错会被拒）。</p>
<p>传感器三线制接法：<b>棕线 L+ / 蓝线 L−（电源）/ 黑线（信号输出）</b>——信号线经端子排过渡接采集端。<span class="hl">信号线与动力线分槽敷设</span>，屏蔽层单端接地。</p>
<p class="hl">未送电时传感器不工作——所有通道无触发。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', '传感器实训台 READY\n总闸:分  漏保:分  触发通道:0/4');
    lcd.id = 'gjLcd';
    const row = el('div', 'pn-row');
    const mkP = (label, fn) => {
      const b = el('button', 'gj-pbtn', label);
      b.type = 'button';
      b.addEventListener('click', () => { fn(); });
      return b;
    };
    row.append(mkP('合/分 总断路器', () => toggleMain()), mkP('合/分 漏保', () => toggleRcd()), mkP('漏保试验', () => rcdTestPress()));
    wrap.append(lcd, row);
    c.appendChild(wrap);
    c.appendChild(mkHint('台门开着合总闸会被拒——先「关台门」再送电'));
    c.appendChild(mkBtn('开/关 台门', () => toggleDoor()));
  },
  hud(box) {
    const c = hudCard([
      ['总闸', 'mn', sim.mainOn ? '合' : '分'],
      ['漏保', 'rc', sim.rcdOn ? '合' : '分'],
      ['台门', 'dr', sim.doorOpen ? '开' : '关'],
      ['触发通道', 'tg', `${['ind', 'photo', 'temp', 'press'].filter((k) => sim.trig[k]).length}/4`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mn.innerHTML = sim.mainOn ? '<span class="ev-good">合</span>' : '分';
    c.rc.innerHTML = sim.rcdOn ? '<span class="ev-good">合</span>' : '分';
    c.dr.innerHTML = sim.doorOpen ? '<span class="ev-bad">开</span>' : '关';
    c.tg.textContent = `${['ind', 'photo', 'temp', 'press'].filter((k) => sim.trig[k]).length}/4`;
  },
});

CHAPTERS.push({
  title: '电感式接近开关与检测距离',
  cam: { pos: [-1.0, 7.4, 3.2], tgt: [-1.05, 6.55, 0] },
  lesson: `<p><b>电感式=涡流原理=只认金属</b>：金属进入「检测距离」圈，振荡衰减、开关动作。铭牌上的检测距离以<b>标准钢检测体</b>标定——被测物材质/尺寸会影响实际距离（同样的距离，铝只达钢的 ~40%）。</p>
<p>右侧拉「灵敏度（检测距离）」滑块：<span class="hl">距离设大，滑块离得远就提前触发；设小则必须贴近才动作</span>——工程上按「可靠触发且不误动作」折中选。</p>
<p class="hl">对塑料/液体目标，电感式永远无响应——那要选电容式或光电。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '电感式检测距离', min: 0.2, max: 1.2, step: 0.1, value: P.senseDist, unit: ' （场景量程）', fmt: (v) => v.toFixed(1), onInput: (v) => { P.senseDist = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) { sim.mainTripped = false; toggleMain(); } if (!sim.rcdOn) toggleRcd(); }, true),
      mkBtn('滑块→电感式位', () => setTargetX(-105)),
      mkBtn('滑块→远端', () => setTargetX(-30)),
    );
    c.appendChild(row);
    c.appendChild(mkHint('先送电；对比检测距离 0.2 与 1.2 档位下，滑块到 -105mm 位的触发差异'));
  },
  hud(box) {
    const c = hudCard([
      ['检测距离', 'sd', `${P.senseDist.toFixed(1)}`],
      ['滑块位置', 'tx', uxTxt()],
      ['电感式触发', 'ti', sim.trig.ind ? '触发' : '未触发'],
      ['供电', 'pw', livePath() ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.sd.textContent = `${P.senseDist.toFixed(1)}`;
    c.tx.textContent = uxTxt();
    c.ti.innerHTML = sim.trig.ind ? '<span class="ev-good">触发（LED 亮）</span>' : '未触发';
    c.pw.innerHTML = livePath() ? '<span class="ev-good">有</span>' : '<span class="ev-bad">无</span>';
  },
});

CHAPTERS.push({
  title: '被测物扫描：四通道触发对比（核心）',
  cam: { pos: [0.2, 6.6, 7.0], tgt: [-0.2, 5.3, 0.4] },
  lesson: `<p>拉「被测物位置」滑块让金属滑块从左扫到右：<b>四通道按各自原理独立响应</b>——</p>
<ul><li>过 <b>电感式位（-105mm）</b>：金属靠近 → 电感式触发</li>
<li>过 <b>光电位（-45mm）</b>：遮挡光束 → 光电触发（与金属无关，塑料也能挡）</li>
<li>过 <b>温度位（+15mm）</b>：冷滑块靠近——温度通道<b>不触发</b>（无温差）；先给滑块加热再过来才触发</li>
<li>过 <b>压力位（+75mm）</b>：只是经过不触发——必须<b>按压</b>动作</li></ul>
<p class="hl">同一被测物、同一轨迹——四通道结果不同，这就是「检测原理」决定行为。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '被测物位置', min: -120, max: 120, step: 5, value: sim.targetUX, unit: ' mm', onInput: (v) => setTargetX(v) }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) { sim.mainTripped = false; toggleMain(); } if (!sim.rcdOn) toggleRcd(); }),
      mkBtn('滑块加热', () => setHeated(true)),
      mkBtn('停止加热', () => setHeated(false)),
      mkBtn('按压', () => setPressing(true)),
      mkBtn('松开', () => setPressing(false)),
    );
    c.appendChild(row);
    c.appendChild(mkHint('送电后拖位置滑块从 -120 扫到 +120，对照上方四通道 LED 与读数'));
  },
  hud(box) {
    const c = hudCard([
      ['电感式', 'ti', sim.trig.ind ? '触发' : '—'],
      ['光电', 'tp', sim.trig.photo ? '触发' : '—'],
      ['温度', 'tt', sim.trig.temp ? `触发 ${sim.tempRead}℃` : `${sim.tempRead.toFixed(0)}℃`],
      ['压力', 'tpr', sim.trig.press ? '触发' : '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ti.innerHTML = sim.trig.ind ? '<span class="ev-good">触发</span>' : '—';
    c.tp.innerHTML = sim.trig.photo ? '<span class="ev-good">触发</span>' : '—';
    c.tt.innerHTML = sim.trig.temp ? `<span class="ev-good">触发 ${sim.tempRead.toFixed(0)}℃</span>` : `${sim.tempRead.toFixed(0)}℃`;
    c.tpr.innerHTML = sim.trig.press ? '<span class="ev-good">触发</span>' : '—';
  },
});

CHAPTERS.push({
  title: '温度与压力通道操作',
  cam: { pos: [0.6, 6.4, 4.6], tgt: [0.45, 5.6, 0.1] },
  lesson: `<p><b>温度通道</b>：热靶（滑块加热至 ~80℃）进入检测区 → 读数上升并触发；冷滑块只让读数微升（25→31℃），达不到触发阈值。<span class="hl">温度是模拟量：有「读数」，开关型传感器没有</span>。</p>
<p><b>压力通道</b>：传感器膜片需要<b>机械按压</b>——把滑块停到压力位（+75mm）再点「按压」。</p>
<p class="hl">操作链：送电 → 滑块到 +15mm → 加热 → 看温度读数爬升触发；滑块到 +75mm → 按压 → 压力触发。</p>`,
  mount(c) {
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) { sim.mainTripped = false; toggleMain(); } if (!sim.rcdOn) toggleRcd(); }),
      mkBtn('滑块→温度位', () => setTargetX(15), true),
      mkBtn('滑块→压力位', () => setTargetX(75)),
      mkBtn('滑块加热', () => setHeated(true)),
      mkBtn('停止加热', () => setHeated(false)),
      mkBtn('按压', () => setPressing(true)),
      mkBtn('松开', () => setPressing(false)),
    );
    c.appendChild(row);
    c.appendChild(mkHint('温度位：加热→读数 82℃ 触发；压力位：按压→触发——两组原理完全不同'));
  },
  hud(box) {
    const c = hudCard([
      ['滑块位置', 'tx', uxTxt()],
      ['滑块状态', 'hs', sim.heated ? '加热 80℃' : '常温'],
      ['温度通道', 'tt', sim.trig.temp ? '触发' : `${sim.tempRead.toFixed(0)}℃`],
      ['压力通道', 'tpr', sim.trig.press ? '触发' : '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.tx.textContent = uxTxt();
    c.hs.innerHTML = sim.heated ? '<span class="ev-good">加热 ~80℃</span>' : '常温';
    c.tt.innerHTML = sim.trig.temp ? `<span class="ev-good">触发 ${sim.tempRead.toFixed(0)}℃</span>` : `${sim.tempRead.toFixed(0)}℃`;
    c.tpr.innerHTML = sim.trig.press ? '<span class="ev-good">触发</span>' : '—';
  },
});

CHAPTERS.push({
  title: '选型错误分支（双向）',
  cam: { pos: [0.9, 7.0, 3.4], tgt: [0.15, 6.55, 0] },
  lesson: `<p><b>温度通道误装了电感式接近开关</b>会怎样？电感式只认「金属靠近」，<b>不感知温度</b>——热靶靠得再近，温度通道读数恒 25℃、永无触发，系统还不会报「传感器坏了」（对电感式而言一切正常）。</p>
<p>排查思路：<b>先查选型（被测物理量 vs 传感器原理）→ 再查接线 → 最后才怀疑器件损坏</b>。</p>
<p class="hl">分支练习：切「误装电感式」→ 加热滑块推到温度位——看无响应告警；切回「正确」恢复正常触发。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '选型正确：热靶靠近 → 温度读数上升并触发。');
    cap.id = 'gjTpCap';
    const chips = mkChips([['ok', '选型正确（温度传感器）'], ['bad', '选型错误（误装电感式）']], 'ok', (k) => {
      setTempWrong(k === 'bad');
      const cap2 = $('gjTpCap');
      if (cap2) cap2.innerHTML = k === 'ok'
        ? '选型正确：热靶靠近 → 温度读数上升并触发。'
        : '<b style="color:#c94b62">选型错误：温度通道装了电感式——只认金属不认温度，热靶靠近读数恒 25℃！</b>';
    });
    chips.id = 'gjTpChips';
    c.append(cap, chips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) { sim.mainTripped = false; toggleMain(); } if (!sim.rcdOn) toggleRcd(); }),
      mkBtn('滑块→温度位', () => setTargetX(15)),
      mkBtn('滑块加热', () => setHeated(true)),
      mkBtn('停止加热', () => setHeated(false)),
    );
    c.appendChild(row);
    c.appendChild(mkHint('错误模式：加热+推到温度位 → 「温度通道无响应」告警；切回正确模式重新验证'));
  },
  hud(box) {
    const c = hudCard([
      ['温度通道选型', 'tw', sim.tempWrong ? '误装电感式' : '温度传感器'],
      ['温度读数', 'tr', `${sim.tempRead.toFixed(0)} ℃`],
      ['触发', 'tt', sim.trig.temp ? '触发' : '未触发'],
      ['故障', 'ft', sim.fault ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.tw.innerHTML = sim.tempWrong ? '<span class="ev-bad">误装电感式</span>' : '<span class="ev-good">温度传感器</span>';
    c.tr.innerHTML = `${sim.tempRead.toFixed(0)} ℃`;
    c.tt.innerHTML = sim.trig.temp ? '<span class="ev-good">触发</span>' : '未触发';
    c.ft.innerHTML = sim.fault ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2.6, 7.6, 12], tgt: [0.6, 5.4, 0] },
  lesson: `<p>传感器实训安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>台门开着<b>禁止合闸</b>送电</div>
<div>接线/换传感器<b>先断电</b>，带电禁止插拔</div>
<div>选型<b>按被测物理量</b>定原理，不错配</div>
<div>检测距离按<b>标准检测体</b>标定，材质修正</div>
<div>信号线<b>与动力线分槽</b>，屏蔽层单端接地</div>
<div>加热滑块<b>高温防烫</b>，用夹钳取放</div>
<div>压力检测<b>缓慢加压</b>，超量程损坏膜片</div>
<div>光电对射口<b>防尘防遮挡</b>，定期清洁镜头</div>
<div>端子压接<b>线号与图纸一致</b>，屏蔽可靠</div>
<div>异常读数<b>先查选型与接线</b>再报修</div>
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
  sim.doorOpen = false; sim.doorTarget = 0;
  sim.mainOn = false; sim.rcdOn = false;
  sim.mainTripped = false; sim.rcdTripped = false;
  sim.targetX = -1.4; sim.targetUX = 20;
  sim.heated = false; sim.pressing = false;
  sim.trig = { ind: false, photo: false, temp: false, press: false };
  sim.tempRead = 25; sim.tempWrong = false; sim.errFlash = 0;
  P.senseDist = 0.7; P.photoGain = 1.0;
  clearFault();
  sim.wireDemoStep = 0;
  setWireBundle(5);
  penGlow = false;
  penGroup.position.set(3.4, 5.2, 0.5);
  penGroup.rotation.set(0, 0, -0.5);
  closeQuiz();
  toast('已重置：回路分闸、滑块复位、选型与参数复位', 'ok');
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
    const key = 'edulab-gjst-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'breaker-near', 'sensor-near', 'slider-near', 'terminal-near', 'door-open'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  // still 默认开门展示内部；外观类视角保留关门
  const closedViews = ['left', 'right', 'top', 'far'];
  if (!closedViews.includes(SHOT)) { sim.doorOpen = true; sim.doorTarget = -1.9; sim.doorAngle = -1.9; doorGroup.rotation.y = -1.9; }
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { sim.mainOn = true; sim.rcdOn = true; } // 检测/对比/温度压力/选型/安全章：送电预置
    if (i === 3) { // 四通道对比章：滑块停在光电位（光电触发定格）+加热
      sim.targetUX = -45; sim.targetX = -0.45; sim.heated = true;
    }
    if (i === 4) { // 温度压力章：滑块在温度位+加热（温度触发定格）
      sim.targetUX = 15; sim.targetX = 0.15; sim.heated = true;
    }
    if (i === 5) { // 选型错误章：错误态+热靶在温度位+无响应告警定格
      sim.tempWrong = true; sim.targetUX = 15; sim.targetX = 0.15; sim.heated = true;
      setAlarm('温度通道无响应！该通道误装了电感式接近开关——电感式只认金属靠近，不感知温度（热靶靠近读数仍 25℃），按选型原则更换温度传感器');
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
  for (const key in levers) levers[key].rotation.x = leverTarget(key); // 钉死手柄位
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
  }
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjSensorTech = {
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
  toggleMain, toggleRcd, toggleDoor, rcdTestPress,
  setTargetX, setHeated, setPressing, setTempWrong,
  setSense: (d) => { P.senseDist = d; },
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
      powered: livePath(),
      targetUX: sim.targetUX, heated: sim.heated, pressing: sim.pressing,
      trig: { ...sim.trig }, tempRead: +sim.tempRead.toFixed(0),
      tempWrong: sim.tempWrong, senseDist: P.senseDist,
      rcdTripped: sim.rcdTripped, mainTripped: sim.mainTripped,
      fault: sim.fault, wireDemoStep: sim.wireDemoStep,
      quizBest: quiz.best,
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
  window.__gjSensorTech.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-sensor-tech] boot failed:', err);
}
