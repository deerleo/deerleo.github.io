/* EduLab · 工匠学院 lab-gj-health-care.js — 保健调理（刮痧拔罐）三维互动实训（保健调理师方向）
   自研实现：three.js r170 程序化建模（人体仿真模型+TubeGeometry 经络线），零外部资产、零外部模型（在 mto 精简骨架上整编）。
   培训依据：《保健调理师国家职业技能标准》（2025 年版）职业编码 4-10-04-01（人社厅发〔2025〕35 号颁布）。
     职业定义「运用中医经络腧穴理论知识，使用刮具、罐具、砭具等器具和相关介质，在顾客体表特定部位进行
     刮痧、拔罐、砭术等保健调理操作的人员」；
     知识点对应「经络和腧穴基本知识」「刮痧、拔罐、砭术等的禁忌证及注意事项」层级，
     技能对应「能对颈肩部经脉进行刮痧、拔罐、砭术操作」与风池、大椎、肩井、肩髃、肩髎、肩贞、天宗等常用穴位（标准原文），
     培训场地要求（床位/消毒设施/人体仿真模型/罐具刮具砭具介质）标准原文；力度/时长参数窗口与调理指数为教学口径（页面注明）。
     本页为保健调理教学示意，不涉医疗诊断与治疗建议。
   教学核心：调理室场景（调理床/经络铜人（人体仿真模型）/器具架/消毒柜）+
     点选经络线高亮（任脉/膀胱经/胆经三线+穴位球）+
     力度/时长 → 调理适宜指数联动（教学式：TI = 1 − 0.3×|力度−3|/2 − 0.3×|时长−15|/15，≥0.70 合格）+
     禁忌证提示分支双向（皮肤破损/过饱过饥等 → 暂停告警 / 恢复 → 清警）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|bronze-near|cup-near|guasha-near|bed-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  pressMin: 1, pressMax: 5, pressNom: 3,   // 操作力度档 1~5（标称 3）
  durMin: 5, durMax: 30, durNom: 15,       // 单部位时长 min（标称 15）
  tiOk: 0.70,                              // 调理适宜指数合格线
};

const P = { press: SPEC.pressNom, dur: SPEC.durNom, taboo: false };

// 调理适宜指数（教学式）：TI = 1 − 0.3×|力度−3|/2 − 0.3×|时长−15|/15
const calcTI = () => Math.max(0, +(1 - 0.3 * Math.abs(P.press - 3) / 2 - 0.3 * Math.abs(P.dur - 15) / 15).toFixed(2));
const tiOk = () => calcTI() >= SPEC.tiOk && !P.taboo;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 保健调理室。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0xa8a29a, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x6e6a62, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  bronze: () => stdMat(0xb08d57, 0.45, 0.65),
  meridianA: () => new THREE.MeshStandardMaterial({ color: 0xd85a3a, roughness: 0.5, emissive: 0x30100a }),
  meridianB: () => new THREE.MeshStandardMaterial({ color: 0x3a8fd8, roughness: 0.5, emissive: 0x0a1a30 }),
  meridianC: () => new THREE.MeshStandardMaterial({ color: 0x3fbf6f, roughness: 0.5, emissive: 0x0a3018 }),
  bed: () => stdMat(0x6e5640, 0.7, 0.05),
  mattress: () => stdMat(0xd8cdbd, 0.85, 0.0),
  sheet: () => stdMat(0xe8e2d4, 0.95, 0.0),
  cup: () => new THREE.MeshStandardMaterial({ color: 0x9fc8d8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 }),
  guasha: () => stdMat(0x8a6a4f, 0.5, 0.2),
  oilBottle: () => stdMat(0x7fa8b8, 0.3, 0.3),
  cabinet: () => stdMat(0x3d6a8f, 0.55, 0.3),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampG: () => stdMat(0x37c46f, 0.4, 0), lampY: () => stdMat(0xd8b53a, 0.4, 0), lampR: () => stdMat(0xd8453a, 0.4, 0),
  lampShade: () => stdMat(0x3a4249, 0.55, 0.4),
  lampWarm: () => new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc878, emissiveIntensity: 1.6 }),
  tableW: () => stdMat(0x6e5640, 0.75, 0.05),
  panelBody: () => stdMat(0x2b3238, 0.6, 0.3),
  acuPoint: () => stdMat(0xd8453a, 0.4, 0.2),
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
  { key: 'bronze', name: '经络铜人（人体仿真模型）', anchor: [6, 2.2, -2], desc: '培训场地要求「人体仿真模型」——中医经络腧穴理论的直观教具；标准知识「经络和腧穴基本知识」（经络的组成/生理功能）。' },
  { key: 'merA', name: '任脉（示教线）', anchor: [6, 2.4, -1.6], desc: '经络示教线之一（前正中线走向示意）：经络的组成与生理功能是标准知识要求——点选高亮观察走向。' },
  { key: 'merB', name: '膀胱经（示教线）', anchor: [5.85, 2.3, -2.35], desc: '背部两条膀胱经走向（示意）：拔罐、刮痧常沿背部经脉操作——「能对颈肩部经脉进行刮痧、拔罐、砭术操作」。' },
  { key: 'acu', name: '常用穴位（风池/大椎/肩井/天宗）', anchor: [6, 2.85, -2.3], desc: '标准技能条目原文穴位：风池、大椎、肩井、肩髃、肩髎、肩贞、天宗等常用穴位定位（红色小球标记）。' },
  { key: 'cup', name: '罐具（玻璃罐）', anchor: [-1.6, 1.3, 0.4], desc: '标准器具「罐具」：闪火/抽气法吸附于体表——本页吸附动画与力度档联动（力度过大即风险）。' },
  { key: 'guasha', name: '刮具（刮痧板）', anchor: [-1.6, 1.3, -0.5], desc: '标准器具「刮具」：蘸介质沿经脉单向刮拭——本页刮拭动画与时长联动（时间过长损伤皮肤）。' },
  { key: 'oil', name: '介质瓶', anchor: [-3.2, 1.2, 0], desc: '标准器具「相关介质」：刮痧油/润滑介质减少摩擦损伤——介质种类与选用是标准知识要求。' },
  { key: 'bed', name: '调理床', anchor: [-6, 0.9, 0], desc: '培训场地要求「床位」：俯卧/仰卧体位摆放与巾垫更换——操作前体位与隐私保护是服务基础。' },
  { key: 'cab', name: '消毒柜', anchor: [-10.5, 1.4, -3], desc: '培训场地要求「消毒设施」：罐具刮具一客一消毒——「符合安全、卫生」是场地硬要求。' },
  { key: 'panel', name: '读数屏', anchor: [1, 5.2, -6], desc: '工位读数屏：力度档、时长与调理适宜指数实时读数（教学演示面板）。' },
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
machine.name = 'health-care-room';

let cupGroup = null;      // 罐具（吸附动画）
let guashaMesh = null;    // 刮痧板（刮拭动画）
let cupTarget = new THREE.Vector3(-4.6, 2.05, -0.3);
let screenMesh = null;

function sphereGeo(r) { return new THREE.SphereGeometry(r, 12, 10); }

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 20), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(7, 0.02, 6), CM.zoneA(), { p: [-6, 0.02, 0] }));
  machine.add(mesh(box(5, 0.02, 5), CM.zoneB(), { p: [6, 0.02, -2] }));
  machine.add(mesh(box(4.6, 0.02, 3.2), CM.zoneC(), { p: [-1.6, 0.02, 0] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
}

function bedBuild() {
  const g = partGroup(machine, 'bed');
  g.add(mesh(box(4.6, 0.3, 2.0), CM.bed(), { p: [-6, 0.55, 0], cast: true, name: 'part-bed' }));
  g.add(mesh(box(4.2, 0.16, 1.7), CM.mattress(), { p: [-6, 0.78, 0], recv: true }));
  g.add(mesh(box(4.0, 0.05, 1.5), CM.sheet(), { p: [-6, 0.89, 0] }));
  g.add(mesh(box(0.7, 0.16, 0.9), CM.sheet(), { p: [-7.6, 0.99, 0] })); // 枕
  for (const [x, z] of [[-8, -0.8], [-4, -0.8], [-8, 0.8], [-4, 0.8]]) {
    g.add(mesh(box(0.14, 0.4, 0.14), CM.steelD(), { p: [x, 0.2, z] }));
  }
}

function bronzeBuild() {
  const g = partGroup(machine, 'bronze');
  const bg = new THREE.Group();
  bg.position.set(6, 0, -2);
  // 头+颈
  bg.add(mesh(sphereGeo(0.28), CM.bronze(), { p: [0, 3.18, 0], cast: true, name: 'part-bronze' }));
  bg.add(mesh(cyl(0.09, 0.1, 0.22, 10), CM.bronze(), { p: [0, 2.88, 0] }));
  // 躯干（胸腹+骨盆）
  bg.add(mesh(new THREE.CapsuleGeometry(0.34, 0.9, 6, 14), CM.bronze(), { p: [0, 2.28, 0], cast: true, name: 'part-bronze' }));
  bg.add(mesh(box(0.52, 0.36, 0.34), CM.bronze(), { p: [0, 1.56, 0], cast: true }));
  // 双臂+双腿
  for (const sx of [-1, 1]) {
    bg.add(mesh(new THREE.CapsuleGeometry(0.1, 0.62, 5, 10), CM.bronze(), { p: [sx * 0.46, 2.42, 0], r: [0, 0, sx * 0.16], cast: true, name: 'part-bronze' }));
    bg.add(mesh(new THREE.CapsuleGeometry(0.13, 0.78, 5, 10), CM.bronze(), { p: [sx * 0.18, 0.98, 0], cast: true, name: 'part-bronze' }));
    bg.add(mesh(box(0.16, 0.1, 0.4), CM.bronze(), { p: [sx * 0.18, 0.5, 0.08], cast: true }));
  }
  // 底座
  bg.add(mesh(cyl(0.7, 0.85, 0.24, 18), CM.steelD(), { p: [0, 0.12, 0] }));
  g.add(bg);
  // 经络线（TubeGeometry 示教线）
  const mkMer = (pts, mat, key) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const tube = mesh(new THREE.TubeGeometry(curve, 40, 0.022, 8), mat, { name: 'part-' + key });
    g.add(tube);
    return tube;
  };
  mkMer([[6, 1.62, -1.63], [6, 2.0, -1.67], [6, 2.5, -1.67], [6, 2.82, -1.64]], CM.meridianA(), 'merA');
  mkMer([[5.8, 2.8, -2.26], [5.82, 2.4, -2.36], [5.86, 2.0, -2.4], [5.9, 1.6, -2.34]], CM.meridianB(), 'merB');
  mkMer([[6.2, 2.8, -2.26], [6.18, 2.4, -2.36], [6.14, 2.0, -2.4], [6.1, 1.6, -2.34]], CM.meridianB(), 'merB');
  // 常用穴位球（风池/大椎/肩井/天宗）
  const acu = [[6, 3.05, -2.22], [6, 2.84, -2.28], [6.28, 2.68, -2.16], [6.26, 2.3, -2.28]];
  for (const [x, y, z] of acu) {
    g.add(mesh(sphereGeo(0.055), CM.acuPoint(), { p: [x, y, z], name: 'part-acu' }));
  }
}

function toolBuild() {
  const g = partGroup(machine, 'cup');
  // 器具台
  g.add(mesh(box(3.6, 0.12, 1.6), CM.tableW(), { p: [-1.6, 0.95, 0], cast: true }));
  for (const [x, z] of [[-3.2, -0.6], [0, -0.6], [-3.2, 0.6], [0, 0.6]]) {
    g.add(mesh(box(0.12, 0.9, 0.12), CM.steelD(), { p: [x, 0.45, z] }));
  }
  // 玻璃罐×3（其中一个做吸附动画）
  cupGroup = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const c = mesh(cyl(0.16, 0.2, 0.28, 14), CM.cup(), { p: [-0.5 + i * 0.5, 1.16, 0.4], name: i === 0 ? 'part-cup' : undefined });
    cupGroup.add(c);
  }
  g.add(cupGroup);
  // 刮痧板 + 介质瓶
  guashaMesh = mesh(box(0.42, 0.07, 0.22), CM.guasha(), { p: [-1.6, 1.06, -0.5], r: [0, 0.4, 0], name: 'part-guasha' });
  g.add(guashaMesh);
  g.add(mesh(cyl(0.1, 0.12, 0.3, 12), CM.oilBottle(), { p: [-2.8, 1.16, 0], name: 'part-oil' }));
}

function cabBuild() {
  const g = partGroup(machine, 'cab');
  g.add(mesh(box(1.8, 2.2, 1.2), CM.cabinet(), { p: [-10.5, 1.1, -3], cast: true, name: 'part-cab' }));
  g.add(mesh(box(0.9, 1.6, 0.06), CM.screen(), { p: [-10.5, 1.1, -2.38] }));
  g.add(mesh(cyl(0.08, 0.08, 0.14, 8), CM.lampG(), { p: [-10.5, 2.3, -2.35] }));
}

function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(4.2, 2.2, 0.16), CM.panelBody(), { p: [1, 5.1, -6.4], cast: true, name: 'part-panel' }));
  screenMesh = mesh(box(3.6, 1.7, 0.06), CM.screenFace(), { p: [1, 5.1, -6.28] });
  g.add(screenMesh);
}

/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

let cupT = 0;      // 拔罐吸附动画相位
let guashaT = 0;   // 刮拭动画相位

function applyParams() {
  if (screenMesh) drawScreen();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d1a14'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8b8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`操作力度 ${P.press.toFixed(1)} 档`, 40, 90);
  ctx.fillText(`单部位时长 ${P.dur.toFixed(0)} min`, 40, 160);
  const ti = calcTI();
  ctx.fillStyle = tiOk() ? '#4ad07e' : '#e0b34a';
  ctx.fillText(`调理适宜指数 ${ti.toFixed(2)} ${tiOk() ? '✓' : '⚠'}`, 40, 240);
  ctx.fillStyle = P.taboo ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(P.taboo ? '禁忌证命中：暂停调理' : '常规调理·一客一消毒', 40, 310);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  // 拔罐吸附动画：罐具在器具台与吸附位之间往复
  if (cupGroup) {
    cupT += dt * 0.5;
    const k = (Math.sin(cupT) + 1) / 2;
    cupGroup.position.lerpVectors(new THREE.Vector3(0, 0, 0), cupTarget.clone().sub(new THREE.Vector3(-0.5, 1.16, 0.4)), k * 0.9);
  }
  // 刮拭动画：刮板在器具台上方小幅摆动（蘸介质演示）
  if (guashaMesh) {
    guashaT += dt * 0.8;
    const k = (Math.sin(guashaT) + 1) / 2;
    guashaMesh.position.set(-1.75 + k * 0.3, 1.06, -0.35 - k * 0.3);
    guashaMesh.rotation.y = 0.4 + k * 0.5;
  }
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

function tabooOn() {
  if (P.taboo) return;
  P.taboo = true;
  setAlarm('禁忌证告警：顾客存在皮肤破损/过饱过饥等禁忌情形——暂停调理，沟通确认后再评估（标准：刮痧、拔罐、砭术等的禁忌证及注意事项）');
  applyParams();
}

function tabooOff() {
  if (!P.taboo) return;
  P.taboo = false;
  clearAlarm();
  toast('✓ 禁忌情形已排除：沟通记录完毕，恢复调理安排', 'ok', 3200);
  applyParams();
}

function checkTI() {
  const ti = calcTI();
  const bad = !tiOk();
  showEval('调理参数复核（教学口径）', [
    ['操作力度', `${P.press.toFixed(1)} 档（标称 3，勿用暴力）`, P.press >= 4.5 || P.press <= 1.5],
    ['单部位时长', `${P.dur.toFixed(0)} min（标称 15，过长伤皮肤）`, P.dur > 25 || P.dur < 8],
    ['调理适宜指数', `${ti.toFixed(2)}`, !tiOk()],
    ['禁忌证核查', P.taboo ? '命中（暂停中）' : '已核查 ✓', P.taboo],
  ], bad ? '参数不适宜——按「力度回中 / 时长回窗」的方向调整；力度手法以顾客可耐受为度。' : '参数适宜且禁忌已核查——按介质+器具规范继续操作。');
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
  front: { pos: [0, 5, 22], tgt: [-1, 2, -1] },
  side: { pos: [22, 6, 8], tgt: [0, 2, 0] },
  left: { pos: [-22, 7, 12], tgt: [-6, 1.6, 0] },
  right: { pos: [22, 7, 12], tgt: [4, 2, 0] },
  top: { pos: [0, 20, 6], tgt: [0, 1.2, 0] },
  near: { pos: [4, 4, 12], tgt: [0, 1.8, 0] },
  far: { pos: [24, 12, 28], tgt: [0, 2, 0] },
  'bronze-near': { pos: [2.5, 3.2, 1.5], tgt: [6, 2.4, -1.8] },
  'cup-near': { pos: [-3.2, 2.2, 3.2], tgt: [-1.5, 1.1, 0.2] },
  'guasha-near': { pos: [-2.8, 2.4, 2.2], tgt: [-4.4, 1.7, -0.2] },
  'bed-near': { pos: [-3, 2.6, 4], tgt: [-6, 0.9, 0] },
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
  { q: '保健调理师的职业定义核心是？', opts: ['医疗诊断治疗', '运用经络腧穴理论，用刮具罐具砭具和介质在体表做刮痧拔罐砭术保健调理', '药品处方', '康复器械维修'], correct: 1, why: '职业定义原文：运用中医经络腧穴理论知识，使用刮具、罐具、砭具等器具和相关介质，在顾客体表特定部位进行刮痧、拔罐、砭术等保健调理操作——保健调理非医疗诊治。' },
  { q: '「人体仿真模型」在培训场地要求中的作用是？', opts: ['装饰陈设', '经络腧穴示教直观教具——配合罐具刮具砭具和介质练习', '陪练机器人', '量体重'], correct: 1, why: '标准培训场地要求：床位、消毒设施、人体仿真模型以及常用罐具、刮具、砭具和介质——仿真模型用于经络腧穴定位示教（本页经络铜人）。' },
  { q: '拔罐操作力度档过大（>4.5 档）的风险是？', opts: ['效果更好', '皮肤损伤风险上升——力度以顾客可耐受为度', '罐更容易吸住', '没有影响'], correct: 1, why: '教学式对过大力度惩罚——操作强度须以顾客可耐受为度，暴力操作即损伤风险（本页力度滑块联动）。' },
  { q: '刮痧单部位时长过长（>25min）的后果是？', opts: ['出痧越多越好', '皮肤损伤风险上升——时长在窗口内为宜', '介质更省', '没有影响'], correct: 1, why: '教学式对过长时长惩罚——单部位时长过长损伤皮肤（本页时长滑块联动），标准要求掌握操作注意事项。' },
  { q: '发现顾客皮肤破损/过饱过饥等情形应？', opts: ['照常操作', '暂停调理——沟通确认后再评估（禁忌证及注意事项）', '加大力度', '只换部位'], correct: 1, why: '标准知识「刮痧、拔罐、砭术等的禁忌证及注意事项」——命中禁忌证即暂停并沟通评估（本页禁忌分支演示）。' },
  { q: '下列哪组是标准列出的颈肩部常用穴位？', opts: ['合谷、内关、足三里', '风池、大椎、肩井、天宗', '涌泉、太溪、三阴交', '太阳、印堂、迎香'], correct: 1, why: '标准技能条目原文：能对颈肩部风池、大椎、肩井、肩髃、肩髎、肩贞、天宗等常用穴位进行刮痧、拔罐、砭术操作（本页铜人穴位球标记）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '经络认知/器具联动/禁忌分支/调理检验四关都过了，保健调理的要点就算过关。' : '回看第 3/4/5 章，重点复习力度时长联动与禁忌证分支。'}</p></div>`;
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
  title: '调理室总览与保健调理师职责',
  lesson: `<p>职业定义「运用中医<b>经络腧穴理论知识</b>，使用<b>刮具、罐具、砭具</b>等器具和<b>相关介质</b>，在顾客体表特定部位进行<b>刮痧、拔罐、砭术</b>等保健调理操作的人员」。</p><p>调理室布局（培训场地要求：床位/消毒设施/人体仿真模型/罐具刮具砭具介质）：左侧调理床与器具台、右侧经络铜人（人体仿真模型）+消毒柜。本页为保健调理教学示意，不涉医疗诊断。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['操作力度', 'pr'], ['时长', 'du'], ['适宜指数', 'ti'], ['禁忌核查', 'tb'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pr', `${P.press.toFixed(1)} 档`);
      hud.set('du', `${P.dur.toFixed(0)} min`);
      hud.set('ti', `${calcTI().toFixed(2)} ${tiOk() ? '✓' : '⚠'}`);
      hud.set('tb', P.taboo ? '命中 ⚠' : '已核查 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 5, 22], tgt: [-1, 2, -1] },
});
CHAPTERS.push({
  title: '经络铜人与经络认知',
  lesson: `<p>标准知识「<b>经络和腧穴基本知识</b>」：经络的组成、腧穴的定位、经络的生理功能。培训场地要求的「<b>人体仿真模型</b>」即本页经络铜人——任脉（红）、膀胱经（蓝）示教线+风池/大椎/肩井/天宗穴位球标记。</p><p>点选铜人上的经络线与穴位球查看说明——腧穴定位是刮痧拔罐砭术操作的取效前提。</p>`,
  mount(c) {
    const hud = hudCard([
      ['经络组成', 'mc'], ['腧穴定位', 'ac'], ['生理功能', 'pf'], ['示教线', 'ml'],
    ]);
    c.appendChild(hud.el);
    hud.set('mc', '十二经脉+奇经');
    hud.set('ac', '骨度分寸法');
    hud.set('pf', '运行气血');
    hud.set('ml', '点选高亮');
  },
  hud(c) { const h = hudCard([['经络', 'p'], ['腧穴', 'a']]); c.appendChild(h.el); h.set('p', '示教线三条'); h.set('a', '穴位球标记'); return h; },
  cam: { pos: [2.5, 3.2, 1.5], tgt: [6, 2.4, -1.8] },
});
CHAPTERS.push({
  title: '拔罐操作与力度联动',
  lesson: `<p><b>罐具</b>（玻璃罐/抽气罐）通过闪火/抽气吸附于体表——吸附力与<b>操作力度</b>档相关（标称 3 档）：力度过大即皮肤损伤风险，以顾客可耐受为度。</p><p>本页罐具吸附动画+力度滑块联动：力度档进入读数屏与调理适宜指数（教学式 TI 对过大力度惩罚）。「能对颈肩部经脉进行刮痧、拔罐、砭术操作」是标准技能条目。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '操作力度', min: SPEC.pressMin, max: SPEC.pressMax, step: 0.5, value: P.press, unit: ' 档', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ press: v }); this._sync(); } }));
    const hud = hudCard([
      ['力度档', 'pr'], ['耐受度', 'td'], ['适宜指数', 'ti'], ['倾向', 'tn'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pr', `${P.press.toFixed(1)} 档`);
      hud.set('td', P.press >= 4.5 ? '过重 ⚠' : P.press <= 1.5 ? '过轻' : '可耐受 ✓');
      hud.set('ti', calcTI().toFixed(2));
      hud.set('tn', P.press >= 4.5 ? '损伤风险' : P.press <= 1.5 ? '刺激不足' : '适宜');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3.2, 2.2, 3.2], tgt: [-1.5, 1.1, 0.2] },
});
CHAPTERS.push({
  title: '刮痧操作与时长联动',
  lesson: `<p><b>刮具</b>（刮痧板）蘸介质沿经脉<b>单向刮拭</b>——单部位时长标称 <b>15 min</b>：过长损伤皮肤，过短刺激不足。</p><p>本页刮板沿背部经脉往返动画+时长滑块联动（TI 对过长时长惩罚）。介质（刮痧油）减少摩擦损伤——「相关介质的种类与选用」是标准知识要求。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '单部位时长', min: SPEC.durMin, max: SPEC.durMax, step: 1, value: P.dur, unit: ' min', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ dur: v }); this._sync(); } }));
    const hud = hudCard([
      ['时长', 'du'], ['窗口', 'win'], ['适宜指数', 'ti'], ['刮拭节奏', 'rz'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('du', `${P.dur.toFixed(0)} min`);
      hud.set('win', P.dur > 25 ? '过长 ⚠' : P.dur < 8 ? '过短' : '窗口内 ✓');
      hud.set('ti', calcTI().toFixed(2));
      hud.set('rz', '单向匀速·蘸介质');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2.8, 2.4, 2.2], tgt: [-4.4, 1.7, -0.2] },
});
CHAPTERS.push({
  title: '禁忌证提示分支（双向）',
  lesson: `<p>标准知识「<b>刮痧、拔罐、砭术等的禁忌证及注意事项</b>」：皮肤破损/感染、过饱过饥、出血倾向、孕妇腰腹等情形禁忌或慎用。</p><p><b>双向演示</b>：注入禁忌工况 → 「禁忌证告警」+暂停调理；排除禁忌+沟通确认 → 清警恢复安排——「先核查禁忌、再动手操作」是硬规矩。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '无禁忌（常态）'], ['tb', '注入禁忌工况']], P.taboo ? 'tb' : 'ok', (k) => { k === 'tb' ? tabooOn() : tabooOff(); this._sync(); }));
    c.appendChild(mkWideBtn('调理参数复核', () => checkTI(), true));
    const hud = hudCard([
      ['禁忌核查', 'tb'], ['状态灯', 'lp'], ['处置', 'act'], ['记录', 'rc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tb', P.taboo ? '命中 ⚠' : '已核查 ✓');
      hud.set('lp', P.taboo ? '红 ⚠' : '绿 ✓');
      hud.set('act', P.taboo ? '暂停·沟通确认' : '按规范操作');
      hud.set('rc', '沟通留痕');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 4, 12], tgt: [0, 1.8, 0] },
});
CHAPTERS.push({
  title: '常用穴位与颈肩部调理',
  lesson: `<p>标准技能条目原文：「能对颈肩部经脉进行刮痧、拔罐、砭术操作」「能对颈肩部<b>风池、大椎、肩井、肩髃、肩髎、肩贞、天宗</b>等常用穴位进行刮痧、拔罐、砭术操作」。</p><p>本页铜人穴位球即取其中四穴（风池/大椎/肩井/天宗）示意——颈肩部调理是二级技能的代表性操作（适宜证、操作顺序与注意事项见标准条目）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['颈肩经脉', 'jj'], ['风池', 'fc'], ['大椎', 'dz'], ['肩井/天宗', 'jt'],
    ]);
    c.appendChild(hud.el);
    hud.set('jj', '刮痧+拔罐');
    hud.set('fc', '后发际凹陷');
    hud.set('dz', '第七颈椎棘突下');
    hud.set('jt', '肩峰与大椎连线');
  },
  hud(c) { const h = hudCard([['穴位', 'p'], ['操作', 'o']]); c.appendChild(h.el); h.set('p', '定位取穴'); h.set('o', '颈肩部调理'); return h; },
  cam: { pos: [2.5, 3.2, 1.5], tgt: [6, 2.4, -1.8] },
});
CHAPTERS.push({
  title: '调理后观察与服务收尾',
  lesson: `<p>调理后观察：局部痧象/罐斑颜色与顾客反应记录；器具<b>一客一消毒</b>（培训场地要求的消毒设施）；巾单更换——「符合安全、卫生」是场地硬要求。</p><p>服务收尾四步：观察记录 → 器具消毒归位 → 巾单更换 → 复核参数与禁忌留痕（本页复核弹层收口）。保健调理不涉医疗诊断，异常情形应建议就医。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('调理参数复核', () => checkTI(), true));
    const hud = hudCard([
      ['痧象记录', 'sx'], ['器具消毒', 'xd'], ['巾单更换', 'dg'], ['就医边界', 'jy'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sx', '颜色/反应留痕');
      hud.set('xd', '一客一消毒');
      hud.set('dg', '每客更换');
      hud.set('jy', '异常建议就医');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3, 2.6, 4], tgt: [-6, 0.9, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：职业定义、仿真模型作用、力度风险、时长后果、禁忌处置与常用穴位。六题全对，保健调理的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [0, 3, 0] },
});

function resetAll() {
  clearAlarm();
  P.press = SPEC.pressNom;
  P.dur = SPEC.durNom;
  P.taboo = false;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'bronze-near', 'cup-near', 'guasha-near', 'bed-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { tabooOn(); }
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
  stepAnim(0.001);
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
  stepAnim(STILL ? 0 : dt);
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjHealthCare = {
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
  setLine,
  tabooOn,
  tabooOff,
  checkTI,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      press: P.press,
      dur: P.dur,
      ti: calcTI(),
      tiOk: tiOk(),
      taboo: P.taboo,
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
  bedBuild();
  bronzeBuild();
  toolBuild();
  cabBuild();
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
  window.__gjHealthCare.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-health-care] boot failed:', err);
}
window.addEventListener('resize', onResize);
