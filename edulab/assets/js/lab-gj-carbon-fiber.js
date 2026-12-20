/* EduLab · 工匠学院 lab-gj-carbon-fiber.js — 碳纤维制品成型三维互动实训（碳纤维制品成型制作工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为铺层工位+热压罐固化车间重建）。
   培训依据：〈碳纤维制品成型制作工〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（碳布/预浸料/铺层/真空袋/热压罐固化/孔隙率/分层缺陷/脱模检测）为复合材料成型行业通用词；
     页面读数为教学口径演示值（工艺窗口按热压罐工艺常识简化，非真实构件工艺卡）。
   教学核心：铺层工位（翼型模具/碳布卷架×3/预浸料逐层铺贴动画/真空袋半透明膜包覆）+ 热压罐剖视（卧式罐体/罐门/内部模具车）+
     教学式联动：孔隙率 = max(0, 2.6 − 0.018×真空度 − 0.04×|固化温度−180|)（%；窗口外触发分层缺陷告警）+
     强度指数 = 层数×0.9 − 孔隙率×2 + 铺层顺序排序状态机（0°/45°/90°/0° 四步：错序 → 铺层顺序告警；按序 → 锁定）。
   教学参数：真空度 60~100 kPa（标称 95）、固化温度 150~210℃（标称 180）、铺层层数 3~8 层（标称 6）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|mold-near|rolls-near|bag-near|kiln-near|gauge-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  vacMin: 60, vacMax: 100, vacNom: 95,   // 真空度 kPa（标称 95）
  tMin: 150, tMax: 210, tNom: 180,       // 固化温度 ℃（标称 180）
  plyMin: 3, plyMax: 8, plyNom: 6,       // 铺层层数（标称 6）
};

const STEPS = ['0°', '45°', '90°', '0°'];
const P = { vac: SPEC.vacNom, t: SPEC.tNom, plies: SPEC.plyNom, stage: 'layup', cure: false };
const state = { alarm: null, poroAlarm: false };
const seq = { picks: [], wrong: false, done: false };

// 孔隙率（教学式，%）：max(0, 2.6 − 0.018×真空度 − 0.04×|固化温度−180|)
const calcPoro = () => Math.max(0, +(2.6 - 0.018 * P.vac - 0.04 * Math.abs(P.t - 180)).toFixed(2));
// 强度指数（教学式）：层数×0.9 − 孔隙率×2
const calcStrength = () => +(P.plies * 0.9 - calcPoro() * 2).toFixed(2);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 铺层与热压罐工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0x8f959b, 0.85, 0.05),
  wall: () => stdMat(0x6d747c, 0.9, 0.05),
  zone: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  body: () => stdMat(0x3a6a8f, 0.55, 0.35),
  bodyD: () => stdMat(0x2b3238, 0.55, 0.4),
  mold: () => stdMat(0x9aa4ae, 0.35, 0.75),
  stand: () => stdMat(0x46525e, 0.6, 0.3),
  carbon: () => new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.42, metalness: 0.5 }),
  ply: () => new THREE.MeshStandardMaterial({ color: 0x33373d, roughness: 0.5, metalness: 0.35 }),
  film: () => new THREE.MeshStandardMaterial({ color: 0x8fd0e8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.24 }),
  tape: () => stdMat(0xd8a53a, 0.7, 0.05),
  kiln: () => stdMat(0x7d8894, 0.5, 0.45),
  heatGlow: () => new THREE.MeshStandardMaterial({ color: 0xd85a2a, emissive: 0xa83a10, emissiveIntensity: 0.25, roughness: 0.5 }),
  fan: () => stdMat(0x2b3238, 0.55, 0.4),
  gaugeFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  flash: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.5, transparent: true, opacity: 0.22, emissive: 0xd8453a, emissiveIntensity: 0.2 });
    m.userData.keepEmissive = true;
    return m;
  },
  needle: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x7a1608, emissiveIntensity: 0.7 });
    m.userData.keepEmissive = true;
    return m;
  },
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
  { key: 'mold', name: '翼型模具（铺层模）', anchor: [-4.5, 1.2, 1.5], desc: '曲面模具决定制品外形：铺层前须清模+脱模剂——本页为翼型样板模，铺层/真空袋/固化都在它上面发生。' },
  { key: 'rolls', name: '碳布卷架（碳布×3）', anchor: [-10, 1.2, -5], desc: '碳纤维布卷按规格分层架存：干碳布配套树脂工艺，预浸料已含树脂须低温存储——取卷先核对规格牌。' },
  { key: 'prepreg', name: '预浸料铺层', anchor: [-4.5, 1.3, 1.5], desc: '预浸料逐层贴模：按铺层指令控制角度与层数，逐层辊压排气——错序/多序都会造成角度偏差与性能损失。' },
  { key: 'bag', name: '真空袋（半透明膜包覆）', anchor: [-4.5, 1.5, 1.5], desc: '真空袋把铺层密封：抽真空以负压压实层间并导出挥发分——真空度直接进入孔隙率公式（漏气即报废）。' },
  { key: 'kiln', name: '热压罐（剖视）', anchor: [7.5, 1.6, -3], desc: '热压罐固化：温度+压力共同驱动树脂交联固化并压实层间——剖视可见罐内模具车与加热 glow。' },
  { key: 'door', name: '罐门', anchor: [10.3, 1.5, -3], desc: '罐门快开结构：关门锁紧→抽真空→进压进温——开门前必须确认罐内压力泄零，门即是安全件。' },
  { key: 'cart', name: '模具车（罐内轨道车）', anchor: [7.5, 0.7, -3], desc: '模具车沿罐内轨道进出：工件连同模具一起进罐固化——装车要紧固，防固化过程位移。' },
  { key: 'gauge', name: '缺陷探伤仪', anchor: [9.4, 1, 0.9], desc: '脱模后探伤：超声/敲击检测分层与孔隙——孔隙率超 1.5% 即触发分层缺陷告警（本页读数联动）。' },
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
machine.name = 'carbon-fiber-workshop';

let airfoilGeo = null;
const plyMeshes = [];
let rollerMesh = null;
let bagGroup = null;
let needleMesh = null;
let moldFlash = null;
let kilnGlow = null;
let fanMesh = null;
let gaugeMesh = null;
let layT = 0;

function floorBuild() {
  machine.add(mesh(box(26, 0.24, 16), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(9, 0.02, 6), CM.zone(), { p: [-4.5, 0.02, 1.5] }));
  machine.add(mesh(box(8, 0.02, 6), CM.zoneB(), { p: [7.5, 0.02, -3] }));
  machine.add(mesh(box(26, 6, 0.4), CM.wall(), { p: [0, 3, -8.2], recv: true }));
}

function mkAirfoil() {
  const sh = new THREE.Shape();
  sh.moveTo(2.6, 0.02);
  sh.quadraticCurveTo(1.6, 0.27, 0.6, 0.22);
  sh.quadraticCurveTo(0.12, 0.16, 0.06, 0.08);
  sh.quadraticCurveTo(0.12, 0.02, 0.6, -0.05);
  sh.quadraticCurveTo(1.7, -0.11, 2.6, 0.02);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 3.0, bevelEnabled: false, curveSegments: 16 });
  geo.translate(-1.3, -0.06, -1.5);
  return geo;
}

function moldBuild() {
  airfoilGeo = mkAirfoil();
  const g = partGroup(machine, 'mold');
  // 支架
  for (const [x, z] of [[-6.1, 0.3], [-2.9, 0.3], [-6.1, 2.7], [-2.9, 2.7]]) {
    g.add(mesh(box(0.16, 0.95, 0.16), CM.stand(), { p: [x, 0.48, z], name: 'part-mold' }));
  }
  g.add(mesh(box(3.6, 0.1, 2.8), CM.stand(), { p: [-4.5, 0.98, 1.5], name: 'part-mold' }));
  const mold = mesh(airfoilGeo, CM.mold(), { p: [-4.5, 1.1, 1.5], r: [0, 0, -0.05], cast: true, name: 'part-mold' });
  g.add(mold);
  // 预浸料铺层（6 层薄壳，逐层显现）
  const pl = partGroup(machine, 'prepreg');
  const plyMats = [CM.ply(), new THREE.MeshStandardMaterial({ color: 0x3f444b, roughness: 0.5, metalness: 0.35 })];
  for (let i = 0; i < 6; i++) {
    const m = mesh(airfoilGeo, plyMats[i % 2], { p: [-4.5, 1.115 + i * 0.016, 1.5], r: [0, 0, -0.05], s: [1.006 + i * 0.004, 1.1 + i * 0.012, 1.004] });
    m.visible = false;
    plyMeshes.push(m);
    pl.add(m);
  }
  // 铺层辊（沿展向滚动动画）
  rollerMesh = new THREE.Group();
  rollerMesh.add(mesh(cyl(0.09, 0.09, 0.5, 12), CM.tape(), { r: [Math.PI / 2, 0, 0] }));
  rollerMesh.add(mesh(box(0.06, 0.3, 0.06), CM.steelD(), { p: [0, 0.22, 0] }));
  rollerMesh.position.set(-4.5, 1.32, 1.5);
  pl.add(rollerMesh);
  // 角度偏差指针（错序告警）
  needleMesh = mesh(box(1.5, 0.03, 0.03), CM.needle(), { p: [-4.5, 1.42, 1.5], r: [0, 0.5, 0] });
  needleMesh.visible = false;
  pl.add(needleMesh);
  // 错序红色闪烁罩
  moldFlash = mesh(airfoilGeo, CM.flash(), { p: [-4.5, 1.32, 1.5], r: [0, 0, -0.05], s: [1.01, 1.6, 1.01] });
  moldFlash.visible = false;
  machine.add(moldFlash);
}

function rollsBuild() {
  const g = partGroup(machine, 'rolls');
  for (const dx of [-0.9, 0.9]) {
    g.add(mesh(box(0.12, 2.0, 0.5), CM.stand(), { p: [-10 + dx, 1.0, -5], cast: true, name: 'part-rolls' }));
  }
  g.add(mesh(box(1.9, 0.1, 0.1), CM.stand(), { p: [-10, 1.95, -5] }));
  for (let i = 0; i < 3; i++) {
    const roll = mesh(cyl(0.34, 0.34, 1.55, 18), CM.carbon(), { p: [-10, 0.72 + i * 0.58, -5], r: [0, 0, Math.PI / 2], cast: true, name: 'part-rolls' });
    g.add(roll);
    g.add(mesh(cyl(0.1, 0.1, 1.6, 10), CM.steelD(), { p: [-10, 0.72 + i * 0.58, -5], r: [0, 0, Math.PI / 2] }));
    g.add(mesh(box(0.05, 0.34, 0.4), CM.tape(), { p: [-9.2, 0.72 + i * 0.58, -5] }));
  }
  g.add(mesh(box(1.2, 0.9, 0.8), CM.steelD(), { p: [-11.6, 0.45, -4.6] }));
}

function bagBuild() {
  bagGroup = new THREE.Group();
  const film = mesh(airfoilGeo, CM.film(), { p: [-4.5, 1.14, 1.5], r: [0, 0, -0.05], s: [1.06, 2.6, 1.05] });
  bagGroup.add(film);
  // 密封胶条（四周）
  bagGroup.add(mesh(box(0.1, 0.05, 3.3), CM.tape(), { p: [-4.5 + 1.5, 1.14, 1.5] }));
  bagGroup.add(mesh(box(0.1, 0.05, 3.3), CM.tape(), { p: [-4.5 - 1.5, 1.14, 1.5] }));
  // 抽气嘴 + 管
  bagGroup.add(mesh(cyl(0.05, 0.05, 0.3, 10), CM.steelD(), { p: [-3.6, 1.62, 1.5] }));
  const tubePts = [new THREE.Vector3(-3.6, 1.75, 1.5), new THREE.Vector3(-3.2, 1.4, 2.6), new THREE.Vector3(-3.0, 0.35, 3.6)];
  const tubeCurve = new THREE.CatmullRomCurve3(tubePts);
  bagGroup.add(mesh(new THREE.TubeGeometry(tubeCurve, 16, 0.05, 8), CM.steelD()));
  bagGroup.add(mesh(box(0.8, 0.7, 0.7), CM.bodyD(), { p: [-2.9, 0.35, 4.2] }));
  bagGroup.visible = false;
  machine.add(bagGroup);
}

function kilnBuild() {
  const g = partGroup(machine, 'kiln');
  // 卧式罐体（剖视：开口朝 +z）
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.55, 5.2, 28, 1, true, Math.PI * 0.12, Math.PI * 1.76),
    new THREE.MeshStandardMaterial({ color: 0x7d8894, roughness: 0.5, metalness: 0.45, side: THREE.DoubleSide })
  );
  shell.rotation.z = Math.PI / 2; // 缺口居中于 θ=0，转轴后开口朝 +z（前）
  shell.position.set(7.5, 1.55, -3);
  shell.castShadow = true;
  shell.name = 'part-kiln';
  g.add(shell);
  // 端环
  for (const x of [4.95, 10.05]) {
    const ring = mesh(new THREE.TorusGeometry(1.55, 0.09, 10, 32), CM.steelD(), { p: [x, 1.55, -3], r: [0, Math.PI / 2, 0] });
    g.add(ring);
  }
  // 罐内轨道 + 模具车
  g.add(mesh(box(5.0, 0.08, 0.14), CM.steelD(), { p: [7.5, 0.52, -3.28] }));
  g.add(mesh(box(5.0, 0.08, 0.14), CM.steelD(), { p: [7.5, 0.52, -2.72] }));
  const c = partGroup(machine, 'cart');
  c.add(mesh(box(2.6, 0.16, 1.3), CM.steelD(), { p: [7.5, 0.66, -3], cast: true, name: 'part-cart' }));
  for (const [dx, dz] of [[-1.1, -0.24], [1.1, -0.24], [-1.1, 0.24], [1.1, 0.24]]) {
    c.add(mesh(cyl(0.12, 0.12, 0.08, 12), CM.bodyD(), { p: [7.5 + dx, 0.56, -3 + dz], r: [0, 0, Math.PI / 2] }));
  }
  c.add(mesh(box(1.6, 0.5, 1.0), CM.stand(), { p: [7.5, 0.98, -3], cast: true, name: 'part-cart' }));
  const cartMold = mesh(airfoilGeo, CM.mold(), { p: [7.5, 1.3, -3], s: [0.8, 1.2, 0.8], name: 'part-cart' });
  c.add(cartMold);
  // 罐内加热 glow（固化时点亮）
  kilnGlow = mesh(box(4.4, 0.5, 0.3), CM.heatGlow(), { p: [7.5, 0.9, -4.1] });
  g.add(kilnGlow);
  g.add(mesh(box(4.4, 0.06, 0.06), CM.bodyD(), { p: [7.5, 2.6, -3] }));
  fanMesh = mesh(cyl(0.5, 0.5, 0.1, 14), CM.fan(), { p: [5.1, 2.2, -3], r: [Math.PI / 2, 0, 0] });
  g.add(fanMesh);
  // 罐门（微开）
  const d = partGroup(machine, 'door');
  const doorDisc = mesh(cyl(1.42, 1.42, 0.28, 28), CM.kiln(), { p: [0, 0, 0], r: [0, 0, Math.PI / 2], cast: true, name: 'part-door' });
  const doorPivot = new THREE.Group();
  doorPivot.position.set(10.3, 1.55, -3);
  doorDisc.position.set(0.14, 0, 0);
  doorPivot.add(doorDisc);
  doorPivot.rotation.y = 0.55;
  d.add(doorPivot);
  d.add(mesh(box(0.3, 0.16, 0.5), CM.bodyD(), { p: [10.45, 1.55, -2.62] }));
  for (const y of [0.4, 2.7]) {
    d.add(mesh(box(0.5, 0.3, 0.9), CM.steelD(), { p: [11.5, y, -3] }));
  }
}

function gaugeBuild() {
  const g = partGroup(machine, 'gauge');
  g.add(mesh(box(1.2, 0.75, 0.85), CM.bodyD(), { p: [9.4, 0.5, 0.9], cast: true, name: 'part-gauge' }));
  for (const [dx, dz] of [[-0.5, -0.32], [0.5, -0.32], [-0.5, 0.32], [0.5, 0.32]]) {
    g.add(mesh(box(0.08, 0.24, 0.08), CM.steelD(), { p: [9.4 + dx, 0.12, 0.9 + dz] }));
  }
  g.add(mesh(box(1.0, 0.7, 0.06), CM.bodyD(), { p: [9.4, 1.28, 0.9], r: [-0.25, 0, 0], cast: true, name: 'part-gauge' }));
  gaugeMesh = mesh(box(0.9, 0.58, 0.02), CM.gaugeFace(), { p: [9.4, 1.29, 0.94], r: [-0.25, 0, 0] });
  g.add(gaugeMesh);
  const probePts = [new THREE.Vector3(9.4, 0.95, 1.3), new THREE.Vector3(9.9, 1.1, 1.9), new THREE.Vector3(10.4, 1.3, 2.2)];
  const probeCurve = new THREE.CatmullRomCurve3(probePts);
  g.add(mesh(new THREE.TubeGeometry(probeCurve, 12, 0.03, 8), CM.steelD()));
  g.add(mesh(cyl(0.05, 0.03, 0.16, 10), CM.steel(), { p: [10.45, 1.34, 2.24], r: [0.9, 0, 0] }));
}
/* ============================== 状态与工艺动态 ============================== */

let animT = 0;

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function plySync() {
  plyMeshes.forEach((m, i) => { m.visible = seq.done || i < P.plies; });
  bagGroup.visible = P.stage === 'bag';
}

function applyParams() {
  plySync();
  if (kilnGlow) kilnGlow.material.emissiveIntensity = P.cure ? 0.85 + (P.t - SPEC.tMin) / (SPEC.tMax - SPEC.tMin) * 0.7 : 0.25;
  checkPoro();
  drawGauge();
  hudRefresh();
}

/* 孔隙率窗口检查（双向分支·缺陷侧） */
function checkPoro() {
  const poro = calcPoro();
  if (poro > 1.5 && !state.poroAlarm) {
    state.poroAlarm = true;
    setAlarm(`分层缺陷告警：孔隙率 ${poro.toFixed(2)}% 超 1.5% 上限——层间压实不足，工件红闪标记，禁止进罐固化`);
  } else if (poro <= 1.5 && state.poroAlarm) {
    state.poroAlarm = false;
    if (!seq.wrong) clearAlarm();
    toast('✓ 参数回窗：孔隙率回到 1.5% 以内，分层风险解除', 'ok', 3200);
  }
}

function drawGauge() {
  if (!gaugeMesh) return;
  const cv = gaugeMesh.material.map ? gaugeMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8e8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`孔隙率 ${calcPoro().toFixed(2)} %`, 34, 84);
  ctx.fillText(`层数 ${P.plies} · 强度 ${calcStrength().toFixed(2)}`, 34, 156);
  ctx.fillStyle = state.poroAlarm ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(state.poroAlarm ? '分层缺陷告警' : '探伤窗口内', 34, 226);
  ctx.fillStyle = '#e8c89f'; ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`真空 ${P.vac.toFixed(0)} kPa · 温度 ${P.t.toFixed(0)} ℃（教学口径）`, 34, 290);
  gaugeMesh.material.map.needsUpdate = true;
}

function gaugeInit() {
  if (!gaugeMesh) return;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 384;
  const tex = new THREE.CanvasTexture(cv);
  gaugeMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  gaugeMesh.material.map.image = cv;
  drawGauge();
}

function stepAnim(dt) {
  animT += dt;
  // 铺层逐层显现 + 辊压动画（铺层态）
  if (P.stage === 'layup' && !seq.done) {
    layT += dt * 0.8;
    const ph = layT % 8;
    const n = Math.max(1, Math.min(P.plies, Math.floor(ph)));
    plyMeshes.forEach((m, i) => { m.visible = i < n; });
    const k = (Math.sin(layT * 1.6) + 1) / 2;
    rollerMesh.position.set(-6 + k * 3, 1.36 + (n - 1) * 0.016, 1.5);
    rollerMesh.rotation.x = layT * 2.2;
  }
  // 错序告警：指针 + 红罩闪烁
  const badSeq = seq.wrong;
  if (needleMesh) needleMesh.visible = badSeq;
  if (moldFlash) {
    moldFlash.visible = badSeq;
    moldFlash.material.emissiveIntensity = badSeq ? 0.9 + Math.sin(animT * 7) * 0.7 : 0.2;
  }
  // 孔隙率告警：罐内工件红闪（模具车上的模具）
  if (state.poroAlarm) {
    moldFlash.visible = true;
    moldFlash.material.emissiveIntensity = 0.7 + Math.sin(animT * 5.4) * 0.55;
  } else if (!badSeq) {
    moldFlash.visible = false;
  }
  // 固化态风扇旋转
  if (fanMesh && P.cure) fanMesh.rotation.z += dt * 4;
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

function setStage(s) {
  P.stage = s;
  plySync();
  applyParams();
}

function setCure(on) {
  P.cure = on;
  if (on && state.poroAlarm) {
    toast('⚠ 孔隙率超窗：先回窗再进罐固化', 'warn', 3000);
  }
  applyParams();
}

/* 铺层顺序排序状态机（双向分支·顺序侧） */
function seqPick(i) {
  if (seq.done) return;
  if (seq.picks.includes(i)) return;
  const expect = seq.picks.length;
  if (i !== expect) {
    seq.wrong = true;
    setAlarm(`铺层顺序告警：第 ${expect + 1} 层应为 ${STEPS[expect]}，实际铺了 ${STEPS[i]}——角度偏差将造成承载方向错误（正确顺序：${STEPS.join('→')}）`);
    applyParams();
    return;
  }
  seq.picks.push(i);
  seq.wrong = false;
  if (seq.picks.length === 4) {
    seq.done = true;
    clearAlarm();
    state.poroAlarm = false;
    plySync();
    toast('✓ 铺层顺序锁定：0°/45°/90°/0° 四层按序完成，可以进袋装态', 'ok', 3800);
  }
  applyParams();
}

function seqReset() {
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  clearAlarm();
  plySync();
  toast('铺层排序练习已重置', '', 2400);
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('固化工艺复核（教学口径）', [
    ['真空度', `${P.vac.toFixed(0)} kPa`, P.vac < 70],
    ['固化温度', `${P.t.toFixed(0)} ℃`, Math.abs(P.t - 180) > 20],
    ['孔隙率', `${calcPoro().toFixed(2)} %`, calcPoro() > 1.5],
    ['铺层层数', `${P.plies} 层`, false],
    ['强度指数', `${calcStrength().toFixed(2)}`, calcStrength() < 2],
    ['铺层顺序', `${seq.picks.length}/4（${seq.picks.map((i) => STEPS[i]).join('→') || '未开始'}）`, seq.wrong],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', bad],
  ], bad ? '存在告警——孔隙率超窗先回窗；铺层错序先拆回重铺，两者都清零后才允许进罐。' : '工艺窗口正常——按批次记录孔隙率与强度指数，探伤合格后脱模入库。');
}

function resetAll() {
  clearAlarm();
  state.poroAlarm = false;
  P.vac = SPEC.vacNom;
  P.t = SPEC.tNom;
  P.plies = SPEC.plyNom;
  P.stage = 'layup';
  P.cure = false;
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  plySync();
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
  front: { pos: [0, 6, 19], tgt: [0, 1.6, -0.5] },
  side: { pos: [19, 6, 6], tgt: [0, 1.5, -1] },
  left: { pos: [-19, 7, 9], tgt: [-5, 1.4, 0] },
  right: { pos: [19, 7, 9], tgt: [6, 1.4, -2] },
  top: { pos: [0, 20, 2], tgt: [0, 0.8, -1] },
  near: { pos: [-1.6, 3, 7.8], tgt: [-4.3, 1.1, 1.2] },
  far: { pos: [24, 12, 24], tgt: [0, 1.5, -1] },
  'mold-near': { pos: [-0.8, 2.8, 5.2], tgt: [-4.6, 1.15, 1.5] },
  'rolls-near': { pos: [-5.4, 2.4, -0.4], tgt: [-10, 1.2, -5] },
  'bag-near': { pos: [-2.4, 2.6, 4.4], tgt: [-4.5, 1.2, 1.5] },
  'kiln-near': { pos: [3.6, 3, 1.8], tgt: [7.5, 1.4, -3] },
  'gauge-near': { pos: [10.8, 2, 4], tgt: [9.4, 1.1, 0.9] },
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
  { q: '预浸料与干碳布的区别是？', opts: ['颜色不同', '预浸料已预含树脂、须低温存储；干碳布需另配套树脂工艺', '强度差 10 倍', '没有区别'], correct: 1, why: '预浸料=树脂已浸渍的半成品（本页深灰薄层），须冷藏防固化；干碳布成型时另配树脂——取料先核对规格牌（本页卷架）。' },
  { q: '铺层顺序 0°/45°/90°/0° 的设计意义是？', opts: ['好看', '各方向均衡承载，错序会造成角度偏差与性能下降', '省材料', '缩短固化时间'], correct: 1, why: '铺层角度决定各方向承载比例：错序即角度偏差——本页排序状态机错一步即触发「铺层顺序告警」。' },
  { q: '按本页教学式，真空度 95 kPa、固化温度 180℃ 时孔隙率是？', opts: ['0.89%', '1.52%', '0.00%', '2.60%'], correct: 1, why: '孔隙率 = 2.6 − 0.018×95 − 0.04×0 = 0.89%（页面注明教学口径）。' },
  { q: '孔隙率超过 1.5% 的主要后果是？', opts: ['制品变重', '层间压实不足，分层缺陷风险、强度下降', '颜色变浅', '固化更快'], correct: 1, why: '孔隙是分层裂纹的起点：孔隙率超窗即触发「分层缺陷告警」，禁止进罐——真空度/固化温度回窗后才放行（本页双向分支）。' },
  { q: '热压罐固化的作用是？', opts: ['只加热', '温度+压力共同驱动树脂固化并压实层间、排除孔隙', '只抽真空', '给制品抛光'], correct: 1, why: '热压罐=温度场+压力场叠加：树脂交联固化的同时以气压压实层间——本页剖视罐体+固化 glow 即此演示。' },
  { q: '按本页教学式，6 层、孔隙率 0.89% 时强度指数约是？', opts: ['3.62', '5.40', '1.78', '4.22'], correct: 1, why: '强度指数 = 层数×0.9 − 孔隙率×2 = 5.4 − 1.78 ≈ 3.62：层数抬升强度、孔隙率拖低强度（教学口径）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '材料认知/铺层分支/固化联动/缺陷判读四关都过了，碳纤维制品成型的要点就算过关。' : '回看第 3/4/5 章，重点复查铺层顺序与孔隙率窗口分支。'}</p></div>`;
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
  title: '岗位认知与工位总览',
  lesson: `<p>〈碳纤维制品成型制作工〉（2025 年第七批新职业）：操作铺层、真空封装与热压罐固化设备，把碳纤维预浸料制成复合材料构件。</p><p>车间布局：左侧铺层工位（翼型模具+碳布卷架+真空袋），右侧热压罐剖视（罐门+罐内模具车）与探伤仪。<b>本页读数均为教学演示口径</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['真空度', 'vc'], ['固化温度', 'tp'], ['孔隙率', 'po'], ['强度', 'sg'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('vc', `${P.vac.toFixed(0)} kPa`);
      hud.set('tp', `${P.t.toFixed(0)} ℃`);
      hud.set('po', `${calcPoro().toFixed(2)} %`);
      hud.set('sg', `${calcStrength().toFixed(2)}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 6, 19], tgt: [0, 1.6, -0.5] },
});
CHAPTERS.push({
  title: '材料认知（碳布/预浸料）',
  lesson: `<p>两类主材：<b>干碳布</b>（布卷架黑卷×3，成型时另配树脂）与<b>预浸料</b>（树脂已浸渍，深灰薄片，须低温存储并在保质期内用完）。</p><p>取料规则：按铺层指令核对纤维规格（T300/T700 类牌号）、树脂体系、克重与经纬密度——材料追溯单随工件走，进罐前复核一遍。</p>`,
  mount(c) {
    const hud = hudCard([
      ['干碳布', 'dr'], ['预浸料', 'pj'], ['存储', 'st'], ['追溯', 'tr'],
    ]);
    c.appendChild(hud.el);
    hud.set('dr', '卷架黑卷×3');
    hud.set('pj', '低温存储·保质期');
    hud.set('st', '卷架分层/冷柜');
    hud.set('tr', '追溯单随件');
  },
  hud(c) { const h = hudCard([['卷架', 'r'], ['铺层', 'p']]); c.appendChild(h.el); h.set('r', '碳布×3'); h.set('p', '预浸料 6 层'); return h; },
  cam: { pos: [-5.4, 2.4, -0.4], tgt: [-10, 1.2, -5] },
});
CHAPTERS.push({
  title: '铺层顺序排序（分支·双向）',
  lesson: `<p>铺层按角度指令执行，本页练习 <b>0° → 45° → 90° → 0°</b> 四步顺序状态机。</p><p><b>双向反馈</b>：错序点选 → 「铺层顺序告警」（角度偏差指针+红罩闪烁）；按序完成 → 锁定并可进袋装态。真实构件的铺层表可能有几十层，原理相同：一层错、层层错。</p>`,
  mount(c) {
    c.appendChild(mkChips(STEPS.map((t, i) => [String(i), `第 ${i + 1} 层 ${t}`]), '', (k) => { seqPick(+k); this._sync(); }));
    c.appendChild(mkWideBtn('重置排序练习', () => { seqReset(); this._sync(); }));
    c.appendChild(mkWideBtn('固化工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['铺层进度', 'sq'], ['当前角度', 'cs'], ['告警', 'al'], ['锁定', 'lk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sq', `${seq.picks.length}/4（${seq.picks.map((i) => STEPS[i]).join('→') || '未开始'}）`);
      hud.set('cs', seq.done ? '已锁定' : STEPS[seq.picks.length]);
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
      hud.set('lk', seq.done ? '顺序锁定 ✓' : '练习中');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-0.8, 2.8, 5.2], tgt: [-4.6, 1.15, 1.5] },
});
CHAPTERS.push({
  title: '热压罐固化联动',
  lesson: `<p>封装与固化：<b>真空袋</b>（袋装态切换）密封铺层 → 进罐（模具车沿轨道入位）→ 关罐门 → 抽真空+进压进温。</p><p>本页两个参数滑块：<b>真空度</b>与<b>固化温度</b>——两者直接决定孔隙率（下一章公式）。固化启动后罐内 glow 升温、风扇循环；孔隙率超窗时进罐会被拦截。</p>`,
  mount(c) {
    c.appendChild(mkChips([['layup', '铺层态'], ['bag', '袋装态']], P.stage, (k) => { setStage(k); this._sync(); }));
    c.appendChild(mkChips([['off', '固化：停'], ['on', '固化：启动']], P.cure ? 'on' : 'off', (k) => { setCure(k === 'on'); this._sync(); }));
    c.appendChild(mkSlider({ label: '真空度', min: SPEC.vacMin, max: SPEC.vacMax, step: 5, value: P.vac, unit: ' kPa', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ vac: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '固化温度', min: SPEC.tMin, max: SPEC.tMax, step: 5, value: P.t, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ t: v }); this._sync(); } }));
    const hud = hudCard([
      ['封装态', 'st'], ['固化', 'cu'], ['真空度', 'vc'], ['固化温度', 'tp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('st', P.stage === 'bag' ? '袋装 ✓' : '铺层中');
      hud.set('cu', P.cure ? '保温中 ✓' : '停止');
      hud.set('vc', `${P.vac.toFixed(0)} kPa`);
      hud.set('tp', `${P.t.toFixed(0)} ℃`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.6, 3, 1.8], tgt: [7.5, 1.4, -3] },
});
CHAPTERS.push({
  title: '孔隙率与缺陷（分支·双向）',
  lesson: `<p>孔隙率公式（教学式）：<b>孔隙率 = max(0, 2.6 − 0.018×真空度 − 0.04×|固化温度−180|)</b> %——真空度越高、温度越贴近 180℃，孔隙率越低。</p><p><b>双向反馈</b>：孔隙率 &gt;1.5% → 「分层缺陷告警」（罐内工件红闪+探伤屏红字）；参数回窗 → 清警。强度指数 = 层数×0.9 − 孔隙率×2——层数抬强度，孔隙拖后腿。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '铺层层数', min: SPEC.plyMin, max: SPEC.plyMax, step: 1, value: P.plies, unit: ' 层', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ plies: v }); this._sync(); } }));
    c.appendChild(mkHint('提示：把真空度拉到 60 kPa 可复现分层告警，回 95 kPa 清警', true));
    c.appendChild(mkWideBtn('固化工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['孔隙率', 'po'], ['窗口', 'wd'], ['层数', 'pl'], ['强度指数', 'sg'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('po', `${calcPoro().toFixed(2)} %`);
      hud.set('wd', calcPoro() > 1.5 ? '超窗 ⚠' : '窗口内 ✓');
      hud.set('pl', `${P.plies} 层`);
      hud.set('sg', `${calcStrength().toFixed(2)}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10.8, 2, 4], tgt: [9.4, 1.1, 0.9] },
});
CHAPTERS.push({
  title: '脱模检测',
  lesson: `<p>出罐降温泄压 → 开罐门（确认罐内压力泄零）→ <b>脱模</b>（气顶/起模撬，避免划伤制品）→ <b>探伤</b>（超声扫分层、敲击听空鼓）。</p><p>探伤屏读数与本页孔隙率联动：超窗批次返修或报废并回溯固化曲线——脱模检测是把缺陷拦在出厂前的最后一道闸（本页复核弹层收口）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('固化工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['泄压确认', 'pr'], ['脱模', 'dm'], ['探伤', 'ts'], ['处置', 'dsp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pr', '压力泄零 ✓');
      hud.set('dm', '气顶起模');
      hud.set('ts', `孔隙率 ${calcPoro().toFixed(2)}%`);
      hud.set('dsp', state.poroAlarm ? '返修/报废 ⚠' : '合格入库 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.6, 3, 7.8], tgt: [-4.3, 1.1, 1.2] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：材料区别、铺层顺序意义、孔隙率计算、缺陷后果、热压罐作用与强度指数计算。六题全对，碳纤维制品成型的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 19], tgt: [0, 3, 0] },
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
    const key = 'edulab-gjcf-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'mold-near', 'rolls-near', 'bag-near', 'kiln-near', 'gauge-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { seqPick(0); seqPick(1); }
    if (i === 4) setLine({ vac: 60 });
    if (SHOT === 'bag-near' || i >= 3) setStage('bag');
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    if (SHOT === 'bag-near') setStage('bag');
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

window.__gjCarbonFiber = {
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
  setStage,
  setCure,
  seqPick,
  seqReset,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      vac: P.vac,
      t: P.t,
      plies: P.plies,
      poro: calcPoro(),
      strength: calcStrength(),
      stage: P.stage,
      cure: P.cure,
      picks: seq.picks.slice(),
      done: seq.done,
      wrong: seq.wrong,
      poroAlarm: state.poroAlarm,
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
  moldBuild();
  rollsBuild();
  bagBuild();
  kilnBuild();
  gaugeBuild();
  gaugeInit();
  plySync();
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
  window.__gjCarbonFiber.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-carbon-fiber] boot failed:', err);
}

window.addEventListener('resize', onResize);
