/* EduLab · 工匠学院 lab-gj-infant-care.js — 婴幼儿发展引导（育儿室）三维互动实训（婴幼儿发展引导员方向）
   自研实现：three.js r170 程序化建模（婴儿模型为抽象示意体），零外部资产、零外部模型（在 mto 精简骨架上整编）。
   培训依据：《婴幼儿发展引导员国家职业技能标准》（2025 年版）职业编码 4-10-01-01（人社厅发〔2025〕35 号颁布）。
     职业定义「在家庭及相关机构、活动场所，从事 3 岁以下婴幼儿早期发展引导、家庭日常生活照护等工作，
     并对婴幼儿照护者提供养育指导或咨询服务的人员」；
     知识点对应「能指导配方奶喂养的照护者进行安全冲调」「睡眠环境要求」「睡眠看护的要点」「能指导照护者进行婴儿抚触」
     层级与培训场地要求（婴儿模型/喂养用具/日常卫生保健用品），不编造条目号；
     冲调参数窗口与体温异常分级处置阈值为教学口径（儿科常识值，页面注明，不替代医疗建议）。
   教学核心：育儿室场景（婴儿床/抚触台/冲调台/消毒锅/体温屏）+
     冲奶水温/奶粉配比 → 冲调适宜指数联动（教学式：FI = 1 − 0.4×|水温−45|/15 − 0.35×|配比−2|/2，≥0.70 合格）+
     体温异常分级处置分支（36.5~37.3 正常 / 37.3~38.4 低热提示 / ≥38.5 高热告警 / <36.5 低体温保温——双向冒烟断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|crib-near|feeder-near|thermo-near|touch-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  wtMin: 40, wtMax: 70, wtNom: 45, wtLo: 40, wtHi: 50,  // 冲调水温 ℃（窗口 40~50 教学口径）
  rtMin: 1, rtMax: 4, rtNom: 2,                          // 奶粉配比 勺/60ml（标称 2）
  fiOk: 0.70,                                            // 冲调适宜指数合格线
};

const P = { wt: SPEC.wtNom, ratio: SPEC.rtNom, bodyTemp: 36.8 };

// 冲调适宜指数（教学式）：FI = 1 − 0.4×|水温−45|/15 − 0.35×|配比−2|/2
const calcFI = () => Math.max(0, +(1 - 0.4 * Math.abs(P.wt - 45) / 15 - 0.35 * Math.abs(P.ratio - 2) / 2).toFixed(2));
const fiOk = () => calcFI() >= SPEC.fiOk;
// 体温分级：36.5~37.3 正常 / 37.3~38.4 低热 / ≥38.5 高热 / <36.5 低体温
function tempLevel(t = P.bodyTemp) {
  if (t >= 38.5) return 'high';
  if (t >= 37.3) return 'low';
  if (t < 36.5) return 'cold';
  return 'normal';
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 育儿室。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0xb9aa98, 0.9, 0.02),
  zoneA: () => stdMat(0x9fb8c8, 0.9, 0.02), zoneB: () => stdMat(0xd9c9a8, 0.9, 0.02), zoneC: () => stdMat(0xc8d2b8, 0.9, 0.02),
  wall: () => stdMat(0xd8cdbd, 0.92, 0.02),
  window: () => new THREE.MeshStandardMaterial({ color: 0xddeef8, roughness: 0.3, metalness: 0, emissive: 0x9cc8e0, emissiveIntensity: 0.45 }),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  crib: () => stdMat(0xe0d3bc, 0.7, 0.05),
  mattress: () => stdMat(0xf2eee4, 0.9, 0.0),
  blanket: () => stdMat(0x88b8d0, 0.85, 0.0),
  babyBody: () => stdMat(0xf0d5c0, 0.75, 0.0),
  babyHead: () => stdMat(0xf2dbc8, 0.7, 0.0),
  touchPad: () => stdMat(0xd8e4dc, 0.85, 0.0),
  towel: () => stdMat(0xe8e2d4, 0.95, 0.0),
  pot: () => stdMat(0x9fb4c2, 0.35, 0.7),
  potLid: () => stdMat(0x7e93a1, 0.4, 0.6),
  steam: () => new THREE.MeshStandardMaterial({ color: 0xf4f8fa, roughness: 0.9, metalness: 0, transparent: true, opacity: 0.28 }),
  bottle: () => new THREE.MeshStandardMaterial({ color: 0xdff0f6, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.55 }),
  milkPowder: () => stdMat(0xf2eee0, 0.85, 0.0),
  nipple: () => stdMat(0xc9a476, 0.7, 0.0),
  kettle: () => stdMat(0xd0d8de, 0.35, 0.6),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampG: () => stdMat(0x37c46f, 0.4, 0), lampY: () => stdMat(0xd8b53a, 0.4, 0), lampR: () => stdMat(0xd8453a, 0.4, 0),
  lampB: () => stdMat(0x3a8fd8, 0.4, 0),
  lampShade: () => stdMat(0x3a4249, 0.55, 0.4),
  lampWarm: () => new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc878, emissiveIntensity: 1.6 }),
  tableW: () => stdMat(0xc8b394, 0.75, 0.03),
  panelBody: () => stdMat(0x2b3238, 0.6, 0.3),
  toyBox: () => stdMat(0xd8a850, 0.6, 0.05),
  plush: () => stdMat(0xc88a6a, 0.95, 0.0),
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
  { key: 'crib', name: '婴儿床', anchor: [-8, 1.2, -1], desc: '标准知识「婴幼儿睡眠环境要求」「睡眠看护的要点」：床栏间距、床垫软硬、仰卧位与床上无杂物是睡眠安全要点（本页婴儿模型为示意体）。' },
  { key: 'baby', name: '婴儿模型（示意）', anchor: [-8, 1.1, -1], desc: '培训场地要求的「婴儿模型」：本页为抽象示意体——用于体位演示与照护流程教学，不呈现真实婴儿。' },
  { key: 'touch', name: '抚触台', anchor: [0, 1.0, 0], desc: '标准技能「能指导照护者进行婴儿抚触」——抚触的步骤与注意事项：室温适宜、手法轻柔、避开囟门（本页抚触台演示）。' },
  { key: 'feeder', name: '奶瓶与冲调台', anchor: [5.5, 1.2, 0.5], desc: '标准技能「能指导配方奶喂养的照护者进行安全冲调」：水温、配比与搅匀是安全冲调三要素（本页双滑块联动）。' },
  { key: 'kettle', name: '调奶水壶', anchor: [6.6, 1.3, 0.5], desc: '冲调用恒温水壶：冲调水温按说明控制（教学窗口 40~50℃）——过烫破坏营养、过凉溶解不良（本页水温联动）。' },
  { key: 'pot', name: '奶具消毒锅', anchor: [9, 1.1, -1], desc: '培训场地要求的「日常卫生保健用品」：奶具消毒（蒸汽/沸水）防止病从口入——消毒指示灯与蒸汽示意（教学演示）。' },
  { key: 'thermo', name: '体温读数屏', anchor: [2.5, 2.2, -4], desc: '体温异常分级处置（教学口径）：36.5~37.3 正常 / 37.3~38.4 低热提示物理降温 / ≥38.5 高热告警并报告引导员 / <36.5 低体温保温。' },
  { key: 'panel', name: '冲调读数屏', anchor: [-2, 4.6, -6], desc: '工位读数屏：冲调水温、奶粉配比与冲调适宜指数实时读数（教学演示面板）。' },
  { key: 'toys', name: '玩具架', anchor: [-11, 1.2, 2], desc: '培训场地要求的「图书玩具」：早期发展引导的教具——引导员据此开展亲子互动与发展观察。' },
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
machine.name = 'infant-care-room';

let thermoLamp = null;
let thermoMesh = null;
let potLamp = null;
let screenMesh = null;

function babyMesh(scale = 1) {
  // 抽象婴儿示意体：身体胶囊 + 头球 + 小手臂
  const g = new THREE.Group();
  g.add(mesh(new THREE.CapsuleGeometry(0.13 * scale, 0.34 * scale, 5, 10), CM.babyBody(), { p: [0, 0.16 * scale, 0], r: [Math.PI / 2, 0, 0], cast: true }));
  g.add(mesh(sphereGeo(0.145 * scale), CM.babyHead(), { p: [0, 0.12 * scale, 0.42 * scale], cast: true }));
  for (const sx of [-1, 1]) g.add(mesh(new THREE.CapsuleGeometry(0.045 * scale, 0.12 * scale, 4, 8), CM.babyBody(), { p: [sx * 0.15 * scale, 0.16 * scale, 0.15 * scale], r: [Math.PI / 2, 0, sx * 0.5] }));
  return g;
}
function sphereGeo(r) { return new THREE.SphereGeometry(r, 12, 10); }

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 20), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(6, 0.02, 6), CM.zoneA(), { p: [-8, 0.02, -1] }));
  machine.add(mesh(box(5, 0.02, 5), CM.zoneB(), { p: [0, 0.02, 0] }));
  machine.add(mesh(box(8, 0.02, 6), CM.zoneC(), { p: [7, 0.02, 0] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
  machine.add(mesh(box(6, 3.2, 0.12), CM.window(), { p: [-4, 2.6, -6.8] }));   // 窗
  machine.add(mesh(box(5, 2.6, 0.12), CM.window(), { p: [4, 2.4, -6.8] }));
}

function cribBuild() {
  const g = partGroup(machine, 'crib');
  // 床架+床腿+栏杆
  g.add(mesh(box(2.6, 0.14, 1.5), CM.crib(), { p: [-8, 0.7, -1], cast: true, name: 'part-crib' }));
  for (const [x, z] of [[-9.2, -1.65], [-6.8, -1.65], [-9.2, -0.35], [-6.8, -0.35]]) {
    g.add(mesh(box(0.12, 0.7, 0.12), CM.crib(), { p: [x, 0.35, z] }));
  }
  for (let i = 0; i < 8; i++) {
    g.add(mesh(cyl(0.035, 0.035, 0.7, 8), CM.crib(), { p: [-9.2 + i * 0.34, 1.1, -1.72] }));
    g.add(mesh(cyl(0.035, 0.035, 0.7, 8), CM.crib(), { p: [-9.2 + i * 0.34, 1.1, -0.28] }));
  }
  g.add(mesh(box(2.4, 0.16, 1.3), CM.mattress(), { p: [-8, 0.85, -1], recv: true }));
  // 婴儿模型 + 毯子
  const bb = babyMesh(1);
  bb.position.set(-8, 0.93, -1);
  bb.name = 'part-baby';
  bb.traverse((o) => { if (o.isMesh) o.name = 'part-baby'; });
  g.add(bb);
  g.add(mesh(box(1.0, 0.08, 0.9), CM.blanket(), { p: [-8.7, 0.98, -1.2], r: [0, 0.3, 0] }));
}

function touchBuild() {
  const g = partGroup(machine, 'touch');
  g.add(mesh(box(3.2, 0.12, 1.8), CM.tableW(), { p: [0, 0.9, 0], cast: true, name: 'part-touch' }));
  for (const [x, z] of [[-1.4, -0.7], [1.4, -0.7], [-1.4, 0.7], [1.4, 0.7]]) {
    g.add(mesh(box(0.14, 0.84, 0.14), CM.steelD(), { p: [x, 0.45, z] }));
  }
  g.add(mesh(box(2.2, 0.09, 1.3), CM.touchPad(), { p: [0, 1.0, 0], recv: true }));
  const bb = babyMesh(0.9);
  bb.position.set(0.2, 1.06, 0);
  g.add(bb);
  g.add(mesh(cyl(0.16, 0.16, 0.4, 12), CM.towel(), { p: [-1.1, 1.25, 0.4] }));
}

function feederBuild() {
  const g = partGroup(machine, 'feeder');
  g.add(mesh(box(3.4, 0.12, 1.8), CM.tableW(), { p: [5.5, 0.9, 0.5], cast: true, name: 'part-feeder' }));
  for (const [x, z] of [[4.2, -0.2], [6.8, -0.2], [4.2, 1.2], [6.8, 1.2]]) {
    g.add(mesh(box(0.14, 0.84, 0.14), CM.steelD(), { p: [x, 0.45, z] }));
  }
  // 奶瓶（瓶身半透+奶嘴+刻度环）
  const bot = new THREE.Group();
  bot.add(mesh(cyl(0.14, 0.16, 0.42, 14), CM.bottle(), { p: [0, 0.21, 0] }));
  bot.add(mesh(sphereGeo(0.09), CM.nipple(), { p: [0, 0.52, 0] }));
  bot.add(mesh(cyl(0.15, 0.15, 0.05, 14), CM.nipple(), { p: [0, 0.44, 0] }));
  for (let i = 1; i <= 3; i++) bot.add(mesh(cyl(0.161, 0.161, 0.012, 14), CM.steelD(), { p: [0, 0.08 + i * 0.08, 0] }));
  bot.position.set(5.2, 0.96, 0.5);
  g.add(bot);
  // 奶粉罐
  g.add(mesh(cyl(0.22, 0.22, 0.44, 14), CM.milkPowder(), { p: [4.4, 1.18, 0.5], cast: true }));
  g.add(mesh(cyl(0.23, 0.23, 0.05, 14), CM.steel(), { p: [4.4, 1.41, 0.5] }));
}

function kettleBuild() {
  const g = partGroup(machine, 'kettle');
  g.add(mesh(cyl(0.28, 0.34, 0.5, 16), CM.kettle(), { p: [6.6, 1.32, 0.5], cast: true, name: 'part-kettle' }));
  g.add(mesh(cyl(0.3, 0.3, 0.06, 16), CM.steelD(), { p: [6.6, 1.6, 0.5] }));
  g.add(mesh(box(0.5, 0.08, 0.08), CM.steelD(), { p: [6.6, 1.66, 0.24] }));
}

function potBuild() {
  const g = partGroup(machine, 'pot');
  g.add(mesh(cyl(0.55, 0.5, 0.7, 18), CM.pot(), { p: [9, 0.75, -1], cast: true, name: 'part-pot' }));
  g.add(mesh(cyl(0.58, 0.58, 0.1, 18), CM.potLid(), { p: [9, 1.15, -1] }));
  g.add(mesh(cyl(0.08, 0.08, 0.1, 8), CM.steelD(), { p: [9, 1.25, -1] }));
  // 蒸汽（半透锥簇）
  for (let i = 0; i < 3; i++) {
    g.add(mesh(new THREE.ConeGeometry(0.16 - i * 0.03, 0.5 + i * 0.2, 10), CM.steam(), { p: [8.85 + i * 0.15, 1.6 + i * 0.25, -1] }));
  }
  potLamp = mesh(cyl(0.09, 0.09, 0.14, 10), CM.lampG(), { p: [9.4, 1.1, -0.6] });
  g.add(potLamp);
  g.add(mesh(box(0.9, 0.5, 0.9), CM.steelD(), { p: [9, 0.25, -1] }));
}

function thermoBuild() {
  const g = partGroup(machine, 'thermo');
  g.add(mesh(box(2.6, 1.6, 0.14), CM.panelBody(), { p: [2.5, 2.3, -5.2], cast: true, name: 'part-thermo' }));
  thermoMesh = mesh(box(2.2, 1.2, 0.05), CM.screenFace(), { p: [2.5, 2.3, -5.1] });
  g.add(thermoMesh);
  thermoLamp = mesh(cyl(0.1, 0.1, 0.16, 10), CM.lampG(), { p: [3.5, 3.2, -5.2] });
  g.add(thermoLamp);
}

function toysBuild() {
  const g = partGroup(machine, 'toys');
  g.add(mesh(box(1.8, 0.1, 0.6), CM.tableW(), { p: [-11, 1.0, 2], cast: true, name: 'part-toys' }));
  g.add(mesh(box(0.5, 0.5, 0.5), CM.toyBox(), { p: [-11.5, 1.35, 2] }));
  g.add(mesh(sphereGeo(0.18), CM.plush(), { p: [-10.6, 1.28, 2] }));
  for (const [x, z] of [[-11.7, 1.8], [-10.3, 1.8], [-11.7, 2.2], [-10.3, 2.2]]) {
    g.add(mesh(box(0.1, 0.94, 0.1), CM.steelD(), { p: [x, 0.5, z] }));
  }
}

function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(4.2, 2.2, 0.16), CM.panelBody(), { p: [-2, 4.5, -6.3], cast: true, name: 'part-panel' }));
  screenMesh = mesh(box(3.6, 1.7, 0.06), CM.screenFace(), { p: [-2, 4.5, -6.18] });
  g.add(screenMesh);
}

/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  if (screenMesh) drawScreen();
  if (thermoMesh) drawThermo();
  const lv = tempLevel();
  if (thermoLamp) thermoLamp.material = lv === 'high' ? CM.lampR() : lv === 'normal' ? CM.lampG() : lv === 'cold' ? CM.lampB() : CM.lampY();
  if (potLamp) potLamp.material = CM.lampG();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d1a14'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8b8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`冲调水温 ${P.wt.toFixed(0)} ℃`, 40, 90);
  ctx.fillText(`奶粉配比 ${P.ratio.toFixed(0)} 勺/60ml`, 40, 160);
  const fi = calcFI();
  ctx.fillStyle = fiOk() ? '#4ad07e' : '#e0b34a';
  ctx.fillText(`冲调适宜指数 ${fi.toFixed(2)} ${fiOk() ? '✓' : '⚠'}`, 40, 240);
  ctx.fillStyle = '#3a8f5f'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText('安全冲调三要素：水温·配比·搅匀', 40, 310);
  screenMesh.material.map.needsUpdate = true;
}

function drawThermo() {
  if (!thermoMesh) return;
  const cv = thermoMesh.material.map ? thermoMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#141414'; ctx.fillRect(0, 0, cv.width, cv.height);
  const lv = tempLevel();
  const lvName = { normal: '正常', low: '低热', high: '高热', cold: '低体温' }[lv];
  ctx.fillStyle = lv === 'high' ? '#ff6b57' : lv === 'low' ? '#e0b34a' : lv === 'cold' ? '#5aa8e8' : '#4ad07e';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(`${P.bodyTemp.toFixed(1)} ℃`, 50, 100);
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(lvName, 50, 180);
  ctx.font = '30px sans-serif';
  const tips = {
    normal: '体温正常 · 常规看护',
    low: '低热提示：物理降温·加密监测',
    high: '高热告警：报告引导员·建议就医评估',
    cold: '低体温：保温复温·监测回升',
  };
  ctx.fillStyle = '#dfe8e2';
  ctx.fillText(tips[lv], 50, 250);
  thermoMesh.material.map.needsUpdate = true;
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

function setBodyTemp(t) {
  const prev = tempLevel();
  P.bodyTemp = t;
  const lv = tempLevel();
  if (lv === 'high' && prev !== 'high') setAlarm(`高热告警：体温 ${t.toFixed(1)}℃（≥38.5）——立即报告引导员并建议就医评估，切勿自行用药`);
  else if (lv === 'low') toast(`低热提示：体温 ${t.toFixed(1)}℃——物理降温并加密监测`, 'warn', 3600);
  else if (lv === 'cold') toast(`低体温提示：${t.toFixed(1)}℃——保温复温并监测回升`, 'warn', 3600);
  else if (lv === 'normal' && prev !== 'normal') { clearAlarm(); toast('✓ 体温恢复正常区间，继续常规看护', 'ok', 3200); }
  applyParams();
}

function checkFI() {
  const fi = calcFI();
  const bad = !fiOk();
  showEval('安全冲调复核（教学口径）', [
    ['冲调水温', `${P.wt.toFixed(0)} ℃（窗口 40~50）`, P.wt < SPEC.wtLo || P.wt > SPEC.wtHi],
    ['奶粉配比', `${P.ratio.toFixed(0)} 勺/60ml（标称 ${SPEC.rtNom}）`, P.ratio !== SPEC.rtNom],
    ['冲调适宜指数', `${fi.toFixed(2)}`, !fiOk()],
    ['搅匀要求', '充分摇匀·手腕试温', false],
  ], bad ? '冲调不达标——按「水温回窗 / 配比回标称」的方向调整后复核。' : '冲调参数在窗口内——按说明搅匀并以手腕内侧试温后喂养。');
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
let thermoCanvas = null;
function drawThermoInit() {
  if (!thermoMesh) return;
  thermoCanvas = document.createElement('canvas');
  thermoCanvas.width = 512; thermoCanvas.height = 320;
  const tex = new THREE.CanvasTexture(thermoCanvas);
  thermoMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  thermoMesh.material.map.image = thermoCanvas;
  drawThermo();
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
  front: { pos: [0, 4.5, 18], tgt: [-1, 1.8, -1] },
  side: { pos: [24, 6, 6], tgt: [-1, 1.8, 0] },
  left: { pos: [-22, 6.5, 14], tgt: [-6, 1.5, 0] },
  right: { pos: [22, 6.5, 14], tgt: [4, 1.5, 0] },
  top: { pos: [-1, 18, 6], tgt: [-1, 1, 0] },
  near: { pos: [4, 3.5, 11], tgt: [0, 1.5, 0] },
  far: { pos: [26, 12, 30], tgt: [0, 2, 0] },
  'crib-near': { pos: [-4.5, 2.5, 2.5], tgt: [-8, 1, -1] },
  'feeder-near': { pos: [7.5, 2.4, 4], tgt: [5.3, 1.1, 0.5] },
  'thermo-near': { pos: [4.8, 3.4, -0.5], tgt: [2.5, 2.3, -5.2] },
  'touch-near': { pos: [-2.5, 2.6, 3], tgt: [0, 1.2, 0] },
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
  { q: '婴幼儿发展引导员的职业定义核心是？', opts: ['只负责喂养', '3 岁以下婴幼儿早期发展引导、日常生活照护并提供养育指导咨询', '医疗诊治', '家政保洁'], correct: 1, why: '职业定义原文：从事 3 岁以下婴幼儿早期发展引导、家庭日常生活照护，并对照护者提供养育指导或咨询服务——引导+照护双职能。' },
  { q: '「安全冲调」配方奶的三要素是？', opts: ['水温、配比、搅匀', '品牌、价格、包装', '奶瓶颜色、奶嘴大小、时间', '水量越多越好'], correct: 0, why: '标准技能「能指导配方奶喂养的照护者进行安全冲调」——水温（教学窗口 40~50℃）、配比按说明、充分搅匀（本页双滑块联动演示）。' },
  { q: '冲调水温过烫（>50℃）的主要问题是？', opts: ['溶解更快', '破坏奶粉营养成分且烫伤风险', '没有影响', '奶更香'], correct: 1, why: '教学口径：过烫破坏营养并增加烫伤风险，过凉则溶解不良——水温窗口是冲调适宜指数的惩罚项（本页联动演示）。' },
  { q: '体温 39.0℃（≥38.5）按分级处置应？', opts: ['继续观察不处理', '立即报告引导员并建议就医评估，勿自行用药', '只多盖被子', '自行喂退烧药'], correct: 1, why: '教学口径分级：≥38.5 高热=红级告警——报告+就医评估；自行用药超出照护者职责（本页体温分支演示）。' },
  { q: '睡眠环境要求中「仰卧位」的意义是？', opts: ['睡得更香', '降低婴儿窒息风险——床上还应无杂物、床垫不过软', '便于喂养', '促进翻身'], correct: 1, why: '标准知识「婴幼儿睡眠环境要求」「睡眠看护的要点」：仰卧位+床栏间距+床垫软硬+床上无杂物是睡眠安全组合（本页婴儿床章节）。' },
  { q: '婴儿抚触的注意事项是？', opts: ['力度越大越好', '室温适宜、手法轻柔、避开囟门', '饭后立即做', '时间越长越好'], correct: 1, why: '标准技能「能指导照护者进行婴儿抚触」——抚触的步骤与注意事项：环境适宜、手法轻柔、避开囟门与不适部位（本页抚触台章节）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '照护/冲调/消毒/体温处置四关都过了，婴幼儿照护的要点就算过关。' : '回看第 3/5 章，重点复习安全冲调联动与体温分级处置。'}</p></div>`;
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
  title: '育儿室总览与引导员职责',
  lesson: `<p>职业定义「在家庭及相关机构、活动场所，从事<b>3 岁以下婴幼儿早期发展引导、家庭日常生活照护</b>等工作，并对婴幼儿照护者提供养育指导或咨询服务」。</p><p>育儿室布局（培训场地要求：婴儿模型/喂养用具/卫生保健用品/图书玩具）：左侧婴儿床、中央抚触台、右侧冲调台+消毒锅、体温读数屏与冲调读数屏。点选部件查看说明。婴儿模型为抽象示意体。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['冲调水温', 'wt'], ['奶粉配比', 'rt'], ['适宜指数', 'fi'], ['体温', 'bt'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wt', `${P.wt.toFixed(0)} ℃`);
      hud.set('rt', `${P.ratio.toFixed(0)} 勺/60ml`);
      hud.set('fi', `${calcFI().toFixed(2)} ${fiOk() ? '✓' : '⚠'}`);
      hud.set('bt', `${P.bodyTemp.toFixed(1)} ℃（${{ normal: '正常', low: '低热', high: '高热', cold: '低体温' }[tempLevel()]}）`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 4.5, 18], tgt: [-1, 1.8, -1] },
});
CHAPTERS.push({
  title: '婴儿床与睡眠安全',
  lesson: `<p>标准知识「<b>婴幼儿睡眠环境要求</b>」「<b>睡眠看护的要点</b>」：床垫软硬适中、床栏间距合格、<b>仰卧位</b>入睡、床上无杂物——仰卧位是降低婴儿窒息风险的关键。</p><p>本页婴儿床演示床栏+床垫+仰卧婴儿示意体+毯子（远离头面部）——「能指导照护者安抚婴幼儿入睡」「做好睡眠过程看护」是睡眠照料指导技能。</p>`,
  mount(c) {
    const hud = hudCard([
      ['睡姿', 'ps'], ['床垫', 'mt'], ['床栏', 'br'], ['看护', 'wt2'],
    ]);
    c.appendChild(hud.el);
    hud.set('ps', '仰卧位 ✓');
    hud.set('mt', '软硬适中');
    hud.set('br', '间距合格');
    hud.set('wt2', '过程看护');
  },
  hud(c) { const h = hudCard([['睡眠', 'p'], ['看护', 'w']]); c.appendChild(h.el); h.set('p', '仰卧+无杂物'); h.set('w', '过程看护'); return h; },
  cam: { pos: [-4.5, 2.5, 2.5], tgt: [-8, 1, -1] },
});
CHAPTERS.push({
  title: '冲奶水温与配比联动（安全冲调）',
  lesson: `<p>标准技能「<b>能指导配方奶喂养的照护者进行安全冲调</b>」：水温窗口 <b>40~50℃</b>（教学口径）、配比按说明（标称 <b>2 勺/60ml</b>）、充分搅匀。</p><p><b>冲调适宜指数教学式</b>：FI = 1 − 0.4×|水温−45|/15 − 0.35×|配比−2|/2，≥0.70 合格。拖动水温/配比滑块观察奶瓶、读数与指数三方联动——喂养前手腕内侧试温。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '冲调水温', min: SPEC.wtMin, max: SPEC.wtMax, step: 1, value: P.wt, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ wt: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '奶粉配比', min: SPEC.rtMin, max: SPEC.rtMax, step: 0.5, value: P.ratio, unit: ' 勺/60ml', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ ratio: v }); this._sync(); } }));
    const hud = hudCard([
      ['水温', 'wt'], ['配比', 'rt'], ['适宜指数', 'fi'], ['判定', 'ok'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wt', `${P.wt.toFixed(0)} ℃（${P.wt >= SPEC.wtLo && P.wt <= SPEC.wtHi ? '窗口内 ✓' : '超窗 ⚠'}）`);
      hud.set('rt', `${P.ratio.toFixed(1)} 勺/60ml`);
      hud.set('fi', calcFI().toFixed(2));
      hud.set('ok', fiOk() ? '达标 ✓' : '不达标 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7.5, 2.4, 4], tgt: [5.3, 1.1, 0.5] },
});
CHAPTERS.push({
  title: '消毒锅与奶具卫生',
  lesson: `<p>培训场地要求的「日常卫生保健用品」：奶具每次使用后清洗、定期<b>蒸汽/沸水消毒</b>——婴幼儿免疫力弱，病从口入是照护大忌。</p><p>本页消毒锅演示蒸汽与完成指示灯：消毒完成待凉后组装，奶嘴/瓶身/盖逐件检查——「卫生」层级（便后清洁、更换尿布、奶具消毒）是日常照护的卫生基础。</p>`,
  mount(c) {
    const hud = hudCard([
      ['消毒方式', 'md'], ['指示灯', 'lp'], ['组装检查', 'ck'], ['频次', 'fq'],
    ]);
    c.appendChild(hud.el);
    hud.set('md', '蒸汽/沸水');
    hud.set('lp', '完成 ✓');
    hud.set('ck', '逐件检查');
    hud.set('fq', '按需定期');
  },
  hud(c) { const h = hudCard([['卫生', 'p'], ['消毒', 'd']]); c.appendChild(h.el); h.set('p', '奶具逐件'); h.set('d', '蒸汽消毒'); return h; },
  cam: { pos: [11.5, 2.8, 3], tgt: [9, 0.9, -1] },
});
CHAPTERS.push({
  title: '体温异常分级处置（双向）',
  lesson: `<p>体温分级处置（教学口径，儿科常识值，不替代医疗建议）：<b>36.5~37.3 正常</b>（绿）；<b>37.3~38.4 低热</b>（黄）提示物理降温+加密监测；<b>≥38.5 高热</b>（红）立即报告引导员并建议就医评估；<b><36.5 低体温</b>（蓝）保温复温。</p><p><b>双向演示</b>：注入高热 39.0℃ → 红色告警；恢复正常 36.8℃ → 清警回常规看护——照护者「及时识别、分级处置、不越权用药」。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '体温', min: 36.0, max: 40.0, step: 0.1, value: P.bodyTemp, unit: ' ℃', fmt: (v) => v.toFixed(1), onInput: (v) => { setBodyTemp(v); this._sync(); } }));
    c.appendChild(mkChips([['ok', '恢复正常'], ['fever', '注入高热 39.0℃']], tempLevel() === 'high' ? 'fever' : 'ok', (k) => { setBodyTemp(k === 'fever' ? 39.0 : 36.8); this._sync(); }));
    const hud = hudCard([
      ['体温', 'bt'], ['分级', 'lv'], ['状态灯', 'lp'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const lv = tempLevel();
      hud.set('bt', `${P.bodyTemp.toFixed(1)} ℃`);
      hud.set('lv', { normal: '正常 ✓', low: '低热 ⚠', high: '高热 ⚠⚠', cold: '低体温 ⚠' }[lv]);
      hud.set('lp', lv === 'high' ? '红' : lv === 'normal' ? '绿' : lv === 'cold' ? '蓝' : '黄');
      hud.set('act', { normal: '常规看护', low: '物理降温·加密监测', high: '报告引导员·建议就医', cold: '保温复温' }[lv]);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.8, 3.4, -0.5], tgt: [2.5, 2.3, -5.2] },
});
CHAPTERS.push({
  title: '抚触台与发育引导',
  lesson: `<p>标准技能「<b>能指导照护者进行婴儿抚触</b>」——抚触的步骤与注意事项：室温适宜（26~28℃ 教学口径）、手法轻柔、<b>避开囟门</b>、避开进食后即刻。</p><p>本页抚触台演示：软垫+婴儿示意体+毛巾卷。抚触之外，早期发展引导还包括亲子互动、图书玩具引导（玩具架）——「引导+照护」双职能在工位上的体现。</p>`,
  mount(c) {
    const hud = hudCard([
      ['室温', 'tp'], ['手法', 'hd'], ['囟门', 'fm'], ['时点', 'tm'],
    ]);
    c.appendChild(hud.el);
    hud.set('tp', '26~28℃ 适宜');
    hud.set('hd', '轻柔有序');
    hud.set('fm', '避开');
    hud.set('tm', '避开进食后');
  },
  hud(c) { const h = hudCard([['抚触', 'p'], ['引导', 'g']]); c.appendChild(h.el); h.set('p', '步骤+注意'); h.set('g', '亲子互动'); return h; },
  cam: { pos: [-2.5, 2.6, 3], tgt: [0, 1.2, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：职业定义、安全冲调、水温后果、高热处置、睡眠安全与抚触注意。六题全对，婴幼儿照护的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [0, 3, 0] },
});

function resetAll() {
  clearAlarm();
  P.wt = SPEC.wtNom;
  P.ratio = SPEC.rtNom;
  P.bodyTemp = 36.8;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'crib-near', 'feeder-near', 'thermo-near', 'touch-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.bodyTemp = 39.0; applyParams(); }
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

window.__gjInfantCare = {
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
  setBodyTemp,
  checkFI,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      wt: P.wt,
      ratio: P.ratio,
      fi: calcFI(),
      fiOk: fiOk(),
      bodyTemp: P.bodyTemp,
      level: tempLevel(),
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
  cribBuild();
  touchBuild();
  feederBuild();
  kettleBuild();
  potBuild();
  thermoBuild();
  toysBuild();
  panelBuild();
  drawScreenInit();
  drawThermoInit();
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
  window.__gjInfantCare.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-infant-care] boot failed:', err);
}
window.addEventListener('resize', onResize);
