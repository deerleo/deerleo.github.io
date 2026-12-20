/* EduLab · 工匠学院 lab-gj-boring.js — 镗削加工三维互动实训（数控加工方向·箱体孔系情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由数控钻孔版复制改编（GJ-05 批 GJ-33）。
   培训依据：《数控铣工国家职业标准》，来源：人力资源社会保障部颁布。
     依据引用口径：只标标准名称与职业编码，不落具体条目号；
     术语（镗削/镗杆/悬伸/挠度/孔系/喇叭口/H7/微调镗头/G85）与职业通用教材一致。
   教学核心：箱体轴承孔系（φ32H7×3）镗削——镗杆悬伸量联动挠度与孔径精度（悬伸过长→
     孔口喇叭形+孔径超差告警，双向分支）；一次装夹保证孔距精度；G85 精镗循环。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学基准（mm）
// 教学基准（mm）
const SPEC = {
  tableW: 500, tableD: 400,     // 工作台面
  spindleBT: 'BT50',            // 主轴锥孔
  sMin: 400, sMax: 1200,        // 转速范围（超限阈值 1200，精镗低速）
  fMax: 120,                    // 进给上限（超限告警）
  toolDia: 30,                  // 镗刀杆 φ30（微调镗头刀尖伸出决定孔径）
  boreDia: 32,                  // 图纸孔径 φ32H7（+0.025/0）
  boreDepth: 20,                // 镗孔深度（顶面壁厚通孔）
  wpW: 120, wpD: 80, wpH: 12,   // 箱体顶面镗孔面（示意比例）
  overhangMax: 150,             // 镗杆悬伸上限 mm（超过→挠度超差、喇叭口）
};

const P = { S: 800, F: 60, L: 120, depth: 20 }; // 主轴转速 / 进给 / 镗杆悬伸 / 孔深

// 演示程序：减速器箱体轴承孔系 φ32H7×3（一次装夹镗出保证孔距）
const PROGRAM = [
  { n: 'O0004', code: 'O0004（箱体轴承孔系 φ32H7×3）', m: 'title' },
  { n: 'N10', code: 'G54 G90 G17', cm: '工件坐标系·绝对编程·XY 平面' },
  { n: 'N20', code: 'T01 M06', cm: '选 1 号刀：φ30 镗杆+微调镗头', tool: 1 },
  { n: 'N30', code: 'S800 M03', cm: '主轴正转 800 r/min（精镗低速）', spin: 800 },
  { n: 'N40', code: 'G00 Z5.', cm: '快速抬刀到安全高度', z: 5, rapid: true },
  { n: 'N50', code: 'G85 X-40. Y0. Z-20. R2. F60', cm: '孔1 精镗循环：φ32H7 通孔', hole: 0 },
  { n: 'N60', code: 'X0. Y0.', cm: '孔2 同参数点位', hole: 1 },
  { n: 'N70', code: 'X40. Y0.', cm: '孔3 同参数点位', hole: 2 },
  { n: 'N80', code: 'G80', cm: '取消固定循环' },
  { n: 'N90', code: 'G00 Z50.', cm: '抬刀返回安全高度', z: 50, rapid: true },
  { n: 'N100', code: 'M05 M30', cm: '主轴停·程序结束', end: true },
];

/* 孔位表（工件坐标 mm，原点=顶面中心）：φ32H7 轴承孔×3 沿 X 排布（一次装夹保证孔距） */
const HOLES = [
  { x: -40, y: 0, kind: 'bore' },
  { x: 0, y: 0, kind: 'bore' },
  { x: 40, y: 0, kind: 'bore' },
];

/* 镗杆悬伸挠度（教学式）：δ=(L/150)³×0.02mm；孔径读数=φ32+0.01+δ×40 */
function deflection() { return Math.pow(P.L / SPEC.overhangMax, 3) * 0.02; }
function holeDia() { return SPEC.boreDia + 0.01 + deflection() * 0.85; }
function overL() { return P.L > SPEC.overhangMax; }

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
  { key: 'column', name: '立柱', anchor: [0, 9.5, -4.4], desc: '机床支承骨架，主轴头沿立柱导轨垂向（Z 向）移动；立柱刚性直接影响孔位精度。' },
  { key: 'head', name: '主轴头', anchor: [0, 13.8, -1.8], desc: '内装主轴组件与变频电机；镗孔下刀由主轴头沿立柱导轨实现，悬伸状态直接影响孔径。' },
  { key: 'spindle', name: '主轴（BT50）', anchor: [0, 12.5, 0], desc: '带动镗杆回转的主运动（S 指令）；镗削时工件随工作台进给，刀尖轨迹成孔。' },
  { key: 'holder', name: '刀柄（弹簧夹头）', anchor: [0, 10.0, 0], desc: '连接主轴与镗杆；镗杆装夹用滑动镗刀夹头（过载保护）或莫氏锥柄直接装入主轴。' },
  { key: 'tool', name: '镗刀组件', anchor: [0, 8.2, 0], desc: 'φ30 镗杆+微调镗头：刀尖径向伸出量决定孔径（本页 φ32H7）；悬伸过长会让刀，孔径超差出喇叭口。' },
  { key: 'table', name: '工作台', anchor: [0, 3.3, 3.4], desc: 'T 形槽工作台，X/Y 向移动定位孔位；工件经平口钳装夹其上。' },
  { key: 'vise', name: '平口钳', anchor: [0, 5.6, -4.2], desc: '箱体工件装夹：钳口找正后夹持箱体侧边，垫铁托底，铜棒敲实再锁紧。' },
  { key: 'benchdrill', name: '台式钻床（认知对比）', anchor: [9.8, 3.8, 5.4], desc: '小型钻床：手摆工件钻孔，无数控定位。适合单件小孔，孔位精度靠划线打样冲眼。' },
  { key: 'radialdrill', name: '摇臂钻床（认知对比）', anchor: [12.6, 4.6, -3.2], desc: '摇臂绕立柱回转、主轴箱沿摇臂移动，适合大件孔群钻；对照数控镗铣体会定位方式差异。' },
  { key: 'guide', name: '导轨', anchor: [0, 2.4, 1.4], desc: '工作台沿导轨滑动，导轨精度决定孔位定位精度；禁止在导轨面上放工量具。' },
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
let wpGroup, surfMesh, surfGeo, toolDrill, toolTap;
const WP_TOP_U = 7.0;     // 箱体顶面（镗孔面）场景高度（wpGroup.position.y）
const WP_H = 1.2;         // 板厚（12mm）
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
  // 箱体顶面镗孔面侧壁 + 底（示意壁厚）
  wpGroup.add(bakedMesh([
    [box(12, WP_H, 0.24), 0, -WP_H / 2, 4.0 - 0.06],
    [box(12, WP_H, 0.24), 0, -WP_H / 2, -4.0 + 0.06],
    [box(0.24, WP_H, 8 - 0.12), -6.0 + 0.06, -WP_H / 2, 0],
    [box(0.24, WP_H, 8 - 0.12), 6.0 - 0.06, -WP_H / 2, 0],
    [box(11.9, 0.24, 7.9), 0, -WP_H - 0.12, 0],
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
  // 刀柄 BT40（弹簧夹头）
  const holder = partGroup(spindleGroup, 'holder');
  holder.add(mesh(cyl(0.5, 0.42, 1.1, 28), CM.holder(), { p: [0, 10.2, 0], cast: true }));
  holder.add(mesh(cyl(0.44, 0.44, 0.9, 24), CM.holder(), { p: [0, 9.3, 0] }));
  // 刀具（变体改编）：φ30 镗杆 + 微调镗头单刃镗刀，刀尖对 y=7.1；悬伸联动倾斜
  toolDrill = new THREE.Group(); // T01 镗刀（保留变量名减少改动面）
  toolDrill.name = 'part-tool';
  toolDrill.add(mesh(cyl(0.24, 0.24, 1.15, 26), CM.steel(), { p: [0, 7.95, 0], cast: true }));   // 镗杆（φ48 杆身，向主轴延伸）
  toolDrill.add(mesh(cyl(0.3, 0.3, 0.22, 26), CM.holder(), { p: [0, 7.34, 0], cast: true }));    // 微调镗头
  toolDrill.add(mesh(box(0.34, 0.1, 0.1), CM.holder(), { p: [0.14, 7.18, 0], cast: true }));     // 横向刀夹（伸向孔壁）
  toolDrill.add(mesh(box(0.16, 0.09, 0.05), CM.carbide(), { p: [0.24, 7.14, 0], cast: true }));  // 镗刀片（刀尖决定孔径）
  spindleGroup.add(toolDrill);
  toolTap = new THREE.Group(); // 占位组（本变体单刀，T02 不再使用）
  toolTap.visible = false;
  headGroup.add(spindleGroup);
  // （原钻头/丝锥几何已替换为上方镗刀组件）
}

/* 台式钻床（认知对比，右前台面） */
function benchDrillBuild() {
  const g = partGroup(machine, 'benchdrill');
  const bx = 9.8, bz = 5.4;
  g.add(mesh(box(2.4, 0.35, 1.8), CM.base(), { p: [bx, 0.18, bz], cast: true, recv: true }));
  g.add(mesh(cyl(0.17, 0.17, 3.3, 20), CM.shellDark(), { p: [bx - 0.7, 1.9, bz], cast: true })); // 立柱
  g.add(mesh(box(1.0, 1.1, 0.75), CM.shell(), { p: [bx - 0.7, 4.0, bz], cast: true }));          // 头架
  g.add(mesh(cyl(0.09, 0.09, 0.85, 14), CM.spindle(), { p: [bx + 0.05, 3.5, bz], cast: true })); // 主轴
  g.add(mesh(cyl(0.13, 0.13, 0.3, 16), CM.holder(), { p: [bx + 0.05, 3.0, bz], cast: true }));   // 钻夹头
  g.add(mesh(cyl(0.035, 0.035, 0.3, 10), CM.carbide(), { p: [bx + 0.05, 2.72, bz], cast: true })); // 钻头
  g.add(bakedMesh([ // 三辐进给手柄
    [box(0.5, 0.05, 0.05), bx + 0.45, 3.62, bz - 0.3, 0.5, 0, 0.4],
    [box(0.5, 0.05, 0.05), bx + 0.45, 3.62, bz + 0.3, -0.5, 0, -0.4],
    [box(0.5, 0.05, 0.05), bx + 0.45, 3.92, bz, 0, 0, 1.2],
  ], CM.handle()));
  g.add(mesh(box(1.6, 0.16, 1.3), CM.iron(), { p: [bx + 0.4, 2.35, bz], cast: true }));          // 工作台
  g.add(mesh(cyl(0.14, 0.14, 0.5, 14), CM.steel(), { p: [bx + 0.4, 2.0, bz], cast: true }));     // 工作台支承
}

/* 摇臂钻床（认知对比，右后） */
function radialDrillBuild() {
  const g = partGroup(machine, 'radialdrill');
  const rx = 12.6, rz = -3.2;
  g.add(mesh(cyl(1.15, 1.3, 0.4, 32), CM.base(), { p: [rx, 0.2, rz], cast: true, recv: true }));
  g.add(mesh(cyl(0.38, 0.44, 4.6, 26), CM.shellDark(), { p: [rx, 2.6, rz], cast: true }));       // 立柱
  g.add(mesh(box(3.6, 0.55, 0.75), CM.shell(), { p: [rx + 1.9, 4.5, rz], cast: true }));         // 摇臂（横伸 +x）
  g.add(mesh(box(0.95, 1.05, 0.85), CM.shellDark(), { p: [rx + 3.0, 4.1, rz], cast: true }));    // 主轴箱
  g.add(mesh(cyl(0.1, 0.1, 0.9, 14), CM.spindle(), { p: [rx + 3.0, 3.25, rz], cast: true }));    // 主轴
  g.add(mesh(cyl(0.15, 0.15, 0.26, 16), CM.holder(), { p: [rx + 3.0, 2.75, rz], cast: true }));  // 钻夹头
  g.add(bakedMesh([
    [box(0.3, 0.32, 0.3), rx + 1.0, 4.5, rz],
  ], CM.dial())); // 摇臂升降丝座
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
    // 切除区域在贴图上画「新鲜切削面」亮色，孔底再压深一档色阶，轮廓槽清晰可辨
    if (hasTex && cut < 0) {
      ud.ctx.fillStyle = cut <= -15 ? '#c3ccd6' : '#dfe6ec';
      ud.ctx.fillRect(gx * cw - cw * 0.5, gz * ch - ch * 0.5, cw, ch);
      ud.ctx.strokeStyle = 'rgba(56,68,82,0.95)';
      ud.ctx.lineWidth = 1.8;
      ud.ctx.strokeRect(gx * cw - cw * 0.5, gz * ch - ch * 0.5, cw, ch);
    }
  }
  pos.needsUpdate = true;
  if (hasTex) ud.tex.needsUpdate = true;
  surfGeo.computeVertexNormals();
}
/* 在工件坐标 (mmX, mmY) 处按半径 stamp 切除（深度 depth mm；rad 可选，喇叭口外扩用） */
function stampCut(mmX, mmY, depth, rad) {
  const r = rad != null ? rad : SPEC.toolDia / 2; // mm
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
  fromX: -40, fromY: 0, fromZ: 5,   // 工件坐标（mm）
  curX: -40, curY: 0, curZ: 5,
  toolX: -40, toolY: 0, toolZ: 5,
  doneLen: 0, holesDone: 0, curTool: 1,
  alarm: null, bellWarned: false, lastHole: null,
  timeMin: 0, feedHold: false,
};

// 镗孔总时间（min）：Σ(|孔深|+R)/F + 定位折算（进退各一次）
function calcTime() {
  let t = 0;
  for (const h of HOLES) {
    const zD = Math.min(P.depth, SPEC.boreDepth);
    t += ((Math.abs(zD) + 3) / Math.max(P.F, 1)) * 2 + 0.12; // 镗入 + 退回折算
  }
  return t / 60;
}
// 镗削无啄钻概念（深孔排屑由镗杆内冷解决）；保留判定供告警兼容
function chipRatio() { return P.depth / SPEC.toolDia; }
function needPeel() { return false; }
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

/* 排屑告警（深孔连续钻触发一次） */
function warnChip() { /* 镗削无啄钻概念：保留占位（恒不触发） */ }

function startProgram() {
  if (sim.running) return;
  checkLimits();
  resetCutField();
  sim.running = true;
  sim.feedHold = false;
  sim.doneLen = 0;
  sim.holesDone = 0;
  sim.timeMin = 0;
  sim.bellWarned = false;
  sim.lastHole = null;
  // 建孔循环队列：G85 精镗循环，逐孔 快进→R 平面→镗入→进给退回
  const q = [];
  q.push({ kind: 'rapid', x: HOLES[0].x, y: HOLES[0].y, z: 5 });
  for (const L of PROGRAM) {
    if (L.tool != null) { q.push({ kind: 'tool', t: L.tool }); continue; }
    if (L.spin != null) { q.push({ kind: 'spin', s: L.spin }); continue; }
    if (L.hole != null) {
      const h = HOLES[L.hole];
      const isTap = false; // 本变体无攻丝
      const zDepth = -Math.min(P.depth, SPEC.boreDepth);
      sim.lastHole = h;
      q.push({ kind: 'rapid', x: h.x, y: h.y, z: 5 });
      q.push({ kind: 'rapid', x: h.x, y: h.y, z: 2 });
      { // G85 精镗：镗入 + 进给退出（不划伤已加工面）
        q.push({ kind: 'drill', x: h.x, y: h.y, z: zDepth });
        q.push({ kind: 'retract', x: h.x, y: h.y, z: 5, feedback: true });
      }
      q.push({ kind: 'holedone' });
    }
    if (L.end) q.push({ kind: 'end' });
  }
  sim.queue = q;
  sim.qi = 0;
  advanceSeg();
}
function stopProgram(silent) {
  if (!sim.running) return;
  sim.running = false;
  sim.spinning = false;
  if (!silent) toast('程序停止', 'warn');
}
function applyTool(t) {
  sim.curTool = t;
  if (toolDrill) toolDrill.visible = t === 1;
  if (toolTap) toolTap.visible = t === 2;
}
const DEMO_TIME_SCALE = 60; // 演示时间压缩（读数仍按实际 F 换算）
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
    sim.segDur = Math.max(0.15, len / 800);
  } else if (q.kind === 'drill') {
    toZ = q.z;
    len = Math.abs(toZ - sim.fromZ);
    sim.segDur = Math.max(0.22, (len / Math.max(P.F, 1)) * 60 / DEMO_TIME_SCALE);
  } else if (q.kind === 'retract') {
    toZ = q.z;
    len = Math.abs(toZ - sim.fromZ);
    sim.segDur = Math.max(0.15, len / (q.feedback ? 400 : 700)); // 进给退出较慢（G85 特征）
  } else {
    len = 0; sim.segDur = 0.12;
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
  if (q.kind === 'drill') {
    const depth = q.z * k;
    if (stampCut(q.x, q.y, depth)) sim._cutDirty = true;
    sim.timeMin += (Math.abs(q.z - sim.fromZ) / Math.max(P.F, 1)) * (dt / 60);
    if (overL() && k > 0.4 && !sim.bellWarned) {
      sim.bellWarned = true;
      setAlarm(`镗杆悬伸 ${P.L}mm 超 ${SPEC.overhangMax}mm：挠度 ${deflection().toFixed(3)}mm 让刀，孔径将超差出喇叭口`);
    }
  } else if (q.kind === 'retract') {
    // G85 进给退出（光孔表面不划伤）
  } else if (q.kind === 'tool') {
    applyTool(q.t);
  } else if (q.kind === 'spin') {
    P.S = q.s; sim.spinning = true;
  }
  rebuildThrottled();
  if (k >= 1) {
    if (q.kind === 'holedone') {
      sim.holesDone += 1; sim.doneLen += 1; // 收口时一次性计数（防每帧重复）
      if (overL() && sim.lastHole) {
        // 喇叭口：孔口外扩一圈浅切凹环（挠度随切入深度变化，孔口让刀最多）
        stampCut(sim.lastHole.x, sim.lastHole.y, -6, SPEC.toolDia / 2 + 1.6);
        sim._cutDirty = true;
      }
    }
    advanceSeg();
  }
}
let rebuildAcc = 0;
function rebuildThrottled() {
  if (!sim._cutDirty) return;
  rebuildAcc += 1;
  if (rebuildAcc % 5 === 1) {
    rebuildSurf();
    sim._cutDirty = false;
  }
}
function finishProgram() {
  sim.running = false;
  sim.spinning = false;
  rebuildSurf();
  const dia = holeDia().toFixed(3);
  const ok = holeDia() <= SPEC.boreDia + 0.025;
  toast(`箱体轴承孔系镗削完成：φ32H7×3 实测 ${dia} mm（${ok ? '合格' : '超差'}），总时间 ${calcTime().toFixed(2)} min`, ok ? 'ok' : 'warn', 5200);
  showEval();
}
function showEval() {
  const bx = $('gjEval');
  const lc = els.lcData;
  if (!bx) { const b = document.createElement('div'); b.className = 'gj-eval'; b.id = 'gjEval'; lc.prepend(b); }
  const b2 = $('gjEval');
  const dia = holeDia();
  const ok = dia <= SPEC.boreDia + 0.025;
  b2.innerHTML = `<div class="ev-title">箱体孔系镗削评价 · φ32H7×3</div>
    <div class="ev-row"><span>实测孔径</span><b>${dia.toFixed(3)} mm（${ok ? 'H7 合格' : '<span class="ev-bad">超差</span>'}）</b></div>
    <div class="ev-row"><span>镗杆悬伸</span><b>${P.L} mm（挠度 ${deflection().toFixed(3)} mm）</b></div>
    <div class="ev-row"><span>加工时间</span><b>${calcTime().toFixed(2)} min</b></div>
    <div class="ev-row"><span>孔距保证</span><b>一次装夹·机床定位 ±0.02</b></div>
    <div class="ev-note">镗杆悬伸过长挠度让刀 → 孔径偏大孔口喇叭；H7 合格带 φ32.000~32.025。</div>`;
}
function checkLimits() {
  if (overS()) setAlarm(`主轴转速 ${P.S} r/min 超机床上限 ${SPEC.sMax}，禁止启动`);
  else if (overF()) setAlarm(`进给 ${P.F} mm/min 超上限 ${SPEC.fMax}，断刀风险`);
  else clearAlarm();
}
/* 镗杆悬伸检查：超 150mm 挠度让刀 → 孔径超差（本变体核心分支） */
function checkOverhang() {
  if (overL()) {
    setAlarm(`镗杆悬伸 ${P.L}mm 超上限 ${SPEC.overhangMax}mm：挠度 ${deflection().toFixed(3)}mm 让刀，孔径将镗到 ${holeDia().toFixed(3)}mm 超差`);
    return false;
  }
  return true;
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
  front: { pos: [13, 11, 27], tgt: [3.5, 5.8, 0] },
  side: { pos: [20, 9.5, 17], tgt: [3, 6.0, 0] },
  left: { pos: [-20, 9, 8], tgt: [-3, 6.2, 0] },
  right: { pos: [20, 10, 8], tgt: [4, 6.5, 0] },
  top: { pos: [0, 30, 0.02], tgt: [0, 5, 0] },
  near: { pos: [2.4, 8.4, 6.2], tgt: [0, 7.0, 0] },
  far: { pos: [4, 17, 42], tgt: [1, 6, 0] },
  'tool-near': { pos: [1.4, 9.9, 2.9], tgt: [0, 7.65, 0] },
  'holes-near': { pos: [0.6, 18.5, 6.0], tgt: [0, 7.0, 0] },
  'vise-near': { pos: [-3.6, 6.8, 5.4], tgt: [0, 4.8, -3.4] },
  'panel-near': { pos: [5.6, 9.4, 5.4], tgt: [7.6, 9.4, 1.6] },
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
  { q: '镗削与钻孔最大的区别是？', opts: ['镗削不用切削液', '孔径由刀尖位置决定，可以修正扩大已有孔', '镗削转速必须最高', '钻孔精度更高'], correct: 1, why: '钻孔孔径=钻头直径（一次成形）；镗削用单刃刀修扩孔，孔径由刀尖伸出量（微调镗头）控制——所以镗削能修正孔位偏差、达到 H7 精度。' },
  { q: '镗杆悬伸过长（超过 150mm）继续精镗，最直接的后果是？', opts: ['转速自动升高', '刚性下降挠度让刀，孔径超差、孔口呈喇叭形', '孔径变小', '表面更光'], correct: 1, why: '悬伸越长镗杆刚性越差（挠度按悬伸量三次方增长），切削力把刀推离孔壁——孔径镗大、入口让刀最多呈喇叭口（本页第 3 章滑块联动可见）。' },
  { q: '箱体轴承孔系（3×φ32H7）为什么要一次装夹镗出？', opts: ['省电力', '孔距与平行度由机床一次定位保证，重复装夹误差会叠加', '镗刀不能换', '工件太小'], correct: 1, why: '一次装夹后孔距精度=机床定位精度（±0.02）；二次装夹的重复定位误差会叠加进孔距——精密孔系必须同装夹完成（本页程序 3 孔连续镗出）。' },
  { q: 'φ32H7 中「H7」表示什么？', opts: ['第 7 次修订', '孔的公差带代号：基本偏差 H、公差等级 7 级（+0.030/0）', '孔深 7mm', '表面粗糙度 7 级'], correct: 1, why: 'H7 是孔的常用配合公差带：下偏差 0、上偏差 +0.030（φ32H7=φ32.000~32.025）——本页孔径实测读数以此为合格带。' },
  { q: '精镗时为什么选较低转速（800 r/min）较小进给（F60）？', opts: ['省刀具', '减小切削力与让刀，保证刀尖修光质量与孔径稳定', '镗杆承受不了高转速', '机床功率小'], correct: 1, why: '精镗追求尺寸稳定与表面质量：小进给让刀小、切削热少，孔径不易漂移；转速过高还会让镗杆挠度振动加大。' },
  { q: '镗出的孔「孔口大、孔底小」呈喇叭形，最可能的原因是？', opts: ['工件太硬', '镗杆悬伸过长，切入后挠度让刀随孔深变化', '进给太快', '切削液太多'], correct: 1, why: '镗杆悬伸长→挠度大→刀尖被推离孔壁：孔口处镗杆自由段最长让刀最多，孔径偏大；深入后支承变好孔径恢复——形成喇叭口（本页第 5 章超限运行可复现）。' },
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
  Object.assign(P, { S: 800, F: 60, L: 120, depth: 20 });
  sim.doneLen = 0;
  sim.holesDone = 0;
  sim.timeMin = 0;
  sim.bellWarned = false;
  sim.lastHole = null;
  resetCutField();
  sim.curX = -40; sim.curY = 0; sim.curZ = 5;
  sim.toolX = -40; sim.toolY = 0; sim.toolZ = 5;
  applyTool(1);
  resetCutField();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：箱体/程序/参数/状态复位', 'ok');
}

/* ============================== 章节（7 章·箱体轴承孔系镗削情境） ============================== */

CHAPTERS.push({
  title: '箱体镗削与机床安全',
  cam: { pos: [13, 11, 27], tgt: [3.5, 5.8, 0] },
  lesson: `<p>减速器箱体的<b>轴承孔系</b>是整机装配的基准：3 个 φ32H7 孔要装轴承，孔径差一点、孔距偏一点，轴就装不进去。本页用<b>坐标镗削</b>（主轴带动镗杆回转+工作台联动进给）一次装夹镗出三孔——孔距精度由机床定位直接保证。</p>
<p>镗削与钻孔的本质区别：<span class="hl">钻孔孔径=钻头直径一次成形；镗削用单刃刀修扩已有孔，孔径由刀尖伸出量（微调镗头）控制，能修正孔位偏差、稳定达到 H7。</span></p>
<p class="hl">安全底线：程序启动前关好防护门；戴护目镜防切屑飞溅；测量必须停主轴。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察整机与箱体工件，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['加工内容', 'wp', 'φ32H7 轴承孔×3'],
      ['图纸孔径', 'bd', 'φ32 (+0.025/0)'],
      ['孔距保证', 'dg', '一次装夹 ±0.02'],
      ['镗刀', 'tl', 'φ58 杆+微调镗头'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '操作面板与箱体装夹',
  cam: { pos: [7.2, 8.6, 9.2], tgt: [3.2, 6.4, -1.2] },
  lesson: `<p>操作流程：<b>电源 → 回参考点 → 方式:自动 → 装夹找正 → 关防护门 → 循环启动</b>。<span class="hl">未回参考点坐标系未建立，循环启动会被拒绝；防护门没关也会拒启。</span></p>
<p>箱体装夹：压板压紧顶面螺栓孔位（本页示意平口钳托底），找正要点：<b>百分表拉直基准面→打表对原点孔位→夹紧复检</b>。</p>
<p class="hl">分支练习：故意「跳过回零直接对刀」→ 坐标错位告警；回参考点恢复正常。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', 'SYSTEM READY\\n方式:编辑  门:关');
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
    row3.append(mkP('循环启动', 'cycle-start', 'grn'), mkP('进给保持', 'feed-hold'), mkP('急停', 'estop', 'red'));
    const row4 = el('div', 'pn-row');
    row4.append(mkP('防护门 开/关', 'door'), mkP('复位告警', 'reset'));
    wrap.append(lcd, row1, row2, row3, row4);
    c.appendChild(wrap);
    c.appendChild(mkHint('先按面板走一遍「上电→回零→自动→循环启动」的联锁流程，再观察装夹'));
  },
  hud(box) {
    const c = hudCard([
      ['系统状态', 'pw', '断电'],
      ['方式', 'md', '编辑'],
      ['防护门', 'dr', '已关'],
      ['参考点', 'hm', '未回'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pw.innerHTML = sim.powered ? '<span class="ev-good">通电</span>' : '断电';
    c.md.textContent = sim.mode;
    c.dr.innerHTML = sim.doorClosed ? '已关' : '<span class="ev-bad">开着</span>';
    c.hm.innerHTML = sim.homed ? '<span class="ev-good">已回</span>' : '未回';
  },
});

CHAPTERS.push({
  title: '镗杆悬伸与挠度（本页核心）',
  cam: { pos: [1.4, 9.9, 2.9], tgt: [0, 7.65, 0] },
  lesson: `<p>镗杆从主轴端伸出到刀尖的距离就是<b>悬伸量 L</b>。镗杆是悬臂梁：<b>挠度 δ 按 L 的三次方增长</b>——150mm 时 δ≈0.02mm 还能接受，240mm 时 δ≈0.08mm，切削力把刀尖推离孔壁，孔径镗大、孔口让刀最多呈<b>喇叭口</b>。</p>
<p>对策：<b>①悬伸尽量短（够到孔底即可）②小进给减小切削力③精密孔用镗床支承套加强刚性</b>。</p>
<p class="hl">右侧拖动悬伸量滑块：看镗杆倾斜、挠度读数与孔径实测联动——超过 150mm 触发喇叭口告警。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '当前：悬伸 120mm（挠度 0.014mm）。拖动滑块看镗杆倾斜与孔径读数。');
    cap.id = 'gjDialCap';
    const sL = mkSlider({ label: '镗杆悬伸量 L', min: 80, max: 240, step: 10, value: P.L, unit: ' mm', onInput: (v) => {
      P.L = v;
      const d = deflection();
      if (overL()) {
        setAlarm(`悬伸 ${P.L}mm 超上限 ${SPEC.overhangMax}mm：挠度 ${d.toFixed(3)}mm，孔径将镗到 ${holeDia().toFixed(3)}mm 超差出喇叭口`);
        cap.innerHTML = `<b style="color:#c96b62">告警：悬伸超限。</b>镗杆倾斜示意可见，孔径实测 ${holeDia().toFixed(3)}mm 超出 H7 合格带。`;
      } else {
        clearAlarm();
        cap.innerHTML = `<b style="color:#3fa96f">悬伸 ${P.L}mm：挠度 ${d.toFixed(3)}mm。</b>孔径实测 ${holeDia().toFixed(3)}mm，${holeDia() <= SPEC.boreDia + 0.025 ? 'H7 合格' : '临界'}。`;
      }
    } });
    c.append(cap, sL);
    c.appendChild(mkHint('挠度按悬伸三次方增长：120→240mm 挠度放大 8 倍——这就是「镗杆能短则短」的原理'));
  },
  hud(box) {
    const c = hudCard([
      ['镗杆悬伸', 'ov', `${P.L} mm`],
      ['挠度 δ', 'df', `${deflection().toFixed(3)} mm`],
      ['孔径实测', 'hd', `${holeDia().toFixed(3)} mm`],
      ['H7 合格带', 'hz', 'φ32.000~32.025'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ov.innerHTML = overL() ? `<span class="ev-bad">${P.L} mm</span>` : `${P.L} mm`;
    c.df.innerHTML = overL() ? `<span class="ev-bad">${deflection().toFixed(3)} mm</span>` : `${deflection().toFixed(3)} mm`;
    c.hd.innerHTML = holeDia() <= SPEC.boreDia + 0.025 ? `${holeDia().toFixed(3)} mm` : `<span class="ev-bad">${holeDia().toFixed(3)} mm</span>`;
  },
});

CHAPTERS.push({
  title: '程序结构与 G85 镗孔循环',
  cam: { pos: [4.5, 9.5, 16], tgt: [0, 6, 0] },
  lesson: `<p>箱体孔系程序 <b>O0004 共 ${PROGRAM.length} 行</b>，一次装夹连续镗出三孔。常用指令：</p>
<ul>
<li><code>G54</code> 工件坐标系 · <code>G90</code> 绝对编程</li>
<li><code>G00</code> 快速定位（不切削） · <code>G85</code> <b>精镗循环</b>：快进→R 平面→镗削进给→进给退出（光孔表面不被划伤）</li>
<li><code>S800 M03</code> 精镗低速正转 · <code>T01 M06</code> 换镗刀</li>
</ul>
<p>三孔沿 X 排布（孔距 40mm），<span class="hl">同装夹连续镗出——孔距精度=机床定位精度 ±0.02mm；若两次装夹分别镗，重复定位误差会叠加进孔距</span>。</p>`,
  mount(c) {
    const prog = el('div', 'gj-prog');
    prog.id = 'gjProgList';
    PROGRAM.forEach((L, i) => {
      const row = el('div', 'pl', `<b>${L.n}</b>  ${L.code}${L.cm ? `<span class="cm">   （${L.cm}）</span>` : ''}`);
      row.dataset.i = i;
      row.addEventListener('click', () => {
        [...prog.children].forEach((x) => x.classList.remove('cur'));
        row.classList.add('cur');
        if (L.tool != null) { sim.toolX = -40; sim.toolY = 0; sim.toolZ = 40; applyTool(1); }
        else if (L.hole != null) { const h = HOLES[L.hole]; sim.toolX = h.x; sim.toolY = h.y; sim.toolZ = 2; }
        else if (L.z != null) { sim.toolZ = L.z; }
        if (L.spin) { P.S = L.spin; sim.spinning = true; }
      });
      prog.appendChild(row);
    });
    c.appendChild(prog);
    c.appendChild(mkHint('G85 与 G81 的区别：G85 退刀仍走进给速度——精镗表面不被划伤'));
  },
  hud(box) {
    const c = hudCard([
      ['程序名', 'pn', 'O0004'],
      ['程序段数', 'lc', `${PROGRAM.length} 行`],
      ['光标行', 'cur', '—'],
      ['孔径目标', 'tg', 'φ32H7'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cur.textContent = sim.segIdx >= 0 ? `段 ${sim.segIdx + 1}` : '—';
  },
});

CHAPTERS.push({
  title: '箱体孔系镗削仿真',
  cam: { pos: [1.2, 11.5, 7.5], tgt: [0.4, 7.0, 0] },
  lesson: `<p>把 O0004 跑起来：<b>定位孔1 → 镗入 20mm → 退回 → 定位孔2 → … → 三孔完成</b>，顶面高度场逐孔成形（新鲜切削面亮色）。</p>
<p>观察点：<span class="hl">镗杆倾斜（悬伸超限时）、孔口喇叭环（超限镗完可见）、孔径实测读数</span>。悬伸没超限的话三孔全部 H7 合格——正好体会第 3 章讲的风险。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', '自动方式 待机\\n门:关');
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
    c.appendChild(mkHint('准备没做完，「循环启动」会被一条条拒下——真实机床的联锁就是这么硬'));
  },
  hud(box) {
    const c = hudCard([
      ['程序段', 'cur', '—'],
      ['刀尖 X/Y/Z', 'tip', '—'],
      ['完成孔数', 'hd', '0 / 3'],
      ['孔径实测', 'dia', '—'],
      ['加工时间', 'tm', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cur.textContent = sim.running ? `段 ${sim.segIdx + 1}` : sim.segIdx >= 0 ? `段 ${sim.segIdx + 1}` : '—';
    c.tip.textContent = `${sim.toolX.toFixed(0)} / ${sim.toolY.toFixed(0)} / ${sim.toolZ.toFixed(1)}`;
    c.hd.textContent = `${sim.holesDone} / 3`;
    c.dia.textContent = `${holeDia().toFixed(3)} mm`;
    c.tm.textContent = `${calcTime().toFixed(2)} min`;
  },
});

CHAPTERS.push({
  title: '参数联动与孔径精度',
  cam: { pos: [1.4, 9.7, 3.2], tgt: [0, 7.4, 0] },
  lesson: `<p>精镗工艺三要素：<b>S 低速稳定、F 小进给、悬伸最短</b>。</p>
<ul><li><b>S800 M03</b>：精镗低速，防挠度振动；超 1200 r/min 触发上限告警</li>
<li><b>F60</b>：小进给让刀小、刀尖修光充分；超 120mm/min 断刀风险</li>
<li><b>悬伸 L≤150mm</b>：孔径实测 = φ32 + 0.01 + 挠度×40——L=120 → 32.014 合格，L=240 → 32.073 超差</li></ul>
<p>孔径实测读数即本页核心联动：<span class="hl">H7 合格带 φ32.000~32.025，悬伸超限立即超标并出现喇叭口告警</span>。</p>`,
  mount(c) {
    const sS = mkSlider({ label: '主轴转速 S', min: 400, max: 1200, step: 50, value: P.S, unit: ' r/min', onInput: (v) => { P.S = v; if (sim.spinning) checkLimits(); } });
    const sF = mkSlider({ label: '进给 F', min: 30, max: 120, step: 5, value: P.F, unit: ' mm/min', onInput: (v) => { P.F = v; } });
    const sL = mkSlider({ label: '镗杆悬伸 L', min: 80, max: 240, step: 10, value: P.L, unit: ' mm', onInput: (v) => {
      P.L = v;
      if (overL()) setAlarm(`悬伸 ${P.L}mm 超限：孔径将镗到 ${holeDia().toFixed(3)}mm 超差`);
      else clearAlarm();
    } });
    const sD = mkSlider({ label: '孔深', min: 10, max: 20, step: 2, value: P.depth, unit: ' mm', onInput: (v) => { P.depth = v; } });
    c.append(sS, sF, sL, sD);
    c.appendChild(mkHint('把 L 拉到 240 看孔径超标告警；拉回 120 恢复 H7 合格'));
  },
  hud(box) {
    const c = hudCard([
      ['孔径实测', 'dia', `${holeDia().toFixed(3)} mm`],
      ['加工时间', 'tt', `${calcTime().toFixed(2)} min`],
      ['孔距精度', 'pc', '±0.02（同装夹）'],
      ['悬伸/挠度', 'ov', `${P.L}mm / ${deflection().toFixed(3)}`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const ok = holeDia() <= SPEC.boreDia + 0.025;
    c.dia.innerHTML = ok ? `${holeDia().toFixed(3)} mm <span class="ev-good">H7</span>` : `<span class="ev-bad">${holeDia().toFixed(3)} mm 超差</span>`;
    c.ov.innerHTML = overL() ? `<span class="ev-bad">${P.L} / ${deflection().toFixed(3)}</span>` : `${P.L} / ${deflection().toFixed(3)}`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-4, 12, 26], tgt: [-1, 5.4, 0] },
  lesson: `<p>镗削安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>开工先<b>回参考点</b>，找正百分表复检夹紧</div>
<div>镗杆悬伸<b>能短则短</b>，超 150mm 禁止精镗</div>
<div>精密孔系<b>一次装夹镗出</b>，二次装夹误差叠加</div>
<div>程序启动前把<b>防护门关好</b>，门内有人严禁启动</div>
<div>主轴旋转时<b>禁止测量</b>孔径，停稳再测</div>
<div>切屑用钩刷清理，<b>禁止用手拨</b>长切屑</div>
<div>精镗前<b>试切复检孔径</b>，微调镗头少量快调</div>
<div>操作机床<b>禁止戴手套</b>，护目镜防飞屑</div>
<div>出现异响振动<b>立即退刀停机</b>检查镗杆</div>
<div>工作结束卸下工件、导轨涂油保养</div>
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
    const key = 'edulab-gjbo-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tool-near', 'holes-near', 'vise-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4 || i === 5) { // 仿真/参数章截图：预镗 3 孔成品
      for (const h of HOLES) stampCut(h.x, h.y, -SPEC.boreDepth);
      applyTool(1);
      rebuildSurf();
    }
    if (i === 2) { // 悬伸章：镗杆超限倾斜可视化
      P.L = 240;
    }
    if (i === 3) { // 程序章：复位悬伸
      P.L = 120;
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
    if (SHOT === 'holes-near') { // 孔系特写：预镗 3 孔
      for (const h of HOLES) stampCut(h.x, h.y, -SPEC.boreDepth);
      rebuildSurf();
    }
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
  // 镗杆挠度可视化：悬伸超限 → 镗刀组倾斜示意（角度按挠度比放大）
  if (toolDrill) {
    const tilt = Math.pow(Math.min(P.L, 260) / SPEC.overhangMax, 3) * 0.014;
    toolDrill.rotation.z = tilt;
  }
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

window.__gjBoring = {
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
  panelAction, checkOverhang,
  setParams(o) { Object.assign(P, o); checkLimits(); },
  applyTool,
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
      S: P.S, F: P.F, L: P.L, depth: P.depth,
      tool: sim.curTool,
      holeDia: +holeDia().toFixed(3),
      deflection: +deflection().toFixed(4),
      overL: overL(),
      timeMin: +calcTime().toFixed(2),
      toolX: +sim.toolX.toFixed(1), toolY: +sim.toolY.toFixed(1), toolZ: +sim.toolZ.toFixed(1),
      holesDone: sim.holesDone,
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
  onResize(); // 启动时按舞台真实尺寸对齐画幅与相机视锥
  floorBuild();
  bedBuild();
  tableBuild();
  viseBuild();
  columnBuild();
  benchDrillBuild();
  radialDrillBuild();
  guardBuild();
  panelBuild();
  bindParts(machine);
  scene.add(machine);
  resetCutField();
  buildAxes();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjBoring.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cnc-mill] boot failed:', err);
}
window.addEventListener('resize', onResize);
