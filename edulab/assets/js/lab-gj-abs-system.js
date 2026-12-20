/* EduLab · 工匠学院 lab-gj-abs-system.js — ABS 防抱死制动三维互动实训（汽车维修工方向）
   由 lab-gj-brake-system.js（制动系统旗舰版）复制改编：聚焦 ABS 防抱死专题。
   本批改编点：新增四轮轮速传感器与 ABS 警告灯部件 / 核心交互改湿滑路面急刹对比
     （ABS 开：点刹压力波动+车轮保持滚动；ABS 关：抱死拖滑+车身侧偏+滑移标记）/
     附着系数滑块（干沥青 0.8 / 湿沥青 0.5 / 湿滑 0.2）联动制动距离 /
     故障分支：轮速传感器失效 → ABS 灯亮 → 退化为普通制动（急刹必抱死）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部＋交通运输部颁布）。
     页面只引用标准名称与编码作培训依据，不编造条目号；术语（防抱死制动系统 ABS / 轮速传感器 /
     滑移率 / 附着系数 / 点刹 / 抱死 / 制动距离）与职业通用教材一致；数值为教学口径，非真实工艺数据。
   教学参数：制动距离 v²/(254×φeff)（60km/h 基准）；φeff = μ×k，ABS 点刹 k≈0.95（保纵向附着），
    抱死拖滑 k≈0.6（滑动摩擦系数下降）；点刹周期约 8Hz 方波（教学演示口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学参数（本变体按 ABS 工况重设；母版为摩擦片磨损/制动液排气口径）
const SPEC = {
  vKmh: 60,            // 初速基准 km/h
  muOptions: [[0.8, '干沥青'], [0.5, '湿沥青'], [0.2, '湿滑结冰']], // 附着系数三档
  absCycleHz: 8,       // ABS 点刹频率（教学演示口径）
};
const WHEELS = {
  RF: { name: '右前', x: 16, z: -8 },
  LF: { name: '左前', x: 16, z: 8 },
  RR: { name: '右后', x: -16, z: -8 },
  LL: { name: '左后', x: -16, z: 8 },
};

// 用户参数：踏板力 / 路面附着系数 μ / ABS 开关（与母版 pedal260/wear/fluid 全不同）
const P = { pedal: 300, mu: 0.5, absOn: true };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 制动系统。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 52, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(12, 15, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 1, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -30; keyLight.shadow.camera.right = 30;
  keyLight.shadow.camera.top = 30; keyLight.shadow.camera.bottom = -30;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
  scene.add(fill);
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
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  frame: () => stdMat(0x39424b, 0.6, 0.4),
  rubber: () => stdMat(0x23282d, 0.9, 0.02),
  disc: () => stdMat(0xa8adb3, 0.34, 0.78),          // 制动盘（光面铸铁）
  discWorn: () => stdMat(0x8e9298, 0.52, 0.6),       // 磨损盘
  pad: () => stdMat(0x3c3a36, 0.85, 0.05),           // 摩擦片
  caliper: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.42, metalness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  drum: () => stdMat(0x7d848c, 0.5, 0.65),
  shoe: () => stdMat(0x9aa3ac, 0.55, 0.35),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),
  booster: () => stdMat(0x2e343a, 0.42, 0.5),
  master: () => stdMat(0x8f969d, 0.38, 0.72),
  fluid: () => stdMat(0xd9b23a, 0.3, 0.3),           // 制动液（琥珀色）
  reservoir: () => new THREE.MeshPhysicalMaterial({ color: 0xd9e6ee, roughness: 0.14, metalness: 0, transparent: true, opacity: 0.5 }),
  absPump: () => stdMat(0x3a4a5e, 0.44, 0.55),
  pedal: () => stdMat(0x2c3238, 0.55, 0.5),
  bubble: () => new THREE.MeshStandardMaterial({ color: 0xcfe8f5, emissive: 0x3a6a8a, emissiveIntensity: 0.6, transparent: true, opacity: 0.8, roughness: 0.2 }),
  flowDot: () => new THREE.MeshStandardMaterial({ color: 0xe8b23a, emissive: 0xa87818, emissiveIntensity: 1.4, roughness: 0.3 }),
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
  { key: 'pedal', name: '制动踏板', anchor: [13.2, 2.6, 0.2], desc: '制动系统的输入端：踩下踏板经助力器推动制动主缸活塞建立油压。踏板行程与力度反映系统状态。' },
  { key: 'booster', name: '制动助力器', anchor: [11.4, 2.2, 0], desc: '真空助力器：利用发动机真空差放大踏板力（标准术语「制动助力器」）。助力器失效时踏板变硬、制动力下降。' },
  { key: 'master', name: '制动主缸', anchor: [9.6, 2.4, 0], desc: '双腔串联主缸：把踏板机械力转为液压（X 型双回路）。对应标准「能更换制动主缸」。' },
  { key: 'reservoir', name: '储液罐', anchor: [9.6, 4.3, 0], desc: '储存制动液并补偿液位。更换制动液先补满储液罐——「先补液后放气」，液位过低会把空气吸进管路。' },
  { key: 'abs', name: 'ABS 泵总成', anchor: [8.2, 1.8, -3.4], desc: 'ABS 液压单元：防抱死调节各轮压力。排空气时部分车型需进入 ABS 排气模式（对应「制动系统组成与工作原理」）。' },
  { key: 'pipe', name: '制动管路', anchor: [2, 1.2, 4.6], desc: '钢管＋软管把液压传到四个轮缸。管路里有空气会造成制动软、踏板绵软——排气就是排空气。' },
  { key: 'disc', name: '制动盘', anchor: [16, 3.3, 8], desc: '盘式制动器的旋转摩擦面（通风盘）。磨损极限内测量厚度，端面跳动超差会抖动。' },
  { key: 'pad', name: '摩擦片', anchor: [16, 3.3, 9.6], desc: '卡钳内两片摩擦材料，压紧制动盘产生制动力矩。磨损极限 2mm，超限必须更换。' },
  { key: 'caliper', name: '卡钳（制动钳）', anchor: [16, 4.3, 9.4], desc: '浮动式制动钳：轮缸推内侧摩擦片、反作用力拉动外侧片，把制动盘夹紧。' },
  { key: 'wheelcyl', name: '制动轮缸（分泵）', anchor: [-16, 4.9, 8], desc: '把液压转为活塞推力：盘式在卡钳内、鼓式在制动底板上（标准术语「制动轮缸」，对应「能更换制动轮缸」）。' },
  { key: 'drum', name: '制动鼓', anchor: [-16, 3.3, 8], desc: '鼓式制动器旋转件：内圆柱面与制动蹄摩擦。对应标准「能拆装鼓式制动器」。' },
  { key: 'shoe', name: '制动蹄', anchor: [-16.4, 3.3, 8.6], desc: '鼓式制动器摩擦组件：轮缸推开制动蹄压向制动鼓内壁，间隙靠调整机构保证。' },
  { key: 'wheel', name: '车轮总成', anchor: [16, 3.3, -6.2], desc: '轮胎＋轮辋：制动时地面制动力来自轮胎与路面的附着；抱死后轮胎打滑，附着系数下降、失去转向能力。' },
  { key: 'sensor', name: '轮速传感器（×4）', anchor: [16, 1.6, 8.6], desc: '每个车轮轴头一只：检测轮速信号给 ABS 电脑，判断滑移率是否超过门限——ABS 工作的前提。信号丢失 → ABS 灯亮、系统退出。' },
  { key: 'abslamp', name: 'ABS 警告灯', anchor: [12.9, 5.1, 0.8], desc: '仪表黄色 ABS 灯：启动自检亮几秒后熄灭。行驶中常亮 = ABS 故障退出，制动退化为普通制动（急刹会抱死），应及时检修。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 整车建模 ============================== */

const machine = new THREE.Group();
let pedalGroup, masterPiston, padsFL = [], pistonFL, wheelSpinFL, drumGroup, shoesRR = [], flowDots, bubbleMesh;
const flowCurves = [];   // {curve, key}
const flowState = [];    // per-dot {curveIdx, t}
const bubbles = [];      // 空气泡 {mesh, curveIdx, t, on}
let bleedWheelMesh = null;

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(52, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -5; i <= 5; i++) {
    lines.push([box(0.04, 0.01, 24), i * 3.2, 0.02, 0]);
    lines.push([box(34, 0.01, 0.04), 0, 0.02, i * 2.4]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.32 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}

/* 车架（俯视沙盘） */
function frameBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  const W = 44, D = 17, t = 0.5, y = 1.1;
  g.add(bakedMesh([
    [box(W, 0.4, t), 0, y, D / 2],
    [box(W, 0.4, t), 0, y, -D / 2],
    [box(t, 0.4, D), W / 2 - 1, y, 0],
    [box(t, 0.4, D), -W / 2 + 1, y, 0],
    [box(6, 0.4, t), 15, y, 0],
    [box(6, 0.4, t), -14, y, 0],
  ], CM.frame()));
  machine.add(g);
}

/* 前部：踏板 + 助力器 + 主缸 + 储液罐 + ABS 泵 */
function frontBuild() {
  pedalGroup = partGroup(machine, 'pedal');
  pedalGroup.position.set(13.2, 1.6, 0);
  pedalGroup.add(mesh(box(0.3, 2.4, 1.6), CM.pedal(), { p: [0, 1.2, 0], cast: true }));       // 踏板臂
  pedalGroup.add(mesh(box(0.5, 2.2, 1.9), CM.pedal(), { p: [0.2, 1.1, 0], cast: true }));      // 踏板面（橡胶垫）
  pedalGroup.add(mesh(cyl(0.16, 0.16, 1.4, 12), CM.steel(), { p: [-0.6, 0.7, 0], r: [0, 0, Math.PI / 2] })); // 推杆

  const booster = partGroup(machine, 'booster');
  booster.add(mesh(cyl(1.5, 1.5, 1.0, 36), CM.booster(), { p: [11.4, 2.2, 0], r: [0, 0, Math.PI / 2], cast: true }));
  booster.add(mesh(cyl(1.2, 1.2, 0.3, 36), CM.steelDark(), { p: [10.9, 2.2, 0], r: [0, 0, Math.PI / 2] }));

  const master = partGroup(machine, 'master');
  masterPiston = mesh(cyl(0.28, 0.28, 2.8, 20), CM.master(), { p: [9.6, 2.4, 0], r: [0, 0, Math.PI / 2], cast: true });
  master.add(masterPiston);
  master.add(mesh(cyl(0.4, 0.4, 0.5, 20), CM.steelDark(), { p: [8.2, 2.4, 0], r: [0, 0, Math.PI / 2] }));

  const res = partGroup(machine, 'reservoir');
  res.add(mesh(box(1.2, 1.6, 2.2), CM.reservoir(), { p: [9.6, 4.3, 0], cast: true }));
  const fluid = mesh(box(1.0, 0.5, 2.0), CM.fluid(), { p: [9.6, 4.0, 0] }); // 液位（随液位参数变化）
  fluid.name = 'fluid-level';
  res.add(fluid);
  res.add(mesh(box(1.3, 0.14, 2.3), CM.steelDark(), { p: [9.6, 5.14, 0] })); // 盖

  const abs = partGroup(machine, 'abs');
  abs.add(mesh(box(1.8, 1.6, 1.6), CM.absPump(), { p: [8.2, 1.8, -3.4], cast: true }));
  abs.add(bakedMesh([
    [cyl(0.5, 0.5, 0.9, 20), 8.2, 3.0, -3.9],
    [cyl(0.5, 0.5, 0.9, 20), 8.2, 3.0, -2.9],
  ], CM.steel()));
}

/* 四轮轮速传感器 + ABS 警告灯（本变体新增部件） */
let absLampMesh = null;
function sensorBuild() {
  const sg = partGroup(machine, 'sensor');
  const items = [];
  for (const k of Object.keys(WHEELS)) {
    const w = WHEELS[k];
    // 轴头传感器盒（朝盘内侧的小方盒）+ 齿圈暗示环
    items.push([box(0.7, 0.9, 0.5), w.x - Math.sign(w.x) * 1.4, 1.55, w.z + Math.sign(w.z) * 1.1]);
    items.push([new THREE.TorusGeometry(1.6, 0.08, 6, 28), w.x - Math.sign(w.x) * 0.9, 3.3, w.z, Math.PI / 2, 0, 0]);
  }
  const grp = bakedMesh(items, CM.absPump());
  grp.name = 'part-sensor';
  machine.add(grp);
  // ABS 警告灯（仪表位小黄球，故障时点亮）
  const lg = partGroup(machine, 'abslamp');
  absLampMesh = mesh(new THREE.SphereGeometry(0.34, 14, 12), new THREE.MeshStandardMaterial({ color: 0x555, emissive: 0x000000, emissiveIntensity: 1.2, roughness: 0.4 }), { p: [12.9, 5.1, 0.8], cast: true });
  lg.add(absLampMesh);
  machine.add(lg);
}

/* 管路：主缸→ABS→四轮（TubeGeometry + 流动光点） */
function pipeBuild() {
  const g = new THREE.Group();
  g.name = 'part-pipe';
  const mkCurve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const hub = [8.0, 1.35, -3.4];
  const routes = [
    { key: 'RF', pts: [hub, [11, 1.3, -4.5], [14.5, 2.8, -6.8], [16, 4.0, -8]] },
    { key: 'LF', pts: [hub, [11, 1.3, -4.5], [14.5, 2.8, 6.8], [16, 4.0, 8]] },
    { key: 'RR', pts: [hub, [3, 1.3, -6.8], [-10, 1.3, -7.4], [-16, 4.0, -8]] },
    { key: 'LL', pts: [hub, [3, 1.3, 6.8], [-10, 1.3, 7.4], [-16, 4.0, 8]] },
  ];
  for (const r of routes) {
    const curve = mkCurve(r.pts);
    const tube = mesh(new THREE.TubeGeometry(curve, 48, 0.09, 10, false), CM.pipe());
    tube.userData.noPick = false;
    g.add(tube);
    flowCurves.push({ curve, key: r.key });
  }
  // 主缸→ABS 短管
  const c0 = mkCurve([[9.0, 1.9, 0], [8.6, 1.7, -1.8], hub]);
  g.add(mesh(new THREE.TubeGeometry(c0, 16, 0.09, 10, false), CM.pipe()));
  flowCurves.push({ curve: c0, key: 'M' });
  machine.add(g);

  // 流动光点（InstancedMesh）
  const N = 40;
  flowDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), CM.flowDot(), N);
  flowDots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flowDots.frustumCulled = false;
  scene.add(flowDots);
  for (let i = 0; i < N; i++) {
    flowState.push({ curveIdx: i % flowCurves.length, t: Math.random(), speed: 0.25 + Math.random() * 0.2, on: false });
  }
  // 空气泡（排气/错误分支演示）
  bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), CM.bubble(), 16);
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bubbleMesh.frustumCulled = false;
  scene.add(bubbleMesh);
  for (let i = 0; i < 16; i++) {
    bubbles.push({ curveIdx: 1 + (i % 4), t: Math.random(), speed: 0.18 + Math.random() * 0.15, on: false });
  }
}

/* 车轮 + 制动器（type: 'disc' 详做 | 'drum' 剖开详做 | 'simple' 简盘） */
function wheelBuild(key, type) {
  const w = WHEELS[key];
  const g = new THREE.Group();
  g.position.set(w.x, 3.3, w.z);
  // 轮胎 + 轮辋
  const wheel = partGroup(g, 'wheel');
  const tire = mesh(new THREE.TorusGeometry(2.5, 0.75, 16, 40), CM.rubber(), { cast: true });
  wheel.add(tire);
  wheel.add(mesh(cyl(2.0, 2.0, 1.1, 28, true), CM.steel(), { r: [Math.PI / 2, 0, 0] }));
  // 轮辐
  const spokes = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    spokes.push([box(0.28, 0.28, 1.24), Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0]);
  }
  wheel.add(bakedMesh(spokes, CM.steelDark()));
  if (type === 'disc') {
    const dg = partGroup(g, 'disc');
    dg.add(mesh(cyl(1.85, 1.85, 0.5, 44), CM.disc(), { r: [Math.PI / 2, 0, 0], cast: true }));
    dg.add(mesh(cyl(1.55, 1.55, 0.6, 44), CM.steelDark(), { r: [Math.PI / 2, 0, 0] }));
    // 摩擦片 ×2（可动，向盘夹紧）
    const pg = partGroup(g, 'pad');
    const padIn = mesh(box(0.5, 1.5, 1.5), CM.pad(), { p: [-0.95, 0, 0], cast: true });
    const padOut = mesh(box(0.5, 1.5, 1.5), CM.pad(), { p: [0.95, 0, 0], cast: true });
    padIn.userData.rest = -0.95;
    padOut.userData.rest = 0.95;
    pg.add(padIn, padOut);
    padsFL.push(padIn, padOut);
    // 卡钳
    const cg = partGroup(g, 'caliper');
    cg.add(mesh(new THREE.TorusGeometry(2.0, 0.5, 12, 20, Math.PI * 0.6), CM.caliper(), { r: [Math.PI / 2, 0, Math.PI * 0.7], cast: true }));
    cg.add(mesh(cyl(0.3, 0.3, 0.9, 16), CM.steel(), { p: [-1.15, 1.3, 0] })); // 轮缸壳
    const piston = mesh(cyl(0.26, 0.26, 0.5, 14), CM.steel(), { p: [-0.75, 1.15, 0], r: [0, 0, Math.PI / 2] });
    const wc = partGroup(g, 'wheelcyl');
    wc.add(piston);
    pistonFL = piston;
  } else if (type === 'drum') {
    const dg = partGroup(g, 'drum');
    // 制动鼓半剖（180° 壳体，开口朝外便于看到蹄片）
    const drumMesh = mesh(new THREE.CylinderGeometry(2.6, 2.6, 1.7, 40, 1, true, 0, Math.PI), CM.drum(), { r: [Math.PI / 2, 0, 0], cast: true });
    drumMesh.material.side = THREE.DoubleSide;
    dg.add(drumMesh);
    dg.add(mesh(cyl(2.3, 2.3, 0.3, 40, true, 0, Math.PI), CM.steelDark(), { r: [Math.PI / 2, 0, 0] }));
    dg.rotation.y = Math.PI / 2; // 开口朝 +Z（特写机位方向）
    // 制动蹄 ×2（剖视内可见）
    const sg = partGroup(g, 'shoe');
    const mkShoe = (a0, a1) => {
      const items = [];
      const N = 8;
      for (let i = 0; i <= N; i++) {
        const a = a0 + (a1 - a0) * (i / N);
        items.push([box(0.62, 0.62, 0.3), Math.cos(a) * 2.28, Math.sin(a) * 2.28, 0, 0, 0, -a]);
      }
      return bakedMesh(items, CM.shoe());
    };
    const s1 = mkShoe(Math.PI * 0.4, Math.PI * 1.05);
    const s2 = mkShoe(Math.PI * 1.35, Math.PI * 2.0);
    sg.add(s1, s2);
    shoesRR.push(s1, s2);
    // 轮缸（鼓顶部）
    const wc = partGroup(g, 'wheelcyl');
    wc.add(mesh(cyl(0.24, 0.24, 1.3, 14), CM.steel(), { p: [0, 2.4, 0], r: [0, 0, Math.PI / 2], cast: true }));
    drumGroup = dg;
  }
  // 车轮自转组
  const spin = new THREE.Group();
  spin.add(...g.children.filter((c) => c.name.startsWith('part-wheel')));
  g.add(spin);
  g.userData.spin = spin;
  machine.add(g);
  g.userData.key = key;
  return g;
}

/* ============================== 状态与工况 ============================== */

const state = {
  alarm: null,
  brakeK: 0,          // 0=松开 1=全刹（传力动画进度；ABS 下做点刹波动）
  wheelSpin: 0,       // 车轮视觉转速
  vCur: SPEC.vKmh,    // 当前车速（急刹时衰减）
  braking: false,
  lockup: 0,          // 抱死程度 0..1（ABS 关+急刹 → 1：车轮停转、拖滑）
  yaw: 0,             // 车身侧偏角（抱死拖滑视觉）
  absCycle: 0,        // ABS 点刹相位
  sensorFail: false,  // 轮速传感器故障
  absLampOn: false,   // ABS 警告灯
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

// 教学公式：压力 = 踏板力/50（MPa）；有效附着 φeff = μ×k（ABS 点刹 0.95 / 抱死拖滑 0.6）；
// 制动距离 = v²/(254×φeff)。同一路面下抱死拖滑比 ABS 点刹多滑约 20~30%（教学口径）。
function calcPressure() { return P.pedal / 50; }
function calcK() { return P.absOn && !state.sensorFail ? 0.95 : 0.6; }
function calcMuEff() { return P.mu * calcK(); }
function calcDistance() { return (SPEC.vKmh * SPEC.vKmh) / (254 * Math.max(0.04, calcMuEff())); }
function muLabel() {
  const hit = SPEC.muOptions.find(([m]) => Math.abs(m - P.mu) < 0.01);
  return hit ? hit[1] : `μ=${P.mu.toFixed(2)}`;
}

/* 急刹对比（本变体核心）：ABS 开=点刹压力波动+车轮保持滚动；ABS 关=抱死拖滑+车身侧偏 */
function applyBrake() {
  state.braking = true;
  state.brakeTarget = 1;
  if (P.absOn && !state.sensorFail) {
    state.absCycle = 0;
    toast(`ABS 急刹：点刹压力波动（${SPEC.absCycleHz}Hz）保滚动 → 有效附着 μ×0.95`, 'ok', 3000);
  } else {
    setAlarm(state.sensorFail ? 'ABS 已退出（传感器故障）：急刹全抱死拖滑——转向失效、制动距离变长' : 'ABS 关闭：急刹全抱死拖滑——轮胎滑移、制动距离变长');
  }
}
function releaseBrake() {
  state.braking = false;
  state.brakeTarget = 0;
  state.vCur = SPEC.vKmh;
  clearAlarm();
  toast('松开踏板：液压泄压，车轮恢复滚动', 'ok', 2200);
}
function toggleAbs(on) {
  P.absOn = on;
  releaseBrake();
  toast(on ? 'ABS 开：急刹将点刹保滚动' : 'ABS 关：急刹将抱死拖滑（对比实验态）', 'ok', 2600);
}
/* 故障分支：轮速传感器失效 → ABS 灯亮 → 系统退化为普通制动 */
function failSensor() {
  state.sensorFail = true;
  state.absLampOn = true;
  if (absLampMesh) absLampMesh.material.emissive.setHex(0xd9a23a);
  setAlarm('轮速传感器信号丢失：ABS 灯亮，系统退出——退化为普通制动，急刹将抱死');
  toast('⚠ ABS 灯点亮（黄色常亮）：传感器故障，ABS 退出', 'warn', 4200);
}
function fixSensor() {
  state.sensorFail = false;
  state.absLampOn = false;
  if (absLampMesh) absLampMesh.material.emissive.setHex(0x000000);
  clearAlarm();
  toast('传感器信号恢复：ABS 自检通过，灯熄灭，系统重新待命', 'ok', 3000);
}
function stepBrake(dt) {
  // ABS 点刹压力波动：约 8Hz 正弦在 0.45~0.95 间震荡（可感「踏板回弹」的教学直观）
  let tgt = state.brakeTarget || 0;
  if (state.braking && P.absOn && !state.sensorFail) {
    state.absCycle += dt;
    tgt = 0.7 + Math.sin(state.absCycle * Math.PI * 2 * SPEC.absCycleHz) * 0.25;
  }
  state.brakeK += Math.sign(tgt - state.brakeK) * Math.min(Math.abs(tgt - state.brakeK), dt * 3.2);
  // 主缸活塞
  masterPiston.position.x = 9.6 + 0.5 * state.brakeK;
  // 轮缸活塞 + 摩擦片
  if (pistonFL) pistonFL.position.x = -0.75 - 0.28 * state.brakeK;
  for (const p of padsFL) {
    const rest = p.userData.rest || Math.sign(p.position.x) * 0.95;
    const target = rest * (1 - 0.5 * state.brakeK);
    p.position.x += (target - p.position.x) * Math.min(1, dt * 8);
  }
  // 减速与抱死：衰减速率按有效附着（ABS 保滚动慢减速 / 抱死拖滑距离长）
  const muEff = calcMuEff();
  if (state.brakeK > 0.05) {
    state.vCur = Math.max(0, state.vCur - dt * 30 * muEff * state.brakeK);
  }
  state.lockup = state.braking && (!P.absOn || state.sensorFail) ? Math.min(1, state.lockup + dt * 2.4) : Math.max(0, state.lockup - dt * 2.4);
  // 抱死车轮停转（滑移率 100%）；ABS 保滚动（滑移率 10~20%）
  const rollFactor = (1 - 0.9 * state.lockup) * (state.braking && P.absOn && !state.sensorFail ? 0.85 : 1);
  state.wheelSpin = (state.vCur / SPEC.vKmh) * 2.6 * rollFactor;
  // 车身侧偏振动（抱死拖滑视觉）：锁死时小幅摆动
  const yawTgt = state.lockup > 0.5 ? Math.sin(performance.now() * 0.004) * 0.035 * state.lockup : 0;
  state.yaw += (yawTgt - state.yaw) * Math.min(1, dt * 3);
  machine.rotation.y = state.yaw;
  // 油压粒子显隐与推进
  const show = state.brakeK > 0.03;
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const f of flowState) {
    if (show) {
      f.t = (f.t + f.speed * dt * state.brakeK) % 1;
      const c = flowCurves[f.curveIdx].curve;
      const p = c.getPointAt(Math.min(0.999, f.t));
      dummy.position.copy(p);
      dummy.scale.setScalar(1);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    flowDots.setMatrixAt(k++, dummy.matrix);
  }
  for (; k < flowState.length; k++) {
    dummy.position.set(0, -50, 0);
    dummy.updateMatrix();
    flowDots.setMatrixAt(k, dummy.matrix);
  }
  flowDots.instanceMatrix.needsUpdate = true;
  // 气泡粒子改作抱死拖滑标记：抱死时四轮位气泡上升示意轮胎打滑冒烟
  const skidding = state.lockup > 0.5;
  let b = 0;
  const keys = Object.keys(WHEELS);
  for (const bb of bubbles) {
    if (skidding) {
      bb.on = true;
      bb.t = (bb.t + bb.speed * dt * 0.6) % 1;
      const w = WHEELS[keys[b % 4]];
      dummy.position.set(w.x + Math.sin(b * 2.1) * 0.8, 0.55 + bb.t * 1.6, w.z);
      dummy.scale.setScalar(0.6 + bb.t * 0.8);
    } else {
      bb.on = false;
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    bubbleMesh.setMatrixAt(b++, dummy.matrix);
  }
  bubbleMesh.instanceMatrix.needsUpdate = true;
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
  front: { pos: [10, 15, 21], tgt: [0, 1, 0] },
  side: { pos: [22, 8, 6], tgt: [2, 1.5, 0] },
  left: { pos: [-24, 9, 10], tgt: [-6, 1.5, 0] },
  right: { pos: [24, 9, -10], tgt: [6, 1.5, 0] },
  top: { pos: [0, 34, 0.02], tgt: [0, 0, 0] },
  near: { pos: [-12, 6.0, -2.6], tgt: [-16, 3.3, -8] },
  far: { pos: [8, 24, 42], tgt: [0, 0, 0] },
  'abs-near': { pos: [12.4, 4.2, -0.6], tgt: [8.2, 2.0, -3.4] },
  'sensor-near': { pos: [13.8, 2.8, 12.6], tgt: [14.7, 1.7, 9.2] },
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
  { q: '车轮抱死后最直接的后果是？', opts: ['制动力反而变大', '轮胎滑移，附着力下降且失去转向能力', 'ABS 立即修复', '制动液沸腾'], correct: 1, why: '抱死=滑移率 100%：滑动摩擦系数比滚动附着低约 30%，制动距离变长，且前轮抱死后打方向也改变不了方向——第 3 章对比实验可复现。' },
  { q: 'ABS 防抱死的基本控制方式是？', opts: ['加大制动液压力', '点刹——高频调节各轮压力，把滑移率控制在最佳区间', '直接切断制动', '提高发动机扭矩'], correct: 1, why: 'ABS 通过「保压-减压-增压」循环点刹各轮，让滑移率保持在 10~20% 的峰值附着区——本页急刹演示的管路压力波动就是它。' },
  { q: '滑移率 10~20% 时意味着？', opts: ['车轮已完全抱死', '车轮边滚动边轻微滑移，附着系数接近峰值', '轮胎爆胎', '制动系统失灵'], correct: 1, why: '完全滚动滑移率为 0、完全抱死为 100%；峰值附着在 10~20% 滑移区——ABS 就是把车轮「按」在这个区间工作。' },
  { q: '同一条湿滑路面上，ABS 点刹与抱死拖滑的制动距离相比？', opts: ['抱死更短', 'ABS 点刹更短，抱死拖滑要长 20~30%', '完全一样', 'ABS 更长'], correct: 1, why: '滑动摩擦系数低于峰值附着：本页 φeff 取 μ×0.95（ABS）vs μ×0.6（抱死）——60km/h 湿沥青上抱死多滑约 10m（第 4 章滑块可算）。' },
  { q: '仪表 ABS 灯行驶中常亮，说明什么？', opts: ['ABS 正在强力工作', 'ABS 检测到故障已退出，制动退化为普通制动', '该加油了', '手刹没放'], correct: 1, why: '常见原因之一是轮速传感器脏污/损坏：信号丢失后 ABS 判定条件不成立即退出——车还能刹（普通液压制动）但急刹会抱死，应尽快检修（第 5 章故障分支演示）。' },
  { q: '紧急制动时踩出「踏板连续回弹（脉冲感）」，正确理解是？', opts: ['制动系统坏了', 'ABS 正常的点刹调节在工作，踩住不放即可', '轮胎爆了', '制动液不足'], correct: 1, why: 'ABS 工作时踏板会有高频脉冲回弹（本页演示约 8Hz）——正确做法是一脚踩住不放，不要点踩松踏板。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '抱死/点刹/附着/退化四关都过了，可以讲 ABS 了。' : '回看第 3/4/5 章：抱死危害、附着系数与故障退化是 ABS 的基本功。'}</p></div>`;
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
  Object.assign(P, { pedal: 300, mu: 0.5, absOn: true });
  state.braking = false;
  state.brakeTarget = 0;
  state.vCur = SPEC.vKmh;
  state.lockup = 0;
  state.yaw = 0;
  state.sensorFail = false;
  state.absLampOn = false;
  if (absLampMesh) absLampMesh.material.emissive.setHex(0x000000);
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：ABS 开/μ=0.5 湿沥青/车速复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: 'ABS 系统组成',
  cam: { pos: [10, 15, 21], tgt: [0, 1, 0] },
  lesson: `<p>防抱死制动系统 ABS = <b>轮速传感器（×4）→ ABS 电脑 → ABS 液压单元</b>，叠加在传统液压制动（踏板→主缸→管路→轮缸）之上：</p>
<ul><li><b>轮速传感器</b>：每轮一只，实时报轮速——ABS 判断滑移率的眼睛（本页 3D 中四轮轴头的小方盒）</li>
<li><b>ABS 液压单元</b>：按电脑指令对各轮「保压-减压-增压」点刹</li>
<li><b>ABS 警告灯</b>：仪表黄色灯，故障时点亮提示退出</li></ul>
<p>点击部件看名称与功能（新增「轮速传感器」「ABS 警告灯」条目）。</p>`,
  mount(c) {
    c.appendChild(mkHint('俯视沙盘：四轮轴头小盒=轮速传感器，车头侧黄色小球=ABS 警告灯'));
    c.appendChild(mkBtn('看 ABS 泵特写', () => { flyTo(VIEW_CAMS['abs-near'].pos, VIEW_CAMS['abs-near'].tgt); setPicked('abs'); }));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['ABS 状态', 'abs', P.absOn && !state.sensorFail ? '待命' : '退出'],
      ['轮速传感器', 'sn', state.sensorFail ? '<span class="ev-bad">故障</span>' : '4 只正常'],
      ['ABS 灯', 'lp', state.absLampOn ? '<span class="ev-bad">亮</span>' : '灭'],
      ['初速基准', 'v', '60 km/h'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.abs.innerHTML = P.absOn && !state.sensorFail ? '<span class="ev-good">待命</span>' : '<span class="ev-bad">退出</span>';
    c.sn.innerHTML = state.sensorFail ? '<span class="ev-bad">故障</span>' : '4 只正常';
    c.lp.innerHTML = state.absLampOn ? '<span class="ev-bad">亮</span>' : '灭';
  },
});

CHAPTERS.push({
  title: '抱死与滑移率',
  cam: { pos: [11.6, 6.2, 13.6], tgt: [16, 3.3, 8] },
  lesson: `<p><b>滑移率</b> =（车速−轮速）/车速：0% 全滚动、100% 全抱死。<b>附着系数</b>在滑移率 10~20% 处达峰值——</p>
<ul><li><b>滑移率 0%</b>：纯滚动，没有制动力</li>
<li><b>10~20%</b>：边滚边滑，附着峰值——<b>ABS 的工作区间</b></li>
<li><b>100%（抱死）</b>：滑动摩擦，附着下降约 30%，且<b>前轮失去转向</b></li></ul>
<p><span class="hl">看车轮：抱死时轮子停转、车身侧偏摆动；ABS 点刹时轮子始终在滚。</span></p>`,
  enter() { state.brakeTarget = 0.85; },
  leave() { state.brakeTarget = 0; },
  mount(c) {
    c.appendChild(mkWideBtn('🦶 急刹一脚（踩住不放）', () => applyBrake(), true));
    c.appendChild(mkBtn('松开踏板', () => releaseBrake()));
    c.appendChild(mkHint('先在「ABS 开」下急刹：轮子滚动、车身稳；下一章关掉 ABS 再看对比'));
  },
  hud(box) {
    const c = hudCard([
      ['滑移率', 'sl', state.lockup > 0.5 ? '100%（抱死）' : state.braking ? '10~20%（ABS 区）' : '0%（滚动）'],
      ['有效附着 φeff', 'me', calcMuEff().toFixed(2)],
      ['当前车速', 'vc', `${state.vCur.toFixed(0)} km/h`],
      ['车轮状态', 'ws', state.lockup > 0.5 ? '停转拖滑' : '滚动'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.sl.innerHTML = state.lockup > 0.5 ? '<span class="ev-bad">100%（抱死）</span>' : state.braking ? '<span class="ev-good">10~20%（ABS 区）</span>' : '0%（滚动）';
    c.me.textContent = calcMuEff().toFixed(2);
    c.vc.textContent = `${state.vCur.toFixed(0)} km/h`;
    c.ws.innerHTML = state.lockup > 0.5 ? '<span class="ev-bad">停转拖滑</span>' : '<span class="ev-good">滚动</span>';
  },
});

CHAPTERS.push({
  title: '湿滑路面急刹对比（核心实验）',
  cam: { pos: [12, 13, 20], tgt: [0, 1, 0] },
  lesson: `<p>同一路面（μ=0.5 湿沥青）急刹对比——<b>本页核心实验</b>：</p>
<ul><li><b>ABS 开</b>：点刹压力波动（约 8Hz）→ 车轮保持滚动 → 有效附着 μ×0.95 → 距离短、还能转向避让</li>
<li><b>ABS 关</b>：一脚锁死 → 车轮停转拖滑（气泡标记）→ 车身侧偏摆动 → 有效附着 μ×0.6 → 距离长 20~30%</li></ul>
<p><span class="hl">实验：ABS 开急刹记录距离 → 切「ABS 关」急刹再对比。注意看车轮一个滚一个停。</span></p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先 ABS 开急刹，松开复位后切 ABS 关再急刹——对比距离与车轮状态。');
    const steps = el('div', 'gj-steps');
    const mk = (label, fn) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.addEventListener('click', fn);
      steps.appendChild(b);
      return b;
    };
    steps.append(
      mk('🦶 急刹（当前模式）', () => applyBrake()),
      mk('松开复位', () => releaseBrake()),
      mk('ABS：开', () => { toggleAbs(true); cap.textContent = 'ABS 已开：再点急刹看点刹滚动。'; }),
      mk('ABS：关（对比）', () => { toggleAbs(false); cap.textContent = 'ABS 已关：再点急刹看抱死拖滑+车身侧偏。'; }),
    );
    c.append(cap, steps, mkHint('距离读数在右侧 hud：同一路面 ABS 与抱死相差 20~30%'));
  },
  hud(box) {
    const c = hudCard([
      ['ABS', 'ab', P.absOn ? '开' : '关'],
      ['车轮', 'ws', state.lockup > 0.5 ? '抱死停转' : '滚动'],
      ['制动距离', 'ds', `${calcDistance().toFixed(1)} m`],
      ['有效附着', 'me', calcMuEff().toFixed(2)],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ab.innerHTML = P.absOn ? '<span class="ev-good">开</span>' : '<span class="ev-bad">关</span>';
    c.ws.innerHTML = state.lockup > 0.5 ? '<span class="ev-bad">抱死停转</span>' : '<span class="ev-good">滚动</span>';
    c.ds.textContent = `${calcDistance().toFixed(1)} m`;
    c.me.textContent = calcMuEff().toFixed(2);
  },
});

CHAPTERS.push({
  title: '附着系数与制动距离',
  cam: { pos: [2, 20, 16], tgt: [0, 0, 4] },
  lesson: `<p>制动距离公式：<b>d = v² / (254 × φeff)</b>（60km/h 基准）——φeff = 路面附着 μ × 制动方式系数 k：</p>
<ul><li><b>干沥青 μ=0.8</b>：ABS 距离 ≈17.7m，抱死 ≈28.1m</li>
<li><b>湿沥青 μ=0.5</b>：ABS 距离 ≈28.3m，抱死 ≈45.0m</li>
<li><b>湿滑结冰 μ=0.2</b>：距离翻倍再翻倍——冬天慢开是硬道理</li></ul>
<p><span class="hl">拉「路面附着 μ」滑块：看 ABS 与抱死两种方式的制动距离一起变——路越滑，ABS 的价值越大。</span></p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '路面附着 μ', min: 0.15, max: 0.9, step: 0.05, value: P.mu, fmt: (v) => v.toFixed(2), onInput: (v) => { P.mu = v; } }));
    const chips = el('div', 'mat-chips');
    for (const [m, name] of SPEC.muOptions) {
      const b = el('button', 'mat-chip' + (P.mu === m ? ' on' : ''), `${name} μ=${m}`);
      b.type = 'button';
      b.addEventListener('click', () => { P.mu = m; chips.setSel(m); });
      chips.appendChild(b);
    }
    chips.setSel = (m) => [...chips.children].forEach((b, i) => b.classList.toggle('on', SPEC.muOptions[i][0] === m));
    c.appendChild(chips);
    c.appendChild(mkHint('附着每降一半，距离翻一倍——v² 在分子上，速度才是距离的最大变量'));
  },
  hud(box) {
    const c = hudCard([
      ['路面', 'rd', muLabel()],
      ['ABS 距离', 'da', `${(SPEC.vKmh * SPEC.vKmh / (254 * P.mu * 0.95)).toFixed(1)} m`],
      ['抱死距离', 'dl', `${(SPEC.vKmh * SPEC.vKmh / (254 * P.mu * 0.6)).toFixed(1)} m`],
      ['差值', 'df', `+${((SPEC.vKmh * SPEC.vKmh / (254 * P.mu * 0.6)) / (SPEC.vKmh * SPEC.vKmh / (254 * P.mu * 0.95)) * 100 - 100).toFixed(0)}%`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rd.textContent = muLabel();
    const da = SPEC.vKmh * SPEC.vKmh / (254 * P.mu * 0.95);
    const dl = SPEC.vKmh * SPEC.vKmh / (254 * P.mu * 0.6);
    c.da.textContent = `${da.toFixed(1)} m`;
    c.dl.textContent = `${dl.toFixed(1)} m`;
    c.df.textContent = `+${((dl / da) * 100 - 100).toFixed(0)}%`;
  },
});

CHAPTERS.push({
  title: '轮速传感器与故障退化',
  cam: { pos: [9, 5.2, 12.5], tgt: [15.4, 2.4, 7.4] },
  lesson: `<p>轮速传感器是 ABS 的眼睛——<b>故障分支演练</b>（对应标准「制动系统电子控制装置」）：</p>
<ul><li><b>传感器信号丢失</b>（脏污/损坏/齿圈缺齿）→ ABS 判定条件不成立 → <b>ABS 灯亮、系统退出</b></li>
<li>退出后<b>普通液压制动仍然有效</b>（踏板→主缸→轮缸链路独立）——但急刹必抱死</li>
<li>维修要点：先查传感器间隙与齿圈，再查线路，最后才换 ABS 总成</li></ul>
<p><span class="hl">分支：注入传感器故障看灯亮 → 故障态急刹必抱死 → 修复后灯灭恢复。</span></p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按顺序演练：注入故障 → 故障态急刹（必抱死）→ 修复 → 恢复态急刹（点刹保滚动）。');
    const steps = el('div', 'gj-steps');
    const mk = (label, fn) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.addEventListener('click', fn);
      steps.appendChild(b);
      return b;
    };
    steps.append(
      mk('⚡ 注入：左前轮速传感器失效', () => { failSensor(); cap.textContent = 'ABS 灯已点亮：系统退出。现在急刹试试——必然抱死。'; }),
      mk('🦶 故障态急刹', () => { P.absOn = true; applyBrake(); cap.textContent = '故障态急刹：全抱死拖滑（传感器坏了 ABS 开着也没用）。'; }),
      mk('🔧 修复传感器', () => { fixSensor(); cap.textContent = '信号恢复：灯灭、ABS 重新待命。再急刹验证。'; }),
      mk('🦶 恢复态急刹', () => { applyBrake(); cap.textContent = '恢复态急刹：点刹保滚动——ABS 回来了。'; }),
      mk('松开复位', () => releaseBrake()),
    );
    c.append(cap, steps, mkHint('ABS 灯亮 ≠ 不能刹车：普通制动还在，只是急刹会抱死'));
  },
  hud(box) {
    const c = hudCard([
      ['传感器', 'sn', state.sensorFail ? '<span class="ev-bad">左前故障</span>' : '正常'],
      ['ABS 灯', 'lp', state.absLampOn ? '<span class="ev-bad">常亮</span>' : '灭'],
      ['ABS 状态', 'ab', P.absOn && !state.sensorFail ? '待命' : '退出'],
      ['抱死', 'lk', state.lockup > 0.5 ? '是' : '否'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.sn.innerHTML = state.sensorFail ? '<span class="ev-bad">左前故障</span>' : '<span class="ev-good">正常</span>';
    c.lp.innerHTML = state.absLampOn ? '<span class="ev-bad">常亮</span>' : '灭';
    c.ab.innerHTML = P.absOn && !state.sensorFail ? '<span class="ev-good">待命</span>' : '<span class="ev-bad">退出</span>';
    c.lk.innerHTML = state.lockup > 0.5 ? '<span class="ev-bad">是</span>' : '否';
  },
});

CHAPTERS.push({
  title: 'ABS 使用与维护注意',
  cam: { pos: [2, 9, 11], tgt: [0, 1, 0] },
  lesson: `<p>ABS 使用与维护要点（对应标准「制动系统检修」）：</p>
<ul><li><b>紧急制动一脚踩住</b>：ABS 起动时踏板脉冲回弹是正常的，不要点踩</li>
<li><b>ABS 灯亮尽快检修</b>：普通制动仍在但急刹会抱死——雨雪天尤其危险</li>
<li><b>轮速传感器齿圈</b>：保养轮毂时检查齿圈有无缺齿、传感器气隙是否合格</li>
<li><b>制动液按周期更换</b>：ABS 液压单元对制动液含水量更敏感</li>
<li><b>部分车型 ABS 排气</b>需进诊断仪排气模式（液压单元内有残气时）</li></ul>
<p>3D 沙盘自由观察：四轮传感器→ABS 泵→警告灯的信号与油路关系。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看轮速传感器特写', () => { flyTo(VIEW_CAMS['sensor-near'].pos, VIEW_CAMS['sensor-near'].tgt); setPicked('sensor'); }));
    c.appendChild(mkBtn('看 ABS 泵特写', () => { flyTo(VIEW_CAMS['abs-near'].pos, VIEW_CAMS['abs-near'].tgt); setPicked('abs'); }));
    c.appendChild(mkHint('急刹演示在前面几章——本章重点是「修什么、怎么修」'));
  },
  hud(box) {
    const c = hudCard([
      ['踏板脉冲', 'pp', 'ABS 正常现象'],
      ['灯亮处置', 'll', '尽快检修'],
      ['齿圈气隙', 'ag', '按维修手册'],
      ['制动液', 'bf', '按周期更换'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [10, 20, 30], tgt: [0, 1, 0] },
  lesson: `<p>制动/ABS 作业安全十条（对应标准「安全操作与劳动保护知识」）：</p>
<div class="gj-safe">
<div>举升车辆必须支撑稳固，禁止只靠举升机作业</div>
<div>制动液有毒有腐蚀，接触皮肤立即清水冲洗</div>
<div>ABS 灯亮的车禁止交付出车</div>
<div>检修轮速传感器先断电瓶负极（防静电损坏电脑）</div>
<div>齿圈磁化或缺齿必须更换，禁敲击校正</div>
<div>制动液远离油漆面与明火（易燃）</div>
<div>排气用透明软管接瓶，废液统一回收</div>
<div>摩擦片粉尘勿用压缩空气吹，湿布擦拭</div>
<div>装复后必须<b>路试制动</b>，确认 ABS 自检灯熄灭</div>
<div>路试 ABS 点刹功能选空旷湿滑场地，禁占道实验</div>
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
    const key = 'edulab-gjabs-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'abs-near', 'sensor-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 1 && i <= 2) { P.absOn = true; state.brakeTarget = 0.8; state.brakeK = 0.8; }   // 抱死/对比章：刹车态
    if (i === 2) { P.absOn = false; state.lockup = 1; state.wheelSpin = 0; }                  // 对比章：抱死定格
    if (i === 4) { state.sensorFail = true; state.absLampOn = true; if (absLampMesh) absLampMesh.material.emissive.setHex(0xd9a23a); } // 故障章：灯亮态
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
  stepBrake(dt);
  // 车轮旋转（前左与后右详做轮）
  machine.traverse((o) => {
    if (o.userData && o.userData.spin && o.userData.spin.isGroup) {
      o.userData.spin.rotation.z = -state.wheelSpin * 3;
    }
  });
  // 储液罐液位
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

window.__gjAbsSystem = {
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
  setParams(o) {
    Object.assign(P, o);
    if (o.absOn !== undefined) P.absOn = !!o.absOn;
    if (o.mu !== undefined) P.mu = o.mu;
  },
  applyBrake,
  releaseBrake,
  toggleAbs,
  failSensor,
  fixSensor,
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      pedal: P.pedal,
      mu: P.mu,
      absOn: P.absOn,
      sensorFail: state.sensorFail,
      absLampOn: state.absLampOn,
      lockup: +state.lockup.toFixed(2),
      brakeK: +(state.brakeK || 0).toFixed(2),
      vCur: +state.vCur.toFixed(1),
      distance: +calcDistance().toFixed(1),
      muEff: +calcMuEff().toFixed(2),
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  frameBuild();
  frontBuild();
  sensorBuild();
  pipeBuild();
  wheelBuild('RF', 'simple');
  wheelBuild('LF', 'disc');
  wheelBuild('RR', 'simple');
  wheelBuild('LL', 'drum');
  bindParts(machine);
  scene.add(machine);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjAbsSystem.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-abs-system] boot failed:', err);
}
window.addEventListener('resize', onResize);
