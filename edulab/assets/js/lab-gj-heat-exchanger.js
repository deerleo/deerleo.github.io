/* EduLab · 工匠学院 lab-gj-heat-exchanger.js — 列管式换热器三维互动实训（化工总控工方向·循环水冷却器情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由精馏塔版复制改编（GJ-04 批）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人社厅发〔2019〕107 号）。
     依据引用口径：只标注标准名称与编码，不编造条目号；术语（壳程/管程/折流板/封头/
     逆流/并流/对数平均温差/污垢系数/传热系数）与通用化工原理教材一致。
   教学核心：列管式换热器剖视（壳体+封头+管板+管束+折流板 3 块）——壳程热油沿程色带 +
     管程循环水反向色带；逆流/并流切换（色带反转 + LMTD 与换热量联动）；
     热流体流量/冷流体流量/污垢系数三参数 → 简化 NTU-ε 法换热量与两端出口温度实时联动；
     开车顺序分支（先开冷流体防热冲击，双向断言）。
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
const SPEC = { ThIn: 90, TcIn: 25, cp: 4.186, area: 12, uClean: 850 };

// 用户参数：热流体流量 / 冷流体流量 / 污垢系数 / 流向（counter 逆流 parallel 并流）
const P = { mh: 4.0, mc: 5.0, fouling: 0.1, flow: 'counter' };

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
  { key: 'shell', name: '壳体（剖视，壳程）', anchor: [1.3, 3.0, 0.4], desc: '列管式换热器外壳：壳程走循环冷却水（冷流体），剖视开口可见管束与折流板。' },
  { key: 'tubes', name: '管束（管程）', anchor: [0.5, 2.2, -0.4], desc: '7 根代表管示意管束阵列：管程走热油（热流体）——传热面就是管壁，面积 12 m²。' },
  { key: 'baffle', name: '折流板（圆缺形 ×4）', anchor: [1.35, 2.6, 0.1], desc: '壳程横向挡板：逼冷却水横掠管束、扰乱边界层——提高壳程流速与传热系数，兼支承管束。' },
  { key: 'head', name: '封头（两端）', anchor: [-2.4, 2.2, -0.4], desc: '两端封头分配管程流体：左封头进热油、右封头出冷却后热油；拆开可机械清洗管内壁。' },
  { key: 'tubesheet', name: '管板', anchor: [2.15, 2.2, -0.4], desc: '管束两端固定板：管子胀接/焊接在管板上，隔开壳程与管程介质。' },
  { key: 'hotline', name: '热油进/出管线（红）', anchor: [-2.9, 1.9, -0.4], desc: '热流体（工艺热油 90°C）从左封头进、冷却后从右封头出——沿程色带随温度渐变。' },
  { key: 'coldline', name: '循环水进/出管线（蓝）', anchor: [2.9, 1.4, 0.5], desc: '冷流体（循环冷却水 25°C）：逆流时从右端进左端出，与热油反向——传热温差最均匀。' },
  { key: 'pump', name: '循环水泵', anchor: [-3.3, 1.0, 0.9], desc: '驱动循环冷却水：冷流体流量是主要调节手段，流量大→出口温度低、水资源消耗大。' },
  { key: 'panel', name: '仪表盘（TI 读数）', anchor: [1.6, 1.1, 1.4], desc: '现场温度仪表：热油进出温度与水温进出——四点温度判断换热器工作状态。' },
  { key: 'platform', name: '操作平台与护栏', anchor: [-2.0, 3.3, 0.9], desc: '巡检平台：定期巡检四点温度、查渗漏与振动。' },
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
  // 冷流体两根：左进（并流用）/右进（逆流用）——都画出，流向由 P.flow 决定哪根激活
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
  c.fillText(`TI-201 热油出 ${sim.thOut.toFixed(1)}°C`, 10, 34);
  c.fillStyle = '#79c8f0';
  c.fillText(`TI-202 水出 ${sim.tcOut.toFixed(1)}°C`, 10, 66);
  c.fillStyle = '#ffd479';
  c.font = '15px ui-monospace, monospace';
  c.fillText(`Q=${(sim.q / 1000).toFixed(0)}kW`, 186, 34);
  c.fillText(P.flow === 'counter' ? '逆流' : '并流', 186, 66);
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
  thOut: 62.7, tcOut: 46.8, q: 456000, lmtd: 40.4, u: 727, eff: 0.42,
  hotBands: [90, 80, 71, 63, 56],   // 壳程热油沿程温度（进口→出口）
  coldBands: [25, 30, 36, 41, 47],  // 管程水温沿程（进口→出口，逆流序）
  alarm: null,
  fouling: false, overTemp: false,
  running: true,
  startSteps: { cold: false, hot: false },
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* 简化 NTU-ε 法（教学稳态模型）：
   U = 1/(1/uClean + Rf)；C_hot=mh·cp、C_cold=mc·cp；Cr=Cmin/Cmax；
   逆流 ε=(1-e^-NTU(1-Cr))/(1-Cr·e^-NTU(1-Cr))；并流 ε=(1-e^-NTU(1+Cr))/(1+Cr)；
   Q=ε·Cmin·ΔTin；Th_out=ThIn−Q/Ch；Tc_out=TcIn+Q/Cc；LMTD=(ΔT₁−ΔT₂)/ln(ΔT₁/ΔT₂) */
function computeStates() {
  // fouling 单位 m²K/kW → 热阻 f*0.001 m²K/W；U [W/m²K]
  const U2 = 1 / (1 / SPEC.uClean + P.fouling * 0.001);
  sim.u = Math.round(U2);
  const Ch = P.mh * SPEC.cp, Cc = P.mc * SPEC.cp; // [kW/K]
  const Cmin = Math.min(Ch, Cc), Cmax = Math.max(Ch, Cc);
  const Cr = Cmin / Cmax;
  const NTU = (U2 * SPEC.area) / (Cmin * 1000); // UA[W/K] / C[kW/K]→W/K
  let eff;
  if (P.flow === 'counter') {
    eff = Cr < 0.999 ? (1 - Math.exp(-NTU * (1 - Cr))) / (1 - Cr * Math.exp(-NTU * (1 - Cr))) : NTU / (1 + NTU);
  } else {
    eff = (1 - Math.exp(-NTU * (1 + Cr))) / (1 + Cr);
  }
  const Q = eff * Cmin * (SPEC.ThIn - SPEC.TcIn);
  const thOut = SPEC.ThIn - Q / Ch;
  const tcOut = SPEC.TcIn + Q / Cc;
  // LMTD（两端温差）
  let dT1, dT2;
  if (P.flow === 'counter') { dT1 = thOut - SPEC.TcIn; dT2 = SPEC.ThIn - tcOut; }
  else { dT1 = SPEC.ThIn - SPEC.TcIn; dT2 = thOut - tcOut; }
  const lmtd = Math.abs(dT1 - dT2) < 0.5 ? (dT1 + dT2) / 2 : (Math.max(dT1, dT2) - Math.min(dT1, dT2)) / Math.log(Math.max(dT1, dT2) / Math.min(dT1, dT2));
  sim.q = Math.round(Q);
  sim.thOut = +thOut.toFixed(1);
  sim.tcOut = +tcOut.toFixed(1);
  sim.lmtd = +lmtd.toFixed(1);
  sim.eff = +eff.toFixed(3);
  // 沿程色带：壳程热油 ThIn→thOut（进口在左 x<0）；管程水温按流向
  sim.hotBands = [];
  for (let i = 0; i < 5; i++) sim.hotBands.push(+(SPEC.ThIn + (thOut - SPEC.ThIn) * (i / 4)).toFixed(1));
  const coldInLeft = P.flow === 'parallel'; // 并流：冷水左进（与热油同向）；逆流：右进
  sim.coldBands = [];
  for (let i = 0; i < 5; i++) {
    const t = SPEC.TcIn + (tcOut - SPEC.TcIn) * (i / 4);
    sim.coldBands.push(+((coldInLeft ? t : tcOut + (SPEC.TcIn - tcOut) * (i / 4))).toFixed(1));
  }
  // 色带联动（band-hot 0..4 沿 x 左→右 = 热油进口→出口；band-cold 按流向排布）
  bandHot.forEach((m, i) => m.material.color.setHex(tempColor(sim.hotBands[i])));
  bandCold.forEach((m, i) => {
    const bi = coldInLeft ? i : 4 - i; // 逆流：冷水右进 → 左端是出口（最热）
    m.material.color.setHex(tempColor(sim.coldBands[bi] + 12)); // 水温色偏移（25~47 区间太蓝，加偏移可见）
  });
  // 工况告警
  sim.fouling = P.fouling >= 0.4;
  sim.overTemp = sim.thOut > 70;
  if (sim.fouling) setAlarmOnce(`污垢告警：污垢系数 ${P.fouling.toFixed(2)} m²K/kW，传热系数降至 ${sim.u} W/m²K——换热能力下降，安排清洗`);
  else if (sim.overTemp) setAlarmOnce(`冷却不足：热油出口 ${sim.thOut.toFixed(1)}°C 超工艺上限 70°C——加大冷流体流量或降热油负荷`);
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
  const S = sim.startSteps;
  if (key === 'cold') {
    if (S.cold) { toast('循环水已投用'); return; }
    S.cold = true;
    clearAlarm();
    toast('① 先开冷流体：循环水泵启泵开冷却水，建立壳程水流（保护换热器）', 'ok', 4200);
  } else if (key === 'hot') {
    if (!S.cold) { setAlarm('顺序错误：冷流体未投用先进热油——管束骤热产生热应力，且无冷却会超温'); return; }
    if (S.hot) { toast('热油已投用'); return; }
    S.hot = true;
    clearAlarm();
    toast('② 缓慢开热油：热流体逐渐引入，监测热油出口温度趋于稳定', 'ok', 4200);
  }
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
    bubbles.push({ tray: Math.floor(i / 6), y: HEX.y + (rnd() - 0.5) * 0.4, x: (rnd() - 0.5) * 3.6, z: HEX.z + (rnd() - 0.5) * 0.3, v: 0.5 + rnd() * 0.7 });
  }
  // 管内流动：绑 4 条代表性管线曲线
  const curves = [];
  pipes.hot.children.forEach((m) => { if (m.userData.curve) curves.push(m.userData.curve); });
  pipes.cold.children.forEach((m) => { if (m.userData.curve) curves.push(m.userData.curve); });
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
    b.x += b.v * dt * (sim.fouling ? 0.5 : 1) * (P.flow === 'parallel' ? 1 : -1);
    if (b.x > HEX.x + 1.9) { b.x = HEX.x - 1.9; }
    if (b.x < HEX.x - 1.9) { b.x = HEX.x + 1.9; }
    dummy.position.set(b.x, b.y, b.z);
    const sc = 0.7;
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    bubbleMesh.setMatrixAt(k++, dummy.matrix);
  }
  bubbleMesh.instanceMatrix.needsUpdate = true;
  // 管内流动
  const speed = 0.06 + P.mh / 60;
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
  { q: '列管式换热器中「折流板」的作用是？', opts: ['逼壳程流体横掠管束，提高流速与传热系数', '防止管子漏水', '增大壳程压力降以省电', '只起装饰作用'], correct: 0, why: '折流板把壳程流体反复挡向横掠管束：流速提高、边界层变薄、传热系数显著增大，同时兼作管束支承防振动——本页第 2 章可看色带流速感。' },
  { q: '同样条件下，逆流的 LMTD（对数平均温差）比并流？', opts: ['更大，所以换热量更大', '更小', '完全一样', '视天气而定'], correct: 0, why: '逆流两端温差分布均匀，LMTD 大于并流——相同面积与流量下逆流换热量更大，且冷水出口可超过热油出口；工业换热器默认逆流设计（第 3 章切换可验证）。' },
  { q: '循环水侧「污垢」增长对换热器的影响是？', opts: ['传热系数 U 下降，热油出口温度升高', '传热系数变大', '换热量上升', '没有影响'], correct: 0, why: '污垢在管壁叠加热阻：U=1/(1/uClean+Rf) 一路下降，同样流量下热油出口温度持续升高直至超工艺上限——污垢是换热器性能的头号杀手（第 5 章可复现告警）。' },
  { q: '开车时正确的投用顺序是？', opts: ['先开冷流体建立水流，再缓慢开热流体', '先开热流体再开冷水', '两股同时全开', '无所谓顺序'], correct: 0, why: '先冷后热：无冷却时先进热油会管束骤热产生热应力、且出口温度立即超温——「先冷后热」是对流换热器开车铁律（第 5 章分支演示）。' },
  { q: '发现同样流量下热油出口温度持续上涨，最可能的原因是？', opts: ['循环水侧结垢，传热系数下降', '热油温度变低了', '水泵开得太大', '正常波动'], correct: 0, why: '出口温度是换热器健康度的「体温计」：流量工况没变而出口温度持续涨=污垢增长趋势——记录趋势并安排清洗（第 5/6 章）。' },
  { q: '停车时换热器的正确停用顺序是？', opts: ['先停热流体，后停冷流体', '先停冷流体，后停热流体', '同时全停', '只停泵'], correct: 0, why: '先停热流体、后停冷流体：与开车顺序镜像——先断热源让残热被冷水带走，防止停泵后残油在无冷却状态下超温结焦。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '结构、流向、污垢、开车顺序都过关，可以去换热器岗位了。' : '回看第 3/5 章：逆流优势与开车顺序是换热器操作的基本功。'}</p></div>`;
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
  title: '列管式换热器结构（剖视）',
  cam: { pos: [4.5, 4.2, 8.2], tgt: [0, 2.4, -0.3] },
  lesson: `<p>列管式换热器是化工装置里最常用的间壁式换热设备。本页是<b>循环水冷却器</b>：管程走 90°C 工艺热油，壳程走 25°C 循环冷却水，热量隔着管壁传递。</p>
<ul><li><b>壳体+封头</b>：承压外壳；两端封头分配管程流体走向</li>
<li><b>管束</b>：传热面（本例 12 m²）——热油走管内</li>
<li><b>折流板</b>：壳程横向挡板，逼冷却水横掠管束、提高流速</li>
<li><b>管板</b>：管束两端固定，隔开壳程与管程</li></ul>
<p>剖视开口朝你：可直接看到管束、折流板与两股流体的沿程色带。点击部件看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认结构：壳体/封头/管束/折流板/管板'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看管束特写', () => { flyTo(VIEW_CAMS['tubes-near'].pos, VIEW_CAMS['tubes-near'].tgt); setPicked('tubes'); }));
  },
  hud(box) {
    const c = hudCard([
      ['热油进口 TI-200', 'th', `${SPEC.ThIn} °C`],
      ['循环水进口 TI-202', 'tc', `${SPEC.TcIn} °C`],
      ['传热面积', 'ar', `${SPEC.area} m²`],
      ['热负荷设计', 'qd', '≈450 kW'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '壳程与管程（折流板作用）',
  cam: { pos: [1.8, 3.6, 2.9], tgt: [1.35, 2.4, -0.4] },
  lesson: `<p><b>管程（管内）</b>：热油从左封头进，沿管束流到右封头出——一根管走到底，路径简单清洗方便。</p>
<p><b>壳程（管外）</b>：循环水在壳体与管束之间的空间流动，被<b>折流板</b>反复挡向横掠管束：</p>
<ul><li>横掠流速高 → 边界层薄 → <b>传热系数高</b></li>
<li>折流板圆缺开口上下交错 → 水流走"之"字形</li>
<li>兼作管束的中间支承，防振动</li></ul>
<p class="hl">壳程走水（易结垢侧）、管程走热油——清洗方便的一侧走易脏的介质，这是列管器设计惯例。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看折流板特写', () => { flyTo(VIEW_CAMS['baffle-near'].pos, VIEW_CAMS['baffle-near'].tgt); setPicked('baffle'); }));
    c.appendChild(mkBtn('看封头特写', () => { flyTo(VIEW_CAMS['head-near'].pos, VIEW_CAMS['head-near'].tgt); setPicked('head'); }));
    c.appendChild(mkHint('壳程流体横掠管束时折流板把流束反复转向——看色带在折流板两侧的流速感'));
  },
  hud(box) {
    const c = hudCard([
      ['壳程介质', 'sf', '循环冷却水 25°C'],
      ['管程介质', 'tf', '工艺热油 90°C'],
      ['折流板', 'bn', '圆缺形 ×4'],
      ['管板连接', 'ts', '胀接+焊接'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '逆流 vs 并流（切换对比）',
  cam: { pos: [1.6, 3.4, 3.0], tgt: [0.4, 2.2, -0.4] },
  lesson: `<p>两股流体的相对流向决定传热温差分布：</p>
<ul><li><b>逆流</b>：冷水从右端进、与热油反向——两端温差更均匀，<b>对数平均温差 LMTD 更大</b>，同样面积换热量更大，且冷水出口可以超过热油出口温度</li>
<li><b>并流</b>：冷水从左端进、与热油同向——进口端温差最大但出口端两股温度趋同，LMTD 小</li></ul>
<p>切换「逆流/并流」看色带反转与读数变化：<span class="hl">逆流的 LMTD 与换热量都高于并流</span>——工业换热器默认设计成逆流。</p>`,
  mount(c) {
    const chips = mkChips([['counter', '逆流（工业默认）'], ['parallel', '并流（对比演示）']], 'counter', (k) => {
      P.flow = k;
      computeStates();
      toast(k === 'counter' ? '逆流：冷水右进左出，与热油反向——LMTD 最大' : '并流：冷水左进右出，与热油同向——LMTD 偏小', 'ok', 3600);
    });
    c.append(chips);
    const legend = el('div', 'mat-chips');
    [[30, '30°C'], [50, '50°C'], [70, '70°C'], [90, '90°C']].forEach(([t, label]) => {
      const hex = '#' + tempColor(t).toString(16).padStart(6, '0');
      const b = el('button', 'mat-chip', `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${hex};margin-right:4px"></span>${label}`);
      b.style.cursor = 'default';
      legend.appendChild(b);
    });
    c.appendChild(legend);
    c.appendChild(mkHint('看壳程热油色带（红→橙沿程降温）与管程水温色带的相对走向'));
  },
  hud(box) {
    const c = hudCard([
      ['流向', 'fl', P.flow === 'counter' ? '逆流' : '并流'],
      ['LMTD', 'lm', `${sim.lmtd} K`],
      ['换热量 Q', 'q', `${(sim.q / 1000).toFixed(0)} kW`],
      ['传热有效度 ε', 'ef', `${sim.eff}`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fl.textContent = P.flow === 'counter' ? '逆流' : '并流';
    c.lm.innerHTML = `${sim.lmtd} K${P.flow === 'counter' ? ' <span class="ev-good">较大</span>' : ' <span class="ev-bad">偏小</span>'}`;
    c.q.textContent = `${(sim.q / 1000).toFixed(0)} kW`;
    c.ef.textContent = `${sim.eff}`;
  },
});

CHAPTERS.push({
  title: '传热参数联动（简化 NTU 法）',
  cam: { pos: [2.2, 3.6, 3.6], tgt: [0, 2.2, -0.4] },
  lesson: `<p>换热器工况计算（简化 NTU-有效度法）：</p>
<ul><li><b>传热系数 U</b>：新器约 850 W/m²K，随污垢增长下降</li>
<li><b>NTU = UA/Cmin</b>：传热单元数——面积与流量的博弈</li>
<li><b>Q = ε·Cmin·ΔTin</b>：有效度 ε 由流向与 NTU、热容比决定</li></ul>
<p>三个滑块实验：<span class="hl">加大冷水流量→热油出口降；污垢增长→U 下降出口升</span>。仪表盘四点温度实时联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '热油流量', min: 2, max: 6, step: 0.5, value: P.mh, unit: ' kg/s', fmt: (v) => v.toFixed(1), onInput: (v) => { P.mh = v; computeStates(); } }));
    c.appendChild(mkSlider({ label: '循环水流量', min: 3, max: 7, step: 0.5, value: P.mc, unit: ' kg/s', fmt: (v) => v.toFixed(1), onInput: (v) => { P.mc = v; computeStates(); } }));
    c.appendChild(mkSlider({ label: '污垢系数', min: 0, max: 0.5, step: 0.05, value: P.fouling, unit: ' m²K/kW', fmt: (v) => v.toFixed(2), onInput: (v) => { P.fouling = v; computeStates(); } }));
    c.appendChild(mkBtn('看仪表盘读数', () => { flyTo(VIEW_CAMS['panel-near'].pos, VIEW_CAMS['panel-near'].tgt); setPicked('panel'); }));
    c.appendChild(mkHint('冷水拉满+污垢清零=最佳工况；热油 6kg/s（超负荷）=冷却不足告警'));
  },
  hud(box) {
    const c = hudCard([
      ['传热系数 U', 'u', `${sim.u} W/m²K`],
      ['换热量 Q', 'q', `${(sim.q / 1000).toFixed(0)} kW`],
      ['热油出口', 'th', `${sim.thOut} °C`],
      ['水出口', 'tc', `${sim.tcOut} °C`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.u.innerHTML = `${sim.u} W/m²K${sim.u < 550 ? ' <span class="ev-bad">偏低</span>' : ''}`;
    c.q.textContent = `${(sim.q / 1000).toFixed(0)} kW`;
    c.th.innerHTML = `${sim.thOut} °C${sim.thOut > 55 ? ' <span class="ev-bad">超限</span>' : ''}`;
    c.tc.textContent = `${sim.tcOut} °C`;
  },
});

CHAPTERS.push({
  title: '污垢监测与开车顺序（分支）',
  cam: { pos: [3.8, 3.4, 6.0], tgt: [0, 2.2, -0.4] },
  lesson: `<p><b>污垢</b>是换热器性能的头号杀手：循环水侧结垢、油侧结焦都在管壁叠加热阻，U 一路下降——同样流量下热油出口温度越来越高，最终超工艺上限。</p>
<p class="hl">开车顺序分支：先开冷流体建立水流 → 再缓慢开热油。顺序颠倒=管束骤热热应力+无冷却超温。</p>
<p>把污垢系数拉到 0.4 以上亲手复现「污垢告警」；按正确顺序开车。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按 ①先开冷流体（循环水泵+冷却水） → ②缓慢开热油 的顺序点；试试跳步看告警。');
    const steps = el('div', 'gj-steps');
    const mkStep = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => {
        startStep(key);
        if (key === 'cold' && sim.startSteps.cold) b.classList.add('done');
        if (key === 'hot' && sim.startSteps.hot) b.classList.add('done');
        cap.textContent = sim.alarm ? `⚠ ${sim.alarm}` : `开车进度：${sim.startSteps.cold ? '①冷流体已投用 ' : ''}${sim.startSteps.hot ? '②热油已引入' : '……'}`;
      });
      steps.appendChild(b);
      return b;
    };
    mkStep('① 先开冷流体（循环水泵+冷却水）', 'cold');
    mkStep('② 缓慢开热流体（热油引入）', 'hot');
    c.append(cap, steps);
    c.appendChild(mkSlider({ label: '污垢系数（复现工况）', min: 0, max: 0.5, step: 0.05, value: P.fouling, unit: ' m²K/kW', fmt: (v) => v.toFixed(2), onInput: (v) => { P.fouling = v; computeStates(); } }));
    c.appendChild(mkHint('污垢 ≥0.40 实时告警；开车顺序错误被拦截并说明后果'));
  },
  hud(box) {
    const c = hudCard([
      ['污垢状态', 'fg', sim.fouling ? '超标' : '正常'],
      ['开车进度', 'sd', sim.startSteps.hot ? '①②完成' : sim.startSteps.cold ? '①完成' : '未开始'],
      ['热油出口', 'th', `${sim.thOut} °C`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fg.innerHTML = sim.fouling ? '<span class="ev-bad">超标·需清洗</span>' : '<span class="ev-good">正常</span>';
    c.th.innerHTML = `${sim.thOut} °C${sim.thOut > 55 ? ' <span class="ev-bad">超限</span>' : ''}`;
  },
});

CHAPTERS.push({
  title: '循环水冷却器操作要点',
  cam: { pos: [5, 3.6, 7.4], tgt: [0.6, 2.2, -0.3] },
  lesson: `<p>循环水冷却器的日常操作与巡检：</p>
<ul><li><b>四点温度巡检</b>：热油进/出、水进/出——出口温度是换热器健康度的"体温计"</li>
<li><b>污垢监控</b>：同样流量下热油出口温度持续上涨 = 结垢趋势，安排化学清洗或机械清洗</li>
<li><b>水侧防结垢</b>：控制循环水浓缩倍数、加药阻垢；水温上限防碳酸钙析出</li>
<li><b>气蚀防护</b>：水泵吸入口维持正压，过滤器定期清理</li></ul>
<p class="hl">工艺参数调节缓慢进行：冷水流量骤变会引起热油出口温度大幅波动，扰动下游工艺。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '循环水流量（调节演示）', min: 3, max: 7, step: 0.5, value: P.mc, unit: ' kg/s', fmt: (v) => v.toFixed(1), onInput: (v) => { P.mc = v; computeStates(); } }));
    c.appendChild(mkHint('缓慢调节——观察热油出口温度跟随变化（每次 0.5 kg/s 步进）'));
  },
  hud(box) {
    const c = hudCard([
      ['水流量', 'mc', `${P.mc.toFixed(1)} kg/s`],
      ['热油出口', 'th', `${sim.thOut} °C`],
      ['水出口', 'tc', `${sim.tcOut} °C`],
      ['工况判定', 'ok', sim.thOut > 55 ? '超温' : '正常'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ok.innerHTML = sim.thOut > 55 ? '<span class="ev-bad">超温·需干预</span>' : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [6.4, 4.4, 11], tgt: [0, 2.4, 0] },
  lesson: `<p>化工总控工操作要点（对应标准「生产操作/故障判断」要求）：</p>
<div class="gj-safe">
<div>开车顺序：<b>先冷后热</b>，防热冲击与超温</div>
<div>工艺参数调节<b>缓慢进行</b>，防止温度大幅波动</div>
<div>巡回检查<b>四点温度+渗漏+振动</b></div>
<div>污垢增长趋势<b>记录出口温度</b>，及时安排清洗</div>
<div>壳程超压<b>先查水侧堵塞</b>，必要时停车</div>
<div>循环水泵<b>启动前灌泵排气</b>，防空转气蚀</div>
<div>蒸汽/油品阀门<b>缓开缓关</b>防水击与静电</div>
<div>停车按操作法<b>先停热流体、后停冷流体</b></div>
<div>清洗作业<b>隔离置换合格</b>后方可打开封头</div>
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
  Object.assign(P, { mh: 4.0, mc: 5.0, fouling: 0.1, flow: 'counter' });
  sim.startSteps = { cold: false, hot: false };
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
    const key = 'edulab-gjhex-acc-' + acc.dataset.acc;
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
    if (i === 3) { P.fouling = 0.35; }   // 参数章：污垢偏高可见
    if (i === 4) {                        // 污垢/开车章：①完成+污垢超标定格
      P.fouling = 0.42;
      sim.startSteps.cold = true;
    }
    if (i === 2) { P.flow = 'counter'; }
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

window.__gjHeatExchanger = {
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
      mh: P.mh, mc: P.mc, fouling: P.fouling, flow: P.flow,
      thOut: sim.thOut, tcOut: sim.tcOut, q: sim.q, lmtd: sim.lmtd, u: sim.u, eff: sim.eff,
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
  window.__gjHeatExchanger.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-distillation] boot failed:', err);
}
