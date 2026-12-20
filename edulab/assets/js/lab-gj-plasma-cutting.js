/* EduLab · 工匠学院 lab-gj-plasma-cutting.js — 等离子切割三维互动实训（焊工方向·碳钢板下料）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由埋弧焊版复制改编（GJ-06 批 GJ-47）。
   培训依据：《焊工国家职业技能标准》（2018 年版）职业编码 6-18-02-04（人力资源社会保障部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（等离子弧/割炬/割嘴/压缩空气/挂渣/切口宽度/后拖量/穿孔起弧）与通用切割教材一致。
   教学核心：碳钢板下料切割（10mm Q235 板沿划线切割）——
     切割电流/气压/割速 → 切口宽度与挂渣联动（教学式）；
     弧柱动画：电弧+气流吹开熔渣粒子（割炬小车沿切割线行走）；
     分支：气压不足 → 挂渣+后拖量增大告警（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 工件：20mm Q345 厚板 I 型对接（4mm 间隙+引板），平对接焊缝情境
const PLATE = { x: -0.2, z: 0, w: 4.0, d: 2.4, t: 0.2, y: 3.6 }; // 厚板顶面 y（20mm 板）
const GAP = 0.04;                       // 切口宽 4mm（沿 X 切割线，切口把板分开）
const BENCH = { y: 3.4, x: 0, z: 0, w: 6.4, d: 3.2 };
const SEAM_X0 = -1.6, SEAM_X1 = 1.0;   // 切割线路径（沿 X，划线切割）
const N_SEG = 48;                       // 切口分段数

/* 等离子切割工艺参数：切割电流 40~120A / 气压 0.3~0.8MPa（挂渣联动核心） */
const PRESS_OK_LO = 0.45;               // 气压低于 0.45MPa → 挂渣+后拖量增大（本变体核心分支）
const P = { I: 80, speed: 40, press: 0.6, mask: true, gloves: true };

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
  flux() { return new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 0.95, metalness: 0.05 }); }, // 瓷套/颗粒（棕褐）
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
  slag: () => stdMat(0x4a4438, 0.85, 0.1),             // 焊渣/气孔斑
  seam: () => stdMat(0x242a30, 0.7, 0.2),
  glove: () => stdMat(0xb8986a, 0.8, 0.02),
  bottle: () => stdMat(0x3e5a74, 0.42, 0.35),          // 罐体蓝灰漆（储气罐）
  bottleValve: () => stdMat(0xb8a24a, 0.35, 0.7),      // 瓶阀黄铜
  feeder: () => stdMat(0x515a62, 0.5, 0.4),            // 送丝机构壳体
  gasHose: () => stdMat(0x3a6a4c, 0.8, 0.05),          // 气管（绿橡胶）
  copper: () => stdMat(0xc9945a, 0.32, 0.8),           // 导电嘴纯铜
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
  { key: 'machine', name: '等离子切割电源', anchor: [-4.4, 1.7, 0.4], desc: '等离子切割电源：输出 40~120A 切割电流，高频起弧把压缩空气电离成等离子弧——电流决定切口能力与切口宽度。' },
  { key: 'holder', name: '割炬小车', anchor: [-0.5, 4.35, 0], desc: '切割行走小车：跨切割线行走带动割炬匀速移动——割速不稳切口忽宽忽窄，后拖量增大。' },
  { key: 'torch', name: '割炬与割嘴', anchor: [-0.5, 4.15, 0], desc: '割炬：电极+割嘴（铜嘴+瓷套）。割嘴孔道压缩电弧成柱状等离子弧（弧心可达 20000℃）；割嘴孔径匹配板厚与电流。' },
  { key: 'cylinder', name: '空气压缩机储气罐', anchor: [2.6, 3.8, -0.85], desc: '压缩空气源：压力表读数 0.3~0.8MPa。气压不足弧柱拉不长、熔渣吹不净——挂渣成串（本页第 6 章分支演示）。' },
  { key: 'feeder', name: '送气与控制单元', anchor: [-3.1, 2.6, 0.9], desc: '气路控制盒：调节切割气压与引弧气流；气路漏气会导致弧压不稳、切口发虚。' },
  { key: 'cable', name: '切割电缆', anchor: [-2.8, 2.2, 1.1], desc: '连接电源与割炬的切割电缆，大电流截面粗；接头牢固、绝缘完好，不得破损漏电。' },
  { key: 'clamp', name: '地线夹（接地夹）', anchor: [1.9, 3.8, 0.7], desc: '把切割回路接到钢板上；必须夹紧清洁金属面——接触不良时电弧不稳甚至打火烧伤板面。' },
  { key: 'helmet', name: '防护面罩', anchor: [2.6, 4.1, 0.9], desc: '等离子弧紫外线极强且噪声大——切割必须戴带护目片的面罩，弧光性眼炎即「电光眼」就是防护不足。' },
  { key: 'workpiece', name: '碳钢板下料件', anchor: [-0.2, 3.7, 1.2], desc: '10mm Q235 碳钢板沿划线切割下料：切前清理割线两侧铁锈漆皮——氧化皮会让起弧困难、切口发毛。' },
  { key: 'bench', name: '切割工作台', anchor: [2.4, 3.2, 1.5], desc: '钢制切割台：格栅台面让熔渣落下、挂渣可以观察；台面不得堆放易燃物，切后工件高温防烫。' },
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
let holderGroup, electrodeMesh, tipMesh, helmetMesh, dropMesh;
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

  // 对接接头工件（两块 20mm 厚板 z 向拼缝，gap 4mm，带轧皮纹理）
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
  const halfD = (PLATE.d - GAP) / 2;
  wg.add(mesh(box(PLATE.w, PLATE.t, halfD), CM.plate(), { p: [PLATE.x, PLATE.y - PLATE.t / 2, -GAP / 2 - halfD / 2], cast: true, recv: true }));
  wg.add(mesh(box(PLATE.w, PLATE.t, halfD), CM.plate(), { p: [PLATE.x, PLATE.y - PLATE.t / 2, GAP / 2 + halfD / 2], cast: true, recv: true }));
  // 板缘暗线 + 引板（两端工艺板，焊后割掉）
  wg.add(bakedMesh([
    [box(PLATE.w + 0.02, 0.03, halfD * 2 + GAP + 0.02), PLATE.x, PLATE.y - PLATE.t - 0.01, PLATE.z],
    [box(0.03, PLATE.t, halfD), PLATE.x - PLATE.w / 2 - 0.01, PLATE.y - PLATE.t / 2, -GAP / 2 - halfD / 2],
    [box(0.03, PLATE.t, halfD), PLATE.x + PLATE.w / 2 + 0.01, PLATE.y - PLATE.t / 2, GAP / 2 + halfD / 2],
  ], CM.seam()));
}

/* 焊机 + 两根电缆}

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
  // 焊接电缆：焊机 → 后方绕行 → 焊枪手柄尾
  mk([[mx - 0.3, 0.5, 0.4], [mx - 0.5, 0.2, 1.2], [-2.6, 0.15, 1.9], [-1.2, 0.3, 1.8], [-0.7, 1.6, 1.4], [-0.62, 3.4, 0.9], [-0.55, 4.7, 0.7]], 0.055);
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

/* 等离子割炬小车（底盘跨切割线行走 + 竖直割炬）+ 气路控制单元/压缩空气管（变体改编核心） */
function holderBuild() {
  holderGroup = new THREE.Group();
  holderGroup.name = 'part-holder';
  holderGroup.position.set(SEAM_X0 - 0.25, PLATE.y + 0.16, 0);
  const hg = holderGroup;
  // 底盘与跨缝行走轮（轮压在两板面上，缝从车底穿过）
  hg.add(mesh(box(0.52, 0.07, 0.4), CM.machine(), { p: [0, -0.115, 0], cast: true }));
  const wheelAt = [[-0.2, -0.19, 0.22], [0.2, -0.19, 0.22], [-0.2, -0.19, -0.22], [0.2, -0.19, -0.22]];
  for (const [wx, wy, wz] of wheelAt) hg.add(mesh(cyl(0.075, 0.075, 0.05, 18), CM.machineDark(), { p: [wx, wy, wz], r: [Math.PI / 2, 0, 0], cast: true }));
  // 立柱 + 控制盒 + 行走电机
  hg.add(mesh(box(0.06, 0.46, 0.06), CM.feeder(), { p: [-0.18, 0.12, -0.13], cast: true }));
  hg.add(mesh(box(0.34, 0.14, 0.24), CM.machine(), { p: [-0.02, 0.36, -0.1], cast: true }));
  hg.add(mesh(cyl(0.05, 0.05, 0.1, 14), CM.machineDark(), { p: [0.16, -0.19, 0], r: [0, 0, Math.PI / 2], cast: true })); // 行走电机（横轴）
  // 割枪体（竖直枪柄 + 割嘴铜锥 + 瓷保护套）——等离子割炬
  const torch = new THREE.Group();
  torch.name = 'part-torch';
  torch.position.set(0, 0.1, 0);
  torch.add(mesh(cyl(0.055, 0.045, 0.3, 18), CM.machine(), { p: [0, 0.02, 0], cast: true }));      // 枪柄
  torch.add(mesh(cyl(0.03, 0.024, 0.1, 16), CM.copper(), { p: [0, -0.17, 0], cast: true }));       // 割嘴铜锥
  torch.add(mesh(cyl(0.012, 0.012, 0.05, 12), CM.machineDark(), { p: [0, -0.24, 0], cast: true })); // 喷孔段
  torch.add(mesh(cyl(0.026, 0.03, 0.05, 14, true), CM.flux(), { p: [0, -0.2, 0] }));               // 瓷保护套环
  hg.add(torch);
  electrodeMesh = new THREE.Group();
  electrodeMesh.name = 'part-wire';
  hg.add(electrodeMesh);
  dropMesh = mesh(new THREE.SphereGeometry(0.02, 12, 10), CM.beadHot(), { p: [0, -0.27, 0] });
  dropMesh.visible = false;
  hg.add(dropMesh);
  machine.add(hg);

  /* 空压机储气罐（part-cylinder：罐体+压力表+出气阀）置于台面右后 */
  const cy = partGroup('cylinder');
  cy.add(mesh(cyl(0.26, 0.28, 0.62, 26), CM.feeder(), { p: [2.6, BENCH.y + 0.31, -0.85], cast: true }));
  cy.add(mesh(cyl(0.05, 0.05, 0.16, 12), CM.machineDark(), { p: [2.6, BENCH.y + 0.68, -0.85], cast: true })); // 罐口
  cy.add(mesh(cyl(0.045, 0.045, 0.05, 14), CM.machineDark(), { p: [2.38, BENCH.y + 0.62, -0.85], r: [Math.PI / 2, 0, 0], cast: true })); // 压力表座
  cy.add(mesh(cyl(0.055, 0.055, 0.035, 16), stdMat(0xdfe4ea, 0.35, 0.15), { p: [2.38, BENCH.y + 0.64, -0.82], r: [Math.PI / 2, 0, 0], cast: true })); // 表盘

  /* 气路控制单元（part-feeder）：盒体 + 调压轮盘 + 气源接口，置于电源侧支架 */
  const fd = partGroup('feeder');
  fd.add(mesh(box(0.95, 0.7, 0.62), CM.feeder(), { p: [-3.1, 2.35, 0.9], cast: true, recv: true }));
  fd.add(mesh(box(1.1, 0.14, 0.7), CM.benchLeg(), { p: [-3.1, 1.9, 0.9], cast: true })); // 支架
  fd.add(mesh(cyl(0.2, 0.2, 0.09, 26), CM.machineDark(), { p: [-3.1, 2.42, 1.23], r: [Math.PI / 2, 0, 0], cast: true })); // 送丝轮盘
  fd.add(mesh(cyl(0.05, 0.05, 0.12, 12), CM.copper(), { p: [-3.1, 2.42, 1.27], r: [Math.PI / 2, 0, 0], cast: true })); // 压紧轴
  fd.add(mesh(box(0.16, 0.24, 0.3), CM.machineDark(), { p: [-3.36, 2.5, 0.9], cast: true })); // 气源接口座
  fd.add(mesh(new THREE.TorusGeometry(0.16, 0.035, 10, 26), CM.wire(), { p: [-3.62, 2.5, 0.9], r: [0, Math.PI / 2, 0] })); // 调压旋盘

  /* 走管：切割电缆（电源→控制单元→割炬）+ 压缩空气管（储气罐→割炬） */
  const mkTube = (pts, r, mat) => {
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 8, false);
    const o = mesh(geo, mat, { cast: true });
    machine.add(o);
    return o;
  };
  mkTube([[-3.55, 2.5, 0.9], [-2.4, 2.2, 1.5], [-1.3, 2.6, 1.6], [-0.75, 4.0, 1.0], [-0.6, 4.35, 0.35], [-0.5, 4.34, 0.0]], 0.045, CM.cable());
  mkTube([[2.6, BENCH.y + 0.7, -0.85], [1.2, BENCH.y + 0.95, -0.6], [-0.4, PLATE.y + 0.85, -0.3], [-0.5, PLATE.y + 0.55, 0]], 0.035, CM.gasHose()); // 压缩空气管：储气罐→割枪

  // 防护面罩 + 护目镜盒（立在台面右侧）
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

/* 由参数计算熔深与成形（SAW 教学模型，mm）：
   熔深 ≈ 4 + 0.022×(I−400) − 0.15×(焊速−30)，钳制 2~14mm（教学式）；
   质量判据：覆盖<70% → 气孔+弧光外露；熔深<6 → 未焊透；I>720 且焊速<25 → 烧穿；粒度过粗+覆盖<90 → 夹渣 */
function beadProfile() {
  // 切口宽（教学式）：kw ≈ 3 + 0.02×(I−80) + 4×(气压−0.6) − 0.03×(割速−40)，单位 mm
  const kw = THREE.MathUtils.clamp(3 + (P.I - 80) * 0.02 + (P.press - 0.6) * 4 - (P.speed - 40) * 0.03, 1.5, 8);
  let grade = 'good';
  let note = '切口良好：挂渣少、切口窄、上缘无烧塌——可直接下料。';
  if (P.press < PRESS_OK_LO) { grade = 'dross'; note = `挂渣+后拖量增大：气压仅 ${P.press.toFixed(2)}MPa，等离子弧柱拉不长、熔渣吹不净，切口下缘挂渣成串。`; }
  else if (kw < 2.2 && P.speed > 55) { grade = 'uncut'; note = `未切透风险：${P.I}A 配割速 ${P.speed}cm/min，切口过窄（${kw.toFixed(1)}mm），板上残桥未断。`; }
  else if (P.I > 105 && P.speed < 32) { grade = 'burnt'; note = `上缘烧塌：${P.I}A 大电流配低速 ${P.speed}cm/min，热输入过大，切口上缘圆角塌边。`; }
  return { pen: kw, grade, note };
}

/* 切口缘熔凝带几何（切口两缘的低平热影响亮带；burnt 圆角塌边加宽） */
function beadShape(pen, grade) {
  const wU = Math.min(0.16, 0.05 + pen * 0.012);   // 每侧缘宽
  const hU = 0.018;                                // 缘厚（熔凝层）
  const s = new THREE.Shape();
  if (grade === 'burnt') {
    s.moveTo(-wU * 1.6, 0);
    s.quadraticCurveTo(0, hU * 2.2, wU * 1.6, 0);   // 塌边圆角
  } else {
    s.moveTo(-wU, 0);
    s.quadraticCurveTo(-wU * 0.5, hU, 0, hU);
    s.quadraticCurveTo(wU * 0.5, hU, wU, 0);
  }
  return s;
}
function buildBeadGeo(segCount) {
  const { pen, grade } = beadProfile();
  const shape = beadShape(pen, grade === 'dross' ? 'good' : grade);
  const len = (SEAM_X1 - SEAM_X0) * segCount / N_SEG;
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2); // 挤出方向 → X；shape x → 世界 Z（截面对称），shape y → 世界 Y（缘高向上）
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
  ensureSlag(segCount);
}

/* 切口两缘熔凝亮带（已切段沿缝两侧各一条细亮带；挂渣态隔段断续示意后拖） */
function ensureSlag(segCount) {
  slagMeshes.forEach((m) => machine.remove(m));
  slagMeshes = [];
  const dross = P.press < PRESS_OK_LO;
  const items = [];
  for (let i = 0; i < segCount; i++) {
    if (dross && i % 3 === 1) continue; // 后拖断续示意
    const x = SEAM_X0 + (i + 0.5) * (SEAM_X1 - SEAM_X0) / N_SEG;
    items.push([box(0.05, 0.01, 0.062), x, PLATE.y + 0.004, GAP / 2 - 0.031, 0, 0, 0]);
    items.push([box(0.05, 0.01, 0.062), x, PLATE.y + 0.004, -GAP / 2 + 0.031, 0, 0, 0]);
  }
  if (!items.length) return;
  const layer = bakedMesh(items, CM.slag(), 'kerf-edges'); // 合并烘焙：48 段×2 缘 1 draw call
  slagMeshes.push(layer);
  machine.add(layer);
  // 挂渣：切口下缘成串渣珠（板厚底面 y = PLATE.y - PLATE.t）
  if (dross) {
    const drops = [];
    for (let i = 0; i < segCount; i += 2) {
      const x = SEAM_X0 + (i + 0.5) * (SEAM_X1 - SEAM_X0) / N_SEG;
      drops.push([new THREE.SphereGeometry(0.016 + rnd() * 0.008, 8, 6), x, PLATE.y - PLATE.t - 0.012 - rnd() * 0.02, (rnd() - 0.5) * GAP]);
    }
    const d = bakedMesh(drops, CM.slag(), 'dross-drops');
    slagMeshes.push(d);
    machine.add(d);
  }
}

/* 上缘烧塌斑点（burnt 缺陷复现时沿切口上缘密布；normal 态少量渣屑） */
function addPores(pore) {
  for (let i = 0; i < (pore ? 14 : 4); i++) {
    const m = mesh(new THREE.BoxGeometry(0.02 + rnd() * 0.03, 0.012, 0.02 + rnd() * 0.03), CM.slag(), {
      p: [SEAM_X0 + rnd() * (SEAM_X1 - SEAM_X0), PLATE.y + 0.006 + rnd() * 0.012, (GAP / 2 + 0.01 + rnd() * 0.03) * (rnd() > 0.5 ? 1 : -1)],
    });
    m.rotation.y = rnd() * Math.PI;
    machine.add(m);
    slagMeshes.push(m);
  }
}
/* ============================== 仿真引擎 ============================== */

const sim = {
  welding: false, phase: 'idle',   // idle | strike | run | done（SAW 小车自动焊：引弧→行走施焊→收弧）
  t: 0, dur: 0, seg: 0, pathX: SEAM_X0,
  doneRuns: 0, lastEval: null,
  arcI: 0,                          // 电弧光闪烁强度
  dropT: 0, dropPeriod: 0.14,       // 熔滴过渡动画相位
  protectionCheck: { mask: false, gloves: false },
  welds: [],                        // 已完成焊缝记录（缺陷辨识章复用）
  alarm: null,
};

function setAlarm(msg) { sim.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { sim.alarm = null; }

/* 小车工位：跨缝行走，底盘高度固定（轮压板面）；lift 仅微调弧点光晕高度 */
const GUN_DROP = 0.0;
function placeHolder(px, lift) {
  holderGroup.position.set(px, PLATE.y + 0.16, 0);
  arcLight.position.set(px, PLATE.y + 0.05, 0);
  arcGlow.position.set(px, PLATE.y + 0.045, 0);
}
/* 待机位（小车停在起点） */
function idlePose() {
  holderGroup.position.set(SEAM_X0 - 0.25, PLATE.y + 0.16, 0);
  holderGroup.rotation.set(0, 0, 0);
  arcLight.intensity = 0;
  arcGlow.visible = false;
  if (dropMesh) dropMesh.visible = false;
}

/* 等离子起弧（高频小弧→转移大弧穿孔后小车起步）——保留防护双分支 */
function startStrike() {
  if (sim.welding) return;
  if (!sim.protectionCheck.mask) {
    setAlarm('未戴护目面罩——弧光与飞溅会伤眼，清渣烟尘也要防护。先完成防护检查');
    return;
  }
  if (P.press < PRESS_OK_LO) {
    toast(`气压仅 ${P.press.toFixed(2)}MPa（低于 ${PRESS_OK_LO}）——起弧可以但切口会挂渣，实训课请先调压`, 'warn', 4200);
  }
  sim.welding = true;
  sim.phase = 'strike';
  sim.t = 0;
  sim.dur = 1.1;
  sim.pathX = SEAM_X0 + 0.3;
}
function startRun() {
  if (sim.welding) return;
  if (!sim.protectionCheck.mask) {
    setAlarm('未戴焊接面罩——起弧前必须完成防护检查');
    return;
  }
  if (!sim.protectionCheck.gloves) {
    setAlarm('未戴焊接手套——高温渣壳与飞溅会烫伤手背');
    return;
  }
  if (P.press < PRESS_OK_LO) {
    toast(`气压仅 ${P.press.toFixed(2)}MPa——继续切割将挂渣成串（分支演示）`, 'warn', 4200);
  }
  sim.welding = true;
  sim.phase = 'run';
  sim.t = 0;
  sim.dur = 2.8 + (P.speed / 30) * 2.2;   // 视觉时长随焊速 3~5s
  sim.pathX = SEAM_X0;
  sim.seg = 0;
  ensureBead(0);
}

function stepSim(dt) {
  if (!sim.welding) return;
  sim.t += dt;
  const k = THREE.MathUtils.clamp(sim.t / sim.dur, 0, 1);
  const prof = beadProfile();

  if (sim.phase === 'strike') {
    // 等离子起弧：小弧转移穿孔 → 小车起步
    const lift = k < 0.45 ? THREE.MathUtils.lerp(0.05, 0.02, k / 0.45) : 0.02; // 弧点光晕贴缝
    sim.pathX = SEAM_X0 + 0.3;
    placeHolder(sim.pathX, lift);
    sim.arcI = k > 0.45 ? 1 : (k > 0.38 ? 0.75 : 0);
  } else if (sim.phase === 'run') {
    sim.pathX = SEAM_X0 + (SEAM_X1 - SEAM_X0) * k;
    const lift = 0.06;
    placeHolder(sim.pathX, lift);
    sim.arcI = 0.85 + Math.sin(sim.t * 40) * 0.15;
    const segTarget = Math.floor(k * N_SEG);
    if (segTarget > sim.seg) {
      sim.seg = segTarget;
      ensureBead(sim.seg);
      if (rnd() > 0.4) spawnSparks(sim.pathX, PLATE.y + 0.03, 0, prof.grade === 'burn' ? 3 : 1);
    }
  }

  // 穿孔点辉光（起弧穿孔阶段可见：割嘴下亮点）
  if (dropMesh && sim.phase === 'strike') {
    dropMesh.visible = true;
    dropMesh.scale.setScalar(0.8 + Math.sin(sim.t * 30) * 0.2);
  } else if (dropMesh) {
    dropMesh.visible = false;
  }

  // 电弧光：等离子弧柱裸弧更亮；气压不足 → 弧柱发虚（闪烁加剧）
  const dross = P.press < PRESS_OK_LO;
  arcLight.intensity = sim.arcI * ((dross ? 26 : 18) + Math.sin(sim.t * 47) * (dross ? 10 : 5));
  arcGlow.visible = sim.arcI > 0.1;
  const gs = (dross ? 0.95 : 0.7) + sim.arcI * (dross ? 0.5 : 0.2) + Math.sin(sim.t * 30) * 0.08;
  arcGlow.scale.setScalar(gs);

  if (k >= 1) {
    sim.welding = false;
    if (sim.phase === 'run') {
      sim.phase = 'done';
      sim.doneRuns += 1;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addPores(prof.grade === 'porosity');
      const ev = { pen: +prof.pen.toFixed(1), grade: prof.grade, note: prof.note };
      sim.lastEval = ev;
      sim.welds.push(ev);
      showEval();
      toast(`切割完成：切口宽 ${ev.pen} mm —— ${ev.note}`, prof.grade === 'good' ? 'ok' : 'warn', 5200);
      if (prof.grade === 'dross') setAlarm(`挂渣成串+后拖量增大！气压仅 ${P.press.toFixed(2)}MPa，熔渣吹不净——调压到 0.5MPa 以上再切`);
      else if (prof.grade === 'uncut') setAlarm(`未切透残桥！${P.I}A 割速 ${P.speed} 过快——降速或加大电流`);
      else if (prof.grade === 'burnt') setAlarm(`上缘烧塌！${P.I}A 大电流低速热输入过大——提割速或降电流`);
    } else {
      sim.phase = 'idle';
      toast('起弧穿孔成功：弧柱建立——穿孔完成后小车行走切割', 'ok', 3600);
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
  'carriage-near': { pos: [-0.75, 4.85, 1.9], tgt: [-1.85, 3.95, 0] },
  'arc-near': { pos: [-0.8, 4.35, 1.5], tgt: [-1.6, 3.7, 0] },
  'hopper-near': { pos: [-1.35, 4.95, 1.25], tgt: [-1.85, 4.1, 0] },
  'machine-near': { pos: [-2.2, 2.6, 3.2], tgt: [-4.2, 1.5, -0.1] },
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
  bx.innerHTML = `
    <div class="ev-title">施焊评价 · 20mm 厚板对接</div>
    <div class="ev-row"><span>熔深</span><b>${ev.pen} mm</b></div>
    <div class="ev-row"><span>焊接电流</span><b>${P.I} A</b></div>
    <div class="ev-row"><span>焊速</span><b>${P.speed} cm/min</b></div>
    <div class="ev-row"><span>切割气压</span><b>${P.press.toFixed(2)} MPa · 电流 ${P.I}A</b></div>
    <div class="ev-row"><span>成形评定</span><b>${ev.grade === 'good' ? '良好' : { porosity: '气孔', shallow: '未焊透', burn: '烧穿', clag: '夹渣' }[ev.grade]}</b></div>
    <div class="ev-note">${ev.note}</div>`;
}

let previewCv = null, previewCtx = null;
function ensurePreview() {
  if (previewCv) return;
  previewCv = document.createElement('canvas');
  previewCv.width = 252; previewCv.height = 120;
  previewCv.className = 'gj-preview';
  previewCtx = previewCv.getContext('2d');
  drawPreview();
}
/* 接头截面预览：两板+间隙+焊缝截面+熔深 t 标注 */
function drawPreview() {
  if (!previewCtx) return;
  const c = previewCtx, W = 252, H = 120;
  c.clearRect(0, 0, W, H);
  const { pen, grade } = beadProfile();
  const baseY = 86, plateTop = baseY, plateH = 22;
  const cxm = W / 2;
  // 两板（左板右缘 cxm-2、右板左缘 cxm+2 = 4mm 间隙）
  c.fillStyle = '#5c6670';
  c.fillRect(10, plateTop, cxm - 12, plateH);
  c.fillRect(cxm + 2, plateTop, W - 12 - cxm - 2, plateH);
  c.strokeStyle = '#2c3138';
  c.strokeRect(10, plateTop, cxm - 12, plateH);
  c.strokeRect(cxm + 2, plateTop, W - 12 - cxm - 2, plateH);
  // 焊缝截面（骑缝）
  const wPx = Math.min(46, 16 + pen * 2.6), hPx = 6 + pen * 0.9;
  c.beginPath();
  if (grade === 'burn') {
    c.moveTo(cxm - wPx, plateTop);
    c.quadraticCurveTo(cxm - wPx * 0.4, plateTop + 10, cxm, plateTop + 12);
    c.quadraticCurveTo(cxm + wPx * 0.4, plateTop + 10, cxm + wPx, plateTop);
    c.lineTo(cxm + wPx * 0.8, plateTop - hPx * 0.55);
    c.quadraticCurveTo(cxm, plateTop - hPx, cxm - wPx * 0.8, plateTop - hPx * 0.55);
  } else if (grade === 'shallow') {
    c.moveTo(cxm - wPx * 0.55, plateTop);
    c.quadraticCurveTo(cxm, plateTop - hPx * 1.15, cxm + wPx * 0.55, plateTop);
  } else {
    c.moveTo(cxm - wPx, plateTop);
    c.quadraticCurveTo(cxm - wPx * 0.5, plateTop - hPx * 1.1, cxm, plateTop - hPx * 1.18);
    c.quadraticCurveTo(cxm + wPx * 0.5, plateTop - hPx * 1.1, cxm + wPx, plateTop);
  }
  c.closePath();
  c.fillStyle = grade === 'good' ? '#e88a3a' : '#c96b62';
  c.fill();
  // 熔深标注（板内阴影三角）
  const penPx = Math.min(plateH - 2, pen * 1.6);
  c.fillStyle = 'rgba(232,138,58,0.30)';
  c.beginPath();
  c.moveTo(cxm - wPx * 0.55, plateTop);
  c.lineTo(cxm, plateTop + penPx);
  c.lineTo(cxm + wPx * 0.55, plateTop);
  c.closePath();
  c.fill();
  c.fillStyle = '#98a2ac';
  c.font = '11px ui-sans-serif';
  c.fillText(`熔深 ${pen.toFixed(1)} mm`, 12, plateTop - hPx - 8);
  c.fillText(`间隙 4mm`, cxm + 6, H - 6);
  c.strokeStyle = 'rgba(232,138,58,0.8)';
  c.setLineDash([3, 3]);
  c.beginPath(); c.moveTo(cxm, plateTop + 1); c.lineTo(cxm, plateTop + penPx + 1); c.stroke();
  c.setLineDash([]);
  c.fillStyle = '#3c4650';
  c.fillText(grade === 'good' ? '成形良好' : { porosity: '气孔+弧光外露', shallow: '未焊透', burn: '烧穿', clag: '夹渣' }[grade], W - 96, 18);
}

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
    if (key === 'wire') v.copy(holderGroup.position).add(new THREE.Vector3(0.1, -0.3, 0.1));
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
  { q: '等离子切割的「等离子弧」是？', opts: ['压缩空气被电离成高温高导电的弧柱（弧心可达约 20000℃）', '普通氧乙炔火焰', '激光束', '电阻热'], correct: 0, why: '割嘴孔道压缩电弧与气流形成等离子体：能量密度远高于自由电弧，熔化并吹走切口金属——本页割炬剖视与弧柱动画演示这一过程。' },
  { q: '切割气压不足（低于 0.45MPa）的典型后果？', opts: ['挂渣成串、后拖量增大，切口发虚', '切口更光洁', '割嘴寿命延长', '没有影响'], correct: 0, why: '气流承担吹除熔渣的任务：压力低则吹力不足，熔渣挂在切口下缘成串、切口后拖线歪斜——本页第 6 章双向演示（调压对比）。' },
  { q: '切割电流增大、割速不变，切口宽度会？', opts: ['变宽（热输入增大，切口加宽、上缘易烧塌）', '变窄', '不变', '先窄后宽再窄'], correct: 0, why: '本页教学式 kw≈3+0.02×(I−80)+4×(气压−0.6)−0.03×(割速−40)：电流加宽切口，割速加宽效率、气压影响吹渣——三参数联动看第 5 章滑块。' },
  { q: '等离子切割起弧方式是？', opts: ['高频高压引弧（小弧引导→转移大弧穿孔）', '摩擦火柴式', '撞击打火', '激光引导'], correct: 0, why: '先高频引小弧、再导转移到钢板形成大弧：引弧后割嘴稍作停留「穿孔」再行走——起弧穿孔是第 2 章演示的第一阶段。' },
  { q: '切口下缘挂渣最直接的排除手段？', opts: ['把气压调到工艺范围（如 0.5MPa 以上）再切', '继续切不管它', '换更细割嘴加大电流', '降低切割电流'], correct: 0, why: '挂渣主因是气流吹力不足（气压低）或参数失配：先查气压表——气压够而仍挂渣再核对电流/割速匹配（本页第 6 章调压复位演示）。' },
  { q: '下料切割前必须清理割线两侧的？', opts: ['铁锈与漆皮（氧化皮影响起弧与切口质量）', '油漆标识', '一切颜色', '水分无关紧要'], correct: 0, why: '氧化皮绝缘会让转移弧起弧困难、切口发毛：切前钢丝刷清理割线两侧——本页工件部件说明即此要点。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '焊剂、熔深、缺陷辨识都过关，可以上手埋弧小车了。' : '回看第 1/2/4 章：防护检查与气压确认是等离子切割的第一课。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·SAW 厚板平对接自动焊情境） ============================== */

CHAPTERS.push({
  title: '等离子切割机组成与安全防护',
  cam: { pos: [3.2, 6.4, 9.6], tgt: [-0.3, 4.3, 0] },
  lesson: `<p>等离子切割四件套：<b>切割电源（40~120A）+ 割炬小车（跨线行走）+ 压缩空气系统（0.3~0.8MPa）+ 钢板工件</b>。</p>
<ul><li><b>割炬</b>：电极+铜割嘴+瓷套——割嘴孔道把电弧压缩成等离子弧柱</li>
<li><b>本页工件</b>：10mm Q235 碳钢板，沿划线切割下料</li></ul>
<p>点击部件看名称与功能；「模型标签」一键标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认设备与工件，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看割炬特写', () => { flyTo(VIEW_CAMS['hopper-near'].pos, VIEW_CAMS['hopper-near'].tgt); setPicked('torch'); }));
  },
  hud(box) {
    const c = hudCard([
      ['切割电流', 'ci', `${P.I} A`],
      ['切割气压', 'cp', `${P.press.toFixed(2)} MPa`],
      ['割速', 'cs', `${P.speed} cm/min`],
      ['板厚', 'pt', '10 mm Q235'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '防护检查与起弧穿孔',
  cam: { pos: [-0.75, 4.85, 1.9], tgt: [-1.85, 3.95, 0] },
  lesson: `<p><b>起弧两步走</b>：高频小弧引燃 → 转移大弧在板上<b>穿孔</b>——穿孔完成小车才起步行走。</p>
<ul><li>防护先决：<b>面罩（弧光性眼炎）+ 手套</b>，缺一不得起弧</li>
<li>穿孔时割嘴在起割点稍作停留，切穿后再行进</li></ul>
<p>先勾选防护检查，再「引弧穿孔」看弧柱建立——防护缺失会被拦截并告警。</p>`,
  mount(c) {
    c.appendChild(mkBtn('面罩：已佩戴', () => protectionToggle('mask')));
    c.appendChild(mkBtn('手套：已佩戴', () => protectionToggle('gloves')));
    c.appendChild(mkBtn('⚡ 引弧穿孔（起弧演示）', () => startStrike(), true));
    c.appendChild(mkBtn('▶ 直接开切（完整切割）', () => startRun()));
    c.appendChild(mkHint('不戴面罩直接引弧 = 拦截告警——这就是防护分支'));
  },
  hud(box) {
    const c = hudCard([
      ['面罩', 'mk', sim.protectionCheck.mask ? '已戴' : '未戴'],
      ['手套', 'gl', sim.protectionCheck.gloves ? '已戴' : '未戴'],
      ['电弧', 'ar', arcGlow.visible ? '燃烧' : '熄灭'],
      ['阶段', 'ph', sim.phase],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mk.innerHTML = sim.protectionCheck.mask ? '<span class="ev-good">已戴</span>' : '<span class="ev-bad">未戴</span>';
    c.gl.innerHTML = sim.protectionCheck.gloves ? '<span class="ev-good">已戴</span>' : '<span class="ev-bad">未戴</span>';
    c.ar.innerHTML = arcGlow.visible ? '<span class="ev-good">燃烧</span>' : '熄灭';
    c.ph.textContent = sim.phase;
  },
});

CHAPTERS.push({
  title: '等离子弧柱与气流吹渣（核心动画）',
  cam: { pos: [-0.8, 4.35, 1.5], tgt: [-1.6, 3.7, 0] },
  lesson: `<p><b>弧柱三要素</b>：电弧（电源）+ 压缩孔道（割嘴）+ 气流（压缩空气）——三者缺一不可。</p>
<ul><li>割嘴孔道把直径几毫米的电弧压缩成<b>高能量密度弧柱</b>（弧心可达约 20000℃）</li>
<li>气流从割嘴环隙喷出：<b>压缩电弧 + 吹除熔渣</b>双重角色——挂渣与否就看它</li></ul>
<p class="hl">看切割动画：弧点白亮、熔渣粒子被气流吹向切口下方——气压不足时渣吹不净（第 6 章分支）。</p>`,
  mount(c) {
    c.appendChild(mkChips([[0.3, '0.30 MPa'], [0.45, '0.45 MPa'], [0.6, '0.60 MPa'], [0.8, '0.80 MPa']], P.press, (k) => { P.press = k; }));
    c.appendChild(mkBtn('⚡ 起弧看弧柱', () => startStrike(), true));
    c.appendChild(mkHint('切气压 chips 后起弧——气压低弧柱发虚、熔渣吹不开'));
  },
  hud(box) {
    const c = hudCard([
      ['气压', 'cp', `${P.press.toFixed(2)} MPa`],
      ['气路状态', 'gs', P.press < PRESS_OK_LO ? '欠压' : '正常'],
      ['弧柱', 'ar', arcGlow.visible ? '燃烧' : '熄灭'],
      ['吹渣', 'bl', P.press < PRESS_OK_LO ? '不足' : '充分'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cp.textContent = `${P.press.toFixed(2)} MPa`;
    c.gs.innerHTML = P.press < PRESS_OK_LO ? '<span class="ev-bad">欠压</span>' : '<span class="ev-good">正常</span>';
    c.ar.innerHTML = arcGlow.visible ? '<span class="ev-good">燃烧</span>' : '熄灭';
    c.bl.innerHTML = P.press < PRESS_OK_LO ? '<span class="ev-bad">不足</span>' : '<span class="ev-good">充分</span>';
  },
});

CHAPTERS.push({
  title: '电流×气压×割速→切口质量（核心联动）',
  cam: { pos: [1.3, 4.9, 2.7], tgt: [-0.7, 4.2, 0] },
  lesson: `<p><b>切口宽教学式</b>：kw ≈ 3 + 0.02×(I−80) + 4×(气压−0.6) − 0.03×(割速−40)，单位 mm。</p>
<ul><li><b>电流 I</b>↑：切口加宽、能力增强；过大+低速 → 上缘烧塌</li>
<li><b>割速</b>↑：切口变窄、效率高；过快 → <b>未切透残桥</b></li>
<li><b>气压</b>：主司吹渣——不足即挂渣（分支章专讲）</li></ul>
<p>拖三组滑块看切口宽读数与割炬火花密度联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '切割电流', min: 40, max: 120, step: 5, value: P.I, unit: ' A', onInput: (v) => { P.I = v; } }));
    c.appendChild(mkSlider({ label: '割速', min: 20, max: 70, step: 5, value: P.speed, unit: ' cm/min', onInput: (v) => { P.speed = v; } }));
    c.appendChild(mkSlider({ label: '气压', min: 0.3, max: 0.8, step: 0.05, value: P.press, unit: ' MPa', fmt: (v) => v.toFixed(2), onInput: (v) => { P.press = v; } }));
    c.appendChild(mkBtn('▶ 切一刀验证', () => startRun(), true));
    c.appendChild(mkHint('先看切口宽读数，再切一刀对照切口缘与挂渣'));
  },
  hud(box) {
    const prof = beadProfile();
    const c = hudCard([
      ['切口宽', 'kw', `${prof.pen.toFixed(1)} mm`],
      ['预估质量', 'gr', prof.grade === 'good' ? '良好' : prof.grade === 'dross' ? '挂渣' : prof.grade === 'uncut' ? '未切透' : '烧塌'],
      ['热输入', 'hi', `${(P.I / P.speed * 10).toFixed(1)} A·min/m`],
      ['参数匹配', 'mt', prof.grade === 'good' ? '匹配' : '失配'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const prof = beadProfile();
    c.kw.textContent = `${prof.pen.toFixed(1)} mm`;
    c.gr.innerHTML = prof.grade === 'good' ? '<span class="ev-good">良好</span>' : '<span class="ev-bad">' + (prof.grade === 'dross' ? '挂渣' : prof.grade === 'uncut' ? '未切透' : '烧塌') + '</span>';
    c.hi.textContent = `${(P.I / P.speed * 10).toFixed(1)} A·min/m`;
    c.mt.innerHTML = prof.grade === 'good' ? '<span class="ev-good">匹配</span>' : '<span class="ev-bad">失配</span>';
  },
});

CHAPTERS.push({
  title: '气压不足挂渣分支（双向）',
  cam: { pos: [-0.8, 4.35, 1.5], tgt: [-1.6, 3.7, 0] },
  lesson: `<p><b>挂渣链路</b>：气压低于 0.45MPa → 气流吹力不足 → 熔渣吹不净 → <span class="hl">切口下缘挂渣成串、后拖量增大</span>。挂渣件下料需二次打磨，费工费时。</p>
<p class="hl">双向练习：切「欠压 0.30MPa」开切 → 挂渣告警+渣珠成串；恢复「0.60MPa」重切 → 切口干净。</p>
<p>排除口诀：先看气压表，再核电流割速匹配。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先注入欠压跑一刀看挂渣，再恢复气压重切对比。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：欠压 0.30MPa', () => { P.press = 0.3; toast('已注入：气压 0.30MPa（低于 0.45）——开切看挂渣', 'warn', 3600); }, true));
    c.appendChild(mkBtn('↺ 恢复：0.60MPa', () => { P.press = 0.6; clearAlarm(); ensureBead(0); toast('已恢复：气压 0.60MPa，切口清除重切', 'ok'); }));
    c.appendChild(mkBtn('▶ 开切', () => startRun(), true));
    c.appendChild(mkBtn('看切口特写', () => { flyTo(VIEW_CAMS['arc-near'].pos, VIEW_CAMS['arc-near'].tgt); setPicked('workpiece'); }));
    c.appendChild(mkHint('对比两刀：切口下缘渣珠与告警行就是判据'));
  },
  hud(box) {
    const prof = beadProfile();
    const c = hudCard([
      ['气压', 'cp', `${P.press.toFixed(2)} MPa`],
      ['预估质量', 'gr', prof.grade === 'good' ? '良好' : '挂渣'],
      ['挂渣告警', 'al', sim.alarm ? '有' : '无'],
      ['完成刀数', 'dn', `${sim.doneRuns}`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const prof = beadProfile();
    c.cp.textContent = `${P.press.toFixed(2)} MPa`;
    c.gr.innerHTML = prof.grade === 'good' ? '<span class="ev-good">良好</span>' : '<span class="ev-bad">挂渣</span>';
    c.al.innerHTML = sim.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
    c.dn.textContent = `${sim.doneRuns}`;
  },
});

CHAPTERS.push({
  title: '碳钢板下料切割实训',
  cam: { pos: [3, 7.2, 10.5], tgt: [-0.4, 4.1, 0] },
  lesson: `<p><b>下料全流程</b>：划线 → 清理割线 → 调参（电流/气压/割速）→ 穿孔起弧 → 沿线行走切割 → 检查切口（挂渣/后拖/上缘）。</p>
<ul><li>切口检查三看：<b>看挂渣（下缘）、看切口宽（均匀性）、看上缘（烧塌圆角）</b></li>
<li>缺陷辨识：挂渣=气压/流速问题；残桥=割速过快；塌边=电流过大低速</li></ul>
<p class="hl">完整切一刀：穿孔→行走→收弧，评价卡给出切口宽与质量判定。</p>`,
  mount(c) {
    c.appendChild(mkBtn('▶ 完整下料切割', () => startRun(), true));
    c.appendChild(mkBtn('⚡ 穿孔起弧演示', () => startStrike()));
    c.appendChild(mkBtn('清渣复位', () => { ensureBead(0); sim.seg = 0; clearAlarm(); toast('切口清除，可重新下料', 'ok'); }));
    c.appendChild(mkHint('切完看评价卡：切口宽/质量等级/处理建议'));
  },
  hud(box) {
    const c = hudCard([
      ['完成刀数', 'dn', `${sim.doneRuns}`],
      ['当前段', 'sg', `${sim.seg}/${N_SEG}`],
      ['电弧', 'ar', arcGlow.visible ? '燃烧' : '熄灭'],
      ['评价', 'ev', sim.lastEval ? sim.lastEval.grade : '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dn.textContent = `${sim.doneRuns}`;
    c.sg.textContent = `${sim.seg}/${N_SEG}`;
    c.ar.innerHTML = arcGlow.visible ? '<span class="ev-good">燃烧</span>' : '熄灭';
    c.ev.textContent = sim.lastEval ? sim.lastEval.grade : '—';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [3, 8, 14], tgt: [-0.4, 4.1, 0] },
  lesson: `<p>等离子切割安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>切割必戴<b>带护目片面罩</b>，防弧光性眼炎</div>
<div>穿戴<b>手套与护脚</b>，防渣珠飞溅烫伤</div>
<div>气压<b>调到工艺范围</b>再起弧，欠压必挂渣</div>
<div>割线两侧<b>清锈除漆</b>，防起弧困难</div>
<div>穿孔时<b>割嘴停留</b>切穿后再行走</div>
<div>切薄板<b>小电流高割速</b>，防上缘烧塌</div>
<div>地线夹<b>夹紧净面</b>，防电弧不稳</div>
<div>气路<b>查漏</b>，软管老化即换</div>
<div>切割噪声大，<b>戴耳塞</b>久切防护</div>
<div>切后工件<b>高温防烫</b>，冷却再动</div>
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
  sim.welding = false; sim.phase = 'idle'; sim.seg = 0; sim.doneRuns = 0;
  sim.lastEval = null; sim.protectionCheck = { mask: false, gloves: false };
  sim.protectionDone = false; sim.dropT = 0;
  clearAlarm();
  Object.assign(P, { I: 80, speed: 40, press: 0.6 });
  ensureBead(0);
  if (beadMesh) beadMesh.material = CM.beadHot();
  slagMeshes.forEach((m) => machine.remove(m));
  slagMeshes = [];
  idlePose();
  closeQuiz();
  const ev = $('gjEval');
  if (ev) ev.remove();
  toast('已重置：切口清除、参数复位（80A/40cm·min/0.6MPa）、防护需重新确认', 'ok');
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
    const key = 'edulab-gjpcu-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'carriage-near', 'arc-near', 'hopper-near', 'machine-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 5 || i === 4) { // 分支/下料章预置一条成形切口
      P.I = 80; P.speed = 40; P.press = 0.6;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addPores(false);
      sim.protectionCheck.mask = sim.protectionCheck.gloves = true;
    }
    if (i === 4) { // 挂渣分支章定格欠压挂渣态（故障分支可视化）
      P.press = 0.3;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      setAlarm(`挂渣成串+后拖量增大！气压仅 ${P.press.toFixed(2)}MPa，熔渣吹不净——调压到 0.5MPa 以上再切`);
    }
    if (i === 1) { // 起弧章定格穿孔相位（弧点亮）
      sim.welding = true; sim.phase = 'strike'; sim.t = 0.7; sim.dur = 1.1;
      stepSim(0.001);
      sim.welding = false;
      arcLight.intensity = 30;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.9);
    }
    if (i === 2) { // 弧柱章定格切割相位（弧光+气流吹渣）
      sim.welding = true; sim.phase = 'run'; sim.t = 0.5; sim.dur = 4;
      P.press = 0.6;
      stepSim(0.001);
      sim.arcI = 1;
      arcLight.intensity = 26;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.85);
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
    if (SHOT === 'arc-near' || SHOT === 'hopper-near') {
      sim.welding = true; sim.phase = 'run'; sim.t = 0.4; sim.dur = 4;
      stepSim(0.001);
      sim.arcI = 1;
      arcLight.intensity = 28;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.85);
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

window.__gjPlasmaCutting = {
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
  setParams(o) {
    Object.assign(P, o);
    ensureBead(sim.seg);
    const prof = beadProfile();
    if ((prof.grade === 'burnt') && beadMesh && beadMesh.visible) addPores(true);
  },
  pickPart: (k) => setPicked(k),
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    const prof = beadProfile();
    return {
      chapter: currentCh + 1,
      welding: sim.welding, phase: sim.phase, seg: sim.seg, doneRuns: sim.doneRuns,
      I: P.I, speed: P.speed, press: P.press,
      pen: +prof.pen.toFixed(1), grade: prof.grade, kw: +prof.pen.toFixed(1),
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
  window.__gjPlasmaCutting.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-plasma-cutting] boot failed:', err);
}
