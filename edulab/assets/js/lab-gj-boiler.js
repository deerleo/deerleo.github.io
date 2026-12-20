/* EduLab · 工匠学院 lab-gj-boiler.js — 燃气锅炉运行三维互动实训（化工总控工方向·工业蒸汽锅炉情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由列管式换热器版复制改编（GJ-05 批）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人社厅发〔2019〕107 号）。
     依据引用口径：只标注标准名称与编码，不编造条目号；术语（锅壳/炉膛/烟管束/汽包/
     水位计/安全阀/缺水联锁/蒸发量）与通用锅炉安全教材一致。
   教学核心：燃气锅炉剖视（锅壳+炉膛+烟管束+汽包+水位计+安全阀+燃烧器）——
     烟气沿程色带（橙→暗红）+ 锅壳内水位可视化（水位体+水位计玻璃管联动）；
     给水量/燃气量双滑块 → 水位动态平衡与汽压实时联动；
     缺水联锁分支（水位过低→自动切断燃烧，补水复位后重新点火，双向断言）；
     超压分支（安全阀起跳排汽）。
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
  levelLow: 0.18,      // 缺水联锁水位（低于此切断燃烧）
  levelLowRst: 0.24,   // 联锁复位水位（补水到此以上才允许重新点火）
  levelHigh: 0.85,     // 满水告警线
  pressMax: 0.82,      // 安全阀整定压力 MPa
  pressMin: 0.10,      // 熄火散热收敛压
};

// 用户参数：热流体流量 / 冷流体流量 / 污垢系数 / 流向（counter 逆流 parallel 并流）
const P = { feed: 55, gas: 60 };   // 给水量 %（0~100 ≈ L/min 当量）/ 燃气量 %（0~100）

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
  { key: 'shell', name: '锅壳（受压本体，剖视）', anchor: [1.3, 3.0, 0.4], desc: '锅炉受压本体：内装烟管束与水空间——下半是水、上半是汽空间，剖视开口可见烟管与水位体。' },
  { key: 'tubes', name: '烟管束', anchor: [0.5, 2.2, -0.4], desc: '烟气在管内流动放热给管外水——烟管是主要受热面，结垢/积灰会大幅降低传热。' },
  { key: 'baffle', name: '烟道挡板 ×4', anchor: [1.35, 2.6, 0.1], desc: '引导烟气折流冲刷烟管，延长停留时间提高传热；运行中按排烟温度调节开度。' },
  { key: 'head', name: '封头（两端）', anchor: [-2.4, 2.2, -0.4], desc: '锅壳两端封头：前封头接燃烧器与烟箱，后封头接烟道——检修时拆开可清灰查管。' },
  { key: 'tubesheet', name: '管板', anchor: [2.15, 2.2, -0.4], desc: '烟管两端固定板：管子胀接在管板上，是锅壳汽空间与烟道的分隔板。' },
  { key: 'hotline', name: '燃气管线', anchor: [-2.9, 1.9, -0.4], desc: '燃气经阀组送燃烧器：点火前必须检漏；燃气量决定炉膛热负荷与蒸发量。' },
  { key: 'coldline', name: '给水管线（蓝）', anchor: [2.9, 1.4, 0.5], desc: '给水（经水处理合格）由给水泵送入锅壳——给水量是水位调节的唯一手段。' },
  { key: 'pump', name: '给水泵', anchor: [-3.3, 1.0, 0.9], desc: '给水系统动力：按水位偏差启停/调速——备用泵定期切换试运行。' },
  { key: 'burner', name: '燃烧器', anchor: [-2.7, 2.2, -0.4], desc: '燃气与空气混合燃烧产生火焰：点火失败须通风后再点火，严禁多次直点。' },
  { key: 'drum', name: '汽包与水位计', anchor: [-1.3, 3.4, -0.4], desc: '汽包（汽水分离缓冲）+水位计玻璃管（直读水位）：水位低于最低安全线严禁点火。' },
  { key: 'safetyvalve', name: '安全阀', anchor: [0.6, 3.6, -0.4], desc: '超压最后防线：压力超过整定值自动起跳排汽，铅封完好、定期排汽试验。' },
  { key: 'water', name: '锅壳水空间', anchor: [0, 1.9, 0.3], desc: '蓝色半透明体即当前水位：受热面必须浸在水中——缺水联锁就是保这条水线。' },
  { key: 'panel', name: '仪表盘（LI/PI/FR）', anchor: [1.6, 1.1, 1.4], desc: '水位/汽压/蒸发量三读数：司炉每 15 分钟巡检记录一次。' },
  { key: 'platform', name: '操作平台与护栏', anchor: [-2.0, 3.3, 0.9], desc: '巡检平台：定期巡检水位计、查渗漏与振动。' },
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

  // 烟管束（7 根代表烟管：烟气在管内流动放热，剖视可见；part-tubes）
  const tg = partGroup('tubes');
  for (let i = 0; i < TUBE_N; i++) {
    const ang = -Math.PI / 3 + (i / (TUBE_N - 1)) * (Math.PI * 2 / 3);
    const ty = HEX.y + Math.sin(ang) * (HEX.r - 0.1);
    const tz = HEX.z + Math.cos(ang) * (HEX.r - 0.12);
    tg.add(mesh(cyl(0.055, 0.055, HEX.len - 0.3, 14), stdMat(0x4a6a8a, 0.45, 0.65), { p: [HEX.x, ty, tz], r: [0, 0, Math.PI / 2], cast: true }));
  }
  machine.add(tg);

  // 烟道挡板（4 块圆缺板：引导烟气折流冲刷烟管，part-baffle）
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
    coldSeg.visible = false;   // 汽水可视化改由锅壳水位体承担（band-cold 弃用保留数组）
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
  // 给水/排浊管线两根（锅炉水侧接口，示意布线）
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

  // 给水泵（给水动力，原循环水泵位复用）
  const pg = partGroup('pump');
  pg.add(mesh(box(1.0, 0.12, 0.5), CM.steel(), { p: [-3.5, 0.56, 0.9] }));
  pg.add(mesh(cyl(0.26, 0.26, 0.6, 20), CM.motor(), { r: [0, 0, Math.PI / 2], p: [-3.85, 0.85, 0.9], cast: true }));
  pg.add(mesh(cyl(0.18, 0.22, 0.3, 18), CM.pumpBody(), { r: [0, 0, Math.PI / 2], p: [-3.35, 0.85, 0.9], cast: true }));
  machine.add(pg);

  /* —— 锅炉附件（本变体新增） —— */
  // 燃烧器（-x 封头中心：喷嘴锥+燃气管接口）+ 火焰锥（点火后 visible）
  const brn = partGroup('burner');
  brn.add(bakedMesh([
    [cyl(0.16, 0.24, 0.5, 18), HEX.x - HEX.len / 2 - 0.45, HEX.y, HEX.z, 0, 0, Math.PI / 2],
    [box(0.3, 0.3, 0.3), HEX.x - HEX.len / 2 - 0.8, HEX.y, HEX.z],
  ], CM.vessel()));
  flameMesh = mesh(new THREE.ConeGeometry(0.24, 2.2, 14), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.92 }), { p: [HEX.x - HEX.len / 2 + 0.7, HEX.y, HEX.z], r: [0, 0, Math.PI / 2] });
  flameMesh.visible = false;
  brn.add(flameMesh);
  machine.add(brn);

  // 锅壳内水位体（半透明蓝，高度随水位；剖面开口可见）
  const waterGeo = new THREE.CylinderGeometry(HEX.r - 0.06, HEX.r - 0.06, HEX.len - 0.4, 32, 1, false, Math.PI / 6, (CUT_DEG / 360) * Math.PI * 2);
  waterGeo.translate(0, (HEX.r - 0.06) / 2, 0);  // 底对齐
  waterBodyMesh = mesh(waterGeo, new THREE.MeshStandardMaterial({ color: 0x2e6fae, transparent: true, opacity: 0.6, roughness: 0.15, side: THREE.DoubleSide, depthWrite: false }), { p: [HEX.x, HEX.y - HEX.r + 0.06, HEX.z], r: [0, 0, Math.PI / 2], scale: [1, 0.55, 1] });
  waterBodyMesh.name = 'part-water';
  machine.add(waterBodyMesh);

  // 汽包（锅壳上方横置小筒）+ 汽/水连通管
  const dg = partGroup('drum');
  dg.add(mesh(cyl(0.34, 0.34, 1.6, 26), CM.vessel(), { p: [HEX.x - 0.2, HEX.y + HEX.r + 0.5, HEX.z], r: [0, 0, Math.PI / 2], cast: true }));
  dg.add(bakedMesh([
    [cyl(0.28, 0.28, 0.1, 24), HEX.x - 1.0, HEX.y + HEX.r + 0.5, HEX.z, 0, 0, Math.PI / 2],
    [cyl(0.28, 0.28, 0.1, 24), HEX.x + 0.6, HEX.y + HEX.r + 0.5, HEX.z, 0, 0, Math.PI / 2],
    [cyl(0.09, 0.09, 0.55, 12), HEX.x + 0.4, HEX.y + HEX.r + 0.22, HEX.z],
    [cyl(0.09, 0.09, 0.5, 12), HEX.x - 0.8, HEX.y + HEX.r + 0.24, HEX.z],
  ], CM.steel()));
  // 水位计（汽包前端玻璃管+内部水柱，水柱 scaleY=水位）
  dg.add(bakedMesh([
    [box(0.16, 1.0, 0.1), HEX.x - 1.35, HEX.y + HEX.r + 0.5, HEX.z + 0.3],
  ], new THREE.MeshPhysicalMaterial({ color: 0xbfd8e4, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false })));
  gaugeLevelMesh = mesh(box(0.1, 0.9, 0.06), new THREE.MeshStandardMaterial({ color: 0x2e6fae, transparent: true, opacity: 0.8, roughness: 0.2 }), { p: [HEX.x - 1.35, HEX.y + HEX.r + 0.5 - 0.45 + 0.45 * 0.55, HEX.z + 0.3], scale: [1, 0.55, 1] });
  gaugeLevelMesh.material.userData.keepEmissive = true;
  dg.add(gaugeLevelMesh);
  // 安全阀（汽包顶：阀体+阀杆（起跳升起）+排汽短管）
  const sv = partGroup('safetyvalve');
  sv.add(bakedMesh([
    [cyl(0.1, 0.13, 0.2, 14), HEX.x + 0.6, HEX.y + HEX.r + 0.94, HEX.z],
    [cyl(0.05, 0.05, 0.6, 10), HEX.x + 0.6, HEX.y + HEX.r + 1.3, HEX.z, 0, 0, Math.PI / 2],
  ], CM.steel()));
  safetyRod = mesh(cyl(0.03, 0.03, 0.16, 8), CM.handwheel(), { p: [HEX.x + 0.6, HEX.y + HEX.r + 1.06, HEX.z] });
  sv.add(safetyRod);
  steamPuff = mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xeef2f5, transparent: true, opacity: 0 }), { p: [HEX.x + 1.05, HEX.y + HEX.r + 1.34, HEX.z] });
  sv.add(steamPuff);
  machine.add(dg);
  machine.add(sv);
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
  pg2.add(mesh(new THREE.TorusGeometry(0.85, 0.035, 8, 36), CM.steel(), { p: [-4.2, 2.6, HEX.z + 1.6], r: [Math.PI / 2, 0, 0] }));
  const deck = mesh(new THREE.RingGeometry(0.35, 1.1, 36, 1, Math.PI * 0.4, Math.PI * 1.2), stdMat(0x5a646c, 0.6, 0.4), { p: [-4.2, 2.58, HEX.z + 1.6], r: [-Math.PI / 2, 0, 0] });
  pg2.add(deck);
  const posts = [];
  for (let k = 0; k < 8; k++) {
    const a = Math.PI * 0.4 + (k / 7) * Math.PI * 1.2;
    posts.push([cyl(0.02, 0.02, 0.75, 8), -4.2 + Math.cos(a) * 1.04, 2.95, HEX.z + 1.6 + Math.sin(a) * 1.04]);
  }
  pg2.add(bakedMesh(posts, CM.rail()));
  machine.add(pg2);
}

function drawPanel() {
  const c = panelCanvas.getContext('2d');
  c.fillStyle = '#0e1a16';
  c.fillRect(0, 0, 256, 96);
  const lvlTxt = `${(sim.level * 100).toFixed(0)}%`;
  c.fillStyle = sim.level < SPEC.levelLow || sim.level > SPEC.levelHigh ? '#f07a6a' : '#7ee08a';
  c.font = '19px ui-monospace, monospace';
  c.fillText(`LI-101 水位 ${lvlTxt}`, 10, 34);
  c.fillStyle = sim.pressure > SPEC.pressMax * 0.92 ? '#f0b46a' : '#79c8f0';
  c.fillText(`PI-102 汽压 ${sim.pressure.toFixed(2)}MPa`, 10, 66);
  c.fillStyle = '#ffd479';
  c.font = '15px ui-monospace, monospace';
  c.fillText(`${sim.steamKgh}kg/h`, 182, 34);
  c.fillStyle = sim.flame ? '#7ee08a' : '#8898a8';
  c.fillText(sim.flame ? '燃烧中' : (sim.lowCut ? '联锁' : '停炉'), 186, 66);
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
  running: false,          // 燃烧运行（燃烧器火焰）
  level: 0.55,             // 锅壳/汽包水位 0~1
  pressure: 0.28,          // 汽包压力 MPa
  flame: false,            // 火焰可视
  lowCut: false,           // 缺水联锁已动作
  safety: false, blowT: 0, // 安全阀起跳与排汽计时
  steamKgh: 0,             // 蒸发量读数 kg/h
  smokeHue: 0,             // 烟气色带强度（0 灭火）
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
  sim.flame = sim.running && !sim.lowCut;
  const feedU = P.feed / 100 * 1.35;                      // 给水量（场景单位/s）
  const steamEvap = sim.flame ? P.gas / 100 * 1.5 : 0;    // 蒸发量
  sim.level += (feedU - steamEvap - 0.12) * dt * 0.02;
  sim.level = Math.max(0, Math.min(1, sim.level));
  const pTarget = sim.flame ? 0.22 + P.gas / 100 * 0.62 : SPEC.pressMin;
  const pRate = sim.safety ? 0.30 : 0.045;
  sim.pressure += (pTarget - sim.pressure) * Math.min(1, dt * pRate * 6);
  sim.steamKgh = Math.round(sim.flame ? P.gas * 28 : 0);
  // 缺水联锁（双向核心分支）
  if (sim.running && !sim.lowCut && sim.level < SPEC.levelLow) {
    sim.lowCut = true;
    sim.running = false;
    setAlarm(`缺水联锁动作！水位降至 ${(sim.level * 100).toFixed(0)}%（低于极限 ${(SPEC.levelLow * 100).toFixed(0)}%）——自动切断燃气供应，燃烧器灭火。严禁立即进水：先停炉检查，补水至 ${(SPEC.levelLowRst * 100).toFixed(0)}% 以上并经复位后才可重新点火`);
  }
  // 满水告警（不联锁）
  if (sim.level > SPEC.levelHigh && sim.flame) {
    setAlarmOnce(`满水告警：水位 ${(sim.level * 100).toFixed(0)}% 超过 ${(SPEC.levelHigh * 100).toFixed(0)}%——蒸汽大量带水，关小给水阀`);
  }
  // 超压安全阀
  if (!sim.safety && sim.pressure > SPEC.pressMax) {
    sim.safety = true;
    sim.blowT = 2.0;
    setAlarm(`超压起跳：汽压 ${sim.pressure.toFixed(2)} MPa 超过安全阀整定 ${SPEC.pressMax.toFixed(2)} MPa——安全阀自动开启排汽降压`);
  }
  if (sim.safety) {
    sim.blowT -= dt;
    sim.pressure -= dt * 0.18;
    if (sim.blowT <= 0 || sim.pressure < SPEC.pressMax - 0.10) sim.safety = false;
  }
  applyBoilerVisual();
  drawPanel();
}
function applyBoilerVisual() {
  // 火焰
  if (flameMesh) {
    flameMesh.visible = sim.flame;
    flameMesh.material.opacity = 0.72 + Math.random() * 0.2;
  }
  // 锅壳水位体 + 水位计水柱（scaleY=水位，底对齐）
  if (waterBodyMesh) waterBodyMesh.scale.y = Math.max(0.02, sim.level);
  if (gaugeLevelMesh) {
    const gh = 0.9;
    gaugeLevelMesh.scale.y = Math.max(0.02, sim.level);
    gaugeLevelMesh.position.y = (HEX.y + HEX.r + 0.5 - 0.45) + (gh / 2) * sim.level;
  }
  // 烟气色带：燃烧时橙→暗红，灭火熄暗
  const flameLevel = sim.flame ? 1 : 0;
  bandHot.forEach((m, i) => {
    const t = i / (bandHot.length - 1);
    const col = new THREE.Color(0xff9540).lerp(new THREE.Color(0x9a3418), t);
    m.material.color.copy(col);
    m.material.opacity = 0.15 + flameLevel * (0.42 - t * 0.1);
  });
  // 安全阀杆与排汽雾
  if (safetyRod) safetyRod.position.y = (HEX.y + HEX.r + 1.06) + (sim.safety ? 0.1 : 0);
  if (steamPuff) {
    steamPuff.material.opacity = sim.safety ? 0.4 + Math.random() * 0.4 : 0;
    steamPuff.scale.setScalar(sim.safety ? 1 + Math.random() * 0.5 : 0.4);
  }
}
/* 点火/停炉（缺水联锁复位门控） */
function toggleBurn() {
  if (sim.running) {
    sim.running = false;
    toast('停炉：燃气阀关闭，燃烧器灭火', 'ok');
    return;
  }
  if (sim.lowCut && sim.level < SPEC.levelLowRst) {
    setAlarm(`联锁未复位：水位 ${(sim.level * 100).toFixed(0)}% 低于复位线 ${(SPEC.levelLowRst * 100).toFixed(0)}%——先开大给水补水，再点「联锁复位」`);
    return;
  }
  sim.running = true;
  clearAlarm();
  toast(`点火成功：燃烧器投入 ${P.gas.toFixed(0)}% 燃气，汽压开始爬升；监视水位与汽压`, 'ok', 3800);
}
function resetLowCut() {
  if (!sim.lowCut) { toast('缺水联锁未动作，无需复位'); return; }
  if (sim.level < SPEC.levelLowRst) {
    setAlarm(`复位被拒：水位 ${(sim.level * 100).toFixed(0)}% 仍低于复位线 ${(SPEC.levelLowRst * 100).toFixed(0)}%——继续补水`);
    return;
  }
  sim.lowCut = false;
  clearAlarm();
  toast('缺水联锁已复位：确认水位正常后可重新点火', 'ok', 3400);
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
  if (!sim.flame) return;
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
  const speed = 0.06 + P.gas / 90;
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
  'drum-near': { pos: [-2.2, 4.4, 2.4], tgt: [-1.3, 3.4, -0.4] },
  'burner-near': { pos: [-5.4, 3.0, 3.2], tgt: [-2.6, 2.2, -0.4] },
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
  { q: '锅炉严重缺水最危险的后果是？', opts: ['受热面（烟管）失去水冷却过烧，甚至爆管事故', '汽压升高', '蒸汽产量下降', '水位计读数不准'], correct: 0, why: '水侧是烟管的主要冷却介质：缺水时管壁温度飙升、强度骤降——可能过烧变形甚至爆管（本页缺水联锁正是在防这一步）。' },
  { q: '本页「缺水联锁」的动作是什么？', opts: ['水位低于极限值自动切断燃气供应、燃烧器灭火', '自动加大给水', '只响警报不动作', '打开安全阀'], correct: 0, why: '联锁=保护性自动停车：水位低于 18% 极限 → 自动切断燃气灭火（本页第 5 章可复现）；恢复必须补水到复位线以上并手动复位，防止盲目点火。' },
  { q: '锅炉严重缺水时为什么禁止立即进水？', opts: ['过热的受热面遇水骤冷会剧烈收缩开裂', '水压不够进不去', '会让汽压升高', '水位计会损坏'], correct: 0, why: '过热金属（可达数百℃）遇到给水发生急剧冷却——热应力使管板/烟管开裂。正确处置：停炉自然冷却、查明缺水原因后再缓慢进水。' },
  { q: '安全阀在锅炉上的作用是？', opts: ['压力超过整定值自动开启排汽，防止超压爆炸', '调节蒸汽产量', '过滤蒸汽杂质', '显示压力读数'], correct: 0, why: '安全阀是超压保护的最后防线：达到整定压力自动开启排汽，压力回落后回座（本页第 6 章：拉高燃气量看安全阀起跳排汽）。' },
  { q: '汽包水位稳定的条件是？', opts: ['给水量与蒸发量平衡', '燃气量最大', '给水量越大越好', '汽压越高越好'], correct: 0, why: '水位=进出的水物料平衡：给水量>蒸发量水位升（满水），反之降（缺水）——本页第 4 章给水/燃气双滑块可体会动态平衡。' },
  { q: '锅炉点火前必须确认的首要条件是？', opts: ['水位正常（在最低安全水位线以上）', '燃气量开到最大', '汽压越高越好', '安全阀关闭'], correct: 0, why: '点火前先看水位：水位低于最低安全线严禁点火——受热面可能已在缺水状态，点火即干烧（本页联锁复位线就是这一规则的体现）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '水位联锁、安全阀、给水平衡都过关，可以持证司炉了。' : '回看第 5/6 章：缺水联锁与超压保护是锅炉的两条命。'}</p></div>`;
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
  title: '燃气锅炉结构（剖视）',
  cam: { pos: [1.2, 4.3, 6.8], tgt: [0.2, 2.8, -0.4] },
  lesson: `<p>卧式火管锅炉四大件：上置<b>锅壳</b>（受压本体，内装烟管束与水空间）、上方<b>汽包</b>（汽水分离与缓冲）、前端<b>燃烧器</b>（燃气喷入炉膛燃烧）、顶部<b>安全阀</b>（超压最后防线）。</p>
<ul><li><b>烟气流程</b>：燃烧器→炉膛→烟管束（管内烟气放热）→烟道挡板折流→排烟</li>
<li><b>汽水流程</b>：给水泵→给水管→锅壳水空间→受热沸腾→汽包→用汽</li></ul>
<p>剖视里蓝色半透明体就是<b>锅壳水位</b>——水位计玻璃管（汽包前端）与其联动。</p>
<p class="hl">水位是锅炉的第一安全参数：低于最低安全水位线严禁点火。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认锅壳/烟管束/汽包/水位计/安全阀/燃烧器，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['水位', 'lv', `${(sim.level * 100).toFixed(0)} %`],
      ['汽压', 'pr', `${sim.pressure.toFixed(2)} MPa`],
      ['燃烧', 'fl', sim.flame ? '燃' : '停'],
      ['蒸发量', 'st', `${sim.steamKgh} kg/h`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lv.innerHTML = sim.level < SPEC.levelLow ? `<span class="ev-bad">${(sim.level * 100).toFixed(0)}% 缺水</span>` : `${(sim.level * 100).toFixed(0)} %`;
    c.pr.textContent = `${sim.pressure.toFixed(2)} MPa`;
    c.fl.innerHTML = sim.flame ? '<span class="ev-good">燃烧中</span>' : (sim.lowCut ? '<span class="ev-bad">联锁</span>' : '停炉');
    c.st.textContent = `${sim.steamKgh} kg/h`;
  },
});

CHAPTERS.push({
  title: '锅炉附件与仪表',
  cam: { pos: [-2.6, 4.6, 3.2], tgt: [-1.2, 3.4, -0.3] },
  lesson: `<p>三张「保命附件」：</p>
<ul><li><b>水位计</b>（汽包前端玻璃管）：直读水位——每班冲洗核对，两只水位计互校</li>
<li><b>安全阀</b>（汽包顶）：压力超过整定 ${SPEC.pressMax.toFixed(2)} MPa 自动起跳排汽——是超压的最后防线，铅封不得随意调整</li>
<li><b>给水系统</b>（给水泵+调节阀）：按水位自动/手动补给</li></ul>
<p>仪表盘三读数：<span class="hl">LI-101 水位 / PI-102 汽压 / FR-103 蒸发量</span>——司炉每 15 分钟巡检记录一次。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看汽包水位计特写', () => { flyTo(VIEW_CAMS['drum-near'].pos, VIEW_CAMS['drum-near'].tgt); setPicked('drum'); }));
    c.appendChild(mkBtn('看安全阀特写', () => { flyTo([1.6, 5.2, 3.0], [0.6, 3.6, -0.4]); setPicked('safetyvalve'); }));
    c.appendChild(mkBtn('看仪表盘读数', () => { flyTo(VIEW_CAMS['panel-near'].pos, VIEW_CAMS['panel-near'].tgt); setPicked('panel'); }));
  },
  hud(box) {
    const c = hudCard([
      ['水位计', 'lv', `${(sim.level * 100).toFixed(0)} %`],
      ['安全阀', 'sv', sim.safety ? '起跳排汽' : '回座'],
      ['汽压', 'pr', `${sim.pressure.toFixed(2)} MPa`],
      ['蒸发量', 'st', `${sim.steamKgh} kg/h`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lv.innerHTML = sim.level < SPEC.levelLow ? `<span class="ev-bad">${(sim.level * 100).toFixed(0)}% 缺水</span>` : `${(sim.level * 100).toFixed(0)} %`;
    c.sv.innerHTML = sim.safety ? '<span class="ev-bad">起跳排汽</span>' : '<span class="ev-good">回座</span>';
    c.pr.textContent = `${sim.pressure.toFixed(2)} MPa`;
    c.st.textContent = `${sim.steamKgh} kg/h`;
  },
});

CHAPTERS.push({
  title: '点火与升压操作',
  cam: { pos: [-4.6, 3.4, 4.6], tgt: [-2.2, 2.3, -0.4] },
  lesson: `<p>点火前确认：<b>水位正常（30% 以上）→ 燃气阀状态 → 安全阀铅封完好</b>。</p>
<p>点火后汽压爬升——升压过程<b>缓慢均匀</b>：升压过快受热面温差应力大。拉「燃气量」滑块控制升压速率：</p>
<ul><li>燃气 30%：小火升压温和</li>
<li>燃气 80%：猛火升压快，注意超压</li></ul>
<p class="hl">汽压到工作压力（约 0.6~0.7 MPa）后转入供汽，配合用汽量微调燃气。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '燃气量', min: 0, max: 100, step: 5, value: P.gas, unit: ' %', onInput: (v) => { P.gas = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('🔥 点火', () => toggleBurn(), true),
      mkBtn('停炉', () => toggleBurn()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('点火前看水位表读数≥30%；点火后拖燃气量看汽压爬升速率'));
  },
  hud(box) {
    const c = hudCard([
      ['燃烧', 'fl', sim.flame ? '燃' : '停'],
      ['汽压', 'pr', `${sim.pressure.toFixed(2)} MPa`],
      ['燃气量', 'gs', `${P.gas.toFixed(0)} %`],
      ['蒸发量', 'st', `${sim.steamKgh} kg/h`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fl.innerHTML = sim.flame ? '<span class="ev-good">燃烧中</span>' : (sim.lowCut ? '<span class="ev-bad">联锁</span>' : '停炉');
    c.pr.textContent = `${sim.pressure.toFixed(2)} MPa`;
    c.gs.textContent = `${P.gas.toFixed(0)} %`;
    c.st.textContent = `${sim.steamKgh} kg/h`;
  },
});

CHAPTERS.push({
  title: '水位控制与给水调节（核心）',
  cam: { pos: [1.6, 4.2, 5.2], tgt: [0, 2.9, -0.3] },
  lesson: `<p><b>水位 = 给水量与蒸发量的物料平衡</b>：</p>
<ul><li>给水量 > 蒸发量 → 水位上升（长期即满水：蒸汽大量带水）</li>
<li>给水量 < 蒸发量 → 水位下降（长期即缺水：联锁灭火）</li></ul>
<p>双滑块实验：<span class="hl">给水 40% + 燃气 75% → 水位缓降；给水 80% + 燃气 50% → 水位缓升</span>。工业上用给水自动调节器（按水位偏差调阀），本页手动体验平衡感。</p>
<p class="hl">监视口诀：上满下缺，中间稳；看水位先看给水阀。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '给水量', min: 0, max: 100, step: 5, value: P.feed, unit: ' %', onInput: (v) => { P.feed = v; } }));
    c.appendChild(mkSlider({ label: '燃气量', min: 0, max: 100, step: 5, value: P.gas, unit: ' %', onInput: (v) => { P.gas = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('🔥 点火', () => toggleBurn(), true),
      mkBtn('停炉', () => toggleBurn()),
      mkBtn('给水 80% 燃气 50%', () => { P.feed = 80; P.gas = 50; }),
      mkBtn('给水 40% 燃气 75%', () => { P.feed = 40; P.gas = 75; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('点火后试两组预设：水位上升（进大于出）与水位下降（出大于进）的动态'));
  },
  hud(box) {
    const c = hudCard([
      ['水位', 'lv', `${(sim.level * 100).toFixed(0)} %`],
      ['给水量', 'fd', `${P.feed.toFixed(0)} %`],
      ['蒸发量', 'st', `${sim.steamKgh} kg/h`],
      ['趋势', 'tr', P.feed / 100 * 1.35 > (sim.flame ? P.gas / 100 * 1.5 : 0.12) ? '升' : '降'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lv.innerHTML = sim.level < SPEC.levelLow ? `<span class="ev-bad">${(sim.level * 100).toFixed(0)}% 缺水</span>` : sim.level > SPEC.levelHigh ? `<span class="ev-bad">${(sim.level * 100).toFixed(0)}% 满水</span>` : `${(sim.level * 100).toFixed(0)} %`;
    c.fd.textContent = `${P.feed.toFixed(0)} %`;
    c.st.textContent = `${sim.steamKgh} kg/h`;
    c.tr.textContent = P.feed / 100 * 1.35 > (sim.flame ? P.gas / 100 * 1.5 : 0.12) ? '升' : '降';
  },
});

CHAPTERS.push({
  title: '缺水联锁分支（双向）',
  cam: { pos: [-3.4, 4.2, 4.0], tgt: [-1.2, 3.2, -0.3] },
  lesson: `<p><b>缺水是锅炉第一事故</b>：水位低于 18% 极限——受热面失去水冷却，管壁过烧甚至爆管。<b>联锁</b>=水位低于极限自动切断燃气灭火，宁可停炉不许干烧。</p>
<p class="hl">严重缺水时<b>严禁立即进水</b>：过热金属遇水骤冷开裂——正确处置是停炉自然冷却、查原因、缓慢补水到复位线（24%）以上、经复位后才能重新点火。</p>
<p>分支练习：给水调 0% 烧干 → 看联锁动作；补水到复位线 → 复位 → 重新点火恢复。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '正常运行：水位在安全带内，燃烧稳定。');
    cap.id = 'gjBlCap';
    const chips = mkChips([['ok', '联锁正常投入'], ['demo', '缺水演示（给水 0）']], 'ok', (k) => {
      if (k === 'demo') { P.feed = 0; P.gas = 70; }
      else { P.feed = 55; }
      const cap2 = $('gjBlCap');
      if (cap2) cap2.innerHTML = k === 'ok'
        ? '联锁正常投入：水位安全带内运行。'
        : '<b style="color:#c94b62">缺水演示：给水切断、猛火蒸发——水位下降到 18% 将触发联锁灭火！</b>';
    });
    chips.id = 'gjBlChips';
    c.append(cap, chips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('🔥 点火', () => toggleBurn()),
      mkBtn('给水 100%（补水）', () => { P.feed = 100; }),
      mkBtn('联锁复位', () => resetLowCut(), true),
      mkBtn('给水恢复 55%', () => { P.feed = 55; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('演示：点火 → 给水 0 烧干 → 联锁灭火告警 → 补水到 24%+ → 复位 → 重新点火'));
  },
  hud(box) {
    const c = hudCard([
      ['水位', 'lv', `${(sim.level * 100).toFixed(0)} %`],
      ['联锁', 'lc', sim.lowCut ? '已动作' : '投入'],
      ['燃烧', 'fl', sim.flame ? '燃' : '停'],
      ['故障', 'ft', sim.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lv.innerHTML = sim.level < SPEC.levelLow ? `<span class="ev-bad">${(sim.level * 100).toFixed(0)}% 缺水</span>` : `${(sim.level * 100).toFixed(0)} %`;
    c.lc.innerHTML = sim.lowCut ? '<span class="ev-bad">已动作</span>' : '<span class="ev-good">投入</span>';
    c.fl.innerHTML = sim.flame ? '<span class="ev-good">燃烧中</span>' : (sim.lowCut ? '<span class="ev-bad">联锁灭火</span>' : '停炉');
    c.ft.innerHTML = sim.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '超压与安全阀',
  cam: { pos: [2.4, 5.4, 4.2], tgt: [0.6, 3.4, -0.4] },
  lesson: `<p><b>超压三道防线</b>：①压力表监视 + 人工调燃气 ②汽压超限报警 ③<b>安全阀自动起跳排汽</b>（最后防线）。</p>
<p>安全阀整定 ${SPEC.pressMax.toFixed(2)} MPa：起跳排汽→汽压速降→回座。起跳后应<b>查明超压原因</b>（用汽骤降/燃气阀失控），不能只靠安全阀兜底。</p>
<p class="hl">分支实验：点火后燃气拉满 100% 且用汽少——看汽压爬到 0.82 MPa 安全阀起跳排汽（白色蒸汽雾）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '燃气量', min: 0, max: 100, step: 5, value: P.gas, unit: ' %', onInput: (v) => { P.gas = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('🔥 点火', () => toggleBurn()),
      mkBtn('燃气 100%（超压演示）', () => { P.gas = 100; }, true),
      mkBtn('燃气 50%（回落）', () => { P.gas = 50; }),
      mkBtn('停炉', () => toggleBurn()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('点火 → 燃气 100% → 汽压 0.82 MPa 安全阀起跳（看阀杆升起+排汽雾）→ 降燃气回座'));
  },
  hud(box) {
    const c = hudCard([
      ['汽压', 'pr', `${sim.pressure.toFixed(2)} MPa`],
      ['安全阀', 'sv', sim.safety ? '起跳排汽' : '回座'],
      ['整定值', 'sp', `${SPEC.pressMax.toFixed(2)} MPa`],
      ['燃气量', 'gs', `${P.gas.toFixed(0)} %`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pr.innerHTML = sim.pressure > SPEC.pressMax * 0.92 ? `<span class="ev-bad">${sim.pressure.toFixed(2)} MPa 超限</span>` : `${sim.pressure.toFixed(2)} MPa`;
    c.sv.innerHTML = sim.safety ? '<span class="ev-bad">起跳排汽</span>' : '<span class="ev-good">回座</span>';
    c.sp.textContent = `${SPEC.pressMax.toFixed(2)} MPa`;
    c.gs.textContent = `${P.gas.toFixed(0)} %`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [3.4, 4.6, 8.4], tgt: [0.4, 2.8, -0.4] },
  lesson: `<p>锅炉运行安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>点火前<b>先看水位</b>：低于最低安全线严禁点火</div>
<div>严重缺水<b>严禁进水</b>：停炉冷却查因后缓慢补水</div>
<div>缺水联锁<b>禁止旁路</b>，复位须补水到复位线以上</div>
<div>升压<b>缓慢均匀</b>，暖管后再供汽</div>
<div>安全阀<b>铅封完好</b>，定期手动排汽试验</div>
<div>水位计<b>每班冲洗核对</b>，两只互校</div>
<div>给水须<b>经处理合格</b>（防结垢腐蚀）</div>
<div>排污按水质<b>定期定量</b>，监视水位防低</div>
<div>燃气泄漏<b>立即停机</b>通风，严禁点火试漏</div>
<div>异常声响/超压/缺水<b>立即紧急停炉</b>报告</div>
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
  Object.assign(P, { feed: 55, gas: 60 });
  sim.running = false;
  sim.level = 0.55; sim.pressure = 0.28;
  sim.lowCut = false; sim.safety = false; sim.blowT = 0;
  sim.steamKgh = 0; sim.flame = false;
  clearAlarm();
  lastAlarmMsg = '';
  closeQuiz();
  stepBoiler(0.001);
  toast('已重置：停炉状态、水位 55%、汽压 0.28 MPa、参数复位', 'ok');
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
    const key = 'edulab-gjblr-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tubes-near', 'drum-near', 'burner-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { sim.running = true; P.gas = 60; P.feed = 55; sim.level = 0.55; sim.pressure = 0.45; }
    if (i === 3) { P.feed = 45; P.gas = 72; sim.level = 0.42; }   // 水位控制章：给水不足缓降态
    if (i === 4) {                                                  // 缺水联锁章：联锁动作定格
      P.feed = 0; P.gas = 70; sim.level = 0.14;
      sim.lowCut = true; sim.running = false;
      setAlarm('缺水联锁动作！水位降至 14%（低于极限 18%）——自动切断燃气供应，燃烧器灭火。严禁立即进水：先停炉检查，补水至 24% 以上并经复位后才可重新点火');
    }
    if (i === 5) {                                                  // 超压章：安全阀起跳定格
      P.gas = 100; sim.level = 0.58; sim.pressure = 0.86; sim.safety = true; sim.blowT = 1.4;
      setAlarm('超压起跳：汽压 0.86 MPa 超过安全阀整定 0.82 MPa——安全阀自动开启排汽降压');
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

window.__gjBoiler = {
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
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      feed: P.feed, gas: P.gas,
      level: +sim.level.toFixed(3), pressure: +sim.pressure.toFixed(3),
      flame: sim.flame, lowCut: sim.lowCut, safety: sim.safety,
      steamKgh: sim.steamKgh,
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
  window.__gjBoiler.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-distillation] boot failed:', err);
}
