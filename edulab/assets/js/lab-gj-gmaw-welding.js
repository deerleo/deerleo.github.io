/* EduLab · 工匠学院 lab-gj-gmaw-welding.js — CO₂ 气体保护焊（GMAW）三维互动实训（焊工方向·中厚板角焊缝情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由焊条电弧焊版复制改编（GJ-04 批）。
   培训依据：《焊工国家职业技能标准》（2018 年版）职业编码 6-18-02-04（人社部颁布）。
     依据引用口径：只标标准名称与职业编码，不落具体条目号；
     术语（焊枪/导电嘴/喷嘴/送丝/熔滴过渡/短路过渡/颗粒过渡/气孔/焊脚/咬边/焊瘤/干伸长）与职业通用教材一致。
   教学核心：角焊缝堆敷仿真——焊脚截面按 电压U/送丝速度 参数化生成（ExtrudeGeometry 逐段揭示），
     电压+送丝联动熔滴过渡形式（短路/颗粒过渡熔滴动画）；CO₂ 气瓶+送丝机构设备链；
     气流量不足→气孔故障分支（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 工件：T 形接头（8mm Q235 水平板 + 8mm 立板），中厚板角焊缝情境
const PLATE = { x: -0.2, z: 0, w: 4.0, d: 2.4, t: 0.08, y: 3.54 }; // 水平板顶面 y
const WEB = { h: 1.3, t: 0.08 };        // 立板：高 130×厚 8mm，立于水平板 z=0（两侧角焊缝）
const BENCH = { y: 3.4, x: 0, z: 0, w: 6.4, d: 3.2 };
const SEAM_X0 = -1.6, SEAM_X1 = 1.0;   // 角焊缝路径（沿 X，两侧角部）
const N_SEG = 48;                       // 焊缝分段数

// GMAW 工艺判据（教学口径）
const GAS_OK_LO = 10;             // CO₂ 流量低于 10 L/min → 保护不良（气孔分支）
const MIX_LO = 21, MIX_HI = 24;   // 电压 21~24V 混合过渡区（过渡不稳）

// 用户参数（跨章共享；GMAW：U 焊接电压 18~28V / wfs 送丝速度 3~15 m/min / flow CO₂ 流量 8~25 L/min）
const P = { U: 20, wfs: 6, flow: 15, mask: true, gloves: true };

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
  slag: () => stdMat(0x4a4438, 0.85, 0.1),             // 焊渣/气孔斑
  seam: () => stdMat(0x242a30, 0.7, 0.2),
  glove: () => stdMat(0xb8986a, 0.8, 0.02),
  bottle: () => stdMat(0x3e5a74, 0.42, 0.35),          // CO₂ 气瓶蓝灰漆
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
  { key: 'machine', name: 'CO₂/MAG 弧焊电源', anchor: [-4.4, 1.7, 0.4], desc: '平特性弧焊电源：输出焊接电压与电流，配合同步送丝。电压决定电弧长度与熔滴过渡形式，接法为直流反接。' },
  { key: 'holder', name: 'CO₂ 焊枪', anchor: [-0.5, 5.2, 0.7], desc: '半自动焊枪：喷嘴喷出 CO₂ 保护气隔绝空气，导电嘴向焊丝馈电；按枪上开关即同步起弧送丝。' },
  { key: 'wire', name: '实心焊丝', anchor: [0.3, 4.6, 0.6], desc: 'ER49-1/ER50-6 镀铜实心焊丝（常用 φ1.2mm），既是电极又是填充金属，由送丝机构连续送进。' },
  { key: 'cylinder', name: 'CO₂ 气瓶', anchor: [-2.9, 1.6, -0.6], desc: '瓶装液态 CO₂，经减压器+预热器供气（流量 12~20 L/min）。余压低于 1 MPa 应停用换瓶，防水分进入。' },
  { key: 'feeder', name: '送丝机构', anchor: [-3.1, 2.6, 0.9], desc: '送丝轮匀速压送焊丝经软管进入焊枪；送丝速度须与电压匹配——失配会造成焊瘤或凹陷。' },
  { key: 'cable', name: '焊接电缆', anchor: [-2.8, 2.2, 1.1], desc: '连接焊机与焊枪的焊接电缆，截面按电流选择；接头牢固、绝缘完好，不得破损漏电。' },
  { key: 'clamp', name: '地线夹（接地夹）', anchor: [1.9, 3.8, 0.7], desc: '将焊接回路接到工件上；必须夹紧在清洁金属面上，接触不良会起弧不稳甚至打火伤件。' },
  { key: 'helmet', name: '焊接面罩', anchor: [2.6, 4.1, 0.9], desc: '护目护脸：观察窗用护目镜片滤弧光，防电弧灼伤眼睛与面部——起弧前必须戴好。' },
  { key: 'workpiece', name: 'T 形接头工件', anchor: [-0.2, 3.75, 1.2], desc: '8mm Q235 中厚板 T 形接头，两侧角焊缝连接。焊前清理角部铁锈油污，两侧对称施焊减小变形。' },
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

  // T 形接头工件（水平板 8mm + 立板 8mm，带轧皮纹理）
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
  // 立板（T 形腹板：立于水平板中央沿 X，两侧角焊缝）
  wg.add(mesh(box(PLATE.w, WEB.h, WEB.t), CM.plate(), { p: [PLATE.x, PLATE.y + WEB.h / 2, PLATE.z], cast: true, recv: true }));
  // 板缘倒角暗线 + 立板竖缝
  wg.add(bakedMesh([
    [box(PLATE.w + 0.02, 0.03, PLATE.d + 0.02), PLATE.x, PLATE.y - PLATE.t - 0.01, PLATE.z],
    [box(0.03, WEB.h, WEB.t + 0.02), PLATE.x - PLATE.w / 2 - 0.01, PLATE.y + WEB.h / 2, PLATE.z],
    [box(0.03, WEB.h, WEB.t + 0.02), PLATE.x + PLATE.w / 2 + 0.01, PLATE.y + WEB.h / 2, PLATE.z],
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

/* CO₂ 焊枪（手柄+弯颈+喷嘴+导电嘴+焊丝）+ 气瓶/送丝机构/走管（变体改编核心） */
function holderBuild() {
  holderGroup = new THREE.Group();
  holderGroup.name = 'part-holder';
  holderGroup.position.set(-0.5, 5.2, 0.62);
  const hg = holderGroup;
  // 枪形布局：手柄斜上 → 鹅颈竖直 → 喷嘴开口朝下 → 导电嘴+焊丝伸出（干伸长）
  hg.add(mesh(cyl(0.08, 0.095, 0.44, 16), CM.holder(), { p: [0, 0.16, 0.06], r: [0.38, 0, 0], cast: true })); // 手柄（后倾 22°）
  hg.add(mesh(box(0.09, 0.14, 0.07), CM.machineDark(), { p: [0, 0.3, 0.02], r: [0.38, 0, 0], cast: true })); // 枪开关
  hg.add(mesh(cyl(0.052, 0.06, 0.2, 14), CM.holderJaw(), { p: [0, -0.1, 0], cast: true }));  // 鹅颈竖管
  hg.add(mesh(box(0.11, 0.09, 0.13), CM.holderJaw(), { p: [0, -0.22, 0.04], r: [0, 0.6, 0], cast: true })); // 鹅颈弯头（向前弯）
  hg.add(mesh(cyl(0.07, 0.046, 0.15, 18, true), CM.wire(), { p: [0, -0.33, 0.08], cast: true })); // 喷嘴（亮银，前伸朝下）
  hg.add(mesh(cyl(0.072, 0.072, 0.02, 18), CM.wire(), { p: [0, -0.395, 0.08], cast: true })); // 喷嘴口环
  hg.add(mesh(cyl(0.013, 0.013, 0.05, 10), CM.copper(), { p: [0, -0.42, 0.08], cast: true })); // 导电嘴
  // 实心焊丝（φ1.2 细丝，伸出干伸长约 11mm）
  electrodeMesh = new THREE.Group();
  electrodeMesh.name = 'part-wire';
  tipMesh = mesh(cyl(0.006, 0.006, 0.13, 8), CM.wire(), { p: [0, -0.49, 0.08], cast: true });
  electrodeMesh.add(tipMesh);
  hg.add(electrodeMesh);
  // 熔滴过渡球（挂在枪组内相对坐标，run 相位沿丝端下落）
  dropMesh = mesh(new THREE.SphereGeometry(0.03, 12, 10), CM.beadHot(), { p: [0, -0.55, 0.08] });
  dropMesh.visible = false;
  hg.add(dropMesh);
  machine.add(hg);

  /* CO₂ 气瓶（part-cylinder）：蓝灰瓶体 + 黄铜瓶阀 + 减压器 + 预热器小盒 */
  const cy = partGroup('cylinder');
  cy.add(mesh(cyl(0.3, 0.3, 2.3, 30), CM.bottle(), { p: [-2.9, 1.15, -0.6], cast: true }));
  cy.add(mesh(cyl(0.24, 0.28, 0.1, 30), CM.bottleValve(), { p: [-2.9, 2.36, -0.6], cast: true })); // 瓶肩
  cy.add(mesh(cyl(0.055, 0.055, 0.22, 14), CM.bottleValve(), { p: [-2.9, 2.5, -0.6], cast: true })); // 瓶阀
  cy.add(mesh(box(0.22, 0.16, 0.12), CM.feeder(), { p: [-2.68, 2.42, -0.52], cast: true })); // 减压器
  cy.add(mesh(box(0.2, 0.2, 0.16), CM.machineDark(), { p: [-2.62, 2.2, -0.5], cast: true })); // 预热器
  cy.add(bakedMesh([
    [box(0.62, 0.05, 0.05), -2.9, 1.7, -0.6],
  ], CM.bottleValve())); // 瓶箍带

  /* 送丝机构（part-feeder）：盒体 + 送丝轮盘 + 焊丝盘，置于焊机侧支架 */
  const fd = partGroup('feeder');
  fd.add(mesh(box(0.95, 0.7, 0.62), CM.feeder(), { p: [-3.1, 2.35, 0.9], cast: true, recv: true }));
  fd.add(mesh(box(1.1, 0.14, 0.7), CM.benchLeg(), { p: [-3.1, 1.9, 0.9], cast: true })); // 支架
  fd.add(mesh(cyl(0.2, 0.2, 0.09, 26), CM.machineDark(), { p: [-3.1, 2.42, 1.23], r: [Math.PI / 2, 0, 0], cast: true })); // 送丝轮盘
  fd.add(mesh(cyl(0.05, 0.05, 0.12, 12), CM.copper(), { p: [-3.1, 2.42, 1.27], r: [Math.PI / 2, 0, 0], cast: true })); // 压紧轴
  fd.add(mesh(box(0.16, 0.24, 0.3), CM.machineDark(), { p: [-3.36, 2.5, 0.9], cast: true })); // 焊丝盘座
  fd.add(mesh(new THREE.TorusGeometry(0.16, 0.035, 10, 26), CM.wire(), { p: [-3.62, 2.5, 0.9], r: [0, Math.PI / 2, 0] })); // 焊丝盘圈

  /* 走管：送丝复合管（焊机→送丝机→焊枪尾）与气管（减压器→焊枪） */
  const mkTube = (pts, r, mat) => {
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 8, false);
    const o = mesh(geo, mat, { cast: true });
    machine.add(o);
    return o;
  };
  mkTube([[-3.55, 2.5, 0.9], [-2.4, 2.2, 1.5], [-1.3, 2.6, 1.6], [-0.75, 4.2, 1.1], [-0.58, 5.0, 0.78]], 0.045, CM.cable());
  mkTube([[-2.6, 2.25, -0.5], [-2.1, 1.6, 0.2], [-1.4, 1.9, 1.3], [-0.95, 3.4, 1.0], [-0.66, 4.6, 0.74]], 0.035, CM.gasHose());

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

/* 由参数计算角焊缝成形（GMAW 教学模型，mm）：
   焊脚 K ≈ 3.2 + 送丝速度×0.45 + (电压-18)×0.25；
   熔滴过渡：U≤21V 短路过渡 / U≥24V 颗粒过渡 / 21~24V 混合区不稳；
   质量判据：气流量<10 → 气孔；U<19 → 未熔合；U>27 → 咬边；送丝过快 → 焊瘤；送丝过慢 → 凹陷 */
function beadProfile() {
  const K = 3.2 + P.wfs * 0.45 + (P.U - 18) * 0.25;
  const mode = P.U <= MIX_LO ? 'short' : P.U >= MIX_HI ? 'glob' : 'mixed';
  let grade = 'good';
  let note = '成形良好：焊脚均匀、两板熔合好、无气孔咬边。';
  if (P.flow < GAS_OK_LO) { grade = 'porosity'; note = `气孔：CO₂ 流量仅 ${P.flow} L/min 低于 10，熔池缺保护被空气氧化，焊缝密布气孔。`; }
  else if (P.U < 19) { grade = 'cold'; note = '未熔合：电压过低电弧太短，热量不足，焊缝与立板未熔成一体。'; }
  else if (P.U > 27) { grade = 'undercut'; note = '咬边：电压过高电弧过长，电弧吹力挖空立板边缘形成凹槽。'; }
  else if (P.wfs > P.U * 0.62 + 2.5) { grade = 'roping'; note = '焊瘤：送丝过快熔敷堆积，焊缝金属下淌成瘤。'; }
  else if (P.wfs < P.U * 0.32 - 0.8) { grade = 'sunk'; note = '凹陷：送丝过慢填充不足，角焊缝焊脚偏小强度不够。'; }
  else if (mode === 'mixed') { note = `过渡不稳：电压 ${P.U}V 落在混合区（21~24V），短路与颗粒交替，飞溅偏大——建议避开。`; }
  return { K, mode, grade, note };
}

/* 构建角焊缝几何（直角三角形截面贴 T 接头两侧角；K=焊脚；截面按 grade 变形） */
const BEAD_K_VIS = 2.6; // 焊脚视觉放大系数（评价数值保持真实 mm）
function beadShape(K, grade) {
  const kU = (K / 100) * BEAD_K_VIS;
  const s = new THREE.Shape();
  // 坐标：shape x 取负镜像（rotateY(π/2) 后 x→世界 +Z 朝观察者），shape y = 沿立板向上，角点在原点
  if (grade === 'roping') {
    // 焊瘤：肥大外凸下坠
    s.moveTo(-kU * 1.5, 0);
    s.quadraticCurveTo(-kU * 1.35, kU * 1.15, kU * 0.55, kU * 1.32);
    s.quadraticCurveTo(-kU * 0.15, kU * 1.28, 0, kU * 1.18);
    s.lineTo(0, 0);
  } else if (grade === 'undercut') {
    // 咬边：立板侧边缘挖空凹槽
    s.moveTo(-kU * 1.25, 0);
    s.quadraticCurveTo(-kU * 0.9, kU * 0.85, kU * 0.35, kU * 1.1);
    s.lineTo(-kU * 0.18, kU * 1.42);
    s.quadraticCurveTo(-kU * 0.05, kU * 1.05, 0, kU * 0.95);
    s.lineTo(0, 0);
  } else if (grade === 'cold') {
    // 未熔合：焊脚不足、贴不住立板
    s.moveTo(-kU * 0.7, 0);
    s.quadraticCurveTo(-kU * 0.45, kU * 0.55, kU * 0.08, kU * 0.62);
    s.lineTo(0, kU * 0.4);
    s.lineTo(0, 0);
  } else if (grade === 'sunk') {
    // 凹陷：扁平小焊脚
    s.moveTo(-kU * 0.95, 0);
    s.quadraticCurveTo(-kU * 0.6, kU * 0.3, 0, kU * 0.38);
    s.lineTo(0, 0);
  } else {
    // 成形良好：微凸等脚直角形
    s.moveTo(-kU * 1.15, 0);
    s.quadraticCurveTo(-kU * 0.75, kU * 0.92, 0, kU * 1.12);
    s.lineTo(0, 0);
  }
  return s;
}
function buildBeadGeo(segCount) {
  const { K, grade } = beadProfile();
  const shape = beadShape(K, grade === 'porosity' ? 'good' : grade); // 气孔不改截面，改表面斑点
  const len = (SEAM_X1 - SEAM_X0) * segCount / N_SEG;
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2); // 挤出方向 → X；shape x → 世界 Z，shape y → 世界 Y
  return g;
}
function ensureBead(segCount) {
  const geo = buildBeadGeo(Math.max(segCount, 1));
  if (!beadMesh) {
    beadMesh = mesh(geo, CM.beadHot(), { p: [SEAM_X0 + 0.001, PLATE.y, WEB.t / 2], cast: true });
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

/* 气孔斑点（气孔缺陷复现时密布焊缝表面；normal 态少量焊渣碎屑） */
function addPores(pore) {
  for (let i = 0; i < (pore ? 16 : 4); i++) {
    const m = mesh(new THREE.BoxGeometry(0.02 + rnd() * 0.025, 0.014, 0.02 + rnd() * 0.025), CM.slag(), {
      p: [SEAM_X0 + rnd() * (SEAM_X1 - SEAM_X0), PLATE.y + 0.008 + rnd() * 0.02, WEB.t / 2 + (0.03 + rnd() * (pore ? 0.09 : 0.05))],
    });
    m.rotation.y = rnd() * Math.PI;
    machine.add(m);
    slagMeshes.push(m);
  }
}

/* ============================== 仿真引擎 ============================== */

const sim = {
  welding: false, phase: 'idle',   // idle | strike | run | done（GMAW 按枪开关起弧，无划擦/直击）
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

/* 焊枪工位：给定路径 X 与喷嘴离板高度（干伸长+弧长+喷嘴长 0.5） */
const GUN_DROP = 0.56;
function placeHolder(px, lift) {
  holderGroup.position.set(px, PLATE.y + lift + GUN_DROP, WEB.t / 2 + 0.02);
  arcLight.position.set(px, PLATE.y + lift * 0.5, WEB.t / 2 + 0.02);
  arcGlow.position.set(px, PLATE.y + lift * 0.5, WEB.t / 2 + 0.03);
}
/* 待机位 */
function idlePose() {
  holderGroup.position.set(-0.5, 5.2, 0.62);
  holderGroup.rotation.set(0, 0, 0);
  arcLight.intensity = 0;
  arcGlow.visible = false;
  if (dropMesh) dropMesh.visible = false;
}

/* GMAW 起弧（按枪上开关即送丝起弧）——保留防护检查分支 */
function startStrike() {
  if (sim.welding) return;
  if (!sim.protectionCheck.mask) {
    setAlarm('未戴焊接面罩——弧光含紫外线，直视会灼伤角膜（电光性眼炎）。先完成防护检查');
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
    setAlarm('未戴焊接手套——飞溅与高温焊渣会烫伤手背');
    return;
  }
  if (P.flow < GAS_OK_LO) {
    setAlarm(`CO₂ 流量仅 ${P.flow} L/min——气保护不足禁止施焊（≥10 L/min），强焊将满缝气孔`);
    return;
  }
  sim.welding = true;
  sim.phase = 'run';
  sim.t = 0;
  sim.dur = 2.8 + (P.wfs / 15) * 2.6;   // 视觉时长 3~5.4s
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
    // GMAW 起弧：按开关 → 送丝短路引燃 → 回抽至干伸长+弧长
    const lift = k < 0.45 ? THREE.MathUtils.lerp(0.8, 0.02, k / 0.45) : THREE.MathUtils.lerp(0.02, P.U / 60 + 0.1, (k - 0.45) / 0.55);
    sim.pathX = SEAM_X0 + 0.3;
    placeHolder(sim.pathX, lift);
    sim.arcI = k > 0.45 ? 1 : (k > 0.38 ? 0.75 : 0);
  } else if (sim.phase === 'run') {
    sim.pathX = SEAM_X0 + (SEAM_X1 - SEAM_X0) * k;
    const lift = P.U / 60 + 0.1;
    placeHolder(sim.pathX, lift);
    sim.arcI = 0.85 + Math.sin(sim.t * 40) * 0.15;
    const segTarget = Math.floor(k * N_SEG);
    if (segTarget > sim.seg) {
      sim.seg = segTarget;
      ensureBead(sim.seg);
      if (rnd() > 0.5) spawnSparks(sim.pathX, PLATE.y + 0.05, WEB.t / 2, prof.mode === 'glob' ? 3 : 1);
    }
  }

  // 熔滴过渡动画（变体改编核心：短路高频小滴 / 颗粒低频大滴）
  if (dropMesh && sim.phase === 'run') {
    sim.dropPeriod = prof.mode === 'short' ? 0.15 : prof.mode === 'mixed' ? 0.26 : 0.46;
    sim.dropT += dt;
    if (sim.dropT >= sim.dropPeriod) sim.dropT = 0;
    const kd = sim.dropT / sim.dropPeriod;
    const base = prof.mode === 'short' ? 0.4 : prof.mode === 'mixed' ? 0.7 : 1.15;
    dropMesh.visible = true;
    dropMesh.scale.setScalar((base + kd * (prof.mode === 'short' ? 0.6 : 1.1)) * (0.9 + Math.sin(sim.t * 31) * 0.08));
    // 挂在枪组内：相对坐标从丝端(-0.55)落到熔池(-(GUN_DROP+lift-0.03))
    const fall = THREE.MathUtils.clamp(GUN_DROP + P.U / 60 + 0.1 - 0.03, 0.5, 0.9);
    dropMesh.position.set(0, THREE.MathUtils.lerp(-0.55, -fall, kd * kd), 0);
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
      addPores(prof.grade === 'porosity');
      const ev = { K: +prof.K.toFixed(1), mode: prof.mode, grade: prof.grade, note: prof.note };
      sim.lastEval = ev;
      sim.welds.push(ev);
      showEval();
      const modeName = prof.mode === 'short' ? '短路过渡' : prof.mode === 'glob' ? '颗粒过渡' : '混合过渡';
      toast(`角焊完成：焊脚 ${ev.K} mm · ${modeName} —— ${ev.note}`, prof.grade === 'good' ? 'ok' : 'warn', 5200);
      if (prof.grade === 'porosity') setAlarm(`气孔焊缝！CO₂ 流量 ${P.flow} L/min 保护不足，焊缝被空气氧化——调回 12~20 L/min`);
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
  'gun-near': { pos: [-0.95, 4.75, 1.75], tgt: [-0.5, 4.62, 0.6] },
  'arc-near': { pos: [0.5, 3.95, 1.35], tgt: [-0.55, 3.62, 0.05] },
  'cylinder-near': { pos: [-1.5, 2.6, 1.6], tgt: [-2.9, 1.7, -0.5] },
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
  const gradeMap = { good: '成形良好', undercut: '咬边', cold: '未熔合', roping: '焊瘤', sunk: '凹陷', porosity: '气孔' };
  bx.innerHTML = `
    <div class="ev-title">角焊缝成形评价 · T 接头</div>
    <div class="ev-row"><span>焊脚 K</span><b>${ev.K} mm</b></div>
    <div class="ev-row"><span>熔滴过渡</span><b>${ev.mode === 'short' ? '短路过渡' : ev.mode === 'glob' ? '颗粒过渡' : '混合过渡'}</b></div>
    <div class="ev-row"><span>评定</span><b class="${ev.grade === 'good' ? 'ev-good' : 'ev-bad'}">${gradeMap[ev.grade] || ev.grade}</b></div>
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
  const { K, mode, grade } = beadProfile();
  const c = previewCtx;
  c.clearRect(0, 0, 260, 110);
  // 母材：水平板 + 立板（T 形）
  c.fillStyle = '#8a95a0';
  c.fillRect(10, 72, 240, 24);
  c.fillRect(126, 8, 16, 66);
  c.fillStyle = 'rgba(40,46,52,0.5)';
  c.fillRect(10, 72, 240, 2);
  // 角焊缝截面（右侧角，shape 坐标：x=板面、y=立板向上）
  const ax = 142, baseY = 72, s = 3.6;
  c.beginPath();
  if (grade === 'roping') {
    c.moveTo(ax + K * s * 1.5, baseY);
    c.quadraticCurveTo(ax + K * s * 1.2, baseY - K * s * 1.1, ax + K * s * 0.4, baseY - K * s * 1.3);
    c.lineTo(ax, baseY - K * s * 1.1);
  } else if (grade === 'undercut') {
    c.moveTo(ax + K * s * 1.25, baseY);
    c.quadraticCurveTo(ax + K * s * 0.8, baseY - K * s * 0.85, ax + K * s * 0.3, baseY - K * s * 1.05);
    c.lineTo(ax + K * s * 0.12, baseY - K * s * 1.5);
    c.lineTo(ax, baseY - K * s * 0.95);
  } else if (grade === 'cold') {
    c.moveTo(ax + K * s * 0.7, baseY);
    c.quadraticCurveTo(ax + K * s * 0.4, baseY - K * s * 0.55, ax + K * s * 0.08, baseY - K * s * 0.62);
    c.lineTo(ax, baseY - K * s * 0.4);
  } else if (grade === 'sunk') {
    c.moveTo(ax + K * s * 0.95, baseY);
    c.quadraticCurveTo(ax + K * s * 0.5, baseY - K * s * 0.3, ax, baseY - K * s * 0.38);
  } else {
    c.moveTo(ax + K * s * 1.15, baseY);
    c.quadraticCurveTo(ax + K * s * 0.75, baseY - K * s * 0.9, ax, baseY - K * s * 1.12);
  }
  c.lineTo(ax, baseY);
  c.closePath();
  c.fillStyle = grade === 'good' ? '#e88a3a' : '#c96b62';
  c.fill();
  c.strokeStyle = '#2c3138';
  c.stroke();
  if (grade === 'porosity') {
    c.fillStyle = '#3a3f45';
    for (let i = 0; i < 9; i++) c.fillRect(ax + 2 + (i * 13) % 30, baseY - 2 - (i * 7) % 12, 2.6, 2.6);
  }
  c.fillStyle = '#9aa4ae';
  c.font = '11px ui-monospace, monospace';
  c.fillText(`K=${K.toFixed(1)}mm`, 16, 20);
  c.fillText(mode === 'short' ? '短路过渡' : mode === 'glob' ? '颗粒过渡' : '混合区不稳', 16, 34);
  c.fillText(grade === 'good' ? (mode === 'mixed' ? '截面成形可以·过渡不稳' : '截面：良好') : `缺陷：${{ porosity: '气孔', undercut: '咬边', cold: '未熔合', roping: '焊瘤', sunk: '凹陷' }[grade]}`, 170, 20);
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
  { q: 'CO₂ 气体保护焊属于哪一类焊接方法？', opts: ['熔化极气体保护焊（GMAW）', '钎焊', '电阻焊', '摩擦焊'], correct: 0, why: 'CO₂ 焊用连续送进的实心焊丝作电极并熔化填充，靠 CO₂ 气体隔绝空气保护熔池——属熔化极气体保护焊，半自动操作。' },
  { q: '18~21V 低电压配低速送丝时，熔滴以什么形式过渡？', opts: ['短路过渡，适合薄板与全位置焊', '颗粒过渡', '渣壁过渡', '喷射过渡'], correct: 0, why: '低电压短电弧下熔滴长大后直接接触熔池短路爆断，飞溅小、热输入低——适合薄板和立/仰焊；中厚板平焊可用 24V 以上颗粒过渡提高效率。' },
  { q: 'CO₂ 气流量低于 10 L/min 继续焊接，最直接的后果是？', opts: ['熔池失去保护，焊缝密布气孔', '焊缝会更亮', '送丝变快', '没有影响'], correct: 0, why: '气流量不足保护气罩吹不开空气，熔池被氧化吸气，凝固后形成密集气孔——气瓶余压低于 1MPa 时也会出现同样问题。' },
  { q: '导电嘴到工件距离（干伸长）过长会？', opts: ['焊丝电阻热增大、飞溅变多、气保变差', '熔深更深', '更省气', '电流自动变大'], correct: 0, why: '干伸长过长，焊丝预热段加长、有效气保护范围缩短，飞溅大且焊缝易生气孔——一般保持 10~15mm。' },
  { q: '角焊缝的「焊脚 K」指什么尺寸？', opts: ['直角三角形截面的两条直角边长度', '焊缝余高', '焊缝宽度', '板厚'], correct: 0, why: '角焊缝截面近似直角三角形，贴立板与贴水平板两直角边即焊脚 K；等脚焊缝 K 由设计图样给出（本例 8mm 板取 K≈6）。' },
  { q: '送丝速度远快于电压匹配值，会出现什么缺陷？', opts: ['焊瘤——熔敷金属堆积下淌', '咬边', '气孔', '裂纹'], correct: 0, why: '送丝过快熔敷量超过电弧熔化能力，焊缝金属堆积下淌成瘤——送丝速度必须与电压匹配（第 4 章滑块可复现）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '防护、气路、过渡形式、焊脚控制都过关，可以上手焊枪了。' : '回看第 1/2/4 章：防护检查与气路是气保焊的第一课。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章·CO₂ 气保焊中厚板角焊缝情境） ============================== */

CHAPTERS.push({
  title: 'GMAW 设备组成与安全防护',
  cam: { pos: [3.2, 6.4, 9.6], tgt: [-0.3, 4.3, 0] },
  lesson: `<p>CO₂ 气体保护焊（GMAW）设备链：<b>弧焊电源 → 送丝机构 →（送丝管/气管）→ 焊枪 → 电弧 → 工件 → 地线夹回电源</b>，另有 CO₂ 气瓶经减压器供气。点击模型认部件——重点看焊枪喷嘴、导电嘴与送丝轮盘。</p>
<p class="hl">分支练习：起弧前必须完成防护检查</p>——点下方按钮逐一确认「面罩/手套」；不戴面罩起弧会被拒绝并告警。`,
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
      ['电源', 'mc', '直流反接·待机'],
      ['气瓶余压', 'gp', '充足'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.mk.textContent = sim.protectionCheck.mask ? '✓ 已戴' : '未确认';
    c.gl.textContent = sim.protectionCheck.gloves ? '✓ 已戴' : '未确认';
    const ok = sim.protectionCheck.mask && sim.protectionCheck.gloves;
    c.pr.innerHTML = ok ? '<span class="ev-good">通过</span>' : '<span class="ev-bad">未通过</span>';
    c.gp.innerHTML = P.flow >= GAS_OK_LO ? '充足' : '<span class="ev-bad">气不足</span>';
  },
});

CHAPTERS.push({
  title: 'CO₂ 气体保护与气路',
  cam: { pos: [-1.5, 2.8, 2.0], tgt: [-2.9, 1.9, -0.4] },
  lesson: `<p>CO₂ 气瓶内是液化气，经<b>减压器 → 预热器 → 气管 → 焊枪喷嘴</b>输出，在电弧周围形成气罩隔绝空气。流量正常取 <b>12~20 L/min</b>：过小吹不开空气（气孔），过大产生湍流卷入空气（同样气孔）。</p>
<p class="hl">故障分支：气流量不足 → 气孔焊缝</p>——右栏把流量拉到 10 以下看告警与截面斑点；调回 15 恢复保护。`,
  mount(c) {
    const sFlow = mkSlider({ label: 'CO₂ 气流量', min: 8, max: 25, step: 1, value: P.flow, unit: ' L/min', onInput: (v) => {
      P.flow = v;
      if (v < GAS_OK_LO) {
        setAlarm(`气流量 ${v} L/min 低于 10——气保护不足，熔池将被氧化出气孔（禁止施焊）`);
        ensureBead(N_SEG);
        addPores(true);
      } else {
        clearAlarm();
        toast(`气流量 ${v} L/min——保护正常`, 'ok', 2800);
        ensureBead(N_SEG);
        addPores(false);
      }
    } });
    c.append(sFlow);
    c.appendChild(mkBtn('看气瓶/减压器特写', () => { flyTo(VIEW_CAMS['cylinder-near'].pos, VIEW_CAMS['cylinder-near'].tgt); setPicked('cylinder'); }));
    c.appendChild(mkHint('气瓶余压低于 1 MPa 时水分易进入，也会造成气孔——换瓶前先关预热'));
  },
  hud(box) {
    const c = hudCard([
      ['气流量', 'fl', `${P.flow} L/min`],
      ['保护状态', 'pr', '—'],
      ['正常区间', 'rg', '12~20 L/min'],
      ['气孔风险', 'po', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const bad = P.flow < GAS_OK_LO;
    c.fl.innerHTML = bad ? `<span class="ev-bad">${P.flow} L/min</span>` : `${P.flow} L/min`;
    c.pr.innerHTML = bad ? '<span class="ev-bad">不足·气孔风险</span>' : '<span class="ev-good">正常</span>';
    c.po.innerHTML = bad ? '<span class="ev-bad">高</span>' : '低';
  },
});

CHAPTERS.push({
  title: '起弧操作与干伸长',
  cam: { pos: [0.6, 4.9, 2.2], tgt: [-0.6, 4.0, 0] },
  lesson: `<p>GMAW 不用划擦引弧：<b>扣住焊枪开关，电源同时送丝通电，焊丝碰到工件即起弧</b>。起弧后保持：<b>干伸长 10~15mm</b>（导电嘴到工件距离）、喷嘴离板 8~12mm、焊丝指向熔池前沿。</p>
<p>干伸长过长电阻热大、气保变差；过短喷嘴易粘飞溅。<span class="hl">气流量不足时起弧/施焊都会被安全联锁拒绝</span>（第 2 章可试）。</p>`,
  mount(c) {
    c.appendChild(mkBtn('▶ 按焊枪开关起弧演示', () => startStrike()));
    c.appendChild(mkBtn('看焊枪特写', () => { flyTo(VIEW_CAMS['gun-near'].pos, VIEW_CAMS['gun-near'].tgt); setPicked('holder'); }));
    c.appendChild(mkHint('没做防护检查会被拒绝——回第 1 章先戴面罩（安全分支）'));
  },
  hud(box) {
    const c = hudCard([
      ['状态', 'st', '待机'],
      ['干伸长', 'st2', '10~15 mm'],
      ['喷嘴离板', 'st3', '8~12 mm'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.st.textContent = sim.welding ? (sim.phase === 'run' ? '施焊中…' : '起弧中…') : sim.phase === 'done' ? '焊接完成' : '待机';
  },
});

CHAPTERS.push({
  title: '熔滴过渡形式（电压×送丝联动）',
  cam: { pos: [1.7, 4.9, 2.7], tgt: [-0.5, 3.85, 0] },
  lesson: `<p>GMAW 核心工艺参数对：<b>焊接电压 U + 送丝速度</b>共同决定熔滴过渡形式：</p>
<ul><li><b>U≤21V 短路过渡</b>：熔滴接触熔池短路爆断，小滴高频（约 20~30 滴/秒），飞溅小、热输入低——薄板与全位置焊首选</li>
<li><b>U≥24V 颗粒过渡</b>：大颗粒熔滴自由落下，飞溅偏大但熔敷效率高——中厚板平焊用</li>
<li><b>21~24V 混合区</b>：两种形式交替，电弧不稳飞溅大——<span class="hl">避开</span></li></ul>
<p>拖动滑块看 3D 熔滴节奏变化，点演示按钮对比两种过渡。</p>`,
  mount(c) {
    const sU = mkSlider({ label: '焊接电压 U', min: 18, max: 28, step: 0.5, value: P.U, unit: ' V', onInput: (v) => { P.U = v; drawPreview(); } });
    const sW = mkSlider({ label: '送丝速度', min: 3, max: 15, step: 0.5, value: P.wfs, unit: ' m/min', onInput: (v) => { P.wfs = v; drawPreview(); } });
    ensurePreview();
    const pvBox = el('div', 'gj-panel');
    pvBox.appendChild(previewCv);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('▶ 短路过渡演示（20V/6）', () => { Object.assign(P, { U: 20, wfs: 6 }); if (!sim.welding) startRun(); }),
      mkBtn('▶ 颗粒过渡演示（26V/12）', () => { Object.assign(P, { U: 26, wfs: 12 }); if (!sim.welding) startRun(); }, true),
    );
    c.append(sU, sW, pvBox, row, mkHint('看焊丝端熔滴：小滴快节奏=短路，大滴慢落下=颗粒；电压进混合区会告警提示'));
  },
  hud(box) {
    const c = hudCard([
      ['电压 U', 'uv', `${P.U} V`],
      ['送丝速度', 'wf', `${P.wfs} m/min`],
      ['过渡形式', 'tm', '—'],
      ['焊脚 K 估', 'kk', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const prof = beadProfile();
    c.tm.innerHTML = prof.mode === 'short' ? '<span class="ev-good">短路过渡</span>' : prof.mode === 'glob' ? '<span class="ev-good">颗粒过渡</span>' : '<span class="ev-bad">混合区·不稳</span>';
    c.kk.textContent = `${prof.K.toFixed(1)} mm`;
  },
});

CHAPTERS.push({
  title: '中厚板角焊缝实操',
  cam: { pos: [2.3, 5.3, 3.1], tgt: [-0.5, 3.7, 0] },
  lesson: `<p>工件是 8mm Q235 的 <b>T 形接头</b>：立板立在水平板上，两侧角焊缝连接。施焊流程：<b>防护检查 → 检气 → 起弧 → 沿角匀速推进 → 收弧</b>。工艺要点：</p>
<ul><li>焊丝指向角根部，与立板成 <b>10~20° 工作角</b></li>
<li>本例板厚取 <b>U=20V、送丝 6 m/min（短路过渡）</b>，焊脚 K≈6mm 匀速一次成形</li>
<li>两侧对称施焊减小角变形</li></ul>
<p>焊完自动出评价卡（焊脚 K/过渡形式/成形评定）。</p>`,
  mount(c) {
    const sU = mkSlider({ label: '焊接电压 U', min: 18, max: 28, step: 0.5, value: P.U, unit: ' V', onInput: (v) => { P.U = v; drawPreview(); } });
    const sW = mkSlider({ label: '送丝速度', min: 3, max: 15, step: 0.5, value: P.wfs, unit: ' m/min', onInput: (v) => { P.wfs = v; drawPreview(); } });
    const sFlow = mkSlider({ label: 'CO₂ 气流量', min: 8, max: 25, step: 1, value: P.flow, unit: ' L/min', onInput: (v) => { P.flow = v; } });
    ensurePreview();
    const pvBox = el('div', 'gj-panel');
    pvBox.appendChild(previewCv);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('① 防护检查', () => { sim.protectionCheck.mask = sim.protectionCheck.gloves = true; sim.protectionDone = true; toast('防护检查通过', 'ok'); }),
      mkBtn('② 检气起弧', () => startStrike()),
      mkBtn('③ 开始施焊', () => startRun(), true),
    );
    c.append(mkHint('参数（默认短路过渡工艺）', false), sU, sW, sFlow, pvBox, row);
  },
  hud(box) {
    const c = hudCard([
      ['电压/送丝', 'pw', `${P.U}V / ${P.wfs}m/min`],
      ['气流量', 'fl', `${P.flow} L/min`],
      ['焊缝长度', 'ln', '0%'],
      ['状态', 'st', '待机'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fl.innerHTML = P.flow < GAS_OK_LO ? `<span class="ev-bad">${P.flow} L/min</span>` : `${P.flow} L/min`;
    c.ln.textContent = `${Math.round((sim.seg / N_SEG) * 100)}%`;
    c.st.textContent = sim.welding ? '施焊中…' : sim.phase === 'done' ? '完成' : '待机';
  },
});

CHAPTERS.push({
  title: '常见缺陷辨识',
  cam: { pos: [2.1, 5.1, 2.9], tgt: [-0.5, 3.66, 0] },
  lesson: `<p>GMAW 角焊缝五种常见缺陷：<b>气孔</b>（气流量不足，表面密布孔洞）、<b>未熔合</b>（电压过低热量不足）、<b>咬边</b>（电压过高电弧过长挖空立板）、<b>焊瘤</b>（送丝过快熔敷堆积下淌）、<b>凹陷</b>（送丝过慢填充不足焊脚小）。</p>
<p class="hl">双向分支：选故障参数复现缺陷并告警；调回工艺参数告警清除、焊缝恢复正常。</p>`,
  mount(c) {
    const uChips = mkChips([['u18', '18V'], ['u22', '22V'], ['u26', '26V'], ['u28', '28V']], 'u22', (k) => {
      P.U = parseInt(k.slice(1), 10);
      ensureBead(N_SEG);
      const prof = beadProfile();
      if (prof.grade === 'cold') setAlarm(`未熔合预警：${P.U}V 电压过低电弧太短，角部熔不透（≥19V）`);
      else if (prof.grade === 'undercut') setAlarm(`咬边预警：${P.U}V 电弧过长，立板边缘被挖空（≤27V）`);
      else { clearAlarm(); toast(`${P.U}V 电压正常`, 'ok', 2800); }
    });
    const wChips = mkChips([['w3', '送丝3'], ['w6', '送丝6'], ['w12', '送丝12'], ['w15', '送丝15']], 'w6', (k) => {
      P.wfs = parseInt(k.slice(2), 10);
      ensureBead(N_SEG);
      const prof = beadProfile();
      if (prof.grade === 'roping') setAlarm(`焊瘤预警：送丝 ${P.wfs} m/min 过快，熔敷堆积下淌`);
      else if (prof.grade === 'sunk') setAlarm(`凹陷预警：送丝 ${P.wfs} m/min 过慢，填充不足焊脚小`);
      else { clearAlarm(); toast(`送丝 ${P.wfs} m/min 与电压匹配`, 'ok', 2800); }
    });
    c.append(mkHint('① 选电压', false), uChips, mkHint('② 选送丝速度', false), wChips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('复现：气孔（气 8L/min）', () => { Object.assign(P, { flow: 8, U: 20, wfs: 6 }); ensureBead(N_SEG); addPores(true); setAlarm('气孔！CO₂ 流量 8 L/min 保护不足，熔池氧化出孔'); }),
      mkBtn('复现：焊瘤（送丝15）', () => { Object.assign(P, { U: 20, wfs: 15, flow: 15 }); ensureBead(N_SEG); addPores(false); setAlarm('焊瘤！送丝 15 m/min 远超匹配，焊缝下淌'); }),
      mkBtn('复现：良好成形', () => { Object.assign(P, { U: 20, wfs: 6, flow: 15 }); ensureBead(N_SEG); addPores(false); clearAlarm(); toast('成形良好：短路过渡焊脚均匀', 'ok'); }),
    );
    c.appendChild(row);
  },
  hud(box) {
    const c = hudCard([
      ['电压', 'uv', `${P.U} V`],
      ['送丝', 'wf', `${P.wfs} m/min`],
      ['气流量', 'fl', `${P.flow} L/min`],
      ['当前评定', 'gr', '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const prof = beadProfile();
    c.gr.innerHTML = prof.grade === 'good' ? (prof.mode === 'mixed' ? '<span class="ev-good">成形可以·过渡不稳</span>' : '<span class="ev-good">成形良好</span>') : `<span class="ev-bad">${{ porosity: '气孔', undercut: '咬边', cold: '未熔合', roping: '焊瘤', sunk: '凹陷' }[prof.grade]}</span>`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [2.4, 6.4, 10], tgt: [-0.3, 4.2, 0] },
  lesson: `<p>GMAW 焊工安全十条（对应标准「安全防护」要求）：</p>
<div class="gj-safe">
<div>起弧前<b>必须戴焊接面罩</b>，防弧光灼伤（电光性眼炎）</div>
<div><b>焊接手套 + 工作服</b>护住手背小臂，防烫防飞溅</div>
<div>CO₂ 气瓶<b>立放固定</b>，远离热源，余压≥1MPa 才可使用</div>
<div>开气前<b>先开预热器</b>，防减压器冻结堵气</div>
<div>焊机外壳<b>接地</b>，电缆/气管绝缘完好无破损</div>
<div>焊枪喷嘴<b>及时清飞溅</b>，导电嘴磨损即换</div>
<div>地线夹<b>夹紧清洁金属面</b>，严禁搭接钢筋网代替</div>
<div>打磨清渣<b>戴护目镜</b>，焊渣高温防烫</div>
<div>密闭容器<b>未通风置换不得施焊</b></div>
<div>工作结束<b>断电关气</b>、清理现场、工件降温后移动</div>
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
  sim.protectionDone = false; sim.dropT = 0;
  clearAlarm();
  Object.assign(P, { U: 20, wfs: 6, flow: 15 });
  ensureBead(0);
  if (beadMesh) beadMesh.material = CM.beadHot();
  slagMeshes.forEach((m) => machine.remove(m));
  slagMeshes = [];
  idlePose();
  closeQuiz();
  const ev = $('gjEval');
  if (ev) ev.remove();
  toast('已重置：焊缝清除、参数复位（20V/6m·min/15L）、防护需重新确认', 'ok');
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
    const key = 'edulab-gjgmw-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'gun-near', 'arc-near', 'cylinder-near', 'machine-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4 || i === 5) { // 实操/缺陷章预置一条成形角焊缝
      P.U = 20; P.wfs = 6; P.flow = 15;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addPores(false);
      sim.protectionCheck.mask = sim.protectionCheck.gloves = true;
    }
    if (i === 5) { // 缺陷章预置气孔焊缝（故障分支可视化）
      P.flow = 8;
      ensureBead(N_SEG);
      beadMesh.material = CM.beadCool();
      addPores(true);
    }
    if (i === 2) { // 起弧章定格起弧相位（电弧点亮）
      sim.welding = true; sim.phase = 'strike'; sim.t = 0.7; sim.dur = 1.1;
      stepSim(0.001);
      sim.welding = false;
      arcLight.intensity = 30;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.8);
    }
    if (i === 3) { // 过渡章定格施焊相位（熔滴+电弧）
      sim.welding = true; sim.phase = 'run'; sim.t = 0.5; sim.dur = 4;
      P.U = 20; P.wfs = 6; P.flow = 15;
      stepSim(0.001);
      sim.arcI = 1;
      arcLight.intensity = 34;
      arcGlow.visible = true;
      arcGlow.scale.setScalar(0.9);
      if (dropMesh) { dropMesh.visible = true; dropMesh.scale.setScalar(1.1); dropMesh.position.set(0, -0.52, 0); }
    }
    if (i === 1) { // 气路章定格正常气流量
      P.flow = 15;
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
      arcLight.intensity = 32;
      arcGlow.visible = true;
      if (dropMesh) { dropMesh.visible = true; dropMesh.scale.setScalar(1.0); dropMesh.position.set(0, -0.52, 0); }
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

window.__gjGmawWelding = {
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
    if (P.flow < GAS_OK_LO && beadMesh && beadMesh.visible) addPores(true);
    else if (beadMesh && beadMesh.visible && slagMeshes.length > 4) { slagMeshes.forEach((m) => machine.remove(m)); slagMeshes = []; addPores(false); }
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
      U: P.U, wfs: P.wfs, flow: P.flow,
      beadK: +prof.K.toFixed(1), transition: prof.mode, grade: prof.grade,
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
  window.__gjGmawWelding.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-smaw-welding] boot failed:', err);
}
