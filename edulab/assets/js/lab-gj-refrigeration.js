/* EduLab · 工匠学院 lab-gj-refrigeration.js — 制冷机组三维互动实训（化工方向·蒸气压缩制冷）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由列管换热器版复制改编（GJ-06 批 GJ-54）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人力资源社会保障部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（压缩机/冷凝器/膨胀阀/蒸发器/冷媒/蒸发温度/COP/过热）与通用制冷教材一致。
   教学核心：蒸气压缩制冷循环（压缩机→冷凝器→膨胀阀→蒸发器四部件+冷媒管路循环）——
     膨胀阀开度/冷凝温度 → 蒸发温度与 COP 读数联动（教学式 COP = T_evap/(T_cond−T_evap) 卡诺修正）；
     冷媒相变色变（液→气两态沿管路循环）；
     分支：膨胀阀堵塞 → 吸气压力过低告警（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m。换热器壳体 Ø0.62 × 4.4 m，卧式布置
const HEX = { x: 0, y: 2.2, z: -0.4, r: 0.31, len: 4.4 };
const BAFFLE_X = [-1.4, -0.45, 0.5, 1.35];   // 折流板 x 位置（4 块圆缺板）
const TUBE_N = 7;                            // 可见代表管数
const CUT_DEG = 300;                         // 壳体剖视开口角（朝 +Z 观察者）

// 工艺基准（循环水冷却器：90°C 热油被 25°C 循环水冷却）
const SPEC = { tCond: 40, tEvap0: -5, superheat: 5, copCarnotK: 0.6 };

// 用户参数：热流体流量 / 冷流体流量 / 污垢系数 / 流向（counter 逆流 parallel 并流）
const P = { valve: 60, tCond: 40 };   // 膨胀阀开度 % / 冷凝温度 °C（25~50）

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
  { key: 'shell', name: '压缩机（剖视）', anchor: [-3.2, 2.2, -0.4], desc: '制冷循环心脏：将低温低压冷媒气体压缩为高温高压气体——压缩机功耗决定 COP 分母。' },
  { key: 'hot', name: '冷凝器', anchor: [1.0, 2.2, -0.4], desc: '高温高压冷媒气体在冷凝器中放热冷凝为液体——冷凝温度越高 COP 越低（本页第 4 章滑块联动）。' },
  { key: 'cold', name: '膨胀阀', anchor: [-1.2, 2.2, -0.4], desc: '膨胀阀：高压液体等焓节流降压为低温低压液/气两相——开度过小即堵塞分支（本页第 6 章演示）。' },
  { key: 'band', name: '蒸发器', anchor: [2.5, 2.2, -0.4], desc: '低温冷媒液体在蒸发器中吸收热量蒸发为气体——蒸发温度决定制冷量与 COP（本页第 4 章联动）。' },
  { key: 'band-cold', name: '冷媒管路（相态色带）', anchor: [0, 2.2, 0.6], desc: '沿管路色带标识冷媒相态：红=高温高压气、橙=冷凝液、蓝=低温液/气——四段循环一目了然。' },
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
  scene.add(mesh(box(5.6, 0.5, 1.6), CM.insulation(), { p: [HEX.x, 0.25, HEX.z], cast: true, recv: true }));
}

/* 列管式换热器（剖视壳体+封头+管板+管束+折流板+沿程色带） */
function hexBuild() {
  // 壳体（剖视弧形壳，开口朝 +Z）
  const sg = partGroup('shell');
  const start = Math.PI / 6;
  sg.add(mesh(new THREE.CylinderGeometry(HEX.r, HEX.r, HEX.len, 40, 1, true, start, (CUT_DEG / 360) * Math.PI * 2), CM.shell(), { p: [HEX.x, HEX.y, HEX.z], r: [0, 0, Math.PI / 2], cast: true, recv: true }));
  // 剖口两条纵筋
  const openHalf = ((360 - CUT_DEG) / 2) * (Math.PI / 180);
  const a0 = start + openHalf, a1 = start + (CUT_DEG / 360) * Math.PI * 2 - openHalf;
  [[a0], [a1]].forEach(([ang]) => {
    sg.add(mesh(box(HEX.len, 0.05, 0.1), CM.vessel(), { p: [HEX.x, HEX.y + Math.sin(ang) * HEX.r, HEX.z + Math.cos(ang) * HEX.r] }));
  });
  machine.add(sg);

  // 封头（两端碟形盖）+ 管板 + 鞍座
  const hg = partGroup('head');
  [[-1, 'part-head'], [1, 'part-head']].forEach(([sgn]) => {
    hg.add(mesh(cyl(0.34, 0.34, 0.3, 28), CM.vessel(), { p: [HEX.x + sgn * (HEX.len / 2 + 0.16), HEX.y, HEX.z], r: [0, 0, Math.PI / 2], cast: true }));
    hg.add(mesh(cyl(0.33, 0.33, 0.1, 28), CM.vessel(), { p: [HEX.x + sgn * (HEX.len / 2 + 0.05), HEX.y, HEX.z], r: [0, 0, Math.PI / 2] }));
  });
  hg.add(bakedMesh([ // 鞍座
    [box(0.14, 0.5, 0.7), HEX.x - 1.3, 1.55, HEX.z],
    [box(0.14, 0.5, 0.7), HEX.x + 1.3, 1.55, HEX.z],
  ], CM.steel()));
  machine.add(hg);
  const ts = partGroup('tubesheet');
  ts.add(bakedMesh([
    [cyl(0.30, 0.30, 0.08, 28), HEX.x - HEX.len / 2 + 0.06, HEX.y, HEX.z, 0, 0, Math.PI / 2],
    [cyl(0.30, 0.30, 0.08, 28), HEX.x + HEX.len / 2 - 0.06, HEX.y, HEX.z, 0, 0, Math.PI / 2],
  ], CM.gaugeRim()));
  machine.add(ts);

  // 管束（7 根代表管，剖视可见；part-tubes）
  const tg = partGroup('tubes');
  for (let i = 0; i < TUBE_N; i++) {
    const ang = -Math.PI / 3 + (i / (TUBE_N - 1)) * (Math.PI * 2 / 3);
    const ty = HEX.y + Math.sin(ang) * (HEX.r - 0.1);
    const tz = HEX.z + Math.cos(ang) * (HEX.r - 0.12);
    tg.add(mesh(cyl(0.055, 0.055, HEX.len - 0.3, 14), stdMat(0x4a6a8a, 0.45, 0.65), { p: [HEX.x, ty, tz], r: [0, 0, Math.PI / 2], cast: true }));
  }
  machine.add(tg);

  // 折流板（4 块圆缺板，part-baffle）
  const bg = partGroup('baffle');
  BAFFLE_X.forEach((bx) => {
    const d = mesh(new THREE.CircleGeometry(HEX.r - 0.03, 28, 0, Math.PI * 1.25), CM.tray(), { p: [HEX.x + bx, HEX.y, HEX.z], r: [Math.PI / 2, 0, 0.4] });
    d.material.side = THREE.DoubleSide;
    bg.add(d);
  });
  machine.add(bg);

  /* 沿程色带：壳程热流体 5 段（沿 x，热→冷渐变）/ 管程冷流体 5 段（反向渐变，逆/并流切换时反转） */
  const segN = 5, segLen = (HEX.len - 0.5) / segN;
  for (let i = 0; i < segN; i++) {
    const sx = HEX.x - (HEX.len - 0.5) / 2 + segLen * (i + 0.5);
    const hotSeg = mesh(cyl(HEX.r - 0.07, HEX.r - 0.07, segLen * 0.92, 24, true), new THREE.MeshBasicMaterial({ color: 0xd9553a, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }), { p: [sx, HEX.y + 0.02, HEX.z], r: [0, 0, Math.PI / 2] });
    hotSeg.name = 'band-hot-' + i;
    machine.add(hotSeg);
    bandHot.push(hotSeg);
    const coldSeg = mesh(cyl(0.09, 0.09, segLen * 0.92, 12), new THREE.MeshBasicMaterial({ color: 0x3a72b8, transparent: true, opacity: 0.85 }), { p: [sx, HEX.y - 0.12, HEX.z + 0.08], r: [0, 0, Math.PI / 2] });
    coldSeg.name = 'band-cold-' + i;
    machine.add(coldSeg);
    bandCold.push(coldSeg);
  }

  /* 管线（part-hotline 红热油 / part-coldline 蓝循环水） */
  const hl = partGroup('hotline');
  hl.add(makePipe([[-4.4, 1.5, HEX.z], [-3.4, 1.5, HEX.z], [-2.9, 1.85, HEX.z], [-2.72, HEX.y - 0.12, HEX.z]], 0.085, CM.pipeSteam));
  hl.add(makePipe([[HEX.x + HEX.len / 2 + 0.5, HEX.y - 0.12, HEX.z], [HEX.x + HEX.len / 2 + 0.9, HEX.y - 0.35, HEX.z], [HEX.x + HEX.len / 2 + 1.3, HEX.y - 0.9, HEX.z + 0.4]], 0.085, CM.pipeSteam));
  machine.add(hl);
  pipes.hot = hl;
  const cl = partGroup('coldline');
  // 冷媒管路：出压缩机后两路（冷凝进/蒸发出）——色带由四段相态决定
  cl.add(makePipe([[-4.6, 0.8, HEX.z + 0.55], [-3.6, 0.8, HEX.z + 0.55], [-2.6, 1.4, HEX.z + 0.55], [-2.2, 1.9, HEX.z + 0.5]], 0.075, CM.pipeWater));
  cl.add(makePipe([[4.6, 0.8, HEX.z + 0.55], [3.6, 0.8, HEX.z + 0.55], [2.6, 1.4, HEX.z + 0.55], [2.2, 1.9, HEX.z + 0.5]], 0.075, CM.pipeWater));
  machine.add(cl);
  pipes.cold = cl;

  const vg = partGroup('shell');
  const mkValve = (x, y, z) => {
    const v = new THREE.Group();
    v.add(mesh(cyl(0.09, 0.11, 0.16, 14), CM.steel(), { r: [0, 0, Math.PI / 2] }));
    v.add(mesh(cyl(0.03, 0.03, 0.14, 8), CM.steel(), { p: [0, 0.12, 0] }));
    v.add(mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 18), CM.handwheel(), { p: [0, 0.22, 0], r: [Math.PI / 2, 0, 0], cast: true }));
    v.position.set(x, y, z);
    return v;
  };
  vg.add(mkValve(-3.4, 1.62, HEX.z + 0.55));
  vg.add(mkValve(3.4, 1.62, HEX.z + 0.55));
  machine.add(vg);

  // 循环水泵（冷流体动力）
  const pg = partGroup('pump');
  pg.add(mesh(box(1.0, 0.12, 0.5), CM.steel(), { p: [-3.5, 0.56, 0.9] }));
  pg.add(mesh(cyl(0.26, 0.26, 0.6, 20), CM.motor(), { r: [0, 0, Math.PI / 2], p: [-3.85, 0.85, 0.9], cast: true }));
  pg.add(mesh(cyl(0.18, 0.22, 0.3, 18), CM.pumpBody(), { r: [0, 0, Math.PI / 2], p: [-3.35, 0.85, 0.9], cast: true }));
  machine.add(pg);
}

/* 仪表盘 + 操作平台 */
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
  pg2.add(mesh(new THREE.TorusGeometry(1.15, 0.045, 8, 40), CM.steel(), { p: [-1.5, 3.3, HEX.z], r: [Math.PI / 2, 0, 0] }));
  const deck = mesh(new THREE.RingGeometry(0.5, 1.45, 40, 1, Math.PI * 0.35, Math.PI * 1.3), stdMat(0x5a646c, 0.6, 0.4), { p: [-1.5, 3.28, HEX.z], r: [-Math.PI / 2, 0, 0] });
  pg2.add(deck);
  const posts = [];
  for (let k = 0; k < 10; k++) {
    const a = Math.PI * 0.35 + (k / 9) * Math.PI * 1.3;
    posts.push([cyl(0.025, 0.025, 0.9, 8), -1.5 + Math.cos(a) * 1.38, 3.72, HEX.z + Math.sin(a) * 1.38]);
  }
  pg2.add(bakedMesh(posts, CM.rail()));
  machine.add(pg2);
}

function drawPanel() {
  const c = panelCanvas.getContext('2d');
  c.fillStyle = '#0e1a16';
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = '#7ee08a';
  c.font = '19px ui-monospace, monospace';
  c.fillText(`TI-201 蒸发温度 ${sim.tEvap.toFixed(1)}°C`, 10, 34);
  c.fillStyle = '#79c8f0';
  c.fillText(`COP ${sim.cop} / 制冷量 ${sim.q}kW`, 10, 66);
  c.fillStyle = '#ffd479';
  c.font = '15px ui-monospace, monospace';
  c.fillText(`Q=${(sim.q / 1000).toFixed(0)}kW`, 186, 34);
  c.fillText(`阀开度 ${P.valve}%`, 186, 66);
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
  tEvap: -5, cop: 3.2, q: 12,       // 蒸发温度 °C / COP / 制冷量 kW
  refrStates: ['气', '气', '液', '液'], // 冷媒四段相态（压缩机出口→冷凝→膨胀阀→蒸发）
  alarm: null,
  valveBlocked: false, overTemp: false,
  running: true,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* 简化 NTU-ε 法（教学稳态模型）：
   U = 1/(1/uClean + Rf)；C_hot=mh·cp、C_cold=mc·cp；Cr=Cmin/Cmax；
   逆流 ε=(1-e^-NTU(1-Cr))/(1-Cr·e^-NTU(1-Cr))；并流 ε=(1-e^-NTU(1+Cr))/(1+Cr)；
   Q=ε·Cmin·ΔTin；Th_out=ThIn−Q/Ch；Tc_out=TcIn+Q/Cc；LMTD=(ΔT₁−ΔT₂)/ln(ΔT₁/ΔT₂) */
/* 制冷循环教学模型：
   tEvap = tCond − valve% × (tCond − tEvap0) / 60（阀开度越大蒸发温度越高）
   COP_carnot = tEvap_K/(tCond_K − tEvap_K)；COP = copCarnotK × COP_carnot（修正效率）
   q = COP × 压缩机功率（取 5kW 额定） */
function computeStates() {
  // 阀开度→蒸发温度：开度越大蒸发压力越高 → 蒸发温度越高（-25°C 关闭 → +5°C 全开）
  sim.tEvap = +(-25 + (P.valve / 100) * 30).toFixed(1);
  const tk = sim.tEvap + 273.15, tc = P.tCond + 273.15;
  const copCarnot = tk / Math.max(1, tc - tk);
  sim.cop = +(SPEC.copCarnotK * copCarnot).toFixed(2);
  sim.q = +(sim.cop * 5).toFixed(1);
  // 冷媒相态四段：压缩机出口(高温高压气)→冷凝器(液)→膨胀阀(低温低压液/气两相)→蒸发器(气)
  sim.refrStates = ['气', '液', '液/气', sim.tEvap > -15 ? '气' : '液/气'];
  // 告警
  sim.valveBlocked = P.valve < 15;
  sim.overTemp = P.tCond > 48;
  // 冷媒四段相态色带：压缩机出口(红热)→冷凝(橙液)→膨胀阀后(蓝液气)→蒸发(深蓝冷气)
  const refrColors = [0xe05a3a, 0xe8a048, 0x4a88c8, sim.tEvap > -15 ? 0x3868b0 : 0x2a5090];
  bandHot.forEach((m, i) => { m.material.color.setHex(refrColors[i % 4]); });
  bandCold.forEach((m, i) => { m.material.color.setHex(refrColors[(i + 2) % 4]); });
  if (sim.valveBlocked) setAlarmOnce(`膨胀阀堵塞/开度过小：阀开度 ${P.valve}%，蒸发温度 ${sim.tEvap.toFixed(1)}°C 过低，吸气压力过低——压缩机液击风险，检查膨胀阀`);
  else if (sim.overTemp) setAlarmOnce(`冷凝温度过高：${P.tCond}°C 超过 48°C，COP 降至 ${sim.cop.toFixed(2)}——检查冷凝器散热`);
  else clearAlarm();
  drawPanel();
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
function startStep(key) {
  if (key === 'run') {
    sim.running = true;
    computeStates();
    toast('制冷循环运行：压缩机启动，冷媒沿管路循环', 'ok');
  } else if (key === 'stop') {
    sim.running = false;
    toast('制冷循环停止', '');
  }
}
function initParticles() {
  // 制冷循环无鼓泡粒子——空实现（色带承担可视化）
}
function stepParticles(dt) {
  // 空实现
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
  'baffle-near': { pos: [1.8, 3.6, 2.9], tgt: [1.35, 2.4, -0.4] },
  'head-near': { pos: [3.4, 3.0, 2.2], tgt: [2.4, 2.2, -0.4] },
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
  { q: '蒸气压缩制冷的正确循环顺序是？', opts: ['压缩机→冷凝器→膨胀阀→蒸发器', '压缩机→蒸发器→膨胀阀→冷凝器', '冷凝器→压缩机→蒸发器→膨胀阀', '蒸发器→膨胀阀→冷凝器→压缩机'], correct: 0, why: '冷媒沿「压缩→冷凝放热→节流降压→蒸发吸热」闭环运行——本页管路色带从压缩机出口顺时针标示该循环。' },
  { q: '膨胀阀开度过小（堵塞）的后果是？', opts: ['吸气压力过低，蒸发温度过低，压缩机液击风险', '制冷量增大', 'COP 提高', '冷凝温度降低'], correct: 0, why: '阀开度小→流量小→蒸发压力低→蒸发温度低——液击是压缩机的致命工况（本页第 6 章双向演示）。' },
  { q: 'COP（能效比）的定义是？', opts: ['制冷量 / 压缩机功耗（越大越节能）', '制冷温度 / 环境温度', '冷凝器面积 / 蒸发器面积', '冷媒流量 / 功率'], correct: 0, why: 'COP = 制冷量 ÷ 压缩机功耗——蒸发温度高冷凝温度低则 COP 高（本页第 5 章卡诺修正教学式）。' },
  { q: '冷凝温度升高（如夏季），COP 会？', opts: ['降低（卡诺公式分母增大）', '升高', '不变', '先升后降'], correct: 0, why: '卡诺 COP = T_evap/(T_cond−T_evap)：T_cond 增大则分母增大、COP 下降——这就是夏季空调整定效率降低的原因（本页第 5 章滑块验证）。' },
  { q: '冷媒在膨胀阀后的相态是？', opts: ['低温低压液/气两相', '高温高压气体', '中温高压液体', '常温常压液体'], correct: 0, why: '等焓节流：高压液体过阀后压力骤降，部分闪蒸为气体——呈液/气两相（管路色带蓝色段即此状态）。' },
  { q: '制冷系统高压侧检修前必须？', opts: ['先回收冷媒到低压储罐，禁止带压拆卸', '直接拧螺栓', '关闭电源就行', '打开膨胀阀泄压'], correct: 0, why: '高压侧有数 bar 压力的冷媒：带压拆卸会喷伤——先用回收机回收到低压侧（本页第 8 章安全十条第三条）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '制冷循环、COP 公式与膨胀阀堵塞的要点都掌握了，可以值班制冷机组了。' : '回看第 4/5 章：COP 卡诺公式与膨胀阀节流是制冷的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·循环水冷却器情境） ============================== */

CHAPTERS.push({
  title: '蒸气压缩制冷循环',
  cam: { pos: [4.5, 4.2, 8.2], tgt: [0, 2.4, -0.3] },
  lesson: `<p><b>蒸气压缩制冷四大件</b>：压缩机（心脏）→ 冷凝器（放热）→ 膨胀阀（节流）→ 蒸发器（吸热制冷）——冷媒沿管路循环运行。</p>
<ul><li><b>相态变化</b>：气→液（冷凝）→液/气（节流）→气（蒸发）——管路色带标识</li>
<li><b>COP</b>（能效比）= 制冷量/压缩机功耗——蒸发温度越高、冷凝温度越低 COP 越高</li></ul>
<p>点击四部件看说明；管路色带标识冷媒相态。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认制冷循环，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看压缩机', () => { flyTo(VIEW_CAMS['hot-near'].pos, VIEW_CAMS['hot-near'].tgt); setPicked('shell'); }));
  },
  hud(box) {
    const c = hudCard([
      ['膨胀阀开度', 'vv', `${P.valve} %`],
      ['蒸发温度', 'te', `${sim.tEvap.toFixed(1)} °C`],
      ['COP', 'cp', `${sim.cop}`],
      ['制冷量', 'q', `${sim.q} kW`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.te.innerHTML = sim.tEvap < -15 ? '<span class="ev-bad">' + sim.tEvap.toFixed(1) + '</span>' : '<span class="ev-good">' + sim.tEvap.toFixed(1) + '</span>';
    c.cp.textContent = `${sim.cop}`;
    c.q.textContent = `${sim.q} kW`;
  },
});

CHAPTERS.push({
  title: '四大件结构与冷媒相态',
  cam: { pos: [1.7, 4.7, 3.5], tgt: [0, 2.4, -0.4] },
  lesson: `<p><b>冷媒在管路中的相态循环</b>（管路色带从压缩机出口顺时针看）：</p>
<ul><li><span style="color:#e05a3a">■ 红色</span>：压缩机出口——高温高压气体</li>
<li><span style="color:#e8a048">■ 橙色</span>：冷凝器出口——中温高压液体</li>
<li><span style="color:#4a88c8">■ 蓝色</span>：膨胀阀后——低温低压液/气两相</li>
<li><span style="color:#3868b0">■ 深蓝</span>：蒸发器出口——低温低压气体</li></ul>
<p class="hl">看管路色带随工况变化：膨胀阀开度小→蒸发温度低→深蓝段变色。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看冷凝器', () => { flyTo(VIEW_CAMS['cold-near'].pos, VIEW_CAMS['cold-near'].tgt); setPicked('hot'); }));
    c.appendChild(mkBtn('看膨胀阀', () => { flyTo(VIEW_CAMS['cold-near'].pos, VIEW_CAMS['cold-near'].tgt); setPicked('cold'); }));
    c.appendChild(mkHint('管路色带是冷媒相态的直观可视化'));
  },
  hud(box) {
    const c = hudCard([
      ['冷凝温度', 'tc', `${P.tCond} °C`],
      ['膨胀阀', 'vv', `${P.valve} %`],
      ['蒸发温度', 'te', `${sim.tEvap.toFixed(1)} °C`],
      ['相态循环', 'rc', sim.refrStates.join('→')],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rc.textContent = sim.refrStates.join('→');
  },
});

CHAPTERS.push({
  title: '膨胀阀节流原理',
  cam: { pos: [-1.4, 3.4, 3.6], tgt: [-1.2, 2.2, -0.4] },
  lesson: `<p><b>膨胀阀节流</b>：高压液体通过狭窄阀孔等焓膨胀，压力骤降——部分液体闪蒸为气体，温度骤降至蒸发温度。</p>
<ul><li><b>开度大</b>：流量大 → 蒸发压力高 → 蒸发温度高 → 制冷量大</li>
<li><b>开度小</b>：流量小 → 蒸发压力低 → 蒸发温度低 → 液击风险</li>
<li>正常开度 40~70%</li></ul>
<p>拖膨胀阀开度滑块看蒸发温度与 COP 联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '膨胀阀开度', min: 5, max: 100, step: 5, value: P.valve, unit: ' %', onInput: (v) => { P.valve = v; computeStates(); } }));
    c.appendChild(mkHint('开度<15%触发堵塞告警——液击风险'));
  },
  hud(box) {
    const c = hudCard([
      ['阀开度', 'vv', `${P.valve} %`],
      ['蒸发温度', 'te', `${sim.tEvap.toFixed(1)} °C`],
      ['冷凝温度', 'tc', `${P.tCond} °C`],
      ['堵塞', 'bl', sim.valveBlocked ? '是' : '否'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bl.innerHTML = sim.valveBlocked ? '<span class="ev-bad">是</span>' : '<span class="ev-good">否</span>';
  },
});

CHAPTERS.push({
  title: '蒸发温度与 COP（核心联动）',
  cam: { pos: [4.5, 4.2, 8.2], tgt: [0, 2.4, -0.3] },
  lesson: `<p><b>COP 卡诺修正教学式</b>：COP = 0.6 × T_evap(K) / (T_cond(K) − T_evap(K))。</p>
<ul><li><b>蒸发温度</b>↑：COP↑ 制冷量↑（但冷房温度受限）</li>
<li><b>冷凝温度</b>↑：COP↓（夏季高温 COP 下降的原理）</li>
<li>实际 COP = 卡诺 COP × 效率系数 0.6</li></ul>
<p>拖「膨胀阀开度」和「冷凝温度」滑块看 COP 联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '膨胀阀开度', min: 5, max: 100, step: 5, value: P.valve, unit: ' %', onInput: (v) => { P.valve = v; computeStates(); } }));
    c.appendChild(mkSlider({ label: '冷凝温度', min: 25, max: 50, step: 1, value: P.tCond, unit: ' °C', onInput: (v) => { P.tCond = v; computeStates(); } }));
    c.appendChild(mkHint('开度↑→蒸发温度↑→COP↑；冷凝温度↑→COP↓——两个杠杆'));
  },
  hud(box) {
    const c = hudCard([
      ['蒸发温度', 'te', `${sim.tEvap.toFixed(1)} °C`],
      ['冷凝温度', 'tc', `${P.tCond} °C`],
      ['COP', 'cp', `${sim.cop}`],
      ['制冷量', 'q', `${sim.q} kW`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.te.textContent = `${sim.tEvap.toFixed(1)} °C`;
    c.cp.innerHTML = sim.cop < 2 ? '<span class="ev-bad">' + sim.cop + '</span>' : '<span class="ev-good">' + sim.cop + '</span>';
    c.q.textContent = `${sim.q} kW`;
  },
});

CHAPTERS.push({
  title: '膨胀阀堵塞分支（双向）',
  cam: { pos: [-1.4, 3.4, 3.6], tgt: [-1.2, 2.2, -0.4] },
  lesson: `<p><b>堵塞链路</b>：膨胀阀堵塞/开度过小(<15%) → 吸气压力过低 → <span class="ev-bad">蒸发温度过低 → 压缩机液击风险</span>。</p>
<p>对策：检查膨胀阀滤网/感温包/阀芯，清理或更换。</p>
<p class="hl">双向练习：阀开度降到 10% → 吸气压力过低告警；恢复 60% → 正常解除。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先降阀开度到 10% 看堵塞告警，再恢复 60% 对比。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：阀开度 10%（堵塞）', () => { P.valve = 10; computeStates(); }, true));
    c.appendChild(mkBtn('✓ 恢复：阀开度 60%', () => { P.valve = 60; computeStates(); }));
    c.appendChild(mkHint('蒸发温度读数（深蓝）与告警行——堵塞的可视化'));
  },
  hud(box) {
    const c = hudCard([
      ['阀开度', 'vv', `${P.valve} %`],
      ['蒸发温度', 'te', `${sim.tEvap.toFixed(1)} °C`],
      ['堵塞告警', 'bl', sim.valveBlocked ? '有' : '无'],
      ['COP', 'cp', `${sim.cop}`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bl.innerHTML = sim.valveBlocked ? '<span class="ev-bad">有</span>' : '<span class="ev-good">无</span>';
    c.te.innerHTML = sim.tEvap < -15 ? '<span class="ev-bad">' + sim.tEvap.toFixed(1) + '</span>' : '<span class="ev-good">' + sim.tEvap.toFixed(1) + '</span>';
  },
});

CHAPTERS.push({
  title: '制冷系统运维要点',
  cam: { pos: [5, 6, 15], tgt: [0, 2.6, 0] },
  lesson: `<p><b>制冷运维三查</b>：①查压力（吸/排气压力在工艺范围）②查温度（蒸发/冷凝温度匹配负荷）③查COP（能效下降意味着结垢/泄漏/堵塞）。</p>
<ul><li><b>冷媒泄漏</b>：吸气压力低+过热度高——检漏皂液/电子检漏</li>
<li><b>冷凝器结垢</b>：冷凝温度升高+COP下降——定期清洗翅片/水侧</li>
<li><b>膨胀阀感温包</b>：接触不良→开度失灵→蒸发温度波动</li></ul>
<p class="hl">「高 COP = 好状态」——COP 突降是机组健康的首要报警。</p>`,
  mount(c) {
    c.appendChild(mkHint('本章为运维认知：通读后进入随堂检测'));
    c.appendChild(mkBtn('▶ 正常工况验证', () => { P.valve = 60; P.tCond = 40; computeStates(); }));
  },
  hud(box) {
    const c = hudCard([
      ['COP', 'cp', `${sim.cop}`],
      ['蒸发温度', 'te', `${sim.tEvap.toFixed(1)} °C`],
      ['状态', 'st', sim.valveBlocked ? '堵塞' : '正常'],
      ['运行', 'rn', sim.running ? '运行' : '停'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [5, 6, 15], tgt: [0, 2.6, 0] },
  lesson: `<p>制冷系统作业安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>冷媒<b> R134a/R410A </b>操作戴手套护目，防冻伤</div>
<div>检漏<b>电子检漏仪/皂液</b>，禁明火检漏</div>
<div>高压侧检修<b>先回收冷媒</b>，禁止带压拆卸</div>
<div>膨胀阀堵塞<b>禁敲击</b>，用热毛巾化冰或更换</div>
<div>压缩机油位<b>定期检查</b>，油位低即停机</div>
<div>冷凝器风扇<b>启机前确认</b>，无风扇禁运行</div>
<div>电气柜<b>接地可靠</b>，防潮防凝露</div>
<div>安全阀/高压开关<b>年度校验</b>，防超压爆管</div>
<div>抽真空<b>真空度合格</b>后才能充冷媒</div>
<div>异响/振动/温度异常<b>立即停机</b>排查</div>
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
  Object.assign(P, { valve: 60, tCond: 40 });
  sim.running = true;
  sim.valveBlocked = false; sim.overTemp = false;
  computeStates();
  closeQuiz();
  toast('已重置：阀开度 60%、冷凝温度 40°C、COP 复位', 'ok');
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
    const key = 'edulab-gjrf-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tubes-near', 'baffle-near', 'head-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.valve = 45; P.tCond = 35; computeStates(); }   // COP 章：中工况
    if (i === 4) {                        // 污垢/开车章：①完成+污垢超标定格
      P.valve = 10;
      sim.valveBlocked = true;
    }
    if (i === 2) { P.valve = 60; P.tCond = 40; computeStates(); }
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

window.__gjRefrigeration = {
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
      valve: P.valve, tCond: P.tCond,
      tEvap: sim.tEvap, cop: sim.cop, q: sim.q,
      valveBlocked: sim.valveBlocked, overTemp: sim.overTemp,
      refrStates: [...sim.refrStates],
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
  hexBuild();
  auxBuild();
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
  window.__gjRefrigeration.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-refrigeration] boot failed:', err);
}
