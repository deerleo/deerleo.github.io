/* EduLab · 工匠学院 lab-gj-charging-system.js — 发动机充电系统三维互动实训（汽车维修工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由点火系统版复制改编（GJ-05 批）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部+交通运输部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（发电机/转子/定子/整流桥/调节器/充电电压/过充/励磁）与通用汽车电气教材一致。
   教学核心：充电系统专章（发电机剖视转子定子+整流桥六管+蓄电池+调节器全链路）——
     发动机转速/用电负载双滑块 → 充电电压电流读数联动（调节器稳压 14V 附近）；
     转子旋转→三相交流→整流→直流波形动画；
     调节器失效分支（双向断言：失效→电压过充告警 / 恢复→稳压回 14V）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 涡轮增压系统布局基准（单位 1u≈0.1m）
const SHAFT_Y = 3.2;            // 涡轮轴中心高
const TURB_X = -2.2;            // 涡轮侧（废气端）x
const COMP_X = 2.2;             // 压气机侧（进气端）x
const BOOST_MAX = 1.2;          // 旁通阀开启阈值 bar
const OIL_OK_LO = 2.0;          // 机油压力下限 bar（低于=缺油磨损）

// 用户参数：涡轮转速 krpm / 机油压力 bar
const P = { rpm: 1800, load: 50 };    // 发动机转速 rpm（800~3000）/ 用电负载 %（0~100）

/* 充电系统教学近似：
   发电机输出电压 = 调节器控制目标 14.2V；转速越高输出能力越强（励磁充足）；
   用电负载越大 → 蓄电池充电电流越小（负载分流）；
   调节器失效 → 输出电压随转速线性飙升（过充告警线 15.5V）。 */
function calcAltVolt(fail) { return fail ? 12.5 + (P.rpm / 3000) * 5.5 : 14.2 - Math.max(0, (P.rpm < 1200 ? (1200 - P.rpm) / 1200 : 0)) * 1.2; }
function calcChargeAmp(fail) { const v = calcAltVolt(fail); return fail ? +(6 + (v - 14.2) * 4).toFixed(1) : +Math.max(1, (14.2 - 12.6) * 3 * (1 - P.load / 130)).toFixed(1); }
function calcLoadVolt() { return +(13.8 + Math.sin(P.rpm / 500) * 0.05).toFixed(2); }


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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 发动机。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x121a22, 34, 85);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(6.4, 6.8, 10.5);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 1.2;
  controls.maxDistance = 55;
  controls.target.set(0, 3.6, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
  keyLight.position.set(9, 16, 13);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -12; keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12; keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-10, 8, -8);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 34, 30, 2);
  topl.position.set(0, 11, 6);
  scene.add(topl);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2a3844');
  gr.addColorStop(0.45, '#17222b');
  gr.addColorStop(1, '#0c1218');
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
  gr.addColorStop(0, '#e6edf3'); gr.addColorStop(0.5, '#96a2ae'); gr.addColorStop(1, '#3b444c');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t })));
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂（分层 + ghost 化） ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  // ghost 化壳体（缸体/缸盖/油底壳：transparent + depthWrite false，内部构造可透视）
  ghostBlock: () => new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  ghostHead: () => new THREE.MeshStandardMaterial({ color: 0xa8c0cc, roughness: 0.6, metalness: 0.04, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  ghostPan: () => new THREE.MeshStandardMaterial({ color: 0x8fa4b0, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.1 }),
  blockEdge: () => stdMat(0x5f707c, 0.5, 0.35),        // 缸体棱边（实色描边）
  piston: () => new THREE.MeshPhysicalMaterial({ color: 0xd9dde2, roughness: 0.28, metalness: 0.75, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
  ringDark: () => stdMat(0x3a4046, 0.4, 0.7),
  rod: () => new THREE.MeshPhysicalMaterial({ color: 0xb8bec4, roughness: 0.34, metalness: 0.72, clearcoat: 0.5, clearcoatRoughness: 0.24 }),
  crank: () => new THREE.MeshPhysicalMaterial({ color: 0x8b939b, roughness: 0.32, metalness: 0.82, clearcoat: 0.4, clearcoatRoughness: 0.24 }),
  cam: () => stdMat(0x9aa4ac, 0.3, 0.8),
  valve: () => stdMat(0xcfd4da, 0.28, 0.85),
  spring: () => stdMat(0xa86448, 0.42, 0.6),
  plugCeramic: () => stdMat(0xe8e6df, 0.35, 0.05),
  plugHex: () => stdMat(0xb4bcc2, 0.4, 0.75),
  belt: () => stdMat(0x2b2f34, 0.82, 0.05),
  pulley: () => stdMat(0x7c868e, 0.4, 0.78),
  oil: () => new THREE.MeshStandardMaterial({ color: 0xa8741e, emissive: 0x66430e, emissiveIntensity: 0.35, roughness: 0.25, transparent: true, opacity: 0.85 }),
  water: () => new THREE.MeshPhysicalMaterial({ color: 0x3a8fd9, transparent: true, opacity: 0.22, depthWrite: false, roughness: 0.2 }),
  bore: () => stdMat(0x546069, 0.35, 0.6),             // 缸孔内壁
  crankCase: () => stdMat(0x4a555e, 0.55, 0.35),
  dipstick: () => stdMat(0xd8a418, 0.45, 0.3),
  lampGlow: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 }),
  pipeSteam: () => stdMat(0xb04a38, 0.42, 0.35),   // 排气高温管（红热）
  pipeWater: () => stdMat(0x3a72b8, 0.42, 0.35),   // 增压/水管（蓝）
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),          // 通用管
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  motor: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
};

function mesh(geo, mat, opts = {}) {
  const o = new THREE.Mesh(geo, mat);
  if (opts.p) o.position.set(...opts.p);
  if (opts.r) o.rotation.set(...opts.r);
  o.castShadow = !!opts.cast;
  o.receiveShadow = !!opts.recv;
  if (opts.name) o.name = opts.name;
  return o;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 24, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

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

/* 部件注册表（点选识别 + 标签）— 12 个 ≥10 */
const PARTS = [
  { key: 'manifold', name: '发动机缸体（示意）', anchor: [2.75, 3.95, 0], desc: '发电机由发动机皮带驱动：曲轴皮带轮带动发电机皮带轮，转速随发动机转速联动。' },
  { key: 'turbine', name: '发电机（转子+定子剖视）', anchor: [-2.2, 3.2, 0], desc: '转子（励磁线圈）旋转产生旋转磁场，定子三相绕组感应出三相交流电——整流前是交流。' },
  { key: 'shaft', name: '驱动皮带（曲轴→发电机）', anchor: [0.2, 3.78, 0], desc: '传动皮带：张紧度不足会打滑导致发电不足——皮带有裂纹/毛边须更换。' },
  { key: 'compressor', name: '整流桥（六管整流）', anchor: [2.2, 3.2, 0], desc: '六只硅二极管组成三相全波整流桥：把交流变成直流——任一管击穿会导致输出纹波增大。' },
  { key: 'intercooler', name: '蓄电池（12V）', anchor: [5.0, 3.2, 0], desc: '储能与稳压双重角色：充电电压 13.8~14.4V 正常；过充会电解水鼓包，亏电则硫化。' },
  { key: 'wastegate', name: '电压调节器（IC 调节器）', anchor: [-2.2, 4.6, 0.6], desc: '控制励磁电流稳定输出电压在 14.2V 附近——失效（短路）则电压随转速飙升过充。' },
  { key: 'oilfeed', name: '充电线束（B+ 输出线）', anchor: [0.6, 4.3, 0], desc: '发电机 B+ 到蓄电池正极的大截面线：接触电阻大会导致充电电压偏低。' },
  { key: 'oildrain', name: '搭铁线', anchor: [0.3, 2.2, 0], desc: '发电机壳体搭铁回路：搭铁不良充电系统整体失效。' },
  { key: 'airfilter', name: '点火开关', anchor: [4.9, 4.4, 0], desc: 'ON 档给调节器提供励磁初始电流（他励），自励建立后自身供给。' },
  { key: 'intake', name: '用电负载组（灯光/空调）', anchor: [7.3, 4.1, 0], desc: '整车用电设备：负载越大蓄电池充电电流越小（负载分流），发动机怠速需提升。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 场景建模（涡轮增压系统） ============================== */

const machine = new THREE.Group();
let turbineWheel, compressorWheel, shaftGroup, wgRod, wgLever;
let sparkLight, sparkArc;
let rotorGroup;
let pulleyGen, crankPulley;
let oilDots = [], oilInst = null;
let rngSeed = 20261121;
function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return (rngSeed - 1) / 2147483646; }

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(38, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.04, 0.01, 14), i * 2.0, 0.02, 0]);
  scene.add(groundDisc, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.3 })));
  const stand = bakedMesh([
    [box(11, 0.3, 3.2), 0, 0.15, 0],
    [box(10.6, 0.16, 3.0), 0, 0.36, 0],
  ], CM.crankCase());
  scene.add(stand);
}

/* 发电机（横置剖视：定子壳+定子绕组+爪极转子，轴向沿 X；前端皮带轮驱动） */
function turbineBuild() {
  const g = partGroup('turbine');
  g.position.set(TURB_X, SHAFT_Y, 0);
  // 定子：铝壳圆筒（轴向 X）+ 两端盖 + 散热筋
  const stator = [
    [cyl(0.62, 0.62, 1.1, 30, true), 0, 0, 0, 0, 0, Math.PI / 2],
    [cyl(0.68, 0.68, 0.1, 30), 0.6, 0, 0, 0, 0, Math.PI / 2],
    [cyl(0.68, 0.68, 0.1, 30), -0.6, 0, 0, 0, 0, Math.PI / 2],
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    stator.push([box(1.1, 0.05, 0.14), 0, Math.cos(a) * 0.66, Math.sin(a) * 0.66]);
  }
  g.add(bakedMesh(stator, stdMat(0x9aa4ae, 0.4, 0.6)));
  // 定子三相绕组（铜色 12 组贴内壁，绕 X 轴分布）
  const statorCoils = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    statorCoils.push([box(0.95, 0.14, 0.12), 0, Math.cos(a) * 0.5, Math.sin(a) * 0.5, -a, 0, 0]);
  }
  g.add(bakedMesh(statorCoils, stdMat(0xc98a3a, 0.4, 0.5)));
  // 支承脚架 ×2（台面 → 壳体下方）
  g.add(bakedMesh([
    [box(0.3, 2.08, 0.42), -0.42, -1.72, 0],
    [box(0.3, 2.08, 0.42), 0.42, -1.72, 0],
  ], CM.crankCase()));
  machine.add(g);

  // 转子（爪极 ×12 + 铁芯 + 轴，绕 X 轴旋转；前端皮带轮）
  rotorGroup = new THREE.Group();
  rotorGroup.name = 'part-rotor';
  rotorGroup.position.set(TURB_X, SHAFT_Y, 0);
  const rotorParts = [
    [cyl(0.3, 0.3, 0.62, 22), 0.08, 0, 0, 0, 0, Math.PI / 2],
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    rotorParts.push([box(0.1, 0.2, 0.22), 0.4, Math.cos(a) * 0.24, Math.sin(a) * 0.24]);
    rotorParts.push([box(0.1, 0.2, 0.22), -0.26, Math.cos(a + Math.PI / 6) * 0.24, Math.sin(a + Math.PI / 6) * 0.24]);
  }
  rotorGroup.add(bakedMesh(rotorParts, stdMat(0x5a7ea6, 0.35, 0.7)));
  rotorGroup.add(mesh(cyl(0.045, 0.045, 1.7, 12), stdMat(0xb9c1c7, 0.35, 0.85), { r: [0, 0, Math.PI / 2] }));
  pulleyGen = mesh(cyl(0.3, 0.3, 0.14, 24), CM.brass(), { p: [0.95, 0, 0], r: [0, 0, Math.PI / 2], cast: true });
  rotorGroup.add(pulleyGen);
  machine.add(rotorGroup);
}

/* 整流桥展示板（散热板+六管+端盖；支架立柱上台面） */
function compressorBuild() {
  const g = partGroup('compressor');
  g.position.set(4.0, 4.5, 0);
  // 支架立柱（台面 → 板底）
  g.add(mesh(box(0.26, 3.66, 0.34), CM.crankCase(), { p: [0, -2.23, 0], cast: true }));
  // 整流桥散热板（铝板竖立，板面朝发电机）+ 六只二极管（三黑三红示意）
  g.add(mesh(cyl(0.4, 0.4, 0.16, 26), stdMat(0x9aa4ae, 0.4, 0.6), { r: [0, 0, Math.PI / 2], cast: true }));
  const diodes = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    diodes.push([cyl(0.07, 0.07, 0.18, 12), 0.14, Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0, 0, Math.PI / 2]);
  }
  g.add(bakedMesh(diodes.slice(0, 3), stdMat(0x2a2d31, 0.4, 0.3)));
  g.add(bakedMesh(diodes.slice(3), stdMat(0xc44238, 0.4, 0.3)));
  // 端盖护罩（黑色）
  g.add(mesh(box(0.36, 0.54, 0.52), stdMat(0x1e242a, 0.5, 0.3), { p: [0, 0, -0.32], cast: true }));
  machine.add(g);
  const af = partGroup('airfilter');
  af.add(mesh(cyl(0.55, 0.62, 0.8, 28), CM.motor(), { p: [4.9, 4.4, 0], cast: true }));
  af.add(mesh(cyl(0.12, 0.12, 0.5, 10), CM.pipe(), { p: [4.9, 3.95, 0] }));
  machine.add(af);
}

/* 中央轴（曲轴示意）+轴承座+曲轴皮带轮+驱动皮带+发动机缸体示意+蓄电池台+负载板+调节器座+线束 */
function auxBuild() {
  const sg = partGroup('shaft');
  shaftGroup = new THREE.Group();
  shaftGroup.position.set(0, SHAFT_Y, 0);
  shaftGroup.add(mesh(cyl(0.09, 0.09, 4.3, 14), CM.steel(), { r: [0, 0, Math.PI / 2] }));
  sg.add(shaftGroup);
  sg.add(mesh(box(0.6, 0.85, 0.6), CM.crankCase(), { p: [0, SHAFT_Y, 0], cast: true }));
  sg.add(mesh(cyl(0.19, 0.19, 0.1, 18), CM.brass(), { p: [0, SHAFT_Y - 0.34, 0] }));
  sg.add(mesh(box(0.4, SHAFT_Y - 0.5, 0.4), CM.crankCase(), { p: [0, (SHAFT_Y - 0.5) / 2 + 0.4, 0], cast: true }));
  machine.add(sg);
  // 曲轴皮带轮（大轮）+ 轮毂
  crankPulley = mesh(cyl(0.5, 0.5, 0.16, 30), CM.crankCase(), { p: [1.0, SHAFT_Y, 0], r: [0, 0, Math.PI / 2], cast: true });
  sg.add(crankPulley);
  sg.add(mesh(cyl(0.16, 0.16, 0.2, 20), CM.steelDark(), { p: [1.0, SHAFT_Y, 0], r: [0, 0, Math.PI / 2] }));
  // 驱动皮带（环带，绕发电机皮带轮与曲轴皮带轮）
  const beltPts = [
    new THREE.Vector3(-1.25, SHAFT_Y + 0.37, 0),
    new THREE.Vector3(1.0, SHAFT_Y + 0.57, 0),
    new THREE.Vector3(1.53, SHAFT_Y, 0),
    new THREE.Vector3(1.0, SHAFT_Y - 0.57, 0),
    new THREE.Vector3(-1.25, SHAFT_Y - 0.37, 0),
    new THREE.Vector3(-1.64, SHAFT_Y, 0),
  ];
  sg.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(beltPts, true, 'catmullrom', 0.6), 72, 0.05, 8, true), stdMat(0x2b2f34, 0.85, 0.05), { cast: true }));

  // 发动机缸体（半透明示意，罩住曲轴末端，交代传动来源）
  const mb = partGroup('manifold');
  mb.add(mesh(box(1.5, 1.3, 1.05), CM.ghostBlock(), { p: [2.75, SHAFT_Y, 0] }));
  mb.add(bakedMesh([
    [box(1.58, 0.08, 1.13), 2.75, SHAFT_Y + 0.65, 0],
    [box(1.58, 0.08, 1.13), 2.75, SHAFT_Y - 0.65, 0],
    [box(0.08, 1.38, 1.13), 2.0, SHAFT_Y, 0],
  ], CM.blockEdge()));
  machine.add(mb);

  // 蓄电池（壳体+端子+托架立柱）
  const ic = partGroup('intercooler');
  ic.add(mesh(box(0.6, 1.0, 1.5), stdMat(0x1e242a, 0.5, 0.3), { p: [5.0, SHAFT_Y, 0], cast: true }));
  ic.add(bakedMesh([
    [cyl(0.06, 0.06, 0.12, 12), 4.75, SHAFT_Y + 0.56, 0.3],
    [cyl(0.06, 0.06, 0.12, 12), 5.25, SHAFT_Y + 0.56, 0.3],
  ], stdMat(0xc44238, 0.4, 0.4)));
  ic.add(mesh(box(0.5, 2.26, 1.2), CM.crankCase(), { p: [5.0, 1.57, 0], cast: true }));
  machine.add(ic);

  // 用电负载组（配电板+灯具 ×3+供电线管+落地立柱）
  const im = partGroup('intake');
  im.add(mesh(box(0.16, 1.5, 0.95), stdMat(0x1e242a, 0.5, 0.3), { p: [7.3, SHAFT_Y, 0], cast: true }));
  const lamps = [];
  for (let i = 0; i < 3; i++) lamps.push([cyl(0.1, 0.13, 0.22, 14), 7.44, SHAFT_Y + 0.45 - i * 0.45, 0, 0, 0, Math.PI / 2]);
  im.add(bakedMesh(lamps.slice(0, 2), stdMat(0xd8a418, 0.35, 0.4)));
  im.add(bakedMesh(lamps.slice(2), stdMat(0xb9bfc6, 0.35, 0.5)));
  im.add(mesh(cyl(0.09, 0.09, 2.6, 10), CM.pipeWater(), { p: [6.2, SHAFT_Y + 0.55, 0], r: [0, 0, Math.PI / 2 - 0.25], cast: true }));
  im.add(mesh(box(0.3, 2.45, 0.5), CM.crankCase(), { p: [7.3, 1.22, 0], cast: true }));
  machine.add(im);

  // 电压调节器（发电机上方支架座 + 摆杆机构示意）
  const wg = partGroup('wastegate');
  wg.add(mesh(cyl(0.3, 0.3, 0.5, 18), CM.pipeSteam(), { p: [TURB_X + 0.4, SHAFT_Y + 1.1, 0.35], cast: true }));
  wg.add(mesh(cyl(0.38, 0.38, 0.35, 22), CM.motor(), { p: [TURB_X + 0.4, SHAFT_Y + 1.9, 0.35], cast: true }));
  wgLever = mesh(box(0.06, 0.7, 0.06), CM.steel(), { p: [TURB_X + 0.4, SHAFT_Y + 1.5, 0.35] });
  wg.add(wgLever);
  wgRod = mesh(cyl(0.035, 0.035, 0.62, 10), CM.steel(), { p: [TURB_X + 0.4, SHAFT_Y + 1.45, 0.35] });
  wgRod.name = 'wg-rod';
  wg.add(wgRod);
  wg.add(mesh(box(0.16, 0.5, 0.3), CM.crankCase(), { p: [TURB_X + 0.4, SHAFT_Y + 0.95, 0.35] }));
  machine.add(wg);

  // 充电线束 B+（发电机 → 整流桥，斜向走线 + 两端铜接线端子）
  const of = partGroup('oilfeed');
  of.add(mesh(cyl(0.08, 0.08, 5.9, 12), CM.pipeWater(), { p: [0.95, SHAFT_Y + 1.15, 0], r: [0, 0, Math.PI / 2 - 0.09], cast: true }));
  of.add(mesh(cyl(0.1, 0.1, 0.14, 12), CM.brass(), { p: [-1.99, SHAFT_Y + 0.89, 0] }));
  of.add(mesh(cyl(0.1, 0.1, 0.14, 12), CM.brass(), { p: [3.89, SHAFT_Y + 1.41, 0] }));
  machine.add(of);
  // 整流桥 → 蓄电池 供电线（竖直下引）
  of.add(mesh(cyl(0.1, 0.1, 0.9, 12), CM.pipeWater(), { p: [4.55, SHAFT_Y + 0.75, 0], cast: true }));
  // 搭铁线（轴承座 → 台面）
  const od = partGroup('oildrain');
  od.add(mesh(cyl(0.12, 0.12, 2.6, 12), CM.pipe(), { p: [0.3, 1.74, 0], cast: true }));
  machine.add(od);
}

/* 机油浮油膜粒子（轴承座内环绕轴的油膜点，缺油时消散） */
function oilBuild() {
  oilInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), CM.oil(), 26);
  oilInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  oilInst.frustumCulled = false;
  scene.add(oilInst);
  for (let i = 0; i < 26; i++) {
    oilDots.push({ a: rnd() * Math.PI * 2, y: SHAFT_Y - 0.58, x0: TURB_X, v: 2 + rnd() * 3 });
  }
}


/* 电弧光条（中心电极→侧电极的跳火弧光） */
function arcBuild() {
  sparkArc = mesh(cyl(0.02, 0.02, 0.16, 8), new THREE.MeshBasicMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.8 }), { p: [TURB_X + 0.05, SHAFT_Y - 0.6, 0], r: [0, 0, 0.3] });
  sparkArc.visible = false;
  machine.add(sparkArc);
}

/* ============================== 运动学引擎 ============================== */

const sim = {
  alarm: null,
  running: true,       // 发动机运转（发电机被带动）
  regFail: false,      // 调节器失效
  altVolt: 14.2,       // 发电机输出电压（B+ 端）
  chargeAmp: 5,        // 蓄电池充电电流 A
  loadVolt: 13.8,      // 负载端电压
  overcharge: false,   // 过充告警
  rotorAngle: 0,       // 转子旋转角
  waveT: 0,            // 波形动画相位
};

/* 充电系统状态机：转速/负载 → 输出电压/充电电流；调节器失效 → 过充告警；波形相位推进 */
function stepCharging(dt) {
  sim.altVolt = +calcAltVolt(sim.regFail).toFixed(2);
  sim.chargeAmp = +calcChargeAmp(sim.regFail).toFixed(1);
  sim.loadVolt = +calcLoadVolt().toFixed(2);
  const prevOver = sim.overcharge;
  sim.overcharge = sim.running && sim.regFail && sim.altVolt > 15.0;
  sim.rotorAngle += (sim.running ? P.rpm / 60 : 0) * dt * 0.5;
  sim.waveT += dt * (sim.running ? 1.5 + P.rpm / 1500 : 0.2);
  if (rotorGroup) rotorGroup.rotation.x = sim.rotorAngle;
  if (crankPulley) crankPulley.rotation.x = sim.rotorAngle * 0.85;
  // 过充告警（双向）
  if (sim.overcharge && !prevOver) {
    setAlarm(`过充告警：调节器失效，充电电压 ${sim.altVolt.toFixed(2)} V 随转速飙升（已超 15V）——蓄电池电解液沸腾鼓包风险，立即停机更换调节器`);
  } else if (!sim.overcharge && prevOver) {
    clearAlarm();
    toast(`调节器恢复：充电电压回稳 ${sim.altVolt.toFixed(2)} V（稳压带 13.8~14.4V）——蓄电池安全`, 'ok', 3600);
  }
  // 波形粒子（三相交流→直流脉冲，沿高压线流向蓄电池）
  if (oilInst) {
    const dummy = new THREE.Object3D();
    let k = 0;
    for (const d of oilDots) {
      if (sim.running) {
        d.a += d.v * dt * (1 + P.load / 100);
        const wave = Math.sin(d.a * 6) * 0.06;
        dummy.position.set(-0.5 + ((d.a * 0.35) % 4.4), SHAFT_Y + 0.12 + wave, 0.05);
        dummy.scale.setScalar(0.85 + Math.abs(Math.sin(sim.waveT * 8 + d.a * 5)) * 0.4);
      } else {
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.001);
      }
      dummy.updateMatrix();
      oilInst.setMatrixAt(k++, dummy.matrix);
    }
    oilInst.instanceMatrix.needsUpdate = true;
  }
  // 点火模块杆→调节器指示（过充时摆动剧烈）
  const sig = sim.running ? (sim.regFail ? Math.abs(Math.sin(sim.waveT * 12)) : Math.abs(Math.sin(sim.waveT * 3))) : 0;
  if (wgRod) wgRod.scale.y = 1 - sig * 0.3;
  if (wgLever) wgLever.rotation.z = -sig * 0.4;
}

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }
let lastAlarmMsg = '';
function setAlarmOnce(msg) { if (lastAlarmMsg !== msg) { lastAlarmMsg = msg; setAlarm(msg); } }

/* 发电机运转/停机 */
function toggleRun() {
  sim.running = !sim.running;
  toast(sim.running ? '发动机运转：发电机开始发电' : '发动机停机', sim.running ? 'ok' : '');
}

/* 调节器失效/恢复切换（过充分支双向驱动） */
function setRegFail(v) {
  sim.regFail = !!v;
  toast(v ? '调节器失效（短路）：励磁失控，输出电压随转速飙升' : '调节器恢复：稳压带 13.8~14.4V', v ? 'warn' : 'ok', 3600);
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
  front: { pos: [6.0, 6.2, 10.2], tgt: [0, 3.7, 0] },
  side: { pos: [9.5, 5.2, 4.2], tgt: [0, 3.6, 0] },
  left: { pos: [-9.8, 5.4, 3.4], tgt: [0, 3.6, 0] },
  right: { pos: [9.8, 5.4, 3], tgt: [0, 3.6, 0] },
  top: { pos: [0, 12.5, 0.01], tgt: [0, 3.8, 0] },
  near: { pos: [2.4, 4.6, 3.2], tgt: [-0.2, 3.6, 0] },
  far: { pos: [3, 9, 16], tgt: [0, 3.6, 0] },
  'piston-near': { pos: [5.7, 5.5, 3.6], tgt: [4.0, 4.4, 0] },      // 整流桥特写
  'valve-near': { pos: [-3.3, 4.2, 3.0], tgt: [-2.2, 3.0, 0] },    // 火花塞特写
  'crank-near': { pos: [0.5, 4.7, 2.7], tgt: [-0.3, 3.3, 0] },      // 驱动皮带特写
  'belt-near': { pos: [8.7, 4.7, 3.3], tgt: [7.3, 3.4, 0] },        // 负载组特写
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
  const card = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => { if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20); });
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
    if (key === 'turbine') v.set(TURB_X - 0.8, SHAFT_Y + 0.95, 0);
    if (key === 'compressor') v.set(4.0, SHAFT_Y + 1.7, 0);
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
  { q: '发电机定子三相绕组输出的电是？', opts: ['三相交流电（需整流桥整流后才能给蓄电池充电）', '直流电', '高压电', '恒定电压'], correct: 0, why: '转子旋转磁场切割定子三相绕组感应出三相交流——经六管整流桥全波整流变成直流才能给蓄电池充电（本页波形粒子演示交流→直流）。' },
  { q: '电压调节器的作用是？', opts: ['控制励磁电流，把输出电压稳定在 14V 附近', '把交流变成直流', '储存电能', '提高发电功率上限'], correct: 0, why: '调节器按输出电压调节励磁电流：电压低了加大励磁、高了减小——稳压带 13.8~14.4V。失效（短路）则电压随转速飙升（本页第 5 章过充分支）。' },
  { q: '充电电压超过 15V 的主要危害是？', opts: ['蓄电池电解液沸腾、鼓包甚至爆炸风险', '发动机功率下降', '机油变质', '轮胎偏磨'], correct: 0, why: '过充让蓄电池电解水：氢气析出+电解液沸腾→极板弯曲鼓包——同时全车用电器承受过压（灯泡烧毁）。本页过充告警线 15V。' },
  { q: '发电机转子旋转的动力来自？', opts: ['发动机曲轴经传动皮带驱动', '蓄电池直接供电', '自身的电磁力', '风冷风扇'], correct: 0, why: '曲轴皮带轮→传动皮带→发电机皮带轮：发动机停发电机就不发电——皮带打滑/断裂是充电不足的常见原因（本页皮带部件）。' },
  { q: '整流桥的作用是？', opts: ['把定子的三相交流整流成直流输出', '调节输出电压', '储存电能', '启动发动机'], correct: 0, why: '六只硅二极管组成三相全波整流桥：正半周/负半周都导通对应桥臂——输出脉动直流（纹波由蓄电池滤波平滑）。' },
  { q: '用电负载（灯光/空调全开）增大时，充电电流会？', opts: ['蓄电池端充电电流减小（负载分流，端电压被拉低）', '增大到无穷', '不变', '变负（倒充电）'], correct: 0, why: '负载分流使端电压被拉低——发电机输出更多流向负载、流回蓄电池的充电电流减小（本页负载滑块联动充电电流读数）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '整流稳压、过充防护、负载联动都过关，可以独立诊断充电系统了。' : '回看第 2/5 章：调节器稳压与过充风险是充电系统的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·涡轮增压系统情境） ============================== */

/* ============================== 章节（7 章·点火系统情境） ============================== */

CHAPTERS.push({
  title: '充电系统组成',
  cam: { pos: [-3.4, 5.2, 7.4], tgt: [0, 3.2, 0] },
  lesson: `<p>充电系统四件套：</p>
<ul><li><b>发电机</b>（左侧剖视）：转子（励磁磁场）旋转、定子三相绕组感应交流</li>
<li><b>整流桥</b>（右侧）：六只二极管三相全波整流——交流变直流</li>
<li><b>电压调节器</b>：控制励磁电流把输出稳在 14V 附近</li>
<li><b>蓄电池</b>（右远端）：储能稳压，充电电压 13.8~14.4V 正常</li></ul>
<p>流程：<span class="hl">发动机皮带→发电机（交流）→整流桥（直流）→蓄电池+整车负载</span>。</p>
<p class="hl">运行态看转子旋转与波形粒子流动——交流被整流成直流送向蓄电池。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认发电机/整流桥/调节器/蓄电池，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['发动机', 'rn', sim.running ? '运转' : '停'],
      ['调节器', 'rg', sim.regFail ? '失效' : '正常'],
      ['充电电压', 'av', `${sim.altVolt.toFixed(2)} V`],
      ['充电电流', 'ca', `${sim.chargeAmp.toFixed(1)} A`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rn.innerHTML = sim.running ? '<span class="ev-good">运转</span>' : '停';
    c.rg.innerHTML = sim.regFail ? '<span class="ev-bad">失效</span>' : '<span class="ev-good">正常</span>';
    c.av.innerHTML = sim.altVolt > 15 ? `<span class="ev-bad">${sim.altVolt.toFixed(2)} V 过充</span>` : `${sim.altVolt.toFixed(2)} V`;
    c.ca.textContent = `${sim.chargeAmp.toFixed(1)} A`;
  },
});

CHAPTERS.push({
  title: '发电机与整流原理',
  cam: { pos: [-1.2, 5.0, 5.2], tgt: [-2.2, 3.2, 0] },
  lesson: `<p><b>发电两步走</b>：</p>
<ul><li><b>发电</b>：转子（励磁线圈旋转磁场）切割定子三相绕组 → 感应出三相交流</li>
<li><b>整流</b>：六只硅二极管三相全波整流 → 脉动直流 → 蓄电池滤波平滑</li></ul>
<p>看波形粒子：<span class="hl">交流正弦在整流桥处被「翻折」成直流脉冲——蓄电池把脉冲抹平成稳定直流</span>。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看发电机剖视', () => { flyTo(VIEW_CAMS['valve-near'].pos, VIEW_CAMS['valve-near'].tgt); setPicked('turbine'); }));
    c.appendChild(mkBtn('看整流桥', () => { flyTo(VIEW_CAMS['piston-near'].pos, VIEW_CAMS['piston-near'].tgt); setPicked('compressor'); }));
    c.appendChild(mkHint('波形粒子密集=转速高发电足'));
  },
  hud(box) {
    const c = hudCard([
      ['转子转速', 'rr', `${P.rpm.toFixed(0)} rpm`],
      ['输出电压', 'av', `${sim.altVolt.toFixed(2)} V`],
      ['波形', 'wv', sim.running ? '交流→直流' : '静止'],
      ['整流桥', 'rc', '六管全波'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rr.textContent = `${P.rpm.toFixed(0)} rpm`;
    c.av.textContent = `${sim.altVolt.toFixed(2)} V`;
    c.wv.textContent = sim.running ? '交流→直流' : '静止';
  },
});

CHAPTERS.push({
  title: '启动与怠速充电（调压）',
  cam: { pos: [-2.6, 4.8, 4.4], tgt: [-1.4, 3.3, 0] },
  lesson: `<p><b>启动</b>：点火开关 ON → 调节器他励提供初始励磁 → 发动机带动发电机 → 自励建立 → 输出爬升。</p>
<p><b>怠速（800rpm）</b>时输出能力弱——<span class="hl">充电电压可能只有 13V 出头</span>；转速到 1500rpm 以上输出充足稳压 14.2V。拉「发动机转速」滑块看电压爬升。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '发动机转速', min: 800, max: 3000, step: 100, value: P.rpm, unit: ' rpm', onInput: (v) => { P.rpm = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('▶ 启动', () => toggleRun(), true),
      mkBtn('■ 停机', () => toggleRun()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('怠速→高速看充电电压从 13V 爬到 14.2V 稳压带'));
  },
  hud(box) {
    const c = hudCard([
      ['转速', 'rr', `${P.rpm.toFixed(0)} rpm`],
      ['充电电压', 'av', `${sim.altVolt.toFixed(2)} V`],
      ['充电电流', 'ca', `${sim.chargeAmp.toFixed(1)} A`],
      ['状态', 'st', sim.running ? '发电' : '停机'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rr.textContent = `${P.rpm.toFixed(0)} rpm`;
    c.av.innerHTML = sim.altVolt > 15 ? `<span class="ev-bad">${sim.altVolt.toFixed(2)} V 过充</span>` : `${sim.altVolt.toFixed(2)} V`;
    c.ca.textContent = `${sim.chargeAmp.toFixed(1)} A`;
    c.st.innerHTML = sim.running ? '<span class="ev-good">发电中</span>' : '停机';
  },
});

CHAPTERS.push({
  title: '负载联动与调节器稳压（核心）',
  cam: { pos: [5.4, 5.2, 6.0], tgt: [4.3, 3.9, 0] },
  lesson: `<p><b>负载联动</b>：开大灯/空调（用电阻增大）→ 蓄电池端电压被拉低 → 充电电流减小（发电机输出更多流向负载）。</p>
<p><b>调节器稳压</b>：不管转速与负载怎么变，输出电压都被稳在 <b>14.2V±0.2</b>——这是全车电气可靠工作的前提。</p>
<p>双滑块实验：<span class="hl">转速 800~3000 × 负载 0~100%——充电电压始终被调回 14.2V（稳压带内小幅波动）</span>。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '发动机转速', min: 800, max: 3000, step: 100, value: P.rpm, unit: ' rpm', onInput: (v) => { P.rpm = v; } }));
    c.appendChild(mkSlider({ label: '用电负载', min: 0, max: 100, step: 5, value: P.load, unit: ' %', onInput: (v) => { P.load = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('怠速+空载', () => { P.rpm = 800; P.load = 0; }),
      mkBtn('高速+满载', () => { P.rpm = 3000; P.load = 100; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('任意组合下看充电电压被稳回 14.2V——这就是调节器的价值'));
  },
  hud(box) {
    const c = hudCard([
      ['转速', 'rr', `${P.rpm.toFixed(0)} rpm`],
      ['负载', 'ld', `${P.load.toFixed(0)} %`],
      ['充电电压', 'av', `${sim.altVolt.toFixed(2)} V`],
      ['充电电流', 'ca', `${sim.chargeAmp.toFixed(1)} A`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rr.textContent = `${P.rpm.toFixed(0)} rpm`;
    c.ld.textContent = `${P.load.toFixed(0)} %`;
    c.av.innerHTML = sim.altVolt > 15 ? `<span class="ev-bad">${sim.altVolt.toFixed(2)} V 过充</span>` : `${sim.altVolt.toFixed(2)} V`;
    c.ca.textContent = `${sim.chargeAmp.toFixed(1)} A`;
  },
});

CHAPTERS.push({
  title: '调节器失效过充分支（双向）',
  cam: { pos: [-0.2, 6.4, 4.0], tgt: [-1.4, 4.3, 0.2] },
  lesson: `<p><b>调节器失效（短路）</b>：励磁电流失控——输出电压随转速线性飙升（本页 12.5+rpm/3000×5.5）：</p>
<ul><li>15V：<b>过充告警线</b>——电解液开始沸腾</li>
<li>16V+：灯泡烧毁、ECU 损坏、蓄电池鼓包风险</li></ul>
<p class="hl">双向练习：切「调节器失效」高速运转 → 过充告警；切回「正常」→ 电压回稳 14.2V 告警清除。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '调节器正常：输出稳压 14.2V。');
    cap.id = 'gjRgCap';
    c.append(cap);
    c.appendChild(mkSlider({ label: '发动机转速', min: 800, max: 3000, step: 100, value: P.rpm, unit: ' rpm', onInput: (v) => { P.rpm = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('失效演示（调节器短路）', () => { setRegFail(true); }, true),
      mkBtn('恢复调节器', () => { setRegFail(false); }),
      mkBtn('■ 停机', () => toggleRun()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('失效+高速 → 过充告警；恢复 → 稳压回 14.2V——双向可复现'));
  },
  hud(box) {
    const c = hudCard([
      ['调节器', 'rg', sim.regFail ? '失效' : '正常'],
      ['充电电压', 'av', `${sim.altVolt.toFixed(2)} V`],
      ['过充', 'oc', sim.overcharge ? '是' : '否'],
      ['告警', 'al', sim.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rg.innerHTML = sim.regFail ? '<span class="ev-bad">失效</span>' : '<span class="ev-good">正常</span>';
    c.av.innerHTML = sim.altVolt > 15 ? `<span class="ev-bad">${sim.altVolt.toFixed(2)} V 过充</span>` : `${sim.altVolt.toFixed(2)} V`;
    c.oc.innerHTML = sim.overcharge ? '<span class="ev-bad">过充中</span>' : '<span class="ev-good">无</span>';
    c.al.innerHTML = sim.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '蓄电池与维护要点',
  cam: { pos: [6.4, 4.8, 4.6], tgt: [5.0, 3.2, 0] },
  lesson: `<p><b>蓄电池状态自检</b>：</p>
<ul><li><b>观察窗</b>：绿色=良好 / 黑色=需充电 / 白色=更换</li>
<li><b>端电压</b>：静置 12.6V 满电 / 12.4V 半电 / <12V 亏电</li>
<li><b>桩头</b>：白色腐蚀粉末→热水冲洗+涂凡士林</li></ul>
<p><b>充电系统快速判断</b>：着车后量蓄电池端电压——<span class="hl">13.8~14.4V 充电正常；<13V 发电不足；>15V 调节器失效过充</span>。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看蓄电池', () => { flyTo([6.4, 4.4, 3.6], [5.0, 3.2, 0]); setPicked('intercooler'); }));
    c.appendChild(mkHint('充电系统诊断三步：看皮带→量电压→判调节器'));
  },
  hud(box) {
    const c = hudCard([
      ['充电电压', 'av', `${sim.altVolt.toFixed(2)} V`],
      ['负载端电压', 'lv', `${sim.loadVolt.toFixed(2)} V`],
      ['蓄电池', 'bt', sim.altVolt > 15 ? '过充风险' : '正常'],
      ['判定', 'dg', sim.altVolt > 15 ? '调节器失效' : '充电正常'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.av.innerHTML = sim.altVolt > 15 ? `<span class="ev-bad">${sim.altVolt.toFixed(2)} V</span>` : `<span class="ev-good">${sim.altVolt.toFixed(2)} V</span>`;
    c.lv.textContent = `${sim.loadVolt.toFixed(2)} V`;
    c.bt.innerHTML = sim.altVolt > 15 ? '<span class="ev-bad">过充风险</span>' : '<span class="ev-good">正常</span>';
    c.dg.innerHTML = sim.altVolt > 15 ? '<span class="ev-bad">调节器失效</span>' : '<span class="ev-good">充电正常</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [4, 8, 12], tgt: [0, 3.2, 0] },
  lesson: `<p>充电系统作业安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>着车后<b>禁止拆蓄电池桩头</b>（电压尖峰烧 ECU）</div>
<div>跳线启动<b>正接正、负接负</b>，防反接爆蓄电池</div>
<div>安全阀/加液盖<b>远离明火</b>（氢气析出）</div>
<div>皮带检查<b>张紧度与裂纹</b>，40mm 挠度标准</div>
<div>调节器<b>禁止短接试验</b>，过充即停机</div>
<div>线束 B+ <b>先断蓄电池负极</b>再拆装</div>
<div>充电电压<b>13.8~14.4V</b> 之外立即诊断</div>
<div>桩头腐蚀<b>断电清理</b>+涂防蚀剂</div>
<div>发电机<b>异响即查轴承</b>，防皮带断裂</div>
<div>蓄电池<b>更换规格匹配</b>（容量/极性）</div>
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

function resetAll() {
  Object.assign(P, { rpm: 1800, load: 50 });
  sim.running = true; sim.regFail = false; sim.overcharge = false;
  sim.altVolt = 14.2; sim.chargeAmp = 4.8; sim.loadVolt = 13.8;
  clearAlarm();
  closeQuiz();
  stepCharging(0.001);
  toast('已重置：转速 1800rpm、负载 50%、调节器恢复稳压 14.2V', 'ok');
}

function applyStill() {
  if (!STILL) return;
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'piston-near', 'valve-near', 'crank-near', 'belt-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { sim.running = true; }
    if (i === 2) { P.rpm = 2500; P.load = 50; }                       // 加卸载→波形章：中高速
    if (i === 3) { P.rpm = 2900; P.load = 90; sim.altVolt = 14.2; }   // 调节章：高速大负载稳压态
    if (i === 4) {                                                     // 过充章：调节器失效+过充起跳定格
      P.rpm = 2900; P.load = 30; sim.regFail = true;
      sim.altVolt = +calcAltVolt(true).toFixed(2); sim.overcharge = true;
      setAlarm(`过充告警：调节器失效，充电电压 ${sim.altVolt.toFixed(2)} V 随转速飙升（已超 15V）——蓄电池电解液沸腾鼓包风险，立即停机更换调节器`);
    }
    stepCharging(0.05);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    stepCharging(0.001);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  camera.lookAt(controls.target);
  controls.update();
  window.__gjChargingSystem.ready = true;
}

/* ============================== 主循环 ============================== */

const clock = new THREE.Clock();
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  if (!STILL) {
    stepCharging(dt);
  }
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

window.__gjChargingSystem = {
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
  setParams(o) { Object.assign(P, o); },
  toggleRun, setRunning: (v) => { sim.running = !!v; }, setRegFail: (v) => setRegFail(v),
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
    getState() {
    return {
      chapter: currentCh + 1,
      rpm: P.rpm, load: P.load,
      regFail: sim.regFail, altVolt: sim.altVolt, chargeAmp: sim.chargeAmp,
      overcharge: sim.overcharge,
      running: sim.running,
      alarm: sim.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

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
    const key = 'edulab-gjchg-acc-' + acc.dataset.acc;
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

function boot() {
  initRenderer();
  buildEnv();
  floorBuild();
  turbineBuild();
  compressorBuild();
  auxBuild();
  oilBuild();
  arcBuild();
  bindParts(machine);
  scene.add(machine);
  sim.running = true;
  stepCharging(0.05);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjChargingSystem.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-charging-system] boot failed:', err);
}
