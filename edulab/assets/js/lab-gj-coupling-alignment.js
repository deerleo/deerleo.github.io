/* EduLab · 工匠学院 lab-gj-coupling-alignment.js — 联轴器对中三维互动实训（离心泵检修情境·装配钳工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由减速器装配版复制改编（GJ-04 批）。
   培训依据：《装配钳工国家职业技能标准》（2009 年修订）职业编码 6-31-01-02（人社部颁布）。
     依据引用口径：只标标准名称与职业编码，不落具体条目号；知识点对应「设备安装与调整（找正）/ 零件清洗与防护 /
     部件和整机装配 / 装配质量检验（试运转）」层级，不编造条目号；
     术语（联轴器/径向偏差/轴向偏差/百分表/磁力表座/垫片/找正/试运转）与标准用词一致。
   教学核心：泵-电机联轴器双表测法（径向表+轴向表）——角度偏差/平行偏差两种误差源辨识；
     地脚垫片调整量（0.1mm 级）→ 电机姿态 + 百分表指针 + 对中判定实时联动；
     对中流程排序练习（初检→装表→测读→计算→调整→复测，跳步拦截+正确全流程双向断言）。
   教学参数：对中合格判据 径向偏差 ≤0.05mm 且 轴向偏差 ≤0.05mm（通用机械安装验收教学口径）；
     初始误差 平行偏差 0.60mm + 角度偏差 0.40mm，前/后地脚垫片各 0~2.0mm（step 0.1mm）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 联轴器对中基准（教学口径，mm）
const SPEC = {
  nPump: 1450,             // 泵额定转速 r/min
  errOffset0: 0.60,        // 初始平行偏差 mm（电机整体偏低）
  errAngle0: 0.40,         // 初始角度偏差 mm（前后脚高度差折算）
  tolOk: 0.05,             // 对中合格判据：径向/轴向偏差均 ≤0.05mm
  footGap: 420,            // 电机前后地脚间距 mm（垫片杠杆折算用）
};

// 对中流程排序练习（工单模板落点）：正确顺序即数组顺序
const SORT_STEPS = [
  { key: 'initial', name: '① 初检清理', reason: '联轴器未清洁、未初测间隙就装表，读数会被污物与轴向窜动干扰' },
  { key: 'mount',   name: '② 装表（磁力表座+双表）', reason: '未装百分表就谈不上测读——径向表测外圆、轴向表测端面，先装表才能取数' },
  { key: 'measure', name: '③ 测读（两轴同步转 0/90/180/270°）', reason: '表未装好就转动读数，数据不可信；未测读就调整等于盲调' },
  { key: 'calc',    name: '④ 计算偏差与垫片量', reason: '没有测读数据就无法计算偏差——盲目加减垫片会越调越偏' },
  { key: 'adjust',  name: '⑤ 调整（松地脚→加减垫片→预紧）', reason: '调整量没算出来就松地脚，电机姿态失去参照，复测必然反复' },
  { key: 'recheck', name: '⑥ 复测确认（≤0.05mm）', reason: '调整后不复测就交付，对中结果未经确认——验收必须以复测读数为准' },
];

// 用户参数（跨章共享；重置复位）：前/后地脚垫片厚度（mm）
const P = { shimF: 0, shimB: 0 };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 减速器。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x131920, 48, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(14, 11, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.4;
  controls.maxDistance = 90;
  controls.target.set(0, 6.5, 0);

  const hemi = new THREE.HemisphereLight(0xe0eaf2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -28; keyLight.shadow.camera.right = 28;
  keyLight.shadow.camera.top = 26; keyLight.shadow.camera.bottom = -26;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 90;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 60, 50, 2);
  topl.position.set(0, 18, 8);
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
  cast: () => new THREE.MeshPhysicalMaterial({ color: 0x6f8a7c, roughness: 0.6, metalness: 0.15, clearcoat: 0.3, clearcoatRoughness: 0.35, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), // 箱体铸件（剖视 ghost，减淡便于读内部）
  castHi: () => new THREE.MeshPhysicalMaterial({ color: 0x7c9a8c, roughness: 0.5, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.28, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  steel: () => stdMat(0xb9bfc6, 0.3, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  pinion: () => stdMat(0xc7a24e, 0.34, 0.7),   // 主动齿轮（合金钢发黄）
  gearBig: () => stdMat(0x3e5a72, 0.5, 0.55),  // 从动齿轮（暗蓝降饱和）
  bearing: () => stdMat(0x9aa2ab, 0.28, 0.88),
  rubberSeal: () => stdMat(0x2c3238, 0.85, 0.05),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),   // 油标/放油塞黄铜件
  bench: () => stdMat(0x51575e, 0.72, 0.25),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  wood: () => stdMat(0x8a6a44, 0.7, 0.05),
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'baseplate', name: '共同底座', anchor: [0, 2.0, 0], desc: '泵-电机共用槽钢底座，地脚螺栓固定基础；两台设备的安装基准，底座水平是对中的前提。' },
  { key: 'pumpbody', name: '离心泵泵体', anchor: [-5.6, 4.6, 0], desc: '单级离心泵蜗壳：叶轮装泵轴上，检修任务是把泵侧半联轴器作为对中基准（泵已固定不动）。' },
  { key: 'pumpcoupling', name: '泵侧半联轴器（基准节）', anchor: [-3.1, 5.4, 0], desc: '对中基准：径向表测它对电机半节外圆的偏差、轴向表测端面偏差。泵侧已定位锁紧，不可调整。' },
  { key: 'motor', name: '驱动电机', anchor: [5.6, 5.6, 0], desc: '被调整设备：前后地脚加减垫片改变姿态。对中不良的电机运行时振动大、轴承寿命骤减。' },
  { key: 'motorcoupling', name: '电机侧半联轴器（被测节）', anchor: [3.1, 5.4, 0], desc: '百分表触头抵在这半节的外圆与端面上；其位置反映电机姿态——垫片一变读数立即变。' },
  { key: 'dialR', name: '径向百分表', anchor: [3.1, 7.2, 1.3], desc: '测径向偏差：触头垂直抵电机半联轴器外圆顶点，读数反映两轴线的平行偏移量。' },
  { key: 'dialA', name: '轴向百分表', anchor: [3.4, 6.3, 1.6], desc: '测轴向偏差：触头抵半联轴器端面，读数反映两轴线的角度（张口）偏差。' },
  { key: 'magbase', name: '磁力表座', anchor: [-2.2, 6.6, 1.4], desc: '磁座吸附在泵侧轴节上搭桥架表，表架刚性影响读数稳定——装表要避开联轴器旋转甩出方向。' },
  { key: 'shim', name: '地脚垫片组', anchor: [5.2, 3.1, 1.6], desc: '0.1~2.0mm 不锈钢垫片垫进电机地脚：先垫平行的整体抬高、再垫角度的前后脚差——两滑块联动。' },
  { key: 'feeler', name: '塞尺', anchor: [13.4, 2.5, -1.6], desc: '初检联轴器端面间隙与地脚贴合度的量具，薄片组合按需抽取。' },
  { key: 'wrench', name: '活动扳手', anchor: [11.8, 2.7, 2.4], desc: '松紧电机地脚螺栓用；垫片调整后按对角顺序分次预紧再复紧。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 沙盘建模 ============================== */

const machine = new THREE.Group();  // 地台/工具（不参与爆炸）
const rig = new THREE.Group();      // 泵-电机机组（参与姿态调整）
const AX_Y = 5.4;                   // 轴心线高度（单位）
const PUMP_X = -5.6, MOT_X = 5.6;   // 泵/电机轴心 x
let motorGroup, motorCoupling, pumpCoupling;
let dialRPtr, dialAPtr, dialRGroup, dialAGroup;
let shimStackF, shimStackB;         // 垫片可视堆叠
let couplBolts;                     // 联轴器连接螺栓
const EXPLODE = [];
let explodeK = 1, explodeTarget = 1;

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}
function registerExplode(obj, dir) {
  EXPLODE.push({ obj, base: obj.position.clone(), dir: new THREE.Vector3(...dir) });
}

/* 地面 + 检修平台 */
function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(52, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -5; i <= 5; i++) {
    lines.push([box(0.04, 0.01, 22), i * 2.8, 0.02, 2]);
    lines.push([box(30, 0.01, 0.04), 0, 0.02, i * 2.2 + 2]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.32 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}
function benchBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(box(27, 1.0, 13), CM.bench(), { p: [2, 0.5, 0], cast: true, recv: true }));
  g.add(bakedMesh([
    [box(27.2, 0.14, 13.2), 2, 1.06, 0],
  ], CM.steelDark()));
  machine.add(g);
}

/* 共同底座（槽钢 + 地脚螺栓）+ 泵体 + 电机 + 双半联轴器 + 百分表 */
function unitBuild() {
  // 共同底座
  const bp = partGroup(rig, 'baseplate');
  bp.add(mesh(box(16.5, 0.9, 4.6), CM.steelDark(), { p: [0, 1.55, 0], cast: true, recv: true }));
  bp.add(bakedMesh([
    [box(16.7, 0.16, 4.8), 0, 2.06, 0],
    [cyl(0.16, 0.16, 0.5, 12), -7.2, 2.4, 1.8, Math.PI / 2, 0, 0],
    [cyl(0.16, 0.16, 0.5, 12), 7.2, 2.4, 1.8, Math.PI / 2, 0, 0],
    [cyl(0.16, 0.16, 0.5, 12), -7.2, 2.4, -1.8, Math.PI / 2, 0, 0],
    [cyl(0.16, 0.16, 0.5, 12), 7.2, 2.4, -1.8, Math.PI / 2, 0, 0],
  ], CM.steel()));
  registerExplode(bp, [0, 0, 0]);

  /* 离心泵（泵侧固定）：蜗壳 + 进出口管 + 泵轴 + 半联轴器 A（基准） */
  const pump = partGroup(rig, 'pumpbody');
  pump.add(mesh(box(4.6, 1.0, 3.4), CM.steelDark(), { p: [PUMP_X - 1.2, 2.6, 0], cast: true })); // 泵脚座
  pump.add(mesh(cyl(2.3, 2.6, 2.8, 36), CM.handle(), { p: [PUMP_X - 0.6, AX_Y - 0.2, 0], cast: true })); // 蜗壳（红棕漆）
  pump.add(mesh(cyl(0.85, 0.85, 2.2, 24), CM.steel(), { p: [PUMP_X - 0.6, AX_Y + 1.6, 0], cast: true })); // 出口管
  pump.add(mesh(cyl(0.75, 0.75, 1.6, 24), CM.steel(), { p: [PUMP_X - 2.6, AX_Y - 1.2, 0], r: [Math.PI / 2, 0, 0], cast: true })); // 入口管
  pump.add(mesh(cyl(0.42, 0.42, 4.6, 22), CM.steel(), { p: [PUMP_X + 0.6, AX_Y, 0], r: [Math.PI / 2, 0, 0], cast: true })); // 泵轴
  // 泵侧半联轴器（基准节，带轮毂凸缘）
  pumpCoupling = new THREE.Group();
  pumpCoupling.name = 'part-pumpcoupling';
  pumpCoupling.add(mesh(cyl(1.5, 1.5, 0.85, 36), CM.steelDark(), { p: [-0.42, 0, 0], r: [Math.PI / 2, 0, 0], cast: true }));
  pumpCoupling.add(bakedMesh([ // 对止口凸环
    [cyl(1.62, 1.62, 0.16, 36), -0.88, 0, 0, Math.PI / 2, 0, 0],
  ], CM.steel()));
  pumpCoupling.add(bakedMesh([ // 螺栓孔座圈（8 孔座暗点）
    [cyl(1.28, 1.28, 0.9, 36, true), -0.42, 0, 0, Math.PI / 2, 0, 0],
  ], CM.bearing()));
  pumpCoupling.position.set(PUMP_X + 2.2, AX_Y, 0);
  pump.add(pumpCoupling);

  /* 驱动电机（被调设备）：壳体+散热筋+接线盒+轴+半联轴器 B+前后地脚 */
  motorGroup = new THREE.Group();
  motorGroup.name = 'part-motor';
  motorGroup.position.set(MOT_X, 0, 0);
  const mb = new THREE.Group(); // 机壳
  mb.add(mesh(cyl(1.9, 1.9, 4.4, 36), stdMat(0x5a6e7e, 0.5, 0.25), { p: [0, AX_Y + 0.3, 0], r: [Math.PI / 2, 0, 0], cast: true })); // 机壳（蓝灰漆）
  const fins = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    fins.push([box(4.2, 0.16, 0.24), Math.cos(a) * 1.92, AX_Y + 0.3, Math.sin(a) * 1.92, 0, 0, 0]);
  }
  mb.add(bakedMesh(fins, CM.steelDark())); // 散热筋（沿电机轴向）
  mb.add(mesh(box(1.3, 0.8, 1.1), CM.steelDark(), { p: [0, AX_Y + 2.2, 0], cast: true })); // 接线盒
  mb.add(mesh(cyl(0.5, 0.5, 0.5, 20), CM.handle(), { p: [0, AX_Y - 1.55, 0], cast: true })); // 轴端风叶罩
  mb.add(mesh(box(3.2, 1.15, 3.6), CM.steelDark(), { p: [0, 3.1, 0], cast: true })); // 机座底脚板（连机壳与地脚）
  motorGroup.add(mb);
  const mshaft = mesh(cyl(0.42, 0.42, 3.2, 20), CM.steel(), { p: [-2.2, AX_Y, 0], r: [Math.PI / 2, 0, 0], cast: true });
  motorGroup.add(mshaft);
  motorCoupling = new THREE.Group();
  motorCoupling.name = 'part-motorcoupling';
  motorCoupling.add(mesh(cyl(1.5, 1.5, 0.85, 36), CM.steelDark(), { p: [0.42, 0, 0], r: [Math.PI / 2, 0, 0], cast: true }));
  motorCoupling.add(bakedMesh([
    [cyl(1.62, 1.62, 0.16, 36), 0.88, 0, 0, Math.PI / 2, 0, 0],
  ], CM.steel()));
  motorCoupling.add(bakedMesh([
    [cyl(1.28, 1.28, 0.9, 36, true), 0.42, 0, 0, Math.PI / 2, 0, 0],
  ], CM.bearing()));
  motorCoupling.position.set(MOT_X - 2.2, AX_Y, 0);
  motorGroup.add(motorCoupling);
  // 前后地脚（带垫片堆叠位）：地脚中心 z=±1.5
  const mkFoot = (zKey) => {
    const f = new THREE.Group();
    f.add(mesh(box(1.6, 0.55, 1.0), CM.steelDark(), { p: [zKey.px, AX_Y - 2.6, zKey.z], cast: true }));
    f.add(mesh(cyl(0.13, 0.13, 0.9, 10), CM.steel(), { p: [zKey.px, AX_Y - 2.9, zKey.z] })); // 地脚螺栓
    return f;
  };
  const footF = mkFoot({ px: 1.4, z: 1.5 });
  const footB = mkFoot({ px: -1.4, z: 1.5 });
  const footF2 = mkFoot({ px: 1.4, z: -1.5 });
  const footB2 = mkFoot({ px: -1.4, z: -1.5 });
  motorGroup.add(footF, footB, footF2, footB2);
  // 垫片可视堆叠（前脚 z=+1.5 一组、后脚 z=+1.5 另一组——前脚 x=+1.4 / 后脚 x=-1.4）
  shimStackF = new THREE.Group();
  shimStackB = new THREE.Group();
  for (const [stk, sx] of [[shimStackF, 1.4], [shimStackB, -1.4]]) {
    const plate = mesh(box(1.3, 0.04, 0.8), CM.brass(), { p: [sx, 2.18, 1.5] });
    stk.add(plate);
    stk.name = 'part-shim';
    motorGroup.add(stk);
  }
  rig.add(motorGroup);
  registerExplode(motorGroup, [0, 0, 0]);
  // 联轴器连接螺栓组（弹性块位）
  couplBolts = partGroup(rig, 'shim'); // 复用 shim key 外的独立视觉
  couplBolts.name = 'part-shim';
  const cbItems = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    cbItems.push([cyl(0.11, 0.11, 1.9, 10), Math.cos(a) * 1.42, AX_Y, Math.sin(a) * 1.42, 0, 0, Math.PI / 2]);
  }
  couplBolts.add(bakedMesh(cbItems, CM.steel()));
  const mid = mesh(cyl(1.32, 1.32, 0.5, 36), CM.rubberSeal(), { p: [3.0, AX_Y, 0], r: [Math.PI / 2, 0, 0] });
  couplBolts.add(mid); // 弹性缓冲块
  registerExplode(couplBolts, [0, 2.4, 0]);

  /* 百分表 ×2 + 磁力表座（搭在泵侧轴节上，触头抵电机半节） */
  const mkDial = (key, dialX, dialY, dialZ, tipX, tipY, tipZ, rotY) => {
    const g = partGroup(rig, key);
    // 磁力表座 + 桥架
    g.add(mesh(box(0.55, 0.75, 0.55), CM.steelDark(), { p: [dialX - 1.9, dialY + 0.6, dialZ], cast: true }));
    g.add(mesh(box(0.1, 0.1, 2.6), CM.steel(), { p: [dialX - 0.6, dialY + 1.15, dialZ], r: [0, rotY, 0], cast: true })); // 表架臂
    // 表体（立式）
    g.add(mesh(cyl(0.55, 0.55, 1.0, 30), CM.steel(), { p: [dialX, dialY, dialZ], cast: true }));
    g.add(mesh(cyl(0.48, 0.48, 0.08, 30), stdMat(0xf0efe6, 0.4, 0.05), { p: [dialX, dialY + 0.52, dialZ] })); // 表盘
    g.add(mesh(cyl(0.06, 0.06, 0.9, 8), CM.steel(), { p: [tipX + (dialX - tipX) * 0.5, dialY - 0.45, tipZ + (dialZ - tipZ) * 0.5] })); // 测杆
    const ptr = mesh(box(0.03, 0.44, 0.03), CM.handle(), { p: [dialX, dialY + 0.72, dialZ] });
    ptr.name = 'ptr';
    g.add(ptr);
    return { g, ptr };
  };
  const R = mkDial('dialR', MOT_X - 2.2 + 1.62 + 0.62, AX_Y + 1.9, 0.35, MOT_X - 2.2 + 1.62, AX_Y + 1.45, 0, Math.PI / 2); // 径向表：触头抵电机半节外圆顶
  dialRGroup = R.g; dialRPtr = R.ptr;
  const A = mkDial('dialA', MOT_X - 2.2 + 1.5, AX_Y + 0.5, 1.62, MOT_X - 2.2 + 0.9, AX_Y + 0.4, 1.55, 0); // 轴向表：触头抵电机半节端面
  dialAGroup = A.g; dialAPtr = A.ptr;
  registerExplode(dialRGroup, [0, 1.2, 0]);
  registerExplode(dialAGroup, [0, 0.8, 0]);

  /* 工具：塞尺 + 活动扳手（工作台右侧） */
  const BY = 1.14;
  const wr = partGroup(machine, 'wrench');
  wr.add(mesh(box(2.4, 0.15, 0.5), CM.steel(), { p: [11.4, BY + 0.08, 2.4], r: [0, 0.4, 0], cast: true }));
  wr.add(mesh(box(0.85, 0.28, 0.6), CM.steel(), { p: [12.55, BY + 0.14, 2.92], r: [0, 0.4, 0] }));
  wr.add(mesh(cyl(0.28, 0.28, 0.32, 20), CM.handle(), { p: [11.75, BY + 0.26, 2.85], r: [0, 0.4, 0] }));
  const fl = partGroup(machine, 'feeler');
  const blades = [];
  for (let i = 0; i < 7; i++) {
    blades.push([box(2.0, 0.012, 0.48), 13.3 + i * 0.014, BY + 0.06 + i * 0.014, -1.6 + i * 0.02, 0, 0.2, 0]);
  }
  fl.add(bakedMesh(blades, CM.steel()));
  fl.add(mesh(box(0.48, 0.28, 0.66), CM.steelDark(), { p: [14.6, BY + 0.14, -1.42], r: [0, 0.2, 0] }));
}

/* 电机姿态联动：垫片 F/B → 抬升 + 前后倾；百分表指针联动 */
function applyMotorPose() {
  // mm → 单位（教学放大 K=0.5：1mm 垫片 → 0.5 单位抬升——可视夸张，读数按 mm 真值）
  const K = 0.5;
  const lift = (P.shimF + P.shimB) / 2 * K;
  const tilt = (P.shimB - P.shimF) / SPEC.footGap; // rad（真实斜率）
  motorGroup.position.set(MOT_X, lift * 0.3, 0); // 视觉抬升（教学夸张）
  motorGroup.rotation.z = tilt * 6;   // 视觉倾斜夸张 6 倍
  // 垫片堆叠可视化：厚度随垫片量增厚
  if (shimStackF) shimStackF.scale.y = 1 + P.shimF * 12;
  if (shimStackB) shimStackB.scale.y = 1 + P.shimB * 12;
}
/* ============================== 状态与参数联动 ============================== */

const state = {
  alarm: null,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按对中流程依次点选步骤（初检 → 装表 → 测读 → 计算 → 调整 → 复测）' },
  press: null,       // {i, t} 转动测读动画相位
  running: false,    // 试运转
  runW: 0,
  cleaned: false,
  errOffset: 0.60,   // 当前平行偏差分量（ch2 演示可切）
  errAngle: 0.40,    // 当前角度偏差分量
  measureOn: false,  // 测读转动
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

// 双表测法对中公式（教学模型，mm）：
//   径向读数 = 平行偏差 − 联轴器端垫片抬升（前脚杠杆近似 1:1）
//   轴向读数 = 角度偏差 −（后脚垫片 − 前脚垫片）（张口由前后脚差消除）
function calcRadial() { return state.errOffset - P.shimF; }
function calcAxial() { return state.errAngle - (P.shimB - P.shimF); }
function alignAlarm() {
  const r = Math.abs(calcRadial()), a = Math.abs(calcAxial());
  if (r > SPEC.tolOk && a > SPEC.tolOk) return `径向偏差 ${r.toFixed(2)}mm、轴向偏差 ${a.toFixed(2)}mm 均超差——先垫平行再消张口`;
  if (r > SPEC.tolOk) return `径向偏差 ${r.toFixed(2)}mm 超差（>0.05）：整体抬高电机地脚消除平行偏差`;
  if (a > SPEC.tolOk) return `轴向偏差 ${a.toFixed(2)}mm 超差（>0.05）：前后脚差垫消除张口（角度偏差）`;
  return null;
}
function alignOk() { return Math.abs(calcRadial()) <= SPEC.tolOk && Math.abs(calcAxial()) <= SPEC.tolOk; }

// 垫片参数 → 电机姿态 + 表指针 + 判定告警
function applyParams() {
  applyMotorPose();
  const w = alignAlarm();
  if (w) setAlarm(w);
  else clearAlarm();
  updateDials();
}
function updateDials() {
  const r = calcRadial(), a = calcAxial();
  if (dialRPtr) dialRPtr.rotation.z = THREE.MathUtils.clamp(r * 5, -2.4, 2.4);
  if (dialAPtr) dialAPtr.rotation.z = THREE.MathUtils.clamp(a * 5, -2.4, 2.4);
}

/* ============================== 装配顺序排序练习（模板） ============================== */

function sortPick(key) {
  const s = state.sort;
  const next = SORT_STEPS[s.progress];
  if (!next) return;
  if (key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${next.name} 完成（${s.progress}/${SORT_STEPS.length}）`;
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      s.msg = alignOk() ? '✓ 对中流程全部正确：复测读数 ≤0.05mm，对中合格，可交验试运转' : '✓ 流程正确，但垫片量未调到位——回第 5 章把读数调进 0.05mm';
      explodeTarget = 0;
      toast('对中全流程正确！初检 → 装表 → 测读 → 计算 → 调整 → 复测', 'ok', 4200);
    } else {
      explodeTarget = 1 - s.progress / SORT_STEPS.length * 0.92;
      toast(`${next.name} 完成`, 'ok', 2200);
    }
  } else {
    const wrong = SORT_STEPS.find((x) => x.key === key);
    s.lastWrong = key;
    s.msg = `✗ 顺序错误：${wrong ? wrong.name : key} 不能放在第 ${s.progress + 1} 步——${wrong ? wrong.reason : ''}。应先做：${next.name}`;
    toast('✗ ' + s.msg, 'warn', 4200);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort = { progress: 0, done: false, lastWrong: null, msg: '按对中流程依次点选步骤（初检 → 装表 → 测读 → 计算 → 调整 → 复测）' };
  explodeTarget = 1;
  refreshSortUI();
}
function refreshSortUI() {
  const boxEl = $('gjSort');
  if (!boxEl) return;
  const s = state.sort;
  boxEl.querySelectorAll('.sort-step').forEach((b) => {
    const key = b.dataset.key;
    const idx = SORT_STEPS.findIndex((x) => x.key === key);
    b.classList.toggle('done', idx < s.progress);
  });
  const msgEl = boxEl.querySelector('.sort-msg');
  if (msgEl) {
    msgEl.textContent = s.msg;
    msgEl.className = 'sort-msg' + (s.lastWrong ? ' bad' : (s.progress > 0 ? ' good' : ''));
  }
  const cnt = boxEl.querySelector('.sort-head b');
  if (cnt) cnt.textContent = `${s.progress}/${SORT_STEPS.length}`;
}

/* ============================== 轴承压装 / 试运转 / 清洗 ============================== */

/* 转动测读：两半联轴器同步转一圈，表指针四方位取数（0/90/180/270°） */
function startMeasure() {
  if (state.measureOn) return;
  state.measureOn = true;
  state.press = { t: 0 };
  toast('转动测读中：两轴同步转动，四方位读表（0°/90°/180°/270°）', 'ok', 3000);
}
function stepPress(dt) {
  const pr = state.press;
  if (!pr) return;
  pr.t += dt;
  pumpCoupling.rotation.x = -pr.t * 2.4;
  motorCoupling.rotation.x = -pr.t * 2.4 + (state.errAngle * 0.5) * Math.sin(pr.t * 2.4); // 角度误差让指针摆动
  dialRPtr.rotation.z = Math.sin(pr.t * 2.4) * 1.2 + calcRadial() * 4;
  dialAPtr.rotation.z = Math.cos(pr.t * 2.4) * 0.9 + calcAxial() * 4;
  if (pr.t >= Math.PI * 2 / 2.4) {
    state.press = null;
    state.measureOn = false;
    pumpCoupling.rotation.x = 0;
    motorCoupling.rotation.x = 0;
    updateDials();
    toast(`测读完成：径向 ${calcRadial().toFixed(2)}mm / 轴向 ${calcAxial().toFixed(2)}mm——进入计算`, 'ok', 3600);
  }
}
function toggleRun() {
  if (!state.running && !state.sort.done) {
    setAlarm('对中流程未完成（排序练习未通过）或偏差未达标，禁止试运转');
    return;
  }
  if (!state.running && !alignOk()) {
    setAlarm(`复测读数超差（径向 ${Math.abs(calcRadial()).toFixed(2)} / 轴向 ${Math.abs(calcAxial()).toFixed(2)}mm），带缺陷试运转会加剧振动磨损`);
    return;
  }
  clearAlarm();
  state.running = !state.running;
  toast(state.running ? `试运转中：泵-电机机组 ${SPEC.nPump} r/min，注意听音测振` : '试运转停止', 'ok');
}
function markClean() {
  state.cleaned = true;
  toast('初检完成：联轴器清洁无毛刺、端面间隙初测均匀、地脚无松动', 'ok', 3600);
}

/* ============================== 爆炸图 ============================== */

function toggleExplode(v) {
  explodeTarget = (v == null) ? (explodeTarget > 0.5 ? 0 : 1) : v;
  toast(explodeTarget > 0.5 ? '爆炸图：零件按装配分离面展开' : '装配态：零件归位', 'ok', 2200);
}
function stepExplode(dt) {
  const d = explodeTarget - explodeK;
  if (Math.abs(d) < 0.001) { explodeK = explodeTarget; return; }
  explodeK += Math.sign(d) * Math.min(Math.abs(d), dt * 1.4);
  applyExplode();
}
function applyExplode() {
  for (const it of EXPLODE) {
    it.obj.position.copy(it.base).addScaledVector(it.dir, explodeK);
  }
  // 百分表/垫片不参与爆炸位移（保持测读位）
  applyMotorPose();
  updateDials();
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
  front: { pos: [13, 10, 18], tgt: [0, 5.6, 0] },
  side: { pos: [20, 9, 2], tgt: [0, 5.8, 0] },
  left: { pos: [-20, 10, 10], tgt: [-4, 5.8, 0] },
  right: { pos: [20, 10, 10], tgt: [4, 5.8, 0] },
  top: { pos: [0, 26, 4], tgt: [0, 4, 0] },
  near: { pos: [3.0, 8.0, 9.5], tgt: [3.0, 5.8, 0] },
  far: { pos: [22, 18, 34], tgt: [2, 5, 0] },
  'coupling-near': { pos: [2.6, 10.8, 5.2], tgt: [3.0, 5.4, 0] },
  'dial-near': { pos: [1.0, 8.6, 5.0], tgt: [3.0, 6.6, 0.8] },
  'shim-near': { pos: [9.5, 5.2, 6.8], tgt: [6.2, 3.4, 1.2] },
  exploded: { pos: [13, 14, 22], tgt: [0, 8, 0] },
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
    const targets = [...rig.children, ...machine.children];
    const hits = raycaster.intersectObjects(targets, true);
    const hit = hits.find((h) => h.object.visible);
    if (!hit) { setPicked(null); return; }
    let o = hit.object, key = null;
    while (o && !key) {
      const m = o.name && o.name.match(/^part-(\w+)$/);
      if (m && m[1] !== 'none') key = m[1];
      o = o.parent;
    }
    setPicked(key);
  });
}
function setPicked(key) {
  if (pickedKey && partByKey[pickedKey]) {
    for (const o of partByKey[pickedKey].objs) {
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0);
      });
    }
  }
  pickedKey = key;
  const card = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20);
      });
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
    if (key === 'motorcoupling') v.set(MOT_X - 2.2, AX_Y + 2.0, 0);
    if (key === 'dialR') v.set(MOT_X - 0.5, AX_Y + 2.4, 0.4);
    if (key === 'dialA') v.set(MOT_X - 0.7, AX_Y + 1.0, 1.6);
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
  { q: '泵-电机联轴器对中不良，机组运行时最直接的后果是？', opts: ['振动加剧、轴承与密封提前损坏', '流量变大', '电机更省电', '没有影响'], correct: 0, why: '两轴线不对中，旋转时产生周期性激振力：振动大、轴承偏载磨损、机械密封泄漏——对中是泵检修的核心工序。' },
  { q: '「平行偏差」和「角度偏差」分别由哪块表读出？', opts: ['径向表读平行、轴向表读角度（张口）', '都由径向表读出', '都由轴向表读出', '靠目测判断'], correct: 0, why: '径向百分表触头抵半联轴器外圆，读数反映两轴心线的平行偏移；轴向表触头抵端面，读数反映两轴的张口（角度偏差）——双表测法一次取两维数据。' },
  { q: '对中合格判据通常是？', opts: ['径向与轴向偏差都 ≤0.05mm', '凭手感盘车轻就行', '两半联轴器完全贴合', '垫片加满就行'], correct: 0, why: '通用机械安装验收教学口径：径向偏差与轴向偏差均 ≤0.05mm 视为合格——转速越高判据越严，本页第 6 章复测以读数为准。' },
  { q: '消除「角度偏差（张口）」的正确做法是？', opts: ['在电机前后地脚加不同厚度垫片，抬高偏低的一端', '用力把电机推过来', '拧紧联轴器螺栓硬拉对齐', '只调泵侧地脚'], correct: 0, why: '张口反映两轴线夹角：在电机前后地脚垫不同厚度垫片让轴线转动（前脚消平行、前后差消张口）——泵侧是基准不可动。' },
  { q: '对中前装百分表，磁力表座应吸附在？', opts: ['泵侧（基准侧）半联轴器或泵轴上', '电机外壳上', '地面上', '防护罩上'], correct: 0, why: '泵侧是定位好的基准，表座搭在基准侧、触头抵被测的电机侧半节——表随基准转、读数反映被测件偏差。' },
  { q: '调整垫片后直接交付，漏了哪一步？', opts: ['复测确认：再转动读数，确认偏差 ≤0.05mm', '重新油漆地脚', '换新联轴器', '拧紧到最大力矩'], correct: 0, why: '垫片调整会改变预紧状态，必须复测确认读数——「调整→复测」闭环是对中流程的最后一步，本页排序练习以此收尾。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '清洗、压装、预紧、间隙、紧固、试运转六关都过了。' : '回看第 3/4/5/6 章，重点复习装配工艺要点。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* 评价卡 */
function showEval(kind, rows, note) {
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `<div class="ev-title">检查 · ${kind}</div>` +
    rows.map(([k, v, bad]) => `<div class="ev-row"><span>${k}</span><b class="${bad ? 'ev-bad' : 'ev-good'}">${v}</b></div>`).join('') +
    `<div class="ev-note">${note}</div>`;
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.shimF = 0;
  P.shimB = 0;
  state.errOffset = SPEC.errOffset0;
  state.errAngle = SPEC.errAngle0;
  state.running = false;
  state.runW = 0;
  state.cleaned = false;
  state.press = null;
  state.measureOn = false;
  sortReset();
  explodeTarget = 1;
  applyExplode();
  applyParams();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：垫片清零/误差复位/排序练习复位', 'ok');
}

/* ============================== 章节（7 章·联轴器对中情境） ============================== */

CHAPTERS.push({
  title: '泵-电机机组与联轴器认知',
  cam: { pos: [17, 10, 19], tgt: [3, 4.5, 0] },
  lesson: `<p>离心泵检修工位：<b>泵（已固定）— 联轴器 — 电机（可调）</b>装在共同底座上。泵侧半联轴器是对中<b>基准</b>，电机靠四只地脚加减垫片调整姿态。</p>
<ul><li><b>弹性联轴器</b>：两半节间夹弹性缓冲块，允许微小残余偏差、传递扭矩</li>
<li><b>对中的意义</b>：两轴线偏差 → 旋转激振力 → 振动大、轴承偏磨、机械密封泄漏</li></ul>
<p>点击部件认一认：泵体、两半联轴器、电机、百分表、磁力表座、垫片组。</p>
<p class="hl">基准不可动：调整只动电机侧，泵侧已定位锁紧。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认部件，点击看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('⟲ 爆炸图 / 装配态 切换', () => toggleExplode()));
  },
  hud(box) {
    const c = hudCard([
      ['泵额定转速', 'np', `${SPEC.nPump} r/min`],
      ['联轴器形式', 'cp', '弹性柱销式'],
      ['对中合格判据', 'tol', '径/轴 ≤0.05mm'],
      ['初始误差', 'er', `平行 0.60 / 角度 0.40 mm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '两种误差源：平行与角度',
  cam: { pos: [3.2, 8.6, 7.4], tgt: [3.0, 5.6, 0] },
  lesson: `<p>不对中拆成两个正交分量（本页切换演示）：</p>
<ul><li><b>平行偏差</b>：两轴心线整体错开一段（电机装低了 0.60mm）——径向表读数直接反映</li>
<li><b>角度偏差（张口）</b>：两轴线夹一个夹角（联轴器端面张口 0.40mm）——轴向表读数反映，两轴转动时指针摆动明显</li></ul>
<p>实际检修多为<span class="hl">复合误差</span>：先垫平行的整体抬高、再用前后脚差消张口——两步不能颠倒次序理解。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '选误差分量，看电机姿态与两表读数变化。');
    cap.id = 'gjErrCap';
    const chips = mkChips([['offset', '仅平行偏差'], ['angle', '仅角度偏差'], ['both', '复合误差（检修态）']], 'both', (k) => {
      if (k === 'offset') { state.errOffset = 0.60; state.errAngle = 0; }
      else if (k === 'angle') { state.errOffset = 0; state.errAngle = 0.40; }
      else { state.errOffset = SPEC.errOffset0; state.errAngle = SPEC.errAngle0; }
      applyParams();
      const c2 = $('gjErrCap');
      if (c2) c2.textContent = k === 'offset' ? '平行偏差 0.60mm：电机整体偏低，径向表读数 0.60。' : (k === 'angle' ? '角度偏差 0.40mm：联轴器端面张口，轴向表读数 0.40。' : '复合误差：径向 0.60 + 轴向 0.40——按流程分两步消除。');
    });
    c.append(cap, chips, mkHint('切到「仅角度」再点第 3 章「转动测读」——看指针摆动幅度差异'));
  },
  hud(box) {
    const c = hudCard([
      ['平行偏差分量', 'po', `${state.errOffset.toFixed(2)} mm`],
      ['角度偏差分量', 'an', `${state.errAngle.toFixed(2)} mm`],
      ['径向表读数', 'rd', `${calcRadial().toFixed(2)} mm`],
      ['轴向表读数', 'ad', `${calcAxial().toFixed(2)} mm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.po.textContent = `${state.errOffset.toFixed(2)} mm`;
    c.an.textContent = `${state.errAngle.toFixed(2)} mm`;
    c.rd.innerHTML = `${calcRadial().toFixed(2)} mm${Math.abs(calcRadial()) > SPEC.tolOk ? ' <span class="ev-bad">超差</span>' : ''}`;
    c.ad.innerHTML = `${calcAxial().toFixed(2)} mm${Math.abs(calcAxial()) > SPEC.tolOk ? ' <span class="ev-bad">超差</span>' : ''}`;
  },
});

CHAPTERS.push({
  title: '双表测法与转动读数',
  cam: { pos: [1.0, 8.8, 5.6], tgt: [3.0, 6.4, 0.6] },
  lesson: `<p><b>双表测法</b>装表要点：</p>
<ul><li><b>磁力表座</b>吸附泵侧半联轴器（基准侧），桥架伸出</li>
<li><b>径向表</b>：触头垂直抵电机半节外圆顶点 → 平行偏差</li>
<li><b>轴向表</b>：触头抵电机半节端面 → 角度偏差（张口）</li></ul>
<p>测量时<b>两轴同步转动</b>，取 0°/90°/180°/270° 四方位读数消椭圆度与端面跳动误差。<span class="hl">点「转动测读」看指针随转动摆动——角度误差摆动大、平行误差指针偏一格不变向。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('▶ 转动测读（转一圈四方位取数）', () => startMeasure(), true));
    c.appendChild(mkBtn('看百分表特写', () => { flyTo(VIEW_CAMS['dial-near'].pos, VIEW_CAMS['dial-near'].tgt); setPicked('dialR'); }));
    c.appendChild(mkHint('表座要装牢、测杆行程居中、避开螺栓旋转甩出方向'));
  },
  hud(box) {
    const c = hudCard([
      ['测读状态', 'ms', state.measureOn ? '转动中…' : '待机'],
      ['径向表', 'rd', `${calcRadial().toFixed(2)} mm`],
      ['轴向表', 'ad', `${calcAxial().toFixed(2)} mm`],
      ['表座刚性', 'rg', '已吸附锁紧'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ms.textContent = state.measureOn ? '转动中…' : '待机';
    c.rd.textContent = `${calcRadial().toFixed(2)} mm`;
    c.ad.textContent = `${calcAxial().toFixed(2)} mm`;
  },
});

CHAPTERS.push({
  title: '对中流程排序练习',
  cam: { pos: [11, 11, 18], tgt: [0, 5.5, 0] },
  lesson: `<p><b>对中作业必须按流程</b>（对应标准「设备安装与调整（找正）」工作内容）。顺序练习规则：</p>
<ul><li>六个步骤已<b>打乱</b>，按正确顺序依次点选：初检 → 装表 → 测读 → 计算 → 调整 → 复测</li>
<li><span class="hl">点错立即拦截</span>：说明为什么这步不能放在当前位置</li>
<li>每点对一步，爆炸图就<span class="hl">收拢一部分</span></li>
<li>六步全对且读数达标才能「试运转」</li></ul>`,
  mount(c) {
    c.appendChild(buildSortBox());
    c.appendChild(mkWideBtn('▶ 试运转（开/停）', () => toggleRun(), true));
    c.appendChild(mkBtn('↺ 重排练习', () => sortReset()));
    c.appendChild(mkHint('先试试点「调整（松地脚→加减垫片→预紧）」看拦截效果——然后按正确顺序来一遍'));
  },
  enter() {
    if (!state.sort.done) explodeTarget = 1;
    refreshSortUI();
  },
  hud(box) {
    const c = hudCard([
      ['流程进度', 'pg', '0/6'],
      ['排序状态', 'st', '待开始'],
      ['试运转', 'run', '停止'],
      ['对中判定', 'ok', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${state.sort.progress}/${SORT_STEPS.length}`;
    c.st.innerHTML = state.sort.done ? '<span class="ev-good">全流程正确</span>' : (state.sort.lastWrong ? '<span class="ev-bad">有错序拦截</span>' : '进行中');
    c.run.innerHTML = state.running ? '<span class="ev-good">运转中</span>' : '停止';
    c.ok.innerHTML = alignOk() ? '<span class="ev-good">合格</span>' : '<span class="ev-bad">超差</span>';
  },
});

CHAPTERS.push({
  title: '垫片调整实操（0.1mm 级联动）',
  cam: { pos: [9.5, 6.0, 7.2], tgt: [5.5, 4.6, 0] },
  lesson: `<p>调整口诀：<b>先消平行、再消张口</b>。电机前脚（联轴器端）垫片抬升消除<b>平行偏差</b>；前后脚垫片<b>差值</b>消除<b>角度偏差</b>：</p>
<ul><li>径向读数 = 平行偏差 − 前脚垫片量</li>
<li>轴向读数 = 角度偏差 −（后脚垫片 − 前脚垫片）</li></ul>
<p>拖动两滑块（0.1mm 步进）：电机实时倾斜/抬升、两表指针与判定联动。<span class="hl">目标：两表读数都进 0.05mm。</span></p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '前脚垫片（联轴器端）', min: 0, max: 2.0, step: 0.1, value: P.shimF, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { P.shimF = v; applyParams(); } }));
    c.appendChild(mkSlider({ label: '后脚垫片（风叶端）', min: 0, max: 2.0, step: 0.1, value: P.shimB, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { P.shimB = v; applyParams(); } }));
    c.appendChild(mkHint('参考解：前脚 0.6 + 后脚 1.0（消平行 0.60 → 再消张口 0.40）。试出你自己的组合——必须两表都 ≤0.05'));
    c.appendChild(mkBtn('📏 查看调整评价', () => {
      const r = calcRadial(), a = calcAxial();
      showEval('垫片调整评价', [
        ['前脚 / 后脚垫片', `${P.shimF.toFixed(1)} / ${P.shimB.toFixed(1)} mm`, false],
        ['径向偏差', `${r.toFixed(2)} mm`, Math.abs(r) > SPEC.tolOk],
        ['轴向偏差', `${a.toFixed(2)} mm`, Math.abs(a) > SPEC.tolOk],
        ['对中判定', alignOk() ? '合格' : '超差', !alignOk()],
      ], alignOk() ? '两表读数均进 0.05mm——锁紧地脚后进入复测确认。' : '继续微调：先看径向是否消掉，再配前后脚差消张口。');
    }));
  },
  hud(box) {
    const c = hudCard([
      ['前脚垫片', 'sf', `${P.shimF.toFixed(1)} mm`],
      ['后脚垫片', 'sb', `${P.shimB.toFixed(1)} mm`],
      ['径向 / 轴向读数', 'rd', `${calcRadial().toFixed(2)} / ${calcAxial().toFixed(2)}`],
      ['对中判定', 'ok', alignOk() ? '合格' : '超差'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.sf.textContent = `${P.shimF.toFixed(1)} mm`;
    c.sb.textContent = `${P.shimB.toFixed(1)} mm`;
    c.rd.textContent = `${calcRadial().toFixed(2)} / ${calcAxial().toFixed(2)} mm`;
    c.ok.innerHTML = alignOk() ? '<span class="ev-good">合格</span>' : '<span class="ev-bad">超差</span>';
  },
});

CHAPTERS.push({
  title: '复测验收与试运转',
  cam: { pos: [3.0, 8.2, 9.8], tgt: [3.0, 5.6, 0] },
  lesson: `<p>垫片调好后<b>必须复测</b>（对应标准「装配质量检验（试运转）」）：</p>
<ul><li>地脚按对角顺序<b>分次预紧→复紧</b>，防止紧固过程改变姿态</li>
<li>再转动测读一遍：<span class="hl">径向、轴向都 ≤0.05mm 才算对中合格</span></li>
<li>试运转检查：听异常声、测轴承座振动与温升、看密封渗漏</li></ul>
<p class="hl">先完成排序练习 + 读数达标，试运转才允许启动——带缺陷试车会加剧振动磨损。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('▶ 复测（转动测读）', () => startMeasure(), true));
    c.appendChild(mkWideBtn('▶ 试运转（开/停）', () => toggleRun()));
    c.appendChild(mkBtn('↺ 重排练习', () => sortReset()));
    c.appendChild(mkHint('排序未完成或读数超差，试运转都会被拒绝——这就是验收联锁'));
  },
  hud(box) {
    const c = hudCard([
      ['流程进度', 'pg', `${state.sort.progress}/${SORT_STEPS.length}`],
      ['径向 / 轴向', 'rd', `${calcRadial().toFixed(2)} / ${calcAxial().toFixed(2)} mm`],
      ['对中判定', 'ok', alignOk() ? '合格' : '超差'],
      ['试运转', 'run', state.running ? '运转中' : '停止'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${state.sort.progress}/${SORT_STEPS.length}`;
    c.rd.textContent = `${calcRadial().toFixed(2)} / ${calcAxial().toFixed(2)} mm`;
    c.ok.innerHTML = alignOk() ? '<span class="ev-good">合格</span>' : '<span class="ev-bad">超差</span>';
    c.run.innerHTML = state.running ? '<span class="ev-good">运转中</span>' : '停止';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [20, 16, 30], tgt: [0, 5, 0] },
  lesson: `<p>装配钳工（对中作业）安全十条（对应标准「安全文明生产与环境保护知识」）：</p>
<div class="gj-safe">
<div>检修断电挂牌：配电柜挂「禁止合闸」警示牌</div>
<div>泵内存液排净泄压，禁止带压拆卸</div>
<div>磁力表座吸附牢固，表架避开旋转方向</div>
<div>转动测读时手离联轴器，禁止扶表转轴</div>
<div>松地脚前确认电机稳固，防倾倒砸脚</div>
<div>垫片插入到位再预紧，禁止压手操作</div>
<div>地脚螺栓按对角分次紧固，防单边受力</div>
<div>试运转前确认联轴器护罩复位</div>
<div>运转中禁止触碰旋转件、测振远离键槽</div>
<div>工具量具用后归位，油污擦净防滑</div>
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

/* 排序练习 UI（确定性乱序：固定种子，保证截图与冒烟可复现） */
function shuffledDisplay() {
  let seed = 20261121;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = SORT_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // 首个显示项避免正好是正确第一步（强化「拦截」教学观感）
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  return arr;
}
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `对中流程排序练习 <b>${state.sort.progress}/${SORT_STEPS.length}</b>`));
  const steps = el('div', 'sort-steps');
  for (const key of shuffledDisplay()) {
    const st = SORT_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', st.name);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const s2 = state.sort;
      const isNext = SORT_STEPS[s2.progress] && SORT_STEPS[s2.progress].key === key;
      sortPick(key);
      if (!isNext) {
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      }
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg' + (state.sort.lastWrong ? ' bad' : ''), state.sort.msg));
  return wrap;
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
    const key = 'edulab-gjca-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'coupling-near', 'dial-near', 'shim-near', 'exploded'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) {
      state.sort.progress = 4;
      explodeTarget = 1 - 4 / SORT_STEPS.length * 0.92;
    }
    if (i === 4) {
      P.shimF = 0.6; P.shimB = 1.0;
    }
    if (i === 1) {
      state.errOffset = 0.60; state.errAngle = 0;
    }
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (SHOT === 'exploded') {
    gotoChapter(0, true);
    explodeTarget = 1;
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    explodeTarget = 0;
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  explodeK = explodeTarget;
  applyExplode();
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
  stepExplode(dt);
  stepPress(dt);
  // 试运转旋转（泵-电机同步 1450r/min 视觉压缩）
  const wTarget = state.running ? 2.6 : 0;
  state.runW += (wTarget - state.runW) * Math.min(1, dt * 2.2);
  if (state.runW > 0.001) {
    pumpCoupling.rotation.x -= state.runW * dt;
    motorCoupling.rotation.x -= state.runW * dt;
  }
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.25) { hudTimer = 0; hudRefresh(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjCouplingAlignment = {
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
  setParams(o) { Object.assign(P, o); applyParams(); },
  setErr(o) { Object.assign(state, o); applyParams(); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((x) => x.key),
  startMeasure,
  toggleExplode,
  toggleRun,
  markClean,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      shimF: P.shimF,
      shimB: P.shimB,
      radial: +calcRadial().toFixed(2),
      axial: +calcAxial().toFixed(2),
      alignOk: alignOk(),
      errOffset: state.errOffset,
      errAngle: state.errAngle,
      alarm: state.alarm,
      explodeK: +explodeK.toFixed(2),
      measuring: state.measureOn,
      cleaned: state.cleaned,
      running: state.running,
      sort: {
        progress: state.sort.progress,
        done: state.sort.done,
        lastWrong: state.sort.lastWrong,
        msg: state.sort.msg.slice(0, 60),
        next: SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].key : null,
      },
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
  benchBuild();
  unitBuild();
  rig.position.set(0, 1, 0);
  machine.add(rig);
  bindParts(machine);
  scene.add(machine);
  applyMotorPose();
  updateDials();
  applyExplode();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjCouplingAlignment.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-coupling-alignment] boot failed:', err);
}
window.addEventListener('resize', onResize);
