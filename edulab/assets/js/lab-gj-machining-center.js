/* EduLab · 工匠学院 lab-gj-machining-center.js — 加工中心换刀三维互动实训（机械加工方向·立式加工中心）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由数控铣床版复制改编（GJ-06 批 GJ-49）。
   培训依据：《数控铣工国家职业标准》（2008 版·教学参考），来源：人力资源社会保障部颁布。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（刀库/机械手/换刀/T 代码/M06/斗笠式刀库/撞刀）与通用加工中心教材一致。
   教学核心：立式加工中心换刀专章（斗笠式刀库 20 刀位+回转机械手）——
     换刀四步动画：抓刀→拔刀→旋转 180°→插刀（T 代码选刀联动刀库转位）；
     分支：换刀位置未抬刀（主轴停工件上方）→ 拔刀撞刀告警（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学基准（mm）
const SPEC = {
  tableW: 500, tableD: 400,     // 工作台面
  spindleBT: 'BT40',            // 主轴锥孔
  sMin: 600, sMax: 2400,        // 转速范围（超限阈值 2400）
  fMax: 300,                    // 进给上限（超限告警）
  toolDia: 10,                  // 立铣刀 φ10
  wpW: 120, wpD: 80, wpH: 30,   // 毛坯
  depthFinal: 4,                // 轮廓最终深度
};

const P = { S: 1200, F: 120, ap: 2 }; // 主轴转速 / 进给 / 每层切深

// 演示程序：矩形轮廓（±45, ±30，四角 R20）两层铣削（CCW 轮廓 → 拐角 G03）
const PROGRAM = [
  { n: 'O0002', code: 'O0002（矩形轮廓·R20 圆角）', m: 'title' },
  { n: 'N10', code: 'G54 G90 G17', cm: '工件坐标系·绝对编程·XY 平面' },
  { n: 'N20', code: 'T01 M06', cm: '选 1 号刀：φ10 立铣刀', tool: 1 },
  { n: 'N30', code: 'S1200 M03', cm: '主轴正转 1200 r/min', spin: 1200 },
  { n: 'N40', code: 'G00 Z5.', cm: '快速抬刀到安全高度', z: 5, rapid: true },
  { n: 'N50', code: 'G00 X-25. Y-30.', cm: '定位到下刀点（底边中点左）', x: -25, y: -30, rapid: true },
  { n: 'N60', code: 'G01 Z-2. F80.', cm: '第一层下刀 2mm', z: -2, f: 80 },
  { n: 'N70', code: 'G01 X25. F120.', cm: '铣底边直线', x: 25, y: -30, f: 120 },
  { n: 'N80', code: 'G03 X45. Y-10. R20.', cm: '右下角圆弧（逆时针插补）', arc: 1 },
  { n: 'N90', code: 'G01 Y30.', cm: '铣右边直线', x: 45, y: 30, f: 120 },
  { n: 'N100', code: 'G03 X25. Y50.  …（示例行，见下）', cm: '', ghost: true },
  { n: 'N110', code: 'G01 X-25. / G03 X-45. Y-10.', cm: '剩余两角同向判别', ghost: true },
  { n: 'N120', code: 'G01 X-25. Y-30.', cm: '闭合轮廓', x: -25, y: -30, f: 120 },
  { n: 'N125', code: 'T02 M06', cm: '换 2 号刀：φ16 键槽铣刀（先抬刀再换）', tool: 2 },
  { n: 'N130', code: 'G01 Z-4. F80.', cm: '第二层下刀至 -4', z: -4, f: 80 },
  { n: 'N140', code: '（轮廓第二圈同 N70~N120）', cm: '', ghost: true },
  { n: 'N150', code: 'G00 Z50.', cm: '抬刀返回安全高度', z: 50, rapid: true },
  { n: 'N160', code: 'M05 M30', cm: '主轴停·程序结束', end: true },
];

/* 轮廓几何：CCW 矩形 + 四角 R20 圆弧（工作件坐标，mm，原点=毛坯顶面中心） */
const CONTOUR = (() => {
  const pts = [];
  const x0 = -25, x1 = 25, yTop = 10, yBot = -10, R = 20;
  // 底边右向
  pts.push({ x: x0, y: yBot });
  pts.push({ x: x1, y: yBot, segEnd: true });
  // 右下角 G03（圆心 (25, -10)? 圆弧圆心在拐角内：(x1, yBot+0)…切线连续：圆心 (25, -10)+(0,0)?）
  // 正确圆心：使圆弧与底边(y=-30)相切于 x=25，与右边(x=45)相切于 y=-10 → 圆心 (25, -10) R20
  arc(pts, 25, -10, R, Math.atan2(-30 - -10, 25 - 25) - Math.PI / 2, 0, false);
  // 右边
  pts.push({ x: 45, y: 10, segEnd: true });
  // 右上角：圆心 (25, 10)
  arc(pts, 25, 10, R, 0, Math.PI / 2, false);
  // 顶边
  pts.push({ x: -25, y: 10, segEnd: true });
  // 左上角：圆心 (-25, 10)
  arc(pts, -25, 10, R, Math.PI / 2, Math.PI, false);
  // 左边
  pts.push({ x: -45, y: -10, segEnd: true });
  // 左下角：圆心 (-25, -10)
  arc(pts, -25, -10, R, Math.PI, Math.PI * 1.5, false);
  pts.push({ x: x0, y: yBot, segEnd: true });
  function arc(arr, cx, cy, r, a0, a1, cw) {
    const N = 14;
    for (let i = 1; i <= N; i++) {
      const t = a0 + (a1 - a0) * (i / N);
      arr.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r, segEnd: i === N, arc: true, cw });
    }
  }
  return pts;
})();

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 数控铣床。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 46, 100);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(11, 12, 22);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 6.5, 0);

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
  const topl = new THREE.PointLight(0xe8f1fa, 60, 46, 2);
  topl.position.set(0, 17, 5);
  scene.add(topl);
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

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0xd4d9dc, roughness: 0.42, metalness: 0.08, clearcoat: 0.7, clearcoatRoughness: 0.24 }),
  shellDark: () => new THREE.MeshPhysicalMaterial({ color: 0x3c4650, roughness: 0.5, metalness: 0.14, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  panel: () => new THREE.MeshPhysicalMaterial({ color: 0x99a4ab, roughness: 0.44, metalness: 0.1, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  base: () => stdMat(0x2f363d, 0.62, 0.3),
  iron: () => stdMat(0x46525c, 0.68, 0.28),
  way: () => stdMat(0xb9c2c9, 0.3, 0.85),
  spindle: () => stdMat(0xb8bec4, 0.32, 0.85),
  holder: () => stdMat(0x584f3e, 0.42, 0.6), // BT40 刀柄
  carbide: () => stdMat(0x3a3f45, 0.3, 0.75), // 硬质合金立铣刀（黑）
  carbideEdge: () => stdMat(0xc9a24a, 0.35, 0.5),
  dial: () => stdMat(0x24292e, 0.5, 0.4),
  handle: () => stdMat(0xb04a3a, 0.5, 0.3),
  seam: () => stdMat(0x232a30, 0.7, 0.2),
  plate: () => stdMat(0x9aa2a8, 0.4, 0.6),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }),
  vise: () => stdMat(0x4b535b, 0.42, 0.7),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  alu: () => new THREE.MeshStandardMaterial({ color: 0xb9c0c7, roughness: 0.5, metalness: 0.22 }),
  lampGreen: () => new THREE.MeshStandardMaterial({ color: 0x1d3a28, emissive: 0x2fae5e, emissiveIntensity: 1.6, roughness: 0.4 }),
  lampRed: () => new THREE.MeshStandardMaterial({ color: 0x3a1d1d, emissive: 0xd9483a, emissiveIntensity: 0.4, roughness: 0.4 }),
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

/* 部件注册表（点选识别 + 标签，≥10） */
const PARTS = [
  { key: 'column', name: '立柱', anchor: [0, 9.5, -4.4], desc: '机床支承骨架，主轴头沿立柱导轨垂向（Z 向）移动；立柱刚性直接影响铣削精度。' },
  { key: 'head', name: '主轴头（铣头）', anchor: [0, 13.8, -1.8], desc: '内装主轴组件与变频电机；Z 向进给靠主轴头沿立柱导轨完成。' },
  { key: 'spindle', name: '主轴（BT40）', anchor: [0, 12.5, 0], desc: '带动刀具旋转的主运动（S 指令）；锥孔 BT40，拉钉拉紧刀柄。' },
  { key: 'holder', name: '刀柄（ER 弹簧夹头）', anchor: [0, 10.0, 0], desc: '连接主轴与刀具，装 φ10 立铣刀；装刀后须检查夹紧力矩与跳动。' },
  { key: 'tool', name: '主轴刀具（T01 φ10 立铣）', anchor: [0, 8.2, 0], desc: '当前主轴上的刀具：换刀四步完成后由机械手装入的新刀——加工中心按 T 代码自动选刀，人工只换磨损件。' },
  { key: 'magazine', name: '斗笠式刀库（20 刀位）', anchor: [5.4, 9.6, -0.4], desc: '刀库盘环列 20 个刀位口袋：T 代码选刀后刀库转位把目标刀送到交接位——换刀准备时间与主轴加工时间重合是加工中心效率的关键。' },
  { key: 'arm', name: '回转机械手', anchor: [2.7, 12.4, 0], desc: '机械手双爪抓刀：180° 回转同时完成「卸旧刀+装新刀」——四步节奏 抓刀→拔刀→旋转→插刀（本页第 4 章动画）。' },
  { key: 'table', name: '工作台', anchor: [0, 3.3, 3.4], desc: 'T 形槽工作台，X/Y 向进给；工件经平口钳装夹其上。' },
  { key: 'vise', name: '平口钳', anchor: [0, 5.6, -4.2], desc: '常用夹具（标准术语「平口钳」）：固定钳口找正后装夹毛坯，垫铁托底，铜棒敲实再锁紧。' },
  { key: 'handwheel', name: '手轮（电子手轮）', anchor: [4.6, 3.6, 2.8], desc: '手动微进给：手轮 ×100/×10/×1 三挡倍率，对刀时每格 0.001mm。' },
  { key: 'guide', name: '导轨', anchor: [0, 2.4, 1.4], desc: '工作台沿导轨滑动，导轨精度决定进给定位精度；禁止在导轨面上放工量具。' },
  { key: 'guard', name: '防护罩', anchor: [2.2, 10.6, 2.4], desc: '全封闭防护门：程序运行前必须关好，防止切屑与刀具伤人。' },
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
const tableGroup = new THREE.Group();   // 工作台组件（X/Y 联动走刀：整体平移）
let spindleGroup, headGroup, guardGroup, ledGreen, ledRed, panelScreenMat;
let magDisc = null, armGroup = null, armGripA = null, armGripB = null, spindleToolMesh = null;
let wpGroup, surfMesh, surfGeo;
const WP_TOP_U = 7.0;     // 毛坯顶面场景高度（wpGroup.position.y）
const WP_H = 3.0;         // 毛坯厚（30mm）
const GRID_X = 64, GRID_Z = 44;
const cutH = new Float32Array((GRID_X + 1) * (GRID_Z + 1)); // 各格切除深度 mm（0=未切）

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(58, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -5; i <= 5; i++) {
    lines.push([box(0.04, 0.01, 20), i * 2.6, 0.02, 0]);
    lines.push([box(26, 0.01, 0.04), 0, 0.02, i * 1.9]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.32 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}

/* 底座 + 床身 + 导轨（底座 0..1.4，导轨顶 2.3） */
function bedBuild() {
  const g = partGroup(machine, 'base0'); // 底座不计部件
  g.name = 'part-none';
  g.add(mesh(box(16.5, 1.4, 7.6), CM.base(), { p: [0, 0.7, 0], cast: true, recv: true }));
  g.add(mesh(box(16.3, 0.2, 7.4), CM.seam(), { p: [0, 1.5, 0] }));
  const gd = partGroup(machine, 'guide');
  gd.add(bakedMesh([
    [box(12.6, 0.4, 0.5), 0, 2.05, 1.1],
    [box(12.6, 0.4, 0.5), 0, 2.05, -1.1],
    [box(12.6, 0.18, 0.62), 0, 1.86, 1.1],
    [box(12.6, 0.18, 0.62), 0, 1.86, -1.1],
  ], CM.way()));
}

/* 工作台组件（沿 X/Y 走刀：scene x=程序-X，scene z=程序-Y） */
function tableBuild() {
  tableGroup.name = 'part-table';
  tableGroup.add(mesh(box(12.4, 0.7, 8.2), CM.iron(), { p: [0, 2.6, 0], cast: true, recv: true }));
  // T 形槽
  tableGroup.add(bakedMesh([
    [box(12.5, 0.06, 0.18), 0, 2.97, -2.4],
    [box(12.5, 0.06, 0.18), 0, 2.97, -1.2],
    [box(12.5, 0.06, 0.18), 0, 2.97, 0],
    [box(12.5, 0.06, 0.18), 0, 2.97, 1.2],
    [box(12.5, 0.06, 0.18), 0, 2.97, 2.4],
  ], CM.seam()));
  machine.add(tableGroup);
}

/* 平口钳 + 毛坯（随工作台移动；钳口夹毛坯 80mm 对边） */
function viseBuild() {
  const vg = partGroup(tableGroup, 'vise');
  vg.add(mesh(box(2.0, 0.9, 9.6), CM.vise(), { p: [0, 3.4, 0], cast: true, recv: true }));      // 钳座导轨
  vg.add(mesh(box(3.4, 1.9, 0.9), CM.vise(), { p: [0, 4.8, -4.2], cast: true }));               // 固定钳口
  vg.add(mesh(box(3.4, 1.9, 0.9), CM.vise(), { p: [0, 4.8, 4.2], cast: true }));                // 活动钳口
  vg.add(mesh(cyl(0.3, 0.3, 8.4, 16), CM.steel(), { p: [0, 3.62, 0], r: [Math.PI / 2, 0, 0], cast: true })); // 丝杠
  vg.add(mesh(cyl(0.5, 0.5, 0.26, 24), CM.dial(), { p: [0, 3.62, 4.85], r: [Math.PI / 2, 0, 0] }));          // 手柄座
  // 手轮（电子手轮挂座）
  const hw = partGroup(tableGroup, 'handwheel');
  hw.add(mesh(cyl(0.5, 0.5, 0.22, 28), CM.dial(), { p: [4.6, 3.35, 2.6], r: [Math.PI / 2, 0, 0], cast: true }));
  hw.add(bakedMesh([
    [cyl(0.07, 0.07, 0.3, 8), 0.4, 3.35, 2.78],
    [cyl(0.07, 0.07, 0.3, 8), -0.4, 3.35, 2.78],
    [cyl(0.07, 0.07, 0.3, 8), 0.2, 3.35, 2.78, 0, 0, 0.9],
    [cyl(0.07, 0.07, 0.3, 8), -0.2, 3.35, 2.78, 0, 0, -0.9],
  ], CM.handle()));
  // 毛坯（钳口夹持 80mm 对边，底面落在钳座轨顶 3.85+0.1）
  wpGroup = new THREE.Group();
  wpGroup.name = 'part-none';
  // 毛坯顶面高度场
  surfGeo = new THREE.PlaneGeometry(12, 8, GRID_X, GRID_Z);
  surfGeo.rotateX(-Math.PI / 2);
  surfMesh = new THREE.Mesh(surfGeo, CM.alu().clone());
  surfMesh.castShadow = true;
  surfMesh.receiveShadow = true;
  wpGroup.add(surfMesh);
  // 毛坯侧壁 + 底
  wpGroup.add(bakedMesh([
    [box(12, WP_H, 0.24), 0, -WP_H / 2, 4.0 - 0.06],
    [box(12, WP_H, 0.24), 0, -WP_H / 2, -4.0 + 0.06],
    [box(0.24, WP_H, 8 - 0.12), -6.0 + 0.06, -WP_H / 2, 0],
    [box(0.24, WP_H, 8 - 0.12), 6.0 - 0.06, -WP_H / 2, 0],
    [box(11.9, 0.3, 7.9), 0, -WP_H - 0.15, 0],
  ], CM.alu()));
  wpGroup.position.set(0, 7.0, 0); // 顶面 y=7.0，底面 3.85（钳座轨顶，贴合）
  tableGroup.add(wpGroup);
}

/* 立柱 + 主轴头 + 主轴 + 刀柄 + 刀具 */
function columnBuild() {
  const col = partGroup(machine, 'column');
  col.add(mesh(box(4.2, 13.6, 2.4), CM.shell(), { p: [0, 8.2, -4.3], cast: true, recv: true }));
  col.add(bakedMesh([
    [box(4.3, 0.3, 2.5), 0, 15.1, -4.3],
    [box(0.08, 13.6, 0.08), -2.05, 8.2, -3.02],
    [box(0.08, 13.6, 0.08), 2.05, 8.2, -3.02],
  ], CM.seam()));
  col.add(mesh(box(1.4, 0.5, 0.06), CM.plate(), { p: [0, 12.6, -3.0] }));

  headGroup = partGroup(machine, 'head');
  headGroup.add(mesh(box(3.6, 2.6, 2.6), CM.shellDark(), { p: [0, 13.6, -1.6], cast: true }));
  headGroup.add(mesh(box(3.7, 0.4, 2.7), CM.seam(), { p: [0, 15.0, -1.6] }));
  // 主轴（刀尖对准毛坯顶面 y=7.1；Z0 时刀尖 7.1）
  spindleGroup = new THREE.Group();
  spindleGroup.name = 'part-spindle';
  spindleGroup.position.set(0, 0, 0);
  spindleGroup.add(mesh(cyl(0.62, 0.62, 2.4, 32), CM.spindle(), { p: [0, 12.5, 0], cast: true }));
  spindleGroup.add(mesh(cyl(0.78, 0.62, 0.5, 32), CM.spindle(), { p: [0, 11.35, 0] }));
  // 刀柄 BT40
  const holder = partGroup(spindleGroup, 'holder');
  holder.add(mesh(cyl(0.5, 0.42, 1.1, 28), CM.holder(), { p: [0, 10.2, 0], cast: true }));
  holder.add(mesh(cyl(0.44, 0.44, 0.9, 24), CM.holder(), { p: [0, 9.3, 0] }));
  // 立铣刀 φ10（底端 = 刀尖 y=7.1）
  const tool = partGroup(spindleGroup, 'tool');
  tool.add(mesh(cyl(0.5, 0.5, 0.5, 28), CM.carbideEdge(), { p: [0, 8.6, 0] }));
  tool.add(mesh(cyl(0.25, 0.25, 1.4, 24), CM.carbide(), { p: [0, 7.7, 0], cast: true }));
  tool.add(bakedMesh([
    [box(0.56, 0.1, 0.08), 0, 7.4, 0],
    [box(0.56, 0.1, 0.08), 0, 7.8, 0],
  ], CM.carbideEdge()));
  headGroup.add(spindleGroup);
}

/* 防护罩（钢框架 + 玻璃） */
function guardBuild() {
  guardGroup = new THREE.Group();
  guardGroup.name = 'part-guard';
  const f = CM.shellDark();
  const ZF = 5.2, ZB = -5.6, XL = -8.4, XR = 8.4;
  guardGroup.add(bakedMesh([
    [box(0.26, 12.4, 0.26), XL, 7.6, ZF],
    [box(0.26, 12.4, 0.26), XL, 7.6, ZB],
    [box(0.26, 12.4, 0.26), XR, 7.6, ZF],
    [box(0.26, 12.4, 0.26), XR, 7.6, ZB],
    [box(17.1, 0.26, 0.26), 0, 13.6, ZF],
    [box(17.1, 0.26, 0.26), 0, 13.6, ZB],
    [box(17.1, 0.26, 0.26), 0, 1.6, ZF],
    [box(0.26, 0.26, 10.8 + 0.26), XL, 13.6, -0.2],
    [box(0.26, 0.26, 11.06), XR, 13.6, -0.2],
  ], f));
  const gm = (geo, p) => { const m = mesh(geo, CM.glass(), { p }); m.userData.noPick = true; return m; };
  guardGroup.add(gm(box(16.6, 0.08, 10.4), [0, 13.52, -0.2]));
  guardGroup.add(gm(box(16.6, 11.8, 0.08), [0, 7.6, ZB + 0.06]));
  guardGroup.add(gm(box(0.08, 11.8, 10.4), [XL + 0.06, 7.6, -0.2]));
  guardGroup.add(gm(box(0.08, 11.8, 10.4), [XR - 0.06, 7.6, -0.2]));
  guardGroup.add(gm(box(4.6, 11.6, 0.08), [5.8, 7.6, ZF - 0.06]));
  guardGroup.add(gm(box(4.6, 11.6, 0.08), [-5.8, 7.6, ZF - 0.06]));
  // 滑动门（前中段）
  const door = new THREE.Group();
  door.add(gm(box(6.6, 11.4, 0.1), [0, 0, 0]));
  door.add(bakedMesh([
    [box(6.8, 0.24, 0.18), 0, 5.7, 0],
    [box(6.8, 0.24, 0.18), 0, -5.7, 0],
    [box(0.18, 11.4, 0.18), 3.3, 0, 0],
    [box(0.18, 11.4, 0.18), -3.3, 0, 0],
    [box(0.6, 0.1, 0.22), 2.4, 0, 0.16],
  ], f));
  door.position.set(0, 7.6, ZF - 0.05);
  const stripeTex = makeStripeTexture();
  door.add(mesh(box(6.8, 0.32, 0.2), new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 }), { p: [0, 5.95, 0] }));
  guardGroup.add(door);
  ledGreen = new THREE.Mesh(box(0.3, 0.3, 0.14), CM.lampGreen());
  ledGreen.position.set(XR, 12.8, ZF + 0.08);
  ledRed = new THREE.Mesh(box(0.3, 0.3, 0.14), CM.lampRed());
  ledRed.position.set(XR - 0.44, 12.8, ZF + 0.08);
  guardGroup.add(ledGreen, ledRed);
  machine.add(guardGroup);
}
/* 斗笠式刀库（20 刀位圆盘，轴沿 X 朝主轴）+ 回转机械手（GJ-49 核心新增） */
function magazineBuild() {
  const g = new THREE.Group();
  g.name = 'part-magazine';
  const mx = 5.4, my = 9.6, mz = -0.4;
  // 刀库支座立柱（贴立柱右侧）
  g.add(mesh(box(0.7, 1.2, 1.6), CM.base(), { p: [mx, my - 1.3, mz], cast: true }));
  // 斗笠刀库盘（绕 X 轴，盘面朝 -X 朝主轴）
  magDisc = new THREE.Group();
  magDisc.position.set(mx, my, mz);
  magDisc.add(mesh(cyl(1.5, 1.5, 0.34, 44), CM.shellDark(), { r: [0, 0, Math.PI / 2], cast: true }));
  magDisc.add(mesh(cyl(0.5, 0.5, 0.5, 24), CM.panel(), { r: [0, 0, Math.PI / 2], p: [-0.3, 0, 0], cast: true }));
  // 20 个刀位口袋（环列小凹圈）
  const pockets = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    pockets.push([cyl(0.11, 0.11, 0.14, 12), -0.24, Math.cos(a) * 1.08, Math.sin(a) * 1.08, Math.PI / 2, 0, 0]);
  }
  magDisc.add(bakedMesh(pockets, CM.spindle()));
  // 三把示意刀具挂在 1/2/3 号位
  for (const ti of [0, 1, 2]) {
    const a = (ti / 20) * Math.PI * 2;
    const tg2 = new THREE.Group();
    tg2.position.set(-0.42, Math.cos(a) * 1.08, Math.sin(a) * 1.08);
    tg2.rotation.x = a;
    tg2.add(mesh(cyl(0.09, 0.09, 0.34, 12), CM.holder(), { p: [-0.08, 0, 0], r: [0, 0, Math.PI / 2] }));
    tg2.add(mesh(cyl(0.05, 0.05, 0.2, 10), ti === 0 ? CM.carbide() : CM.seam(), { p: [-0.3, 0, 0], r: [0, 0, Math.PI / 2] }));
    magDisc.add(tg2);
  }
  g.add(magDisc);
  machine.add(g);

  // 回转机械手：立柱支座 + 回转臂 + 两端抓爪（A 取新刀 / B 卸旧刀）
  const ag = new THREE.Group();
  ag.name = 'part-arm';
  armGroup = new THREE.Group();
  armGroup.position.set(2.7, 12.4, 0);
  armGroup.add(mesh(cyl(0.22, 0.26, 0.5, 18), CM.shellDark(), { p: [0, -0.1, 0], cast: true })); // 回转座
  const armBar = mesh(box(2.5, 0.16, 0.16), CM.shellDark(), { p: [0, 0.18, 0], cast: true });
  armGroup.add(armBar);
  armGripA = new THREE.Group();
  armGripA.position.set(1.15, 0.34, 0);
  armGripA.add(mesh(box(0.16, 0.3, 0.14), CM.panel(), { cast: true }));
  armGripA.add(mesh(cyl(0.07, 0.07, 0.3, 12), CM.holder(), { p: [0, -0.2, 0], cast: true }));
  armGroup.add(armGripA);
  armGripB = new THREE.Group();
  armGripB.position.set(-1.15, 0.34, 0);
  armGripB.add(mesh(box(0.16, 0.3, 0.14), CM.panel(), { cast: true }));
  armGripB.add(mesh(cyl(0.07, 0.07, 0.3, 12), CM.holder(), { p: [0, -0.2, 0], cast: true }));
  armGroup.add(armGripB);
  ag.add(armGroup);
  machine.add(ag);

  // 主轴上当前刀具（换刀动画时隐藏/显示）
  spindleToolMesh = new THREE.Group();
  spindleToolMesh.name = 'part-tool';
  spindleToolMesh.add(mesh(cyl(0.09, 0.09, 0.42, 14), CM.holder(), { p: [0, 0.1, 0], cast: true }));
  spindleToolMesh.add(mesh(cyl(0.05, 0.05, 0.34, 10), CM.carbide(), { p: [0, -0.32, 0], cast: true }));
  machine.add(spindleToolMesh);
}

/* 换刀四步状态机：抓刀→拔刀→旋转 180°→插刀（T 代码选刀联动刀库转位） */
const TC_STEPS = [
  { name: '① 抓刀（刀库取新刀）', dur: 0.55, anim: (k) => { armGroup.rotation.y = -0.15 * k; armGripA.position.y = 0.34 + 0.12 * k; } },
  { name: '② 拔刀（主轴松拉钉，旧刀拔出）', dur: 0.5, anim: (k) => { armGripB.position.y = 0.34 - 0.3 * k; spindleToolMesh.position.y = -0.45 * k; } },
  { name: '③ 旋转 180°（新旧刀交换）', dur: 0.6, anim: (k) => { armGroup.rotation.y = -0.15 + Math.PI * k; } },
  { name: '④ 插刀（新刀入主轴，拉钉拉紧）', dur: 0.55, anim: (k) => { armGripB.position.y = 0.04 + 0.3 * k; spindleToolMesh.position.y = -0.45 * (1 - k); } },
];
function startToolChange(tool, lifted) {
  if (sim.tc.active) return;
  // 干涉分支：未抬刀（主轴停工件上方低位）→ 拔刀撞刀
  if (!lifted && sim.curZ < 20) {
    setAlarm('撞刀！换刀位置未抬刀：主轴停在工件上方 ' + Math.max(0, sim.curZ).toFixed(0) + 'mm，拔刀瞬间刀具与工件相撞——先 G00 抬刀到安全高度再 M06');
    sim.crashHit = true;
    armGroup.rotation.y = -0.05;
    return;
  }
  sim.tc = { active: true, phase: 0, t: 0, tool: tool || 1 };
  sim.crashHit = false;
  toast(`T0${sim.tc.tool} M06：刀库转位 → 换刀四步开始`, 'ok', 2600);
}
function stepToolChange(dt) {
  if (!sim.tc.active) return;
  const st = TC_STEPS[sim.tc.phase];
  sim.tc.t += dt;
  const k = THREE.MathUtils.clamp(sim.tc.t / st.dur, 0, 1);
  st.anim(k);
  if (sim.tc.phase === 0) {
    // 刀库转位：目标刀位转向交接角
    const target = ((sim.tc.tool - 1) / 20) * Math.PI * 2 + Math.PI / 2;
    magDisc.rotation.x = THREE.MathUtils.lerp(magDisc.rotation.x, target, Math.min(1, dt * 3));
  }
  if (k >= 1) {
    sim.tc.phase += 1;
    sim.tc.t = 0;
    if (sim.tc.phase >= TC_STEPS.length) {
      sim.tc.active = false;
      armGroup.rotation.y = 0;
      armGripA.position.y = 0.34; armGripB.position.y = 0.34;
      spindleToolMesh.position.y = 0;
      sim.curTool = sim.tc.tool;
      toast(`换刀完成：T0${sim.curTool} 在主轴（四步全流程）`, 'ok', 3200);
    } else {
      toast(TC_STEPS[sim.tc.phase].name, '', 1600);
    }
  }
}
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

/* 电柜 + 操作面板挂箱（3D 部分；面板交互在右栏 DOM 卡） */
function panelBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(box(2.8, 7.0, 2.3), CM.shellDark(), { p: [-10.6, 3.5, -3.6], cast: true, recv: true }));
  g.add(mesh(cyl(0.05, 0.05, 0.7, 12), CM.spindle(), { p: [-9.3, 3.6, -2.5], r: [Math.PI / 2, 0, 0] }));
  const pg = new THREE.Group();
  pg.name = 'part-none';
  pg.add(mesh(box(0.5, 6.2, 0.4), CM.shellDark(), { p: [7.6, 5.0, 1.2], cast: true }));
  pg.add(mesh(box(2.3, 3.4, 0.5), CM.shellDark(), { p: [7.6, 9.6, 1.5], cast: true }));
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 160;
  const c = cv.getContext('2d');
  c.fillStyle = '#10202b';
  c.fillRect(0, 0, 256, 160);
  c.strokeStyle = '#24404e';
  c.strokeRect(3, 3, 250, 154);
  c.fillStyle = '#7ee08a';
  c.font = '13px ui-monospace, monospace';
  const lines = ['X 0.000   Y 0.000   Z 0.000', 'S1200  F120', 'T0100  READY', 'EDIT  O0002'];
  lines.forEach((l, i) => c.fillText(l, 10, 26 + i * 22));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  panelScreenMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0x3fae70, emissiveIntensity: 0.55, emissiveMap: tex, roughness: 0.4 });
  panelScreenMat.userData.cv = cv;
  panelScreenMat.userData.tex = tex;
  pg.add(mesh(box(1.9, 1.6, 0.1), panelScreenMat, { p: [7.6, 10.3, 1.78], r: [-0.16, 0, 0] }));
  const keys = [];
  for (let r = 0; r < 3; r++) for (let col = 0; col < 5; col++) {
    keys.push([box(0.24, 0.2, 0.08), 6.9 + col * 0.3, 8.9 - r * 0.32, 1.78]);
  }
  pg.add(bakedMesh(keys, CM.dial()));
  pg.add(mesh(cyl(0.2, 0.22, 0.16, 24), CM.handle(), { p: [8.3, 7.9, 1.79], r: [-0.3, 0, 0] }));
  machine.add(g);
}

/* ============================== 毛坯高度场与切削 ============================== */

function resetCutField() {
  cutH.fill(0);
  rebuildSurf();
  const cv = surfMesh.material.userData;
  if (!cv.canvas) {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 180;
    const ctx = canvas.getContext('2d');
    paintBlank(ctx, canvas);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    surfMesh.material.map = tex;
    surfMesh.material.userData = { canvas, ctx, tex };
  } else {
    paintBlank(surfMesh.material.userData.ctx, surfMesh.material.userData.canvas);
    surfMesh.material.userData.tex.needsUpdate = true;
  }
}
function paintBlank(ctx, canvas) {
  ctx.fillStyle = '#c9ced4';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const rnd = mulberry(20261119);
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '90,98,106'},${0.05 + rnd() * 0.08})`;
    ctx.fillRect(rnd() * canvas.width, rnd() * canvas.height, 3 + rnd() * 20, 1 + rnd() * 2);
  }
}
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/* 高度场 → 顶面网格顶点位移（mm 切除 → 场景 y 下移） */
function rebuildSurf() {
  const pos = surfGeo.attributes.position;
  const halfW = 6, halfD = 4; // 场景单位
  const ud = surfMesh.material.userData;
  const hasTex = !!(ud && ud.canvas);
  const cw = hasTex ? ud.canvas.width / (GRID_X + 1) : 0;
  const ch = hasTex ? ud.canvas.height / (GRID_Z + 1) : 0;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    const gx = Math.round(((vx + halfW) / (halfW * 2)) * GRID_X);
    const gz = Math.round(((vz + halfD) / (halfD * 2)) * GRID_Z);
    const cut = cutH[gz * (GRID_X + 1) + gx] || 0;
    pos.setY(i, cut * U);
    // 切除区域在贴图上画「新鲜切削面」亮色，轮廓槽清晰可辨
    if (hasTex && cut < 0) {
      ud.ctx.fillStyle = '#dfe6ec';
      ud.ctx.fillRect(gx * cw - cw * 0.5, gz * ch - ch * 0.5, cw, ch);
      ud.ctx.strokeStyle = 'rgba(90,104,118,0.8)';
      ud.ctx.lineWidth = 1.2;
      ud.ctx.strokeRect(gx * cw - cw * 0.5, gz * ch - ch * 0.5, cw, ch);
    }
  }
  pos.needsUpdate = true;
  if (hasTex) ud.tex.needsUpdate = true;
  surfGeo.computeVertexNormals();
}
/* 在工件坐标 (mmX, mmY) 处按刀具半径 stamp 切除（深度 depth mm） */
function stampCut(mmX, mmY, depth) {
  const r = SPEC.toolDia / 2; // mm
  const halfW = 60, halfD = 40;
  const gx0 = Math.max(0, Math.floor(((mmX - r + halfW) / (halfW * 2)) * GRID_X));
  const gx1 = Math.min(GRID_X, Math.ceil(((mmX + r + halfW) / (halfW * 2)) * GRID_X));
  const gz0 = Math.max(0, Math.floor(((mmY - r + halfD) / (halfD * 2)) * GRID_Z));
  const gz1 = Math.min(GRID_Z, Math.ceil(((mmY + r + halfD) / (halfD * 2)) * GRID_Z));
  let touched = false;
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const cx = (gx / GRID_X) * 120 - 60;
      const cy = (gz / GRID_Z) * 80 - 40;
      const d2 = (cx - mmX) * (cx - mmX) + (cy - mmY) * (cy - mmY);
      if (d2 <= r * r) {
        const idx = gz * (GRID_X + 1) + gx;
        if (cutH[idx] > depth) { cutH[idx] = depth; touched = true; } // 更深切削获胜（depth 为负标高）
      }
    }
  }
  return touched;
}

/* ============================== 仿真引擎 ============================== */

const sim = {
  powered: false, mode: '编辑', homed: false, doorClosed: true,
  spinning: false, spinAngle: 0, nVisual: 0,
  running: false, segIdx: -1, segT: 0, segDur: 0,
  fromX: -25, fromY: -30, fromZ: 5,   // 工件坐标（mm）
  curX: -25, curY: -30, curZ: 5,
  toolX: -25, toolY: -30, toolZ: 5,
  pathLen: 0, doneLen: 0, layer: 0,
  alarm: null, arcWrong: null, demoArc: null,
  timeMin: 0,
  tc: { active: false, phase: 0, t: 0, tool: 1 },
  curTool: 1,
  crashHit: false,
};

// 轮廓层轨道：层数由 ap 决定（最终深度 4mm）
const LAYER_SEGS = (() => {
  const segs = [];
  for (let i = 0; i < CONTOUR.length - 1; i++) segs.push({ a: CONTOUR[i], b: CONTOUR[i + 1] });
  return segs;
})();
const LAYER_LEN = LAYER_SEGS.reduce((l, s) => l + Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), 0);
function layersFor() { return Math.max(1, Math.round(SPEC.depthFinal / Math.max(P.ap, 0.5))); }
function pathLenFor() { return LAYER_LEN * layersFor(); }

function calcRa() {
  // 教学近似：每齿进给 fz = F/(S×4刃)，Ra ≈ 12·fz^0.7·修正
  const fz = P.F / Math.max(1, P.S) / 4;
  const k = P.S > 1800 ? 0.85 : P.S < 800 ? 1.25 : 1;
  return 12 * Math.pow(Math.max(fz, 0.001), 0.7) * k * 10;
}
function calcTime() {
  // 实际加工时间（n 层轮廓 + 每层下刀），分钟
  const plunge = layersFor() * (SPEC.depthFinal / layersFor() / 80) / 60;
  return pathLenFor() / Math.max(P.F, 1) + plunge;
}
function overS() { return P.S > SPEC.sMax; }
function overF() { return P.F > SPEC.fMax; }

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
        stopProgram(true);
        toast('系统断电');
      }
      break;
    case 'home':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.homed = true;
      clearAlarm();
      toast('回参考点完成：机床坐标系已建立', 'ok');
      break;
    case 'skip-home':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.homed = false;
      setAlarm('基准错位：参考点未建立，对刀基准漂移 +2.6mm，禁止对刀');
      break;
    case 'mode-auto':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.mode = '自动';
      toast('方式切换：自动', 'ok');
      break;
    case 'mode-edit':
      sim.mode = '编辑';
      stopProgram(true);
      break;
    case 'door':
      if (sim.running) { setAlarm('程序运行中禁止开门'); return; }
      sim.doorClosed = !sim.doorClosed;
      toast(sim.doorClosed ? '防护门已关好' : '防护门已打开', sim.doorClosed ? 'ok' : '');
      break;
    case 'spindle':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.spinning = true;
      toast(`主轴正转 ${P.S} r/min`, 'ok');
      break;
    case 'spindle-stop':
      sim.spinning = false;
      break;
    case 'cycle-start':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      if (!sim.doorClosed) { setAlarm('防护门未关好，禁止启动循环'); return; }
      if (sim.mode !== '自动') { toast('方式不在「自动」，先切到自动方式', 'warn'); return; }
      if (!sim.homed) { setAlarm('未回参考点，机床坐标系未建立，禁止循环启动'); return; }
      startProgram();
      break;
    case 'feed-hold':
      if (sim.running) { sim.feedHold = true; toast('进给保持'); }
      break;
    case 'estop':
      sim.spinning = false;
      stopProgram(true);
      setAlarm('急停！主轴与进给停止，复位后需重新回零');
      sim.homed = false;
      break;
    case 'reset':
      clearAlarm();
      sim.homed = false;
      sim.spinning = false;
      stopProgram(true);
      sim.mode = '编辑';
      break;
  }
}

function startProgram() {
  if (sim.running) return;
  checkLimits();
  resetCutField();
  sim.running = true;
  sim.feedHold = false;
  sim.layer = 0;
  sim.doneLen = 0;
  sim.timeMin = 0;
  // 建段队列：快速定位 → 每层下刀 → 轮廓段
  sim.queue = [{ kind: 'rapid', x: -25, y: -30, z: 5 }];
  const nL = layersFor();
  const dz = SPEC.depthFinal / nL;
  for (let L = 1; L <= nL; L++) {
    const z = -dz * L;
    sim.queue.push({ kind: 'plunge', x: -25, y: -30, z, feed: 80 });
    for (const s of LAYER_SEGS) sim.queue.push({ kind: 'cut', a: s.a, b: s.b, feed: P.F, z });
  }
  sim.queue.push({ kind: 'rapid', x: -25, y: -30, z: 50 });
  sim.queue.push({ kind: 'toolchange', tool: 2 });
  sim.qi = 0;
  advanceSeg();
}
function stopProgram(silent) {
  if (!sim.running) return;
  sim.running = false;
  sim.spinning = false;
  if (!silent) toast('程序停止', 'warn');
}
const DEMO_TIME_SCALE = 120; // 演示时间压缩（读数仍按实际 F 换算）
function advanceSeg() {
  if (!sim.running) return;
  if (sim.qi >= sim.queue.length) { finishProgram(); return; }
  const q = sim.queue[sim.qi];
  sim.fromX = sim.curX; sim.fromY = sim.curY; sim.fromZ = sim.curZ;
  let toX = sim.curX, toY = sim.curY, toZ = sim.curZ;
  let len = 0;
  if (q.kind === 'rapid') {
    toX = q.x; toY = q.y; toZ = q.z;
    len = Math.hypot(toX - sim.fromX, toY - sim.fromY, (toZ - sim.fromZ) * 2);
    sim.segDur = Math.max(0.15, len / 900);
  } else if (q.kind === 'plunge') {
    toZ = q.z;
    len = Math.abs(toZ - sim.fromZ);
    sim.segDur = Math.max(0.2, (len / Math.max(q.feed, 1)) * 60 / DEMO_TIME_SCALE);
  } else if (q.kind === 'toolchange') {
    startToolChange(q.tool, true);
    sim.segDur = 2.4;
  } else {
    toX = q.b.x; toY = q.b.y; toZ = q.z;
    len = Math.hypot(toX - sim.fromX, toY - sim.fromY);
    sim.segDur = Math.max(0.15, (len / Math.max(q.feed || P.F, 1)) * 60 / DEMO_TIME_SCALE);
  }
  sim.segLen = len;
  sim.toX = toX; sim.toY = toY; sim.toZ = toZ;
  sim.segT = 0;
  sim.qi += 1;
}
function stepProgram(dt) {
  if (!sim.running || sim.feedHold) return;
  const q = sim.queue[sim.qi - 1];
  if (!q) return;
  sim.segT += dt;
  if (q.kind === 'toolchange') {
    if (!sim.tc.active && sim.segT < sim.segDur) { sim.segT = sim.segDur; advanceSeg(); }
    return;
  }
  const k = THREE.MathUtils.clamp(sim.segT / sim.segDur, 0, 1);
  sim.curX = sim.fromX + (sim.toX - sim.fromX) * k;
  sim.curY = sim.fromY + (sim.toY - sim.fromY) * k;
  sim.curZ = sim.fromZ + (sim.toZ - sim.fromZ) * k;
  sim.toolX = sim.curX; sim.toolY = sim.curY; sim.toolZ = sim.curZ;
  if (q.kind === 'cut') {
    // 沿段重放至当前进度（深度取 max，幂等）
    const steps = Math.max(2, Math.ceil(sim.segLen / 3));
    let touched = false;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * k;
      if (stampCut(sim.fromX + (sim.toX - sim.fromX) * t, sim.fromY + (sim.toY - sim.fromY) * t, q.z)) touched = true;
    }
    sim._cutDirty = sim._cutDirty || touched;
    sim.doneLen += sim.segLen * (dt / sim.segDur);
    sim.timeMin += (sim.segLen / Math.max(q.feed || P.F, 1)) * (dt / 60);
  } else if (q.kind === 'plunge') {
    sim.timeMin += (Math.abs(sim.toZ - sim.fromZ) / Math.max(q.feed, 1)) * (dt / 60);
  }
  rebuildThrottled();
  if (k >= 1) advanceSeg();
}
let rebuildAcc = 0;
function rebuildThrottled() {
  if (!sim._cutDirty) return;
  rebuildAcc += 1;
  if (rebuildAcc % 6 === 1) {
    rebuildSurf();
    sim._cutDirty = false;
  }
}
function finishProgram() {
  sim.running = false;
  sim.spinning = false;
  sim.doneLen = LAYER_LEN * layersFor(); // 收口：按刀轨全长结算（末段离散积分补齐）
  rebuildSurf();
  toast(`轮廓铣削完成：${layersFor()} 层 ${SPEC.depthFinal}mm，槽宽 ${SPEC.toolDia}mm，估算 Ra≈${calcRa().toFixed(2)} μm`, 'ok', 4600);
  showEval();
}
function showEval() {
  const bx = $('gjEval');
  const lc = els.lcData;
  if (!bx) { const b = document.createElement('div'); b.className = 'gj-eval'; b.id = 'gjEval'; lc.prepend(b); }
  const b2 = $('gjEval');
  b2.innerHTML = `<div class="ev-title">轮廓铣削评价 · 矩形 + R20 四角</div>
    <div class="ev-row"><span>铣削深度</span><b>${SPEC.depthFinal.toFixed(1)} mm（${layersFor()} 层）</b></div>
    <div class="ev-row"><span>刀轨总长</span><b>${pathLenFor().toFixed(0)} mm</b></div>
    <div class="ev-row"><span>加工时间</span><b>${calcTime().toFixed(2)} min</b></div>
    <div class="ev-row"><span>估算 Ra</span><b>${calcRa().toFixed(2)} μm</b></div>
    <div class="ev-note">槽沿轮廓宽度 = 刀具直径 φ10；圆角 R20 由 G03 逆时针插补获得。</div>`;
}
function checkLimits() {
  if (overS()) setAlarm(`主轴转速 ${P.S} r/min 超机床上限 ${SPEC.sMax}，禁止启动`);
  else if (overF()) setAlarm(`进给 ${P.F} mm/min 超上限 ${SPEC.fMax}，断刀风险`);
  else clearAlarm();
}

/* G02/G03 圆弧方向判别演示（参考线挂在 wpGroup 上，随工作台移动） */
function pickArc(kind) {
  sim.demoArc = kind;
  if (kind === 'G02') {
    sim.arcWrong = true;
    setAlarm('圆弧方向错了：G02 顺时针插补会把拐角切到轮廓外——CCW 轮廓凸角必须用 G03');
  } else {
    sim.arcWrong = false;
    clearAlarm();
    toast('✓ G03 逆时针插补正确：圆弧在轮廓内侧，切线连续过渡', 'ok', 3600);
  }
  refreshArcVisual();
}
function refreshArcVisual() {
  if (arcGhost) arcGhost.visible = true;
  if (arcWrongLine) arcWrongLine.visible = !!sim.arcWrong;
}
let arcGhost = null;
let arcWrongLine = null;
function arcGhostBuild() {
  // 右下角圆弧参考线（工件局部坐标：x,y mm → 场景 x*U, z*y*U，顶面上方 0.05）
  const mk = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const t = a0 + (a1 - a0) * (i / 20);
      pts.push(new THREE.Vector3((cx + Math.cos(t) * 20) * U, 0.05, (cy + Math.sin(t) * 20) * U));
    }
    return pts;
  };
  arcGhost = new THREE.Line(new THREE.BufferGeometry().setFromPoints(mk(25, -10, -Math.PI / 2, 0)), new THREE.LineBasicMaterial({ color: 0x3fa96f }));
  arcWrongLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(mk(25, -10, -Math.PI / 2, -Math.PI / 2)), new THREE.LineBasicMaterial({ color: 0xc94b3f }));
  arcGhost.visible = false;
  arcWrongLine.visible = false;
  wpGroup.add(arcGhost, arcWrongLine);
}

/* 工件坐标系箭头（ch4 显示） */
let axesGroup = null;
function buildAxes() {
  axesGroup = new THREE.Group();
  const org = new THREE.Vector3(-6, WP_TOP_U + 0.2, -4);
  axesGroup.add(new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), org, 1.6, 0xe8b04a, 0.18, 0.1)); // X+
  axesGroup.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), org, 1.6, 0x5aa8d9, 0.18, 0.1)); // Y+（场景 z）
  axesGroup.add(new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), org, 1.2, 0x67b26f, 0.18, 0.1)); // Z+
  axesGroup.visible = false;
  scene.add(axesGroup);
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
  front: { pos: [9, 10, 20], tgt: [0, 6.2, 0] },
  side: { pos: [16, 9, 14], tgt: [0, 6.4, 0] },
  left: { pos: [-20, 9, 8], tgt: [-3, 6.2, 0] },
  right: { pos: [20, 10, 8], tgt: [4, 6.5, 0] },
  top: { pos: [0, 30, 0.02], tgt: [0, 5, 0] },
  near: { pos: [2.4, 8.4, 6.2], tgt: [0, 7.0, 0] },
  far: { pos: [4, 16, 40], tgt: [0, 6, 0] },
  'spindle-near': { pos: [1.8, 9.6, 4.2], tgt: [0, 7.6, 0] },
  'vise-near': { pos: [-3.6, 6.8, 5.4], tgt: [0, 4.8, -3.4] },
  'panel-near': { pos: [5.6, 9.4, 5.4], tgt: [7.6, 9.4, 1.6] },
  'path-near': { pos: [2.2, 9.0, 3.6], tgt: [1.0, 7.1, 0.4] },
  'magazine-near': { pos: [2.7, 10.6, 3.8], tgt: [5.4, 9.6, -0.4] },
  'arm-near': { pos: [4.6, 13.6, 4.6], tgt: [2.7, 12.4, 0] },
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
  const wrap = el('div', 'gj-chips');
  const btns = [];
  for (const [key, label] of items) {
    const b = el('button', 'gj-chip' + (key === current ? ' on' : ''), label);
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
      if (m && m[1] !== 'none' && m[1] !== 'base0') key = m[1];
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
    v.copy(d._anchor);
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
  { q: '加工中心与数控铣床的本质区别是？', opts: ['带自动换刀系统（刀库+机械手），工件一次装夹多工序加工', '主轴功率更大', '工作台更大', '精度一定更高'], correct: 0, why: '刀库+机械手让 T 代码选刀、M06 自动换刀——工序集中是加工中心的定义性特征（本页第 2 章刀库结构）。' },
  { q: '回转机械手换刀四步的正确顺序是？', opts: ['抓刀→拔刀→旋转 180°→插刀', '拔刀→抓刀→插刀→旋转', '旋转→抓刀→拔刀→插刀', '插刀→旋转→拔刀→抓刀'], correct: 0, why: 'A 爪先在刀库抓新刀，B 爪拔出主轴旧刀，180° 回转交换位置，新刀插入主轴拉紧——本页第 4 章四步动画逐步演示。' },
  { q: '换刀指令前必须有 G00 抬刀行，否则会？', opts: ['拔刀瞬间刀具撞工件（撞刀），刀具断裂或工件报废', '换刀变慢一点', '没有影响', '刀库不转位'], correct: 0, why: '换刀位置未抬刀时主轴停在工件上方低位——拔刀行程直接撞上工件（本页第 5 章双向演示：未抬刀告警/抬刀顺利完成）。' },
  { q: '程序里「T02 M06」的含义是？', opts: ['T02 选 2 号刀（刀库转位），M06 执行换刀', '主轴转速 2', '2 号补偿', '快速定位到 2 点'], correct: 0, why: 'T 代码只选刀（刀库先转位到目标刀，与加工时间重合），M06 才驱动机械手执行四步换刀——本页第 6 章程序 N125 即该用法。' },
  { q: '斗笠式刀库 20 个刀位的作用是？', opts: ['容纳多把刀具，工序集中减少人工装夹与对刀', '装饰机床', '存放备用主轴', '增加机床配重'], correct: 0, why: '刀库容量决定工序集中度：一次装夹完成铣/钻/镗/攻丝多工序——装夹次数少，累计误差也小（本页第 3 章刀位口袋结构）。' },
  { q: '撞刀后首先应该做什么？', opts: ['停机检查主轴精度与刀具，复检工件后再生产', '继续加工完再说', '把报警屏蔽', '直接换新工件'], correct: 0, why: '撞刀可能损伤主轴轴承与拉刀机构：先精度检查+复检工件，排查记录后再恢复生产（本页第 8 章安全十条末条）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '刀库、换刀四步与撞刀预防都过关，可以看懂加工中心程序了。' : '回看第 3/4 章：换刀四步顺序与抬刀要求是换刀安全的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  sim.powered = false; sim.mode = '编辑';
  sim.spinning = false; sim.doorClosed = true;
  sim.homed = false;
  stopProgram(true);
  Object.assign(P, { S: 1200, F: 120, ap: 2 });
  sim.doneLen = 0;
  sim.timeMin = 0;
  resetCutField();
  sim.curX = -25; sim.curY = -30; sim.curZ = 5;
  sim.toolX = -25; sim.toolY = -30; sim.toolZ = 5;
  sim.tc = { active: false, phase: 0, t: 0, tool: 1 };
  sim.curTool = 1; sim.crashHit = false;
  if (armGroup) { armGroup.rotation.y = 0; armGripA.position.y = 0.34; armGripB.position.y = 0.34; }
  if (spindleToolMesh) spindleToolMesh.position.y = 0;
  sim.timeMin = 0;
  sim.arcWrong = null;
  if (arcGhost) arcGhost.visible = false;
  if (arcWrongLine) arcWrongLine.visible = false;
  resetCutField();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：毛坯/程序/参数/状态复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '加工中心组成与安全',
  cam: { pos: [9, 10, 20], tgt: [0, 6.2, 0] },
  lesson: `<p>加工中心 = 数控铣床 + <b>自动换刀系统</b>：<b>斗笠式刀库（20 刀位）+ 回转机械手</b>，工件一次装夹完成铣/钻/镗多工序。</p>
<ul><li>换刀由 <b>T 代码 + M06</b> 指令自动完成：T 选刀、M06 执行换刀</li>
<li>换刀前必须<b>抬刀到安全高度</b>（Z50）——否则拔刀撞工件</li></ul>
<p>点击部件看名称与功能；「模型标签」一键标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认加工中心，重点看右侧刀库与机械手'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看刀库', () => { flyTo(VIEW_CAMS['magazine-near'].pos, VIEW_CAMS['magazine-near'].tgt); setPicked('magazine'); }));
  },
  hud(box) {
    const c = hudCard([
      ['刀库容量', 'mc', '20 刀位'],
      ['当前刀具', 'ct', `T0${sim.curTool}`],
      ['换刀中', 'tc', sim.tc.active ? '是' : '否'],
      ['撞刀记录', 'cr', sim.crashHit ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ct.textContent = `T0${sim.curTool}`;
    c.tc.innerHTML = sim.tc.active ? '<span class="ev-warn">换刀中</span>' : '否';
    c.cr.innerHTML = sim.crashHit ? '<span class="ev-bad">有撞刀</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '刀库与机械手结构（核心）',
  cam: { pos: [8.6, 10.8, 3.4], tgt: [5.4, 9.6, -0.4] },
  lesson: `<p><b>斗笠式刀库</b>：刀库盘环列 20 个刀位口袋，T 代码选刀后刀盘转位把目标刀送到交接位。</p>
<p><b>回转机械手</b>：双爪机械手立于主轴与刀库之间——<b>A 爪取新刀、B 爪卸旧刀</b>，180° 回转一次完成交换。</p>
<ul><li>刀位编号 = T 代码：T01 φ10 立铣 / T02 φ16 键槽 / T03 φ8 球头（本页示意）</li>
<li>刀库容量的意义：工序集中，减少人工装夹与对刀次数</li></ul>
<p class="hl">看右侧刀库转位：目标刀位转正对机械手交接角。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看机械手特写', () => { flyTo(VIEW_CAMS['arm-near'].pos, VIEW_CAMS['arm-near'].tgt); setPicked('arm'); }));
    c.appendChild(mkBtn('看刀库特写', () => { flyTo(VIEW_CAMS['magazine-near'].pos, VIEW_CAMS['magazine-near'].tgt); setPicked('magazine'); }));
    c.appendChild(mkHint('对比两机位：机械手在主轴与刀库之间的交接几何'));
  },
  hud(box) {
    const c = hudCard([
      ['刀位口袋', 'pk', '20 个'],
      ['挂刀示意', 'tl', '3 把'],
      ['交接位', 'sw', '正对机械手'],
      ['机械手', 'ar', sim.tc.active ? '动作中' : '待机'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ar.innerHTML = sim.tc.active ? '<span class="ev-warn">动作中</span>' : '待机';
  },
});

CHAPTERS.push({
  title: '换刀四步与 T 代码（核心动画）',
  cam: { pos: [4.6, 13.6, 4.6], tgt: [2.7, 12.4, 0] },
  lesson: `<p><b>换刀四步</b>（回转机械手标准节奏）：<b>① 抓刀</b>（刀库取新刀）→ <b>② 拔刀</b>（主轴松拉钉旧刀拔出）→ <b>③ 旋转 180°</b>（新旧刀交换）→ <b>④ 插刀</b>（新刀入主轴拉紧）。</p>
<ul><li><b>T 代码选刀</b>：刀库先行转位到目标刀（与加工时间重合）</li>
<li><b>M06 执行换刀</b>：机械手四步动作——全程 4~6 秒（本页演示压缩到 2.4s）</li></ul>
<p class="hl">选刀位 → 执行换刀，看四步动画与刀盘转位联动。</p>`,
  mount(c) {
    c.appendChild(mkChips([[1, 'T01 φ10 立铣'], [2, 'T02 φ16 键槽'], [3, 'T03 φ8 球头']], String(sim.tc.tool), (k) => { sim.tc.tool = parseInt(k, 10); }));
    c.appendChild(mkBtn('✓ 抬刀至安全高度 → 换刀（正确）', () => { sim.curZ = 50; startToolChange(sim.tc.tool, true); }, true));
    c.appendChild(mkBtn('↺ 复位机械手', () => { sim.tc.active = false; armGroup.rotation.y = 0; armGripA.position.y = 0.34; armGripB.position.y = 0.34; spindleToolMesh.position.y = 0; clearAlarm(); }));
    c.appendChild(mkHint('选 T02 → 执行换刀：刀盘转位+四步动画一步不少'));
  },
  hud(box) {
    const c = hudCard([
      ['选刀', 'tc2', `T0${sim.tc.tool}`],
      ['换刀阶段', 'ph', sim.tc.active ? `${TC_STEPS[sim.tc.phase].name.slice(0, 12)}` : '待机'],
      ['主轴刀具', 'ct', `T0${sim.curTool}`],
      ['动画进度', 'pg', sim.tc.active ? `${sim.tc.phase + 1}/4` : '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.tc2.textContent = `T0${sim.tc.tool}`;
    c.ph.textContent = sim.tc.active ? TC_STEPS[sim.tc.phase].name.slice(0, 14) : '待机';
    c.ct.textContent = `T0${sim.curTool}`;
    c.pg.textContent = sim.tc.active ? `${sim.tc.phase + 1}/4` : '—';
  },
});

CHAPTERS.push({
  title: '换刀干涉分支（双向）',
  cam: { pos: [2.4, 8.4, 6.2], tgt: [0, 7.0, 0] },
  lesson: `<p><b>撞刀链路</b>：换刀位置未抬刀（主轴停在工件上方低位）→ M06 拔刀瞬间刀具撞工件 → <span class="hl">撞刀告警：刀具断裂/工件报废/主轴精度受损</span>。</p>
<p>规范动作：<b>G00 Z50 抬刀 → T02 M06</b>——程序里换刀指令前必有抬刀行。</p>
<p class="hl">双向练习：注入「未抬刀直接换刀」→ 撞刀告警；「抬刀后换刀」→ 四步顺利完成。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先注入「未抬刀换刀」看撞刀告警，再抬刀换一次对比。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：未抬刀直接 M06', () => { sim.curZ = 6; startToolChange(2, false); }, true));
    c.appendChild(mkBtn('✓ 抬刀 Z50 再 M06', () => { sim.curZ = 50; clearAlarm(); startToolChange(2, true); }));
    c.appendChild(mkBtn('↺ 复位', () => { sim.crashHit = false; sim.tc.active = false; clearAlarm(); }));
    c.appendChild(mkHint('撞刀记录 HUD 会标记——这就是程序里 M06 前必有 G00 Z 的原因'));
  },
  hud(box) {
    const c = hudCard([
      ['主轴 Z 高度', 'zh', `${Math.max(0, sim.curZ).toFixed(0)} mm`],
      ['撞刀记录', 'cr', sim.crashHit ? '有' : '无'],
      ['换刀状态', 'tc', sim.tc.active ? '进行中' : '待机'],
      ['告警', 'al', sim.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.zh.textContent = `${Math.max(0, sim.curZ).toFixed(0)} mm`;
    c.cr.innerHTML = sim.crashHit ? '<span class="ev-bad">有撞刀</span>' : '<span class="ev-good">无</span>';
    c.tc.textContent = sim.tc.active ? '进行中' : '待机';
    c.al.innerHTML = sim.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '程序结构与 T/M06 指令',
  cam: { pos: [5.6, 9.4, 5.4], tgt: [7.6, 9.4, 1.6] },
  lesson: `<p>加工中心程序与铣床程序的差别就两条：<b>T 代码选刀 + M06 换刀</b>。</p>
<ul><li><b>N20 T01 M06</b>：程序开头选 1 号刀</li>
<li><b>N125 G00 Z50 → T02 M06</b>：工序切换前先抬刀再换刀（本页程序已演示）</li>
<li>换刀点固定（换刀位置）：机床参数定义，程序员只管先抬刀</li></ul>
<p>运行完整程序：第一层 T01 铣削 → 抬刀 → 自动换 T02 → 第二层。</p>`,
  mount(c) {
    c.appendChild(mkHint('程序共 ' + PROGRAM.length + ' 行，含 T02 M06 自动换刀段'));
    c.appendChild(mkBtn('▶ 运行完整程序（含自动换刀）', () => { autoPrep(); startProgram(); }, true));
    c.appendChild(mkBtn('■ 停止', () => stopProgram()));
    c.appendChild(mkHint('观察 N125：抬刀到 Z50 → 刀库转位 → 四步换刀 → 继续铣削'));
  },
  hud(box) {
    const c = hudCard([
      ['程序行数', 'lc', `${PROGRAM.length} 行`],
      ['运行段', 'qi', sim.running ? `${sim.qi}/${sim.queue.length}` : '—'],
      ['主轴刀具', 'ct', `T0${sim.curTool}`],
      ['运行', 'rn', sim.running ? '运行中' : '停止'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.qi.textContent = sim.running ? `${sim.qi}/${sim.queue.length}` : '—';
    c.ct.textContent = `T0${sim.curTool}`;
    c.rn.innerHTML = sim.running ? '<span class="ev-good">运行中</span>' : '停止';
  },
});

CHAPTERS.push({
  title: '参数联动与轮廓铣削仿真',
  cam: { pos: [2.2, 9.0, 3.6], tgt: [1.0, 7.1, 0.4] },
  lesson: `<p>铣削三参数与母版一致：<b>S 主轴转速 / F 进给速度 / ap 每层切深</b>。</p>
<ul><li>S↑ 表面 Ra 好但机床振动风险；F↑ 效率高但断刀风险</li>
<li>分层铣削：每层 ap=2mm，深度 4mm 共 2 层</li>
<li>超限保护：S>2400 或 F>300 拒绝启动</li></ul>
<p>拖滑块看 Ra/加工时间读数联动，跑一刀看分层轮廓成形。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '主轴转速 S', min: 600, max: 2400, step: 100, value: P.S, unit: ' r/min', onInput: (v) => { P.S = v; } }));
    c.appendChild(mkSlider({ label: '进给 F', min: 60, max: 300, step: 20, value: P.F, unit: ' mm/min', onInput: (v) => { P.F = v; } }));
    c.appendChild(mkSlider({ label: '每层切深 ap', min: 1, max: 4, step: 0.5, value: P.ap, unit: ' mm', onInput: (v) => { P.ap = v; } }));
    c.appendChild(mkBtn('▶ 跑一刀（分层轮廓）', () => { autoPrep(); startProgram(); }, true));
    c.appendChild(mkHint('改 ap 看层数变化：4mm 深 ap2 → 2 层；ap1 → 4 层'));
  },
  hud(box) {
    const c = hudCard([
      ['Ra 估算', 'ra', `${calcRa().toFixed(2)} μm`],
      ['铣削层数', 'ly', `${layersFor()} 层`],
      ['加工时间', 'tm', `${calcTime().toFixed(2)} min`],
      ['超限', 'ov', overS() || overF() ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ra.textContent = `${calcRa().toFixed(2)} μm`;
    c.ly.textContent = `${layersFor()} 层`;
    c.tm.textContent = `${calcTime().toFixed(2)} min`;
    c.ov.innerHTML = overS() || overF() ? '<span class="ev-bad">超限</span>' : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [4, 16, 40], tgt: [0, 6, 0] },
  lesson: `<p>加工中心换刀安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>换刀前<b>G00 抬刀到安全高度</b>，未抬刀禁止 M06</div>
<div>刀库<b>换刀区严禁站人</b>，机械手回转半径内无障碍</div>
<div>刀具装夹<b>拉钉到位</b>，未拉紧禁止启动主轴</div>
<div>T 代码<b>刀位核对</b>，防错刀撞工件</div>
<div>程序<b>首件单段试切</b>，确认换刀点后再自动</div>
<div>主轴<b>定向完成</b>才能换刀（端面键对位）</div>
<div>防护门<b>关闭联锁</b>，运行中禁止开门</div>
<div>刀库手动转位<b>先回参考点</b>，防刀位错乱</div>
<div>长期停机<b>刀库清空</b>，重刀上轻刀下</div>
<div>撞刀后<b>主轴精度检查</b>，记录并复检工件</div>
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
  lcd.innerHTML = sim.alarm
    ? `<b>ALM</b> ${sim.alarm.slice(0, 26)}\n方式:${sim.mode}  门:${sim.doorClosed ? '关' : '开'}  参考:${sim.homed ? '已回' : '未回'}`
    : `X ${sim.toolX.toFixed(2)}   Y ${sim.toolY.toFixed(2)}   Z ${sim.toolZ.toFixed(2)}\n方式:${sim.mode}  门:${sim.doorClosed ? '关' : '开'}  参考:${sim.homed ? '已回' : '未回'}  <b>S${String(P.S).padStart(4, '0')}</b>`;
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
    const key = 'edulab-gjcm-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'spindle-near', 'vise-near', 'panel-near', 'path-near', 'magazine-near', 'arm-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { // 干涉分支章：撞刀定格（告警+主轴低位）
      sim.curZ = 6; sim.crashHit = true;
      setAlarm('撞刀！换刀位置未抬刀：主轴停在工件上方 6mm，拔刀瞬间刀具与工件相撞——先 G00 抬刀到安全高度再 M06');
    }
    if (i === 2) { // 四步章：机械手动作定格（拔刀相位）
      sim.tc = { active: true, phase: 1, t: 0.25, tool: 2 };
      TC_STEPS[1].anim(0.5);
      armGroup.rotation.y = -0.15;
    }
    if (i === 5 || i === 4) { // 仿真/分支章截图：预铣一层展示轮廓槽
      for (const s of LAYER_SEGS) {
        const steps = 40;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          stampCut(s.a.x + (s.b.x - s.a.x) * t, s.a.y + (s.b.y - s.a.y) * t, -2);
        }
      }
      rebuildSurf();
    }
    if (i === 6) { // 检测章：全景
      sim.curZ = 50;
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
  // 主轴视觉转速（压缩）
  const nTarget = sim.spinning ? THREE.MathUtils.clamp(P.S / 60 / 10, 0, 3.4) : 0;
  sim.nVisual += (nTarget - sim.nVisual) * Math.min(1, dt * 2.5);
  sim.spinAngle = (sim.spinAngle + sim.nVisual * 2 * Math.PI * dt) % (Math.PI * 2);
  spindleGroup.rotation.y = sim.spinAngle;
  // 工作台 X/Y 联动走刀（程序 X → 工作台 -X；程序 Y → 工作台 -Z）
  tableGroup.position.x = -sim.toolX * U;
  tableGroup.position.z = -sim.toolY * U;
  // 主轴头 Z（下刀：程序 Z 负 → 头下移）
  headGroup.position.y = sim.toolZ * U;
  if (sim.running) stepProgram(dt);
  stepToolChange(dt);
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); }
  lcdTimer += dt;
  if (lcdTimer > 0.5) { lcdTimer = 0; refreshLcd(); }
  renderer.render(scene, camera);
}
let lcdTimer = 0;

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjMachiningCenter = {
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
  setParams(o) { Object.assign(P, o); checkLimits(); },
  pickArc,
  runProgram: () => { if (!sim.powered) panelAction('power'); panelAction('home'); panelAction('mode-auto'); startProgram(); },
  stopProgram,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      powered: sim.powered, homed: sim.homed, doorClosed: sim.doorClosed, mode: sim.mode,
      running: sim.running,
      S: P.S, F: P.F, ap: P.ap,
      ra: +calcRa().toFixed(2),
      timeMin: +calcTime().toFixed(2),
      toolX: +sim.toolX.toFixed(1), toolY: +sim.toolY.toFixed(1), toolZ: +sim.toolZ.toFixed(1),
      cutPct: Math.min(100, Math.round(sim.doneLen / pathLenFor() * 100)),
      alarm: sim.alarm,
      arcWrong: sim.arcWrong,
      quizBest: quiz.best,
      curTool: sim.curTool, tcActive: sim.tc.active, tcPhase: sim.tc.phase,
      crashHit: sim.crashHit, curZ: sim.curZ,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize(); // 首帧先按舞台真实宽高校正画布与相机比例
  floorBuild();
  bedBuild();
  tableBuild();
  viseBuild();
  columnBuild();
  guardBuild();
  magazineBuild();
  panelBuild();
  bindParts(machine);
  scene.add(machine);
  resetCutField();
  buildAxes();
  arcGhostBuild();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjMachiningCenter.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-machining-center] boot failed:', err);
}
window.addEventListener('resize', onResize);
