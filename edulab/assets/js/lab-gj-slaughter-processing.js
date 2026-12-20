/* EduLab · 工匠学院 lab-gj-slaughter-processing.js — 畜禽屠宰加工（工艺线）三维互动实训（畜禽屠宰加工工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 mto 精简骨架上整编，场景为屠宰工艺线工位重建）。
   培训依据：《畜禽屠宰加工工国家职业技能标准》（2025 年版·试行）职业编码 6-01-04-01（人社厅发〔2025〕35 号颁布）。
     职业定义「使用致昏、分割等屠宰设备和工具，加工生鲜、冷却或冷冻畜禽产品的人员」；
     知识点对应「宰前管理（淋浴/体温）」「活体致昏」「吊挂上轨」「胴体冷却（吊挂密度/测温）」层级，
     不编造条目号；工艺示意为教学示意（线体/胴体均为抽象示意体，不呈现血腥细节）。
   教学核心：屠宰线工艺段（宰前淋浴→致晕→挂轨输送→检疫工位→预冷排酸间）+
     链速/淋浴水温 → 胴体品质指数联动（教学式：QI = 1 − 0.2×|链速−8|/6 − 0.3×|水温−38|/7，≥0.70 合格）+
     检疫不合格 → 剔除分流分支（双向冒烟断言：红牌剔除告警 / 恢复合格清警）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|shower-near|stun-near|hook-near|qc-near|chill-near|reject-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  speedMin: 4, speedMax: 14, speedNom: 8, speedHi: 10, // 挂轨链速 m/min（>10 品质惩罚）
  wtMin: 25, wtMax: 45, wtLo: 36, wtHi: 40, wtNom: 38, // 宰前淋浴水温 ℃（窗口 36~40）
  qiOk: 0.70,                                          // 胴体品质指数合格线
};

const P = { speed: SPEC.speedNom, wt: SPEC.wtNom, quar: false, rejT: 0 };

// 胴体品质指数（教学式）：QI = 1 − 0.2×|链速−8|/6 − 0.3×|水温−38|/7
const calcQI = () => Math.max(0, +(1 - 0.2 * Math.abs(P.speed - 8) / 6 - 0.3 * Math.abs(P.wt - 38) / 7).toFixed(2));
const qiOk = () => calcQI() >= SPEC.qiOk && !P.quar;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 屠宰线。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  floor: () => stdMat(0x9aa2a8, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x8f9f4a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x666e74, 0.9, 0.1),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  shell: () => stdMat(0x3d6a8f, 0.5, 0.4),
  hatch: () => stdMat(0x27343d, 0.6, 0.3),
  carcass: () => stdMat(0xe6b39c, 0.62, 0.02),
  tagG: () => stdMat(0x3fbf6f, 0.5, 0.1),
  tagR: () => stdMat(0xd8453a, 0.5, 0.1),
  water: () => new THREE.MeshStandardMaterial({ color: 0x7fc4e8, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.3 }),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampG: () => stdMat(0x37c46f, 0.4, 0), lampY: () => stdMat(0xd8b53a, 0.4, 0), lampR: () => stdMat(0xd8453a, 0.4, 0),
  lampShade: () => stdMat(0x3a4249, 0.55, 0.4),
  lampWarm: () => new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc878, emissiveIntensity: 1.6 }),
  redBin: () => stdMat(0xb03a30, 0.6, 0.2),
  coldShell: () => stdMat(0xd7dde1, 0.7, 0.15),
  curtain: () => new THREE.MeshStandardMaterial({ color: 0x9fc8dd, roughness: 0.8, metalness: 0, transparent: true, opacity: 0.5 }),
  panelBody: () => stdMat(0x2b3238, 0.6, 0.3),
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
  { key: 'shower', name: '宰前淋浴间', anchor: [-16, 3.4, 0], desc: '标准技能点「能调节水温对活体实施宰前淋浴」——淋浴清洗体表污物、降低应激；水温与冲淋时间影响胴体卫生起点。' },
  { key: 'stun', name: '致晕设备', anchor: [-8, 2.4, 0], desc: '职业功能「活体致昏」：驱赶活体到致晕设备实施致昏——致昏充分是放血完全与人道屠宰的前提（本页为箱体示意）。' },
  { key: 'rail', name: '挂轨输送系统', anchor: [0, 5.4, 0], desc: '「能使挂用钩将胴体吊挂到提升传送轨道上」——轨道链速决定各工位停留时间，链速过快导致放血/烫毛不充分（本页链速联动）。' },
  { key: 'carcass', name: '白条胴体（示意）', anchor: [0, 3.6, 0], desc: '吊挂输送的白条胴体（抽象示意体）：经脱毛/净腔/修整后进入冷却与检验环节。' },
  { key: 'hook', name: '挂用钩', anchor: [0, 5.0, 0], desc: '吊挂挂用钩：连接轨道滑架与胴体——吊挂操作规程要求挂钩到位、间距均匀（吊挂密度标准）。' },
  { key: 'qc', name: '检疫工位', anchor: [2, 3.4, 0], desc: '宰后检疫检验工位：逐头查验胴体品质与安全指标——检疫不合格的胴体必须剔除分流，不得混入健康批次（本页分支演示）。' },
  { key: 'reject', name: '剔除分流滑道', anchor: [8, 2.4, 4], desc: '检疫不合格胴体的分流滑道与专用收集箱：红牌标识、单独处置、全程留痕——防止交叉污染。' },
  { key: 'chill', name: '预冷排酸间', anchor: [15, 2.6, 0], desc: '标准技能点「能将胴体送入冷却间，并按要求调整胴体的吊挂密度」「能测量胴体冷却前后的温度」——预冷排酸使肉质成熟改善品质。' },
  { key: 'panel', name: '中控屏', anchor: [-2, 7.6, 2], desc: '线体中控屏：链速、水温与胴体品质指数实时读数（教学演示面板）。' },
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
machine.name = 'slaughter-line';

let carcasses = [];       // 白条胴体 { grp, tag, base:[x,z], rej:false }
let rejCarcass = null;    // 被剔除胴体引用
let showerCurtain, stunLamp, qcLamp, tagMeshes = [];

function floorBuild() {
  const f = mesh(box(46, 0.24, 24), CM.floor(), { p: [0, -0.12, 0], recv: true });
  machine.add(f);
  // 工位色带（淋浴/致晕/检疫/预冷分区标识）
  machine.add(mesh(box(5, 0.02, 10), CM.zoneA(), { p: [-16, 0.02, 0] }));
  machine.add(mesh(box(4, 0.02, 10), CM.zoneA(), { p: [-8, 0.02, 0] }));
  machine.add(mesh(box(6, 0.02, 10), CM.zoneB(), { p: [2, 0.02, 0] }));
  machine.add(mesh(box(8, 0.02, 10), CM.zoneC(), { p: [15, 0.02, 0] }));
  // 后墙与立柱
  machine.add(mesh(box(46, 7, 0.4), CM.wall(), { p: [0, 3.5, -8], recv: true }));
  for (const x of [-20, -6, 8, 20]) machine.add(mesh(cyl(0.16, 0.16, 7, 12), CM.steelD(), { p: [x, 3.5, -7.4] }));
}

function railBuild() {
  const g = partGroup(machine, 'rail');
  // 轨道梁（双 T 型轨简化为方管）+滑架轨
  g.add(mesh(box(38, 0.28, 0.5), CM.steelD(), { p: [0, 5.4, 0], cast: true, name: 'part-rail' }));
  g.add(mesh(box(38, 0.1, 0.16), CM.steel(), { p: [0, 5.05, 0] }));
  // 支撑吊柱
  for (const x of [-16, -8, 0, 8, 16]) g.add(mesh(cyl(0.09, 0.09, 1.6, 10), CM.steelD(), { p: [x, 6.3, 0] }));
}

function hookMesh() {
  // 挂用钩：竖杆 + 底弯钩（torus 半环）
  const grp = new THREE.Group();
  grp.add(mesh(cyl(0.04, 0.04, 0.5, 8), CM.steel(), { p: [0, -0.25, 0] }));
  const hook = mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 14, Math.PI), CM.steel(), { p: [0, -0.5, 0], r: [0, Math.PI / 2, Math.PI] });
  hook.name = 'part-hook';
  grp.add(hook);
  return grp;
}

function carcassBuild() {
  const g = partGroup(machine, 'carcass');
  const xs = [-12.5, -6.5, -0.5, 5.5, 11.5];
  for (let i = 0; i < 5; i++) {
    const cg = new THREE.Group();
    cg.add(hookMesh());
    // 白条胴体抽象示意体（竖长胶囊 + 腿部锥）
    const body = mesh(new THREE.CapsuleGeometry(0.42, 1.6, 6, 14), CM.carcass(), { p: [0, -1.35, 0], cast: true, name: 'part-carcass' });
    cg.add(body);
    cg.add(mesh(cyl(0.16, 0.3, 0.7, 10), CM.carcass(), { p: [0, -2.45, 0] }));
    // 检疫标签牌（绿）
    const tag = mesh(box(0.26, 0.36, 0.04), CM.tagG(), { p: [0.42, -1.3, 0] });
    tag.name = 'tag-' + i;
    cg.add(tag);
    tagMeshes.push(tag);
    cg.position.set(xs[i], 4.95, 0);
    g.add(cg);
    carcasses.push({ grp: cg, base: xs[i], rej: false });
  }
}

function showerBuild() {
  const g = partGroup(machine, 'shower');
  // 拱形门架（两侧柱+顶梁）
  g.add(mesh(cyl(0.12, 0.12, 3.2, 10), CM.steelD(), { p: [-16, 1.6, -1.4], name: 'part-shower' }));
  g.add(mesh(cyl(0.12, 0.12, 3.2, 10), CM.steelD(), { p: [-16, 1.6, 1.4] }));
  g.add(mesh(box(0.3, 0.2, 3.2), CM.steelD(), { p: [-16, 3.3, 0] }));
  // 半透蓝色水幕
  showerCurtain = mesh(box(0.06, 2.6, 2.6), CM.water(), { p: [-16, 1.5, 0] });
  g.add(showerCurtain);
  // 喷头排
  for (let i = 0; i < 4; i++) g.add(mesh(cyl(0.07, 0.05, 0.18, 8), CM.steel(), { p: [-16, 3.05, -1.05 + i * 0.7] }));
  // 水温显示屏
  const scr = mesh(box(1.1, 0.6, 0.08), CM.screen(), { p: [-16, 3.9, -6.9], r: [-0.25, 0, 0] });
  g.add(scr);
}

function stunBuild() {
  const g = partGroup(machine, 'stun');
  g.add(mesh(box(2.6, 2.3, 2.0), CM.shell(), { p: [-8, 1.15, -2.6], cast: true, name: 'part-stun' }));
  g.add(mesh(box(0.9, 1.3, 0.1), CM.hatch(), { p: [-8, 1.0, -1.58] })); // 入口门
  stunLamp = mesh(cyl(0.09, 0.09, 0.16, 10), CM.lampG(), { p: [-8, 2.45, -2.6] });
  g.add(stunLamp);
  g.add(mesh(box(1.6, 0.5, 0.6), CM.steelD(), { p: [-8, 0.25, -1.3] })); // 驱赶通道
}

function qcBuild() {
  const g = partGroup(machine, 'qc');
  // 检查台
  g.add(mesh(box(1.8, 0.9, 1.0), CM.steelD(), { p: [2, 0.45, 2.6], cast: true, name: 'part-qc' }));
  g.add(mesh(box(1.6, 0.06, 0.8), CM.steel(), { p: [2, 0.93, 2.6] }));
  // 吊式检验灯
  g.add(mesh(cyl(0.03, 0.03, 1.6, 8), CM.steelD(), { p: [2, 5.4, 2.6] }));
  g.add(mesh(new THREE.ConeGeometry(0.35, 0.35, 12, 1, true), CM.lampShade(), { p: [2, 4.6, 2.6], r: [Math.PI, 0, 0] }));
  g.add(mesh(sphereGeo(0.12), CM.lampWarm(), { p: [2, 4.5, 2.6] }));
  // 检验仪表屏
  qcLamp = mesh(box(1.0, 0.6, 0.08), CM.screen(), { p: [3.4, 3.4, 2.2], r: [0, -0.5, 0] });
  g.add(qcLamp);
}

function sphereGeo(r) { return new THREE.SphereGeometry(r, 12, 10); }

function rejectBuild() {
  const g = partGroup(machine, 'reject');
  // 分流滑道（从主线 x 5 岔出斜向 +z）
  const slide = mesh(box(7.5, 0.1, 1.0), CM.steelD(), { p: [7.2, 2.5, 2.2], r: [0, -0.62, -0.1], cast: true, name: 'part-reject' });
  g.add(slide);
  g.add(mesh(box(7.5, 0.08, 0.08), CM.steelD(), { p: [7.2, 2.85, 1.75], r: [0, -0.62, -0.1] }));
  g.add(mesh(box(7.5, 0.08, 0.08), CM.steelD(), { p: [7.2, 2.85, 2.65], r: [0, -0.62, -0.1] }));
  // 红色专用收集箱
  g.add(mesh(box(1.6, 1.0, 1.4), CM.redBin(), { p: [10.2, 0.5, 5.2], cast: true }));
  // 分流指示牌
  g.add(mesh(box(0.9, 0.5, 0.06), CM.tagR(), { p: [4.6, 3.6, 1.6], r: [0, -0.5, 0] }));
}

function chillBuild() {
  const g = partGroup(machine, 'chill');
  // 预冷排酸间（冷库房体+门帘+温度屏）
  g.add(mesh(box(7, 3.6, 5), CM.coldShell(), { p: [15, 1.8, -3.5], cast: true, name: 'part-chill' }));
  g.add(mesh(box(1.6, 2.4, 0.12), CM.curtain(), { p: [13.2, 1.2, -0.95] })); // 门帘（半透条）
  g.add(mesh(box(1.2, 0.7, 0.1), CM.screen(), { p: [13.2, 2.9, -0.85] }));   // 温度屏
  // 冷凝器格栅（顶部）
  for (let i = 0; i < 5; i++) g.add(mesh(box(1.4, 0.14, 0.5), CM.steel(), { p: [13 + i * 1.1, 3.75, -3.5] }));
}

function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(4.6, 2.4, 0.16), CM.panelBody(), { p: [-2, 7.4, -6.4], cast: true, name: 'part-panel' }));
  screenMesh = mesh(box(4.0, 1.9, 0.06), CM.screenFace(), { p: [-2, 7.4, -6.28] });
  g.add(screenMesh);
}

let screenMesh = null;

/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

const REJ_FROM = [5.5, 4.95, 0];   // 剔除胴体起点（idx 3 主线位）
const REJ_TO = [10.2, 3.0, 5.0];   // 滑道末端收集箱上方

function applyParams() {
  if (screenMesh) drawScreen();
  // 水幕透明度随水温（温度高雾量大）
  if (showerCurtain) showerCurtain.material.opacity = 0.22 + 0.18 * (P.wt - SPEC.wtMin) / (SPEC.wtMax - SPEC.wtMin);
  // 致晕/检疫灯：检疫态红灯，品质合格绿灯，趋势黄灯
  if (stunLamp) stunLamp.material = CM.lampG();
  if (qcLamp) qcLamp.material = P.quar ? CM.lampR() : qiOk() ? CM.lampG() : CM.lampY();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d1a14'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8b8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`链速 ${P.speed.toFixed(1)} m/min`, 40, 90);
  ctx.fillText(`水温 ${P.wt.toFixed(1)} ℃`, 40, 160);
  const qi = calcQI();
  ctx.fillStyle = qiOk() ? '#4ad07e' : '#e0b34a';
  ctx.fillText(`品质指数 ${qi.toFixed(2)} ${qiOk() ? '✓' : '⚠'}`, 40, 240);
  ctx.fillStyle = P.quar ? '#ff6b57' : '#3a8f5f';
  ctx.font = 'bold 36px sans-serif';
  ctx.fillText(P.quar ? '检疫不合格：剔除分流中' : '检疫合格 · 放行预冷', 40, 310);
  screenMesh.material.map.needsUpdate = true;
}

function stepLine(dt) {
  // 胴体沿轨道按链速推进（教学示意循环）
  const k = P.speed * 0.5;
  for (const c of carcasses) {
    if (c.rej) continue;
    c.grp.position.x += k * dt;
    if (c.grp.position.x > 16) c.grp.position.x = -18;
  }
  // 剔除胴体滑道动画（rejT 0→1）
  if (rejCarcass) {
    P.rejT = Math.min(1, P.rejT + dt * 0.6);
    const e = P.rejT * P.rejT * (3 - 2 * P.rejT);
    rejCarcass.grp.position.x = REJ_FROM[0] + (REJ_TO[0] - REJ_FROM[0]) * e;
    rejCarcass.grp.position.y = REJ_FROM[1] + (REJ_TO[1] - REJ_FROM[1]) * e;
    rejCarcass.grp.position.z = REJ_FROM[2] + (REJ_TO[2] - REJ_FROM[2]) * e;
  }
}

function quarantineFail() {
  P.quar = true; P.rejT = 0;
  const c = carcasses[3];
  c.rej = true; rejCarcass = c;
  tagMeshes[3].material = CM.tagR();
  setAlarm('检疫不合格告警：检出血样异常——该胴体已挂红牌并剔除分流，禁止混入健康批次');
  applyParams();
}

function quarantinePass() {
  if (!P.quar) return;
  P.quar = false;
  const c = rejCarcass;
  if (c) { c.rej = false; rejCarcass = null; c.grp.position.set(c.base, 4.95, 0); }
  P.rejT = 0;
  tagMeshes[3].material = CM.tagG();
  clearAlarm();
  toast('✓ 检疫复核合格：胴体回主线放行，进入预冷排酸', 'ok', 3200);
  applyParams();
}

function checkQI() {
  const qi = calcQI();
  const bad = !qiOk();
  showEval('胴体品质复核（教学口径）', [
    ['挂轨链速', `${P.speed.toFixed(1)} m/min（≤${SPEC.speedHi} 为宜）`, P.speed > SPEC.speedHi],
    ['淋浴水温', `${P.wt.toFixed(1)} ℃（窗口 ${SPEC.wtLo}~${SPEC.wtHi}）`, P.wt < SPEC.wtLo || P.wt > SPEC.wtHi],
    ['品质指数', `${qi.toFixed(2)}`, qi < SPEC.qiOk],
    ['检疫状态', P.quar ? '不合格（剔除中）' : '合格', P.quar],
  ], bad ? '品质不达标——按「链速过快降速 / 水温偏移回调」的方向调整后复核。' : '品质与检疫均合格——胴体放行进入预冷排酸间。');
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

function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepLine(dtv);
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
  front: { pos: [4, 8, 30], tgt: [0, 4, -1] },
  side: { pos: [34, 8, 8], tgt: [0, 4, 0] },
  left: { pos: [-30, 9, 16], tgt: [-6, 3.6, 0] },
  right: { pos: [32, 9, 16], tgt: [6, 3.6, 0] },
  top: { pos: [0, 28, 8], tgt: [0, 2, 0] },
  near: { pos: [10, 6.5, 16], tgt: [2, 3.6, 0] },
  far: { pos: [36, 16, 42], tgt: [0, 4, 0] },
  'shower-near': { pos: [-11.5, 4.5, 8.5], tgt: [-16, 2.6, 0] },
  'stun-near': { pos: [-3.5, 4.5, 5.5], tgt: [-8, 1.8, -2] },
  'hook-near': { pos: [2.5, 7, 6.5], tgt: [-0.5, 3.9, 0] },
  'qc-near': { pos: [7, 5, 8.5], tgt: [2.5, 3.2, 1] },
  'chill-near': { pos: [8.5, 4.5, 8], tgt: [14.5, 2.4, -2] },
  'reject-near': { pos: [12, 6, 10], tgt: [8, 2.6, 4] },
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
  { q: '畜禽屠宰加工的正确工艺链顺序是？', opts: ['致晕→宰前淋浴→预冷', '宰前淋浴→致晕→吊挂上轨→检疫→预冷排酸', '预冷→致晕→分割→淋浴', '吊挂→分割→致晕→检疫'], correct: 1, why: '职业功能链：宰前管理（淋浴/体温）→活体致昏→吊挂上轨→加工修整→检疫检验→冷却排酸——顺序颠倒即污染风险。' },
  { q: '宰前淋浴水温偏离窗口对胴体品质的影响是？', opts: ['没有影响', '品质指数下降（教学式惩罚项）', '品质提高', '只影响外观'], correct: 1, why: '教学式 QI = 1 − 0.2×|链速−8|/6 − 0.3×|水温−38|/7：水温偏出 36~40℃ 窗口直接扣减品质指数（本页联动演示）。' },
  { q: '挂轨链速过快的主要后果是？', opts: ['产量必然提高品质不变', '各工位停留时间不足——放血/加工不充分、品质下降', '轨道磨损', '胴体变重'], correct: 1, why: '链速决定胴体在各工位的停留时间——过快则工艺不充分，「能依据工艺调整链速」正是岗位技能点（本页链速联动）。' },
  { q: '检疫不合格的胴体应如何处置？', opts: ['混入健康批次一起预冷', '挂红牌剔除分流、专用收集、全程留痕', '就地降级出售', '重新淋浴后放行'], correct: 1, why: '检疫不合格必须剔除分流——红牌标识+专用滑道收集，防止交叉污染（本页分支演示：合格复核后方可回线）。' },
  { q: '「预冷排酸」的作用与对应技能是？', opts: ['只是降温', '冷却间使肉质成熟改善品质——对应「调整吊挂密度」「测量冷却前后温度」', '增加重量', '染色保鲜'], correct: 1, why: '标准胴体冷却条目：送入冷却间并按要求调整吊挂密度、测量冷却前后温度——排酸成熟是品质关键环节。' },
  { q: '吊挂密度超标的直接风险是？', opts: ['冷库费电', '胴体间气流不畅、冷却不均，品质与卫生风险上升', '轨道更稳', '没有影响'], correct: 1, why: '吊挂密度是标准明确的知识要求——密度过大冷却均匀性下降，排酸效果变差（预冷排酸间章节要点）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '工艺链/联动/分支/检验四关都过了，屠宰加工的工艺与品控要点就算过关。' : '回看第 2/3/4/5 章，重点复习链速水温联动与检疫剔除分支。'}</p></div>`;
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
  title: '屠宰线总览与工艺链',
  lesson: `<p>职业定义「使用<b>致晕、分割等屠宰设备和工具</b>，加工生鲜、冷却或冷冻畜禽产品」。一条屠宰线的工艺链：<b>宰前淋浴 → 致昏 → 吊挂上轨 → 加工修整 → 检疫工位 → 预冷排酸</b>。</p><p>本页为屠宰线工艺段示意（抽象示意体，不呈现血腥细节）：五个白条胴体沿挂轨循环输送，左侧淋浴间、致晕设备，中段检疫工位与剔除分流滑道，右端预冷排酸间。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['链速', 'sp'], ['水温', 'wt'], ['品质指数', 'qi'], ['检疫', 'qt'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sp', `${P.speed.toFixed(1)} m/min`);
      hud.set('wt', `${P.wt.toFixed(1)} ℃`);
      hud.set('qi', `${calcQI().toFixed(2)} ${qiOk() ? '✓' : '⚠'}`);
      hud.set('qt', P.quar ? '不合格 ⚠' : '合格 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 8, 30], tgt: [0, 4, -1] },
});
CHAPTERS.push({
  title: '宰前管理与淋浴（水温联动）',
  lesson: `<p>宰前管理含<b>饮水通风、宰前淋浴、测体温</b>（标准宰前管理条目）。淋浴水温直接影响胴体卫生起点——窗口 <b>36~40℃</b>，偏移过大即品质惩罚。</p><p><b>品质指数教学式</b>：QI = 1 − 0.2×|链速−8|/6 − 0.3×|水温−38|/7，≥0.70 合格。拖动水温滑块观察水幕雾量、品质指数与中控屏三方联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '淋浴水温', min: SPEC.wtMin, max: SPEC.wtMax, step: 0.5, value: P.wt, unit: ' ℃', fmt: (v) => v.toFixed(1), onInput: (v) => { P.wt = v; applyParams(); this._sync(); } }));
    const hud = hudCard([
      ['水温', 'wt'], ['窗口', 'win'], ['品质指数', 'qi'], ['判定', 'ok'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wt', `${P.wt.toFixed(1)} ℃`);
      hud.set('win', P.wt >= SPEC.wtLo && P.wt <= SPEC.wtHi ? '窗口内 ✓' : '偏移 ⚠');
      hud.set('qi', calcQI().toFixed(2));
      hud.set('ok', qiOk() ? '合格 ✓' : '不达标 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-11.5, 4.5, 8.5], tgt: [-16, 2.6, 0] },
});
CHAPTERS.push({
  title: '致昏与挂轨链速联动',
  lesson: `<p>「能驱赶活体到致晕设备」——致昏充分是放血完全与人道屠宰的前提。胴体经挂用钩<b>吊挂到提升传送轨道</b>后按链速输送。</p><p>链速决定各工位停留时间：标称 <b>8 m/min</b>，超过 10 m/min 即因停留不足扣减品质（QI 惩罚项）。拖动链速滑块观察胴体输送加快、品质指数下降的联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '挂轨链速', min: SPEC.speedMin, max: SPEC.speedMax, step: 0.5, value: P.speed, unit: ' m/min', fmt: (v) => v.toFixed(1), onInput: (v) => { P.speed = v; applyParams(); this._sync(); } }));
    const hud = hudCard([
      ['链速', 'sp'], ['上限', 'hi'], ['品质指数', 'qi'], ['输送', 'mv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sp', `${P.speed.toFixed(1)} m/min`);
      hud.set('hi', P.speed > SPEC.speedHi ? '超速 ⚠' : `≤${SPEC.speedHi} ✓`);
      hud.set('qi', calcQI().toFixed(2));
      hud.set('mv', P.speed > 10 ? '停留不足' : '正常节拍');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3.5, 4.5, 5.5], tgt: [-8, 1.8, -2] },
});
CHAPTERS.push({
  title: '检疫工位与剔除分支（双向）',
  lesson: `<p>宰后检疫逐头查验——<b>检疫不合格的胴体必须剔除分流</b>：挂红牌、走专用滑道、专用收集箱，防止混入健康批次。</p><p><b>双向演示</b>：注入检疫不合格 → 红牌+剔除分流动画+告警；检疫复核合格 → 胴体回主线放行+清警。「不合格不混批」是食品安全底线。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '检疫合格（常态）'], ['fail', '注入检疫不合格']], P.quar ? 'fail' : 'ok', (k) => { k === 'fail' ? quarantineFail() : quarantinePass(); this._sync(); }));
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('检疫复核（放行）', () => { quarantinePass(); this._sync(); }, true));
    c.appendChild(row);
    c.appendChild(mkWideBtn('胴体品质复核', () => checkQI(), true));
    const hud = hudCard([
      ['检疫态', 'qt'], ['标签牌', 'tg'], ['分流滑道', 'rj'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('qt', P.quar ? '不合格 ⚠' : '合格 ✓');
      hud.set('tg', P.quar ? '红牌 ⚠' : '绿牌 ✓');
      hud.set('rj', P.quar ? '剔除分流中' : '—');
      hud.set('act', P.quar ? '复核合格后回线' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7, 5, 8.5], tgt: [2.5, 3.2, 1] },
});
CHAPTERS.push({
  title: '预冷排酸与冷却间',
  lesson: `<p>标准胴体冷却条目：<b>「能将胴体送入冷却间，并按要求调整胴体的吊挂密度」「能测量胴体冷却前后的温度」</b>。预冷间 0~4℃，胴体在此排酸成熟——肉质软化、风味改善。</p><p>吊挂密度是明确的知识要求：密度过大气流不畅、冷却不均；测温记录贯穿冷却前后（本页右端冷库房+温度屏示意）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['预冷温区', 'tp'], ['吊挂密度', 'dn'], ['测温', 'tm'], ['排酸周期', 'ag'],
    ]);
    c.appendChild(hud.el);
    hud.set('tp', '0~4 ℃');
    hud.set('dn', '按要求调整');
    hud.set('tm', '冷却前后各测');
    hud.set('ag', '按工艺执行');
  },
  hud(c) { const h = hudCard([['预冷', 'p'], ['排酸', 'a']]); c.appendChild(h.el); h.set('p', '0~4℃ 冷却间'); h.set('a', '肉质成熟'); return h; },
  cam: { pos: [8.5, 4.5, 8], tgt: [14.5, 2.4, -2] },
});
CHAPTERS.push({
  title: '卫生管控与品质检验',
  lesson: `<p>卫生管控贯穿全线：工位器具<b>冲淋清洗</b>、胴体修整去残、毛发污物清理；品质检验看<b>品质指数</b>（本页教学式）与检疫结论双达标。</p><p>「链速过快降速、水温偏移回调」——参数在窗口内运行是品质稳定的条件（第 2/3 章联动的综合应用，本页用复核弹层收口）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('胴体品质复核', () => checkQI(), true));
    const hud = hudCard([
      ['冲淋清洗', 'cl'], ['修整去残', 'tr'], ['品质指数', 'qi'], ['检疫结论', 'qt'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cl', '工位器具定时');
      hud.set('tr', '去残毛污物');
      hud.set('qi', `${calcQI().toFixed(2)} ${qiOk() ? '✓' : '⚠'}`);
      hud.set('qt', P.quar ? '不合格 ⚠' : '合格 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10, 6.5, 16], tgt: [2, 3.6, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：工艺链顺序、水温联动、水温联动、链速后果、检疫处置、预冷排酸与吊挂密度。六题全对，屠宰加工的工艺与品控要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [0, 4.5, 0] },
});

function resetAll() {
  clearAlarm();
  P.speed = SPEC.speedNom;
  P.wt = SPEC.wtNom;
  P.quar = false;
  P.rejT = 0;
  rejCarcass = null;
  for (const c of carcasses) { c.rej = false; }
  carcasses[3].grp.position.set(carcasses[3].base, 4.95, 0);
  tagMeshes[3].material = CM.tagG();
  applyParams();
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
    const key = 'edulab-gjlk-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'shower-near', 'stun-near', 'hook-near', 'qc-near', 'chill-near', 'reject-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.quar = true; quarantineFail(); }
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  stepLine(0.001);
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
  stepLine(STILL ? 0 : dt);
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjSlaughter = {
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
  setLine(o) { Object.assign(P, o); applyParams(); },
  quarantineFail,
  quarantinePass,
  checkQI,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      speed: P.speed,
      wt: P.wt,
      qi: calcQI(),
      qiOk: qiOk(),
      quar: P.quar,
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
  railBuild();
  carcassBuild();
  showerBuild();
  stunBuild();
  qcBuild();
  rejectBuild();
  chillBuild();
  panelBuild();
  drawScreenInit();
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
  window.__gjSlaughter.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-slaughter] boot failed:', err);
}
window.addEventListener('resize', onResize);
