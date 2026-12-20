/* EduLab · 工匠学院 lab-gj-coffee-processing.js — 咖啡加工三维互动实训（咖啡加工工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为咖啡处理线重建）。
   培训依据：〈咖啡加工工〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（水洗/日晒/脱壳/烘焙/一爆/二爆/烘焙度/风味/焦苦）为行业通用词；读数为教学口径示意。
   教学核心：处理线四段（水洗槽浮豆分离/日晒架晾晒层/脱壳机/烘焙滚筒剖视豆色变化）+
     烘焙温度/时间 → 爆声节点与烘焙度联动（教学式：一爆 t1 = 12 − (T−190)×0.12；烘焙度 = 95 − (t−6)×5 − (T−200)×0.5）+
     烘焙度 → 风味雷达图联动（Canvas 六轴：酸质/甜感/醇厚/焦苦/烟熏/果香）+
     烘焙过度分支双向（时间过二爆 t2 = t1 + 3.5 → 焦苦告警；降温/减时 → 清警）。
   教学参数：温度 190~240℃（标称 210）、时间 6~16 min（标称 11）；风味轴为教学口径（页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|wash-near|dry-near|roast-near|radar-near|screen-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  tMin: 190, tMax: 240, tNom: 210,  // 烘焙温度 ℃（标称 210）
  dMin: 6, dMax: 16, dNom: 11,      // 烘焙时间 min（标称 11）
};

const P = { temp: SPEC.tNom, dur: SPEC.dNom };

// 一爆时间点（教学式）：t1 = 12 − (T−190)×0.12（min）
const calcCrack1 = () => +(12 - (P.temp - 190) * 0.12).toFixed(1);
// 二爆时间点：t2 = t1 + 3.5
const calcCrack2 = () => +(calcCrack1() + 3.5).toFixed(1);
// 烘焙度（教学式 Agtron 口径）：degree = 95 − (t−6)×5 − (T−200)×0.5（数值越大越浅）
const calcDegree = () => Math.max(5, Math.round(95 - (P.dur - 6) * 5 - (P.temp - 200) * 0.5));
const roastName = () => { const d = calcDegree(); return d >= 80 ? '极浅焙' : d >= 65 ? '浅焙' : d >= 50 ? '中焙' : d >= 35 ? '中深焙' : '深焙'; };
const overRoasted = () => P.dur > calcCrack2();
// 风味六轴（教学式，随烘焙度联动）：[酸质, 甜感, 醇厚, 焦苦, 烟熏, 果香]
const calcFlavor = () => {
  const d = calcDegree();
  const over = overRoasted();
  return [
    Math.max(0.5, +(d / 100 * 8 + 1).toFixed(1)),
    Math.max(0.5, +(Math.sin(Math.min(1, d / 80) * Math.PI / 2) * 7 + 2).toFixed(1)),
    Math.max(1, +((100 - d) / 100 * 7 + 2).toFixed(1)),
    over ? 9 : Math.max(0.5, +((100 - d) / 100 * 5).toFixed(1)),
    over ? 8.5 : Math.max(0.5, +((100 - d) / 100 * 4).toFixed(1)),
    Math.max(0.5, +(d / 100 * 7 + 1.5).toFixed(1)),
  ];
};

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 咖啡处理线。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0x9a9a92, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x6e6a62, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  water: () => new THREE.MeshStandardMaterial({ color: 0x5aa0c8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.7 }),
  cherryR: () => stdMat(0xc24a3a, 0.6, 0.05),
  cherryY: () => stdMat(0xd8b53a, 0.6, 0.05),
  bean: () => stdMat(0x8a9a6a, 0.7, 0.05),
  beanRoasted: () => stdMat(0x6a4a32, 0.6, 0.05),
  dryRack: () => stdMat(0x8a6a4f, 0.7, 0.05),
  shed: () => new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.8, transparent: true, opacity: 0.55 }),
  hullBody: () => stdMat(0x3d6a8f, 0.55, 0.3),
  roastBody: () => stdMat(0x2b3238, 0.5, 0.5),
  roastHot: () => new THREE.MeshStandardMaterial({ color: 0xd8683a, emissive: 0x3a1408, emissiveIntensity: 0.8, roughness: 0.5 }),
  warnRed: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 }),
  warnGreen: () => stdMat(0x37c46f, 0.4, 0),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  radarFace: () => new THREE.MeshBasicMaterial({ color: 0x0d141a }),
  bag: () => new THREE.MeshStandardMaterial({ color: 0xd8cba8, roughness: 0.85 }),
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
  { key: 'wash', name: '水洗槽（浮豆分离）', anchor: [-9.5, 0.9, -2], desc: '水洗处理第一步：成熟果沉底、次果空壳上浮捞除——水洗法豆质干净酸质明亮（本页水面+浮豆示意）。' },
  { key: 'dry', name: '日晒架（晾晒层）', anchor: [-4, 1.0, 2.5], desc: '日晒/晾晒：棚架摊薄翻动至目标含水率（约 11~12%）——日晒法甜感醇厚、水洗法干净明亮（处理法决定风味底色）。' },
  { key: 'hull', name: '脱壳机', anchor: [1, 1.3, -2], desc: '脱壳：去除羊皮壳/种壳得生豆——脱壳过 早 易伤豆体，过晚影响后续工序衔接。' },
  { key: 'roast', name: '烘焙滚筒（剖视）', anchor: [7, 1.7, -2], desc: '烘焙核心工位：滚筒剖视可见豆色变化（生豆绿→黄→褐→深褐）——温度与时间共同决定烘焙度。' },
  { key: 'crack', name: '爆声节点标记', anchor: [5.4, 3.3, -2], desc: '一爆（t1）/二爆（t2）：豆内水汽与压力释放的爆裂声——一爆后发展期决定风味取向，过二爆即焦苦（本页节点标记联动）。' },
  { key: 'warn', name: '焦苦预警灯', anchor: [10.5, 2.1, 1], desc: '烘焙过度预警：时间越过二爆 → 焦苦告警——立即降温出锅（本页双向分支）。' },
  { key: 'radar', name: '风味雷达屏', anchor: [1, 5.1, -6], desc: '风味六轴雷达（教学式）：酸质/甜感/醇厚/焦苦/烟熏/果香随烘焙度联动——浅焙果酸亮、深焙醇厚焦苦重。' },
  { key: 'beanBin', name: '生豆袋', anchor: [3.5, 0.5, 2], desc: '生豆存储袋：生豆含水率与仓储温湿度决定保鲜期——烘焙前核对批次含水率。' },
  { key: 'cool', name: '冷却盘', anchor: [10.5, 0.9, -2], desc: '烘焙后冷却盘：快速降温终止反应锁住风味——出锅慢即余温过度发展（焦苦二次来源）。' },
  { key: 'cup', name: '杯测台', anchor: [12.5, 1.05, 2], desc: '杯测：烘焙后风味验证（香气/酸/甜/苦/醇）——杯测记录反推烘焙曲线修正（本页杯测碗示意）。' },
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
machine.name = 'coffee-processing-line';

let warnMesh = null;       // 焦苦预警灯
let screenMesh = null;     // 风味雷达屏
let roastDrum = null;      // 烘焙滚筒（旋转）
let beanColorMat = null;   // 豆色材质（烘焙度联动）
let beanSample = null;     // 剖视豆样
let crackMarks = [];       // 爆声节点标记（一爆/二爆）
let hullRotor = null;      // 脱壳转子

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 16), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(5, 0.02, 5), CM.zoneA(), { p: [-9.5, 0.02, -2] }));
  machine.add(mesh(box(5, 0.02, 5), CM.zoneB(), { p: [7, 0.02, -2] }));
  machine.add(mesh(box(4, 0.02, 4), CM.zoneC(), { p: [12, 0.02, 2] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
}

function washBuild() {
  const g = partGroup(machine, 'wash');
  g.add(mesh(box(4.4, 1.0, 2.6), CM.steelD(), { p: [-9.5, 0.5, -2], cast: true, name: 'part-wash' }));
  g.add(mesh(box(4.0, 0.1, 2.2), CM.water(), { p: [-9.5, 0.98, -2], name: 'part-wash' }));
  for (let i = 0; i < 5; i++) {
    g.add(mesh(sphereGeo(0.13), i % 2 ? CM.cherryR() : CM.cherryY(), { p: [-11 + i * 0.75, 1.02, -2.6 + (i % 2) * 1.0], name: 'part-wash' }));
  }
  // 浮豆（次果上浮）
  for (let i = 0; i < 3; i++) {
    g.add(mesh(sphereGeo(0.1), CM.bean(), { p: [-10.4 + i * 0.9, 1.06, -1.6 + (i % 2) * 0.6], name: 'part-wash' }));
  }
}

function dryBuild() {
  const g = partGroup(machine, 'dry');
  g.add(mesh(box(4.6, 0.14, 3.2), CM.dryRack(), { p: [-4, 0.85, 2.5], cast: true, name: 'part-dry' }));
  for (const [x, z] of [[-6, 1.2], [-2, 1.2], [-6, 3.8], [-2, 3.8]]) {
    g.add(mesh(box(0.14, 0.8, 0.14), CM.steelD(), { p: [x, 0.4, z] }));
  }
  // 晾晒豆层
  for (let i = 0; i < 8; i++) {
    g.add(mesh(box(0.4, 0.1, 0.3), i % 3 ? CM.cherryR() : CM.cherryY(), { p: [-5.8 + (i % 4) * 1.2, 0.98, 1.6 + Math.floor(i / 4) * 1.8], name: 'part-dry' }));
  }
  // 遮雨棚（半透）
  g.add(mesh(box(5.0, 0.06, 3.6), CM.shed(), { p: [-4, 2.1, 2.5], name: 'part-dry' }));
  for (const [x, z] of [[-6.2, 0.9], [-1.8, 0.9], [-6.2, 4.1], [-1.8, 4.1]]) {
    g.add(mesh(box(0.08, 2.0, 0.08), CM.steelD(), { p: [x, 1.05, z] }));
  }
}

function hullBuild() {
  const g = partGroup(machine, 'hull');
  g.add(mesh(box(2.4, 1.9, 1.4), CM.hullBody(), { p: [1, 0.95, -2], cast: true, name: 'part-hull' }));
  g.add(mesh(box(1.6, 0.4, 0.08), CM.screenFace(), { p: [1, 1.4, -1.27], name: 'part-hull' }));
  hullRotor = mesh(cyl(0.5, 0.5, 0.3, 12), CM.steel(), { r: [Math.PI / 2, 0, 0], p: [1, 1.7, -2], name: 'part-hull' });
  g.add(hullRotor);
}

function roastBuild() {
  const g = partGroup(machine, 'roast');
  // 剖视：外壳半透+滚筒+豆样
  g.add(mesh(box(4.6, 1.7, 2.0), CM.roastBody(), { p: [7, 1.2, -2], cast: true, name: 'part-roast' }));
  roastDrum = mesh(cyl(0.62, 0.62, 3.4, 18, true), CM.steel(), { r: [0, 0, Math.PI / 2], p: [7, 1.85, -2], cast: true, name: 'part-roast' });
  g.add(roastDrum);
  beanColorMat = new THREE.MeshStandardMaterial({ color: 0x8a9a6a, roughness: 0.6 });
  beanSample = mesh(box(2.4, 0.4, 0.5), beanColorMat, { p: [7, 1.62, -1.55], name: 'part-roast' });
  g.add(beanSample);
  g.add(mesh(box(0.9, 0.5, 0.08), CM.roastHot(), { p: [6.2, 0.9, -0.97], name: 'part-roast' }));
  // 爆声节点标记（沿滚筒上方）
  const mk1 = mesh(box(0.3, 0.3, 0.06), CM.cherryY(), { p: [5.9, 2.75, -1.9], name: 'part-crack' });
  const mk2 = mesh(box(0.3, 0.3, 0.06), CM.warnRed(), { p: [7.9, 2.75, -1.9], name: 'part-crack' });
  crackMarks = [mk1, mk2];
  g.add(mk1);
  g.add(mk2);
  // 冷却盘
  const cg = partGroup(machine, 'cool');
  cg.add(mesh(cyl(0.8, 0.85, 0.22, 18), CM.steelD(), { p: [10.5, 0.75, -2], cast: true, name: 'part-cool' }));
  cg.add(mesh(cyl(0.7, 0.7, 0.1, 18), beanColorMat, { p: [10.5, 0.9, -2], name: 'part-cool' }));
}

function warnBuild() {
  const g = partGroup(machine, 'warn');
  g.add(mesh(cyl(0.1, 0.12, 1.8, 10), CM.steelD(), { p: [10.5, 0.9, 1] }));
  warnMesh = mesh(cyl(0.22, 0.22, 0.26, 12), CM.warnGreen(), { p: [10.5, 2.0, 1], name: 'part-warn' });
  g.add(warnMesh);
}

function radarBuild() {
  const g = partGroup(machine, 'radar');
  g.add(mesh(box(5.4, 3.0, 0.16), CM.steelD(), { p: [1, 5.0, -6.4], cast: true, name: 'part-radar' }));
  screenMesh = mesh(box(4.8, 2.5, 0.06), CM.radarFace(), { p: [1, 5.0, -6.28] });
  g.add(screenMesh);
}

function auxBuild() {
  // 生豆袋+杯测台
  const bg = partGroup(machine, 'beanBin');
  for (let i = 0; i < 2; i++) {
    bg.add(mesh(cyl(0.5, 0.55, 1.0, 12), CM.bag(), { p: [3.2 + i * 1.2, 0.5, 2], cast: true, name: 'part-beanBin' }));
  }
  const cp = partGroup(machine, 'cup');
  cp.add(mesh(box(2.2, 0.12, 1.2), CM.dryRack(), { p: [12.5, 0.98, 2], cast: true, name: 'part-cup' }));
  for (const [x, z] of [[11.6, 1.6], [13.4, 1.6], [11.6, 2.4], [13.4, 2.4]]) {
    cp.add(mesh(box(0.1, 0.9, 0.1), CM.steelD(), { p: [x, 0.45, z] }));
  }
  for (let i = 0; i < 3; i++) {
    cp.add(mesh(cyl(0.14, 0.1, 0.12, 12), CM.steel(), { p: [11.9 + i * 0.6, 1.1, 2], name: 'part-cup' }));
  }
}

function sphereGeo(r) { return new THREE.SphereGeometry(r, 10, 8); }
const bagMatRef = () => new THREE.MeshStandardMaterial({ color: 0xd8cba8, roughness: 0.85 });
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function beanColorFor(d) {
  // 烘焙度→豆色（95 极浅绿 → 5 深褐）
  const k = 1 - (d - 5) / 90;
  const r = Math.round(0x8a + k * (0x50 - 0x30));
  const g0 = Math.round(0x9a - k * 0x50);
  const b0 = Math.round(0x6a - k * 0x38);
  return (r << 16) | (Math.max(30, g0) << 8) | Math.max(24, b0);
}

function applyParams() {
  const d = calcDegree();
  const col = beanColorFor(d);
  if (beanColorMat) beanColorMat.color.setHex(col);
  // 爆声节点位置随温度（时间轴可视化：x 从 5.4 到 8.6 映射 t 0~16min）
  const t1 = calcCrack1(), t2 = calcCrack2();
  crackMarks[0].position.x = 5.4 + Math.min(3.2, t1 / 16 * 3.2);
  crackMarks[1].position.x = 5.4 + Math.min(3.2, t2 / 16 * 3.2);
  crackMarks[0].position.y = crackMarks[1].position.y = 2.75;
  crackMarks[1].material = overRoasted() ? CM.warnRed() : CM.cherryY();
  if (warnMesh) warnMesh.material = overRoasted() ? CM.warnRed() : CM.warnGreen();
  if (screenMesh) drawRadar();
  hudRefresh();
}

function drawRadar() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#9fd8e8'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`烘焙度 ${calcDegree()} ${roastName()} · ${P.temp.toFixed(0)}℃/${P.dur.toFixed(0)}min`, 30, 60);
  const labels = ['酸质', '甜感', '醇厚', '焦苦', '烟熏', '果香'];
  const vals = calcFlavor();
  const cx = W / 2, cy = 258, R = 120;
  const n = 6;
  // 网格
  ctx.strokeStyle = '#22323c';
  for (let ring = 1; ring <= 4; ring++) {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / n;
      const x = cx + Math.cos(a) * R * ring / 4, y = cy + Math.sin(a) * R * ring / 4;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  // 轴线+标签
  ctx.fillStyle = '#7a95a8'; ctx.font = '24px sans-serif';
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / n;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    ctx.stroke();
    ctx.fillText(labels[i], cx + Math.cos(a) * (R + 28) - 20, cy + Math.sin(a) * (R + 28) + 8);
  }
  // 数据面
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i % n) * Math.PI * 2 / n;
    const v = Math.min(10, vals[i % n]) / 10;
    const x = cx + Math.cos(a) * R * v, y = cy + Math.sin(a) * R * v;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = overRoasted() ? 'rgba(255,107,87,0.35)' : 'rgba(74,208,126,0.32)';
  ctx.fill();
  ctx.strokeStyle = overRoasted() ? '#ff6b57' : '#4ad07e';
  ctx.stroke();
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText(state.alarm ? '焦苦告警：已过二爆' : `一爆 ${calcCrack1()}min / 二爆 ${calcCrack2()}min`, 30, 468);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  if (roastDrum) roastDrum.rotation.x += dt * 1.1;
  if (hullRotor) hullRotor.rotation.z += dt * 2.2;
}

function setLine(o) {
  Object.assign(P, o);
  checkOver();
  applyParams();
}

function checkOver() {
  if (overRoasted()) {
    if (!state.alarm || !state.alarm.includes('焦苦')) {
      setAlarm(`焦苦告警：烘焙时间 ${P.dur.toFixed(1)}min 已过二爆（t2=${calcCrack2()}min）——立即降温出锅，焦苦批次不可混入精品批次`);
    } else {
      state.alarm = `焦苦告警：烘焙时间 ${P.dur.toFixed(1)}min 已过二爆（t2=${calcCrack2()}min）——立即降温出锅，焦苦批次不可混入精品批次`;
    }
  } else if (state.alarm && state.alarm.includes('焦苦')) {
    clearAlarm();
    toast(`✓ 回到一爆~二爆发展窗：t=${P.dur.toFixed(1)}min（t2=${calcCrack2()}min）`, 'ok', 3200);
  }
}

function coolDown() {
  // 降温出锅：时间退回二爆前 0.5min
  P.dur = Math.max(SPEC.dMin, +(calcCrack2() - 0.5).toFixed(1));
  checkOver();
  toast(`降温出锅：时间回退至 ${P.dur.toFixed(1)} min（二爆前发展窗）`, 'ok', 3200);
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('烘焙曲线复核（教学口径）', [
    ['烘焙温度', `${P.temp.toFixed(0)} ℃`, false],
    ['烘焙时间', `${P.dur.toFixed(1)} min`, overRoasted()],
    ['一爆/二爆', `t1=${calcCrack1()}min / t2=${calcCrack2()}min`, false],
    ['烘焙度', `${calcDegree()}（${roastName()}）`, calcDegree() < 20],
    ['风味警示', overRoasted() ? '焦苦/烟熏飙升 ⚠' : '发展窗内 ✓', overRoasted()],
    ['告警', state.alarm ? '焦苦 ⚠' : '无 ✓', bad],
  ], bad ? '已过二爆——按「降温出锅（时间回退）+冷却盘快速降温」处置，杯测确认后分级。' : '曲线在发展窗内——按烘焙度目标出豆，杯测记录反推下次曲线修正。');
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


function drawRadarInit() {
  if (!screenMesh) return;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 512;
  const tex = new THREE.CanvasTexture(cv);
  screenMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  screenMesh.material.map.image = cv;
  drawRadar();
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
  front: { pos: [1, 5, 20], tgt: [1, 1.6, -1.5] },
  side: { pos: [21, 5, 8], tgt: [2, 1.5, -1] },
  left: { pos: [-18, 6, 12], tgt: [-6, 1, 0] },
  right: { pos: [20, 6, 10], tgt: [9, 1.5, -1] },
  top: { pos: [1, 18, 5], tgt: [1, 0.8, -1] },
  near: { pos: [4, 3.5, 9], tgt: [6, 1.6, -2] },
  far: { pos: [22, 12, 24], tgt: [1, 1.5, 0] },
  'wash-near': { pos: [-5, 2.8, 2], tgt: [-9.5, 1, -2] },
  'dry-near': { pos: [-0.5, 2.6, 6.5], tgt: [-4, 1, 2.5] },
  'roast-near': { pos: [4.2, 3.0, 2.8], tgt: [7, 1.7, -2] },
  'radar-near': { pos: [1, 5.4, -0.8], tgt: [1, 5, -6.2] },
  'screen-near': { pos: [8.5, 3.2, 2], tgt: [10.5, 1.9, -0.5] },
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
  { q: '水洗槽「浮豆分离」的原理是？', opts: ['好豆漂起来', '成熟果沉底、次果空壳上浮捞除', '颜色变红即好', '靠机器称重'], correct: 1, why: '水洗处理第一步利用密度差：成熟果实沉底、空壳次果上浮捞除——浮豆分离是水洗法干净豆质的基础（本页水面浮豆示意）。' },
  { q: '「一爆」的含义是？', opts: ['机器故障声', '豆内水汽受热释放产生的爆裂声，标志发展期开始', '冷却盘声音', '包装封口声'], correct: 1, why: '一爆（t1）是豆内水汽与压力释放的爆裂声：一爆后进入风味发展期，一爆到二爆之间的发展度决定风味取向（本页爆声节点标记联动）。' },
  { q: '按本页教学式，210℃/11min 时烘焙度读数是？', opts: ['95（极浅）', '65（浅焙）', '40（深焙）', '20（法式）'], correct: 1, why: '教学式：烘焙度 = 95 − (11−6)×5 − (210−200)×0.5 = 95 − 25 − 5 = 65（浅焙区间，页面注明教学口径）。' },
  { q: '烘焙时间越过二爆（t2）的直接后果是？', opts: ['甜感提升', '焦苦与烟熏风味飙升——立即降温出锅', '酸质更亮', '没有影响'], correct: 1, why: '过二爆即过度发展：焦苦/烟熏轴飙升（本页雷达图红色化）——处置是立即降温出锅并冷却盘快速降温（双向分支）。' },
  { q: '浅焙与深焙的风味取向差异是？', opts: ['没有差异', '浅焙酸质果香亮、深焙醇厚焦苦重', '深焙更酸', '浅焙更苦'], correct: 1, why: '风味雷达随烘焙度联动：浅焙（度数高）酸质/果香突出，深焙（度数低）醇厚/焦苦突出——按目标风味选曲线（本页六轴雷达）。' },
  { q: '杯测（杯测台）的作用是？', opts: ['装样子', '烘焙后风味验证，杯测记录反推烘焙曲线修正', '称重定价', '混合批次'], correct: 1, why: '杯测是品质闭环：香气/酸/甜/苦/醇逐项记录，与烘焙曲线对照修正下次方案（本页杯测碗示意）——没有杯测就没有曲线迭代。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '处理法认知/曲线联动/焦苦分支/杯测闭环四关都过了，咖啡加工的要点就算过关。' : '回看第 4/5/6 章，重点复习爆声节点与过二爆处置。'}</p></div>`;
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
  title: '咖啡加工岗位与处理线总览',
  lesson: `<p>〈咖啡加工工〉（2025 年第七批新职业）：从事咖啡鲜果<b>水洗/日晒/脱壳/烘焙</b>等加工环节（本页读数为教学口径示意）。</p><p>处理线布局：左起水洗槽、日晒架（带遮雨棚）、脱壳机、烘焙滚筒剖视+冷却盘，上方风味雷达屏与杯测台。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['温度', 'tp'], ['时间', 'du'], ['烘焙度', 'dg'], ['爆声', 'ck'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tp', `${P.temp.toFixed(0)} ℃`);
      hud.set('du', `${P.dur.toFixed(1)} min`);
      hud.set('dg', `${calcDegree()} ${roastName()}`);
      hud.set('ck', `t1=${calcCrack1()}/t2=${calcCrack2()}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1, 5, 20], tgt: [1, 1.6, -1.5] },
});
CHAPTERS.push({
  title: '水洗与日晒（处理法）',
  lesson: `<p><b>水洗</b>：浮豆分离（成熟果沉底/次果上浮）→ 发酵冲洗 → 晾晒——豆质干净、酸质明亮；<b>日晒</b>：整果直接晾晒——甜感醇厚。</p><p>处理法决定风味底色：本页水洗槽（浮豆示意）与日晒架（遮雨棚+摊薄层）——晾晒目标含水率约 11~12%。</p>`,
  mount(c) {
    const hud = hudCard([
      ['浮豆分离', 'fs'], ['水洗特点', 'ws'], ['日晒特点', 'ds'], ['含水率', 'mc'],
    ]);
    c.appendChild(hud.el);
    hud.set('fs', '沉底/上浮');
    hud.set('ws', '干净明亮');
    hud.set('ds', '甜感醇厚');
    hud.set('mc', '11~12%');
  },
  hud(c) { const h = hudCard([['水洗', 'w'], ['日晒', 'd']]); c.appendChild(h.el); h.set('w', '酸质明亮'); h.set('d', '甜感醇厚'); return h; },
  cam: { pos: [-5, 2.8, 2], tgt: [-9.5, 1, -2] },
});
CHAPTERS.push({
  title: '脱壳与生豆存储',
  lesson: `<p><b>脱壳</b>：去除羊皮壳/种壳得生豆——转子式脱壳机（本页转子旋转）；<b>生豆存储</b>：含水率与温湿度决定保鲜期，烘焙前核对批次含水率。</p><p>生豆袋离地存放、批次分开——批次信息（产地/处理法/含水率）是烘焙曲线设计输入。</p>`,
  mount(c) {
    const hud = hudCard([
      ['脱壳时机', 'hl'], ['转子', 'rt'], ['生豆袋', 'bb'], ['批次信息', 'bt'],
    ]);
    c.appendChild(hud.el);
    hud.set('hl', '不过早伤豆');
    hud.set('rt', '滚筒式');
    hud.set('bb', '离地分批');
    hud.set('bt', '产地/处理法');
  },
  hud(c) { const h = hudCard([['脱壳', 'h'], ['存储', 's']]); c.appendChild(h.el); h.set('h', '得生豆'); h.set('s', '控含水率'); return h; },
  cam: { pos: [-2, 3, 3.5], tgt: [1, 1.2, -2] },
});
CHAPTERS.push({
  title: '烘焙曲线（一爆/二爆联动）',
  lesson: `<p><b>烘焙曲线</b>：温度/时间双滑块联动爆声节点（教学式：一爆 t1 = 12 − (T−190)×0.12；二爆 t2 = t1 + 3.5）——温度越高爆声越早。</p><p>滚筒剖视豆色变化（生豆绿→黄→褐→深褐）实时随烘焙度联动：发展窗（一爆~二爆）是风味设计的主战场。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '烘焙温度', min: SPEC.tMin, max: SPEC.tMax, step: 5, value: P.temp, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ temp: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '烘焙时间', min: SPEC.dMin, max: SPEC.dMax, step: 1, value: P.dur, unit: ' min', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ dur: v }); this._sync(); } }));
    const hud = hudCard([
      ['温度', 'tp'], ['时间', 'du'], ['一爆', 'k1'], ['二爆', 'k2'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tp', `${P.temp.toFixed(0)} ℃`);
      hud.set('du', `${P.dur.toFixed(1)} min`);
      hud.set('k1', `${calcCrack1()} min`);
      hud.set('k2', `${calcCrack2()} min`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.2, 3.0, 2.8], tgt: [7, 1.7, -2] },
});
CHAPTERS.push({
  title: '烘焙过度分支（双向）',
  lesson: `<p><b>焦苦双向演示</b>：时间越过二爆（t > t2）→ 预警灯红+「焦苦告警」（雷达焦苦/烟熏轴飙升变红）；点<b>降温出锅</b>（时间回退至二爆前）→ 清警回发展窗。</p><p>「发展窗内出豆」是精品烘焙的底线——过二爆批次应分级另用，不可混入精品批次。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '烘焙时间', min: SPEC.dMin, max: SPEC.dMax, step: 1, value: P.dur, unit: ' min', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ dur: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('降温出锅（回退发展窗）', () => { coolDown(); this._sync(); }, true));
    c.appendChild(mkWideBtn('烘焙曲线复核', () => checkEval(), true));
    const hud = hudCard([
      ['预警灯', 'wl'], ['烘焙度', 'dg'], ['发展窗', 'dw'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wl', overRoasted() ? '红 ⚠' : '绿 ✓');
      hud.set('dg', `${calcDegree()} ${roastName()}`);
      hud.set('dw', overRoasted() ? '已过窗 ⚠' : '窗内 ✓');
      hud.set('al', state.alarm ? '焦苦 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.6, 3.4, 5], tgt: [8.6, 1.7, -1.6] },
});
CHAPTERS.push({
  title: '烘焙度与风味雷达',
  lesson: `<p><b>风味雷达六轴</b>（酸质/甜感/醇厚/焦苦/烟熏/果香）随烘焙度联动（教学式）：浅焙酸质果香亮、深焙醇厚焦苦重。</p><p>按目标风味反推曲线：想保果香就早出豆（浅焙），想重要身就发展到中深焙——雷达图是杯测沟通的共同语言。</p>`,
  mount(c) {
    const hud = hudCard([
      ['烘焙度', 'dg'], ['风味取向', 'fv'], ['浅焙', 'lt'], ['深焙', 'dk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dg', `${calcDegree()} ${roastName()}`);
      const f = calcFlavor();
      hud.set('fv', `酸${f[0]} 苦${f[3]}`);
      hud.set('lt', '果酸亮');
      hud.set('dk', '醇厚焦苦');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1, 5.4, -0.8], tgt: [1, 5, -6.2] },
});
CHAPTERS.push({
  title: '冷却与杯测闭环',
  lesson: `<p><b>冷却盘</b>：出豆后快速降温终止反应——出锅慢即余温过度发展（焦苦二次来源）；<b>杯测</b>：香气/酸/甜/苦/醇逐项记录，与曲线对照修正下次方案。</p><p>加工闭环：处理法 → 烘焙曲线 → 杯测反馈 → 曲线修正（本页杯测碗+冷却盘）。复核弹层收口全链读数。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('烘焙曲线复核', () => checkEval(), true));
    const hud = hudCard([
      ['冷却', 'cl'], ['杯测', 'cp'], ['记录', 'rc'], ['曲线修正', 'cv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cl', '快速降温');
      hud.set('cp', '五维记录');
      hud.set('rc', '对照曲线');
      hud.set('cv', overRoasted() ? '待修正 ⚠' : '迭代中 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7, 3.5, 8], tgt: [11, 1.2, 1] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：浮豆原理、一爆含义、烘焙度计算、过二爆处置、浅深焙差异与杯测闭环。六题全对，咖啡加工的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [7, 10, 15], tgt: [2, 2.5, 0] },
});

function resetAll() {
  clearAlarm();
  P.temp = SPEC.tNom;
  P.dur = SPEC.dNom;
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
    const key = 'edulab-gjcp-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'wash-near', 'dry-near', 'roast-near', 'radar-near', 'screen-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.temp = 210; P.dur = 16; checkOver(); applyParams(); }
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

window.__gjCoffeeProcessing = {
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
  coolDown,
  checkOver,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      temp: P.temp,
      dur: P.dur,
      degree: calcDegree(),
      roast: roastName(),
      crack1: calcCrack1(),
      crack2: calcCrack2(),
      over: overRoasted(),
      flavor: calcFlavor(),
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
  washBuild();
  dryBuild();
  hullBuild();
  roastBuild();
  warnBuild();
  radarBuild();
  auxBuild();
  drawRadarInit();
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
  window.__gjCoffeeProcessing.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-coffee-processing] boot failed:', err);
}

window.addEventListener('resize', onResize);
