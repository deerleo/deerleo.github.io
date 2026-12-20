/* EduLab · 工匠学院 lab-gj-tig-welding.js — 氩弧焊（TIG/钨极惰性气体保护焊）三维互动实训
   由 lab-gj-smaw-welding.js（焊条电弧焊旗舰版）复制改编：情境改为 3mm 不锈钢薄板对接焊。
   本批改编点：TIG 焊枪（钨极+陶瓷喷嘴）/ 氩气流量参数（8~15L/min）联动保护效果
   （不足→气孔发黑告警）/ 高频引弧 vs 接触引弧夹钨分支 / 填丝动作动画 / 对接焊缝。
   培训依据：《焊工国家职业技能标准》（2018 年版）职业编码 6-18-02-04（人社部颁布）。
     仅引用标准名称与编码作培训依据，不标具体条目号；术语（钨极/喷嘴/填丝/高频引弧/
     夹钨/气孔/咬边/烧穿）与职业通用教材一致。
   教学核心：焊缝截面按 I/速度/弧长/氩气流量参数化生成（ExtrudeGeometry 逐段揭示），
     电弧光闪烁 + 光晕 + 飞溅粒子 + 填丝杆周期进给动画。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 工件：304 不锈钢薄板对接（两块 3mm 板留 2mm 间隙，教学放大到 0.05）置于工作台
const PLATE = { x: -0.2, z: 0, w: 4.0, d: 2.4, t: 0.03, y: 3.45, gap: 0.05 }; // y = 顶面高度（板厚 3mm）
const BENCH = { y: 3.4, x: 0, z: 0, w: 6.4, d: 3.2 };
const SEAM_X0 = -1.6, SEAM_X1 = 1.0;   // 对接缝路径（工件坐标，沿 X，z=0 即接缝线）
const N_SEG = 48;                       // 焊缝分段数
const GAS_LO = 10, GAS_HI = 15;         // 氩气流量下限/上限（L/min）

// 板厚→推荐电流（304 不锈钢薄板，TIG 小电流口径）
const PLATE_THICKNESS = [
  { key: 't2', label: 'δ2 mm', mm: 2, iLo: 50, iHi: 80 },
  { key: 't3', label: 'δ3 mm', mm: 3, iLo: 60, iHi: 100 },
  { key: 't4', label: 'δ4 mm', mm: 4, iLo: 80, iHi: 120 },
];

// 用户参数（跨章共享）——gas 为本变体新增
const P = { I: 90, speed: 220, arcLen: 2.5, gas: 12, thick: 't3', mask: true, gloves: true };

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
let keyLight, arcLight;
let qualityHi = true;
let disposed = false;

function initRenderer() {
  const test = document.createElement('canvas');
  if (!test.getContext('webgl2')) {
    const loader = $('gjLoader');
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 焊接工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
    throw new Error('WebGL2 unavailable');
  }
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  els.stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x131a21, 30, 76);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(4.6, 7.2, 10.5);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 0.9;
  controls.maxDistance = 56;
  controls.target.set(0, 4.2, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(9, 15, 12);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -12; keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12; keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 55;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.45);
  fill.position.set(-9, 8, -7);
  scene.add(fill);
  arcLight = new THREE.PointLight(0x9fd4ff, 0, 7, 2);   // 电弧光（焊接时闪烁）
  arcLight.position.set(0, PLATE.y + 0.1, 0);
  scene.add(arcLight);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2c3a45');
  gr.addColorStop(0.45, '#19232c');
  gr.addColorStop(1, '#0e141a');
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
  gr.addColorStop(0, '#e4ebf1'); gr.addColorStop(0.5, '#96a2ae'); gr.addColorStop(1, '#3a434b');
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
  bench: () => stdMat(0x454e56, 0.62, 0.35),           // 工作台钢板面
  benchLeg: () => stdMat(0x333a41, 0.6, 0.4),
  plate: () => new THREE.MeshStandardMaterial({ color: 0xb9c4cc, roughness: 0.3, metalness: 0.78, map: null }), // 304 不锈钢亮面
  machine: () => new THREE.MeshPhysicalMaterial({ color: 0xc4553a, roughness: 0.44, metalness: 0.12, clearcoat: 0.5, clearcoatRoughness: 0.3 }), // 焊机橙红漆
  machineDark: () => stdMat(0x2e343a, 0.6, 0.2),
  torch: () => new THREE.MeshPhysicalMaterial({ color:0x2e5a8f, roughness: 0.4, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.28 }), // TIG 枪体蓝
  ceramic: () => stdMat(0xd9c49a, 0.55, 0.05),        // 陶瓷喷嘴（米黄氧化铝）
  tungsten: () => stdMat(0xc8ccd2, 0.25, 0.9),        // 钨极（银灰）
  filler: () => stdMat(0xd6dade, 0.28, 0.88),         // 不锈钢填丝
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }),
  gasCyl: () => stdMat(0x3d5a52, 0.42, 0.5),          // 氩气瓶（深灰绿）
  holderJaw: () => stdMat(0x3c4249, 0.45, 0.7),
  flux: () => stdMat(0x6a6f6a, 0.72, 0.08),            // 焊条药皮（暗灰绿）
  wire: () => stdMat(0xc9ced4, 0.3, 0.85),             // 焊芯裸端
  cable: () => stdMat(0x24282c, 0.85, 0.05),           // 焊把线橡胶
  clamp: () => stdMat(0x5a626a, 0.45, 0.75),           // 地线夹黄铜钢
  helmet: () => new THREE.MeshPhysicalMaterial({ color: 0x2e4a6b, roughness: 0.42, metalness: 0.08, clearcoat: 0.6, clearcoatRoughness: 0.24 }), // 面罩深蓝
  lensDark: () => stdMat(0x14181c, 0.25, 0.3),
  beadHot: () => new THREE.MeshStandardMaterial({ color: 0xffa64d, emissive: 0xff7a1e, emissiveIntensity: 1.4, roughness: 0.5 }),
  beadCool: () => new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.4, metalness: 0.5 }),  // 不锈钢焊缝冷色（银灰带彩虹感简化）
  beadBlack: () => new THREE.MeshStandardMaterial({ color: 0x3a3733, roughness: 0.82, metalness: 0.2 }), // 氩气不足→发黑氧化
  slag: () => stdMat(0x4a4438, 0.85, 0.1),             // 焊渣
  seam: () => stdMat(0x242a30, 0.7, 0.2),
  glove: () => stdMat(0xb8986a, 0.8, 0.02),
  glowSprite: null,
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'machine', name: 'TIG 焊机（直流）', anchor: [-4.4, 1.7, 0.4], desc: '钨极氩弧焊直流电源，带高频引弧装置；面板可调电流与氩气预流时间，不锈钢薄板用小电流。' },
  { key: 'torch', name: 'TIG 焊枪', anchor: [-0.5, 5.2, 0.62], desc: '枪体内通氩气与电流：钨极从陶瓷喷嘴中心伸出 3~6mm，气体经喷嘴形成保护气罩罩住熔池。' },
  { key: 'tungsten', name: '钨极（非熔化电极）', anchor: [0.18, 4.35, 0.3], desc: '不参与填充、只引燃维持电弧；端部磨尖约 30°，接触工件会粘污夹钨——用高频引弧不接触起弧。' },
  { key: 'nozzle', name: '陶瓷喷嘴', anchor: [-0.28, 4.6, 0.45], desc: '氧化铝陶瓷嘴，整形氩气流形成层流气罩；口径按电流选，破损或沾溅要立即更换。' },
  { key: 'cylinder', name: '氩气瓶与流量计', anchor: [-3.6, 1.7, -2.4], desc: '氩气经减压表与流量计供枪：不锈钢薄板对接常用 8~15L/min；不足气孔发黑、过大紊流卷入空气。' },
  { key: 'filler', name: '不锈钢填丝', anchor: [0.5, 4.0, 0.55], desc: 'ER308 系填丝，左手持送进熔池前沿、点续给进；填丝与运条配合决定余高与成形。' },
  { key: 'clamp', name: '地线夹（接地夹）', anchor: [1.9, 3.6, 0.7], desc: '将焊接回路接到工件上；必须夹紧在清洁金属面，接触不良会让电弧不稳甚至打火烧伤工件。' },
  { key: 'helmet', name: '焊接面罩', anchor: [2.6, 4.1, 0.9], desc: 'TIG 弧光紫外线更强，镜片深号选择更严——引弧前必须戴好，氩弧作业严禁裸眼观察。' },
  { key: 'workpiece', name: '工件（304 不锈钢对接口）', anchor: [-0.2, 3.5, 1.2], desc: '两块 3mm 薄板对接，留 2mm 间隙；焊前坡口两侧 20mm 内除油除尘，必要时定位焊固定。' },
  { key: 'bench', name: '焊接工作台', anchor: [2.4, 3.2, 1.5], desc: '钢制工作台，台面导电良好可搭地线；台面不得放置易燃物，焊后工件高温防烫。' },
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
let holderGroup, electrodeMesh, tipMesh, helmetMesh, nozzleMesh, fillerGroup;
let beadMesh = null, beadGeo = null, slagMeshes = [];
let sparksMesh, arcGlow;
const sparks = [];
let rngSeed = 20261119;
function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return (rngSeed - 1) / 2147483646; }

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(40, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const edge = mesh(new THREE.RingGeometry(35, 36, 64), new THREE.MeshBasicMaterial({ color: 0x3d4a55, transparent: true, opacity: 0.5 }), { r: [-Math.PI / 2, 0, 0], p: [0, 0.01, 0] });
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.04, 0.01, 15), i * 2.0, 0.02, 0]);
  scene.add(groundDisc, edge, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.3 })));
}

/* 工作台 + 钢板工件 */
function benchBuild() {
  const g = partGroup('bench');
  g.add(mesh(box(BENCH.w, 0.22, BENCH.d), CM.bench(), { p: [BENCH.x, BENCH.y - 0.11, BENCH.z], cast: true, recv: true }));
  g.add(bakedMesh([
    [box(0.18, BENCH.y - 0.2, 0.18), BENCH.x - BENCH.w / 2 + 0.3, (BENCH.y - 0.2) / 2, BENCH.z - BENCH.d / 2 + 0.3],
    [box(0.18, BENCH.y - 0.2, 0.18), BENCH.x + BENCH.w / 2 - 0.3, (BENCH.y - 0.2) / 2, BENCH.z - BENCH.d / 2 + 0.3],
    [box(0.18, BENCH.y - 0.2, 0.18), BENCH.x - BENCH.w / 2 + 0.3, (BENCH.y - 0.2) / 2, BENCH.z + BENCH.d / 2 - 0.3],
    [box(0.18, BENCH.y - 0.2, 0.18), BENCH.x + BENCH.w / 2 - 0.3, (BENCH.y - 0.2) / 2, BENCH.z + BENCH.d / 2 - 0.3],
    [box(BENCH.w - 0.6, 0.1, BENCH.d - 0.6), BENCH.x, 0.5, BENCH.z],
  ], CM.benchLeg()));
  // 台面格纹（细缝）
  g.add(bakedMesh([
    [box(BENCH.w, 0.02, 0.03), BENCH.x, BENCH.y + 0.01, BENCH.z - 0.6],
    [box(BENCH.w, 0.02, 0.03), BENCH.x, BENCH.y + 0.01, BENCH.z + 0.6],
    [box(0.03, 0.02, BENCH.d), BENCH.x - 1.6, BENCH.y + 0.01, BENCH.z],
    [box(0.03, 0.02, BENCH.d), BENCH.x + 1.6, BENCH.y + 0.01, BENCH.z],
  ], CM.seam()));

  // 304 不锈钢两块对接板（中间留间隙=接缝），拉丝纹理
  const wg = partGroup('workpiece');
  const plateCv = document.createElement('canvas');
  plateCv.width = 256; plateCv.height = 160;
  const pc = plateCv.getContext('2d');
  pc.fillStyle = '#c3ccd4';
  pc.fillRect(0, 0, 256, 160);
  for (let i = 0; i < 60; i++) { // 拉丝纹（水平细线）
    const y = rnd() * 160;
    pc.fillStyle = `rgba(${rnd() > 0.5 ? '235,240,246' : '150,160,170'},${0.05 + rnd() * 0.1})`;
    pc.fillRect(0, y, 256, 0.8 + rnd() * 1.2);
  }
  const plateTex = new THREE.CanvasTexture(plateCv);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  CM.plate().map = plateTex;
  const halfW = (PLATE.w - PLATE.gap) / 2;
  const cxL = PLATE.x - PLATE.gap / 2 - halfW / 2, cxR = PLATE.x + PLATE.gap / 2 + halfW / 2;
  wg.add(mesh(box(halfW, PLATE.t, PLATE.d), CM.plate(), { p: [cxL, PLATE.y - PLATE.t / 2, PLATE.z], cast: true, recv: true }));
  wg.add(mesh(box(halfW, PLATE.t, PLATE.d), CM.plate(), { p: [cxR, PLATE.y - PLATE.t / 2, PLATE.z], cast: true, recv: true }));
  // 接缝定位焊点（两端各一点，中间留施焊段）
  wg.add(bakedMesh([
    [box(0.1, 0.02, 0.08), SEAM_X0 + 0.12, PLATE.y + 0.008, 0],
    [box(0.1, 0.02, 0.08), SEAM_X1 - 0.12, PLATE.y + 0.008, 0],
  ], CM.beadCool()));
  // 板边暗线
  wg.add(bakedMesh([
    [box(halfW + 0.01, 0.025, PLATE.d + 0.01), cxL, PLATE.y - PLATE.t - 0.005, PLATE.z],
    [box(halfW + 0.01, 0.025, PLATE.d + 0.01), cxR, PLATE.y - PLATE.t - 0.005, PLATE.z],
  ], CM.seam()));
}

/* 焊机 + 两根电缆（焊把线 / 地线）+ 地线夹 */
function machineBuild() {
  const g = partGroup('machine');
  const mx = -4.4, mz = -0.2;
  g.add(mesh(box(1.3, 1.5, 0.85), CM.machine(), { p: [mx, 0.95, mz], cast: true, recv: true }));
  g.add(mesh(box(1.34, 0.16, 0.89), CM.machineDark(), { p: [mx, 1.75, mz], cast: true }));
  // 面板：电流旋钮 ×2 + 数显窗 + 指示灯
  g.add(bakedMesh([
    [cyl(0.11, 0.12, 0.08, 20), mx - 0.28, 1.35, 0.24, Math.PI / 2, 0, 0],
    [cyl(0.11, 0.12, 0.08, 20), mx + 0.05, 1.35, 0.24, Math.PI / 2, 0, 0],
    [box(0.34, 0.2, 0.05), mx + 0.38, 1.36, 0.22],
    [cyl(0.03, 0.03, 0.05, 10), mx - 0.5, 1.62, 0.24, Math.PI / 2, 0, 0],
  ], CM.machineDark()));
  g.add(mesh(box(0.3, 0.16, 0.06), new THREE.MeshStandardMaterial({ color: 0x10202b, emissive: 0x35c06a, emissiveIntensity: 0.7, roughness: 0.4 }), { p: [mx + 0.38, 1.36, 0.25] }));
  // 输出接线端子（下方两颗螺栓 + 线缆引出）
  g.add(bakedMesh([
    [cyl(0.05, 0.05, 0.12, 12), mx - 0.3, 0.5, 0.45, Math.PI / 2, 0, 0],
    [cyl(0.05, 0.05, 0.12, 12), mx + 0.3, 0.5, 0.45, Math.PI / 2, 0, 0],
  ], CM.wire()));

  const mk = (pts, r) => {
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 8, false);
    const o = mesh(geo, CM.cable(), { cast: true });
    o.name = 'part-cable';
    machine.add(o);
    return o;
  };
  // 枪电缆：焊机 → 后方绕行 → TIG 枪尾部
  mk([[mx - 0.3, 0.5, 0.4], [mx - 0.5, 0.2, 1.2], [-2.6, 0.15, 1.9], [-1.2, 0.3, 1.8], [-0.7, 1.4, 1.8], [-0.6, 2.9, 1.9], [-0.5, 4.5, 1.6], [-0.44, 5.3, 0.95]], 0.055);
  // 地线：焊机 → 台沿 → 地线夹
  mk([[mx + 0.3, 0.5, 0.4], [mx + 0.7, 0.25, 1.0], [0.4, 0.18, 1.7], [2.2, 0.3, 1.6], [2.6, BENCH.y + 0.1, 1.2], [2.15, PLATE.y - 0.06, 0.9]], 0.05);

  // 氩气瓶（左后方地面立瓶，瓶高 1.5）+ 减压表 + 流量计 + 输气管（本变体新增）
  const cg2 = partGroup('cylinder');
  const cxg = -3.6, czg = -2.4;
  cg2.add(mesh(cyl(0.19, 0.19, 1.5, 26), CM.gasCyl(), { p: [cxg, 0.75, czg], cast: true }));
  cg2.add(mesh(cyl(0.06, 0.19, 0.24, 18), CM.gasCyl(), { p: [cxg, 1.6, czg], cast: true })); // 瓶肩
  cg2.add(mesh(cyl(0.09, 0.1, 0.2, 16), CM.wire(), { p: [cxg, 1.8, czg], cast: true })); // 瓶阀
  cg2.add(mesh(cyl(0.04, 0.04, 0.22, 12), CM.wire(), { p: [cxg + 0.1, 1.94, czg], r: [0, 0, 0.9], cast: true })); // 瓶阀手轮
  cg2.add(bakedMesh([ // 瓶身警示环
    [cyl(0.195, 0.195, 0.05, 26), cxg, 1.3, czg],
  ], CM.machineDark()));
  // 减压表+流量计（玻璃管浮子，朝 +z 台面方向）
  cg2.add(mesh(box(0.14, 0.36, 0.09), CM.machineDark(), { p: [cxg, 1.3, czg + 0.24], cast: true }));
  cg2.add(mesh(box(0.06, 0.24, 0.05), CM.glass(), { p: [cxg, 1.38, czg + 0.29] }));
  cg2.add(mesh(cyl(0.012, 0.012, 0.025, 10), new THREE.MeshStandardMaterial({ color: 0xd8a418, emissive: 0x8a5a10, emissiveIntensity: 0.5 }), { p: [cxg, 1.34, czg + 0.29] })); // 浮子
  // 输气管：流量计 → 地面 → 焊机背板
  const gasHose = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[cxg, 1.28, czg + 0.27], [cxg + 0.4, 0.35, czg + 0.9], [-2.2, 0.15, -1.2], [-3.9, 0.2, -1.0], [-4.2, 0.6, -0.6]].map((q) => new THREE.Vector3(...q))), 40, 0.032, 8, false), CM.cable(), { cast: true });
  gasHose.name = 'part-cylinder';
  machine.add(gasHose);

  // 地线夹（鳄鱼夹斜夹在板边）
  const cg = partGroup('clamp');
  cg.add(mesh(box(0.3, 0.14, 0.1), CM.clamp(), { p: [1.95, PLATE.y - 0.1, 0.95], r: [0, 0.5, 0.4], cast: true }));
  cg.add(bakedMesh([
    [box(0.26, 0.05, 0.07), 1.9, PLATE.y - 0.16, 0.98, 0, 0.5, 0.5],
    [box(0.26, 0.05, 0.07), 2.0, PLATE.y - 0.05, 0.9, 0, 0.5, 0.28],
  ], CM.clamp()));
}

/* TIG 焊枪（枪体手柄 + 弯颈 + 陶瓷喷嘴 + 钨极）+ 填丝，位于施焊位上方 */
function holderBuild() {
  holderGroup = new THREE.Group();
  holderGroup.name = 'part-torch';
  holderGroup.position.set(-0.5, 5.2, 0.62);
  const hg = holderGroup;
  // 枪体手柄（后倾握把，尾部在 +z 后方）
  hg.add(mesh(cyl(0.085, 0.1, 0.5, 16), CM.torch(), { r: [0.55, 0, 0], p: [0, 0.14, 0.34], cast: true }));
  hg.add(mesh(box(0.24, 0.1, 0.26), CM.torch(), { p: [0, 0.4, 0.52], cast: true })); // 尾部护缆接头
  // 弯颈（鹅颈：从手柄前下方伸向喷嘴）
  hg.add(mesh(cyl(0.052, 0.052, 0.28, 14), CM.torch(), { r: [0.4, 0, 0], p: [0, -0.16, 0.1], cast: true }));
  // 陶瓷喷嘴（锥口米黄，垂直向下）
  nozzleMesh = new THREE.Group();
  nozzleMesh.name = 'part-nozzle';
  nozzleMesh.position.set(0, -0.25, 0.04);
  nozzleMesh.add(mesh(cyl(0.055, 0.042, 0.16, 18), CM.ceramic(), { cast: true }));
  nozzleMesh.add(mesh(cyl(0.042, 0.042, 0.02, 18), CM.ceramic(), { p: [0, -0.09, 0] }));
  hg.add(nozzleMesh);
  // 钨极（从喷嘴中心伸出，端部磨尖；尖端局部 (0,-0.43,0) 对缝）
  electrodeMesh = new THREE.Group();
  electrodeMesh.name = 'part-tungsten';
  electrodeMesh.position.set(0, -0.3, 0);
  electrodeMesh.add(mesh(cyl(0.016, 0.016, 0.12, 10), CM.tungsten(), { cast: true }));
  tipMesh = mesh(new THREE.ConeGeometry(0.016, 0.07, 12), CM.tungsten(), { p: [0, -0.095, 0] });
  tipMesh.rotation.x = Math.PI; // 尖端朝下
  electrodeMesh.add(tipMesh);
  hg.add(electrodeMesh);
  machine.add(hg);

  // 填丝（本变体新增：左手送进的不锈钢丝，施焊时周期点进熔池）
  fillerGroup = new THREE.Group();
  fillerGroup.name = 'part-filler';
  const fw = mesh(cyl(0.014, 0.014, 0.7, 10), CM.filler(), { r: [0.5, 0, -0.35], cast: true });
  fw.position.set(0, 0.28, 0.1);
  fillerGroup.add(fw);
  fillerGroup.position.set(0.28, 3.72, 0.2);
  fillerGroup.visible = false;
  machine.add(fillerGroup);

  // 面罩（立在台面右侧）
  const hlm = partGroup('helmet');
  helmetMesh = new THREE.Group();
  helmetMesh.position.set(2.6, BENCH.y + 0.55, 0.85);
  helmetMesh.rotation.y = -0.4;
  const shell = mesh(box(0.7, 0.85, 0.3), CM.helmet(), { cast: true });
  helmetMesh.add(shell);
  const win = mesh(box(0.42, 0.3, 0.06), CM.lensDark(), { p: [0, 0.1, 0.16] });
  helmetMesh.add(win);
  helmetMesh.add(bakedMesh([
    [box(0.72, 0.06, 0.32), 0, 0.42, 0],
    [box(0.06, 0.85, 0.32), -0.34, 0, 0],
    [box(0.06, 0.85, 0.32), 0.34, 0, 0],
  ], CM.seam()));
  hlm.add(helmetMesh);
  // 手套一副（台面左前）
  hlm.add(bakedMesh([
    [box(0.24, 0.05, 0.3), -2.2, BENCH.y + 0.13, 1.15, 0, 0.3, 0],
    [box(0.24, 0.05, 0.3), -2.05, BENCH.y + 0.13, 1.05, 0, -0.2, 0],
  ], CM.glove()));
  machine.add(hlm);
}

/* 电弧光晕（加色面片）+ 飞溅粒子 */
function arcBuild() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const c = cv.getContext('2d');
  const gr = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,240,1)');
  gr.addColorStop(0.25, 'rgba(190,225,255,0.85)');
  gr.addColorStop(0.6, 'rgba(120,180,255,0.28)');
  gr.addColorStop(1, 'rgba(90,140,255,0)');
  c.fillStyle = gr;
  c.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  CM.glowSprite = tex;
  arcGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  arcGlow.visible = false;
  scene.add(arcGlow);

  const sg = new THREE.SphereGeometry(0.02, 6, 5);
  const sm = new THREE.MeshBasicMaterial({ color: 0xffc36a });
  sparksMesh = new THREE.InstancedMesh(sg, sm, 64);
  sparksMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparksMesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  dummy.position.set(0, -50, 0);
  for (let i = 0; i < 64; i++) sparksMesh.setMatrixAt(i, dummy.matrix);
  scene.add(sparksMesh);
}
function spawnSparks(px, py, pz, n) {
  for (let i = 0; i < n; i++) {
    if (sparks.length >= 64) sparks.shift();
    sparks.push({
      p: new THREE.Vector3(px, py, pz),
      v: new THREE.Vector3((rnd() - 0.5) * 2.4, 1.2 + rnd() * 2.2, (rnd() - 0.5) * 2.4),
      t: 0, life: 0.4 + rnd() * 0.5,
    });
  }
}
function stepSparks(dt) {
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const s of sparks) {
    s.t += dt;
    if (s.t >= s.life) continue;
    s.v.y -= 8.5 * dt;
    s.p.addScaledVector(s.v, dt);
    dummy.position.copy(s.p);
    dummy.scale.setScalar(Math.max(0.05, 1 - s.t / s.life));
    dummy.updateMatrix();
    sparksMesh.setMatrixAt(k++, dummy.matrix);
  }
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t >= sparks[i].life) sparks.splice(i, 1);
  for (let i = k; i < 64; i++) {
    dummy.position.set(0, -50, 0);
    dummy.updateMatrix();
    sparksMesh.setMatrixAt(i, dummy.matrix);
  }
  sparksMesh.instanceMatrix.needsUpdate = true;
}

/* ============================== 焊缝参数化建模 ============================== */

/* 由参数计算焊缝成形（教学模型，mm）：
   宽度 W ≈ 3 + I/22 + (弧长-2)*0.9；余高 H ≈ 0.8 + (180-速度)/120 + I/220；
   质量判据：I 低于板厚下限 → 未熔合；高于上限 → 烧穿风险；速度过快/弧长过长 → 咬边；速度过慢 → 焊瘤/过高 */
function beadProfile() {
  const th = PLATE_THICKNESS.find((t) => t.key === P.thick);
  const W = 3 + P.I / 30 + Math.max(0, P.arcLen - 2) * 0.9;
  const H = 0.6 + Math.max(0, (240 - P.speed)) / 130 + P.I / 320;
  let grade = 'good';
  let note = '成形良好：银白/淡金色泽，宽度均匀、余高适中。';
  if (P.gas < GAS_LO) { grade = 'porosity'; note = `气孔发黑：氩气流量 ${P.gas}L/min 不足，熔池失去保护被空气氧化侵入。`; }
  else if (P.gas > GAS_HI) { grade = 'porosity'; note = `紊流卷气：氩气流量 ${P.gas}L/min 过大，气罩紊流反而卷入空气，同样出现气孔。`; }
  else if (P.I < th.iLo - 10) { grade = 'cold'; note = '未熔合：电流偏低，熔深不足，焊缝与母材未能熔合，形成冷接。'; }
  else if (P.I > th.iHi + 8) { grade = 'burn'; note = '烧穿：电流超过薄板上限，3mm 不锈钢将被电弧熔穿。'; }
  else if (P.arcLen >= 5) { grade = 'undercut'; note = '咬边：弧长过长，电弧吹力挖空母材边缘，形成凹槽。'; }
  else if (P.speed > 300) { grade = 'undercut'; note = '咬边：速度过快，填丝跟不上，边缘凹陷。'; }
  else if (P.speed < 120) { grade = 'roping'; note = '焊瘤：速度过慢，填丝堆积下淌，余高过高。'; }
  return { W, H, grade, note, th };
}

/* 构建焊缝几何（沿 X 路径的拉伸体；截面按 grade 变形） */
const BEAD_W_VIS = 1.6, BEAD_H_VIS = 2.2; // 视觉放大系数（评价数值保持真实）
function buildBeadGeo(segCount) {
  const { W, H, grade } = beadProfile();
  const wU = (W / 100) * BEAD_W_VIS, hU = (H / 100) * BEAD_H_VIS;
  const s = new THREE.Shape();
  if (grade === 'roping') {
    // 焊瘤：不对称堆积
    s.moveTo(-wU * 0.6, 0);
    s.quadraticCurveTo(-wU * 0.62, hU * 0.9, -wU * 0.2, hU);
    s.quadraticCurveTo(wU * 0.4, hU * 1.5, wU * 0.58, hU * 0.6);
    s.quadraticCurveTo(wU * 0.66, hU * 0.2, wU * 0.6, 0);
  } else if (grade === 'undercut') {
    // 咬边：中部凸 + 两侧凹槽
    s.moveTo(-wU * 0.62, 0);
    s.lineTo(-wU * 0.55, -hU * 0.5);
    s.quadraticCurveTo(-wU * 0.3, hU * 0.5, 0, hU * 0.85);
    s.quadraticCurveTo(wU * 0.3, hU * 0.5, wU * 0.55, -hU * 0.5);
    s.lineTo(wU * 0.62, 0);
  } else if (grade === 'cold') {
    // 未熔合：窄而高、边缘直线
    s.moveTo(-wU * 0.32, 0);
    s.lineTo(-wU * 0.3, hU * 1.15);
    s.quadraticCurveTo(0, hU * 1.4, wU * 0.3, hU * 1.15);
    s.lineTo(wU * 0.32, 0);
  } else {
    // 成形良好：对称鱼鳞纹基形
    s.moveTo(-wU * 0.5, 0);
    s.quadraticCurveTo(-wU * 0.42, hU * 0.8, 0, hU);
    s.quadraticCurveTo(wU * 0.42, hU * 0.8, wU * 0.5, 0);
  }
  const len = (SEAM_X1 - SEAM_X0) * segCount / N_SEG;
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: true, bevelThickness: hU * 0.15, bevelSize: wU * 0.06, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2); // 挤出方向 → X
  return g;
}
function ensureBead(segCount) {
  const geo = buildBeadGeo(Math.max(segCount, 1));
  if (!beadMesh) {
    beadMesh = mesh(geo, CM.beadHot(), { p: [SEAM_X0 + 0.001, PLATE.y, 0], cast: true });
    machine.add(beadMesh);
  } else {
    beadMesh.geometry.dispose();
    beadMesh.geometry = geo;
  }
  beadGeo = geo;
  beadMesh.visible = segCount > 0;
  const idx = geo.index ? geo.index.count : geo.attributes.position.count;
  const frac = segCount / N_SEG;
  if (geo.index) geo.setDrawRange(0, Math.floor(idx * frac));
}

/* 焊渣斑点（焊后散落在焊缝两侧） */
function addSlag() {
  for (let i = 0; i < 10; i++) {
    const m = mesh(new THREE.BoxGeometry(0.03 + rnd() * 0.03, 0.012, 0.03 + rnd() * 0.03), CM.slag(), {
      p: [SEAM_X0 + rnd() * (SEAM_X1 - SEAM_X0), PLATE.y + 0.006, (rnd() > 0.5 ? 1 : -1) * (0.06 + rnd() * 0.12)],
    });
    m.rotation.y = rnd() * Math.PI;
    machine.add(m);
    slagMeshes.push(m);
  }
}

/* ============================== 仿真引擎 ============================== */

const sim = {
  welding: false, phase: 'idle',   // idle | strike-scratch | strike-tap | run | done
  t: 0, dur: 0, seg: 0, pathX: SEAM_X0,
  doneRuns: 0, lastEval: null,
  arcI: 0,                          // 电弧光闪烁强度
  protectionCheck: { mask: false, gloves: false },
  welds: [],                        // 已完成焊缝记录（缺陷辨识章复用）
  demoBeads: [],                    // ch6 预设缺陷焊缝 mesh
  tungstenDirty: false,             // 接触引弧 → 钨极粘污（夹钨）
  alarm: null,
};

/* 氩气流量分支检查（ch3/通用）：不足→气孔发黑告警；过大→紊流卷气告警 */
function checkGas() {
  if (P.gas < GAS_LO) setAlarm(`氩气流量 ${P.gas}L/min 不足（≥${GAS_LO}）——熔池失去保护，焊缝将气孔发黑`);
  else if (P.gas > GAS_HI) setAlarm(`氩气流量 ${P.gas}L/min 过大（≤${GAS_HI}）——气罩紊流卷入空气，保护同样失效`);
  else clearAlarm();
}

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { sim.alarm = null; }

/* 焊枪工位：给定路径 X 与弧长高度（原点=板面+弧长+钨极落差 ELECTRODE_DROP） */
const ELECTRODE_DROP = 0.43; // 钨极尖端到枪体原点的落差
function placeHolder(px, lift) {
  holderGroup.position.set(px, PLATE.y + lift + ELECTRODE_DROP, 0.02);
  arcLight.position.set(px, PLATE.y + lift, 0.02);
  arcGlow.position.set(px, PLATE.y + lift, 0.03);
}
/* 待机位 */
function idlePose() {
  holderGroup.position.set(-0.5, 5.2, 0.62);
  holderGroup.rotation.set(0, 0, 0);
  arcLight.intensity = 0;
  arcGlow.visible = false;
  if (fillerGroup) fillerGroup.visible = false;
}

/* 引弧动画：高频（不接触，规范） vs 接触引弧（错误示范 → 钨极夹钨） */
function startStrike(kind) {
  if (sim.welding) return;
  if (!sim.protectionCheck.mask) {
    setAlarm('未戴焊接面罩——氩弧紫外线更强，直视会立即灼伤角膜（电光性眼炎）。先完成防护检查');
    return;
  }
  if (kind === 'contact') {
    setAlarm('夹钨！钨极接触工件起弧会粘污熔入焊缝，形成硬点夹钨——TIG 必须用高频引弧不接触起弧');
    toast('接触引弧（错误示范）：钨极尖端已粘污——焊缝会出现夹钨硬点', 'warn', 4200);
    sim.tungstenDirty = true;
    return;
  }
  sim.tungstenDirty = false;
  sim.welding = true;
  sim.phase = 'strike-hf';
  sim.t = 0;
  sim.dur = 1.3;
  sim.pathX = SEAM_X0 + 0.3;
  sim.kind = kind;
}
function startRun() {
  if (sim.welding) return;
  if (!sim.protectionCheck.mask) {
    setAlarm('未戴焊接面罩——引弧前必须完成防护检查');
    return;
  }
  if (!sim.protectionCheck.gloves) {
    setAlarm('未戴焊接手套——飞溅与高温焊渣会烫伤手背');
    return;
  }
  if (P.gas < GAS_LO) {
    setAlarm(`氩气流量 ${P.gas}L/min 低于下限（≥${GAS_LO}）——熔池无保护，焊完必然气孔发黑`);
  } else if (P.gas > GAS_HI) {
    setAlarm(`氩气流量 ${P.gas}L/min 超上限（≤${GAS_HI}）——气罩紊流卷入空气，保护同样失效`);
  } else {
    clearAlarm();
  }
  sim.welding = true;
  sim.phase = 'run';
  sim.t = 0;
  const speedFactor = 2.2 + (P.speed / 320) * 2.6;   // 视觉时长 3~4.8s
  sim.dur = speedFactor;
  sim.pathX = SEAM_X0;
  sim.seg = 0;
  sim.tungstenDirty = false;
  fillerGroup.visible = true;
  ensureBead(0);
}

function stepSim(dt) {
  if (!sim.welding) return;
  sim.t += dt;
  const k = THREE.MathUtils.clamp(sim.t / sim.dur, 0, 1);
  const prof = beadProfile();

  if (sim.phase === 'strike-hf') {
    // 高频引弧：钨极下降到弧长高度（不接触），高频火花击穿起弧
    const lift = k < 0.45 ? THREE.MathUtils.lerp(0.7, P.arcLen / 100 + 0.04, k / 0.45) : P.arcLen / 100 + 0.04;
    sim.pathX = SEAM_X0 + 0.3;
    placeHolder(sim.pathX, lift);
    sim.arcI = k > 0.45 ? 1 : (k > 0.36 ? 0.6 : 0.15 + Math.sin(sim.t * 90) * 0.1); // 起弧前高频火花微闪
    if (k > 0.45 && rnd() > 0.5) spawnSparks(sim.pathX, PLATE.y + 0.04, 0.02, 1);
  } else if (sim.phase === 'run') {
    sim.pathX = SEAM_X0 + (SEAM_X1 - SEAM_X0) * k;
    const lift = P.arcLen / 100 + 0.03;
    placeHolder(sim.pathX, lift);
    sim.arcI = 0.85 + Math.sin(sim.t * 40) * 0.15;
    // 填丝点续给进：周期下探熔池前沿再抬起（本变体新增动画）
    const feed = Math.max(0, Math.sin(sim.t * 7.5));
    fillerGroup.position.set(sim.pathX + 0.16, PLATE.y + 0.05 + feed * 0.09, 0.16 - feed * 0.1);
    const segTarget = Math.floor(k * N_SEG);
    if (segTarget > sim.seg) {
      sim.seg = segTarget;
      ensureBead(sim.seg);
      if (rnd() > 0.6) spawnSparks(sim.pathX, PLATE.y + 0.05, 0.02, 2);
    }
  }

  // 电弧光
  arcLight.intensity = sim.arcI * (13 + Math.sin(sim.t * 47) * 4);
  arcGlow.visible = sim.arcI > 0.1;
  const gs = 0.32 + sim.arcI * 0.34 + Math.sin(sim.t * 30) * 0.05;
  arcGlow.scale.setScalar(gs);

  if (k >= 1) {
    sim.welding = false;
    if (sim.phase === 'run') {
      sim.phase = 'done';
      sim.doneRuns += 1;
      ensureBead(N_SEG);
      // 气体保护效果落到焊缝外观：不足/紊流 → 发黑氧化色
      beadMesh.material = (prof.grade === 'porosity') ? CM.beadBlack() : CM.beadCool();
      addSlag();
      fillerGroup.visible = false;
      const ev = { W: +prof.W.toFixed(1), H: +prof.H.toFixed(1), grade: prof.grade, note: prof.note, th: prof.th.mm };
      sim.lastEval = ev;
      sim.welds.push(ev);
      showEval();
      toast(`对接焊完成：宽 ${ev.W} mm · 余高 ${ev.H} mm —— ${ev.note}`, prof.grade === 'good' ? 'ok' : 'warn', 5200);
      if (prof.grade === 'burn') setAlarm('烧穿！3mm 薄板被电弧熔穿——薄板必须小电流快速度');
      if (prof.grade === 'porosity') setAlarm('焊缝发黑气孔：氩气保护失效——检查流量计读数后重焊');
    } else {
      sim.phase = 'idle';
      toast('高频引弧成功：钨极不接触工件，2~4mm 弧长待焊', 'ok', 3600);
    }
    idlePose();
  }
}

/* 防护检查（ch1 分支） */
function protectionToggle(item) {
  sim.protectionCheck[item] = !sim.protectionCheck[item];
  const ok = sim.protectionCheck.mask && sim.protectionCheck.gloves;
  if (ok && !sim.protectionDone) {
    sim.protectionDone = true;
    toast('防护检查通过：面罩 + 手套已就位，可以引弧', 'ok');
  }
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
  front: { pos: [3.2, 6.4, 9.6], tgt: [-0.3, 4.3, 0] },
  side: { pos: [9.2, 5.6, 3.4], tgt: [-0.2, 4.1, 0] },
  left: { pos: [-9.5, 5.6, 3], tgt: [-0.5, 4.1, 0] },
  right: { pos: [9.5, 5.8, 2.5], tgt: [0, 4.1, 0] },
  top: { pos: [0, 13, 0.01], tgt: [-0.2, 4.1, 0] },
  near: { pos: [1.3, 4.9, 2.7], tgt: [-0.7, 4.2, 0] },
  far: { pos: [3, 9.5, 16], tgt: [-0.5, 4, 0] },
  'torch-near': { pos: [-1.3, 5.1, 1.8], tgt: [-0.5, 4.8, 0.5] },
  'arc-near': { pos: [-0.15, 4.15, 1.35], tgt: [-0.5, 3.62, 0.02] },
  'machine-near': { pos: [-3.0, 2.4, 3.0], tgt: [-4.4, 1.2, -0.1] },
  'cylinder-near': { pos: [-5.3, 2.4, -0.7], tgt: [-3.55, 1.2, -2.4] },
  'filler-near': { pos: [1.4, 4.6, 1.9], tgt: [0.3, 3.75, 0.25] },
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

/* 走刀评价卡（焊缝成形评价） */
function showEval() {
  const ev = sim.lastEval;
  if (!ev) return;
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  const gradeMap = { good: '成形良好', undercut: '咬边', cold: '未熔合', burn: '烧穿', roping: '焊瘤', porosity: '气孔发黑' };
  bx.innerHTML = `
    <div class="ev-title">焊缝成形评价 · 薄板对接</div>
    <div class="ev-row"><span>焊缝宽度</span><b>${ev.W} mm</b></div>
    <div class="ev-row"><span>余高</span><b>${ev.H} mm</b></div>
    <div class="ev-row"><span>评定</span><b class="${ev.grade === 'good' ? 'ev-good' : 'ev-bad'}">${gradeMap[ev.grade]}</b></div>
    <div class="ev-note">${ev.note}</div>`;
}

/* 焊缝截面预览（2D canvas 实时联动） */
let previewCv = null, previewCtx = null;
function ensurePreview() {
  if (previewCv) return;
  previewCv = document.createElement('canvas');
  previewCv.width = 260; previewCv.height = 110;
  previewCv.style.width = '100%';
  previewCtx = previewCv.getContext('2d');
}
function drawPreview() {
  ensurePreview();
  const { W, H, grade } = beadProfile();
  const c = previewCtx;
  c.clearRect(0, 0, 260, 110);
  // 母材
  c.fillStyle = '#8a95a0';
  c.fillRect(10, 70, 240, 26);
  c.fillStyle = 'rgba(40,46,52,0.5)';
  c.fillRect(10, 70, 240, 2);
  // 焊缝截面
  const cx = 130, baseY = 70, s = 4.2;
  c.beginPath();
  if (grade === 'porosity') {
    c.moveTo(cx - W * s / 2, baseY);
    c.quadraticCurveTo(cx, baseY - H * s * 1.4, cx + W * s / 2, baseY);
    c.closePath();
    c.fillStyle = '#4a4642';
    c.fill();
    c.strokeStyle = '#2c3138';
    c.stroke();
    for (let i = 0; i < 9; i++) { // 气孔点
      const px = cx - W * s / 2 + 4 + rnd() * (W * s - 8), py = baseY - rnd() * H * s * 1.1;
      c.fillStyle = '#23211f';
      c.beginPath();
      c.arc(px, py, 1 + rnd() * 1.6, 0, 7);
      c.fill();
    }
    c.fillStyle = '#9aa4ae';
    c.font = '11px ui-monospace, monospace';
    c.fillText(`W=${W.toFixed(1)}mm`, 16, 20);
    c.fillText(`H=${H.toFixed(1)}mm`, 16, 34);
    c.fillText('截面：气孔发黑', 150, 20);
    return;
  }
  if (grade === 'undercut') {
    c.moveTo(cx - W * s / 2 - 4, baseY);
    c.lineTo(cx - W * s / 2 + 1, baseY - H * s * 0.5);
    c.quadraticCurveTo(cx, baseY - H * s * 1.4, cx + W * s / 2 - 1, baseY - H * s * 0.5);
    c.lineTo(cx + W * s / 2 + 4, baseY);
  } else if (grade === 'cold') {
    c.moveTo(cx - W * s / 2, baseY);
    c.lineTo(cx - W * s / 2 + 1, baseY - H * s * 1.3);
    c.quadraticCurveTo(cx, baseY - H * s * 1.6, cx + W * s / 2 - 1, baseY - H * s * 1.3);
    c.lineTo(cx + W * s / 2, baseY);
  } else if (grade === 'roping') {
    c.moveTo(cx - W * s / 2, baseY);
    c.quadraticCurveTo(cx - W * s / 2 + 2, baseY - H * s * 1.2, cx + 4, baseY - H * s * 1.8);
    c.quadraticCurveTo(cx + W * s / 2 + 2, baseY - H * s * 1.1, cx + W * s / 2, baseY);
  } else {
    c.moveTo(cx - W * s / 2, baseY);
    c.quadraticCurveTo(cx, baseY - H * s * 1.7, cx + W * s / 2, baseY);
  }
  c.closePath();
  c.fillStyle = grade === 'good' ? '#e88a3a' : '#c96b62';
  c.fill();
  c.strokeStyle = '#2c3138';
  c.stroke();
  c.fillStyle = '#9aa4ae';
  c.font = '11px ui-monospace, monospace';
  c.fillText(`W=${W.toFixed(1)}mm`, 16, 20);
  c.fillText(`H=${H.toFixed(1)}mm`, 16, 34);
  c.fillText(grade === 'good' ? '截面：良好' : `截面：${grade === 'undercut' ? '咬边' : grade === 'cold' ? '未熔合' : grade === 'roping' ? '焊瘤' : '烧穿'}`, 170, 20);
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
    const hit = hits.find((h) => h.object.visible);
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
    if (key === 'torch') v.copy(holderGroup.position).add(new THREE.Vector3(0.1, 0.5, 0.2));
    if (key === 'tungsten') v.copy(holderGroup.position).add(new THREE.Vector3(0.05, -0.45, -0.15));
    if (key === 'nozzle') v.copy(holderGroup.position).add(new THREE.Vector3(0.1, -0.4, -0.15));
    if (key === 'filler') v.copy(fillerGroup.position).add(new THREE.Vector3(0.15, 0.35, 0.1));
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
  { q: 'TIG 焊中钨极的作用是？', opts: ['熔化后填充焊缝', '只引燃并维持电弧，不参与填充', '清理焊缝氧化皮', '测量熔池温度'], correct: 1, why: '钨极是非熔化电极：只负责引燃维持电弧；填充金属由另一只手送的填丝提供——这是它与焊条电弧焊的根本区别。' },
  { q: '氩气流量不足（低于 10L/min）焊出来的焊缝会？', opts: ['更白更亮', '发黑并出现气孔', '没有变化', '变得更宽'], correct: 1, why: '气罩罩不住熔池，空气中的氧氮侵入：焊缝氧化发黑、密布气孔。本页第 3 章把流量调到 8 可复现。' },
  { q: '有人认为「氩气开得越大保护越好」，正确说法是？', opts: ['对，越大越好', '过大形成紊流卷入空气，保护反而失效', '流量与保护无关', '只在冬天需要加大'], correct: 1, why: '流量超上限（>15L/min）层流被吹成紊流，把空气卷进气罩——保护失效与不足是同一种结果。10~14L/min 才是窗口。' },
  { q: '3mm 不锈钢薄板对接选 130A 会？', opts: ['成形更好', '直接烧穿', '更省氩气', '没有影响'], correct: 1, why: '薄板必须小电流：δ3mm 推荐 60~100A，130A 已超上限，熔化速度远超散热速度，直接熔穿——第 6 章可复现。' },
  { q: 'TIG 的规范起弧方式是？', opts: ['钨极划擦钢板像划火柴', '钨极用力压在工件上', '高频引弧：钨极不接触工件', '先短路再拉开'], correct: 2, why: '高频发生器击穿 2~4mm 气隙起弧，全程不接触——接触起弧会让钨极粘污「夹钨」，焊缝出现硬点报废。' },
  { q: '焊缝整体发黑最可能的原因是？', opts: ['电流太大', '氩气保护失效（不足或紊流卷气）', '焊速太慢', '钨极太钝'], correct: 1, why: '焊缝色泽是保护效果的直接指标：银白/淡金=保护良好；灰黑+气孔=气罩失效。查流量计读数与有无风吹。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '气体保护、高频引弧、薄板参数都过关，可以上手焊不锈钢了。' : '回看第 3/4/6 章：氩气保护与夹钨防范是 TIG 的第一课。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: 'TIG 焊接设备与安全防护',
  cam: { pos: [3.2, 6.4, 9.6], tgt: [-0.3, 4.3, 0] },
  lesson: `<p>氩弧焊（TIG）工位回路：<b>TIG 焊机 → 枪电缆 → 焊枪（钨极）→ 电弧 → 工件 → 地线夹</b>，另一路<b>氩气瓶 → 流量计 → 枪内气路 → 陶瓷喷嘴气罩</b>。点击模型认部件。</p>
<p>TIG 与焊条电弧焊最大的区别：<b>钨极不熔化</b>，填充靠另一只手送填丝；熔池靠氩气气罩保护，没有药皮造渣。</p>
<p class="hl">分支练习：引弧前必须完成防护检查——点下方按钮逐一确认「面罩/手套」；不戴面罩就点引弧 → 拒绝并告警。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认部件，点击看说明；先完成右侧防护检查'));
    const wrap = el('div', 'mat-chips');
    [['mask', '焊接面罩 ✓'], ['gloves', '焊接手套 ✓']].forEach(([key, label]) => {
      const b = el('button', 'mat-chip', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => {
        protectionToggle(key);
        b.classList.toggle('on', sim.protectionCheck[key]);
      });
      wrap.appendChild(b);
    });
    c.appendChild(wrap);
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['面罩', 'mk', '未确认'],
      ['手套', 'gl', '未确认'],
      ['防护状态', 'pr', '未通过'],
      ['焊机', 'mc', '直流·待机'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mk.textContent = sim.protectionCheck.mask ? '✓ 已戴' : '未确认';
    c.gl.textContent = sim.protectionCheck.gloves ? '✓ 已戴' : '未确认';
    const ok = sim.protectionCheck.mask && sim.protectionCheck.gloves;
    c.pr.innerHTML = ok ? '<span class="ev-good">通过</span>' : '<span class="ev-bad">未通过</span>';
  },
});

CHAPTERS.push({
  title: 'TIG 焊枪结构与钨极',
  cam: { pos: [-1.3, 5.1, 2.1], tgt: [-0.45, 4.6, 0.4] },
  lesson: `<p>TIG 焊枪三件套：<b>①钨极</b>——非熔化电极，只引燃维持电弧，端部磨尖约 30° 后伸出喷嘴 3~6mm；<b>②陶瓷喷嘴</b>——把氩气整理成层流气罩罩住熔池；<b>③枪体气路+电缆</b>——一路送气一路送电。</p>
<p>填充不用焊条药皮，而由左手另送<b>不锈钢填丝</b>点进熔池前沿。</p>
<p class="hl">铁律：钨极严禁接触工件与熔池——粘污即「夹钨」，焊缝出现硬点报废。起弧用高频发生器，不接触。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看焊枪特写', () => { flyTo(VIEW_CAMS['torch-near'].pos, VIEW_CAMS['torch-near'].tgt); setPicked('torch'); }));
    c.appendChild(mkBtn('看陶瓷喷嘴', () => { flyTo(VIEW_CAMS['arc-near'].pos, VIEW_CAMS['arc-near'].tgt); setPicked('nozzle'); }));
    c.appendChild(mkBtn('看填丝', () => { flyTo(VIEW_CAMS['filler-near'].pos, VIEW_CAMS['filler-near'].tgt); setPicked('filler'); }));
    c.appendChild(mkHint('钨极直径 φ2.4 常用；磨尖角度约 30°，钝了起弧困难、太尖易烧损'));
  },
  hud(box) {
    const c = hudCard([
      ['钨极直径', 'wd', 'φ2.4 mm'],
      ['磨尖角度', 'ga', '约 30°'],
      ['伸出长度', 'st', '3~6 mm'],
      ['填丝牌号', 'fw', 'ER308 系列'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '氩气保护与流量调节',
  cam: { pos: [-5.6, 2.8, -0.4], tgt: [-3.55, 1.3, -2.4] },
  lesson: `<p>氩气是 TIG 的命根子：从喷嘴出来的层流气罩把熔池与空气隔开。<b>流量不足（&lt;10L/min）→ 气罩罩不住，熔池吸入氧氮 → 焊缝发黑、密布气孔</b>；<b>流量过大（&gt;15L/min）→ 层流被吹成紊流，反而卷进空气，保护同样失效</b>。</p>
<p>3mm 不锈钢对接的常用窗口：<b>10~14L/min</b>。看左侧流量计浮子读数，调右侧滑块——焊缝颜色会当场给反馈。</p>`,
  mount(c) {
    const sGas = mkSlider({ label: '氩气流量', min: 6, max: 20, step: 1, value: P.gas, unit: ' L/min', onInput: (v) => { P.gas = v; ensureBead(sim.seg || N_SEG); checkGas(); } });
    c.appendChild(sGas);
    c.appendChild(mkBtn('看气瓶与流量计', () => { flyTo(VIEW_CAMS['cylinder-near'].pos, VIEW_CAMS['cylinder-near'].tgt); setPicked('cylinder'); }));
    c.appendChild(mkBtn('试焊一条（看保护效果）', () => { Object.assign(P, { I: 90, speed: 220, arcLen: 2.5 }); startRun(); }));
    c.appendChild(mkHint('把流量拉到 8 试焊→焊缝当场发黑；拉回 12 重焊→恢复银白（分支可反复试）'));
  },
  hud(box) {
    const c = hudCard([
      ['氩气流量', 'gas', `${P.gas} L/min`],
      ['气罩状态', 'sh', '—'],
      ['焊缝色泽', 'cl', '—'],
      ['气瓶余压', 'pr2', '12 MPa'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const bad = P.gas < GAS_LO || P.gas > GAS_HI;
    c.gas.innerHTML = bad ? `<span class="ev-bad">${P.gas} L/min</span>` : `<span class="ev-good">${P.gas} L/min</span>`;
    c.sh.innerHTML = bad ? '<span class="ev-bad">保护失效</span>' : '<span class="ev-good">层流气罩</span>';
    c.cl.textContent = bad ? '发黑（气孔）' : '银白（正常）';
  },
});

CHAPTERS.push({
  title: '引弧与填丝操作',
  cam: { pos: [0.6, 4.9, 2.2], tgt: [-0.6, 4.0, 0] },
  lesson: `<p>TIG 引弧用<b>高频发生器</b>：钨极降到离工件 2~4mm，高频电压击穿气隙起弧——<span class="hl">全程不接触，这正是它与焊条电弧焊「划擦/直击」最大的不同</span>。</p>
<p><b>填丝手法</b>：左手持填丝，丝端始终在气罩内，周期点进熔池前沿、给进-退回交替；丝 too far 出气罩会氧化发黑。</p>
<p class="hl">分支练习：故意「接触引弧」→ 钨极粘污夹钨告警；「高频引弧」→ 正常起弧。</p>`,
  mount(c) {
    c.appendChild(mkBtn('▶ 高频引弧演示（规范）', () => startStrike('hf')));
    c.appendChild(mkBtn('接触引弧（错误示范→夹钨）', () => startStrike('contact')));
    c.appendChild(mkHint('接触起弧哪怕一瞬间，钨极也会粘污——焊缝里出现夹钨硬点'));
  },
  hud(box) {
    const c = hudCard([
      ['状态', 'st', '待机'],
      ['弧长', 'al', `${P.arcLen.toFixed(1)} mm`],
      ['钨极状态', 'wd2', sim.tungstenDirty ? '粘污' : '洁净'],
      ['起弧方式', 'hf', '高频·不接触'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.st.textContent = sim.welding ? (sim.phase === 'run' ? '运条填丝中…' : '高频引弧中…') : sim.phase === 'done' ? '焊接完成' : '待机';
    c.wd2.innerHTML = sim.tungstenDirty ? '<span class="ev-bad">粘污</span>' : '<span class="ev-good">洁净</span>';
  },
});

CHAPTERS.push({
  title: '薄板对接焊仿真',
  cam: { pos: [0.2, 4.7, 2.3], tgt: [-0.4, 3.62, 0] },
  lesson: `<p>对接焊：两块 3mm 不锈钢板留 2mm 间隙，沿接缝焊合成一体。<b>步骤：防护检查 → 调氩气 → 高频引弧 → 匀速运条+点续填丝 → 收弧滞气 5 秒</b>。</p>
<p>参数按板厚选：δ3mm 推荐 <b>60~100A</b> 小电流。焊完自动出评价卡（宽度/余高/色泽/缺陷）。</p>`,
  mount(c) {
    const sI = mkSlider({ label: '焊接电流 I', min: 40, max: 140, step: 5, value: P.I, unit: ' A', onInput: (v) => { P.I = v; drawPreview(); } });
    const sSp = mkSlider({ label: '焊速', min: 100, max: 340, step: 10, value: P.speed, unit: ' mm/min', onInput: (v) => { P.speed = v; drawPreview(); } });
    const sAl = mkSlider({ label: '弧长', min: 1.5, max: 7, step: 0.5, value: P.arcLen, unit: ' mm', onInput: (v) => { P.arcLen = v; } });
    const sGas = mkSlider({ label: '氩气流量', min: 6, max: 20, step: 1, value: P.gas, unit: ' L/min', onInput: (v) => { P.gas = v; } });
    const thChips = mkChips(PLATE_THICKNESS.map((t) => [t.key, t.label]), P.thick, (k) => {
      P.thick = k;
      const th = PLATE_THICKNESS.find((t) => t.key === k);
      toast(`板厚 ${th.mm}mm：推荐电流 ${th.iLo}~${th.iHi} A`, 'ok', 3600);
    });
    ensurePreview();
    const pvBox = el('div', 'gj-panel');
    pvBox.appendChild(previewCv);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('① 防护检查', () => { sim.protectionCheck.mask = sim.protectionCheck.gloves = true; sim.protectionDone = true; toast('防护检查通过', 'ok'); }),
      mkBtn('② 高频引弧', () => startStrike('hf')),
      mkBtn('③ 运条+填施焊', () => startRun(), true),
    );
    c.append(thChips, sI, sSp, sAl, sGas, pvBox, row);
  },
  hud(box) {
    const c = hudCard([
      ['板厚', 'th', '—'],
      ['电流 I', 'ii', `${P.I} A`],
      ['焊缝长度', 'ln', '0%'],
      ['氩气', 'gs', `${P.gas} L/min`],
      ['状态', 'st', '待机'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const th = PLATE_THICKNESS.find((t) => t.key === P.thick);
    c.th.textContent = `δ${th.mm} mm（推荐 ${th.iLo}~${th.iHi}A）`;
    c.ln.textContent = `${Math.round((sim.seg / N_SEG) * 100)}%`;
    c.st.textContent = sim.welding ? '运条填丝中…' : sim.phase === 'done' ? '完成' : '待机';
  },
});

CHAPTERS.push({
  title: '参数联动与缺陷辨识',
  cam: { pos: [0.5, 4.8, 2.4], tgt: [-0.4, 3.62, 0] },
  lesson: `<p>四种 TIG 常见缺陷：<b>气孔发黑</b>（氩气不足/紊流卷气，焊缝灰黑）、<b>咬边</b>（弧长过长/速度过快，边缘凹陷）、<b>未熔合</b>（电流太低冷接）、<b>烧穿</b>（薄板电流超限直接熔穿）。</p>
<p class="hl">分支练习：先选板厚，再选电流——选错会直接在 3D 里复现缺陷并告警；切氩气流量看焊缝色泽当场变化。</p>`,
  mount(c) {
    const thChips = mkChips(PLATE_THICKNESS.map((t) => [t.key, t.label]), P.thick, (k) => {
      P.thick = k;
      const th = PLATE_THICKNESS.find((t) => t.key === k);
      toast(`板厚 δ${th.mm}mm：推荐电流 ${th.iLo}~${th.iHi} A`, 'ok', 3600);
    });
    const iChips = mkChips([['i50', '50A'], ['i75', '75A'], ['i95', '95A'], ['i110', '110A'], ['i130', '130A']], 'i95', (k) => {
      const v = parseInt(k.slice(1), 10);
      P.I = v;
      const th = PLATE_THICKNESS.find((t) => t.key === P.thick);
      if (v > th.iHi + 8) {
        setAlarm(`烧穿！${v}A 超过 δ${th.mm}mm 薄板上限（≤${th.iHi}A）——薄板烧穿演示：看 3D 焊缝塌陷`);
        ensureBead(N_SEG);
      } else if (v < th.iLo - 10) {
        setAlarm(`未熔合预警：${v}A 低于 δ${th.mm}mm 推荐下限（≥${th.iLo}A），熔深不足`);
        ensureBead(N_SEG);
      } else {
        clearAlarm();
        toast(`${v}A 在 δ${th.mm}mm 推荐区间内——参数匹配`, 'ok', 3200);
        ensureBead(N_SEG);
      }
    });
    const gChips = mkChips([['g8', '8 L/min'], ['g12', '12 L/min'], ['g18', '18 L/min']], 'g12', (k) => {
      P.gas = parseInt(k.slice(1), 10);
      ensureBead(N_SEG);
      const prof = beadProfile();
      if (prof.grade === 'porosity') setAlarm(prof.note);
      else { clearAlarm(); toast(`氩气 ${P.gas}L/min：层流气罩正常，焊缝银白`, 'ok', 3200); }
    });
    c.append(mkHint('① 选板厚', false), thChips, mkHint('② 选电流（选错复现缺陷）', false), iChips, mkHint('③ 选氩气流量（看焊缝色泽）', false), gChips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('复现：咬边（弧长 6mm）', () => { Object.assign(P, { arcLen: 6, speed: 220, I: 90, gas: 12 }); ensureBead(N_SEG); toast('咬边：弧长过长，两侧凹槽', 'warn'); }),
      mkBtn('复现：焊瘤（速度 110）', () => { Object.assign(P, { speed: 110, arcLen: 2.5, I: 90, gas: 12 }); ensureBead(N_SEG); toast('焊瘤：速度过慢填丝堆积', 'warn'); }),
      mkBtn('复现：良好成形', () => { Object.assign(P, { arcLen: 2.5, speed: 220, I: 90, gas: 12 }); ensureBead(N_SEG); clearAlarm(); toast('成形良好：银白致密', 'ok'); }),
    );
    c.appendChild(row);
  },
  hud(box) {
    const c = hudCard([
      ['板厚', 'th', '—'],
      ['电流', 'ii', `${P.I} A`],
      ['氩气', 'gs', `${P.gas} L/min`],
      ['当前评定', 'gr', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const th = PLATE_THICKNESS.find((t) => t.key === P.thick);
    const prof = beadProfile();
    c.th.textContent = `δ${th.mm} mm`;
    c.gs.textContent = `${P.gas} L/min`;
    c.gr.innerHTML = prof.grade === 'good' ? '<span class="ev-good">成形良好</span>' : `<span class="ev-bad">${{ undercut: '咬边', cold: '未熔合', burn: '烧穿', roping: '焊瘤', porosity: '气孔发黑' }[prof.grade]}</span>`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2.4, 6.4, 10], tgt: [-0.3, 4.2, 0] },
  lesson: `<p>氩弧焊（TIG）安全十条（对应标准「安全防护」要求）：</p>
<div class="gj-safe">
<div>引弧前<b>必须戴面罩</b>：氩弧紫外线更强，严禁裸眼观察</div>
<div><b>钨极磨尖/更换</b>等断电后进行，防高频电击</div>
<div><b>氩气瓶固定立放</b>，远离焊接飞溅与热源</div>
<div>作业区<b>禁风扇直吹</b>——吹散气罩等于撤掉保护</div>
<div>焊机外壳<b>接地可靠</b>，高频回路良好屏蔽</div>
<div><b>焊接手套+工作服</b>护住手背小臂，防弧光与烫伤</div>
<div>薄板焊后<b>高温防烫</b>，冷却后再移动工件</div>
<div>清除焊渣氧化色<b>戴护目镜</b>，酸洗钝化按规程防护</div>
<div>工作结束<b>先关气瓶</b>再断电，排空枪内余气</div>
<div>触电急救<b>先断电源</b>，再施行救护</div>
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

/* ============================== 顶栏工具与重置 ============================== */

function resetAll() {
  sim.welding = false; sim.phase = 'idle'; sim.seg = 0; sim.doneRuns = 0;
  sim.lastEval = null; sim.protectionCheck = { mask: false, gloves: false };
  sim.protectionDone = false;
  sim.tungstenDirty = false;
  clearAlarm();
  Object.assign(P, { I: 90, speed: 220, arcLen: 2.5, gas: 12, thick: 't3' });
  ensureBead(0);
  if (beadMesh) beadMesh.material = CM.beadHot();
  slagMeshes.forEach((m) => machine.remove(m));
  slagMeshes = [];
  idlePose();
  closeQuiz();
  const ev = $('gjEval');
  if (ev) ev.remove();
  toast('已重置：焊缝清除、参数与氩气复位、防护需重新确认', 'ok');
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
    const key = 'edulab-gjtw-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'torch-near', 'arc-near', 'machine-near', 'cylinder-near', 'filler-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4 || i === 5) { // 仿真/缺陷章预置一条成形对接焊缝
      P.I = 90; P.speed = 220; P.arcLen = 2.5; P.gas = 12;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addSlag();
      sim.protectionCheck.mask = sim.protectionCheck.gloves = true;
    }
    if (i === 5) { // 缺陷章预置气孔发黑焊缝（氩气不足情境）
      P.gas = 8; P.arcLen = 2.5;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadBlack();
      P.gas = 12;
    }
    if (i === 2) { // 气体章：流量计特写情境
      P.gas = 8;
    }
    if (i === 3) { // 引弧章定格高频起弧相位
      sim.welding = true; sim.phase = 'strike-hf'; sim.t = 0.62; sim.dur = 1.3;
      stepSim(0.001);
      sim.welding = false;
      arcLight.intensity = Math.max(arcLight.intensity, 13);
      arcGlow.scale.setScalar(0.58);
    }
    if (i === 4) { // 仿真章定格运条+填丝相位（45%，焊缝已成形近半）
      sim.welding = true; sim.phase = 'run'; sim.t = 1.8; sim.dur = 4;
      P.I = 90; P.speed = 220; P.arcLen = 2.5; P.gas = 12;
      stepSim(0.001);
      sim.arcI = 1;
      fillerGroup.visible = true;
      arcLight.intensity = 15;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.62);
    }
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
    if (SHOT === 'arc-near') {
      sim.welding = true; sim.phase = 'run'; sim.t = 1.4; sim.dur = 4;
      stepSim(0.001);
      sim.arcI = 1;
      fillerGroup.visible = true;
      arcLight.intensity = 14;
      arcGlow.visible = true;
    }
  } else {
    gotoChapter(0, true);
  }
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
  if (!STILL) {
    stepSim(dt);
    stepSparks(dt);
  }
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

window.__gjTigWelding = {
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
  protection: (k) => { sim.protectionCheck[k] = true; },
  startStrike, startRun, checkGas,
  setParams(o) { Object.assign(P, o); ensureBead(sim.seg); },
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    const prof = beadProfile();
    return {
      chapter: currentCh + 1,
      welding: sim.welding, phase: sim.phase, seg: sim.seg, doneRuns: sim.doneRuns,
      I: P.I, speed: P.speed, arcLen: P.arcLen, gas: P.gas, thick: P.thick,
      tungstenDirty: sim.tungstenDirty,
      beadW: +prof.W.toFixed(1), beadH: +prof.H.toFixed(1), grade: prof.grade,
      protection: { ...sim.protectionCheck },
      alarm: sim.alarm, arcOn: arcGlow.visible,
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
  benchBuild();
  machineBuild();
  holderBuild();
  arcBuild();
  bindParts(machine);
  scene.add(machine);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjTigWelding.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-tig-welding] boot failed:', err);
}
