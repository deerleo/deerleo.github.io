/* EduLab · 工匠学院 lab-gj-cnc-mill.js — 数控铣床三维互动实训（数控铣工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《数控铣工国家职业标准》，来源：人力资源社会保障部颁布。
     说明：库内为 2008 旧版 doc（旧版大典编码 6-04-03-01），2015 版大典归入「铣工 6-18-01-03」；
     为避免标错版本，页面依据标注只写标准名与颁布机构、不带年份与职业编码（工单许可二选一）。
     知识点对应标准「加工准备（装夹与找正/对刀）/ 数控编程（直线·圆弧插补）/ 数控铣床操作
     （操作面板·回零）/ 零件加工（平面轮廓铣削）」层级，不编造条目号；术语（平口钳/找正/
     对刀/回零/直线插补/圆弧插补/平面轮廓铣削）与标准原文一致。
   教学核心：主轴旋转 + 工作台 X/Y 联动走刀 + 毛坯 2.5D 高度场逐层铣出（矩形+R20 圆角轮廓）+
     G02/G03 圆弧方向判别分支（选错→轨迹反向可视化告警）。
   尺寸依据：教学型立式数控铣床公开样本口径（工作台 500×400 级、主轴锥孔 BT40），
    毛坯 120×80×30（mm）铝板，φ10 立铣刀，轮廓两层铣削。Ra 为教学近似公式（fz 主导）。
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
  { key: 'head', name: '主轴头（铣头）', anchor: [0, 13.8, -1.8], desc: '内装主轴组件与变频电机；Z 向进给由主轴头沿立柱导轨实现。' },
  { key: 'spindle', name: '主轴（BT40）', anchor: [0, 12.5, 0], desc: '带动刀具旋转的主运动（S 指令）；锥孔 BT40，拉钉拉紧刀柄。' },
  { key: 'holder', name: '刀柄（ER 弹簧夹头）', anchor: [0, 10.0, 0], desc: '连接主轴与刀具，装 φ10 立铣刀；装刀后须检查夹紧力矩与跳动。' },
  { key: 'tool', name: '立铣刀 φ10', anchor: [0, 8.2, 0], desc: '高速钢/硬质合金立铣刀，铣平面轮廓靠侧刃与端刃；磨损后 Ra 变差。' },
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
    setAlarm('圆弧方向错了：G02 顺时针插补会把拐角铣到轮廓外侧——CCW 轮廓凸角必须用 G03');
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
  { q: '立式数控铣床开机后第一步「回参考点（回零）」的作用是？', opts: ['给导轨润滑', '建立机床坐标系基准', '主轴预热', '清除程序'], correct: 1, why: '回参考点建立机床坐标系基准；跳过回零直接对刀，基准可能错位（本页第 2 章的告警演示就是后果）。' },
  { q: '用平口钳装夹毛坯，正确的做法是？', opts: ['直接夹紧就能铣', '钳口清理→垫铁托底→预紧→铜棒敲实→锁紧→百分表找正', '夹得越靠近刀越好', '钳口当砧子敲工件'], correct: 1, why: '装夹六步缺一不可：敲实保证贴合、找正保证基准——对应标准「零件定位与装夹：能使用平口钳等夹具装夹零件，选择定位基准并找正」。' },
  { q: 'G01 Z-2. F80. 程序段的含义是？', opts: ['快速抬刀到 Z-2', '以 80mm/min 进给下刀至 Z-2', '主轴转速 80', '暂停 2 秒'], correct: 1, why: 'G01 是直线插补（进给运动），F 为进给速度；G00 才是快速点定位。下刀必须用 G01，快速下刀会崩刃。' },
  { q: '沿逆时针（CCW）方向铣矩形轮廓，四个凸圆角应使用？', opts: ['G02 顺时针圆弧插补', 'G03 逆时针圆弧插补', 'G04 暂停', 'G28 回参考点'], correct: 1, why: 'G02/G03 的判别：沿刀具进给方向看，逆时针为 G03。CCW 轮廓的凸角切线连续过渡必须用 G03——选 G02 轨迹反向，本页第 5 章可看反向告警。' },
  { q: '铣削中表面粗糙度 Ra 偏大，优先调整？', opts: ['降低进给速度 F', '加大每齿进给', '降低转速 S', '加大切深'], correct: 0, why: '每齿进给量 fz 是 Ra 的主导因素：降低 F 或提高 S 都能减小 fz。本页第 6 章 S/F 滑块可联动验证 Ra 估算。' },
  { q: '程序运行前发现防护门开着，应该？', opts: ['先关好防护门再按循环启动', '开着门看得清楚', '手扶着门运行', '把门联锁短接'], correct: 0, why: '防护门是第一道安全屏障：铣刀高速旋转，切屑飞溅。循环启动前必须确认门已关好（本页面板有门联锁）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '面板/装夹/对刀/G 代码四关都过了，可以上机见习。' : '回看第 2/3/5/6 章，重点复习回零与圆弧方向判别。'}</p></div>`;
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
  title: '数控铣床组成与安全',
  cam: { pos: [9, 11, 20], tgt: [0, 6.0, 0] },
  lesson: `<p>立式数控铣床由<b>立柱、主轴头、主轴、工作台、导轨、平口钳、防护罩与操作面板</b>组成。数控铣 vs 普通铣：<b>工作台 X/Y 联动走刀</b>由数控系统控制，可铣二维轮廓。</p>
<p>点击模型中任意部件看名称与功能；「模型标签」一键标注全部名称。</p>
<p class="hl">安全底线：程序启动前关好防护门；主轴旋转时禁止测量工件；清除切屑用钩刷。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察整机，点击部件看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['工作台面', 'tb', '500 × 400 mm'],
      ['主轴锥孔', 'bt', 'BT40'],
      ['转速范围', 'sp', `${SPEC.sMin}~${SPEC.sMax} r/min`],
      ['毛坯', 'wp', '120 × 80 × 30 mm'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '操作面板与回零',
  cam: { pos: [4.6, 10.2, 8.6], tgt: [6.4, 9.2, 1.6] },
  lesson: `<p>操作面板核心按键：<b>电源 → 回参考点 → 方式选择（编辑/手动/自动）→ 循环启动 / 进给保持</b>，另有急停。</p>
<p><span class="hl">分支练习</span>：规范流程「上电 → 回零」；跳过回零直接对刀 → 基准错位告警（对刀基准漂移 +2.6mm）。</p>
<p class="hl">铁律：防护门没关好，循环启动会被拒绝。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', 'SYSTEM READY\n方式:编辑  门:关  参考:未回');
    lcd.id = 'gjLcd';
    const mkP = (label, key, cls) => {
      const b = el('button', 'gj-pbtn' + (cls ? ' ' + cls : ''), label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => { panelAction(key); refreshLcd(); });
      return b;
    };
    const row1 = el('div', 'pn-row');
    row1.append(mkP('电源', 'power'), mkP('回参考点', 'home'), mkP('方式:自动', 'mode-auto'));
    const row2 = el('div', 'pn-row');
    row2.append(mkP('跳过回零（错误示范）', 'skip-home'), mkP('主轴正转', 'spindle'), mkP('主轴停', 'spindle-stop'));
    const row3 = el('div', 'pn-row');
    row3.append(mkP('循环启动', 'cycle-start', 'grn'), mkP('进给保持', 'feed-hold'), mkP('急停', 'estop', 'red'));
    const row4 = el('div', 'pn-row');
    row4.append(mkP('防护门 开/关', 'door'), mkP('复位告警', 'reset'));
    wrap.append(lcd, row1, row2, row3, row4);
    c.appendChild(wrap);
    c.appendChild(mkHint('按「电源」→「回参考点」→「方式:自动」→ 关门 →「循环启动」；先点「跳过回零」看告警'));
  },
  hud(box) {
    const c = hudCard([
      ['系统状态', 'pw', '断电'],
      ['方式', 'md', '编辑'],
      ['参考点', 'hm', '未回'],
      ['防护门', 'dr', '已关'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pw.innerHTML = sim.powered ? '<span class="ev-good">通电</span>' : '断电';
    c.md.textContent = sim.mode;
    c.hm.innerHTML = sim.homed ? '<span class="ev-good">已回</span>' : '<span class="ev-bad">未回</span>';
    c.dr.innerHTML = sim.doorClosed ? '已关' : '<span class="ev-bad">开着</span>';
  },
});

CHAPTERS.push({
  title: '工件装夹与找正',
  cam: { pos: [-4.4, 7.6, 7.2], tgt: [-2.2, 5.2, 0] },
  lesson: `<p>平口钳装夹六步（对应标准「零件定位与装夹」）：</p>
<ul><li>钳口与垫铁清理；毛坯放在垫铁上</li>
<li>预夹紧 → <b>铜棒敲实</b>（四角不翘）→ 锁紧</li>
<li><b>百分表找正</b>：表座吸主轴头，触头抵毛坯侧面，手摇工作台看读数 ≤0.02mm</li></ul>
<p class="hl">找正不做，铣出的轮廓与毛坯边不平行——基准错了全错。</p>`,
  enter() {
    tableGroup.position.set(0, 0, 0);
  },
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按顺序完成装夹六步，最后读找正表读数。');
    cap.id = 'gjViseCap';
    const steps = el('div', 'gj-steps');
    steps.id = 'gjViseSteps';
    const mk = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => viseStep(key, b));
      steps.appendChild(b);
      return b;
    };
    mk('① 清理钳口·垫铁', 'clean');
    mk('② 毛坯上垫铁', 'place');
    mk('③ 预夹紧', 'preset');
    mk('④ 铜棒敲实', 'tap');
    mk('⑤ 锁紧丝杠', 'lock');
    mk('⑥ 百分表找正', 'dial');
    function viseStep(key, btn) {
      const order = ['clean', 'place', 'preset', 'tap', 'lock', 'dial'];
      const i = order.indexOf(key);
      for (let k = 0; k < i; k++) {
        const prev = steps.querySelector(`[data-act="${order[k]}"]`);
        if (!prev || !prev.classList.contains('done')) { toast('按顺序来：先完成上一步', 'warn'); return; }
      }
      if (btn.classList.contains('done')) return;
      btn.classList.add('done');
      if (key === 'clean') cap.textContent = '钳口与垫铁已清理，无切屑残留。';
      else if (key === 'place') cap.textContent = '毛坯放上垫铁，露出钳口 8mm。';
      else if (key === 'preset') cap.textContent = '预夹紧完成，手能晃动属正常。';
      else if (key === 'tap') cap.textContent = '铜棒敲实四角：垫铁处听声实音，毛坯不翘。';
      else if (key === 'lock') cap.textContent = '丝杠锁紧到位，力度适中不过载。';
      else if (key === 'dial') cap.innerHTML = '<b style="color:#3fa96f">找正完成：百分表读数 0.02mm ≤ 0.02，基准合格。</b>进入下一章对刀。';
    }
    c.append(cap, steps, mkHint('对照 3D：平口钳固定钳口、活动钳口、丝杠手轮与毛坯垫铁'));
  },
  hud(box) {
    const c = hudCard([
      ['找正读数', 'dr', '—'],
      ['露出钳口', 'out', '8 mm'],
      ['垫铁', 'sh', '2 块'],
      ['夹紧力', 'fc', '适中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const done = document.querySelector('#gjViseSteps [data-act="dial"]');
    c.dr.innerHTML = done && done.classList.contains('done') ? '<span class="ev-good">0.02 mm 合格</span>' : '—';
  },
});

CHAPTERS.push({
  title: '对刀与坐标系',
  cam: { pos: [3.4, 8.4, 6.6], tgt: [0, 6.8, 0] },
  lesson: `<p>对刀确定<b>工件坐标系 G54</b>（对应标准「对刀：能进行对刀并确定相关坐标系」）：</p>
<ul><li><b>X/Y 分中</b>：寻边器碰毛坯两侧，取中点 → 坐标系原点在毛坯中心</li>
<li><b>Z 对刀</b>：刀尖贴毛坯顶面 → Z0 在上表面</li>
<li>输入 G54：X0 Y0 Z0 = 毛坯顶面中心</li></ul>
<p class="hl">先回零再对刀；轮廓原点设在毛坯中心，四边余量对称。</p>`,
  enter() { if (axesGroup) axesGroup.visible = true; },
  leave() { if (axesGroup) axesGroup.visible = false; },
  mount(c) {
    const cap = el('div', 'gj-step-cap', sim.homed ? '基准已建立，可以分中对刀。' : '先回参考点（回第 2 章面板或下方按钮），再分中。');
    cap.id = 'gjDialCap';
    const steps = el('div', 'gj-steps');
    steps.id = 'gjDialSteps';
    const mk = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => dialStep(key, b));
      steps.appendChild(b);
      return b;
    };
    mk('⌂ 回参考点', 'home');
    mk('① X 向分中', 'xm');
    mk('② Y 向分中', 'ym');
    mk('③ Z 向触面', 'zm');
    mk('④ 输入 G54', 'g54');
    function dialStep(key, btn) {
      if (key === 'home') {
        if (!sim.powered) panelAction('power');
        panelAction('home');
        btn.classList.add('done');
        cap.textContent = '机床坐标系已建立。开始分中对刀。';
        return;
      }
      if (!sim.homed) { toast('基准未建立：先回参考点再对刀', 'warn'); return; }
      if (btn.classList.contains('done')) return;
      btn.classList.add('done');
      if (key === 'xm') cap.textContent = 'X 分中完成：两侧碰边读数 X±60.00，中点 X0。';
      else if (key === 'ym') cap.textContent = 'Y 分中完成：两侧碰边读数 Y±40.00，中点 Y0。';
      else if (key === 'zm') cap.textContent = 'Z 对刀完成：刀尖贴毛坯顶面，Z0 在上表面。';
      else if (key === 'g54') cap.innerHTML = '<b style="color:#3fa96f">G54 输入完成：X0 Y0 Z0 = 毛坯顶面中心。</b>可进入第 5 章看程序。';
    }
    c.append(cap, steps, mkHint('黄色/蓝色坐标箭头 = 工件坐标系 X+/Y+，原点在毛坯中心'));
  },
  hud(box) {
    const c = hudCard([
      ['机床坐标系', 'mc', sim.homed ? '已建立' : '未建立'],
      ['G54 原点', 'org', '毛坯顶面中心'],
      ['刀位 X / Y', 'xy', '—'],
      ['刀位 Z', 'z', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mc.innerHTML = sim.homed ? '<span class="ev-good">已建立</span>' : '<span class="ev-bad">未建立</span>';
    c.xy.textContent = `${sim.toolX.toFixed(1)} / ${sim.toolY.toFixed(1)}`;
    c.z.textContent = sim.toolZ.toFixed(1);
  },
});

CHAPTERS.push({
  title: '程序结构与 G 代码',
  cam: { pos: [6.5, 10.5, 15], tgt: [0, 6.4, 0] },
  lesson: `<p>程序由<b>程序名 + 程序段</b>组成。本页演示程序：矩形轮廓 ±45/±30、四角 R20、两层铣削：</p>
<ul><li><code>G00</code> 快速点定位 · <code>G01</code> 直线插补</li>
<li><code>G02</code> 顺时针圆弧 · <code>G03</code> 逆时针圆弧（<span class="hl">本页分支练习</span>）</li>
<li><code>M03</code> 主轴正转 · <code>M05</code> 停 · <code>T01 M06</code> 换刀 · <code>M30</code> 结束</li></ul>
<p><span class="hl">圆弧方向判别</span>：沿进给方向看，顺时针=G02、逆时针=G03。CCW 轮廓凸角必须 G03——选错 G02 轨迹反向。</p>`,
  mount(c) {
    const prog = el('div', 'gj-prog');
    prog.id = 'gjProgList';
    PROGRAM.forEach((L, i) => {
      const row = el('div', 'pl' + (L.ghost ? ' dim' : ''), `<b>${L.n}</b>  ${L.code}${L.cm ? `<span class="cm">   （${L.cm}）</span>` : ''}`);
      row.dataset.i = i;
      prog.appendChild(row);
    });
    c.appendChild(prog);
    const cap = el('div', 'gj-step-cap', '圆弧方向判别练习：右下角凸圆角该用哪个插补指令？选错了看轨迹反向告警。');
    const chips = mkChips([['G03', 'G03（逆时针）'], ['G02', 'G02（顺时针）']], '', (k) => pickArc(k));
    chips.id = 'gjArcChips';
    c.append(cap, chips, mkHint('先试 G02 看红色反向轨迹与告警，再选 G03 恢复绿色正确轨迹'));
  },
  enter() {
    if (arcGhost) arcGhost.visible = false;
    if (arcWrongLine) arcWrongLine.visible = false;
  },
  hud(box) {
    const c = hudCard([
      ['程序名', 'pn', 'O0002'],
      ['插补平面', 'pl', 'G17 (XY)'],
      ['圆角半径', 'r', 'R20'],
      ['圆弧方向', 'arc', sim.arcWrong === false ? '—' : '未判别'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.arc.innerHTML = sim.arcWrong === false ? '<span class="ev-good">G03 正确</span>' : (sim.arcWrong ? '<span class="ev-bad">G02 反向</span>' : '未判别');
  },
});

CHAPTERS.push({
  title: '平面轮廓铣削仿真',
  cam: { pos: [2.2, 9.0, 9.0], tgt: [0, 6.4, 0] },
  lesson: `<p>把程序跑起来：<b>工作台 X/Y 联动走刀</b>，主轴旋转，毛坯高度场逐层铣出矩形轮廓 + R20 四角。</p>
<ul><li>两层铣削：每层 ${P.ap}mm（层深受 ap 滑块控制）</li>
<li>加工时间 = 刀轨长度 ÷ 进给速度（读数按实际 F 换算，演示时间压缩 120×）</li>
<li>Ra 由每齿进给 fz = F/(S×4) 主导</li></ul>
<p><span class="hl">调 S/F/ap 看时间与 Ra 读数联动；S 拉满触发超限告警。</span></p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', '自动方式 待机\n门:关  参考:' + (sim.homed ? '已回' : '未回'));
    lcd.id = 'gjLcd';
    const mkP = (label, key, cls) => {
      const b = el('button', 'gj-pbtn' + (cls ? ' ' + cls : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => {
        if (key === 'prep') autoPrep();
        else panelAction(key);
        refreshLcd();
      });
      return b;
    };
    const row = el('div', 'pn-row');
    row.append(mkP('一键开机准备', 'prep'), mkP('循环启动', 'cycle-start', 'grn'), mkP('进给保持', 'feed-hold'), mkP('急停', 'estop', 'red'));
    wrap.append(lcd, row);
    c.appendChild(wrap);
    c.appendChild(mkSlider({ label: '主轴转速 S', min: 600, max: 2600, step: 100, value: P.S, unit: ' r/min', onInput: (v) => { P.S = v; checkLimits(); } }));
    c.appendChild(mkSlider({ label: '进给速度 F', min: 60, max: 340, step: 10, value: P.F, unit: ' mm/min', onInput: (v) => { P.F = v; checkLimits(); } }));
    c.appendChild(mkSlider({ label: '每层切深 ap', min: 1, max: 4, step: 0.5, value: P.ap, unit: ' mm', onInput: (v) => { P.ap = v; } }));
    c.appendChild(mkHint('没回零就按「循环启动」会被拒绝——真实机床的联锁逻辑'));
  },
  hud(box) {
    const c = hudCard([
      ['刀位 X / Y', 'xy', '—'],
      ['当前层深 Z', 'z', '—'],
      ['加工时间', 'tm', '0.00 min'],
      ['估算 Ra', 'ra', `${calcRa().toFixed(2)} μm`],
      ['切除进度', 'pg', '0 %'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.xy.textContent = `${sim.toolX.toFixed(1)} / ${sim.toolY.toFixed(1)}`;
    c.z.textContent = sim.toolZ.toFixed(1);
    c.tm.textContent = `${sim.timeMin.toFixed(2)} min`;
    c.ra.innerHTML = `${calcRa().toFixed(2)} μm${overS() || overF() ? ' <span class="ev-bad">超限</span>' : ''}`;
    c.pg.textContent = `${Math.min(100, Math.round(sim.doneLen / pathLenFor() * 100))} %`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-6, 12, 22], tgt: [0, 6, 0] },
  lesson: `<p>数控铣工安全十条（对应标准「安全操作与劳动保护知识」）：</p>
<div class="gj-safe">
<div>开机先<b>回参考点</b>，坐标系基准不可跳</div>
<div>程序启动前<b>关好防护门</b></div>
<div>主轴旋转<b>禁止测量</b>、禁止触碰工件与切屑</div>
<div>清除切屑用钩刷，<b>禁止徒手</b>、禁止压缩空气吹人身</div>
<div>装夹找正必须<b>停机</b>进行</div>
<div>操作机床<b>禁止戴手套</b>，长发入帽</div>
<div>对刀时用<b>手轮低速</b>接近，禁止快进对刀</div>
<div>刀具锋利、压紧螺母锁紧后再启动</div>
<div>异常响声/异味<b>立即急停</b>报告</div>
<div>工作结束清理工作台、导轨涂油保养</div>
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'spindle-near', 'vise-near', 'panel-near', 'path-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { // G 代码章截图：显示正确圆弧参考线
      sim.arcWrong = false;
      if (arcGhost) arcGhost.visible = true;
      if (arcWrongLine) arcWrongLine.visible = false;
    }
    if (i === 5) { // 仿真章截图：预铣一层展示轮廓槽
      for (const s of LAYER_SEGS) {
        const steps = 40;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          stampCut(s.a.x + (s.b.x - s.a.x) * t, s.a.y + (s.b.y - s.a.y) * t, -2);
        }
      }
      rebuildSurf();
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

window.__gjCncMill = {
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
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize(); // 首帧即按舞台实际尺寸校正画布与相机宽高比
  floorBuild();
  bedBuild();
  tableBuild();
  viseBuild();
  columnBuild();
  guardBuild();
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
  window.__gjCncMill.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cnc-mill] boot failed:', err);
}
window.addEventListener('resize', onResize);
