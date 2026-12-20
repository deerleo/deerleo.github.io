/* EduLab · 工匠学院 lab-gj-cnc-lathe.js — 数控车床三维互动实训（数控车工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《车工国家职业技能标准》（2021 年版）职业编码 6-18-01-01（人社部颁布）。
     本页只引用标准名称与编码作培训依据，不标注具体条目号；术语与标准用语一致。
   结构约定：左栏章节大纲 / 中栏 3D 舞台（OrbitControls + 章节机位）/ 右栏三手风琴。
   教学核心：G 代码逐行解释执行 → 刀塔走刀 → 毛坯剖面（LatheGeometry）实时重建。
   尺寸依据：教学型数控车床公开样本参数（最大回转直径 φ360 等，教学基准）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学型数控车床基准（公开样本口径）
const SPEC = {
  swingDia: 360,      // 床身上最大回转直径 φ360
  speedMin: 200,      // 主轴变频无级 200~2000 r/min
  speedMax: 2000,
  motorKw: 7.5,       // 主电机 7.5 kW
  noseR: 0.4,         // 刀尖圆弧半径 0.4 mm（Ra 估算用）
};

// 用户可调参数（跨章共享；重置按钮复位）
const P = { S: 800, F: 0.2, ap: 2, wear: 0 };

// 工件几何基准（mm）：毛坯 φ50×180，工件坐标系原点 = 右端面中心
const STOCK_R = 25;          // 毛坯半径 mm
const STOCK_LEN = 180;       // 毛坯总长 mm
const N_ST = 91;             // 剖面站位数（每 2 mm 一站）
const FACE_X = -1.85;        // 右端面（Z0）在场景中的 x
const CTR_Y = 6.0;           // 主轴中心线高度
const CHUCK_X = -3.9;        // 卡盘中心 x
const TURRET_Z = -1.4;       // 刀塔中心 z（工件后方，刀具从后向前伸向工件）

// 场景坐标换算：工件坐标 z(mm，端面为 0，向主轴为负) → 场景 x
const zToX = (z) => FACE_X - z * U;

/* 演示程序（直径编程，教学用精简框架；格式与数控系统常规书写一致） */
const PROGRAM = [
  { n: 'O0001', code: 'O0001（外圆·端面演示）', m: 'title' },
  { n: 'N10', code: 'G50 S2000', cm: '主轴最高转速钳制' },
  { n: 'N20', code: 'T0101', cm: '选 1 号外圆车刀·调 01 刀补', tool: 0 },
  { n: 'N30', code: 'M03 S800', cm: '主轴正转 800 r/min', spin: 800 },
  { n: 'N40', code: 'G00 X52. Z2.', cm: '快速定位循环起点', x: 52, z: 2, rapid: true },
  { n: 'N50', code: 'G01 X46. F0.2', cm: '径向进刀 ap=2', x: 46, z: 2, f: 0.2 },
  { n: 'N60', code: 'G01 Z-70.', cm: '车外圆 φ46 至 Z-70', x: 46, z: -70, f: 0.2 },
  { n: 'N70', code: 'G00 X52.', cm: '径向快速退刀', x: 52, z: -70, rapid: true },
  { n: 'N80', code: 'G00 Z2.', cm: '纵向快速返回', x: 52, z: 2, rapid: true },
  { n: 'N90', code: 'G01 X40. F0.18', cm: '径向进刀 ap=3', x: 40, z: 2, f: 0.18 },
  { n: 'N100', code: 'G01 Z-70.', cm: '车外圆 φ40 至 Z-70', x: 40, z: -70, f: 0.18 },
  { n: 'N110', code: 'G00 X52. Z2.', cm: '快速退回起点', x: 52, z: 2, rapid: true },
  { n: 'N120', code: 'T0202 M03 S600', cm: '换 2 号端面刀·600 r/min', tool: 1, spin: 600 },
  { n: 'N130', code: 'G00 X48. Z0', cm: '快移至端面外沿', x: 48, z: 0, rapid: true },
  { n: 'N140', code: 'G01 X0 F0.12', cm: '车端面至中心', x: 0, z: 0, f: 0.12, face: true },
  { n: 'N150', code: 'G00 X60. Z40.', cm: '退刀至换刀点', x: 60, z: 40, rapid: true },
  { n: 'N160', code: 'M05', cm: '主轴停止', stop: true },
  { n: 'N170', code: 'M30', cm: '程序结束·光标复位', end: true },
];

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 数控车床。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  // 深色棚拍背景（渐变 CanvasTexture，工艺标准：深色背景高对比）
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x10161d, 42, 95);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 13, 22);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 7.8, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -24; keyLight.shadow.camera.right = 24;
  keyLight.shadow.camera.top = 24; keyLight.shadow.camera.bottom = -24;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 10, -12);
  scene.add(fill);
  // 车间顶灯：冷白点光补台
  const topl = new THREE.PointLight(0xe8f1fa, 60, 46, 2);
  topl.position.set(0, 17, 5);
  scene.add(topl);
}

/* 深青渐变棚拍背景（程序化，零外部资产） */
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

/* 程序化环境贴图（PMREM）：竖直渐变天穹 + 两块亮板，金属件反射来源 */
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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(28, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(16, 14, 20); win.lookAt(0, 0, 0);
  env.add(win);
  const win2 = win.clone();
  win2.position.set(-22, 9, -14); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂（分层：主体 Physical / 次要 Standard / 发光 emissive） ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
// 主体：护罩漆面（Physical + clearcoat，金属度低防反射发黑）
const CM = {
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0xd4d9dc, roughness: 0.42, metalness: 0.08, clearcoat: 0.7, clearcoatRoughness: 0.24 }),
  shellDark: () => new THREE.MeshPhysicalMaterial({ color: 0x3c4650, roughness: 0.5, metalness: 0.14, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  panel: () => new THREE.MeshPhysicalMaterial({ color: 0x99a4ab, roughness: 0.44, metalness: 0.1, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  base: () => stdMat(0x2f363d, 0.62, 0.3),
  bedIron: () => stdMat(0x46525c, 0.68, 0.28),
  way: () => stdMat(0xb9c2c9, 0.3, 0.85),
  spindle: () => stdMat(0xb8bec4, 0.32, 0.85),
  chuck: () => stdMat(0x4d545c, 0.42, 0.8),
  jaw: () => stdMat(0x646b73, 0.38, 0.78),
  turret: () => new THREE.MeshPhysicalMaterial({ color: 0x46525e, roughness: 0.46, metalness: 0.2, clearcoat: 0.45, clearcoatRoughness: 0.3 }),
  toolShank: () => stdMat(0x44484e, 0.5, 0.6),
  carbide: () => stdMat(0xc9a24a, 0.35, 0.5),
  dial: () => stdMat(0x24292e, 0.5, 0.4),
  handle: () => stdMat(0xb04a3a, 0.5, 0.3),
  rubber: () => stdMat(0x272b30, 0.9, 0),
  seam: () => stdMat(0x232a30, 0.7, 0.2),
  plate: () => stdMat(0x9aa2a8, 0.4, 0.6),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.14, transmission: 0.6, ior: 1.5, depthWrite: false, side: THREE.DoubleSide }),
  lampGreen: () => new THREE.MeshStandardMaterial({ color: 0x1d3a28, emissive: 0x2fae5e, emissiveIntensity: 1.6, roughness: 0.4 }),
  lampRed: () => new THREE.MeshStandardMaterial({ color: 0x3a1d1d, emissive: 0xd9483a, emissiveIntensity: 0.4, roughness: 0.4 }),
  lcd: null, // 程序化屏幕贴图材质（buildPanelScreen 内创建）
  stock: () => new THREE.MeshStandardMaterial({ color: 0x8b929a, roughness: 0.5, metalness: 0.72, map: null }),
};

function mesh(geo, mat, opts = {}) {
  const o = new THREE.Mesh(geo, mat);
  if (opts.p) o.position.set(...opts.p);
  if (opts.r) o.rotation.set(...opts.r);
  if (opts.s) o.scale.setScalar(opts.s);
  o.castShadow = !!opts.cast;
  o.receiveShadow = !!opts.recv;
  if (opts.name) o.name = opts.name;
  return o;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 32, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

/* 极简几何合并：转 non-indexed 后拼接 position/normal/uv，同类小细节合一个 mesh 控 draw call */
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
/* 批量小件烘焙：[geo, x?, y?, z?, rx?, ry?, rz?] → 单 mesh（共享材质） */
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
  { key: 'headstock', name: '主轴箱', anchor: [-7.0, 8.4, 1.2], desc: '内置主轴组件与变频电机，带动卡盘与工件旋转，是车削的主运动源。' },
  { key: 'chuck', name: '三爪自定心卡盘', anchor: [-3.9, 7.6, 1.2], desc: '三个卡爪同步移动自定心夹紧工件；装夹后卡盘扳手必须立即取下。' },
  { key: 'workpiece', name: '工件毛坯', anchor: [-1.4, 6.9, 0.4], desc: 'φ50×180 圆钢毛坯。工件坐标系原点设定在右端面中心。' },
  { key: 'turret', name: '回转刀塔', anchor: [0.2, 7.6, -1.9], desc: '四工位电动刀塔，可转位换刀；刀塔转位定位精度直接影响加工尺寸。' },
  { key: 'toolpost', name: '车刀组件', anchor: [-0.8, 6.7, -0.7], desc: '外圆车刀/端面车刀等，通过刀补补偿刀尖位置差与刀尖圆弧。' },
  { key: 'tailstock', name: '尾座', anchor: [5.4, 7.6, 0.8], desc: '支承较长工件，提高装夹刚性；车削细长轴时顶尖顶住工件中心孔。' },
  { key: 'enclosure', name: '半封闭防护罩', anchor: [2.2, 11.0, 1.6], desc: '有机玻璃防护门 + 钢框架。程序运行前必须关好防护门，防止切屑与工件甩出。' },
  { key: 'bed', name: '床身与导轨', anchor: [1.5, 4.6, 1.6], desc: '床身支承各部件，导轨精度决定刀架运动精度；导轨面上禁止放置工量具。' },
  { key: 'cabinet', name: '电柜', anchor: [-9.4, 6.8, -2.4], desc: '内置数控装置与驱动器。电柜门由专业人员开启，禁止带电触碰。' },
  { key: 'panel', name: '机床操作面板', anchor: [4.3, 10.2, 1.7], desc: '方式选择、主轴控制、循环启动/进给保持、回参考点等操作均在此面板完成。' },
  { key: 'base', name: '底座', anchor: [2.5, 1.6, 2.2], desc: '整机基础，安装时需调平；地基振动会直接反映到加工表面。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 整机建模 ============================== */

const machine = new THREE.Group();
let spindleGroup, chuckGroup, chuckJaws = [], stockGroup, stockMesh, faceCap;
let turretDisc, carriage, toolArm, toolHolder, toolBit, toolTip;
let tailstock, doorPanel, ledGreen, ledRed;
let panelScreenMat, chipMesh;

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(60, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const edge = mesh(new THREE.RingGeometry(52, 53, 64), new THREE.MeshBasicMaterial({ color: 0x3d4a55, transparent: true, opacity: 0.5 }), { r: [-Math.PI / 2, 0, 0], p: [0, 0.01, 0] });
  // 防滑格纹（淡线，贴地）
  const lines = [];
  for (let i = -5; i <= 5; i++) {
    lines.push([box(0.04, 0.01, 19), i * 2.4, 0.02, 0]);
    lines.push([box(24, 0.01, 0.04), 0, 0.02, i * 1.7]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.35 }));
  scene.add(groundDisc, edge, groundDisc.userData.grid);
}

/* 底座 + 床身 + 导轨（垂直堆叠：底座 0..1.4 → 床身 1.4..3.6 → 导轨顶 3.9 → 中心线 6.0） */
function bedBuild() {
  const g = partGroup('base');
  g.add(mesh(box(17.5, 1.4, 4.8), CM.base(), { p: [-0.6, 0.7, 0], cast: true, recv: true }));
  g.add(mesh(box(17.3, 0.22, 4.6), CM.seam(), { p: [-0.6, 1.5, 0] }));
  // 底座地脚螺栓座
  g.add(bakedMesh([
    [cyl(0.36, 0.42, 0.24, 20), -7.4, 0.12, 1.9],
    [cyl(0.36, 0.42, 0.24, 20), -7.4, 0.12, -1.9],
    [cyl(0.36, 0.42, 0.24, 20), 6.4, 0.12, 1.9],
    [cyl(0.36, 0.42, 0.24, 20), 6.4, 0.12, -1.9],
  ], CM.base()));
  const bed = new THREE.Group(); bed.name = 'part-bed';
  // 床身铸件（平床身）
  bed.add(mesh(box(15.2, 2.2, 3.9), CM.bedIron(), { p: [-0.4, 2.5, 0], cast: true, recv: true }));
  // 两条平导轨（亮金属棱条，顶面 y≈3.9）
  bed.add(bakedMesh([
    [box(15.2, 0.4, 0.5), -0.4, 3.7, 0.9],
    [box(15.2, 0.4, 0.5), -0.4, 3.7, -0.9],
    [box(15.2, 0.2, 0.62), -0.4, 3.5, 0.9],
    [box(15.2, 0.2, 0.62), -0.4, 3.5, -0.9],
  ], CM.way()));
  // 床身侧壁分缝与铭牌
  bed.add(bakedMesh([
    [box(15.24, 0.06, 0.06), -0.4, 2.5, 1.97],
    [box(15.24, 0.06, 0.06), -0.4, 1.7, 1.97],
    [box(0.06, 2.2, 0.06), -4.6, 2.5, 1.97],
    [box(0.06, 2.2, 0.06), 3.4, 2.5, 1.97],
  ], CM.seam()));
  bed.add(mesh(box(1.5, 0.5, 0.06), CM.plate(), { p: [2.2, 2.6, 1.98] }));
  bed.add(mesh(box(1.32, 0.36, 0.07), CM.shell(), { p: [2.2, 2.6, 2.0] }));
  machine.add(bed);
}

/* 主轴箱 + 卡盘 + 毛坯（主轴箱 1.4..7.4，中心线 6.0 穿箱体前脸） */
function headstockBuild() {
  const g = partGroup('headstock');
  g.add(mesh(box(5.0, 6.0, 4.3), CM.shell(), { p: [-7.0, 4.4, 0], cast: true, recv: true }));
  g.add(mesh(box(5.1, 0.4, 4.4), CM.shellDark(), { p: [-7.0, 7.4, 0], cast: true }));
  // 前面板层次：两块浅灰凸面板 + 中央竖缝 + 上下横缝
  g.add(mesh(box(2.2, 4.6, 0.1), CM.panel(), { p: [-8.05, 4.4, 2.17], cast: true }));
  g.add(mesh(box(2.2, 4.6, 0.1), CM.panel(), { p: [-5.95, 4.4, 2.17], cast: true }));
  g.add(bakedMesh([
    [box(0.1, 5.6, 0.08), -7.0, 4.4, 2.24],
    [box(5.04, 0.07, 0.08), -7.0, 6.9, 2.24],
    [box(5.04, 0.07, 0.08), -7.0, 2.2, 2.24],
  ], CM.seam()));
  // 观察油窗 + 铭牌
  g.add(mesh(cyl(0.3, 0.3, 0.06, 40), CM.glass(), { p: [-7.0, 5.8, 2.24], r: [Math.PI / 2, 0, 0] }));
  g.add(mesh(cyl(0.34, 0.34, 0.05, 40), CM.plate(), { p: [-7.0, 5.8, 2.22], r: [Math.PI / 2, 0, 0] }));
  g.add(mesh(box(1.2, 0.55, 0.05), CM.plate(), { p: [-7.0, 3.0, 2.26] }));
  g.add(mesh(box(1.02, 0.38, 0.06), CM.shell(), { p: [-7.0, 3.0, 2.28] }));
  // 主轴 + 卡盘（part-chuck 组：主轴端 -4.46..-3.74，卡盘 -4.2..-3.4，端面压环 -3.36）
  spindleGroup = new THREE.Group();
  spindleGroup.name = 'part-chuck';
  spindleGroup.position.set(-4.1, CTR_Y, 0);
  spindleGroup.add(mesh(cyl(0.62, 0.62, 0.72, 44), CM.spindle(), { r: [0, 0, Math.PI / 2], cast: true }));
  chuckGroup = new THREE.Group();
  chuckGroup.position.x = 0.3;
  chuckGroup.add(mesh(cyl(0.95, 1.02, 0.8, 52), CM.chuck(), { r: [0, 0, Math.PI / 2], cast: true }));
  chuckGroup.add(mesh(cyl(0.9, 0.9, 0.1, 52), CM.chuck(), { p: [0.44, 0, 0], r: [0, 0, Math.PI / 2] }));
  chuckGroup.add(mesh(cyl(0.2, 0.2, 0.14, 28), stdMat(0x1d2125, 0.6, 0.5), { p: [0.5, 0, 0], r: [0, 0, Math.PI / 2] }));
  chuckGroup.add(mesh(cyl(1.03, 1.03, 0.34, 52), CM.chuck(), { p: [0.23, 0, 0], r: [0, 0, Math.PI / 2] }));
  // 三爪（120° 布置，夹持 φ50，前伸到卡盘端面外）
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const jaw = mesh(box(0.34, 0.34, 0.62), CM.jaw(), { cast: true });
    jaw.position.set(0.5, Math.cos(a) * 0.42, Math.sin(a) * 0.42);
    jaw.rotation.x = -a;
    chuckGroup.add(jaw);
    chuckJaws.push(jaw);
  }
  spindleGroup.add(chuckGroup);
  g.add(spindleGroup);
  // 主轴箱尾部电机罩
  g.add(mesh(box(1.6, 2.4, 1.8), CM.shellDark(), { p: [-9.6, 4.4, 0], cast: true }));
}

/* 毛坯工件（剖面轮廓 → LatheGeometry 重建） */
function stockBuild() {
  stockGroup = new THREE.Group();
  stockGroup.name = 'part-workpiece';
  stockMesh = mesh(new THREE.CylinderGeometry(1, 1, 1, 64, 1), CM.stock(), { cast: true });
  stockMesh.geometry.dispose();
  stockMesh.geometry = buildStockGeo();
  stockGroup.add(stockMesh);
  // 端面贴图
  faceCap = mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.6, map: ensureFaceTex() }), { r: [0, Math.PI / 2, 0], cast: true });
  stockGroup.add(faceCap);
  machine.add(stockGroup);
  resetWorkpiece(true);
}

/* 工件表面 Canvas 纹理（横轴=圆周，纵轴=轴向站位；车过的区间画进刀纹） */
const surfCanvas = document.createElement('canvas');
surfCanvas.width = 512; surfCanvas.height = 256;
const surfCtx = surfCanvas.getContext('2d');
let surfaceTex = null;
let rngSeed = 20261119;
function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return (rngSeed - 1) / 2147483646; }

function paintStockSurface() {
  surfCtx.fillStyle = '#6f7479';
  surfCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 800; i++) {
    const x = rnd() * 512, y = rnd() * 256, w = 8 + rnd() * 40;
    surfCtx.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '20,24,28'},${0.04 + rnd() * 0.07})`;
    surfCtx.fillRect(x, y, w, 1.5 + rnd() * 2);
  }
}
// 在站位 [i0..i1] 区间画一刀新鲜表面：f 大→纹粗，v 偏低→发灰起鳞
// 画布映射：canvas y=0（顶）= 端面站位 0，向下依次进入卡盘端
function paintRegion(i0, i1, opts) {
  const { f, vFactor, vib } = opts;
  const ctx = surfCtx;
  const y0 = Math.max(0, Math.round((i0 / N_ST) * 256));
  const y1 = Math.min(256, Math.round(((i1 + 1) / N_ST) * 256));
  if (y1 <= y0) return;
  const bright = Math.round(120 + 110 * vFactor);
  ctx.fillStyle = `rgb(${bright},${bright},${Math.min(255, bright + 6)})`;
  ctx.fillRect(0, y0, 512, y1 - y0);
  const fStep = Math.max(1.5, f * 640);
  for (let y = y0; y < y1; y += fStep) {
    ctx.fillStyle = `rgba(30,34,40,${0.14 + 0.2 * (1 - vFactor)})`;
    ctx.fillRect(0, y, 512, Math.max(1, fStep * 0.34));
  }
  const speckN = Math.round((y1 - y0) * (0.8 + (1 - vFactor) * 3));
  for (let i = 0; i < speckN; i++) {
    const x = rnd() * 512, y = y0 + rnd() * (y1 - y0), s = 1 + rnd() * 3;
    ctx.fillStyle = `rgba(${rnd() > 0.5 ? '250,250,255' : '25,28,34'},${0.1 + rnd() * 0.3})`;
    ctx.fillRect(x, y, s, s);
  }
  if (vib) {
    for (let y = y0; y < y1; y += 6) {
      ctx.fillStyle = 'rgba(40,26,26,0.26)';
      ctx.fillRect(0, y, 512, 3);
    }
  }
  if (surfaceTex) surfaceTex.needsUpdate = true;
}
const passRegions = [];
function repaintAllSurface() {
  paintStockSurface();
  for (const rg of passRegions) paintRegion(rg.i0, Math.min(rg.i1, N_ST - 1), rg);
  if (surfaceTex) surfaceTex.needsUpdate = true;
}
function ensureSurfaceTex() {
  paintStockSurface();
  surfaceTex = new THREE.CanvasTexture(surfCanvas);
  surfaceTex.colorSpace = THREE.SRGBColorSpace;
  surfaceTex.wrapS = THREE.RepeatWrapping;
  surfaceTex.anisotropy = 4;
  CM.stock().map = surfaceTex;
  CM.stock().needsUpdate = true;
  return surfaceTex;
}

/* 端面贴图：毛坯面 / 车光面 两态 */
const faceCanvas = document.createElement('canvas');
faceCanvas.width = faceCanvas.height = 128;
const faceCtx = faceCanvas.getContext('2d');
let faceTex = null;
function paintFace(kind) {
  const c = faceCtx, R = 64;
  const img = c.createRadialGradient(R, R, 0, R, R, R);
  img.addColorStop(0, kind === 'fresh' ? '#e2e6ea' : '#8f959c');
  img.addColorStop(0.72, kind === 'fresh' ? '#d3d9de' : '#7d848c');
  img.addColorStop(1, kind === 'fresh' ? '#b7bec5' : '#666d75');
  c.fillStyle = img;
  c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 44; i++) {
    const r = 6 + rnd() * 56, a = rnd() * Math.PI * 2;
    c.strokeStyle = `rgba(${kind === 'fresh' ? '60,66,74' : '40,44,50'},${0.07 + rnd() * 0.13})`;
    c.beginPath();
    c.arc(R, R, r, a, a + 0.6 + rnd());
    c.stroke();
  }
  if (faceTex) faceTex.needsUpdate = true;
}
function ensureFaceTex() {
  paintFace('raw');
  faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  return faceTex;
}

/* 工件状态与剖面重建 */
const WP = {
  r: new Float32Array(N_ST),   // 每站半径 mm
  cutLen: 0,                   // 已车外圆的最远 -Z（mm）
  faced: false,
  cutVol: 0,
  passes: [],
};
function buildStockGeo() {
  const pts = [];
  // 站位 0 = 端面（场景 x 大），站位 N_ST-1 = 卡盘端（x 小）：Lathe 点序沿 +Y，旋转后 +Y→+X
  for (let i = N_ST - 1; i >= 0; i--) pts.push(new THREE.Vector2(Math.max(WP.r[i], 0.5) * U, (N_ST - 1 - i) * 2 * U));
  pts.push(new THREE.Vector2(0.5 * U, (N_ST - 1) * 2 * U)); // 端面收口（φ1mm 视觉极小）
  const g = new THREE.LatheGeometry(pts, 64);
  g.rotateZ(-Math.PI / 2);
  g.translate(FACE_X - STOCK_LEN * U, 0, 0); // 卡盘端对齐 FACE_X - 1.8，端面落在 FACE_X
  return g;
}
function rebuildWork() {
  stockMesh.geometry.dispose();
  stockMesh.geometry = buildStockGeo();
  faceCap.position.set(FACE_X + 0.006, 0, 0);
  const rFace = Math.max(WP.r[0], 0.5) * U;
  faceCap.scale.setScalar(rFace);
}
function resetWorkpiece(silent) {
  for (let i = 0; i < N_ST; i++) WP.r[i] = STOCK_R;
  WP.cutLen = 0; WP.faced = false; WP.cutVol = 0;
  passRegions.length = 0;
  paintStockSurface();
  if (surfaceTex) surfaceTex.needsUpdate = true;
  paintFace('raw');
  stockMesh.material.roughness = 0.5;
  stockGroup.position.set(0, CTR_Y, 0);
  rebuildWork();
  if (!silent) toast('工件复位：毛坯 φ50×180', 'ok');
}

/* 回转刀塔（四工位）+ 滑板 + 车刀（滑板 4.0..5.1，刀塔盘 5.1..6.8，刀具在中心线 6.0 高度伸向工件） */
function turretBuild() {
  carriage = new THREE.Group(); // 滑板（沿场景 X = 工件 Z 向移动）
  carriage.position.set(-1.9, 0, 0);
  // 下滑板（贴导轨，底面落在导轨顶 3.9）
  carriage.add(mesh(box(2.6, 0.62, 2.4), CM.bedIron(), { p: [0, 4.21, 0.1], cast: true, recv: true }));
  // 上滑板 + 分层缝
  carriage.add(mesh(box(2.2, 0.5, 2.0), CM.shellDark(), { p: [0, 4.77, 0.1], cast: true }));
  carriage.add(bakedMesh([
    [box(2.24, 0.05, 0.05), 0, 4.55, 1.11],
    [box(2.24, 0.05, 0.05), 0, 4.55, -0.91],
  ], CM.seam()));
  // 丝杠箱（滑板后侧）
  carriage.add(mesh(box(2.0, 0.72, 0.7), CM.shell(), { p: [0, 4.9, -1.35], cast: true }));
  const tg = new THREE.Group(); tg.name = 'part-turret';
  // 刀塔基座
  tg.add(mesh(box(1.9, 0.5, 1.7), CM.turret(), { p: [0, 5.37, TURRET_Z], cast: true }));
  // 转位圆盘（rotation.y = 刀位角）
  turretDisc = new THREE.Group();
  turretDisc.position.set(0, 5.95, TURRET_Z);
  turretDisc.add(mesh(cyl(0.82, 0.9, 1.7, 8), CM.turret(), { cast: true })); // 八方刀塔体
  // 顶面齿盘暗示 + 中心螺盖
  turretDisc.add(mesh(cyl(0.62, 0.62, 0.08, 40), CM.dial(), { p: [0, 0.87, 0] }));
  turretDisc.add(mesh(cyl(0.2, 0.24, 0.16, 6), CM.dial(), { p: [0, 0.96, 0] }));
  // 四工位刀位销孔
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    turretDisc.add(mesh(cyl(0.09, 0.09, 0.1, 12), CM.jaw(), { p: [Math.cos(a) * 0.55, 0.9, Math.sin(a) * 0.55] }));
  }
  tg.add(turretDisc);
  carriage.add(tg);
  // 车刀组件（刀柄从刀盘前脸伸向工件，刀尖在中心线高度、距离=当前切削半径）
  toolArm = new THREE.Group();
  toolArm.name = 'part-toolpost';
  toolArm.position.set(0, CTR_Y, 0);
  const tl = toolArm;
  toolHolder = mesh(box(0.32, 0.42, 0.9), CM.toolShank(), { p: [0, 0.05, -0.45], cast: true });
  toolBit = new THREE.Group();
  toolBit.name = 'toolBit';
  toolBit.add(mesh(box(0.22, 0.2, 0.3), CM.toolShank(), { p: [0, 0, -0.15], cast: true }));
  toolBit.add(mesh(box(0.15, 0.09, 0.09), CM.carbide(), { p: [0, -0.05, -0.01], cast: true }));
  tl.add(toolHolder, toolBit);
  carriage.add(tl);
  machine.add(carriage);
  toolTip = toolBit;
}

/* 尾座（底座 3.9..4.4，箱体 4.4..6.8，套筒顶尖在中心线 6.0） */
function tailstockBuild() {
  tailstock = new THREE.Group();
  tailstock.name = 'part-tailstock';
  tailstock.position.set(5.4, 0, 0);
  tailstock.add(mesh(box(1.8, 0.5, 2.2), CM.shellDark(), { p: [0, 4.15, 0], cast: true }));
  tailstock.add(mesh(box(1.7, 2.4, 2.1), CM.shell(), { p: [0, 5.6, 0], cast: true, recv: true }));
  tailstock.add(mesh(box(1.5, 0.4, 1.8), CM.shellDark(), { p: [0, 6.95, 0], cast: true }));
  tailstock.add(bakedMesh([
    [box(1.74, 0.05, 0.05), 0, 5.0, 1.06],
    [box(1.74, 0.05, 0.05), 0, 6.2, 1.06],
  ], CM.seam()));
  // 套筒 + 顶尖（尖端朝 -X 指向工件端面）
  tailstock.add(mesh(cyl(0.3, 0.3, 1.6, 24), CM.spindle(), { r: [0, 0, Math.PI / 2], p: [-1.3, CTR_Y, 0], cast: true }));
  const tip = mesh(new THREE.ConeGeometry(0.13, 0.4, 20), CM.chuck(), { p: [-2.2, CTR_Y, 0] });
  tip.rotation.z = -Math.PI / 2; // ConeGeometry 尖端 +Y，转到 -X
  tailstock.add(tip);
  // 手轮 + 锁紧杆
  tailstock.add(mesh(cyl(0.34, 0.34, 0.14, 24), CM.dial(), { p: [0.98, CTR_Y, 0], r: [0, 0, Math.PI / 2] }));
  tailstock.add(mesh(cyl(0.05, 0.05, 0.6, 10), CM.handle(), { p: [0.2, 6.5, 0.9], r: [0.6, 0, 0] }));
  machine.add(tailstock);
}

/* 半封闭防护罩（钢框架 1.4..10.6 + 透明门，门可滑动开合；罩体包住刀塔行程） */
function enclosureBuild() {
  const g = new THREE.Group();
  g.name = 'part-enclosure';
  const frameMat = CM.shellDark();
  const Z_F = 2.95, Z_B = -2.85, X_L = -4.7, X_R = 3.4;
  // 钢框架立柱与横梁（烘焙合并）
  g.add(bakedMesh([
    [box(0.24, 9.2, 0.24), X_L, 6.0, Z_F],
    [box(0.24, 9.2, 0.24), X_L, 6.0, Z_B],
    [box(0.24, 9.2, 0.24), X_R, 6.0, Z_F],
    [box(0.24, 9.2, 0.24), X_R, 6.0, Z_B],
    [box(8.4, 0.24, 0.24), -0.65, 10.6, Z_F],
    [box(8.4, 0.24, 0.24), -0.65, 10.6, Z_B],
    [box(8.4, 0.24, 0.24), -0.65, 1.52, Z_F],
    [box(8.4, 0.24, 0.24), -0.65, 1.52, Z_B],
    [box(0.24, 0.24, 6.04), X_L, 10.6, 0.05],
    [box(0.24, 0.24, 6.04), X_R, 10.6, 0.05],
    [box(0.24, 0.24, 6.04), X_L, 1.52, 0.05],
    [box(0.24, 0.24, 6.04), X_R, 1.52, 0.05],
  ], frameMat));
  // 半透明顶盖 + 后墙 + 左端墙 + 前墙固定段（玻璃，不参与点选拾取）
  const gm = (geo, p) => { const m = mesh(geo, CM.glass(), { p }); m.userData.noPick = true; return m; };
  g.add(gm(box(8.1, 0.08, 5.7), [-0.65, 10.52, 0.05]));
  g.add(gm(box(8.1, 8.9, 0.08), [-0.65, 5.95, Z_B + 0.04]));
  g.add(gm(box(0.08, 8.9, 5.7), [X_L + 0.04, 5.95, 0.05]));
  g.add(gm(box(2.5, 8.9, 0.08), [2.12, 5.95, Z_F - 0.04]));
  g.add(gm(box(2.5, 8.9, 0.08), [-3.42, 5.95, Z_F - 0.04]));
  // 滑动防护门（前墙中段，可沿 X 滑开）
  doorPanel = new THREE.Group();
  doorPanel.add(gm(box(2.7, 8.6, 0.1), [0, 0, 0]));
  doorPanel.add(bakedMesh([
    [box(2.8, 0.22, 0.16), 0, 4.3, 0],
    [box(2.8, 0.22, 0.16), 0, -4.3, 0],
    [box(0.16, 8.6, 0.16), 1.35, 0, 0],
    [box(0.16, 8.6, 0.16), -1.35, 0, 0],
    [box(0.5, 0.09, 0.2), 1.0, 0, 0.14],
  ], frameMat));
  doorPanel.position.set(-0.65, 5.9, Z_F - 0.03);
  // 门顶警示条（黄黑斜纹 CanvasTexture）
  const stripeTex = makeStripeTexture();
  doorPanel.add(mesh(box(2.8, 0.3, 0.18), new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 }), { p: [0, 4.52, 0] }));
  g.add(doorPanel);
  // 状态灯（绿=就绪 红=告警，右前柱顶部）
  ledGreen = new THREE.Mesh(box(0.28, 0.28, 0.12), CM.lampGreen());
  ledGreen.position.set(X_R, 10.2, Z_F + 0.06);
  ledRed = new THREE.Mesh(box(0.28, 0.28, 0.12), CM.lampRed());
  ledRed.position.set(X_R - 0.4, 10.2, Z_F + 0.06);
  g.add(ledGreen, ledRed);
  machine.add(g);
}

/* 黄黑警示斜纹纹理 */
function makeStripeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 32;
  const c = cv.getContext('2d');
  c.fillStyle = '#d8a418';
  c.fillRect(0, 0, 64, 32);
  c.strokeStyle = '#23282e';
  c.lineWidth = 9;
  for (let x = -32; x < 96; x += 22) {
    c.beginPath();
    c.moveTo(x, 36);
    c.lineTo(x + 24, -4);
    c.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

/* 电柜（背景组合件，0..6.4） */
function cabinetBuild() {
  const g = new THREE.Group();
  g.name = 'part-cabinet';
  g.add(mesh(box(2.6, 6.4, 2.2), CM.shellDark(), { p: [-9.3, 3.2, -3.4], cast: true, recv: true }));
  g.add(bakedMesh([
    [box(2.66, 0.08, 2.26), -9.3, 6.4, -3.4],
    [box(0.06, 6.4, 0.06), -8.02, 3.2, -2.31],
    [box(0.06, 6.4, 0.06), -10.58, 3.2, -2.31],
  ], CM.seam()));
  // 柜门把手 + 散热格栅
  g.add(mesh(cyl(0.045, 0.045, 0.7, 12), CM.spindle(), { p: [-8.0, 3.5, -2.3], r: [Math.PI / 2, 0, 0] }));
  g.add(bakedMesh([
    [box(1.2, 0.05, 0.06), -9.3, 5.2, -2.28],
    [box(1.2, 0.05, 0.06), -9.3, 4.8, -2.28],
    [box(1.2, 0.05, 0.06), -9.3, 4.4, -2.28],
  ], CM.dial()));
  machine.add(g);
}

/* 操作面板（3D 挂箱 6.8..9.9 + 程序化屏幕贴图；面板交互在右栏 DOM 卡完成） */
function panelBuild() {
  const g = new THREE.Group();
  g.name = 'part-panel';
  // 立柱支臂（从底座 1.5 到 6.8）
  g.add(mesh(box(0.5, 5.3, 0.4), CM.shellDark(), { p: [4.3, 4.15, 1.2], cast: true }));
  g.add(mesh(box(0.7, 0.3, 1.3), CM.shellDark(), { p: [4.3, 6.2, 1.35], cast: true }));
  // 挂箱
  g.add(mesh(box(2.2, 3.1, 0.5), CM.shellDark(), { p: [4.3, 8.35, 1.6], cast: true }));
  // 屏幕（CanvasTexture：绿色字符）
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 160;
  const c = cv.getContext('2d');
  c.fillStyle = '#10202b';
  c.fillRect(0, 0, 256, 160);
  c.strokeStyle = '#24404e';
  c.strokeRect(3, 3, 250, 154);
  c.fillStyle = '#7ee08a';
  c.font = '13px ui-monospace, monospace';
  const lines = ['X  52.000   Z  2.000', 'S 0800  F 0.20', 'T0100  READY', 'EDIT  O0001 N0000'];
  lines.forEach((l, i) => c.fillText(l, 10, 26 + i * 22));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  panelScreenMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0x3fae70, emissiveIntensity: 0.55, emissiveMap: tex, roughness: 0.4 });
  panelScreenMat.userData.cv = cv;
  panelScreenMat.userData.tex = tex;
  g.add(mesh(box(1.8, 1.5, 0.1), panelScreenMat, { p: [4.3, 9.0, 1.87], r: [-0.16, 0, 0] }));
  // 面板按键区（点阵小键烘焙）
  const keys = [];
  for (let r = 0; r < 3; r++) for (let col = 0; col < 5; col++) {
    keys.push([box(0.24, 0.2, 0.08), 3.7 + col * 0.3, 8.2 - r * 0.32, 1.87, 0, 0, 0]);
  }
  g.add(bakedMesh(keys, CM.dial()));
  // 急停蘑菇头
  g.add(mesh(cyl(0.2, 0.22, 0.16, 24), CM.handle(), { p: [4.95, 7.2, 1.88], r: [-0.3, 0, 0], cast: true }));
  machine.add(g);
}

/* 切屑粒子（InstancedMesh，切削时从刀尖飞出） */
const CHIPS_N = 42;
function initChips() {
  const g = new THREE.TorusGeometry(0.035, 0.012, 6, 8, Math.PI * 1.4);
  const m = new THREE.MeshBasicMaterial({ color: 0xb9a24a });
  chipMesh = new THREE.InstancedMesh(g, m, CHIPS_N);
  chipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chipMesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < CHIPS_N; i++) {
    chipMesh.setMatrixAt(i, dummy.matrix);
  }
  scene.add(chipMesh);
}
const chips = [];
function spawnChip(px, py, pz, hot) {
  if (chips.length >= CHIPS_N) chips.shift();
  chips.push({
    p: new THREE.Vector3(px, py, pz),
    v: new THREE.Vector3((rnd() - 0.3) * 2.2, 1.6 + rnd() * 2.4, 1.2 + rnd() * 2.2),
    spin: rnd() * 9, life: 0.9 + rnd() * 0.5, t: 0, hot,
  });
}
function stepChips(dt) {
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const c of chips) {
    c.t += dt;
    if (c.t >= c.life) continue;
    c.v.y -= 7.5 * dt;
    c.p.addScaledVector(c.v, dt);
    dummy.position.copy(c.p);
    dummy.rotation.set(c.spin * c.t, c.spin * c.t * 0.7, 0);
    const fade = 1 - c.t / c.life;
    dummy.scale.setScalar(fade * 1.2);
    dummy.updateMatrix();
    chipMesh.setMatrixAt(k++, dummy.matrix);
  }
  for (let i = chips.length - 1; i >= 0; i--) if (chips[i].t >= chips[i].life) chips.splice(i, 1);
  for (let i = k; i < CHIPS_N; i++) {
    dummy.position.set(0, -50, 0);
    dummy.updateMatrix();
    chipMesh.setMatrixAt(i, dummy.matrix);
  }
  chipMesh.instanceMatrix.needsUpdate = true;
}

/* ============================== 仿真引擎（G 代码逐行解释执行） ============================== */

const sim = {
  powered: false, mode: '编辑', doorClosed: true,
  spinning: false, spinAngle: 0, nVisual: 0,
  homed: false, alarm: null,
  turretIdx: 0, turretTarget: 0, turretAngle: 0,
  running: false, progIdx: -1, progT: 0, progDur: 0,
  tipZ: 2, tipX: 52, tipPlunge: 0, armExt: 0,
  lineDone: null, feedHold: false,
  cutSession: null,
};

// 教学公式：线速度 v=πDN/1000 (m/min)；Ra≈24·F^1.6·k；P=kc·ap·F·v/60000 (kW)
function calcV(d) { return (Math.PI * d * P.S) / 1000; }
function calcRa() {
  const v = calcV(STOCK_R * 2 - P.ap * 2 * 1);
  const k = v > 180 ? 1.45 : v < 60 ? 1.3 : 1;
  return 24 * Math.pow(P.F, 1.6) * k * (P.ap > 3 ? 1.15 : 1);
}
function calcP(d) { const kc = 2000; return (kc * P.ap * P.F * calcV(d)) / 60000; }
function calcTone(len) { return len / (P.F * Math.max(P.S, 1) / 60); }
function overSpeed() { return calcV((STOCK_R - P.ap) * 2) > 180; }
function overLoad(d) { return calcP(d) > 5.5; }

function setAlarm(msg) {
  sim.alarm = msg;
  if (ledRed) ledRed.material.emissiveIntensity = 2.2;
  if (ledGreen) ledGreen.material.emissiveIntensity = 0.25;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  sim.alarm = null;
  if (ledRed) ledRed.material.emissiveIntensity = 0.4;
  if (ledGreen) ledGreen.material.emissiveIntensity = 1.6;
}

/* 刀塔转位 */
function turretIndex(idx, cb) {
  sim.turretTarget = idx % 4;
  sim.turretCb = cb || null;
}
function stepTurret(dt) {
  const targetA = -sim.turretTarget * (Math.PI / 2);
  const cur = sim.turretAngle;
  if (Math.abs(cur - targetA) > 0.001) {
    sim.turretAngle += Math.sign(targetA - cur) * Math.min(Math.abs(targetA - cur), dt * 2.6);
    turretDisc.rotation.y = sim.turretAngle;
    if (Math.abs(sim.turretAngle - targetA) <= 0.001) {
      sim.turretAngle = targetA;
      sim.turretIdx = sim.turretTarget;
      if (sim.turretCb) { const cb = sim.turretCb; sim.turretCb = null; cb(); }
    }
  } else if (sim.turretCb) {
    // 已在目标刀位：直接兑现回调（含程序换刀行）
    sim.turretIdx = sim.turretTarget;
    const cb = sim.turretCb; sim.turretCb = null; cb();
  }
}

/* 面板动作（DOM 面板与状态机唯一入口） */
function panelAction(key) {
  switch (key) {
    case 'power':
      if (!sim.powered) {
        sim.powered = true;
        if (!sim.homed) setAlarm('未回参考点：机床坐标系未建立，先执行回零');
        else toast('系统上电，方式：编辑', 'ok');
      } else {
        sim.powered = false;
        sim.spinning = false;
        stopProgram();
        toast('系统断电');
      }
      break;
    case 'home':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.homed = true;
      clearAlarm();
      sim.homeFlash = 1.2;
      toast('回参考点完成：机床坐标系已建立', 'ok');
      break;
    case 'skip-home':
      // 分支：跳过回零直接对刀 → 坐标错位告警
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.homed = false;
      setAlarm('坐标错位：参考点未建立，工件坐标偏移 -3.7mm，禁止对刀');
      sim.coordOffset = -3.7;
      break;
    case 'mode-auto':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.mode = '自动';
      toast('方式切换：自动', 'ok');
      break;
    case 'mode-edit':
      sim.mode = '编辑';
      stopProgram();
      break;
    case 'door':
      if (sim.running) { setAlarm('程序运行中禁止开门'); return; }
      sim.doorClosed = !sim.doorClosed;
      toast(sim.doorClosed ? '防护门已关好' : '防护门已打开', sim.doorClosed ? 'ok' : '');
      break;
    case 'spindle':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      if (!sim.spinning) {
        if (P.S > SPEC.speedMax) { setAlarm('主轴转速超上限'); return; }
        sim.spinning = true;
        toast(`主轴正转 ${P.S} r/min`, 'ok');
      }
      break;
    case 'spindle-stop':
      sim.spinning = false;
      break;
    case 'cycle-start':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      if (!sim.doorClosed) { setAlarm('防护门未关好，禁止启动循环'); return; }
      if (sim.mode !== '自动') { toast('方式不在「自动」，先切到自动方式', 'warn'); return; }
      if (!sim.homed) { setAlarm('未回参考点，坐标系未建立，禁止循环启动'); return; }
      startProgram();
      break;
    case 'feed-hold':
      if (sim.running) { sim.feedHold = true; toast('进给保持'); }
      break;
    case 'reset':
      clearAlarm();
      sim.homed = false;
      sim.spinning = false;
      stopProgram();
      sim.mode = '编辑';
      break;
    case 'estop':
      sim.spinning = false;
      stopProgram();
      setAlarm('急停！主轴停止、进给停止，复位后需重新回零');
      sim.homed = false;
      break;
  }
}
function resetAll() {
  clearAlarm();
  sim.powered = false; sim.mode = '编辑';
  sim.spinning = false; sim.doorClosed = true;
  sim.homed = false;
  sim.turretTarget = 0;
  stopProgram();
  Object.assign(P, { S: 800, F: 0.2, ap: 2, wear: 0 });
  sim.tipZ = 2; sim.tipX = 52; sim.tipPlunge = 0;
  turretIndex(0);
  resetWorkpiece(true);
  quiz.best = quiz.best; // 保留最好成绩
  closeQuiz();
  toast('已重置：参数/程序/状态复位', 'ok');
}

/* 程序运行状态机 */
function startProgram() {
  if (sim.running) return;
  stopProgram(true);
  sim.demoMode = false;
  WP.passes.length = 0;
  sim.running = true;
  sim.feedHold = false;
  sim.progIdx = -1;
  advanceLine();
}
function stopProgram(silent) {
  sim.demoMode = false;
  if (!sim.running) { if (!silent) sim.progIdx = -1; return; }
  sim.running = false;
  sim.progIdx = -1;
  sim.lineDone = null;
  sim.tipPlunge = 0;
  if (!silent) toast('程序停止', 'warn');
}
function advanceLine() {
  sim.progIdx += 1;
  if (sim.progIdx >= PROGRAM.length) {
    finishProgram();
    return;
  }
  const L = PROGRAM[sim.progIdx];
  sim.progT = 0;
  sim.lineDone = null;
  if (L.tool != null) {
    // 换刀：转位动画完成后（且仍在同一行）继续下一行
    const idx = sim.progIdx;
    turretIndex(L.tool, () => { if (sim.running && sim.progIdx === idx) advanceLine(); });
    sim.progDur = Infinity; // 等转位回调推进
    return;
  }
  if (L.spin != null) { P.S = L.spin; sim.spinning = true; }
  if (L.stop) sim.spinning = false;
  if (L.x != null || L.z != null) {
    const tx = L.x != null ? L.x : sim.tipX;
    const tz = L.z != null ? L.z : sim.tipZ;
    const distZ = Math.abs(tz - sim.tipZ), distX = Math.abs(tx - sim.tipX);
    if (L.rapid) {
      sim.progDur = Math.max(0.35, (distZ + distX) * 0.004);
    } else {
      const fRate = (L.f || P.F) * (sim.spinning ? Math.max(P.S, 200) / 60 : 300); // mm/s
      sim.progDur = THREE.MathUtils.clamp((distZ + distX) / fRate * 6, 0.4, 2.6);
      sim.activeF = L.f || P.F;
    }
    sim.fromX = sim.tipX; sim.fromZ = sim.tipZ;
    sim.toX = tx; sim.toZ = tz;
  } else {
    sim.progDur = 0.5; // M 指令停顿
  }
}
function stepProgram(dt) {
  if (!sim.running || sim.feedHold) return;
  const L = PROGRAM[sim.progIdx];
  if (!L) { advanceLine(); return; }
  sim.progT += dt;
  const k = THREE.MathUtils.clamp(sim.progT / sim.progDur, 0, 1);
  if (L.x != null || L.z != null) {
    const e = k;
    sim.tipX = sim.fromX + (sim.toX - sim.fromX) * e;
    sim.tipZ = sim.fromZ + (sim.toZ - sim.fromZ) * e;
    // 切削效应：进给类指令沿 Z 车外圆 → 半径写到剖面
    if (!L.rapid && L.z != null && Math.abs(sim.toZ - sim.fromZ) > 1) {
      const targetR = sim.toX / 2 - P.wear;
      const zHi = Math.max(sim.fromZ, sim.tipZ), zLo = Math.min(sim.fromZ, sim.tipZ);
      const i0 = Math.max(0, Math.floor(-zHi / 2)), i1 = Math.min(N_ST - 1, Math.ceil(-zLo / 2));
      if (i1 >= i0 && i0 >= 0) {
        for (let i = i0; i <= i1; i++) {
          if (WP.r[i] > targetR) WP.r[i] = targetR;
        }
        WP.cutLen = Math.max(WP.cutLen, -zLo);
        rebuildWork();
        paintRegionThrottled(i0, i1, sim.activeF || P.F);
        // 切屑与刀尖火花点
        if (rnd() > 0.55) {
          const tipX = zToX(sim.tipZ);
          spawnChip(tipX, CTR_Y + (sim.toX / 2) * U, 0.12, true);
        }
      }
    }
    // 端面车削：X 向到中心，端面刷新
    if (L.face) {
      const kk = Math.max(0, k);
      if (!WP.faced && kk > 0.98) {
        WP.faced = true;
        paintFace('fresh');
      }
    }
    // 径向进给：刀臂伸出量随 X 变化
    const rNow = (L.rapid ? STOCK_R + 2 : sim.toX / 2 - P.wear);
    sim.tipPlunge = THREE.MathUtils.clamp((STOCK_R + 1 - rNow) * U, -0.05, 0.28);
  }
  if (k >= 1) {
    if (L.end) { finishProgram(); return; }
    advanceLine();
  }
}
let paintAcc = 0;
function paintRegionThrottled(i0, i1, f) {
  paintAcc += 1;
  if (paintAcc % 3 !== 1) return;
  const v = calcV((STOCK_R - P.ap) * 2);
  const vFactor = THREE.MathUtils.clamp(1.1 - Math.abs(v - 110) / 260, 0.25, 1);
  paintRegion(i0, i1, { f, vFactor, vib: sim.tipPlunge > 0.2 && P.ap > 2.6 });
}
function finishProgram() {
  sim.running = false;
  sim.progIdx = -1;
  sim.spinning = false;
  const dia = (WP.r[10] * 2).toFixed(2);
  const ev = {
    dia: +dia,
    ra: +calcRa().toFixed(2),
    vol: +(WP.cutVol).toFixed(0),
  };
  sim.lastEval = ev;
  toast(`程序运行完成：φ${dia} 已成形，Ra≈${ev.ra} μm`, 'ok', 4200);
  showEval();
}

/* 切削体积（教学估算：两刀外圆去除体积） */
function computeCutVol() {
  let vol = 0;
  const cutR = (STOCK_R - P.ap * 1);
  const lenMm = Math.min(WP.cutLen, 70);
  vol += Math.PI * (STOCK_R * STOCK_R - Math.pow(STOCK_R - P.ap, 2)) * lenMm;
  return vol;
}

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
  front: { pos: [-8, 9.5, 24], tgt: [-1.5, 5.6, 0] },
  side: { pos: [14, 8, 15], tgt: [-1.5, 6, 0] },
  left: { pos: [26, 8, 0.01], tgt: [-2, 6, 0] },
  right: { pos: [-22, 9.5, 8], tgt: [-5, 5.8, 0] },
  top: { pos: [-1, 34, 0.01], tgt: [-1.5, 5.2, 0] },
  near: { pos: [-5.0, 7.6, 6.4], tgt: [-1.4, 6.0, -0.3] },
  far: { pos: [2, 15, 44], tgt: [-1.5, 5.5, 0] },
  'turret-near': { pos: [-2.6, 7.2, 3.4], tgt: [-0.7, 6.0, -0.9] },
  'chuck-near': { pos: [-1.4, 6.9, 2.0], tgt: [-3.9, 6.0, 0] },
  'panel-near': { pos: [2.4, 8.2, 5.0], tgt: [4.3, 8.3, 1.6] },
  'door-near': { pos: [-0.6, 7.8, 9.0], tgt: [-0.65, 6.2, 2.9] },
};

/* ============================== UI 工厂（复用 lab.css 的 ctl 视觉） ============================== */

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

/* 数据读数（每章 HUD 定义，5Hz 刷新） */
let hudApi = null;
let hudTick = 0;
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
  if (sim.running) stopProgram(true);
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
  const box = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => { if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20); });
    }
    if (box) box.innerHTML = `<b>${p.name}</b>${p.desc}`;
    const ch = CHAPTERS[currentCh];
    if (ch.pickInfo) ch.pickInfo(p);
  } else if (box) {
    box.innerHTML = '';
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
    if (key === 'workpiece') v.set(FACE_X + 0.5, CTR_Y + 0.8, 0.3);
    if (key === 'toolpost') v.set(carriage.position.x, CTR_Y + 0.6, -0.6);
    if (key === 'turret') v.set(carriage.position.x, 7.7, TURRET_Z - 0.4);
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

/* 工件坐标系箭头（ch3 显示） */
let axesGroup = null;
function buildAxes() {
  axesGroup = new THREE.Group();
  const org = new THREE.Vector3(FACE_X, CTR_Y, 0);
  axesGroup.add(new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), org, 1.5, 0xe8b04a, 0.18, 0.1)); // +Z 朝尾座
  axesGroup.add(new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), org, 1.2, 0x5aa8d9, 0.18, 0.1)); // +X 径向
  axesGroup.visible = false;
  scene.add(axesGroup);
}

/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '自动运行前发现防护门还开着，应该？', opts: ['先关好防护门再按循环启动', '直接启动，门开着看得清楚', '用手扶住门启动', '把门锁拆了再启动'], correct: 0, why: '防护门是数控车床第一道安全屏障：开门运行时工件、刀具、切屑都可能甩出伤人。循环启动前必须确认门已关好。' },
  { q: '开机后第一步「回参考点（回零）」的作用是？', opts: ['让电机预热', '建立机床坐标系基准', '清除加工余量', '给机床上润滑油'], correct: 1, why: '回参考点建立机床坐标系基准。跳过回零直接对刀，坐标可能错位，加工尺寸全部作废——本页第 3 章的告警演示就是后果。' },
  { q: '程序段 G01 X40. F0.18 的含义是？', opts: ['快速点定位到 X40', '以 0.18mm/r 进给直线插补至 X40', '主轴正转 40 转', '调用 40 号子程序'], correct: 1, why: 'G01 是直线插补（进给运动），F 为进给量；G00 才是快速点定位。直径编程时 X 值即直径尺寸。' },
  { q: '精车时发现表面粗糙度 Ra 偏大，优先调整？', opts: ['增大进给量 F', '适当减小进给量 F', '加大切削深度 ap', '降低切削液浓度'], correct: 1, why: '进给量 F 对 Ra 影响最直接：残留面积高度随 F 增大而增大。精车常用小 F 配较高转速获得低 Ra（本页第 6 章可联动验证）。' },
  { q: '车削中工件表面出现规律性振纹，最可能的原因是？', opts: ['工件悬伸过长刚性不足', '切削液太多', '程序写错了坐标', '卡盘扳手没拔'], correct: 0, why: '工艺系统刚性不足（悬伸过长、装夹松动）是振纹首因。可用尾座顶尖支承、缩短悬伸、减小 ap 解决。' },
  { q: '主轴正在旋转时能否测量工件直径？', opts: ['可以，用卡尺快速量', '转速低时可以', '不能，必须停机测量', '戴手套就能量'], correct: 2, why: '旋转工件旁严禁测量与触碰——铁的纪律。测量必须在主轴停止后进行，且严禁戴手套操作机床。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '安全规程与工艺常识过关，可以独立操作了。' : '回看第 1/3/6 章，重点复习安全规程与切削参数。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* 走刀评价卡 */
function showEval() {
  const ev = sim.lastEval;
  if (!ev) return;
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `
    <div class="ev-title">程序运行评价 · 外圆 φ40 + 端面</div>
    <div class="ev-row"><span>成形直径</span><b>φ${ev.dia} mm</b></div>
    <div class="ev-row"><span>估算 Ra</span><b>${ev.ra} μm</b></div>
    <div class="ev-row"><span>去除体积</span><b>≈ ${(ev.vol / 1000).toFixed(1)} cm³</b></div>
    <div class="ev-note">φ40 尺寸由两刀外圆车削获得；端面已车平。想改 Ra 回第 6 章调 F 后再试切。</div>`;
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '数控车床组成与安全',
  cam: { pos: [9, 11, 20], tgt: [-1.5, 5.2, 0] },
  lesson: `<p>数控车床由<b>主轴箱、卡盘、刀塔、尾座、床身导轨、防护罩、电柜与操作面板</b>组成。与普通车床最大的区别：进给运动由数控系统控制伺服驱动，刀塔可自动转位换刀。</p>
<p>点击模型中任意部件，右栏会给出名称与功能说明；「模型标签」可一键标注全部名称。</p>
<p class="hl">安全底线：程序启动前关好防护门；主轴旋转时禁止测量；卡盘钥匙用完即拔。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察整机，点击部件看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['最大回转直径', 'sw', `φ${SPEC.swingDia} mm`],
      ['主轴转速范围', 'sp', `${SPEC.speedMin}~${SPEC.speedMax} r/min`],
      ['主电机功率', 'kw', `${SPEC.motorKw} kW`],
      ['毛坯', 'wp', 'φ50 × 180 mm'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '机床操作面板',
  cam: { pos: [2.2, 8.4, 8.4], tgt: [4.3, 8.2, 1.6] },
  lesson: `<p>操作面板核心按键：<b>电源 → 方式选择（编辑/自动）→ 回参考点 → 主轴正转/停 → 循环启动 / 进给保持</b>，另有急停按钮。</p>
<p>操作顺序有讲究：<span class="hl">先上电，再回零；自动方式才允许循环启动</span>。右栏面板卡可以实际按一遍。</p>
<p class="hl">铁律：防护门没关好，循环启动会被拒绝。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', 'SYSTEM READY\n方式:编辑  门:关  参考:未回');
    lcd.id = 'gjLcd';
    const row1 = el('div', 'pn-row');
    const mkP = (label, key, cls) => {
      const b = el('button', 'gj-pbtn' + (cls ? ' ' + cls : ''), label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => { panelAction(key); refreshLcd(); });
      return b;
    };
    row1.append(mkP('电源', 'power'), mkP('回参考点', 'home'), mkP('方式:自动', 'mode-auto'));
    const row2 = el('div', 'pn-row');
    row2.append(mkP('主轴正转', 'spindle'), mkP('主轴停', 'spindle-stop'), mkP('方式:编辑', 'mode-edit'));
    const row3 = el('div', 'pn-row');
    const st = mkP('循环启动', 'cycle-start', 'grn');
    const fh = mkP('进给保持', 'feed-hold');
    const es = mkP('急停', 'estop', 'red');
    row3.append(st, fh, es);
    const row4 = el('div', 'pn-row');
    row4.append(mkP('防护门 开/关', 'door'), mkP('复位告警', 'reset'));
    wrap.append(lcd, row1, row2, row3, row4);
    c.appendChild(wrap);
    c.appendChild(mkHint('按「电源」上电 → 「回参考点」→ 「方式:自动」→ 关好门 → 「循环启动」试试完整开机流程'));
  },
  hud(box) {
    const c = hudCard([
      ['系统状态', 'pw', '断电'],
      ['方式', 'md', '编辑'],
      ['防护门', 'dr', '已关'],
      ['参考点', 'hm', '未回'],
      ['主轴', 'spn', '停止'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pw.innerHTML = sim.powered ? '<span class="ev-good">通电</span>' : '断电';
    c.md.textContent = sim.mode;
    c.dr.innerHTML = sim.doorClosed ? '已关' : '<span class="ev-bad">开着</span>';
    c.hm.innerHTML = sim.homed ? '<span class="ev-good">已回</span>' : '未回';
    c.spn.textContent = sim.spinning ? `${P.S} r/min` : '停止';
  },
});

CHAPTERS.push({
  title: '对刀与工件坐标系',
  cam: { pos: [3.0, 7.6, 5.2], tgt: [-2.2, 5.9, -0.2] },
  lesson: `<p>工件坐标系原点设在<b>右端面中心</b>（X0 Z0），+Z 指向尾座方向，X 为直径值。</p>
<p><span class="hl">分支练习</span>：规范流程是「回参考点 → 试切对刀」；如果跳过回零直接对刀，机床坐标系没有基准，坐标会错位告警。</p>
<p>试切对刀三步：<b>①车外圆见光 ②Z 向退离、停主轴测直径 ③把实测直径输入 X 刀补</b>。</p>`,
  enter() { if (axesGroup) axesGroup.visible = true; },
  leave() { if (axesGroup) axesGroup.visible = false; },
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按「回参考点」建立坐标系基准，再走试切流程；也可以故意先点「跳过回零」看告警。');
    cap.id = 'gjDialCap';
    const steps = el('div', 'gj-steps');
    steps.id = 'gjDialSteps';
    const mkStep = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => dialStep(key, b));
      steps.appendChild(b);
      return b;
    };
    const homeBtn = mkStep('① 回参考点', 'home');
    const skipBtn = mkStep('跳过回零·直接对刀（错误示范）', 'skip');
    const s1 = mkStep('② 车外圆见光', 'sliver');
    const s2 = mkStep('③ 退离停转·测直径', 'measure');
    const s3 = mkStep('④ 输入 X 刀补', 'input');
    const seq = ['sliver', 'measure', 'input'];
    let done = 0;
    function dialStep(key, btn) {
      if (key === 'home') {
        panelAction('home');
        homeBtn.classList.add('done');
        cap.textContent = '坐标系基准已建立。继续「车外圆见光」。';
      } else if (key === 'skip') {
        panelAction('skip-home');
        cap.innerHTML = '<b style="color:#c96b62">告警：坐标错位（工件坐标偏移 -3.7mm）。</b>点「回参考点」恢复基准后再对刀。';
      } else {
        if (!sim.homed) { toast('基准未建立：先回参考点再对刀', 'warn'); return; }
        if (key === 'sliver') {
          demoSliver();
          btn.classList.add('done');
          cap.textContent = '见光完成：当前直径读数记为 φ49（= 刀尖 X 基准）。继续退离测量。';
        } else if (key === 'measure') {
          sim.spinning = false;
          btn.classList.add('done');
          cap.textContent = '主轴已停。卡尺实测见光直径 φ49.02——这是刀尖的 X 坐标真值。';
        } else if (key === 'input') {
          btn.classList.add('done');
          cap.innerHTML = '<b style="color:#3fa96f">X 刀补输入完成，对刀结束。</b>坐标系就绪，可进入第 4 章看程序。';
        }
        done += 1;
      }
    }
    c.append(cap, steps, mkHint('对照 3D 视图：刀尖在端面附近见光一刀，就是 X 基准的来源'));
  },
  hud(box) {
    const c = hudCard([
      ['机床坐标系', 'mc', sim.homed ? '已建立' : '未建立'],
      ['工件原点', 'wo', '右端面中心'],
      ['刀尖 X 读数', 'tx', '—'],
      ['刀尖 Z 读数', 'tz', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mc.innerHTML = sim.homed ? '<span class="ev-good">已建立</span>' : '<span class="ev-bad">未建立</span>';
    c.tx.textContent = sim.tipX.toFixed(2);
    c.tz.textContent = sim.tipZ.toFixed(2);
  },
});

CHAPTERS.push({
  title: '程序结构与 G 代码',
  cam: { pos: [4.5, 9.5, 16], tgt: [0, 6, 0] },
  lesson: `<p>加工程序由<b>程序名（O0001）+ 程序段（N10…）</b>组成，每段一个指令行。常用 G 代码：</p>
<ul>
<li><code>G50</code> 主轴最高转速钳制</li>
<li><code>G00</code> 快速点定位（不切削）</li>
<li><code>G01</code> 直线插补（按 F 进给切削）</li>
<li><code>M03</code> 主轴正转 · <code>M05</code> 主轴停 · <code>T0101</code> 换刀+调刀补 · <code>M30</code> 程序结束</li>
</ul>
<p>右侧程序卡就是本页第 5 章要跑的完整程序。<span class="hl">点程序行，3D 刀尖会跳到该行终点位置</span>。</p>`,
  mount(c) {
    const prog = el('div', 'gj-prog');
    prog.id = 'gjProgList';
    PROGRAM.forEach((L, i) => {
      const row = el('div', 'pl', `<b>${L.n}</b>  ${L.code}${L.cm ? `<span class="cm">   （${L.cm}）</span>` : ''}`);
      row.dataset.i = i;
      row.addEventListener('click', () => {
        [...prog.children].forEach((x) => x.classList.remove('cur'));
        row.classList.add('cur');
        if (L.tool != null) { turretIndex(L.tool); sim.tipX = 52; sim.tipZ = 40; }
        else if (L.x != null) { sim.tipX = L.x; sim.tipZ = L.z; }
        if (L.spin) { P.S = L.spin; sim.spinning = true; }
      });
      prog.appendChild(row);
    });
    c.appendChild(prog);
    c.appendChild(mkHint('G00 走空程速度快，G01 才按 F 切削——看程序时先分清这两类行'));
  },
  hud(box) {
    const c = hudCard([
      ['程序名', 'pn', 'O0001'],
      ['程序段数', 'lc', `${PROGRAM.length} 行`],
      ['光标行', 'cur', '—'],
      ['编程方式', 'abs', '直径编程'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cur.textContent = sim.progIdx >= 0 ? PROGRAM[sim.progIdx].n : '—';
  },
});

CHAPTERS.push({
  title: '仿真加工（外圆+端面）',
  cam: { pos: [1.2, 8.0, 9.5], tgt: [-2, 6.2, 0] },
  lesson: `<p>把第 4 章的程序跑起来：刀塔转位换刀 → 主轴起转 → <b>两刀外圆（φ46 → φ40）+ 车端面</b>，毛坯剖面逐站成形。</p>
<p>观察三个细节：<span class="hl">进刀纹方向（F 决定纹距）、切屑颜色（温度）、端面车光后发亮</span>。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', '自动方式 待机\n门:关  参考:' + (sim.homed ? '已回' : '未回'));
    lcd.id = 'gjLcd';
    const row = el('div', 'pn-row');
    const mkP = (label, key, cls) => {
      const b = el('button', 'gj-pbtn' + (cls ? ' ' + cls : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => {
        if (key === 'prep') { autoPrep(); }
        else panelAction(key);
        refreshLcd();
      });
      return b;
    };
    row.append(mkP('一键开机准备', 'prep'), mkP('循环启动', 'cycle-start', 'grn'), mkP('进给保持', 'feed-hold'), mkP('急停', 'estop', 'red'));
    wrap.append(lcd, row);
    c.appendChild(wrap);
    const prog = el('div', 'gj-prog');
    prog.id = 'gjProgList';
    PROGRAM.forEach((L, i) => {
      const rowEl = el('div', 'pl', `<b>${L.n}</b>  ${L.code}${L.cm ? `<span class="cm">   （${L.cm}）</span>` : ''}`);
      rowEl.dataset.i = i;
      prog.appendChild(rowEl);
    });
    c.appendChild(prog);
    c.appendChild(mkHint('没做准备就按「循环启动」会被逐条拒绝——这就是真实机床的联锁逻辑'));
  },
  hud(box) {
    const c = hudCard([
      ['程序行', 'cur', '—'],
      ['刀尖 X / Z', 'tip', '—'],
      ['当前直径', 'dia', 'φ50.0'],
      ['切削速度 v', 'vv', '—'],
      ['估算功率', 'pw', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cur.textContent = sim.progIdx >= 0 ? PROGRAM[sim.progIdx].n : (sim.running ? '…' : '—');
    c.tip.textContent = `${sim.tipX.toFixed(1)} / ${sim.tipZ.toFixed(1)}`;
    const r = WP.r[10] * 2;
    c.dia.textContent = `φ${r.toFixed(1)}`;
    c.vv.textContent = sim.spinning ? `${calcV(r).toFixed(0)} m/min` : '—';
    c.pw.textContent = sim.spinning ? `${calcP(r).toFixed(2)} kW` : '—';
  },
});

CHAPTERS.push({
  title: '刀补与参数联动',
  cam: { pos: [0.4, 7.2, 4.6], tgt: [-2.2, 6.0, -0.2] },
  lesson: `<p>切削三要素 <b>S（转速）/ F（进给量）/ ap（切深）</b>直接决定加工质量与效率：</p>
<ul><li><b>F</b> 最影响 Ra——精车取小 F</li>
<li><b>v = πDN/1000</b>，硬质合金车 45 钢 v 超 180 m/min 刀具寿命骤降（超限告警）</li>
<li><b>P = kc·ap·F·v/60000</b>，超电机 75% 额定 → 过载告警</li></ul>
<p><b>磨耗刀补</b>：刀具磨损后尺寸变大，输入负磨耗修正。改参数后点「试切验证」看 3D 表面变化。</p>`,
  mount(c) {
    const sS = mkSlider({ label: '主轴转速 S', min: 200, max: 2000, step: 50, value: P.S, unit: ' r/min', onInput: (v) => { P.S = v; if (sim.spinning) checkLimits(); } });
    const sF = mkSlider({ label: '进给量 F', min: 0.05, max: 0.4, step: 0.01, value: P.F, onInput: (v) => { P.F = v; } });
    const sAp = mkSlider({ label: '切深 ap', min: 0.5, max: 4, step: 0.5, value: P.ap, unit: ' mm', onInput: (v) => { P.ap = v; } });
    const sW = mkSlider({ label: '磨耗刀补（X 向）', min: -0.3, max: 0.3, step: 0.05, value: P.wear, onInput: (v) => { P.wear = v; } });
    c.append(sS, sF, sAp, sW);
    c.appendChild(mkWideBtn('▶ 试切验证（车一刀见效果）', () => demoCut()));
    c.appendChild(mkHint('把 S 拉到 2000 看超速告警；把 ap 拉到 4、F 拉满看过载告警'));
  },
  hud(box) {
    const c = hudCard([
      ['切削速度 v', 'vv', '—'],
      ['估算 Ra', 'ra', '—'],
      ['估算功率 P', 'pw', '—'],
      ['单刀时间 T', 'tt', '—'],
      ['成形直径', 'dia', 'φ40.00'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const d = Math.max(20, STOCK_R * 2 - P.ap * 2);
    const warn1 = overSpeed() ? ' <span class="ev-bad">超限</span>' : '';
    const warn2 = overLoad(d) ? ' <span class="ev-bad">过载</span>' : '';
    c.vv.innerHTML = calcV(d).toFixed(0) + ' m/min' + warn1;
    c.ra.innerHTML = calcRa().toFixed(2) + ' μm';
    c.pw.innerHTML = calcP(d).toFixed(2) + ' kW' + warn2;
    c.tt.innerHTML = calcTone(70).toFixed(0) + ' s';
    c.dia.textContent = `φ${(40 + P.wear * 2).toFixed(2)}`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-5, 11.5, 22], tgt: [-1.5, 5.2, 0] },
  lesson: `<p>数控车工安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>开机先<b>回参考点</b>，坐标系基准不可跳</div>
<div>程序启动前<b>关好防护门</b>，门内有人禁止启动</div>
<div>主轴旋转<b>禁止测量</b>、禁止触碰工件与切屑</div>
<div>卡盘钥匙<b>用完立即拔下</b></div>
<div>操作机床<b>禁止戴手套</b>，长发入帽</div>
<div>清除切屑用钩刷，<b>禁止徒手</b></div>
<div>刀具离开工件后再启动主轴</div>
<div>异常响声/异味<b>立即急停</b>报告</div>
<div>电柜门由专业人员开启</div>
<div>工作结束清理机床、导轨涂油保养</div>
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

/* 对刀分支与试切辅助动作 */
function demoSliver() {
  if (sim.running) return;
  sim.spinning = true;
  sim.tipX = 49; sim.tipZ = 2;
  sim.fromX = 52; sim.fromZ = 2; sim.toX = 49; sim.toZ = -12;
  sim.progDur = 1.2; sim.progT = 0; sim.activeF = 0.1;
  sim.running = true;
  sim.progIdx = 4; // 界面上挂在 G00 行不动（演示模式）
  sim.demoMode = true;
}
function demoCut() {
  if (sim.running) return;
  checkLimits();
  sim.spinning = true;
  sim.fromX = 45; sim.fromZ = 2; sim.toX = 45; sim.toZ = -30;
  const targetR = 45 / 2 - P.wear;
  sim.progDur = 1.6; sim.progT = 0; sim.activeF = P.F;
  sim.running = true;
  sim.progIdx = 4;
  sim.demoMode = true;
  sim.demoEval = true;
  toast(`试切一刀：F=${P.F.toFixed(2)} ap=${P.ap}——观察进刀纹与 Ra 读数`, 'ok', 3600);
}
function checkLimits() {
  if (overSpeed()) setAlarm(`切削速度 ${calcV(STOCK_R * 2).toFixed(0)} m/min 超限（硬质合金车钢 ≤180），刀具寿命骤降`);
  else if (overLoad(Math.max(20, STOCK_R * 2 - P.ap * 2))) setAlarm(`估算功率 ${calcP(50).toFixed(2)} kW 超电机 75% 额定，存在闷车风险`);
  else clearAlarm();
}
function autoPrep() {
  if (!sim.powered) panelAction('power');
  panelAction('home');
  panelAction('mode-auto');
  if (!sim.doorClosed) panelAction('door');
  toast('开机准备完成：上电 → 回零 → 自动 → 门已关', 'ok');
}
function refreshLcd() {
  const lcd = $('gjLcd');
  if (!lcd) return;
  const runLine = sim.progIdx >= 0 ? PROGRAM[sim.progIdx].n : '0000';
  lcd.innerHTML = sim.alarm
    ? `<b>ALM</b> ${sim.alarm.slice(0, 26)}\n方式:${sim.mode}  门:${sim.doorClosed ? '关' : '开'}  参考:${sim.homed ? '已回' : '未回'}`
    : `X ${sim.tipX.toFixed(3)}   Z ${sim.tipZ.toFixed(3)}\n方式:${sim.mode}  门:${sim.doorClosed ? '关' : '开'}  参考:${sim.homed ? '已回' : '未回'}  <b>${runLine}</b>`;
}

/* ============================== 顶栏工具与快捷键 ============================== */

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
    const key = 'edulab-gjcl-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'turret-near', 'chuck-near', 'panel-near', 'door-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  sim.spinAngle = 0.65;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4 || i === 5) { // 仿真/刀补章截图预置成形工件
      for (let k = 0; k <= 35; k++) WP.r[k] = 20;
      WP.cutLen = 70; WP.faced = true;
      paintStockSurface();
      const vFactor = 0.85;
      for (const rg of [[0, 35, 0.18], [36, 44, 0.2]]) paintRegion(rg[0], rg[1], { f: rg[2], vFactor, vib: false });
      paintFace('fresh');
      rebuildWork();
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
  camera.lookAt(controls.target);
  controls.update();
  sim.turretAngle = -sim.turretTarget * (Math.PI / 2); // 钉死刀塔角度
  turretDisc.rotation.y = sim.turretAngle;
  window.__gjStill = true;
}

/* ============================== 主循环 ============================== */

const clock = new THREE.Clock();
let hudTimer = 0;
let lcdTimer = 0;
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  // 主轴视觉转速（真实最高 2000rpm 视觉不可辨，按比例压缩）
  const nTarget = sim.spinning ? THREE.MathUtils.clamp(P.S / 60 / 10, 0, 3.4) : 0;
  sim.nVisual += (nTarget - sim.nVisual) * Math.min(1, dt * 2.5);
  sim.spinAngle = (sim.spinAngle + sim.nVisual * 2 * Math.PI * dt) % (Math.PI * 2);
  spindleGroup.rotation.x = sim.spinAngle;
  // 程序运行
  if (sim.running) {
    if (sim.demoMode) {
      sim.progT += dt;
      const k = THREE.MathUtils.clamp(sim.progT / sim.progDur, 0, 1);
      const e = k;
      sim.tipX = sim.fromX + (sim.toX - sim.fromX) * e;
      sim.tipZ = sim.fromZ + (sim.toZ - sim.fromZ) * e;
      const targetR = sim.toX / 2 - P.wear;
      const zHi = Math.max(sim.fromZ, sim.tipZ), zLo = Math.min(sim.fromZ, sim.tipZ);
      const i0 = Math.max(0, Math.floor(-zHi / 2)), i1 = Math.min(N_ST - 1, Math.ceil(-zLo / 2));
      if (i1 >= i0 && targetR < STOCK_R) {
        let touched = false;
        for (let i = i0; i <= i1; i++) { if (WP.r[i] > targetR) { WP.r[i] = targetR; touched = true; } }
        if (touched) {
          rebuildWork();
          const v = calcV((STOCK_R - P.ap) * 2);
          const vFactor = THREE.MathUtils.clamp(1.1 - Math.abs(v - 110) / 260, 0.25, 1);
          paintRegion(i0, i1, { f: sim.activeF || P.F, vFactor, vib: P.ap > 2.6 });
        }
        if (rnd() > 0.5) spawnChip(zToX(sim.tipZ), CTR_Y + targetR * U, 0.12, true);
      }
      sim.tipPlunge = THREE.MathUtils.clamp((STOCK_R + 1 - targetR) * U, -0.05, 0.28);
      stepChips(dt);
      if (k >= 1) {
        sim.running = false;
        sim.demoMode = false;
        sim.progIdx = -1;
        sim.tipPlunge = 0;
        if (sim.spinning) sim.spinning = false;
        if (sim.demoEval) { toast(`试切完成：Ra≈${calcRa().toFixed(2)} μm（F=${P.F.toFixed(2)}）`, 'ok', 3800); sim.demoEval = false; }
        else toast('见光完成：直径读数即刀尖 X 基准', 'ok', 3200);
      }
    } else {
      stepProgram(dt);
      stepChips(dt);
      // 程序列表高亮
      const pl = document.querySelector('#gjProgList');
      if (pl) {
        [...pl.children].forEach((row, i) => {
          row.classList.toggle('cur', i === sim.progIdx);
          row.classList.toggle('done', i < sim.progIdx);
        });
      }
    }
  }
  stepTurret(dt);
  // 滑板/刀具跟随：滑板沿 X（工件 Z 向），刀尖距轴线=当前切削半径
  const rTipMm = Math.max(((sim.running || sim.demoMode) ? (sim.toX / 2 - P.wear) : STOCK_R + 1.5), 3);
  carriage.position.x = THREE.MathUtils.clamp(zToX(sim.tipZ), -4.2, 5.2);
  toolArm.position.set(carriage.position.x, CTR_Y, 0);
  const rTipU = Math.min(rTipMm * U, 0.42);
  toolHolder.position.z = -0.45 - rTipU;
  toolBit.position.z = -rTipU;
  sim.tipPlunge = THREE.MathUtils.clamp((STOCK_R - rTipMm) * U, -0.06, 0.3);
  if (sim.homeFlash > 0) sim.homeFlash -= dt;
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); }
  lcdTimer += dt;
  if (lcdTimer > 0.5) { lcdTimer = 0; refreshLcd(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjCncLathe = {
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
  panelAction,
  setParams(o) { Object.assign(P, o); },
  runProgram: () => { if (!sim.powered) panelAction('power'); panelAction('home'); panelAction('mode-auto'); startProgram(); },
  stopProgram,
  turretIndex,
  demoCut,
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      powered: sim.powered, mode: sim.mode, doorClosed: sim.doorClosed, homed: sim.homed,
      alarm: sim.alarm, running: sim.running, progIdx: sim.progIdx,
      turretIdx: sim.turretIdx, spinning: sim.spinning,
      S: P.S, F: P.F, ap: P.ap, wear: P.wear,
      v: +calcV(Math.max(20, STOCK_R * 2 - P.ap * 2)).toFixed(1),
      ra: +calcRa().toFixed(2),
      pw: +calcP(Math.max(20, STOCK_R * 2 - P.ap * 2)).toFixed(2),
      tOne: +calcTone(70).toFixed(1),
      dia: +(40 + P.wear * 2).toFixed(2),
      cutLen: WP.cutLen, faced: WP.faced, rAct: +(WP.r[10] * 2).toFixed(2),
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
  bedBuild();
  headstockBuild();
  turretBuild();
  tailstockBuild();
  enclosureBuild();
  cabinetBuild();
  panelBuild();
  stockBuild();
  ensureSurfaceTex();
  resetWorkpiece(true);
  bindParts(machine);
  scene.add(machine);
  initChips();
  buildAxes();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjCncLathe.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cnc-lathe] boot failed:', err);
}
