/* EduLab · 工匠学院 lab-gj-boiler-water.js — 锅炉水质处理三维互动实训（工业水处理方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为水处理间重建）。
   培训依据：〈工业锅炉水处理〉教学参考口径，国家职业标准文本未入库（锅炉水处理相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为工业锅炉水处理通用词）；
     结垢速率 S = max(0, 6×H − 0.005×D)（mm/月，教学式：H=给水硬度 mmol/L，D=加药量 mL/min）；
     炉水 pH = 8.9 + 0.03×D − 10×H（教学式，目标 9~11）；
     传热恶化分支双向：S > 0.5 mm/月 → 结垢告警+受热面红热 / 回窗 → 清警；
     页面读数为教学口径演示值（非真实水处理参数表）。
   教学核心：水处理间（钠离子交换器/除氧器/加药装置/锅炉汽包剖视）+ 水处理流程（软化→除氧→加药→锅水）+
     受热面结垢随硬度/加药量生长 + 超限红热告警。
   教学参数：给水硬度 H 0.02~0.20 mmol/L（标称 0.08）；加药量 D 0~100 mL/min（标称 50）；结垢阈值 0.5 mm/月。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|exchanger-near|deox-near|dosing-near|drum-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  hMin: 0.02, hMax: 0.20, hNom: 0.08,  // 给水硬度 mmol/L（标称 0.08）
  dMin: 0, dMax: 100, dNom: 50,         // 加药量 mL/min（标称 50）
  sLimit: 0.5,                           // 结垢阈值 mm/月
};

const P = { h: SPEC.hNom, d: SPEC.dNom };
const state = { alarm: null };

// 结垢速率（教学式）：S = max(0, 6×H − 0.005×D)（mm/月）
const calcS = () => +Math.max(0, 6 * P.h - 0.005 * P.d).toFixed(2);
// 炉水 pH（教学式）：pH = 8.5 + 0.02×D − 10×H
const calcPH = () => +(8.9 + 0.03 * P.d - 10 * P.h).toFixed(2);
// 传热恶化判定
const overScale = () => calcS() > SPEC.sLimit;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 水处理间。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  controls.minDistance = 1.6;
  controls.maxDistance = 60;
  controls.target.set(0, 1, 0);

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

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  floor: () => stdMat(0x8f959b, 0.85, 0.05),
  wall: () => stdMat(0x6d747c, 0.9, 0.05),
  bedIron: () => stdMat(0x5d6a5e, 0.6, 0.35),
  vessel: () => stdMat(0xb9bfc6, 0.35, 0.7),
  vesselD: () => stdMat(0x565d64, 0.4, 0.7),
  resin: () => stdMat(0x35a06a, 0.5, 0.1),
  water: () => new THREE.MeshStandardMaterial({ color: 0x3a8a96, roughness: 0.15, transparent: true, opacity: 0.35 }),
  scale: () => stdMat(0xd8cdb0, 0.9, 0.05),
  hotMetal: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.5, emissive: 0x8a1a08, emissiveIntensity: 0.35 });
    m.userData.keepEmissive = true;
    return m;
  },
  pipe: () => stdMat(0x9aa2ab, 0.4, 0.6),
  pipeBlue: () => stdMat(0x3a6a9f, 0.4, 0.5),
  dosing: () => stdMat(0xd8b53a, 0.5, 0.2),
  pump: () => stdMat(0x2b3238, 0.45, 0.5),
  drum: () => stdMat(0xc8ced6, 0.45, 0.5),
  steam: () => new THREE.MeshStandardMaterial({ color: 0xdfe9f2, roughness: 0.2, transparent: true, opacity: 0.18 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  panel: () => stdMat(0xe8e4d8, 0.6, 0.1),
  handle: () => stdMat(0x37c46f, 0.4, 0.1),
  dial: () => stdMat(0x2b3238, 0.5, 0.5),
  line: () => stdMat(0xe8e4d8, 0.8, 0.0),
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

/* 部件注册表（点选识别 + 标签，≥8） */
const partByKey = {};
const PARTS = [
  { key: 'exchanger', name: '钠离子交换器', anchor: [-2.3, 1.5, -1.0], desc: '钠离子交换器：树脂吸附 Ca²⁺/Mg²⁺ 换出 Na⁺，把硬水变软水——观察窗可见树脂层；树脂失效后用盐水再生（教学口径）。' },
  { key: 'deox', name: '热力除氧器', anchor: [-2.3, 1.35, 1.4], desc: '热力除氧器：加热给水至饱和温度，把溶解氧赶出来——溶解氧超标会点蚀腐蚀管道与受热面（本页剖视示水面）。' },
  { key: 'dosing', name: '加药装置', anchor: [0.3, 0.95, 1.9], desc: '加药装置：向锅水注入磷酸盐等药剂，使残余硬度形成悬浮渣随排污排出——加药量 D 是本页防垢的核心参数（教学口径）。' },
  { key: 'pump', name:'加药泵', anchor: [0.95, 0.65, 1.9], desc: '加药泵：按设定流量把药剂定量注入锅水——泵行程决定 D；本页滑块直接联动泵送量（教学演示）。' },
  { key: 'drum', name: '锅炉汽包（剖视）', anchor: [2.3, 1.8, -0.9], desc: '锅炉汽包：汽水分离的「心脏」——剖视可见水空间与水面；水质差的锅水会在受热面结垢（本页联动对象）。' },
  { key: 'tubes', name: '受热面管排', anchor: [2.3, 0.75, -0.9], desc: '受热面管排：火焰侧吸热面——结垢层是隔热层，S 超过 0.5mm/月 传热恶化、管壁红热甚至爆管（本页分支演示）。' },
  { key: 'scale', name: '水垢层', anchor: [2.05, 1.0, -0.9], desc: '水垢层：CaCO₃ 等沉积在管内壁——厚度随硬度与加药不足增长；本页管排外圈米色层即垢（联动可视化）。' },
  { key: 'screen', name: '水质监测屏', anchor: [-1.2, 1.5, 2.35], desc: '水质监测屏：给水硬度 H / 加药量 D / 结垢速率 S / 炉水 pH 实时显示——pH 目标 9~11、S 阈值 0.5mm/月（教学口径）。' },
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

let station = new THREE.Group();
station.name = 'boiler-water';

let scaleMeshes = [];   // 垢层（随 S 生长）
let hotTubes = null;    // 受热面管排（告警红热）
let screenMesh = null;  // 水质监测屏
let steamMesh = null;   // 除氧蒸汽

let envMats = null;
function applySceneTheme() {
  if (!envMats) return;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  envMats.floor.color.set(dark ? 0x3a4048 : 0x8f959b);
  envMats.wall.color.set(dark ? 0x242a31 : 0x6d747c);
}
function floorBuild() {
  const mFloor = CM.floor(), mWall = CM.wall();
  envMats = { floor: mFloor, wall: mWall };
  station.add(mesh(box(10, 0.24, 8), mFloor, { p: [0, -0.12, 0], recv: true }));
  station.add(mesh(box(10, 5, 0.4), mWall, { p: [0, 2.5, -4.2], recv: true }));
  applySceneTheme();
}

function exchangerBuild() {
  const g = partGroup(station, 'exchanger');
  g.add(mesh(cyl(0.42, 0.42, 2.1, 22), CM.vessel(), { p: [-2.3, 1.35, -1.0], cast: true, name: 'part-exchanger' }));
  g.add(mesh(cyl(0.46, 0.46, 0.14, 22), CM.vesselD(), { p: [-2.3, 2.42, -1.0], cast: true, name: 'part-exchanger' }));
  g.add(mesh(cyl(0.46, 0.46, 0.14, 22), CM.vesselD(), { p: [-2.3, 0.32, -1.0], cast: true, name: 'part-exchanger' }));
  // 树脂观察窗
  g.add(mesh(box(0.34, 0.9, 0.05), CM.resin(), { p: [-1.86, 1.3, -1.0], name: 'part-exchanger' }));
  g.add(mesh(box(0.38, 0.96, 0.02), new THREE.MeshStandardMaterial({ color: 0x9fc4d0, roughness: 0.2, transparent: true, opacity: 0.3 }), { p: [-1.84, 1.3, -1.0], name: 'part-exchanger' }));
  // 支腿
  for (const [x, z] of [[-2.05, -1.2], [-2.55, -1.2], [-2.05, -0.8], [-2.55, -0.8]]) {
    g.add(mesh(box(0.08, 0.5, 0.08), CM.vesselD(), { p: [x, 0.25, z], name: 'part-exchanger' }));
  }
  // 进水管（蓝）与出水管
  g.add(mesh(cyl(0.05, 0.05, 1.6, 12), CM.pipeBlue(), { r: [0, 0, Math.PI / 2], p: [-1.5, 2.3, -1.0], name: 'part-exchanger' }));
  g.add(mesh(cyl(0.05, 0.05, 2.4, 12), CM.pipe(), { r: [Math.PI / 2, 0, 0], p: [-2.3, 0.7, 0.1], name: 'part-exchanger' }));
}

function deoxBuild() {
  const g = partGroup(station, 'deox');
  g.add(mesh(cyl(0.48, 0.48, 2.1, 22), CM.vessel(), { r: [Math.PI / 2, 0, 0], p: [-2.3, 1.35, 1.4], cast: true, name: 'part-deox' }));
  g.add(mesh(cyl(0.52, 0.52, 0.12, 22), CM.vesselD(), { r: [Math.PI / 2, 0, 0], p: [-2.3, 1.35, 0.35], name: 'part-deox' }));
  g.add(mesh(cyl(0.52, 0.52, 0.12, 22), CM.vesselD(), { r: [Math.PI / 2, 0, 0], p: [-2.3, 1.35, 2.45], name: 'part-deox' }));
  // 剖视水面
  g.add(mesh(cyl(0.36, 0.36, 1.8, 20), CM.water(), { r: [Math.PI / 2, 0, 0], p: [-2.3, 1.28, 1.4], name: 'part-deox' }));
  // 喷头与蒸汽
  g.add(mesh(cyl(0.16, 0.06, 0.18, 14), CM.vesselD(), { p: [-2.3, 2.0, 1.4], name: 'part-deox' }));
  steamMesh = mesh(sphereG(0.3), CM.steam(), { p: [-2.3, 2.25, 1.4], name: 'part-deox' });
  g.add(steamMesh);
  // 支座
  for (const z of [0.8, 2.0]) {
    g.add(mesh(box(0.5, 0.75, 0.2), CM.vesselD(), { p: [-2.3, 0.38, z], name: 'part-deox' }));
  }
}

function dosingBuild() {
  const g = partGroup(station, 'dosing');
  g.add(mesh(cyl(0.32, 0.32, 0.9, 18), CM.dosing(), { p: [0.3, 0.85, 1.9], cast: true, name: 'part-dosing' }));
  g.add(mesh(cyl(0.36, 0.36, 0.08, 18), CM.vesselD(), { p: [0.3, 1.32, 1.9], cast: true, name: 'part-dosing' }));
  g.add(mesh(cyl(0.03, 0.03, 0.4, 10), CM.pipe(), { p: [0.3, 1.55, 1.9], name: 'part-dosing' }));
  const g2 = partGroup(station, 'pump');
  g2.add(mesh(box(0.28, 0.26, 0.24), CM.pump(), { p: [0.95, 0.62, 1.9], cast: true, name: 'part-pump' }));
  g2.add(mesh(cyl(0.05, 0.05, 0.5, 12), CM.pipe(), { r: [0, 0, Math.PI / 2], p: [0.62, 0.62, 1.9], name: 'part-pump' }));
  // 加药管到锅炉
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(1.1, 0.62, 1.9), new THREE.Vector3(1.9, 0.5, 1.2), new THREE.Vector3(2.3, 0.5, 0.2), new THREE.Vector3(2.3, 0.9, -0.6)]);
  g2.add(mesh(new THREE.TubeGeometry(curve, 24, 0.035, 8, false), CM.pipe(), { name: 'part-pump' }));
}

function drumBuild() {
  const g = partGroup(station, 'drum');
  // 汽包（横置，近端玻璃观察盖可透视水空间——教学观察窗）
  g.add(mesh(cyl(0.62, 0.62, 2.2, 24, true), CM.drum(), { r: [Math.PI / 2, 0, 0], p: [2.3, 1.8, -0.9], cast: true, name: 'part-drum' }));
  g.add(mesh(new THREE.CircleGeometry(0.62, 24), CM.drum(), { r: [0, Math.PI, 0], p: [2.3, 1.8, -2.0], name: 'part-drum' }));
  g.add(mesh(cyl(0.66, 0.66, 0.14, 24), CM.vesselD(), { r: [Math.PI / 2, 0, 0], p: [2.3, 1.8, -2.0], cast: true, name: 'part-drum' }));
  g.add(mesh(cyl(0.64, 0.64, 0.1, 24), new THREE.MeshStandardMaterial({ color: 0x9fc4d0, roughness: 0.15, transparent: true, opacity: 0.22 }), { r: [Math.PI / 2, 0, 0], p: [2.3, 1.8, 0.16], name: 'part-drum' }));
  // 剖视水空间（透过玻璃盖可见）
  g.add(mesh(cyl(0.5, 0.5, 2.0, 22), CM.water(), { r: [Math.PI / 2, 0, 0], p: [2.3, 1.68, -0.9], name: 'part-drum' }));
  // 下降管到受热面
  g.add(mesh(cyl(0.09, 0.09, 0.9, 14), CM.pipe(), { p: [2.3, 0.95, -1.6], name: 'part-drum' }));
  // 受热面管排 ×3（红热管体+管顶沉积垢环随 S 增厚）
  const gT = partGroup(station, 'tubes');
  hotTubes = new THREE.Group();
  for (const dx of [-0.42, 0, 0.42]) {
    const t = mesh(cyl(0.11, 0.11, 1.35, 14), CM.hotMetal(), { p: [2.3 + dx, 0.62, -0.9], cast: true, name: 'part-tubes' });
    hotTubes.add(t);
    const sc = mesh(new THREE.TorusGeometry(0.115, 0.02, 8, 18), CM.scale(), { r: [Math.PI / 2, 0, 0], p: [2.3 + dx, 1.3, -0.9], name: 'part-scale' });
    sc.scale.setScalar(1);
    scaleMeshes.push(sc);
    gT.add(sc);
  }
  gT.add(hotTubes);
  // 基座
  g.add(mesh(box(1.6, 0.2, 2.6), CM.bedIron(), { p: [2.3, 0.1, -0.9], recv: true, name: 'part-drum' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.52, 0.42, 0.04), CM.screenFace(), { r: [0, 0.25, 0], p: [-1.15, 1.52, 2.33], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.6, 0.5, 0.06), CM.panel(), { r: [0, 0.25, 0], p: [-1.19, 1.5, 2.26], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.1, 1.0, 0.1), CM.vesselD(), { p: [-1.15, 0.85, 2.45], cast: true, name: 'part-screen' }));
}

function sphereG(r) { return new THREE.SphereGeometry(r, 14, 10); }
/* ============================== 状态与工艺动态 ============================== */

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`硬度 H = ${P.h.toFixed(2)} mmol/L`, 26, 58);
  ctx.fillText(`加药量 D = ${P.d.toFixed(0)} mL/min`, 26, 108);
  ctx.fillText(`炉水 pH = ${calcPH().toFixed(2)}（目标 9~11）`, 26, 158);
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(`结垢速率 S = ${calcS().toFixed(2)} mm/月`, 26, 214);
  ctx.fillStyle = overScale() ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(overScale() ? '传热恶化 ⚠ 受热面红热' : '水质窗口 正常 ✓', 26, 270);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText('结垢阈值 S = 0.5 mm/月（教学口径）', 26, 322);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText('结垢告警', 330, 270);
  }
  screenMesh.material.map.needsUpdate = true;
}

function applyParams() {
  drawScreen();
  // 垢层厚度随 S 生长（0~1.2mm/月 映射到 0~0.05u 厚度）
  const k = Math.min(1, calcS() / 1.2);
  for (const sc of scaleMeshes) {
    const s = 1 + k * 1.6;
    sc.scale.set(s, s, 1 + k * 2.5);
    sc.visible = calcS() > 0.02;
  }
  // 受热面红热
  if (hotTubes) {
    hotTubes.children.forEach((t) => { t.material.emissiveIntensity = overScale() ? 1.3 : 0.35; });
  }
}

function stepAnim(dt) {
  if (steamMesh) steamMesh.scale.setScalar(1 + Math.sin(performance.now() * 0.001) * 0.15);
}

function setLine(o) {
  Object.assign(P, o);
  if (overScale() && !(state.alarm && state.alarm.includes('结垢'))) {
    setAlarm('结垢告警：结垢速率 S = ' + calcS().toFixed(2) + ' mm/月 超过阈值 ' + SPEC.sLimit + '——传热恶化、受热面红热有爆管风险，加大加药或软化补水（教学口径）');
  } else if (!overScale() && state.alarm && state.alarm.includes('结垢')) {
    clearAlarm();
    toast('✓ 水质回窗：S ≤ 0.5 mm/月——受热面温度恢复正常', 'ok', 3200);
  }
  applyParams();
}

function checkEval() {
  const bad = !!state.alarm || overScale();
  showEval('水质工况复核（教学口径）', [
    ['给水硬度 H', `${P.h.toFixed(2)} mmol/L`, P.h > 0.15],
    ['加药量 D', `${P.d.toFixed(0)} mL/min`, false],
    ['炉水 pH', `${calcPH().toFixed(2)}`, calcPH() < 9 || calcPH() > 11],
    ['结垢速率 S', `${calcS().toFixed(2)} mm/月`, overScale()],
    ['受热面状态', overScale() ? '红热 ⚠' : '正常 ✓', overScale()],
    ['软化/除氧', '交换器+除氧器运行 ✓', false],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在结垢告警——优先加大加药量 D 或降低补给水硬度 H（S = max(0, 6H−0.005D)，教学式）。' : '水质窗口正常——硬度/加药/pH 均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.h = SPEC.hNom; P.d = SPEC.dNom;
  applyParams();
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


const camTween = { on: false, t: 0, dur: 1, p0: null, p1: null, g0: null, g1: null };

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
  front: { pos: [0.2, 2.1, 7.0], tgt: [0, 1.2, 0] },
  side: { pos: [7.2, 2.2, 0.3], tgt: [0.2, 1.2, 0] },
  left: { pos: [-5.2, 2.3, 1.6], tgt: [-2.0, 1.3, 0.2] },
  right: { pos: [5.2, 2.4, 3.2], tgt: [2.0, 1.2, -0.4] },
  top: { pos: [0.2, 7.0, 1.2], tgt: [0, 0.5, 0] },
  near: { pos: [1.2, 1.7, 3.4], tgt: [0.5, 1.2, 0] },
  far: { pos: [6.2, 3.6, 6.6], tgt: [0, 1.1, 0] },
  'exchanger-near': { pos: [-0.3, 1.9, 1.6], tgt: [-2.2, 1.35, -1.0] },
  'deox-near': { pos: [-0.8, 1.9, 2.9], tgt: [-2.3, 1.5, 1.4] },
  'dosing-near': { pos: [1.5, 1.5, 2.9], tgt: [0.5, 0.9, 1.9] },
  'drum-near': { pos: [3.6, 1.9, 1.2], tgt: [2.3, 1.5, -0.85] },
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
    const hits = raycaster.intersectObjects(station.children, true);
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
  { q: '钠离子交换器的核心作用是？', opts: ['给水加热除氧', '用树脂把 Ca²⁺/Mg²⁺ 换成 Na⁺，把硬水变软水', '向锅水加药', '汽水分离'], correct: 1, why: '树脂上的 Na⁺ 与水中的钙镁离子交换——硬度下降即「软化」，树脂失效后用盐水再生恢复（教学口径）。' },
  { q: '本页教学式 S = max(0, 6H − 0.005D)，H=0.08、D=50 时结垢速率是？', opts: ['0 mm/月', '0.23 mm/月——加药压住了残余硬度', '0.48 mm/月', '1.20 mm/月'], correct: 1, why: '6×0.08=0.48，减去加药项 0.25 → S=0.23mm/月——「硬度是根、加药是补偿」，两头都要管（教学式演示）。' },
  { q: '本页结垢阈值 S>0.5mm/月 触发红热告警，直接危害是？', opts: ['水变咸', '垢层隔热→传热恶化→管壁超温红热甚至爆管', 'pH 升高', '蒸汽变多'], correct: 1, why: '1mm 水垢的隔热效果相当于钢板的好几倍——受热面超温是锅炉爆管的主要诱因之一（本页分支演示）。' },
  { q: '热力除氧器的原理是？', opts: ['加药反应除氧', '把给水加热到饱和温度，让溶解氧逸出', '树脂吸附氧', '过滤除氧'], correct: 1, why: '气体溶解度随温度升高而下降——加热到饱和温度氧逸出；溶解氧不除会点蚀管道与受热面（教学口径）。' },
  { q: '炉水 pH 的教学目标区间是？', opts: ['6~7 中性', '9~11 弱碱性——防酸腐蚀并利于药剂成渣排污', '越高越好', '与水质无关'], correct: 1, why: 'pH<9 酸腐蚀、>11 碱脆风险——本页 pH = 8.9+0.03D−10H 随加药量上升（教学式演示）。' },
  { q: '「硬度是根、加药是补偿」的正确理解是？', opts: ['加药可以完全替代软化', '软化把大部分硬度除掉，加药处理残余硬度——两者配合而非替代', '硬度无所谓', '只加药不软化最省事'], correct: 1, why: '软化出硬水底子，加药压残余——只靠加药 S 压不下来（本页 H 拉满时即便 D=100 也超标的教学落点）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '间隙/毛刺/卡模/卸料/导柱/料厚六关都过了，冲压模具岗位的要点就算过关。' : '回看第 4/5 章，重点复查间隙-毛刺联动与卡模保护这条安全主线。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}


CHAPTERS.push({
  title: '岗位与锅炉水质认知',
  lesson: `<p>水处理岗位（锅炉水处理·教学参考口径）的核心：会<b>软化、会除氧、会加药、会判垢</b>——「结垢与腐蚀」是锅炉安全的两条水侧主线。</p><p>工位布局：钠离子交换器（软化）→ 热力除氧器（除氧）→ 加药装置+泵（防垢）→ 锅炉汽包与受热面（剖视）。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['硬度 H', 'h'], ['加药 D', 'd'], ['结垢 S', 's'], ['pH', 'ph'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('h', `${P.h.toFixed(2)} mmol/L`);
      hud.set('d', `${P.d.toFixed(0)} mL/min`);
      hud.set('s', `${calcS().toFixed(2)} mm/月`);
      hud.set('ph', calcPH().toFixed(2));
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0.2, 2.2, 7.2], tgt: [0, 1.2, 0] },
});
CHAPTERS.push({
  title: '水处理间结构与流程',
  lesson: `<p>给水流程四站：<b>软化</b>（钠离子交换器：Ca²⁺/Mg²⁺→Na⁺，树脂观察窗可见）→ <b>除氧</b>（热力除氧器：加热赶走溶解氧）→ <b>加药</b>（装置+泵：磷酸盐压残余硬度）→ <b>锅水</b>（汽包与受热面）。</p><p>站站有岗：树脂失效要再生、溶解氧超标要查除氧器温度、药量不足会结垢——流程顺水质才稳（教学口径）。点选各部件看说明。</p>`,
  mount(c) {
    const hud = hudCard([
      ['软化', 'sf'], ['除氧', 'dy'], ['加药', 'jy'], ['锅水', 'gs'],
    ]);
    c.appendChild(hud.el);
    hud.set('sf', '树脂换 Na⁺');
    hud.set('dy', '加热赶溶解氧');
    hud.set('jy', '磷酸盐压残余');
    hud.set('gs', '汽包+受热面');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '水处理四站'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-4.6, 2.4, 4.6], tgt: [-1.0, 1.2, 0.2] },
});
CHAPTERS.push({
  title: '软化-除氧-加药三环节',
  lesson: `<p>三环节各自的教学指标：<b>软化</b>——硬度 H 越低越好（本页 0.02~0.20 可调）；<b>除氧</b>——溶解氧趋零（蒸汽罩可视化）；<b>加药</b>——D 与残余硬度配平，锅水 pH 目标 9~11。</p><p>观察除氧器剖视水面与蒸汽罩：水在里头翻滚赶氧；交换器观察窗的绿色即树脂层——两个「看得见」的教学锚点（教学口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['交换器', 'jh'], ['除氧器', 'dy'], ['加药泵', 'jb'], ['pH 判定', 'pd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('jh', '树脂运行中');
      hud.set('dy', '蒸汽罩工作');
      hud.set('jb', `D = ${P.d.toFixed(0)} mL/min`);
      const ph = calcPH();
      hud.set('pd', ph >= 9 && ph <= 11 ? '9~11 ✓' : ph < 9 ? '偏低 ⚠' : '偏高 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.2, 2.1, 3.8], tgt: [-1.8, 1.4, 0.6] },
});
CHAPTERS.push({
  title: '加药-硬度-结垢联动',
  lesson: `<p>教学式：<b>结垢速率 S = max(0, 6H − 0.005D)（mm/月）</b>；<b>pH = 8.9 + 0.03D − 10H</b>。</p><p>拖滑块看联动：H=0.08/D=50 → S=0.23；H=0.20/D=0 → S=1.20（红热告警）；H=0.02/D=80 → S=0（加药过量把 S 压到 0）——「硬度是根、加药是补偿」，两头配合才稳（教学式演示）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '给水硬度 H', min: SPEC.hMin, max: SPEC.hMax, step: 0.01, value: P.h, unit: ' mmol/L', fmt: (v) => v.toFixed(2), onInput: (v) => { setLine({ h: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '加药量 D', min: SPEC.dMin, max: SPEC.dMax, step: 5, value: P.d, unit: ' mL/min', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ d: v }); this._sync(); } }));
    const hud = hudCard([
      ['H / D', 'hd'], ['结垢 S', 's'], ['pH', 'ph'], ['判定', 'jd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('hd', `${P.h.toFixed(2)} / ${P.d.toFixed(0)}`);
      hud.set('s', `${calcS().toFixed(2)} mm/月`);
      hud.set('ph', calcPH().toFixed(2));
      hud.set('jd', overScale() ? '超限红热 ⚠' : '窗口内 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.5, 2.0, 3.4], tgt: [-1.1, 1.5, 2.3] },
});
CHAPTERS.push({
  title: '结垢超限分支（双向）',
  lesson: `<p>水垢=隔热层：本页演示<b>S &gt; 0.5 mm/月 → 结垢告警+受热面红热</b>（管排 emissive 红光+垢层增厚可视化）。</p><p><b>双向演示</b>：把 H 拖到 0.20、D 拖到 20（S=1.10）→ 屏显「传热恶化⚠」；拖回 H=0.08 → 清警。真实锅炉结垢超标要停炉酸洗——防垢比洗垢便宜一个量级（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '给水硬度 H（配 D=20 演示超限）', min: SPEC.hMin, max: SPEC.hMax, step: 0.01, value: P.h, unit: ' mmol/L', fmt: (v) => v.toFixed(2), onInput: (v) => { setLine({ h: v, d: 20 }); this._sync(); } }));
    c.appendChild(mkWideBtn('恢复标准工况（H0.08/D50）', () => { setLine({ h: SPEC.hNom, d: SPEC.dNom }); this._sync(); }, true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['S 判定', 'jd'], ['垢层', 'sc'], ['受热面', 'rt'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('jd', overScale() ? '超限 ⚠' : '窗口内 ✓');
      hud.set('sc', `厚度 ${Math.min(1, calcS() / 1.2 * 100).toFixed(0)}%`);
      hud.set('rt', overScale() ? '红热 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.7, 1.6, 1.0], tgt: [2.3, 1.0, -0.9] },
});
CHAPTERS.push({
  title: '运维与化验要点',
  lesson: `<p>化验三件套（教学口径）：给水硬度（每班）、锅水 pH（连续）、电导率（排污依据）。运维要点：树脂周期性盐水再生、除氧器温度压力校验、加药泵行程标定、定期排污排渣。</p><p>「排污」是本页没画出来但必须知道的环节——加药形成的悬浮渣靠排污排出，光加药不排污等于白加（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), true));
    const hud = hudCard([
      ['硬度', 'h'], ['pH', 'ph'], ['结垢 S', 's'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('h', `${P.h.toFixed(2)} mmol/L`);
      hud.set('ph', calcPH().toFixed(2));
      hud.set('s', `${calcS().toFixed(2)} mm/月`);
      hud.set('st', overScale() ? '红热 ⚠' : '正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.8, 1.9, 3.6], tgt: [0.4, 1.2, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：软化原理、S 教学式、结垢危害、除氧原理、pH 区间、软化加药关系。六题全对，锅炉水处理岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || overScale() ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6.4, 3.6, 6.8], tgt: [0, 1.1, 0] },
});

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
    const key = 'edulab-gjbw-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'exchanger-near', 'deox-near', 'dosing-near', 'drum-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ h: 0.2, d: 0 });
    if (i === 4) setLine({ h: 0.2, d: 20 });
    if (i === 5) setLine({ h: 0.02, d: 80 });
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
  drawScreen();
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
  stepLabels();
  renderer.render(scene, camera);
}
/* ============================== 启动 ============================== */

window.__gjBoilerWater = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      h: P.h, d: P.d,
      s: calcS(), ph: calcPH(),
      hot: overScale(),
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  exchangerBuild();
  deoxBuild();
  dosingBuild();
  drumBuild();
  screenBuild();
  drawScreenInit();
  bindParts(station);
  scene.add(station);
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
  new MutationObserver(applySceneTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.__gjBoilerWater.ready = true;
}

try {
  boot();
} catch (err) {
  console.error('[gj-boiler-water] boot failed:', err);
}

window.addEventListener('resize', onResize);
