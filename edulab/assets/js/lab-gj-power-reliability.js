/* EduLab · 工匠学院 lab-gj-power-reliability.js — 电力可靠性管理三维互动实训（电力可靠性管理员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为区域电网单线图立体化重建）。
   培训依据：〈电力可靠性管理员〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（网架结构/馈线/柱上开关/联络转供/N-1 校验/SAIDI/SAIFI）为行业通用词；
     **本页 SAIDI/SAIFI 为教学口径演示值，非任何真实电网统计**。
   教学核心：区域电网单线图立体化（电源塔→变电站A/B（含变压器）→4 条馈线 Tube 架空导线→4 用户楼块，柱上开关+联络开关）+
     SAIDI 教学式：λ×修复时长×60 / 4 户（min/户·年），SAIFI = λ/4（次/户·年）+
     故障演练分支双向（演练→馈线A 红闪+柱上开关分闸；联络转供→B 馈线带电恢复用户供电、SAIDI 只计隔离段（减半）；
     拒绝转供→全部用户失电+SAIDI 翻倍+停电扩大告警；恢复演练→清警复位）。
   教学参数：年故障率 0.5~4 次（标称 1.5）、修复时长 0.5~5 h（标称 2）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|source-near|substation-near|feeder-near|tie-near|userblock-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  faultMin: 0.5, faultMax: 4, faultNom: 1.5,   // 年故障率 次（标称 1.5）
  repairMin: 0.5, repairMax: 5, repairNom: 2,  // 修复时长 h（标称 2）
  users: 4,                                     // 教学口径：4 户
};

const P = { fault: SPEC.faultNom, repair: SPEC.repairNom };

// SAIDI（教学式）：户均停电时长 = 故障率×修复时长×60 / 4 户，min/户·年
const calcSaidi = () => +((P.fault * P.repair * 60) / SPEC.users).toFixed(2);
// SAIFI（教学式）：户均停电次数 = 故障率 / 4 户，次/户·年
const calcSaifi = () => +(P.fault / SPEC.users).toFixed(3);
// 演练状态：idle 常态 / fault 故障待决策 / isolated 联络转供 / blackout 拒绝转供（停电扩大）
const drill = { mode: 'idle' };
// 转供系数：转供只计隔离段（×0.5）；拒绝转供全段修复（×2）
const saidiFactor = () => (drill.mode === 'isolated' ? 0.5 : drill.mode === 'blackout' ? 2 : 1);
const calcSaidiEff = () => +(calcSaidi() * saidiFactor()).toFixed(2);
// 当前供电楼块数
const poweredCount = () => (drill.mode === 'idle' || drill.mode === 'isolated') ? SPEC.users : (drill.mode === 'fault' ? 2 : 0);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 区域电网可靠性演练场。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  ground: () => stdMat(0x8f9a8f, 0.9, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  lattice: () => stdMat(0x7d868e, 0.55, 0.5),
  pad: () => stdMat(0xa8adb3, 0.85, 0.05),
  trans: () => stdMat(0x6f7a84, 0.5, 0.4),
  bush: () => stdMat(0xc9a86a, 0.4, 0.1),
  cab: () => stdMat(0x3f6ea8, 0.5, 0.3),
  build: () => stdMat(0x9aa4ae, 0.7, 0.1),
  roof: () => stdMat(0x565d64, 0.7, 0.15),
  wire: () => stdMat(0x2b3238, 0.6, 0.3),
  insul: () => stdMat(0xd8d2c2, 0.5, 0.05),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 }),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, roughness: 0.4, emissive: 0x0a3018, emissiveIntensity: 0.6 }),
  pole: () => stdMat(0x4a4f55, 0.6, 0.3),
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
  { key: 'source', name: '电源塔（上级电源）', anchor: [-16, 3.8, 0], desc: '区域电网的上级电源进线塔——可靠性管理从电源侧开始统计：每一元件的故障率 λ 是 SAIDI/SAIFI 教学式的第一输入。' },
  { key: 'suba', name: '变电站 A（含变压器）', anchor: [-8, 1.4, -4.5], desc: '降压变电站：变压器是把高压变配给馈线的枢纽——N-1 校验即「任一主变/馈线退出，其余元件不过载且可转供」。' },
  { key: 'subb', name: '变电站 B（含变压器）', anchor: [-8, 1.4, 4.5], desc: '与 A 站对侧布置——两站间经联络开关互为备用，是故障后「转供恢复」的物理基础。' },
  { key: 'feeda', name: '馈线 A（架空导线×2）', anchor: [0.5, 4.4, -4], desc: '向用户楼块 1/2 供电的架空馈线——演练中馈线A 故障红闪+柱上开关分闸隔离，是转供分支的故障侧。' },
  { key: 'feedb', name: '馈线 B（架空导线×2）', anchor: [0.5, 4.4, 4], desc: '向用户楼块 3/4 供电的健康馈线——转供时经联络开关倒带电，恢复 A 段用户供电（教学：SAIDI 只计隔离段）。' },
  { key: 'tie', name: '联络开关（A↔B）', anchor: [4.5, 4.7, 0], desc: '馈线 A/B 之间的联络桥——「拒绝转供」即这里保持分闸：全部用户失电，SAIDI 按整段修复时长翻倍。' },
  { key: 'users', name: '用户楼块×4', anchor: [10.5, 1.6, -2], desc: '末端用户（4 户教学口径）：亮窗=供电，暗窗=失电——供电户数是演练分支效果最直观的判据。' },
  { key: 'polesw', name: '柱上开关（分闸隔离）', anchor: [0.5, 4.1, -4], desc: '馈线中段的柱上开关——故障后分闸把故障段与健康段隔离，转供成功的关键第一步。' },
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
machine.name = 'power-grid';

let feedMatA = null;   // 馈线 A 导线材质（故障红闪）
let feedMatB = null;   // 馈线 B 导线材质
let tieMat = null;     // 联络开关桥线材质（转供绿亮）
let tieLever = null;   // 联络开关闸臂
let aLevers = [];      // 馈线 A 柱上开关闸臂（分闸动画）
let blockWins = [];    // 4 楼块窗面材质（亮/暗联动）
let animT = 0;

function floorBuild() {
  machine.add(mesh(box(44, 0.24, 26), CM.ground(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(5, 0.02, 4.4), CM.zoneA(), { p: [-8, 0.02, -4.5] }));
  machine.add(mesh(box(5, 0.02, 4.4), CM.zoneA(), { p: [-8, 0.02, 4.5] }));
  machine.add(mesh(box(4.4, 0.02, 17), CM.zoneB(), { p: [10.5, 0.013, 0] }));
  machine.add(mesh(box(4, 0.006, 4), CM.zoneC(), { p: [-16, 0.006, 0] }));
}

function towerBuild() {
  const g = partGroup(machine, 'source');
  g.add(mesh(box(3, 0.3, 3), CM.pad(), { p: [-16, 0.15, 0], cast: true, name: 'part-source' }));
  for (const [dx, dz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) {
    g.add(mesh(cyl(0.07, 0.1, 6.6, 8), CM.lattice(), { p: [-16 + dx, 3.45, dz], cast: true, name: 'part-source' }));
  }
  g.add(mesh(box(3.4, 0.16, 0.16), CM.lattice(), { p: [-16, 5.0, 0], name: 'part-source' }));
  g.add(mesh(box(2.6, 0.14, 0.14), CM.lattice(), { p: [-16, 6.2, 0], name: 'part-source' }));
  for (const [dx, y] of [[-1.5, 4.85], [1.5, 4.85], [-1.1, 6.05], [1.1, 6.05]]) {
    g.add(mesh(cyl(0.045, 0.045, 0.3, 8), CM.insul(), { p: [-16 + dx, y, 0] }));
  }
  g.add(mesh(cyl(0.05, 0.05, 0.7, 8), CM.lattice(), { p: [-16, 6.85, 0] })); // 塔顶避雷针
}

function subBuild(zc, key) {
  const g = partGroup(machine, key);
  g.add(mesh(box(3.6, 0.25, 3), CM.pad(), { p: [-8, 0.125, zc], cast: true, name: 'part-' + key }));
  g.add(mesh(box(1.5, 1.3, 1.2), CM.trans(), { p: [-7.6, 0.9, zc], cast: true, name: 'part-' + key }));
  g.add(mesh(box(0.1, 1.0, 1.1), CM.trans(), { p: [-8.45, 0.75, zc] })); // 散热片
  g.add(mesh(box(0.1, 1.0, 1.1), CM.trans(), { p: [-6.75, 0.75, zc] }));
  for (const dz of [-0.35, 0, 0.35]) {
    g.add(mesh(cyl(0.05, 0.08, 0.4, 8), CM.bush(), { p: [-7.6, 1.75, zc + dz] })); // 套管
  }
  g.add(mesh(cyl(0.09, 0.11, 5.4, 8), CM.pole(), { p: [-9.9, 2.7, zc - 0.9], cast: true, name: 'part-' + key }));
  g.add(mesh(cyl(0.09, 0.11, 5.4, 8), CM.pole(), { p: [-9.9, 2.7, zc + 0.9], cast: true, name: 'part-' + key }));
  g.add(mesh(box(0.14, 0.14, 2.1), CM.pole(), { p: [-9.9, 5.3, zc], name: 'part-' + key })); // 门型架横梁
  g.add(mesh(box(0.8, 1.0, 0.6), CM.cab(), { p: [-8.9, 0.75, zc + 1.6], cast: true })); // 控制柜
}

/* Tube 架空导线：门型架→柱上杆→用户楼块屋顶 */
function wireTube(pts, mat, key) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const t = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.05, 6, false), mat);
  if (key) t.name = 'part-' + key;
  return t;
}

function feedersBuild() {
  feedMatA = stdMat(0x2b3238, 0.6, 0.3);
  feedMatA.userData.keepEmissive = true;
  feedMatB = stdMat(0x2b3238, 0.6, 0.3);
  feedMatB.userData.keepEmissive = true;
  const gA = partGroup(machine, 'feeda');
  gA.add(wireTube([[-9.9, 5.15, -5.25], [0.5, 4.55, -5.8], [9.9, 3.1, -6]], feedMatA, 'feeda'));
  gA.add(wireTube([[-9.9, 5.15, -3.75], [0.5, 4.55, -2.6], [9.9, 3.5, -2]], feedMatA, 'feeda'));
  const gB = partGroup(machine, 'feedb');
  gB.add(wireTube([[-9.9, 5.15, 3.75], [0.5, 4.55, 2.6], [9.9, 2.9, 2]], feedMatB, 'feedb'));
  gB.add(wireTube([[-9.9, 5.15, 5.25], [0.5, 4.55, 5.8], [9.9, 3.3, 6]], feedMatB, 'feedb'));
}

function polesBuild() {
  const g = partGroup(machine, 'polesw');
  const mids = [-5.8, -2.6, 2.6, 5.8];
  for (let i = 0; i < 4; i++) {
    const z = mids[i];
    g.add(mesh(cyl(0.08, 0.11, 4.8, 8), CM.pole(), { p: [0.5, 2.4, z], cast: true }));
    g.add(mesh(box(1.0, 0.1, 0.1), CM.pole(), { p: [0.5, 4.7, z] }));
    const sw = mesh(box(0.5, 0.6, 0.4), CM.cab(), { p: [0.5, 4.15, z], cast: true, name: 'part-polesw' });
    g.add(sw);
    const pivot = new THREE.Group();
    pivot.position.set(0.78, 4.42, z);
    const lever = mesh(box(0.36, 0.08, 0.14), CM.steelD(), { p: [0.14, 0, 0] });
    pivot.add(lever);
    g.add(pivot);
    if (i < 2) aLevers.push(pivot);
  }
  tieLever = null;
}

function tieBuild() {
  const g = partGroup(machine, 'tie');
  g.add(mesh(cyl(0.09, 0.11, 5.2, 8), CM.pole(), { p: [4.5, 2.6, 0], cast: true }));
  g.add(mesh(box(0.6, 1.0, 0.6), CM.cab(), { p: [4.5, 4.6, 0], cast: true, name: 'part-tie' }));
  g.add(mesh(box(0.16, 0.3, 0.05), CM.lampG(), { p: [4.5, 4.85, 0.32] })); // 联络状态指示牌
  tieMat = stdMat(0x2b3238, 0.6, 0.3);
  tieMat.userData.keepEmissive = true;
  g.add(wireTube([[4.5, 4.5, -2.6], [4.5, 4.95, 0], [4.5, 4.5, 2.6]], tieMat, 'tie'));
  tieLever = new THREE.Group();
  tieLever.position.set(4.86, 4.75, 0);
  tieLever.add(mesh(box(0.3, 0.08, 0.12), CM.steelD(), { p: [0.12, 0, 0] }));
  g.add(tieLever);
}

function usersBuild() {
  const g = partGroup(machine, 'users');
  const defs = [[-6, 2.4], [-2, 2.8], [2, 2.2], [6, 2.6]];
  for (let i = 0; i < 4; i++) {
    const [z, hi] = defs[i];
    g.add(mesh(box(1.8, hi, 1.8), CM.build(), { p: [10.5, hi / 2, z], cast: true, name: 'part-users' }));
    g.add(mesh(box(1.9, 0.12, 1.9), CM.roof(), { p: [10.5, hi + 0.06, z], cast: true, name: 'part-users' }));
    g.add(mesh(cyl(0.05, 0.05, 0.7, 8), CM.pole(), { p: [9.9, hi + 0.35, z] })); // 进线短杆
    const wm = stdMat(0x2f3a42, 0.4, 0.1);
    wm.emissive = new THREE.Color(0xd8b53a);
    wm.emissiveIntensity = 0.9;
    wm.userData.keepEmissive = true;
    blockWins.push(wm);
    for (const ry of [hi * 0.35, hi * 0.68]) {
      for (const dz of [-0.5, 0, 0.5]) {
        const w = mesh(box(0.03, 0.28, 0.34), wm, { p: [9.58, ry, z + dz] });
        g.add(w);
      }
    }
  }
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  applyPowerVisual();
  hudRefresh();
}

/* 供电可视化：窗面亮/暗 + 馈线A 红闪 + 联络桥绿亮 */
function applyPowerVisual() {
  const mode = drill.mode;
  const powered = [
    mode === 'idle' || mode === 'isolated',
    mode === 'idle' || mode === 'isolated',
    mode !== 'blackout',
    mode !== 'blackout',
  ];
  blockWins.forEach((m, i) => {
    m.emissive.setHex(powered[i] ? 0xd8b53a : 0x14161a);
    m.emissiveIntensity = powered[i] ? 0.9 : 0.06;
  });
  if (feedMatA) feedMatA.emissive.setHex(mode === 'idle' ? 0x000000 : 0xd8453a);
  if (tieMat) {
    tieMat.emissive.setHex(mode === 'isolated' ? 0x1f7a44 : 0x000000);
    tieMat.emissiveIntensity = mode === 'isolated' ? 0.9 : 0;
  }
}

function stepAnim(dt) {
  animT += dt;
  // 馈线 A 故障红闪
  if (feedMatA) {
    feedMatA.emissiveIntensity = (drill.mode === 'fault' || drill.mode === 'isolated')
      ? 0.5 + (Math.sin(animT * 6) * 0.5 + 0.5) * 1.2
      : 0;
  }
  // 柱上开关分闸/复位（馈线 A 两只）
  const target = drill.mode === 'idle' ? 0 : -1.15;
  for (const lv of aLevers) {
    lv.rotation.z += (target - lv.rotation.z) * Math.min(1, dt * 3);
  }
  // 联络闸臂：转供时合闸（反向）
  if (tieLever) {
    const tt = drill.mode === 'isolated' ? 1.15 : 0;
    tieLever.rotation.z += (tt - tieLever.rotation.z) * Math.min(1, dt * 3);
  }
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 故障演练：馈线A 红闪 + 柱上开关分闸隔离（等待转供决策） */
function faultDrill() {
  if (drill.mode !== 'idle') return;
  drill.mode = 'fault';
  clearAlarm();
  toast('演练开始：馈线A 故障——柱上开关分闸隔离，用户 1/2 失电；请选择「联络转供」或「拒绝转供」', 'warn', 4200);
  applyParams();
}

/* 联络转供：B 馈线经联络开关带电恢复 A 段用户，SAIDI 只计隔离段（×0.5） */
function setTransfer(on) {
  if (drill.mode === 'idle') {
    toast(on ? '无故障时联络开关保持热备用（合闸即环网，教学演示不执行）' : '常态下联络开关分闸热备用', '', 2800);
    return;
  }
  if (drill.mode === 'fault' && on) {
    drill.mode = 'isolated';
    clearAlarm();
    toast('✓ 联络转供成功：馈线B 带电恢复用户 1/2 供电——SAIDI 只计隔离段时长（教学式 ×0.5）', 'ok', 4000);
  } else if (drill.mode === 'fault' && !on) {
    drill.mode = 'blackout';
    setAlarm('停电扩大告警：拒绝转供——全部用户失电，SAIDI 按整段修复时长翻倍计（教学式 ×2），转供是可靠性管理的核心动作');
  } else if (drill.mode === 'isolated' && !on) {
    drill.mode = 'fault';
    toast('已撤回转供：用户 1/2 重新失电，等待转供决策', 'warn', 3200);
  } else if (drill.mode === 'blackout' && on) {
    drill.mode = 'isolated';
    clearAlarm();
    toast('✓ 补做转供：馈线B 带电恢复全部用户供电——SAIDI 回落为隔离段口径（×0.5）', 'ok', 4000);
  }
  applyParams();
}

/* 恢复演练：复位到常态 */
function restoreDrill() {
  if (drill.mode === 'idle') return;
  drill.mode = 'idle';
  clearAlarm();
  toast('✓ 演练复位：馈线A 修复送电，柱上开关/联络开关回常态，SAIDI 恢复基准读数', 'ok', 3600);
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('可靠性指标复核（教学口径）', [
    ['SAIDI 基准', `${calcSaidi().toFixed(2)} min/户·年`, calcSaidi() > 120],
    ['SAIDI 当前口径', `${calcSaidiEff().toFixed(2)} min/户·年（×${saidiFactor()}）`, saidiFactor() === 2],
    ['SAIFI', `${calcSaifi().toFixed(3)} 次/户·年`, calcSaifi() > 0.8],
    ['供电楼块', `${poweredCount()}/4`, poweredCount() < 4],
    ['演练状态', drill.mode === 'idle' ? '常态' : drill.mode === 'fault' ? '故障待决策' : drill.mode === 'isolated' ? '联络转供' : '拒绝转供 ⚠', drill.mode === 'blackout'],
    ['告警', state.alarm ? '停电扩大 ⚠' : '无 ✓', bad],
  ], bad ? '存在停电扩大告警——补做联络转供或修复送电（恢复演练）后清警，再复盘指标。' : '指标在演示窗口内——改善方向：缩短修复时长、加密联络转供点、降低故障率（状态检修）。');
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
  front: { pos: [0, 7, 26], tgt: [0, 2.5, 0] },
  side: { pos: [26, 6, 4], tgt: [0, 2.5, 0] },
  left: { pos: [-26, 8, 10], tgt: [-8, 2, 0] },
  right: { pos: [26, 8, 10], tgt: [8, 2, 0] },
  top: { pos: [0, 24, 2], tgt: [0, 0.5, 0] },
  near: { pos: [2, 5, 12], tgt: [1, 3, 0] },
  far: { pos: [30, 14, 30], tgt: [0, 2, 0] },
  'source-near': { pos: [-11, 5, 6], tgt: [-16, 3.5, 0] },
  'substation-near': { pos: [-3.5, 3.5, 2.5], tgt: [-8, 1.5, -4.5] },
  'feeder-near': { pos: [4, 6, 4.5], tgt: [0.5, 4.3, -2.6] },
  'tie-near': { pos: [7.5, 5.5, 4], tgt: [4.5, 4.5, 0] },
  'userblock-near': { pos: [6.5, 3.5, 1], tgt: [10.5, 1.8, -2] },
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
  { q: '电力可靠性管理员的核心工作内容是？', opts: ['爬塔检修导线', '统计与改善供电可靠性指标、组织故障隔离与转供、做 N-1 校验', '收取电费', '调度发电机组出力'], correct: 1, why: '可靠性管理岗是「指标+流程」岗位：SAIDI/SAIFI 统计口径、故障隔离-转供演练、N-1 校验是三大日常（本页演练场即按此布置）。' },
  { q: '按本页教学式，故障率 1.5 次、修复时长 2 h 时 SAIDI 读数是？', opts: ['22.5 min/户·年', '45 min/户·年', '90 min/户·年', '180 min/户·年'], correct: 1, why: '教学式 SAIDI = λ×修复时长×60 / 4 户：1.5×2×60/4 = 45 min/户·年（教学口径演示值，第 5 章滑块可验证）。' },
  { q: '故障后「联络开关转供」的价值是？', opts: ['让故障消失', 'B 馈线带电恢复 A 段用户供电，SAIDI 只计隔离段时长（本页教学式 ×0.5）', '提高电价', '减少用户数'], correct: 1, why: '转供把「等待整段修复」压缩成「倒闸操作几分钟」：本页转供成功即 4 楼块全部亮窗、SAIDI 减半——这是配网可靠性的核心手段。' },
  { q: '「拒绝转供」在本页演示中的直接后果是？', opts: ['没有影响', '全部用户失电、SAIDI 翻倍并触发停电扩大告警', 'SAIFI 归零', '变压器过载'], correct: 1, why: '联络开关不合闸 → A/B 段全停：本页 4 楼块全部暗窗 + SAIDI ×2 红读数 + 告警——演练负向分支即此情形。' },
  { q: 'N-1 校验的含义是？', opts: ['只留一台变压器', '任一元件（主变/馈线）退出运行后，其余元件不过载且经转供可恢复全部用户供电', '每条馈线只带一户', '一年只检修一次'], correct: 1, why: 'N-1 是网架强度的底线标准：任一元件退出不导致用户失电（或仅短时失电）——本页 A/B 站+联络开关布置即满足教学口径的 N-1。' },
  { q: '以下哪组措施能同时改善 SAIDI 与 SAIFI？', opts: ['减少用户数、停用变压器', '状态检修降故障率、加密联络点缩短转供时间、带电作业减少计划停电', '提高电压等级', '延长修复时长'], correct: 1, why: '降 λ（状态检修）、缩短转供与修复时长、减少计划停电是指标改善三大方向——教学式里对应 λ、T 两个输入与转供系数。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '网架认知/指标联动/转供分支/演练复位四关都过了，电力可靠性管理的要点就算过关。' : '回看第 3/4/5 章，重点复习转供分支与 SAIDI-SAIFI 联动。'}</p></div>`;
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
  title: '可靠性岗位认知与电网总览',
  lesson: `<p>〈电力可靠性管理员〉（2025 年第七批新职业）：用<b>指标统计 + 演练改进</b>管住「用户平均停电」。演练场布局：左电源塔 → 中部变电站 A/B（含变压器）→ 4 条架空馈线（柱上开关）→ 右侧用户楼块×4，馈线 A/B 之间设联络开关。</p><p>教学口径：SAIDI = λ×修复时长×60 / 4 户（min/户·年），SAIFI = λ/4（次/户·年）。<b>本页读数为教学口径演示值</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['故障率', 'fl'], ['修复', 'rp'], ['SAIDI', 'sd'], ['供电', 'pw'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fl', `${P.fault.toFixed(1)} 次/年`);
      hud.set('rp', `${P.repair.toFixed(1)} h`);
      hud.set('sd', `${calcSaidiEff().toFixed(2)} min`);
      hud.set('pw', `${poweredCount()}/4 楼块`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 7, 26], tgt: [0, 2.5, 0] },
});
CHAPTERS.push({
  title: '网架结构认知（电源-变电-馈线-用户）',
  lesson: `<p>单线图立体化四级：<b>电源塔</b>（上级进线）→ <b>变电站 A/B</b>（变压器降压+门型架出线）→ <b>4 条架空馈线</b>（Tube 导线+柱上开关分段）→ <b>4 用户楼块</b>。</p><p>A/B 两站对侧布置、联络开关互联——「手拉手」接线是城市配网的标准网架：任一侧故障，另一侧可经联络转供接管（N-1 的物理基础）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['变电站', 'sa'], ['馈线', 'fd'], ['联络开关', 'te'], ['接线方式', 'topo'],
    ]);
    c.appendChild(hud.el);
    hud.set('sa', 'A/B 两座');
    hud.set('fd', 'A/B 各 2 回');
    hud.set('te', '热备用（分闸）');
    hud.set('topo', '手拉手环网');
    this._hud = hud;
    this._sync = () => {};
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-13, 6, 15], tgt: [-6, 2.5, 0] },
});
CHAPTERS.push({
  title: '故障隔离-转供演练（双向）',
  lesson: `<p><b>双向演练</b>：点击「故障演练」→ 馈线A 红闪、柱上开关分闸隔离（用户 1/2 暗窗）→ 二选一：<b>联络转供</b>（合联络开关，B 馈线带电恢复供电，SAIDI 只计隔离段 ×0.5）或 <b>拒绝转供</b>（全部失电，SAIDI ×2 + 停电扩大告警）。</p><p>「恢复演练」复位常态。「先隔离、后转供、再修复」是配网故障处置的标准时序。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('故障演练（馈线A）', () => { faultDrill(); this._sync(); }, true));
    c.appendChild(mkChips([['on', '联络转供：合'], ['off', '拒绝转供'], ['idle', '恢复演练']], 'idle', (k) => { if (k === 'idle') restoreDrill(); else setTransfer(k === 'on'); this._sync(); }));
    c.appendChild(mkWideBtn('可靠性指标复核', () => checkEval(), true));
    const hud = hudCard([
      ['演练', 'md'], ['供电楼块', 'pw'], ['SAIDI 口径', 'se'], ['状态灯', 'lp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const names = { idle: '常态', fault: '故障待决策', isolated: '联络转供 ✓', blackout: '拒绝转供 ⚠' };
      hud.set('md', names[drill.mode]);
      hud.set('pw', `${poweredCount()}/4`);
      hud.set('se', `${calcSaidiEff().toFixed(2)}（×${saidiFactor()}）`);
      hud.set('lp', state.alarm ? '红 ⚠' : '绿 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3, 6.5, 11], tgt: [2, 2.5, -1] },
});
CHAPTERS.push({
  title: 'N-1 校验',
  lesson: `<p><b>N-1</b>：任一元件（主变/馈线/开关）退出运行，其余元件<b>不过载</b>且能恢复全部用户供电。本页网架：馈线A 退出 → 馈线B 经联络开关接管 4 楼块——即通过 N-1 的最小演示。</p><p>工程口径还要校验 B 馈线载流量与电压降（教学页从略）：「能转供」不等于「随便转」，转供前必须核对容量。</p>`,
  mount(c) {
    const hud = hudCard([
      ['校验对象', 'ob'], ['校验项', 'ck'], ['本页结论', 'rs'], ['备注', 'nt'],
    ]);
    c.appendChild(hud.el);
    hud.set('ob', '馈线A（故障退出）');
    hud.set('ck', '载流量/电压降/转供路径');
    hud.set('rs', drill.mode === 'isolated' || drill.mode === 'idle' ? '转供可达 ✓' : '待转供决策');
    hud.set('nt', '教学从略工程细节');
    this._hud = hud;
    this._sync = () => { hud.set('rs', drill.mode === 'isolated' || drill.mode === 'idle' ? '转供可达 ✓' : '待转供决策'); };
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-4, 6, 10], tgt: [-8, 2, 0] },
});
CHAPTERS.push({
  title: 'SAIDI-SAIFI 联动',
  lesson: `<p>两个滑块直通指标：<b>年故障率 λ</b>（0.5~4 次）与<b>修复时长 T</b>（0.5~5 h）。教学式：SAIDI = λ×T×60/4（min/户·年），SAIFI = λ/4（次/户·年）。</p><p>标称工况 λ=1.5、T=2 → SAIDI 45、SAIFI 0.375。改滑块看读数与指标屏联动；演练分支再乘转供系数（×0.5 / ×2）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '年故障率', min: SPEC.faultMin, max: SPEC.faultMax, step: 0.5, value: P.fault, unit: ' 次', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ fault: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '修复时长', min: SPEC.repairMin, max: SPEC.repairMax, step: 0.5, value: P.repair, unit: ' h', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ repair: v }); this._sync(); } }));
    const hud = hudCard([
      ['λ×T', 'in'], ['SAIDI', 'sd'], ['SAIFI', 'sf'], ['口径系数', 'fc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('in', `${P.fault.toFixed(1)}×${P.repair.toFixed(1)}`);
      hud.set('sd', `${calcSaidi().toFixed(2)} min/户·年`);
      hud.set('sf', `${calcSaifi().toFixed(3)} 次/户·年`);
      hud.set('fc', `×${saidiFactor()}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [12, 6, 12], tgt: [10.5, 2, 0] },
});
CHAPTERS.push({
  title: '指标改善措施',
  lesson: `<p>降 SAIDI/SAIFI 三板斧：<b>降 λ</b>——状态检修、防雷防外破；<b>缩 T</b>——带电作业、备品备件与抢修预案；<b>缩转供时间</b>——配电自动化（故障定位+遥控合闸）。</p><p>点击「可靠性指标复核」弹层：对照基准/当前口径/供电户数逐项自查，存在告警先处置再复盘。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('可靠性指标复核', () => checkEval(), true));
    const hud = hudCard([
      ['SAIDI 基准', 'sb'], ['SAIDI 口径', 'sc'], ['SAIFI', 'sf'], ['改善项', 'im'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sb', `${calcSaidi().toFixed(2)} min`);
      hud.set('sc', `${calcSaidiEff().toFixed(2)} min`);
      hud.set('sf', `${calcSaifi().toFixed(3)} 次`);
      hud.set('im', '检修/转供/自动化');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-18, 10, 20], tgt: [-2, 2, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：岗位内容、SAIDI 计算、转供价值、拒绝转供后果、N-1 含义与改善措施。六题全对，电力可靠性管理的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 12, 24], tgt: [0, 2, 0] },
});

function resetAll() {
  clearAlarm();
  P.fault = SPEC.faultNom;
  P.repair = SPEC.repairNom;
  drill.mode = 'idle';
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
    const key = 'edulab-gjpr-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'source-near', 'substation-near', 'feeder-near', 'tie-near', 'userblock-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { faultDrill(); }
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
  for (let k = 0; k < 90; k++) stepAnim(1 / 30); // 定步数收敛动画（分闸/开窗到位，相位确定）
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

window.__gjPowerReliability = {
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
  faultDrill,
  setTransfer,
  restoreDrill,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      fault: P.fault,
      repair: P.repair,
      saidi: calcSaidi(),
      saifi: calcSaifi(),
      mode: drill.mode,
      saidiEff: calcSaidiEff(),
      powered: poweredCount(),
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
  towerBuild();
  subBuild(-4.5, 'suba');
  subBuild(4.5, 'subb');
  feedersBuild();
  polesBuild();
  tieBuild();
  usersBuild();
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
  window.__gjPowerReliability.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-power-reliability] boot failed:', err);
}

window.addEventListener('resize', onResize);
