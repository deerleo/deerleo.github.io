/* EduLab · 工匠学院 lab-gj-centrifugal-pump.js — 离心泵操作三维互动实训（化工总控工方向·泵站工况情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由列管式换热器版复制改编（GJ-05 批）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人社厅发〔2019〕107 号）。
     依据引用口径：只标注标准名称与编码，不编造条目号；术语（蜗壳/叶轮/灌泵/汽蚀/
     扬程/流量/吸入真空度/止回阀/性能曲线）与通用化工原理/泵教材一致。
   教学核心：离心泵站剖视（蜗壳+叶轮旋转+吸入管+排出管+止回阀+流量计）——
     转速/出口阀开度双滑块 → 流量与扬程读数联动（H-Q 曲线实时打点）；
     汽蚀演示（吸入真空度过高 → 叶轮气泡产生塌缩动画+性能衰减）；
     先开机后灌泵分支（汽蚀告警，双向断言：先灌泵正常/后灌泵汽蚀）。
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
const SPEC = {
  speedMax: 2900,      // 额定转速 rpm
  flowMax: 12.5,       // 额定流量 m³/h（全速全开阀）
  headMax: 32,         // 零流量扬程 m（全速）
  vacLimit: 0.075,     // 汽蚀阈值：吸入真空度 MPa（约 NPSH 不足线）
};

// 用户参数：热流体流量 / 冷流体流量 / 污垢系数 / 流向（counter 逆流 parallel 并流）
const P = { speed: 1450, valve: 60 };   // 泵转速 rpm（0~2900）/ 出口阀开度 %（0~100）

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
  { key: 'shell', name: '泵蜗壳（剖视）', anchor: [1.3, 3.0, 0.4], desc: '蜗形泵壳：收集叶轮甩出的液体，流道渐扩把动能转换成压力能——剖视开口可见叶轮与液流色带。' },
  { key: 'impeller', name: '叶轮（6 后弯叶片）', anchor: [-0.9, 2.2, -0.4], desc: '泵的做功部件：旋转把机械能传给液体（离心力甩出）；汽蚀最先发生在叶轮入口低压区。' },
  { key: 'baffle', name: '泵体剖视支架', anchor: [1.35, 2.6, 0.1], desc: '泵体支承与剖视示意结构。' },
  { key: 'head', name: '吸入端盖', anchor: [-2.4, 2.2, -0.4], desc: '吸入侧端盖：液体轴向进入叶轮入口——汽蚀监测重点部位。' },
  { key: 'tubesheet', name: '排出端盖', anchor: [2.15, 2.2, -0.4], desc: '排出侧端盖：液体从蜗壳出口切向排出进入排出管。' },
  { key: 'hotline', name: '排出管线+止回阀', anchor: [2.9, 1.9, -0.4], desc: '排出管+止回阀：停泵自动关闭防倒流冲击叶轮反转（水锤保护）。' },
  { key: 'coldline', name: '吸入管线（蓝）', anchor: [2.9, 1.4, 0.5], desc: '吸入管从水箱到泵入口：缩短/增大管径可降低吸入真空度防汽蚀。' },
  { key: 'motor', name: '驱动电机', anchor: [3.3, 1.0, 0.9], desc: '泵的动力：转速决定 H-Q 曲线高度（相似定律 Q∝n、H∝n²）。' },
  { key: 'tank', name: '吸入水箱', anchor: [-4.6, 0.9, 0.9], desc: '吸入侧水源：液位必须高于吸入管口——吸空即汽蚀。' },
  { key: 'panel', name: '仪表盘（H-Q 打点）', anchor: [1.6, 1.1, 1.4], desc: 'H-Q 性能曲线实时打点：绿色=当前工况点，黄色=调节轨迹，红点=汽蚀工况。' },
  { key: 'platform', name: '操作平台与护栏', anchor: [-4.2, 2.6, 1.6], desc: '巡检平台：定期巡检轴承温度/振动/渗漏。' },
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
let impellerGroup, cavBubbleMesh, cavBubbles = [];   // 叶轮组/汽蚀气泡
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

  // 叶轮组（蜗壳内：后盘+6 后弯叶片+轮毂轴心，运行时旋转；part-impeller）
  impellerGroup = new THREE.Group();
  impellerGroup.name = 'part-impeller';
  const IX = HEX.x + HEX.len * 0.18;   // 叶轮在蜗壳偏吸入端
  impellerGroup.add(mesh(cyl(0.2, 0.2, 0.05, 30), stdMat(0x3e5878, 0.35, 0.7), { p: [0, 0, 0], r: [Math.PI / 2, 0, 0], cast: true }));
  const blades = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    blades.push([box(0.05, 0.17, 0.15), Math.sin(a) * 0.115, Math.cos(a) * 0.115, 0, 0, -a, 0]);
  }
  impellerGroup.add(bakedMesh(blades, stdMat(0x5a7ea6, 0.35, 0.7)));
  impellerGroup.add(mesh(cyl(0.05, 0.05, 0.3, 14), stdMat(0xb9c1c7, 0.35, 0.85), { p: [0, 0, 0], r: [Math.PI / 2, 0, 0] }));
  impellerGroup.position.set(IX, HEX.y, HEX.z);
  impellerGroup.rotation.y = Math.PI / 2;
  machine.add(impellerGroup);
  // 泵轴（穿过蜗壳到电机端）
  machine.add(mesh(cyl(0.045, 0.045, HEX.len * 0.7, 12), stdMat(0xb9c1c7, 0.35, 0.85), { p: [IX + HEX.len * 0.28, HEX.y, HEX.z], r: [0, 0, Math.PI / 2], cast: true }));

  // 折流板（4 块圆缺板，part-baffle）
  const bg = partGroup('baffle');
  BAFFLE_X.forEach((bx) => {
    const d = mesh(new THREE.CircleGeometry(HEX.r - 0.03, 28, 0, Math.PI * 1.25), CM.tray(), { p: [HEX.x + bx, HEX.y, HEX.z], r: [Math.PI / 2, 0, 0.4] });
    d.material.side = THREE.DoubleSide;
    bg.add(d);
  });
  machine.add(bg);

  /* 沿程色带：蜗壳内水流 5 段（吸入端→排出端，运行态流动；汽蚀时白泡化） */
  const segN = 5, segLen = (HEX.len - 0.5) / segN;
  for (let i = 0; i < segN; i++) {
    const sx = HEX.x - (HEX.len - 0.5) / 2 + segLen * (i + 0.5);
    const hotSeg = mesh(cyl(HEX.r - 0.07, HEX.r - 0.07, segLen * 0.92, 24, true), new THREE.MeshBasicMaterial({ color: 0xd9553a, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }), { p: [sx, HEX.y + 0.02, HEX.z], r: [0, 0, Math.PI / 2] });
    hotSeg.name = 'band-hot-' + i;
    machine.add(hotSeg);
    bandHot.push(hotSeg);
    const coldSeg = mesh(cyl(0.09, 0.09, segLen * 0.92, 12), new THREE.MeshBasicMaterial({ color: 0x3a72b8, transparent: true, opacity: 0.85 }), { p: [sx, HEX.y - 0.12, HEX.z + 0.08], r: [0, 0, Math.PI / 2] });
    coldSeg.name = 'band-cold-' + i;
    coldSeg.visible = false;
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
  // 吸入/排出管线两根（水侧接口示意布线）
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

  // 驱动电机（联轴器端，原泵位复用）
  const pg = partGroup('motor');
  pg.add(mesh(box(1.0, 0.12, 0.5), CM.steel(), { p: [3.3, 0.56, 0.9] }));
  pg.add(mesh(cyl(0.26, 0.26, 0.6, 20), CM.motor(), { r: [0, 0, Math.PI / 2], p: [3.65, 0.85, 0.9], cast: true }));
  pg.add(mesh(cyl(0.14, 0.14, 0.2, 14), stdMat(0xb9c1c7, 0.35, 0.85), { p: [3.35, 0.85, 0.9], r: [0, 0, Math.PI / 2] }));
  machine.add(pg);

  // 汽蚀气泡群（叶轮入口侧，InstancedMesh 汽蚀时脉冲闪烁）
  cavBubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xdfeaf2, transparent: true, opacity: 0.85 }), 16);
  cavBubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cavBubbleMesh.frustumCulled = false;
  cavBubbleMesh.visible = false;
  for (let i = 0; i < 16; i++) cavBubbles.push({ x: (Math.random() - 0.5) * 0.5, y: (Math.random() - 0.5) * 0.34, z: (Math.random() - 0.5) * 0.34, ph: Math.random() * Math.PI * 2 });
  machine.add(cavBubbleMesh);

  // 吸水箱（吸入管来源：水槽+液位）
  const tk = partGroup('tank');
  tk.add(bakedMesh([
    [box(1.6, 1.0, 1.1), -4.6, 0.7, 0.9],
  ], CM.vessel()));
  tk.add(bakedMesh([
    [box(1.5, 0.06, 1.0), -4.6, 1.08, 0.9],
  ], new THREE.MeshStandardMaterial({ color: 0x2e6fae, transparent: true, opacity: 0.6 })));
  machine.add(tk);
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
  // H-Q 曲线（额定转速下抛物线 + 管路阻力线示意）
  c.strokeStyle = '#3d5a78'; c.lineWidth = 1.2;
  c.beginPath();
  for (let q = 0; q <= 13; q += 0.4) {
    const h = SPEC.headMax - 0.16 * q * q;
    const px = 16 + (q / (SPEC.flowMax * 1.05)) * 224;
    const py = 82 - (h / (SPEC.headMax * 1.08)) * 70;
    if (q === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.stroke();
  // 打点轨迹
  c.fillStyle = '#ffd479';
  for (const [px, py] of sim.hqPts) { c.beginPath(); c.arc(px, py, 2.2, 0, Math.PI * 2); c.fill(); }
  // 当前工况点
  if (sim.running) {
    const px = 16 + (sim.flow / (SPEC.flowMax * 1.05)) * 224;
    const py = 82 - (sim.head / (SPEC.headMax * 1.08)) * 70;
    c.fillStyle = sim.cavitate ? '#f07a6a' : '#7ee08a';
    c.beginPath(); c.arc(px, py, 3.4, 0, Math.PI * 2); c.fill();
  }
  // 读数
  c.fillStyle = '#7ee08a';
  c.font = '13px ui-monospace, monospace';
  c.fillText(`Q ${sim.flow.toFixed(1)} m³/h`, 8, 14);
  c.fillStyle = '#79c8f0';
  c.fillText(`H ${sim.head.toFixed(1)} m`, 110, 14);
  c.fillStyle = sim.cavitate ? '#f07a6a' : '#8898a8';
  c.fillText(sim.cavitate ? '汽蚀!' : `${sim.eff}%`, 200, 14);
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
  running: false,          // 泵运行（叶轮旋转）
  primed: false,           // 已灌泵（泵腔充水排气）
  cavitate: false,         // 汽蚀中（气泡产生塌缩）
  flow: 0, head: 0,        // 工况：流量 m³/h / 扬程 m
  vac: 0,                  // 吸入真空度 MPa
  eff: 0,                  // 泵效率 %
  cavT: 0,                 // 汽蚀计时（衰减系数）
  hqPts: [],               // H-Q 打点（画布坐标）
  alarm: null,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { sim.alarm = null; }

/* 简化 NTU-ε 法（教学稳态模型）：
   U = 1/(1/uClean + Rf)；C_hot=mh·cp、C_cold=mc·cp；Cr=Cmin/Cmax；
   逆流 ε=(1-e^-NTU(1-Cr))/(1-Cr·e^-NTU(1-Cr))；并流 ε=(1-e^-NTU(1+Cr))/(1+Cr)；
   Q=ε·Cmin·ΔTin；Th_out=ThIn−Q/Ch；Tc_out=TcIn+Q/Cc；LMTD=(ΔT₁−ΔT₂)/ln(ΔT₁/ΔT₂) */
/* 离心泵动态模型（每帧）：
   流量 Q = 额定流量 × (转速比) × (阀开度比^0.8)，汽蚀衰减 ×(1−0.35·cav)；
   扬程 H = 零流量扬程 × 转速比² − 管路阻力项；吸入真空度 = 基础 + 流量项，汽蚀时骤增；
   汽蚀判定：未灌泵运行，或吸入真空度 > 阈值 → 气泡产生塌缩+性能衰减+告警；
   H-Q 打点：把当前 (Q, H) 记入画布坐标（每 2s 一点）。 */
function stepPump(dt) {
  const spd = P.speed / SPEC.speedMax;
  const cavK = sim.cavitate ? 0.65 : 1;
  sim.flow = sim.running ? +(SPEC.flowMax * spd * Math.pow(Math.max(P.valve, 0) / 100, 0.8) * cavK).toFixed(2) : 0;
  sim.head = sim.running ? +(SPEC.headMax * spd * spd - 0.06 * sim.flow * sim.flow / Math.max(spd, 0.2)).toFixed(1) : 0;
  if (sim.head < 0) sim.head = 0;
  sim.vac = sim.running ? +(0.02 + sim.flow / SPEC.flowMax * 0.05 + (sim.cavitate ? 0.045 : 0)).toFixed(3) : 0;
  sim.eff = sim.running ? Math.round(Math.min(78, 62 * spd * (0.4 + 0.6 * Math.pow(Math.max(P.valve, 0) / 100, 0.5)) * cavK)) : 0;
  // 汽蚀判定（双向核心分支）：未灌泵运行 / 真空度超限
  const cavNow = sim.running && (!sim.primed || sim.vac > SPEC.vacLimit);
  if (cavNow && !sim.cavitate) {
    sim.cavitate = true;
    sim.cavT = 0;
    setAlarm(!sim.primed
      ? '汽蚀告警：泵未灌泵就启动——叶轮在空气中空转，液体的汽化压力骤降，气泡在叶轮入口大量产生并塌缩！先停泵灌泵排气'
      : `汽蚀告警：吸入真空度 ${sim.vac.toFixed(3)} MPa 超过阈值 ${SPEC.vacLimit.toFixed(3)} MPa（NPSH 不足）——气泡在叶轮入口产生并塌缩，流量扬程骤降`);
  }
  if (!cavNow && sim.cavitate) {
    sim.cavitate = false;
    clearAlarm();
    toast('汽蚀消失：气泡塌缩停止，性能恢复——检查灌泵与吸入管路', 'ok', 3200);
  }
  if (sim.cavitate) sim.cavT += dt;
  // H-Q 打点（每 2s 一点，最多 14 点环形覆盖）
  if (sim.running) {
    sim._ptT = (sim._ptT || 0) + dt;
    if (sim._ptT > 2) {
      sim._ptT = 0;
      const px = 16 + (sim.flow / (SPEC.flowMax * 1.05)) * 224;
      const py = 82 - (sim.head / (SPEC.headMax * 1.08)) * 70;
      sim.hqPts.push([px, py]);
      if (sim.hqPts.length > 14) sim.hqPts.shift();
    }
  }
  applyPumpVisual(dt);
  drawPanel();
}
function applyPumpVisual(dt) {
  // 叶轮旋转
  if (impellerGroup && sim.running) {
    impellerGroup.rotation.x += P.speed / SPEC.speedMax * dt * 9;
  }
  // 汽蚀气泡：产生塌缩脉冲
  if (cavBubbleMesh) {
    cavBubbleMesh.visible = sim.cavitate;
    if (sim.cavitate) {
      const dummy = new THREE.Object3D();
      const IX = HEX.x + HEX.len * 0.18;
      for (let i = 0; i < cavBubbles.length; i++) {
        const b = cavBubbles[i];
        const ph = Math.sin(sim.cavT * 18 + b.ph);
        dummy.position.set(IX - 0.28 + b.x * (0.7 + 0.3 * Math.abs(ph)), HEX.y + b.y * 0.8, HEX.z + b.z * 0.8);
        dummy.scale.setScalar(Math.max(0.15, 0.5 + ph * 0.55));
        dummy.updateMatrix();
        cavBubbleMesh.setMatrixAt(i, dummy.matrix);
      }
      cavBubbleMesh.instanceMatrix.needsUpdate = true;
    }
  }
  // 色带：运行态流动蓝，汽蚀时白泡化（变白+抖动 opacity）
  bandHot.forEach((m, i) => {
    if (sim.cavitate) {
      m.material.color.setHex(0xcfe4ee);
      m.material.opacity = 0.4 + Math.random() * 0.25;
    } else {
      const t = i / (bandHot.length - 1);
      m.material.color.setHex(0x3a72b8);
      m.material.opacity = sim.running ? 0.34 - t * 0.06 : 0.1;
    }
  });
}
/* 灌泵 / 启停（双向核心分支） */
function prime() {
  if (sim.primed) { toast('泵腔已灌满水'); return; }
  if (sim.running) { setAlarm('运行中不能灌泵——先停泵，再打开排气阀与灌水阀灌泵'); return; }
  sim.primed = true;
  clearAlarm();
  toast('灌泵完成：泵腔充满水、气体排净——可以启动', 'ok', 3400);
}
function toggleRun() {
  if (sim.running) {
    sim.running = false;
    sim.cavitate = false;
    toast('停泵：出口阀缓慢关闭后断电，防的水锤', 'ok');
    return;
  }
  if (!sim.primed) {
    sim.running = true;
    setAlarm('先开机后灌泵！叶轮空转把泵腔残余液体搅成气液两相——吸入真空度骤增，汽蚀开始（气泡产生→塌缩→性能衰减）');
    return;
  }
  sim.running = true;
  clearAlarm();
  toast(`启泵：出口阀缓慢开启至 ${P.valve.toFixed(0)}%——看流量/扬程沿 H-Q 曲线移动到工况点`, 'ok', 3600);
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
    b.x += b.v * dt;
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
  const speed = 0.06 + P.speed / 1400;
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
  'tubes-near': { pos: [2.1, 3.3, 2.3], tgt: [0.79, 2.2, -0.4] },
  'slider-near': { pos: [-3.2, 2.8, 4.6], tgt: [-4.6, 0.9, 0.9] },
  'motor-near': { pos: [5.4, 2.4, 3.4], tgt: [3.65, 0.85, 0.9] },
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
  { q: '离心泵启动前必须「灌泵」，目的是？', opts: ['让泵腔充满水排出气体，否则叶轮空转吸不上液', '让电机预热', '清洗泵内部', '润滑轴承'], correct: 0, why: '离心泵靠叶轮旋转带动液体产生离心力：泵腔有气时气体密度小、离心力不足以把液体吸上来——空转吸不上液还伴随汽蚀（本页「先开机后灌泵」分支演示）。' },
  { q: '泵运行中发生「汽蚀」的直接原因是？', opts: ['叶轮入口局部压力低于液体饱和蒸汽压，气泡产生并塌缩', '出口压力太高', '电机转速太高', '液体温度太低'], correct: 0, why: '吸入真空度过高（NPSH 不足）时叶轮入口局部压力低于饱和蒸汽压——液体汽化成气泡，被叶轮高压侧压碎塌缩产生高频冲击——噪声振动+流量扬程骤降+叶轮点蚀。' },
  { q: '转速升高时，离心泵的扬程如何变化？', opts: ['按转速比的平方增大（H∝n²）', '线性减小', '不变', '随机波动'], correct: 0, why: '相似定律：流量∝n、扬程∝n²、功率∝n³——本页拉转速滑块，看 H-Q 曲线整体上抬、工况点沿管路阻力线上移。' },
  { q: '出口阀开度关小，泵的工况点如何移动？', opts: ['沿 H-Q 曲线向左上方移动（流量减、扬程升）', '向右下移动', '曲线本身变形', '不移动'], correct: 0, why: '关小阀=管路阻力增大：工况点沿泵的 H-Q 曲线向小流量高扬程方向移动——本页第 4 章打点轨迹可以直观看到（注意长时间小流量运行泵会发热）。' },
  { q: '排出管路上装「止回阀」的作用是？', opts: ['停泵时防止液体倒流冲击叶轮反转', '调节流量大小', '过滤杂质', '提高扬程'], correct: 0, why: '突然停泵时排出侧液体倒流会让叶轮反转（水锤风险）；止回阀自动关闭阻断倒流——是泵站标配保护件。' },
  { q: '减轻汽蚀最有效的措施是？', opts: ['降低吸入真空度：缩短吸入管/增大管径/降低安装高度', '把出口阀开到最大', '提高液体温度', '降低电机转速到零'], correct: 0, why: '汽蚀根源是吸入侧压头不足：降低安装高度、缩短吸入管路、增大管径、必要时降低转速——都为提高有效汽蚀余量 NPSHa（本页灵敏度在滑块上可体会）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '灌泵顺序、汽蚀防治、H-Q 曲线都过关，可以独立开泵了。' : '回看第 3/5 章：先灌泵后开机与汽蚀防护是泵站的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·离心泵站情境） ============================== */

CHAPTERS.push({
  title: '离心泵结构与原理',
  cam: { pos: [1.2, 4.3, 6.8], tgt: [0.2, 2.6, -0.4] },
  lesson: `<p>离心泵三大件：<b>蜗壳</b>（收集液体并转换动能为压力能）、<b>叶轮</b>（6 片后弯叶片，旋转做功）、<b>轴与联轴器</b>（电机传力）。</p>
<ul><li><b>工作原理</b>：叶轮旋转→液体受离心力甩向蜗壳→动能转压力能→排出；叶轮入口形成低压把液体吸进来</li>
<li><b>两个条件</b>：泵腔必须充满液体（灌泵）、吸入侧压力必须高于饱和蒸汽压（不汽蚀）</li></ul>
<p class="hl">剖视可见叶轮——启动后它会转起来，看叶片旋转方向与液流走向。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认蜗壳/叶轮/吸入管/排出管/止回阀/电机，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['泵状态', 'rs', sim.running ? '运行' : '停'],
      ['灌泵', 'pm', sim.primed ? '已灌' : '未灌'],
      ['流量', 'fl', `${sim.flow.toFixed(1)} m³/h`],
      ['扬程', 'hd', `${sim.head.toFixed(1)} m`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rs.innerHTML = sim.running ? '<span class="ev-good">运行</span>' : '停';
    c.pm.innerHTML = sim.primed ? '<span class="ev-good">已灌泵</span>' : '<span class="ev-bad">未灌泵</span>';
    c.fl.textContent = `${sim.flow.toFixed(1)} m³/h`;
    c.hd.textContent = `${sim.head.toFixed(1)} m`;
  },
});

CHAPTERS.push({
  title: '泵站附件与仪表',
  cam: { pos: [2.6, 3.8, 5.4], tgt: [1.0, 2.4, 0] },
  lesson: `<p>泵站四件套：</p>
<ul><li><b>止回阀</b>（排出管）：停泵防倒流冲击叶轮反转</li>
<li><b>流量计</b>：就地指示瞬时流量</li>
<li><b>灌泵系统</b>：排气阀+灌水阀——启动前泵腔充水排气</li>
<li><b>吸入水箱</b>：液位必须高于吸入管口，否则吸空</li></ul>
<p>仪表盘：<span class="hl">H-Q 曲线实时打点</span>——横轴流量、纵轴扬程，绿色点是当前工况点，黄色是历史轨迹。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看仪表盘 H-Q 打点', () => { flyTo(VIEW_CAMS['panel-near'].pos, VIEW_CAMS['panel-near'].tgt); setPicked('panel'); }));
    c.appendChild(mkBtn('看吸入水箱', () => { flyTo([-4.4, 2.6, 5.2], [-4.6, 0.9, 0.9]); setPicked('tank'); }));
    c.appendChild(mkBtn('看止回阀与排出管', () => { flyTo([4.2, 3.2, 4.4], [2.6, 2.0, 0.3]); setPicked('hotline'); }));
  },
  hud(box) {
    const c = hudCard([
      ['吸入真空度', 'vc', `${sim.vac.toFixed(3)} MPa`],
      ['泵效率', 'ef', `${sim.eff} %`],
      ['出口阀', 'vv', `${P.valve.toFixed(0)} %`],
      ['汽蚀', 'cv', sim.cavitate ? '汽蚀中' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.vc.innerHTML = sim.vac > SPEC.vacLimit ? `<span class="ev-bad">${sim.vac.toFixed(3)} MPa 超限</span>` : `${sim.vac.toFixed(3)} MPa`;
    c.ef.textContent = `${sim.eff} %`;
    c.vv.textContent = `${P.valve.toFixed(0)} %`;
    c.cv.innerHTML = sim.cavitate ? '<span class="ev-bad">汽蚀中</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '启动操作与灌泵（分支）',
  cam: { pos: [-3.4, 3.6, 5.0], tgt: [-0.6, 2.4, 0] },
  lesson: `<p><b>正确启动顺序</b>：①灌泵（开排气阀+灌水阀，泵腔充满水排气）→ ②确认出口阀关闭或微开 → ③合闸启泵 → ④缓慢开出口阀到工况点。</p>
<p class="hl"><b>先开机后灌泵 = 汽蚀事故</b>：叶轮在空气中空转，吸入真空度骤增——气泡在叶轮入口产生塌缩（性能衰减、噪声振动）。</p>
<p>分支练习：直接点「启泵」（未灌泵）→ 看汽蚀告警与气泡；停泵 → 灌泵 → 重新启泵 → 正常运行。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '待机：先灌泵再启动。');
    cap.id = 'gjPmCap';
    const chips = mkChips([['ok', '规范流程（先灌泵）'], ['demo', '错误演示（不灌泵直接启）']], 'ok', (k) => {
      const cap2 = $('gjPmCap');
      if (cap2) cap2.innerHTML = k === 'ok'
        ? '规范流程：①灌泵 ②启泵 ③开阀。'
        : '<b style="color:#c94b62">错误演示：跳过灌泵直接启泵——叶轮空转诱发汽蚀！</b>';
    });
    chips.id = 'gjPmChips';
    c.append(cap, chips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('💧 灌泵', () => prime(), true),
      mkBtn('▶ 启泵', () => toggleRun()),
      mkBtn('■ 停泵', () => toggleRun()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('先「灌泵」再「启泵」正常；切错误演示直接「启泵」看汽蚀告警与气泡动画'));
  },
  hud(box) {
    const c = hudCard([
      ['灌泵', 'pm', sim.primed ? '已灌' : '未灌'],
      ['泵状态', 'rs', sim.running ? '运行' : '停'],
      ['汽蚀', 'cv', sim.cavitate ? '汽蚀中' : '无'],
      ['吸入真空', 'vc', `${sim.vac.toFixed(3)} MPa`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pm.innerHTML = sim.primed ? '<span class="ev-good">已灌泵</span>' : '<span class="ev-bad">未灌泵</span>';
    c.rs.innerHTML = sim.running ? '<span class="ev-good">运行</span>' : '停';
    c.cv.innerHTML = sim.cavitate ? '<span class="ev-bad">汽蚀中（气泡塌缩）</span>' : '<span class="ev-good">无</span>';
    c.vc.innerHTML = sim.vac > SPEC.vacLimit ? `<span class="ev-bad">${sim.vac.toFixed(3)} MPa</span>` : `${sim.vac.toFixed(3)} MPa`;
  },
});

CHAPTERS.push({
  title: '性能曲线与工况调节（核心）',
  cam: { pos: [1.8, 3.6, 4.6], tgt: [1.6, 1.9, 1.3] },
  lesson: `<p><b>H-Q 性能曲线</b>：离心泵扬程随流量增大而下降（零流量扬程最高 ${SPEC.headMax.toFixed(0)} m）。工况点 = 泵曲线 ∩ 管路阻力曲线。</p>
<ul><li><b>转速升高</b>：相似定律 Q∝n、H∝n²——曲线整体上抬</li>
<li><b>出口阀关小</b>：管路阻力变大——工况点沿泵曲线向左上移（小流量高扬程）</li></ul>
<p>双滑块实验：<span class="hl">拉转速/阀开度，仪表盘绿色工况点沿曲线移动，黄色轨迹记录打点历史</span>。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '泵转速', min: 0, max: 2900, step: 100, value: P.speed, unit: ' rpm', onInput: (v) => { P.speed = v; } }));
    c.appendChild(mkSlider({ label: '出口阀开度', min: 0, max: 100, step: 5, value: P.valve, unit: ' %', onInput: (v) => { P.valve = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('💧 灌泵', () => prime()),
      mkBtn('▶ 启泵', () => toggleRun(), true),
      mkBtn('■ 停泵', () => toggleRun()),
      mkBtn('工况 2900/80', () => { P.speed = 2900; P.valve = 80; }),
      mkBtn('工况 1450/60', () => { P.speed = 1450; P.valve = 60; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('启泵后调双滑块——工况点沿曲线移动，打点轨迹记录你的调节过程'));
  },
  hud(box) {
    const c = hudCard([
      ['流量', 'fl', `${sim.flow.toFixed(1)} m³/h`],
      ['扬程', 'hd', `${sim.head.toFixed(1)} m`],
      ['转速/阀', 'sv', `${P.speed.toFixed(0)}/${P.valve.toFixed(0)}`],
      ['效率', 'ef', `${sim.eff} %`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fl.textContent = `${sim.flow.toFixed(1)} m³/h`;
    c.hd.textContent = `${sim.head.toFixed(1)} m`;
    c.sv.textContent = `${P.speed.toFixed(0)}/${P.valve.toFixed(0)}`;
    c.ef.textContent = `${sim.eff} %`;
  },
});

CHAPTERS.push({
  title: '汽蚀现象与防护',
  cam: { pos: [-1.4, 4.0, 4.2], tgt: [-0.6, 2.2, -0.3] },
  lesson: `<p><b>汽蚀机理</b>：叶轮入口局部压力 < 液体饱和蒸汽压 → 液体汽化成气泡 → 气泡随液流到高压区被压碎塌缩 → 高频水锤冲击。</p>
<p>三征兆：<span class="hl">噪声像爆豆、泵体振动、流量扬程骤降（性能衰减）</span>——长期汽蚀叶轮呈蜂窝状点蚀。</p>
<p>防护：降低安装高度、缩短吸入管、增大管径、控制吸入真空度 < ${SPEC.vacLimit.toFixed(3)} MPa（NPSHa > NPSHr + 裕量）。</p>`,
  mount(c) {
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('💧 灌泵', () => prime()),
      mkBtn('▶ 启泵', () => toggleRun()),
      mkBtn('■ 停泵', () => toggleRun()),
      mkBtn('关小吸入阀模拟汽蚀', () => { P.speed = 2900; P.valve = 95; toast('演示工况：全速近全开——吸入真空度逼近阈值，观察气泡'); }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('看叶轮入口白色气泡产生→塌缩脉冲动画与面板性能衰减'));
  },
  hud(box) {
    const c = hudCard([
      ['吸入真空', 'vc', `${sim.vac.toFixed(3)} MPa`],
      ['阈值', 'vl', `${SPEC.vacLimit.toFixed(3)} MPa`],
      ['汽蚀', 'cv', sim.cavitate ? '汽蚀中' : '无'],
      ['流量', 'fl', `${sim.flow.toFixed(1)} m³/h`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.vc.innerHTML = sim.vac > SPEC.vacLimit ? `<span class="ev-bad">${sim.vac.toFixed(3)} MPa 超限</span>` : `${sim.vac.toFixed(3)} MPa`;
    c.vl.textContent = `${SPEC.vacLimit.toFixed(3)} MPa`;
    c.cv.innerHTML = sim.cavitate ? '<span class="ev-bad">汽蚀中</span>' : '<span class="ev-good">无</span>';
    c.fl.textContent = `${sim.flow.toFixed(1)} m³/h`;
  },
});

CHAPTERS.push({
  title: '汽蚀分支双向复现',
  cam: { pos: [-1.0, 3.6, 4.0], tgt: [-0.6, 2.3, -0.2] },
  lesson: `<p><b>双向复现</b>本页核心分支：</p>
<ul><li><b>触发</b>：未灌泵直接启泵——叶轮空转 → 吸入真空度骤增 → 汽蚀告警+气泡动画+性能衰减</li>
<li><b>恢复</b>：停泵 → 灌泵 → 重新启泵——气泡消失、性能恢复</li></ul>
<p class="hl">工程铁律：离心泵「先灌泵、后启动」；运行中发现汽蚀先降流量/降转速，再查吸入侧。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '待机：先灌泵，再启泵。');
    cap.id = 'gjCvCap';
    c.append(cap);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('▶ 直接启泵（错误演示）', () => toggleRun()),
      mkBtn('■ 停泵', () => toggleRun()),
      mkBtn('💧 灌泵', () => prime(), true),
      mkBtn('▶ 正常启泵', () => toggleRun()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('错误演示启泵 → 汽蚀；停泵 → 灌泵 → 正常启泵 → 恢复'));
  },
  hud(box) {
    const c = hudCard([
      ['灌泵', 'pm', sim.primed ? '已灌' : '未灌'],
      ['汽蚀', 'cv', sim.cavitate ? '汽蚀中' : '无'],
      ['流量', 'fl', `${sim.flow.toFixed(1)} m³/h`],
      ['告警', 'al', sim.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pm.innerHTML = sim.primed ? '<span class="ev-good">已灌泵</span>' : '<span class="ev-bad">未灌泵</span>';
    c.cv.innerHTML = sim.cavitate ? '<span class="ev-bad">汽蚀中</span>' : '<span class="ev-good">无</span>';
    c.fl.textContent = `${sim.flow.toFixed(1)} m³/h`;
    c.al.innerHTML = sim.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [3.0, 4.4, 8.0], tgt: [0.3, 2.4, 0] },
  lesson: `<p>泵站操作安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>启动前<b>先灌泵排气</b>，严禁空转</div>
<div>启泵<b>出口阀微开</b>，缓慢开到工况点</div>
<div>停泵<b>先关阀后断电</b>，防水锤</div>
<div>汽蚀征兆<b>立即降负荷</b>，查吸入侧</div>
<div>止回阀<b>定期试验</b>，防倒转</div>
<div>轴承温度/振动<b>巡检记录</b>，超限停泵</div>
<div>吸入水箱液位<b>保持高于管口</b>，防吸空</div>
<div>电机<b>防潮防水</b>，接地可靠</div>
<div>检修<b>断电挂牌</b>，泄压后拆泵</div>
<div>长时间小流量运行<b>防泵内升温</b>，装回流管</div>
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
  Object.assign(P, { speed: 1450, valve: 60 });
  sim.running = false; sim.primed = false; sim.cavitate = false;
  sim.flow = 0; sim.head = 0; sim.vac = 0; sim.eff = 0; sim.cavT = 0;
  sim.hqPts = [];
  clearAlarm();
  lastAlarmMsg = '';
  closeQuiz();
  stepPump(0.001);
  toast('已重置：停泵待机、未灌泵、参数复位', 'ok');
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
    const key = 'edulab-gjcp-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tubes-near', 'slider-near', 'motor-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { sim.primed = true; sim.running = true; }  // 操作章起：正常运行态
    if (i === 3) { P.speed = 2900; P.valve = 80; }           // 曲线章：高速大流量工况
    if (i === 5) {                                            // 汽蚀分支章：未灌泵汽蚀定格
      sim.primed = false; sim.running = true;
      setAlarm('先开机后灌泵！叶轮空转把泵腔残余液体搅成气液两相——吸入真空度骤增，汽蚀开始（气泡产生→塌缩→性能衰减）');
    }
    stepPump(0.05);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    stepPump(0.001);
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
  if (!STILL) { stepPump(dt); stepParticles(dt); }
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

window.__gjCentrifugalPump = {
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
  prime, toggleRun,
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      speed: P.speed, valve: P.valve,
      running: sim.running, primed: sim.primed, cavitate: sim.cavitate,
      flow: sim.flow, head: sim.head, vac: sim.vac, eff: sim.eff,
      alarm: sim.alarm,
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
  sim.running = false;
  stepPump(0.001);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjCentrifugalPump.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-distillation] boot failed:', err);
}
