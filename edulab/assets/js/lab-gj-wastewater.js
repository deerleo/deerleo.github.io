/* EduLab · 工匠学院 lab-gj-wastewater.js — 污水处理单元三维互动实训（化工方向·A/O 工艺）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由燃气锅炉版复制改编（GJ-06 批 GJ-52）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人力资源社会保障部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（厌氧池/好氧池/二沉池/曝气/回流比/溶解氧 DO/化学需氧量 COD/污泥回流）与通用水处理教材一致。
   教学核心：A/O 池组（厌氧池+好氧池+二沉池+曝气盘+回流泵）——
     曝气量/回流比 → 溶解氧 DO 与出水 COD 读数联动（教学式）；
     好氧池气泡粒子密度随曝气量联动；
     分支：曝气停机 → DO 跌破 2mg/L 厌氧告警（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m。换热器壳体 Ø0.62 × 4.4 m，卧式布置
const POOLS = { z0: -0.4, y: 1.6, h: 2.6, w: 3.4, d: 2.6, gap: 0.5 };
const BAFFLE_X = [-1.4, -0.45, 0.5, 1.35];   // 折流板 x 位置（4 块圆缺板）
const TUBE_N = 7;                            // 可见代表管数
const CUT_DEG = 300;                         // 壳体剖视开口角（朝 +Z 观察者）

// 工艺基准（循环水冷却器：90°C 热油被 25°C 循环水冷却）
const SPEC = {
  doLow: 2.0,          // 厌氧告警线 mg/L（低于此微生物活性受损）
  doOk: 2.5,           // 告警复位 DO（回升到此以上可恢复曝气）
  codLimit: 50,        // 出水 COD 排放限值 mg/L（教学口径）
  codIn: 320,          // 进水 COD mg/L
};

// 用户参数：热流体流量 / 冷流体流量 / 污垢系数 / 流向（counter 逆流 parallel 并流）
const P = { aeration: 60, recirc: 80 };   // 曝气量 %（0~100）/ 污泥回流比 %（50~150）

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
  { key: 'ana', name: '厌氧池（A 池）', anchor: [-4.6, 2.6, POOLS.z0], desc: '厌氧反应池：兼性微生物在无分子氧条件下分解有机物并释磷——接受二沉池回流污泥，池内 DO 接近零属正常。' },
  { key: 'aero', name: '好氧池（O 池·曝气）', anchor: [-0.7, 2.6, POOLS.z0], desc: '好氧反应池：曝气盘供氧维持 DO 2~4mg/L，好氧菌降解有机物并硝化——曝气量与回流比是两大操作杠杆（本页第 5 章联动）。' },
  { key: 'clar', name: '二沉池', anchor: [3.2, 2.6, POOLS.z0], desc: '二次沉淀池：混合液固液分离，污泥沉底由回流泵抽回 A 池，上清液作为出水外排。' },
  { key: 'aerator', name: '表面曝气机', anchor: [-0.7, 3.9, POOLS.z0 - 0.6], desc: 'O 池表面曝气机：叶轮搅动液面充氧——曝气量决定 DO 平衡值，停机即厌氧风险（本页第 6 章分支演示）。' },
  { key: 'pump', name: '污泥回流泵与回流管', anchor: [4.4, 1.8, POOLS.z0 + 1.3], desc: '回流泵把二沉池污泥抽回 A 池：回流比 50~150%——维持生化池污泥浓度，回流不足处理效率下降。' },
  { key: 'panel', name: '水质监测面板', anchor: [1.6, 2.1, 1.35], desc: '在线监测：DO 仪、出水 COD、去除率——操作员据读数调曝气量与回流比。' },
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
let bandHot = [], bandCold = [];   // 壳程/管程沿程色带段
let bubbleMesh, flowMesh, panelTex, panelCanvas;
let drumMesh, gaugeLevelMesh, waterBodyMesh, flameMesh, safetyRod, steamPuff;   // 锅炉新件：汽包/水位计水柱/锅壳水位体/火焰/安全阀杆/排汽雾
let pipes = {};
let bubbles = [], flowDots = [];
let rngSeed = 20261121;
function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return (rngSeed - 1) / 2147483646; }

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(40, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.05, 0.01, 16), i * 2.2, 0.02, 0]);
  scene.add(groundDisc, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.3 })));
  // 底座基础
  scene.add(mesh(box(9.5, 0.5, 1.6), CM.insulation(), { p: [-0.7, 0.25, POOLS.z0], cast: true, recv: true }));
}

/* 列管式换热器（剖视壳体+封头+管板+管束+折流板+沿程色带） */
/* A/O 池组：厌氧池(A) / 好氧池(O·曝气) / 二沉池 + 回流泵管（GJ-52 核心新增） */
function poolsBuild() {
  const g = new THREE.Group();
  const wallMat = CM.insulation();
  const px = (i) => -4.6 + i * (POOLS.w + POOLS.gap); // 池中心 x：-4.6 / -0.7 / 3.2
  const names = ['part-ana', 'part-aero', 'part-clar'];
  for (let i = 0; i < 3; i++) {
    const pg = new THREE.Group();
    pg.name = names[i];
    const x = px(i);
    // 池壁（四面墙+底板，混凝土）
    const hw = POOLS.w / 2, hd = POOLS.d / 2, t = 0.16;
    pg.add(bakedMesh([
      [box(POOLS.w + t * 2, t, POOLS.d + t * 2), x, POOLS.y - t / 2, POOLS.z0],
      [box(POOLS.w + t * 2, POOLS.h, t), x, POOLS.y + POOLS.h / 2 - t / 2, POOLS.z0 - hd - t / 2],
      [box(POOLS.w + t * 2, POOLS.h, t), x, POOLS.y + POOLS.h / 2 - t / 2, POOLS.z0 + hd + t / 2],
      [box(t, POOLS.h, POOLS.d), x - hw - t / 2, POOLS.y + POOLS.h / 2 - t / 2, POOLS.z0],
      [box(t, POOLS.h, POOLS.d), x + hw + t / 2, POOLS.y + POOLS.h / 2 - t / 2, POOLS.z0],
    ], wallMat));
    // 池内水体（半透明，y 缩放=水位/DO 语义）
    const water = mesh(box(POOLS.w - 0.1, POOLS.h - 0.25, POOLS.d - 0.2),
      new THREE.MeshStandardMaterial({ color: 0x2e6fae, transparent: true, opacity: 0.55, roughness: 0.15, depthWrite: false }),
      { p: [x, POOLS.y + (POOLS.h - 0.25) / 2 + 0.1, POOLS.z0] });
    water.name = i === 1 ? 'part-water' : 'part-water' + i;
    if (i === 1) waterBodyMesh = water;
    pg.add(water);
    // 池沿走道
    pg.add(mesh(box(POOLS.w + 0.5, 0.08, 0.5), CM.rail(), { p: [x, POOLS.y + POOLS.h + 0.04, POOLS.z0 + hd + 0.3], cast: true }));
    machine.add(pg);
  }
  // O 池曝气盘（池底圆盘 3 只）
  const ox = px(1);
  const aero = new THREE.Group();
  aero.name = 'part-aerator';
  const discs = [];
  for (let k = 0; k < 3; k++) discs.push([cyl(0.34, 0.38, 0.08, 20), ox - 0.9 + k * 0.9, POOLS.y + 0.24, POOLS.z0]);
  aero.add(bakedMesh(discs, CM.steel()));
  machine.add(aero);
  // 表面曝气机（O 池液面浮筒式，运行时叶轮转动——复用 flameMesh 变量名）
  flameMesh = new THREE.Group();
  flameMesh.position.set(ox + 0.9, POOLS.y + POOLS.h - 0.1, POOLS.z0 - 0.6);
  flameMesh.add(mesh(cyl(0.3, 0.42, 0.22, 18), CM.steel(), { cast: true }));
  flameMesh.add(mesh(cyl(0.06, 0.06, 0.5, 10), CM.steel(), { p: [0, 0.34, 0], cast: true }));
  flameMesh.visible = false;
  machine.add(flameMesh);
  // 回流泵+回流管（二沉→A 池，液下走管）
  const pump = new THREE.Group();
  pump.name = 'part-pump';
  pump.add(mesh(box(0.5, 0.5, 0.5), CM.vessel(), { p: [px(2) + 1.2, POOLS.y + 0.4, POOLS.z0 + POOLS.d / 2 + 0.1], cast: true }));
  const recPipe = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(px(2) + 1.2, POOLS.y + 0.3, POOLS.z0),
    new THREE.Vector3(px(2) + 1.2, POOLS.y - 0.4, POOLS.z0),
    new THREE.Vector3(4.6, POOLS.y - 0.55, POOLS.z0 - 1.3),
    new THREE.Vector3(px(0), POOLS.y - 0.55, POOLS.z0 - 1.3),
    new THREE.Vector3(px(0), POOLS.y + 0.3, POOLS.z0),
  ]), 60, 0.09, 10, false), CM.steel());
  pump.add(recPipe);
  machine.add(pump);
}
function auxBuild() {
  const bg = partGroup('panel');
  bg.add(mesh(cyl(0.07, 0.07, 2.0, 10), CM.steel(), { p: [1.6, 1.0, 1.35] }));
  bg.add(mesh(box(0.9, 0.7, 0.08), CM.panel(), { p: [1.6, 2.1, 1.35], cast: true }));
  panelCanvas = document.createElement('canvas');
  panelCanvas.width = 256; panelCanvas.height = 96;
  drawPanel();
  panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.colorSpace = THREE.SRGBColorSpace;
  bg.add(mesh(box(0.8, 0.3, 0.02), new THREE.MeshStandardMaterial({ map: panelTex, emissive: 0x224433, emissiveIntensity: 0.25, roughness: 0.5 }), { p: [1.6, 2.1, 1.4] }));
  machine.add(bg);

  const pg2 = partGroup('platform');
  pg2.add(mesh(new THREE.TorusGeometry(0.85, 0.035, 8, 36), CM.steel(), { p: [-4.6, 4.4, POOLS.z0 + 1.6], r: [Math.PI / 2, 0, 0] }));
  const deck = mesh(new THREE.RingGeometry(0.35, 1.1, 36, 1, Math.PI * 0.4, Math.PI * 1.2), stdMat(0x5a646c, 0.6, 0.4), { p: [-4.6, 4.38, POOLS.z0 + 1.6], r: [-Math.PI / 2, 0, 0] });
  pg2.add(deck);
  const posts = [];
  for (let k = 0; k < 8; k++) {
    const a = Math.PI * 0.4 + (k / 7) * Math.PI * 1.2;
    posts.push([cyl(0.02, 0.02, 0.75, 8), -4.6 + Math.cos(a) * 1.04, 4.75, POOLS.z0 + 1.6 + Math.sin(a) * 1.04]);
  }
  pg2.add(bakedMesh(posts, CM.rail()));
  machine.add(pg2);
}

function drawPanel() {
  const c = panelCanvas.getContext('2d');
  c.fillStyle = '#0e1a16';
  c.fillRect(0, 0, 256, 96);
  const lvlTxt = `${sim.DO.toFixed(1)} mg/L`;
  c.fillStyle = sim.DO < SPEC.doLow ? '#f07a6a' : '#7ee08a';
  c.font = '19px ui-monospace, monospace';
  c.fillText(`LI-101 水位 ${lvlTxt}`, 10, 34);
  c.fillStyle = sim.codOut > SPEC.codLimit ? '#f0b46a' : '#79c8f0';
  c.fillText(`出水 COD ${sim.codOut} mg/L`, 10, 66);
  c.fillStyle = '#ffd479';
  c.font = '15px ui-monospace, monospace';
  c.fillText(`去除率 ${sim.codRemoval}%`, 182, 34);
  c.fillStyle = sim.bubblesOn ? '#7ee08a' : '#8898a8';
  c.fillText(sim.bubblesOn ? '曝气中' : (sim.lowCut ? '厌氧告警' : '停机'), 186, 66);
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
  running: false,          // 曝气机运行
  DO: 5.2,                 // 好氧池溶解氧 mg/L
  codOut: 68,              // 出水 COD mg/L
  bubblesOn: false,        // 曝气气泡可视
  lowCut: false,           // 厌氧联锁已动作（DO<2 停回流提示）
  safety: false, blowT: 0, // 复用：回流泵联锁计时
  codRemoval: 0,           // COD 去除率 %
  alarm: null,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* 简化 NTU-ε 法（教学稳态模型）：
   U = 1/(1/uClean + Rf)；C_hot=mh·cp、C_cold=mc·cp；Cr=Cmin/Cmax；
   逆流 ε=(1-e^-NTU(1-Cr))/(1-Cr·e^-NTU(1-Cr))；并流 ε=(1-e^-NTU(1+Cr))/(1+Cr)；
   Q=ε·Cmin·ΔTin；Th_out=ThIn−Q/Ch；Tc_out=TcIn+Q/Cc；LMTD=(ΔT₁−ΔT₂)/ln(ΔT₁/ΔT₂) */
/* 锅炉动态模型（每帧积分）：
   水位 level += (给水量 − 蒸发量 − 排污损耗) × dt；汽压向「燃烧负荷对应压」动态逼近；
   缺水联锁：level < 0.18 → 自动切断燃烧（lowCut），补水 ≥ 0.24 才允许复位重新点火；
   超压：pressure > 0.82 → 安全阀起跳排汽 2s 强制降压；
   蒸发量读数 = 燃气量 × 教学当量 28 kg/h。 */
function stepBoiler(dt) {
  sim.bubblesOn = sim.running && P.aeration > 5;
  // DO 动态：向「曝气对应平衡 DO」逼近；曝气停机时自然衰减
  const doTarget = sim.running ? (0.6 + (P.aeration / 100) * 6.4 + (P.recirc >= 60 ? 0.4 : -0.3)) : 0.4;
  const doRate = sim.lowCut ? 0.22 : 0.16;
  sim.DO += (doTarget - sim.DO) * Math.min(1, dt * doRate * 6);
  sim.DO = Math.max(0.05, Math.min(8.5, sim.DO));
  // 出水 COD（教学式）：codOut = 40 + 280·e^(−0.55·DO)，回流比加成
  const rec = 1 - Math.max(0, (P.recirc - 80)) * 0.0012;
  sim.codOut = Math.round((40 + 280 * Math.exp(-0.55 * sim.DO)) * rec);
  sim.codRemoval = Math.round((1 - sim.codOut / SPEC.codIn) * 100);
  // 厌氧分支（双向核心）：DO 跌破 2 → 厌氧告警；回升 ≥2.5 → 解除
  if (!sim.lowCut && sim.DO < SPEC.doLow) {
    sim.lowCut = true;
    setAlarm(`厌氧告警！好氧池 DO 降至 ${sim.DO.toFixed(1)} mg/L（低于 ${SPEC.doLow.toFixed(1)}）——曝气不足微生物活性受损，出水 COD 将超标，立即恢复曝气`);
  }
  if (sim.lowCut && sim.DO >= SPEC.doOk) {
    sim.lowCut = false;
    clearAlarm();
    toast(`DO 回升至 ${sim.DO.toFixed(1)} mg/L：好氧菌群恢复活性，继续监视出水 COD`, 'ok', 3800);
  }
  applyBoilerVisual();
  drawPanel();
}
function applyBoilerVisual() {
  // 曝气机（运行时可见+扰动）
  if (flameMesh) {
    flameMesh.visible = sim.running;
    flameMesh.rotation.z += 0.04;
  }
  // O 池水体：颜色随 DO 由琥珀（缺氧）→ 深蓝（富氧）
  if (waterBodyMesh) {
    const doK = Math.max(0, Math.min(1, sim.DO / 7));
    waterBodyMesh.material.color.setHex(doK > 0.5 ? 0x2e6fae : 0x7a6a3a);
    waterBodyMesh.material.opacity = 0.5 + doK * 0.18;
    waterBodyMesh.scale.y = 1;
  }
}
function toggleBurn() {
  if (sim.running) {
    sim.running = false;
    toast('曝气机停机：DO 将自然衰减——注意厌氧风险', 'warn');
    return;
  }
  sim.running = true;
  clearAlarm();
  toast(`曝气机投入 ${P.aeration.toFixed(0)}% 曝气量，DO 向平衡值爬升`, 'ok', 3600);
}
function resetLowCut() {
  if (!sim.lowCut) { toast('厌氧联锁未动作，无需复位'); return; }
  sim.lowCut = false;
  clearAlarm();
  toast('厌氧告警已复位：确认 DO 回升后再继续监控出水', 'ok', 3400);
}
let lastAlarmMsg = '';
function setAlarmOnce(msg) {
  if (lastAlarmMsg !== msg) { lastAlarmMsg = msg; setAlarm(msg); }
  sim.alarm = msg;
}

/* 温度 → 颜色（蓝 25 → 青 40 → 绿 55 → 黄 70 → 橙 82 → 红 92+） */
function tempColor(t) {
  const stops = [[25, 0x3a6fd8], [40, 0x39a2c8], [55, 0x3fa96f], [70, 0xd8b23a], [82, 0xd97a2a], [92, 0xc94438]];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t <= stops[i + 1][0]) {
      const k = THREE.MathUtils.clamp((t - stops[i][0]) / (stops[i + 1][0] - stops[i][0]), 0, 1);
      return new THREE.Color(stops[i][1]).lerp(new THREE.Color(stops[i + 1][1]), k).getHex();
    }
  }
  return 0xc94438;
}

/* 开车流程分支：先开冷流体（保护）→ 再开热流体（防热冲击） */
/* ============================== 粒子（鼓泡 + 管内流动） ============================== */

const BUB_N = 44, FLOW_N = 30;
function initParticles() {
  bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), CM.bubbles(), BUB_N);
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bubbleMesh.frustumCulled = false;
  scene.add(bubbleMesh);
  const ox = -0.7;
  for (let i = 0; i < BUB_N; i++) {
    bubbles.push({ x: ox + (rnd() - 0.5) * 2.8, y: POOLS.y + rnd() * (POOLS.h - 0.3), z: POOLS.z0 + (rnd() - 0.5) * 1.8, v: 0.5 + rnd() * 0.8 });
  }
}
function stepParticles(dt) {
  const dummy = new THREE.Object3D();
  const dens = Math.min(1, P.aeration / 100);
  let k = 0;
  for (const b of bubbles) {
    if (sim.bubblesOn && b.v < 0.5 + dens) {
      b.y += b.v * dt * (1 + dens);
      if (b.y > POOLS.y + POOLS.h - 0.25) { b.y = POOLS.y + 0.3; b.x = -0.7 + (rnd() - 0.5) * 2.8; }
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.setScalar(0.7 + rnd() * 0.5);
    } else {
      dummy.position.set(0, -60, 0);
    }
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
  front: { pos: [4.5, 4.2, 8.2], tgt: [0, 2.4, -0.3] },
  side: { pos: [10, 3.2, 3.5], tgt: [0, 2.2, -0.4] },
  left: { pos: [-10, 3.4, 3.6], tgt: [0, 2.2, -0.4] },
  right: { pos: [10, 3.6, 2.8], tgt: [0, 2.2, -0.4] },
  top: { pos: [0, 10, 0.01], tgt: [0, 2.2, -0.4] },
  near: { pos: [2.4, 3.6, 4.2], tgt: [0, 2.2, -0.4] },
  far: { pos: [5, 6, 15], tgt: [0, 2.6, 0] },
  'tubes-near': { pos: [0.9, 3.2, 3.3], tgt: [0.4, 2.25, -0.4] },
  'drum-near': { pos: [-2.2, 4.4, 2.4], tgt: [-1.3, 3.4, -0.4] },
  'burner-near': { pos: [-5.4, 3.0, 3.2], tgt: [-2.6, 2.2, -0.4] },
  'pool-near': { pos: [-0.4, 6.2, 6.8], tgt: [-0.5, 2.6, POOLS.z0] },
  'panel-near': { pos: [2.5, 2.4, 2.8], tgt: [1.6, 2.1, 1.35] },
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
  { q: 'A/O 工艺中 O 池的核心操作是？', opts: ['曝气供氧维持 DO 2~4mg/L，好氧降解有机物', '加氯消毒', '投加絮凝剂', '调节pH到酸性'], correct: 0, why: 'O 池靠曝气供氧：DO 维持 2~4mg/L 好氧菌才能高效降解——曝气量是 O 池第一操作杠杆（本页第 5 章联动）。' },
  { q: '好氧池 DO 低于 2mg/L 的风险是？', opts: ['好氧微生物活性受损，出水 COD 超标', 'DO 太高浪费电', '污泥长得更快', '没有影响'], correct: 0, why: 'DO<2 好氧菌「缺氧窒息」：降解效率骤降、出水超标——本页第 6 章双向演示（停曝衰减告警/复曝解除）。' },
  { q: '回流比的工艺作用是？', opts: ['把二沉池污泥送回 A 池，维持生化池污泥浓度', '稀释进水让 COD 读数好看', '给系统补水', '冷却池水'], correct: 0, why: '污泥回流维持菌量：回流比 50~150%——回流不足污泥浓度下降处理效率掉（本页第 5 章回流加成项）。' },
  { q: '曝气量从 30% 提到 80%，DO 平衡值（教学式）约？', opts: ['从约 2.5 升到约 5.7 mg/L（DO 与曝气量近似线性）', '不变', '下降', '先降后升'], correct: 0, why: '本页教学式 DO=0.6+6.4×曝气量%：30%→2.5、80%→5.7——曝气量是 DO 的主调手段（第 5 章滑块可验证）。' },
  { q: '出水 COD=65mg/L（限值 50）时的正确处置是？', opts: ['停止外排回流再处理，核对 DO 与回流比后调优', '继续外排', '加大进水量稀释', '停掉曝气省电'], correct: 0, why: '超标即停排：先查 DO（是否<2）与回流比，调优后等 COD 回落到达标线再外排（本页第 7 章达标判定）。' },
  { q: '下池清淤作业前必须？', opts: ['先通风+检测有害气体，专人监护下作业', '直接跳下去快干快完', '只戴手套即可', '开曝气机就能进'], correct: 0, why: '池底可能积聚硫化氢等有毒气体或缺氧：通风检测+专人监护是下池作业铁律（本页第 8 章安全十条）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? 'DO 控制、回流比与达标判定的要点都掌握了，可以顶岗监池了。' : '回看第 5/6 章：DO 维持与厌氧预防是生化系统运行的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·燃气锅炉运行情境） ============================== */

CHAPTERS.push({
  title: 'A/O 工艺与池组结构',
  cam: { pos: [0, 5.5, 9.8], tgt: [0, 2.6, 0] },
  lesson: `<p><b>A/O 工艺</b>（厌氧-好氧）：污水先入<b>厌氧池 A</b>（释磷/分解），再入<b>好氧池 O</b>（曝气降解+硝化），最后进<b>二沉池</b>固液分离——污泥回流、清水外排。</p>
<ul><li>好氧池 <b>DO 维持 2~4mg/L</b>：低于 2 微生物活性受损</li>
<li>出水 <b>COD ≤ 50mg/L</b> 为达标（教学口径）</li></ul>
<p>点击池体/曝气机/回流泵看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认池组，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看池组特写', () => { flyTo(VIEW_CAMS['pool-near'].pos, VIEW_CAMS['pool-near'].tgt); setPicked('aero'); }));
  },
  hud(box) {
    const c = hudCard([
      ['曝气机', 'ae', sim.running ? '运行' : '停机'],
      ['DO', 'do', `${sim.DO.toFixed(1)} mg/L`],
      ['出水 COD', 'co', `${sim.codOut} mg/L`],
      ['去除率', 'rm', `${sim.codRemoval} %`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ae.innerHTML = sim.running ? '<span class="ev-good">运行</span>' : '停机';
    c.do.innerHTML = sim.DO < SPEC.doLow ? '<span class="ev-bad">' + sim.DO.toFixed(1) + '</span>' : '<span class="ev-good">' + sim.DO.toFixed(1) + '</span>';
    c.co.innerHTML = sim.codOut > SPEC.codLimit ? '<span class="ev-bad">' + sim.codOut + '</span>' : '<span class="ev-good">' + sim.codOut + '</span>';
    c.rm.textContent = `${sim.codRemoval} %`;
  },
});

CHAPTERS.push({
  title: '池组附件与在线仪表',
  cam: { pos: [-0.4, 6.2, 6.8], tgt: [-0.5, 2.6, POOLS.z0] },
  lesson: `<p>池组三附件：<b>曝气盘</b>（O 池池底微孔曝气）、<b>表面曝气机</b>（液面叶轮充氧）、<b>回流泵管</b>（二沉污泥回 A 池）。</p>
<ul><li><b>DO 仪</b>：在线监测好氧池溶解氧——工艺的「体温计」</li>
<li><b>面板</b>：DO/COD/去除率三读数，操作依据</li></ul>
<p>曝气运行时看 O 池气泡粒子——密度即曝气强度。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看曝气机', () => { flyTo([-0.2, 5.2, 4.2], [-0.7, 3.9, POOLS.z0 - 0.6]); setPicked('aerator'); }));
    c.appendChild(mkBtn('看回流泵', () => { flyTo([5.2, 4.2, 5.0], [4.4, 1.8, POOLS.z0 + 1.3]); setPicked('pump'); }));
    c.appendChild(mkHint('气泡从曝气盘升起——粒子密度随曝气量变化'));
  },
  hud(box) {
    const c = hudCard([
      ['曝气量', 'ae', `${P.aeration} %`],
      ['回流比', 'rc', `${P.recirc} %`],
      ['气泡', 'bb', sim.bubblesOn ? '可见' : '无'],
      ['DO', 'do', `${sim.DO.toFixed(1)} mg/L`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bb.innerHTML = sim.bubblesOn ? '<span class="ev-good">可见</span>' : '无';
    c.do.textContent = `${sim.DO.toFixed(1)} mg/L`;
  },
});

CHAPTERS.push({
  title: '开车与曝气操作',
  cam: { pos: [-0.4, 6.2, 6.8], tgt: [-0.5, 2.6, POOLS.z0] },
  lesson: `<p><b>开车顺序</b>：进水至设计水位 → 开回流泵（建立内回流）→ 开曝气机 → DO 爬升至 2~4mg/L 稳定区。</p>
<ul><li>先回流后曝气：接种污泥先到位，曝气才有效</li>
<li>DO 稳定前不出水——出水 COD 未达标禁止外排</li></ul>
<p>点「启动曝气机」看 DO 爬升与气泡出现。</p>`,
  mount(c) {
    c.appendChild(mkBtn('▶ 启动/停止曝气机', () => toggleBurn(), true));
    c.appendChild(mkBtn('看 DO 爬升', () => { flyTo(VIEW_CAMS['pool-near'].pos, VIEW_CAMS['pool-near'].tgt); }));
    c.appendChild(mkHint('DO 读数从当前值向平衡值爬升——气泡密度同步'));
  },
  hud(box) {
    const c = hudCard([
      ['曝气机', 'ae', sim.running ? '运行' : '停机'],
      ['DO', 'do', `${sim.DO.toFixed(1)} mg/L`],
      ['气泡', 'bb', sim.bubblesOn ? '有' : '无'],
      ['出水 COD', 'co', `${sim.codOut} mg/L`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ae.innerHTML = sim.running ? '<span class="ev-good">运行</span>' : '停机';
    c.do.textContent = `${sim.DO.toFixed(1)} mg/L`;
    c.bb.innerHTML = sim.bubblesOn ? '<span class="ev-good">有</span>' : '无';
    c.co.textContent = `${sim.codOut} mg/L`;
  },
});

CHAPTERS.push({
  title: '曝气量×回流比→DO 与 COD（核心联动）',
  cam: { pos: [-0.4, 6.2, 6.8], tgt: [-0.5, 2.6, POOLS.z0] },
  lesson: `<p><b>DO 平衡教学式</b>：DO_target = 0.6 + 6.4×曝气量% + 回流加成（≥60% 时 +0.4）。</p>
<ul><li><b>曝气量</b>↑：DO 升 → 出水 COD 指数下降（codOut=40+280·e^(−0.55·DO)）</li>
<li><b>回流比 ≥60%</b>：反硝化充分 + 稀释，COD 再降一档</li>
<li><b>曝气过猛</b>：DO>6 能耗浪费——工艺是平衡的艺术</li></ul>
<p>拖两组滑块看 DO/COD/去除率联动；回零后达标线判定。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '曝气量', min: 0, max: 100, step: 5, value: P.aeration, unit: ' %', onInput: (v) => { P.aeration = v; if (!sim.running && v > 5) sim.running = true; } }));
    c.appendChild(mkSlider({ label: '回流比', min: 30, max: 150, step: 10, value: P.recirc, unit: ' %', onInput: (v) => { P.recirc = v; } }));
    c.appendChild(mkBtn('▶ 上电并跑定位验证', () => { if (!sim.mainOn) toggleMain(); if (!sim.running) toggleBurn(); }, true));
    c.appendChild(mkHint('曝气 60%+回流 80%：DO≈4.8，COD≈51 达标临界——微调即见效'));
  },
  hud(box) {
    const c = hudCard([
      ['曝气量', 'ae', `${P.aeration} %`],
      ['回流比', 'rc', `${P.recirc} %`],
      ['DO', 'do', `${sim.DO.toFixed(1)} mg/L`],
      ['出水 COD', 'co', `${sim.codOut} mg/L`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ae.textContent = `${P.aeration} %`;
    c.rc.textContent = `${P.recirc} %`;
    c.do.textContent = `${sim.DO.toFixed(1)} mg/L`;
    c.co.innerHTML = sim.codOut > SPEC.codLimit ? '<span class="ev-bad">' + sim.codOut + '</span>' : '<span class="ev-good">' + sim.codOut + '</span>';
  },
});

CHAPTERS.push({
  title: '曝气停机厌氧分支（双向）',
  cam: { pos: [-0.4, 6.2, 6.8], tgt: [-0.5, 2.6, POOLS.z0] },
  lesson: `<p><b>厌氧链路</b>：曝气停机 → DO 自然衰减跌破 2mg/L → 好氧菌活性受损 → <span class="hl">厌氧告警，出水 COD 超标</span>。</p>
<p>恢复：重新启动曝气 → DO 回升 ≥2.5mg/L → 告警自动解除。</p>
<p class="hl">双向练习：停曝气机看 DO 衰减+厌氧告警 → 重启曝气 → DO 回升告警解除。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先停曝气看 DO 衰减与厌氧告警，再重启恢复。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：曝气停机（DO 衰减）', () => { sim.running = false; toast('曝气机已停机：DO 自然衰减中——观察厌氧告警', 'warn', 3600); }, true));
    c.appendChild(mkBtn('✓ 恢复：重启曝气机', () => { sim.running = true; clearAlarm(); }));
    c.appendChild(mkBtn('曝气量拉满（快速恢复）', () => { P.aeration = 100; sim.running = true; clearAlarm(); }));
    c.appendChild(mkHint('DO 读数、池水颜色（琥珀→蓝）与告警行三重反馈'));
  },
  hud(box) {
    const c = hudCard([
      ['曝气机', 'ae', sim.running ? '运行' : '停机'],
      ['DO', 'do', `${sim.DO.toFixed(1)} mg/L`],
      ['厌氧告警', 'lw', sim.lowCut ? '有' : '无'],
      ['出水 COD', 'co', `${sim.codOut} mg/L`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ae.innerHTML = sim.running ? '<span class="ev-good">运行</span>' : '<span class="ev-bad">停机</span>';
    c.do.innerHTML = sim.DO < SPEC.doLow ? '<span class="ev-bad">' + sim.DO.toFixed(1) + '</span>' : '<span class="ev-good">' + sim.DO.toFixed(1) + '</span>';
    c.lw.innerHTML = sim.lowCut ? '<span class="ev-bad">厌氧告警</span>' : '<span class="ev-good">无</span>';
    c.co.innerHTML = sim.codOut > SPEC.codLimit ? '<span class="ev-bad">' + sim.codOut + '</span>' : '<span class="ev-good">' + sim.codOut + '</span>';
  },
});

CHAPTERS.push({
  title: '出水达标与排放',
  cam: { pos: [-0.4, 6.2, 6.8], tgt: [-0.5, 2.6, POOLS.z0] },
  lesson: `<p><b>达标判定</b>：出水 COD ≤ 50mg/L（教学口径）方可外排；未达标回流再处理。</p>
<ul><li><b>工艺参数窗口</b>：曝气 50~80% + 回流 80~120% → DO 2~4 → COD 达标</li>
<li>运行记录三要素：<b>DO、出水 COD、去除率</b>——班班交接</li></ul>
<p>调稳参数跑一段，看面板「去除率」读数。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '曝气量', min: 0, max: 100, step: 5, value: P.aeration, unit: ' %', onInput: (v) => { P.aeration = v; if (!sim.running && v > 5) sim.running = true; } }));
    c.appendChild(mkBtn('▶ 试运行验证达标', () => { if (!sim.running) toggleBurn(); }, true));
    c.appendChild(mkHint('COD 读数 ≤50 即达标（绿色）——超标（红色）回流再处理'));
  },
  hud(box) {
    const c = hudCard([
      ['出水 COD', 'co', `${sim.codOut} mg/L`],
      ['达标', 'ok', sim.codOut <= SPEC.codLimit ? '是' : '否'],
      ['去除率', 'rm', `${sim.codRemoval} %`],
      ['曝气机', 'ae', sim.running ? '运行' : '停机'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.co.textContent = `${sim.codOut} mg/L`;
    c.ok.innerHTML = sim.codOut <= SPEC.codLimit ? '<span class="ev-good">达标</span>' : '<span class="ev-bad">超标</span>';
    c.rm.textContent = `${sim.codRemoval} %`;
    c.ae.textContent = sim.running ? '运行' : '停机';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2, 9.5, 17], tgt: [-0.5, 2.6, 0] },
  lesson: `<p>污水处理作业安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>池边作业<b>穿救生衣</b>，防落水</div>
<div>池组区域<b>硫化氢检测</b>，通风后再作业</div>
<div>曝气机检修<b>先断电挂牌</b>，叶轮惯性防伤</div>
<div>下池清淤<b>先通风检测</b>，专人监护</div>
<div>DO 仪<b>定期标定</b>，读数失真误操作</div>
<div>回流泵<b>禁空转干磨</b>，先灌水后启动</div>
<div>加药/消毒剂<b>防护手套护目</b>，防化学灼伤</div>
<div>雨天池沿<b>防滑</b>，走道不堆物</div>
<div>出水超标<b>停止外排</b>，回流再处理</div>
<div>交接班<b>记录 DO/COD</b>，异常已处置项签字</div>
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
  Object.assign(P, { aeration: 60, recirc: 80 });
  sim.running = false;
  sim.DO = 5.2; sim.codOut = 68; sim.codRemoval = 0;
  sim.bubblesOn = false;
  sim.lowCut = false; sim.safety = false; sim.blowT = 0;
  clearAlarm();
  lastAlarmMsg = '';
  closeQuiz();
  stepBoiler(0.001);
  toast('已重置：曝气停机、DO 5.2 mg/L / COD 68 mg/L 复位、参数恢复默认', 'ok');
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
    const key = 'edulab-gjww-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tubes-near', 'drum-near', 'burner-near', 'panel-near', 'pool-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { sim.running = true; P.aeration = 60; P.recirc = 80; sim.DO = 4.8; sim.codOut = 51; } // 曝气运行基准态
    if (i === 3) { P.aeration = 25; sim.DO = 2.2; sim.codOut = 118; }  // 联动章：低曝欠氧态
    if (i === 4) {                                                      // 厌氧分支章：停曝衰减定格
      P.aeration = 0; sim.running = false; sim.DO = 1.2; sim.codOut = 165; sim.lowCut = true; sim.bubblesOn = false;
      setAlarm('厌氧告警！好氧池 DO 降至 1.2 mg/L（低于 2.0）——曝气不足微生物活性受损，出水 COD 将超标，立即恢复曝气');
    }
    if (i === 5) {                                                      // 达标章：满曝达标定格
      P.aeration = 85; P.recirc = 120; sim.DO = 6.1; sim.codOut = 46; sim.codRemoval = 86;
    }
    stepBoiler(0.001);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    stepBoiler(0.001);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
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
  if (!STILL) { stepBoiler(dt); stepParticles(dt); }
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

window.__gjWastewater = {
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
  setParams(o) { Object.assign(P, o); },
  toggleBurn, resetLowCut,
  setRunning: (v) => { sim.running = !!v; if (v) { sim.lowCut = false; clearAlarm(); } },
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      feed: P.feed, gas: P.gas,
      DO: +sim.DO.toFixed(2), codOut: sim.codOut, codRemoval: sim.codRemoval,
      bubblesOn: sim.bubblesOn, lowCut: sim.lowCut, safety: sim.safety,
      aeration: P.aeration, recirc: P.recirc,
      alarm: sim.alarm,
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
  poolsBuild();
  auxBuild();
  bindParts(machine);
  scene.add(machine);
  initParticles();
  sim.running = false;
  stepBoiler(0.001);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjWastewater.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-wastewater] boot failed:', err);
}
