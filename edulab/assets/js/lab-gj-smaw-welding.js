/* EduLab · 工匠学院 lab-gj-smaw-welding.js — 焊条电弧焊（SMAW）三维互动实训（焊工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。
   培训依据：《焊工国家职业技能标准》（2018 年版）职业编码 6-18-02-04（人社部颁布）。
     扫描件标准只引用标准名称与编码作培训依据，不标注具体条目号；
     术语（焊钳/焊条/药皮/引弧/划擦/直击/运条/弧长/余高/咬边/未熔合/焊瘤）与职业通用教材一致。
   教学核心：焊缝堆敷仿真——焊缝截面按 I/速度/弧长参数化生成（ExtrudeGeometry 逐段揭示），
     电弧光 PointLight 闪烁 + 光晕面片 + 飞溅粒子；划擦/直击两种引弧动画。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 工件钢板（Q235 教学板）：400×240×12 mm，置于工作台上
const PLATE = { x: -0.2, z: 0, w: 4.0, d: 2.4, t: 0.12, y: 3.54 }; // y = 顶面高度
const BENCH = { y: 3.4, x: 0, z: 0, w: 6.4, d: 3.2 };
const SEAM_X0 = -1.6, SEAM_X1 = 1.0;   // 堆焊路径（工件坐标，沿 X）
const N_SEG = 48;                       // 焊缝分段数

// 板厚→推荐电流（直流反接，E43 系列焊条教学口径）
const PLATE_THICKNESS = [
  { key: 't3', label: 'δ3 mm', mm: 3, iLo: 90, iHi: 130 },
  { key: 't6', label: 'δ6 mm', mm: 6, iLo: 120, iHi: 170 },
  { key: 't10', label: 'δ10 mm', mm: 10, iLo: 150, iHi: 200 },
];

// 用户参数（跨章共享）
const P = { I: 130, speed: 180, arcLen: 3.0, thick: 't6', mask: true, gloves: true, polarity: 'dcen' };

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
  plate: () => new THREE.MeshStandardMaterial({ color: 0x8f9aa4, roughness: 0.52, metalness: 0.62, map: null }),
  machine: () => new THREE.MeshPhysicalMaterial({ color: 0xc4553a, roughness: 0.44, metalness: 0.12, clearcoat: 0.5, clearcoatRoughness: 0.3 }), // 焊机橙红漆
  machineDark: () => stdMat(0x2e343a, 0.6, 0.2),
  holder: () => new THREE.MeshPhysicalMaterial({ color: 0xb03a30, roughness: 0.4, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.28 }), // 焊钳绝缘红
  holderJaw: () => stdMat(0x3c4249, 0.45, 0.7),
  flux: () => stdMat(0x6a6f6a, 0.72, 0.08),            // 焊条药皮（暗灰绿）
  wire: () => stdMat(0xc9ced4, 0.3, 0.85),             // 焊芯裸端
  cable: () => stdMat(0x24282c, 0.85, 0.05),           // 焊把线橡胶
  clamp: () => stdMat(0x5a626a, 0.45, 0.75),           // 地线夹黄铜钢
  helmet: () => new THREE.MeshPhysicalMaterial({ color: 0x2e4a6b, roughness: 0.42, metalness: 0.08, clearcoat: 0.6, clearcoatRoughness: 0.24 }), // 面罩深蓝
  lensDark: () => stdMat(0x14181c, 0.25, 0.3),
  beadHot: () => new THREE.MeshStandardMaterial({ color: 0xffa64d, emissive: 0xff7a1e, emissiveIntensity: 1.4, roughness: 0.5 }),
  beadCool: () => new THREE.MeshStandardMaterial({ color: 0x616b74, roughness: 0.36, metalness: 0.62 }),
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
  { key: 'machine', name: '弧焊机（直流）', anchor: [-4.4, 1.7, 0.4], desc: '直流弧焊电源，输出焊接电流；面板可调电流旋钮。极性接法分直流正接/反接，焊条电弧焊常用直流反接。' },
  { key: 'holder', name: '焊钳', anchor: [-0.5, 5.2, 0.7], desc: '夹持焊条并传导焊接电流的夹持工具，绝缘护手挡板防止烫手；严禁触碰带电裸露部分。' },
  { key: 'electrode', name: '焊条', anchor: [0.3, 4.6, 0.6], desc: '由焊芯与药皮组成：药皮造气造渣保护熔池、稳弧；焊芯熔化填充焊缝。受潮焊条须烘干后使用。' },
  { key: 'cable', name: '焊把线（焊接电缆）', anchor: [-2.8, 2.2, 1.1], desc: '连接焊机与焊钳的焊接电缆，截面按电流选择；接头牢固、绝缘完好，不得破损漏电。' },
  { key: 'clamp', name: '地线夹（接地夹）', anchor: [1.9, 3.8, 0.7], desc: '将焊接回路接到工件上；必须夹紧在清洁金属面上，接触不良会引弧不稳甚至打火伤件。' },
  { key: 'helmet', name: '焊接面罩', anchor: [2.6, 4.1, 0.9], desc: '护目护脸：观察窗用护目镜片滤弧光，防电弧灼伤眼睛与面部——引弧前必须戴好。' },
  { key: 'workpiece', name: '工件（Q235 钢板）', anchor: [-0.2, 3.75, 1.2], desc: '待焊钢板。焊前清理坡口两侧铁锈油污，引弧点避开重要表面。' },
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
let holderGroup, electrodeMesh, tipMesh, helmetMesh;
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

  // 钢板工件（带轧皮纹理）
  const wg = partGroup('workpiece');
  const plateCv = document.createElement('canvas');
  plateCv.width = 256; plateCv.height = 160;
  const pc = plateCv.getContext('2d');
  pc.fillStyle = '#7e8993';
  pc.fillRect(0, 0, 256, 160);
  for (let i = 0; i < 700; i++) {
    const x = rnd() * 256, y = rnd() * 160, s = 1 + rnd() * 3;
    pc.fillStyle = `rgba(${rnd() > 0.5 ? '200,208,216' : '70,80,90'},${0.06 + rnd() * 0.16})`;
    pc.fillRect(x, y, s, s);
  }
  const plateTex = new THREE.CanvasTexture(plateCv);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  CM.plate().map = plateTex;
  wg.add(mesh(box(PLATE.w, PLATE.t, PLATE.d), CM.plate(), { p: [PLATE.x, PLATE.y - PLATE.t / 2, PLATE.z], cast: true, recv: true }));
  // 钢板边缘倒角暗线
  wg.add(bakedMesh([
    [box(PLATE.w + 0.02, 0.03, PLATE.d + 0.02), PLATE.x, PLATE.y - PLATE.t - 0.01, PLATE.z],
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
  // 焊把线：焊机 → 后方绕行 → 焊钳尾部
  mk([[mx - 0.3, 0.5, 0.4], [mx - 0.5, 0.2, 1.2], [-2.6, 0.15, 1.9], [-1.2, 0.3, 1.8], [-0.7, 1.6, 1.4], [-0.62, 3.4, 0.9], [-0.52, 4.6, 0.72]], 0.055);
  // 地线：焊机 → 台沿 → 地线夹
  mk([[mx + 0.3, 0.5, 0.4], [mx + 0.7, 0.25, 1.0], [0.4, 0.18, 1.7], [2.2, 0.3, 1.6], [2.6, BENCH.y + 0.1, 1.2], [2.15, PLATE.y - 0.06, 0.9]], 0.05);

  // 地线夹（鳄鱼夹斜夹在板边）
  const cg = partGroup('clamp');
  cg.add(mesh(box(0.3, 0.14, 0.1), CM.clamp(), { p: [1.95, PLATE.y - 0.1, 0.95], r: [0, 0.5, 0.4], cast: true }));
  cg.add(bakedMesh([
    [box(0.26, 0.05, 0.07), 1.9, PLATE.y - 0.16, 0.98, 0, 0.5, 0.5],
    [box(0.26, 0.05, 0.07), 2.0, PLATE.y - 0.05, 0.9, 0, 0.5, 0.28],
  ], CM.clamp()));
}

/* 焊钳 + 焊条（含药皮/裸端），位于施焊位上方 */
function holderBuild() {
  holderGroup = new THREE.Group();
  holderGroup.name = 'part-holder';
  holderGroup.position.set(-0.5, 5.2, 0.62);
  // 钳体：弯颈 + 鳄口 + 绝缘护手
  const hg = holderGroup;
  hg.add(mesh(cyl(0.09, 0.11, 0.5, 16), CM.holder(), { r: [1.1, 0, 0], cast: true }));
  hg.add(mesh(box(0.16, 0.26, 0.2), CM.holderJaw(), { p: [0, -0.3, -0.06], r: [0.35, 0, 0], cast: true }));
  hg.add(mesh(box(0.14, 0.22, 0.05), CM.holderJaw(), { p: [0, -0.24, -0.2], r: [0.9, 0, 0], cast: true }));
  hg.add(mesh(box(0.3, 0.05, 0.24), CM.holder(), { p: [0, 0.28, 0.1], cast: true })); // 护手挡板
  // 焊条：药皮段 + 末端裸芯（夹持端在钳口内，工作端朝下）
  electrodeMesh = new THREE.Group();
  electrodeMesh.name = 'part-electrode';
  const fluxLen = 0.34, wireLen = 0.05;
  const flux = mesh(cyl(0.022, 0.022, fluxLen, 14), CM.flux(), { p: [0, -(fluxLen / 2) - wireLen, 0], cast: true });
  electrodeMesh.add(flux);
  tipMesh = mesh(cyl(0.019, 0.013, wireLen + 0.04, 12), CM.wire(), { p: [0, -wireLen / 2, 0], cast: true });
  electrodeMesh.add(tipMesh);
  hg.add(electrodeMesh);
  machine.add(hg);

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
  arcGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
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
  const W = 3 + P.I / 22 + Math.max(0, P.arcLen - 2) * 0.9;
  const H = 0.8 + Math.max(0, (200 - P.speed)) / 110 + P.I / 260;
  let grade = 'good';
  let note = '成形良好：宽度均匀、余高适中、无咬边。';
  if (P.I < th.iLo - 15) { grade = 'cold'; note = '未熔合：电流偏低，熔深不足，焊缝与母材未能熔合，形成冷接。'; }
  else if (P.I > th.iHi + 10) { grade = 'burn'; note = '烧穿风险：电流超过板厚上限，薄板将被烧穿。'; }
  else if (P.arcLen >= 5.5) { grade = 'undercut'; note = '咬边：弧长过长，电弧吹力挖空母材边缘，形成凹槽。'; }
  else if (P.speed > 260) { grade = 'undercut'; note = '咬边：运条速度过快，填充金属不足，边缘凹陷。'; }
  else if (P.speed < 100) { grade = 'roping'; note = '焊瘤：运条过慢，熔池金属堆积下淌，余高过高。'; }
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
  alarm: null,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { sim.alarm = null; }

/* 焊钳工位：给定路径 X 与弧长高度（原点=板面+弧长+电极下探长度 0.41） */
const ELECTRODE_DROP = 0.41;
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
}

/* 引弧动画：划擦 / 直击 */
function startStrike(kind) {
  if (sim.welding) return;
  if (!sim.protectionCheck.mask) {
    setAlarm('未戴焊接面罩——弧光含紫外线，直视会灼伤角膜（电光性眼炎）。先完成防护检查');
    return;
  }
  sim.welding = true;
  sim.phase = 'strike-' + kind;
  sim.t = 0;
  sim.dur = kind === 'scratch' ? 1.6 : 1.2;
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
  sim.welding = true;
  sim.phase = 'run';
  sim.t = 0;
  const speedFactor = 2.6 + (P.speed / 300) * 3.4;   // 视觉时长 3~6s
  sim.dur = speedFactor;
  sim.pathX = SEAM_X0;
  sim.seg = 0;
  ensureBead(0);
}

function stepSim(dt) {
  if (!sim.welding) return;
  sim.t += dt;
  const k = THREE.MathUtils.clamp(sim.t / sim.dur, 0, 1);
  const prof = beadProfile();

  if (sim.phase === 'strike-scratch') {
    // 划擦：斜向下蹭 → 短路引燃 → 提起至弧长
    const lift = k < 0.5 ? THREE.MathUtils.lerp(0.9, 0.03, k * 2) : THREE.MathUtils.lerp(0.03, P.arcLen / 100 + 0.05, (k - 0.5) * 2);
    sim.pathX = SEAM_X0 + 0.3 - k * 0.12;
    placeHolder(sim.pathX, lift);
    sim.arcI = k > 0.5 ? 1 : (k > 0.42 ? 0.7 : 0);
  } else if (sim.phase === 'strike-tap') {
    // 直击：垂直下点 → 提起
    const lift = k < 0.4 ? THREE.MathUtils.lerp(0.9, 0.02, k / 0.4) : THREE.MathUtils.lerp(0.02, P.arcLen / 100 + 0.05, (k - 0.4) / 0.6);
    placeHolder(SEAM_X0 + 0.3, lift);
    sim.arcI = k > 0.4 ? 1 : (k > 0.33 ? 0.8 : 0);
  } else if (sim.phase === 'run') {
    sim.pathX = SEAM_X0 + (SEAM_X1 - SEAM_X0) * k;
    const lift = P.arcLen / 100 + 0.03;
    placeHolder(sim.pathX, lift);
    sim.arcI = 0.85 + Math.sin(sim.t * 40) * 0.15;
    const segTarget = Math.floor(k * N_SEG);
    if (segTarget > sim.seg) {
      sim.seg = segTarget;
      ensureBead(sim.seg);
      if (rnd() > 0.6) spawnSparks(sim.pathX, PLATE.y + 0.05, 0.02, 2);
    }
  }

  // 电弧光
  arcLight.intensity = sim.arcI * (26 + Math.sin(sim.t * 47) * 9);
  arcGlow.visible = sim.arcI > 0.1;
  const gs = 0.4 + sim.arcI * 0.5 + Math.sin(sim.t * 30) * 0.08;
  arcGlow.scale.setScalar(gs);

  if (k >= 1) {
    sim.welding = false;
    if (sim.phase === 'run') {
      sim.phase = 'done';
      sim.doneRuns += 1;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addSlag();
      const ev = { W: +prof.W.toFixed(1), H: +prof.H.toFixed(1), grade: prof.grade, note: prof.note, th: prof.th.mm };
      sim.lastEval = ev;
      sim.welds.push(ev);
      showEval();
      toast(`堆敷完成：宽 ${ev.W} mm · 余高 ${ev.H} mm —— ${ev.note}`, prof.grade === 'good' ? 'ok' : 'warn', 5200);
      if (prof.grade === 'burn') setAlarm('烧穿！电流超过板厚上限，钢板被电弧熔穿——薄板必须降电流');
    } else {
      sim.phase = 'idle';
      toast(sim.kind === 'scratch' ? '划擦引弧成功：像划火柴一样轻擦后保持弧长' : '直击引弧成功：垂直轻点后迅速提起保持弧长', 'ok', 3600);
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
  'holder-near': { pos: [-1.4, 5.1, 1.9], tgt: [-0.5, 4.9, 0.62] },
  'arc-near': { pos: [-0.15, 4.15, 1.35], tgt: [-0.5, 3.72, 0.02] },
  'machine-near': { pos: [-3.0, 2.4, 3.0], tgt: [-4.4, 1.2, -0.1] },
  'helmet-near': { pos: [1.6, 4.6, 2.4], tgt: [2.6, 4.0, 0.85] },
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
  const gradeMap = { good: '成形良好', undercut: '咬边', cold: '未熔合', burn: '烧穿', roping: '焊瘤' };
  bx.innerHTML = `
    <div class="ev-title">焊缝成形评价 · 平焊堆敷</div>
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
  c.fillText(grade === 'good' ? '截面：良好' : `截面：${grade === 'undercut' ? '咬边' : grade === 'cold' ? '未熔合' : grade === 'roping' ? '焊瘤' : '烧穿风险'}`, 170, 20);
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
    if (key === 'holder') v.copy(holderGroup.position).add(new THREE.Vector3(0.1, 0.5, 0.2));
    if (key === 'electrode') v.copy(holderGroup.position).add(new THREE.Vector3(0.1, -0.3, 0.1));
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
  { q: '引弧前必须完成的防护是？', opts: ['戴焊接面罩和焊接手套', '只戴手套就行', '眯着眼看一下没关系', '开大风扇吹走弧光'], correct: 0, why: '弧光含强烈紫外线与红外线，直视会灼伤角膜（电光性眼炎）；飞溅焊渣会烫伤皮肤——面罩手套缺一不可。' },
  { q: '焊条电弧焊的焊条由哪两部分组成？', opts: ['焊芯和药皮', '铁丝和塑料皮', '焊芯和油漆', '钢棒和石棉'], correct: 0, why: '焊芯熔化后填充焊缝并传导电流；药皮燃烧造气造渣保护熔池、稳定电弧——受潮焊条必须烘干后使用。' },
  { q: '引弧方法有划擦法和直击法，共同的关键是？', opts: ['用力压死焊条', '引燃后迅速提起保持弧长', '离钢板越高越好', '焊条越长越好'], correct: 1, why: '引燃后若不及时提起焊条，会粘条短路；弧长要保持稳定（约等于焊条直径），这是运条第一要素。' },
  { q: '运条三要素指的是？', opts: ['弧长、速度、角度', '电流、电压、温度', '力气、手速、胆量', '板厚、焊条、姿势'], correct: 0, why: '弧长决定电弧吹力与熔深、速度决定填充量、角度控制熔池指向——三者配合决定焊缝成形。' },
  { q: 'δ3mm 薄板焊接选 200A 大电流会？', opts: ['焊得又快又好', '烧穿工件', '没有影响', '更省焊条'], correct: 1, why: '电流必须与板厚匹配：薄板大电流熔化速度超过散热速度，直接烧穿。δ3mm 建议约 90~130A。' },
  { q: '焊缝两侧出现凹槽（咬边），最可能的原因是？', opts: ['电流太大且弧长过长/速度过快', '电流太小', '地线夹没夹紧', '焊条受潮'], correct: 0, why: '电弧吹力过强把母材边缘挖空、填充又跟不上，就形成咬边——本页第 5 章把弧长拉到 6mm 可复现。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '防护、焊条、引弧、运条、参数都过关，可以上手法练了。' : '回看第 1/5/6 章：防护检查与参数匹配是焊工的第一课。'}</p></div>`;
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
  title: '焊接设备与安全防护',
  cam: { pos: [3.2, 6.4, 9.6], tgt: [-0.3, 4.3, 0] },
  lesson: `<p>焊条电弧焊（SMAW）回路：<b>弧焊机 → 焊把线 → 焊钳 → 焊条 → 电弧 → 工件 → 地线夹 → 回焊机</b>。点击模型认部件。</p>
<p class="hl">分支练习：引弧前必须完成防护检查</p>——点下方按钮逐一确认「面罩/手套」；不戴面罩直接引弧会被拒绝并告警。</p>`,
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
  title: '焊条与极性',
  cam: { pos: [-1.4, 5.2, 2.2], tgt: [-0.5, 4.7, 0.5] },
  lesson: `<p><b>焊条结构</b>：外层药皮（造气造渣保护熔池、稳弧）+ 内芯焊芯（传导电流、熔化填充）。常用结构钢焊条 E43 系列。</p>
<p><b>极性</b>：直流反接（工件接负极、焊钳接正极）熔深大，适合结构钢焊接；直流正接熔深浅，适合薄板与堆焊。</p>
<p>左侧焊机输出两颗端子：细看焊把线与地线走向。<span class="hl">受潮焊条必须烘干</span>，否则易生气孔。</p>`,
  mount(c) {
    const chips = mkChips([['dcen', '直流反接（DCEP）'], ['dcen-', '直流正接（DCEN）']], 'dcen', (k) => {
      P.polarity = k === 'dcen' ? 'dcen' : 'dcen';
      toast(k === 'dcen' ? '直流反接：工件接负、焊条接正——熔深大，结构钢常用' : '直流正接：工件接正、焊条接负——熔深浅，薄板/堆焊用', 'ok', 4200);
    });
    c.appendChild(chips);
    c.appendChild(mkBtn('看焊钳特写', () => { flyTo(VIEW_CAMS['holder-near'].pos, VIEW_CAMS['holder-near'].tgt); setPicked('holder'); }));
    c.appendChild(mkBtn('看焊机端子', () => { flyTo(VIEW_CAMS['machine-near'].pos, VIEW_CAMS['machine-near'].tgt); setPicked('machine'); }));
  },
  hud(box) {
    const c = hudCard([
      ['焊条型号', 'e', 'E43 系列'],
      ['焊条直径', 'd', 'φ3.2 mm'],
      ['烘干温度', 'bd', '按说明书'],
      ['当前极性', 'px', '直流反接'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.px.textContent = P.polarity === 'dcen' ? '直流反接' : '直流正接';
  },
});

CHAPTERS.push({
  title: '引弧方法',
  cam: { pos: [0.6, 4.9, 2.2], tgt: [-0.6, 4.0, 0] },
  lesson: `<p><b>划擦法</b>：像划火柴一样斜擦引燃，容易掌握但易划伤板面；<b>直击法</b>：垂直轻点后迅速提起，速度快但手要稳。</p>
<p>共同关键：<span class="hl">引燃后迅速提起到弧长（约等于焊条直径），粘条=短路</span>。右侧两种引弧都可以试一遍。</p>`,
  mount(c) {
    c.appendChild(mkBtn('▶ 划擦法引弧演示', () => startStrike('scratch')));
    c.appendChild(mkBtn('▶ 直击法引弧演示', () => startStrike('tap')));
    c.appendChild(mkHint('没做防护检查会被拒绝——回第 1 章先戴面罩（这也是一次安全分支）'));
  },
  hud(box) {
    const c = hudCard([
      ['状态', 'st', '待机'],
      ['弧长', 'al', `${P.arcLen.toFixed(1)} mm`],
      ['粘条风险', 'st2', '提起过慢→短路'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.st.textContent = sim.welding ? (sim.phase.includes('scratch') ? '划擦中…' : sim.phase.includes('tap') ? '直击中…' : '运条中…') : sim.phase === 'done' ? '堆敷完成' : '待机';
  },
});

CHAPTERS.push({
  title: '运条三要素',
  cam: { pos: [-0.9, 4.9, 2.0], tgt: [-0.5, 3.8, 0] },
  lesson: `<p>运条三要素：<b>①弧长</b>——电弧长度，约等于焊条直径（φ3.2 → 2~4mm）；过长电弧不稳、咬边、气孔增多；<b>②速度</b>——前进速度，决定填充量与余高；<b>③角度</b>——焊条与前进方向成 70~80°，控制熔池指向。</p>
<p>下面滑块实时联动 3D：调弧长看焊钳高度变化，调参数看截面预览变化。</p>`,
  mount(c) {
    const sI = mkSlider({ label: '焊接电流 I', min: 60, max: 220, step: 5, value: P.I, unit: ' A', onInput: (v) => { P.I = v; drawPreview(); } });
    const sSp = mkSlider({ label: '运条速度', min: 60, max: 320, step: 10, value: P.speed, unit: ' mm/min', onInput: (v) => { P.speed = v; drawPreview(); } });
    const sAl = mkSlider({ label: '弧长', min: 1.5, max: 8, step: 0.5, value: P.arcLen, unit: ' mm', onInput: (v) => { P.arcLen = v; } });
    ensurePreview();
    const pvBox = el('div', 'gj-panel');
    pvBox.appendChild(previewCv);
    c.append(sI, sSp, sAl, pvBox, mkHint('把弧长拉到 6mm+ 或速度拉到 280+，看截面预览变成咬边形'));
  },
  hud(box) {
    const c = hudCard([
      ['电流 I', 'ii', `${P.I} A`],
      ['速度', 'sp', `${P.speed} mm/min`],
      ['弧长', 'al', `${P.arcLen} mm`],
      ['焊条角度', 'an', '70~80°'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '平焊堆敷仿真',
  cam: { pos: [0.2, 4.7, 2.3], tgt: [-0.4, 3.72, 0] },
  lesson: `<p>平焊堆敷：在钢板上沿直线堆焊一条焊缝。<b>步骤：防护检查 → 选电流 → 引弧 → 匀速运条 → 收弧</b>。</p>
<p>参数按板厚选：δ6mm 推荐 <b>120~170A</b>。焊完自动出评价卡（宽度/余高/成形质量）。</p>`,
  mount(c) {
    const sI = mkSlider({ label: '焊接电流 I', min: 60, max: 220, step: 5, value: P.I, unit: ' A', onInput: (v) => { P.I = v; drawPreview(); } });
    const sSp = mkSlider({ label: '运条速度', min: 60, max: 320, step: 10, value: P.speed, unit: ' mm/min', onInput: (v) => { P.speed = v; drawPreview(); } });
    const sAl = mkSlider({ label: '弧长', min: 1.5, max: 8, step: 0.5, value: P.arcLen, unit: ' mm', onInput: (v) => { P.arcLen = v; } });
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
      mkBtn('② 引弧', () => startStrike('scratch')),
      mkBtn('③ 开始运条堆敷', () => startRun(), true),
    );
    c.append(thChips, mkHint('板厚选择', false), sI, sSp, sAl, pvBox, row);
  },
  hud(box) {
    const c = hudCard([
      ['板厚', 'th', '—'],
      ['电流 I', 'ii', `${P.I} A`],
      ['焊缝长度', 'ln', '0%'],
      ['状态', 'st', '待机'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const th = PLATE_THICKNESS.find((t) => t.key === P.thick);
    c.th.textContent = `δ${th.mm} mm（推荐 ${th.iLo}~${th.iHi}A）`;
    c.ln.textContent = `${Math.round((sim.seg / N_SEG) * 100)}%`;
    c.st.textContent = sim.welding ? '运条中…' : sim.phase === 'done' ? '完成' : '待机';
  },
});

CHAPTERS.push({
  title: '常见缺陷辨识',
  cam: { pos: [0.5, 4.8, 2.4], tgt: [-0.4, 3.72, 0] },
  lesson: `<p>四种常见焊缝外观缺陷（对应标准「 welds 缺陷」认知）：<b>咬边</b>（弧长过长/速度过快，母材边缘被挖出凹槽）、<b>未熔合</b>（电流太低冷接）、<b>焊瘤</b>（速度过慢熔池下淌）、<b>烧穿</b>（电流超板厚上限）。</p>
<p class="hl">分支练习：先选板厚，再选电流——选错会直接在 3D 里复现缺陷并告警。</p>`.replace('「 welds 缺陷」', '「焊缝缺陷」'),
  mount(c) {
    const thChips = mkChips(PLATE_THICKNESS.map((t) => [t.key, t.label]), P.thick, (k) => {
      P.thick = k;
      const th = PLATE_THICKNESS.find((t) => t.key === k);
      toast(`板厚 δ${th.mm}mm：推荐电流 ${th.iLo}~${th.iHi} A`, 'ok', 3600);
    });
    const iChips = mkChips([['i80', '80A'], ['i110', '110A'], ['i140', '140A'], ['i170', '170A'], ['i210', '210A']], 'i140', (k) => {
      const v = parseInt(k.slice(1), 10);
      P.I = v;
      const th = PLATE_THICKNESS.find((t) => t.key === P.thick);
      if (v > th.iHi + 10) {
        setAlarm(`烧穿！${v}A 超过 δ${th.mm}mm 板厚上限（≤${th.iHi}A）——薄板烧穿演示：看 3D 焊缝塌陷`);
        ensureBead(N_SEG);
      } else if (v < th.iLo - 15) {
        setAlarm(`未熔合预警：${v}A 低于 δ${th.mm}mm 推荐下限（≥${th.iLo}A），熔深不足`);
        ensureBead(N_SEG);
      } else {
        clearAlarm();
        toast(`${v}A 在 δ${th.mm}mm 推荐区间内——参数匹配`, 'ok', 3200);
        ensureBead(N_SEG);
      }
    });
    c.append(mkHint('① 选板厚', false), thChips, mkHint('② 选电流（选错复现缺陷）', false), iChips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('复现：咬边（弧长 6mm）', () => { Object.assign(P, { arcLen: 6, speed: 180, I: 130 }); ensureBead(N_SEG); toast('咬边：弧长过长，两侧凹槽', 'warn'); }),
      mkBtn('复现：焊瘤（速度 80）', () => { Object.assign(P, { speed: 80, arcLen: 3, I: 130 }); ensureBead(N_SEG); toast('焊瘤：速度过慢熔池下淌', 'warn'); }),
      mkBtn('复现：良好成形', () => { Object.assign(P, { arcLen: 3, speed: 180, I: 130 }); ensureBead(N_SEG); clearAlarm(); toast('成形良好', 'ok'); }),
    );
    c.appendChild(row);
  },
  hud(box) {
    const c = hudCard([
      ['板厚', 'th', '—'],
      ['电流', 'ii', `${P.I} A`],
      ['推荐区间', 'rc', '—'],
      ['当前评定', 'gr', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const th = PLATE_THICKNESS.find((t) => t.key === P.thick);
    const prof = beadProfile();
    c.th.textContent = `δ${th.mm} mm`;
    c.rc.textContent = `${th.iLo}~${th.iHi} A`;
    c.gr.innerHTML = prof.grade === 'good' ? '<span class="ev-good">成形良好</span>' : `<span class="ev-bad">${{ undercut: '咬边', cold: '未熔合', burn: '烧穿', roping: '焊瘤' }[prof.grade]}</span>`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2.4, 6.4, 10], tgt: [-0.3, 4.2, 0] },
  lesson: `<p>焊工安全十条（对应标准「安全防护」要求）：</p>
<div class="gj-safe">
<div>引弧前<b>必须戴焊接面罩</b>，防弧光灼伤（电光性眼炎）</div>
<div><b>焊接手套 + 工作服</b>护住手背小臂，防烫防飞溅</div>
<div>焊接场所<b>清除易燃物</b>，配灭火器材</div>
<div><b>焊机外壳接地</b>，电缆绝缘破损禁用</div>
<div>焊钳<b>不触工件</b>，暂离时焊钳挂放绝缘处</div>
<div>地线夹<b>夹紧清洁金属面</b>，严禁搭接钢筋网代替</div>
<div>容器管道<b>未清洗置换不得焊接</b></div>
<div>打磨清渣<b>戴护目镜</b>，焊渣高温防烫</div>
<div>工作结束<b>断电</b>、清理现场、工件降温后移动</div>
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
  clearAlarm();
  Object.assign(P, { I: 130, speed: 180, arcLen: 3.0, thick: 't6' });
  ensureBead(0);
  if (beadMesh) beadMesh.material = CM.beadHot();
  slagMeshes.forEach((m) => machine.remove(m));
  slagMeshes = [];
  idlePose();
  closeQuiz();
  const ev = $('gjEval');
  if (ev) ev.remove();
  toast('已重置：焊缝清除、参数复位、防护需重新确认', 'ok');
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
    const key = 'edulab-gjsw-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'holder-near', 'arc-near', 'machine-near', 'helmet-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4 || i === 5) { // 堆敷/缺陷章预置一条成形焊缝
      P.I = 130; P.speed = 180; P.arcLen = 3;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addSlag();
      sim.protectionCheck.mask = sim.protectionCheck.gloves = true;
    }
    if (i === 5) { // 缺陷章预置咬边焊缝
      P.arcLen = 6;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
    }
    if (i === 2) { // 引弧章定格划擦相位
      sim.welding = true; sim.phase = 'strike-scratch'; sim.t = 0.9; sim.dur = 1.6;
      stepSim(0.001);
      sim.welding = false;
    }
    if (i === 3) { // 运条章定格电弧燃烧相位
      sim.welding = true; sim.phase = 'run'; sim.t = 0.5; sim.dur = 4;
      P.I = 130; P.speed = 180; P.arcLen = 3;
      stepSim(0.001);
      sim.arcI = 1;
      arcLight.intensity = 34;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.9);
    }
    if (i === 2) { arcLight.intensity = Math.max(arcLight.intensity, 30); arcGlow.scale.setScalar(0.8); }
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
      sim.welding = true; sim.phase = 'run'; sim.t = 0.4; sim.dur = 4;
      stepSim(0.001);
      sim.arcI = 1;
      arcLight.intensity = 32;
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

window.__gjSmawWelding = {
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
  startStrike, startRun,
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
      I: P.I, speed: P.speed, arcLen: P.arcLen, thick: P.thick,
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
  window.__gjSmawWelding.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-smaw-welding] boot failed:', err);
}
