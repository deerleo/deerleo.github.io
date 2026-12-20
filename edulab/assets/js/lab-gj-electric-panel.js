/* EduLab · 工匠学院 lab-gj-electric-panel.js — 低压配电与安全用电三维互动实训（电工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《电工国家职业技能标准》（2018 年版）职业编码 6-31-01-03（人社部颁布）。
     页面只标注标准名称与编码作培训依据，不标注具体条目号；术语（断路器/漏电保护器/
     接触器/热继电器/接线端子/线槽/验电 等）与标准用语一致。
   教学核心：模数化低压电器实装布局（DZ47 断路器×4 / 漏电保护器 / 接触器 / 热继电器 /
     端子排 / 零排 / 地排 / 线槽），TubeGeometry 布线，过载与漏电跳闸演示，验电流程分支。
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
  br:      [{ x: -0.34 }, { x: -0.10 }, { x: 0.14 }], // 分支断路器 ×3（1 模数）
  contactor: { x: 0.55, w: 0.47 },  // 接触器
  thermal: { x: 1.05, w: 0.35 },    // 热继电器
  terminal: { x: -1.2, w: 1.3 },    // 接线端子排
  nBar:    { x: 0.05, w: 0.9 },     // 零排
  peBar:   { x: 1.15, w: 0.9 },     // 地排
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
  { key: 'cabinet', name: '配电箱箱体', anchor: [1.9, 3.4, 0.5], desc: '箱体保护带电部件并提供防护等级；箱体应可靠接地（PE 连接），门盖完整方可送电。' },
  { key: 'door', name: '箱门（带观察窗）', anchor: [0.5, 7.3, 1.1], desc: '箱门开启状态禁止合闸送电；观察窗可在不开门时巡视指示灯与手柄位置。' },
  { key: 'main', name: '总断路器（3P）', anchor: [-1.45, 7.3, 0.5], desc: '电源总开关，过载/短路时自动跳闸切断电源；合闸前必须关好箱门。' },
  { key: 'rcd', name: '漏电保护器', anchor: [-0.83, 7.3, 0.5], desc: '检测漏电电流，超过额定动作电流（如 30mA）迅速动作切断电源；每月按试验按钮试跳一次。' },
  { key: 'branch', name: '分支断路器 ×3', anchor: [-0.1, 7.3, 0.5], desc: '分路保护，按回路负载电流选择额定规格；检修对应回路时单独分闸。' },
  { key: 'contactor', name: '交流接触器', anchor: [0.55, 7.3, 0.5], desc: '用控制回路远距离频繁接通/分断主回路的开关电器，线圈得电吸合带动主触点。' },
  { key: 'thermal', name: '热继电器', anchor: [1.05, 7.2, 0.5], desc: '过载保护电器：电流长时间超过整定值时热元件动作，断开控制回路使接触器释放。' },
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

  /* —— 分支断路器 ×3（1 模数） —— */
  const brG = partGroup('branch');
  LAYOUT.br.forEach((b, i) => buildMcb(brG, b.x, MODULE_W, 'br' + i, 1));

  /* —— 接触器 —— */
  const ctG = partGroup('contactor');
  const cx = LAYOUT.contactor.x, cy = RAIL1_Y;
  ctG.add(mesh(box(LAYOUT.contactor.w, DEV_H, 0.62), CM.contactor(), { p: [cx, cy, DEV_Z + 0.1], cast: true }));
  ctG.add(mesh(box(LAYOUT.contactor.w - 0.08, 0.5, 0.1), stdMat(0x23282e, 0.6, 0.2), { p: [cx, cy + 0.12, DEV_Z + 0.42] }));
  // 顶部主触点接线柱 ×3 + 底部线圈端子
  ctG.add(bakedMesh([
    [box(0.07, 0.1, 0.09), cx - 0.13, cy + 0.48, DEV_Z + 0.36],
    [box(0.07, 0.1, 0.09), cx, cy + 0.48, DEV_Z + 0.36],
    [box(0.07, 0.1, 0.09), cx + 0.13, cy + 0.48, DEV_Z + 0.36],
    [box(0.06, 0.09, 0.08), cx - 0.16, cy - 0.36, DEV_Z + 0.36],
    [box(0.06, 0.09, 0.08), cx + 0.16, cy - 0.36, DEV_Z + 0.36],
  ], CM.screw()));

  /* —— 热继电器 —— */
  const thG = partGroup('thermal');
  const tx = LAYOUT.thermal.x;
  thG.add(mesh(box(LAYOUT.thermal.w, DEV_H * 0.72, 0.5), CM.thermal(), { p: [tx, cy - 0.08, DEV_Z + 0.06], cast: true }));
  thG.add(mesh(cyl(0.075, 0.075, 0.07, 18), CM.thermalKnob(), { p: [tx + 0.08, cy + 0.2, DEV_Z + 0.32], r: [Math.PI / 2, 0, 0] }));
  thG.add(mesh(box(0.12, 0.1, 0.06), CM.seam(), { p: [tx - 0.09, cy + 0.2, DEV_Z + 0.3] }));
  thG.add(bakedMesh([
    [box(0.06, 0.09, 0.08), tx - 0.1, cy - 0.32, DEV_Z + 0.3],
    [box(0.06, 0.09, 0.08), tx + 0.1, cy - 0.32, DEV_Z + 0.3],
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
  // 进线：L1/L2/L3 从箱顶进线孔入总断路器上端子；N 沿左线槽下行至零排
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
  mainOn: false, rcdOn: false, brOn: [false, false, false],
  mainTripped: false, rcdTripped: false, fault: null,
  powered: false,
  overloadT: 0,
  wireDemoStep: 0,
  lastAlarm: null,
};

const calcI = () => (P.loadKw * 1000) / (U_PH * COS_PHI);
const calcIn = () => BREAKER_RATINGS.find((r) => r.key === P.inKey).amp;
const calcRcdMa = () => RCD_SETTINGS.find((r) => r.key === P.rcdKey).ma;
const livePath = () => sim.mainOn && sim.rcdOn && sim.brOn.some(Boolean);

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

/* 布线演示（分四步点亮导线组） */
function wireDemoNext() {
  const step = sim.wireDemoStep + 1;
  if (step > 4) { sim.wireDemoStep = 0; setWireBundle(0); toast('布线演示已复位，可重新开始'); return; }
  sim.wireDemoStep = step;
  setWireBundle(step === 1 ? 1 : step === 2 ? 2 : step === 3 ? 4 : 5);
  const msg = ['', '① 进线段：三相 L1/L2/L3 + N 从箱顶进线孔引入总断路器上端子',
    '② 主配段：总断路器下端子跨接至漏电保护器，再分配到各分支断路器',
    '③ 负载段：分支→接触器→热继电器→接线端子排，负载回路成形',
    '④ N/PE 段：工作零线接零排，保护线接地排——N 与 PE 严禁混接'][step];
  toast(msg, 'ok', 4200);
}

/* 每帧物理：过载累积跳闸 / 漏电瞬时跳闸 */
function stepSim(dt) {
  if (livePath()) {
    const I = calcI(), In = calcIn();
    if (I > In) {
      sim.overloadT += dt;
      if (sim.overloadT > 2.5) {
        sim.mainTripped = true;
        sim.mainOn = false;
        setAlarm(`过载跳闸：负载电流 ${I.toFixed(1)} A 超过断路器额定 ${In} A，总断路器动作`);
        sim.overloadT = 0;
      }
    } else sim.overloadT = Math.max(0, sim.overloadT - dt * 2);
    if (P.leakMa > calcRcdMa() && !sim.rcdTripped) {
      sim.rcdTripped = true;
      setAlarm(`漏电动作：漏电电流 ${P.leakMa} mA 超过额定动作电流 ${calcRcdMa()} mA，漏电保护器瞬间跳闸`);
    }
  } else sim.overloadT = 0;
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
  { q: '停电检修的正确操作顺序是？', opts: ['先操作再断电', '断开电源→验电确认无电→挂牌→检修', '断电后直接上手修', '戴绝缘手套就可以带电修'], correct: 1, why: '停电、验电、挂标示牌是保证安全的技术措施，顺序不可颠倒——先验电确认无电才能触碰导体。' },
  { q: '漏电保护器安装后应如何日常检验？', opts: ['不用检验', '每月按一次试验按钮试跳', '每年拆开清洗', '跳闸了再检查'], correct: 1, why: '每月按试验按钮试跳一次，验证漏电保护器本身能否可靠动作；失效必须更换。' },
  { q: '负载计算电流约 25 A，分支断路器额定应选？', opts: ['C16（16A）', 'C20（20A）', 'C32（32A）', 'C63（63A）'], correct: 2, why: '断路器额定电流应大于负载计算电流并留裕量：C20 会在 25A 下过载跳闸，C63 起不到保护作用，C32 合适。' },
  { q: '保护接地线（PE）的颜色标识是？', opts: ['淡蓝色', '黄绿双色', '黑色', '红色'], correct: 1, why: 'PE 线必须黄绿双色，N（中性）线为淡蓝色——颜色就是安全语言，严禁混用混接。' },
  { q: '验电时低压验电笔氖泡发光，说明？', opts: ['笔快没电了', '导体带电，禁止触碰', '天气潮湿', '接触不良'], correct: 1, why: '氖泡发光即导体带电——这正是"先验电再操作"能救命的原因。' },
  { q: '发现有人触电，第一步应该？', opts: ['立即徒手把人拉开', '先断开电源或用干燥绝缘物挑开电线', '泼水救火一样泼醒他', '等专业人员来再说'], correct: 1, why: '严禁徒手拉拽触电者（救护人也会触电）。第一步是断开电源，或用干燥绝缘物使触电者脱离电源，再施行急救。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '停电验电、漏保试验、选型配色都过关，可以持证上岗了。' : '回看第 5/6 章：通电测试与验电流程是电工的生命线。'}</p></div>`;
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
  title: '配电箱结构与部件',
  cam: { pos: [0, 5.6, 10], tgt: [0, 5.3, 0] },
  lesson: `<p>低压配电箱把电源"分而治之"：<b>进线 → 总断路器 → 漏电保护器 → 分支断路器 → 各回路</b>，末端配接触器/热继电器做电机控制，端子排/零排/地排完成导线转接与保护汇流。</p>
<p>点击箱内任意器件看名称与功能；「模型标签」一键标注全部。<span class="hl">箱门开启时严禁合闸送电</span>——试试点「箱门 开/关」。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察整箱布局，点击器件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('箱门 开/关', () => toggleDoor()));
  },
  hud(box) {
    const c = hudCard([
      ['箱门状态', 'dr', '已关'],
      ['总断路器', 'mn', '分闸'],
      ['漏电保护器', 'rc', '分闸'],
      ['分支回路', 'brs', '0/3 合闸'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dr.innerHTML = sim.doorOpen ? '<span class="ev-bad">开启（禁止送电）</span>' : '已关';
    c.mn.innerHTML = sim.mainOn ? '<span class="ev-good">合闸</span>' : '分闸';
    c.rc.innerHTML = sim.rcdOn ? '<span class="ev-good">合闸</span>' : '分闸';
    c.brs.textContent = `${sim.brOn.filter(Boolean).length}/3 合闸`;
  },
});

CHAPTERS.push({
  title: '低压电器认知',
  cam: { pos: [-1.1, 6.9, 4.2], tgt: [-0.6, 6.5, 0] },
  lesson: `<p>四种核心低压电器：<b>断路器</b>（过载/短路保护，手动通断）、<b>漏电保护器</b>（漏电 30mA 级瞬时动作）、<b>接触器</b>（远距离频繁通断主回路）、<b>热继电器</b>（过载保护，动作于控制回路）。</p>
<p>下面器件卡可逐一飞到特写。认识手柄方向：<span class="hl">上=合闸(ON)、下=分闸(OFF)</span>。</p>`,
  mount(c) {
    const wrap = el('div', 'mat-chips');
    const items = [
      ['main', '总断路器'], ['rcd', '漏电保护器'], ['branch', '分支断路器'], ['contactor', '接触器'], ['thermal', '热继电器'], ['terminal', '端子排'],
    ];
    const cams = {
      main: { pos: [-0.6, 7.1, 2.2], tgt: [-1.5, 6.6, -0.2] },
      rcd: { pos: [-0.3, 7.3, 2.3], tgt: [-0.83, 6.55, 0] },
      branch: { pos: [0.3, 7.3, 2.2], tgt: [-0.1, 6.55, 0] },
      contactor: { pos: [1.0, 7.3, 2.2], tgt: [0.55, 6.55, 0] },
      thermal: { pos: [1.5, 7.2, 2.2], tgt: [1.05, 6.5, 0] },
      terminal: { pos: [-0.3, 5.3, 2.3], tgt: [-1.2, 4.6, 0] },
    };
    items.forEach(([key, label]) => {
      const b = el('button', 'mat-chip', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        [...wrap.children].forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        flyTo(cams[key].pos, cams[key].tgt);
        setPicked(key);
      });
      wrap.appendChild(b);
    });
    c.appendChild(wrap);
    c.appendChild(mkHint('点器件名 → 相机飞到特写并高亮；右下信息卡有功能讲解'));
  },
  hud(box) {
    const c = hudCard([
      ['当前高亮', 'pk', '（点击上方器件名）'],
      ['手柄方向', 'lv', '上=合 下=分'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pk.textContent = pickedKey && partByKey[pickedKey] ? partByKey[pickedKey].name : '（点击上方器件名）';
  },
});

CHAPTERS.push({
  title: '一次接线原理',
  cam: { pos: [0, 7.0, 8.4], tgt: [0, 5.6, 0] },
  lesson: `<p>一次接线走向：<b>进线(L1/L2/L3/N) → 总断路器 → 漏电保护器 → 分支 → 接触器 → 热继 → 端子排</b>；<span class="hl">N 线接零排、PE 线接地排，N 与 PE 严禁混接</span>。</p>
<p>线色规范：L1 <b style="color:#d8b23a">黄</b> · L2 <b style="color:#3f9a4f">绿</b> · L3 <b style="color:#c94438">红</b> · N <b style="color:#5a86d8">淡蓝</b> · PE <b>黄绿双色</b>。</p>`,
  mount(c) {
    const wrap = el('div', 'mat-chips');
    const segs = [['in', '进线段'], ['mainrcd', '主配段'], ['dist', '分配段'], ['load', '负载段'], ['npe', 'N/PE 段']];
    segs.forEach(([key, label], i) => {
      const b = el('button', 'mat-chip', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        setWireBundle(i + 1);
        toast(`已单显：${label}（导线组 ${i + 1}/5）`, 'ok');
      });
      wrap.appendChild(b);
    });
    c.appendChild(wrap);
    c.appendChild(mkBtn('显示全部', () => setWireBundle(5)));
    c.appendChild(mkHint('点段名 → 只显示该段导线，看清走向；「显示全部」恢复'));
  },
  hud(box) {
    const c = hudCard([
      ['进线', 'in2', 'L1/L2/L3/N 三相四线'],
      ['N 线色', 'nc', '淡蓝'],
      ['PE 线色', 'pc', '黄绿双色'],
      ['N·PE 混接', 'mix', '<span class="ev-bad">严禁</span>'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '布线工艺实训',
  cam: { pos: [1.2, 5.4, 4.2], tgt: [-1.7, 5.0, 0] },
  lesson: `<p>箱内布线工艺要点：<b>①导线入槽</b>——线槽容量留 20% 余量；<b>②横平竖直</b>——层叠有序不飞线；<b>③端子压接</b>——剥线长度适中、压接牢固不露铜；<b>④线号管</b>——每根线两端套线号，与图纸一致。</p>
<p>右侧「布线演示」分四步点亮导线组，观察每段的走向与拐弯半径。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('▶ 开始布线演示（四步）', () => wireDemoNext()));
    c.appendChild(mkBtn('复位演示', () => { sim.wireDemoStep = 0; setWireBundle(5); }));
    c.appendChild(mkHint('再看一遍线槽：进出线都从梳齿口出，盖板可开——这就是"横平竖直"的骨架'));
  },
  hud(box) {
    const c = hudCard([
      ['布线阶段', 'ws', `${sim.wireDemoStep}/4`],
      ['槽内余量', 'sp', '≥ 20%'],
      ['线号管', 'wt', '两端齐套'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) { c.ws.textContent = `${sim.wireDemoStep}/4`; },
});

CHAPTERS.push({
  title: '通电测试与故障排查',
  cam: { pos: [0.3, 6.2, 4.6], tgt: [-0.5, 6.1, 0] },
  lesson: `<p>送电测试流程：<b>关箱门 → 合总断路器 → 合漏保 → 合分支 → 加负载</b>。右栏可调：</p>
<ul><li><b>负载功率</b> → 电流 I = P / (220V × cosφ)，观察读数变化</li>
<li><b>断路器额定</b>：I 超过额定持续 ~2.5s → <span class="hl">过载跳闸演示</span></li>
<li><b>漏保动作电流</b>（30/100/300mA）+ <b>漏电电流</b>滑块 → 超定值瞬间跳闸</li>
<li><b>试验按钮</b>：每月一按，验证漏保本体可靠</li></ul>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '负载功率 P', min: 0.5, max: 10, step: 0.5, value: P.loadKw, unit: ' kW', fmt: (v) => v.toFixed(1), onInput: (v) => { P.loadKw = v; } }));
    c.appendChild(el('div', 'ctl-sep'));
    const inChips = mkChips(BREAKER_RATINGS.map((r) => [r.key, r.label]), P.inKey, (k) => { P.inKey = k; clearFault(); });
    c.appendChild(mkHint('断路器额定选型', false));
    c.appendChild(inChips);
    const rcdChips = mkChips(RCD_SETTINGS.map((r) => [r.key, r.label]), P.rcdKey, (k) => { P.rcdKey = k; clearFault(); });
    c.appendChild(mkHint('漏保额定动作电流', false));
    c.appendChild(rcdChips);
    c.appendChild(mkSlider({ label: '模拟漏电电流', min: 0, max: 120, step: 5, value: P.leakMa, unit: ' mA', onInput: (v) => { P.leakMa = v; } }));
    c.appendChild(el('div', 'ctl-sep'));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('合/分 总断路器', () => toggleMain()),
      mkBtn('合/分 漏保', () => toggleRcd()),
      mkBtn('合/分 支路1', () => toggleBranch(0)),
      mkBtn('漏保试验按钮', () => rcdTestPress()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('试一下：P 拉到 6kW、额定选 C20 → 约 30A 过载，看 2.5s 后跳闸'));
  },
  hud(box) {
    const c = hudCard([
      ['负载电流 I', 'ii', '—'],
      ['断路器额定', 'in', '—'],
      ['过载累积', 'ol', '0%'],
      ['漏电电流/定值', 'lk', '—'],
      ['回路状态', 'st', '停电'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const I = calcI(), In = calcIn();
    c.ii.innerHTML = `${I.toFixed(1)} A${I > In ? ' <span class="ev-bad">超载</span>' : ''}`;
    c.in.textContent = `${In} A`;
    c.ol.textContent = `${Math.min(100, Math.round((sim.overloadT / 2.5) * 100))}%`;
    c.lk.textContent = `${P.leakMa} / ${calcRcdMa()} mA`;
    c.st.innerHTML = sim.rcdTripped ? '<span class="ev-bad">漏保跳闸</span>' : sim.mainTripped ? '<span class="ev-bad">过载跳闸</span>' : livePath() ? '<span class="ev-good">带电运行</span>' : '停电';
  },
});

CHAPTERS.push({
  title: '安全操作与验电',
  cam: { pos: [-2.9, 5.2, 5.6], tgt: [-0.7, 4.8, 0] },
  lesson: `<p>停电检修铁三角：<b>①断开电源（分闸）→ ②验电确认无电 → ③挂牌后操作</b>。<span class="hl">跳过验电直接操作 = 赌命</span>——如果回路还带电，起弧就在眼前。</p>
<p>下面分支体验：先按规范走一遍；再故意跳步看告警。验电笔在箱体右侧挂钩上。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按顺序：①分闸断电 → ②取笔验电 → ③挂牌操作。也可以故意先点「跳过验电直接操作」。');
    const steps = el('div', 'gj-steps');
    const mkStep = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => safetyStep(key, b));
      steps.appendChild(b);
      return b;
    };
    const s1 = mkStep('① 分闸断电', 'off');
    const skip = mkStep('跳过验电·直接操作（错误示范）', 'skip');
    const s2 = mkStep('② 取笔验电', 'test');
    const s3 = mkStep('③ 挂牌操作', 'work');
    function safetyStep(key, btn) {
      if (key === 'off') {
        if (sim.mainOn || sim.rcdOn || sim.brOn.some(Boolean)) {
          sim.mainOn = false; sim.rcdOn = false; sim.brOn = [false, false, false];
          clearFault();
          btn.classList.add('done');
          cap.textContent = '总断路器/漏保/分支全部分闸。下一步「取笔验电」确认无电。';
        } else { clearFault(); cap.textContent = '回路已是分闸状态。'; btn.classList.add('done'); }
      } else if (key === 'skip') {
        penGlow = energizeShell();
        if (penGlow) {
          setAlarm('电弧告警：回路带电直接操作，接线端子起弧！正确做法是先分闸、验电');
          cap.innerHTML = '<b style="color:#c96b62">告警：带电操作起弧！</b>验电笔在端子排上氖泡发亮——这就是跳过验电的后果。';
        } else {
          cap.innerHTML = '<b style="color:#c96b62">这次侥幸没起弧（回路恰好停电）。</b>但停电状态随时可能被恢复送电——不验电就操作是拿命赌博。';
        }
      } else if (key === 'test') {
        penGlow = energizeShell();
        penGroup.position.set(-1.0, 5.2, 1.2);
        penGroup.rotation.set(0, 0, 1.2);
        if (penGlow) {
          cap.innerHTML = '<b style="color:#c96b62">验电笔亮：导体带电！</b>禁止操作——回到①分闸断电。';
        } else {
          clearFault();
          btn.classList.add('done');
          cap.textContent = '验电笔氖泡不亮：确认无电。继续「挂牌操作」。';
        }
      } else if (key === 'work') {
        if (!s2.classList.contains('done')) { toast('验电没做完就操作？流程没走完', 'warn'); return; }
        s3.classList.add('done');
        penGroup.position.set(3.4, 5.2, 0.5);
        penGroup.rotation.set(0, 0, -0.5);
        penGlow = false;
        cap.innerHTML = '<b style="color:#3fa96f">验电通过、标示牌挂好，可以安全操作。</b>恢复送电前清点工具、摘牌。';
      }
    }
    c.append(cap, steps, mkHint('验电笔尖的氖泡：亮=带电，不亮=无电。它就是电工的"探雷器"'));
  },
  hud(box) {
    const c = hudCard([
      ['回路带电', 'lv', '—'],
      ['验电笔', 'pn', '挂位'],
      ['标示牌', 'sg', '未挂'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lv.innerHTML = energizeShell() ? '<span class="ev-bad">带电</span>' : '无电';
    c.pn.textContent = penGlow ? '<span class="ev-bad">发光·带电!</span>' : '静默';
    c.pn.innerHTML = penGlow ? '<span class="ev-bad">发光·带电!</span>' : '静默';
    c.sg.textContent = '按流程';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [0, 6, 11], tgt: [0, 5.3, 0] },
  lesson: `<p>低压电工安全十条（对应标准「安全知识」要求）：</p>
<div class="gj-safe">
<div>停电检修：<b>断电→验电→挂牌</b>，顺序不可乱</div>
<div><b>箱门开启禁止合闸</b>送电</div>
<div>漏保<b>每月按试验按钮</b>试跳一次</div>
<div>N 淡蓝、PE 黄绿，<b>严禁混接混用</b></div>
<div>断路器额定按负载电流<b>选型留裕量</b></div>
<div>带电作业须专人监护，<b>禁止单人操作</b></div>
<div>验电笔<b>先在有电处试验</b>好坏再使用</div>
<div>触电急救<b>先断电源</b>，严禁徒手拉拽</div>
<div>线槽出线口<b>平滑不伤绝缘</b>，压接牢固</div>
<div>工作结束<b>清点工具、摘牌、恢复送电</b></div>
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

/* ============================== 顶栏工具与快捷键 ============================== */

function resetAll() {
  sim.doorOpen = false; sim.doorTarget = 0;
  sim.mainOn = false; sim.rcdOn = false; sim.brOn = [false, false, false];
  sim.mainTripped = false; sim.rcdTripped = false;
  clearFault();
  Object.assign(P, { loadKw: 2.0, inKey: 'C25', rcdKey: '30', leakMa: 0 });
  sim.wireDemoStep = 0;
  setWireBundle(5);
  penGlow = false;
  penGroup.position.set(3.4, 5.2, 0.5);
  penGroup.rotation.set(0, 0, -0.5);
  closeQuiz();
  toast('已重置：回路分闸、参数复位', 'ok');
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
    const key = 'edulab-gjep-acc-' + acc.dataset.acc;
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
  // still 默认开门展示内部；外观类视角保留关门
  const closedViews = ['left', 'right', 'top', 'far'];
  if (!closedViews.includes(SHOT)) { sim.doorOpen = true; sim.doorTarget = -1.9; sim.doorAngle = -1.9; doorGroup.rotation.y = -1.9; }
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2 || i === 3) { setWireBundle(4); sim.wireDemoStep = 0; }
    if (i === 4) { // 通电测试章预置带电运行
      sim.doorAngle = 0; sim.doorTarget = 0;
      sim.mainOn = true; sim.rcdOn = true; sim.brOn[0] = true;
      P.loadKw = 3;
    }
    if (i === 5) { // 验电章预置验电笔在端子排
      sim.mainOn = false; sim.rcdOn = false; sim.brOn = [false, false, false];
      penGroup.position.set(-1.0, 5.2, 1.2);
      penGroup.rotation.set(0, 0, 1.2);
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

window.__gjElectricPanel = {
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
  window.__gjElectricPanel.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-electric-panel] boot failed:', err);
}
