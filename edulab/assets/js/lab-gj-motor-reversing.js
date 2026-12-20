/* EduLab · 工匠学院 lab-gj-motor-reversing.js — 电机正反转控制三维互动实训（电工方向）
   由 lab-gj-electric-panel.js（低压配电旗舰版）复制改编：场景改为电动机控制柜。
   本批改编点：KM1/KM2 双接触器主触点换相接线可视化（L1/L3 对调）/
   接触器互锁+按钮联锁二次回路（互锁失效→相间短路告警动画）/
   正转→停→反转操作流 / 热继电器过载保护联动 / 三相鼠笼电机转向可视化。
   培训依据：《电工国家职业技能标准》（2018 年版）职业编码 6-31-01-03（人社部颁布）。
     仅引用标准名称与编码作培训依据，不标具体条目号；术语（互锁/换相/热继电器/
     过载保护/相间短路）与职业通用教材一致。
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
const P = { loadKw: 2.0, inKey: 'C25', rcdKey: '30', leakMa: 0 };

// 器件在导轨上的安装位（场景单位；y 为行高，x 为中心）
const RAIL1_Y = 6.55;           // 上排导轨（器件行）
const ROW2_Y = 4.6;             // 下排导轨（端子排/零排）
const DEV_Z = -0.35;            // 器件安装面 z（安装板 -0.68）
const DEV_H = 0.85;             // 模数器件高度 85mm

const LAYOUT = {
  main:    { x: -1.45, w: 0.54 },   // 总断路器（3 模数）
  rcd:     { x: -0.83, w: 0.54 },   // 漏电保护器
  km1:     { x: -0.26, w: 0.47 },   // 接触器 KM1（正转）
  km2:     { x: 0.26,  w: 0.47 },   // 接触器 KM2（反转，主触点换相）
  brCtl:   { x: 0.72, w: 0.18 },    // 控制回路保护断路器（1 模数）
  thermal: { x: 1.08, w: 0.35 },    // 热继电器（过载保护）
  terminal: { x: -1.2, w: 1.3 },    // 接线端子排
  nBar:    { x: 0.05, w: 0.9 },     // 零排
  peBar:   { x: 1.15, w: 0.9 },     // 地排
  motor:   { x: 2.9, y: 5.2 },      // 三相鼠笼电机（柜外右侧墙装）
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
  { key: 'cabinet', name: '配电箱箱体', anchor: [1.9, 3.4, 0.5], desc: '控制柜保护带电部件并提供防护等级；柜体应可靠接 PE，门盖完整方可送电。' },
  { key: 'door', name: '箱门（带观察窗）', anchor: [0.5, 7.3, 1.1], desc: '箱门开启状态禁止合闸送电；不开门也能从观察窗巡视指示灯与手柄状态。' },
  { key: 'main', name: '总断路器（3P）', anchor: [-1.45, 7.3, 0.5], desc: '电源总开关，过载/短路时自动跳闸切断电源；合闸前必须关好箱门。' },
  { key: 'rcd', name: '漏电保护器', anchor: [-0.83, 7.3, 0.5], desc: '检测漏电电流，超过额定动作电流（如 30mA）迅速动作切断电源；每月按试验按钮试跳一次。' },
  { key: 'km1', name: '接触器 KM1（正转）', anchor: [-0.26, 7.3, 0.5], desc: '正转接触器：主触点按 U-V-W 顺相序接电机；线圈得电吸合，三主触点闭合电机正转。' },
  { key: 'km2', name: '接触器 KM2（反转）', anchor: [0.26, 7.3, 0.5], desc: '反转接触器：主触点把 L1/L3 两相对调后接电机——相序反、转向反。KM1/KM2 绝不允许同时吸合。' },
  { key: 'motor', name: '三相鼠笼电机', anchor: [2.9, 5.2, 0.4], desc: '三相异步电机：改变相序即改变旋转磁场方向，转向随之反转。转向看风扇端箭头。' },
  { key: 'thermal', name: '热继电器 FR', anchor: [1.08, 7.2, 0.5], desc: '电机过载保护：电流长时间超整定值热元件弯曲动作，断开控制回路使接触器释放——过载保护不等于短路保护。' },
  { key: 'terminal', name: '接线端子排', anchor: [-1.2, 5.15, 0.5], desc: '导线分接与过渡连接的组件；压接牢固、线号清晰，严禁端子外露带电部分。' },
  { key: 'nBar', name: '零排（N 排）', anchor: [0.05, 4.95, 0.5], desc: '中性线汇流排，淡蓝色标识；工作零线不得与保护线混接。' },
  { key: 'peBar', name: '地排（PE 排）', anchor: [1.15, 4.25, 0.5], desc: '保护接地汇流排，黄绿双色标识；箱体、门盖跨接线均可靠接 PE。' },
  { key: 'duct', name: '线槽', anchor: [-1.78, 5.5, 0.5], desc: '电线电缆在箱内敷设的通道；强弱线分槽、出线口平滑不伤绝缘层。' },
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
  mkContactor('km1', LAYOUT.km1.x, LAYOUT.km1.w, stdMat(0x2e7d4f, 0.5, 0.1));
  mkContactor('km2', LAYOUT.km2.x, LAYOUT.km2.w, stdMat(0xc9803a, 0.5, 0.1));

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
  // 进线：L1/L2/L3 从柜顶进线孔引入总断路器上端子；N 沿左线槽下行至零排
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
/* KM 出线束亮度联动（本变体）：吸合回路亮、备用回路淡（每帧由 animate 调用） */
function updateKmWires() {
  const load = wireGroups.find((g) => g.phase === 'load');
  if (!load) return;
  const n = load.meshes.length;
  const km1First = n > 6;
  load.meshes.forEach((m, i) => {
    if (!m.material || !m.material.transparent) return;
    let dim = false;
    if (km1First && i < 3) dim = !sim.km1 && sim.km2;      // 前 3 根 = KM1 出线
    else if (km1First && i >= 3 && i < 6) dim = !sim.km2 && sim.km1; // 接 3 根 = KM2 出线
    m.material.opacity = dim ? 0.22 : 1;
  });
}

/* 验电笔（挂墙侧钩位；验电时移到箱体并点亮笔尖氖泡） */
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
  km1: false, km2: false,            // 接触器吸合状态
  interlockOk: true,                 // 互锁正常 / 失效（分支演示）
  motorDir: 0,                       // 0 停 +1 正转 -1 反转
  motorW: 0,                         // 视觉转速
  thermalTripped: false,
  overloadT: 0,
  scFlash: 0,                        // 相间短路闪光动画
  wireDemoStep: 0,
  lastAlarm: null,
};

const calcI = () => (P.loadKw * 1000) / (U_PH * COS_PHI);
const calcIn = () => BREAKER_RATINGS.find((r) => r.key === P.inKey).amp;
const calcRcdMa = () => RCD_SETTINGS.find((r) => r.key === P.rcdKey).ma;
const livePath = () => sim.mainOn && sim.rcdOn && sim.brOn.some(Boolean);
const motorRunning = () => (sim.km1 || sim.km2) && livePath() && !sim.thermalTripped;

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
    '② 主配段：总断路器 → 漏电保护器 → 控制回路断路器与 KM1/KM2 上端子',
    '③ 负载段：KM1 主触点（U-V-W 顺相序）/ KM2 主触点（L1/L3 对调）→ 热继 FR → 端子排 → 电机',
    '④ 二次回路：正/反转按钮 → 互锁常闭触点 → 线圈；N 接零排、PE 接地排'][step];
  toast(msg, 'ok', 4200);
}

/* 正反转操作流（本变体核心） */
function pressFwd() {
  if (!livePath()) { setAlarm('主回路未送电：先合总断路器与漏电保护器'); return; }
  if (sim.thermalTripped) { setAlarm('热继电器已动作（过载），先复位再启动'); return; }
  if (sim.km2) {
    if (sim.interlockOk) {
      setAlarm('互锁生效：KM2 在吸合，正转回路被 KM2 常闭辅助触点切断——先按「停止」');
      return;
    }
    // 互锁失效分支：KM1/KM2 同时吸合 → 相间短路
    sim.km1 = true;
    shortCircuit();
    return;
  }
  sim.km1 = true;
  sim.motorDir = 1;
  clearFault();
  toast('KM1 吸合：电机正转（相序 U-V-W）', 'ok');
}
function pressRev() {
  if (!livePath()) { setAlarm('主回路未送电：先合总断路器与漏电保护器'); return; }
  if (sim.thermalTripped) { setAlarm('热继电器已动作（过载），先复位再启动'); return; }
  if (sim.km1) {
    if (sim.interlockOk) {
      setAlarm('互锁生效：KM1 在吸合，反转回路被 KM1 常闭辅助触点切断——先按「停止」');
      return;
    }
    sim.km2 = true;
    shortCircuit();
    return;
  }
  sim.km2 = true;
  sim.motorDir = -1;
  clearFault();
  toast('KM2 吸合：电机反转（L1/L3 对调，相序反）', 'ok');
}
function pressStop() {
  if (!sim.km1 && !sim.km2) { toast('电机已在停止状态'); return; }
  sim.km1 = sim.km2 = false;
  sim.motorDir = 0;
  toast('已停止：接触器释放，电机失电停转', 'ok');
}
/* 互锁失效→相间短路（告警动画：闪光 + 全跳闸 + 红灯） */
function shortCircuit() {
  sim.scFlash = 1.2;
  sim.km1 = sim.km2 = false;
  sim.motorDir = 0;
  sim.mainTripped = true;
  sim.mainOn = false;
  setAlarm('相间短路！互锁失效时 KM1/KM2 同时吸合，L1 与 L3 经两接触器短接——总断路器瞬时跳闸');
}
function thermalReset() {
  if (!sim.thermalTripped) { toast('热继电器未动作'); return; }
  sim.thermalTripped = false;
  sim.overloadT = 0;
  clearFault();
  toast('热继电器已复位：可重新启动电机', 'ok');
}

/* 每帧物理：热继过载累积动作 / 漏电瞬时跳闸 / 短路闪光衰减 / 电机转向 */
const THERMAL_SET = 8.5; // 热继整定电流 A（电机 2.2kW 额定 ~4.1A 的 2 倍左右教学值）
function stepSim(dt) {
  if (motorRunning()) {
    const I = calcI();
    if (I > THERMAL_SET) {
      sim.overloadT += dt;
      if (sim.overloadT > 3.0) {
        sim.thermalTripped = true;
        sim.km1 = sim.km2 = false;
        sim.motorDir = 0;
        setAlarm(`热继电器动作：电机电流 ${I.toFixed(1)} A 超过整定值 ${THERMAL_SET} A，FR 断开控制回路，接触器释放`);
        sim.overloadT = 0;
      }
    } else sim.overloadT = Math.max(0, sim.overloadT - dt * 1.5);
    if (P.leakMa > calcRcdMa() && !sim.rcdTripped) {
      sim.rcdTripped = true;
      sim.km1 = sim.km2 = false;
      sim.motorDir = 0;
      setAlarm(`漏电动作：漏电电流 ${P.leakMa} mA 超过额定动作电流 ${calcRcdMa()} mA，漏电保护器瞬间跳闸`);
    }
  } else sim.overloadT = 0;
  // 相间短路闪光动画（闪两下衰减）
  if (sim.scFlash > 0) {
    sim.scFlash -= dt;
    scLight.intensity = Math.max(0, Math.sin(sim.scFlash * 40) * 90 * sim.scFlash);
  } else scLight.intensity = 0;
  // 电机转向视觉
  const wTarget = motorRunning() ? sim.motorDir * 9 : 0;
  sim.motorW += (wTarget - sim.motorW) * Math.min(1, dt * 2.0);
  if (motorFan) motorFan.rotation.x += sim.motorW * dt;
  if (motorArrow) {
    motorArrow.visible = sim.motorDir !== 0;
    motorArrow.scale.x = sim.motorDir;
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
  { q: '正反转控制中，KM1 与 KM2 绝对不允许同时吸合，原因是？', opts: ['线圈会烧毁', '两接触器把两相直接短接，造成相间短路', '电机会反转', '浪费电能'], correct: 1, why: 'KM1 与 KM2 同时吸合时，L1 与 L3 经两接触器主触点直接短接——相间短路电流极大，本页第 4 章互锁失效分支可看跳闸动画。' },
  { q: '接触器互锁（电气互锁）的实现方法是？', opts: ['把两只线圈并联', 'KM1 线圈回路串 KM2 常闭辅助触点、反之亦然', '两只接触器共用一个线圈', '用机械钥匙锁住'], correct: 1, why: '一只接触器吸合时，它的常闭辅助触点断开另一只的线圈回路——谁吸合谁就把对方锁死。与按钮联锁（复合按钮双常闭）配合更保险。' },
  { q: '三相异步电机改变旋转方向的方法是？', opts: ['调高电源电压', '对调任意两相电源相线', '三根相线全部对调', '改变电机频率'], correct: 1, why: '对调任意两相 → 旋转磁场反向 → 转子随之反转；三根全对调等于没换。KM2 主触点就是把 L1/L3 对调后接电机。' },
  { q: '热继电器在电机控制中的作用是？', opts: ['短路瞬时保护', '过载保护：电流长时间超整定值时断开控制回路', '漏电保护', '欠压保护'], correct: 1, why: '热继靠热元件受热弯曲推动触点，动作有延时——管过载；短路电流由断路器瞬时机构负责。两者分工不同，不能互相替代。' },
  { q: '热继电器动作跳闸后，正确的处理顺序是？', opts: ['直接复位再开机', '先查过载原因，处理后复位再启动', '把整定值调大再开机', '短接热继触点开机'], correct: 1, why: '热继动作说明电机长时间过载：先查明原因（负载卡滞/电压偏低/整定偏小），处理后复位再启动——短接触点等于拆掉过载保护。' },
  { q: '正转运行中要改反转，规范操作是？', opts: ['直接按反转按钮', '先按停止，等电机停稳后再按反转', '先拉总闸再换', '把电机接线对调'], correct: 1, why: '正转未停直接反接会产生大冲击电流与机械冲击。规范顺序：停止 → 等停稳 → 反转。互锁触点防短路，操作顺序防冲击。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '停电验电、漏保试验、选型配色都过关，可以持证上岗了。' : '回看第 5/6 章：送电测试与验电流程是电工保命的底线。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '电动机控制柜组成与安全',
  cam: { pos: [1.6, 6.4, 9.6], tgt: [0.4, 5.6, 0] },
  lesson: `<p>电动机控制柜 vs 配电箱：除主回路电器外，多了<b>两只接触器（KM1 正转 / KM2 反转）</b>和<b>热继电器 FR</b>，柜外右侧是<b>三相鼠笼电机</b>。点击模型认部件。</p>
<p>正反转的核心：<b>KM1 按 U-V-W 顺相序接电机；KM2 把 L1/L3 两相对调</b>——相序反、旋转磁场反、电机就反转。</p>
<p class="hl">安全底线：KM1 与 KM2 绝不允许同时吸合（相间短路）；开关柜门开着禁止合闸。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察控制柜与电机，点击部件看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['电机功率', 'pw', `${P.loadKw.toFixed(1)} kW`],
      ['电机电流 I', 'ii', `${calcI().toFixed(1)} A`],
      ['热继整定', 'ts', `${THERMAL_SET} A`],
      ['接触器', 'km', 'KM1+KM2 互锁'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '控制回路与接触器',
  cam: { pos: [-0.4, 6.6, 4.4], tgt: [-0.4, 6.3, 0] },
  lesson: `<p>接触器是<b>用控制回路远距离通断主回路</b>的电器：按钮给线圈供电 → 线圈得电吸合 → 主触点闭合电机转。</p>
<p>送电顺序：<b>关箱门 → 合总断路器 → 合漏电保护器 → 合控制回路断路器</b>。右栏按一遍（顺序错会被拒）。</p>
<p class="hl">线圈电压是控制电压（如 220V），主触点才是电机功率回路——别混。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', '控制柜 READY\n总闸:分  漏保:分  控制回路:分');
    lcd.id = 'gjLcd';
    const row = el('div', 'pn-row');
    const mkP = (label, fn) => {
      const b = el('button', 'gj-pbtn', label);
      b.type = 'button';
      b.addEventListener('click', () => { fn(); refreshLcd(); });
      return b;
    };
    row.append(mkP('合/分 总断路器', () => toggleMain()), mkP('合/分 漏保', () => toggleRcd()), mkP('合/分 控制回路', () => toggleBranch(0)), mkP('漏保试验', () => rcdTestPress()));
    wrap.append(lcd, row);
    c.appendChild(wrap);
    c.appendChild(mkHint('箱门开着合总闸会被拒——先「关箱门」再送电（联锁逻辑与真实柜一致）'));
    c.appendChild(mkBtn('开/关 箱门', () => toggleDoor()));
  },
  hud(box) {
    const c = hudCard([
      ['总闸', 'mn', sim.mainOn ? '合' : '分'],
      ['漏保', 'rc', sim.rcdOn ? '合' : '分'],
      ['控制回路', 'br', sim.brOn[0] ? '合' : '分'],
      ['箱门', 'dr', sim.doorOpen ? '开' : '关'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mn.innerHTML = sim.mainOn ? '<span class="ev-good">合</span>' : '分';
    c.rc.innerHTML = sim.rcdOn ? '<span class="ev-good">合</span>' : '分';
    c.br.innerHTML = sim.brOn[0] ? '<span class="ev-good">合</span>' : '分';
    c.dr.innerHTML = sim.doorOpen ? '<span class="ev-bad">开</span>' : '关';
  },
});

CHAPTERS.push({
  title: '正反转主回路与换相接线',
  cam: { pos: [1.2, 7.2, 5.2], tgt: [-0.2, 6.3, 0] },
  lesson: `<p>主回路走向：<b>总断路器 → 漏保 → KM1/KM2 上端 → 主触点 → 热继 FR → 端子排 → 电机</b>。</p>
<ul><li><b>KM1 出线</b>：L1→U、L2→V、L3→W（顺相序）→ 电机正转</li>
<li><b>KM2 出线</b>：<span class="hl">L1→W、L3→U 两相对调</span>→ 旋转磁场反向 → 电机反转</li>
<li>吸合哪只接触器，哪一束出线亮；另一束变淡（右栏布线演示分四步看全柜）</li></ul>
<p class="hl">换相只需要对调任意两相——对调三相转向不变。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('▶ 开始布线演示（四步）', () => wireDemoNext()));
    c.appendChild(mkBtn('复位演示', () => { sim.wireDemoStep = 0; setWireBundle(5); }));
    c.appendChild(mkBtn('看 KM1/KM2 特写', () => { flyTo([-0.2, 7.0, 3.0], [-0.2, 6.5, 0]); setPicked('km1'); }));
    c.appendChild(mkHint('KM2 出线束颜色与 KM1 交错（L3/L2/L1）——这就是换相'));
  },
  enter() { setWireBundle(4); },
  hud(box) {
    const c = hudCard([
      ['KM1 相序', 'p1', 'U-V-W（正）'],
      ['KM2 相序', 'p2', 'W-V-U（反）'],
      ['布线阶段', 'ws', `${sim.wireDemoStep}/4`],
      ['吸合回路', 'ac', sim.km1 ? 'KM1' : sim.km2 ? 'KM2' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ac.innerHTML = sim.km1 ? '<span class="ev-good">KM1（正转束亮）</span>' : sim.km2 ? '<span class="ev-good">KM2（反束亮）</span>' : '无';
  },
});

CHAPTERS.push({
  title: '互锁与按钮联锁（分支）',
  cam: { pos: [0.6, 6.9, 3.6], tgt: [-0.1, 6.4, 0] },
  lesson: `<p><b>接触器互锁</b>：KM1 线圈回路串一只 KM2 的常闭辅助触点、反之亦然——一只吸合时，另一只的回路被机械地切断，两只绝不可能同时吸合。</p>
<p><b>后果</b>：互锁失效时 KM1/KM2 同时吸合，L1 与 L3 经两接触器直接短接——<span class="hl">相间短路、总闸瞬时跳闸</span>。</p>
<p class="hl">分支练习：先按规范试「正转中按反转」被拦截；再关掉互锁演示同样操作——看短路告警动画。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '互锁正常：先启动正转，再按反转——会被常闭触点拦截。');
    cap.id = 'gjIlCap';
    const chips = mkChips([['on', '互锁正常（规范）'], ['off', '互锁失效（错误示范）']], 'on', (k) => {
      sim.interlockOk = k === 'on';
      const cap2 = $('gjIlCap');
      if (cap2) cap2.innerHTML = k === 'on'
        ? '互锁正常：先启动正转，再按反转——会被常闭触点拦截。'
        : '<b style="color:#c94b62">互锁已失效：此时正转中按反转将相间短路！</b>';
    });
    chips.id = 'gjIlChips';
    c.append(cap, chips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合总闸+漏保', () => { if (!sim.doorOpen) { if (!sim.mainOn) toggleMain(); if (!sim.rcdOn) toggleRcd(); } else setAlarm('箱门开着禁止合闸'); }),
      mkBtn('正转启动 KM1', () => pressFwd()),
      mkBtn('反转启动 KM2', () => pressRev()),
      mkBtn('停止', () => pressStop()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('互锁失效模式下操作会触发短路动画（闪光+总闸跳闸）——看完记得切回规范并合闸复位'));
  },
  enter() { setWireBundle(4); },
  hud(box) {
    const c = hudCard([
      ['互锁状态', 'il', sim.interlockOk ? '正常' : '失效'],
      ['KM1', 'k1', sim.km1 ? '吸合' : '释放'],
      ['KM2', 'k2', sim.km2 ? '吸合' : '释放'],
      ['总闸', 'mn', sim.mainOn ? '合' : '分'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.il.innerHTML = sim.interlockOk ? '<span class="ev-good">正常</span>' : '<span class="ev-bad">失效</span>';
    c.k1.innerHTML = sim.km1 ? '<span class="ev-good">吸合</span>' : '释放';
    c.k2.innerHTML = sim.km2 ? '<span class="ev-good">吸合</span>' : '释放';
  },
});

CHAPTERS.push({
  title: '正转→停→反转操作流',
  cam: { pos: [2.2, 6.6, 6.6], tgt: [1.4, 5.4, 0] },
  lesson: `<p>正反转的标准操作顺序：<b>正转启动 → 按停止 → 等电机停稳 → 反转启动</b>。<span class="hl">不允许正转未停直接切反转</span>——冲击电流会打跳热继甚至齿轮箱（工艺设备侧）。</p>
<p>右侧三只按钮走一遍完整操作流：看电机风扇转向（绿色箭头=正转、橙色=反转）与运行灯。</p>`,
  mount(c) {
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) toggleMain(); if (!sim.rcdOn) toggleRcd(); if (!sim.brOn[0]) toggleBranch(0); }),
      mkBtn('正转启动', () => pressFwd(), true),
      mkBtn('停止', () => pressStop()),
      mkBtn('反转启动', () => pressRev()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('完整流程：合闸送电 → 正转 → 停止 → 反转 → 停止。转向箭头会换方向'));
  },
  enter() { setWireBundle(4); },
  hud(box) {
    const c = hudCard([
      ['电机状态', 'ms', sim.motorDir === 1 ? '正转' : sim.motorDir === -1 ? '反转' : '停止'],
      ['转向箭头', 'ar', sim.motorDir === 1 ? '→ 正' : sim.motorDir === -1 ? '← 反' : '—'],
      ['接触器', 'km', sim.km1 ? 'KM1' : sim.km2 ? 'KM2' : '释放'],
      ['运行灯', 'rl', motorRunning() ? '亮' : '灭'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ms.innerHTML = sim.motorDir === 1 ? '<span class="ev-good">正转</span>' : sim.motorDir === -1 ? '<span class="ev-good">反转</span>' : '停止';
    c.rl.innerHTML = motorRunning() ? '<span class="ev-good">亮</span>' : '灭';
  },
});

CHAPTERS.push({
  title: '热继电器过载保护联动',
  cam: { pos: [1.4, 6.8, 4.6], tgt: [0.9, 6.3, 0] },
  lesson: `<p><b>热继电器 FR</b> 是电机的过载保护：电流长时间超过整定值（本柜 ${THERMAL_SET} A），热元件弯曲推动触点<b>断开控制回路</b>，接触器释放电机停转。</p>
<ul><li>拉「电机负载功率」滑块：I = P/(220V×cosφ)，超过整定值持续 ~3 秒 → FR 动作停机</li>
<li>FR 动作后需按「热继复位」才能再启动——先查过载原因再复位</li>
<li>注意：FR 管<b>过载</b>不管<b>短路</b>——短路由断路器瞬时保护负责</li></ul>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '电机负载功率', min: 0.5, max: 6, step: 0.1, value: P.loadKw, unit: ' kW', fmt: (v) => v.toFixed(1), onInput: (v) => { P.loadKw = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合闸送电', () => { if (sim.doorOpen) toggleDoor(); if (!sim.mainOn) toggleMain(); if (!sim.rcdOn) toggleRcd(); if (!sim.brOn[0]) toggleBranch(0); }),
      mkBtn('正转启动', () => pressFwd()),
      mkBtn('热继复位', () => thermalReset()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('功率拉到 3kW 以上（I≈15A > 8.5A 整定）→ 正转启动 → 约 3 秒热继动作停机'));
  },
  enter() { setWireBundle(4); },
  hud(box) {
    const c = hudCard([
      ['电机电流 I', 'ii', `${calcI().toFixed(1)} A`],
      ['热继整定', 'ts', `${THERMAL_SET} A`],
      ['过载累积', 'ol', `${Math.min(100, Math.round((sim.overloadT / 3.0) * 100))}%`],
      ['热继状态', 'th', sim.thermalTripped ? '已动作' : '正常'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const I = calcI();
    c.ii.innerHTML = `${I.toFixed(1)} A${I > THERMAL_SET ? ' <span class="ev-bad">超整定</span>' : ''}`;
    c.th.innerHTML = sim.thermalTripped ? '<span class="ev-bad">已动作</span>' : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2.6, 7.6, 12], tgt: [0.6, 5.4, 0] },
  lesson: `<p>电机控制柜安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>开关柜门开着<b>禁止合闸</b>送电</div>
<div>停机检修<b>先断电验电</b>、挂牌后操作</div>
<div>KM1/KM2 <b>互锁触点必须接入</b>，严禁短接</div>
<div>正反转切换<b>必须先停机</b>，防冲击</div>
<div>热继动作后<b>先查过载原因</b>再复位</div>
<div>电机接线盒盖板齐全，<b>PE 可靠连接</b></div>
<div>相序标识清晰，<b>换相作业后试转确认</b></div>
<div>运转中禁止触碰旋转部件与风扇</div>
<div>二次回路接线<b>线号齐全</b>，图纸一致</div>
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

function resetAll() {
  sim.mainOn = false; sim.rcdOn = false; sim.brOn = [true];
  sim.mainTripped = false; sim.rcdTripped = false;
  sim.km1 = sim.km2 = false;
  sim.motorDir = 0; sim.motorW = 0;
  sim.interlockOk = true;
  sim.thermalTripped = false;
  sim.overloadT = 0; sim.scFlash = 0;
  sim.doorOpen = false; sim.doorTarget = 0;
  sim.wireDemoStep = 0;
  clearFault();
  Object.assign(P, { loadKw: 2.2, inKey: 'C25', rcdKey: '30', leakMa: 0 });
  setWireBundle(4);
  if (penGroup) { penGroup.position.set(3.0, 5.3, -0.55); penGlow = false; }
  closeQuiz();
  const bx = $('gjEval');
  if (bx) bx.remove();
  toast('已重置：控制柜断电、接触器释放、互锁恢复、参数复位', 'ok');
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
    const key = 'edulab-gjmr-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'breaker-near', 'rcd-near', 'terminal-near', 'door-open'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  // 本变体教学对象在柜内：still 一律开门（含 door-open 视角原生开门）
  sim.doorOpen = true; sim.doorTarget = -1.9; sim.doorAngle = -1.9;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2 || i === 3 || i === 4 || i === 5) { // 主回路/互锁/操作流/热继章：送电+预置运行态
      sim.doorClosed = true;
      sim.mainOn = true; sim.rcdOn = true; sim.brOn = [true];
      if (i === 4 || i === 5) { sim.km1 = true; sim.motorDir = 1; }
      if (i === 3) { sim.km1 = true; sim.motorDir = 1; sim.interlockOk = false; }
    }
    if (i === 3) { sim.km1 = false; sim.km2 = true; sim.motorDir = -1; } // 互锁章定格反转吸合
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

window.__gjMotorReversing = {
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
  pressFwd, pressRev, pressStop, thermalReset,
  setInterlock: (ok) => { sim.interlockOk = !!ok; },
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
      km1: sim.km1, km2: sim.km2, motorDir: sim.motorDir, interlockOk: sim.interlockOk, thermalTripped: sim.thermalTripped,
      motorI: +calcI().toFixed(1),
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
  window.__gjMotorReversing.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-motor-reversing] boot failed:', err);
}
