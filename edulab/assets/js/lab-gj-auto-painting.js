/* EduLab · 工匠学院 lab-gj-auto-painting.js — 汽车涂装（涂装车间五段线）三维互动实训（汽车涂装生产线操作工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-27 decorative-coating 骨架上整编，场景语义全部重写为涂装车间五段输送线）。
   培训依据：《汽车生产线操作工国家职业技能标准》（2025 年版·试行）职业编码 6-22-01-01「汽车涂装生产线操作工」专项（人社厅发〔2025〕35 号颁布）。
     职业定义「操作、调整汽车涂装、焊装、冲压……生产线…的人员」，本职业包含汽车涂装生产线操作工；
     知识点对应：五级 2.1「前处理脱脂（操作工艺设备/监视工艺过程）」、五级 4.2.1「能识别颗粒、流挂等涂装常见油漆缺陷」、
     五级 4.3.1「能使用喷枪喷涂底漆并达到标准漆膜膜厚」、五级 4.4「机器人喷涂（检查喷涂质量/急停按钮）」、四级 2.1「前处理磷化（薄膜）和电泳
     调整」、四级 4.1「色漆调制」、四级 4.2「色漆喷涂（对车身及零部件喷涂色漆）」、四级 4.3.2「喷涂机器人旋杯、雾化器、空气环清洁度」、
     四级 4.4.1「能识别缩孔、针孔、橘皮等各类油漆缺陷」、三级 2.1.2「能使用膜厚仪…测量膜厚」、三级 4.1/4.2「清漆调制/清漆喷涂」、
     三级 4.3.1「能更换喷涂机器人旋杯」；不编造条目号，术语与标准用词一致。
     五段线「中涂」为行业通用工序名：标准工序链原文为前处理脱脂→前处理磷化（薄膜）→电泳→色漆（面漆）喷涂→清漆喷涂，教学页中涂段按
     四级色漆调制/喷涂条目授课（REPORT 已注明）。
   教学核心：五段线（前处理喷淋/电泳槽浸涂/中涂/面漆/清漆三喷涂室）+ 车身五段输送动画 + 三台喷涂机器人（基座/大臂/小臂/旋杯+喷杯轨迹粒子流）+
     漆膜厚度联动（教学式：D = 35 − 0.8×(喷距−20) + 0.5×(流量−100)，窗口 30~45μm；喷距/流量双滑块驱动漆色深浅+粒子锥角）+
     缺陷分支双向（流量过大 D>45 → 流挂告警+漆面条痕；喷距过远 D<30 → 针孔告警+针孔点标；参数回调恢复清警）。
   教学参数：喷距 12~40 cm（默认 20）；流量 60~160 mL/min（默认 100）；膜厚窗口 30~45μm（教学口径，页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 ≈ 100 mm（线体全长约 40 单位=40m）
const SPEC = {
  distMin: 12, distMax: 40, distNom: 20, // 喷距 cm
  flowMin: 60, flowMax: 160, flowNom: 100, // 流量 mL/min
  dBase: 35, // 基准膜厚 μm（喷距 20 + 流量 100）
  dWinLo: 30, dWinHi: 45, // 膜厚窗口 μm
};

const P = { dist: SPEC.distNom, flow: SPEC.flowNom };

// 漆膜厚度（教学式）：D = 35 − 0.8×(喷距−20) + 0.5×(流量−100)
const calcThick = () => +((SPEC.dBase - 0.8 * (P.dist - SPEC.distNom) + 0.5 * (P.flow - SPEC.flowNom)).toFixed(1));
const isSag = () => calcThick() > SPEC.dWinHi;
const isPinch = () => calcThick() < SPEC.dWinLo;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 涂装车间。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
    throw new Error('WebGL2 unavailable');
  }
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  els.stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x141a20, 40, 95);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 8, 22);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.0;
  controls.maxDistance = 80;
  controls.target.set(0, 3, 0);

  const hemi = new THREE.HemisphereLight(0xe3ecf3, 0x3a424b, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(12, 22, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -30; keyLight.shadow.camera.right = 30;
  keyLight.shadow.camera.top = 24; keyLight.shadow.camera.bottom = -24;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xc9d9e8, 0.5);
  fill.position.set(-14, 10, -10);
  scene.add(fill);
  const topl = new THREE.PointLight(0xeef4fb, 60, 60, 2);
  topl.position.set(-2, 16, 10);
  scene.add(topl);
}

/* 深青渐变棚拍背景（程序化） */
function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2e3a41');
  gr.addColorStop(0.45, '#1b242b');
  gr.addColorStop(1, '#0e1418');
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* 程序化环境贴图（PMREM）：车漆反射来源 */
function buildEnv() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 128;
  const g2 = cv.getContext('2d');
  const gr = g2.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#eaeff4'); gr.addColorStop(0.5, '#9ba7b2'); gr.addColorStop(1, '#414a52');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  const win2 = win.clone();
  win2.position.set(-21, 9, -13); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  steel: () => stdMat(0xb7bcc2, 0.32, 0.82),
  dark: () => stdMat(0x39434d, 0.55, 0.4),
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

/* 极简几何合并：同类小细节合一个 mesh 控 draw call */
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
  { key: 'line', name: '输送辊道（五段线载体）', anchor: [0, 1.3, 0], desc: '涂装线输送系统：辊床承载白车身依次通过五段工位——生产线操作的基础载体（职业定义「操作、调整汽车涂装…生产线」）。' },
  { key: 'body', name: '白车身（漆膜载体）', anchor: [8, 2.8, 0], desc: '涂装对象：经前处理→电泳→中涂→面漆→清漆五段处理后获得防腐装饰涂层（四级 4.2.1「能对车身及零部件喷涂色漆」）。' },
  { key: 'pretreat', name: '前处理段（脱脂/磷化喷淋）', anchor: [-16, 3.4, 0], desc: '五级 2.1「能操作前处理脱脂工艺设备…检查和监视前处理脱脂的工艺过程」；四级「前处理磷化（薄膜）」——喷淋脱脂除油除锈为电泳打底。' },
  { key: 'eddy', name: '电泳槽（阴极电泳浸涂）', anchor: [-8, 1.5, 0], desc: '四级 2.1「能操作前处理磷化（薄膜）和电泳工艺设备，开启和关闭循环泵…」——车身浸入槽液通电沉积环氧底漆，空腔内部同步上膜。' },
  { key: 'booth', name: '喷涂室（中涂/面漆/清漆三室）', anchor: [8, 5.2, 0], desc: '喷漆室围板+送风环境：四级 1.1.2「排查…底漆和色漆喷涂作业环境中的危险源」；三级 1.2「清漆调漆、清漆喷涂工序」。' },
  { key: 'robot', name: '喷涂机器人（旋杯雾化）', anchor: [8, 3.6, 4.6], desc: '五级 4.4「能检查喷涂机器人的喷涂质量…正确操作喷涂机器人急停按钮」；四级 4.3.2「能检查喷涂机器人旋杯、雾化器、空气环的清洁度」；三级 4.3.1「能更换喷涂机器人旋杯」。' },
  { key: 'spray', name: '喷杯轨迹粒子流', anchor: [8, 3.7, 1.2], desc: '旋杯雾化漆雾轨迹：喷距与流量决定漆雾锥角与漆膜厚度（本页 D 教学式联动）——喷涂质量的核心观测量。' },
  { key: 'defect', name: '漆膜缺陷标记（流挂/针孔）', anchor: [8.6, 2.3, 1.0], desc: '五级 4.2.1「能识别颗粒、流挂等涂装常见油漆缺陷」；四级 4.4.1「能识别缩孔、针孔、橘皮等各类油漆缺陷」——本页双向分支的样板。' },
  { key: 'rail', name: '机器人底座滑轨', anchor: [8, 1.5, 4.6], desc: '机器人行走导轨：一台机器人可覆盖多车身工位——喷涂机器人急停按钮（五级 4.4.2）沿轨布置便于操作。' },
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
function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

/* ============================== 涂装车间五段线建模 ============================== */

let bodyGroup = null, bodyShell = null, bodyCabin = null;
let sagStreaks = [], pinDots = [], defectGroup = null;
let robotSprays = [], sprayCones = [];
let eddyLiquid = null;
const mulberry = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/* 工位材质 */
const CME = {
  dark: () => stdMat(0x39434d, 0.55, 0.4),
  bodyBare: () => stdMat(0xd9dbd6, 0.5, 0.55), // 白车身（电泳前）
  bodyEddy: () => stdMat(0x4d545c, 0.62, 0.4), // 电泳深灰
  bodyMid: () => stdMat(0x9aa6b2, 0.5, 0.3),   // 中涂浅灰蓝
  bodyPaint: () => new THREE.MeshPhysicalMaterial({ color: 0x2f7fb2, roughness: 0.22, metalness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.22 }), // 面漆色漆（色相联动）
  bodyClear: () => new THREE.MeshPhysicalMaterial({ color: 0x2f7fb2, roughness: 0.1, metalness: 0.6, clearcoat: 1.0, clearcoatRoughness: 0.08 }),   // 清漆亮面
  roller: () => stdMat(0x8a939c, 0.45, 0.7),
  track: () => stdMat(0x4b535b, 0.6, 0.4),
  boothWall: () => new THREE.MeshPhysicalMaterial({ color: 0xcfdbe4, roughness: 0.5, metalness: 0.05, transparent: true, opacity: 0.22, depthWrite: false }),
  boothFrame: () => stdMat(0x51606c, 0.5, 0.4),
  eddyTank: () => new THREE.MeshPhysicalMaterial({ color: 0x3a4650, roughness: 0.55, metalness: 0.25, transparent: true, opacity: 0.42, depthWrite: false }),
  eddyLiquid: () => new THREE.MeshStandardMaterial({ color: 0x1d3a4a, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false, emissive: 0x0a1a24, emissiveIntensity: 0.6 }),
  pretreat: () => stdMat(0x3f7d5c, 0.55, 0.3),
  stagePad: (c) => stdMat(c, 0.9, 0.05),
  sagStreak: () => new THREE.MeshStandardMaterial({ color: 0xd2691e, emissive: 0x5a2508, emissiveIntensity: 0.7, roughness: 0.5 }),
  pinDot: () => new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.8 }),
  sprayMid: () => new THREE.PointsMaterial({ color: 0xcdd6dc, size: 0.22, sizeAttenuation: true, transparent: true, opacity: 0.85 }),
  sprayBase: () => new THREE.PointsMaterial({ color: 0x4aa3d8, size: 0.24, sizeAttenuation: true, transparent: true, opacity: 0.9 }),
  sprayClear: () => new THREE.PointsMaterial({ color: 0xe8f2f8, size: 0.19, sizeAttenuation: true, transparent: true, opacity: 0.6 }),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(46, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 输送辊道（全线）+ 机器人滑轨 */
function lineBuild() {
  const g = partGroup('line');
  g.add(mesh(box(42, 0.5, 2.8), CME.track(), { p: [0, 1.0, 0], recv: true, cast: true }));
  const legs = [];
  for (let x = -19; x <= 19; x += 4.75) legs.push([box(0.5, 0.75, 2.2), x, 0.38, 0]);
  g.add(bakedMesh(legs, CME.dark()));
  const rolls = [];
  for (let x = -19.5; x <= 19.5; x += 2.6) rolls.push([cyl(0.22, 0.22, 2.4, 12), x, 1.28, 0, Math.PI / 2, 0, 0]);
  g.add(bakedMesh(rolls, CME.roller()));
  const g2 = partGroup('rail');
  g2.add(mesh(box(38, 0.2, 1.0), CME.dark(), { p: [0, 0.1, 5.2], recv: true }));
  machine.add(g2);
}

/* 白车身（漆膜载体，五段输送主体） */
function bodyBuild() {
  bodyGroup = partGroup('body');
  bodyShell = mesh(box(4.4, 0.85, 1.9), CME.bodyBare(), { p: [0, 0.55, 0], cast: true });
  bodyGroup.add(bodyShell);
  bodyCabin = mesh(box(2.3, 0.72, 1.7), CME.bodyBare(), { p: [-0.25, 1.3, 0], cast: true });
  bodyGroup.add(bodyCabin);
  const wheels = [];
  for (const [wx, wz] of [[-1.5, 0.98], [1.5, 0.98], [-1.5, -0.98], [1.5, -0.98]]) wheels.push([cyl(0.42, 0.42, 0.3, 16), wx, 0.42, wz, Math.PI / 2, 0, 0]);
  bodyGroup.add(bakedMesh(wheels, CME.dark()));
  bodyGroup.add(mesh(box(4.2, 0.14, 1.6), CME.dark(), { p: [0, 0.12, 0] })); // 底盘
  bodyGroup.position.set(-20.5, 1.5, 0);
}

/* 前处理段（拱门喷淋架：脱脂/磷化/水洗三喷淋排） */
function pretreatBuild() {
  const g = partGroup('pretreat');
  g.add(bakedMesh([
    [box(0.5, 3.6, 0.5), -1.6, 1.8, 2.4],
    [box(0.5, 3.6, 0.5), 1.6, 1.8, 2.4],
    [box(0.5, 3.6, 0.5), -1.6, 1.8, -2.4],
    [box(0.5, 3.6, 0.5), 1.6, 1.8, -2.4],
    [box(3.9, 0.45, 5.3), 0, 3.8, 0],
  ], CME.pretreat()));
  // 喷淋管排（三排横管+锥形喷嘴）
  const pipes = [];
  for (const py of [2.2, 2.9, 3.5]) {
    pipes.push([cyl(0.09, 0.09, 4.6, 10), 0, py, 0, 0, 0, Math.PI / 2]);
    for (const nz of [-1.5, 0, 1.5]) pipes.push([cyl(0.03, 0.14, 0.3, 8), nz, py - 0.22, 0]);
  }
  g.add(bakedMesh(pipes, CME.boothFrame()));
  g.position.set(-16, 0, 0);
}

/* 电泳槽（槽体+液面） */
function eddyBuild() {
  const g = partGroup('eddy');
  g.add(mesh(box(6.8, 2.2, 4.6), CME.eddyTank(), { p: [0, 1.1, 0], recv: true, cast: true }));
  // 槽口内沿（开口视觉：上沿深色内衬）
  g.add(bakedMesh([ // 槽口沿框（中间镂空，俯视可见浸入）
    [box(6.3, 0.28, 0.5), 0, 2.0, 1.8],
    [box(6.3, 0.28, 0.5), 0, 2.0, -1.8],
    [box(0.5, 0.28, 3.1), 2.9, 2.0, 0],
    [box(0.5, 0.28, 3.1), -2.9, 2.0, 0],
  ], stdMat(0x22303a, 0.7, 0.2)));
  eddyLiquid = mesh(box(6.3, 0.12, 4.1), CME.eddyLiquid(), { p: [0, 1.88, 0] });
  eddyLiquid.material.userData.keepEmissive = true;
  g.add(eddyLiquid);
  g.position.set(-8, 0, 0);
}

/* 喷涂室围板（中涂/面漆/清漆三室同构） */
function boothBuild() {
  const g = partGroup('booth');
  for (const bx of [0, 8, 16]) {
    const room = new THREE.Group();
    room.add(bakedMesh([
      [box(0.3, 4.6, 5.2), -3.2, 3.5, 0],
      [box(0.3, 4.6, 5.2), 3.2, 3.5, 0],
      [box(6.7, 0.35, 5.2), 0, 5.9, 0],
    ], CME.boothWall()));
    room.add(bakedMesh([
      [box(0.42, 4.9, 0.42), -3.2, 3.4, 2.5],
      [box(0.42, 4.9, 0.42), 3.2, 3.4, 2.5],
      [box(0.42, 4.9, 0.42), -3.2, 3.4, -2.5],
      [box(0.42, 4.9, 0.42), 3.2, 3.4, -2.5],
      [box(7.0, 0.5, 0.42), 0, 6.0, 2.5],
      [box(7.0, 0.5, 0.42), 0, 6.0, -2.5],
    ], CME.boothFrame()));
    room.position.set(bx, 0, 0);
    g.add(room);
  }
}

/* 喷涂机器人（基座/立柱/大臂/小臂/腕/旋杯喷杯，三台同构） */
function robotBuild() {
  const g = partGroup('robot');
  for (const bx of [0, 8, 16]) {
    const r = new THREE.Group();
    r.add(mesh(cyl(0.55, 0.72, 0.5, 18), CME.dark(), { p: [0, 0.25, 0], cast: true }));
    r.add(mesh(box(0.62, 1.3, 0.62), stdMat(0xd95b2a, 0.45, 0.3), { p: [0, 0.85, 0], cast: true })); // 立柱（工业橙）
    r.add(mesh(box(0.34, 0.34, 2.8), stdMat(0xd9a13c, 0.42, 0.35), { p: [0, 1.15, -0.95], r: [0.55, 0, 0], cast: true })); // 大臂
    r.add(mesh(box(0.28, 0.28, 2.2), stdMat(0xd9a13c, 0.42, 0.35), { p: [0, 1.5, -2.4], r: [-0.4, 0, 0], cast: true })); // 小臂
    r.add(mesh(new THREE.SphereGeometry(0.24, 12, 10), CME.dark(), { p: [0, 1.72, -3.45] })); // 腕
    r.add(mesh(cyl(0.3, 0.15, 0.36, 16), new THREE.MeshStandardMaterial({ color: 0xb9bfc6, roughness: 0.25, metalness: 0.9 }), { p: [0, 1.72, -3.7], r: [Math.PI / 2, 0, 0], cast: true })); // 旋杯喷杯
    r.position.set(bx, 0, 5.2);
    g.add(r);
    // 喷杯轨迹粒子（锥形漆雾，确定性分布）
    const n = 72;
    const pos = new Float32Array(n * 3);
    const rnd = mulberry(2026 + bx);
    for (let i = 0; i < n; i++) {
      const t = 0.15 + rnd() * 0.85;
      const ang = rnd() * Math.PI * 2;
      const rr = (0.15 + t * 1.15) * (0.35 + rnd() * 0.65);
      pos[i * 3] = Math.cos(ang) * rr;
      pos[i * 3 + 1] = Math.sin(ang) * rr * 0.8;
      pos[i * 3 + 2] = -0.15 - t * 1.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pm = new THREE.Points(geo, CME.sprayBase());
    pm.position.set(bx, 1.72, 5.2 - 3.7);
    pm.rotation.x = 0.22;
    pm.visible = false;
    g.add(pm);
    robotSprays.push(pm);
  }
}

/* 漆膜缺陷标记（流挂条痕+针孔点，挂车身侧随车移动） */
function defectBuild() {
  defectGroup = new THREE.Group();
  defectGroup.name = 'part-defect';
  bodyGroup.add(defectGroup);
  for (const sx of [-1.3, 0.1, 1.4]) {
    const st = mesh(new THREE.PlaneGeometry(0.26, 1.05), CME.sagStreak(), { p: [sx, 0.35, 0.97] });
    sagStreaks.push(st);
    defectGroup.add(st);
  }
  for (const [dx, dy] of [[-1.6, 0.9], [-0.4, 0.75], [0.9, 0.95], [1.8, 0.6]]) {
    const dot = mesh(new THREE.CircleGeometry(0.09, 10), CME.pinDot(), { p: [dx, dy, 0.98] });
    pinDots.push(dot);
    defectGroup.add(dot);
  }
}

/* 五段工位地面色块（段位标识） */
function stagePadBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  const pads = [
    [-16, 0x3f7d5c], [-8, 0x1d3a4a], [0, 0x8a8f96], [8, 0x2f6f9e], [16, 0xd9dde2],
  ];
  const items = pads.map(([sx, c]) => [box(7.2, 0.1, 6.4), sx, 0.05, 0]);
  const mats = pads.map(([sx, c]) => CME.stagePad(c));
  pads.forEach(([sx, c], i) => {
    const m = mesh(box(7.2, 0.1, 6.4), mats[i], { p: [sx, 0.05, 0], recv: true });
    g.add(m);
  });
  machine.add(g);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与工艺动态 ============================== */

const state = {
  alarm: null,
  thick: SPEC.dBase,
  sag: false,
  pinch: false,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 五段输送状态机：0 待入线 /1 前处理 /2 电泳 /3 中涂 /4 面漆 /5 清漆 /6 下线 */
const STAGE_NAME = ['待入线', '前处理', '电泳', '中涂', '面漆', '清漆', '下线'];
const STAGE_X = [-20.5, -16, -8, 0, 8, 16, 20.5];
const DEMO_DUR = 2.4;
let demoStep = 0, demoTimer = 0, demoPlaying = false;
let bodyFromX = STAGE_X[0];

function applyStageVisuals() {
  // 车身定位（电泳段浸入槽液）
  const x = STAGE_X[Math.min(demoStep, 6)];
  bodyGroup.position.x = x;
  bodyGroup.position.y = demoStep === 2 ? 0.9 : 1.5;
  // 车身材质随工序
  let mat;
  if (demoStep <= 1) mat = CME.bodyBare();
  else if (demoStep === 2) mat = CME.bodyEddy();
  else if (demoStep === 3) mat = CME.bodyMid();
  else if (demoStep === 4) mat = paintMaterial();
  else mat = clearMaterial();
  bodyShell.material = mat;
  bodyCabin.material = mat;
  // 粒子流：中涂/面漆/清漆段亮对应机器人
  for (let i = 0; i < robotSprays.length; i++) {
    const stage = i + 3; // 机器人 0/1/2 → 段 3/4/5
    robotSprays[i].visible = demoStep === stage;
    if (demoStep === stage) {
      robotSprays[i].material = i === 0 ? CME.sprayMid() : i === 1 ? CME.sprayBase() : CME.sprayClear();
      applyCone();
    }
  }
  // 前处理/电泳辅助可视
  if (eddyLiquid) eddyLiquid.material.emissiveIntensity = demoStep === 2 ? 1.2 : 0.6;
}

/* 面漆/清漆材质（漆色随膜厚 D 联动） */
function paintColor() {
  const k = THREE.MathUtils.clamp((calcThick() - 20) / 30, 0, 1);
  const c = new THREE.Color(0x8fc2e0).lerp(new THREE.Color(0x155d8c), k);
  return c;
}
function paintMaterial() {
  const m = CME.bodyPaint();
  m.color.copy(paintColor());
  return m;
}
function clearMaterial() {
  const m = CME.bodyClear();
  m.color.copy(paintColor());
  return m;
}

/* 粒子锥角随喷距联动（近窄远宽） */
function applyCone() {
  const spread = 0.38 + ((P.dist - SPEC.distMin) / (SPEC.distMax - SPEC.distMin)) * 0.85;
  for (const sp of robotSprays) {
    const pos = sp.geometry.attributes.position;
    const n = pos.count;
    // 重建锥形（确定性）
    const rnd = mulberry(999);
    for (let i = 0; i < n; i++) {
      const t = 0.15 + rnd() * 0.85;
      const ang = rnd() * Math.PI * 2;
      const rr = (0.12 + t * spread) * (0.35 + rnd() * 0.65);
      pos.setXYZ(i, Math.cos(ang) * rr, Math.sin(ang) * rr * 0.8, -0.15 - t * 1.05);
    }
    pos.needsUpdate = true;
  }
}

/* 漆膜厚度联动（工单双向落点） */
function applyPaint() {
  const D = calcThick();
  state.thick = D;
  state.sag = D > SPEC.dWinHi;
  state.pinch = D < SPEC.dWinLo;
  // 车身漆色（面漆/清漆段实时刷新）
  if (demoStep >= 4) applyStageVisuals();
  // 缺陷标记
  for (const st of sagStreaks) st.visible = state.sag;
  for (const dt of pinDots) dt.visible = state.pinch;
  // 告警分支
  if (state.sag) {
    setAlarm(`流挂告警：漆膜厚度 ${D.toFixed(1)}μm 超上限 ${SPEC.dWinHi}μm——流量过大漆膜下坠成条痕，须调低流量`);
  } else if (state.pinch) {
    setAlarm(`针孔告警：漆膜厚度 ${D.toFixed(1)}μm 低于下限 ${SPEC.dWinLo}μm——喷距过远雾化不良漆膜过薄，须回调喷距`);
  } else if (state.alarm && (state.alarm.includes('流挂') || state.alarm.includes('针孔'))) {
    clearAlarm();
    toast(`✓ 漆膜厚度 ${D.toFixed(1)}μm 恢复窗口（${SPEC.dWinLo}~${SPEC.dWinHi}μm），缺陷告警解除`, 'ok', 3200);
  }
  hudRefresh();
}

/* 分支注入/恢复 */
function injectSag() { P.flow = 130; P.dist = 20; applyPaint(); }
function injectPinch() { P.dist = 35; P.flow = 100; applyPaint(); }
function restorePaint() { P.dist = SPEC.distNom; P.flow = SPEC.flowNom; applyPaint(); }

/* 漆膜质量复核 */
function checkFilm() {
  const ok = !state.sag && !state.pinch;
  showEval('漆膜质量复核（教学口径）', [
    ['喷距', `${P.dist} cm`, P.dist > 30],
    ['流量', `${P.flow} mL/min`, P.flow > 125],
    ['漆膜厚度', `${calcThick().toFixed(1)} μm`, !ok],
    ['膜面判定', state.sag ? '流挂 ⚠' : state.pinch ? '针孔 ⚠' : '窗口内 ✓', !ok],
  ], ok ? `D=${calcThick().toFixed(1)}μm 在 ${SPEC.dWinLo}~${SPEC.dWinHi}μm 窗口——膜厚均匀光泽正常。` : state.sag ? '流量过大膜厚超标——竖直面重力下坠成流挂条痕，调低流量后复测。' : '喷距过远膜厚不足——雾化不良易出针孔，回调喷距至 20cm 附近复测。');
}

function stepPaint(dt) {
  // 五段输送播放
  if (demoPlaying) {
    demoTimer += dt;
    const k = THREE.MathUtils.clamp(demoTimer / DEMO_DUR, 0, 1);
    const e = k * k * (3 - 2 * k);
    const toX = STAGE_X[Math.min(demoStep, 6)];
    bodyGroup.position.x = bodyFromX + (toX - bodyFromX) * e;
    if (demoTimer >= DEMO_DUR) {
      demoTimer = 0;
      bodyFromX = STAGE_X[Math.min(demoStep, 6)];
      demoStep += 1;
      if (demoStep > 6) { demoStep = 6; demoPlaying = false; }
      applyStageVisuals();
      applyPaint();
      hudRefresh();
    }
  }
  if (!STILL) {
    for (const sp of robotSprays) if (sp.visible) sp.rotation.z = Math.sin(performance.now() * 0.002) * 0.06;
  }
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepPaint(dtv);
}

function runDemo() {
  demoStep = 0;
  demoTimer = 0;
  demoPlaying = true;
  bodyFromX = STAGE_X[0];
  applyStageVisuals();
  toast('▶ 五段线输送：前处理→电泳→中涂→面漆→清漆→下线', 'ok', 3200);
}

function demoSet(step) {
  demoStep = THREE.MathUtils.clamp(step, 0, 6);
  demoPlaying = false;
  demoTimer = 0;
  bodyFromX = STAGE_X[Math.min(demoStep, 6)];
  applyStageVisuals();
  if (demoStep >= 4) applyPaint();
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
  front: { pos: [0, 14, 38], tgt: [0, 2.5, 0] },
  side: { pos: [30, 11, 12], tgt: [0, 2.5, 0] },
  left: { pos: [-28, 10, 19], tgt: [-6, 2.5, 0] },
  right: { pos: [28, 10, 19], tgt: [6, 2.5, 0] },
  top: { pos: [0, 32, 10], tgt: [0, 0.5, 0] },
  near: { pos: [4, 7, 18], tgt: [0, 2.5, 0] },
  far: { pos: [36, 22, 44], tgt: [0, 2.5, 0] },
  'body-near': { pos: [11.5, 4.8, 9], tgt: [8, 2.6, 0.2] },
  'robot-near': { pos: [4.8, 4.6, 8.5], tgt: [8, 3.2, 4.6] },
  'spray-near': { pos: [10.3, 2.5, 4.0], tgt: [8, 1.8, 0.7] },
  'eddy-near': { pos: [-3.2, 8.2, 8.2], tgt: [-8, 1.4, 0] },
  'pretreat-near': { pos: [-13.2, 5.4, 8.5], tgt: [-16, 2.4, 0] },
  'defect-near': { pos: [11.5, 3.6, 6.4], tgt: [8.2, 2.0, 1.2] },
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
  const wrap = el('div', 'gj-chips');
  const btns = [];
  for (const [key, label] of items) {
    const b = el('button', 'gj-chip' + (key === current ? ' on' : ''), label);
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
  { q: '涂装车间五段线的正确顺序是？', opts: ['电泳→前处理→中涂→面漆→清漆', '前处理→电泳→中涂→面漆→清漆', '前处理→中涂→电泳→清漆→面漆', '电泳→中涂→前处理→清漆→面漆'], correct: 1, why: '先前处理（脱脂/磷化）再电泳打底，经中涂、色漆（面漆）到清漆罩光——标准工序链：前处理脱脂→磷化（薄膜）→电泳→色漆喷涂→清漆喷涂（本页五段输送）。' },
  { q: '电泳涂装的最大特点是？', opts: ['只喷车身外表面', '浸入槽液通电沉积，空腔内部也能上防腐底漆', '需要人工手持喷枪', '常温自干无需烘干'], correct: 1, why: '电泳靠电场把带电涂料沉积到车身表面——浸式通电让空腔、夹层内部同步上膜，防腐远优于喷涂（四级「前处理磷化（薄膜）和电泳调整」）。' },
  { q: '喷涂机器人异常时，标准要求的第一动作是？', opts: ['继续喷完当前车身', '立即按下急停按钮', '关闭车间照明', '拆卸旋杯清理'], correct: 1, why: '五级 4.4.2「能在异常情况下正确操作喷涂机器人急停按钮」——异常先停机再排障，防止漆雾伤人与设备撞车。' },
  { q: '竖直漆面出现条痕状下坠（流挂）的主因是？', opts: ['漆膜太薄', '漆膜过厚（流量过大），重力下坠', '喷距太近烧焦', '车间太亮'], correct: 1, why: '五级 4.2.1「颗粒、流挂等常见油漆缺陷」——流量过大单遍膜厚超标，湿膜重力下坠成条痕（本页 D>45μm 流挂分支）。' },
  { q: '喷距过远最易导致的缺陷是？', opts: ['流挂', '漆膜过薄、雾化不良出针孔', '颜色更鲜艳', '膜厚更均匀'], correct: 1, why: '四级 4.4.1「缩孔、针孔、橘皮等各类油漆缺陷」——喷距过远漆雾到达力度不足，膜厚掉窗口（本页 D<30μm 针孔分支）。' },
  { q: '漆膜厚度、硬度、附着力的日常测量工具是？', opts: ['卷尺', '膜厚仪（配合铅笔、划格器）', '温度计', '卡尺'], correct: 1, why: '三级 2.1.2「能使用膜厚仪、铅笔、划格器等测量膜厚、硬度、附着力等日常控制指标」——膜厚窗口（教学口径 30~45μm）靠膜厚仪抽检验证。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '五段线、电泳、机器人与膜厚窗口的要点都掌握了。' : '回看第 2/4/6 章，重点复习漆膜厚度窗口与缺陷分支。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.dist = SPEC.distNom;
  P.flow = SPEC.flowNom;
  state.thick = SPEC.dBase;
  state.sag = false;
  state.pinch = false;
  demoStep = 0; demoTimer = 0; demoPlaying = false;
  bodyFromX = STAGE_X[0];
  for (const st of sagStreaks) st.visible = false;
  for (const dt of pinDots) dt.visible = false;
  demoSet(0);
  applyPaint();
}
CHAPTERS.push({
  title: '涂装车间五段线总览',
  lesson: `<p>汽车涂装生产线五段链：<b>前处理（脱脂/磷化）→ 电泳 → 中涂 → 面漆（色漆）→ 清漆</b>——白车身沿输送辊道依次通过五个工位完成防腐+装饰涂层（标准工序链：前处理脱脂→磷化（薄膜）→电泳→色漆喷涂→清漆喷涂）。</p><p>本页为涂装车间沙盘：前处理喷淋拱门、电泳槽、三间喷涂室各配一台旋杯喷涂机器人。左侧点选部件查看说明，「播放五段输送」看车身走线。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['喷距', 'di'], ['流量', 'fl'], ['漆膜厚度', 'th'], ['所在段', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('di', `${P.dist} cm`);
      hud.set('fl', `${P.flow} mL/min`);
      hud.set('th', `${calcThick().toFixed(1)} μm`);
      hud.set('st', STAGE_NAME[Math.min(demoStep, 6)]);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(0); },
  cam: { pos: [0, 14, 38], tgt: [0, 2.5, 0] },
});
CHAPTERS.push({
  title: '前处理与电泳：防腐打底',
  lesson: `<p><b>前处理</b>：喷淋脱脂→磷化（薄膜）→水洗，除油除锈生成磷化转化膜（五级 2.1「操作前处理脱脂工艺设备…监视工艺过程」；四级「前处理磷化（薄膜）」）。<b>电泳</b>：车身浸入槽液通电，带电环氧涂料沉积成 16~22μm 均匀底漆——<b>空腔内部同步上膜</b>是防腐关键（四级 2.1「开启和关闭循环泵…纯水、超滤设备」）。</p><p>观察车身在电泳段的浸入姿态与液面。三级 2.1.2：膜厚仪测量电泳膜厚/硬度/附着力。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('播放五段输送', () => runDemo(), true));
    const hud = hudCard([
      ['脱脂磷化', 'pt'], ['电泳槽液', 'eq'], ['车身状态', 'bd'], ['电泳膜检', 'ck'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pt', demoStep >= 1 ? '喷淋完成 ✓' : '待喷淋');
      hud.set('eq', demoStep === 2 ? '浸入通电' : demoStep > 2 ? '出槽水洗' : '待电泳');
      hud.set('bd', STAGE_NAME[Math.min(demoStep, 6)]);
      hud.set('ck', demoStep > 2 ? '膜厚仪抽检' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(2); },
  cam: { pos: [-3.2, 8.2, 8.2], tgt: [-8, 1.4, 0] },
});
CHAPTERS.push({
  title: '喷涂机器人：旋杯雾化',
  lesson: `<p>喷涂机器人五件套：<b>基座+立柱、大臂、小臂、腕、旋杯喷杯</b>（高速旋转雾化漆雾）。标准要求：五级 4.4.1「能检查喷涂机器人的喷涂质量」、4.4.2「异常时正确操作<b>急停按钮</b>」；四级 4.3.2「检查旋杯、雾化器、空气环的清洁度并保洁清擦」；三级 4.3.1「能更换喷涂机器人旋杯」。</p><p>本页三室三台机器人同构，喷杯漆雾以粒子流可视化——锥角随喷距联动（第 4 章滑块）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['旋杯', 'cup'], ['雾化器', 'neb'], ['急停按钮', 'est'], ['喷涂质量', 'sq'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cup', '高速旋转雾化');
      hud.set('neb', '空气环辅助');
      hud.set('est', '异常即按（4.4.2）');
      hud.set('sq', demoStep >= 3 && demoStep <= 5 ? '喷涂中' : '待机');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(4); },
  cam: { pos: [4.8, 4.6, 8.5], tgt: [8, 3.2, 4.6] },
});
CHAPTERS.push({
  title: '面漆喷涂与漆膜厚度联动',
  lesson: `<p><b>漆膜厚度教学式</b>：D = 35 − 0.8×(喷距−20) + 0.5×(流量−100)（μm）；<b>窗口 30~45μm</b>（教学口径，页面注明）。四级 4.1「色漆调制（溶剂型/水性）」、4.2.1「对车身及零部件喷涂色漆」——喷距过近/流量过大膜厚超标，过远膜厚不足。</p><p>双滑块联动：漆色深浅（浅蓝→深蓝）、粒子锥角（近窄远宽）、膜厚读数三方同步。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '喷涂距离', min: SPEC.distMin, max: SPEC.distMax, step: 1, value: P.dist, unit: ' cm', fmt: (v) => String(v), onInput: (v) => { P.dist = v; applyPaint(); this._sync(); } }));
    c.appendChild(mkSlider({ label: '喷涂流量', min: SPEC.flowMin, max: SPEC.flowMax, step: 5, value: P.flow, unit: ' mL/min', fmt: (v) => String(v), onInput: (v) => { P.flow = v; applyPaint(); this._sync(); } }));
    const hud = hudCard([
      ['喷距', 'di'], ['流量', 'fl'], ['漆膜厚度', 'th'], ['窗口判定', 'win'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('di', `${P.dist} cm`);
      hud.set('fl', `${P.flow} mL/min`);
      hud.set('th', `${calcThick().toFixed(1)} μm`);
      hud.set('win', state.sag ? '超上限 ⚠' : state.pinch ? '低于下限 ⚠' : '窗口内 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(4); },
  cam: { pos: [11.5, 4.8, 9], tgt: [8, 2.6, 0.2] },
});
CHAPTERS.push({
  title: '清漆喷涂与外观质量',
  lesson: `<p><b>清漆</b>是最后罩光层：三级 4.1「双组分清漆的调漆操作」、4.2.1「能喷涂清漆」、4.2.2「能检查清漆喷涂质量（清漆喷涂工艺参数/操作方法）」。清漆决定<b>光泽、鲜映度、橘皮观感</b>——877 行标准条目「（色）泽不良、橘皮等面漆漆膜外观质量」检查。</p><p>本页清漆段车身切换为高 clearcoat 亮面材质——与面漆段对比光泽差异。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('播放五段输送', () => runDemo(), true));
    const hud = hudCard([
      ['清漆调制', 'cl'], ['清漆喷涂', 'cp'], ['外观检查', 'ok'], ['光泽', 'gl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cl', demoStep >= 5 ? '双组分调漆 ✓' : '待调制');
      hud.set('cp', demoStep >= 5 ? '罩光喷涂中' : demoStep > 5 ? '喷涂完成' : '待喷涂');
      hud.set('ok', demoStep > 5 ? '泽度/橘皮检查' : '—');
      hud.set('gl', demoStep >= 5 ? '高光亮面' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(5); },
  cam: { pos: [19.5, 4.8, 9], tgt: [16, 2.6, 0.2] },
});
CHAPTERS.push({
  title: '缺陷分支：流挂/针孔（双向）',
  lesson: `<p><b>双向注入演示</b>：流量 130 → D=50μm 超上限 → <b>流挂告警</b>+漆面橙色条痕；喷距 35 → D=23μm 低于下限 → <b>针孔告警</b>+针孔点标。回调参数（20cm/100）→ D=35μm 窗口内 → 告警解除。</p><p>标准依据：五级 4.2.1「能识别颗粒、流挂等涂装常见油漆缺陷」；四级 4.4.1「能识别缩孔、针孔、橘皮等各类油漆缺陷」；4.4.2/4.4.3「打磨、抛光修复」。缺陷识别是涂装生产线操作工的核心质检能力。</p>`,
  mount(c) {
    c.appendChild(mkChips([['std', '标准参数（20cm/100）'], ['sag', '注入流挂（流量 130）'], ['pinch', '注入针孔（喷距 35）']], state.sag ? 'sag' : state.pinch ? 'pinch' : 'std', (k) => { k === 'sag' ? injectSag() : k === 'pinch' ? injectPinch() : restorePaint(); this._sync(); }));
    c.appendChild(mkWideBtn('漆膜质量复核', () => checkFilm(), true));
    const hud = hudCard([
      ['漆膜厚度', 'th'], ['流挂', 'sg'], ['针孔', 'pn'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('th', `${calcThick().toFixed(1)} μm`);
      hud.set('sg', state.sag ? '告警 ⚠' : '—');
      hud.set('pn', state.pinch ? '告警 ⚠' : '—');
      hud.set('act', state.sag ? '调低流量' : state.pinch ? '回调喷距' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(4); },
  cam: { pos: [11.5, 3.6, 6.4], tgt: [8.2, 2.0, 1.2] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：五段顺序、电泳特点、机器人急停、流挂主因、针孔成因与膜厚测量。六题全对，涂装车间五段线的工艺要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  enter() { demoSet(6); },
  cam: { pos: [6, 10, 24], tgt: [0, 3, 0] },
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
    const key = 'edulab-gjapt-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'body-near', 'robot-near', 'spray-near', 'eddy-near', 'pretreat-near', 'defect-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 5) { injectSag(); } // 分支章注入流挂告警态
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    if (['spray-near', 'robot-near', 'body-near', 'defect-near'].includes(SHOT)) demoSet(4); // 面漆段定格：粒子流可视
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  stepPaint(0.001);
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
let hudTick = 0;
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepPaint(dt);
  stepLabels();
  hudTick += dt;
  if (hudTick > 0.25) { hudTick = 0; hudRefresh(); }
  renderer.render(scene, camera);
}
function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjAutoPainting = {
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
  setParams(o) { Object.assign(P, o); applyPaint(); },
  runDemo,
  demoSet,
  injectSag,
  injectPinch,
  restorePaint,
  checkFilm,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      dist: P.dist,
      flow: P.flow,
      thick: calcThick(),
      sag: state.sag,
      pinch: state.pinch,
      alarm: state.alarm,
      demoStep,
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
  stagePadBuild();
  lineBuild();
  pretreatBuild();
  eddyBuild();
  boothBuild();
  robotBuild();
  bodyBuild();
  defectBuild();
  bindParts(machine);
  scene.add(machine);
  applyStageVisuals();
  applyPaint();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjAutoPainting.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-auto-painting] boot failed:', err);
}
window.addEventListener('resize', onResize);
