/* EduLab · 工匠学院 lab-gj-cnc-lathe-thread.js — 车螺纹（G32/G92）三维互动实训（车工方向·M30×2 普通三角螺纹专章）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由细长轴车削版复制改编（GJ-06 批 GJ-46）。
   培训依据：《车工国家职业技能标准》（2021 年版）职业编码 6-18-01-01（人力资源社会保障部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（螺纹导程/螺距/牙型角/牙型高/进刀/走刀次数/G32 单行程）与通用车工教材一致。
   教学核心：M30×2 普通三角螺纹专章——
     牙型放大视图（CanvasTexture 面板：60° 牙型角可视化+牙深读数+走刀进度）；
     导程（1.5/2/2.5mm）/走刀次数（3/4/5 刀）→ 程序行数与每刀切深分配联动；
     分支：未装螺纹刀切螺纹 → 刀具干涉牙型崩坏告警（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学型数控车床基准（公开样本口径；细长轴工况收紧转速上限）
const SPEC = {
  swingDia: 360,      // 床身上最大回转直径 φ360
  speedMin: 500,      // 长轴工况常用 500~1600 r/min
  speedMax: 1600,
  motorKw: 7.5,       // 主电机 7.5 kW
  noseR: 0.4,         // 刀尖圆弧半径 0.4 mm（Ra 估算用）
};

// 用户可调参数（跨章共享；重置按钮复位）——导程 pitch/走刀次数 pn/刀具错误注入 wrongTool 为本变体核心
const P = { S: 700, F: 0.25, ap: 1.5, pitch: 2, wear: 0, pn: 4, wrongTool: false };
const PITCHES = [1.5, 2, 2.5]; // 螺纹导程选项（单线，导程=螺距）
const PNS = [3, 4, 5];         // 走刀次数选项
const THREAD_MAJOR = 30;       // M30 螺纹大径（外圆精车到位）
const THREAD_DEPTH = 1.22;     // M30×2 牙型总切深（每侧 ≈0.61×P 教学口径）

// 工件几何基准（mm）：毛坯 φ32×400 螺纹轴，一夹一顶跨卡盘-尾座；工件坐标系原点 = 自由端面中心
const STOCK_R = 16;          // 毛坯半径 mm（φ32 螺纹轴毛坯）
const STOCK_LEN = 400;       // 毛坯总长 mm（长径比 12.5）
const N_ST = 201;            // 剖面站位数（每 2 mm 一站）
const FACE_X = 0.35;         // 自由端面（Z0）在场景中的 x（卡盘前端 -3.65 + 400mm）
const CTR_Y = 6.0;           // 主轴中心线高度
const CHUCK_X = -3.9;        // 卡盘中心 x
const TURRET_Z = -1.9;       // 刀塔中心 z（工件后方，后移避让尾座）
const THREAD_Z0 = -44;       // 螺纹段起点（mm，靠近自由端）
const THREAD_Z1 = -6;        // 螺纹段终点（mm）
const GROOVE_Z = -52;        // 退刀槽中心（mm，M30×2 螺纹越程槽）
const GROOVE_W = 5;          // 槽宽 mm

// 场景坐标换算：工件坐标 z(mm，端面为 0，向主轴为负) → 场景 x
const zToX = (z) => FACE_X - z * U;

/* 演示程序（直径编程，教学用精简框架）：螺纹轴 = 车外圆 → 切槽 → G32 螺纹×P.pn 刀（走刀次数动态生成） */
function threadTargets() {
  const fr = { 3: [0.5, 0.3, 0.2], 4: [0.42, 0.27, 0.18, 0.13], 5: [0.34, 0.24, 0.19, 0.13, 0.1] }[P.pn] || [0.42, 0.27, 0.18, 0.13];
  const xs = []; let cum = 0;
  for (const f of fr) { cum += f * THREAD_DEPTH; xs.push(+(THREAD_MAJOR - 2 * cum).toFixed(1)); }
  return xs;
}
function mkThreadProgram() {
  const lines = [
    { n: 'O0003', code: 'O0003（螺纹轴·外圆·切槽·M30×2）', m: 'title' },
    { n: 'N10', code: 'G50 S1600', cm: '主轴最高转速钳制（细长轴工况）' },
    { n: 'N20', code: 'T0101', cm: '选 1 号外圆车刀·调 01 刀补', tool: 0 },
    { n: 'N30', code: 'M03 S700', cm: '主轴正转 700 r/min（低速防振）', spin: 700 },
    { n: 'N40', code: 'G00 X34. Z2.', cm: '快速定位循环起点', x: 34, z: 2, rapid: true },
    { n: 'N50', code: 'G01 X31. F0.25', cm: '粗车进刀 ap=0.5', x: 31, z: 2, f: 0.25 },
    { n: 'N60', code: 'G01 Z-360.', cm: '粗车外圆 φ31 贯通 360 mm', x: 31, z: -360, f: 0.25 },
    { n: 'N70', code: 'G00 X34. Z2.', cm: '快速退回起点', x: 34, z: 2, rapid: true },
    { n: 'N80', code: 'G01 X30. F0.15', cm: '精车进刀至 φ30（螺纹大径）', x: 30, z: 2, f: 0.15 },
    { n: 'N90', code: 'G01 Z-360.', cm: '精车外圆 φ30（图纸尺寸）', x: 30, z: -360, f: 0.15 },
    { n: 'N100', code: 'G00 X34. Z2.', cm: '快速退回起点', x: 34, z: 2, rapid: true },
    { n: 'N110', code: 'T0202 S500', cm: '换 2 号切槽刀·降速 500 r/min', tool: 1, spin: 500 },
    { n: 'N120', code: 'G00 X31. Z-50.', cm: '快移至切槽位置上方', x: 31, z: -50, rapid: true },
    { n: 'N130', code: 'G01 X26. F0.08', cm: '切退刀槽 φ26×5（M30×2 越程槽）', x: 26, z: -52, f: 0.08, groove: true },
    { n: 'N140', code: 'G00 X34.', cm: '切槽刀快速退出', x: 34, z: -52, rapid: true },
    { n: 'N150', code: 'T0303 S630', cm: '换 3 号螺纹刀·630 r/min', tool: 2, spin: 630 },
    { n: 'N160', code: 'G00 X32. Z-40.', cm: '螺纹循环起点', x: 32, z: -40, rapid: true },
  ];
  const xs = threadTargets();
  let no = 170;
  for (let k = 0; k < P.pn; k++) {
    const cutK = +(THREAD_DEPTH * pnIdx(k)).toFixed(2);
    lines.push({ n: 'N' + no, code: `G32 Z-6. F${P.pitch.toFixed(1)}`, cm: `G32 螺纹第 ${k + 1} 刀（进给 X${xs[k]}，本刀切深 ${cutK}）`, thread: k + 1, x: xs[k] });
    no += 10;
    lines.push({ n: 'N' + no, code: 'G00 X32.', cm: '径向退刀', x: 32, z: -6, rapid: true });
    no += 10;
    lines.push({ n: 'N' + no, code: 'G00 Z-40.', cm: '返回循环起点', x: 32, z: -40, rapid: true });
    no += 10;
  }
  lines.push({ n: 'N' + no, code: 'G00 X60. Z40.', cm: '退刀至换刀点', x: 60, z: 40, rapid: true });
  no += 10;
  lines.push({ n: 'N' + no, code: 'M05', cm: '主轴停止', stop: true });
  no += 10;
  lines.push({ n: 'N' + no, code: 'M30', cm: '程序结束·光标复位', end: true });
  return lines;
}
function pnIdx(k) { return { 3: [0.5, 0.3, 0.2], 4: [0.42, 0.27, 0.18, 0.13], 5: [0.34, 0.24, 0.19, 0.13, 0.1] }[P.pn][k]; }
let PROGRAM = mkThreadProgram();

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
  { key: 'chuck', name: '三爪自定心卡盘', anchor: [-3.9, 7.6, 1.2], desc: '三爪经伞齿轮同步移位自定心，夹紧传动轴毛坯；装夹后卡盘扳手必须立即取下。' },
  { key: 'workpiece', name: '螺纹轴毛坯', anchor: [0.4, 6.9, 0.4], desc: 'φ32×400 毛坯（长径比 12.5）。成品为 φ30 螺纹轴，右端车 M30×2 普通三角螺纹与 φ26×5 越程槽。' },
  { key: 'turret', name: '回转刀塔', anchor: [0.2, 7.6, -1.9], desc: '四工位电动刀塔，可转位换刀；本工序用外圆刀/切槽刀/螺纹刀三个刀位。' },
  { key: 'toolpost', name: '车刀组件', anchor: [-0.8, 6.7, -0.7], desc: '外圆车刀/切槽刀/60° 刀尖角螺纹刀（T03）。车螺纹必须装螺纹刀——普通外圆刀切螺纹会把牙型推挤崩坏（本页第 7 章演示）。' },
  { key: 'follower', name: '跟刀架', anchor: [0.6, 6.9, 0.9], desc: '装在床鞍上随车刀移动，两爪顶住刀后刚车好的外圆，抵抗切削力防细长轴让刀。' },
  { key: 'tailstock', name: '尾座', anchor: [2.55, 7.6, 0.8], desc: '一夹一顶装夹：顶尖顶住轴端面中心孔，与卡盘形成两点支承，工件刚性大幅提高。' },
  { key: 'enclosure', name: '半封闭防护罩', anchor: [2.2, 11.0, 1.6], desc: '有机玻璃防护门 + 钢框架。程序运行前必须关好防护门，防止切屑与工件甩出。' },
  { key: 'bed', name: '床身与导轨', anchor: [1.5, 4.6, 1.6], desc: '床身支承各部件，导轨精度决定刀架运动精度；导轨面上禁止放置工量具。' },
  { key: 'cabinet', name: '电柜', anchor: [-9.4, 6.8, -2.4], desc: '内置数控装置与驱动器。电柜门由专业人员开启，禁止带电触碰。' },
  { key: 'threadpanel', name: '螺纹牙型放大视图', anchor: [7.6, 9.4, 1.4], desc: '牙型角 60° 的普通三角螺纹放大示意：牙深 h≈0.61P（M30×2 即 1.22mm），切深按走刀次数递减分配——面板实时显示走刀进度与牙型成形。' },
  { key: 'panel', name: '机床操作面板', anchor: [4.3, 10.2, 1.7], desc: '方式选择、主轴控制、循环启动/进给保持与回零操作都在这块面板完成。' },
  { key: 'base', name: '底座', anchor: [2.5, 1.6, 2.2], desc: '整机基础，安装时需调平；地基振动会直接传进加工表面，长轴工况尤其敏感。' },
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
let followerRollTop, followerRollSide, bulgeMesh;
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
  // 三爪（120° 布置，夹持 φ32，前伸到卡盘端面外）
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const jaw = mesh(box(0.34, 0.34, 0.62), CM.jaw(), { cast: true });
    jaw.position.set(0.5, Math.cos(a) * 0.33, Math.sin(a) * 0.33);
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
  surfaceTex.anisotropy = 8;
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
  if (!silent) toast('工件复位：毛坯 φ32×400 螺纹轴', 'ok');
}

/* 回转刀塔（四工位）+ 滑板 + 车刀（滑板 4.0..5.1，刀塔盘 5.1..6.8，刀具在中心线 6.0 高度伸向工件） */
function turretBuild() {
  carriage = new THREE.Group(); // 滑板（沿场景 X = 工件 Z 向移动；z 向收窄以避让尾座）
  carriage.position.set(-1.9, 0, 0);
  // 下滑板（贴导轨，底面落在导轨顶 3.9）
  carriage.add(mesh(box(2.6, 0.62, 1.5), CM.bedIron(), { p: [0, 4.21, 0.1], cast: true, recv: true }));
  // 上滑板 + 分层缝
  carriage.add(mesh(box(2.2, 0.5, 1.3), CM.shellDark(), { p: [0, 4.77, 0.1], cast: true }));
  carriage.add(bakedMesh([
    [box(2.24, 0.05, 0.05), 0, 4.55, 0.66],
    [box(2.24, 0.05, 0.05), 0, 4.55, -0.46],
  ], CM.seam()));
  // 丝杠箱（滑板后侧）
  carriage.add(mesh(box(2.0, 0.72, 0.7), CM.shell(), { p: [0, 4.9, -0.75], cast: true }));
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
  // 跟刀架（本变体新增：床鞍随动支承，两爪顶在车刀后方已加工面，抵抗切削力防让刀）
  const fg = new THREE.Group();
  fg.name = 'part-follower';
  fg.add(mesh(box(0.44, 1.3, 0.36), CM.turret(), { p: [0.62, 5.35, 0.72], cast: true }));
  fg.add(mesh(box(0.44, 0.32, 1.05), CM.turret(), { p: [0.62, 6.0, 0.42], cast: true }));
  fg.add(mesh(cyl(0.07, 0.07, 0.3, 12), CM.spindle(), { p: [0.62, 5.6, 0.52], r: [Math.PI / 2, 0, 0], cast: true }));
  // 两只支承爪滚轮：上爪 + 前爪，贴在 φ31 已加工外圆上（半径 0.155 + 滚轮 0.1）
  followerRollTop = mesh(cyl(0.1, 0.1, 0.16, 20), CM.way(), { p: [0.62, CTR_Y + 0.255, 0.16], r: [0, 0, Math.PI / 2], cast: true });
  followerRollSide = mesh(cyl(0.1, 0.1, 0.16, 20), CM.way(), { p: [0.62, CTR_Y, 0.255], r: [Math.PI / 2, 0, 0], cast: true });
  fg.add(followerRollTop, followerRollSide);
  carriage.add(fg);
  machine.add(carriage);
  toolTip = toolBit;
}

/* 尾座（底座 3.9..4.4，箱体 4.4..6.8，套筒顶尖在中心线 6.0；x 向收窄避让刀塔行程）
   一夹一顶：顶紧时尾座前移（x 2.55，锥尖压住自由端面中心孔），松开时退回 2.88 */
function tailstockBuild() {
  tailstock = new THREE.Group();
  tailstock.name = 'part-tailstock';
  tailstock.position.set(2.88, 0, 0);
  tailstock.add(mesh(box(1.1, 0.5, 1.5), CM.shellDark(), { p: [0, 4.15, 0], cast: true }));
  tailstock.add(mesh(box(1.1, 2.4, 1.3), CM.shell(), { p: [0, 5.6, 0], cast: true, recv: true }));
  tailstock.add(mesh(box(1.0, 0.4, 1.1), CM.shellDark(), { p: [0, 6.95, 0], cast: true }));
  tailstock.add(bakedMesh([
    [box(1.14, 0.05, 0.05), 0, 5.0, 0.66],
    [box(1.14, 0.05, 0.05), 0, 6.2, 0.66],
  ], CM.seam()));
  // 套筒 + 顶尖（尖端朝 -X 指向自由端面）
  tailstock.add(mesh(cyl(0.3, 0.3, 2.0, 24), CM.spindle(), { r: [0, 0, Math.PI / 2], p: [-1.2, CTR_Y, 0], cast: true }));
  const tip = mesh(new THREE.ConeGeometry(0.13, 0.4, 20), CM.chuck(), { p: [-2.2, CTR_Y, 0] });
  tip.rotation.z = -Math.PI / 2; // ConeGeometry 尖端 +Y，转到 -X
  tailstock.add(tip);
  // 手轮 + 锁紧杆
  tailstock.add(mesh(cyl(0.34, 0.34, 0.14, 24), CM.dial(), { p: [0.75, CTR_Y, 0], r: [0, 0, Math.PI / 2] }));
  tailstock.add(mesh(cyl(0.05, 0.05, 0.6, 10), CM.handle(), { p: [0.2, 6.5, 0.75], r: [0.6, 0, 0] }));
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
  const lines = ['X  34.000   Z  2.000', 'S 0700  F 0.25', 'T0100  READY', 'EDIT  O0003 N0000'];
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
/* 螺纹牙型放大视图（CanvasTexture 面板，零 draw 增长；wrong=-1 崩坏态 / 0~pn 走刀进度） */
const profCanvas = document.createElement('canvas');
profCanvas.width = 384; profCanvas.height = 240;
const profCtx = profCanvas.getContext('2d');
let profTex = null;
function paintProfilePanel(state) {
  const g = profCtx;
  g.fillStyle = '#131a21'; g.fillRect(0, 0, 384, 240);
  g.strokeStyle = '#3d4a55'; g.lineWidth = 2; g.strokeRect(3, 3, 378, 234);
  g.fillStyle = '#dfe8f0'; g.font = 'bold 15px sans-serif';
  g.fillText('M30×2 牙型放大视图（60°）', 14, 24);
  g.font = '12px sans-serif'; g.fillStyle = '#9fb0bd';
  g.fillText(`导程 P=${P.pitch.toFixed(1)} mm · 牙深 h≈0.61P=${(0.61 * P.pitch).toFixed(2)} mm · 走刀 ${P.pn} 刀`, 14, 42);
  const n = 5, x0 = 34, x1 = 344, yBase = 196;
  const segW = (x1 - x0) / n;
  const hPx = Math.min(92, 0.61 * P.pitch * 42);
  const bad = state === -1;
  const done = bad ? 1 : Math.max(0, state);
  for (let i = 0; i <= n; i++) {
    const cx = x0 + i * segW;
    g.strokeStyle = bad ? '#e05a4a' : '#e8b34a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - segW * 0.28, yBase);
    g.lineTo(cx, yBase - hPx);
    g.lineTo(cx + segW * 0.28, yBase);
    g.stroke();
    if (i < n) {
      g.strokeStyle = bad ? '#8a4038' : '#5f6f7c';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(cx, yBase - hPx);
      g.lineTo(cx + segW / 2, yBase - Math.max(4, hPx * (1 - done / P.pn)));
      g.lineTo(cx + segW, yBase - hPx);
      g.stroke();
    }
  }
  // 牙深尺寸线
  g.strokeStyle = '#7fc4ff'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x1 + 10, yBase); g.lineTo(x1 + 10, yBase - hPx); g.stroke();
  g.fillStyle = '#7fc4ff'; g.font = '11px sans-serif';
  g.fillText('牙深 h', x1 + 14, yBase - hPx / 2);
  g.fillStyle = bad ? '#ff8f80' : '#9fd49f';
  g.font = '12px sans-serif';
  g.fillText(bad ? '牙型崩坏：外圆刀挤压乱纹（未装螺纹刀）' : `牙型成形：${done}/${P.pn} 刀（切深递减分配）`, 14, 226);
  if (profTex) profTex.needsUpdate = true;
}
function buildProfilePanel() {
  profTex = new THREE.CanvasTexture(profCanvas);
  profTex.colorSpace = THREE.SRGBColorSpace;
  const g2 = partGroup('threadpanel');
  const board = mesh(box(3.4, 2.2, 0.12), stdMat(0x1b242c, 0.6, 0.15), { p: [7.6, 9.4, 1.4], r: [0, -0.32, 0], cast: true });
  const face = mesh(new THREE.PlaneGeometry(3.3, 2.1), new THREE.MeshBasicMaterial({ map: profTex }), { p: [7.6 + Math.sin(-0.32) * 0.07, 9.4, 1.4 + Math.cos(-0.32) * 0.07], r: [0, -0.32, 0] });
  g2.add(board);
  g2.add(face);
  const legs = bakedMesh([
    [box(0.16, 8.4, 0.16), 7.6 - Math.sin(-0.32) * 0 - 0.2, 4.2, 1.9],
    [box(0.16, 8.4, 0.16), 7.6 + 0.2, 4.2, 1.9],
    [box(1.6, 0.14, 0.9), 7.6, 0.07, 1.9],
  ], stdMat(0x4b535b, 0.5, 0.6));
  g2.add(legs);
  machine.add(g2);
  paintProfilePanel(0);
}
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
  centerEngaged: false, tailX: 2.88,   // 一夹一顶：顶尖支承状态（false=未顶紧→鼓形让刀）
  turretIdx: 0, turretTarget: 0, turretAngle: 0,
  running: false, progIdx: -1, progT: 0, progDur: 0,
  tipZ: 2, tipX: 34, tipPlunge: 0, armExt: 0,
  lineDone: null, feedHold: false,
  cutSession: null,
  wrongToolHit: false, // 未装螺纹刀干涉命中
};

/* 顶尖支承（本变体新增分支核心）：顶紧 = 两点支承刚性足够；未顶紧 = 悬臂 400mm → 让刀鼓形 */
function engageCenter() {
  sim.centerEngaged = true;
  sim.tailX = 2.55;
  if (sim.alarm && sim.alarm.includes('鼓形')) clearAlarm();
  toast('尾座顶尖已顶紧轴端中心孔：一夹一顶装夹完成，工件刚性大幅提高', 'ok');
}
function releaseCenter() {
  sim.centerEngaged = false;
  sim.tailX = 2.88;
  setAlarm('顶尖未顶紧：400mm 悬臂切削将出现让刀鼓形（中段尺寸超差），先完成一夹一顶');
}
/* 鼓形可视化：中段半透明琥珀色鼓包（z=-200 中点），顶尖顶紧后隐藏 */
function buildBulge() {
  bulgeMesh = new THREE.Group();
  const m = mesh(cyl(0.19, 0.19, 1.7, 36), new THREE.MeshStandardMaterial({ color: 0xd9913a, emissive: 0x8a4d12, emissiveIntensity: 0.5, transparent: true, opacity: 0.22, depthWrite: false }), { r: [0, 0, Math.PI / 2], p: [-1.6, CTR_Y, 0] });
  const ringL = mesh(new THREE.TorusGeometry(0.21, 0.02, 10, 40), new THREE.MeshStandardMaterial({ color: 0xd9913a, emissive: 0x8a4d12, emissiveIntensity: 0.9 }), { r: [0, Math.PI / 2, 0], p: [-1.6 - 0.85, CTR_Y, 0] });
  const ringR = ringL.clone(); ringR.position.x = -1.6 + 0.85;
  bulgeMesh.add(m, ringL, ringR);
  bulgeMesh.visible = false;
  scene.add(bulgeMesh);
}

// 教学公式：线速度 v=πDN/1000 (m/min)；Ra≈24·F^1.6·k；P=kc·ap·F·v/60000 (kW)
// 细长轴工况：切削速度上限收紧到 130 m/min（φ32 长轴悬伸大，高速易振），功率上限 5.2 kW
function calcV(d) { return (Math.PI * d * P.S) / 1000; }
function calcRa() {
  const v = calcV((STOCK_R - P.ap) * 2);
  const k = v > 160 ? 1.45 : v < 55 ? 1.3 : 1;
  return 24 * Math.pow(P.F, 1.6) * k * (P.ap > 2.5 ? 1.15 : 1);
}
function calcP(d) { const kc = 2000; return (kc * P.ap * P.F * calcV(d)) / 60000; }
function calcTone(len) { return len / (P.F * Math.max(P.S, 1) / 60); }
// G32 螺纹单行程理论时间（s）：行程 42mm ÷ 每分钟位移（导程×转速/60）——导程联动核心
function calcThreadTime() { return Math.abs(THREAD_Z0 - THREAD_Z1) / (P.pitch * Math.max(P.S, 200) / 60); }
function overSpeed() { return calcV((STOCK_R - P.ap) * 2) > 130; }
function overLoad(d) { return calcP(d) > 5.2; }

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
  sim.centerEngaged = false; sim.tailX = 2.88;
  sim.turretTarget = 0;
  stopProgram();
  Object.assign(P, { S: 700, F: 0.25, ap: 1.5, pitch: 2, wear: 0, pn: 4, wrongTool: false });
  sim.tipZ = 2; sim.tipX = 34; sim.tipPlunge = 0;
  sim.wrongToolHit = false;
  PROGRAM = mkThreadProgram();
  paintProfilePanel(0);
  turretIndex(0);
  resetWorkpiece(true);
  quiz.best = quiz.best; // 保留最好成绩
  closeQuiz();
  toast('已重置：参数/程序/装夹状态复位，走刀 4 刀', 'ok');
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
  sim.bulgeWarned = false;
  sim.groovePainted = false;
  sim.threadPass = 0;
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
  sim.activeKind = null;
  if (L.tool != null) {
    // 换刀：转位动画完成后（且仍在同一行）继续下一行
    const idx = sim.progIdx;
    turretIndex(L.tool, () => { if (sim.running && sim.progIdx === idx) advanceLine(); });
    sim.progDur = Infinity; // 等转位回调推进
    return;
  }
  if (L.thread != null) {
    // 未装螺纹刀分支：外圆刀硬切 → 牙型崩坏干涉告警（双向断言核心）
    if (P.wrongTool) {
      if (!sim.wrongToolHit) {
        setAlarm('刀具干涉：T03 螺纹刀未装到位，外圆刀刀尖宽、无 60° 刀尖角——牙型被推挤崩坏，立即停机检查刀位');
        sim.wrongToolHit = true;
        paintProfilePanel(-1);
      }
    }
    // G32 螺纹单行程：X 先快速切入再直线走 Z；行程时间由导程与转速决定（本变体核心联动）
    sim.fromX = 32; sim.fromZ = THREAD_Z0 + 4;
    sim.toX = threadTargets()[L.thread - 1];
    sim.toZ = THREAD_Z1;
    sim.progDur = THREE.MathUtils.clamp(calcThreadTime() * 0.25, 0.55, 2.2);
    sim.activeF = P.pitch; sim.activeKind = 'thread'; sim.threadPass = L.thread;
    if (!P.wrongTool) paintProfilePanel(L.thread);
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
  if (L.x != null || L.z != null || L.thread != null) {
    const e = k;
    sim.tipX = sim.fromX + (sim.toX - sim.fromX) * e;
    sim.tipZ = sim.fromZ + (sim.toZ - sim.fromZ) * e;
    // 切削效应：进给类指令沿 Z 车外圆/走螺纹 → 半径写到剖面（螺纹行程按导程计时）
    if (!L.rapid && (L.z != null || L.thread != null) && Math.abs(sim.toZ - sim.fromZ) > 1) {
      const targetR = sim.toX / 2 - P.wear;
      const zHi = Math.max(sim.fromZ, sim.tipZ), zLo = Math.min(sim.fromZ, sim.tipZ);
      const i0 = Math.max(0, Math.floor(-zHi / 2)), i1 = Math.min(N_ST - 1, Math.ceil(-zLo / 2));
      if (i1 >= i0 && i0 >= 0) {
        for (let i = i0; i <= i1; i++) {
          if (WP.r[i] > targetR) WP.r[i] = targetR;
        }
        WP.cutLen = Math.max(WP.cutLen, -zLo);
        rebuildWork();
        paintRegionThrottled(i0, i1, sim.activeF || P.F, sim.activeKind);
        // 让刀鼓形分支：顶尖未顶紧时长段切削 → 即时告警（一次/程序）
        if (!sim.centerEngaged && -sim.tipZ > 90 && !sim.bulgeWarned) {
          sim.bulgeWarned = true;
          setAlarm('让刀鼓形：顶尖未顶紧，中段让刀 ≈0.06mm 直径超差——先完成一夹一顶再切削');
        }
        // 切屑与刀尖火花点
        if (rnd() > 0.55) {
          const tipX = zToX(sim.tipZ);
          spawnChip(tipX, CTR_Y + (sim.toX / 2) * U, 0.12, true);
        }
      }
    }
    // 切槽：X 向直进切深（无 Z 行程），槽底半径按行进度写进槽区剖面
    if (L.groove) {
      const fullR = L.x / 2 - P.wear;
      const startR = 22.5 - P.wear; // 精车后外圆半径
      const curR = startR + (fullR - startR) * Math.min(1, k * 1.1);
      const gi0 = Math.max(0, Math.floor((-GROOVE_Z - GROOVE_W / 2) / 2));
      const gi1 = Math.min(N_ST - 1, Math.ceil((-GROOVE_Z + GROOVE_W / 2) / 2));
      let touched = false;
      for (let i = gi0; i <= gi1; i++) { if (WP.r[i] > curR) { WP.r[i] = curR; touched = true; } }
      if (touched) rebuildWork();
      if (k >= 0.86 && !sim.groovePainted) { paintGrooveRegion(gi0, gi1); sim.groovePainted = true; }
      if (rnd() > 0.4) spawnChip(zToX(GROOVE_Z), CTR_Y + curR * U, 0.12, true);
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
function paintRegionThrottled(i0, i1, f, kind) {
  paintAcc += 1;
  if (paintAcc % 3 !== 1) return;
  if (kind === 'thread') { paintThreadRegion(i0, i1, { pass: sim.threadPass || 1, pitch: P.pitch }); return; }
  const v = calcV((STOCK_R - P.ap) * 2);
  const vFactor = THREE.MathUtils.clamp(1.1 - Math.abs(v - 110) / 260, 0.25, 1);
  paintRegion(i0, i1, { f, vFactor, vib: sim.tipPlunge > 0.2 && (P.ap > 2.6 || !sim.centerEngaged) });
}

/* 螺纹段贴图（本变体新增）：按导程画牙纹——演示放大间距 = pitch×12px，1.5/2/2.5 三档肉眼可辨 */
function paintThreadRegion(i0, i1, { pass, pitch }) {
  const ctx = surfCtx;
  const y0 = Math.max(0, Math.round((i0 / N_ST) * 256));
  const y1 = Math.min(256, Math.round(((i1 + 1) / N_ST) * 256));
  if (y1 <= y0) return;
  const bright = Math.round(104 + 34 * (pass / 3));
  ctx.fillStyle = `rgb(${bright},${bright},${bright + 6})`;
  ctx.fillRect(0, y0, 512, y1 - y0);
  const step = Math.max(2.2, pitch * 1.4);
  for (let y = y0; y < y1; y += step) {
    ctx.fillStyle = 'rgba(14,18,24,0.85)';
    ctx.fillRect(0, y, 512, Math.max(1.2, step * 0.52));
    ctx.fillStyle = 'rgba(246,248,252,0.62)';
    ctx.fillRect(0, y + step * 0.52, 512, Math.max(0.7, step * 0.24));
  }
  if (surfaceTex) surfaceTex.needsUpdate = true;
}

/* 退刀槽贴图（本变体新增）：深色窄带（φ38×5 砂轮越程槽） */
function paintGrooveRegion(i0, i1) {
  const ctx = surfCtx;
  const y0 = Math.max(0, Math.round((i0 / N_ST) * 256));
  const y1 = Math.min(256, Math.round(((i1 + 1) / N_ST) * 256));
  ctx.fillStyle = '#3b4046';
  ctx.fillRect(0, y0, 512, Math.max(2, y1 - y0));
  ctx.fillStyle = 'rgba(12,14,18,0.55)';
  ctx.fillRect(0, Math.max(0, y1 - 1.5), 512, 1.5);
  if (surfaceTex) surfaceTex.needsUpdate = true;
}

function finishProgram() {
  sim.running = false;
  sim.progIdx = -1;
  sim.spinning = false;
  const dia = (WP.r[30] * 2).toFixed(2);
  const ev = {
    dia: +dia,
    ra: +calcRa().toFixed(2),
    vol: +(WP.cutVol).toFixed(0),
  };
  sim.lastEval = ev;
  toast(`程序运行完成：φ30 螺纹轴成形（外圆+越程槽+M30×2 螺纹），Ra≈${ev.ra} μm`, 'ok', 4200);
  showEval();
}

/* 切削体积（教学估算：粗精车外圆 φ32→φ30 贯通体积） */
function computeCutVol() {
  let vol = 0;
  const lenMm = Math.min(WP.cutLen, 360);
  vol += Math.PI * (STOCK_R * STOCK_R - 22.5 * 22.5) * lenMm;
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
  front: { pos: [-8, 10.5, 27], tgt: [-1, 5.8, 0] },
  side: { pos: [16, 9, 17], tgt: [-1, 6, 0] },
  left: { pos: [28, 9, 0.01], tgt: [-1.5, 6, 0] },
  right: { pos: [-24, 10, 8], tgt: [-5, 5.8, 0] },
  top: { pos: [-1, 38, 0.01], tgt: [-1, 5.2, 0] },
  near: { pos: [-5.0, 7.6, 6.4], tgt: [-1.4, 6.0, -0.3] },
  far: { pos: [3, 17, 50], tgt: [-1, 5.6, 0] },
  'tailstock-near': { pos: [-0.4, 7.2, 3.2], tgt: [2.55, 6.1, 0] },
  'follower-near': { pos: [-1.7, 7.3, 3.2], tgt: [1.0, 6.0, 0.3] },
  'thread-near': { pos: [-1.6, 7.0, 2.5], tgt: [0.15, 6.0, 0] },
  'profile-near': { pos: [5.6, 9.6, 5.0], tgt: [7.6, 9.2, 1.4] },
  'panel-near': { pos: [2.4, 8.2, 5.0], tgt: [4.3, 8.3, 1.6] },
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
    if (key === 'follower') v.set(carriage.position.x + 0.62, CTR_Y + 1.15, 0.7);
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
  { q: 'M30×2 中的「2」表示？', opts: ['普通三角螺纹，导程 2mm（单线导程=螺距）', '牙型角 2°', '螺纹长度 2mm', '2 圈螺纹'], correct: 0, why: '米制普通螺纹标记 M大径×导程：M30×2 即大径 30、导程 2mm——单线螺纹导程等于螺距，工件每转刀尖走 2mm（本页第 4 章 G32 F 字段联动）。' },
  { q: '普通三角螺纹的牙型角是？', opts: ['60°（等腰三角牙型）', '55°', '30°', '90°'], correct: 0, why: '米制普通螺纹牙型为 60° 等腰三角形（英制惠氏 55°）——右侧牙型放大视图的 V 形牙即按 60° 绘制，螺纹刀刀尖角必须与之匹配。' },
  { q: 'M30×2 的牙深（每侧切深总量）约为？', opts: ['0.61×P≈1.22mm，分数刀递减切完', '一刀 2mm 切到位', '0.1mm 一刀到位', '与导程无关'], correct: 0, why: '牙深 h≈0.61P（P=2 → 1.22mm），必须分 3~5 刀递减分配：前刀多吃、末刀修光——一刀切 2mm 必崩刀尖（本页第 6 章三档联动）。' },
  { q: 'G32 指令的作用是？', opts: ['螺纹单行程切削（F 指定导程，主轴转一圈刀尖走一个导程）', '外圆粗车循环', '主轴定点停', '返回参考点'], correct: 0, why: 'G32 是螺纹单行程切削指令：F 字段是导程——主轴与 Z 进给严格同步才能车出等距牙纹（本页第 5 章行程时间=行程÷(导程×转速/60)）。' },
  { q: '车螺纹前刀塔停在 1 号外圆刀位就直接跑程序，后果是？', opts: ['外圆刀刀尖宽、无 60° 刀尖角——牙型被推挤崩坏（刀具干涉）', '牙型更光滑', '效率更高没有问题', '只是尺寸略大'], correct: 0, why: '车螺纹必须用 60° 刀尖角的 T03 螺纹刀：外圆刀切入牙槽会把两侧牙面整片挤坏——本页第 7 章双向演示（注入→告警崩牙 / 恢复→正常成形）。' },
  { q: '车螺纹为什么要先切越程槽（φ26×5）？', opts: ['给螺纹刀留退刀空间，防止退刀撞端面/台肩', '为了美观', '减小工件重量', '方便测量'], correct: 0, why: 'G32 行程结束退刀瞬间主轴仍在转，没有越程槽刀尖会撞上台肩——本页程序 N130 先切 φ26×5 槽再走 G32（槽径应小于螺纹小径）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '导程、牙型角、走刀分配与 G32 的要点都掌握了，可以独立车螺纹了。' : '回看第 4/6 章：导程联动与切深递减分配是车螺纹的命门。'}</p></div>`;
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
    <div class="ev-title">程序运行评价 · 螺纹轴 φ30 + M30×2 全工序</div>
    <div class="ev-row"><span>成形直径</span><b>φ${ev.dia} mm</b></div>
    <div class="ev-row"><span>估算 Ra</span><b>${ev.ra} μm</b></div>
    <div class="ev-row"><span>去除体积</span><b>≈ ${(ev.vol / 1000).toFixed(1)} cm³</b></div>
    <div class="ev-row"><span>螺纹段</span><b>M45 × 导程 ${P.pitch}（三刀）</b></div>
    <div class="ev-note">φ30 贯通 360mm；越程槽 φ26×5；M30×2 螺纹 ${P.pn} 刀（末刀 X${threadTargets()[P.pn - 1]}）。顶尖支承状态决定有无鼓形。</div>`;
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '螺纹轴加工与机床安全',
  cam: { pos: [-8, 10.5, 27], tgt: [-1, 5.8, 0] },
  lesson: `<p>本页加工对象：<b>φ32×400 螺纹轴</b>——粗精车外圆至 φ30，切 φ26×5 越程槽，右端车 <b>M30×2 普通三角螺纹</b>（粗牙普通螺纹，导程 2mm）。</p>
<ul><li>普通三角螺纹<b>牙型角 60°</b>，牙深 h≈0.61P（P=2 即 1.22mm）</li>
<li>机床安全链：<b>上电→回零→关防护门→自动方式</b>才能启动程序</li></ul>
<p>右侧立板是<b>螺纹牙型放大视图</b>：随走刀进度实时显示牙型成形。点击部件看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认机床与工件，点击部件看说明；右侧立板即牙型放大视图'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看牙型放大视图', () => { flyTo(VIEW_CAMS['profile-near'].pos, VIEW_CAMS['profile-near'].tgt); setPicked('threadpanel'); }));
  },
  hud(box) {
    const c = hudCard([
      ['螺纹规格', 'tp', 'M30 × 2'],
      ['牙型角', 'ta', '60°'],
      ['牙深', 'td', `${(0.61 * P.pitch).toFixed(2)} mm`],
      ['走刀次数', 'pn', `${P.pn} 刀`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '操作面板与一夹一顶装夹',
  cam: { pos: [16, 9, 17], tgt: [-1, 6, 0] },
  lesson: `<p>车螺纹前必须完成两件事：<b>装夹到位</b>与<b>上电回零</b>。</p>
<ul><li><b>一夹一顶</b>：卡盘夹左端 + 尾座顶尖顶右端中心孔——400mm 长轴两点支承，刚性大幅提高</li>
<li><b>面板链路</b>：电源 → 回参考点（建坐标系）→ 关防护门 → 自动方式 → 循环启动</li></ul>
<p>跳过回零直接对刀 = 工件坐标错位告警；运行中开门 = 立即告警。</p>`,
  mount(c) {
    c.appendChild(mkBtn('电源上电', () => panelAction('power')));
    c.appendChild(mkBtn('回参考点', () => panelAction('home')));
    c.appendChild(mkBtn('关/开防护门', () => panelAction('door')));
    c.appendChild(mkBtn('⚠ 跳过回零（分支演示）', () => panelAction('skip-home')));
    c.appendChild(mkBtn('顶尖顶紧/松开', () => (sim.centerEngaged ? releaseCenter() : engageCenter())));
    c.appendChild(mkHint('先上电再回零；顶紧顶尖看刚性提示'));
  },
  hud(box) {
    const c = hudCard([
      ['电源', 'pw', sim.powered ? '开' : '关'],
      ['回零', 'hm', sim.homed ? '已回' : '未回'],
      ['防护门', 'dr', sim.doorClosed ? '关' : '开'],
      ['顶尖', 'ct', sim.centerEngaged ? '顶紧' : '松'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pw.innerHTML = sim.powered ? '<span class="ev-good">开</span>' : '关';
    c.hm.innerHTML = sim.homed ? '<span class="ev-good">已回</span>' : '<span class="ev-bad">未回</span>';
    c.dr.innerHTML = sim.doorClosed ? '<span class="ev-good">关</span>' : '<span class="ev-bad">开</span>';
    c.ct.innerHTML = sim.centerEngaged ? '<span class="ev-good">顶紧</span>' : '松';
  },
});

CHAPTERS.push({
  title: '螺纹几何与牙型放大视图（核心）',
  cam: { pos: [4.2, 10.2, 9.5], tgt: [6.2, 8.6, 1.4] },
  lesson: `<p><b>M30×2 怎么读</b>：M=米制普通三角螺纹，30=大径（公称直径 mm），2=<b>导程</b>（单线螺纹导程=螺距，mm）。</p>
<ul><li><b>牙型角 60°</b>：牙型是等腰三角形（右侧放大视图可见）</li>
<li><b>牙深 h ≈ 0.61P</b>：P=2 → h≈1.22mm（车掉 1.22mm 半径深）</li>
<li><b>小径</b> ≈ 大径 − 2h ≈ 27.6mm</li></ul>
<p class="hl">看右侧立板：切深进度条越走越深，V 形牙逐渐成形——导程滑块联动牙距。</p>`,
  mount(c) {
    c.appendChild(mkChips(PITCHES.map((v) => [v, `导程 ${v}mm`]), P.pitch, (k) => { P.pitch = k; PROGRAM = mkThreadProgram(); paintProfilePanel(0); }));
    c.appendChild(mkBtn('看牙型特写', () => { flyTo(VIEW_CAMS['profile-near'].pos, VIEW_CAMS['profile-near'].tgt); setPicked('threadpanel'); }));
    c.appendChild(mkBtn('看螺纹段特写', () => { flyTo(VIEW_CAMS['thread-near'].pos, VIEW_CAMS['thread-near'].tgt); setPicked('workpiece'); }));
    c.appendChild(mkHint('切导程滑块：面板牙距与 G32 程序 F 字段同步变化'));
  },
  hud(box) {
    const c = hudCard([
      ['导程', 'pt', `${P.pitch.toFixed(1)} mm`],
      ['牙深', 'td', `${(0.61 * P.pitch).toFixed(2)} mm`],
      ['小径', 'mi', `${(30 - 2 * 0.61 * P.pitch).toFixed(1)} mm`],
      ['G32 行程时间', 'tt', `${calcThreadTime().toFixed(1)} s`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pt.textContent = `${P.pitch.toFixed(1)} mm`;
    c.td.textContent = `${(0.61 * P.pitch).toFixed(2)} mm`;
    c.mi.textContent = `${(30 - 2 * 0.61 * P.pitch).toFixed(1)} mm`;
    c.tt.textContent = `${calcThreadTime().toFixed(1)} s`;
  },
});

CHAPTERS.push({
  title: '程序结构与 G32 螺纹指令',
  cam: { pos: [2.4, 8.2, 5.0], tgt: [4.3, 8.3, 1.6] },
  lesson: `<p>螺纹轴程序 <b>O0003 共 ${PROGRAM.length} 行</b>：外圆粗精车 → 切越程槽 → <b>G32 螺纹 × ${P.pn} 刀</b>。</p>
<ul><li><b>G32 Z-6. F2.</b>：螺纹单行程切削——F 字段就是<b>导程</b>（单线导程=螺距）</li>
<li>每刀三段节奏：<b>径向进刀（X 到切深）→ 轴向走丝（Z 行程）→ 径向退刀返回</b></li>
<li>行程时间 = 行程 38mm ÷（导程×转速/60）——导程联动走刀速度</li></ul>
<p>程序运行前：上电→回零→关门→自动→循环启动。</p>`,
  mount(c) {
    c.appendChild(mkHint(`程序 ${PROGRAM.length} 行，其中 G32 螺纹行程 ${P.pn} 段——走刀次数章可改`));
    c.appendChild(mkBtn('▶ 自动运行完整程序', () => { autoPrep(); startProgram(); }, true));
    c.appendChild(mkBtn('■ 进给保持/停止', () => stopProgram()));
    c.appendChild(mkHint('看牙型面板走刀进度逐刀推进——LCD 显示当前程序段'));
  },
  hud(box) {
    const c = hudCard([
      ['程序行数', 'lc', `${PROGRAM.length} 行`],
      ['G32 段数', 'tg', `${P.pn} 段`],
      ['当前段', 'cur', sim.progIdx >= 0 ? PROGRAM[sim.progIdx].n : '—'],
      ['运行', 'rn', sim.running ? '运行中' : '停止'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lc.textContent = `${PROGRAM.length} 行`;
    c.tg.textContent = `${P.pn} 段`;
    c.cur.textContent = sim.progIdx >= 0 ? PROGRAM[sim.progIdx].n : '—';
    c.rn.innerHTML = sim.running ? '<span class="ev-good">运行中</span>' : '停止';
  },
});

CHAPTERS.push({
  title: '走刀次数与切深分配（核心联动）',
  cam: { pos: [4.2, 10.2, 9.5], tgt: [6.2, 8.6, 1.4] },
  lesson: `<p>牙深 1.22mm 不能一刀切完——<b>切深递减分配</b>：前刀多吃、后刀修光。走刀次数越多，每刀切深越小、牙型越光洁、刀尖越不易崩。</p>
<ul><li><b>3 刀</b>：0.61 / 0.37 / 0.24mm——效率高，末刀仍偏重</li>
<li><b>4 刀</b>：0.51 / 0.33 / 0.22 / 0.16mm（本页默认）</li>
<li><b>5 刀</b>：0.41 / 0.29 / 0.23 / 0.16 / 0.12mm——牙型最光洁</li></ul>
<p class="hl">切换走刀次数：程序行数、每刀切深、牙型面板进度全部联动。</p>`,
  mount(c) {
    c.appendChild(mkChips(PNS.map((v) => [v, `${v} 刀`]), P.pn, (k) => {
      if (sim.running) { toast('程序运行中禁止改走刀次数，先停止', 'warn'); return; }
      P.pn = k; PROGRAM = mkThreadProgram(); paintProfilePanel(0);
      toast(`走刀次数 ${k}：程序重建为 ${PROGRAM.length} 行，G32 ${k} 段`, 'ok');
    }));
    const xs = threadTargets();
    c.appendChild(mkHint(`各刀进给线 X：${xs.join(' → ')}（直径值，末刀≈小径 27.6）`));
    c.appendChild(mkBtn('▶ 运行看牙型逐刀成形', () => { autoPrep(); startProgram(); }, true));
    c.appendChild(mkBtn('看牙型特写', () => { flyTo(VIEW_CAMS['profile-near'].pos, VIEW_CAMS['profile-near'].tgt); setPicked('threadpanel'); }));
  },
  hud(box) {
    const c = hudCard([
      ['走刀次数', 'pn', `${P.pn} 刀`],
      ['每刀切深', 'pc', `${(THREAD_DEPTH / P.pn).toFixed(2)} mm（均）`],
      ['末刀进给', 'lx', `X${threadTargets()[P.pn - 1]}`],
      ['程序行数', 'lc', `${PROGRAM.length} 行`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pn.textContent = `${P.pn} 刀`;
    c.pc.textContent = `${(THREAD_DEPTH / P.pn).toFixed(2)} mm（均）`;
    c.lx.textContent = `X${threadTargets()[P.pn - 1]}`;
    c.lc.textContent = `${PROGRAM.length} 行`;
  },
});

CHAPTERS.push({
  title: '仿真加工与刀具干涉分支（双向）',
  cam: { pos: [-4.6, 8.6, 12.5], tgt: [0.2, 6.0, 0] },
  lesson: `<p><b>完整仿真</b>：上电→回零→关门→自动→循环启动——外圆→切槽→G32 走刀，牙型面板逐刀成形。</p>
<p><b>分支：未装螺纹刀切螺纹</b>——刀塔停在 1 号外圆刀位就直接跑螺纹程序：外圆刀刀尖宽、没有 60° 刀尖角，<span class="hl">牙型被整片推挤崩坏（干涉告警）</span>。车螺纹前必须确认 <b>T03 螺纹刀</b> 在位。</p>
<p class="hl">双向练习：注入「未装螺纹刀」跑程序 → 干涉告警+牙型乱纹；恢复装刀 → 重跑牙型正常成形。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先试「注入未装螺纹刀」跑程序看干涉，再恢复 T03 重跑对比。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：未装螺纹刀（刀塔停 1 号位）', () => { P.wrongTool = true; sim.wrongToolHit = false; toast('已注入：刀塔停在 1 号外圆刀位——直接跑程序试试', 'warn', 3600); }, true));
    c.appendChild(mkBtn('↺ 恢复：装好 T03 螺纹刀', () => { P.wrongTool = false; sim.wrongToolHit = false; clearAlarm(); paintProfilePanel(0); resetWorkpiece(true); toast('已恢复：T03 螺纹刀在位，牙型面板复位', 'ok'); }));
    c.appendChild(mkBtn('▶ 运行程序', () => { autoPrep(); startProgram(); }, true));
    c.appendChild(mkBtn('看牙型面板', () => { flyTo(VIEW_CAMS['profile-near'].pos, VIEW_CAMS['profile-near'].tgt); setPicked('threadpanel'); }));
    c.appendChild(mkHint('对比两轮运行：牙型面板最后一行字与牙型形状就是判据'));
  },
  hud(box) {
    const c = hudCard([
      ['刀位错误', 'wt', P.wrongTool ? '注入' : '正常'],
      ['干涉命中', 'wh', sim.wrongToolHit ? '已发生' : '未发生'],
      ['告警', 'al', sim.alarm ? '有' : '无'],
      ['走刀', 'pn', `${P.pn} 刀`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.wt.innerHTML = P.wrongTool ? '<span class="ev-bad">注入（1 号位）</span>' : '<span class="ev-good">T03 在位</span>';
    c.wh.innerHTML = sim.wrongToolHit ? '<span class="ev-bad">已发生</span>' : '未发生';
    c.al.innerHTML = sim.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
    c.pn.textContent = `${P.pn} 刀`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-8, 11, 28], tgt: [-1, 5.8, 0] },
  lesson: `<p>车螺纹安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>装夹后<b>卡盘扳手立即取下</b>，方可启动主轴</div>
<div>车螺纹<b>先确认 T03 螺纹刀在位</b>，禁用外圆刀切牙</div>
<div>一夹一顶<b>顶尖顶紧</b>再走刀，防让刀弯曲甩料</div>
<div>程序运行中<b>禁止开防护门</b></div>
<div>螺纹末端<b>先切越程槽</b>，防止退刀撞端面</div>
<div>切深<b>递减分配</b>，末刀光刀防崩刀尖</div>
<div>测量前<b>主轴停转</b>，禁止运转量尺寸</div>
<div>清理铁屑用<b>钩刷</b>，禁止手拨</div>
<div>导程 F 字段<b>与图纸核对</b>，防导程错车废件</div>
<div>异响/让刀立即<b>进给保持</b>，排查后再续</div>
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

function demoCut() {
  if (sim.running) return;
  sim.spinning = true;
  sim.fromX = 31; sim.fromZ = 2;
  sim.toX = 30.5; sim.toZ = -60;
  sim.progDur = THREE.MathUtils.clamp(Math.abs(sim.toZ - sim.fromZ) / ((P.F || 0.25) * Math.max(P.S, 200) / 60) * 6, 0.8, 3);
  sim.progT = 0; sim.activeF = P.F; sim.activeKind = 'cut';
  sim.running = true;
  sim.progIdx = -1;
  sim.demoMode = true;
  checkLimits();
  toast(`试切一刀：F=${P.F.toFixed(2)} ap=${P.ap}——观察进刀纹与 Ra 读数`, 'ok', 3600);
}
function demoThread() {
  if (sim.running) return;
  sim.spinning = true;
  sim.threadPass = P.pn;
  const xs = threadTargets();
  sim.fromX = 32; sim.fromZ = THREAD_Z0 + 4;
  sim.toX = xs[xs.length - 1]; sim.toZ = THREAD_Z1;
  sim.progDur = THREE.MathUtils.clamp(calcThreadTime() * 0.25, 0.55, 2.2);
  sim.progT = 0; sim.activeF = P.pitch; sim.activeKind = 'thread';
  sim.running = true;
  sim.progIdx = PROGRAM.findIndex((L) => L.thread === 1); // 挂在第一条 G32 行（演示模式）
  sim.demoMode = true;
  if (!P.wrongTool) paintProfilePanel(P.pn);
  toast(`G32 螺纹单行程演示：导程 ${P.pitch} mm——观察牙纹间距变化`, 'ok', 3600);
}
function checkLimits() {
  if (overSpeed()) setAlarm(`切削速度 ${calcV(STOCK_R * 2).toFixed(0)} m/min 超限（细长轴工况 ≤130），易引发振动与让刀`);
  else if (overLoad(Math.max(20, (STOCK_R - P.ap) * 2))) setAlarm(`估算功率 ${calcP(45).toFixed(2)} kW 超电机 70% 额定，存在闷车风险`);
  else clearAlarm();
}
function autoPrep() {
  if (!sim.powered) panelAction('power');
  panelAction('home');
  panelAction('mode-auto');
  if (!sim.doorClosed) panelAction('door');
  toast('开机准备就绪：上电→回零→自动→门已关', 'ok');
}
function refreshLcd() {
  const lcd = $('gjLcd');
  if (!lcd) return;
  const runLine = sim.progIdx >= 0 ? PROGRAM[sim.progIdx].n : '0000';
  lcd.innerHTML = sim.alarm
    ? `<b>ALM</b> ${sim.alarm.slice(0, 26)}\n方式:${sim.mode}  门:${sim.doorClosed ? '关' : '开'}  顶尖:${sim.centerEngaged ? '顶紧' : '松'}`
    : `X ${sim.tipX.toFixed(3)}   Z ${sim.tipZ.toFixed(3)}\n方式:${sim.mode}  门:${sim.doorClosed ? '关' : '开'}  顶尖:${sim.centerEngaged ? '顶紧' : '松'}  <b>${runLine}</b>`;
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
    const key = 'edulab-gjclt-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tailstock-near', 'follower-near', 'thread-near', 'profile-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  sim.spinAngle = 0.65;
  // 预置成形螺纹轴：φ30 贯通 + 退刀槽 + 螺纹满刀（供仿真/联动章与特写截图）
  const presetShaft = () => {
    for (let k = 0; k <= 180; k++) WP.r[k] = 15;
    for (let k = 3; k <= 22; k++) WP.r[k] = 13.8;
    for (let k = 24; k <= 28; k++) WP.r[k] = 13;
    WP.cutLen = 360; WP.faced = true;
    paintStockSurface();
    paintRegion(0, 180, { f: 0.15, vFactor: 0.85, vib: false });
    paintGrooveRegion(24, 28);
    paintThreadRegion(3, 22, { pass: P.pn, pitch: P.pitch });
    paintFace('fresh');
    rebuildWork();
    paintProfilePanel(P.pn);
  };
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 3) { // 牙型/程序/走刀/分支章：预置成形件 + 顶尖顶紧
      presetShaft();
      sim.centerEngaged = true; sim.tailX = 2.55;
      if (tailstock) tailstock.position.x = 2.55;
    }
    if (i === 2) { P.pitch = 1.5; PROGRAM = mkThreadProgram(); presetShaft(); paintProfilePanel(2); } // 牙型章 ch3：小导程+半成形态
    if (i === 3) { P.pitch = 2; PROGRAM = mkThreadProgram(); presetShaft(); paintProfilePanel(P.pn); } // 程序章 ch4：满刀态
    if (i === 4) { P.pn = 5; PROGRAM = mkThreadProgram(); presetShaft(); paintProfilePanel(3); }       // 走刀章 ch5：5 刀中段态
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    if (SHOT === 'tailstock-near' || SHOT === 'follower-near' || SHOT === 'thread-near' || SHOT === 'profile-near') {
      presetShaft();
      sim.centerEngaged = true; sim.tailX = 2.55;
      if (tailstock) tailstock.position.x = 2.55;
    }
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
  window.__gjCncLatheThread.ready = true;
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
          if (sim.activeKind === 'thread') {
            paintThreadRegion(i0, i1, { pass: sim.threadPass || 1, pitch: P.pitch });
          } else {
            const v = calcV((STOCK_R - P.ap) * 2);
            const vFactor = THREE.MathUtils.clamp(1.1 - Math.abs(v - 110) / 260, 0.25, 1);
            paintRegion(i0, i1, { f: sim.activeF || P.F, vFactor, vib: P.ap > 2.6 || !sim.centerEngaged });
          }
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
        if (sim.activeKind === 'thread') toast(`G32 单行程完成：导程 ${P.pitch} mm，理论行程 ${calcThreadTime().toFixed(1)} s`, 'ok', 3800);
        else if (sim.demoEval) { toast(`试切完成：Ra≈${calcRa().toFixed(2)} μm（F=${P.F.toFixed(2)}）`, 'ok', 3800); sim.demoEval = false; }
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
  carriage.position.x = THREE.MathUtils.clamp(zToX(sim.tipZ), -4.2, 3.95);
  toolArm.position.set(carriage.position.x, CTR_Y, 0);
  const rTipU = Math.min(rTipMm * U, 0.42);
  toolHolder.position.z = -0.45 - rTipU;
  toolBit.position.z = -rTipU;
  sim.tipPlunge = THREE.MathUtils.clamp((STOCK_R - rTipMm) * U, -0.06, 0.3);
  // 尾座顶尖支承（本变体）：顶紧前移 / 松开退回 的平滑过渡
  if (tailstock) tailstock.position.x += (sim.tailX - tailstock.position.x) * Math.min(1, dt * 5);
  // 鼓形可视化：未顶紧且正在切削（或讲解章）→ 中段鼓包可见
  if (bulgeMesh) {
    const chNow = CHAPTERS[currentCh];
    bulgeMesh.visible = !sim.centerEngaged && ((sim.running && !sim.demoMode) || !!(chNow && chNow.showBulge));
  }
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

window.__gjCncLatheThread = {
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
  engageCenter, releaseCenter,
  setParams(o) { Object.assign(P, o); },
  runProgram: () => { if (!sim.powered) panelAction('power'); panelAction('home'); panelAction('mode-auto'); startProgram(); },
  stopProgram,
  turretIndex,
  demoCut,
  demoThread,
  setPn: (v) => { if (sim.running) return; P.pn = v; PROGRAM = mkThreadProgram(); paintProfilePanel(0); },
  setToolWrong: (v) => { P.wrongTool = !!v; if (!v) { sim.wrongToolHit = false; clearAlarm(); paintProfilePanel(0); } },
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      powered: sim.powered, mode: sim.mode, doorClosed: sim.doorClosed, homed: sim.homed,
      alarm: sim.alarm, running: sim.running, progIdx: sim.progIdx,
      turretIdx: sim.turretIdx, spinning: sim.spinning,
      centerEngaged: sim.centerEngaged,
      S: P.S, F: P.F, ap: P.ap, pitch: P.pitch, wear: P.wear, pn: P.pn, wrongTool: P.wrongTool,
      v: +calcV(Math.max(20, (STOCK_R - P.ap) * 2)).toFixed(1),
      ra: +calcRa().toFixed(2),
      pw: +calcP(Math.max(20, (STOCK_R - P.ap) * 2)).toFixed(2),
      tOne: +calcTone(360).toFixed(1),
      threadSec: +calcThreadTime().toFixed(1),
      dia: +(30 + P.wear * 2).toFixed(2),
      progLines: PROGRAM.length,
      cutLen: WP.cutLen, faced: WP.faced, rAct: +(WP.r[30] * 2).toFixed(2),
      grooveDone: WP.r[26] < 14.5,
      threadDone: WP.r[10] < 14,
      wrongToolHit: sim.wrongToolHit,
      bulgeVisible: bulgeMesh ? bulgeMesh.visible : false,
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
  buildProfilePanel();
  stockBuild();
  ensureSurfaceTex();
  resetWorkpiece(true);
  buildBulge();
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
  window.__gjCncLatheThread.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cnc-lathe-thread] boot failed:', err);
}
