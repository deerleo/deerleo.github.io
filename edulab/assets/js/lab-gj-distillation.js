/* EduLab · 工匠学院 lab-gj-distillation.js — 精馏塔与化工单元操作三维互动实训（化工总控工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人社厅发〔2019〕107 号）。
     文本型标准已抽取全文核对术语（开车操作法/工艺参数调节/巡回检查/液位与温度参数异常/
     倒空置换 等），页面只标注标准名称与编码，不编造条目号。
   教学核心：精馏塔剖视（塔板 8 层+降液管+受液盘）→ 塔顶冷凝器 → 回流罐 → 回流/采出，
     塔釜再沸器蒸汽加热；回流比/进料温度/蒸汽量三参数 → 温度分布与纯度模拟联动；
     液泛/漏液/分离不足工况告警；开车顺序分支。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m。塔体 Ø1.3 × 8.2 m，塔板 8 层
const TOWER = { x: 0, z: -0.5, r: 0.65, y0: 1.2, h: 8.2 };
const TRAY_Y = [2.4, 3.15, 3.9, 4.65, 5.4, 6.15, 6.9, 7.65]; // 8 层塔板（自下而上）
const FEED_TRAY = 3;                                        // 进料板（自下数第 4 层）
const CUT_DEG = 300;                                        // 剖视开口角（开口朝 +Z 观察者）

// 用户参数（跨章共享）
const P = { R: 4.0, feedT: 60, steam: 60 };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 精馏装置。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x121a22, 30, 90);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(7.0, 6.6, 11.5);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 1.4;
  controls.maxDistance = 60;
  controls.target.set(0, 5.2, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.9));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
  keyLight.position.set(10, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 16; keyLight.shadow.camera.bottom = -16;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-11, 9, -8);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 50, 44, 2);
  topl.position.set(0, 12, 6);
  scene.add(topl);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2a3844');
  gr.addColorStop(0.45, '#17222b');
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
  gr.addColorStop(0, '#e6edf3'); gr.addColorStop(0.5, '#96a2ae'); gr.addColorStop(1, '#3b444c');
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
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0x9aa6b0, roughness: 0.38, metalness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide }),
  vessel: () => new THREE.MeshPhysicalMaterial({ color: 0xa6b2bc, roughness: 0.4, metalness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
  tray: () => stdMat(0x6e7a84, 0.5, 0.55),
  liquid: () => new THREE.MeshStandardMaterial({ color: 0x39a2c8, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.8 }),
  pipe: () => stdMat(0xa8b2ba, 0.42, 0.5),
  pipeSteam: () => stdMat(0xc4553a, 0.45, 0.35),
  pipeWater: () => stdMat(0x3a72b8, 0.45, 0.35),
  insulation: () => stdMat(0xb9c0c4, 0.6, 0.15),
  handwheel: () => stdMat(0xc44238, 0.45, 0.3),
  pumpBody: () => stdMat(0x3d6a8f, 0.45, 0.4),
  motor: () => stdMat(0x39424c, 0.5, 0.35),
  panel: () => new THREE.MeshPhysicalMaterial({ color: 0xe4e2da, roughness: 0.5, metalness: 0.05, clearcoat: 0.3 }),
  gaugeFace: () => stdMat(0xf2f0e8, 0.4, 0.02),
  gaugeRim: () => stdMat(0x39424c, 0.4, 0.5),
  flame: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffa840, emissiveIntensity: 1.2, roughness: 0.4 }),
  bubbles: () => new THREE.MeshBasicMaterial({ color: 0xdff2fb, transparent: true, opacity: 0.9 }),
  steel: () => stdMat(0x7c868e, 0.45, 0.7),
  rail: () => stdMat(0xc9a24a, 0.42, 0.6),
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

/* 管道工厂：沿 CatmullRom 曲线的 TubeGeometry */
function makePipe(pts, radius, mat) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, 40, radius, 10, false);
  const o = mesh(geo, mat, { cast: true });
  o.userData.curve = curve;
  return o;
}

/* 部件注册表（点选识别 + 标签）— 10 个 ≥8 */
const PARTS = [
  { key: 'tower', name: '精馏塔塔体（剖视）', anchor: [1.15, 6.4, 0.6], desc: '塔体提供气液接触空间；剖视开口可见内部塔板。塔顶引出蒸汽去冷凝器，塔釜接再沸器。' },
  { key: 'tray', name: '塔板（8 层）', anchor: [0.8, 4.65, 0.3], desc: '气液逐级接触的场所：液体沿降液管下行，蒸汽穿过板孔鼓泡上升——一层塔板≈一次部分冷凝+部分汽化。' },
  { key: 'condenser', name: '塔顶冷凝器', anchor: [0.9, 10.3, 0.3], desc: '将塔顶蒸汽冷凝为液体，提供回流与塔顶产品的来源；冷却水量影响冷凝效果。' },
  { key: 'drum', name: '回流罐', anchor: [3.3, 9.3, 0.4], desc: '收集冷凝液，一部分经回流泵打回塔顶（回流），一部分作为塔顶产品采出。' },
  { key: 'reboiler', name: '再沸器', anchor: [-1.3, 1.9, 0.7], desc: '用蒸汽加热塔釜液产生上升蒸汽，为精馏提供气相回流——塔的热量来源。' },
  { key: 'pump', name: '进料泵', anchor: [-1.9, 1.2, 1.9], desc: '将原料连续送入进料板；进料量与进料热状态是主要扰动来源。' },
  { key: 'valve', name: '采出调节阀', anchor: [4.3, 8.7, 1.2], desc: '手动/自动调节塔顶采出量；采出与回流的比例（D/L）配合回流比决定分离效果。' },
  { key: 'panel', name: '仪表盘（TI/LI 读数）', anchor: [1.6, 4.7, 1.5], desc: '现场仪表：温度/液位指示。总控工通过温度分布判断塔内分离状态。' },
  { key: 'refluxline', name: '回流管线', anchor: [-0.9, 8.2, 0.6], desc: '回流罐→塔顶的液相管线；回流是塔内逐级传质传热的"冷相回流"，精馏的灵魂。' },
  { key: 'platform', name: '操作平台与护栏', anchor: [-1.4, 5.0, 0.9], desc: '巡检平台：总控工定期巡回检查现场仪表、阀门开度与跑冒滴漏。' },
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
let trayLiquids = [], trayDiscs = [];
let bubbleMesh, flowMesh, drumLevel, panelTex, panelCanvas;
let pipes = {};
let bubbles = [], flowDots = [];
let rngSeed = 20261119;
function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return (rngSeed - 1) / 2147483646; }

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(44, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const edge = mesh(new THREE.RingGeometry(38, 39, 64), new THREE.MeshBasicMaterial({ color: 0x3d4a55, transparent: true, opacity: 0.5 }), { r: [-Math.PI / 2, 0, 0], p: [0, 0.01, 0] });
  const lines = [];
  for (let i = -5; i <= 5; i++) lines.push([box(0.05, 0.01, 18), i * 2.4, 0.02, 0]);
  scene.add(groundDisc, edge, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.3 })));
  // 塔基础裙座
  const skirt = mesh(cyl(0.72, 0.8, 1.2, 32), CM.insulation(), { p: [TOWER.x, 0.6, TOWER.z], cast: true, recv: true });
  skirt.name = 'part-tower';
  scene.add(skirt);
}

/* 塔体（剖视弧形壳）+ 塔板 + 降液管 + 受液盘 */
function towerBuild() {
  const g = partGroup('tower');
  // 剖口朝 +Z 观察侧：弧段覆盖 [30°, 330°]，开口缺口居中于 0°（+Z）
  const start = Math.PI / 6;
  const shell = mesh(new THREE.CylinderGeometry(TOWER.r, TOWER.r, TOWER.h, 48, 1, true, start, (CUT_DEG / 360) * Math.PI * 2), CM.shell(), { p: [TOWER.x, TOWER.y0 + TOWER.h / 2, TOWER.z], cast: true, recv: true });
  g.add(shell);
  // 顶底封头（椭圆头盖，避开剖口：用整个球冠封上口即可）
  const headTop = mesh(new THREE.SphereGeometry(TOWER.r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), CM.vessel(), { p: [TOWER.x, TOWER.y0 + TOWER.h, TOWER.z], cast: true });
  headTop.scale.y = 0.5;
  g.add(headTop);
  const headBot = mesh(new THREE.SphereGeometry(TOWER.r, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), CM.vessel(), { p: [TOWER.x, TOWER.y0, TOWER.z], cast: true });
  headBot.scale.y = 0.5;
  g.add(headBot);
  // 法兰圈
  g.add(bakedMesh([
    [cyl(0.72, 0.72, 0.08, 32), TOWER.x, TOWER.y0 + TOWER.h, TOWER.z],
    [cyl(0.72, 0.72, 0.08, 32), TOWER.x, TOWER.y0, TOWER.z],
  ], CM.vessel()));
  // 剖口纵筋（两条）
  const openHalf = ((360 - CUT_DEG) / 2) * (Math.PI / 180);
  const a0 = start + openHalf, a1 = start + (CUT_DEG / 360) * Math.PI * 2 - openHalf;
  // 剖口边缘只在开口两侧：直接加两条竖板
  const lipA = mesh(box(0.05, TOWER.h, 0.12), CM.vessel(), { p: [TOWER.x + Math.sin(a0) * TOWER.r, TOWER.y0 + TOWER.h / 2, TOWER.z + Math.cos(a0) * TOWER.r], r: [0, a0, 0] });
  const lipB = mesh(box(0.05, TOWER.h, 0.12), CM.vessel(), { p: [TOWER.x + Math.sin(a1) * TOWER.r, TOWER.y0 + TOWER.h / 2, TOWER.z + Math.cos(a1) * TOWER.r], r: [0, a1, 0] });
  g.add(lipA, lipB);

  // 塔板组（part-tray）
  const tg = partGroup('tray');
  TRAY_Y.forEach((y, i) => {
    const yy = y;
    // 塔板盘（3/4 圆，留降液区）
    const disc = mesh(new THREE.CircleGeometry(TOWER.r - 0.05, 32), CM.tray(), { p: [TOWER.x, yy, TOWER.z], r: [-Math.PI / 2, 0, 0] });
    disc.material.side = THREE.DoubleSide;
    tg.add(disc);
    // 温度染色盘（参数联动换色）
    const tint = mesh(new THREE.CircleGeometry(TOWER.r - 0.07, 32), new THREE.MeshBasicMaterial({ color: 0x39a2c8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }), { p: [TOWER.x, yy + 0.02, TOWER.z], r: [-Math.PI / 2, 0, 0] });
    tg.add(tint);
    trayDiscs.push(tint);
    // 液层
    const liq = mesh(new THREE.CircleGeometry(TOWER.r - 0.09, 32), CM.liquid(), { p: [TOWER.x, yy + 0.035, TOWER.z], r: [-Math.PI / 2, 0, 0] });
    liq.material.opacity = 0.55;
    tg.add(liq);
    trayLiquids.push(liq);
    // 溢流堰（出口端）
    tg.add(mesh(box(0.8, 0.08, 0.05), CM.tray(), { p: [TOWER.x, yy + 0.07, TOWER.z + TOWER.r - 0.28] }));
    // 降液管（下到下一层）
    if (i < TRAY_Y.length - 1) {
      tg.add(mesh(box(0.16, TRAY_Y[i] - TRAY_Y[i + 1] + 0.15, 0.3), CM.tray(), { p: [TOWER.x - 0.42, yy - (TRAY_Y[i] - TRAY_Y[i + 1]) / 2, TOWER.z - 0.3], cast: true }));
    }
    // 泡罩（4 枚小帽，烘焙合并）
    const caps = [];
    [[0.25, 0.18], [-0.25, 0.18], [0.25, -0.2], [-0.25, -0.2]].forEach(([bx, bz]) => {
      caps.push([cyl(0.07, 0.07, 0.09, 10), TOWER.x + bx, yy + 0.09, TOWER.z + bz]);
    });
    tg.add(bakedMesh(caps, CM.steel()));
  });
  machine.add(g);
}

/* 塔顶冷凝器 + 回流罐 */
function overheadBuild() {
  // 冷凝器（卧式双管程壳体）
  const cg = partGroup('condenser');
  cg.add(mesh(cyl(0.4, 0.4, 1.7, 28), CM.vessel(), { r: [0, 0, Math.PI / 2], p: [0, 9.8, TOWER.z], cast: true }));
  cg.add(bakedMesh([
    [cyl(0.44, 0.44, 0.08, 28), 0.88, 9.8, TOWER.z],
    [cyl(0.44, 0.44, 0.08, 28), -0.88, 9.8, TOWER.z],
    [cyl(0.08, 0.08, 0.3, 12), 0, 10.18, TOWER.z],
    [cyl(0.08, 0.08, 0.3, 12), 0, 9.42, TOWER.z],
  ], CM.vessel()));
  // 鞍座
  cg.add(bakedMesh([
    [box(0.16, 0.5, 0.5), 0.5, 9.28, TOWER.z],
    [box(0.16, 0.5, 0.5), -0.5, 9.28, TOWER.z],
  ], CM.steel()));
  machine.add(cg);

  // 回流罐
  const dg = partGroup('drum');
  dg.add(mesh(cyl(0.45, 0.45, 1.6, 28), CM.vessel(), { r: [0, 0, Math.PI / 2], p: [2.8, 8.7, TOWER.z], cast: true }));
  dg.add(bakedMesh([
    [cyl(0.49, 0.49, 0.08, 28), 2.0, 8.7, TOWER.z],
    [cyl(0.49, 0.49, 0.08, 28), 3.6, 8.7, TOWER.z],
  ], CM.vessel()));
  dg.add(bakedMesh([
    [box(0.14, 0.55, 0.5), 2.4, 8.1, TOWER.z],
    [box(0.14, 0.55, 0.5), 3.2, 8.1, TOWER.z],
  ], CM.steel()));
  // 罐内液位
  drumLevel = mesh(cyl(0.43, 0.43, 0.4, 28), CM.liquid(), { r: [0, 0, Math.PI / 2], p: [2.8, 8.52, TOWER.z] });
  drumLevel.name = 'part-drum';
  dg.add(drumLevel);
  // 支架柱（从地面到罐底，钢结构）
  dg.add(bakedMesh([
    [box(0.12, 8.0, 0.12), 2.3, 4.0, TOWER.z + 0.3],
    [box(0.12, 8.0, 0.12), 3.3, 4.0, TOWER.z + 0.3],
    [box(0.12, 8.0, 0.12), 2.3, 4.0, TOWER.z - 0.3],
    [box(0.12, 8.0, 0.12), 3.3, 4.0, TOWER.z - 0.3],
    [box(1.3, 0.1, 0.9), 2.8, 7.95, TOWER.z],
  ], CM.steel()));
  machine.add(dg);
}

/* 再沸器 + 进料泵 + 管线 + 阀门 + 仪表盘 + 平台 */
function bottomBuild() {
  // 再沸器（立式热虹吸）
  const rg = partGroup('reboiler');
  rg.add(mesh(cyl(0.42, 0.42, 1.5, 28), CM.vessel(), { p: [-2.3, 1.9, TOWER.z], cast: true }));
  rg.add(bakedMesh([
    [cyl(0.46, 0.46, 0.08, 28), -2.3, 2.68, TOWER.z],
    [cyl(0.46, 0.46, 0.08, 28), -2.3, 1.12, TOWER.z],
  ], CM.vessel()));
  rg.add(mesh(box(0.9, 0.14, 0.9), CM.steel(), { p: [-2.3, 1.02, TOWER.z] }));
  // 蒸汽进口（红）+ 凝液出口
  rg.add(mesh(cyl(0.07, 0.07, 0.5, 12), CM.pipeSteam(), { p: [-2.7, 2.3, TOWER.z], r: [0, 0, Math.PI / 2] }));
  machine.add(rg);

  // 进料泵（电机+泵体+底座）
  const pg = partGroup('pump');
  pg.add(mesh(box(1.0, 0.12, 0.5), CM.steel(), { p: [-2.4, 0.56, 1.9] }));
  pg.add(mesh(cyl(0.26, 0.26, 0.6, 20), CM.motor(), { r: [0, 0, Math.PI / 2], p: [-2.75, 0.85, 1.9], cast: true }));
  pg.add(mesh(cyl(0.18, 0.22, 0.3, 18), CM.pumpBody(), { r: [0, 0, Math.PI / 2], p: [-2.25, 0.85, 1.9], cast: true }));
  machine.add(pg);

  /* 管线（part-refluxline 归回流组，其余归塔体组便于点选说明） */
  const pl = partGroup('refluxline');
  // ① 塔顶蒸汽 → 冷凝器
  pl.add(makePipe([[TOWER.x, TOWER.y0 + TOWER.h + 0.3, TOWER.z], [TOWER.x, 10.35, TOWER.z], [0, 10.35, TOWER.z], [0, 10.18, TOWER.z]], 0.09, CM.pipe));
  // ② 冷凝器 → 回流罐
  pl.add(makePipe([[0.88, 9.8, TOWER.z], [1.6, 9.8, TOWER.z], [2.0, 9.2, TOWER.z], [2.0, 8.85, TOWER.z]], 0.075, CM.pipe));
  // ③ 回流罐 → 塔顶回流（带回流调节段）
  pl.add(makePipe([[2.15, 8.55, TOWER.z], [1.0, 8.5, TOWER.z], [-0.35, 8.1, TOWER.z], [-0.5, 7.85, TOWER.z]], 0.07, CM.pipe));
  // ④ 馏出物采出（带手轮阀）
  pl.add(makePipe([[3.3, 8.5, TOWER.z + 0.1], [4.1, 8.5, TOWER.z + 0.4], [4.5, 8.5, TOWER.z + 0.4], [4.6, 8.2, TOWER.z + 0.4]], 0.07, CM.pipe));
  machine.add(pl);
  pipes.reflux = pl;

  const vt = partGroup('tower');
  // ⑤ 进料：泵 → 进料板
  vt.add(makePipe([[-2.2, 0.85, 1.9], [-2.2, 0.85, 1.2], [-0.9, 0.9, 0.4], [-0.55, 1.2, 0.1], [-0.5, TOWER.y0 + 0.8, 0], [-0.5, TRAY_Y[FEED_TRAY] + 0.15, TOWER.z + 0.3], [-0.2, TRAY_Y[FEED_TRAY] + 0.12, TOWER.z + 0.5]], 0.08, CM.pipe));
  // ⑥ 塔釜液 → 再沸器
  vt.add(makePipe([[-0.6, TOWER.y0 + 0.25, TOWER.z], [-1.6, 1.5, TOWER.z], [-1.85, 1.6, TOWER.z]], 0.09, CM.pipe));
  // ⑦ 再沸器蒸汽返回 → 塔釜
  vt.add(makePipe([[-2.3, 2.68, TOWER.z - 0.1], [-2.0, 3.0, TOWER.z], [-0.8, 2.2, TOWER.z], [-0.45, 1.9, TOWER.z]], 0.08, CM.pipe));
  // ⑧ 蒸汽总管 → 再沸器（红）
  vt.add(makePipe([[-4.6, 0.3, TOWER.z], [-4.2, 0.3, TOWER.z], [-3.4, 1.2, TOWER.z], [-2.85, 2.0, TOWER.z], [-2.85, 2.3, TOWER.z]], 0.08, CM.pipeSteam));
  // ⑨ 冷却水上下水（蓝，到冷凝器）
  vt.add(makePipe([[0.35, 10.18, TOWER.z + 0.12], [0.6, 10.2, TOWER.z + 0.3], [1.2, 8.6, TOWER.z + 0.6], [1.2, 0.5, TOWER.z + 0.6]], 0.06, CM.pipeWater));
  machine.add(vt);

  // 阀门（手轮 ×2：采出阀 + 蒸汽阀）
  const vg = partGroup('valve');
  const mkValve = (x, y, z) => {
    const v = new THREE.Group();
    v.add(mesh(cyl(0.1, 0.12, 0.18, 14), CM.steel(), { r: [0, 0, Math.PI / 2] }));
    v.add(mesh(cyl(0.03, 0.03, 0.16, 8), CM.steel(), { p: [0, 0.14, 0] }));
    const wheel = mesh(new THREE.TorusGeometry(0.11, 0.02, 6, 18), CM.handwheel(), { p: [0, 0.24, 0], r: [Math.PI / 2, 0, 0], cast: true });
    v.add(wheel);
    for (let k = 0; k < 3; k++) {
      v.add(mesh(box(0.02, 0.02, 0.2), CM.handwheel(), { p: [Math.cos(k * 2.09) * 0.055, 0.24, Math.sin(k * 2.09) * 0.055], r: [0, -k * 2.09, 0] }));
    }
    v.position.set(x, y, z);
    return v;
  };
  vg.add(mkValve(4.35, 8.62, TOWER.z + 0.4));
  const sv = mkValve(-3.4, 1.2, TOWER.z);
  sv.rotation.z = 0.6;
  vg.add(sv);
  machine.add(vg);

  // 仪表盘
  const bg = partGroup('panel');
  bg.add(mesh(cyl(0.07, 0.07, 2.6, 10), CM.steel(), { p: [1.6, 1.5, 1.35] }));
  bg.add(mesh(box(0.9, 0.7, 0.08), CM.panel(), { p: [1.6, 2.9, 1.35], cast: true }));
  bg.add(mesh(box(0.94, 0.06, 0.1), CM.panel(), { p: [1.6, 3.26, 1.35] }));
  // 两块表盘（CanvasTexture 读数）
  panelCanvas = document.createElement('canvas');
  panelCanvas.width = 256; panelCanvas.height = 96;
  drawPanel();
  panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.colorSpace = THREE.SRGBColorSpace;
  const readout = mesh(box(0.8, 0.3, 0.02), new THREE.MeshStandardMaterial({ map: panelTex, emissive: 0x224433, emissiveIntensity: 0.25, roughness: 0.5 }), { p: [1.6, 2.9, 1.4] });
  bg.add(readout);
  machine.add(bg);

  // 平台 + 护栏（part-platform）
  const pg2 = partGroup('platform');
  pg2.add(mesh(new THREE.TorusGeometry(1.0, 0.05, 8, 40), CM.steel(), { p: [TOWER.x, 5.0, TOWER.z], r: [Math.PI / 2, 0, 0] }));
  const deck = mesh(new THREE.RingGeometry(0.68, 1.3, 40, 1, Math.PI * 0.35, Math.PI * 1.3), CM.steel(), { p: [TOWER.x, 4.98, TOWER.z], r: [-Math.PI / 2, 0, 0] });
  deck.material = stdMat(0x5a646c, 0.6, 0.4);
  pg2.add(deck);
  const posts = [];
  for (let k = 0; k < 10; k++) {
    const a = Math.PI * 0.35 + (k / 9) * Math.PI * 1.3;
    posts.push([cyl(0.025, 0.025, 0.9, 8), TOWER.x + Math.cos(a) * 1.25, 5.42, TOWER.z + Math.sin(a) * 1.25]);
  }
  pg2.add(bakedMesh(posts, CM.rail()));
  pg2.add(mesh(new THREE.TorusGeometry(1.25, 0.02, 6, 40), CM.rail(), { p: [TOWER.x, 5.85, TOWER.z], r: [Math.PI / 2, 0, 0] }));
  machine.add(pg2);
}

function drawPanel() {
  const c = panelCanvas.getContext('2d');
  c.fillStyle = '#0e1a16';
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = '#7ee08a';
  c.font = '20px ui-monospace, monospace';
  c.fillText(`TI-101  ${sim.topT.toFixed(1)}°C`, 12, 34);
  c.fillText(`TI-102  ${sim.botT.toFixed(1)}°C`, 12, 66);
  c.fillStyle = '#ffd479';
  c.font = '16px ui-monospace, monospace';
  c.fillText(`R=${P.R.toFixed(1)}`, 186, 34);
  c.fillText(`F=${P.steam}%`, 186, 66);
  if (panelTex) panelTex.needsUpdate = true;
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

function mesh2(geo, mat, opts = {}) { return mesh(geo, mat, opts); }

/* ============================== 仿真引擎（参数 → 温度分布/纯度） ============================== */

const sim = {
  topT: 60, botT: 104, purity: 95,
  trayTemps: new Array(8).fill(80),
  alarm: null,
  flood: false, dry: false,
  running: true,          // 气泡/流动粒子开关
  startSteps: { steam: false, feed: false, draw: false },
  startOrder: '',
  cycles: 0,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* 教学稳态模型：回流比↑→纯度↑；蒸汽过大→液泛带液纯度掉；过小→分离不足；进料温度偏离泡点→扰动 */
function computeStates() {
  let purity = 90 + (P.R - 4) * 1.9;
  purity -= Math.max(0, P.steam - 85) * 0.35;        // 液泛带液
  purity -= Math.max(0, 18 - P.steam) * 0.6;         // 蒸汽不足
  purity -= Math.abs(P.feedT - 56) * 0.08;           // 进料热状态偏离
  purity = THREE.MathUtils.clamp(purity, 62, 99.6);
  sim.flood = P.steam > 88;
  sim.dry = P.steam < 18;
  const topT = 56 + (100 - purity) * 0.55 + (P.feedT - 60) * 0.05 + (P.steam - 60) * 0.02;
  const botT = 96 + P.steam * 0.14 - (P.R - 4) * 0.7;
  sim.purity = +purity.toFixed(1);
  sim.topT = +topT.toFixed(1);
  sim.botT = +botT.toFixed(1);
  // 塔板温度分布：i=0 塔釜（最热）→ i=7 塔顶（最冷），蒸汽大→梯度整体上移
  for (let i = 0; i < 8; i++) {
    const f = Math.pow((7 - i) / 7, 1.15);
    sim.trayTemps[i] = +(sim.topT + (sim.botT - sim.topT) * f).toFixed(1);
  }
  // 塔板染色盘联动
  trayDiscs.forEach((d, i) => d.material.color.setHex(tempColor(sim.trayTemps[i])));
  // 告警优先级
  if (sim.flood) setAlarmOnce(`液泛告警：蒸汽量 ${P.steam}% 过大，塔板持液被蒸汽带向上层（雾沫夹带），纯度下降`);
  else if (sim.dry) setAlarmOnce(`漏液/干板告警：蒸汽量 ${P.steam}% 不足，塔板漏液，气液接触中断`);
  else if (sim.purity < 86) setAlarmOnce(`分离不足：塔顶纯度 ${sim.purity}%（回流比 R=${P.R.toFixed(1)} 偏小或进料扰动），产品不合格`);
  else if (Math.abs(P.feedT - 56) > 24) setAlarmOnce(`进料热状态异常：进料温度 ${P.feedT}°C 偏离泡点，增加塔釜蒸汽负担`);
  else clearAlarm();
  drawPanel();
}
let lastAlarmMsg = '';
function setAlarmOnce(msg) {
  if (lastAlarmMsg !== msg) { lastAlarmMsg = msg; setAlarm(msg); }
  sim.alarm = msg;
}

/* 温度 → 颜色（蓝 50 → 青 65 → 绿 80 → 黄 95 → 橙 105 → 红 115+） */
function tempColor(t) {
  const stops = [[50, 0x3a6fd8], [65, 0x39a2c8], [80, 0x3fa96f], [95, 0xd8b23a], [105, 0xd97a2a], [118, 0xc94438]];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t <= stops[i + 1][0]) {
      const k = THREE.MathUtils.clamp((t - stops[i][0]) / (stops[i + 1][0] - stops[i][0]), 0, 1);
      return new THREE.Color(stops[i][1]).lerp(new THREE.Color(stops[i + 1][1]), k).getHex();
    }
  }
  return 0xc94438;
}

/* 开车流程分支：①建立全回流（蒸汽升温）→ ②进料 → ③采出 */
function startStep(key) {
  const S = sim.startSteps;
  if (key === 'steam') {
    if (S.steam) { toast('蒸汽已引入'); return; }
    S.steam = true;
    clearAlarm();
    toast('① 冷态开车：引入蒸汽升温，全回流建立中（F=0，D=0）', 'ok', 4200);
  } else if (key === 'reflux') {
    if (!S.steam) { setAlarm('顺序错误：回流未建立就进料——塔内温度梯度未形成，进料直穿塔板到釜底'); return; }
    if (S.feed) { toast('已进料'); return; }
    S.feed = true;
    clearAlarm();
    toast('② 全回流稳定后进料：进料量缓慢提至设计值', 'ok', 4200);
  } else if (key === 'draw') {
    if (!S.steam || !S.feed) { setAlarm('顺序错误：回流与进料未建立就采出——采出的只能是不合格的过渡馏分'); return; }
    if (S.draw) { toast('已在采出'); return; }
    S.draw = true;
    clearAlarm();
    toast('③ 分析合格后采出：按回流比 R 调节回流量与采出量', 'ok', 4200);
  }
  sim.startOrder = ['steam', 'reflux', 'feed', 'draw'].filter((k) => k !== 'reflux' ? S[k] : S.feed).map((k) => ({ steam: '①升温', feed: '②进料', draw: '③采出' }[k])).join('→');
}

/* ============================== 粒子（鼓泡 + 管内流动） ============================== */

const BUB_N = 44, FLOW_N = 30;
function initParticles() {
  bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), CM.bubbles(), BUB_N);
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bubbleMesh.frustumCulled = false;
  flowMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 6, 5), new THREE.MeshBasicMaterial({ color: 0x9fd8e8, transparent: true, opacity: 0.85 }), FLOW_N);
  flowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flowMesh.frustumCulled = false;
  const d = new THREE.Object3D();
  d.position.set(0, -60, 0);
  for (let i = 0; i < BUB_N; i++) bubbleMesh.setMatrixAt(i, d.matrix);
  for (let i = 0; i < FLOW_N; i++) flowMesh.setMatrixAt(i, d.matrix);
  scene.add(bubbleMesh, flowMesh);
  for (let i = 0; i < BUB_N; i++) {
    bubbles.push({ tray: i % 8, y: TRAY_Y[i % 8], x: (rnd() - 0.5) * 0.7, z: (rnd() - 0.5) * 0.7, v: 0.5 + rnd() * 0.7 });
  }
  // 管内流动：绑 4 条代表性管线曲线
  const curves = [];
  pipes.reflux.children.forEach((m) => { if (m.userData.curve) curves.push(m.userData.curve); });
  machine.traverse((o) => {
    if (o.userData.curve && o.name === '' && o.parent && o.parent.name === 'part-tower') curves.push(o.userData.curve);
  });
  sim.flowCurves = curves.slice(0, 4);
  for (let i = 0; i < FLOW_N; i++) {
    flowDots.push({ c: i % Math.max(1, sim.flowCurves.length), t: rnd() });
  }
}
function stepParticles(dt) {
  if (!sim.running) return;
  const dummy = new THREE.Object3D();
  // 鼓泡
  let k = 0;
  for (const b of bubbles) {
    b.y += b.v * dt * (sim.flood ? 1.8 : 1);
    if (b.y > TRAY_Y[b.tray] + 0.6) {
      b.y = TRAY_Y[b.tray] + 0.06;
      b.x = (rnd() - 0.5) * 0.7; b.z = (rnd() - 0.5) * 0.7;
    }
    dummy.position.set(TOWER.x + b.x, b.y, TOWER.z + b.z);
    const s = 0.6 + Math.min(1, (b.y - TRAY_Y[b.tray]) / 0.6) * 0.8;
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    bubbleMesh.setMatrixAt(k++, dummy.matrix);
  }
  bubbleMesh.instanceMatrix.needsUpdate = true;
  // 管内流动
  const speed = 0.06 + P.steam / 400;
  for (let i = 0; i < FLOW_N; i++) {
    const f = flowDots[i];
    if (!sim.flowCurves.length) break;
    f.t += dt * speed;
    if (f.t > 1) f.t -= 1;
    const c = sim.flowCurves[f.c];
    if (!c) continue;
    c.getPointAt(Math.min(f.t, 1), dummy.position);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    flowMesh.setMatrixAt(i, dummy.matrix);
  }
  flowMesh.instanceMatrix.needsUpdate = true;
}

/* ============================== 相机与章节机位 ============================== */

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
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
  front: { pos: [5.6, 6.4, 11.5], tgt: [0, 5.2, 0] },
  side: { pos: [11, 6, 3], tgt: [0, 5.2, 0] },
  left: { pos: [-10.5, 6, 3.4], tgt: [0, 5.2, 0] },
  right: { pos: [11, 6.4, 2.6], tgt: [0, 5.2, 0] },
  top: { pos: [0, 15, 0.01], tgt: [0, 5, 0] },
  near: { pos: [2.2, 5.8, 3.4], tgt: [0, 5.2, -0.5] },
  far: { pos: [4, 9.5, 18], tgt: [0, 5.4, 0] },
  'tray-near': { pos: [1.7, 4.7, 2.5], tgt: [0, 4.5, -0.5] },
  'reboiler-near': { pos: [-0.9, 2.4, 2.3], tgt: [-2.3, 1.8, -0.5] },
  'condenser-near': { pos: [1.7, 10.6, 2.6], tgt: [0.2, 9.8, -0.5] },
  'panel-near': { pos: [2.5, 3.3, 2.8], tgt: [1.6, 2.95, 1.35] },
};

/* ============================== UI 工厂 ============================== */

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
    v.copy(d._anchor);
    v.project(camera);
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
  { q: '精馏操作中"回流"的作用是？', opts: ['给塔降温', '提供液相回流，与上升蒸汽逐级传质传热', '冲洗塔板', '防止塔超压'], correct: 1, why: '回流是精馏的灵魂：塔顶冷凝液打回塔顶，与上升蒸汽逐级接触，越往上越富集轻组分——没有回流就没有分离。' },
  { q: '增大回流比 R（其他条件不变），塔顶产品纯度会？', opts: ['下降', '基本不变', '升高，但能耗增加', '先升后降到零'], correct: 2, why: '回流比增大分离推动力增强、纯度升高，但蒸汽/冷却水能耗也随之增加——第 4 章滑块可验证。' },
  { q: '塔内"液泛"的典型原因是？', opts: ['蒸汽量过大，塔板持液被托起无法下行', '回流太小', '进料温度太低', '采出太多'], correct: 0, why: '气速超过液泛点，液体被气体托住无法沿降液管下行，塔压差剧增、纯度骤降——把蒸汽量拉到 90% 可在本页复现。' },
  { q: '塔板温度自下而上的分布规律是？', opts: ['自下而上逐渐降低', '自下而上逐渐升高', '随机波动', '全部相同'], correct: 0, why: '塔釜重组分多温度最高，塔顶轻组分多温度最低——温度分布是判断分离状态的"体温计"（第 3 章染色盘）。' },
  { q: '正常开车顺序是？', opts: ['先采出→再进料→后建立回流', '建立全回流→进料→合格后采出', '同时全开', '无所谓顺序'], correct: 1, why: '先建立全回流让温度梯度和持液稳定，进料后分析合格才能采出——顺序错会采出大量不合格品（第 6 章分支）。' },
  { q: '发现塔顶温度快速升高，最可能的情况是？', opts: ['塔顶重组分增多/轻组分减少，纯度下降', '纯度升高', '冷却水太多', '正常波动'], correct: 0, why: '塔顶温度与塔顶组成对应：温度升高说明轻组分减少（重组分上窜）——应检查回流与进料扰动，及时调参。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '回流、温度分布、开车顺序都过关，可以去外操岗位了。' : '回看第 4/6 章：回流比调节与开车顺序是总控工的基本功。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '精馏原理与流程',
  cam: { pos: [7.0, 6.6, 11.5], tgt: [0, 5.2, 0] },
  lesson: `<p>精馏 = <b>多次部分汽化 + 部分冷凝</b>的逐级组合：塔釜再沸器提供上升蒸汽，塔顶冷凝器提供下行液体，气液在每层塔板上传质传热——轻组分上富集、重组分下富集。</p>
<p>物料走向：<b>进料泵 → 进料板 → 塔顶蒸汽 → 冷凝器 → 回流罐 → 回流+采出</b>；塔釜液 → 再沸器 → 蒸汽返回塔内。</p>
<p>点击设备看功能说明，「模型标签」一键标注 10 项。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角走一遍物料流程，点击设备看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['塔顶温度 TI-101', 't1', '—'],
      ['塔底温度 TI-102', 't2', '—'],
      ['塔顶纯度', 'pu', '—'],
      ['回流比 R', 'rr', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.t1.textContent = `${sim.topT.toFixed(1)} °C`;
    c.t2.textContent = `${sim.botT.toFixed(1)} °C`;
    c.pu.textContent = `${sim.purity} %`;
    c.rr.textContent = P.R.toFixed(1);
  },
});

CHAPTERS.push({
  title: '塔设备结构',
  cam: { pos: [2.8, 5.6, 4.4], tgt: [0, 5.0, -0.5] },
  lesson: `<p>板式塔内部：<b>塔板</b>（气液接触）、<b>溢流堰</b>（维持液层）、<b>降液管</b>（液体逐层下行）、<b>泡罩</b>（蒸汽分散鼓泡）。</p>
<p>观察要点：液体自上而下逐板流动，蒸汽自下而上逐板鼓泡——<span class="hl">逆流接触</span>是精馏传质的几何基础。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看塔板特写', () => { flyTo(VIEW_CAMS['tray-near'].pos, VIEW_CAMS['tray-near'].tgt); setPicked('tray'); }));
    c.appendChild(mkBtn('看平台护栏', () => { flyTo([-3.6, 5.8, 4.6], [-0.6, 5.0, 0]); setPicked('platform'); }));
    c.appendChild(mkHint('剖视开口朝你：塔板上的蓝点是液层，小柱是泡罩，斜管是降液管'));
  },
  hud(box) {
    const c = hudCard([
      ['塔板数', 'tn', '8 层（教学）'],
      ['进料板', 'ft', `自下第 ${FEED_TRAY + 1} 层`],
      ['塔径', 'td', 'Ø1.3 m'],
      ['塔高', 'th', '8.2 m'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '温度分布与操作线',
  cam: { pos: [3.4, 5.4, 5.4], tgt: [0, 5.0, -0.5] },
  lesson: `<p>正常操作时塔内温度<b>自下而上递减</b>：塔釜接近重组分沸点，塔顶接近轻组分沸点。每层塔板对应一个温度——读温度分布就能判断分离状态。</p>
<p>塔板染色盘按温度实时着色（蓝→青→绿→黄→红）。调蒸汽量或回流比，看染色分布整体移动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '再沸器蒸汽量', min: 0, max: 100, step: 5, value: P.steam, unit: ' %', onInput: (v) => { P.steam = v; computeStates(); } }));
    c.appendChild(mkSlider({ label: '回流比 R', min: 1, max: 10, step: 0.5, value: P.R, onInput: (v) => { P.R = v; computeStates(); } }));
    const legend = el('div', 'mat-chips');
    [[50, '50°C'], [70, '70°C'], [90, '90°C'], [110, '110°C']].forEach(([t, label]) => {
      const hex = '#' + tempColor(t).toString(16).padStart(6, '0');
      const b = el('button', 'mat-chip', `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${hex};margin-right:4px"></span>${label}`);
      b.style.cursor = 'default';
      legend.appendChild(b);
    });
    c.appendChild(legend);
    c.appendChild(mkHint('蒸汽拉到 90% 看整塔"变红"——这就是液泛前的温度征兆'));
  },
  hud(box) {
    const c = hudCard([
      ['塔顶 TI-101', 't1', '—'],
      ['中部 TI-105', 't5', '—'],
      ['塔底 TI-102', 't2', '—'],
      ['分布形态', 'sh', '正常'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.t1.textContent = `${sim.trayTemps[7].toFixed(1)} °C`;
    c.t5.textContent = `${sim.trayTemps[4].toFixed(1)} °C`;
    c.t2.textContent = `${sim.trayTemps[0].toFixed(1)} °C`;
    c.sh.innerHTML = sim.flood ? '<span class="ev-bad">温度整体上移（液泛征兆）</span>' : sim.dry ? '<span class="ev-bad">温度整体下移（漏液）</span>' : '正常梯度';
  },
});

CHAPTERS.push({
  title: '回流比调节',
  cam: { pos: [4.0, 9.2, 6.2], tgt: [1.4, 8.8, -0.5] },
  lesson: `<p>回流比 R = 回流量 L / 采出量 D。<b>R 越大分离越好、能耗越高</b>；R 减小产品纯度下降——操作就是在纯度与能耗之间找平衡点。</p>
<p>右栏拖动 R，观察塔顶纯度与冷凝器/回流管线的变化。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '回流比 R', min: 1, max: 10, step: 0.5, value: P.R, onInput: (v) => { P.R = v; computeStates(); } }));
    c.appendChild(mkSlider({ label: '再沸器蒸汽量', min: 0, max: 100, step: 5, value: P.steam, unit: ' %', onInput: (v) => { P.steam = v; computeStates(); } }));
    c.appendChild(mkBtn('看回流罐特写', () => { flyTo([4.2, 9.4, 2.6], [2.8, 8.7, -0.5]); setPicked('drum'); }));
    c.appendChild(mkHint('把 R 从 4 拖到 1.5：纯度跌破 86% 触发「分离不足」告警——这就是"回流是精馏灵魂"的反证'));
  },
  hud(box) {
    const c = hudCard([
      ['回流比 R', 'rr', '—'],
      ['塔顶纯度', 'pu', '—'],
      ['蒸汽量', 'st', '—'],
      ['能耗趋势', 'ec', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rr.textContent = P.R.toFixed(1);
    c.pu.innerHTML = sim.purity < 86 ? `<span class="ev-bad">${sim.purity} %</span>` : `<span class="ev-good">${sim.purity} %</span>`;
    c.st.textContent = `${P.steam} %`;
    c.ec.textContent = P.steam > 70 ? '偏高' : P.steam < 30 ? '偏低' : '正常';
  },
});

CHAPTERS.push({
  title: '塔顶塔底产品控制',
  cam: { pos: [5.0, 7.8, 7.4], tgt: [0.8, 7.6, -0.5] },
  lesson: `<p>两端产品质量控制：<b>塔顶</b>——回流比 R 与采出量配合，温度 TI-101 是纯度的"体温计"；<b>塔底</b>——蒸汽量与采出配合，TI-102 稳定在工艺指标内。</p>
<p>进料温度（热状态）也是扰动源：偏离泡点会加重塔釜负担。右栏三参数联动实验。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '回流比 R', min: 1, max: 10, step: 0.5, value: P.R, onInput: (v) => { P.R = v; computeStates(); } }));
    c.appendChild(mkSlider({ label: '进料温度', min: 20, max: 100, step: 5, value: P.feedT, unit: ' °C', onInput: (v) => { P.feedT = v; computeStates(); } }));
    c.appendChild(mkSlider({ label: '再沸器蒸汽量', min: 0, max: 100, step: 5, value: P.steam, unit: ' %', onInput: (v) => { P.steam = v; computeStates(); } }));
    c.appendChild(mkBtn('看采出阀', () => { flyTo([5.4, 9.2, 2.6], [4.35, 8.6, 0]); setPicked('valve'); }));
    c.appendChild(mkHint('进料温度拉到 20°C（过冷进料）：塔釜温度被拉低、蒸汽负担加重的联动即刻可见'));
  },
  hud(box) {
    const c = hudCard([
      ['塔顶纯度', 'pu', '—'],
      ['TI-101 塔顶', 't1', '—'],
      ['TI-102 塔底', 't2', '—'],
      ['进料热状态', 'fs', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pu.innerHTML = sim.purity < 86 ? `<span class="ev-bad">${sim.purity} %</span>` : `<span class="ev-good">${sim.purity} %</span>`;
    c.t1.textContent = `${sim.topT.toFixed(1)} °C`;
    c.t2.textContent = `${sim.botT.toFixed(1)} °C`;
    c.fs.textContent = Math.abs(P.feedT - 56) > 24 ? '偏离泡点' : '接近泡点';
  },
});

CHAPTERS.push({
  title: '异常工况辨识与开车',
  cam: { pos: [3.8, 5.2, 6.0], tgt: [0, 4.6, -0.5] },
  lesson: `<p>三类典型工况：<b>液泛</b>（蒸汽过大，压差剧增、温度整体上移）、<b>漏液/干板</b>（蒸汽过小，气液接触中断）、<b>分离不足</b>（回流比小或进料扰动，纯度掉）。</p>
<p class="hl">开车顺序分支</span>：①蒸汽升温建立全回流 → ②进料 → ③分析合格后采出。跳步会被告警拦下。</p>
<p>右侧滑块把蒸汽拉到 90% / 10% 亲手复现液泛与漏液。</p>`.replace('<p class="hl">开车顺序分支</span>：', '<p class="hl">开车顺序分支：'),
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按 ①引入蒸汽建立全回流 → ②进料 → ③采出 的顺序点；试试跳步看告警。');
    const steps = el('div', 'gj-steps');
    const mkStep = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => {
        startStep(key);
        if (key === 'steam' && sim.startSteps.steam) b.classList.add('done');
        if (key === 'reflux' && sim.startSteps.feed) b.classList.add('done');
        if (key === 'draw' && sim.startSteps.draw) b.classList.add('done');
        cap.textContent = sim.alarm ? `⚠ ${sim.alarm}` : `进度：${sim.startSteps.steam ? '①已升温 ' : ''}${sim.startSteps.feed ? '②已进料 ' : ''}${sim.startSteps.draw ? '③已采出' : '……'}`;
      });
      steps.appendChild(b);
      return b;
    };
    mkStep('① 引入蒸汽·建立全回流', 'steam');
    mkStep('② 进料', 'reflux');
    mkStep('③ 分析合格后采出', 'draw');
    c.append(cap, steps);
    c.appendChild(mkSlider({ label: '再沸器蒸汽量（复现工况）', min: 0, max: 100, step: 5, value: P.steam, unit: ' %', onInput: (v) => { P.steam = v; computeStates(); } }));
    c.appendChild(mkHint('液泛（>88%）/漏液（<18%）会实时告警并改变鼓泡强度'));
  },
  hud(box) {
    const c = hudCard([
      ['工况', 'wc', '正常'],
      ['开车进度', 'sd', '未开始'],
      ['塔压差', 'dp', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.wc.innerHTML = sim.flood ? '<span class="ev-bad">液泛</span>' : sim.dry ? '<span class="ev-bad">漏液/干板</span>' : sim.purity < 86 ? '<span class="ev-bad">分离不足</span>' : '<span class="ev-good">正常</span>';
    c.sd.textContent = ['未开始', '①升温', '①②进料', '①②③全流程'][(sim.startSteps.steam ? 1 : 0) + (sim.startSteps.feed ? 1 : 0) + (sim.startSteps.draw ? 1 : 0)];
    c.dp.textContent = sim.flood ? '剧增' : sim.dry ? '偏低' : '稳定';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [6.4, 6.8, 12], tgt: [0, 5.4, 0] },
  lesson: `<p>化工总控工操作要点（对应标准「生产操作/故障判断」要求）：</p>
<div class="gj-safe">
<div>开车按操作法：<b>建立全回流→进料→采出</b>，不得跳步</div>
<div>工艺参数调节<b>缓慢进行</b>，防止大幅波动</div>
<div>巡回检查<b>温度/压力/液位/流量</b>四要素</div>
<div>液泛征兆：压差剧增+温度整体上移，<b>先降蒸汽</b></div>
<div>漏液征兆：压差偏低+温度下移，<b>先提蒸汽</b></div>
<div>发现<b>跑冒滴漏</b>立即上报处理</div>
<div>蒸汽阀门开关<b>缓开缓关</b>防水击</div>
<div>异常先<b>稳定工况</b>再找原因，必要时停车</div>
<div>停车按操作法<b>降温降压、倒空置换</b></div>
<div>警示牌按规<b>识读、悬挂</b>，未经许可不得摘</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先通读左侧要点，点「开始随堂检测」——答完即时亮分'));
    c.appendChild(mkWideBtn('📝 开始随堂检测（6 题）', () => quizOpen(), true));
    if (quiz.best) c.appendChild(mkWideBtn('查看上次成绩', () => { toast(`最好成绩 ${quiz.best}/${QUESTIONS.length} 题`, 'ok'); }));
  },
  hud(box) {
    const c = hudCard([
      ['检测题数', 'total', `${QUESTIONS.length} 题`],
      ['最好成绩', 'best', quiz.best ? `${quiz.best} / ${QUESTIONS.length}` : '—'],
      ['及格线', 'pass', '80 分（答对 5 题）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

/* ============================== 顶栏工具与重置 ============================== */

function resetAll() {
  Object.assign(P, { R: 4.0, feedT: 60, steam: 60 });
  sim.startSteps = { steam: false, feed: false, draw: false };
  sim.running = true;
  computeStates();
  closeQuiz();
  toast('已重置：参数回工艺指标、开车进度清零', 'ok');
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
    const key = 'edulab-gjds-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tray-near', 'reboiler-near', 'condenser-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { P.steam = 75; }      // 温度分布章：梯度明显
    if (i === 5) {                       // 开车章：①②已完成，蒸汽正常
      sim.startSteps.steam = true; sim.startSteps.feed = true;
    }
    computeStates();
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    computeStates();
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  // 粒子定格几颗
  sim.running = true;
  stepParticles(0.05);
  camTween.on = false;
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
  if (!STILL) stepParticles(dt);
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjDistillation = {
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
  setParams(o) { Object.assign(P, o); computeStates(); },
  startStep,
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      R: P.R, feedT: P.feedT, steam: P.steam,
      purity: sim.purity, topT: sim.topT, botT: sim.botT,
      trayTemps: [...sim.trayTemps],
      flood: sim.flood, dry: sim.dry,
      alarm: sim.alarm,
      steps: { ...sim.startSteps },
      running: sim.running,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  floorBuild();
  towerBuild();
  overheadBuild();
  bottomBuild();
  bindParts(machine);
  scene.add(machine);
  initParticles();
  sim.running = true;
  computeStates();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjDistillation.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-distillation] boot failed:', err);
}
