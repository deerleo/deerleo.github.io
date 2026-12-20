/* EduLab · 工匠学院 lab-gj-saw-welding.js — 埋弧焊（SAW）三维互动实训（焊工方向·厚板平对接自动焊情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由 CO₂ 气保焊版复制改编（GJ-05 批 GJ-32）。
   培训依据：《焊工国家职业技能标准》（2018 年版）职业编码 6-18-02-04（人社部颁布）。
     依据引用口径：只标标准名称与职业编码，不落具体条目号；
     术语（埋弧焊/焊剂/导电嘴/送丝/熔深/焊缝余高/气孔/夹渣/烧穿/未焊透/引板）与职业通用教材一致。
   教学核心：厚板对接焊缝堆敷仿真——截面按 焊接电流/焊速 参数化生成（熔深联动），
     焊剂覆盖分支（覆盖不足→弧光外露+气孔，渣壳断续可视化）；埋弧小车跨缝行走+漏斗铺撒；
     大区间电流 400~800A 调熔深；缺陷辨识（气孔/未焊透/烧穿/夹渣）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 工件：20mm Q345 厚板 I 型对接（4mm 间隙+引板），平对接焊缝情境
const PLATE = { x: -0.2, z: 0, w: 4.0, d: 2.4, t: 0.2, y: 3.6 }; // 厚板顶面 y（20mm 板）
const GAP = 0.04;                       // 对接间隙 4mm（缝沿 X，两板 z 向拼缝）
const BENCH = { y: 3.4, x: 0, z: 0, w: 6.4, d: 3.2 };
const SEAM_X0 = -1.6, SEAM_X1 = 1.0;   // 对接焊缝路径（沿 X）
const N_SEG = 48;                       // 焊缝分段数

/* SAW 工艺参数：焊接电流 400~800A 大区间（熔深联动核心） */
const FLUX_OK_LO = 70;                  // 焊剂覆盖低于 70% → 弧光外露+气孔（本变体核心分支）
const GRAN_MAX = 3.0;                   // 焊剂粒度上限（mm），过粗易夹渣
const P = { I: 550, speed: 30, flux: 100, granule: 2.5, mask: true, gloves: true };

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
  flux() { return new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 0.95, metalness: 0.05 }); }, // 焊剂（棕褐颗粒）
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
  bottle: () => stdMat(0x3e5a74, 0.42, 0.35),          // 罐体蓝灰漆（焊剂回收罐）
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
  { key: 'machine', name: '埋弧焊电源', anchor: [-4.4, 1.7, 0.4], desc: '大功率弧焊电源：输出 400~800A 焊接电流，交流或直流反接；电流是熔深的第一调节手段。' },
  { key: 'holder', name: '埋弧焊小车', anchor: [-0.5, 4.35, 0], desc: '自动焊行走小车：底盘跨缝行走，焊剂漏斗在弧点上方铺撒焊剂，导电嘴竖直馈电送丝——弧被埋在焊剂层下燃烧。' },
  { key: 'wire', name: '焊丝（光丝）', anchor: [0.3, 3.95, 0], desc: 'H08A/H08MnA 光焊丝（常用 φ4mm），从导电嘴竖直送入焊剂层下，既是电极又是填充金属。' },
  { key: 'feeder', name: '送丝机构', anchor: [-3.1, 2.6, 0.9], desc: '等速送丝轮把光焊丝压送到导电嘴；送丝速度与电流匹配决定熔敷量——失配会造成焊缝堆高异常。' },
  { key: 'cable', name: '焊接电缆', anchor: [-2.8, 2.2, 1.1], desc: '连接焊机与小车导电嘴的焊接电缆，大电流截面粗；接头牢固、绝缘完好，不得破损漏电。' },
  { key: 'clamp', name: '地线夹（接地夹）', anchor: [1.9, 3.8, 0.7], desc: '把焊接回路接到工件引板上；必须夹紧清洁金属面——接触不良时电弧不稳，甚至会打火烧伤工件。' },
  { key: 'helmet', name: '防护面罩', anchor: [2.6, 4.1, 0.9], desc: '埋弧焊弧光弱但烟尘大，清渣崩溅伤眼——观察熔池用护目镜、清渣戴护目镜与口罩。' },
  { key: 'workpiece', name: '厚板对接接头', anchor: [-0.2, 3.7, 1.2], desc: '20mm Q345 厚板 I 型对接（留 4mm 间隙+引板），焊剂层下单面焊双面成形；焊前清理缝侧铁锈与水分。' },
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

/* 埋弧焊小车（底盘跨缝行走 + 焊剂漏斗铺撒 + 竖直导电嘴）+ 送丝机构/焊剂软管（变体改编核心） */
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
  // 焊剂漏斗（倒锥斗 + 斗内焊剂层 + 下料嘴）
  const hopper = new THREE.Group();
  hopper.name = 'part-hopper';
  hopper.position.set(0, 0.24, 0);
  hopper.add(mesh(cyl(0.17, 0.055, 0.24, 22, true), CM.feeder(), { cast: true }));
  hopper.add(mesh(cyl(0.165, 0.165, 0.035, 22), CM.flux(), { p: [0, 0.085, 0] })); // 斗内焊剂颗粒层
  hopper.add(mesh(cyl(0.026, 0.026, 0.1, 12), CM.machineDark(), { p: [0, -0.16, 0], cast: true })); // 下料嘴
  hg.add(hopper);
  // 导电嘴（竖直铜嘴）+ 光焊丝（伸到板缝）
  electrodeMesh = new THREE.Group();
  electrodeMesh.name = 'part-wire';
  hg.add(mesh(cyl(0.013, 0.013, 0.1, 12), CM.copper(), { p: [0, -0.26, 0], cast: true })); // 导电嘴
  tipMesh = mesh(cyl(0.004, 0.004, 0.16, 8), CM.wire(), { p: [0, -0.37, 0], cast: true });
  electrodeMesh.add(tipMesh);
  hg.add(electrodeMesh);
  // 熔滴（透视示意：焊剂层下丝端熔滴，特写章可见）
  dropMesh = mesh(new THREE.SphereGeometry(0.026, 12, 10), CM.beadHot(), { p: [0, -0.46, 0] });
  dropMesh.visible = false;
  hg.add(dropMesh);
  machine.add(hg);

  /* 焊剂回收罐（part-cylinder 借名：罐体+吸嘴）置于小车后方台面 */
  const cy = partGroup('cylinder');
  cy.add(mesh(cyl(0.26, 0.28, 0.62, 26), CM.feeder(), { p: [2.6, BENCH.y + 0.31, -0.85], cast: true }));
  cy.add(mesh(cyl(0.05, 0.05, 0.16, 12), CM.machineDark(), { p: [2.6, BENCH.y + 0.68, -0.85], cast: true })); // 罐口
  cy.add(mesh(cyl(0.035, 0.035, 0.3, 10), CM.cable(), { p: [2.44, BENCH.y + 0.5, -0.75], r: [0.5, 0, 0.4], cast: true })); // 回收吸嘴

  /* 送丝机构（part-feeder）：盒体 + 送丝轮盘 + 焊丝盘，置于焊机侧支架 */
  const fd = partGroup('feeder');
  fd.add(mesh(box(0.95, 0.7, 0.62), CM.feeder(), { p: [-3.1, 2.35, 0.9], cast: true, recv: true }));
  fd.add(mesh(box(1.1, 0.14, 0.7), CM.benchLeg(), { p: [-3.1, 1.9, 0.9], cast: true })); // 支架
  fd.add(mesh(cyl(0.2, 0.2, 0.09, 26), CM.machineDark(), { p: [-3.1, 2.42, 1.23], r: [Math.PI / 2, 0, 0], cast: true })); // 送丝轮盘
  fd.add(mesh(cyl(0.05, 0.05, 0.12, 12), CM.copper(), { p: [-3.1, 2.42, 1.27], r: [Math.PI / 2, 0, 0], cast: true })); // 压紧轴
  fd.add(mesh(box(0.16, 0.24, 0.3), CM.machineDark(), { p: [-3.36, 2.5, 0.9], cast: true })); // 焊丝盘座
  fd.add(mesh(new THREE.TorusGeometry(0.16, 0.035, 10, 26), CM.wire(), { p: [-3.62, 2.5, 0.9], r: [0, Math.PI / 2, 0] })); // 焊丝盘圈

  /* 走管：送丝管（焊机→送丝机→小车导电嘴）+ 焊剂输送软管（漏斗顶） */
  const mkTube = (pts, r, mat) => {
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 8, false);
    const o = mesh(geo, mat, { cast: true });
    machine.add(o);
    return o;
  };
  mkTube([[-3.55, 2.5, 0.9], [-2.4, 2.2, 1.5], [-1.3, 2.6, 1.6], [-0.75, 4.0, 1.0], [-0.6, 4.35, 0.35], [-0.5, 4.34, 0.0]], 0.045, CM.cable());
  mkTube([[2.6, BENCH.y + 0.7, -0.85], [1.2, BENCH.y + 0.95, -0.6], [-0.4, PLATE.y + 0.85, -0.3], [-0.5, PLATE.y + 0.78, 0]], 0.035, CM.gasHose());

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
  // 熔深（教学式）：pen ≈ 4 + 0.022×(I−400) − 0.15×(焊速−30)；400~800A 大区间联动核心
  const pen = THREE.MathUtils.clamp(4 + 0.022 * (P.I - 400) - (P.speed - 30) * 0.15 + (P.granule === 2.5 ? 0.4 : 0), 2, 14);
  let grade = 'good';
  let note = '成形良好：熔深充足、余高均匀、焊剂渣壳覆盖完整。';
  if (P.flux < FLUX_OK_LO) { grade = 'porosity'; note = `气孔+弧光外露：焊剂覆盖仅 ${P.flux}%，熔池缺保护吸气氧化，弧光刺眼外露。`; }
  else if (pen < 6) { grade = 'shallow'; note = `熔深不足：当前 ${P.I}A/焊速 ${P.speed}cm/min，熔深仅 ${pen.toFixed(1)}mm 根部未焊透（20mm 板需 ≥8mm）。`; }
  else if (P.I > 720 && P.speed < 25) { grade = 'burn'; note = `烧穿：${P.I}A 大电流配低速 ${P.speed}cm/min 热输入过大，板背面下坠开天窗。`; }
  else if (P.granule >= GRAN_MAX && P.flux < 90) { grade = 'clag'; note = `夹渣预警：粒度 ${P.granule}mm 偏粗+覆盖 ${P.flux}% 不足，渣壳脱不净压入焊缝。`; }
  return { pen, grade, note };
}

/* 构建对接焊缝几何（微凸双弧截面骑缝；熔深决定熔宽余高；截面按 grade 变形） */
function beadShape(pen, grade) {
  const wU = Math.min(0.34, 0.10 + pen * 0.02);   // 视觉半宽
  const hU = 0.05 + pen * 0.006;                  // 余高
  const s = new THREE.Shape();
  if (grade === 'burn') {
    // 烧穿：缝宽塌陷下坠 + 低余高
    s.moveTo(-wU * 1.5, 0);
    s.quadraticCurveTo(-wU * 0.7, -0.05, 0, -0.062);
    s.quadraticCurveTo(wU * 0.7, -0.05, wU * 1.5, 0);
    s.lineTo(wU * 1.15, hU * 0.55);
    s.quadraticCurveTo(0, hU * 1.0, -wU * 1.15, hU * 0.55);
    s.lineTo(-wU * 1.5, 0);
  } else if (grade === 'shallow') {
    // 熔深不足：窄而低的焊缝
    s.moveTo(-wU * 0.62, 0);
    s.quadraticCurveTo(0, hU * 1.15, wU * 0.62, 0);
  } else {
    // 成形良好/气孔/夹渣：微凸双弧骑缝截面（气孔夹渣改表面斑点不改截面）
    s.moveTo(-wU, 0);
    s.quadraticCurveTo(-wU * 0.55, hU * 1.12, 0, hU * 1.18);
    s.quadraticCurveTo(wU * 0.55, hU * 1.12, wU, 0);
  }
  return s;
}
function buildBeadGeo(segCount) {
  const { pen, grade } = beadProfile();
  const shape = beadShape(pen, grade === 'porosity' || grade === 'clag' ? 'good' : grade);
  const len = (SEAM_X1 - SEAM_X0) * segCount / N_SEG;
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2); // 挤出方向 → X；shape x → 世界 Z（截面对称），shape y → 世界 Y（余高向上）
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

/* 焊剂渣壳层（本变体核心可视化）：已焊段沿缝盖深褐渣壳；
   覆盖不足时渣壳隔段缺块 → 弧光从缺口外露 */
function ensureSlag(segCount) {
  slagMeshes.forEach((m) => machine.remove(m));
  slagMeshes = [];
  const exposed = P.flux < FLUX_OK_LO;
  const items = [];
  for (let i = 0; i < segCount; i++) {
    if (exposed && i % 3 === 1) continue; // 断续缺块（弧光外露缺口）
    const x = SEAM_X0 + (i + 0.5) * (SEAM_X1 - SEAM_X0) / N_SEG;
    items.push([box(0.075, 0.014, 0.16), x, PLATE.y + 0.045, 0, 0, (rnd() - 0.5) * 0.2, 0]);
  }
  if (!items.length) return;
  const layer = bakedMesh(items, CM.slag(), 'slag-layer'); // 合并烘焙：48 段渣壳 1 draw call
  slagMeshes.push(layer);
  machine.add(layer);
}

/* 气孔/夹渣斑点（缺陷复现时密布焊缝表面；normal 态少量渣屑） */
function addPores(pore) {
  for (let i = 0; i < (pore ? 16 : 4); i++) {
    const m = mesh(new THREE.BoxGeometry(0.02 + rnd() * 0.025, 0.014, 0.02 + rnd() * 0.025), CM.slag(), {
      p: [SEAM_X0 + rnd() * (SEAM_X1 - SEAM_X0), PLATE.y + 0.008 + rnd() * 0.02, (0.03 + rnd() * (pore ? 0.09 : 0.05)) * (rnd() > 0.5 ? 1 : -1)],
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

/* SAW 引弧（短路回抽起弧后小车起步）——保留防护+焊剂双分支 */
function startStrike() {
  if (sim.welding) return;
  if (!sim.protectionCheck.mask) {
    setAlarm('未戴护目面罩——弧光与飞溅会伤眼，清渣烟尘也要防护。先完成防护检查');
    return;
  }
  if (P.flux < FLUX_OK_LO) {
    setAlarm(`焊剂覆盖仅 ${P.flux}%——引弧后弧光外露刺眼且熔池无保护，先把漏斗焊剂补足`);
    return;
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
  if (P.flux < FLUX_OK_LO) {
    setAlarm(`焊剂覆盖仅 ${P.flux}%——不足 70% 弧光外露、熔池氧化出气孔，先补足焊剂`);
    return;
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
    // SAW 引弧：焊丝触缝短路引燃 → 小车起步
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

  // 焊剂层下熔滴（透视示意，特写可见）+ 弧光外露分支可视化
  const exposed = P.flux < FLUX_OK_LO;
  if (dropMesh && sim.phase === 'run') {
    sim.dropPeriod = 0.22;
    sim.dropT += dt;
    if (sim.dropT >= sim.dropPeriod) sim.dropT = 0;
    const kd = sim.dropT / sim.dropPeriod;
    dropMesh.visible = true;
    dropMesh.scale.setScalar((0.7 + kd * 0.8) * (0.9 + Math.sin(sim.t * 31) * 0.08));
    dropMesh.position.set(0, THREE.MathUtils.lerp(-0.46, -0.42, kd * kd), 0);
  }

  // 电弧光：正常被焊剂埋住（微弱）；覆盖不足 → 弧光外露（大光晕+告警闪烁）
  arcLight.intensity = sim.arcI * ((exposed ? 34 : 12) + Math.sin(sim.t * 47) * (exposed ? 12 : 4));
  arcGlow.visible = sim.arcI > 0.1;
  const gs = exposed ? 1.15 + sim.arcI * 0.45 + Math.sin(sim.t * 30) * 0.12 : 0.34 + sim.arcI * 0.16;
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
      toast(`对接焊完成：熔深 ${ev.pen} mm —— ${ev.note}`, prof.grade === 'good' ? 'ok' : 'warn', 5200);
      if (prof.grade === 'porosity') setAlarm(`气孔焊缝+弧光外露！焊剂覆盖仅 ${P.flux}%，熔池氧化出孔——补足焊剂到 100%`);
    } else {
      sim.phase = 'idle';
      toast('起弧成功：电弧建立，焊丝开始熔化——保持喷嘴高度与角度', 'ok', 3600);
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
    <div class="ev-row"><span>焊剂覆盖</span><b>${P.flux}% · 粒度 ${P.granule}mm</b></div>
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
  { q: '埋弧焊的「埋」字指的是什么？', opts: ['焊机埋在地下', '电弧埋在焊剂层下燃烧，弧光不外露', '工件埋在砂里焊', '焊丝埋在坡口里'], correct: 1, why: '埋弧焊的电弧与熔池都埋在颗粒状焊剂层下：焊剂熔化成渣壳罩住熔池，弧光几乎不外露——所以正常操作看不到刺眼弧光（本页第 2 章可看覆盖不足时弧光外露的对比）。' },
  { q: '焊剂覆盖不足（低于 70%）继续施焊，最直接的后果是？', opts: ['送丝变快', '熔池失去保护被氧化，焊缝密布气孔且弧光外露刺眼', '熔深变大', '没有影响'], correct: 1, why: '焊剂是埋弧焊的「保护罩+造渣剂」：覆盖不足熔池直接暴露在空气中被氧化吸气，凝固后气孔密布，弧光也会从缺口外露（本页渣壳断续可视化就是缺口）。' },
  { q: '其他参数不变，把焊接电流从 550A 提到 750A，熔深会？', opts: ['明显增大', '明显变小', '不变', '先变大再消失'], correct: 0, why: '电流增大电弧吹力与热输入都增大，熔深显著加深——埋弧焊用 400~800A 大区间电流来调熔深（本页第 4 章滑块可联动看熔深读数与截面）。' },
  { q: '与焊条电弧焊相比，埋弧焊最大的优势是？', opts: ['设备便宜', '可全位置焊', '熔敷效率高、熔深大、质量稳定，适合长直厚板缝自动焊', '不需要任何防护'], correct: 2, why: '埋弧焊自动连续施焊、大电流深熔、焊剂渣壳保护稳定——长直厚板对接效率是手弧焊的数倍；但只能平焊位置、灵活性差。' },
  { q: '20mm 厚板 I 型对接埋弧焊，留 4mm 间隙的主要目的是？', opts: ['省焊丝', '散热更快', '让电弧热与熔敷金属能到达根部，保证根部熔透', '方便对中'], correct: 2, why: '间隙+垫板（或焊剂垫）让根部也能熔透成形——不留间隙根部焊不透；大电流熔深大但根部仍需间隙与反面成形措施配合。' },
  { q: '焊剂粒度过粗（3.0mm 以上）且覆盖偏薄时，容易出现什么问题？', opts: ['弧光更柔和', '熔深自动加深', '保护不密易夹渣，渣壳成形差脱渣难', '送丝卡阻'], correct: 2, why: '粒度过粗焊剂堆积松散、保护不密实，渣壳成形差且易把渣压入焊缝形成夹渣（本页第 6 章粒度 chips 可复现夹渣预警）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '焊剂、熔深、缺陷辨识都过关，可以上手埋弧小车了。' : '回看第 1/2/4 章：防护确认与焊剂覆盖是埋弧焊的第一课。'}</p></div>`;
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
  title: 'SAW 设备组成与安全防护',
  cam: { pos: [3.2, 6.4, 9.6], tgt: [-0.3, 4.1, 0] },
  lesson: `<p>埋弧焊（SAW）设备链：<b>大功率弧焊电源（400~800A）→ 送丝机构 → 导电嘴 → 光焊丝 → 焊剂层下电弧 → 工件 → 地线夹回电源</b>，行走小车驮着焊剂漏斗跨缝施焊。点击模型认部件——重点看焊剂漏斗、导电嘴与行走轮。</p>
<p class="hl">分支练习：施焊前必须完成防护确认</p>——点下方按钮逐一确认「护目面罩/手套」；不确认起弧会被拒绝并告警。`,
  mount(c) {
    c.appendChild(mkHint('转动视角认部件，点击看说明；先完成右侧防护确认'));
    const wrap = el('div', 'mat-chips');
    [['mask', '护目面罩 ✓'], ['gloves', '焊接手套 ✓']].forEach(([key, label]) => {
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
      ['电源', 'mc', '直流反接·待机'],
      ['焊剂罐', 'gp', '充足'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mk.textContent = sim.protectionCheck.mask ? '✓ 已戴' : '未确认';
    c.gl.textContent = sim.protectionCheck.gloves ? '✓ 已戴' : '未确认';
    const ok = sim.protectionCheck.mask && sim.protectionCheck.gloves;
    c.pr.innerHTML = ok ? '<span class="ev-good">通过</span>' : '<span class="ev-bad">未通过</span>';
    c.gp.innerHTML = P.flux >= FLUX_OK_LO ? '充足' : '<span class="ev-bad">覆盖不足</span>';
  },
});

CHAPTERS.push({
  title: '焊剂与覆盖分支（本页核心）',
  cam: { pos: [0.4, 5.6, 2.6], tgt: [-0.5, 4.3, 0] },
  lesson: `<p>焊剂是埋弧焊的<b>保护罩+造渣剂</b>：颗粒焊剂从漏斗铺撒堆在缝上，电弧埋在下面燃烧，熔化后形成渣壳罩住凝固焊缝。覆盖要<b>高出弧点 20~30mm</b>，回收要及时。</p>
<p class="hl">故障分支：覆盖不足 → 弧光外露+气孔</p>——右栏把覆盖拉到 70% 以下看告警、渣壳断续与外露光晕；补回 100% 恢复。`,
  mount(c) {
    const sFlux = mkSlider({ label: '焊剂覆盖', min: 30, max: 100, step: 5, value: P.flux, unit: '%', onInput: (v) => {
      P.flux = v;
      if (v < FLUX_OK_LO) {
        setAlarm(`焊剂覆盖 ${v}% 低于 70%——弧光将从缺口外露，熔池氧化出气孔（禁止施焊）`);
        ensureBead(N_SEG);
        addPores(true);
      } else {
        clearAlarm();
        toast(`焊剂覆盖 ${v}%——保护正常，弧被埋住`, 'ok', 2800);
        ensureBead(N_SEG);
        addPores(false);
      }
    } });
    c.append(sFlux);
    c.appendChild(mkBtn('看焊剂漏斗特写', () => { flyTo(VIEW_CAMS['hopper-near'].pos, VIEW_CAMS['hopper-near'].tgt); setPicked('holder'); }));
    c.appendChild(mkHint('焊剂回收不及时会被行走轮碾散——回收罐负压吸走余剂再过筛回用'));
  },
  hud(box) {
    const c = hudCard([
      ['焊剂覆盖', 'fl', `${P.flux}%`],
      ['保护状态', 'pr', '—'],
      ['正常区间', 'rg', '≥70% 全覆盖'],
      ['弧光外露风险', 'po', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const bad = P.flux < FLUX_OK_LO;
    c.fl.innerHTML = bad ? `<span class="ev-bad">${P.flux}%</span>` : `${P.flux}%`;
    c.pr.innerHTML = bad ? '<span class="ev-bad">不足·弧光外露</span>' : '<span class="ev-good">正常</span>';
    c.po.innerHTML = bad ? '<span class="ev-bad">高</span>' : '低';
  },
});

CHAPTERS.push({
  title: '自动焊行走与引弧',
  cam: { pos: [1.2, 4.9, 2.4], tgt: [-0.7, 4.2, 0] },
  lesson: `<p>SAW 是自动焊：<b>小车跨缝等速行走</b>，导电嘴竖直送丝，引弧后无需手持。施焊前要对位：<b>导电嘴对准缝中线、焊剂预堆覆盖弧点、行走速度设定</b>（本页 20~45cm/min）。</p>
<p>引弧用短路回抽方式，弧一建立小车即起步。<span class="hl">焊剂覆盖不足时引弧/施焊都会被安全联锁拒绝</span>（第 2 章可试）。</p>`,
  mount(c) {
    c.appendChild(mkBtn('▶ 引弧演示', () => startStrike()));
    c.appendChild(mkBtn('看小车特写', () => { flyTo(VIEW_CAMS['carriage-near'].pos, VIEW_CAMS['carriage-near'].tgt); setPicked('holder'); }));
    c.appendChild(mkHint('没做防护确认或焊剂不足会被拒绝——回第 1/2 章先完成（安全分支）'));
  },
  hud(box) {
    const c = hudCard([
      ['状态', 'st', '待机'],
      ['对位', 'st2', '导电嘴对缝中线'],
      ['焊剂预堆', 'st3', '高出弧点 20~30mm'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.st.textContent = sim.welding ? (sim.phase === 'run' ? '行走施焊中…' : '引弧中…') : sim.phase === 'done' ? '焊接完成' : '待机';
  },
});

CHAPTERS.push({
  title: '熔深联动（电流×焊速）',
  cam: { pos: [1.7, 5.3, 2.7], tgt: [-0.5, 4.05, 0] },
  lesson: `<p>埋弧焊调熔深的两根主杆：<b>焊接电流（400~800A 大区间）</b>与<b>焊速</b>：</p>
<ul><li><b>电流大 → 熔深深</b>：电弧吹力与热输入都随电流涨，550A 约 7mm、750A 可达 11mm+</li>
<li><b>焊速快 → 熔深浅</b>：单位长度热输入减少，过快还会咬边、未焊透</li>
<li><b>大电流+慢焊速 → 烧穿</b>：热输入过集中，20mm 板也会背面开天窗</li></ul>
<p>拖动滑块看截面预览的熔深阴影与读数联动。</p>`,
  mount(c) {
    const sI = mkSlider({ label: '焊接电流 I', min: 400, max: 800, step: 10, value: P.I, unit: ' A', onInput: (v) => { P.I = v; drawPreview(); } });
    const sS = mkSlider({ label: '焊接速度', min: 20, max: 45, step: 1, value: P.speed, unit: ' cm/min', onInput: (v) => { P.speed = v; drawPreview(); } });
    ensurePreview();
    const pvBox = el('div', 'gj-panel');
    pvBox.appendChild(previewCv);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('▶ 中规工艺演示（550A/30）', () => { Object.assign(P, { I: 550, speed: 30 }); if (!sim.welding) startRun(); }),
      mkBtn('▶ 强熔深演示（750A/28）', () => { Object.assign(P, { I: 750, speed: 28 }); if (!sim.welding) startRun(); }, true),
    );
    c.append(sI, sS, pvBox, row, mkHint('看熔深读数与截面阴影：电流涨熔深深，焊速快熔深浅；720A 以上配低速会烧穿告警'));
  },
  hud(box) {
    const c = hudCard([
      ['电流 I', 'uv', `${P.I} A`],
      ['焊速', 'wf', `${P.speed} cm/min`],
      ['熔深估', 'kk', '—'],
      ['热输入风险', 'tm', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const prof = beadProfile();
    c.kk.textContent = `${prof.pen.toFixed(1)} mm`;
    c.tm.innerHTML = prof.grade === 'burn' ? '<span class="ev-bad">烧穿风险</span>' : prof.grade === 'shallow' ? '<span class="ev-bad">未焊透风险</span>' : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '厚板对接实操',
  cam: { pos: [2.3, 5.5, 3.1], tgt: [-0.5, 4.0, 0] },
  lesson: `<p>工件是 20mm Q345 的 <b>I 型对接接头</b>（留 4mm 间隙+两端引板）。施焊流程：<b>防护确认 → 对位 → 焊剂预堆 → 起步施焊 → 收弧填弧坑 → 脱渣</b>。工艺要点：</p>
<ul><li>导电嘴对准缝中线，偏差会焊偏单边</li>
<li>本例中规工艺 <b>550A / 30cm/min</b>，熔深约 7mm，双面焊打底+盖面</li>
<li>引板上起弧、引板外收弧，把起弧弧坑缺陷留在引板上</li></ul>
<p>焊完自动出评价卡（熔深/参数/成形评定）。</p>`,
  mount(c) {
    const sI = mkSlider({ label: '焊接电流 I', min: 400, max: 800, step: 10, value: P.I, unit: ' A', onInput: (v) => { P.I = v; drawPreview(); } });
    const sS = mkSlider({ label: '焊接速度', min: 20, max: 45, step: 1, value: P.speed, unit: ' cm/min', onInput: (v) => { P.speed = v; drawPreview(); } });
    const sFlux = mkSlider({ label: '焊剂覆盖', min: 30, max: 100, step: 5, value: P.flux, unit: '%', onInput: (v) => { P.flux = v; } });
    ensurePreview();
    const pvBox = el('div', 'gj-panel');
    pvBox.appendChild(previewCv);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('① 防护确认', () => { sim.protectionCheck.mask = sim.protectionCheck.gloves = true; sim.protectionDone = true; toast('防护确认通过', 'ok'); }),
      mkBtn('② 对位引弧', () => startStrike()),
      mkBtn('③ 起步施焊', () => startRun(), true),
    );
    c.append(mkHint('参数（默认中规工艺）', false), sI, sS, sFlux, pvBox, row);
  },
  hud(box) {
    const c = hudCard([
      ['电流/焊速', 'pw', `${P.I}A / ${P.speed}cm·min`],
      ['焊剂覆盖', 'fl', `${P.flux}%`],
      ['焊缝长度', 'ln', '0%'],
      ['状态', 'st', '待机'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fl.innerHTML = P.flux < FLUX_OK_LO ? `<span class="ev-bad">${P.flux}%</span>` : `${P.flux}%`;
    c.ln.textContent = `${Math.round((sim.seg / N_SEG) * 100)}%`;
    c.st.textContent = sim.welding ? '施焊中…' : sim.phase === 'done' ? '完成' : '待机';
  },
});

CHAPTERS.push({
  title: '常见缺陷辨识',
  cam: { pos: [2.1, 5.3, 2.9], tgt: [-0.5, 3.95, 0] },
  lesson: `<p>SAW 对接缝四种常见缺陷：<b>气孔+弧光外露</b>（焊剂覆盖不足）、<b>未焊透</b>（电流小/焊速快熔深不足）、<b>烧穿</b>（大电流配慢焊速背面开天窗）、<b>夹渣</b>（粒度过粗+覆盖偏薄渣壳压入）。</p>
<p class="hl">双向分支：选故障参数复现缺陷并告警；调回工艺参数告警清除、焊缝恢复正常。</p>`,
  mount(c) {
    const uChips = mkChips([['i430', '430A'], ['i550', '550A'], ['i680', '680A'], ['i760', '760A']], 'i550', (k) => {
      P.I = parseInt(k.slice(1), 10);
      ensureBead(N_SEG);
      const prof = beadProfile();
      if (prof.grade === 'shallow') setAlarm(`未焊透预警：${P.I}A 熔深仅 ${prof.pen.toFixed(1)}mm，20mm 板根部熔不透（≥480A 或降焊速）`);
      else if (prof.grade === 'burn') setAlarm(`烧穿预警：${P.I}A 大电流配 ${P.speed}cm/min 慢速，热输入过大`);
      else { clearAlarm(); toast(`${P.I}A 电流与焊速匹配`, 'ok', 2800); }
    });
    const wChips = mkChips([['g22', '粒度2.2'], ['g25', '粒度2.5'], ['g30', '粒度3.0']], 'g25', (k) => {
      P.granule = parseFloat(k.slice(1)) / 10;
      ensureBead(N_SEG);
      const prof = beadProfile();
      if (prof.grade === 'clag') setAlarm(`夹渣预警：粒度 ${P.granule}mm 过粗+覆盖 ${P.flux}% 偏薄，渣壳压入焊缝`);
      else { clearAlarm(); toast(`粒度 ${P.granule}mm 正常`, 'ok', 2800); }
    });
    c.append(mkHint('① 选电流', false), uChips, mkHint('② 选焊剂粒度', false), wChips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('复现：气孔+弧光外露（覆盖 40%）', () => { Object.assign(P, { flux: 40, I: 550, speed: 30, granule: 2.5 }); ensureBead(N_SEG); addPores(true); setAlarm('弧光外露+气孔！焊剂覆盖 40% 熔池氧化出孔、缺口漏光'); }),
      mkBtn('复现：烧穿（760A/22）', () => { Object.assign(P, { I: 760, speed: 22, flux: 100, granule: 2.5 }); ensureBead(N_SEG); addPores(false); setAlarm('烧穿！760A 配 22cm/min 慢速，板背面下坠开天窗'); }),
      mkBtn('复现：良好成形', () => { Object.assign(P, { I: 550, speed: 30, flux: 100, granule: 2.5 }); ensureBead(N_SEG); addPores(false); clearAlarm(); toast('成形良好：熔深 7.4mm 渣壳完整', 'ok'); }),
    );
    c.appendChild(row);
  },
  hud(box) {
    const c = hudCard([
      ['电流', 'uv', `${P.I} A`],
      ['焊速', 'wf', `${P.speed} cm/min`],
      ['覆盖/粒度', 'fl', `${P.flux}% / ${P.granule}mm`],
      ['当前评定', 'gr', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const prof = beadProfile();
    c.gr.innerHTML = prof.grade === 'good' ? '<span class="ev-good">成形良好</span>' : `<span class="ev-bad">${{ porosity: '气孔+弧光外露', shallow: '未焊透', burn: '烧穿', clag: '夹渣' }[prof.grade]}</span>`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2.4, 6.4, 10], tgt: [-0.3, 4.1, 0] },
  lesson: `<p>SAW 焊工安全十条（对应标准「安全防护」要求）：</p>
<div class="gj-safe">
<div>施焊前<b>确认防护</b>（护目面罩/手套），清渣另戴护目镜与口罩</div>
<div><b>焊剂覆盖到位</b>再引弧，防弧光外露刺眼与熔池氧化</div>
<div>工件<b>接地可靠</b>，电缆绝缘完好，大电流防接头过热</div>
<div>行走轨道上<b>无障碍物</b>，小车行走范围禁止伸手</div>
<div>焊剂回收<b>过筛除尘</b>再回用，潮湿焊剂烘干后使用</div>
<div>引板外<b>收弧填弧坑</b>，收弧处冷却后再敲渣</div>
<div><b>戴手套清渣</b>，高温渣壳飞崩防烫防崩眼</div>
<div>烟尘较大处<b>开通风</b>，狭小空间先置换通风</div>
<div>20mm 厚板焊后高温，<b>设标识防烫</b>，冷却后再移动</div>
<div>工作结束<b>断电收剂</b>、清理现场、检查余火</div>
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
  Object.assign(P, { I: 550, speed: 30, flux: 100, granule: 2.5 });
  ensureBead(0);
  if (beadMesh) beadMesh.material = CM.beadHot();
  slagMeshes.forEach((m) => machine.remove(m));
  slagMeshes = [];
  idlePose();
  closeQuiz();
  const ev = $('gjEval');
  if (ev) ev.remove();
  toast('已重置：焊缝清除、参数复位（550A/30cm·min/覆盖100%）、防护需重新确认', 'ok');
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
    const key = 'edulab-gjsaw-acc-' + acc.dataset.acc;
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
    if (i === 4 || i === 5) { // 实操/缺陷章预置一条成形对接焊缝
      P.I = 550; P.speed = 30; P.flux = 100; P.granule = 2.5;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addPores(false);
      sim.protectionCheck.mask = sim.protectionCheck.gloves = true;
    }
    if (i === 5) { // 缺陷章预置气孔+渣壳断续（故障分支可视化）
      P.flux = 40;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addPores(true);
    }
    if (i === 2) { // 引弧章定格引弧相位（弧点亮）
      sim.welding = true; sim.phase = 'strike'; sim.t = 0.7; sim.dur = 1.1;
      stepSim(0.001);
      sim.welding = false;
      arcLight.intensity = 30;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.8);
    }
    if (i === 3) { // 熔深章定格施焊相位（熔滴+弧光）
      sim.welding = true; sim.phase = 'run'; sim.t = 0.5; sim.dur = 4;
      P.I = 550; P.speed = 30; P.flux = 100; P.granule = 2.5;
      stepSim(0.001);
      sim.arcI = 1;
      arcLight.intensity = 24;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.6);
      if (dropMesh) { dropMesh.visible = true; dropMesh.scale.setScalar(1.1); dropMesh.position.set(0, -0.44, 0); }
    }
    if (i === 1) { // 焊剂章定格正常覆盖
      P.flux = 100;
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
      sim.welding = true; sim.phase = 'run'; sim.t = 0.4; sim.dur = 4;
      stepSim(0.001);
      sim.arcI = 1;
      arcLight.intensity = 26;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.7);
      if (dropMesh) { dropMesh.visible = true; dropMesh.scale.setScalar(1.0); dropMesh.position.set(0, -0.44, 0); }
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

window.__gjSawWelding = {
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
    if (prof.grade === 'porosity' && beadMesh && beadMesh.visible) addPores(true);
    else if (prof.grade === 'clag' && beadMesh && beadMesh.visible) addPores(true);
    else if (beadMesh && beadMesh.visible && slagMeshes.length > 4) { slagMeshes.forEach((m) => { if (!m.geometry.parameters || true) {} }); slagMeshes = []; addPores(false); }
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
      I: P.I, speed: P.speed, flux: P.flux, granule: P.granule,
      pen: +prof.pen.toFixed(1), grade: prof.grade,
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
  window.__gjSawWelding.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-smaw-welding] boot failed:', err);
}
