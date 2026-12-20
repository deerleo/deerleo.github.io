/* EduLab · 工匠学院 lab-gj-gear-machining.js — 滚齿加工三维互动实训（数控铣工方向·直齿圆柱齿轮情境，GJ-34）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《数控铣工国家职业标准》，来源：人力资源社会保障部颁布。
     说明：库内为 2008 旧版 doc（旧版大典编码 6-04-03-01），2015 版大典归入「铣工 6-18-01-03」；
     为避免标错版本，页内依据栏只挂标准名与颁布机构，不带年份与职业编码（工单许可二选一）。
     知识点对应标准「加工准备（装夹与找正/对刀）/ 数控编程（直线·圆弧插补）/ 数控铣床操作
     （操作面板·回零）/ 零件加工（平面轮廓铣削）」层级，不编造条目号；术语（平口钳/找正/
     对刀/回零/直线插补/圆弧插补/平面轮廓铣削）与标准原文一致。
   教学核心：主轴旋转 + 工作台 X/Y 联动走刀 + 毛坯 2.5D 高度场逐层铣出（矩形+R20 圆角轮廓）+
     分度链跨齿分支（错位→齿距不均告警，双向复现）。
   尺寸依据：教学型立式滚齿工位公开样本口径（工作台 500×400 级、主轴锥孔 BT40），
    齿坯圆盘（m/z 参数化），滚刀分度逐槽展成切槽。Ra 为教学近似公式（轴向进给主导）。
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
  spindleBT: 'BT40',            // 滚刀主轴锥孔
  sMin: 200, sMax: 800,         // 滚刀转速范围（滚齿低速）
  fMax: 200,                    // 进给上限（超限告警）
  toolDia: 4,                   // 滚刀切槽有效宽度（≈0.5 齿距）
  modules: [2, 2.5, 3],         // 模数三档（mm）
  teeth: [24, 32, 40],          // 齿数三档
};

const P = { S: 400, F: 60, m: 2.5, z: 32 }; // 滚刀转速 / 进给 / 模数 / 齿数

/* 齿轮几何（教学式）：齿距 p=πm、全齿高 h=2.25m、齿顶圆 ra=m(z+2)/2、齿根圆 rf=m(z−2.5)/2 */
function gearGeo() {
  const m = P.m, z = P.z;
  return {
    p: Math.PI * m,
    h: 2.25 * m,
    slotW: 0.5 * Math.PI * m,
    ra: (m * z) / 2 + m,
    rf: (m * z) / 2 - 1.25 * m,
    step: (2 * Math.PI) / z,
  };
}
/* 齿槽径向段列表（工件局部坐标）：槽 i 沿角度 θi=2πi/z，从齿顶圆内侧到齿根圆外侧 */
function slotsFor() {
  const g = gearGeo(); const arr = [];
  for (let i = 0; i < P.z; i++) {
    const th = i * g.step, c = Math.cos(th), sn = Math.sin(th);
    arr.push({ a: { x: c * (g.ra - 0.6), y: sn * (g.ra - 0.6) },
               b: { x: c * (g.rf + 0.4), y: sn * (g.rf + 0.4) }, slot: i });
  }
  return arr;
}
/* 分度链：滚刀（单头）转 z 圈齿坯转 1 圈 → 分度比 i=1/z；齿坯转速=S/z */
function indexRatio() { return 1 / P.z; }
function blankRpm() { return P.S / P.z; }

// 演示程序：齿坯分度逐槽展成切出 z 个齿槽（每槽 分度→定位→切入→退回）
const PROGRAM = [
  { n: 'O0005', code: 'O0005（直齿圆柱齿轮 z 槽展成切槽）', m: 'title' },
  { n: 'N10', code: 'G54 G90 G17', cm: '工件坐标系·绝对编程' },
  { n: 'N20', code: 'T01 M06', cm: '选 1 号刀：齿轮滚刀（单头）', tool: 1 },
  { n: 'N30', code: 'S400 M03', cm: '滚刀正转 400 r/min', spin: 400 },
  { n: 'N40', code: 'G00 Z5.', cm: '快速抬刀到安全高度', z: 5, rapid: true },
  { n: 'N50', code: 'M98 分度循环 L{z}', cm: `分度切槽循环：z=${P.z} 槽，分度比 1/${P.z}`, ghost: true },
  { n: 'N60', code: 'G80', cm: '循环结束' },
  { n: 'N70', code: 'G00 Z50.', cm: '抬刀返回安全高度', z: 50, rapid: true },
  { n: 'N80', code: 'M05 M30', cm: '滚刀停·程序结束', end: true },
];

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
  { key: 'head', name: '主轴头（铣头）', anchor: [0, 13.8, -1.8], desc: '内装主轴组件与变频电机；滚刀下切由主轴头沿立柱导轨实现。' },
  { key: 'spindle', name: '主轴（BT40）', anchor: [0, 12.5, 0], desc: '带动刀具旋转的主运动（S 指令）；锥孔 BT40，拉钉拉紧刀柄。' },
  { key: 'holder', name: '刀柄（ER 弹簧夹头）', anchor: [0, 10.0, 0], desc: '连接主轴与刀具，装 φ10 立铣刀；装刀后须检查夹紧力矩与跳动。' },
  { key: 'tool', name: '齿轮滚刀', anchor: [0, 8.2, 0], desc: '单头齿轮滚刀（蜗杆状多刃）：旋转刃包络切出齿槽，与齿坯分度旋转联动——滚刀转 z 圈齿坯转 1 圈。' },
  { key: 'table', name: '工作台', anchor: [0, 3.3, 3.4], desc: 'T 形槽工作台，X/Y 向进给；工件经平口钳装夹其上。' },
  { key: 'vise', name: '分度夹具（心轴+卡盘）', anchor: [0, 5.6, -4.2], desc: '齿坯经心轴竖立装夹，分度机构带动齿坯旋转——分度比 1/z 由分度链挂轮（数控为电子齿轮）保证。' },
  { key: 'handwheel', name: '分度手轮', anchor: [4.6, 3.6, 2.8], desc: '手动分度用：每转一格齿坯过 1/(4z) 圈，对齿时用；自动循环中由电子齿轮驱动。' },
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
  // 齿轮滚刀（蜗杆状多刃，底端 = 切削刃 y=7.1）：杆身 + 8 条螺旋刃纹 + 端面中心孔
  const tool = partGroup(spindleGroup, 'tool');
  tool.add(mesh(cyl(0.42, 0.42, 0.5, 28), CM.carbideEdge(), { p: [0, 8.6, 0] }));
  tool.add(mesh(cyl(0.28, 0.28, 1.4, 24), CM.carbide(), { p: [0, 7.7, 0], cast: true }));
  const hobFlutes = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    hobFlutes.push([box(0.5, 0.09, 0.09), Math.cos(a) * 0.24, 7.7, Math.sin(a) * 0.24, a * 1.4, 0, 0]);
  }
  tool.add(bakedMesh(hobFlutes, CM.carbideEdge()));
  tool.add(mesh(cyl(0.06, 0.06, 0.06, 12), CM.holder(), { p: [0, 7.12, 0] })); // 端面中心孔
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
  // 齿坯圆盘：圆域毛坯灰 + 圆外台面深色 + 圆内径向浅线（心轴装夹痕迹）
  ctx.fillStyle = '#39434d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const cx = canvas.width / 2, cy = canvas.height / 2;
  const g = gearGeo();
  const rp = Math.min(1, (g.ra + 2) / 60); // 齿顶圆+2mm 域 → canvas 半径比例（工件坐标域 ±60mm）
  ctx.fillStyle = '#c9ced4';
  ctx.beginPath();
  ctx.arc(cx, cy, rp * (canvas.width / 2), 0, Math.PI * 2);
  ctx.fill();
  const rnd = mulberry(20261119);
  for (let i = 0; i < 120; i++) {
    const a = rnd() * Math.PI * 2, rr = rnd() * rp * (canvas.width / 2);
    ctx.strokeStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '90,98,106'},${0.05 + rnd() * 0.08})`;
    ctx.lineWidth = 1 + rnd() * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rr * 0.3, cy + Math.sin(a) * rr * 0.3);
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    ctx.stroke();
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
  fromX: 0, fromY: -40, fromZ: 5,   // 工件坐标（mm）：主轴固定在分度位（槽径向中点）
  curX: 0, curY: -40, curZ: 5,
  toolX: 0, toolY: -40, toolZ: 5,
  pathLen: 0, doneLen: 0, layer: 0, slotIdx: 0,
  alarm: null, misIndex: false, slotDone: 0,
  timeMin: 0,
};

// 轮廓层轨道：层数由 ap 决定（最终深度 4mm）
const DEMO_TIME_SCALE = 120; // 演示时间压缩（读数仍按实际 F 换算）
/* 全齿高切深：分 2 层（粗切+精切），每层 h/2 */
function layersFor() { return 2; }
function slotLenFor() {
  const g = gearGeo();
  return Math.hypot(g.ra - 0.6 - (g.rf + 0.4), 0) * P.z; // 全部槽径向长度和
}
function pathLenFor() {
  const g = gearGeo();
  const inFeed = (g.ra - 0.6) * P.z * 2; // 每槽径向进+出
  return (slotLenFor() + inFeed) * layersFor() * 0.5 + g.ra * P.z * 0.08; // 切槽+分度走位近似
}
function calcRa() {
  // 教学近似：滚齿展成面 Ra 由轴向进给量决定：Ra ≈ 8·(F/S)^0.6×修正
  const k = P.S > 600 ? 0.9 : P.S < 300 ? 1.2 : 1;
  return 8 * Math.pow(Math.max(P.F, 1) / Math.max(P.S, 1), 0.6) * k * 10;
}
function calcTime() {
  return pathLenFor() / Math.max(P.F, 1) + layersFor() * P.z * 0.04;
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
  sim.slotDone = 0;
  sim.misIndex = false;
  // 建段队列：每槽 分度旋转（index）→ 定位 → 分层切入切槽（cut 沿径向线 stamp）→ 退回
  const q = [];
  const slots = slotsFor();
  const g = gearGeo();
  const nL = layersFor();
  const mis = sim.misIndex; // 跨齿分度错误演示（ch6 分支）
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const th = i * g.step * (mis ? 2 : 1);
    q.push({ kind: 'index', rot: -th - Math.PI / 2 }); // 分度旋转：槽 i 转到主轴位（世界 -y）
    q.push({ kind: 'rapid', x: s.a.x, y: s.a.y, z: 5 });
    for (let L = 1; L <= nL; L++) {
      const z = -(g.h / nL) * L;
      q.push({ kind: 'plunge', x: s.a.x, y: s.a.y, z, feed: 60 });
      q.push({ kind: 'cut', a: s.a, b: s.b, feed: P.F, z });
      q.push({ kind: 'plunge', x: s.a.x, y: s.a.y, z: z + 0.8, feed: 120 }); // 微抬防擦伤
    }
    q.push({ kind: 'rapid', x: s.a.x, y: s.a.y, z: 5 });
    q.push({ kind: 'slotdone' });
  }
  q.push({ kind: 'index', rot: 0 });
  q.push({ kind: 'rapid', x: 0, y: -40, z: 50 });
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
function advanceSeg() {
  if (!sim.running) return;
  if (sim.qi >= sim.queue.length) { finishProgram(); return; }
  const q = sim.queue[sim.qi];
  sim.fromX = sim.curX; sim.fromY = sim.curY; sim.fromZ = sim.curZ;
  let toX = sim.curX, toY = sim.curY, toZ = sim.curZ;
  let len = 0;
  if (q.kind === 'index') {
    sim.fromRot = wpGroup.rotation.y;
    len = Math.abs((q.rot || 0) - sim.fromRot) * 40; // 角度折算长度（分度走位）
    sim.segDur = Math.max(0.3, len / 500);
  } else if (q.kind === 'rapid') {
    toX = q.x; toY = q.y; toZ = q.z;
    len = Math.hypot(toX - sim.fromX, toY - sim.fromY, (toZ - sim.fromZ) * 2);
    sim.segDur = Math.max(0.15, len / 900);
  } else if (q.kind === 'plunge') {
    toZ = q.z;
    len = Math.abs(toZ - sim.fromZ);
    sim.segDur = Math.max(0.2, (len / Math.max(q.feed, 1)) * 60 / DEMO_TIME_SCALE);
  } else if (q.kind === 'cut') {
    toX = q.b.x; toY = q.b.y; toZ = q.z;
    len = Math.hypot(toX - sim.fromX, toY - sim.fromY);
    sim.segDur = Math.max(0.15, (len / Math.max(q.feed || P.F, 1)) * 60 / DEMO_TIME_SCALE);
  } else {
    len = 0; sim.segDur = 0.15; // slotdone 等标记段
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
  if (q.kind === 'index') {
    // 分度旋转动画：齿坯把下一个槽送到主轴位（展成啮合的间歇旋转）
    wpGroup.rotation.y = sim.fromRot + ((q.rot || 0) - sim.fromRot) * k;
    sim.slotIdx = Math.floor(sim.doneLen / 1);
  } else if (q.kind === 'cut') {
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
  if (k >= 1) {
    if (q.kind === 'slotdone') sim.slotDone += 1;
    advanceSeg();
  }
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
  rebuildSurf();
  const g = gearGeo();
  const uniform = sim.slotDone >= P.z;
  toast(`齿轮切槽完成：m${P.m} × z${P.z}（齿距 ${g.p.toFixed(2)}mm 齿高 ${g.h.toFixed(2)}mm），${sim.slotDone}/${P.z} 槽${uniform ? '分度均匀' : '<span class="ev-bad">齿距不均</span>'}，估算 Ra≈${calcRa().toFixed(2)} μm`, uniform ? 'ok' : 'warn', 5200);
  showEval();
}
function showEval() {
  const bx = $('gjEval');
  const lc = els.lcData;
  if (!bx) { const b = document.createElement('div'); b.className = 'gj-eval'; b.id = 'gjEval'; lc.prepend(b); }
  const b2 = $('gjEval');
  const g = gearGeo();
  b2.innerHTML = `<div class="ev-title">滚齿切槽评价 · m${P.m} × z${P.z}</div>
    <div class="ev-row"><span>齿距 / 齿高</span><b>${g.p.toFixed(2)} / ${g.h.toFixed(2)} mm</b></div>
    <div class="ev-row"><span>齿顶 / 齿根圆</span><b>φ${(g.ra * 2).toFixed(1)} / φ${(g.rf * 2).toFixed(1)} mm</b></div>
    <div class="ev-row"><span>完成槽数</span><b>${sim.slotDone} / ${P.z}${sim.slotDone >= P.z ? '（分度均匀）' : ''}</b></div>
    <div class="ev-row"><span>加工时间</span><b>${calcTime().toFixed(2)} min</b></div>
    <div class="ev-row"><span>估算 Ra</span><b>${calcRa().toFixed(2)} μm</b></div>
    <div class="ev-note">分度比 1/${P.z}：滚刀（单头）转 ${P.z} 圈齿坯转 1 圈——分度链保证齿距均匀。</div>`;
}
function checkLimits() {
  if (overS()) setAlarm(`主轴转速 ${P.S} r/min 超机床上限 ${SPEC.sMax}，禁止启动`);
  else if (overF()) setAlarm(`进给 ${P.F} mm/min 超上限 ${SPEC.fMax}，断刀风险`);
  else clearAlarm();
}

/* 跨齿分度演示（本变体核心分支）：分度链挂轮错 1 齿 → 齿距不均+告警；恢复正确分度 → 清除 */
function pickIndex(kind) {
  if (kind === 'wrong') {
    sim.misIndex = true;
    setAlarm(`分度链跨齿：本应转 ${indexRatioText()} 圈切下一槽，错转 2 倍——切出的齿距不均，齿轮啮合异响报废`);
  } else {
    sim.misIndex = false;
    clearAlarm();
    toast(`✓ 分度比 ${indexRatioText()} 正确：每槽转角 2π/${P.z}，齿距均匀`, 'ok', 3600);
  }
  wpGroup.rotation.y = sim.misIndex ? -0.5 : 0; // 错位视觉：齿坯歪一个角度示意
}
function indexRatioText() { return `1/${P.z}`; }
function refreshArcVisual() { /* 占位（旧圆弧演示接口，ch4 重写后不再调用） */ }
let arcGhost = null;
let arcWrongLine = null;
function arcGhostBuild() { /* 占位（旧圆弧参考线已随槽位 stamp 取代） */ }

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
  { q: '滚齿加工齿形的原理是？', opts: ['仿形法：刀头磨成齿槽形状逐个刻出', '展成法：滚刀与齿坯按分度比啮合，包络出渐开线齿形', '电火花蚀除', '激光切割'], correct: 1, why: '滚齿属展成法：滚刀相当于蜗杆齿条，与齿坯按 i=1/z 啮合对滚，刀刃包络出渐开线齿面——齿形精度由机床分度链与滚刀精度保证（本页切槽动画即展成啮合示意）。' },
  { q: '模数 m 增大（齿数不变），齿轮会发生什么变化？', opts: ['齿距与齿高都增大，齿轮变大', '齿数变多', '齿变小', '没有变化'], correct: 0, why: '齿距 p=πm、全齿高 h=2.25m 都随模数增大——m 是齿轮尺寸的基本参数（本页 m chips 切换 2/2.5/3 看齿槽重排）。' },
  { q: '滚刀（单头）与齿坯的分度比是？', opts: ['滚刀转 z 圈齿坯转 1 圈（i=1/z）', '滚刀转 1 圈齿坯转 z 圈', '两者转速相同', '没有固定比例'], correct: 0, why: '单头滚刀相当于 1 齿的蜗杆：滚刀转 z 圈=齿坯转 1 圈（每圈分出一个槽）——分度链（挂轮/电子齿轮）必须严格保证 i=1/z（本页 HUD 可读）。' },
  { q: '分度链挂轮错位（跨齿）继续切槽，后果是？', opts: ['齿距不均，齿轮啮合异响甚至报废', '齿形更漂亮', '齿数自动补齐', '没有影响'], correct: 0, why: '分度比错了槽位角度就不均，切出的齿距忽大忽小——齿轮装上啮合时冲击异响，只能报废（本页第 6 章可双向复现分度跨齿）。' },
  { q: '标准直齿圆柱齿轮的全齿高 h 等于？', opts: ['m（一个模数）', '1.25m', '2.25m（齿顶 1m + 齿根 1.25m）', 'πm'], correct: 2, why: 'h = 齿顶高 ha=m + 齿根高 hf=1.25m = 2.25m；齿距 p=πm——这两个尺寸由模数直接算出（本页参数章读数联动）。' },
  { q: '滚齿与铣齿（盘铣刀单分度）相比，主要优势是？', opts: ['滚齿不需要机床', '滚齿连续展成，精度高效率高，同一滚刀可切同模数任意齿数', '滚齿只能加工直齿', '铣齿精度更高'], correct: 1, why: '盘铣刀仿形法一种齿数配一把刀、逐齿分度效率低；滚齿连续切削+展成齿形准——同一模数滚刀切任意齿数，是大批量齿轮的主流工艺。' },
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
  Object.assign(P, { S: 400, F: 60, m: 2.5, z: 32 });
  sim.doneLen = 0;
  sim.timeMin = 0;
  sim.slotDone = 0;
  resetCutField();
  sim.curX = 0; sim.curY = -40; sim.curZ = 5;
  sim.toolX = 0; sim.toolY = -40; sim.toolZ = 5;
  sim.timeMin = 0;
  sim.misIndex = false;
  if (wpGroup) wpGroup.rotation.y = 0;
  resetCutField();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：毛坯/程序/参数/状态复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '滚齿加工与机床安全',
  cam: { pos: [13, 11, 27], tgt: [3.5, 5.8, 0] },
  lesson: `<p>齿轮是机械传动的核心件。本页在数控滚齿工位上加工<b>直齿圆柱齿轮</b>：齿坯竖立装夹在分度夹具上，<b>齿轮滚刀</b>（蜗杆状多刃刀）旋转切削，分度链带动齿坯按 <b>i=1/z</b> 间歇旋转——滚刀与齿坯「啮合对滚」，逐槽切出全部齿槽，这就是<b>展成法</b>。</p>
<p>展成法的妙处：<span class="hl">同一模数的滚刀可以切任意齿数</span>——齿形由啮合包络自动生成，不靠刀头仿形。</p>
<p class="hl">安全底线：切槽循环前关好防护门；戴护目镜防切屑；测量必须停滚刀。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察整机与齿坯，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['加工内容', 'wp', `m${P.m} 直齿圆柱齿轮`],
      ['齿数', 'z', `${P.z}`],
      ['分度比', 'ir', `1/${P.z}`],
      ['展成法', 'gc', '滚刀×齿坯 啮合对滚'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '操作面板与齿坯装夹',
  cam: { pos: [7.2, 8.6, 9.2], tgt: [3.2, 6.4, -1.2] },
  lesson: `<p>操作流程：<b>电源 → 回参考点 → 方式:自动 → 关防护门 → 循环启动</b>。<span class="hl">未回参考点循环启动会被拒绝；防护门没关也会拒启。</span></p>
<p>齿坯装夹：<b>心轴穿齿坯内孔 → 分度卡盘夹紧 → 百分表找正外圆跳动 ≤0.02mm</b>——齿坯跳动直接变成齿距误差。</p>
<p class="hl">分支练习：故意「跳过回零直接对刀」→ 基准错位告警；回参考点恢复正常。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', 'SYSTEM READY\n方式:编辑  门:关');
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
    row2.append(mkP('滚刀正转', 'spindle'), mkP('滚刀停', 'spindle-stop'), mkP('方式:编辑', 'mode-edit'));
    const row3 = el('div', 'pn-row');
    row3.append(mkP('循环启动', 'cycle-start', 'grn'), mkP('进给保持', 'feed-hold'), mkP('急停', 'estop', 'red'));
    const row4 = el('div', 'pn-row');
    row4.append(mkP('防护门 开/关', 'door'), mkP('复位告警', 'reset'));
    wrap.append(lcd, row1, row2, row3, row4);
    c.appendChild(wrap);
    c.appendChild(mkHint('先按面板走一遍「上电→回零→自动→循环启动」的联锁流程，再观察分度夹具'));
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
  title: '齿轮参数与齿形几何',
  cam: { pos: [1.4, 9.9, 2.9], tgt: [0, 7.65, 0] },
  lesson: `<p>直齿圆柱齿轮的基本尺寸全由<b>模数 m</b> 与<b>齿数 z</b> 算出：</p>
<ul><li><b>齿距 p = πm</b>：相邻两齿同侧齿廓的距离</li>
<li><b>全齿高 h = 2.25m</b>（齿顶 1m + 齿根 1.25m）</li>
<li><b>齿顶圆 ra = m(z+2)/2</b>、齿根圆 rf = m(z−2.5)/2</li>
<li><b>分度比 i = 1/z</b>：滚刀（单头）转 z 圈齿坯转 1 圈</li></ul>
<p class="hl">右侧切 m 与 z 的档位：齿坯顶面齿槽阵列实时重排（槽数、槽宽、槽深全变）——这就是参数化齿轮。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', `当前：m${P.m} × z${P.z}（齿距 ${(Math.PI * P.m).toFixed(2)}mm / 齿高 ${(2.25 * P.m).toFixed(2)}mm）`);
    cap.id = 'gjDialCap';
    const mChips = mkChips(SPEC.modules.map((mm) => [String(mm), `m=${mm}`]), String(P.m), (k) => {
      P.m = parseFloat(k);
      resetCutField();
      rebuildSurf();
      cap.innerHTML = `<b style="color:#3fa96f">模数 m${P.m}：齿距 ${(Math.PI * P.m).toFixed(2)}mm / 齿高 ${(2.25 * P.m).toFixed(2)}mm / 齿顶圆 φ${(gearGeo().ra * 2).toFixed(1)}。</b>齿槽已重排。`;
    });
    const zChips = mkChips(SPEC.teeth.map((zz) => [String(zz), `z=${zz}`]), String(P.z), (k) => {
      P.z = parseInt(k, 10);
      resetCutField();
      rebuildSurf();
      cap.innerHTML = `<b style="color:#3fa96f">齿数 z${P.z}：分度比 1/${P.z}（滚刀转 ${P.z} 圈坯转 1 圈）。</b>齿槽已重排。`;
    });
    c.append(cap, mkHint('① 选模数', false), mChips, mkHint('② 选齿数', false), zChips);
    c.appendChild(mkHint('切档后齿坯顶面齿槽阵列实时重排——槽数=齿数、槽宽=0.5 齿距'));
  },
  hud(box) {
    const g = gearGeo();
    const c = hudCard([
      ['模数/齿数', 'mz', `m${P.m} / z${P.z}`],
      ['齿距 p', 'p', `${g.p.toFixed(2)} mm`],
      ['全齿高 h', 'h', `${g.h.toFixed(2)} mm`],
      ['分度比 i', 'ir', `1/${P.z}`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const g = gearGeo();
    c.mz.textContent = `m${P.m} / z${P.z}`;
    c.p.textContent = `${g.p.toFixed(2)} mm`;
    c.h.textContent = `${g.h.toFixed(2)} mm`;
    c.ir.textContent = `1/${P.z}`;
  },
});

CHAPTERS.push({
  title: '程序结构与分度切槽循环',
  cam: { pos: [4.5, 9.5, 16], tgt: [0, 6, 0] },
  lesson: `<p>滚齿程序 <b>O0005</b> 的核心是一个<b>分度切槽循环</b>，每槽四步：</p>
<ul>
<li><b>① 分度</b>：分度链把齿坯转过 2π/z——下一个槽位送到滚刀下方（分度比 1/z 由电子齿轮保证）</li>
<li><b>② 定位</b>：滚刀快速下到切槽起点（齿顶圆内侧）</li>
<li><b>③ 切槽</b>：分 2 层切入全齿高 h=2.25m，沿径向进给到齿根圆（切出槽底）</li>
<li><b>④ 微抬退回</b>：抬刀 0.8mm 防擦伤已加工面，快速退回</li>
</ul>
<p>z 个槽循环完毕，齿坯转回原位。<span class="hl">分度链挂轮（数控=电子齿轮比）错了就会跨齿——齿距不均报废</span>（第 6 章可双向复现）。</p>`,
  mount(c) {
    const prog = el('div', 'gj-prog');
    prog.id = 'gjProgList';
    PROGRAM.forEach((L, i) => {
      const row = el('div', 'pl', `<b>${L.n}</b>  ${L.code.replace('{z}', String(P.z))}${L.cm ? `<span class="cm">   （${L.cm}）</span>` : ''}`);
      row.dataset.i = i;
      row.addEventListener('click', () => {
        [...prog.children].forEach((x) => x.classList.remove('cur'));
        row.classList.add('cur');
        if (L.tool != null) { sim.toolX = 0; sim.toolY = -40; sim.toolZ = 40; }
        else if (L.z != null) { sim.toolZ = L.z; }
        if (L.spin) { P.S = L.spin; sim.spinning = true; }
      });
      prog.appendChild(row);
    });
    c.appendChild(prog);
    c.appendChild(mkHint('滚齿与铣齿的区别：铣齿靠成型刀头逐齿仿形，滚齿靠展成啮合连续包络——同一滚刀切任意齿数'));
  },
  hud(box) {
    const c = hudCard([
      ['程序名', 'pn', 'O0005'],
      ['程序段数', 'lc', `${PROGRAM.length} 行`],
      ['分度比', 'ir', `1/${P.z}`],
      ['循环槽数', 'sl', `${P.z}`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ir.textContent = `1/${P.z}`;
    c.sl.textContent = `${P.z}`;
  },
});

CHAPTERS.push({
  title: '分度切槽仿真（展成动画）',
  cam: { pos: [1.2, 11.5, 7.5], tgt: [0.4, 7.0, 0] },
  lesson: `<p>把 O0005 跑起来，看<b>展成啮合</b>怎么逐槽成形：<b>齿坯分度旋转 → 滚刀切入 → 径向进给到齿根 → 微抬 → 下一槽</b>……齿坯顶面齿槽逐个成形，z 槽切完齿坯恰好转过一整圈（分度比 1/z 的直观体现）。</p>
<p>观察点：<span class="hl">分度间歇旋转节奏、槽底深色阶、槽缘描边、切完 z 槽后顶面的完整齿槽阵列</span>。</p>`,
  mount(c) {
    const wrap = el('div', 'gj-panel');
    const lcd = el('div', 'pn-lcd', '自动方式 待机\n门:关');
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
      const rowEl = el('div', 'pl', `<b>${L.n}</b>  ${L.code.replace('{z}', String(P.z))}${L.cm ? `<span class="cm">   （${L.cm}）</span>` : ''}`);
      rowEl.dataset.i = i;
      prog.appendChild(rowEl);
    });
    c.appendChild(prog);
    c.appendChild(mkHint('准备没做完，「循环启动」会被一条条拒下——真实机床的联锁就是这么硬'));
  },
  hud(box) {
    const c = hudCard([
      ['程序段', 'cur', '—'],
      ['完成槽位', 'hd', `0 / ${P.z}`],
      ['分度角', 'ia', '—'],
      ['加工时间', 'tm', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cur.textContent = sim.running ? `段 ${sim.segIdx + 1}` : '—';
    c.hd.textContent = `${sim.slotDone} / ${P.z}`;
    c.ia.textContent = `${(Math.abs(wpGroup.rotation.y) * 180 / Math.PI).toFixed(0)}° / 360°`;
    c.tm.textContent = `${calcTime().toFixed(2)} min`;
  },
});

CHAPTERS.push({
  title: '参数联动与分度链分支',
  cam: { pos: [1.4, 9.7, 3.2], tgt: [0, 7.4, 0] },
  lesson: `<p>滚齿工艺三要素：<b>滚刀转速 S、轴向进给 F、分度比 1/z</b>。</p>
<ul><li><b>S400</b>：滚齿低速大扭矩；超 800 r/min 触发上限告警</li>
<li><b>F60</b>：轴向进给决定齿面 Ra；超 200mm/min 断刀风险</li>
<li><b>分度比 1/z</b>：分度链的灵魂——<span class="hl">跨齿错位 = 齿距不均报废</span></li></ul>
<p class="hl">双向分支：「跨齿分度」复现齿距不均告警；「恢复正确分度」告警清除齿距均匀。</p>`,
  mount(c) {
    const sS = mkSlider({ label: '滚刀转速 S', min: 200, max: 800, step: 50, value: P.S, unit: ' r/min', onInput: (v) => { P.S = v; if (sim.spinning) checkLimits(); } });
    const sF = mkSlider({ label: '进给 F', min: 40, max: 200, step: 10, value: P.F, unit: ' mm/min', onInput: (v) => { P.F = v; } });
    const mChips = mkChips(SPEC.modules.map((mm) => [String(mm), `m=${mm}`]), String(P.m), (k) => {
      P.m = parseFloat(k);
      resetCutField(); rebuildSurf();
    });
    const zChips = mkChips(SPEC.teeth.map((zz) => [String(zz), `z=${zz}`]), String(P.z), (k) => {
      P.z = parseInt(k, 10);
      resetCutField(); rebuildSurf();
    });
    c.append(sS, sF, mkHint('模数/齿数', false), mChips, zChips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('复现：跨齿分度（齿距不均）', () => pickIndex('wrong')),
      mkBtn('恢复：正确分度 1/z', () => pickIndex('ok'), true),
    );
    c.appendChild(row);
    c.appendChild(mkHint('跨齿后齿坯歪一个角度示意——切出的齿距忽大忽小，啮合异响报废'));
  },
  hud(box) {
    const c = hudCard([
      ['估算 Ra', 'ra', `${calcRa().toFixed(2)} μm`],
      ['加工时间', 'tt', `${calcTime().toFixed(2)} min`],
      ['分度比', 'ir', `1/${P.z}`],
      ['分度状态', 'mi', sim.misIndex ? '跨齿错位' : '正确'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mi.innerHTML = sim.misIndex ? '<span class="ev-bad">跨齿错位</span>' : '<span class="ev-good">正确 1/z</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-4, 12, 26], tgt: [-1, 5.4, 0] },
  lesson: `<p>滚齿安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>开工先<b>回参考点</b>，齿坯装夹找正复检跳动</div>
<div>分度链挂轮/电子齿轮比<b>双人复核</b>，跨齿即报废</div>
<div>切槽循环前把<b>防护门关好</b>，防切屑飞出</div>
<div>滚刀装夹后<b>空转检查跳动</b>，刃口崩缺即换</div>
<div>齿坯未夹紧<b>严禁启动</b>，旋转坯件飞出极危险</div>
<div>主轴旋转时<b>禁止测量齿距</b>，停稳再测</div>
<div>切屑用钩刷清理，<b>禁止用手拨</b></div>
<div>操作机床<b>禁止戴手套</b>，护目镜防飞屑</div>
<div>出现异响振动<b>立即退刀停机</b>检查刀齿</div>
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
    const key = 'edulab-gjgm-acc-' + acc.dataset.acc;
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
  const presetSlots = () => {
    const slots = slotsFor();
    const g = gearGeo();
    const steps = 26;
    for (const sl of slots) {
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        stampCut(sl.a.x + (sl.b.x - sl.a.x) * t, sl.a.y + (sl.b.y - sl.a.y) * t, -g.h);
      }
    }
    rebuildSurf();
  };
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { // 参数章截图：预切全齿槽展示齿形
      presetSlots();
    }
    if (i === 4) { // 仿真章截图：预切齿槽 + 分度到位
      presetSlots();
      wpGroup.rotation.y = -(2 * Math.PI / P.z) * 0.4;
    }
    if (i === 5) { // 参数联动章截图：预切齿槽
      presetSlots();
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

window.__gjGearMachining = {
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
  pickIndex,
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
      misIndex: sim.misIndex, slotDone: sim.slotDone,
      gearP: +(Math.PI * P.m).toFixed(2), gearH: +(2.25 * P.m).toFixed(2),
      raTop: +(gearGeo().ra * 2).toFixed(1), rfRoot: +(gearGeo().rf * 2).toFixed(1),
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize(); // 首帧按舞台真实尺寸对齐画幅与相机视锥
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
  window.__gjGearMachining.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-gear-machining] boot failed:', err);
}
window.addEventListener('resize', onResize);
