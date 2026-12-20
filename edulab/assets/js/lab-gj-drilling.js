/* EduLab · 工匠学院 lab-gj-drilling.js — 钻削加工三维互动实训（连接板多孔加工情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由数控铣床版复制改编（GJ-04 批）。
   培训依据：《数控铣工国家职业标准》，来源：人力资源社会保障部颁布。
     依据引用口径：只写标准名与颁布机构、不带年份与职业编码（库内为 2008 旧版 doc，避免标错版本）。
     知识点对应标准「孔加工（钻孔/攻丝）/ 刀具准备（刀具选择与装夹）/ 操作面板与回零 / 对刀与坐标系」
     层级，不编造条目号；术语（麻花钻/丝锥/钻孔循环/攻丝循环/啄钻/排屑/底孔）与通用教材一致。
   教学核心：孔加工固定循环 G81（钻孔）/ G84（攻丝）逐孔执行——快进→R 平面→钻孔→退刀；
     丝锥/麻花钻刀具库切换（几何不同）；钻孔深度联动排屑状态（深孔连续钻→排屑告警，啄钻 G83 演示）；
     场景附台式钻床 + 摇臂钻床对比认知区。
   尺寸依据：教学型立式数控钻铣床公开样本口径，连接板 120×80×12 铝板，
    φ10.2 麻花钻（M12 底孔）+ M12 丝锥（螺距 1.75），四角通孔 + 中央双螺纹孔。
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
  toolDia: 10.2,                // 麻花钻 φ10.2（M12 螺纹底孔）
  tapSpec: 'M12×1.75',          // 丝锥规格
  wpW: 120, wpD: 80, wpH: 12,   // 连接板（薄板）
  holeDepth: 12,                // 通孔深度（板厚全穿）
  tapDepth: 11,                 // 攻丝深度
  chipDeep: 30,                 // 深孔阈值（≥3×D 需啄钻排屑——本板 12mm 未达，教学演示用加深滑块体验）
};

const P = { S: 1200, F: 90, depth: 12, peel: false }; // 主轴转速 / 进给 / 孔深 / 啄钻开关

// 演示程序：连接板 6 孔（四角 φ10.2 通孔 G81 + 中央双 M12 螺纹孔 G84）
const PROGRAM = [
  { n: 'O0003', code: 'O0003（连接板 6 孔加工）', m: 'title' },
  { n: 'N10', code: 'G54 G90 G17', cm: '工件坐标系·绝对编程·XY 平面' },
  { n: 'N20', code: 'T01 M06', cm: '选 1 号刀：φ10.2 麻花钻', tool: 1 },
  { n: 'N30', code: 'S1200 M03', cm: '主轴正转 1200 r/min', spin: 1200 },
  { n: 'N40', code: 'G00 Z5.', cm: '快速抬刀到安全高度', z: 5, rapid: true },
  { n: 'N50', code: 'G81 X-30. Y-20. Z-12. R2. F90', cm: '孔1 钻孔循环：钻通', hole: 0 },
  { n: 'N60', code: 'X30. Y-20.', cm: '孔2 同参数点位', hole: 1 },
  { n: 'N70', code: 'X30. Y20.', cm: '孔3', hole: 2 },
  { n: 'N80', code: 'X-30. Y20.', cm: '孔4', hole: 3 },
  { n: 'N90', code: 'G80', cm: '取消固定循环' },
  { n: 'N100', code: 'T02 M06', cm: '换 2 号刀：M12×1.75 丝锥', tool: 2 },
  { n: 'N110', code: 'S160 M03', cm: '主轴正转 160 r/min（攻丝低速）', spin: 160 },
  { n: 'N120', code: 'G84 X0. Y-10. Z-11. R2. F280', cm: '孔5 攻丝循环：F=S×P=160×1.75', hole: 4 },
  { n: 'N130', code: 'X0. Y10.', cm: '孔6 同参数点位', hole: 5 },
  { n: 'N140', code: 'G80', cm: '取消固定循环' },
  { n: 'N150', code: 'G00 Z50.', cm: '抬刀返回安全高度', z: 50, rapid: true },
  { n: 'N160', code: 'M05 M30', cm: '主轴停·程序结束', end: true },
];

/* 孔位表（工件坐标 mm，原点=板顶面中心）：0~3 四角通孔 / 4~5 中央 M12 螺纹孔 */
const HOLES = [
  { x: -30, y: -20, kind: 'drill' },
  { x: 30, y: -20, kind: 'drill' },
  { x: 30, y: 20, kind: 'drill' },
  { x: -30, y: 20, kind: 'drill' },
  { x: 0, y: -10, kind: 'tap' },
  { x: 0, y: 10, kind: 'tap' },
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
  { key: 'head', name: '主轴头', anchor: [0, 13.8, -1.8], desc: '内装主轴组件与变频电机；Z 向钻孔进给由主轴头沿立柱导轨实现。' },
  { key: 'spindle', name: '主轴（BT40）', anchor: [0, 12.5, 0], desc: '带动刀具旋转的主运动（S 指令）；攻丝时主轴转速与进给必须严格同步（F=S×螺距）。' },
  { key: 'holder', name: '刀柄（弹簧夹头）', anchor: [0, 10.0, 0], desc: '连接主轴与刀具；丝锥装夹建议用攻丝夹头（过载打滑保护），麻花钻用钻夹头/弹簧夹头。' },
  { key: 'tool', name: '刀具库（钻头/丝锥）', anchor: [0, 8.2, 0], desc: 'φ10.2 麻花钻（顶角 118°，两螺旋槽排屑）与 M12×1.75 丝锥（螺纹牙+前端导锥），几何不同用途不同。' },
  { key: 'table', name: '工作台', anchor: [0, 3.3, 3.4], desc: 'T 形槽工作台，X/Y 向移动定位孔位；工件经平口钳装夹其上。' },
  { key: 'vise', name: '平口钳', anchor: [0, 5.6, -4.2], desc: '连接板装夹：钳口找正后夹持板边，垫铁托底，铜棒敲实再锁紧。' },
  { key: 'benchdrill', name: '台式钻床（认知对比）', anchor: [9.8, 3.8, 5.4], desc: '小型钻床：手摆工件钻孔，无数控定位。适合单件小孔，孔位精度靠划线打样冲眼。' },
  { key: 'radialdrill', name: '摇臂钻床（认知对比）', anchor: [12.6, 4.6, -3.2], desc: '摇臂绕立柱回转、主轴箱沿摇臂移动，适合大件多孔群钻；与数控钻铣床对比体会定位方式差异。' },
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
const WP_TOP_U = 7.0;     // 连接板顶面场景高度（wpGroup.position.y）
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
  // 连接板侧壁 + 底（薄板 12mm）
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
  // 刀具库（变体改编）：φ10.2 麻花钻 / M12 丝锥，按 T 指令切换 visible；刀尖均对 y=7.1
  toolDrill = new THREE.Group(); // T01 麻花钻
  toolDrill.name = 'part-tool';
  toolDrill.add(mesh(cyl(0.2, 0.2, 0.9, 22), CM.steel(), { p: [0, 7.55, 0], cast: true }));      // 钻柄
  toolDrill.add(mesh(cyl(0.105, 0.105, 0.75, 20), CM.carbide(), { p: [0, 7.47, 0], cast: true })); // 刃体
  const tipC = mesh(new THREE.ConeGeometry(0.105, 0.26, 20), CM.carbide(), { p: [0, 7.2, 0] });
  tipC.rotation.z = Math.PI; // 尖朝下（118° 顶角示意）
  toolDrill.add(tipC);
  toolDrill.add(bakedMesh([ // 两条螺旋槽（金色斜贴刃体）
    [box(0.035, 0.66, 0.045), 0.075, 7.44, 0.02, 0.16, 0, 0],
    [box(0.035, 0.66, 0.045), -0.075, 7.44, -0.02, 0.16, 0, 0],
  ], CM.carbideEdge()));
  spindleGroup.add(toolDrill);
  toolTap = new THREE.Group(); // T02 丝锥
  toolTap.name = 'part-tool';
  toolTap.add(mesh(box(0.28, 0.34, 0.28), CM.steel(), { p: [0, 8.06, 0], cast: true }));         // 方榫柄
  toolTap.add(mesh(cyl(0.13, 0.13, 0.62, 22), CM.steel(), { p: [0, 7.62, 0], cast: true }));     // 柄部
  toolTap.add(mesh(cyl(0.115, 0.115, 0.5, 22), CM.carbide(), { p: [0, 7.16, 0], cast: true }));  // 螺纹段
  const tapTeeth = [];
  for (let i = 0; i < 5; i++) tapTeeth.push([new THREE.TorusGeometry(0.122, 0.011, 8, 26), 0, 7.38 - i * 0.105, 0, Math.PI / 2, 0, 0]);
  toolTap.add(bakedMesh(tapTeeth, CM.carbideEdge()));                                            // 螺纹牙环
  const tapCone = mesh(new THREE.ConeGeometry(0.115, 0.2, 20), CM.carbide(), { p: [0, 6.88, 0] });
  tapCone.rotation.z = Math.PI;
  toolTap.add(tapCone);                                                                          // 前端导锥（尖 6.78→攻丝下探）
  spindleGroup.add(toolTap);
  toolTap.visible = false;
  headGroup.add(spindleGroup);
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
  fromX: -30, fromY: -20, fromZ: 5,   // 工件坐标（mm）
  curX: -30, curY: -20, curZ: 5,
  toolX: -30, toolY: -20, toolZ: 5,
  doneLen: 0, holesDone: 0, curTool: 1,
  alarm: null, chipWarned: false,
  timeMin: 0, feedHold: false,
};

// 孔加工总时间（min）：钻孔 Σ(|z|-R)/F + 攻丝 Σ(深度/(S×螺距)) + 定位折算
function calcTime() {
  let t = 0;
  for (const h of HOLES) {
    if (h.kind === 'tap') {
      const zD = Math.min(SPEC.tapDepth, P.depth);
      t += zD / Math.max(P.S * 1.75, 1) + zD / Math.max(P.S * 1.75, 1); // 进+反转退
    } else {
      const zD = Math.min(P.depth, 12);
      t += (Math.abs(zD) + 3) / Math.max(P.F, 1) + 0.12; // 钻入 + R 平面快降折算
    }
  }
  return t / 60;
}
// 排屑倍数：孔深 ÷ 钻头直径（≥3 倍为深孔，需啄钻 G83）
function chipRatio() { return P.depth / SPEC.toolDia; }
function needPeel() { return chipRatio() >= 3; }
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
function warnChip() {
  if (sim.chipWarned) return;
  sim.chipWarned = true;
  setAlarm(`排屑不良：孔深 ${P.depth}mm 已超钻头直径 3 倍，连续钻切屑堵刃易断——改用 G83 啄钻分段排屑`);
}

function startProgram() {
  if (sim.running) return;
  checkLimits();
  resetCutField();
  sim.running = true;
  sim.feedHold = false;
  sim.doneLen = 0;
  sim.holesDone = 0;
  sim.timeMin = 0;
  sim.chipWarned = false;
  // 建孔循环队列：G81 钻孔 / G84 攻丝，逐孔 快进→R 平面→钻(攻)→退回
  const q = [];
  q.push({ kind: 'rapid', x: HOLES[0].x, y: HOLES[0].y, z: 5 });
  for (const L of PROGRAM) {
    if (L.tool != null) { q.push({ kind: 'tool', t: L.tool }); continue; }
    if (L.spin != null) { q.push({ kind: 'spin', s: L.spin }); continue; }
    if (L.hole != null) {
      const h = HOLES[L.hole];
      const isTap = h.kind === 'tap';
      const zDepth = isTap ? -Math.min(SPEC.tapDepth, P.depth) : -Math.min(P.depth, 14);
      q.push({ kind: 'rapid', x: h.x, y: h.y, z: 5 });
      q.push({ kind: 'rapid', x: h.x, y: h.y, z: 2 });
      if (isTap) {
        q.push({ kind: 'tap', x: h.x, y: h.y, z: zDepth });
        q.push({ kind: 'retract', x: h.x, y: h.y, z: 5, reverse: true }); // 主轴反转退出
      } else if (P.peel) {
        // G83 啄钻：每 3mm 退到 R 平面排屑
        let zc = 0;
        while (zc > zDepth) {
          const zNext = Math.max(zDepth, zc - 3);
          q.push({ kind: 'drill', x: h.x, y: h.y, z: zNext });
          if (zNext > zDepth) q.push({ kind: 'retract', x: h.x, y: h.y, z: 2, chip: true });
          zc = zNext;
        }
        q.push({ kind: 'retract', x: h.x, y: h.y, z: 5 });
      } else {
        if (needPeel()) warnChip();
        q.push({ kind: 'drill', x: h.x, y: h.y, z: zDepth });
        q.push({ kind: 'retract', x: h.x, y: h.y, z: 5 });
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
  } else if (q.kind === 'drill' || q.kind === 'tap') {
    toZ = q.z;
    len = Math.abs(toZ - sim.fromZ);
    const feed = q.kind === 'tap' ? Math.max(P.S * 1.75, 1) : Math.max(P.F, 1);
    sim.segDur = Math.max(0.22, (len / feed) * 60 / DEMO_TIME_SCALE);
  } else if (q.kind === 'retract') {
    toZ = q.z;
    len = Math.abs(toZ - sim.fromZ);
    sim.segDur = Math.max(0.15, len / (q.reverse ? 220 : 700)); // 反转退出慢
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
    if (needPeel() && !P.peel && depth < -8 && !sim.chipWarned) warnChip();
  } else if (q.kind === 'tap') {
    sim.timeMin += (Math.abs(q.z - sim.fromZ) / Math.max(P.S * 1.75, 1)) * (dt / 60);
    if (q.reverse) sim.spinning = false;
  } else if (q.kind === 'retract') {
    if (q.reverse && k > 0.15) sim.spinning = false; // 丝锥反转退出一半后停转示意
  } else if (q.kind === 'tool') {
    applyTool(q.t);
  } else if (q.kind === 'spin') {
    P.S = q.s; sim.spinning = true;
  }
  rebuildThrottled();
  if (k >= 1) {
    if (q.kind === 'holedone') { sim.holesDone += 1; sim.doneLen += 1; } // 收口时一次性计数（防每帧重复）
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
  toast(`连接板 6 孔加工完成：φ10.2 通孔×4 + M12 螺纹孔×2，总时间 ${calcTime().toFixed(2)} min`, 'ok', 4600);
  showEval();
}
function showEval() {
  const bx = $('gjEval');
  const lc = els.lcData;
  if (!bx) { const b = document.createElement('div'); b.className = 'gj-eval'; b.id = 'gjEval'; lc.prepend(b); }
  const b2 = $('gjEval');
  b2.innerHTML = `<div class="ev-title">连接板孔加工评价 · 6 孔</div>
    <div class="ev-row"><span>φ10.2 通孔</span><b>4 × 钻通（G81）</b></div>
    <div class="ev-row"><span>M12 螺纹孔</span><b>2 × 攻丝（G84，P=1.75）</b></div>
    <div class="ev-row"><span>加工时间</span><b>${calcTime().toFixed(2)} min</b></div>
    <div class="ev-row"><span>排屑状态</span><b>${needPeel() ? (P.peel ? '啄钻排屑 ✓' : '<span class="ev-bad">连续钻·堵屑风险</span>') : '正常'}</b></div>
    <div class="ev-note">攻丝进给 F=S×螺距（160×1.75=280mm/min），转速与进给必须同步。</div>`;
}
function checkLimits() {
  if (overS()) setAlarm(`主轴转速 ${P.S} r/min 超机床上限 ${SPEC.sMax}，禁止启动`);
  else if (overF()) setAlarm(`进给 ${P.F} mm/min 超上限 ${SPEC.fMax}，断刀风险`);
  else clearAlarm();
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
  { q: '标准麻花钻的顶角是多大？', opts: ['118°', '90°', '45°', '180°'], correct: 0, why: '麻花钻两主切削刃夹角（顶角）标准值 118°——钻尖几何决定定心与轴向力，刃磨后角度不对孔会钻偏变大（第 3 章可看钻尖几何）。' },
  { q: '攻 M12×1.75 螺纹前，底孔应钻多大？', opts: ['约 φ10.2，留出螺纹牙高', '正好 φ12.0', '越小越好 φ8', '任意尺寸'], correct: 0, why: '底孔直径 ≈ 公称直径−螺距（M12→约 10.2）：底孔太大螺纹浅强度不够，太小丝锥卡死折断——先钻底孔再攻丝是固定顺序。' },
  { q: '钻深孔（孔深超过钻头直径 3 倍）时，为防切屑堵刃应？', opts: ['改用 G83 啄钻分段排屑', '提高转速一钻到底', '加大进给冲过去', '不用管，钻头很结实'], correct: 0, why: '深孔排屑难，切屑堵住螺旋槽会挤断钻头——G83 啄钻每钻一小段就退回 R 平面排屑，本页第 5/6 章可双向演示。' },
  { q: 'G84 攻丝循环中，进给速度 F 与主轴转速 S 的关系是？', opts: ['F = S × 螺距，必须严格同步', 'F 越大越快越好', 'F 与 S 无关', 'S 越高螺纹越深'], correct: 0, why: '丝锥每转必须正好前进一个螺距（M12×1.75 → S160 时 F=280mm/min），失配会乱牙或折断丝锥——攻丝转速也要低。' },
  { q: '攻丝到位后丝锥为什么要反转退出？', opts: ['沿螺纹旋出，防崩牙防折断', '反转钻得更深', '为了省电', '正转退出更快'], correct: 0, why: '螺纹是螺旋面，正转硬拉会崩牙甚至断锥——G84 到深度后主轴自动反转、按螺距旋出（本页第 6 章动画可看）。' },
  { q: '台钻、摇臂钻、数控钻铣床三种设备的孔定位方式分别是？', opts: ['划线手动 / 摇臂移动主轴箱 / 工作台数控联动定位', '都是数控定位', '都是靠划线打样冲眼', '都靠钻模'], correct: 0, why: '台钻靠划线+手动移动工件，摇臂钻移动主轴箱对准孔位，数控钻铣床由工作台 X/Y 联动精确定位——场景右侧认知区可对比。' },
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
  Object.assign(P, { S: 1200, F: 90, depth: 12, peel: false });
  sim.doneLen = 0;
  sim.holesDone = 0;
  sim.timeMin = 0;
  sim.chipWarned = false;
  resetCutField();
  sim.curX = -30; sim.curY = -20; sim.curZ = 5;
  sim.toolX = -30; sim.toolY = -20; sim.toolZ = 5;
  applyTool(1);
  resetCutField();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：连接板/程序/参数/状态复位', 'ok');
}

/* ============================== 章节（7 章·连接板多孔加工情境） ============================== */

CHAPTERS.push({
  title: '钻削设备认知（台钻/摇臂钻/数控钻）',
  cam: { pos: [13, 11, 27], tgt: [3.5, 5.8, 0] },
  lesson: `<p>本页场景是<b>数控钻铣床</b>（主轴旋转为主运动 + 工作台 X/Y 联动定位孔位），旁边摆了两台「手动定位」的代表：<b>台式钻床</b>（划线打样冲眼、手摆工件）和<b>摇臂钻床</b>（摇臂绕立柱回转、主轴箱沿臂移动）。</p>
<p>点击三台设备部件对比：<span class="hl">孔位精度怎么来——数控靠坐标系联动，手动靠划线找正</span>。连接板 6 孔批量加工，正是数控定位的优势场景。</p>
<p class="hl">安全底线：钻孔前关好防护门；戴护目镜防切屑飞溅；长切屑用钩子断屑。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角看三台钻床布局，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看台式钻床特写', () => { flyTo([8.2, 4.4, 9.0], [9.8, 3.2, 5.4]); setPicked('benchdrill'); }));
    c.appendChild(mkBtn('看摇臂钻床特写', () => { flyTo([15.8, 6.5, 1.8], [12.6, 3.8, -3.2]); setPicked('radialdrill'); }));
  },
  hud(box) {
    const c = hudCard([
      ['工作台面', 'tb', '500 × 400 mm'],
      ['主轴锥孔', 'bt', 'BT40'],
      ['转速范围', 'sp', `${SPEC.sMin}~${SPEC.sMax} r/min`],
      ['工件', 'wp', '连接板 120 × 80 × 12'],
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
<p><span class="hl">分支练习</span>：规范流程「上电 → 回零」；跳过回零直接对刀 → 孔位基准错位告警（基准漂移 +2.6mm，孔距全错）。</p>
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
  title: '刀具库：麻花钻 vs 丝锥',
  cam: { pos: [1.7, 8.9, 3.6], tgt: [0, 7.4, 0] },
  lesson: `<p>孔加工两把核心刀具（右栏切换看 3D 几何）：</p>
<ul><li><b>φ10.2 麻花钻</b>：顶角 118°，两条螺旋槽负责排屑与导屑；M12 螺纹底孔用（底孔 ≈ 公称径−螺距）</li>
<li><b>M12×1.75 丝锥</b>：前端导锥引导、螺纹牙环逐牙切削；柄部方榫供攻丝夹头夹持</li></ul>
<p>装夹区别：钻头用弹簧夹头/钻夹头，<span class="hl">丝锥要用带过载保护的攻丝夹头</span>——攻丝扭矩异常时打滑保护丝锥。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '点击切换刀具，对照 3D 看几何差异（钻尖螺旋槽 vs 螺纹牙环）。');
    const chips = mkChips([['1', 'φ10.2 麻花钻'], ['2', 'M12 丝锥']], '1', (k) => {
      applyTool(parseInt(k, 10));
      cap.textContent = k === '1' ? '麻花钻：锥尖 + 双螺旋槽——刃背排屑，钻孔粗加工。' : '丝锥：导锥 + 螺纹牙环——逐牙切削成型螺纹，转速低。';
    });
    c.append(cap, chips, mkHint('装夹后点「主轴正转」看旋转：钻头 1200r/min，丝锥只有 160r/min'));
    c.appendChild(mkBtn('主轴正转演示（1200）', () => { P.S = 1200; sim.spinning = true; applyTool(1); toast('麻花钻工况：1200 r/min', 'ok'); }));
    c.appendChild(mkBtn('攻丝工况演示（160）', () => { P.S = 160; sim.spinning = true; applyTool(2); toast('丝锥工况：160 r/min 低速', 'ok'); }));
    c.appendChild(mkBtn('主轴停', () => { sim.spinning = false; }));
  },
  hud(box) {
    const c = hudCard([
      ['当前刀具', 'tl', sim.curTool === 1 ? 'T01 φ10.2 麻花钻' : 'T02 M12 丝锥'],
      ['顶角/牙型', 'g', sim.curTool === 1 ? '118°' : '60° 牙型 × 1.75'],
      ['常用转速', 'sp', sim.curTool === 1 ? '800~1400 r/min' : '120~200 r/min'],
      ['夹头', 'ch', sim.curTool === 1 ? '弹簧夹头' : '攻丝夹头（过载保护）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.tl.textContent = sim.curTool === 1 ? 'T01 φ10.2 麻花钻' : 'T02 M12 丝锥';
    c.g.textContent = sim.curTool === 1 ? '118°' : '60° 牙型 × 1.75';
    c.sp.textContent = sim.curTool === 1 ? '800~1400 r/min' : '120~200 r/min';
    c.ch.textContent = sim.curTool === 1 ? '弹簧夹头' : '攻丝夹头（过载保护）';
  },
});

CHAPTERS.push({
  title: '对刀与坐标系',
  cam: { pos: [3.4, 8.4, 6.6], tgt: [0, 6.8, 0] },
  lesson: `<p>对刀确定<b>工件坐标系 G54</b>——孔位精度全靠它：</p>
<ul><li><b>X/Y 分中</b>：寻边器碰连接板两侧，取中点 → 原点在板中心</li>
<li><b>Z 对刀</b>：钻尖贴板顶面 → Z0 在上表面</li>
<li>输入 G54：四角孔 (±30, ±20)、螺纹孔 (0, ±10) 全部由坐标系换算定位</li></ul>
<p class="hl">先回零再对刀；孔位基准错位，6 个孔全部报废。</p>`,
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
      if (key === 'xm') cap.textContent = 'X 分中完成：两侧碰板边读数 X±60.00，中点 X0。';
      else if (key === 'ym') cap.textContent = 'Y 分中完成：两侧碰板边读数 Y±40.00，中点 Y0。';
      else if (key === 'zm') cap.textContent = 'Z 对刀完成：钻尖贴连接板顶面，Z0 在上表面。';
      else if (key === 'g54') cap.innerHTML = '<b style="color:#3fa96f">G54 输入完成：X0 Y0 Z0 = 板顶面中心。</b>可进入第 5 章看孔循环程序。';
    }
    c.append(cap, steps, mkHint('黄色/蓝色坐标箭头 = 工件坐标系 X+/Y+，原点在板中心'));
  },
  hud(box) {
    const c = hudCard([
      ['机床坐标系', 'mc', sim.homed ? '已建立' : '未建立'],
      ['G54 原点', 'org', '板顶面中心'],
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
  title: '孔加工循环 G81/G84 与排屑分支',
  cam: { pos: [6.5, 10.5, 15], tgt: [0, 6.4, 0] },
  lesson: `<p>孔加工固定循环把「定位→快降→钻孔→退回」打包成一个指令：</p>
<ul><li><code>G81 X-30. Y-20. Z-12. R2. F90</code>——钻孔循环：X/Y 定位，R2 是快降参考平面，Z-12 钻通</li>
<li><code>G84 X0. Y-10. Z-11. R2. F280</code>——攻丝循环：<b>F=S×螺距（160×1.75=280）</b>，到深度自动反转退出</li>
<li><code>G80</code> 取消循环 · 后续孔只给坐标即可</li></ul>
<p><span class="hl">排屑分支</span>：孔深 ≥ 钻头直径 3 倍就是深孔——连续钻（G81）切屑堵刃易断，改用 <b>G83 啄钻</b>分段排屑。右栏拉深孔深 + 切啄钻，双向对比。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', P.depth > 30 ? '当前孔深已超 3×D（深孔）！' : '拉孔深到 30mm 以上体验深孔排屑问题。');
    cap.id = 'gjPeelCap';
    const sD = mkSlider({ label: '钻孔深度', min: 6, max: 40, step: 1, value: P.depth, unit: ' mm', onInput: (v) => {
      P.depth = v;
      const cap2 = $('gjPeelCap');
      if (cap2) cap2.textContent = needPeel() ? (P.peel ? '深孔 + 啄钻 G83：分段排屑，安全。' : '当前孔深已超 3×D（深孔）！连续钻有断刀风险。') : '孔深未超 3×D，G81 连续钻即可。';
    } });
    const chips = mkChips([['g81', 'G81 连续钻'], ['g83', 'G83 啄钻排屑']], P.peel ? 'g83' : 'g81', (k) => {
      P.peel = k === 'g83';
      clearAlarm();
      const cap2 = $('gjPeelCap');
      if (cap2) cap2.textContent = needPeel() ? (P.peel ? '深孔 + 啄钻 G83：分段排屑，安全。' : '当前孔深已超 3×D（深孔）！连续钻有断刀风险。') : '孔深未超 3×D，G81 连续钻即可。';
    });
    c.append(cap, sD, mkHint('循环方式', false), chips, mkHint('深孔（≥30mm）+ 连续钻组合会在启动循环时告警；切啄钻恢复安全'));
  },
  hud(box) {
    const c = hudCard([
      ['孔深', 'dp', `${P.depth} mm`],
      ['深孔倍数', 'cr', `${chipRatio().toFixed(1)} × D`],
      ['循环方式', 'cy', P.peel ? 'G83 啄钻' : 'G81 连续'],
      ['排屑判定', 'cp', needPeel() ? (P.peel ? '<span class="ev-good">啄钻·安全</span>' : '<span class="ev-bad">连续钻·风险</span>') : '<span class="ev-good">正常</span>'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dp.textContent = `${P.depth} mm`;
    c.cr.textContent = `${chipRatio().toFixed(1)} × D`;
    c.cy.textContent = P.peel ? 'G83 啄钻' : 'G81 连续';
    c.cp.innerHTML = needPeel() ? (P.peel ? '<span class="ev-good">啄钻·安全</span>' : '<span class="ev-bad">连续钻·风险</span>') : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '连接板 6 孔加工仿真',
  cam: { pos: [2.4, 9.4, 9.4], tgt: [0, 6.4, 0] },
  lesson: `<p>把 O0003 跑起来：<b>钻 4 个 φ10.2 通孔（G81）→ 换丝锥攻 2 个 M12 螺纹孔（G84）</b>，连接板高度场逐孔成形。</p>
<ul><li>观察攻丝段：丝锥低速下探，到 Z-11 后<b>主轴反转退出</b>——螺纹不崩牙</li>
<li>加工时间随 S/F/孔深实时变化（读数按实际值换算，演示时间压缩 60×）</li>
<li>深孔参数下注意排屑告警（第 5 章分支联动）</li></ul>
<p><span class="hl">俯视（视角 R 到 near）看 6 孔阵列成形；S/F 滑块看时间联动。</span></p>`,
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
    c.appendChild(mkSlider({ label: '主轴转速 S', min: 600, max: 2400, step: 50, value: P.S, unit: ' r/min', onInput: (v) => { P.S = v; checkLimits(); } }));
    c.appendChild(mkSlider({ label: '钻孔进给 F', min: 40, max: 200, step: 10, value: P.F, unit: ' mm/min', onInput: (v) => { P.F = v; checkLimits(); } }));
    c.appendChild(mkSlider({ label: '钻孔深度', min: 6, max: 40, step: 1, value: P.depth, unit: ' mm', onInput: (v) => { P.depth = v; } }));
    c.appendChild(mkHint('没回零就按「循环启动」会被拒绝——真实机床的联锁逻辑'));
  },
  hud(box) {
    const c = hudCard([
      ['刀位 X / Y', 'xy', '—'],
      ['当前孔 / 完成', 'hd', `${sim.holesDone + 1 <= 6 ? sim.holesDone + 1 : 6} / ${sim.holesDone} 孔`],
      ['加工时间', 'tm', '0.00 min'],
      ['排屑状态', 'cp', needPeel() ? (P.peel ? '啄钻·安全' : '连续钻·风险') : '正常'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.xy.textContent = `${sim.toolX.toFixed(1)} / ${sim.toolY.toFixed(1)}`;
    c.hd.textContent = `${Math.min(6, sim.holesDone + (sim.running ? 1 : 0))} / ${sim.holesDone} 孔`;
    c.tm.textContent = `${sim.timeMin.toFixed(2)} min`;
    c.cp.innerHTML = needPeel() ? (P.peel ? '<span class="ev-good">啄钻·安全</span>' : '<span class="ev-bad">连续钻·风险</span>') : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-6, 12, 22], tgt: [0, 6, 0] },
  lesson: `<p>钻削加工安全十条（对应标准「安全操作与劳动保护知识」）：</p>
<div class="gj-safe">
<div>开机先<b>回参考点</b>，孔位基准不可跳</div>
<div>程序启动前<b>关好防护门</b>，戴护目镜</div>
<div>钻头/丝锥未停转<b>禁止触碰</b>切屑</div>
<div>深孔用<b>G83 啄钻</b>排屑，防切屑堵刃断刀</div>
<div>攻丝转速<b>低速</b>，进给 = 转速×螺距严格同步</div>
<div>丝锥退出靠<b>反转旋出</b>，禁止正转硬拉</div>
<div>清除切屑用钩刷，<b>禁止徒手</b>、禁止吹人身</div>
<div>装夹/换刀必须<b>停机</b>进行</div>
<div>操作机床<b>禁止戴手套</b>，长发入帽</div>
<div>工作结束清理工作台、断电保养</div>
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
    const key = 'edulab-gjdr-acc-' + acc.dataset.acc;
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
    if (i === 2) { // 刀具库章截图：定格丝锥展示几何对比
      applyTool(2);
    }
    if (i === 5) { // 仿真章截图：预钻 4 通孔 + 攻 2 螺纹孔展示成品
      for (const h of HOLES) {
        if (h.kind === 'drill') stampCut(h.x, h.y, -12);
        else stampCut(h.x, h.y, -11);
      }
      applyTool(1);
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
    if (SHOT === 'holes-near') { // 孔位特写：预钻 6 孔阵列
      for (const h of HOLES) stampCut(h.x, h.y, h.kind === 'drill' ? -12 : -11);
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

window.__gjDrilling = {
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
      S: P.S, F: P.F, depth: P.depth, peel: P.peel,
      tool: sim.curTool,
      chipRatio: +chipRatio().toFixed(2),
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
  onResize(); // 启动时按舞台实际尺寸对齐画布与相机宽高比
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
  window.__gjDrilling.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cnc-mill] boot failed:', err);
}
window.addEventListener('resize', onResize);
