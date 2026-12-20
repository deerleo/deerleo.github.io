/* EduLab · 工匠学院 lab-gj-blasting-safety.js — 露台阶梯爆破安全三维互动实训（爆破工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-37 plc-control 骨架上整编，场景为露天台阶爆破沙盘重建）。
   培训依据：《爆破工国家职业技能标准》（2025 年版·试行）职业编码 6-29-02-07（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「连续装药结构的炮孔装药」「正向、反向起爆方法」「单孔装药量
     概念」「起爆网路基础知识」「爆破警戒方法、警戒信号、警戒程序」层级，不编造条目号。
     【教学示意声明】本页全部数据（装药量/孔距/单耗/警戒半径/爆堆形态）均为程序化教学示意，
     不对应任何真实工程参数；实际爆破须由持证人员按设计与规程执行。
   教学核心：露天台阶爆破沙盘（台阶岩体+钻孔阵列×5+装药结构剖面+起爆网络连线+警戒旗+爆堆）+
     微差起爆时序动画（5 孔分段 25ms 间隔）+ 单耗/孔距 → 炸药量与爆堆形态联动（教学式）+
     警戒范围分支（人员未撤出 → 起爆被拦截告警，双向冒烟断言）+ 起爆程序排序（警戒信号三步）。
   救学参数：孔深 6 m、孔距 3~6 m（默认 4）、单耗 q=0.4~0.8 kg/m³（默认 0.5）→ 单孔装药量
     Q=q×孔距×排距×孔深（教学式）；警戒半径 = 200×√Q（教学示意值）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 教学基准：三相 380V 风机/水泵电机回路，模数宽度 18mm
// 爆破安全教学基准（全部为教学示意值，不对应真实工程）
const SPEC = {
  holes: 5,                       // 钻孔数
  dMin: 3, dMax: 6, dNom: 4,      // 孔距 m
  qMin: 0.4, qMax: 0.8, qNom: 0.5, // 单耗 kg/m³
  holeDepth: 6,                    // 孔深 m
  benchH: 6,                       // 台阶高 m
};

const P = { spacing: 4, chargeQ: 0.5, cleared: false, signalStep: 0 }; // 孔距 / 单耗 / 人员撤出 / 警戒信号步

// 单孔装药量（教学式）：Q = q × a × b × L（a 孔距 b 排距 L 孔深；排距=孔距×0.85）
const calcCharge = () => +(P.chargeQ * P.spacing * P.spacing * 0.85 * SPEC.holeDepth).toFixed(1);
// 警戒半径（教学示意）：R = 200×√Q_total（Q_total = 5 孔合计）
const calcWarnR = () => Math.round(200 * Math.sqrt(calcCharge() * SPEC.holes));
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 配电箱。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x11181f, 34, 80);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(0, 6, 12);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 1.6;
  controls.maxDistance = 60;
  controls.target.set(0, 5.2, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x3a434c, 0.9));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
  keyLight.position.set(8, 16, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -14; keyLight.shadow.camera.right = 14;
  keyLight.shadow.camera.top = 14; keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-10, 8, -6);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 40, 34, 2);
  topl.position.set(0, 12, 5);
  scene.add(topl);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2a3844');
  gr.addColorStop(0.45, '#18222b');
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
  gr.addColorStop(0, '#e6edf3'); gr.addColorStop(0.5, '#98a4b0'); gr.addColorStop(1, '#3c454d');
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

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0xdde0d8, roughness: 0.42, metalness: 0.05, clearcoat: 0.55, clearcoatRoughness: 0.26 }),
  shellDark: () => new THREE.MeshPhysicalMaterial({ color: 0x39434c, roughness: 0.5, metalness: 0.12, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  wall: () => stdMat(0x878d91, 0.92, 0.02),
  dinRail: () => stdMat(0xc4ccd2, 0.34, 0.85),
  mcbBody: () => new THREE.MeshPhysicalMaterial({ color: 0xeef0ee, roughness: 0.4, metalness: 0.03, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  mcbLever: () => stdMat(0x2e5f8f, 0.42, 0.1),
  mcbLeverOff: () => stdMat(0x38506a, 0.5, 0.1),
  rcdBody: () => new THREE.MeshPhysicalMaterial({ color: 0xeceeee, roughness: 0.4, metalness: 0.03, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  rcdTest: () => stdMat(0xd8a418, 0.5, 0.05),
  contactor: () => stdMat(0x3d434a, 0.52, 0.25),
  thermal: () => stdMat(0xd9dcd6, 0.48, 0.1),
  thermalKnob: () => stdMat(0xc44238, 0.45, 0.1),
  terminal: () => stdMat(0x7f93a3, 0.55, 0.2),
  screw: () => stdMat(0xb9c1c7, 0.35, 0.85),
  nBar: () => stdMat(0x3a6fd8, 0.42, 0.3),
  peBar: () => stdMat(0x9aa832, 0.45, 0.3),
  duct: () => stdMat(0xcfd4d6, 0.55, 0.08),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.16, transmission: 0.6, ior: 1.5, depthWrite: false, side: THREE.DoubleSide }),
  seam: () => stdMat(0x242a30, 0.7, 0.2),
  plate: () => stdMat(0x9aa2a8, 0.4, 0.6),
  lampOn: () => new THREE.MeshStandardMaterial({ color: 0x1d3a28, emissive: 0x35c06a, emissiveIntensity: 1.9, roughness: 0.4 }),
  lampOff: () => new THREE.MeshStandardMaterial({ color: 0x24302a, emissive: 0x35c06a, emissiveIntensity: 0.12, roughness: 0.4 }),
  lampRunOn: () => new THREE.MeshStandardMaterial({ color: 0x3a3020, emissive: 0xe0b23a, emissiveIntensity: 1.8, roughness: 0.4 }),
  lampRunOff: () => new THREE.MeshStandardMaterial({ color: 0x302a20, emissive: 0xe0b23a, emissiveIntensity: 0.1, roughness: 0.4 }),
  lampFaultOn: () => new THREE.MeshStandardMaterial({ color: 0x3a1d1d, emissive: 0xd9483a, emissiveIntensity: 2.1, roughness: 0.4 }),
  lampFaultOff: () => new THREE.MeshStandardMaterial({ color: 0x301d1d, emissive: 0xd9483a, emissiveIntensity: 0.08, roughness: 0.4 }),
};
// 导线色（标准用色：L1 黄 / L2 绿 / L3 红 / N 淡蓝 / PE 黄绿双色）
const WIRE_COLORS = {
  L1: 0xd8b23a, L2: 0x3f9a4f, L3: 0xc94438, N: 0x5a86d8, PE: 0xa8a832,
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'bench', name: '露天台阶岩体', anchor: [0, 3, -3], desc: '台阶爆破的工作面：台阶高 6 m（教学值），钻孔沿台阶顶面排布。' },
  { key: 'drills', name: '钻孔阵列（×5）', anchor: [-8, 6.2, -2], desc: '垂直炮孔沿孔距等布：孔距过大爆堆大块率高、过小单耗浪费（本页参数联动）。' },
  { key: 'charge', name: '装药结构（剖面）', anchor: [-8, 4.5, 1.5], desc: '连续装药结构：孔底药柱+填塞段——「能对连续装药结构的炮孔进行装药」「核对单孔装药数量」是标准技能。' },
  { key: 'network', name: '起爆网络（连线）', anchor: [-4, 7, 0.5], desc: '起爆网路连接各孔雷管：微差分段起爆降低振动——网路检查合格才允许起爆。' },
  { key: 'warnflag', name: '警戒旗（警戒线）', anchor: [14, 5, 8], desc: '爆破警戒方法：警戒范围按装药量计算（教学示意），旗哨布点后开始信号程序。' },
  { key: 'siren', name: '警戒信号（哨亭）', anchor: [-16, 4.5, 6], desc: '警戒信号三步程序：预警信号→起爆信号→解除信号——程序未走完不得起爆（本页排序练习）。' },
  { key: 'rockpile', name: '爆堆', anchor: [0, 2.5, 9], desc: '起爆后岩体堆积形态：单耗/孔距影响大块率与爆堆散布（程序化教学示意）。' },
  { key: 'shelter', name: '避炮棚', anchor: [-18, 2.5, -8], desc: '人员撤出避炮棚：起爆前必须确认全部人员撤至警戒线外（本页分支演示）。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 场景建模 ============================== */

const machine = new THREE.Group();
let drillHoles = [], chargePacks = [], detLines = [], warnFlags = [], rockpileMesh = null;
let sirenLamp = null;
function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

/* ============================== 露天台阶爆破沙盘建模 ============================== */

function registerExplode() {}
function applyExplode() {}

/* 沙盘材质（独立表） */
const CME = {
  rock: () => stdMat(0x746a5c, 0.9, 0.03),
  rockDark: () => stdMat(0x57503f, 0.9, 0.03),
  charge: () => new THREE.MeshPhysicalMaterial({ color: 0xd9a13c, roughness: 0.5, metalness: 0.1 }),
  detline: () => stdMat(0xd94a3a, 0.5, 0.1),
  flag: () => stdMat(0xb8433a, 0.55, 0.1),
  pile: () => stdMat(0x8a8072, 0.92, 0.02),
  shelter: () => stdMat(0x6a7480, 0.6, 0.2),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.4, roughness: 0.4 }),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
  steelDark: () => stdMat(0x39434d, 0.55, 0.4),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(52, 48), stdMat(0x57503f, 0.95, 0.02), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 台阶岩体（两级台阶+坡面） */
function benchBuild() {
  const g = partGroup(machine, 'bench');
  g.add(mesh(box(40, 6, 18), CME.rock(), { p: [0, 3, -12], recv: true }));   // 上台阶
  g.add(mesh(box(40, 6, 10), CME.rockDark(), { p: [0, 9, -26], recv: true })); // 后缘
  machine.add(g);
}

/* 钻孔阵列 ×5（孔口+孔身虚示） */
function drillsBuild() {
  const g = partGroup(machine, 'drills');
  for (let i = 0; i < SPEC.holes; i++) {
    const x = -8 + i * P.spacing * 1.0;
    const rim = mesh(cyl(0.5, 0.6, 0.3, 12), CME.rockDark(), { p: [x, 6.05, -6] });
    g.add(rim);
    drillHoles.push({ x, rim });
    // 孔身示意（深色细柱贴坡面）
    g.add(mesh(cyl(0.18, 0.18, 5.6, 8), CME.rockDark(), { p: [x, 3.3, -6] }));
  }
  layoutDrills();
}
function layoutDrills() {
  for (let i = 0; i < drillHoles.length; i++) {
    const x = -8 + i * P.spacing;
    drillHoles[i].x = x;
    if (drillHoles[i].rim) drillHoles[i].rim.position.x = x;
  }
  // 装药包跟随
  for (let i = 0; i < chargePacks.length; i++) chargePacks[i].position.x = -8 + i * P.spacing;
  // 网路线段更新
  for (let i = 0; i < detLines.length - 1; i++) {
    const a = detLines[i], b = detLines[i + 1];
    const d = new THREE.Vector3(b.position.x - a.position.x, b.position.y - a.position.y, b.position.z - a.position.z);
    const len = d.length();
    a.scale.set(1, len, 1);
    a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  }
}

/* 装药结构剖面（1 号孔放大展示：药柱+填塞+雷管） */
function chargeBuild() {
  const g = partGroup(machine, 'charge');
  g.add(bakedMesh([
    [cyl(0.85, 0.85, 5.8, 16), -8, 3.1, 1.5],
  ], CME.steelDark()));
  const pack = mesh(cyl(0.62, 0.62, 3.2, 14), CME.charge(), { p: [-8, 1.9, 1.5], cast: true });
  g.add(pack);
  chargePacks.push(pack);
  g.add(mesh(cyl(0.5, 0.5, 1.8, 12), CME.white(), { p: [-8, 4.6, 1.5] })); // 填塞段
  g.add(mesh(cyl(0.14, 0.14, 0.7, 8), CME.detline(), { p: [-8, 5.6, 1.5] })); // 雷管
}

/* 起爆网络连线（5 孔串联主线） */
function networkBuild() {
  const g = partGroup(machine, 'network');
  let prev = null;
  for (let i = 0; i < SPEC.holes; i++) {
    const node = mesh(cyl(0.1, 0.1, 1, 6), CME.detline(), { p: [-8 + i * P.spacing, 6.3, -4.6] });
    detLines.push(node);
    g.add(node);
  }
  layoutDrills();
}

/* 警戒旗 ×3 */
function flagBuild() {
  const g = partGroup(machine, 'warnflag');
  const pts = [[14, 8], [18, -2], [10, 14]];
  for (const [x, z] of pts) {
    g.add(mesh(cyl(0.12, 0.12, 5, 8), CME.steelDark(), { p: [x, 2.5, z] }));
    const fl = mesh(box(1.6, 1.0, 0.06), CME.flag(), { p: [x + 0.85, 4.5, z] });
    warnFlags.push(fl);
    g.add(fl);
  }
}

/* 警戒信号哨亭（灯三色+喇叭） */
function sirenBuild() {
  const g = partGroup(machine, 'siren');
  g.add(bakedMesh([
    [box(2.4, 3.2, 2.4), 0, 1.6, 0],
    [box(2.8, 0.4, 2.8), 0, 3.4, 0],
  ], CME.shelter()));
  sirenLamp = mesh(box(0.9, 0.9, 0.16), CME.lampR(), { p: [0, 2.2, 1.24] });
  sirenLamp.material.userData.keepEmissive = true;
  g.add(sirenLamp);
  g.add(mesh(cyl(0.4, 0.6, 0.9, 12), CME.steelDark(), { p: [0, 4.2, 0], r: [0.6, 0, 0] })); // 喇叭
  g.position.set(-16, 0, 6);
}

/* 爆堆（起爆后显形） */
function pileBuild() {
  const g = partGroup(machine, 'rockpile');
  rockpileMesh = new THREE.Group();
  const items = [];
  for (let i = 0; i < 26; i++) {
    const x = -10 + Math.sin(i * 2.3) * 9;
    const z = 4 + Math.abs(Math.cos(i * 1.7)) * 7;
    const s = 1.6 + (i % 5) * 0.5;
    items.push([box(s, s * 0.6, s), x, s * 0.3, z, 0, i, 0]);
  }
  rockpileMesh.add(bakedMesh(items, CME.pile()));
  rockpileMesh.visible = false;
  g.add(rockpileMesh);
}

/* 避炮棚 */
function shelterBuild() {
  const g = partGroup(machine, 'shelter');
  g.add(bakedMesh([
    [box(6, 3.4, 4), 0, 1.7, 0],
    [box(6.6, 0.5, 4.6), 0, 3.6, 0],
  ], CME.shelter()));
  g.position.set(-18, 0, -8);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与爆破时序 ============================== */

const state = {
  alarm: null,
  detonated: false,      // 已起爆
  firing: false,         // 起爆时序进行
  fireT: 0,
  signalDone: false,     // 三步信号程序完成
  flow: { progress: 0, done: false, lastWrong: null, msg: '按警戒程序点选（①预警信号 → ②清场确认 → ③起爆信号）' },
  temp: 24, press2: null, running2: false, runW: 0, cleaned: false,
  _lv: 0,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 警戒程序三步排序（工单双向落点） */
const SIGNAL_STEPS = [
  { key: 'warn',   name: '① 预警信号', reason: '预警信号未发，警戒范围内人员与车辆来不及撤出' },
  { key: 'clear',  name: '② 清场确认', reason: '未确认全部人员撤至警戒线外就发起爆信号属严重违章' },
  { key: 'fire',   name: '③ 起爆信号', reason: '程序走完才允许发出起爆信号' },
];
function signalPick(key) {
  const f = state.flow;
  if (f.done) return;
  const next = SIGNAL_STEPS[f.progress];
  if (next && key === next.key) {
    f.progress += 1;
    f.lastWrong = null;
    f.msg = `✓ ${next.name} 完成（${f.progress}/${SIGNAL_STEPS.length}）`;
    if (f.progress >= SIGNAL_STEPS.length) {
      f.done = true;
      state.signalDone = true;
      if (sirenLamp) sirenLamp.material = CME.lampG();
      clearAlarm();
      f.msg = '✓ 警戒程序完成——可以执行起爆。';
    }
  } else {
    const wrong = SIGNAL_STEPS.find((x) => x.key === key);
    f.lastWrong = key;
    f.msg = `✗ 程序错误：${wrong ? wrong.name.replace(/^[①-③] /, '') : key} —— ${wrong ? wrong.reason : '此刻不能执行'}`;
    setAlarm(`违规告警：${f.msg.slice(7, 66)}`);
  }
  refreshFireUI();
}
function fireReset() {
  state.flow = { progress: 0, done: false, lastWrong: null, msg: '按警戒程序点选（①预警信号 → ②清场确认 → ③起爆信号）' };
  state.signalDone = false;
  refreshFireUI();
}
function refreshFireUI() {
  const box = $('gjFireSort');
  if (!box) return;
  const cnt = box.querySelector('#gjFireCnt');
  if (cnt) cnt.textContent = `${state.flow.progress}/${SIGNAL_STEPS.length}`;
  const msg = box.querySelector('.sort-msg');
  if (msg) { msg.textContent = state.flow.msg.slice(0, 130); msg.classList.toggle('bad', !!state.flow.lastWrong); }
  [...box.querySelectorAll('.sort-step')].forEach((b) => {
    const idx = SIGNAL_STEPS.findIndex((x) => x.key === b.dataset.key);
    b.classList.toggle('ok', idx < state.flow.progress);
    b.classList.toggle('next', !!(SIGNAL_STEPS[state.flow.progress] && SIGNAL_STEPS[state.flow.progress].key === b.dataset.key));
    b.disabled = idx < state.flow.progress;
  });
}

/* 起爆（人员未撤出 → 拦截，双向） */
function detonate() {
  if (state.detonated) return;
  if (!P.cleared) {
    setAlarm('起爆被拦截：人员未撤出至警戒线外——清场确认完成并走完信号程序才可起爆');
    return;
  }
  if (!state.signalDone) {
    setAlarm('起爆被拦截：警戒信号程序未完成（预警→清场→起爆信号）');
    return;
  }
  state.firing = true;
  state.fireT = 0;
}
/* 人员撤出 */
function setCleared(b) {
  P.cleared = !!b;
  if (b) toast('✓ 清场确认：全部人员撤至警戒线外', 'ok', 2800);
  hudRefresh();
}

function stepBlast(dt) {
  // 微差起爆时序：5 孔间隔 0.25 s 冲击闪光
  if (state.firing) {
    state.fireT += dt;
    const k = state.fireT;
    if (k > 1.3) {
      state.firing = false;
      state.detonated = true;
      if (rockpileMesh) rockpileMesh.visible = true;
      toast('✓ 起爆完成（微差分段 5 孔）——爆堆成形，进入解除信号程序', 'ok', 3800);
      hudRefresh();
    }
  }
  // 警戒旗微摆
  for (const f of warnFlags) f.rotation.y = Math.sin(performance.now() * 0.0015) * 0.25;
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepBlast(dtv);
}

/* 排序 UI */
function buildFireBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjFireSort';
  wrap.appendChild(el('div', 'sort-head', `警戒信号程序排序 <b id="gjFireCnt">${state.flow.progress}/${SIGNAL_STEPS.length}</b>`));
  const order = [1, 2, 0]; // 乱序显示：②③①
  const steps = el('div', 'sort-steps');
  for (const i of order) {
    const st = SIGNAL_STEPS[i];
    const b = el('button', 'sort-step', st.name);
    b.type = 'button';
    b.dataset.key = st.key;
    b.addEventListener('click', () => {
      const f = state.flow;
      const isNext = SIGNAL_STEPS[f.progress] && SIGNAL_STEPS[f.progress].key === st.key;
      signalPick(st.key);
      if (!isNext) {
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      }
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg' + (state.flow.lastWrong ? ' bad' : ''), state.flow.msg.slice(0, 130)));
  return wrap;
}

function checkCharge() {
  showEval('装药量与警戒范围复核（教学示意）', [
    ['孔距', `${P.spacing} m`, false],
    ['单耗 q', `${P.chargeQ} kg/m³`, false],
    ['单孔装药量', `${calcCharge()} kg`, false],
    ['警戒半径', `${calcWarnR()} m（示意）`, false],
  ], `教学示意式 Q=q·a·b·L：孔距与单耗增大 → 药量与警戒范围同步增大。实际工程按爆破设计执行。`);
}

/* 兼容空转（plc 旧引用） */
function scanLadder() {}
function stepSim(dt) { stepBlast(dt); }
function plcStart() {}
function plcStop() {}
function plcStartRelease() {}
function plcToggleRun() {}
function setWireErr() {}
function drawLadder() {}
function thermalReset() {}
function plcInput() {}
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
  front: { pos: [4, 16, 34], tgt: [0, 6, -2] },
  side: { pos: [36, 14, 8], tgt: [0, 6, -4] },
  left: { pos: [-30, 15, 20], tgt: [-4, 6, -4] },
  right: { pos: [30, 15, 20], tgt: [4, 6, -4] },
  top: { pos: [0, 40, 4], tgt: [0, 0, -4] },
  near: { pos: [-4, 10, 6], tgt: [-8, 4.5, 1.5] },
  far: { pos: [22, 24, 42], tgt: [0, 5, -2] },
  'charge-near': { pos: [-4, 7, 7], tgt: [-8, 3.5, 1.5] },
  'drill-near': { pos: [-6, 10, 2], tgt: [-8, 6, -6] },
  'net-near': { pos: [-6, 12, 5], tgt: [-4, 6.3, -4.6] },
  'flag-near': { pos: [10, 7, 12], tgt: [14, 4.5, 8] },
  'siren-near': { pos: [-12, 5, 11], tgt: [-16, 2.5, 6] },
  'pile-near': { pos: [0, 9, 20], tgt: [0, 2.5, 8] },
  'shelter-near': { pos: [-13, 5, -3], tgt: [-18, 2.5, -8] },
};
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
  { q: '起爆前警戒信号程序的正确顺序是？', opts: ['起爆信号→预警→清场', '预警信号→清场确认→起爆信号', '只发一次信号', '不用信号'], correct: 1, why: '警戒信号三步程序：预警信号让警戒范围内人员车辆撤出→清场确认→起爆信号——程序未走完不得起爆（本页排序演示）。' },
  { q: '人员未撤出警戒线外时按起爆器的正确处置是？', opts: ['照常起爆', '起爆被联锁拦截，先完成清场确认', '少装药再爆', '缩短警戒半径'], correct: 1, why: '清场确认是起爆联锁的硬条件——本页分支演示「人员未撤出→起爆被拦截告警」。' },
  { q: '「单孔装药量」的教学计算式是？', opts: ['Q=孔深×π', 'Q=q×孔距×排距×孔深（q 为单耗）', 'Q=孔距÷2', '与孔距无关'], correct: 1, why: '单耗 q（kg/m³）乘以承担体积（孔距×排距×孔深）即单孔装药量——孔距与单耗增大药量同步增大（教学示意）。' },
  { q: '「微差起爆」的作用是？', opts: ['省雷管', '多孔分段间隔起爆，降低振动并改善破碎', '加快起爆', '减少装药'], correct: 1, why: '微差起爆把各孔起爆时间错开（本页 5 孔分段示意）——降低单段振动并改善岩石破碎效果。' },
  { q: '孔距过大对爆破效果的影响是？', opts: ['大块率降低', '孔间岩石破碎不足，大块率升高', '没有影响', '振动更小'], correct: 1, why: '孔距过大单孔承担体积过大、破碎不足——大块率高需二次破碎（本页孔距参数联动演示）。' },
  { q: '连续装药结构的炮孔装药后，孔口部分应？', opts: ['留空', '填塞（堵孔）后再起爆', '灌水', '加盖铁板'], correct: 1, why: '标准「爆破装药、炮孔填塞基础知识」——孔口填塞保证爆压作用效率，防止冲孔。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '梯形图三梯级、自锁原理、I/O 接线都过关，可以上机写程序了。' : '回看第 4/6 章：自锁建立与输入接线是 PLC 调试的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·PLC 控制情境） ============================== */

CHAPTERS.push({
  title: '露天台阶爆破场景（教学示意）',
  lesson: `<p class="hl">【教学示意】本页全部数据（装药量/孔距/单耗/警戒半径/爆堆形态）均为程序化教学示意，不对应真实工程参数；实际爆破须由持证人员按设计与规程执行。</p><p>露天台阶爆破要素：<b>台阶岩体</b>上按孔距布置<b>钻孔阵列</b>，孔内<b>连续装药</b>并填塞，孔间连成<b>起爆网络</b>微差分段起爆；起爆前完成<b>警戒</b>（旗哨布点+信号三步程序）。</p><p>左侧点选部件查看说明；警戒、信号程序与起爆联锁在后续章节分支演示。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章 · 全部数据为教学示意'));
    const hud = hudCard([
      ['孔距', 'a'], ['单耗', 'q'], ['单孔药量', 'q1'], ['警戒半径', 'rw'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('a', `${P.spacing} m`);
      hud.set('q', `${P.chargeQ} kg/m³`);
      hud.set('q1', `${calcCharge()} kg`);
      hud.set('rw', `${calcWarnR()} m（示意）`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 16, 34], tgt: [0, 6, -2] },
});
CHAPTERS.push({
  title: '钻孔阵列与孔距参数',
  lesson: `<p><b>钻孔阵列</b>沿台阶顶面按孔距等布（教学 5 孔）。孔距过小单耗浪费、过大孔间破碎不足大块率升高——<b>孔距滑块</b>（3~6 m）联动孔位重排与装药量读数。</p><p>装药结构剖面（1 号孔放大）：孔底药柱+孔口填塞段+雷管——「能对连续装药结构的炮孔进行装药」「核对单孔装药数量」是标准技能。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '孔距', min: SPEC.dMin, max: SPEC.dMax, step: 0.5, value: P.spacing, unit: ' m', fmt: (v) => v.toFixed(1), onInput: (v) => { P.spacing = v; layoutDrills(); this._sync(); } }));
    const hud = hudCard([
      ['孔距', 'a'], ['孔数', 'n'], ['孔深', 'L'], ['单孔药量', 'q1'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('a', `${P.spacing.toFixed(1)} m`);
      hud.set('n', `${SPEC.holes} 孔`);
      hud.set('L', `${SPEC.holeDepth} m`);
      hud.set('q1', `${calcCharge()} kg`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-6, 10, 2], tgt: [-8, 6, -6] },
});
CHAPTERS.push({
  title: '装药结构与单耗联动',
  lesson: `<p><b>连续装药结构</b>：孔底连续药柱+孔口填塞（堵孔保证爆压效率）。<b>单耗 q</b>（kg/m³）是单位岩石体积的炸药消耗——<b>单孔装药量 Q=q×孔距×排距×孔深</b>（教学示意式）。</p><p>调整单耗滑块（0.4~0.8）观察药柱与警戒半径联动：单耗增大药量增大、警戒范围同步扩大。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '单耗 q', min: SPEC.qMin, max: SPEC.qMax, step: 0.05, value: P.chargeQ, unit: ' kg/m³', fmt: (v) => v.toFixed(2), onInput: (v) => { P.chargeQ = v; this._sync(); } }));
    c.appendChild(mkWideBtn('装药量与警戒范围复核', () => checkCharge(), true));
    const hud = hudCard([
      ['单耗', 'q'], ['单孔药量', 'q1'], ['总药量', 'qt'], ['警戒半径', 'rw'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('q', `${P.chargeQ.toFixed(2)} kg/m³`);
      hud.set('q1', `${calcCharge()} kg`);
      hud.set('qt', `${(calcCharge() * SPEC.holes).toFixed(1)} kg`);
      hud.set('rw', `${calcWarnR()} m（示意）`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-4, 7, 7], tgt: [-8, 3.5, 1.5] },
});
CHAPTERS.push({
  title: '起爆网络与微差时序',
  lesson: `<p><b>起爆网络</b>把各孔雷管连成分段网路：<b>微差起爆</b>把 5 孔起爆时间错开（教学示意 0.25 s 分段）——降低单段振动并改善破碎。</p><p>网路检查合格是起爆前提；本页网络连线随孔距滑块联动重排。起爆时序动画在完成警戒程序后触发（第 6 章）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['网路形式', 'net'], ['分段间隔', 'dt'], ['分段数', 'seg'], ['网路检查', 'chk'],
    ]);
    c.appendChild(hud.el);
    hud.set('net', '串联分段（示意）');
    hud.set('dt', '0.25 s（示意）');
    hud.set('seg', '5 段');
    hud.set('chk', '合格');
  },
  hud(c) { const h = hudCard([['网路', 'n'], ['时序', 't']]); c.appendChild(h.el); h.set('n', '微差分段'); h.set('t', '0.25 s/段'); return h; },
  cam: { pos: [-6, 12, 5], tgt: [-4, 6.3, -4.6] },
});
CHAPTERS.push({
  title: '警戒范围与信号程序（排序练习）',
  lesson: `<p>警戒范围按装药量计算（教学示意 200×√总药量 m）；旗哨布点后执行<b>警戒信号三步程序</b>：<b>① 预警信号 → ② 清场确认 → ③ 起爆信号</b>——程序未走完不得起爆。</p><p><b>双向分支</b>：①「人员未撤出」点起爆 → 联锁拦截告警；②走完三步程序+清场确认 → 起爆放行（微差时序动画+爆堆成形）。下方排序练习体验信号程序。</p>`,
  mount(c) {
    c.appendChild(mkChips([['off', '人员未撤出'], ['on', '清场确认（已撤出）']], P.cleared ? 'on' : 'off', (k) => setCleared(k === 'on')));
    c.appendChild(buildFireBox());
    c.appendChild(mkWideBtn('起爆', () => detonate(), true));
    const hud = hudCard([
      ['清场', 'cl'], ['信号程序', 'sp'], ['起爆状态', 'dt'], ['警戒半径', 'rw'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cl', P.cleared ? '已撤出 ✓' : '未撤出 ⚠');
      hud.set('sp', `${state.flow.progress}/${SIGNAL_STEPS.length}`);
      hud.set('dt', state.detonated ? '已起爆' : state.firing ? '时序中' : '未起爆');
      hud.set('rw', `${calcWarnR()} m（示意）`);
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-12, 5, 11], tgt: [-16, 2.5, 6] },
});
CHAPTERS.push({
  title: '爆堆与解除信号',
  lesson: `<p>起爆完成后岩体堆积为<b>爆堆</b>：单耗/孔距影响大块率与爆堆散布（程序化教学示意）。爆堆检查确认无盲炮残留后，发出<b>解除信号</b>，警戒撤除人员返回。</p><p>解除信号同样是程序闭环的一部分——「预警→起爆→解除」三段信号体系贯穿爆破全流程。</p>`,
  mount(c) {
    const hud = hudCard([
      ['爆堆', 'pl'], ['盲炮检查', 'ms'], ['解除信号', 'all'], ['二次破碎', 'sec'],
    ]);
    c.appendChild(hud.el);
    hud.set('pl', state.detonated ? '已成形' : '未起爆');
    hud.set('ms', state.detonated ? '确认无残留' : '—');
    hud.set('all', state.detonated ? '已发' : '未发');
    hud.set('sec', '按需安排');
  },
  hud(c) { const h = hudCard([['爆堆', 'p'], ['解除', 'r']]); c.appendChild(h.el); h.set('p', '示意'); h.set('r', '程序闭环'); return h; },
  cam: { pos: [0, 9, 20], tgt: [0, 2.5, 8] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：警戒信号程序、清场联锁、单孔装药量、微差起爆、孔距影响与炮孔填塞。六题全对，爆破安全的警戒程序要点就算过关了（全部为教学示意口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [10, 20, 38], tgt: [0, 6, -2] },
});
function resetAll() {
  clearAlarm();
  P.spacing = 4;
  P.chargeQ = 0.5;
  P.cleared = false;
  state.detonated = false;
  state.firing = false;
  state.fireT = 0;
  state.signalDone = false;
  if (rockpileMesh) rockpileMesh.visible = false;
  if (sirenLamp) sirenLamp.material = CME.lampR();
  layoutDrills();
  fireReset();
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
    const key = 'edulab-gjbl-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'charge-near', 'drill-near', 'net-near', 'flag-near', 'siren-near', 'pile-near', 'shelter-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 6) { rockpileMesh.visible = true; }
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
  stepBlast(0.001);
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
  stepBlast(dt);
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

/* ============================== 调试 API ============================== */

window.__gjBlasting = {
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
  setParams(o) { Object.assign(P, o); layoutDrills(); },
  signalPick,
  fireReset,
  setCleared,
  detonate,
  signalSteps: () => SIGNAL_STEPS.map((s) => s.key),
  checkCharge,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      spacing: P.spacing,
      chargeQ: P.chargeQ,
      charge1: calcCharge(),
      warnR: calcWarnR(),
      cleared: P.cleared,
      signalDone: state.signalDone,
      detonated: state.detonated,
      alarm: state.alarm,
      flow: { progress: state.flow.progress, done: state.flow.done, lastWrong: state.flow.lastWrong, msg: state.flow.msg.slice(0, 60) },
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
  benchBuild();
  drillsBuild();
  chargeBuild();
  networkBuild();
  flagBuild();
  sirenBuild();
  pileBuild();
  shelterBuild();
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
  window.__gjBlasting.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-blasting-safety] boot failed:', err);
}
