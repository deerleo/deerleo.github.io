/* EduLab · 工匠学院 lab-gj-absorption-column.js — 吸收塔操作三维互动实训（化工方向·填料吸收塔）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由填料精馏塔版复制改编（GJ-06 批 GJ-53）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人力资源社会保障部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（吸收质/吸收剂/液气比/传质单元/出口浓度/气液逆流/液泛）与通用吸收教材一致。
   教学核心：填料吸收塔（气液逆流，混合气上升+吸收剂喷淋下降）——
     液气比 L/G / 填料层高度 → 出口浓度与吸收效率联动（教学式 y_out = y_in·e^(−0.4×L/G×层数)）；
     气液逆流接触色变（上升气泡=气相，下降液滴=液相）；
     分支：液气比过低 → 吸收不达标告警（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m。塔体 Ø1.3 × 8.2 m，规整填料 3 段
const TOWER = { x: 0, z: -0.5, r: 0.65, y0: 1.2, h: 8.2 };
const PACK_BEDS = [                                    // 规整填料床层（自下而上）
  { y: 2.55, h: 1.45, name: '一段填料' },
  { y: 4.45, h: 1.45, name: '二段填料' },
  { y: 6.35, h: 1.45, name: '三段填料' },
];
const FEED_BED = 1;                                    // 进料位置：进料段填料上方
// 床层中点高度（温度梯度/气泡用，替代母版塔板位）
const PACK_MID = PACK_BEDS.map((b) => b.y + b.h / 2);
const CUT_DEG = 300;                                        // 剖视开口角（开口朝 +Z 观察者）

// 用户参数（跨章共享；本变体按填料塔工况重设：默认 R=4.5 / 进料 52℃ / 蒸汽 55%，液泛点 84%）
const P = { LG: 2.5, gasIn: 8, beds: 3 };   // 液气比 L/mol气 / 进口 CO₂ % / 填料层数（1~3）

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
// 规整填料薄板材质（金属浅灰，波纹阵列视觉）
const CM = {
  packing: () => stdMat(0xaab6bd, 0.4, 0.75),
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
  { key: 'tower', name: '填料吸收塔（塔体）', anchor: [0, 5, -0.4], desc: '立式填料塔：混合气自塔底上升，吸收剂自塔顶喷淋下降，气液逆流接触完成传质。' },
  { key: 'bed', name: '规整填料床层', anchor: [0, PACK_MID[1], -0.4], desc: '塔内填料提供气液接触面：每层传质单元逐步降低气相浓度——层数越多出口浓度越低（本页第 5 章层数滑块）。' },
  { key: 'overhead', name: '塔顶喷淋与出口', anchor: [0, 8.6, -0.4], desc: '吸收剂经分布器喷淋湿润填料；净化气自塔顶排出——液气比是吸收效果的第一杠杆。' },
  { key: 'bottom', name: '塔釜与吸收液出口', anchor: [-1.4, 1.2, -0.4], desc: '吸收完成后的富液自塔釜排出再生——塔釜液位与浓度需连续监测。' },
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
const BUB_N = 40, FLOW_N = 24;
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

/* 塔体（剖视弧形壳）+ 规整填料床层 + 分布器 + 再分布器 */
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

  // 规整填料段（part-packing，本变体核心）：支撑栅板 + 波纹薄板交叉阵列 + 床层染色 + 分布器
  const tg = partGroup('packing');
  PACK_BEDS.forEach((bed, bi) => {
    const rIn = TOWER.r - 0.07;
    // 支撑栅板（床底）
    tg.add(mesh(cyl(rIn, rIn, 0.06, 32), CM.tray(), { p: [TOWER.x, bed.y - 0.05, TOWER.z], r: [Math.PI / 2, 0, 0] }));
    // 床层温度染色筒（参数联动换色，淡色半透明）
    const tint = mesh(cyl(rIn - 0.02, rIn - 0.02, bed.h, 32), new THREE.MeshBasicMaterial({ color: 0x39a2c8, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }), { p: [TOWER.x, bed.y + bed.h / 2, TOWER.z] });
    tg.add(tint);
    trayDiscs.push(tint);
    // 波纹填料薄板阵列：两层交叉，各层 8 片竖向斜板（±28°），烘焙合并
    const plates = [];
    const layers = 7;
    for (let li = 0; li < layers; li++) {
      const yy = bed.y + 0.12 + (li / (layers - 1)) * (bed.h - 0.24);
      const tilt = (li % 2 === 0 ? 1 : -1) * 0.49; // ±28°
      for (let pi = 0; pi < 7; pi++) {
        const ang = (pi / 7) * Math.PI * 2 + (li % 2) * 0.45;
        const px = TOWER.x + Math.cos(ang) * 0.01;
        const pz = TOWER.z + Math.sin(ang) * 0.01;
        plates.push([box(rIn * 1.9, 0.028, rIn * 0.42), px, yy, pz, 0, ang, tilt * Math.sign(Math.cos(ang))]);
      }
    }
    tg.add(bakedMesh(plates, CM.packing()));
    // 床顶液体分布器（计 8 支管小环）
    const distY = bed.y + bed.h + 0.12;
    tg.add(mesh(cyl(rIn - 0.04, rIn - 0.04, 0.04, 32), CM.tray(), { p: [TOWER.x, distY, TOWER.z], r: [Math.PI / 2, 0, 0] }));
    const nozzles = [];
    for (let ni = 0; ni < 8; ni++) {
      const ang = (ni / 8) * Math.PI * 2;
      nozzles.push([cyl(0.03, 0.03, 0.1, 8), TOWER.x + Math.cos(ang) * (rIn - 0.15), distY - 0.07, TOWER.z + Math.sin(ang) * (rIn - 0.15)]);
    }
    tg.add(bakedMesh(nozzles, CM.steel()));
  });
  // 集液再分布器（进料段上方）
  tg.add(mesh(cyl(TOWER.r - 0.07, TOWER.r - 0.07, 0.1, 32), CM.liquid(), { p: [TOWER.x, (PACK_BEDS[0].y + PACK_BEDS[0].h + PACK_BEDS[1].y) / 2 + 0.08, TOWER.z], r: [Math.PI / 2, 0, 0] }));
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
  vt.add(makePipe([[-2.2, 0.85, 1.9], [-2.2, 0.85, 1.2], [-0.9, 0.9, 0.4], [-0.55, 1.2, 0.1], [-0.5, TOWER.y0 + 0.8, 0], [-0.5, PACK_BEDS[FEED_BED].y + PACK_BEDS[FEED_BED].h + 0.1, TOWER.z + 0.3], [-0.2, PACK_BEDS[FEED_BED].y + PACK_BEDS[FEED_BED].h + 0.06, TOWER.z + 0.5]], 0.08, CM.pipe));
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
  c.fillText(`AI-101  出口 ${sim.gasOut.toFixed(1)}%`, 12, 34);
  c.fillText(`AI-102  效率 ${sim.efficiency}%`, 12, 66);
  c.fillStyle = '#ffd479';
  c.font = '16px ui-monospace, monospace';
  c.fillText(`L/G=${P.LG.toFixed(1)}`, 186, 34);
  c.fillText(`${P.beds}层填料`, 186, 66);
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
  gasOut: 1.6,           // 出口 CO₂ %
  efficiency: 80,        // 吸收效率 %
  dp: 3.2,               // 填料层压降 kPa
  alarm: null,
  flood: false, lowLG: false,
  running: true,
  cycles: 0,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* 教学稳态模型：回流比↑→纯度↑；蒸汽过大→液泛带液纯度掉；过小→分离不足；进料温度偏离泡点→扰动 */
/* 吸收教学模型：y_out = y_in·e^(−0.4×L/G×层数)（mol 摩尔比稳态近似）；液气比低 → 出口超标 */
function computeStates() {
  const eff = 0.4 * P.LG * P.beds;
  sim.gasOut = +(P.gasIn * Math.exp(-eff)).toFixed(2);
  sim.efficiency = Math.round((1 - sim.gasOut / P.gasIn) * 100);
  sim.dp = +(1.2 + P.LG * 1.4 + P.beds * 0.8).toFixed(1);
  sim.flood = P.LG > 5.5;
  sim.lowLG = sim.gasOut > 1.0;
  // 填料染色：液气比越高下段越湿润（蓝移）
  PACK_BEDS.forEach((bed, i) => {
    if (i < P.beds && trayDiscs[i]) trayDiscs[i].material.color.setHex(sim.lowLG ? 0x8a7848 : 0x4a88b8);
  });
  if (sim.flood) setAlarmOnce(`液泛告警：液气比 ${P.LG.toFixed(1)} 过大，压降 ${sim.dp} kPa 骤升，液相淹没填料——吸收剂过量携带至出口`);
  else if (sim.lowLG) setAlarmOnce(`吸收不达标：出口 CO₂ ${sim.gasOut}% 超过 1.0% 排放线（液气比 ${P.LG.toFixed(1)} 过低）——加大吸收剂喷淋量或增加填料层`);
  else clearAlarm();
  drawPanel();
  // dp 曲线板省略（压降读数保留在 HUD）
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
  if (key === 'gas') {
    if (S.gas) { toast('混合气已通气'); return; }
    S.gas = true;
    toast('① 通入混合气：塔内建立上升气流', 'ok');
  } else if (key === 'spray') {
    if (!S.gas) { setAlarm('顺序错误：吸收剂喷淋未建立前先通气——干填料无法吸收，出口浓度直接超标'); return; }
    S.spray = true;
    toast('② 启动喷淋：吸收剂分布器投用，填料湿润', 'ok');
  } else if (key === 'draw') {
    if (!S.gas || !S.spray) { setAlarm('顺序错误：通气与喷淋未建立就采出净化气——采出的只能是未吸收的原料气'); return; }
    S.draw = true;
    sim.cycles += 1;
    toast('③ 采出净化气：出口浓度达标，开始连续运行', 'ok');
  }
  computeStates();
  sim.startOrder = ['gas', 'spray', 'draw'].filter((k) => S[k]).map((k) => ({ gas: '①通气', spray: '②喷淋', draw: '③采出' }[k])).join('→');
}
function initParticles() {
  bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), CM.bubbles(), BUB_N);
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bubbleMesh.frustumCulled = false;
  scene.add(bubbleMesh);
  for (let i = 0; i < BUB_N; i++) {
    const bed = i % P.beds;
    bubbles.push({ bed, y: PACK_BEDS[bed].y + rnd() * PACK_BEDS[bed].h, x: (rnd() - 0.5) * 0.7, z: (rnd() - 0.5) * 0.7, v: 0.5 + rnd() * 0.7 });
  }
}
function stepParticles(dt) {
  if (!sim.running) return;
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const b of bubbles) {
    if (b.bed >= P.beds) { dummy.position.set(0, -60, 0); dummy.updateMatrix(); bubbleMesh.setMatrixAt(k++, dummy.matrix); continue; }
    b.y += b.v * dt * 2.2;
    if (b.y > PACK_BEDS[b.bed].y + PACK_BEDS[b.bed].h) { b.y = PACK_BEDS[b.bed].y; b.x = (rnd() - 0.5) * 0.7; b.z = (rnd() - 0.5) * 0.7; }
    dummy.position.set(b.x, b.y, b.z);
    dummy.scale.setScalar(0.7 + rnd() * 0.5);
    dummy.updateMatrix();
    bubbleMesh.setMatrixAt(k++, dummy.matrix);
  }
  bubbleMesh.instanceMatrix.needsUpdate = true;
}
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
  'packing-near': { pos: [1.7, 4.7, 2.5], tgt: [0, 4.5, -0.5] },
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
  { q: '吸收塔内气液两相的流向关系是？', opts: ['逆流：气体上升，吸收剂喷淋下降', '并流同向', '错流垂直', '无固定方向'], correct: 0, why: '逆流使塔顶出口气接触最「新鲜」的吸收剂，出口浓度最低——塔底富液接触高浓度进气，传质推动力分布最合理（本页塔体结构）。' },
  { q: '填料在吸收塔中的作用是？', opts: ['提供气液接触面积，把气体打碎、液体铺膜', '过滤杂质', '支撑塔壁', '加热气体'], correct: 0, why: '填料创造巨大湿润表面积：每层填料≈一个传质单元，层数越多出口浓度指数下降（本页第 3 章层数滑块）。' },
  { q: '液气比 L/G 过低会导致？', opts: ['传质推动力不足，出口浓度超标（吸收不达标）', '液泛', '出口浓度更低', '压降骤升'], correct: 0, why: '吸收剂不够则单位气体分到的液量少：出口浓度指数升高——本页第 6 章双向演示（低 L/G 告警/恢复达标）。' },
  { q: '出口浓度 y_out = y_in·e^(−0.4×L/G×层数) 中，把层数从 1 加到 3 会？', opts: ['指数因子×3，出口浓度显著下降', '出口浓度不变', '出口浓度升高', '只有压降升高'], correct: 0, why: '指数关系：层数×3 相当于传质单元数×3——本页教学式验证（第 3 章层数 chips 联动）。' },
  { q: '液气比过大（如 >5.5）的风险是？', opts: ['液泛：压降骤升，液相被气流携带出塔', '出口浓度超标', '填料干区', '塔釜液位过低'], correct: 0, why: '液气比过大→液相持液量超填料承载能力→液泛：本页液泛告警线 L/G=5.5，压降骤升为前兆信号。' },
  { q: 'CO₂ 碳捕集的吸收-再生双塔循环中，「再生」是指？', opts: ['加热富液脱出 CO₂，吸收剂循环回用', '更换填料', '重新进烟气', '清洗塔壁'], correct: 0, why: '吸收是「捕」，再生（约 120°C 脱吸）是「放」——两塔能耗平衡是碳捕集工艺的核心（本页第 7 章拓展认知）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '液气比、传质推动力与填料层数的要点都掌握了，可以操作吸收塔了。' : '回看第 3/5 章：液气比与出口浓度的博弈是吸收操作的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

CHAPTERS.push({
  title: '填料吸收塔与气液逆流',
  cam: { pos: [4.5, 4.2, 8.2], tgt: [0, 2.4, -0.3] },
  lesson: `<p><b>吸收</b>：混合气中的目标组分（吸收质，如 CO₂）被液体吸收剂捕集——塔内<b>气升液降逆流接触</b>。</p>
<ul><li><b>填料</b>：提供巨大湿润接触面，每层填料≈一个传质单元</li>
<li><b>液气比 L/G</b>：吸收剂与气体摩尔流量比——越大吸收越完全但能耗越高</li></ul>
<p>点击塔体/填料/喷淋看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认吸收塔，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看填料特写', () => { flyTo(VIEW_CAMS['tubes-near'].pos, VIEW_CAMS['tubes-near'].tgt); setPicked('bed'); }));
  },
  hud(box) {
    const c = hudCard([
      ['进口 CO₂', 'gi', `${P.gasIn} %`],
      ['出口 CO₂', 'go', `${sim.gasOut} %`],
      ['吸收效率', 'ef', `${sim.efficiency} %`],
      ['液气比', 'lg', `${P.LG.toFixed(1)}`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.go.innerHTML = sim.gasOut > 1.0 ? '<span class="ev-bad">' + sim.gasOut + '</span>' : '<span class="ev-good">' + sim.gasOut + '</span>';
    c.ef.textContent = `${sim.efficiency} %`;
    c.lg.textContent = `${P.LG.toFixed(1)}`;
  },
});

CHAPTERS.push({
  title: '填料类型与气液接触',
  cam: { pos: [0.9, 3.2, 3.3], tgt: [0.4, 2.25, -0.4] },
  lesson: `<p><b>填料</b>是吸收塔的心脏：它把气体打碎成细流、把液体铺成液膜，创造巨大传质面积。</p>
<ul><li>规整填料：定向波纹片组装，压降低、通量大</li>
<li>散堆填料（鲍尔环等）：随机堆积，比表面大</li>
<li>填料湿润率决定有效面积——喷淋不均匀会「干区」失效</li></ul>
<p>看塔内上升气泡（气相）——被填料打碎分散。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看填料特写', () => { flyTo(VIEW_CAMS['tubes-near'].pos, VIEW_CAMS['tubes-near'].tgt); setPicked('bed'); }));
    c.appendChild(mkHint('填料床颜色随液气比变化：湿润（蓝）/ 干区（琥珀）'));
  },
  hud(box) {
    const c = hudCard([
      ['填料层数', 'bn', `${P.beds} 层`],
      ['液气比', 'lg', `${P.LG.toFixed(1)}`],
      ['压降', 'dp', `${sim.dp} kPa`],
      ['运行', 'rn', sim.running ? '运行' : '停'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bn.textContent = `${P.beds} 层`;
    c.lg.textContent = `${P.LG.toFixed(1)}`;
    c.dp.textContent = `${sim.dp} kPa`;
    c.rn.innerHTML = sim.running ? '<span class="ev-good">运行</span>' : '停';
  },
});

CHAPTERS.push({
  title: '液气比与传质推动力（核心联动）',
  cam: { pos: [0.9, 3.2, 3.3], tgt: [0.4, 2.25, -0.4] },
  lesson: `<p><b>出口浓度教学式</b>：y_out = y_in · e^(−0.4 × L/G × 层数)。</p>
<ul><li><b>液气比</b>↑ 或 <b>层数</b>↑ → 指数加速吸收 → 出口浓度快速下降</li>
<li>能耗权衡：液气比大 → 泵送成本↑；层数多 → 塔高投资↑</li>
<li>经济最优解：出口刚好达标时的最小液气比</li></ul>
<p>拖滑块看出口 CO₂、效率、压降联动——找你的最优工作点。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '液气比 L/G', min: 0.5, max: 6, step: 0.1, value: P.LG, fmt: (v) => v.toFixed(1), onInput: (v) => { P.LG = v; computeStates(); } }));
    c.appendChild(mkChips([[1, '1 层'], [2, '2 层'], [3, '3 层']], String(P.beds), (k) => { P.beds = parseInt(k, 10); computeStates(); }));
    c.appendChild(mkHint('出口 CO₂ ≤ 1.0% 为达标线（绿色）——超线即吸收不达标'));
  },
  hud(box) {
    const c = hudCard([
      ['液气比', 'lg', `${P.LG.toFixed(1)}`],
      ['填料层数', 'bn', `${P.beds} 层`],
      ['出口 CO₂', 'go', `${sim.gasOut} %`],
      ['效率', 'ef', `${sim.efficiency} %`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lg.textContent = `${P.LG.toFixed(1)}`;
    c.bn.textContent = `${P.beds} 层`;
    c.go.innerHTML = sim.gasOut > 1.0 ? '<span class="ev-bad">' + sim.gasOut + '</span>' : '<span class="ev-good">' + sim.gasOut + '</span>';
    c.ef.textContent = `${sim.efficiency} %`;
  },
});

CHAPTERS.push({
  title: '吸收系数与出口浓度',
  cam: { pos: [-1.4, 1.4, 3.0], tgt: [-1.4, 1.2, -0.4] },
  lesson: `<p><b>塔釜富液</b>：吸收完成后从塔底排出，含吸收质需再生（脱吸/汽提）循环使用。</p>
<ul><li>富液浓度随液气比下降而升高（单位吸收剂负载加大）</li>
<li>压降随液气比与层数升高——过高接近液泛</li></ul>
<p>看塔釜出口管与富液流向。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看塔釜', () => { flyTo(VIEW_CAMS['drum-near'].pos, VIEW_CAMS['drum-near'].tgt); setPicked('bottom'); }));
    c.appendChild(mkHint('吸收塔出口浓度是环保排放的核心指标——本页达标线 1.0%'));
  },
  hud(box) {
    const c = hudCard([
      ['进口', 'gi', `${P.gasIn} %`],
      ['出口', 'go', `${sim.gasOut} %`],
      ['压降', 'dp', `${sim.dp} kPa`],
      ['液泛', 'fl', sim.flood ? '是' : '否'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fl.innerHTML = sim.flood ? '<span class="ev-bad">是</span>' : '否';
  },
});

CHAPTERS.push({
  title: '液气比过低分支（双向）',
  cam: { pos: [0.9, 3.2, 3.3], tgt: [0.4, 2.25, -0.4] },
  lesson: `<p><b>不达标链路</b>：液气比过低/层数不足 → 传质推动力不足 → <span class="hl">出口 CO₂ 超标（>1.0%）→ 吸收不达标告警</span>。</p>
<p>对策：加大吸收剂喷淋量或增加填料层（投资与能耗的权衡）。</p>
<p class="hl">双向练习：切低液气比 0.8 → 出口超标告警；恢复 2.5 → 达标解除。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先切低液气比看超标告警，再恢复达标对比。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：低液气比 0.8', () => { P.LG = 0.8; computeStates(); }, true));
    c.appendChild(mkBtn('✓ 恢复：液气比 2.5', () => { P.LG = 2.5; computeStates(); }));
    c.appendChild(mkBtn('填料层数+1（增加传质）', () => { if (P.beds < 3) { P.beds += 1; computeStates(); } }));
    c.appendChild(mkHint('出口读数与告警行——塔内填料染色也随湿润度变化'));
  },
  hud(box) {
    const c = hudCard([
      ['液气比', 'lg', `${P.LG.toFixed(1)}`],
      ['出口 CO₂', 'go', `${sim.gasOut} %`],
      ['不达标告警', 'lw', sim.lowLG ? '有' : '无'],
      ['层数', 'bn', `${P.beds} 层`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lg.textContent = `${P.LG.toFixed(1)}`;
    c.go.innerHTML = sim.gasOut > 1.0 ? '<span class="ev-bad">' + sim.gasOut + '</span>' : '<span class="ev-good">' + sim.gasOut + '</span>';
    c.lw.innerHTML = sim.lowLG ? '<span class="ev-bad">不达标</span>' : '<span class="ev-good">无</span>';
    c.bn.textContent = `${P.beds} 层`;
  },
});

CHAPTERS.push({
  title: '工业应用与碳捕集',
  cam: { pos: [5, 6, 15], tgt: [0, 2.6, 0] },
  lesson: `<p><b>工业吸收案例</b>：CO₂ 碳捕集（醇胺溶液）、烟气脱硫（石灰石浆液）、VOCs 回收（有机溶剂）。</p>
<ul><li>碳捕集 = 本页模型的放大版：30% 醇胺液吸收烟气 CO₂，再经 120°C 再生塔脱吸</li>
<li>吸收-再生双塔循环：吸收是「捕」，再生是「放」——两塔能耗平衡是工艺核心</li>
<li>填料层数↑ → 传质单元↑ → 出口浓度指数下降——同样适用于碳捕集塔设计</li></ul>
<p class="hl">吸收不是终点——「吸收+再生」全循环才是清洁生产工艺。</p>`,
  mount(c) {
    c.appendChild(mkHint('本章为拓展认知：通读后进入随堂检测'));
    c.appendChild(mkBtn('▶ 全景回顾', () => { flyTo(VIEW_CAMS['far'].pos, VIEW_CAMS['far'].tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['出口 CO₂', 'go', `${sim.gasOut} %`],
      ['效率', 'ef', `${sim.efficiency} %`],
      ['液气比', 'lg', `${P.LG.toFixed(1)}`],
      ['层数', 'bn', `${P.beds} 层`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [5, 6, 15], tgt: [0, 2.6, 0] },
  lesson: `<p>吸收塔作业安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>入塔检查<b>先置换通风</b>，办受限空间作业票</div>
<div>吸收剂<b>配戴防护</b>（醇胺/碱液有刺激性）</div>
<div>液泛前兆（压降骤升）<b>立即降负荷</b></div>
<div>出口<b>超标禁排</b>，回流或切换备用塔</div>
<div>喷淋分布器<b>定期检查堵漏</b>，防干区失效</div>
<div>液位计/DO 类仪表<b>定期标定</b></div>
<div>塔内<b>禁明火</b>（可燃吸收质气氛）</div>
<div>富液再生塔<b>温度压力双控</b></div>
<div>冬季<b>防冻</b>：伴热管线保持畅通</div>
<div>联锁报警<b>先处置后复位</b>，记录归档</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先通读左侧安全十条，点「开始随堂检测」——答完即时亮分'));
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

function resetAll() {
  Object.assign(P, { LG: 2.5, gasIn: 8, beds: 3 });
  sim.startSteps = { gas: false, spray: false, draw: false };
  sim.startOrder = '';
  sim.startWrong = false;
  sim.running = true;
  sim.gasOut = 1.6; sim.efficiency = 80; sim.lowLG = false;
  computeStates();
  closeQuiz();
  refreshStartUI();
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
    const key = 'edulab-gjab-acc-' + acc.dataset.acc;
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

function applyStill() {
  if (!STILL) return;
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'packing-near', 'reboiler-near', 'condenser-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 2) { P.LG = 3.5; computeStates(); }      // 填料章：湿润态
    if (i === 5) {                       // 开车章：①②已完成，蒸汽正常
      sim.startSteps.gas = true; sim.startSteps.spray = true;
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

window.__gjAbsorptionColumn = {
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
  startReset: () => { sim.startSteps = { gas: false, spray: false, draw: false }; sim.startOrder = ''; computeStates(); },
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      LG: P.LG, gasIn: P.gasIn, beds: P.beds,
      gasOut: sim.gasOut, efficiency: sim.efficiency,
      dp: sim.dp,
      flood: sim.flood, lowLG: sim.lowLG,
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
  window.__gjAbsorptionColumn.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-absorption-column] boot failed:', err);
}
