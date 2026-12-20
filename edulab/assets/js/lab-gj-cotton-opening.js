/* EduLab · 工匠学院 lab-gj-cotton-opening.js — 棉纺开清棉（联合机）三维互动实训（开清棉工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 mto 精简骨架上整编，场景为开清棉联合机线重建）。
   培训依据：《开清棉工国家职业技能标准》（2025 年版·试行）职业编码 6-04-01-01（人社厅发〔2025〕35 号颁布）。
     职业定义「操作抓棉、开棉、清棉、成卷等设备，混棉和去杂除疵，将不同规格的源棉制成棉卷和纤维生条的人员」；
     知识点对应「棉卷生产操作」「棉卷质量要求」「停车机台清洁」层级与设备名（抓棉机/混开棉机/清棉机/成卷机），
     不编造条目号；打手速度/尘棒隔距参数联动与金属异物探测停机分支为行业通用工艺与安全联锁的教学口径（页面注明）。
   教学核心：开清棉联合机线（抓棉机→输棉管道→混开棉机（豪猪打手）→金属探测门→成卷机）+
     打手速度/尘棒隔距 → 开清质量指数联动（教学式：FQ = 1 − 0.2×|打手−800|/400 − 0.25×|隔距−8|/4，≥0.70 合格）+
     金属异物探测 → 紧急停车分支（双向冒烟断言：探测停机告警 / 排除异物恢复清警）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|picker-near|mixer-near|beater-near|detector-near|lap-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  beatMin: 400, beatMax: 1200, beatNom: 800, beatHi: 1000, // 豪猪打手速度 r/min
  gapMin: 4, gapMax: 12, gapNom: 8,                        // 打手-尘棒隔距 mm
  fqOk: 0.70,                                              // 开清质量指数合格线
};

const P = { beat: SPEC.beatNom, gap: SPEC.gapNom, metal: false, run: true };

// 开清质量指数（教学式）：FQ = 1 − 0.2×|打手−800|/400 − 0.25×|隔距−8|/4
const calcFQ = () => Math.max(0, +(1 - 0.2 * Math.abs(P.beat - 800) / 400 - 0.25 * Math.abs(P.gap - 8) / 4).toFixed(2));
const fqOk = () => calcFQ() >= SPEC.fqOk;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 开清棉线。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  shell: () => stdMat(0x3d6a8f, 0.5, 0.4),
  hatch: () => stdMat(0x27343d, 0.6, 0.3),
  cotton: () => stdMat(0xf2f0ea, 0.95, 0.0),
  bale: () => stdMat(0xd9d4c5, 0.85, 0.05),
  tagG: () => stdMat(0x3fbf6f, 0.5, 0.1),
  tagR: () => stdMat(0xd8453a, 0.5, 0.1),
  duct: () => new THREE.MeshStandardMaterial({ color: 0xcfd8dd, roughness: 0.4, metalness: 0.2, transparent: true, opacity: 0.32, side: THREE.DoubleSide }),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampG: () => stdMat(0x37c46f, 0.4, 0), lampY: () => stdMat(0xd8b53a, 0.4, 0), lampR: () => stdMat(0xd8453a, 0.4, 0),
  lampShade: () => stdMat(0x3a4249, 0.55, 0.4),
  lampWarm: () => new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc878, emissiveIntensity: 1.6 }),
  spike: () => stdMat(0x8d949b, 0.3, 0.9),
  dustBar: () => stdMat(0x6a7278, 0.55, 0.6),
  lapRoll: () => stdMat(0x44505a, 0.5, 0.5),
  panelBody: () => stdMat(0x2b3238, 0.6, 0.3),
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
  { key: 'picker', name: '抓棉机', anchor: [-16, 2.2, 0], desc: '联合机首机：抓棉抓臂自棉包堆逐层抓取源棉——「操作抓棉…设备」；抓取均匀是混棉配比的前提。' },
  { key: 'duct', name: '输棉管道', anchor: [-12, 3.4, 0], desc: '气流输棉管道：抓取的棉块经管道风送至下一机组（半透明示意为可视化需要）。' },
  { key: 'mixer', name: '混开棉机', anchor: [-8, 2.2, 0], desc: '标准培训设备「混开棉机」：混棉配比+初步开松除杂——多仓混棉保证不同规格源棉均匀混合。' },
  { key: 'beater', name: '豪猪打手（开松辊）', anchor: [-8, 1.7, 0], desc: '开棉核心件：盘式钉辊高速回转打击棉块实现开松——打手速度决定开松强度（本页打手速度联动）。' },
  { key: 'dust', name: '尘棒隔距（除尘栅）', anchor: [-8, 0.9, 0], desc: '打手下方尘棒栅：杂质自棒间落下除杂——打手-尘棒隔距影响除杂与纤维损伤的平衡（本页隔距联动）。' },
  { key: 'detector', name: '金属探测门', anchor: [-2, 2.2, 0], desc: '行业通用安全联锁：棉流含金属异物时探测门报警并紧急停车——防止硬物入机打坏针布/打火（本页分支演示）。' },
  { key: 'lap', name: '成卷机与棉卷', anchor: [6, 2.4, 0], desc: '标准培训设备「成卷机」：清棉后纤维成卷——「能连续生产棉卷」「棉卷质量要求」即成品均匀度与成型质量（本页成卷演示）。' },
  { key: 'web', name: '棉层（棉流）', anchor: [0, 1.3, 0], desc: '棉流/棉层（半透白带示意）：自抓棉经管道、开松、除杂到成卷的连续物料流。' },
  { key: 'panel', name: '中控屏', anchor: [-5, 7.6, -6], desc: '线体中控屏：打手速度、隔距与开清质量指数实时读数（教学演示面板）。' },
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
machine.name = 'cotton-opening-line';

let beaterRoll = null;      // 豪猪打手滚筒（旋转）
let gapPointer = null;      // 隔距指针
let detectorLamp = null;    // 探测状态灯
let webMesh = null;         // 棉层带
let lapRollA = null, lapRollB = null;
let screenMesh = null;

function floorBuild() {
  machine.add(mesh(box(46, 0.24, 24), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(5, 0.02, 10), CM.zoneA(), { p: [-16, 0.02, 0] }));
  machine.add(mesh(box(6, 0.02, 10), CM.zoneB(), { p: [-8, 0.02, 0] }));
  machine.add(mesh(box(3, 0.02, 10), CM.zoneC(), { p: [-2, 0.02, 0] }));
  machine.add(mesh(box(8, 0.02, 10), CM.zoneA(), { p: [6, 0.02, 0] }));
  machine.add(mesh(box(46, 7, 0.4), CM.wall(), { p: [0, 3.5, -8], recv: true }));
  for (const x of [-20, -6, 8, 20]) machine.add(mesh(cyl(0.16, 0.16, 7, 12), CM.steelD(), { p: [x, 3.5, -7.4] }));
}

function pickerBuild() {
  const g = partGroup(machine, 'picker');
  // 棉包堆（3 个打包盒）
  g.add(mesh(box(1.6, 1.2, 1.2), CM.bale(), { p: [-17.5, 0.6, 1.2], cast: true, name: 'part-picker' }));
  g.add(mesh(box(1.4, 1.0, 1.1), CM.bale(), { p: [-16.2, 0.5, 2.0], cast: true }));
  g.add(mesh(box(1.5, 1.1, 1.0), CM.bale(), { p: [-16.8, 0.55, -1.4], cast: true }));
  // 抓臂立柱+悬臂+抓棉滚筒（带齿）
  g.add(mesh(cyl(0.14, 0.14, 3.4, 10), CM.steelD(), { p: [-15.2, 1.7, 0] }));
  g.add(mesh(box(2.6, 0.24, 0.5), CM.steelD(), { p: [-16.6, 3.3, 0], cast: true }));
  const arm = new THREE.Group();
  arm.add(mesh(cyl(0.34, 0.34, 1.1, 14), CM.lapRoll(), { r: [Math.PI / 2, 0, 0], p: [0, 0, 0] }));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    arm.add(mesh(box(0.07, 0.16, 0.07), CM.spike(), { p: [Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36], r: [a, 0, 0] }));
  }
  arm.position.set(-16.6, 2.85, 0);
  g.add(arm);
}

function ductBuild() {
  const g = partGroup(machine, 'duct');
  const tube = mesh(new THREE.CylinderGeometry(0.55, 0.55, 5.2, 16, 1, true), CM.duct(), { p: [-12.3, 3.4, 0], r: [0, 0, Math.PI / 2], name: 'part-duct' });
  g.add(tube);
  g.add(mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.4, 16, 1, true), CM.duct(), { p: [-10.2, 2.6, 0], r: [0, 0, Math.PI / 3.4] }));
}

function beaterDisk(z) {
  const d = new THREE.Group();
  d.add(mesh(cyl(0.62, 0.62, 0.06, 18), CM.lapRoll(), { r: [Math.PI / 2, 0, 0] }));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    d.add(mesh(box(0.07, 0.22, 0.07), CM.spike(), { p: [Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5] }));
  }
  d.position.set(0, 0, z);
  return d;
}

function mixerBuild() {
  const g = partGroup(machine, 'mixer');
  g.add(mesh(box(3.2, 2.6, 2.6), CM.shell(), { p: [-8, 1.3, 0], cast: true, name: 'part-mixer' }));
  g.add(mesh(box(3.2, 0.5, 2.6), CM.steelD(), { p: [-8, 2.85, 0] }));
  // 豪猪打手：轴 + 多钉盘
  const bg = new THREE.Group();
  bg.name = 'part-beater';
  bg.add(mesh(cyl(0.1, 0.1, 2.2, 10), CM.steel(), { r: [Math.PI / 2, 0, 0] }));
  for (const z of [-0.85, -0.425, 0, 0.425, 0.85]) bg.add(beaterDisk(z));
  bg.position.set(-8, 1.7, 0);
  g.add(bg);
  beaterRoll = bg;
  // 尘棒栅（下方弧形 6 根尘棒）
  const dg = new THREE.Group();
  dg.name = 'part-dust';
  for (let i = 0; i < 6; i++) {
    const a = -0.9 + i * 0.36;
    dg.add(mesh(box(0.08, 0.5, 2.0), CM.dustBar(), { p: [Math.cos(a) * 1.05 - 8, 0.9 + Math.sin(a) * 0.4, 0], r: [a, 0, 0] }));
  }
  g.add(dg);
  // 隔距指示尺（竖尺+指针）
  g.add(mesh(box(0.08, 1.6, 0.2), CM.steel(), { p: [-6.2, 1.4, 1.5] }));
  gapPointer = mesh(box(0.5, 0.07, 0.1), CM.tagR(), { p: [-6.0, 1.4, 1.5] });
  g.add(gapPointer);
}

function detectorBuild() {
  const g = partGroup(machine, 'detector');
  g.add(mesh(cyl(0.12, 0.12, 3.0, 10), CM.steelD(), { p: [-2, 1.5, -1.6] }));
  g.add(mesh(cyl(0.12, 0.12, 3.0, 10), CM.steelD(), { p: [-2, 1.5, 1.6] }));
  g.add(mesh(box(0.3, 0.8, 3.5), CM.steelD(), { p: [-2, 3.2, 0] }));
  // 感应面板（半透）
  g.add(mesh(box(0.06, 1.6, 3.0), CM.duct(), { p: [-2, 1.6, 0] }));
  detectorLamp = mesh(cyl(0.17, 0.17, 0.34, 12), CM.lampG(), { p: [-2, 3.8, 0], name: 'part-detector' });
  g.add(detectorLamp);
}

function lapBuild() {
  const g = partGroup(machine, 'lap');
  // 机架+给棉罗拉（两压辊）
  g.add(mesh(box(3.4, 1.6, 2.4), CM.shell(), { p: [6, 0.8, 0], cast: true, name: 'part-lap' }));
  lapRollA = mesh(cyl(0.4, 0.4, 2.0, 16), CM.lapRoll(), { r: [Math.PI / 2, 0, 0], p: [5.3, 1.9, 0] });
  lapRollB = mesh(cyl(0.4, 0.4, 2.0, 16), CM.lapRoll(), { r: [Math.PI / 2, 0, 0], p: [6.5, 1.9, 0] });
  g.add(lapRollA, lapRollB);
  // 尘笼网面辊
  g.add(mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.9, 18, 1, true), CM.duct(), { r: [Math.PI / 2, 0, 0], p: [6.9, 3.3, 0] }));
  // 棉卷（大卷筒 + 卷杆）
  const lapGrp = new THREE.Group();
  lapGrp.add(mesh(cyl(0.85, 0.85, 1.7, 20), CM.cotton(), { r: [Math.PI / 2, 0, 0], cast: true }));
  lapGrp.add(mesh(cyl(0.05, 0.05, 2.0, 8), CM.steel(), { r: [Math.PI / 2, 0, 0] }));
  lapGrp.position.set(7.0, 4.85, 0);
  g.add(lapGrp);
}

function webBuild() {
  webMesh = mesh(box(20, 0.16, 1.3), CM.cotton(), { p: [-6, 1.25, 0], name: 'part-web' });
  webMesh.material = new THREE.MeshStandardMaterial({ color: 0xf5f2ec, roughness: 0.95, metalness: 0, transparent: true, opacity: 0.85 });
  machine.add(webMesh);
}

function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(4.6, 2.4, 0.16), CM.panelBody(), { p: [-5, 7.4, -6.4], cast: true, name: 'part-panel' }));
  screenMesh = mesh(box(4.0, 1.9, 0.06), CM.screenFace(), { p: [-5, 7.4, -6.28] });
  g.add(screenMesh);
}

/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  if (screenMesh) drawScreen();
  // 隔距指针：隔距越大指针越低（可视标尺）
  if (gapPointer) gapPointer.position.y = 2.0 - (P.gap - SPEC.gapMin) / (SPEC.gapMax - SPEC.gapMin) * 1.3;
  // 探测灯：金属态红，正常绿
  if (detectorLamp) detectorLamp.material = P.metal ? CM.lampR() : CM.lampG();
  // 打手/罗拉停转：金属停机态
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d1a14'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8b8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`打手速度 ${P.beat.toFixed(0)} r/min`, 40, 90);
  ctx.fillText(`尘棒隔距 ${P.gap.toFixed(1)} mm`, 40, 160);
  const fq = calcFQ();
  ctx.fillStyle = fqOk() ? '#4ad07e' : '#e0b34a';
  ctx.fillText(`开清质量指数 ${fq.toFixed(2)} ${fqOk() ? '✓' : '⚠'}`, 40, 240);
  ctx.fillStyle = P.metal ? '#ff6b57' : P.run ? '#3a8f5f' : '#e0b34a';
  ctx.font = 'bold 36px sans-serif';
  ctx.fillText(P.metal ? '金属异物：紧急停车' : P.run ? '联合机运行中' : '停机', 40, 310);
  screenMesh.material.map.needsUpdate = true;
}

function stepLine(dt) {
  // 打手/罗拉转速随打手速度（停机态停转）
  if (beaterRoll && P.run && !P.metal) beaterRoll.rotation.z += (P.beat / 800) * dt * 3.2;
  if (lapRollA && P.run && !P.metal) { lapRollA.rotation.z += dt * 1.6; lapRollB.rotation.z -= dt * 1.6; }
  // 棉层推进（微动可视）
  if (webMesh && P.run && !P.metal) webMesh.position.x = -6 + Math.sin(performance.now() * 0.0004) * 0.12;
}

function metalDetect() {
  if (P.metal) return;
  P.metal = true;
  setAlarm('金属异物探测告警：棉流检出金属硬物——联合机紧急停车，排除异物并检查针布后方可重启');
  applyParams();
}

function metalClear() {
  if (!P.metal) return;
  P.metal = false; P.run = true;
  clearAlarm();
  toast('✓ 异物已排除：打手与尘棒检查无损伤，联合机恢复运行', 'ok', 3200);
  applyParams();
}

function checkFQ() {
  const fq = calcFQ();
  const bad = !fqOk();
  showEval('开清质量复核（教学口径）', [
    ['打手速度', `${P.beat.toFixed(0)} r/min（标称 800，≤${SPEC.beatHi} 为宜）`, P.beat > SPEC.beatHi],
    ['尘棒隔距', `${P.gap.toFixed(1)} mm（标称 ${SPEC.gapNom}）`, Math.abs(P.gap - SPEC.gapNom) > 3],
    ['开清质量指数', `${fq.toFixed(2)}`, !fqOk()],
    ['金属探测', P.metal ? '报警（停车中）' : '正常', P.metal],
  ], bad ? '开清质量不达标——按「打手过快降速 / 隔距偏移回调」的方向调整后复核。' : '开清质量在窗口内——棉卷成型与均匀度有保障。');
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

function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepLine(dtv);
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
  front: { pos: [2, 8, 30], tgt: [-2, 3.5, 0] },
  side: { pos: [34, 8, 8], tgt: [-2, 3.5, 0] },
  left: { pos: [-30, 9, 16], tgt: [-8, 3, 0] },
  right: { pos: [30, 9, 16], tgt: [2, 3, 0] },
  top: { pos: [-2, 28, 8], tgt: [-2, 2, 0] },
  near: { pos: [8, 6, 16], tgt: [-2, 3, 0] },
  far: { pos: [34, 16, 42], tgt: [-2, 3.5, 0] },
  'picker-near': { pos: [-11.5, 4.5, 8.5], tgt: [-16.5, 2, 0] },
  'mixer-near': { pos: [-3, 5, 7], tgt: [-8, 2, 0] },
  'beater-near': { pos: [-4.2, 3.2, 4.6], tgt: [-8, 1.7, 0] },
  'detector-near': { pos: [2.5, 4.5, 7], tgt: [-2, 2.6, 0] },
  'lap-near': { pos: [11, 5.5, 8.5], tgt: [6.5, 3, 0] },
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
  { q: '开清棉联合机的正确工艺链顺序是？', opts: ['成卷→开棉→抓棉', '抓棉→输棉混棉→开松除杂→成卷', '开松→抓棉→混棉→成卷', '成卷→混棉→开松→抓棉'], correct: 1, why: '职业定义链：抓棉机逐层抓取→管道风送混棉→豪猪打手开松、尘棒除杂→成卷机制成棉卷——顺序不可倒置。' },
  { q: '豪猪打手速度过高的主要风险是？', opts: ['开松更好没有风险', '纤维损伤与杂质碎裂增多，开清质量指数下降', '棉卷变重', '除尘更干净'], correct: 1, why: '教学式 FQ 对超速有惩罚项——打击过强损伤纤维、大杂碎裂成小杂更难除（本页打手速度联动演示）。' },
  { q: '打手-尘棒隔距的工艺作用是？', opts: ['只是装配尺寸', '控制除杂强度与纤维损失——隔距偏移即开清质量下降', '决定机器外形', '与质量无关'], correct: 1, why: '尘棒间落杂靠隔距控制：隔距不当则除杂不足或纤维流失（本页隔距滑块与指针联动演示）。' },
  { q: '金属异物探测器报警后的正确处置是？', opts: ['继续运行观察', '紧急停车——排除异物并检查打手/针布无损伤后恢复', '调低灵敏度继续生产', '只清理棉卷'], correct: 1, why: '金属硬物入机会打坏针布甚至打火——行业标准安全联锁即紧急停车（本页分支演示：排除+检查+恢复）。' },
  { q: '「棉卷质量要求」最直接的指标是？', opts: ['棉卷颜色', '棉卷均匀度（厚薄均匀）与成型质量', '棉卷重量越大越好', '卷绕速度'], correct: 1, why: '标准技能层级「棉卷生产操作」「棉卷质量要求」——厚薄不匀是常见不合格项（本页成卷与均匀度章节）。' },
  { q: '抓棉机抓取不均匀对后续工序的影响是？', opts: ['没有影响', '混棉配比失衡——后续开松除杂与棉卷均匀度都受影响', '只影响抓棉机寿命', '棉卷变白'], correct: 1, why: '抓棉是混棉配比的起点——逐层均匀抓取才能保证不同规格源棉按比例混合（联合机工艺链首环）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '设备链/参数联动/安全分支/质量检验四关都过了，开清棉的工艺与质量要点就算过关。' : '回看第 2/3/4/5 章，重点复习打手隔距联动与金属探测分支。'}</p></div>`;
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
  title: '开清棉总览与联合机工艺链',
  lesson: `<p>职业定义「操作<b>抓棉、开棉、清棉、成卷</b>等设备，混棉和去杂除疵，将不同规格的源棉制成<b>棉卷</b>和纤维生条」。一条开清棉线：<b>抓棉机 → 输棉管道 → 混开棉机（豪猪打手+尘棒）→ 金属探测门 → 成卷机</b>。</p><p>本页为联合机线示意：棉包堆自抓棉开始，棉流（半透白带）经管道、开松、探测、成卷为棉卷。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['打手速度', 'bt'], ['尘棒隔距', 'gp'], ['质量指数', 'fq'], ['运行', 'rn'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('bt', `${P.beat.toFixed(0)} r/min`);
      hud.set('gp', `${P.gap.toFixed(1)} mm`);
      hud.set('fq', `${calcFQ().toFixed(2)} ${fqOk() ? '✓' : '⚠'}`);
      hud.set('rn', P.metal ? '探测停车 ⚠' : P.run ? '运行中 ✓' : '停机');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 8, 30], tgt: [-2, 3.5, 0] },
});
CHAPTERS.push({
  title: '抓棉机与混棉配比',
  lesson: `<p>抓棉机自<b>棉包堆</b>逐层抓取源棉，经输棉管道风送至混开棉机——多包配棉使不同规格源棉均匀混合。抓取均匀是配比准确的前提：抓臂行程与下降量决定层取均匀性。</p><p>「操作抓棉…设备混棉」是职业功能首环——后续开松、除杂、成卷的质量都以均匀喂入为基础。</p>`,
  mount(c) {
    const hud = hudCard([
      ['棉包配比', 'mx'], ['抓臂行程', 'st'], ['层取均匀', 'un'], ['管道风送', 'du'],
    ]);
    c.appendChild(hud.el);
    hud.set('mx', '多包按比例');
    hud.set('st', '全程往复');
    hud.set('un', '逐层等量');
    hud.set('du', '气流连续');
  },
  hud(c) { const h = hudCard([['抓棉', 'p'], ['混棉', 'm']]); c.appendChild(h.el); h.set('p', '逐层抓取'); h.set('m', '多包配比'); return h; },
  cam: { pos: [-11.5, 4.5, 8.5], tgt: [-16.5, 2, 0] },
});
CHAPTERS.push({
  title: '豪猪打手开松（打手速度联动）',
  lesson: `<p><b>豪猪打手</b>（盘式钉辊）高速回转打击棉块实现开松——打手速度标称 <b>800 r/min</b>，超过 1000 即纤维损伤与杂质碎裂风险上升。</p><p><b>开清质量指数教学式</b>：FQ = 1 − 0.2×|打手−800|/400 − 0.25×|隔距−8|/4，≥0.70 合格。拖动打手速度滑块观察打手转速、质量指数与中控屏三方联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '打手速度', min: SPEC.beatMin, max: SPEC.beatMax, step: 20, value: P.beat, unit: ' r/min', fmt: (v) => v.toFixed(0), onInput: (v) => { P.beat = v; applyParams(); this._sync(); } }));
    const hud = hudCard([
      ['打手速度', 'bt'], ['上限', 'hi'], ['质量指数', 'fq'], ['开松强度', 'op'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('bt', `${P.beat.toFixed(0)} r/min`);
      hud.set('hi', P.beat > SPEC.beatHi ? '超速 ⚠' : `≤${SPEC.beatHi} ✓`);
      hud.set('fq', calcFQ().toFixed(2));
      hud.set('op', P.beat > 1000 ? '过强伤纤 ⚠' : P.beat < 600 ? '不足' : '适宜');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-4.2, 3.2, 4.6], tgt: [-8, 1.7, 0] },
});
CHAPTERS.push({
  title: '尘棒隔距与除杂',
  lesson: `<p>打手下方<b>尘棒栅</b>：杂质自棒间落下、纤维被气流带走——<b>打手-尘棒隔距</b>标称 <b>8 mm</b>：隔距小除杂强但易嵌纤维，隔距大除杂弱。隔距偏移是棉卷含杂与均匀度恶化的常见根源。</p><p>拖动隔距滑块观察指示尺指针、质量指数联动——「隔距偏移回调」与「打手过快降速」是本页复核的两大调整方向。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '尘棒隔距', min: SPEC.gapMin, max: SPEC.gapMax, step: 0.5, value: P.gap, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { P.gap = v; applyParams(); this._sync(); } }));
    const hud = hudCard([
      ['隔距', 'gp'], ['标称', 'no'], ['质量指数', 'fq'], ['除杂倾向', 'dz'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('gp', `${P.gap.toFixed(1)} mm`);
      hud.set('no', `${SPEC.gapNom.toFixed(0)} mm`);
      hud.set('fq', calcFQ().toFixed(2));
      hud.set('dz', P.gap < 7 ? '强除杂（防嵌纤）' : P.gap > 9 ? '弱除杂' : '适宜');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3, 5, 7], tgt: [-8, 2, 0] },
});
CHAPTERS.push({
  title: '金属探测与停车分支（双向）',
  lesson: `<p>棉流中的<b>金属异物</b>（打包皮带扣、断针等）一旦入机会打坏打手与针布甚至打火——行业通用安全联锁：<b>探测报警→紧急停车</b>。</p><p><b>双向演示</b>：注入金属异物 → 探测门红灯+联合机急停+告警；排除异物并检查后重启 → 恢复运行清警。「先检查后重启」是硬规矩。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '运行（常态）'], ['fail', '注入金属异物']], P.metal ? 'fail' : 'ok', (k) => { k === 'fail' ? metalDetect() : metalClear(); this._sync(); }));
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('排除异物并重启', () => { metalClear(); this._sync(); }, true));
    c.appendChild(row);
    c.appendChild(mkWideBtn('开清质量复核', () => checkFQ(), true));
    const hud = hudCard([
      ['探测态', 'dt'], ['运行态', 'rn'], ['打手', 'bt'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dt', P.metal ? '报警 ⚠' : '正常 ✓');
      hud.set('rn', P.metal ? '急停' : '运行');
      hud.set('bt', P.metal ? '停转' : `${P.beat.toFixed(0)} r/min`);
      hud.set('act', P.metal ? '排除+检查后重启' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.5, 7, 10.5], tgt: [-3.5, 3.8, -1] },
});
CHAPTERS.push({
  title: '成卷与棉卷均匀度',
  lesson: `<p>清棉后纤维经尘笼凝聚、罗拉加压<b>成卷</b>——「能连续生产棉卷」与<b>「棉卷质量要求」</b>是标准技能层级：厚薄均匀是棉卷合格的核心，厚薄不匀是常见不合格项（对应高级层级「识别棉卷厚薄不匀」）。</p><p>本页成卷机演示罗拉压辊+棉卷卷绕——开清参数在窗口内是均匀度的基础（复核弹层收口）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('开清质量复核', () => checkFQ(), true));
    const hud = hudCard([
      ['棉卷成型', 'fm'], ['均匀度', 'un'], ['质量指数', 'fq'], ['探测态', 'dt'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fm', P.metal ? '停车' : '卷绕中');
      hud.set('un', fqOk() ? '均匀 ✓' : '波动 ⚠');
      hud.set('fq', `${calcFQ().toFixed(2)} ${fqOk() ? '✓' : '⚠'}`);
      hud.set('dt', P.metal ? '报警 ⚠' : '正常');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [11, 5.5, 8.5], tgt: [6.5, 3, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：工艺链顺序、打手速度风险、隔距作用、金属探测处置、棉卷质量与抓棉配比。六题全对，开清棉的工艺与质量要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [-2, 4, 0] },
});

function resetAll() {
  clearAlarm();
  P.beat = SPEC.beatNom;
  P.gap = SPEC.gapNom;
  P.metal = false;
  P.run = true;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'picker-near', 'mixer-near', 'beater-near', 'detector-near', 'lap-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { metalDetect(); }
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
  stepLine(0.001);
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
  stepLine(STILL ? 0 : dt);
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjCottonOpening = {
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
  setLine(o) { Object.assign(P, o); applyParams(); },
  metalDetect,
  metalClear,
  checkFQ,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      beat: P.beat,
      gap: P.gap,
      fq: calcFQ(),
      fqOk: fqOk(),
      metal: P.metal,
      run: P.run,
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
  pickerBuild();
  ductBuild();
  mixerBuild();
  detectorBuild();
  lapBuild();
  webBuild();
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
  window.__gjCottonOpening.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cotton-opening] boot failed:', err);
}
window.addEventListener('resize', onResize);
