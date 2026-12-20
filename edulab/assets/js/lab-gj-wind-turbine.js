/* EduLab · 工匠学院 lab-gj-wind-turbine.js — 风电机组运维三维互动实训（风电场运行维护方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整建，场景为风电机组剖视工位）。
   培训依据：〈风电场运行维护〉教学参考口径，国家职业标准文本未入库（风电相关职业标准参用·教学口径，禁编造标准条目号）；
     页面读数为教学口径演示值（机型参数按教学常识简化：80 m 风轮·切入 3 m/s·额定 12 m/s·切出 25 m/s·Cp=0.42，非真实机型表）。
   教学核心：风电机组剖视（基础/塔筒剖缝/机舱半透明壳+齿轮箱+发电机/偏航齿圈/轮毂+三叶片/塔内控制柜+爬梯/风速风向仪）+
     叶片旋转动画（转速联动）+ 教学式联动：
     风轮扫掠面积 A = π×40² = 5026.5 m²；P = 0.5×1.225×A×v³×Cp/1000（kW）＝1.2931×v³；
     三段式：v<3 待机顺桨 / 3≤v<12 最优桨距 β=0 / 12≤v≤25 恒功率（P 钳制 2234.4 kW）β=(v−12)×2.2 / v>25 切出；
     偏航对风：有效风速 v_eff = v×cosγ，功率按 v_eff³ 折减（cos³ 律）；
     超风速顺桨分支双向（v>25 → β=90°+停机+切出告警 / 风速回落 ≤25 → 解除顺桨清警恢复）。
   教学参数：风速 v 0~30 m/s（标称 8）；偏航误差 γ 0~45°（标称 0）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|hub-near|nacelle-near|gearbox-near|yaw-near|tower-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量与教学式 ============================== */

const SPEC = {
  vMin: 0, vMax: 30, vNom: 8,        // 风速 m/s
  yawMin: 0, yawMax: 45, yawNom: 0,  // 偏航误差 °
  cutIn: 3, rated: 12, cutOut: 25,   // 切入/额定/切出 m/s（教学机型）
  cp: 0.42, rho: 1.225, rotorR: 40,  // 风能利用系数 / 空气密度 / 风轮半径 m
};
const AREA = Math.PI * SPEC.rotorR * SPEC.rotorR;              // 扫掠面积 ≈ 5026.5 m²
const kPow = 0.5 * SPEC.rho * AREA * SPEC.cp / 1000;           // 1.2931 kW/(m/s)³
const P_RATED = +(kPow * Math.pow(SPEC.rated, 3)).toFixed(1);  // 额定功率 2234.4 kW

const P = { v: SPEC.vNom, yawErr: SPEC.yawNom };
const state = { alarm: null };

// 有效风速（偏航 cos 折减）：v_eff = v×cosγ
const calcVeil = () => P.v * Math.cos(P.yawErr * Math.PI / 180);
// 桨距角（教学分段式）：<3 待机顺桨 90 / 3~12 最优 0 / 12~25 (v−12)×2.2 / >25 顺桨 90
const calcBeta = () => (P.v > SPEC.cutOut || P.v < SPEC.cutIn)
  ? 90
  : (P.v >= SPEC.rated ? +((P.v - SPEC.rated) * 2.2).toFixed(1) : 0);
// 机组状态：cutout 切出保护 / standby 待机 / run 运行
const calcStatus = () => P.v > SPEC.cutOut ? 'cutout' : (P.v < SPEC.cutIn ? 'standby' : 'run');
// 转速（教学式）：运行段 rpm = min(17.4, v×1.45)，停机/待机 0
const calcRpm = () => {
  if (calcStatus() !== 'run') return 0;
  return +Math.min(17.4, P.v * 1.45).toFixed(1);
};
// 发电功率（kW，教学式）：停机/待机 0；运行 min(1.2931×(v·cosγ)³, 额定)
const calcPower = () => {
  if (calcStatus() !== 'run') return 0;
  return +Math.min(kPow * Math.pow(calcVeil(), 3), P_RATED).toFixed(1);
};
// 偏航 cos³ 律功率损失占比
const yawLoss = () => +(1 - Math.pow(Math.cos(P.yawErr * Math.PI / 180), 3)).toFixed(4);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 风电机组运维场。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 30, 90);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(8, 7, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 60;
  controls.target.set(0, 4, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(11, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 18; keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-10, 8, -9);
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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(20, 9), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(12, 10, 15); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  grass: () => stdMat(0x6f8f5e, 0.95, 0.02),
  pad: () => stdMat(0x9a938a, 0.9, 0.05),
  concrete: () => stdMat(0xa8a5a0, 0.92, 0.04),
  tower: () => { const m = stdMat(0xd9dde2, 0.4, 0.45); m.side = THREE.DoubleSide; return m; },
  towerIn: () => { const m = stdMat(0x8d949c, 0.6, 0.4); m.side = THREE.DoubleSide; return m; },
  towerFar: () => stdMat(0xe6e9ee, 0.5, 0.3),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  nacBody: () => stdMat(0xe8ebee, 0.45, 0.35),
  shell: () => { const m = stdMat(0xdde5ec, 0.4, 0.3); m.transparent = true; m.opacity = 0.3; m.depthWrite = false; return m; },
  hub: () => stdMat(0xeef1f4, 0.4, 0.4),
  blade: () => stdMat(0xf2f5f8, 0.42, 0.25),
  gearbox: () => stdMat(0xd08a2e, 0.5, 0.5),
  genBody: () => stdMat(0x3a6a8f, 0.45, 0.55),
  yawGear: () => stdMat(0x8a929c, 0.35, 0.8),
  motor: () => stdMat(0x9a4a3a, 0.5, 0.55),
  cabinet: () => stdMat(0x2b3238, 0.6, 0.3),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampR: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 });
    m.userData.keepEmissive = true;
    return m;
  },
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


/* 部件注册表（点选识别 + 标签，≥8） */
const partByKey = {};
const PARTS = [
  { key: 'foundation', name: '基础与承台', anchor: [0, 1.4, 2.8], desc: '风电机组钢筋混凝土基础：承载整机倾覆力矩与疲劳荷载——基础环与塔筒法兰的螺栓力矩是定期维护的重点检查项（教学剖视）。' },
  { key: 'tower', name: '塔筒（剖开）', anchor: [0, 12, 1.3], desc: '锥形钢塔筒（教学剖开见壁厚与内梯）：把轮子系统举到高空切风面；塔筒振动与法兰螺栓松动是运维巡检要点——爬梯入内作业须双钩防坠。' },
  { key: 'cabinet', name: '塔底控制柜', anchor: [0.45, 3.4, 1.2], desc: '塔底控制柜（变流与控制）：采集风速/转速/功率/振动等信号并执行变桨与偏航指令——本屏实时显示风速、桨距角、功率与机组状态（教学口径）。' },
  { key: 'yaw', name: '偏航系统', anchor: [0, 24.4, 1.2], desc: '偏航齿圈+偏航电机：驱动机舱旋转始终对风——对风偏差 γ 使有效风速按 cos 折减、功率按 cos³γ 损失（30° 偏差损失约 35%，本页第 6 章联动）。' },
  { key: 'nacelle', name: '机舱（半透明壳）', anchor: [0, 26.2, 1.3], desc: '机舱壳罩住传动链与控制系统（教学半透明剖视）：内含主轴—齿轮箱—发电机布置；机舱罩密封与加热除湿是沿海/高湿风场的日常维护项。' },
  { key: 'gearbox', name: '齿轮箱', anchor: [0, 25.9, -0.6], desc: '齿轮箱把叶轮每分钟十几转的低转速升到发电机需要的上千转（教学增速示意）——油温/油位与齿面点蚀是齿轮箱运维三大检查点。' },
  { key: 'generator', name: '发电机', anchor: [0, 26.0, 1.6], desc: '发电机把机械能转为电能（经变流器并网，教学示意）：绕组温度与轴承温升是状态监视重点——超温告警须降载或停机检查。' },
  { key: 'hub', name: '轮毂', anchor: [0, 26.0, -3.4], desc: '轮毂连接三支叶片并内藏变桨机构（教学剖面）：三套变桨轴承独立驱动，任一支故障即降功率或顺桨停机。' },
  { key: 'blade', name: '叶片×3', anchor: [0, 32, -3.6], desc: '三支叶片捕获风能（叶轮旋转）：桨距角 β 改变攻角调节功率——超风速顺桨 90° 让叶片失速卸载保护整机（本页第 5 章双向分支）。' },
  { key: 'anemometer', name: '风速风向仪', anchor: [2.3, 27.8, 0.4], desc: '机舱顶风速仪与风向标：为偏航对风与变桨控制提供实时风况信号——结冰或卡滞会误触发控制逻辑，是冬季巡检必查项。' },
];

function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}
/* ============================== 场景建模 ============================== */

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

let machine = new THREE.Group();
machine.name = 'wind-turbine';

let nacelleGroup = null;   // 机舱组（偏航旋转载体）
let rotorGroup = null;     // 轮毂+叶片（旋转）
let lampRed = null;        // 告警灯
let screenMesh = null;     // 塔底控制柜屏
const rotorsFar = [];      // 远景风机叶轮（氛围）

function floorBuild() {
  machine.add(mesh(new THREE.CircleGeometry(80, 48), CM.grass(), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(mesh(box(10, 0.34, 10), CM.pad(), { p: [0, 0.17, 0], recv: true }));
}

function foundationBuild() {
  const g = partGroup(machine, 'foundation');
  g.add(mesh(box(5.4, 1.3, 5.4), CM.concrete(), { p: [0, 1.0, 0], cast: true, recv: true, name: 'part-foundation' }));
  g.add(mesh(box(3.2, 0.5, 3.2), CM.concrete(), { p: [0, 1.9, 0], cast: true, name: 'part-foundation' }));
  g.add(mesh(cyl(1.3, 1.3, 0.24, 28), CM.steelD(), { p: [0, 2.26, 0], cast: true, name: 'part-foundation' }));
}

function towerBuild() {
  const g = partGroup(machine, 'tower');
  const hole = 0.56;
  g.add(mesh(new THREE.CylinderGeometry(0.62, 1.15, 22, 28, 1, true, hole / 2, Math.PI * 2 - hole), CM.tower(), { p: [0, 13.3, 0], cast: true, name: 'part-tower' }));
  g.add(mesh(new THREE.CylinderGeometry(0.54, 1.05, 22, 28, 1, true, hole / 2 + 0.04, Math.PI * 2 - hole - 0.08), CM.towerIn(), { p: [0, 13.3, 0], name: 'part-tower' }));
  // 内爬梯（立板+横档）
  g.add(mesh(box(0.44, 20, 0.06), CM.steelD(), { p: [-0.62, 13.0, -0.5], r: [0, 0.35, 0], name: 'part-tower' }));
  g.add(mesh(box(0.44, 0.05, 0.1), CM.steel(), { p: [-0.55, 8.4, -0.28], r: [0, 0.35, 0], name: 'part-tower' }));
  g.add(mesh(box(0.44, 0.05, 0.1), CM.steel(), { p: [-0.6, 15.4, -0.36], r: [0, 0.35, 0], name: 'part-tower' }));
}

function cabinetBuild() {
  const g = partGroup(machine, 'cabinet');
  g.add(mesh(box(1.0, 1.9, 0.5), CM.cabinet(), { p: [0.42, 3.6, 0.52], cast: true, name: 'part-cabinet' }));
  screenMesh = mesh(box(1.44, 1.0, 0.06), CM.screenFace(), { p: [0.42, 3.75, 0.8] });
  g.add(screenMesh);
}

function yawBuild() {
  const g = partGroup(machine, 'yaw');
  g.add(mesh(cyl(0.95, 0.98, 0.3, 32), CM.yawGear(), { p: [0, 24.5, 0], cast: true, name: 'part-yaw' }));
  g.add(mesh(box(0.44, 0.32, 0.52), CM.motor(), { p: [0.85, 24.82, 0.35], r: [0, 0.6, 0], cast: true, name: 'part-yaw' }));
  g.add(mesh(box(0.44, 0.32, 0.52), CM.motor(), { p: [-0.75, 24.82, -0.6], r: [0, -2.2, 0], cast: true, name: 'part-yaw' }));
}

function nacelleBuild() {
  nacelleGroup = new THREE.Group();
  machine.add(nacelleGroup);
  // 机架底盘
  nacelleGroup.add(mesh(box(2.7, 0.5, 2.0), CM.steelD(), { p: [0, 24.95, 0], cast: true, name: 'part-nacelle' }));
  // 半透明机舱壳（剖视）+ 尾罩
  nacelleGroup.add(mesh(box(5.2, 2.3, 2.3), CM.shell(), { p: [0, 26.3, 0], cast: true, name: 'part-nacelle' }));
  nacelleGroup.add(mesh(box(1.2, 1.5, 1.5), CM.nacBody(), { p: [3.0, 26.2, 0], cast: true, name: 'part-nacelle' }));
  // 主轴（轮毂→齿轮箱）
  nacelleGroup.add(mesh(cyl(0.28, 0.28, 1.5, 18), CM.steel(), { r: [Math.PI / 2, 0, 0], p: [0, 26.3, -1.9], cast: true, name: 'part-nacelle' }));
  // 告警灯（机舱顶后部）
  lampRed = mesh(cyl(0.09, 0.11, 0.18, 12), CM.lampR(), { p: [2.3, 27.65, -0.45] });
  nacelleGroup.add(lampRed);
}

function gearboxBuild() {
  const g = partGroup(nacelleGroup, 'gearbox');
  g.add(mesh(box(1.7, 1.5, 1.5), CM.gearbox(), { p: [0, 26.3, -0.6], cast: true, name: 'part-gearbox' }));
  g.add(mesh(cyl(0.5, 0.5, 0.14, 18), CM.steelD(), { r: [Math.PI / 2, 0, 0], p: [0, 26.3, -1.5], cast: true, name: 'part-gearbox' }));
  g.add(mesh(cyl(0.12, 0.12, 0.9, 12), CM.steel(), { r: [Math.PI / 2, 0, 0], p: [0, 26.3, 0.55], cast: true, name: 'part-gearbox' }));
}

function generatorBuild() {
  const g = partGroup(nacelleGroup, 'generator');
  g.add(mesh(cyl(0.62, 0.62, 1.5, 20), CM.genBody(), { r: [Math.PI / 2, 0, 0], p: [0, 26.3, 1.55], cast: true, name: 'part-generator' }));
  g.add(mesh(cyl(0.66, 0.66, 0.14, 20), CM.steelD(), { r: [Math.PI / 2, 0, 0], p: [0, 26.3, 0.85], cast: true, name: 'part-generator' }));
  g.add(mesh(box(1.2, 0.28, 1.7), CM.steelD(), { p: [0, 25.4, 1.55], cast: true, name: 'part-generator' }));
}

function rotorBuild() {
  rotorGroup = new THREE.Group();
  rotorGroup.position.set(0, 26.3, -3.2);
  rotorGroup.add(mesh(cyl(0.72, 0.85, 1.1, 22), CM.hub(), { r: [Math.PI / 2, 0, 0], cast: true, name: 'part-hub' }));
  rotorGroup.add(mesh(cyl(0.72, 0.6, 0.5, 22), CM.hub(), { r: [-Math.PI / 2, 0, 0], p: [0, 0, -0.75], cast: true, name: 'part-hub' }));
  rotorGroup.add(mesh(cyl(0.34, 0.34, 0.4, 14), CM.steelD(), { r: [Math.PI / 2, 0, 0], p: [0, 0, -0.3], name: 'part-hub' }));
  for (let i = 0; i < 3; i++) {
    const spin = new THREE.Group();
    spin.rotation.z = i * Math.PI * 2 / 3;
    spin.add(mesh(cyl(0.46, 0.52, 1.3, 12), CM.blade(), { p: [0, 1.15, 0], cast: true, name: 'part-blade' }));
    const panel = mesh(cyl(0.10, 0.42, 9.6, 10), CM.blade(), { p: [0, 6.05, 0], cast: true, name: 'part-blade' });
    panel.scale.z = 0.26;
    spin.add(panel);
    rotorGroup.add(spin);
  }
  nacelleGroup.add(rotorGroup);
}

function anemometerBuild() {
  const g = partGroup(nacelleGroup, 'anemometer');
  g.add(mesh(cyl(0.03, 0.03, 0.8, 8), CM.steelD(), { p: [2.3, 28.1, 0.35], name: 'part-anemometer' }));
  g.add(mesh(box(0.3, 0.05, 0.05), CM.steel(), { p: [2.42, 28.55, 0.35], name: 'part-anemometer' }));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    g.add(mesh(new THREE.SphereGeometry(0.055, 8, 8), CM.steel(), { p: [2.42 + Math.cos(a) * 0.16, 28.44, 0.35 + Math.sin(a) * 0.16], name: 'part-anemometer' }));
  }
}

function farTurbines() {
  const make = (x, z, s) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.add(mesh(cyl(0.3 * s, 0.55 * s, 15 * s, 10), CM.towerFar(), { p: [0, 7.5 * s, 0] }));
    g.add(mesh(box(2.5 * s, 0.95 * s, 0.95 * s), CM.nacBody(), { p: [0, 15.3 * s, 0] }));
    const rot = new THREE.Group();
    rot.position.set(0, 15.3 * s, -0.75 * s);
    rot.add(mesh(cyl(0.35 * s, 0.42 * s, 0.55 * s, 10), CM.hub(), { r: [Math.PI / 2, 0, 0] }));
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      rot.add(mesh(box(0.5 * s, 6.6 * s, 0.1 * s), CM.blade(), { p: [-Math.sin(a) * 3.9 * s, Math.cos(a) * 3.9 * s, 0], r: [0, 0, a] }));
    }
    g.add(rot);
    rotorsFar.push(rot);
    machine.add(g);
  };
  make(-40, -34, 1.15);
  make(34, -52, 0.95);
}
/* ============================== 状态与运行动态 ============================== */

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

const STATUS_TXT = { run: '并网运行', standby: '待机等风', cutout: '顺桨停机' };

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`风速 ${P.v.toFixed(1)}  偏航偏差 ${P.yawErr.toFixed(0)}°`, 32, 66);
  ctx.fillText(`有效风速 ${calcVeil().toFixed(1)} m/s`, 32, 126);
  ctx.fillText(`桨距角 β = ${calcBeta().toFixed(1)}°`, 32, 186);
  ctx.fillText(`功率 ${calcPower().toFixed(1)} / 额定 ${P_RATED.toFixed(1)} kW`, 32, 246);
  ctx.fillText(`转速 ${calcRpm().toFixed(1)} rpm`, 32, 306);
  const st = calcStatus();
  ctx.fillStyle = (st === 'cutout') ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(st === 'cutout' ? '切出保护：顺桨停机' : `状态：${STATUS_TXT[st]}`, 32, 358);
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  if (nacelleGroup) nacelleGroup.rotation.y = P.yawErr * Math.PI / 180;
  if (lampRed) lampRed.material.emissiveIntensity = state.alarm ? 1.3 : 0.3;
  drawScreen();
  hudRefresh();
}

function stepAnim(dt) {
  const rpm = calcRpm();
  if (rotorGroup) rotorGroup.rotation.z -= dt * rpm * 0.105;
  for (const r of rotorsFar) r.rotation.z -= dt * 0.55;
}

/* 风速设定（超风速顺桨分支双向） */
function setWind(v) {
  P.v = THREE.MathUtils.clamp(v, SPEC.vMin, SPEC.vMax);
  const cut = P.v > SPEC.cutOut;
  if (cut && !state.alarm) {
    setAlarm('超风速切出保护告警：风速 ' + P.v.toFixed(1) + ' m/s 超过切出值 25——叶片顺桨 90°、机组停机，风速回落并确认后方可重启');
  } else if (!cut && state.alarm && state.alarm.includes('切出')) {
    clearAlarm();
    toast('✓ 风速回落至切出值以下：解除顺桨保护——桨距角回工作位置，机组恢复运行', 'ok', 3800);
  }
  applyParams();
}

/* 偏航误差设定（cos³ 律联动） */
function setYaw(deg) {
  P.yawErr = THREE.MathUtils.clamp(deg, SPEC.yawMin, SPEC.yawMax);
  if (P.yawErr >= 30) {
    toast('偏航对风偏差 ' + P.yawErr.toFixed(0) + '°：功率按 cos³ 折减损失 ' + (yawLoss() * 100).toFixed(1) + '%——检查偏航电机与风向标', 'warn', 3800);
  }
  applyParams();
}

function checkEval() {
  const st = calcStatus();
  const bad = st === 'cutout' || state.alarm != null;
  showEval('机组工况复核（教学口径）', [
    ['风速', `${P.v.toFixed(1)} m/s`, false],
    ['有效风速', `${calcVeil().toFixed(1)} m/s`, P.yawErr >= 30],
    ['桨距角 β', `${calcBeta().toFixed(1)}°`, false],
    ['发电功率', `${calcPower().toFixed(1)} kW（额定 ${P_RATED.toFixed(1)}）`, false],
    ['转速', `${calcRpm().toFixed(1)} rpm`, false],
    ['机组状态', st === 'run' ? '并网运行' : (st === 'standby' ? '待机等风' : '顺桨停机 ⚠'), st === 'cutout'],
    ['偏航损失', `cos³γ 折减 ${(yawLoss() * 100).toFixed(1)}%`, P.yawErr >= 30],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '机组处于切出保护或告警态——确认风速回落后解除顺桨，检查变桨与偏航系统复归正常再并网。' : '机组工况正常——按巡检要点复查塔筒螺栓力矩、齿轮箱油位与对风偏差记录。');
}

function resetAll() {
  clearAlarm();
  P.v = SPEC.vNom; P.yawErr = SPEC.yawNom;
  applyParams();
}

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
  const show = (v) => (fmt ? fmt(v) : v) + unit;
  const val = el('span', 'ctl-val', show(value));
  const apply = () => {
    const v = parseFloat(inp.value);
    val.textContent = show(v);
    onInput && onInput(v);
  };
  inp.addEventListener('input', apply);
  wrap.append(lab, inp, val);
  wrap.setValue = (v) => { inp.value = v; apply(); };
  return wrap;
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

/* 简易复核弹层 */
function showEval(title, rows, foot) {
  if (STILL) return;
  let ov = document.querySelector('.gj-eval');
  if (!ov) {
    ov = el('div', 'gj-eval');
    const card = el('div', 'gj-eval-card');
    ov.appendChild(card);
    els.stage.appendChild(ov);
    const close = el('button', 'ctl-btn', '关闭');
    close.type = 'button';
    close.addEventListener('click', () => ov.classList.remove('show'));
    card.appendChild(close);
  }
  const card = ov.querySelector('.gj-eval-card');
  let h = `<h3>${title}</h3><table class="gj-eval-t">`;
  for (const [k, v, bad] of rows) h += `<tr class="${bad ? 'bad' : 'ok'}"><td>${k}</td><td>${v}</td></tr>`;
  h += `</table><p>${foot}</p>`;
  const old = card.querySelector('.gj-eval-body');
  if (old) old.remove();
  const body = el('div', 'gj-eval-body', h);
  card.insertBefore(body, card.firstChild);
  ov.classList.add('show');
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



let screenCanvas = null;
function drawScreenInit() {
  if (!screenMesh) return;
  screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512; screenCanvas.height = 384;
  const tex = new THREE.CanvasTexture(screenCanvas);
  screenMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  screenMesh.material.map.image = screenCanvas;
  drawScreen();
}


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
  front: { pos: [0, 16, 62], tgt: [0, 15, 0] },
  side: { pos: [58, 18, 26], tgt: [0, 14, 0] },
  left: { pos: [-52, 16, 32], tgt: [0, 14, 0] },
  right: { pos: [50, 17, 30], tgt: [-2, 14, 0] },
  top: { pos: [0, 56, 8], tgt: [0, 4, 0] },
  near: { pos: [11, 13, 34], tgt: [0, 12, 0] },
  far: { pos: [86, 36, 86], tgt: [0, 16, 0] },
  'hub-near': { pos: [4.2, 28.4, 8.5], tgt: [0, 26.3, -3.3] },
  'nacelle-near': { pos: [6.5, 27.2, 7.5], tgt: [0.2, 26.2, 0.2] },
  'gearbox-near': { pos: [2.6, 26.6, 3.6], tgt: [0.4, 26.2, -0.3] },
  'yaw-near': { pos: [3.0, 23.8, 4.8], tgt: [0, 24.5, 0] },
  'tower-near': { pos: [4.2, 5.8, 7.4], tgt: [0.3, 3.6, 0.4] },
};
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
    v.copy(d._anchor).project(camera);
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
  { q: '风速达到额定值 12 m/s 后继续增大，机组发电功率如何变化（教学机型）？', opts: ['继续按三次方增大', '保持额定功率不再上升，桨距角开始限制功率', '立即停机', '先降后升'], correct: 1, why: '三段式功率曲线：额定风速以上靠增大桨距角 β 限制捕获功率，机组恒功率运行——本页 P = 1.2931×v³ 只在 3~12 m/s 段成立，v≥12 钳制在 2234.4 kW。' },
  { q: '按教学式 P = 0.5×1.225×5026.5×v³×0.42/1000，v=6 m/s 时功率约为？', opts: ['约 280 kW', '约 560 kW', '约 120 kW', '约 1100 kW'], correct: 0, why: 'P = 1.2931×6³ = 1.2931×216 ≈ 279.3 kW——功率与风速三次方成正比，所以风速是发电收益最敏感的变量（本页第 3 章滑块联动）。' },
  { q: '风速超过切出值 25 m/s 时，机组的正确保护动作是？', opts: ['满发运行', '叶片顺桨 90° 停机，风速回落并确认后再重启', '提高转速抗风', '只收桨不停机'], correct: 1, why: '超风速顺桨保护：β→90° 叶片失速卸载、机组停机防飞车（本页双向分支）——大风过后风速回稳才复位，带病强并可能超速损坏传动链。' },
  { q: '阵风切出停机后，风速回落到 20 m/s，正确处置是？', opts: ['继续保持停机等人工拆桨', '解除顺桨保护、桨距角回工作位置恢复运行', '立刻把叶片转到 0° 全速并网', '先降低塔筒高度'], correct: 1, why: '风速回落到切出值以内即满足重启条件：解除顺桨、桨距角按风速逻辑回位（本页告警自动清除并 toast 确认）——人工仅需复核变桨系统无故障。' },
  { q: '机舱对风偏差 30° 时，按有效风速 v×cosγ 折减，功率损失约为？', opts: ['约 10%', '约 35%', '约 50%', '不变'], correct: 1, why: 'cos30°≈0.866，功率按 (v·cosγ)³ = cos³30° ≈ 0.65 倍——损失约 35%（本页第 6 章滑块联动），所以偏航对风精度直接关系发电量。' },
  { q: '机舱剖视中齿轮箱的作用是？', opts: ['把叶轮低转速升到发电机需要的高转速', '储存液压油', '支撑塔筒', '给叶片加热'], correct: 0, why: '叶轮每分钟十几转、发电机需要上千转——齿轮箱增速匹配转速（教学示意）；油温油位与齿面状态是齿轮箱运维三大检查点（本页部件卡）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '功率三段/顺桨保护/偏航折减/结构剖视四关都过了，风电机组运维的要点就算过关。' : '回看第 3/4/6 章，重点复查功率曲线与超风速顺桨分支。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}



/* ============================== 章节内容（7 章） ============================== */

CHAPTERS.push({
  title: '岗位与风电运维认知',
  lesson: `<p>〈风电场运行维护〉岗位（教学参考口径）核心工作：<b>机组巡检、故障处理、定期维护、状态监视</b>——运维质量直接决定可利用率与发电量。</p><p>本页教学机型参数（口径）：80 m 风轮（A=π×40²≈5026.5 m²）、切入 3 m/s、额定 12 m/s、切出 25 m/s、Cp=0.42。机组结构：基础→塔筒（剖开见爬梯与控制柜）→偏航齿圈→机舱（半透明剖视：齿轮箱/发电机）→轮毂+三叶片。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['风速', 'v'], ['发电功率', 'p'], ['叶轮转速', 'rpm'], ['机组状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('v', `${P.v.toFixed(1)} m/s`);
      hud.set('p', `${calcPower().toFixed(1)} kW`);
      hud.set('rpm', `${calcRpm().toFixed(1)} rpm`);
      hud.set('st', STATUS_TXT[calcStatus()]);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 16, 62], tgt: [0, 15, 0] },
});
CHAPTERS.push({
  title: '机组结构与剖视',
  lesson: `<p>剖视要点：塔筒锥筒剖开见<b>壁厚+内爬梯</b>；塔底控制柜采集风况与状态信号；塔顶<b>偏航齿圈</b>连接机舱；机舱半透明壳内看传动链：<b>主轴→齿轮箱→发电机</b>；轮毂内藏三套变桨机构。</p><p>运维视角记结构：巡检动线即「塔底柜→爬梯→机舱平台→轮毂」，每一站对应一组检查表（螺栓力矩/油位/温升/对风）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['塔筒', 'tw'], ['机舱', 'nc'], ['传动链', 'tr'], ['偏航', 'yw'],
    ]);
    c.appendChild(hud.el);
    hud.set('tw', '锥筒剖开·内梯可见');
    hud.set('nc', '半透明壳剖视');
    hud.set('tr', '主轴→齿轮箱→发电机');
    hud.set('yw', '齿圈+双电机');
  },
  hud(c) { const h = hudCard([['剖视', 'p'], ['巡检动线', 'l']]); c.appendChild(h.el); h.set('p', '塔筒/机舱/传动链'); h.set('l', '柜→梯→舱→毂'); return h; },
  cam: { pos: [6.5, 27.2, 7.5], tgt: [0.2, 26.2, 0.2] },
});
CHAPTERS.push({
  title: '风能捕获与功率曲线',
  lesson: `<p>教学式：<b>P = 0.5×1.225×A×v³×Cp/1000</b>，A=π×40²≈5026.5 m²、Cp=0.42（贝茨极限 0.593，实际机组做不到极限——教学取常用值），化简 <b>P = 1.2931×v³ kW</b>。</p><p>拖动风速滑块看三次方跳变：v=6→约 279 kW；v=12 到达额定 2234.4 kW 后<b>恒功率</b>（教学机型约 2.2 MW 等级）——「风速翻倍、功率翻八倍」是风资源评估的第一直觉。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '风速 v', min: SPEC.vMin, max: SPEC.vMax, step: 0.5, value: P.v, unit: ' m/s', fmt: (v) => v.toFixed(1), onInput: (v) => { setWind(v); this._sync(); } }));
    const hud = hudCard([
      ['风速', 'v'], ['v³', 'v3'], ['发电功率', 'p'], ['额定功率', 'pr'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('v', `${P.v.toFixed(1)} m/s`);
      hud.set('v3', `${Math.pow(P.v, 3).toFixed(0)}`);
      hud.set('p', `${calcPower().toFixed(1)} kW`);
      hud.set('pr', `${P_RATED.toFixed(1)} kW`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6, 20, 46], tgt: [0, 16, 0] },
});
CHAPTERS.push({
  title: '风速桨距联动',
  lesson: `<p>桨距角 β 分段逻辑（教学式）：<b>待机（v&lt;3）β=90°顺桨等风</b>；最优区（3~12）β=0°最大捕获；额定上（12~25）<b>β=(v−12)×2.2°</b> 限制功率；超速（v&gt;25）β=90°顺桨保护。</p><p>拖风速观察 β 与转速：转速教学式 rpm = min(17.4, v×1.45)——额定前转速随风升、额定后恒转速恒功率（变桨+变流共同稳住输出）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '风速 v', min: SPEC.vMin, max: SPEC.vMax, step: 0.5, value: P.v, unit: ' m/s', fmt: (v) => v.toFixed(1), onInput: (v) => { setWind(v); this._sync(); } }));
    const hud = hudCard([
      ['风速', 'v'], ['桨距角 β', 'b'], ['桨距模式', 'm'], ['叶轮转速', 'rpm'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const st = calcStatus();
      hud.set('v', `${P.v.toFixed(1)} m/s`);
      hud.set('b', `${calcBeta().toFixed(1)}°`);
      hud.set('m', st === 'run' ? (P.v < SPEC.rated ? '最优捕获区' : '恒功率限桨区') : (st === 'standby' ? '待机顺桨' : '切出顺桨'));
      hud.set('rpm', `${calcRpm().toFixed(1)} rpm`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.2, 28.4, 8.5], tgt: [0, 26.3, -3.3] },
});
CHAPTERS.push({
  title: '超风速顺桨分支（双向）',
  lesson: `<p><b>触发</b>：v&gt;25 m/s → 切出保护——叶片顺桨 90°、机组停机、告警灯亮（防飞车与传动链过载）。</p><p><b>解除</b>：风速回落到 ≤25 → 解除顺桨、桨距角回工作位置、清警恢复运行。<b>双向演示</b>：拖风速过 25 看停机告警，再拖回 20 看自动复位——「等风稳了再复位」是顺桨保护的纪律。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '风速 v', min: SPEC.vMin, max: SPEC.vMax, step: 0.5, value: P.v, unit: ' m/s', fmt: (v) => v.toFixed(1), onInput: (v) => { setWind(v); this._sync(); } }));
    c.appendChild(mkWideBtn('对风与工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['风速', 'v'], ['桨距角 β', 'b'], ['机组状态', 'st'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const st = calcStatus();
      hud.set('v', `${P.v.toFixed(1)} m/s`);
      hud.set('b', `${calcBeta().toFixed(1)}°`);
      hud.set('st', STATUS_TXT[st]);
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [8, 28, 18], tgt: [0, 24, -2] },
});
CHAPTERS.push({
  title: '偏航对风与运维要点',
  lesson: `<p>偏航系统（齿圈+电机）让机舱始终迎风。对风偏差 γ 的代价：<b>有效风速 v_eff = v×cosγ，功率按 v_eff³ 折减</b>——γ=30° 损失约 35%、γ=45° 损失约 65%。</p><p>运维要点（教学口径）：对风偏差记录与风向标校核、塔筒法兰螺栓力矩、齿轮箱油位油温、叶片表面检查、变桨轴承润滑——巡检表按点闭环，异常必回单。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '偏航误差 γ', min: SPEC.yawMin, max: SPEC.yawMax, step: 5, value: P.yawErr, unit: '°', fmt: (v) => v.toFixed(0), onInput: (v) => { setYaw(v); this._sync(); } }));
    const hud = hudCard([
      ['偏航误差', 'g'], ['有效风速', 've'], ['cos³ 损失', 'ls'], ['纠偏提示', 'tip'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('g', `${P.yawErr.toFixed(0)}°`);
      hud.set('ve', `${calcVeil().toFixed(2)} m/s`);
      hud.set('ls', `${(yawLoss() * 100).toFixed(1)}%`);
      hud.set('tip', P.yawErr >= 30 ? '偏差偏大：核风向标' : '对风正常');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10, 34, 20], tgt: [0, 24, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：功率三段式、三次方计算、切出保护动作、顺桨解除时机、偏航折减与齿轮箱作用。六题全对，风电机组运维的入门要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [34, 22, 40], tgt: [0, 13, 0] },
});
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
    const key = 'edulab-gjwind-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'hub-near', 'nacelle-near', 'gearbox-near', 'yaw-near', 'tower-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.v = 20; }
    if (i === 4) { P.v = 26; state.alarm = '超风速切出保护（演示态）：叶片顺桨 90°、机组停机'; }
    if (i === 5) { P.yawErr = 30; }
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
  stepAnim(0.001);
  applyParams();
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  stepAnim(STILL ? 0 : dt);
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjWindTurbine = {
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
  setWind,
  setYaw,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      v: P.v,
      yawErr: P.yawErr,
      veil: calcVeil(),
      beta: calcBeta(),
      power: calcPower(),
      rpm: calcRpm(),
      status: calcStatus(),
      feathering: calcStatus() === 'cutout',
      prated: P_RATED,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
/* ============================== 启动 ============================== */

const camTween = { on: false, t: 0, dur: 1, p0: null, p1: null, g0: null, g1: null };

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  foundationBuild();
  towerBuild();
  cabinetBuild();
  yawBuild();
  nacelleBuild();
  gearboxBuild();
  generatorBuild();
  rotorBuild();
  anemometerBuild();
  farTurbines();
  drawScreenInit();
  bindParts(machine);
  scene.add(machine);
  applyParams();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjWindTurbine.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-wind-turbine] boot failed:', err);
}

window.addEventListener('resize', onResize);
