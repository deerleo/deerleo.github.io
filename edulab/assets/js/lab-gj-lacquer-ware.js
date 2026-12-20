/* EduLab · 工匠学院 lab-gj-lacquer-ware.js — 漆器制作（髹漆工位）三维互动实训（漆器制作工方向）
   自研实现：three.js r170 程序化建模（LatheGeometry 车削漆胎），零外部资产、零外部模型（在 mto 精简骨架上整编）。
   培训依据：《漆器制作工国家职业技能标准》（2025 年版·试行）职业编码 6-09-03-06（人社厅发〔2025〕35 号颁布）。
     职业定义「从事漆器工艺品原坯制作、彩绘、雕填、镶嵌和表面装饰的人员」；本页聚焦标准涉及的「漆器髹漆工」工种，
     知识点对应「能清理漆胎」「能对平面漆胎进行刮灰、髹漆和打磨」「能调节、管控大漆荫（房）」层级与工具（发刷/喷枪/打磨机），
     不编造条目号；漆层厚度/荫房湿度窗口与起皱/流坠缺陷判定为教学口径（页面注明）。
   教学核心：漆器工位（工作台漆胎/荫房/打磨台）+
     漆层厚度/荫房湿度 → 漆膜品质联动（教学式：QL = 1 − 0.5×max(0,漆厚−0.25)/0.25 − 0.3×|湿度−75|/15，≥0.70 合格）+
     缺陷双向（漆厚过厚→流坠告警 / 湿度偏低→起皱告警 / 修正恢复清警）+
     刮灰→髹漆→荫干→打磨 工序排序双向（错序拦截 / 全流程闭环，胎体材质随工序演变）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|lathe-near|shed-near|polish-near|coat-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  coatMin: 0.05, coatMax: 0.50, coatNom: 0.15, coatHi: 0.25, // 漆层厚度 mm
  humiMin: 50, humiMax: 95, humiLo: 65, humiHi: 85, humiNom: 75, // 荫房湿度 %
  qlOk: 0.70,                                                // 漆膜品质合格线
};

const P = { coat: SPEC.coatNom, humi: SPEC.humiNom, stage: 0, defect: 'none' }; // stage: 0 胎 1 刮灰 2 髹漆 3 荫干 4 打磨

// 漆膜品质指数（教学式）：QL = 1 − 0.5×max(0,漆厚−0.25)/0.25 − 0.3×|湿度−75|/15
const calcQL = () => Math.max(0, +(1 - 0.5 * Math.max(0, P.coat - 0.25) / 0.25 - 0.3 * Math.abs(P.humi - 75) / 15).toFixed(2));
const qlOk = () => calcQL() >= SPEC.qlOk && P.defect === 'none';
// 缺陷判定：漆厚>0.30 → 流坠；湿度<65 且 stage≥2 → 起皱
function judgeDefect() {
  if (P.coat > 0.30) return 'sag';
  if (P.humi < 65 && P.stage >= 2) return 'wrinkle';
  return 'none';
}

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 漆器工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  floor: () => stdMat(0x9aa2a8, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x8f9f4a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x666e74, 0.9, 0.1),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  woodTable: () => stdMat(0x6e5640, 0.75, 0.05),
  woodRaw: () => stdMat(0x8a6a4f, 0.8, 0.02),
  putty: () => stdMat(0xd8d3c8, 0.9, 0.0),
  lacquer: () => stdMat(0x7a2016, 0.35, 0.25),
  lacquerWet: () => stdMat(0x5c150e, 0.18, 0.3),
  lacquerSag: () => stdMat(0x4a100a, 0.5, 0.15),
  lacquerWrinkle: () => stdMat(0x8a5a20, 0.95, 0.05),
  lacquerDone: () => stdMat(0x6e1a10, 0.12, 0.35),
  shed: () => stdMat(0x3d6a8f, 0.55, 0.3),
  curtain: () => new THREE.MeshStandardMaterial({ color: 0x9fc8dd, roughness: 0.8, metalness: 0, transparent: true, opacity: 0.45 }),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampG: () => stdMat(0x37c46f, 0.4, 0), lampY: () => stdMat(0xd8b53a, 0.4, 0), lampR: () => stdMat(0xd8453a, 0.4, 0),
  lampShade: () => stdMat(0x3a4249, 0.55, 0.4),
  lampWarm: () => new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc878, emissiveIntensity: 1.6 }),
  brush: () => stdMat(0x2c3e50, 0.6, 0.1),
  bristle: () => stdMat(0xd9b98c, 0.9, 0.0),
  bucket: () => stdMat(0x35424d, 0.5, 0.4),
  sandBlock: () => stdMat(0xb9a288, 0.85, 0.02),
  panelBody: () => stdMat(0x2b3238, 0.6, 0.3),
  tagG: () => stdMat(0x3fbf6f, 0.5, 0.1),
  tagR: () => stdMat(0xd8453a, 0.5, 0.1),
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
  { key: 'lathe', name: '漆胎（木胎碗坯）', anchor: [0, 2.2, 0], desc: '漆器原坯：木胎车削成型——「能清理漆胎」是髹涂首步；胎面洁净决定漆膜附着力（本页材质随工序演变）。' },
  { key: 'table', name: '髹漆工作台', anchor: [0, 0.9, 0], desc: '髹漆工位操作台：清理/刮灰/髹漆均在台上进行——工位整洁与通风是漆膜质量的现场条件。' },
  { key: 'brush', name: '发刷与工具架', anchor: [-1.6, 1.25, -0.5], desc: '标准工具「发刷」等髹漆工具：发刷髹涂、喷枪喷涂——工具洁净与漆液粘度决定漆层均匀（本页漆厚联动）。' },
  { key: 'bucket', name: '漆桶（大漆）', anchor: [1.5, 1.0, -0.5], desc: '大漆原料桶：标准知识要求「能识别大漆、腰果漆」——大漆含漆酚，需荫房湿气固化（本页荫干演示）。' },
  { key: 'shed', name: '荫房（荫干室）', anchor: [7, 2.2, -1], desc: '标准技能「能调节、管控大漆荫（房）」：大漆靠漆酶活性在湿度 65~85% 荫干固化——湿度管控直接影响漆膜起皱与否。' },
  { key: 'polish', name: '打磨台', anchor: [-6.5, 1.0, 0], desc: '打磨工位：磨块/砂纸逐道研磨——「刮灰、髹漆和打磨」循环使漆膜平整温润（本页工序排序末步）。' },
  { key: 'film', name: '漆膜层', anchor: [0, 2.3, 0], desc: '胎体表面的漆膜（可视化外层）：漆层厚度、荫干湿度共同决定流坠/起皱缺陷与最终光泽。' },
  { key: 'panel', name: '中控读数屏', anchor: [-2, 5.4, -5], desc: '工位读数屏：漆层厚度、荫房湿度与漆膜品质指数实时读数（教学演示面板）。' },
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
machine.name = 'lacquer-station';

let filmMesh = null;      // 漆膜外层（材质随工序/缺陷演变）
let shedLamp = null;      // 荫房状态灯
let screenMesh = null;

function latheProfile(scaleY = 1) {
  // 碗形胎体轮廓（自底到口）
  const pts = [];
  const prof = [[0.0, 0.02], [0.42, 0.02], [0.52, 0.10], [0.60, 0.30], [0.66, 0.55], [0.72, 0.85], [0.78, 1.05]];
  for (const [r, y] of prof) pts.push(new THREE.Vector2(r, y * scaleY));
  return new THREE.LatheGeometry(pts, 26);
}

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 20), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(8, 0.02, 8), CM.zoneA(), { p: [0, 0.02, 0] }));
  machine.add(mesh(box(6, 0.02, 6), CM.zoneB(), { p: [7, 0.02, -1] }));
  machine.add(mesh(box(5, 0.02, 6), CM.zoneC(), { p: [-6.5, 0.02, 0] }));
  machine.add(mesh(box(30, 6.5, 0.4), CM.wall(), { p: [0, 3.25, -7], recv: true }));
}

function latheBuild() {
  const g = partGroup(machine, 'lathe');
  const body = mesh(latheProfile(), CM.woodRaw(), { p: [0, 1.46, 0], cast: true, name: 'part-lathe' });
  g.add(body);
  // 漆膜外层（略放大 1.02，材质随工序演变）
  filmMesh = mesh(latheProfile(1.005), CM.putty(), { p: [0, 1.465, 0], name: 'part-film' });
  filmMesh.material.transparent = true;
  filmMesh.material.opacity = 0;
  g.add(filmMesh);
  // 转台
  g.add(mesh(cyl(0.8, 0.9, 0.5, 22), CM.woodTable(), { p: [0, 1.19, 0], recv: true, name: 'part-table' }));
}

function tableBuild() {
  const g = partGroup(machine, 'table');
  g.add(mesh(box(6.2, 0.16, 3.2), CM.woodTable(), { p: [0, 0.86, 0], cast: true, recv: true, name: 'part-table' }));
  for (const [x, z] of [[-2.8, -1.3], [2.8, -1.3], [-2.8, 1.3], [2.8, 1.3]]) {
    g.add(mesh(box(0.18, 0.8, 0.18), CM.steelD(), { p: [x, 0.42, z] }));
  }
}

function toolsBuild() {
  const g = partGroup(machine, 'brush');
  // 工具架（背板+发刷×3+喷枪形块）
  g.add(mesh(box(1.6, 1.0, 0.08), CM.steelD(), { p: [-1.6, 1.3, -1.25], name: 'part-brush' }));
  for (let i = 0; i < 3; i++) {
    g.add(mesh(box(0.10, 0.5, 0.06), CM.brush(), { p: [-2.1 + i * 0.42, 1.35, -1.18] }));
    g.add(mesh(box(0.12, 0.2, 0.06), CM.bristle(), { p: [-2.1 + i * 0.42, 1.02, -1.18] }));
  }
  g.add(mesh(box(0.5, 0.16, 0.14), CM.brush(), { p: [-1.2, 1.12, -1.18] }));
  // 漆桶
  const b = partGroup(machine, 'bucket');
  b.add(mesh(cyl(0.34, 0.30, 0.55, 16), CM.bucket(), { p: [1.5, 1.2, -0.5], cast: true, name: 'part-bucket' }));
  b.add(mesh(cyl(0.30, 0.30, 0.05, 16), CM.lacquer(), { p: [1.5, 1.48, -0.5] }));
}

function shedBuild() {
  const g = partGroup(machine, 'shed');
  // 荫房柜体（木架+布帘半透门）
  g.add(mesh(box(2.6, 2.6, 2.4), CM.shed(), { p: [7, 1.3, -1], cast: true, name: 'part-shed' }));
  g.add(mesh(box(1.2, 2.0, 0.06), CM.curtain(), { p: [7, 1.0, 0.24] }));
  g.add(mesh(box(0.9, 0.55, 0.08), CM.screen(), { p: [7, 2.15, 0.26] }));
  shedLamp = mesh(cyl(0.12, 0.12, 0.2, 10), CM.lampG(), { p: [7, 2.75, 0.26] });
  g.add(shedLamp);
  // 层架（内部搁板示意）
  for (const y of [0.7, 1.5, 2.2]) g.add(mesh(box(2.2, 0.05, 2.0), CM.woodTable(), { p: [7, y, -1] }));
}

function polishBuild() {
  const g = partGroup(machine, 'polish');
  g.add(mesh(box(3.2, 0.14, 1.8), CM.woodTable(), { p: [-6.5, 0.9, 0], cast: true, name: 'part-polish' }));
  for (const [x, z] of [[-7.8, -0.7], [-5.2, -0.7], [-7.8, 0.7], [-5.2, 0.7]]) {
    g.add(mesh(box(0.16, 0.84, 0.16), CM.steelD(), { p: [x, 0.45, z] }));
  }
  // 磨块与砂纸叠
  g.add(mesh(box(0.5, 0.18, 0.3), CM.sandBlock(), { p: [-6.2, 1.06, 0.3] }));
  g.add(mesh(box(0.4, 0.05, 0.28), CM.steel(), { p: [-7.0, 1.0, -0.3] }));
  g.add(mesh(box(0.4, 0.05, 0.28), CM.brush(), { p: [-7.0, 1.05, -0.3] }));
}

function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(4.2, 2.2, 0.16), CM.panelBody(), { p: [-2, 5.2, -6.5], cast: true, name: 'part-panel' }));
  screenMesh = mesh(box(3.6, 1.7, 0.06), CM.screenFace(), { p: [-2, 5.2, -6.38] });
  g.add(screenMesh);
}

/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

// 工序排序状态机：刮灰→髹漆→荫干→打磨
const SORT_STEPS = ['刮灰', '髹漆', '荫干', '打磨'];
const SORT_KEYS = ['scrape', 'coat', 'cure', 'polish'];
let sortIdx = 0;
let sortMsg = '';

function stageMaterial() {
  if (!filmMesh) return;
  const m = filmMesh.material;
  if (P.stage === 0) { m.opacity = 0; return; }
  const d = judgeDefect();
  if (P.stage === 1) { m.color.set(0xd8d3c8); m.roughness = 0.9; m.opacity = 0.9; }
  else if (P.stage === 2) { m.color.set(0x5c150e); m.roughness = 0.18; m.opacity = 0.95; }
  else if (P.stage === 3) {
    if (d === 'sag') { m.color.set(0x4a100a); m.roughness = 0.5; }
    else if (d === 'wrinkle') { m.color.set(0x8a5a20); m.roughness = 0.95; }
    else { m.color.set(0x6e1a10); m.roughness = 0.22; }
    m.opacity = 0.97;
  } else { m.color.set(0x6e1a10); m.roughness = 0.12; m.opacity = 1; }
  m.needsUpdate = true;
}

function applyParams() {
  P.defect = judgeDefect();
  stageMaterial();
  if (screenMesh) drawScreen();
  if (shedLamp) shedLamp.material = P.defect === 'wrinkle' ? CM.lampR() : P.humi >= SPEC.humiLo && P.humi <= SPEC.humiHi ? CM.lampG() : CM.lampY();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d1a14'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8b8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`漆层厚度 ${P.coat.toFixed(2)} mm`, 40, 90);
  ctx.fillText(`荫房湿度 ${P.humi.toFixed(0)} %`, 40, 160);
  const ql = calcQL();
  ctx.fillStyle = qlOk() ? '#4ad07e' : '#e0b34a';
  ctx.fillText(`漆膜品质指数 ${ql.toFixed(2)} ${qlOk() ? '✓' : '⚠'}`, 40, 240);
  ctx.fillStyle = P.defect === 'sag' ? '#ff6b57' : P.defect === 'wrinkle' ? '#ff9d57' : '#3a8f5f';
  ctx.font = 'bold 36px sans-serif';
  const names = ['清理漆胎', '刮灰', '髹漆', '荫干', '打磨完成'];
  ctx.fillText(`${names[P.stage]}${P.defect === 'sag' ? ' · 流坠 ⚠' : P.defect === 'wrinkle' ? ' · 起皱 ⚠' : ''}`, 40, 310);
  screenMesh.material.map.needsUpdate = true;
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

function sortPick(key) {
  const want = SORT_KEYS[sortIdx];
  if (key !== want) {
    sortMsg = `顺序错误：应为「${SORT_STEPS[sortIdx]}」，先完成当前工序再往下走`;
    toast('⚠ ' + sortMsg, 'warn', 3200);
    return false;
  }
  P.stage = sortIdx + 1;
  sortIdx += 1;
  sortMsg = sortIdx >= SORT_STEPS.length ? '工序闭环：刮灰→髹漆→荫干→打磨 完成，漆膜成型' : `已进入「${SORT_STEPS[sortIdx - 1]}」`;
  if (sortIdx >= SORT_STEPS.length) toast('✓ ' + sortMsg, 'ok', 3600);
  applyParams();
  return true;
}

function sortReset() {
  sortIdx = 0;
  P.stage = 0;
  sortMsg = '';
  applyParams();
}

function checkQL() {
  const ql = calcQL();
  const bad = !qlOk();
  showEval('漆膜质量复核（教学口径）', [
    ['漆层厚度', `${P.coat.toFixed(2)} mm（窗口 0.10~0.25）`, P.coat < 0.10 || P.coat > SPEC.coatHi],
    ['荫房湿度', `${P.humi.toFixed(0)} %（窗口 ${SPEC.humiLo}~${SPEC.humiHi}）`, P.humi < SPEC.humiLo || P.humi > SPEC.humiHi],
    ['漆膜品质指数', `${ql.toFixed(2)}`, !qlOk()],
    ['缺陷判定', P.defect === 'sag' ? '流坠 ⚠' : P.defect === 'wrinkle' ? '起皱 ⚠' : '无 ✓', P.defect !== 'none'],
  ], bad ? '漆膜不达标——按「过厚减薄 / 湿度回调」的方向调整，必要时打磨后重新髹涂。' : '漆膜质量在窗口内——可进入下一道髹涂循环。');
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
  front: { pos: [2, 6, 24], tgt: [-1, 2.5, 0] },
  side: { pos: [26, 7, 6], tgt: [0, 2.5, 0] },
  left: { pos: [-24, 8, 14], tgt: [-4, 2, 0] },
  right: { pos: [24, 8, 14], tgt: [4, 2, 0] },
  top: { pos: [-1, 22, 6], tgt: [-1, 1.5, 0] },
  near: { pos: [5, 4.5, 12], tgt: [0, 2, 0] },
  far: { pos: [28, 14, 34], tgt: [0, 2.5, 0] },
  'lathe-near': { pos: [1.8, 3.4, 3.2], tgt: [0, 2.2, 0] },
  'coat-near': { pos: [-2.2, 2.2, 2.2], tgt: [-1.2, 1.3, -0.7] },
  'shed-near': { pos: [3, 3.6, 5], tgt: [7, 1.8, -0.6] },
  'polish-near': { pos: [-3.5, 2.8, 3.5], tgt: [-6.5, 1.1, 0] },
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
  { q: '漆器髹涂的标准工序循环是？', opts: ['髹漆→刮灰→打磨', '刮灰→髹漆→荫干→打磨', '打磨→荫干→髹漆', '荫干→刮灰→髹漆'], correct: 1, why: '标准技能「能对平面漆胎进行刮灰、髹漆和打磨」+「能调节、管控大漆荫（房）」——灰底→漆层→荫干固化→研磨平整（本页排序演示）。' },
  { q: '大漆荫干为什么要管控荫房湿度？', opts: ['只是防尘', '大漆靠漆酶活性固化——湿度过低漆膜起皱、过高易流坠', '为了加快干燥', '与质量无关'], correct: 1, why: '「能调节、管控大漆荫（房）」——漆酶需适宜湿度（教学窗口 65~85%）催化固化，湿度失管控直接出缺陷（本页湿度联动）。' },
  { q: '漆层过厚（>0.30mm）最典型的缺陷是？', opts: ['起皱', '流坠（漆液下坠堆积）', '变色', '脱胎'], correct: 1, why: '教学式对超厚漆层判「流坠」——重力使湿漆下坠堆积、漆膜不均（本页缺陷分支演示：减薄或打磨后重髹）。' },
  { q: '荫干阶段湿度过低（<65%）对漆膜的后果是？', opts: ['漆膜更亮', '表面起皱（外干内湿收缩不均）', '没有影响', '加速固化'], correct: 1, why: '外层先行表干、内部未固化即收缩起皱——荫房湿度管控不到位是起皱主因（本页缺陷分支演示：回调湿度恢复）。' },
  { q: '「打磨」在髹涂循环中的作用是？', opts: ['只是装饰', '逐道磨平漆膜使平整温润，为下一道髹涂打底', '去除颜色', '增加厚度'], correct: 1, why: '刮灰→髹漆→荫干→打磨循环往复数道——打磨使漆膜平整并增强层间结合（本页排序末步+打磨台演示）。' },
  { q: '髹涂前「清理漆胎」的目的与技能依据是？', opts: ['可有可无', '去除污物保证附着力——标准「能清理漆胎」为髹涂首步技能', '为了美观', '缩短荫干'], correct: 1, why: '胎面洁净决定漆膜附着力——清理不净即剥落风险（标准髹涂条目首项，本页工序排序首步）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '工序序/参数联动/缺陷分支/检验四关都过了，漆器髹漆的工艺要点就算过关。' : '回看第 3/4/5 章，重点复习漆厚湿度联动与工序排序。'}</p></div>`;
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
  title: '漆器工位总览与制漆工艺链',
  lesson: `<p>职业定义「从事漆器工艺品<b>原坯制作、彩绘、雕填、镶嵌和表面装饰</b>的人员」。本页聚焦标准涉及的「漆器髹漆工」工种，工艺链：<b>清理漆胎 → 刮灰 → 髹漆 → 荫房荫干 → 打磨</b>（循环往复数道）。</p><p>工位布局：中央髹漆工作台+车削木胎碗坯（漆膜外层随工序演变）、左侧打磨台、右侧荫房、工具架与漆桶。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['漆层厚度', 'ct'], ['荫房湿度', 'hm'], ['品质指数', 'ql'], ['工序', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ct', `${P.coat.toFixed(2)} mm`);
      hud.set('hm', `${P.humi.toFixed(0)} %`);
      hud.set('ql', `${calcQL().toFixed(2)} ${qlOk() ? '✓' : '⚠'}`);
      hud.set('st', ['清理漆胎', '刮灰', '髹漆', '荫干', '打磨完成'][P.stage] + (P.defect !== 'none' ? ' ⚠' : ''));
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 6, 24], tgt: [-1, 2.5, 0] },
});
CHAPTERS.push({
  title: '漆胎清理与刮灰',
  lesson: `<p>髹涂首步「<b>能清理漆胎</b>」：去除污物与浮毛保证附着力；随后<b>刮灰</b>——灰底填平胎面毛孔与微凹，为漆层打底。</p><p>本页胎体上方的漆膜外层在「刮灰」后呈灰白色（材质演变可视化）。灰底质量决定后续每道漆的平整基础——工序不可跳步（第 5 章排序演示）。</p>`,
  mount(c) {
    c.appendChild(mkBtn('演示：刮灰（工序 1）', () => { sortReset(); sortPick('scrape'); this._sync(); }, true));
    const hud = hudCard([
      ['胎面', 'sf'], ['灰底', 'gg'], ['附着力', 'ad'], ['下一步', 'nx'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sf', '清理洁净');
      hud.set('gg', P.stage >= 1 ? '已刮灰 ✓' : '未刮灰');
      hud.set('ad', P.stage >= 1 ? '打底完成' : '待打底');
      hud.set('nx', P.stage >= 1 ? '髹漆' : '先清理+刮灰');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.8, 3.4, 3.2], tgt: [0, 2.2, 0] },
});
CHAPTERS.push({
  title: '髹漆与漆层厚度联动',
  lesson: `<p><b>髹漆</b>用发刷/喷枪把漆液均匀髹涂于胎面——漆层厚度标称 <b>0.15 mm</b>，窗口 0.10~0.25：过薄遮盖不足，过厚即流坠风险。</p><p><b>漆膜品质教学式</b>：QL = 1 − 0.5×max(0,漆厚−0.25)/0.25 − 0.3×|湿度−75|/15，≥0.70 合格。拖动厚度滑块观察漆膜色泽与品质指数联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '漆层厚度', min: SPEC.coatMin, max: SPEC.coatMax, step: 0.01, value: P.coat, unit: ' mm', fmt: (v) => v.toFixed(2), onInput: (v) => { setLine({ coat: v }); this._sync(); } }));
    const hud = hudCard([
      ['厚度', 'ct'], ['窗口', 'win'], ['品质指数', 'ql'], ['倾向', 'tn'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ct', `${P.coat.toFixed(2)} mm`);
      hud.set('win', P.coat >= 0.10 && P.coat <= SPEC.coatHi ? '窗口内 ✓' : '超窗 ⚠');
      hud.set('ql', calcQL().toFixed(2));
      hud.set('tn', P.coat > 0.30 ? '流坠风险 ⚠' : P.coat > SPEC.coatHi ? '偏厚' : P.coat < 0.10 ? '偏薄' : '适宜');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2.2, 2.2, 2.2], tgt: [-1.2, 1.3, -0.7] },
});
CHAPTERS.push({
  title: '荫房荫干与湿度管控（缺陷双向）',
  lesson: `<p>大漆靠<b>漆酶活性</b>在荫房内湿气固化——「能调节、管控大漆荫（房）」：湿度窗口 <b>65~85%</b>（标称 75）。<b>缺陷双向</b>：漆厚>0.30mm → <b>流坠</b>告警；湿度<65% → <b>起皱</b>告警（外干内湿收缩）；修正参数即恢复。</p><p>本页双向演示：注入过厚漆层 / 注入低湿工况 → 荫房灯红+材质异变+告警；修正 → 清警恢复漆膜正常。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '荫房湿度', min: SPEC.humiMin, max: SPEC.humiMax, step: 1, value: P.humi, unit: ' %', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ humi: v }); this._sync(); } }));
    c.appendChild(mkChips([['ok', '标准工况'], ['sag', '注入过厚（流坠）'], ['wrk', '注入低湿（起皱）']], P.defect === 'sag' ? 'sag' : P.defect === 'wrinkle' ? 'wrk' : 'ok', (k) => {
      if (k === 'ok') setLine({ coat: SPEC.coatNom, humi: SPEC.humiNom });
      else if (k === 'sag') setLine({ coat: 0.40, humi: SPEC.humiNom });
      else setLine({ coat: SPEC.coatNom, humi: 55 });
      this._sync();
    }));
    c.appendChild(mkWideBtn('漆膜质量复核', () => checkQL(), true));
    const hud = hudCard([
      ['湿度', 'hm'], ['缺陷判定', 'df'], ['荫房灯', 'lp'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('hm', `${P.humi.toFixed(0)} %`);
      hud.set('df', P.defect === 'sag' ? '流坠 ⚠' : P.defect === 'wrinkle' ? '起皱 ⚠' : '无 ✓');
      hud.set('lp', P.defect !== 'none' ? '红 ⚠' : P.humi >= SPEC.humiLo && P.humi <= SPEC.humiHi ? '绿 ✓' : '黄 ⚠');
      hud.set('act', P.defect === 'sag' ? '减薄/打磨重髹' : P.defect === 'wrinkle' ? '湿度回调 65~85' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2.5, 4.8, 10.5], tgt: [2.8, 1.9, -0.3] },
});
CHAPTERS.push({
  title: '上漆-荫干-打磨工序排序（双向）',
  lesson: `<p>髹涂是多道循环：<b>刮灰 → 髹漆 → 荫干 → 打磨</b>，逐道渐进。工序顺序是硬规矩——跳步（如未荫干就打磨）即漆膜报废返工。</p><p><b>排序双向演示</b>：点击工序按钮——首步点「打磨」等错序即被拦截提示；按序完成四步 → 胎体材质逐段演变（木胎→灰底→漆层→荫干→打磨光泽），闭环提示「漆膜成型」。</p>`,
  mount(c) {
    const row = el('div', 'chip-row');
    SORT_KEYS.forEach((k, i) => row.appendChild(mkBtn(`${i + 1}.${SORT_STEPS[i]}`, () => { sortPick(k); this._sync(); })));
    c.appendChild(row);
    c.appendChild(mkBtn('重置工序', () => { sortReset(); this._sync(); }));
    const hud = hudCard([
      ['当前工序', 'cu'], ['进度', 'pg'], ['胎体状态', 'bb'], ['排序结论', 'rt'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cu', sortIdx < SORT_STEPS.length ? SORT_STEPS[sortIdx] : '闭环 ✓');
      hud.set('pg', `${sortIdx} / ${SORT_STEPS.length}`);
      hud.set('bb', ['木胎', '灰底', '漆层', '荫干中', '打磨光泽'][P.stage]);
      hud.set('rt', sortMsg || '按序点击 1→4');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [5, 4.5, 12], tgt: [0, 2, 0] },
});
CHAPTERS.push({
  title: '打磨与漆膜质量检验',
  lesson: `<p>打磨工位用磨块/砂纸逐道研磨——漆膜平整温润后做质量检验：<b>厚度窗口</b>、<b>湿度窗口</b>、<b>缺陷判定</b>三项全过即合格（复核弹层收口）。</p><p>检验不合格的处理路径：过厚流坠→打磨减薄重髹；起皱→磨除起皱层、湿度回调后重髹——「打磨」既是工序也是返工手段。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('漆膜质量复核', () => checkQL(), true));
    const hud = hudCard([
      ['漆膜光泽', 'gs'], ['厚度', 'ct'], ['湿度', 'hm'], ['缺陷', 'df'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('gs', P.stage >= 4 ? '温润 ✓' : '待打磨');
      hud.set('ct', `${P.coat.toFixed(2)} mm`);
      hud.set('hm', `${P.humi.toFixed(0)} %`);
      hud.set('df', P.defect === 'none' ? '无 ✓' : P.defect === 'sag' ? '流坠 ⚠' : '起皱 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3.5, 2.8, 3.5], tgt: [-6.5, 1.1, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：工序循环、荫干湿度、流坠缺陷、起皱缺陷、打磨作用与清理漆胎。六题全对，漆器髹漆的工艺要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [0, 3, 0] },
});

function resetAll() {
  clearAlarm();
  P.coat = SPEC.coatNom;
  P.humi = SPEC.humiNom;
  P.defect = 'none';
  sortReset();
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
    const key = 'edulab-gjlk-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'lathe-near', 'coat-near', 'shed-near', 'polish-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { setLine({ coat: 0.40 }); }
    if (i === 4) { sortIdx = 2; P.stage = 2; }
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
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjLacquerWare = {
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
  sortPick,
  sortReset,
  checkQL,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      coat: P.coat,
      humi: P.humi,
      ql: calcQL(),
      qlOk: qlOk(),
      defect: P.defect,
      stage: P.stage,
      sortIdx,
      sortMsg,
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
  tableBuild();
  latheBuild();
  toolsBuild();
  shedBuild();
  polishBuild();
  panelBuild();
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
  window.__gjLacquerWare.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-lacquer-ware] boot failed:', err);
}
window.addEventListener('resize', onResize);
