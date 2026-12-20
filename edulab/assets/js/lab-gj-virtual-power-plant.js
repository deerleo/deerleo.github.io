/* EduLab · 工匠学院 lab-gj-virtual-power-plant.js — 电力聚合运营（虚拟电厂）三维互动实训（电力聚合运营员 L/S 方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为虚拟电厂调度室重建）。
   培训依据：〈电力聚合运营员（L/S）〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（聚合资源池/分布式光伏/风机/储能/可调负荷/需求响应邀约/响应完成率/考核结算）为行业通用词；
     **本页邀约与完成率读数为教学口径演示值，非任何真实调度数据**。
   教学核心：虚拟电厂调度室（调度大屏/光伏板阵×6/风机×2 旋转/储能柜充放指示灯/可调负荷楼块×3/邀约终端台/聚合网关/通讯塔）+
     教学式：执行比例 = min(1, 邀约容量/基线负荷)，响应完成率 = min(100, 基线×执行比例/邀约容量×100)（邀约超基线时出现缺口）+
     邀约下发分支双向（完成率 ≥80% 绿·正常执行；不足 → 「响应不足考核告警」红 + 储能放电补足动画；补足后清警回 100%）。
   教学参数：邀约容量 50~500 kW（标称 200）、基线负荷 300~1500 kW（标称 800）；教学假设储能可用容量充足（补足即满）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|pv-near|wind-near|storage-near|screen-near|gateway-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  inviteMin: 50, inviteMax: 500, inviteNom: 200,   // 邀约容量 kW（标称 200）
  baseMin: 300, baseMax: 1500, baseNom: 800,       // 基线负荷 kW（标称 800）
};

const P = { invite: SPEC.inviteNom, base: SPEC.baseNom, dispatched: false, assist: false };

// 执行比例（教学式）：min(1, 邀约容量/基线负荷)
const calcRatio = () => Math.min(1, P.invite / P.base);
// 直接响应容量（教学式）：基线×执行比例
const calcDirect = () => +(P.base * calcRatio()).toFixed(0);
// 响应完成率（教学式）：min(100, 基线×执行比例/邀约容量×100)
const calcCompletion = () => Math.min(100, +(calcDirect() / P.invite * 100).toFixed(1));
// 响应缺口（教学式）：邀约容量 − 直接响应
const calcShortfall = () => Math.max(0, +(P.invite - calcDirect()).toFixed(0));
// 补足后口径：储能放电补缺口（教学假设容量充足）→ 完成率 100%
const calcCompletionEff = () => (P.dispatched && P.assist) ? 100 : calcCompletion();
const isPass = () => calcCompletionEff() >= 80;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 虚拟电厂调度室。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0x9aa2ac, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x6b7078, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  desk: () => stdMat(0x3a4650, 0.6, 0.25),
  pvCell: () => new THREE.MeshStandardMaterial({ color: 0x1d3a5f, roughness: 0.35, metalness: 0.35, emissive: 0x0a1a2e, emissiveIntensity: 0.4 }),
  tower: () => stdMat(0xdfe3e8, 0.45, 0.2),
  nacelle: () => stdMat(0xe8ecef, 0.5, 0.15),
  cab: () => stdMat(0x3f6ea8, 0.5, 0.3),
  rack: () => stdMat(0x232a30, 0.5, 0.6),
  build: () => stdMat(0x9aa4ae, 0.7, 0.1),
  roof: () => stdMat(0x565d64, 0.7, 0.15),
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  btnRed: () => new THREE.MeshStandardMaterial({ color: 0xc23a2e, roughness: 0.35, emissive: 0x300a06, emissiveIntensity: 0.5 }),
  ledG: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, emissive: 0x0a3018, emissiveIntensity: 0.9, roughness: 0.4 }),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 }),
  lampY: () => stdMat(0xd8b53a, 0.4, 0),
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
  { key: 'screen', name: '调度大屏', anchor: [0, 4.3, -6.4], desc: '虚拟电厂调度主屏：基线负荷/邀约容量/响应完成率/缺口实时读数与响应曲线（教学口径演示值）——聚合运营的「驾驶舱」。' },
  { key: 'pv', name: '分布式光伏阵（6 板）', anchor: [-8.2, 1.3, -0.6], desc: '可调资源池·光：出力随辐照波动（教学固定出力口径）——聚合运营先把分散屋顶光伏「聚」成可调度容量。' },
  { key: 'wind', name: '风机×2', anchor: [11, 3, -3], desc: '可调资源池·风：转子旋转动画示意出力中——风出力波动大，聚合层负责把它变成可信的响应容量。' },
  { key: 'storage', name: '储能柜', anchor: [3, 1.2, 3.5], desc: '可调资源池·储：充放指示灯交替=待命，放电补足=响应不足时的「兜底资源」（本页双向分支的补足方）。' },
  { key: 'loads', name: '可调负荷楼块×3', anchor: [9.5, 1.2, 5], desc: '可调资源池·荷：工商业可中断负荷——邀约下发后按执行比例压降基线，是需求响应的主体。' },
  { key: 'terminal', name: '邀约终端台', anchor: [-4, 1.5, 4], desc: '运营员工位：核对基线→下发邀约→跟踪执行→结算归档，红色按钮即「下发邀约」（本页分支触发点）。' },
  { key: 'gateway', name: '聚合网关', anchor: [5.5, 1.4, 1], desc: '聚合网关把光/风/储/荷四类资源协议归一后上送调度——聚合运营员 L 侧（本地）与 S 侧（站端）的数据枢纽。' },
  { key: 'comm', name: '通讯塔', anchor: [13, 2.6, -5.5], desc: '无线专网通讯塔：邀约下发与负荷回测的通道——通讯中断时聚合容量要按不可调扣减（教学提示）。' },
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
machine.name = 'vpp-dispatch-room';

let screenMesh = null;     // 调度大屏
let btnMesh = null;        // 下发邀约按钮
let rotors = [];           // 风机转子组
let ledRows = [];          // 储能柜指示灯行
let pvPanels = [];         // 光伏板（微 shimmer）
let animT = 0;

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 20), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(9, 0.02, 6), CM.zoneA(), { p: [-8.2, 0.02, -0.6] }));
  machine.add(mesh(box(6, 0.02, 5), CM.zoneB(), { p: [10, 0.013, 4.5] }));
  machine.add(mesh(box(6, 0.006, 4), CM.zoneC(), { p: [11.5, 0.006, -4] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
}

function screenBuild() {
  const g = partGroup(machine, 'screen');
  g.add(mesh(box(6.4, 2.8, 0.18), CM.pole(), { p: [0, 4.3, -6.6], cast: true, name: 'part-screen' }));
  screenMesh = mesh(box(5.8, 2.3, 0.06), CM.screenFace(), { p: [0, 4.3, -6.48] });
  g.add(screenMesh);
}

function pvBuild() {
  const g = partGroup(machine, 'pv');
  const pos = [[-10.5, -3], [-8.2, -3], [-5.9, -3], [-10.5, 1.6], [-8.2, 1.6], [-5.9, 1.6]];
  for (const [x, z] of pos) {
    g.add(mesh(cyl(0.05, 0.055, 1.0, 8), CM.steelD(), { p: [x - 0.6, 0.5, z] }));
    g.add(mesh(cyl(0.05, 0.055, 1.0, 8), CM.steelD(), { p: [x + 0.6, 0.5, z] }));
    const panel = mesh(box(1.9, 0.08, 1.2), CM.pvCell(), { p: [x, 1.0, z], r: [-0.42, 0, 0], cast: true, name: 'part-pv' });
    pvPanels.push(panel);
    g.add(panel);
  }
}

function windBuild() {
  const g = partGroup(machine, 'wind');
  const pos = [[10, -4.5], [12.6, -1.2]];
  for (const [x, z] of pos) {
    g.add(mesh(cyl(0.16, 0.24, 5, 12), CM.tower(), { p: [x, 2.5, z], cast: true, name: 'part-wind' }));
    g.add(mesh(box(0.9, 0.44, 0.44), CM.nacelle(), { p: [x, 5.1, z], cast: true, name: 'part-wind' }));
    const rotor = new THREE.Group();
    rotor.position.set(x, 5.1, z + 0.3);
    rotor.add(mesh(new THREE.SphereGeometry(0.16, 10, 8), CM.nacelle(), {}));
    for (let k = 0; k < 3; k++) {
      const blade = mesh(box(0.2, 2.0, 0.06), CM.nacelle(), { p: [0, 1.05, 0] });
      const holder = new THREE.Group();
      holder.rotation.z = k * Math.PI * 2 / 3;
      holder.add(blade);
      rotor.add(holder);
    }
    rotors.push(rotor);
    g.add(rotor);
  }
}

function storageBuild() {
  const g = partGroup(machine, 'storage');
  g.add(mesh(box(2.2, 1.6, 1.0), CM.rack(), { p: [3, 0.9, 3.5], cast: true, name: 'part-storage' }));
  g.add(mesh(box(2.3, 0.12, 1.1), CM.steelD(), { p: [3, 1.76, 3.5] }));
  for (let r = 0; r < 2; r++) {
    const row = [];
    for (let i = 0; i < 5; i++) {
      const led = mesh(box(0.16, 0.16, 0.05), CM.ledG(), { p: [2.15 + i * 0.42, 0.75 + r * 0.4, 4.02] });
      row.push(led);
      g.add(led);
    }
    ledRows.push(row);
  }
}

function loadsBuild() {
  const g = partGroup(machine, 'loads');
  const defs = [[7.5, 6, 1.6], [9.5, 5, 2.0], [11.5, 4, 1.4]];
  for (const [x, z, hi] of defs) {
    g.add(mesh(box(1.3, hi, 1.3), CM.build(), { p: [x, hi / 2, z], cast: true, name: 'part-loads' }));
    g.add(mesh(box(1.4, 0.1, 1.4), CM.roof(), { p: [x, hi + 0.05, z], name: 'part-loads' }));
    for (const ry of [hi * 0.4, hi * 0.72]) {
      g.add(mesh(box(0.03, 0.22, 0.9), CM.lampY(), { p: [x - 0.66, ry, z] }));
    }
  }
}

function terminalBuild() {
  const g = partGroup(machine, 'terminal');
  g.add(mesh(box(3.2, 0.14, 1.4), CM.desk(), { p: [-4, 0.95, 4], cast: true, name: 'part-terminal' }));
  for (const [x, z] of [[-5.4, 3.4], [-2.6, 3.4], [-5.4, 4.6], [-2.6, 4.6]]) {
    g.add(mesh(box(0.12, 0.88, 0.12), CM.steelD(), { p: [x, 0.44, z] }));
  }
  g.add(mesh(box(1.7, 1.0, 0.1), CM.screen(), { p: [-3.6, 1.72, 3.7], r: [0, 0.18, 0], cast: true, name: 'part-terminal' }));
  g.add(mesh(box(1.5, 0.82, 0.02), CM.screenFace(), { p: [-3.58, 1.73, 3.77], r: [0, 0.18, 0] }));
  g.add(mesh(box(0.24, 0.35, 0.24), CM.steelD(), { p: [-3.6, 1.12, 3.7] }));
  g.add(mesh(box(0.66, 0.1, 0.5), CM.steelD(), { p: [-2.7, 1.06, 4.3] })); // 键盘
  btnMesh = mesh(cyl(0.15, 0.17, 0.15, 14), CM.btnRed(), { p: [-2.6, 1.2, 3.6], name: 'part-terminal' });
  g.add(btnMesh);
}

function gatewayBuild() {
  const g = partGroup(machine, 'gateway');
  g.add(mesh(cyl(0.3, 0.36, 0.9, 12), CM.steelD(), { p: [5.5, 0.45, 1], cast: true }));
  g.add(mesh(box(0.8, 0.9, 0.55), CM.cab(), { p: [5.5, 1.4, 1], cast: true, name: 'part-gateway' }));
  for (let i = 0; i < 4; i++) {
    g.add(mesh(box(0.1, 0.1, 0.04), CM.ledG(), { p: [5.32 + i * 0.12, 1.62, 1.29] }));
  }
  g.add(mesh(box(0.5, 0.16, 0.36), CM.steelD(), { p: [5.5, 1.95, 1] })); // 天线座
  g.add(mesh(cyl(0.02, 0.02, 0.5, 6), CM.steel(), { p: [5.5, 2.28, 1] }));
}

function commBuild() {
  const g = partGroup(machine, 'comm');
  g.add(mesh(cyl(0.1, 0.16, 5.2, 10), CM.steel(), { p: [13, 2.6, -5.5], cast: true, name: 'part-comm' }));
  g.add(mesh(box(1.6, 0.12, 0.12), CM.steel(), { p: [13, 4.6, -5.5], name: 'part-comm' }));
  g.add(mesh(box(1.1, 0.1, 0.1), CM.steel(), { p: [13, 5.3, -5.5], name: 'part-comm' }));
  g.add(mesh(box(0.42, 0.34, 0.12), CM.steelD(), { p: [13, 4.85, -5.24], r: [0, 0, 0] })); // 微波碟（贴杆）
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  if (screenMesh) drawScreen();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8e8'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`邀约 ${P.invite.toFixed(0)} kW · 基线 ${P.base.toFixed(0)} kW`, 36, 84);
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText(`完成率 ${calcCompletionEff().toFixed(1)} %${P.assist ? '（储能补足）' : ''}`, 36, 150);
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`直接响应 ${calcDirect().toFixed(0)} kW · 缺口 ${calcShortfall().toFixed(0)} kW`, 36, 210);
  // 响应曲线：基线虚线 + 执行比例压降实线
  ctx.strokeStyle = '#3a5a78'; ctx.setLineDash([8, 8]); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(36, 300); ctx.lineTo(476, 300); ctx.stroke();
  ctx.setLineDash([]);
  const dip = 300 + 60 * calcRatio(); // 压降向下（画布 y 向下）
  ctx.strokeStyle = '#4ad07e'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(36, 300); ctx.lineTo(220, 300); ctx.lineTo(300, dip); ctx.lineTo(476, dip); ctx.stroke();
  ctx.fillStyle = '#7f95a8'; ctx.font = '26px sans-serif';
  ctx.fillText('基线', 440, 290);
  ctx.fillText('响应曲线（教学示意）', 36, 262);
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(state.alarm ? '响应不足考核告警' : (P.dispatched ? '邀约执行中' : '待命 · 教学口径'), 36, 366);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  animT += dt;
  // 风机转子：邀约执行中提速
  const spin = P.dispatched ? 2.2 : 1.2;
  for (const r of rotors) r.rotation.z -= dt * spin;
  // 储能指示灯：待命交替呼吸；补足时全亮快闪
  for (let r = 0; r < ledRows.length; r++) {
    for (let i = 0; i < ledRows[r].length; i++) {
      const led = ledRows[r][i];
      if (P.assist && P.dispatched) {
        led.material.emissiveIntensity = 1.6 + Math.sin(animT * 9 + i) * 0.5;
      } else {
        led.material.emissiveIntensity = 0.7 + (Math.sin(animT * 2.2 - r * 1.3 - i * 0.55) * 0.5 + 0.5) * 0.7;
      }
    }
  }
  // 光伏板微 shimmer
  for (let i = 0; i < pvPanels.length; i++) {
    pvPanels[i].material.emissiveIntensity = 0.35 + (Math.sin(animT * 1.4 + i * 0.8) * 0.5 + 0.5) * 0.25;
  }
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 邀约下发（双向分支）：完成率 ≥80% 绿 · 正常执行；不足 → 响应不足考核告警（等储能补足） */
function dispatchInvite() {
  P.dispatched = true;
  if (isPass()) {
    clearAlarm();
    toast(`✓ 邀约下发并执行：完成率 ${calcCompletionEff().toFixed(1)} %（≥80% 考核线，负荷按执行比例 ${(calcRatio() * 100).toFixed(0)}% 压降）`, 'ok', 4000);
  } else {
    setAlarm(`响应不足考核告警：完成率 ${calcCompletion().toFixed(1)} % 低于 80% 考核线——缺口 ${calcShortfall().toFixed(0)} kW，储能放电补足`);
  }
  applyParams();
}

/* 储能放电补足：补足后完成率回 100% 并清警（教学假设储能可用容量充足） */
function storageAssist() {
  if (!P.dispatched) {
    toast('尚未下发邀约——先点「下发邀约」再评估是否需要储能补足', 'warn', 3000);
    return;
  }
  if (calcCompletion() >= 100) {
    toast('完成率已 100%，无需储能补足', '', 2600);
    return;
  }
  P.assist = true;
  clearAlarm();
  toast(`✓ 储能放电补足 ${calcShortfall().toFixed(0)} kW：完成率回 100%，考核告警解除`, 'ok', 3800);
  applyParams();
}

/* 清除演练态：回到待命 */
function clearDrill() {
  P.dispatched = false;
  P.assist = false;
  clearAlarm();
  toast('已回到待命态（邀约与补足状态清零）', '', 2600);
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('聚合运营复核（教学口径）', [
    ['邀约容量', `${P.invite.toFixed(0)} kW`, false],
    ['基线负荷', `${P.base.toFixed(0)} kW`, false],
    ['执行比例', `${(calcRatio() * 100).toFixed(0)} %`, false],
    ['完成率', `${calcCompletionEff().toFixed(1)} %`, !isPass()],
    ['缺口', `${calcShortfall().toFixed(0)} kW${P.assist ? '（储能已补足）' : ''}`, calcShortfall() > 0 && !P.assist],
    ['告警', state.alarm ? '响应不足考核 ⚠' : '无 ✓', bad],
  ], bad ? '存在响应不足考核告警——储能补足或追加可调负荷后清警，再进入结算（考核按补足前口径留痕）。' : '邀约执行达标——按「邀约-执行-结算」三段归档，结算电量按实际压降计。');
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
  front: { pos: [0, 5, 18], tgt: [0, 2.6, -1] },
  side: { pos: [20, 5, 6], tgt: [1, 2, 0] },
  left: { pos: [-19, 6, 10], tgt: [-7, 1.8, 0] },
  right: { pos: [19, 6, 10], tgt: [8, 1.8, 0] },
  top: { pos: [0, 18, 3], tgt: [0, 0.5, 0] },
  near: { pos: [1.5, 3.2, 9], tgt: [-3.5, 1.6, 3] },
  far: { pos: [22, 11, 22], tgt: [0, 2, 0] },
  'pv-near': { pos: [-3.5, 2.4, 3.5], tgt: [-8.2, 1.1, -0.6] },
  'wind-near': { pos: [5.5, 4.5, 3], tgt: [10, 4.4, -4.5] },
  'storage-near': { pos: [5.5, 2, 6.5], tgt: [3, 1.2, 3.5] },
  'screen-near': { pos: [0, 4.4, -0.8], tgt: [0, 4.3, -6.5] },
  'gateway-near': { pos: [7.3, 2.2, 3.2], tgt: [5.5, 1.5, 1] },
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
  { q: '虚拟电厂「聚合」的本质是？', opts: ['自建一座电厂', '把分散的光/风/储/荷资源协议归一、聚合成可调度的整体容量参与电网互动', '把电价抬高', '只做售电套餐'], correct: 1, why: '聚合运营员的核心是「聚资源」：光伏/风机/储能/可调负荷经聚合网关归一后，作为一个整体参与邀约-响应（本页资源池四类即光风储荷）。' },
  { q: '本页邀约 1000 kW、基线 800 kW 时完成率读数是？', opts: ['100%', '80.0%', '53.3%', '125%'], correct: 1, why: '教学式：执行比例 = min(1, 邀约/基线) = 1，直接响应 800 kW → 完成率 = 800/1000×100 = 80.0%（恰好压考核线，第 4 章滑块可验证）。' },
  { q: '邀约容量超过可调基线时出现缺口，本页的补足方是？', opts: ['提高电价', '储能放电补足缺口，完成率回 100% 并解除考核告警', '删除邀约', '让用户多用电'], correct: 1, why: '储能是需求响应的「兜底资源」：响应不足时放电补缺口（本页双向分支的负向 → 补足 → 清警；教学假设储能可用容量充足）。' },
  { q: '「响应不足考核告警」在本页的触发条件是？', opts: ['完成率 <80% 考核线', '基线负荷为 0', '风机停转', '通讯塔断线'], correct: 0, why: '完成率 ≥80% 绿·正常执行；不足 → 红色考核告警（80% 是本页设定的考核线，教学口径）——补足后清警但按补足前口径留痕。' },
  { q: '邀约下发前，聚合运营员首先应核对什么？', opts: ['当天股价', '基线负荷与可调容量（避免邀约超能力）', '天气预报', ' competitor 报价'], correct: 1, why: '「先核基线、再定邀约」：邀约容量超过可调基线必然缺口挨考核——本页 ch4 滑块演示邀约/基线的匹配关系。' },
  { q: '负荷响应曲线在本页大屏上的形态是？', opts: ['一直上升', '基线水平虚线，邀约执行后压降到执行比例对应的低位并保持', '锯齿随机', '单点'], correct: 1, why: '需求响应的典型曲线：邀约时刻（t_inv）负荷从基线台阶式压降并保持到邀约结束——大屏绿色实线即示意（第 5 章特写）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '资源池认知/邀约执行/考核分支/曲线判读四关都过了，虚拟电厂聚合运营的要点就算过关。' : '回看第 4/5 章，重点复习邀约容量联动与响应不足分支。'}</p></div>`;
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
  title: '聚合运营岗位认知与调度室总览',
  lesson: `<p>〈电力聚合运营员（L/S）〉（2025 年第七批新职业）：运营虚拟电厂——把<b>光/风/储/荷</b>四类资源聚合后参与电网需求响应。调度室布局：后墙调度大屏、左侧光伏阵、右后风机×2、中右储能柜、前右可调负荷楼块、前左邀约终端台、聚合网关与通讯塔。</p><p>教学式：执行比例 = min(1, 邀约容量/基线负荷)，完成率 = min(100, 基线×执行比例/邀约容量×100)。<b>本页读数为教学口径演示值</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['邀约', 'iv'], ['基线', 'bs'], ['完成率', 'cp'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('iv', `${P.invite.toFixed(0)} kW`);
      hud.set('bs', `${P.base.toFixed(0)} kW`);
      hud.set('cp', `${calcCompletionEff().toFixed(1)} %`);
      hud.set('st', state.alarm ? '考核告警 ⚠' : P.dispatched ? '执行中' : '待命');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 5, 18], tgt: [0, 2.6, -1] },
});
CHAPTERS.push({
  title: '资源池认知（光风储荷）',
  lesson: `<p>四类聚合资源：<b>光</b>——分布式光伏板阵（6 板，出力随辐照）；<b>风</b>——风机×2（转子旋转示意）；<b>储</b>——储能柜（充放指示灯）；<b>荷</b>——可调负荷楼块×3（可中断负荷）。</p><p>聚合的价值：单体资源波动大、容量小，聚合后的「整体容量」才可参与邀约——运营员的第一课是摸清资源池的可调边界。</p>`,
  mount(c) {
    const hud = hudCard([
      ['光伏', 'pv'], ['风机', 'wd'], ['储能', 'st'], ['可调负荷', 'ld'],
    ]);
    c.appendChild(hud.el);
    hud.set('pv', '6 板·倾角安装');
    hud.set('wd', '2 台·出力中');
    hud.set('st', '待命·可充放');
    hud.set('ld', '3 楼块·可中断');
    this._hud = hud;
    this._sync = () => {};
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3.5, 2.4, 3.5], tgt: [-8.2, 1.1, -0.6] },
});
CHAPTERS.push({
  title: '聚合网关与通讯链路',
  lesson: `<p><b>聚合网关</b>把四类资源协议归一后上送调度；<b>通讯塔</b>承载邀约下发与负荷回测的双向通道。链路要求：邀约分钟级可达、回测秒级上报。</p><p>通讯中断 = 聚合容量按不可调扣减——「链路可靠」是聚合运营的前置条件（本页网关指示灯常亮示意链路正常）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['网关', 'gw'], ['链路', 'lk'], ['协议', 'pt'], ['回测', 'bk'],
    ]);
    c.appendChild(hud.el);
    hud.set('gw', '在线 ✓');
    hud.set('lk', '专网·正常');
    hud.set('pt', '归一上送');
    hud.set('bk', '秒级上报');
    this._hud = hud;
    this._sync = () => {};
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7.3, 2.2, 3.2], tgt: [5.5, 1.5, 1] },
});
CHAPTERS.push({
  title: '邀约下发执行（双向）',
  lesson: `<p><b>双向分支</b>：调「邀约容量/基线负荷」滑块后点<b>下发邀约</b>——完成率 <b>≥80%</b> 绿（正常执行，风机提速）；<b>不足</b> → 「响应不足考核告警」红灯，点<b>储能放电补足</b> → 完成率回 100%、清警。</p><p>试试：邀约 1500 档位拉满 vs 基线 800 → 完成率 53.3% 触发告警；再补足清警。「先核基线、再定邀约」是运营纪律。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '邀约容量', min: SPEC.inviteMin, max: SPEC.inviteMax, step: 10, value: P.invite, unit: ' kW', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ invite: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '基线负荷', min: SPEC.baseMin, max: SPEC.baseMax, step: 50, value: P.base, unit: ' kW', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ base: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('下发邀约（双向分支）', () => { dispatchInvite(); this._sync(); }, true));
    c.appendChild(mkWideBtn('储能放电补足', () => { storageAssist(); this._sync(); }, true));
    c.appendChild(mkWideBtn('回到待命态', () => { clearDrill(); this._sync(); }));
    c.appendChild(mkWideBtn('聚合运营复核', () => checkEval(), true));
    const hud = hudCard([
      ['完成率', 'cp'], ['缺口', 'sf'], ['储能', 'as'], ['状态灯', 'lp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cp', `${calcCompletionEff().toFixed(1)} %`);
      hud.set('sf', `${calcShortfall().toFixed(0)} kW`);
      hud.set('as', P.assist && P.dispatched ? '放电中 ✓' : '待命');
      hud.set('lp', state.alarm ? '红 ⚠' : '绿 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.5, 3.2, 8], tgt: [-3.8, 1.7, 4] },
});
CHAPTERS.push({
  title: '负荷响应曲线',
  lesson: `<p>大屏绿色实线即<b>响应曲线</b>：邀约时刻负荷从基线（虚线）台阶式压降到「基线×执行比例」并保持——曲线的台阶深度=执行比例，保持段=邀约时段。</p><p>判读要点：压降是否到位（完成率）、有无反弹（用户违约）、储能补足段是否计入留痕（考核口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['基线', 'bs'], ['压降后', 'af'], ['台阶深度', 'dp'], ['完成率', 'cp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('bs', `${P.base.toFixed(0)} kW`);
      hud.set('af', `${calcDirect().toFixed(0)} kW`);
      hud.set('dp', `${(calcRatio() * 100).toFixed(0)} %`);
      hud.set('cp', `${calcCompletionEff().toFixed(1)} %`);
    };
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 4.4, -0.8], tgt: [0, 4.3, -6.5] },
});
CHAPTERS.push({
  title: '考核结算',
  lesson: `<p>邀约闭环三段：<b>邀约</b>（容量/时段/考核线）→ <b>执行</b>（响应曲线+完成率）→ <b>结算</b>（按实际压降电量，响应不足按考核口径扣减）。</p><p>点「聚合运营复核」弹层逐项自查：缺口未补足不得进入结算；储能补足段按补足前口径留痕（教学演示）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('聚合运营复核', () => checkEval(), true));
    const hud = hudCard([
      ['邀约', 'iv'], ['执行', 'ex'], ['结算口径', 'st'], ['复核', 'rc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('iv', `${P.invite.toFixed(0)} kW`);
      hud.set('ex', `${calcCompletionEff().toFixed(1)} %`);
      hud.set('st', P.assist ? '补足留痕' : '实际压降');
      hud.set('rc', state.alarm ? '告警未清 ⚠' : '可结算 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [12, 7, 14], tgt: [0, 2, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：聚合本质、完成率计算、储能补足、考核触发、基线核对与响应曲线判读。六题全对，虚拟电厂聚合运营的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 16], tgt: [0, 2, 0] },
});

function resetAll() {
  clearAlarm();
  P.invite = SPEC.inviteNom;
  P.base = SPEC.baseNom;
  P.dispatched = false;
  P.assist = false;
  applyParams();
}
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
    const key = 'edulab-gjvp-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'pv-near', 'wind-near', 'storage-near', 'screen-near', 'gateway-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.invite = 500; P.base = 300; dispatchInvite(); }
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
  for (let k = 0; k < 90; k++) stepAnim(1 / 30); // 定步数收敛动画（转子/指示灯相位确定）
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

window.__gjVirtualPowerPlant = {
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
  setLine,
  dispatchInvite,
  storageAssist,
  clearDrill,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      invite: P.invite,
      base: P.base,
      ratio: calcRatio(),
      direct: calcDirect(),
      completion: calcCompletion(),
      completionEff: calcCompletionEff(),
      shortfall: calcShortfall(),
      dispatched: P.dispatched,
      assist: P.assist,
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
  screenBuild();
  pvBuild();
  windBuild();
  storageBuild();
  loadsBuild();
  terminalBuild();
  gatewayBuild();
  commBuild();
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
  window.__gjVirtualPowerPlant.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-virtual-power-plant] boot failed:', err);
}

window.addEventListener('resize', onResize);
