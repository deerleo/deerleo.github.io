/* EduLab · 工匠学院 lab-gj-work-injury-prevention.js — 工伤预防三维互动实训（工伤预防咨询师方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为车间隐患排查现场重建）。
   培训依据：〈工伤预防咨询师〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（隐患排查/机械防护/临边防护/接地保护/消防通道/整改闭环/验收销号）为安全生产领域通用词。
   教学核心：车间隐患场景五处埋点（裸露啮合齿轮/拖地电缆/通道纸箱占用/接地断头/临边缺口）+
     正常对照区（防护罩齿轮/桥架线缆/畅通通道/接地完好/护栏齐全）五组对比 +
     隐患排查点选练习（命中绿标+清单勾选）+ 漏检演练分支双向（随机 1 处未整改 → 对应事故告警：
     卷夹/绊倒/疏散延误/触电/高坠）+ 整改闭环排序（识别→挂牌→整改→验收四步状态机：错序→整改流程告警；
     按序→闭环锁定清警）。
   教学参数：隐患整改率 0~100%（标称 60）→ 事故概率读数 = (100−整改率)×0.08 次/月；
     培训覆盖率 0~100%（标称 80）→ 隐患发现率 = min(100, 55+0.5×覆盖率)%（均为教学口径演示值）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|gear-near|cable-near|aisle-near|edge-near|sign-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  rateMin: 0, rateMax: 100, rateNom: 60,    // 隐患整改率 %（标称 60）
  trainMin: 0, trainMax: 100, trainNom: 80, // 培训覆盖率 %（标称 80）
};

const HAZ = [
  { key: 'gearBare', label: '裸露齿轮', accident: '卷夹伤害', fix: '恢复防护罩并联锁' },
  { key: 'cableDrag', label: '线缆拖地', accident: '绊倒摔伤', fix: '线缆过桥保护' },
  { key: 'cartons', label: '通道占用', accident: '疏散延误', fix: '清理通道恢复畅通' },
  { key: 'groundBroken', label: '接地断开', accident: '漏电触电', fix: '恢复接地连接' },
  { key: 'edgeGap', label: '临边缺口', accident: '高处坠落', fix: '补装临边护栏' },
];
const HAZ_BY_KEY = {};
HAZ.forEach((h) => { HAZ_BY_KEY[h.key] = h; });

const STEPS = ['识别', '挂牌', '整改', '验收'];
const P = { rate: SPEC.rateNom, train: SPEC.trainNom };
const state = { alarm: null, drillKey: null, locked: false };
const found = new Set();
const seq = { picks: [], wrong: false, done: false };

// 事故概率（教学式）：(100−整改率)×0.08 次/月
const calcAcc = () => +((100 - P.rate) * 0.08).toFixed(2);
// 隐患发现率（教学式）：min(100, 55+0.5×培训覆盖率) %
const calcFind = () => Math.min(100, Math.round(55 + 0.5 * P.train));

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 车间隐患场景。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0x93999e, 0.85, 0.05),
  zoneH: () => stdMat(0x9f6a5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x676e75, 0.9, 0.05),
  laneY: () => stdMat(0xd8b53a, 0.7, 0.05),
  laneG: () => stdMat(0x3f8f5e, 0.7, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  body: () => stdMat(0x3a6a8f, 0.55, 0.35),
  gear: () => stdMat(0x8a9098, 0.42, 0.75),
  guardY: () => new THREE.MeshStandardMaterial({ color: 0xd8b53a, roughness: 0.4, metalness: 0.2, transparent: true, opacity: 0.3 }),
  cable: () => stdMat(0x1d2126, 0.72, 0.1),
  carton: () => stdMat(0xb08a5a, 0.85, 0.02),
  cartonTop: () => stdMat(0x9a784c, 0.85, 0.02),
  grW: () => stdMat(0x3fae62, 0.6, 0.1),
  copper: () => stdMat(0xc98a4a, 0.4, 0.8),
  rail: () => stdMat(0xd8b53a, 0.5, 0.3),
  deck: () => stdMat(0x6a7580, 0.6, 0.5),
  boxBody: () => stdMat(0x7d8894, 0.5, 0.4),
  flash: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.5, transparent: true, opacity: 0.22, emissive: 0xd8453a, emissiveIntensity: 0.2 });
    m.userData.keepEmissive = true;
    return m;
  },
  fixG: () => stdMat(0x37c46f, 0.45, 0.1),
  pole: () => stdMat(0x2b3238, 0.55, 0.4),
  signFace: () => new THREE.MeshBasicMaterial({ color: 0xf2ead8 }),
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
  { key: 'gearBare', name: '裸露啮合齿轮（缺失防护罩）', anchor: [-10, 1.5, -3.4], desc: '隐患①：旋转啮合部位无防护罩——卷夹（绞入）伤害高发点；防护罩被违规拆除靠在机旁，排查应立即挂牌停机整改。' },
  { key: 'cableDrag', name: '拖地电缆（横穿通道）', anchor: [-4.6, 0.15, 1.6], desc: '隐患②：电缆从配电箱垂落拖地横穿通道——绊倒摔伤+绝缘破损漏电双重风险；规范做法是桥架敷设或过桥保护。' },
  { key: 'cartons', name: '占道纸箱堆（消防通道）', anchor: [-3, 0.8, 2.5], desc: '隐患③：纸箱堆占用消防通道——火灾等紧急情况下人员疏散与救援延误；通道必须全程畅通并划线管理。' },
  { key: 'groundBroken', name: '接地断头（未接地设备）', anchor: [-11.6, 0.3, 4.2], desc: '隐患④：接地线断裂悬空、设备未接地——漏电时外壳带电导致触电；接地连续性是电气检查必测项。' },
  { key: 'edgeGap', name: '临边缺口（无防护栏杆）', anchor: [-10, 3.2, 6.1], desc: '隐患⑤：高处平台临边 2 m 栏杆缺口——高处坠落风险；临边作业必须按高度设置双层护栏并验收。' },
  { key: 'gearGuarded', name: '防护罩齿轮（对照区·规范）', anchor: [4, 1.5, -3.4], desc: '对照：同型齿轮机加装透明防护罩联锁——啮合部位完全遮蔽，开启罩门即停机，是隐患①的整改目标态。' },
  { key: 'powerBox', name: '配电箱（隐患源）', anchor: [-0.9, 1.1, 4.8], desc: '配电箱是隐患②的源头：出线乱拉拖地——箱内回路应分类标识、出线经桥架或过桥规范敷设。' },
  { key: 'trayCtl', name: '电缆桥架（对照区·规范）', anchor: [6, 3, 0], desc: '对照：上方桥架集中敷设线缆，离地敷设不占用通道——与拖地电缆形成直接对比。' },
  { key: 'sign', name: '隐患整改牌', anchor: [-2.7, 1.4, 4.9], desc: '整改闭环的「挂牌」环节载体：记录隐患部位/责任人/整改期限/验收人——挂牌后才允许进入整改与验收销号。' },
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
machine.name = 'work-injury-prevention-shop';

let gearA = null, gearB = null, gearA2 = null, gearB2 = null;
let cartonsGroup = null;
const flashMeshes = {};
const fixGroups = {};

function mkGear(r, teeth, thick = 0.14) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, thick, 20), CM.gear());
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, thick + 0.06, 12), CM.steelD());
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const t = new THREE.Mesh(box(0.16, thick + 0.02, r * 0.24), CM.gear());
    t.position.set(Math.cos(a) * (r + r * 0.1), Math.sin(a) * (r + r * 0.1), 0);
    t.rotation.z = a;
    g.add(t);
  }
  return g;
}

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 19), CM.floor(), { p: [0, -0.12, 1], recv: true }));
  machine.add(mesh(box(12, 0.02, 17), CM.zoneH(), { p: [-8, 0.02, 1] }));
  machine.add(mesh(box(12, 0.02, 17), CM.zoneC(), { p: [8, 0.02, 1] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -8.2], recv: true }));
  // 消防通道划线（隐患侧黄色边线）+ 对照区绿色畅通带
  machine.add(mesh(box(0.16, 0.02, 17), CM.laneY(), { p: [-4.3, 0.03, 1] }));
  machine.add(mesh(box(0.16, 0.02, 17), CM.laneY(), { p: [-1.7, 0.03, 1] }));
  machine.add(mesh(box(2.2, 0.02, 17), CM.laneG(), { p: [6.4, 0.03, 1] }));
}

function gearSites(cx, withGuard, partKey) {
  const g = partGroup(machine, partKey);
  g.add(mesh(box(2.8, 0.9, 1.8), CM.body(), { p: [cx, 0.45, -4], cast: true, name: 'part-' + partKey }));
  g.add(mesh(box(0.5, 2.1, 0.5), CM.steelD(), { p: [cx, 1.85, -4.7] }));
  gearA = mkGear(0.55, 9);
  gearA.position.set(cx - 0.48, 1.5, -3.42);
  g.add(gearA);
  gearB = mkGear(0.38, 7);
  gearB.position.set(cx + 0.47, 1.5, -3.42);
  g.add(gearB);
  if (withGuard) {
    g.add(mesh(box(2.3, 1.5, 0.55), CM.guardY(), { p: [cx, 1.5, -3.35] }));
    g.add(mesh(box(2.3, 0.08, 0.62), CM.laneY(), { p: [cx, 0.78, -3.35] }));
    g.add(mesh(box(2.3, 0.08, 0.62), CM.laneY(), { p: [cx, 2.22, -3.35] }));
  }
  // 标记哪组齿轮由 stepAnim 驱动
  g.userData.isCtl = withGuard;
  return g;
}

let hazardGearSite = null, ctlGearSite = null;

function gearBuild() {
  hazardGearSite = gearSites(-10, false, 'gearBare');
  // 被拆除的防护罩斜靠在机旁（讲清「缺失」来龙去脉）
  hazardGearSite.add(mesh(box(1.9, 1.3, 0.08), CM.guardY(), { p: [-8.15, 0.85, -2.7], r: [0.38, 0.5, 0.18] }));
  const ga = gearA, gb = gearB;
  ctlGearSite = gearSites(4, true, 'gearGuarded');
  gearA2 = gearA; gearB2 = gearB;
  gearA = ga; gearB = gb;
}

function powerBoxBuild() {
  const g = partGroup(machine, 'powerBox');
  g.add(mesh(box(0.9, 0.26, 0.5), CM.steelD(), { p: [-0.9, 0.13, 4.8] }));
  g.add(mesh(box(1.0, 1.6, 0.5), CM.boxBody(), { p: [-0.9, 1.06, 4.8], cast: true, name: 'part-powerBox' }));
  g.add(mesh(box(0.86, 0.5, 0.06), CM.steel(), { p: [-0.9, 1.3, 5.06] }));
  g.add(mesh(box(0.2, 0.14, 0.04), CM.laneY(), { p: [-0.62, 0.62, 5.06] }));
}

function cableBuild() {
  const g = partGroup(machine, 'cableDrag');
  const pts = [[-0.9, 0.9, 4.55], [-1.9, 0.22, 3.6], [-3.2, 0.09, 2.6], [-5.5, 0.11, 1.2], [-7.6, 0.11, -0.8], [-9.4, 0.14, -2.6]];
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const tube = mesh(new THREE.TubeGeometry(curve, 40, 0.07, 8), CM.cable(), { name: 'part-cableDrag' });
  g.add(tube);
  // 拖地段的绝缘破损点（黑色胶布缠附示意）
  g.add(mesh(cyl(0.09, 0.09, 0.3, 10), CM.steelD(), { p: [-3.2, 0.1, 2.6], r: [Math.PI / 2, 0, 0] }));
}

function cartonBuild() {
  cartonsGroup = partGroup(machine, 'cartons');
  const spots = [
    [-3.42, 0.29, 2.15], [-3.42, 0.85, 2.15], [-2.62, 0.29, 2.9], [-2.62, 0.85, 2.9],
    [-3.0, 0.29, 2.52], [-3.05, 1.12, 2.5],
  ];
  spots.forEach(([x, y, z], i) => {
    cartonsGroup.add(mesh(box(0.74, 0.55, 0.55), i % 2 ? CM.carton() : CM.cartonTop(), { p: [x, y, z], r: [0, (i % 3) * 0.14 - 0.1, 0], cast: true, name: 'part-cartons' }));
  });
}

function groundSites(mx, busX, broken, partKey) {
  const g = partGroup(machine, partKey === '-' ? null : partKey);
  g.add(mesh(box(1.9, 1.5, 1.3), CM.body(), { p: [mx, 0.75, 4], cast: true, name: partKey === '-' ? undefined : 'part-' + partKey }));
  g.add(mesh(cyl(0.32, 0.32, 0.7, 14), CM.steelD(), { p: [mx + 0.5, 1.85, 4] }));
  g.add(mesh(box(1.1, 0.5, 0.9), CM.steel(), { p: [mx - 0.3, 1.62, 4] }));
  // 接地扁铁母排
  g.add(mesh(box(0.4, 0.5, 0.4), CM.steelD(), { p: [busX, 0.25, 4.2] }));
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 10), CM.copper());
  rod.position.set(busX, 0.62, 4.2);
  g.add(rod);
  // 接地线（黄绿）
  const endX = broken ? mx - 1.25 : busX + 0.12;
  const pts = [[mx - 0.95, 0.3, 4.2], [mx - 1.15, 0.18, 4.2], [endX, broken ? 0.1 : 0.14, 4.2]];
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const tube = mesh(new THREE.TubeGeometry(curve, 16, 0.055, 8), CM.grW());
  g.add(tube);
  if (broken) {
    // 断头铜丝散开
    g.add(mesh(cyl(0.03, 0.03, 0.22, 8), CM.copper(), { p: [endX - 0.08, 0.1, 4.2], r: [0, 0, 1.2] }));
    g.add(mesh(cyl(0.02, 0.02, 0.16, 8), CM.copper(), { p: [endX - 0.05, 0.14, 4.3], r: [0.9, 0, 0.4] }));
  } else {
    g.add(mesh(box(0.16, 0.12, 0.16), CM.grW(), { p: [busX + 0.1, 0.14, 4.2] }));
  }
  return g;
}

function groundBuild() {
  groundSites(-10, -12.4, true, 'groundBroken');
  groundSites(4, 6.4, false, '-');
}

function platformBuild() {
  // 隐患平台：临边缺口
  const g = partGroup(machine, 'edgeGap');
  g.add(mesh(box(7, 0.22, 3.0), CM.deck(), { p: [-9.5, 2.25, 7.6], cast: true, recv: true, name: 'part-edgeGap' }));
  for (const [x, z] of [[-12.8, 6.3], [-6.2, 6.3], [-12.8, 8.9], [-6.2, 8.9]]) {
    g.add(mesh(box(0.18, 2.14, 0.18), CM.steelD(), { p: [x, 1.07, z] }));
  }
  const railEdge = (x0, x1, z) => {
    const len = x1 - x0;
    const c = (x0 + x1) / 2;
    g.add(mesh(box(len, 0.07, 0.07), CM.rail(), { p: [c, 3.38, z], name: 'part-edgeGap' }));
    g.add(mesh(box(len, 0.06, 0.06), CM.rail(), { p: [c, 2.85, z] }));
  };
  railEdge(-13, -11, 6.1);   // 前沿左段
  railEdge(-9, -6, 6.1);     // 前沿右段（-11~-9 为缺口）
  railEdge(-13, -6, 9.1);    // 后沿完整
  const railEnd = (z0, z1, x) => {
    g.add(mesh(box(0.07, 0.07, z1 - z0), CM.rail(), { p: [x, 3.38, (z0 + z1) / 2], name: 'part-edgeGap' }));
    g.add(mesh(box(0.06, 0.06, z1 - z0), CM.rail(), { p: [x, 2.85, (z0 + z1) / 2] }));
  };
  railEnd(6.1, 9.1, -13); railEnd(6.1, 9.1, -6);
  // 中间立柱（防栏杆视觉悬空）
  const postH = (x, z) => g.add(mesh(box(0.07, 1.06, 0.07), CM.steelD(), { p: [x, 2.9, z] }));
  postH(-12, 6.1); postH(-8, 6.1); postH(-7, 6.1);
  postH(-12, 9.1); postH(-10.8, 9.1); postH(-9.6, 9.1); postH(-8.4, 9.1); postH(-7.2, 9.1);
  postH(-13, 7); postH(-13, 8.2); postH(-6, 7); postH(-6, 8.2);
  // 缺口两端立柱（护栏被拆后的残端）
  g.add(mesh(box(0.09, 1.15, 0.09), CM.steelD(), { p: [-11, 2.85, 6.1] }));
  g.add(mesh(box(0.09, 1.15, 0.09), CM.steelD(), { p: [-9, 2.85, 6.1] }));
  // 上平台钢梯
  for (let k = 0; k < 6; k++) {
    g.add(mesh(box(0.9, 0.38 * (k + 1), 0.4), CM.steelD(), { p: [-5.55, 0.19 * (k + 1), 6.4 + k * 0.42], cast: true }));
  }
  // 对照平台：护栏齐全
  const gc = partGroup(machine, null);
  gc.add(mesh(box(6, 0.22, 3.0), CM.deck(), { p: [10.2, 2.25, 7.6], cast: true, recv: true }));
  for (const [x, z] of [[7.4, 6.3], [13, 6.3], [7.4, 8.9], [13, 8.9]]) {
    gc.add(mesh(box(0.18, 2.14, 0.18), CM.steelD(), { p: [x, 1.07, z] }));
  }
  const railAll = (x0, x1, z) => {
    const c = (x0 + x1) / 2;
    gc.add(mesh(box(x1 - x0, 0.07, 0.07), CM.rail(), { p: [c, 3.38, z] }));
    gc.add(mesh(box(x1 - x0, 0.06, 0.06), CM.rail(), { p: [c, 2.85, z] }));
  };
  railAll(7.2, 13.2, 6.1); railAll(7.2, 13.2, 9.1);
  gc.add(mesh(box(0.07, 0.07, 3.0), CM.rail(), { p: [7.2, 3.38, 7.6] }));
  gc.add(mesh(box(0.07, 0.07, 3.0), CM.rail(), { p: [13.2, 3.38, 7.6] }));
  gc.add(mesh(box(0.06, 0.06, 3.0), CM.rail(), { p: [7.2, 2.85, 7.6] }));
  gc.add(mesh(box(0.06, 0.06, 3.0), CM.rail(), { p: [13.2, 2.85, 7.6] }));
  const postC = (x, z) => gc.add(mesh(box(0.07, 1.06, 0.07), CM.steelD(), { p: [x, 2.9, z] }));
  postC(8.4, 6.1); postC(9.6, 6.1); postC(10.8, 6.1); postC(12, 6.1);
  postC(8.4, 9.1); postC(9.6, 9.1); postC(10.8, 9.1); postC(12, 9.1);
  postC(7.2, 7); postC(7.2, 8.2); postC(13.2, 7); postC(13.2, 8.2);
  for (let k = 0; k < 6; k++) {
    gc.add(mesh(box(0.9, 0.38 * (k + 1), 0.4), CM.steelD(), { p: [6.55, 0.19 * (k + 1), 6.4 + k * 0.42] }));
  }
}

function trayBuild() {
  const g = partGroup(machine, 'trayCtl');
  g.add(mesh(box(9.5, 0.07, 0.55), CM.steelD(), { p: [6, 3.0, 0], cast: true, name: 'part-trayCtl' }));
  g.add(mesh(box(9.5, 0.16, 0.05), CM.rail(), { p: [6, 3.0, 0.3] }));
  g.add(mesh(box(9.5, 0.16, 0.05), CM.rail(), { p: [6, 3.0, -0.3] }));
  g.add(mesh(cyl(0.045, 0.045, 9.5, 8), CM.cable(), { p: [6, 3.06, 0.12], r: [0, 0, Math.PI / 2] }));
  g.add(mesh(cyl(0.045, 0.045, 9.5, 8), CM.cable(), { p: [6, 2.96, -0.1], r: [0, 0, Math.PI / 2] }));
  g.add(mesh(box(0.08, 3.0, 0.08), CM.steelD(), { p: [1.8, 1.5, 0] }));
  g.add(mesh(box(0.08, 3.0, 0.08), CM.steelD(), { p: [10.4, 1.5, 0] }));
}

function signBuild() {
  const g = partGroup(machine, 'sign');
  g.add(mesh(box(0.08, 1.6, 0.08), CM.pole(), { p: [-2.7, 0.8, 4.9] }));
  g.add(mesh(box(1.15, 0.78, 0.05), CM.pole(), { p: [-2.7, 1.5, 4.9], r: [0, -0.45, 0], cast: true, name: 'part-sign' }));
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 176;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#f2ead8'; ctx.fillRect(0, 0, 256, 176);
  ctx.strokeStyle = '#c23a2e'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, 240, 160);
  ctx.fillStyle = '#c23a2e'; ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('隐患整改牌', 128, 58);
  ctx.fillStyle = '#4a4438'; ctx.font = '24px sans-serif';
  ctx.fillText('部位 —— 责任人 ——', 128, 100);
  ctx.fillText('期限 —— 验收 ——', 128, 136);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.72), new THREE.MeshBasicMaterial({ map: tex }));
  face.position.set(-2.7 + Math.sin(-0.45) * 0.03, 1.5, 4.9 + Math.cos(-0.45) * 0.03);
  face.rotation.y = -0.45;
  g.add(face);
}

function flashFixBuild() {
  // 事故重现红色闪烁罩（按隐患位）
  const mkFlash = (key, w, h, d, pos) => {
    const m = mesh(box(w, h, d), CM.flash(), { p: pos });
    m.visible = false;
    flashMeshes[key] = m;
    machine.add(m);
  };
  mkFlash('gearBare', 2.4, 1.7, 0.6, [-10, 1.5, -3.3]);
  mkFlash('cableDrag', 3.6, 0.16, 1.3, [-3.2, 0.14, 2.6]);
  mkFlash('cartons', 2.0, 1.4, 1.7, [-3.02, 0.75, 2.5]);
  mkFlash('groundBroken', 1.9, 0.6, 1.0, [-11.4, 0.4, 4.2]);
  mkFlash('edgeGap', 2.3, 1.3, 0.34, [-10, 3.55, 6.1]);
  // 整改完成件（验收后显示）
  const mkFix = (key) => {
    const g = new THREE.Group();
    g.visible = false;
    fixGroups[key] = g;
    machine.add(g);
    return g;
  };
  const fGear = mkFix('gearBare');
  fGear.add(mesh(box(2.3, 1.5, 0.55), CM.guardY(), { p: [-10, 1.5, -3.35] }));
  fGear.add(mesh(box(2.3, 0.08, 0.62), CM.laneY(), { p: [-10, 0.78, -3.35] }));
  fGear.add(mesh(box(2.3, 0.08, 0.62), CM.laneY(), { p: [-10, 2.22, -3.35] }));
  const fCable = mkFix('cableDrag');
  fCable.add(mesh(box(3.4, 0.18, 1.15), CM.laneY(), { p: [-3.2, 0.12, 2.6] }));
  fCable.add(mesh(box(1.2, 0.06, 0.5), CM.fixG(), { p: [-3.2, 0.24, 2.6] }));
  const fCarton = mkFix('cartons');
  fCarton.add(mesh(box(2.5, 0.03, 2.3), CM.fixG(), { p: [-3, 0.035, 2.6] }));
  const fGround = mkFix('groundBroken');
  const c2 = new THREE.CatmullRomCurve3([new THREE.Vector3(-11.82, 0.1, 4.2), new THREE.Vector3(-12.1, 0.16, 4.2), new THREE.Vector3(-12.34, 0.2, 4.2)]);
  fGround.add(mesh(new THREE.TubeGeometry(c2, 10, 0.055, 8), CM.grW()));
  fGround.add(mesh(box(0.2, 0.18, 0.2), CM.fixG(), { p: [-12.34, 0.2, 4.2] }));
  const fRail = mkFix('edgeGap');
  fRail.add(mesh(box(2.0, 0.07, 0.07), CM.rail(), { p: [-10, 3.38, 6.1] }));
  fRail.add(mesh(box(2.0, 0.06, 0.06), CM.rail(), { p: [-10, 2.85, 6.1] }));
  fRail.add(mesh(box(0.09, 1.15, 0.09), CM.steelD(), { p: [-10.5, 2.85, 6.1] }));
  fRail.add(mesh(box(0.09, 1.15, 0.09), CM.steelD(), { p: [-9.5, 2.85, 6.1] }));
}
/* ============================== 状态与工艺动态 ============================== */

let flashT = 0;

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  hudRefresh();
}

function stepAnim(dt) {
  // 两组齿轮持续旋转（隐患/对照）
  if (hazardGearSite) { gearA.rotation.z += dt * 0.9; gearB.rotation.z -= dt * 1.35; }
  if (ctlGearSite) { gearA2.rotation.z += dt * 0.9; gearB2.rotation.z -= dt * 1.35; }
  // 漏检隐患红色闪烁
  flashT += dt;
  for (const key in flashMeshes) {
    const m = flashMeshes[key];
    const active = state.drillKey === key;
    m.visible = active;
    m.material.emissiveIntensity = active ? 1.1 + Math.sin(flashT * 8) * 0.9 : 0.2;
  }
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 隐患点选排查：命中 → 绿标 + 清单勾选 */
function pickHazard(key) {
  if (!HAZ_BY_KEY[key] || found.has(key)) return;
  found.add(key);
  const h = HAZ_BY_KEY[key];
  toast(`✓ 排查命中「${h.label}」：${h.accident}风险——已列入隐患清单（${found.size}/${HAZ.length}）`, 'ok', 3400);
  if (found.size === HAZ.length) toast('五处隐患全部命中：进入漏检演练与整改闭环排序', 'ok', 3800);
  applyParams();
}

function resetHits() {
  found.clear();
  toast('排查清单已清空，重新点选隐患部件', '', 2600);
  applyParams();
}

/* 漏检演练：随机 1 处隐患未整改 → 对应事故重现（双向分支·告警侧） */
function drillStart() {
  const h = HAZ[Math.floor(Math.random() * HAZ.length)];
  state.drillKey = h.key;
  setAlarm(`事故告警（漏检重现）：「${h.label}」未整改——发生${h.accident}事故，立即停机处置并启动整改闭环`);
  applyParams();
}

function drillClear() {
  if (!state.drillKey) return;
  state.drillKey = null;
  if (!seq.done) clearAlarm();
  toast('演练复位：隐患重现已暂停（整改闭环仍需完成）', '', 2800);
  applyParams();
}

/* 整改闭环排序状态机：识别→挂牌→整改→验收（双向分支·闭环侧） */
function seqPick(i) {
  if (seq.done) return;
  if (seq.picks.includes(i)) return;
  const expect = seq.picks.length;
  if (i !== expect) {
    seq.wrong = true;
    setAlarm(`整改流程告警：第 ${expect + 1} 步应为「${STEPS[expect]}」，实际点了「${STEPS[i]}」——错序/漏项即流程违规（正确顺序：${STEPS.join('→')}）`);
    applyParams();
    return;
  }
  seq.picks.push(i);
  seq.wrong = false;
  if (seq.picks.length === 4) {
    seq.done = true;
    state.locked = true;
    clearAlarm();
    state.drillKey = null;
    const fixKey = Object.keys(fixGroups);
    fixKey.forEach((k) => { fixGroups[k].visible = (k === 'cartons') ? false : true; });
    if (fixGroups.cartons && cartonsGroup) cartonsGroup.visible = false;
    toast('✓ 整改闭环完成：识别→挂牌→整改→验收，全部隐患整改销号、告警清零锁定', 'ok', 4200);
  }
  applyParams();
}

function seqReset() {
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  state.locked = false;
  clearAlarm();
  Object.keys(fixGroups).forEach((k) => { fixGroups[k].visible = false; });
  if (cartonsGroup) cartonsGroup.visible = true;
  toast('整改闭环练习已重置', '', 2400);
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('工伤预防复核（教学口径）', [
    ['隐患整改率', `${P.rate.toFixed(0)} %`, P.rate < 40],
    ['事故概率', `${calcAcc().toFixed(2)} 次/月`, calcAcc() > 4],
    ['培训覆盖率', `${P.train.toFixed(0)} %`, P.train < 60],
    ['隐患发现率', `${calcFind()} %`, calcFind() < 80],
    ['排查命中', `${found.size}/${HAZ.length} 处`, found.size < HAZ.length],
    ['闭环排序', `${seq.picks.length}/4（${seq.picks.map((i) => STEPS[i]).join('→') || '未开始'}）`, seq.wrong],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', bad],
  ], bad ? '存在事故/流程告警——先停机处置，再按「识别→挂牌→整改→验收」完成闭环后销号。' : '读数与流程正常——按周期复查隐患清单，动态更新整改台账。');
}

function resetAll() {
  clearAlarm();
  state.drillKey = null;
  state.locked = false;
  P.rate = SPEC.rateNom;
  P.train = SPEC.trainNom;
  found.clear();
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  Object.keys(fixGroups).forEach((k) => { fixGroups[k].visible = false; });
  if (cartonsGroup) cartonsGroup.visible = true;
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
  front: { pos: [0, 6.5, 24], tgt: [0, 2, 0] },
  side: { pos: [24, 6, 8], tgt: [0, 2, 0] },
  left: { pos: [-24, 7, 10], tgt: [-6, 1.8, 0] },
  right: { pos: [24, 7, 10], tgt: [6, 2, 0] },
  top: { pos: [0, 24, 6], tgt: [0, 0.8, 0] },
  near: { pos: [-4.6, 5.2, 8.6], tgt: [-8.5, 1.0, -1.6] },
  far: { pos: [26, 14, 30], tgt: [0, 2, 0] },
  'gear-near': { pos: [-6.6, 2.8, 1.2], tgt: [-10.2, 1.4, -3.6] },
  'cable-near': { pos: [-1.6, 2.6, 9], tgt: [-5.6, 0.4, 2.2] },
  'aisle-near': { pos: [-3, 3.2, 9.4], tgt: [-3, 0.7, 2] },
  'edge-near': { pos: [-3.8, 4.8, 0.6], tgt: [-9.8, 2.6, 7.4] },
  'sign-near': { pos: [1.6, 2.2, 8], tgt: [-0.6, 1.4, 5.2] },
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
  { q: '工伤预防咨询师的工作定位是？', opts: ['负责工伤事故理赔定损', '事前识别评估作业场所隐患、提出整改建议并跟踪闭环销号', '只做安全考试出题', '代替员工操作设备'], correct: 1, why: '工伤预防强调「事前」：隐患识别→评估→整改建议→跟踪验收是咨询师主线，本页排查/演练/闭环三段即其工作缩影。' },
  { q: '缺失防护罩的旋转齿轮最可能直接导致？', opts: ['噪声性耳聋', '卷夹（绞入）伤害', '视力下降', '粉尘过敏'], correct: 1, why: '旋转啮合部位是机械伤害高发点：手套、衣袖一旦被啮合卷入即造成卷夹伤害——防护罩+联锁是硬要求（本页隐患①）。' },
  { q: '消防通道被纸箱占用最主要的风险是？', opts: ['通道不好看', '紧急情况下人员疏散与救援延误', '纸箱受潮', '占用库存'], correct: 1, why: '通道的生命线属性在紧急时刻兑现：占用即延误疏散与救援（本页隐患③对应「疏散延误」事故类型）。' },
  { q: '按本页教学式，整改率 60% 时事故概率读数是？', opts: ['8.00 次/月', '3.20 次/月', '6.00 次/月', '0.80 次/月'], correct: 1, why: '教学式：事故概率 = (100−60)×0.08 = 3.20 次/月（页面注明教学口径演示值）。' },
  { q: '隐患整改闭环的正确顺序是？', opts: ['整改→识别→验收→挂牌', '识别→挂牌→整改→验收', '挂牌→整改→识别→验收', '验收→整改→挂牌→识别'], correct: 1, why: '闭环四步：先识别定级，再挂牌（部位/责任人/期限），整改实施后验收销号——错序即流程违规（本页排序状态机）。' },
  { q: '设备接地线断开的直接风险是？', opts: ['设备变慢', '漏电时外壳带电导致触电', '耗电增加', '指示灯变暗'], correct: 1, why: '接地是漏电故障时电流的安全通路：断开后外壳电压可能升至危险值（本页隐患④对应「漏电触电」）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '隐患排查/漏检分支/闭环排序/体系读数四关都过了，工伤预防的要点就算过关。' : '回看第 3/4/6 章，重点复查隐患命中清单与事故概率联动。'}</p></div>`;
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
  title: '岗位认知与车间总览',
  lesson: `<p>〈工伤预防咨询师〉（2025 年第七批新职业）：面向生产经营单位做<b>事前</b>隐患排查、风险评估与整改跟踪，核心产出是「隐患清单+整改闭环」。</p><p>车间布局：左半区为<b>隐患区</b>（五处埋点），右半区为<b>对照区</b>（五组规范态对比）；黄色划线为消防通道，绿色带为对照畅通通道。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['整改率', 'rt'], ['事故概率', 'ac'], ['发现率', 'fd'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('rt', `${P.rate.toFixed(0)} %`);
      hud.set('ac', `${calcAcc().toFixed(2)} 次/月`);
      hud.set('fd', `${calcFind()} %`);
      hud.set('al', state.alarm ? '红灯 ⚠' : '绿灯 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 6.5, 24], tgt: [0, 2, 0] },
});
CHAPTERS.push({
  title: '隐患源认知（五类埋点）',
  lesson: `<p>五类典型隐患与对应事故类型：<b>裸露齿轮→卷夹</b>、<b>拖地电缆→绊倒/漏电</b>、<b>通道占用→疏散延误</b>、<b>接地断开→触电</b>、<b>临边缺口→高坠</b>。</p><p>排查方法：先看「防护是否缺失」，再看「环境是否被占用」，最后查「保护回路是否完整」——右侧对照区给出每一处的规范态，排查时逐项比对。</p>`,
  mount(c) {
    const hud = hudCard([
      ['机械防护', 'm'], ['电气保护', 'e'], ['作业环境', 'v'], ['高处防护', 'f'],
    ]);
    c.appendChild(hud.el);
    hud.set('m', '防护罩+联锁');
    hud.set('e', '接地+桥架');
    hud.set('v', '通道畅通');
    hud.set('f', '双层护栏');
  },
  hud(c) { const h = hudCard([['隐患区', 'z'], ['对照区', 'c']]); c.appendChild(h.el); h.set('z', '西侧五处埋点'); h.set('c', '东侧规范态'); return h; },
  cam: { pos: [-3.4, 4.2, 7], tgt: [-8.5, 1.2, -0.6] },
});
CHAPTERS.push({
  title: '点选排查练习',
  lesson: `<p>点击左侧隐患区的<b>五个隐患部件</b>完成排查：命中后部件绿标、清单勾选。<b>五处全部命中</b>才能进入漏检演练与闭环排序。</p><p>排查口径：不是「看到设备就打勾」，而是对每处给出「隐患类别+可能事故+整改方向」——点选后的说明卡即按此口径撰写。</p>`,
  mount(c) {
    c.appendChild(mkHint('在 3D 场景点选五处隐患部件（齿轮/电缆/纸箱/接地/临边）'));
    c.appendChild(mkWideBtn('重新排查（清空命中）', () => { resetHits(); this._sync(); }));
    const hud = hudCard([
      ['裸露齿轮', 'gearBare'], ['拖地电缆', 'cableDrag'], ['通道占用', 'cartons'], ['接地断开', 'groundBroken'], ['临边缺口', 'edgeGap'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      HAZ.forEach((h) => hud.set(h.key, found.has(h.key) ? '✓ 已命中' : '— 未发现'));
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-4, 4.6, 8], tgt: [-7, 1.2, 0] },
});
CHAPTERS.push({
  title: '漏检事故重现（分支·双向）',
  lesson: `<p><b>漏检演练</b>：随机 1 处隐患按「未整改」推演——对应位置红色闪烁并触发事故告警（卷夹/绊倒/疏散延误/触电/高坠按位置五选一）。</p><p><b>双向反馈</b>：演练触发 → 事故告警（警示侧）；完成第 5 章整改闭环排序 → 清警锁定（整改侧）。「漏检的代价是事故，闭环的收益是销号」。</p>`,
  mount(c) {
    c.appendChild(mkHint('演练会随机抽取 1 处隐患做事故重现', true));
    c.appendChild(mkWideBtn('漏检演练（随机 1 处未整改）', () => { drillStart(); this._sync(); }, true));
    c.appendChild(mkWideBtn('演练复位', () => { drillClear(); this._sync(); }));
    c.appendChild(mkWideBtn('工伤预防复核', () => checkEval(), true));
    const hud = hudCard([
      ['演练隐患', 'dk'], ['事故类型', 'ac2'], ['告警', 'al'], ['闭环', 'lk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dk', state.drillKey ? HAZ_BY_KEY[state.drillKey].label : '未演练');
      hud.set('ac2', state.drillKey ? HAZ_BY_KEY[state.drillKey].accident : '—');
      hud.set('al', state.alarm ? '红灯 ⚠' : '绿灯 ✓');
      hud.set('lk', state.locked ? '已锁定 ✓' : '未闭环');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-6.6, 2.8, 1.2], tgt: [-10.2, 1.4, -3.6] },
});
CHAPTERS.push({
  title: '整改闭环排序（分支·双向）',
  lesson: `<p>整改闭环四步状态机：<b>识别 → 挂牌 → 整改 → 验收</b>。挂牌即登记「部位/责任人/期限」，验收合格才允许销号。</p><p><b>双向反馈</b>：错序点选 → 「整改流程告警」（流程违规）；按序完成 → 闭环锁定、告警清零、隐患区显示整改完成件（防护罩/过桥/畅通标/接地带/护栏）。若演练告警在挂，闭环完成即清警。</p>`,
  mount(c) {
    c.appendChild(mkChips(STEPS.map((t, i) => [String(i), `${i + 1} ${t}`]), '', (k) => { seqPick(+k); this._sync(); }));
    c.appendChild(mkWideBtn('重置排序练习', () => { seqReset(); this._sync(); }));
    c.appendChild(mkWideBtn('工伤预防复核', () => checkEval(), true));
    const hud = hudCard([
      ['排序进度', 'sq'], ['当前步骤', 'cs'], ['告警', 'al'], ['锁定', 'lk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sq', `${seq.picks.length}/4（${seq.picks.map((i) => STEPS[i]).join('→') || '未开始'}）`);
      hud.set('cs', seq.done ? '已销号' : STEPS[seq.picks.length]);
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
      hud.set('lk', state.locked ? '闭环锁定 ✓' : '练习中');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 6, 20], tgt: [0, 1.8, 0] },
});
CHAPTERS.push({
  title: '工伤预防体系与读数联动',
  lesson: `<p>两条体系读数（教学口径）：<b>事故概率 = (100−整改率)×0.08</b> 次/月——整改率越低，存量隐患推高事故概率；<b>隐患发现率 = min(100, 55+0.5×培训覆盖率)</b>——培训覆盖决定员工自主发现隐患的能力。</p><p>咨询师的角色是把两条曲线一起推高：整改清存量、培训控增量，事故概率读数随整改率下滑即为体系见效。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '隐患整改率', min: SPEC.rateMin, max: SPEC.rateMax, step: 5, value: P.rate, unit: ' %', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ rate: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '培训覆盖率', min: SPEC.trainMin, max: SPEC.trainMax, step: 5, value: P.train, unit: ' %', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ train: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('工伤预防复核', () => checkEval(), true));
    const hud = hudCard([
      ['整改率', 'rt'], ['事故概率', 'ac'], ['覆盖率', 'tr'], ['发现率', 'fd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('rt', `${P.rate.toFixed(0)} %`);
      hud.set('ac', `${calcAcc().toFixed(2)} 次/月`);
      hud.set('tr', `${P.train.toFixed(0)} %`);
      hud.set('fd', `${calcFind()} %`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 8, 26], tgt: [0, 2, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：岗位定位、卷夹风险、通道占用、事故概率计算、闭环顺序与接地风险。六题全对，工伤预防的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 20], tgt: [0, 3, 0] },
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
    const key = 'edulab-gjwip-acc-' + acc.dataset.acc;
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


/* 点选钩子：命中的隐患部件联动排查清单（在共享拾取逻辑之后包装 setPicked） */
const _gjwipSetPickedBase = setPicked;
setPicked = function (key) {
  _gjwipSetPickedBase(key);
  if (key && HAZ_BY_KEY[key]) pickHazard(key);
};
/* ============================== still 截图协议 ============================== */

function applyStill() {
  if (!STILL) return;
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'gear-near', 'cable-near', 'aisle-near', 'edge-near', 'sign-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { state.drillKey = 'gearBare'; setAlarm('事故告警（漏检重现）：「裸露齿轮」未整改——发生卷夹伤害事故，立即停机处置并启动整改闭环'); }
    if (i === 4) { seqPick(0); seqPick(1); }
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

window.__gjWorkInjuryPrevention = {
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
  pickHazard,
  resetHits,
  drillStart,
  drillClear,
  seqPick,
  seqReset,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      rate: P.rate,
      train: P.train,
      acc: calcAcc(),
      find: calcFind(),
      foundCount: found.size,
      found: [...found],
      drillKey: state.drillKey,
      picks: seq.picks.slice(),
      done: seq.done,
      wrong: seq.wrong,
      locked: state.locked,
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
  gearBuild();
  powerBoxBuild();
  cableBuild();
  cartonBuild();
  groundBuild();
  platformBuild();
  trayBuild();
  signBuild();
  flashFixBuild();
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
  window.__gjWorkInjuryPrevention.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-work-injury-prevention] boot failed:', err);
}

window.addEventListener('resize', onResize);
