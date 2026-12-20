/* EduLab · 工匠学院 lab-gj-cnc-mill-pocket.js — 矩形型腔铣削三维互动实训（数控铣工方向）
   由 lab-gj-cnc-mill.js（轮廓铣削旗舰版）复制改编：加工对象改 60×40×8mm 矩形型腔挖槽。
   本批改编点：刀具半径补偿 G41 开/关分支（过切可视化）/ 分层环切刀路（每层 Z 降 2mm）/
   环切行距参数（联动刀轨长度与加工时间）/ 理论轮廓 ghost 线对比。
   培训依据：《数控铣工国家职业标准》（2008 版，教学参考）职业编码 6-04-03-01（人社部颁布）。
     本页只引用标准名称与编码作培训依据，不标注具体条目号；术语（刀具半径补偿/G41/环切/
     行距/分层铣削/过切）与职业通用教材一致。
   教学核心：型腔环切刀路逐段解释执行 → 工作台 X/Y 联动 → 毛坯高度场逐层挖槽。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
/* —— 以下继承母版实现框架 ——*/
/* EduLab · 工匠学院 lab-gj-cnc-mill-pocket.js — 数控铣床三维互动实训（数控铣工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《数控铣工国家职业标准》，来源：人力资源社会保障部颁布。
     说明：库内为 2008 旧版 doc（旧版大典编码 6-04-03-01），2015 版大典归入「铣工 6-18-01-03」；
     为避免标错版本，页面依据标注只列标准名与颁布机构、不带年份与职业编码（工单许可二选一）。
     知识点对应标准「加工准备（装夹与找正/对刀）/ 数控编程（直线·圆弧插补）/ 数控铣床操作
     （操作面板·回零）/ 零件加工（平面轮廓铣削）」层级，不编造条目号；术语（平口钳/找正/
     对刀/回零/直线插补/圆弧插补/平面轮廓铣削）与标准原文一致。
   教学核心：主轴旋转 + 工作台 X/Y 联动走刀 + 毛坯 2.5D 高度场逐层铣出（矩形+R20 圆角轮廓）+
     G02/G03 圆弧方向判别分支（选错→轨迹反向可视化告警）。
   尺寸依据：教学型立式数控铣床公开样本参数（工作台 500×400 级、主轴锥孔 BT40），
    毛坯 120×80×30（mm）铝板，φ8 键槽铣刀，型腔分层环切挖槽。Ra 为教学近似公式（fz 主导）。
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
  toolDia: 8,                   // 键槽铣刀 φ8（型腔挖槽）
  wpW: 120, wpD: 80, wpH: 30,   // 毛坯
  depthFinal: 8,                // 型腔最终深度 8mm（分层环切 4 层）
  pkW: 60, pkD: 40,             // 理论型腔尺寸（本变体加工对象）
};

const P = { S: 1800, F: 150, ap: 2, step: 5 }; // 转速 / 进给 / 每层切深 / 环切行距

// 演示程序：矩形型腔 60×40×8 分层环切（G41 半径补偿 + 行距行）
const PROGRAM = [
  { n: 'O0003', code: 'O0003（矩形型腔 60×40×8·环切）', m: 'title' },
  { n: 'N10', code: 'G54 G90 G17', cm: '工件坐标系·绝对编程·XY 平面' },
  { n: 'N20', code: 'T01 M06', cm: '选 1 号刀：φ8 键槽铣刀', tool: 1 },
  { n: 'N30', code: 'S1800 M03', cm: '主轴正转 1800 r/min', spin: 1800 },
  { n: 'N40', code: 'G00 Z5.', cm: '快速抬刀到安全高度', z: 5, rapid: true },
  { n: 'N50', code: 'G00 X-25. Y-15.', cm: '定位到环切起点（外圈角点）', x: -25, y: -15, rapid: true },
  { n: 'N60', code: 'G41 D01 G01 Z-2. F80.', cm: '刀补开·第一层下刀 2mm', z: -2, f: 80 },
  { n: 'N70', code: 'G01 X25. Y-15. F150.', cm: '外圈底边', x: 25, y: -15, f: 150 },
  { n: 'N80', code: 'G01 Y15. / X-25. / Y-15.', cm: '外圈三边闭合（环切第 1 圈）', ghost: true },
  { n: 'N90', code: 'G01 X-15. / …向内一圈', cm: '行距推进（行距 = 本页参数）', ghost: true },
  { n: 'N100', code: '（外圈内各圈同法，逐圈向内）', cm: '', ghost: true },
  { n: 'N110', code: 'G01 Z-4. / Z-6. / Z-8.', cm: '第 2/3/4 层下刀（每层 2mm）', ghost: true },
  { n: 'N120', code: 'G40 G01 Z5.', cm: '取消刀补·抬刀安全高度', z: 5, rapid: true },
  { n: 'N130', code: 'M05 M30', cm: '主轴停·程序结束', end: true },
];

/* 型腔环切刀路（工作件坐标 mm，原点=毛坯顶面中心=型腔中心）：
   理论型腔 ±30 × ±20；刀具中心线由 G41 决定内偏量（开=半个刀径，关=0→过切演示），
   由外圈向内逐圈环切，圈间距 = 行距 step */
function pocketRings() {
  const r = SPEC.toolDia / 2;
  const off = sim.g41 ? r : 0;   // G41 开：中心线内偏一个刀半径；关：中心直接走理论边界
  const py = SPEC.pkD / 2, px = SPEC.pkW / 2;
  const rings = [];
  let i = off;
  const inner = Math.min(py, px) - r;      // 最内圈需要覆盖到中心
  while (i < inner - 0.01) { rings.push(i); i += P.step; }
  if (!rings.length || rings[rings.length - 1] < inner - 0.01) rings.push(inner);
  return rings.map((ins) => ({ hx: px - ins, hy: py - ins }));
}
/* 层内刀路段：每圈闭合矩形（起点=右下角，逆时针走一圈），圈间用直线过渡 */
function buildPocketSegs() {
  const segs = [];
  const rings = pocketRings();
  rings.forEach((rg, k) => {
    const pts = [
      { x: -rg.hx, y: -rg.hy }, { x: rg.hx, y: -rg.hy },
      { x: rg.hx, y: rg.hy }, { x: -rg.hx, y: rg.hy },
      { x: -rg.hx, y: -rg.hy },
    ];
    for (let i = 0; i < pts.length - 1; i++) segs.push({ a: pts[i], b: pts[i + 1], ring: k });
  });
  return segs;
}
let LAYER_SEGS = []; // sim 声明后由 refreshPocketSegs() 初始化
const LAYER_LEN = () => LAYER_SEGS.reduce((l, s) => l + Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), 0);
function refreshPocketSegs() { LAYER_SEGS = buildPocketSegs(); }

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
  { key: 'holder', name: '刀柄（ER 弹簧夹头）', anchor: [0, 10.0, 0], desc: '连接主轴与刀具，装 φ8 键槽铣刀；装刀后须检查夹紧力矩与跳动。' },
  { key: 'tool', name: '键槽铣刀 φ8', anchor: [0, 8.2, 0], desc: 'φ8 键槽铣刀（2刃），端刃过中心可垂直下刀，是型腔挖槽常用刀；配 G41 刀径补偿使用。' },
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
  // 键槽铣刀 φ8（底端 = 刀尖 y=7.1）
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
  const lines = ['X -25.000  Y -15.000  Z 5.000', 'S1800  F150', 'T0100  READY', 'EDIT  O0003'];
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
  fromX: -25, fromY: -15, fromZ: 5,   // 工件坐标（mm）= 环切外圈角点
  curX: -25, curY: -15, curZ: 5,
  toolX: -25, toolY: -15, toolZ: 5,
  pathLen: 0, doneLen: 0, layer: 0,
  alarm: null, g41: true, overcut: null,
  timeMin: 0,
};
refreshPocketSegs(); // sim 就绪后生成环切刀路

// 层数由 ap 决定（型腔最终深度 8mm）；刀轨总长按当前环切刀路计算
function layersFor() { return Math.max(1, Math.round(SPEC.depthFinal / Math.max(P.ap, 0.5))); }
function pathLenFor() { return LAYER_LEN() * layersFor(); }

function calcRa() {
  // 教学近似：每齿进给 fz = F/(S×4刃)，Ra ≈ 12·fz^0.7·修正
  const fz = P.F / Math.max(1, P.S) / 4;
  const k = P.S > 1800 ? 0.85 : P.S < 800 ? 1.25 : 1;
  return 12 * Math.pow(Math.max(fz, 0.001), 0.7) * k * 10;
}
function calcTime() {
  // 实际加工时间（n 层环切刀轨 + 每层下刀），分钟——行距越大门数越少、时间越短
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
  refreshPocketSegs();
  sim.running = true;
  sim.feedHold = false;
  sim.layer = 0;
  sim.doneLen = 0;
  sim.timeMin = 0;
  sim.overcut = sim.g41 ? null : 'overcut';
  if (!sim.g41) setAlarm('G41 未开：刀具中心直接走理论边界，型腔每边多切一个刀半径（5mm）——过切演示');
  const st = LAYER_SEGS[0].a;
  // 建段队列：快速定位 → 每层下刀 → 环切段
  sim.queue = [{ kind: 'rapid', x: st.x, y: st.y, z: 5 }];
  const nL = layersFor();
  const dz = SPEC.depthFinal / nL;
  for (let L = 1; L <= nL; L++) {
    const z = -dz * L;
    sim.queue.push({ kind: 'plunge', x: st.x, y: st.y, z, feed: 80 });
    for (const s of LAYER_SEGS) sim.queue.push({ kind: 'cut', a: s.a, b: s.b, feed: P.F, z });
  }
  sim.queue.push({ kind: 'rapid', x: st.x, y: st.y, z: 50 });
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
  sim.doneLen = LAYER_LEN() * layersFor(); // 收口：按刀轨全长结算（末段离散积分补齐）
  rebuildSurf();
  const pw = measurePocket();
  const target = sim.g41 ? '' : '（G41 未开→过切）';
  toast(`型腔铣削完成：${layersFor()} 层 ${SPEC.depthFinal}mm，实测型腔 ${pw.w.toFixed(1)}×${pw.d.toFixed(1)}mm${target}，估算 Ra≈${calcRa().toFixed(2)} μm`, sim.g41 ? 'ok' : 'warn', 5200);
  if (!sim.g41) setAlarm(`过切实锤：型腔实测 ${pw.w.toFixed(1)}×${pw.d.toFixed(1)}mm，超出理论 ${SPEC.pkW}×${SPEC.pkD}mm——刀补没开，尺寸报废`);
  showEval();
}
/* 量型腔：扫高度场中排，取已切除格的最小/最大格位 → 宽深 mm（教学测量口径） */
function measurePocket() {
  const gz = Math.round(GRID_Z / 2);
  let g0 = -1, g1 = -1;
  for (let gx = 0; gx <= GRID_X; gx++) {
    if ((cutH[gz * (GRID_X + 1) + gx] || 0) < -1) { if (g0 < 0) g0 = gx; g1 = gx; }
  }
  const gzm = Math.round(GRID_X / 2);
  let h0 = -1, h1 = -1;
  for (let gz2 = 0; gz2 <= GRID_Z; gz2++) {
    if ((cutH[gz2 * (GRID_X + 1) + gzm] || 0) < -1) { if (h0 < 0) h0 = gz2; h1 = gz2; }
  }
  return {
    w: g0 < 0 ? 0 : (g1 - g0 + 1) * (120 / GRID_X),
    d: h0 < 0 ? 0 : (h1 - h0 + 1) * (80 / GRID_Z),
  };
}
function showEval() {
  const bx = $('gjEval');
  const lc = els.lcData;
  if (!bx) { const b = document.createElement('div'); b.className = 'gj-eval'; b.id = 'gjEval'; lc.prepend(b); }
  const b2 = $('gjEval');
  const pw = measurePocket();
  b2.innerHTML = `<div class="ev-title">型腔铣削评价 · 60×40×8 环切</div>
    <div class="ev-row"><span>铣削深度</span><b>${SPEC.depthFinal.toFixed(1)} mm（${layersFor()} 层 × ${P.ap}mm）</b></div>
    <div class="ev-row"><span>型腔实测</span><b>${pw.w.toFixed(1)} × ${pw.d.toFixed(1)} mm${sim.g41 ? '' : '（过切）'}</b></div>
    <div class="ev-row"><span>刀轨总长</span><b>${pathLenFor().toFixed(0)} mm（${pocketRings().length} 圈 × ${layersFor()} 层）</b></div>
    <div class="ev-row"><span>加工时间</span><b>${calcTime().toFixed(2)} min</b></div>
    <div class="ev-row"><span>估算 Ra</span><b>${calcRa().toFixed(2)} μm</b></div>
    <div class="ev-note">G41 开：中心线内偏半个刀径，型腔尺寸精确；行距 ≤ 刀径才能不残留。</div>`;
}
function checkLimits() {
  if (overS()) setAlarm(`主轴转速 ${P.S} r/min 超机床上限 ${SPEC.sMax}，禁止启动`);
  else if (overF()) setAlarm(`进给 ${P.F} mm/min 超上限 ${SPEC.fMax}，断刀风险`);
  else clearAlarm();
}

/* G41 刀具半径补偿演示：理论轮廓 ghost 线（绿）挂在 wpGroup 上；关补偿→过切告警 */
function pickG41(on) {
  sim.g41 = !!on;
  refreshPocketSegs();
  refreshPathLines();
  if (!on) {
    setAlarm('G41 关：刀具中心直接走理论边界——型腔每边多切 5mm（过切），跑程序即可看到尺寸超差');
    sim.overcut = 'overcut';
  } else {
    clearAlarm();
    sim.overcut = null;
    toast('✓ G41 开（D01 = φ8 刀补值）：中心线内偏 5mm，型腔尺寸精确', 'ok', 3800);
  }
  if (arcGhost) arcGhost.visible = sim.g41 === false || currentCh === 2 || currentCh === 3;
}
let arcGhost = null;
let pathLines = null;
function arcGhostBuild() {
  // 理论型腔边界线（60×40，工件局部坐标 x,y mm → 场景 x*U, z*y*U，顶面上方 0.04）
  const hw = SPEC.pkW / 2, hd = SPEC.pkD / 2;
  const K = 0.1; // 毛坯场景比例：0.1 单位/mm（120mm → 12 单位）
  const pts = [
    new THREE.Vector3(-hw * K, 0.04, -hd * K), new THREE.Vector3(hw * K, 0.04, -hd * K),
    new THREE.Vector3(hw * K, 0.04, hd * K), new THREE.Vector3(-hw * K, 0.04, hd * K),
    new THREE.Vector3(-hw * K, 0.04, -hd * K),
  ];
  arcGhost = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3fa96f }));
  arcGhost.visible = false;
  wpGroup.add(arcGhost);
}
/* 环切中心线预览（琥珀色，ch4 刀路章显示） */
function refreshPathLines() {
  if (pathLines) { wpGroup.remove(pathLines); pathLines = null; }
  refreshPocketSegs();
  const groups = [];
  pocketRings().forEach((rg) => {
    const K = 0.1; // 毛坯场景比例：0.1 单位/mm
    const pts = [
      new THREE.Vector3(-rg.hx * K, 0.05, -rg.hy * K), new THREE.Vector3(rg.hx * K, 0.05, -rg.hy * K),
      new THREE.Vector3(rg.hx * K, 0.05, rg.hy * K), new THREE.Vector3(-rg.hx * K, 0.05, rg.hy * K),
      new THREE.Vector3(-rg.hx * K, 0.05, -rg.hy * K),
    ];
    groups.push(new THREE.BufferGeometry().setFromPoints(pts));
  });
  pathLines = new THREE.Group();
  groups.forEach((g) => pathLines.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xd9a13c }))));
  pathLines.visible = false;
  wpGroup.add(pathLines);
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
  { q: 'G41 刀具半径补偿的作用是？', opts: ['让机床主轴补偿热变形', '把刀具中心轨迹向工件侧偏移一个刀半径，得到精确轮廓', '补偿刀具磨损的长度差', '提高进给速度'], correct: 1, why: 'G41 按刀补值 D01 把中心线偏移半个刀径：型腔向内偏、外轮廓向外偏——不补偿中心压线走，必然过切（本页第 4/6 章可复现）。' },
  { q: '型腔铣削时 G41 没开（中心直接走理论边界），铣出的型腔会？', opts: ['尺寸正好', '每边多切一个刀半径，型腔偏大超差', '型腔偏小', '深度不够'], correct: 1, why: '刀具中心压着理论边界走，刀半径全落在型腔内：60×40 会铣成 70×50——本页第 6 章关补偿跑程序可实测。' },
  { q: '环切行距大于刀具直径会？', opts: ['效率更高无副作用', '相邻两圈之间留下未切除的残留料', '刀具断掉', '型腔深度不均'], correct: 1, why: '两圈刀轨间距超过刀径时，中间的料刀扫不到：残留带留在型腔底面。行距一般取 0.7~0.9 倍刀径（本页第 5 章拉大行距可看残留）。' },
  { q: '把 8mm 深型腔分 4 层铣（每层 2mm）的主要目的是？', opts: ['省电', '减小单层切削负荷与让刀，保证尺寸精度', '让程序更长', '提高转速'], correct: 1, why: '一刀切 8mm 刀具负荷过大、让刀和振动都大：分层小切深是保证型腔深度与侧壁精度的标准做法（本页第 5 章 ap 滑块联动层数）。' },
  { q: '其他参数不变，环切行距从 5mm 调大到 8mm，加工时间会？', opts: ['变长', '变短', '不变', '先短后长'], correct: 1, why: '行距大→圈数少→刀轨总长变短→时间缩短（本页第 5/6 章时间读数实时变化）。但超过刀径就有残留——效率与质量要平衡。' },
  { q: '型腔铣削的 Z 向下刀应该？', opts: ['G00 快速直插进工件', '用端刃过中心的键槽铣刀小进给垂直下刀或斜向下刀', '从最高转速直接砸下去', '先横着铣再往下'], correct: 1, why: '普通立铣刀端刃不过中心，垂直下刀会顶崩；键槽铣刀端刃过中心可小进给垂直接触下刀（F80 而非 G00）——本页程序 N60 用 G01 下刀。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '刀补、分层、行距三关都过了，可以上手挖型腔了。' : '回看第 4/5/6 章，重点复习 G41 补偿与行距方向判别。'}</p></div>`;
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
  Object.assign(P, { S: 1800, F: 150, ap: 2, step: 5 });
  sim.g41 = true; sim.overcut = null;
  sim.doneLen = 0;
  sim.timeMin = 0;
  refreshPocketSegs();
  refreshPathLines();
  resetCutField();
  sim.curX = -25; sim.curY = -15; sim.curZ = 5;
  sim.toolX = -25; sim.toolY = -15; sim.toolZ = 5;
  sim.timeMin = 0;
  if (arcGhost) arcGhost.visible = false;
  if (pathLines) pathLines.visible = false;
  resetCutField();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：毛坯/程序/参数/状态复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '数控铣床与型腔加工认知',
  cam: { pos: [9, 11, 20], tgt: [0, 6.0, 0] },
  lesson: `<p>立式数控铣床由<b>立柱、主轴头、主轴、工作台、导轨、平口钳、防护罩与操作面板</b>组成。本页的加工对象：<b>120×80×30 铝坯中部铣出 60×40×8 矩形型腔</b>。</p>
<p>型腔挖槽三要素：<b>分层</b>（每层切深小、刀具负荷低）、<b>环切</b>（刀具沿同心圈走刀清底）、<b>行距</b>（相邻两圈的距离，决定残留与效率）。</p>
<p>点模型上任意部件可看名称与功能说明；「模型标签」一键标注。</p>
<p class="hl">安全底线：程序启动前关好防护门；主轴旋转时禁止测量工件；清除切屑用钩刷。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察整机，点击部件看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['工作台面', 'tb', '500 × 400 mm'],
      ['主轴锥孔', 'bt', 'BT40'],
      ['刀具', 'tl', 'φ8 键槽铣刀'],
      ['加工对象', 'wp', '60×40×8 型腔'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '操作面板与回零',
  cam: { pos: [4.6, 10.2, 8.6], tgt: [6.4, 9.2, 1.6] },
  lesson: `<p>面板按这个顺序操作：<b>上电 → 回零 → 选方式（编辑/自动）→ 循环启动或进给保持</b>；急停常备。</p>
<p><span class="hl">分支练习</span>：规范流程「上电 → 回零」；跳过回零直接对刀 → 基准错位告警（对刀基准漂移 +2.6mm），型腔中心就偏了。</p>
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
  title: '装夹找正与对刀',
  cam: { pos: [-4.4, 7.6, 7.2], tgt: [-2.2, 5.2, 0] },
  lesson: `<p>平口钳装夹（对应标准「零件定位与装夹」）：<b>清理钳口垫铁 → 毛坯上垫铁 → 预夹紧 → 铜棒敲实 → 锁紧 → 百分表找正（≤0.02mm）</b>。</p>
<p>对刀建 G54：<b>X/Y 分中</b>（寻边器碰两侧取中）+ <b>Z 触面</b>（刀尖贴顶面）→ 原点 = 毛坯顶面中心，型腔四边余量对称。</p>
<p class="hl">先回零再对刀；找正不做，型腔与毛坯边不平行——基准错了全错。</p>`,
  enter() {
    tableGroup.position.set(0, 0, 0);
  },
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按顺序完成装夹与对刀（第 7 步需先回零）。');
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
    mk('⑦ 回零·分中·输 G54', 'g54');
    function viseStep(key, btn) {
      const order = ['clean', 'place', 'preset', 'tap', 'lock', 'dial', 'g54'];
      const i = order.indexOf(key);
      for (let k = 0; k < i; k++) {
        const prev = steps.querySelector(`[data-act="${order[k]}"]`);
        if (!prev || !prev.classList.contains('done')) { toast('按顺序来：先完成上一步', 'warn'); return; }
      }
      if (btn.classList.contains('done')) return;
      if (key === 'g54') {
        if (!sim.powered) panelAction('power');
        if (!sim.homed) { toast('基准未建立：先回参考点再对刀（看告警）', 'warn'); panelAction('skip-home'); return; }
      }
      btn.classList.add('done');
      if (key === 'clean') cap.textContent = '钳口与垫铁已清理，无切屑残留。';
      else if (key === 'place') cap.textContent = '毛坯放上垫铁，露出钳口 8mm。';
      else if (key === 'preset') cap.textContent = '预夹紧完成，手能晃动属正常。';
      else if (key === 'tap') cap.textContent = '铜棒敲实四角：垫铁处听声实音，毛坯不翘。';
      else if (key === 'lock') cap.textContent = '丝杠锁紧到位，力度适中不过载。';
      else if (key === 'dial') cap.innerHTML = '<b style="color:#3fa96f">找正完成：百分表读数 0.02mm ≤ 0.02，基准合格。</b>';
      else if (key === 'g54') cap.innerHTML = '<b style="color:#3fa96f">回零+分中+G54 完成：原点=毛坯顶面中心。</b>进入第 4 章看刀补。';
    }
    c.append(cap, steps, mkHint('故意跳过回零直接点第 7 步会被拒绝并告警——这就是基准纪律'));
  },
  hud(box) {
    const c = hudCard([
      ['找正读数', 'dr', '—'],
      ['露出钳口', 'out', '8 mm'],
      ['参考点', 'hm', sim.homed ? '已回' : '未回'],
      ['G54 原点', 'org', '毛坯顶面中心'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const done = document.querySelector('#gjViseSteps [data-act="dial"]');
    c.dr.innerHTML = done && done.classList.contains('done') ? '<span class="ev-good">0.02 mm 合格</span>' : '—';
    c.hm.innerHTML = sim.homed ? '<span class="ev-good">已回</span>' : '<span class="ev-bad">未回</span>';
  },
});

CHAPTERS.push({
  title: 'G41 刀具半径补偿（分支）',
  cam: { pos: [-6.4, 9.6, 7.2], tgt: [0, 6.85, 0] },
  lesson: `<p><b>G41 刀具半径补偿</b>：让系统把刀具中心轨迹从理论轮廓向工件侧偏移一个刀半径（D01 = 4.0mm，φ8 刀）。<b>开</b>→中心走偏置线，型腔尺寸精确；<b>关</b>→中心直接压着理论边界走，型腔每边<b>多切 5mm（过切）</b>，60×40 直接变 70×50 报废。</p>
<p>绿色线 = 理论型腔边界。右侧切换 G41 开/关——然后跑第 6 章程序，量实际型腔尺寸对比。</p>`,
  enter() { if (arcGhost) arcGhost.visible = true; },
  leave() { if (arcGhost) arcGhost.visible = false; },
  mount(c) {
    const cap = el('div', 'gj-step-cap', '切换 G41 开/关：绿线是理论边界，关补偿后跑程序型腔会大于绿线（过切）。');
    cap.id = 'gjG41Cap';
    const chips = mkChips([['on', 'G41 开（D01=4.0）'], ['off', 'G41 关（错误示范）']], 'on', (k) => {
      pickG41(k === 'on');
      const cap2 = $('gjG41Cap');
      if (cap2) cap2.innerHTML = k === 'on'
        ? '<b style="color:#3fa96f">G41 开：中心线内偏一个刀半径，型腔将铣成 60×40 标准尺寸。</b>'
        : '<b style="color:#c94b62">告警：G41 关——中心压边界走刀，型腔将过切成 70×50（尺寸报废）。</b>';
    });
    chips.id = 'gjG41Chips';
    c.append(cap, chips, mkHint('补偿方向：型腔向内偏；外轮廓向外偏——都由 G41/G42 与走刀方向共同决定'));
  },
  hud(box) {
    const c = hudCard([
      ['刀补状态', 'g4', sim.g41 ? 'G41 开' : '关'],
      ['刀补值 D01', 'd1', '4.0 mm'],
      ['理论型腔', 'pk', '60 × 40 mm'],
      ['预期实测', 'exp', sim.g41 ? '60 × 40' : '70 × 50'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.g4.innerHTML = sim.g41 ? '<span class="ev-good">G41 开</span>' : '<span class="ev-bad">关（过切）</span>';
    c.exp.innerHTML = sim.g41 ? '<span class="ev-good">60 × 40</span>' : '<span class="ev-bad">70 × 50（超差）</span>';
  },
});

CHAPTERS.push({
  title: '分层环切刀路',
  cam: { pos: [-5.8, 10.6, 6.4], tgt: [0, 6.9, 0] },
  lesson: `<p><b>分层</b>：8mm 型腔分 ${layersFor()} 层铣（每层 ${P.ap}mm），层深受 ap 控制——切深小、让刀小、尺寸稳。</p>
<p><b>环切</b>：每层内刀具沿同心矩形圈走刀清底，从外圈向内圈推进；<b>行距 = 相邻两圈距离</b>。行距 ≤ 刀径（φ8）才能不残留；行距越大、圈数越少、刀轨越短、时间越省。</p>
<p>琥珀色线 = 当前参数下的环切中心线（随行距/刀补实时重算）。<span class="hl">拉大行距看圈数变少、中心出现未切残留带。</span></p>`,
  enter() { if (pathLines) { refreshPathLines(); pathLines.visible = true; } if (arcGhost) arcGhost.visible = true; },
  leave() { if (pathLines) pathLines.visible = false; if (arcGhost) arcGhost.visible = false; },
  mount(c) {
    const sAp = mkSlider({ label: '每层切深 ap', min: 1, max: 4, step: 0.5, value: P.ap, unit: ' mm', onInput: (v) => { P.ap = v; } });
    const sStep = mkSlider({ label: '环切行距', min: 3, max: 12, step: 1, value: P.step, unit: ' mm', onInput: (v) => { P.step = v; refreshPathLines(); if (pathLines) pathLines.visible = true; } });
    c.append(sAp, sStep);
    c.appendChild(mkHint(`当前刀路：${pocketRings().length} 圈 × ${layersFor()} 层，刀轨总长 ${pathLenFor().toFixed(0)} mm，估算 ${calcTime().toFixed(2)} min（行距拉到 10+ 会出现残留带）`));
    const cap = el('div', 'gj-step-cap', `刀轨总长 ${pathLenFor().toFixed(0)} mm = ${pocketRings().length} 圈 × ${layersFor()} 层；加工时间 ${calcTime().toFixed(2)} min 随行距实时变化。`);
    cap.id = 'gjPathCap';
    c.appendChild(cap);
  },
  hud(box) {
    const c = hudCard([
      ['环切圈数', 'rn', `${pocketRings().length} 圈`],
      ['分层层数', 'ln', `${layersFor()} 层`],
      ['刀轨总长', 'pl', `${pathLenFor().toFixed(0)} mm`],
      ['加工时间', 'tm', `${calcTime().toFixed(2)} min`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rn.textContent = `${pocketRings().length} 圈`;
    c.ln.textContent = `${layersFor()} 层`;
    c.pl.textContent = `${pathLenFor().toFixed(0)} mm`;
    c.tm.textContent = `${calcTime().toFixed(2)} min`;
  },
});

CHAPTERS.push({
  title: '型腔铣削仿真',
  cam: { pos: [2.2, 9.0, 9.0], tgt: [0, 6.4, 0] },
  lesson: `<p>把 O0003 跑起来：<b>工作台 X/Y 联动走刀</b>，主轴旋转，毛坯高度场逐层挖出矩形型腔。</p>
<ul><li>${layersFor()} 层 × ${pocketRings().length} 圈环切：每层下刀 ${P.ap}mm（ap 控制）</li>
<li>加工时间 = 刀轨长度 ÷ 进给速度（读数按实际 F 换算，演示时间压缩 120×）</li>
<li>Ra 由每齿进给 fz = F/(S×2) 主导（2 刃键槽铣刀）</li></ul>
<p><span class="hl">G41 关着跑完，评价卡会给过切实测尺寸——对照绿线看尺寸超差。</span></p>`,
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
    c.appendChild(mkSlider({ label: '环切行距', min: 3, max: 12, step: 1, value: P.step, unit: ' mm', onInput: (v) => { P.step = v; refreshPocketSegs(); } }));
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
<div>开机先<b>回零</b>，坐标系基准一步不省</div>
<div>程序启动前<b>关好防护门</b></div>
<div>主轴转着<b>禁止测量</b>，也别碰工件和切屑</div>
<div>清屑用钩刷，<b>不许徒手</b>，气枪不对人吹</div>
<div>装夹与找正一律<b>停机</b>操作</div>
<div>操作机床<b>不戴手套</b>，长发收进帽</div>
<div>型腔内清屑用钩刷+气枪<b>低气压斜吹</b>，禁对人</div>
<div>刀具锋利、压紧螺母锁紧后再启动；深腔注意<b>排屑</b></div>
<div>异常响声/异味<b>立即急停</b>报告</div>
<div>收工清理台面，导轨涂油保养</div>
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
    const key = 'edulab-gjcmp-acc-' + acc.dataset.acc;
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
    if (i === 3 || i === 4) { // G41 章/刀路章：显示理论边界与环切线
      sim.g41 = true;
      refreshPocketSegs();
      if (arcGhost) arcGhost.visible = true;
      if (i === 4 && pathLines) { refreshPathLines(); pathLines.visible = true; }
    }
    if (i === 5 || i === 6) { // 仿真/安全章截图：预铣第一层展示型腔
      refreshPocketSegs();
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

window.__gjCncMillPocket = {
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
  setParams(o) { Object.assign(P, o); refreshPocketSegs(); checkLimits(); },
  pickG41,
  measurePocket,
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
      S: P.S, F: P.F, ap: P.ap, step: P.step,
      g41: sim.g41,
      ra: +calcRa().toFixed(2),
      timeMin: +calcTime().toFixed(2),
      rings: pocketRings().length,
      toolX: +sim.toolX.toFixed(1), toolY: +sim.toolY.toFixed(1), toolZ: +sim.toolZ.toFixed(1),
      cutPct: Math.min(100, Math.round(sim.doneLen / pathLenFor() * 100)),
      pocketW: +measurePocket().w.toFixed(1),
      pocketD: +measurePocket().d.toFixed(1),
      alarm: sim.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize(); // 首帧按舞台实际尺寸校画布与相机比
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
  refreshPathLines();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjCncMillPocket.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cnc-mill-pocket] boot failed:', err);
}
window.addEventListener('resize', onResize);
