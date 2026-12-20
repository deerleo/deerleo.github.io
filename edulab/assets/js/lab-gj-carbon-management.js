/* EduLab · 工匠学院 lab-gj-carbon-management.js — 碳排放管理三维互动实训（碳排放管理员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为厂区碳流实训场重建）。
   培训依据：〈碳排放管理员〉（2021 年发布新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（碳源/碳汇/碳盘查/配额履约/CCER/报告签发）为行业通用词；
     **本页排放与配额读数为教学口径演示值，非任何真实企业碳数据**。
   教学核心：厂区碳流图（锅炉+烟囱烟气粒子/电机车间/环形道运输车×2/碳汇绿地树阵/碳流光带 Tube 指向大气/盘查屏/配额屏）+
     教学式：年排放 = 燃煤量×1.9 + 车辆 60 辆×2.3（tCO₂），履约缺口 = 年排放 − 配额 +
     碳盘查排序分支双向（错序 → 盘查流程告警；按序 边界划定→数据收集→核算→报告签发 → 报告锁定）+
     配额履约分支双向（配额 < 排放 → 履约缺口告警红读数；购买 CCER 补足 → 清警）。
   教学参数：燃煤量 500~2000 t（标称 1000）、碳配额 1500~3500 tCO₂（标称 2500）；车辆数固定 60（教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|boiler-near|vehicle-near|sink-near|seqscreen-near|quota-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  coalMin: 500, coalMax: 2000, coalNom: 1000,   // 年燃煤量 t（标称 1000）
  quotaMin: 1500, quotaMax: 3500, quotaNom: 2500, // 碳配额 tCO₂（标称 2500）
  veh: 60,                                       // 运输车辆数（教学口径固定 60）
};

const P = { coal: SPEC.coalNom, quota: SPEC.quotaNom };
let ccer = 0; // 已购买 CCER 抵销量 tCO₂

// 燃煤排放（教学式）：燃煤量×1.9 tCO₂
const calcCoalEmission = () => +(P.coal * 1.9).toFixed(1);
// 车辆排放（教学式）：车辆数×2.3 tCO₂
const calcVehEmission = () => +(SPEC.veh * 2.3).toFixed(1);
// 年排放合计（教学式）：燃煤 + 车辆
const calcEmission = () => +(P.coal * 1.9 + SPEC.veh * 2.3).toFixed(1);
// 履约缺口（教学式）：年排放 − 配额，>0 即缺口告警
const calcGap = () => +(calcEmission() - P.quota).toFixed(1);
// 履约后缺口：缺口 − CCER 抵销
const calcGapEff = () => +(calcGap() - ccer).toFixed(1);

// 碳盘查四步（排序状态机）
const STEPS = ['边界划定', '数据收集', '核算', '报告签发'];
const seq = { picks: [], wrong: false, done: false };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 厂区碳流实训场。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  ground: () => stdMat(0x949a94, 0.9, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05),
  road: () => stdMat(0x4a4f55, 0.9, 0.05),
  wall: () => stdMat(0x6e747c, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  drumBody: () => stdMat(0x5f6a72, 0.5, 0.5),
  burner: () => new THREE.MeshStandardMaterial({ color: 0xc25a2e, roughness: 0.5, emissive: 0x3a1405, emissiveIntensity: 0.5 }),
  brick: () => stdMat(0x8a5a48, 0.8, 0.05),
  build: () => stdMat(0x9aa4ae, 0.7, 0.1),
  roof: () => stdMat(0x565d64, 0.7, 0.15),
  carBody: () => stdMat(0x3f6ea8, 0.5, 0.3),
  tire: () => stdMat(0x1d2226, 0.9, 0.05),
  grass: () => stdMat(0x4a9f5a, 0.85, 0),
  leaf: () => stdMat(0x2e7d42, 0.8, 0),
  trunk: () => stdMat(0x6a4a32, 0.8, 0.05),
  band: () => new THREE.MeshStandardMaterial({ color: 0x4a5560, roughness: 0.5, metalness: 0.2, emissive: 0x2a333a, emissiveIntensity: 0.6 }),
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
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
  { key: 'boiler', name: '燃煤锅炉', anchor: [-7.5, 1.4, -3], desc: '厂区第一大碳源：燃煤燃烧产生 CO₂——排放量按燃煤量×排放因子核算（教学式 ×1.9 tCO₂/t，示意因子）。' },
  { key: 'chimney', name: '烟囱（烟气排放）', anchor: [-10.5, 5, -4.5], desc: '有组织排放口：碳流光带从这里指向大气——盘查时烟气参数（流量/浓度）是数据收集的重点对象。' },
  { key: 'workshop', name: '电机车间', anchor: [3, 1.5, -4.5], desc: '间接排放源：外购电力与蒸汽对应间接排放（教学页并入车辆口径简化）——盘查边界要写清直接/间接。' },
  { key: 'vehicle', name: '运输车辆（环形道）', anchor: [2, 0.7, 9], desc: '移动碳源：厂内运输油耗×2.3 tCO₂/辆（教学口径）——移动燃烧是盘查易漏项，车辆台账要留痕。' },
  { key: 'sink', name: '碳汇绿地（树阵）', anchor: [10.8, 1.2, 3], desc: '吸收端：绿地树阵固碳示意——碳汇可在核算中作抵扣项（教学示意，实际须按方法学计量）。' },
  { key: 'band', name: '碳流光带', anchor: [-6, 10.4, -2], desc: '碳流可视化：从锅炉/烟囱指向大气的发光带——「源→大气」的路径即盘查的边界主线。' },
  { key: 'seqscreen', name: '盘查流程屏', anchor: [-4, 3.1, -6], desc: '碳盘查四步排序（边界划定→数据收集→核算→报告签发）：错序触发盘查流程告警，按序完成报告锁定。' },
  { key: 'quotascreen', name: '配额履约屏', anchor: [9.5, 3.1, -6], desc: '排放/配额/缺口实时读数：配额<排放即履约缺口告警，购买 CCER 抵销后清警（教学口径）。' },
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
machine.name = 'carbon-yard';

let seqMesh = null;      // 盘查流程屏
let quotaMesh = null;    // 配额履约屏
let bandMat = null;      // 碳流光带材质（脉冲）
let bandMat2 = null;     // 车间小碳流
let vehicles = [];       // 运输车组（环形运动）
let animT = 0;

function floorBuild() {
  machine.add(mesh(box(34, 0.24, 22), CM.ground(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(7, 0.006, 6), CM.zoneA(), { p: [-8, 0.006, -3.5] }));
  machine.add(mesh(box(8, 0.013, 5), CM.zoneB(), { p: [3, 0.013, -4.5] }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(5.6, 6.4, 48), CM.road());
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(2, 0.02, 3);
  ring.receiveShadow = true;
  machine.add(ring);
  machine.add(mesh(box(34, 4, 0.4), CM.wall(), { p: [0, 2, -8], recv: true })); // 厂区围墙
}

function boilerBuild() {
  const g = partGroup(machine, 'boiler');
  const drum = mesh(cyl(1.1, 1.1, 3.2, 18), CM.drumBody(), { p: [-7.5, 1.2, -3], r: [0, 0, Math.PI / 2], cast: true, name: 'part-boiler' });
  g.add(drum);
  for (const [dx, dz] of [[-1.2, -0.7], [1.2, -0.7], [-1.2, 0.7], [1.2, 0.7]]) {
    g.add(mesh(box(0.18, 0.5, 0.18), CM.steelD(), { p: [-7.5 + dx, 0.25, -3 + dz] }));
  }
  const burner = mesh(cyl(0.45, 0.3, 0.7, 14), CM.burner(), { p: [-5.55, 1.2, -3], r: [0, 0, Math.PI / 2], cast: true, name: 'part-boiler' });
  g.add(burner);
  g.add(mesh(box(1.0, 0.5, 1.0), CM.brick(), { p: [-9.3, 0.25, -3], cast: true, name: 'part-boiler' })); // 进煤斗
}

function chimneyBuild() {
  const g = partGroup(machine, 'chimney');
  g.add(mesh(cyl(0.45, 0.6, 7.5, 16), CM.brick(), { p: [-10.5, 3.75, -4.5], cast: true, name: 'part-chimney' }));
  g.add(mesh(cyl(0.5, 0.5, 0.14, 16), CM.steelD(), { p: [-10.5, 4.6, -4.5] }));
  g.add(mesh(cyl(0.5, 0.5, 0.14, 16), CM.steelD(), { p: [-10.5, 6.2, -4.5] }));
  g.add(mesh(cyl(0.54, 0.5, 0.2, 16), CM.lampR(), { p: [-10.5, 7.58, -4.5] })); // 航空警示环
}

function workshopBuild() {
  const g = partGroup(machine, 'workshop');
  g.add(mesh(box(6, 2.8, 3.2), CM.build(), { p: [3, 1.4, -4.5], cast: true, name: 'part-workshop' }));
  g.add(mesh(box(6.2, 0.18, 3.4), CM.roof(), { p: [3, 2.89, -4.5], cast: true, name: 'part-workshop' }));
  for (const dx of [-1.8, 0, 1.8]) {
    g.add(mesh(box(0.5, 0.42, 0.5), CM.steelD(), { p: [3 + dx, 3.2, -4.5] })); // 屋顶排气口
  }
  g.add(mesh(box(1.2, 1.6, 0.06), CM.steelD(), { p: [1.6, 0.8, -2.88] })); // 车间门
  g.add(mesh(box(2.2, 0.5, 0.05), CM.lampY(), { p: [4.6, 1.7, -2.86] }));  // 高窗带
}

function vehiclesBuild() {
  const g = partGroup(machine, 'vehicle');
  for (let v = 0; v < 2; v++) {
    const truck = new THREE.Group();
    truck.add(mesh(box(1.1, 0.5, 0.6), CM.carBody(), { p: [-0.15, 0.55, 0], cast: true, name: 'part-vehicle' }));
    truck.add(mesh(box(0.42, 0.4, 0.56), CM.carBody(), { p: [0.55, 0.5, 0], cast: true, name: 'part-vehicle' }));
    for (const [wx, wz] of [[-0.5, -0.32], [-0.5, 0.32], [0.45, -0.32], [0.45, 0.32]]) {
      const tire = mesh(cyl(0.14, 0.14, 0.1, 12), CM.tire(), { p: [wx, 0.14, wz], r: [Math.PI / 2, 0, 0] });
      truck.add(tire);
    }
    truck.userData.theta0 = v * Math.PI; // 两车对置
    vehicles.push(truck);
    g.add(truck);
  }
}

function sinkBuild() {
  const g = partGroup(machine, 'sink');
  g.add(mesh(box(4.4, 0.06, 3.2), CM.grass(), { p: [10.8, 0.03, 3], recv: true, name: 'part-sink' }));
  const spots = [[9.6, 2], [10.9, 2.2], [12.2, 1.9], [9.8, 3.9], [11.1, 4.1], [12.3, 3.8]];
  for (const [x, z] of spots) {
    g.add(mesh(cyl(0.09, 0.12, 0.7, 8), CM.trunk(), { p: [x, 0.35, z], cast: true }));
    g.add(mesh(new THREE.ConeGeometry(0.5, 1.25, 10), CM.leaf(), { p: [x, 1.28, z], cast: true }));
  }
}

function bandBuild() {
  const g = partGroup(machine, 'band');
  bandMat = CM.band();
  bandMat.userData.keepEmissive = true;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-10.5, 7.7, -4.5), new THREE.Vector3(-9, 9.6, -3.5),
    new THREE.Vector3(-6, 10.6, -2), new THREE.Vector3(-2, 11.4, 0), new THREE.Vector3(3, 11.8, 2),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.14, 6, false), bandMat));
  bandMat2 = CM.band();
  bandMat2.userData.keepEmissive = true;
  const curve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(6.2, 3.2, -3.5), new THREE.Vector3(8, 5.2, -2.5), new THREE.Vector3(10.5, 7, -0.5),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve2, 16, 0.1, 6, false), bandMat2));
}

function screenStand(parent, x, key, faceMat) {
  const g = partGroup(parent, key);
  g.add(mesh(box(3.0, 1.9, 0.14), CM.pole(), { p: [x, 3.1, -6], cast: true, name: 'part-' + key }));
  g.add(mesh(box(0.16, 2.2, 0.16), CM.steelD(), { p: [x - 1.1, 1.1, -6] }));
  g.add(mesh(box(0.16, 2.2, 0.16), CM.steelD(), { p: [x + 1.1, 1.1, -6] }));
  const face = mesh(box(2.7, 1.6, 0.06), faceMat, { p: [x, 3.1, -5.9] });
  g.add(face);
  return face;
}

function screensBuild() {
  seqMesh = screenStand(machine, -4, 'seqscreen', CM.screenFace());
  quotaMesh = screenStand(machine, 9.5, 'quotascreen', CM.screenFace());
}

/* 烟囱烟气粒子（确定性布点，挂 scene 不进点选） */
let smoke = null;
function smokeInit() {
  const N = 70;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = -10.5 + Math.sin(i * 1.9) * (0.3 + (i % 4) * 0.22);
    pos[i * 3 + 1] = 7.7 + ((i * 0.71) % 4.6);
    pos[i * 3 + 2] = -4.5 + Math.cos(i * 2.4) * 0.4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  smoke = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9aa2a8, transparent: true, opacity: 0.35, size: 0.16, sizeAttenuation: true, depthWrite: false }));
  scene.add(smoke);
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  drawQuota();
  drawSeq();
  hudRefresh();
}

function drawQuota() {
  if (!quotaMesh) return;
  const cv = quotaMesh.material.map ? quotaMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#e8c89f'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText('配额履约台账（教学口径）', 30, 52);
  ctx.font = 'bold 28px sans-serif';
  ctx.fillStyle = '#9fd8e8';
  ctx.fillText(`燃煤排放 ${calcCoalEmission().toFixed(1)} tCO₂`, 30, 108);
  ctx.fillText(`车辆排放 ${calcVehEmission().toFixed(1)} tCO₂`, 30, 152);
  ctx.fillText(`年排放合计 ${calcEmission().toFixed(1)} tCO₂`, 30, 196);
  ctx.fillText(`碳配额 ${P.quota.toFixed(0)} tCO₂`, 30, 240);
  ctx.fillStyle = calcGap() > 0 ? '#ff6b57' : '#4ad07e';
  ctx.fillText(`履约缺口 ${calcGap().toFixed(1)} tCO₂`, 30, 284);
  ctx.fillStyle = '#9fb8c8';
  ctx.fillText(`CCER 抵销 ${ccer.toFixed(1)} tCO₂`, 30, 324);
  ctx.fillStyle = state.alarm && state.alarm.includes('履约') ? '#ff6b57' : '#3a8f5f';
  ctx.fillText(state.alarm && state.alarm.includes('履约') ? '履约缺口告警' : '履约正常', 30, 362);
  quotaMesh.material.map.needsUpdate = true;
}

function drawSeq() {
  if (!seqMesh) return;
  const cv = seqMesh.material.map ? seqMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#e8c89f'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText('碳盘查流程（排序练习）', 30, 52);
  ctx.font = 'bold 28px sans-serif';
  for (let i = 0; i < STEPS.length; i++) {
    const done = seq.picks.includes(i);
    ctx.fillStyle = done ? '#4ad07e' : seq.wrong && i === seq.picks.length ? '#ff6b57' : '#9fb8c8';
    const mark = done ? `✓ 第 ${i + 1} 步 ${STEPS[i]}` : `   第 ${i + 1} 步 ${STEPS[i]}`;
    ctx.fillText(mark, 30, 104 + i * 46);
  }
  ctx.fillStyle = seq.done ? '#4ad07e' : seq.wrong ? '#ff6b57' : '#9fb8c8';
  ctx.fillText(seq.done ? '盘查报告已锁定 ✓' : seq.wrong ? '盘查流程告警 ⚠' : '排序练习中…', 30, 344);
  seqMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  animT += dt;
  // 运输车沿环形道运动
  for (const truck of vehicles) {
    const th = truck.userData.theta0 + animT * 0.25;
    truck.position.set(2 + 6 * Math.cos(th), 0, 3 + 6 * Math.sin(th));
    truck.rotation.y = -th;
  }
  // 烟气粒子上升
  if (smoke) {
    const arr = smoke.geometry.attributes.position.array;
    for (let i = 0; i < arr.length / 3; i++) {
      arr[i * 3 + 1] += dt * (0.5 + (i % 5) * 0.12);
      arr[i * 3] += Math.sin(arr[i * 3 + 1] * 1.6 + i) * dt * 0.3;
      if (arr[i * 3 + 1] > 12.4) {
        arr[i * 3] = -10.5 + Math.sin(i * 1.9) * (0.3 + (i % 4) * 0.22);
        arr[i * 3 + 1] = 7.7;
        arr[i * 3 + 2] = -4.5 + Math.cos(i * 2.4) * 0.4;
      }
    }
    smoke.geometry.attributes.position.needsUpdate = true;
  }
  // 碳流光带脉冲
  if (bandMat) bandMat.emissiveIntensity = 0.5 + (Math.sin(animT * 2) * 0.5 + 0.5) * 0.9;
  if (bandMat2) bandMat2.emissiveIntensity = 0.4 + (Math.sin(animT * 2 + 1.2) * 0.5 + 0.5) * 0.7;
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 履约分支（双向）：配额<排放 → 履约缺口告警；购买 CCER 补足 → 清警 */
function complianceCheck() {
  if (calcGap() > 0) {
    setAlarm(`履约缺口告警：年排放 ${calcEmission().toFixed(1)} tCO₂ 超出配额 ${P.quota.toFixed(0)}——缺口 ${calcGap().toFixed(1)} tCO₂，需购买 CCER 或实施减排`);
  } else {
    clearAlarm();
    toast(`✓ 履约达标：年排放 ${calcEmission().toFixed(1)} tCO₂ ≤ 配额 ${P.quota.toFixed(0)} tCO₂（富余 ${(-calcGap()).toFixed(1)}）`, 'ok', 3600);
  }
  applyParams();
}

function buyCcer() {
  const g = calcGap();
  if (g <= 0) {
    toast('当前无履约缺口，无需购买 CCER', '', 2800);
    return;
  }
  ccer = +g.toFixed(1);
  clearAlarm();
  toast(`✓ 已购买 CCER ${ccer.toFixed(1)} tCO₂ 抵销缺口：履约后缺口归零，告警解除`, 'ok', 3800);
  applyParams();
}

/* 碳盘查排序（双向）：错序 → 盘查流程告警；按序四步 → 报告锁定 */
function seqPick(i) {
  if (seq.done) return;
  if (seq.picks.includes(i)) return;
  const expect = seq.picks.length;
  if (i !== expect) {
    seq.wrong = true;
    setAlarm(`盘查流程告警：第 ${expect + 1} 步应为「${STEPS[expect]}」，实际点了「${STEPS[i]}」——错序即返工（正确顺序：${STEPS.join('→')}）`);
    applyParams();
    return;
  }
  seq.picks.push(i);
  seq.wrong = false;
  if (seq.picks.length === 4) {
    seq.done = true;
    clearAlarm();
    toast(`✓ 碳盘查四步排序全部正确：${STEPS.join('→')}，盘查报告锁定`, 'ok', 3800);
  }
  applyParams();
}

function seqReset() {
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  clearAlarm();
  toast('盘查排序练习已重置', '', 2400);
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('碳管理复核（教学口径）', [
    ['年排放', `${calcEmission().toFixed(1)} tCO₂`, false],
    ['配额', `${P.quota.toFixed(0)} tCO₂`, false],
    ['缺口', `${calcGap().toFixed(1)} tCO₂`, calcGap() > 0 && ccer <= 0],
    ['CCER 抵销', `${ccer.toFixed(1)} tCO₂`, false],
    ['履约后缺口', `${calcGapEff().toFixed(1)} tCO₂`, calcGapEff() > 0],
    ['盘查状态', seq.done ? '报告锁定 ✓' : seq.wrong ? '流程告警 ⚠' : `${seq.picks.length}/4 步`, seq.wrong],
  ], bad ? '存在告警——先按序完成盘查（或补足 CCER 清履约告警），再谈减排计划。' : '台账与盘查就绪——减排方向：燃煤替代/余热回收/新能源车辆/碳汇抵销，按成本效益排序实施。');
}

function quotaInit() {
  if (!quotaMesh) return;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 384;
  const tex = new THREE.CanvasTexture(cv);
  quotaMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  quotaMesh.material.map.image = cv;
  drawQuota();
}
function seqInit() {
  if (!seqMesh) return;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 384;
  const tex = new THREE.CanvasTexture(cv);
  seqMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  seqMesh.material.map.image = cv;
  drawSeq();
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
  front: { pos: [0, 9, 20], tgt: [0, 1.5, 0] },
  side: { pos: [24, 6, 4], tgt: [0, 2, 0] },
  left: { pos: [-24, 7, 10], tgt: [-8, 2, 0] },
  right: { pos: [24, 7, 10], tgt: [8, 2, 0] },
  top: { pos: [2, 24, 3], tgt: [2, 0.5, 3] },
  near: { pos: [4, 4, 13], tgt: [2, 1.5, 4] },
  far: { pos: [26, 14, 26], tgt: [0, 2, 0] },
  'boiler-near': { pos: [-3.5, 4, 3.5], tgt: [-9, 2.5, -4] },
  'vehicle-near': { pos: [4.5, 3, 12], tgt: [2, 0.7, 8.6] },
  'sink-near': { pos: [5.5, 3.5, 9], tgt: [10.8, 1.4, 3] },
  'seqscreen-near': { pos: [-4, 3.2, -1], tgt: [-4, 3.1, -6] },
  'quota-near': { pos: [9.5, 3.3, -1.2], tgt: [9.5, 3.1, -6] },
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
  { q: '碳排放管理员的核心工作内容是？', opts: ['只管种树', '组织碳盘查（边界/数据/核算/报告）、管理配额履约与减排计划', '只管买煤', '只做环评报告'], correct: 1, why: '本职业（2021 年发布）围绕「盘查-履约-减排」闭环：本页盘查排序与配额履约两分支即其核心动作的演示。' },
  { q: '按本页教学式，燃煤量 1000 t 对应的燃煤排放是？', opts: ['950 tCO₂', '1900 tCO₂', '2038 tCO₂', '2300 tCO₂'], correct: 1, why: '教学式燃煤排放 = 燃煤量×1.9：1000×1.9 = 1900 tCO₂（2038 是再加车辆 138 tCO₂ 后的年排放合计，注意区分）。' },
  { q: '碳盘查四步的正确顺序是？', opts: ['数据收集→边界划定→核算→报告签发', '边界划定→数据收集→核算→报告签发', '核算→数据收集→报告签发→边界划定', '报告签发→核算→边界划定→数据收集'], correct: 1, why: '先定边界（哪些源纳入）再收数据、后核算、最后签发——错序即本页盘查流程告警（第 4 章可实操体验）。' },
  { q: '履约缺口的含义是？', opts: ['配额 − 排放量，恒为正', '排放量 − 配额，为正即超出配额，需购买 CCER 或减排', '煤耗减去电耗', '绿化面积不足'], correct: 1, why: '缺口 = 年排放 − 配额：本页配额 1500/排放 3938 时缺口 2438 tCO₂ 红读数告警；购 CCER 抵销后清警（双向分支）。' },
  { q: '在盘查中错把「核算」放在「数据收集」之前，按本页演示会发生？', opts: ['报告照常签发', '触发盘查流程告警，须按序重排后报告才能锁定', '配额自动增加', '排放自动归零'], correct: 1, why: '盘查质量靠流程保证：错序 → 盘查流程告警 + 报告不能签发锁定（本页第 4 章双向分支的负向）。' },
  { q: '以下哪组属于本页演示的减排措施方向？', opts: ['增加燃煤量、拆掉烟囱', '燃煤替代/余热回收/新能源车辆/碳汇抵销，按成本效益排序', '把配额调高、隐瞒排放', '只购买 CCER 不减排'], correct: 1, why: 'CCER 是履约兜底而非长期方案：结构性减排（能源替代/能效提升/车辆电动化/碳汇）才是碳管理员的主线（第 6 章）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '碳源汇认知/盘查排序/履约分支/减排联动四关都过了，碳排放管理的要点就算过关。' : '回看第 4/5 章，重点复习盘查排序与配额履约联动。'}</p></div>`;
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
  title: '碳管理岗位认知与厂区总览',
  lesson: `<p>〈碳排放管理员〉（2021 年发布新职业）：围绕<b>碳盘查 → 配额履约 → 减排</b>闭环工作。厂区布局：左侧锅炉+烟囱（主碳源）、中部电机车间、环形道运输车、右下碳汇绿地，碳流光带指向大气；盘查屏与配额屏立于围墙前。</p><p>教学式：年排放 = 燃煤量×1.9 + 车辆 60 辆×2.3（tCO₂），履约缺口 = 年排放 − 配额。<b>本页读数为教学口径演示值</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['燃煤', 'cl'], ['配额', 'qt'], ['年排放', 'em'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cl', `${P.coal.toFixed(0)} t`);
      hud.set('qt', `${P.quota.toFixed(0)} tCO₂`);
      hud.set('em', `${calcEmission().toFixed(1)} tCO₂`);
      hud.set('st', state.alarm ? '告警 ⚠' : seq.done ? '报告锁定 ✓' : '正常');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 9, 20], tgt: [0, 1.5, 0] },
});
CHAPTERS.push({
  title: '厂区碳源认知（锅炉/车间/运输）',
  lesson: `<p>三类碳源：<b>锅炉</b>——燃煤直接排放（教学式 ×1.9 tCO₂/t，示意因子）；<b>电机车间</b>——外购电力蒸汽的间接排放（本页并入简化口径）；<b>运输车辆</b>——移动燃烧源（×2.3 tCO₂/辆，教学口径）。</p><p>盘查边界要写清「直接/间接/移动」三类：漏掉移动源（车辆台账）是最常见的盘查差错。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '年燃煤量', min: SPEC.coalMin, max: SPEC.coalMax, step: 50, value: P.coal, unit: ' t', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ coal: v }); this._sync(); } }));
    const hud = hudCard([
      ['燃煤排放', 'ce'], ['车辆排放', 've'], ['排放占比', 'sh'], ['烟气流', 'sm'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ce', `${calcCoalEmission().toFixed(1)} tCO₂`);
      hud.set('ve', `${calcVehEmission().toFixed(1)} tCO₂`);
      hud.set('sh', `${(calcCoalEmission() / calcEmission() * 100).toFixed(0)} %`);
      hud.set('sm', '持续排放中');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3.5, 4, 3.5], tgt: [-9, 2.5, -4] },
});
CHAPTERS.push({
  title: '碳汇与碳流光带',
  lesson: `<p><b>碳汇绿地</b>（树阵）是吸收端：林木固碳可在核算中作抵扣项（教学示意，实际须按方法学计量）。<b>碳流光带</b>从烟囱顶指向大气——「源→大气」的路径即盘查边界的主线。</p><p>看图方法：先找排放口（烟囱/排气管），再沿碳流反推源（锅炉/车辆/车间），最后对照台账核数据。</p>`,
  mount(c) {
    const hud = hudCard([
      ['碳汇', 'sk'], ['碳流', 'bd'], ['边界主线', 'bn'], ['固碳口径', 'fa'],
    ]);
    c.appendChild(hud.el);
    hud.set('sk', '树阵×6（示意）');
    hud.set('bd', '烟囱→大气（脉冲）');
    hud.set('bn', '排放口反推源');
    hud.set('fa', '方法学计量（从略）');
    this._hud = hud;
    this._sync = () => {};
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [5.5, 3.5, 9], tgt: [10.8, 1.4, 3] },
});
CHAPTERS.push({
  title: '碳盘查排序（双向）',
  lesson: `<p><b>盘查四步排序</b>：边界划定 → 数据收集 → 核算 → 报告签发。点 chips 逐步选步：<b>错序</b> → 「盘查流程告警」（红色高亮，报告不能锁定）；<b>按序四步</b> → 「盘查报告锁定」。</p><p>为什么边界先行：边界决定哪些源纳入、数据从哪来——先核算后补边界是返工重灾区。</p>`,
  mount(c) {
    c.appendChild(mkChips(STEPS.map((t, i) => [String(i), `${i + 1} ${t}`]), '', (k) => { seqPick(+k); this._sync(); }));
    c.appendChild(mkWideBtn('重置排序练习', () => { seqReset(); this._sync(); }));
    c.appendChild(mkWideBtn('碳管理复核', () => checkEval(), true));
    const hud = hudCard([
      ['进度', 'pg'], ['当前步', 'cu'], ['状态', 'st'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pg', `${seq.picks.length}/4`);
      hud.set('cu', seq.done ? '已完成' : `${STEPS[seq.picks.length] || '—'}`);
      hud.set('st', seq.done ? '报告锁定 ✓' : seq.wrong ? '错序 ⚠' : '练习中');
      hud.set('al', state.alarm ? '红 ⚠' : '绿 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-4, 3.2, -1], tgt: [-4, 3.1, -6] },
});
CHAPTERS.push({
  title: '配额履约联动（双向）',
  lesson: `<p>两个滑块直通履约台账：<b>燃煤量</b>（500~2000 t）与<b>碳配额</b>（1500~3500 tCO₂）。点击「履约核查」：<b>配额 &lt; 排放</b> → 缺口红读数 + 履约缺口告警；点<b>购买 CCER 补足</b> → 抵销后清警。</p><p>标称工况：燃煤 1000 t → 年排放 2038 tCO₂，配额 2500 → 富余 462。把燃煤拉到 2000、配额压到 1500，看缺口 2438 的告警与 CCER 补足全过程。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '年燃煤量', min: SPEC.coalMin, max: SPEC.coalMax, step: 50, value: P.coal, unit: ' t', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ coal: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '碳配额', min: SPEC.quotaMin, max: SPEC.quotaMax, step: 50, value: P.quota, unit: ' tCO₂', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ quota: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('履约核查（双向分支）', () => { complianceCheck(); this._sync(); }, true));
    c.appendChild(mkWideBtn('购买 CCER 补足', () => { buyCcer(); this._sync(); }, true));
    c.appendChild(mkWideBtn('碳管理复核', () => checkEval(), true));
    const hud = hudCard([
      ['缺口', 'gp'], ['CCER', 'cc'], ['履约后', 'ef'], ['状态灯', 'lp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('gp', `${calcGap().toFixed(1)} tCO₂`);
      hud.set('cc', `${ccer.toFixed(1)} tCO₂`);
      hud.set('ef', `${calcGapEff().toFixed(1)} tCO₂`);
      hud.set('lp', state.alarm ? '红 ⚠' : '绿 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [9.5, 3.3, -1.2], tgt: [9.5, 3.1, -6] },
});
CHAPTERS.push({
  title: '减排措施',
  lesson: `<p>减排四方向（按成本效益排序）：<b>燃煤替代</b>（气/电/生物质）、<b>余热回收</b>（降单位产品能耗）、<b>车辆新能源化</b>（削移动源）、<b>碳汇抵销</b>（辅位）。</p><p>CCER 是履约兜底而非长期方案——逐年收紧的配额下，结构性减排才是碳管理员的主线（复核弹层收口自查）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('碳管理复核', () => checkEval(), true));
    const hud = hudCard([
      ['年排放', 'em'], ['减排项', 'rd'], ['CCER 定位', 'cp'], ['复核', 'rc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('em', `${calcEmission().toFixed(1)} tCO₂`);
      hud.set('rd', '四方向滚动实施');
      hud.set('cp', '兜底·非长期');
      hud.set('rc', state.alarm ? '告警未清 ⚠' : '可定稿 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [16, 9, 16], tgt: [0, 2, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：岗位闭环、排放计算、盘查顺序、缺口含义、错序后果与减排方向。六题全对，碳排放管理的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [8, 12, 18], tgt: [0, 2, 0] },
});

function resetAll() {
  clearAlarm();
  P.coal = SPEC.coalNom;
  P.quota = SPEC.quotaNom;
  ccer = 0;
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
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
    const key = 'edulab-gjcm-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'boiler-near', 'vehicle-near', 'sink-near', 'seqscreen-near', 'quota-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { seqReset(); seqPick(1); }
    if (i === 4) { P.coal = 2000; P.quota = 1500; complianceCheck(); }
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
  for (let k = 0; k < 90; k++) stepAnim(1 / 30); // 定步数收敛动画（车辆走到确定相位、烟气成形）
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

window.__gjCarbonManagement = {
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
  complianceCheck,
  buyCcer,
  seqPick,
  seqReset,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      coal: P.coal,
      quota: P.quota,
      emission: calcEmission(),
      gap: calcGap(),
      ccer,
      gapEff: calcGapEff(),
      picks: seq.picks.length,
      seqWrong: seq.wrong,
      seqDone: seq.done,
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
  boilerBuild();
  chimneyBuild();
  workshopBuild();
  vehiclesBuild();
  sinkBuild();
  bandBuild();
  screensBuild();
  quotaInit();
  seqInit();
  bindParts(machine);
  scene.add(machine);
  smokeInit();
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
  window.__gjCarbonManagement.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-carbon-management] boot failed:', err);
}

window.addEventListener('resize', onResize);
