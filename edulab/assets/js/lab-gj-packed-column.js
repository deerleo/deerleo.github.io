/* EduLab · 工匠学院 lab-gj-packed-column.js — 填料塔精馏三维互动实训（化工总控工方向）
   由 lab-gj-distillation.js（板式精馏塔旗舰版）复制改编：塔内构件改规整波纹填料。
   本批改编点：规整波纹填料层几何（3 段床层+液体分布器/再分布器）/ 填料压降 ΔP 读数与
   压降-气速曲线（液泛点标记，压降骤升=液泛告警）/ 最小回流比与理论板简化讲解。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人社部颁布）。
     仅引用标准名称与编码作培训依据，不标具体条目号；术语（规整填料/液体分布器/压降/
     液泛/壁流/最小回流比/理论板）与职业通用教材一致。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m。塔体 Ø1.3 × 8.2 m，规整填料 3 段
const TOWER = { x: 0, z: -0.5, r: 0.65, y0: 1.2, h: 8.2 };
const PACK_BEDS = [                                    // 规整填料床层（自下而上，本变体）
  { y: 2.55, h: 1.45, name: '提馏段填料' },
  { y: 4.45, h: 1.45, name: '进料段填料' },
  { y: 6.35, h: 1.45, name: '精馏段填料' },
];
const FEED_BED = 1;                                    // 进料位置：进料段填料上方
// 床层中点高度（温度梯度/气泡用，替代母版塔板位）
const PACK_MID = PACK_BEDS.map((b) => b.y + b.h / 2);
const CUT_DEG = 300;                                        // 剖视开口角（开口朝 +Z 观察者）

// 用户参数（跨章共享；本变体按填料塔工况重设：默认 R=4.5 / 进料 52℃ / 蒸汽 55%，液泛点 84%）
const P = { R: 4.5, feedT: 52, steam: 55 };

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
  { key: 'tower', name: '精馏塔塔体（剖视）', anchor: [1.15, 6.4, 0.6], desc: '塔体提供气液接触空间；剖视开口可见内部 3 段规整填料。塔顶引出蒸汽去冷凝器，塔釜接再沸器。' },
  { key: 'packing', name: '规整波纹填料（3 段）', anchor: [0.8, 4.65, 0.3], desc: '气液膜式接触的核心：波纹薄板按 ±28° 交叉叠装成床层，液体沿板面成膜下行、气体在波纹通道逆流上升，比表面积约 250 m²/m³。' },
  { key: 'condenser', name: '塔顶冷凝器', anchor: [0.9, 10.3, 0.3], desc: '将塔顶蒸汽冷凝为液体，提供回流与塔顶产品的来源；冷却水量影响冷凝效果。' },
  { key: 'drum', name: '回流罐', anchor: [3.3, 9.3, 0.4], desc: '收集冷凝液，一部分经回流泵打回塔顶（回流），一部分作为塔顶产品采出。' },
  { key: 'reboiler', name: '再沸器', anchor: [-1.3, 1.9, 0.7], desc: '以蒸汽加热塔釜液产生上升蒸汽，为精馏提供气相推动力——全塔的热量入口。' },
  { key: 'pump', name: '进料泵', anchor: [-1.9, 1.2, 1.9], desc: '把原料连续送到进料段填料上方；进料量与热状态的波动是塔的主要扰动源。' },
  { key: 'valve', name: '采出调节阀', anchor: [4.3, 8.7, 1.2], desc: '手动/自动调节塔顶采出量；采出与回流的比例（D/L）配合回流比决定分离效果。' },
  { key: 'panel', name: '仪表盘（TI/LI 读数）', anchor: [1.6, 4.7, 1.5], desc: '现场仪表：温度/液位指示。总控工看温度梯度与压降 ΔP 判断填料塔分离状态。' },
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
  dp: 3.2,               // 填料层压降 kPa（本变体新增读数）
  alarm: null,
  flood: false, dry: false,
  running: true,          // 气泡/流动粒子开关
  startSteps: { steam: false, feed: false, draw: false },
  startOrder: '',
  startWrong: false,
  cycles: 0,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* 教学稳态模型：回流比↑→纯度↑；蒸汽过大→液泛带液纯度掉；过小→分离不足；进料温度偏离泡点→扰动 */
function computeStates() {
  let purity = 90 + (P.R - 4.5) * 1.9;
  purity -= Math.max(0, P.steam - 84) * 0.35;        // 液泛带液（本塔泛点 84%）
  purity -= Math.max(0, 16 - P.steam) * 0.6;         // 蒸汽不足
  purity -= Math.abs(P.feedT - 52) * 0.08;           // 进料热状态偏离
  purity = THREE.MathUtils.clamp(purity, 62, 99.6);
  sim.flood = P.steam > 84;
  sim.dry = P.steam < 16;
  // 填料压降：正常段随气速近线性；接近液泛点后骤升（教程要点）
  sim.dp = +(2.0 + P.steam * 0.11 + (sim.flood ? (P.steam - 84) * 1.8 : 0)).toFixed(1);
  const topT = 56 + (100 - purity) * 0.55 + (P.feedT - 52) * 0.05 + (P.steam - 55) * 0.02;
  const botT = 96 + P.steam * 0.14 - (P.R - 4.5) * 0.7;
  sim.purity = +purity.toFixed(1);
  sim.topT = +topT.toFixed(1);
  sim.botT = +botT.toFixed(1);
  // 床层温度分布：i=0 塔釜（最热）→ i=7 塔顶（最冷），蒸汽大→梯度整体上移
  for (let i = 0; i < 8; i++) {
    const f = Math.pow((7 - i) / 7, 1.15);
    sim.trayTemps[i] = +(sim.topT + (sim.botT - sim.topT) * f).toFixed(1);
  }
  // 床层染色筒联动（3 段填料：按高度取样温度梯度——底部提馏段近塔釜取热端色）
  PACK_BEDS.forEach((bed, i) => {
    const zone = Math.min(7, Math.round(((PACK_MID[i] - 2.4) / (7.65 - 2.4)) * 7));
    if (trayDiscs[i]) trayDiscs[i].material.color.setHex(tempColor(sim.trayTemps[zone] ?? 80));
  });
  // 告警优先级
  if (sim.flood) setAlarmOnce(`液泛告警：压降 ${sim.dp} kPa 骤升（液泛点已过），塔内持液被气流大量带向上层，分离失效`);
  else if (sim.dry) setAlarmOnce(`干塔告警：蒸汽量 ${P.steam}% 不足，填料表面液膜中断，压降 ${sim.dp} kPa 异常偏低`);
  else if (sim.purity < 85) setAlarmOnce(`分离不足：塔顶纯度 ${sim.purity}%（回流比 R=${P.R.toFixed(1)} 偏小或进料扰动），产品不合格`);
  else if (Math.abs(P.feedT - 56) > 24) setAlarmOnce(`进料热状态异常：进料温度 ${P.feedT}°C 偏离泡点，增加塔釜蒸汽负担`);
  else clearAlarm();
  drawPanel();
  drawDpChart();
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
    if (!S.steam) { setAlarm('顺序错误：回流未建立就进料——塔内温度梯度未形成，进料直穿填料到釜底'); return; }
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
    const bed = i % PACK_BEDS.length;
    bubbles.push({ tray: bed, y: PACK_BEDS[bed].y + rnd() * PACK_BEDS[bed].h, x: (rnd() - 0.5) * 0.7, z: (rnd() - 0.5) * 0.7, v: 0.5 + rnd() * 0.7, bed });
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
    const bedTop = PACK_BEDS[b.bed].y + PACK_BEDS[b.bed].h;
    if (b.y > bedTop + 0.25) {
      b.y = PACK_BEDS[b.bed].y + 0.1;
      b.x = (rnd() - 0.5) * 0.7; b.z = (rnd() - 0.5) * 0.7;
    }
    dummy.position.set(TOWER.x + b.x, b.y, TOWER.z + b.z);
    const s = 0.6 + Math.min(1, (b.y - PACK_BEDS[b.bed].y) / PACK_BEDS[b.bed].h) * 0.8;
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
  { q: '填料塔与板式塔气液接触方式的本质区别是？', opts: ['填料塔是连续膜式接触，板式塔是逐级鼓泡接触', '没有区别', '填料塔接触更剧烈', '板式塔压降更低'], correct: 0, why: '填料塔内液体沿填料表面成膜下行、气体连续逆向通过——全程连续传质；板式塔一级一板鼓泡传质。填料塔压降低、持液少。' },
  { q: '填料塔压降 ΔP 随气速增大的变化规律是？', opts: ['一直线性增大', '正常段缓升，接近液泛点后骤升', '一直不变', '先降后升'], correct: 1, why: '正常操作区 ΔP 随气速近线性缓升；接近液泛点持液剧增、流通截面被占，ΔP 骤升——曲线拐点就是液泛点（本页第 3 章曲线可看）。' },
  { q: '填料塔出现液泛的判别特征是？', opts: ['压降异常偏低', '压降骤升、塔顶带液、分离失效', '塔釜温度升高', '回流比自动变大'], correct: 1, why: '液泛时气流大量带液向上、持液剧增：ΔP 骤升是最直观信号（本塔蒸汽量超 84% 即进液泛区）。处理：降蒸汽量/加大采出。' },
  { q: '填料塔正常操作气速一般取液泛气速的多少？', opts: ['95% 以上', '70~80%', '50% 以下', '越大越好'], correct: 1, why: '取液泛气速的 70~80%：留操作弹性防波动液泛，又不至于气速太低传质效率差。' },
  { q: '最小回流比 Rmin 的含义是？', opts: ['最省蒸汽的回流比', '理论板无穷多才能完成分离的临界回流比', '开工初期的回流比', '采出为零时的回流比'], correct: 1, why: 'R 低于 Rmin 时无论多少理论板都分不出合格产品；实际操作取 (1.2~2.0)×Rmin 平衡能耗与设备投入（本塔 Rmin≈1.5）。' },
  { q: '填料塔液体分布器损坏会导致？', opts: ['没有影响', '液体分布不均、壁流加剧、填料有效面积利用率大降', '压降升高到液泛', '塔釜温度降低'], correct: 1, why: '填料塔对初始分布极度敏感：分布器坏了液体偏流走壁，中段填料干转——整段填料近乎白装。所以段间要设再分布器。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '回流、温度分布、开车顺序都过关，可以去外操岗位了。' : '回看第 3/4/5 章：压降液泛、回流比与开车顺序是总控工的基本功。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

CHAPTERS.push({
  title: '填料塔结构与部件',
  cam: { pos: [7, 8, 12], tgt: [0, 5.5, 0] },
  lesson: `<p>填料塔与板式塔的最大区别：<b>塔内不设塔板，装填规整填料</b>。气液两相在填料表面以<b>膜式接触</b>方式连续传质——本塔装 3 段规整波纹填料（提馏段/进料段/精馏段），每段顶部配<b>液体分布器</b>，段间配<b>集液再分布器</b>。</p>
<p>点击部件看名称与功能；「模型标签」一键标注。</p>
<p class="hl">填料的优势：压降低、通量大、持液少；对分布器依赖高——分布不均，整段填料就白装。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察 3 段填料床与分布器，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['塔径', 'td', 'Ø1.3 m'],
      ['填料类型', 'pk', '规整波纹填料'],
      ['填料段数', 'bn', '3 段'],
      ['进料位置', 'ft', '进料段填料上方（再分布器）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '填料类型与膜式接触',
  cam: { pos: [5.4, 6.0, 8.0], tgt: [0, 5.2, 0] },
  lesson: `<p>板式塔是<b>鼓泡级式接触</b>（一级一板）；填料塔是<b>连续膜式接触</b>：液体沿波纹板面成膜下行，气体在波纹通道内逆向上升，全程连续传质。</p>
<ul><li><b>规整填料</b>：波纹薄板按预定角度交叉叠装，比表面积大、压降低、放大效应小</li>
<li>液体分布器把回流体均分成细流，喷淋到填料表面成膜</li>
<li>壁流效应：液体趋向塔壁集中——靠<b>再分布器</b>收回重分</li></ul>
<p>观察塔内淡色床层筒：颜色随温度梯度变化（下热上冷）。</p>`,
  mount(c) {
    c.appendChild(mkHint('看填料床层波纹板阵列与分布器小管；气泡在床层内上升表示气相通道'));
  },
  hud(box) {
    const c = hudCard([
      ['接触方式', 'ct', '膜式（连续）'],
      ['比表面积', 'ar', '~250 m²/m³'],
      ['波纹倾角', 'ag', '±30°'],
      ['每米理论板', 'nt', '~2.5 块'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '压降曲线与液泛点',
  cam: { pos: [6, 9, 11], tgt: [0, 5.8, 0] },
  lesson: `<p><b>填料塔压降 ΔP</b> 是最重要的操作指标之一：气速（蒸汽量）增大，ΔP 先缓升；接近<b>液泛点</b>后 ΔP 骤升——持液剧增、气液逆向流动被破坏、分离失效。</p>
<ul><li>正常操作区：ΔP 平缓（约 3~11 kPa），填料持液适中</li>
<li><b>液泛点</b>：ΔP-气速曲线的拐点，操作上限（本塔蒸汽量 >84% 进入液泛区）</li>
<li>操作建议：实际气速取液泛气速的 <b>70~80%</b></li></ul>
<p>右侧拉蒸汽滑块：看 ΔP 读数与曲线上的工作点向液泛点移动——过拐点立即告警。</p>`,
  mount(c) {
    const sSteam = mkSlider({ label: '蒸汽量（气速）', min: 10, max: 100, step: 2, value: P.steam, unit: ' %', onInput: (v) => { P.steam = v; computeStates(); } });
    const pvBox = el('div', 'gj-panel');
    ensureDpChart();
    pvBox.appendChild(dpChartCv);
    c.append(sSteam, pvBox, mkHint('蒸汽拉到 90+ 看 ΔP 骤升与液泛告警；拉回 70 看工作点回到安全区'));
  },
  enter() { computeStates(); },
  hud(box) {
    const c = hudCard([
      ['蒸汽量', 'st', `${P.steam}%`],
      ['压降 ΔP', 'dp', `${sim.dp} kPa`],
      ['液泛点', 'fl', '蒸汽 ~84%'],
      ['操作区', 'op', sim.flood ? '液泛' : '正常'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dp.innerHTML = `${sim.dp} kPa${sim.flood ? ' <span class="ev-bad">骤升</span>' : ''}`;
    c.op.innerHTML = sim.flood ? '<span class="ev-bad">液泛</span>' : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '回流比与最小回流比',
  cam: { pos: [6.5, 8.5, 12], tgt: [0, 5.5, 0] },
  lesson: `<p><b>回流比 R</b> = 回流量/采出量：R 越大分离越好、能耗越高。简化讲解：</p>
<ul><li><b>最小回流比 Rmin</b>：理论板无穷多才能达标分离的临界回流比——低于它，再多塔板也分离不出合格产品</li>
<li>实际操作回流比 R = (1.2~2.0)×Rmin：兼顾能耗与板数</li>
<li>填料塔的「理论板」用<b>等板高度 HETP</b> 折算：填料每米≈2.5 块理论板，3 段填料 ≈ 10 块理论板</li></ul>
<p><span class="hl">拉回流比滑块：塔顶纯度、塔顶温度实时联动（本塔 Rmin≈1.5，推荐操作 4.5~6.5）。</span></p>`,
  mount(c) {
    const sR = mkSlider({ label: '回流比 R', min: 1, max: 8, step: 0.2, value: P.R, fmt: (v) => v.toFixed(1), onInput: (v) => { P.R = v; computeStates(); } });
    const sFeed = mkSlider({ label: '进料温度', min: 20, max: 100, step: 2, value: P.feedT, unit: ' °C', onInput: (v) => { P.feedT = v; computeStates(); } });
    c.append(sR, sFeed, mkHint('R 拉到 1.2 看分离不足告警；拉回 4.5~6.5 看纯度回升'));
  },
  enter() { computeStates(); },
  hud(box) {
    const c = hudCard([
      ['回流比 R', 'rr', `${P.R.toFixed(1)}`],
      ['最小回流比', 'rmin', '≈1.5'],
      ['塔顶纯度', 'pu', `${sim.purity}%`],
      ['塔顶温度', 'tt', `${sim.topT} °C`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rr.innerHTML = `${P.R.toFixed(1)}${P.R < 1.5 ? ' <span class="ev-bad"><Rmin</span>' : ''}`;
    c.pu.innerHTML = `${sim.purity}%${sim.purity < 85 ? ' <span class="ev-bad">不合格</span>' : ''}`;
    c.tt.textContent = `${sim.topT} °C`;
  },
});

CHAPTERS.push({
  title: '开车排序与采出',
  cam: { pos: [5, 9.5, 13], tgt: [0, 5.5, 0] },
  lesson: `<p>填料塔开车顺序与板式塔一致：<b>①蒸汽升温建立全回流 → ②全回流稳定后进料 → ③分析合格后采出</b>。顺序练习规则：</p>
<ul><li>三个步骤已打乱，按正确顺序依次点选</li>
<li><span class="hl">点错立即拦截</span>：回流未建立就进料，进料直穿填料到釜底</li>
<li>全对后塔进入稳定运行态</li></ul>`,
  mount(c) {
    c.appendChild(buildStartBox());
    c.appendChild(mkBtn('↺ 重排练习', () => startReset()));
    c.appendChild(mkHint('先试试点「③采出」看拦截效果——回流和进料都还没建立！'));
  },
  enter() { refreshStartUI(); },
  hud(box) {
    const c = hudCard([
      ['开车进度', 'pg', `${Object.values(sim.startSteps).filter(Boolean).length}/3`],
      ['开车顺序', 'so', sim.startOrder || '—'],
      ['运行状态', 'rn', sim.startSteps.draw ? '稳定运行' : '开车中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${Object.values(sim.startSteps).filter(Boolean).length}/3`;
    c.so.textContent = sim.startOrder || '—';
    c.rn.innerHTML = sim.startSteps.draw ? '<span class="ev-good">稳定运行</span>' : '开车中';
  },
});

CHAPTERS.push({
  title: '异常工况辨识',
  cam: { pos: [6, 9.5, 11], tgt: [0, 5.8, 0] },
  lesson: `<p>填料塔三大异常（对应标准「异常工况判断与处理」）：</p>
<ul><li><b>液泛</b>：ΔP 骤升、塔顶带液——降蒸汽量或加大采出</li>
<li><b>干塔/壁流严重</b>：ΔP 异常偏低、填料表面液膜中断——升蒸汽或检查分布器堵漏</li>
<li><b>分离不足</b>：塔顶纯度掉——查回流比、进料热状态、分布器均布</li></ul>
<p><span class="hl">右侧蒸汽+回流比+进料温度三滑块组合出各种异常，读 ΔP 与纯度判工况。</span></p>`,
  mount(c) {
    const sSteam = mkSlider({ label: '蒸汽量（气速）', min: 10, max: 100, step: 2, value: P.steam, unit: ' %', onInput: (v) => { P.steam = v; computeStates(); } });
    const sR = mkSlider({ label: '回流比 R', min: 1, max: 8, step: 0.2, value: P.R, fmt: (v) => v.toFixed(1), onInput: (v) => { P.R = v; computeStates(); } });
    const sFeed = mkSlider({ label: '进料温度', min: 20, max: 100, step: 2, value: P.feedT, unit: ' °C', onInput: (v) => { P.feedT = v; computeStates(); } });
    c.append(sSteam, sR, sFeed, mkHint('组合出「液泛」「干塔」「分离不足」三种工况，看告警与读数判别'));
  },
  enter() { computeStates(); },
  hud(box) {
    const c = hudCard([
      ['压降 ΔP', 'dp', `${sim.dp} kPa`],
      ['塔顶纯度', 'pu', `${sim.purity}%`],
      ['塔釜温度', 'bt', `${sim.botT} °C`],
      ['工况判定', 'dg', sim.flood ? '液泛' : sim.dry ? '干塔' : sim.purity < 85 ? '分离不足' : '正常'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dg.innerHTML = sim.flood ? '<span class="ev-bad">液泛</span>' : sim.dry ? '<span class="ev-bad">干塔</span>' : sim.purity < 85 ? '<span class="ev-bad">分离不足</span>' : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [8, 11, 15], tgt: [0, 5.2, 0] },
  lesson: `<p>化工总控工安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>开停车严格执行<b>操作规程</b>与顺序</div>
<div>升温升压<b>缓慢进行</b>，防热应力与液击</div>
<div>控制室与现场<b>联校确认</b>后再投自动</div>
<div>液泛/dry 告警<b>先降负荷</b>再排查</div>
<div>采样分析<b>佩戴防护</b>，热料防烫</div>
<div>蒸汽管线<b>防烫标识</b>，保温完整</div>
<div>再沸器液位<b>低限联锁</b>不得解除</div>
<div>压力表/安全阀<b>定期校验</b>有效</div>
<div>异常先<b>稳定工况</b>再处理，禁慌乱操作</div>
<div>交班记录<b>工况与异常</b>完整交接</div>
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

/* 压降-气速曲线（2D canvas，液泛点标记，本变体核心读数） */
let dpChartCv = null, dpChartCtx = null;
function ensureDpChart() {
  if (dpChartCv) return;
  dpChartCv = document.createElement('canvas');
  dpChartCv.width = 300; dpChartCv.height = 170;
  dpChartCv.style.width = '100%';
  dpChartCtx = dpChartCv.getContext('2d');
}
function drawDpChart() {
  ensureDpChart();
  const c = dpChartCtx;
  c.clearRect(0, 0, 300, 170);
  // 坐标
  c.strokeStyle = '#5a6672'; c.lineWidth = 1;
  c.strokeRect(34, 12, 250, 130);
  c.fillStyle = '#9aa4ae'; c.font = '10px ui-monospace, monospace';
  c.fillText('ΔP kPa', 6, 20);
  c.fillText('蒸汽量 %', 210, 158);
  // 刻度
  c.fillText('30', 14, 26); c.fillText('0', 20, 140);
  c.fillText('100', 268, 152); c.fillText('10', 30, 152); c.fillText('84', 222, 152);
  // 液泛区阴影
  c.fillStyle = 'rgba(201,68,56,0.12)';
  c.fillRect(34 + (84 / 100) * 250, 12, 250 - (84 / 100) * 250, 130);
  // ΔP 曲线：正常线性 + 液泛骤升
  c.strokeStyle = '#3fa96f'; c.lineWidth = 2;
  c.beginPath();
  for (let x = 10; x <= 100; x += 2) {
    const dp = 2.0 + x * 0.11 + (x > 84 ? (x - 84) * 1.8 : 0);
    const px = 34 + (x / 100) * 250;
    const py = 142 - Math.min(126, (dp / 30) * 126);
    if (x === 10) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.stroke();
  // 液泛点标记
  const fx = 34 + (84 / 100) * 250, fy = 142 - ((2 + 84 * 0.11) / 30) * 126;
  c.fillStyle = '#c94438';
  c.beginPath(); c.arc(fx, fy, 3.5, 0, 7); c.fill();
  c.fillStyle = '#c94438'; c.fillText('液泛点', fx - 8, fy - 8);
  // 工作点
  const opx = 34 + (P.steam / 100) * 250;
  const opy = 142 - Math.min(126, (sim.dp / 30) * 126);
  c.fillStyle = '#e8b04a';
  c.beginPath(); c.arc(opx, opy, 4, 0, 7); c.fill();
  c.fillText(`工作点 ${sim.dp}kPa`, Math.min(210, opx + 6), opy - 6);
}

/* 开车排序练习 UI（确定性乱序，复用母版机制） */
function shuffledStartDisplay() {
  let seed = 20261119;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = ['steam', 'reflux', 'draw'];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === 'steam') [arr[0], arr[1]] = [arr[1], arr[0]];
  return arr;
}
function startReset() {
  sim.startSteps = { steam: false, feed: false, draw: false };
  sim.startOrder = '';
  refreshStartUI();
}
function refreshStartUI() {
  const boxEl = $('gjStart');
  if (!boxEl) return;
  const s = sim.startSteps;
  boxEl.querySelectorAll('.sort-step').forEach((b) => {
    const key = b.dataset.key;
    b.classList.toggle('done', key === 'reflux' ? s.feed : s[key]);
  });
  const msgEl = boxEl.querySelector('.sort-msg');
  if (msgEl) {
    msgEl.textContent = sim.startOrder || '按开车顺序依次点选（升温 → 进料 → 采出）';
    msgEl.className = 'sort-msg' + (sim.startWrong ? ' bad' : (Object.values(s).some(Boolean) ? ' good' : ''));
  }
  const cnt = boxEl.querySelector('.sort-head b');
  if (cnt) cnt.textContent = `${Object.values(s).filter(Boolean).length}/3`;
}
function buildStartBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjStart';
  wrap.appendChild(el('div', 'sort-head', `开车顺序排序练习 <b>${Object.values(sim.startSteps).filter(Boolean).length}/3</b>`));
  const steps = el('div', 'sort-steps');
  const names = { steam: '① 蒸汽升温·全回流', reflux: '② 稳定后进料', draw: '③ 分析合格采出' };
  for (const key of shuffledStartDisplay()) {
    const b = el('button', 'sort-step', names[key]);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const before = sim.startSteps;
      const isNext = (!before.steam && key === 'steam') || (before.steam && !before.feed && key === 'reflux') || (before.steam && before.feed && !before.draw && key === 'draw');
      startStep(key);
      if (!isNext) {
        sim.startWrong = true;
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      } else sim.startWrong = false;
      refreshStartUI();
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg', '按开车顺序依次点选（升温 → 进料 → 采出）'));
  return wrap;
}

/* ============================== 顶栏工具与重置 ============================== */

function resetAll() {
  Object.assign(P, { R: 4.5, feedT: 52, steam: 55 });
  sim.startSteps = { steam: false, feed: false, draw: false };
  sim.startOrder = '';
  sim.startWrong = false;
  sim.running = true;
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
    const key = 'edulab-gjpc-acc-' + acc.dataset.acc;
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

window.__gjPackedColumn = {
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
  startReset,
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      R: P.R, feedT: P.feedT, steam: P.steam,
      purity: sim.purity,
      dp: sim.dp, topT: sim.topT, botT: sim.botT,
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
  window.__gjPackedColumn.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-packed-column] boot failed:', err);
}
