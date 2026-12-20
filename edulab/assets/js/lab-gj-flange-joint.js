/* EduLab · 工匠学院 lab-gj-flange-joint.js — 管道法兰连接三维互动实训（工艺管道安装·装配方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由间歇反应釜版复制改编（GJ-04 批）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人社部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（法兰/垫片/螺栓对角紧固/力矩/水压试验/密封面/垫片压溃）与通用管道安装教材一致。
   教学核心：管道法兰连接工位（法兰对+垫片+8 螺栓+力矩扳手）——星形对角紧固顺序排序练习
     （错序→法兰应力不均翘曲可视化+泄漏告警）；紧固力矩/垫片类型（石棉/橡胶/金属缠绕）两参数 →
     密封状态联动（水压试验泄漏粒子）；错序演示动画（双向断言：正确顺序全流程+错序翘曲告警）。
   教学参数：PN1.6 蒸汽管线工况；紧固力矩 80~200 N·m；垫片 三种（橡胶/石棉/金属缠绕）；
     合格判据 力矩 140~170 N·m 且垫片与工况匹配（金属缠绕或石棉）→ 水压试验 0 泄漏。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 法兰紧固流程排序练习（工单模板；正确顺序即数组顺序）
const SORT_STEPS = [
  { key: 'check', name: '① 准备与检查', reason: '密封面有磕碰划伤、垫片/螺栓规格不符就开工，返工是小事——水压打不起来是大事' },
  { key: 'gasket', name: '② 安装垫片并对中', reason: '垫片没装就带螺栓会把垫片挤偏；不对中的垫片受压后偏移，密封面局部悬空' },
  { key: 'align', name: '③ 对齐法兰·穿入螺栓（手带初扣）', reason: '未对齐就穿螺栓会别劲受力；两法兰面不平行直接紧会把垫片压偏' },
  { key: 'snug', name: '④ 对角初紧（30% 力矩）', reason: '跳过初紧直接上终紧力矩，垫片先受力侧压溃、另一侧还悬空——应力严重不均' },
  { key: 'torque', name: '⑤ 星形顺序终紧（100% 力矩，2~3 遍）', reason: '不按星形对角顺序终紧，法兰一侧压紧一侧张口——应力不均翘曲，试压必漏' },
  { key: 'test', name: '⑥ 水压试验检漏', reason: '紧固完不做试压就交付，泄漏风险直接带到运行——保压检漏是验收底线' },
];

const P = { torque: 150, gasket: 'spiral' }; // 紧固力矩 N·m / 垫片类型 asbestos|rubber|spiral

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 反应釜。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 42, 95);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 9, 17);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 80;
  controls.target.set(0, 5, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(13, 24, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -22; keyLight.shadow.camera.right = 22;
  keyLight.shadow.camera.top = 24; keyLight.shadow.camera.bottom = -22;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-14, 10, -12);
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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  vessel: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb4bd, roughness: 0.36, metalness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }), // 釜体剖视 ghost
  vesselEdge: () => stdMat(0x5f7580, 0.5, 0.4),
  jacket: () => new THREE.MeshPhysicalMaterial({ color: 0x4a7ba8, roughness: 0.3, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  flange: () => stdMat(0x889199, 0.4, 0.7),
  motor: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
  valveRed: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.25, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.2, transmission: 0.5, depthWrite: false }),
  liquid: () => new THREE.MeshStandardMaterial({ color: 0x5fa86e, roughness: 0.24, metalness: 0.05, transparent: true, opacity: 0.82 }),
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),
  steam: () => new THREE.MeshStandardMaterial({ color: 0xe8f2f8, emissive: 0x6a8a9a, emissiveIntensity: 0.5, transparent: true, opacity: 0.4, roughness: 0.4 }),
  bubble: () => new THREE.MeshStandardMaterial({ color: 0xd8f2e2, emissive: 0x2a6a48, emissiveIntensity: 0.4, transparent: true, opacity: 0.7, roughness: 0.15 }),
  plate: () => stdMat(0x2f363d, 0.62, 0.3),
  gasketRub: () => stdMat(0x2e343a, 0.8, 0.05),
  gasketAsb: () => stdMat(0xc9b47a, 0.75, 0.05),
  gasketSpi: () => stdMat(0x9aa4ac, 0.35, 0.8),
  leak: () => new THREE.MeshBasicMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.85 }),
  leakHot: () => new THREE.MeshBasicMaterial({ color: 0xffd9a8, transparent: true, opacity: 0.9 }),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.25, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  gauge: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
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

/* 部件注册表（点选识别 + 标签，≥10） */
const PARTS = [
  { key: 'vessel', name: '管道 A 段（左）', anchor: [-5.6, 3.6, -0.4], desc: '工艺蒸汽管线左段：端部焊接法兰 A——密封面必须平整无沟槽划伤，安装前清理检查。' },
  { key: 'flangeA', name: '法兰 A（固定侧）', anchor: [-2.15, 3.6, -0.4], desc: '左法兰盘：与法兰 B 对合夹紧垫片；密封面水线是第一道密封屏障，磕碰即报废修磨。' },
  { key: 'gasket', name: '垫片', anchor: [0, 3.6, -0.4], desc: '夹在两法兰密封面之间受压变形补齐微观不平：橡胶/石棉/金属缠绕三种，按介质温度压力选型。' },
  { key: 'flangeB', name: '法兰 B（活动侧）', anchor: [2.15, 3.6, -0.4], desc: '右法兰盘：紧固时随螺栓受力微动——应力不均会翘曲张口（本页错序演示可见）。' },
  { key: 'bolt', name: '螺栓组 ×8', anchor: [0, 4.55, -0.4], desc: '8 根螺栓贯穿两法兰：紧固顺序必须星形对角（1→对侧→旋转 90°…），分 2~3 遍递增力矩。' },
  { key: 'hotline', name: '管道 B 段（右）', anchor: [5.6, 3.6, -0.4], desc: '蒸汽管线右段：与管道 A 段经法兰对连接成线；同轴度偏差会别劲受力。' },
  { key: 'support', name: '管道支架 ×2', anchor: [-4.2, 2.4, -0.4], desc: '支承管道与法兰重量：安装后检查支架受力均匀，防止悬空段附加应力。' },
  { key: 'torquewrench', name: '力矩扳手', anchor: [-4.6, 1.3, 1.5], desc: '控制预紧力矩的专用工具：设定目标力矩（本例 150 N·m），到位即「咔哒」报警。' },
  { key: 'panel', name: '试压泵与压力表', anchor: [4.4, 1.1, 1.4], desc: '水压试验装置：1.5 倍工作压力保压检漏——紧固质量的最终验收手段。' },
  { key: 'gasketbox', name: '垫片备件箱', anchor: [-6.4, 1.2, 1.6], desc: '三种垫片备件：橡胶（低温水）/石棉（中温蒸汽）/金属缠绕（高温高压）——按工况选型。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模（法兰连接工位） ============================== */

const machine = new THREE.Group();
let flangeAGroup, flangeBGroup, gasketMesh, boltMeshes = [], boltNuts = [];
let leakDrops = [], leakInst = null;
let torqueWrench;

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(40, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -4; i <= 4; i++) {
    lines.push([box(0.04, 0.01, 18), i * 2.6, 0.02, 0]);
    lines.push([box(22, 0.01, 0.04), 0, 0.02, i * 2.0]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.32 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}

/* 作业平台 */
function skirtBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(box(16.5, 1.1, 7.5), CM.plate(), { p: [0, 0.55, 0.2], cast: true, recv: true }));
  g.add(bakedMesh([
    [box(16.7, 0.12, 7.7), 0, 1.16, 0.2],
  ], CM.steelDark()));
  machine.add(g);
}

/* 法兰盘通用（盘体+螺栓孔耳+水线密封面） */
function mkFlange(cx, tilt) {
  const f = new THREE.Group();
  const disc = mesh(cyl(1.35, 1.35, 0.26, 40), CM.flange(), { r: [0, 0, Math.PI / 2], cast: true });
  f.add(disc);
  // 水线密封面（同心凹槽暗示）
  f.add(mesh(cyl(1.02, 1.02, 0.28, 40, true), CM.steelDark(), { r: [0, 0, Math.PI / 2] }));
  f.add(mesh(cyl(0.72, 0.72, 0.3, 32, true), CM.flange(), { r: [0, 0, Math.PI / 2] }));
  // 8 螺栓孔耳（孔位暗示）
  const holes = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    holes.push([cyl(0.13, 0.13, 0.3, 12), 0, Math.sin(a) * 1.12, Math.cos(a) * 1.12, Math.PI / 2, 0, 0]);
  }
  f.add(bakedMesh(holes, CM.plate()));
  f.position.set(cx, 3.6, -0.4);
  f.rotation.z = tilt || 0;
  return f;
}

/* 管道 A/B + 法兰对 + 垫片 + 螺栓组 + 支架 */
function pipeBuild() {
  // 管道 A（左）与 B（右）
  const pa = partGroup(machine, 'vessel');
  pa.add(mesh(cyl(0.62, 0.62, 4.6, 28), CM.steel(), { p: [-4.5, 3.6, -0.4], r: [0, 0, Math.PI / 2], cast: true }));
  const pb = partGroup(machine, 'hotline');
  pb.add(mesh(cyl(0.62, 0.62, 4.6, 28), CM.steel(), { p: [4.5, 3.6, -0.4], r: [0, 0, Math.PI / 2], cast: true }));

  // 法兰 A（固定）与 B（活动，可翘曲）
  flangeAGroup = mkFlange(-2.15, 0);
  flangeAGroup.name = 'part-flangeA';
  machine.add(flangeAGroup);
  flangeBGroup = mkFlange(2.15, 0);
  flangeBGroup.name = 'part-flangeB';
  machine.add(flangeBGroup);

  // 垫片（材质随选型换）
  gasketMesh = mesh(cyl(1.06, 1.06, 0.06, 40), CM.gasketSpi(), { p: [0, 3.6, -0.4], r: [0, 0, Math.PI / 2] });
  gasketMesh.name = 'part-gasket';
  machine.add(gasketMesh);

  // 螺栓组 ×8（杆+双螺母），编号 1~8 星形
  const bg = partGroup(machine, 'bolt');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const by = 3.6 + Math.sin(a) * 1.12;
    const bz = -0.4 + Math.cos(a) * 1.12;
    const rod = mesh(cyl(0.085, 0.085, 0.86, 12), CM.steel(), { p: [0, by, bz], r: [Math.PI / 2, 0, 0], cast: true });
    rod.name = 'bolt-rod';
    const nutL = mesh(cyl(0.14, 0.14, 0.14, 6), CM.steelDark(), { p: [0, by, bz - 0.43], r: [Math.PI / 2, 0, 0] });
    const nutR = mesh(cyl(0.14, 0.14, 0.14, 6), CM.steelDark(), { p: [0, by, bz + 0.43], r: [Math.PI / 2, 0, 0] });
    nutR.name = 'bolt-nut-' + (i + 1);
    bg.add(rod, nutL, nutR);
    boltMeshes.push(rod);
    boltNuts.push(nutR);
  }
  machine.add(bg);

  // 支架 ×2
  const sp = partGroup(machine, 'support');
  sp.add(bakedMesh([
    [box(0.5, 1.3, 0.5), -4.2, 2.35, -0.4],
    [box(0.5, 1.3, 0.5), 4.2, 2.35, -0.4],
    [box(0.8, 0.16, 0.8), -4.2, 2.98, -0.4],
    [box(0.8, 0.16, 0.8), 4.2, 2.98, -0.4],
    [box(1.6, 0.14, 1.6), -4.2, 1.66, -0.4],
    [box(1.6, 0.14, 1.6), 4.2, 1.66, -0.4],
  ], CM.steelDark()));
  machine.add(sp);

  // 力矩扳手（工作台左侧）
  const tw = partGroup(machine, 'torquewrench');
  tw.add(mesh(box(2.6, 0.14, 0.22), CM.steel(), { p: [-5.0, 1.28, 1.5], r: [0, 0.35, 0], cast: true }));
  tw.add(mesh(box(0.5, 0.3, 0.3), CM.motor(), { p: [-6.2, 1.32, 1.95], r: [0, 0.35, 0] }));
  tw.add(mesh(cyl(0.09, 0.09, 0.5, 12), CM.handle(), { p: [-3.9, 1.4, 1.05], r: [1.2, 0.35, 0] }));
  tw.add(mesh(cyl(0.05, 0.05, 0.16, 10), CM.brass(), { p: [-5.6, 1.36, 1.68], r: [0, 0.35, 0] }));
  machine.add(tw);

  // 垫片备件箱（三种垫片样品）
  const gb = partGroup(machine, 'gasketbox');
  gb.add(mesh(box(1.7, 0.5, 1.0), CM.plate(), { p: [-6.4, 1.31, 1.6], cast: true }));
  gb.add(bakedMesh([
    [cyl(0.32, 0.32, 0.05, 28), -6.85, 1.6, 1.6],
    [cyl(0.32, 0.32, 0.05, 28), -6.4, 1.62, 1.6],
    [cyl(0.32, 0.32, 0.05, 28), -5.95, 1.6, 1.6],
  ], CM.gasketRub()));
  machine.add(gb);
}

/* 试压泵+压力表（右前） */
function testpumpBuild() {
  const pg = partGroup(machine, 'panel');
  pg.add(mesh(box(1.5, 0.7, 0.9), CM.motor(), { p: [4.4, 1.51, 1.4], cast: true }));
  pg.add(mesh(cyl(0.5, 0.5, 0.18, 28), CM.gauge ? CM.gauge() : CM.steel(), { p: [4.4, 2.1, 1.4], r: [Math.PI / 2 - 0.3, 0, 0], cast: true }));
  pg.add(mesh(cyl(0.4, 0.4, 0.05, 28), stdMat(0xf0efe6, 0.4, 0.05), { p: [4.4, 2.14, 1.56], r: [Math.PI / 2 - 0.3, 0, 0] }));
  pg.add(mesh(cyl(0.1, 0.1, 1.4, 12), CM.pipe(), { p: [3.6, 2.2, 0.4], r: [0.4, 0, 0.6] }));
  machine.add(pg);
}

/* 泄漏粒子（试压失败时从法兰缝隙喷出） */
function leakBuild() {
  leakInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), CM.leak(), 40);
  leakInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  leakInst.frustumCulled = false;
  scene.add(leakInst);
  for (let i = 0; i < 40; i++) {
    leakDrops.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 1 });
  }
}


/* ============================== 工况模拟（放热反应简化模型） ============================== */

const state = {
  alarm: null,
  seqWrongDemo: false,     // 错序演示动画开关
  demoT: 0,                // 演示动画相位
  tightK: 0,               // 紧固进度 0..1（视觉：间隙闭合/螺栓拧入）
  warped: false,           // 法兰翘曲态
  leaking: false,          // 泄漏态
  tightDone: false,        // 紧固完成（排序全流程后置位）
  tested: false,           // 已试压
  sort: { progress: 0, done: false, lastWrong: null, msg: '按「准备检查→装垫片→对齐穿螺栓→对角初紧→星形终紧→水压试验」顺序点选紧固步骤' },
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

/* 密封判定（教学模型）：
   力矩 140~170 N·m 且垫片匹配工况（金属缠绕/石棉）→ 密封合格；
   力矩不足（<140）→ 面压不够渗漏；力矩过大（>170）+ 橡胶/石棉 → 垫片压溃泄漏；
   橡胶垫 + 蒸汽工况（90°C+）→ 垫片老化失效泄漏；错序紧固 → 法兰翘曲张口泄漏 */
function gasketOk() { return P.gasket === 'spiral' || P.gasket === 'asbestos'; }
function torqueOk() { return P.torque >= 140 && P.torque <= 170; }
function sealOk() { return gasketOk() && torqueOk(); }

function stepSim(dt) {
  // 错序演示动画推进
  if (state.seqWrongDemo) {
    state.demoT += dt;
    const k = THREE.MathUtils.clamp(state.demoT / 3.2, 0, 1);
    state.tightK = k * 0.9;
    // 错序：一侧先压死 → 法兰倾斜+对侧张口
    const tilt = k * 0.045;
    flangeBGroup.rotation.z = tilt;
    flangeBGroup.position.y = 3.6 + k * 0.06;
    state.warped = k > 0.7;
    if (k > 0.7 && !state.leaking) {
      state.leaking = true;
      setAlarm('法兰应力不均翘曲！错序紧固让一侧压死、对侧张口——水压试验必漏，须重新按星形顺序紧固');
    }
    if (k >= 1) { state.seqWrongDemo = false; }
  }
  // 正确紧固动画（排序步骤推进时 tightK 由 sortPick 设置目标）
  if (!state.seqWrongDemo && state.tightK < state.tightTarget) {
    state.tightK = Math.min(state.tightTarget, state.tightK + dt * 0.5);
    // 均匀闭合：法兰 B 微移靠拢
    flangeBGroup.position.x = 2.15 - state.tightK * 0.16;
    flangeBGroup.rotation.z = 0;
    flangeBGroup.position.y = 3.6;
    if (state.tightK >= state.tightTarget - 0.001 && state.tightTarget >= 1) {
      state.warped = false;
    }
  }
  // 螺母拧入视觉（随 tightK）
  boltNuts.forEach((n, i) => {
    const zz = -0.4 + Math.cos((i / 8) * Math.PI * 2 + Math.PI / 8) * 1.12;
    n.position.z = zz - 0.43 + state.tightK * 0.12 * ((i % 2) ? 1 : 0.6);
  });
  // 泄漏粒子
  stepLeak(dt);
}
/* 泄漏粒子（水压试验失败时从垫片缝隙喷出） */
function stepLeak(dt) {
  if (!leakInst) return;
  const dummy = new THREE.Object3D();
  let k = 0;
  const on = state.leaking;
  for (const d of leakDrops) {
    if (on) {
      if (d.t >= 1) {
        d.t = 0;
        const a = rndSeed % (Math.PI * 2);
        d.x = Math.sin(a) * 0.35;
        d.z = -0.4 + Math.cos(a) * 0.35;
        d.y = 3.6 + Math.cos(a) * 0.35;
        d.vx = Math.sin(a) * (0.8 + rndSeed % 0.6);
        d.vy = 0.4;
        d.vz = Math.cos(a) * (0.8 + rndSeed % 0.5);
      }
      d.t += dt * 1.4;
      d.vy -= dt * 1.6;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.t >= 1) { d.x = 0; d.y = -50; }
      dummy.position.set(d.x, d.y, d.z);
      dummy.scale.setScalar(Math.max(0.4, 1.2 - d.t));
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    leakInst.setMatrixAt(k++, dummy.matrix);
  }
  leakInst.instanceMatrix.needsUpdate = true;
}
let rndSeed = 20261121;

/* 评价卡 */
function showEval(kind, rows, note) {
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `<div class="ev-title">${kind}</div>` +
    rows.map(([k, v, bad]) => `<div class="ev-row"><span>${k}</span><b class="${bad ? 'ev-bad' : 'ev-good'}">${v}</b></div>`).join('') +
    `<div class="ev-note">${note}</div>`;
}

/* 操作动作 */
function setGasket(k) {
  P.gasket = k;
  gasketMesh.material = k === 'rubber' ? CM.gasketRub() : k === 'asbestos' ? CM.gasketAsb() : CM.gasketSpi();
  toast(k === 'rubber' ? '橡胶垫片：适合常温/低温水线，不耐蒸汽高温' : k === 'asbestos' ? '石棉垫片：耐中温蒸汽，忌受力不均压溃' : '金属缠绕垫片：耐高温高压，蒸汽管线首选', 'ok', 3600);
}
function hydroTest() {
  if (!state.tightDone) {
    setAlarm('紧固未完成（排序练习未通过），不能水压试验——先完成星形紧固全流程');
    state.leaking = true;
    return;
  }
  state.tested = true;
  if (sealOk()) {
    state.leaking = false;
    clearAlarm();
    showEval('水压试验验收', [
      ['垫片类型', { rubber: '橡胶', asbestos: '石棉', spiral: '金属缠绕' }[P.gasket], !gasketOk()],
      ['紧固力矩', `${P.torque} N·m`, !torqueOk()],
      ['保压 10 min', '压降 0 bar', false],
      ['判定', '密封合格', false],
    ], '✓ 保压无泄漏——垫片选型匹配、力矩达标、星形紧固到位，可交付投用。');
    toast('水压试验通过：保压无泄漏，密封合格', 'ok', 4200);
  } else {
    state.leaking = true;
    const why = !gasketOk() ? `橡胶垫不耐蒸汽工况（90°C 会加速老化失效）` : (P.torque < 140 ? `力矩 ${P.torque} N·m 不足，面压不够渗漏` : `力矩 ${P.torque} N·m 过大，垫片压溃失效`);
    showEval('水压试验验收', [
      ['垫片类型', { rubber: '橡胶', asbestos: '石棉', spiral: '金属缠绕' }[P.gasket], !gasketOk()],
      ['紧固力矩', `${P.torque} N·m`, !torqueOk()],
      ['保压 10 min', '压降超标', true],
      ['判定', '泄漏不合格', true],
    ], `✗ ${why}——更换垫片/重调力矩后按星形顺序重新紧固再试压。`);
    setAlarm(`水压试验泄漏！${why}——观察法兰缝隙泄漏粒子`);
  }
}
/* 错序紧固演示动画（双向断言的「错向」） */
function wrongSeqDemo() {
  state.seqWrongDemo = true;
  state.demoT = 0;
  state.tightTarget = 0;
  state.tightDone = false;
  toast('错序演示：按相邻顺序（1→2→3→4）紧固——观察法兰翘曲', 'warn', 3600);
}

/* ============================== 排序练习 ============================== */

function sortPick(key) {
  const s = state.sort;
  const next = SORT_STEPS[s.progress];
  if (!next) return;
  if (key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${next.name} 完成（${s.progress}/${SORT_STEPS.length}）`;
    if (key === 'check') toast('密封面/垫片/螺栓规格检查完成', 'ok');
    if (key === 'gasket') { state.tightTarget = 0.12; toast('垫片已对中放入两密封面之间', 'ok'); }
    if (key === 'align') { state.tightTarget = 0.25; toast('两法兰对齐，8 根螺栓穿入手带初扣', 'ok'); }
    if (key === 'snug') { state.tightTarget = 0.55; toast('对角初紧完成：30% 力矩预紧，间隙均匀收敛', 'ok'); }
    if (key === 'torque') { state.tightTarget = 1.0; state.tightDone = true; toast('星形终紧完成：100% 力矩 2~3 遍，法兰均匀贴合', 'ok', 3600); }
    if (key === 'test') { hydroTest(); }
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      s.msg = sealOk() ? '✓ 紧固全流程正确：水压试验合格，可交付' : '✓ 流程正确，但力矩/垫片不匹配——回第 5 章调参后重新试压';
      toast('紧固全流程正确：准备 → 垫片 → 对齐 → 初紧 → 星形终紧 → 试压', 'ok', 4200);
    } else {
      toast(`${next.name} 完成`, 'ok', 2200);
    }
  } else {
    s.lastWrong = key;
    const w = SORT_STEPS.find((x) => x.key === key);
    s.msg = `✗ 顺序错误：${w ? w.name : key} 不能放在第 ${s.progress + 1} 步——${w ? w.reason : ''}。当前应做：${next.name}`;
    toast('✗ ' + s.msg, 'warn', 4200);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort = { progress: 0, done: false, lastWrong: null, msg: '按「准备检查→装垫片→对齐穿螺栓→对角初紧→星形终紧→水压试验」顺序点选紧固步骤' };
  state.tightK = 0; state.tightTarget = 0; state.tightDone = false;
  state.leaking = false; state.warped = false; state.tested = false;
  flangeBGroup.rotation.z = 0; flangeBGroup.position.y = 3.6; flangeBGroup.position.x = 2.15;
  refreshSortUI();
}
function refreshSortUI() {
  const boxEl = $('gjSort');
  if (!boxEl) return;
  const s = state.sort;
  boxEl.querySelectorAll('.sort-step').forEach((b) => {
    const idx = SORT_STEPS.findIndex((x) => x.key === b.dataset.key);
    b.classList.toggle('done', idx < s.progress);
  });
  const msgEl = boxEl.querySelector('.sort-msg');
  if (msgEl) {
    msgEl.textContent = s.msg;
    msgEl.className = 'sort-msg' + (s.lastWrong ? ' bad' : (s.progress > 0 ? ' good' : ''));
  }
  const cnt = boxEl.querySelector('.sort-head b');
  if (cnt) cnt.textContent = `${s.progress}/${SORT_STEPS.length}`;
}
function shuffledDisplay() {
  let seed = 20261121;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = SORT_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  return arr;
}
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `法兰紧固顺序排序练习 <b>${state.sort.progress}/${SORT_STEPS.length}</b>`));
  const steps = el('div', 'sort-steps');
  for (const key of shuffledDisplay()) {
    const st = SORT_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', st.name);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const s = state.sort;
      const isNext = SORT_STEPS[s.progress] && SORT_STEPS[s.progress].key === key;
      sortPick(key);
      if (!isNext) {
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      }
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg' + (state.sort.lastWrong ? ' bad' : ''), state.sort.msg));
  return wrap;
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
  front: { pos: [9, 7, 15], tgt: [0, 3.4, -0.3] },
  side: { pos: [17, 6, 6], tgt: [0, 3.6, -0.4] },
  left: { pos: [-18, 7, 6], tgt: [-3, 3.6, -0.4] },
  right: { pos: [18, 7, 6], tgt: [3, 3.6, -0.4] },
  top: { pos: [0, 22, 0.02], tgt: [0, 3.6, -0.4] },
  near: { pos: [2.6, 5.2, 4.6], tgt: [0, 3.6, -0.4] },
  far: { pos: [8, 12, 32], tgt: [0, 3.6, 0] },
  'head-near': { pos: [2.6, 5.2, 3.4], tgt: [0, 3.6, -0.4] },
  'agitator-near': { pos: [2.2, 5.0, 3.2], tgt: [0, 3.6, -0.4] },
  'valve-near': { pos: [6.0, 2.8, 5.0], tgt: [4.4, 1.9, 1.4] },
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
  { q: '法兰螺栓紧固的正确顺序是？', opts: ['按 1→2→3→4 相邻顺序依次拧紧', '星形对角顺序（1→对侧→旋转 90°→…）分遍递增', '随便拧，拧到位就行', '只拧上面四个'], correct: 1, why: '对角星形紧固让垫片受压均匀收敛；相邻顺序会让一侧先压死、对侧张口——法兰翘曲应力不均（本页第 4 章错序演示可复现）。' },
  { q: '蒸汽管线（90°C）应选哪种垫片？', opts: ['橡胶垫', '石棉垫或金属缠绕垫', '纸垫', '越薄越好'], correct: 1, why: '橡胶垫在蒸汽高温下加速老化失效——耐温选型：橡胶垫用于常温/低温水线，石棉耐中温蒸汽，金属缠绕耐高温高压（本页第 5 章选型联动）。' },
  { q: '为什么紧固要分「初紧 30% → 终紧 100%」两遍？', opts: ['让垫片应力均匀逐渐建立，防压溃与张口', '省力气', '螺栓要多转才结实', '没有道理，直接拧到位更快'], correct: 0, why: '一次上终紧力矩，先接触侧被压溃而悬空侧还张着——初紧让垫片预压均匀，终紧再全面达标（本页排序练习第 4/5 步）。' },
  { q: '紧固力矩不足（小于规定值）的后果是？', opts: ['垫片面压不够，试压渗漏', '螺栓更耐用', '法兰更平', '没有影响'], correct: 0, why: '垫片靠螺栓预紧力压紧变形密封：力矩不足面压不够——水压试验保不住压，运行中渗漏（本页力矩滑块拉低后试压可复现）。' },
  { q: '水压试验的目的是？', opts: ['紧固质量的最终验收：保压检漏', '清洗管道', '给管道加热', '看看水压表好不好'], correct: 0, why: '1.5 倍工作压力保压检漏是法兰连接验收的底线——紧固缺陷（错序/力矩错/垫片错）在试压中现形（本页第 5 章试压按钮）。' },
  { q: '两法兰密封面之间漏装垫片就紧固，后果是？', opts: ['金属对金属硬碰硬，密封面损伤且必然泄漏', '密封更好', '省一个垫片钱', '更耐高压'], correct: 0, why: '垫片补偿两密封面的微观不平：没有垫片金属面直接贴合，微观沟槽就是泄漏通道，且紧固会压伤密封面水线。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '开车/联锁/异常处置三关都过了，可以在仿真系统上练整车操作。' : '回看第 2/3/5/6 章，重点复习开车顺序与联锁保护。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  Object.assign(P, { torque: 150, gasket: 'spiral' });
  Object.assign(state, { seqWrongDemo: false, demoT: 0, tightK: 0, tightTarget: 0, warped: false, leaking: false, tightDone: false, tested: false });
  gasketMesh.material = CM.gasketSpi();
  flangeBGroup.rotation.z = 0; flangeBGroup.position.y = 3.6; flangeBGroup.position.x = 2.15;
  sortReset();
  closeQuiz();
  toast('已重置：法兰复位/垫片恢复金属缠绕/排序练习复位', 'ok');
}

/* ============================== 章节（7 章·法兰连接情境） ============================== */

CHAPTERS.push({
  title: '法兰连接结构与部件',
  cam: { pos: [9, 7, 15], tgt: [0, 3.4, -0.3] },
  lesson: `<p>工艺管道安装：两段蒸汽管线经<b>法兰对</b>连接——法兰 A/B 夹紧中间的<b>垫片</b>，8 根<b>螺栓</b>提供预紧力，密封靠垫片受压变形补齐密封面微观不平。</p>
<p>工位器件：<b>法兰对 + 垫片 + 螺栓组 ×8 + 力矩扳手 + 试压泵</b>。点击部件看名称与功能。</p>
<p class="hl">密封面（水线）磕碰划伤即报废修磨；垫片是第一道密封，螺栓力是它的来源。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角看法兰工位，点击部件看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看法兰对特写', () => { flyTo([2.6, 5.2, 3.2], [0, 3.6, -0.4]); setPicked('flangeA'); }));
  },
  hud(box) {
    const c = hudCard([
      ['工况', 'cs', 'PN1.6 蒸汽 90°C'],
      ['螺栓', 'bt', '8 × M20'],
      ['目标力矩', 'tq', '150 N·m'],
      ['试压标准', 'tp', '1.5 倍工作压力'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '垫片选型（按工况）',
  cam: { pos: [2.0, 5.0, 4.4], tgt: [0, 3.6, -0.4] },
  lesson: `<p>垫片是法兰密封的核心元件，按介质温度压力选型：</p>
<ul><li><b>橡胶垫</b>：常温/低温水线（不耐蒸汽高温，老化失效）</li>
<li><b>石棉垫</b>：中温蒸汽管线（耐温但忌受力不均压溃）</li>
<li><b>金属缠绕垫</b>：高温高压首选（本例 PN1.6 蒸汽 90°C 选它或石棉）</li></ul>
<p>切换垫片类型看 3D 材质变化；选型结果参与第 5 章水压试验判定。</p>
<p class="hl">橡胶垫用在蒸汽线是选型错误——耐温不匹配会加速老化失效泄漏。</p>`,
  mount(c) {
    const chips = mkChips([['rubber', '橡胶垫'], ['asbestos', '石棉垫'], ['spiral', '金属缠绕垫']], P.gasket, (k) => setGasket(k));
    c.append(chips);
    c.appendChild(mkHint('切到「橡胶垫」记住这个错误选型——第 5 章试压会现形'));
  },
  hud(box) {
    const c = hudCard([
      ['当前垫片', 'gk', { rubber: '橡胶', asbestos: '石棉', spiral: '金属缠绕' }[P.gasket]],
      ['选型判定', 'ok', gasketOk() ? '匹配' : '不匹配'],
      ['介质温度', 'tm', '90°C 蒸汽'],
      ['工作压力', 'pr', 'PN1.6'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.gk.textContent = { rubber: '橡胶', asbestos: '石棉', spiral: '金属缠绕' }[P.gasket];
    c.ok.innerHTML = gasketOk() ? '<span class="ev-good">匹配</span>' : '<span class="ev-bad">不匹配</span>';
  },
});

CHAPTERS.push({
  title: '紧固流程排序练习',
  cam: { pos: [10, 10.5, 15], tgt: [0, 4.5, 0] },
  lesson: `<p>法兰紧固六步（对应标准「设备与管道安装·连接」工艺要求）：</p>
<ul><li><b>准备检查</b>：密封面无伤、垫片/螺栓规格符合</li>
<li><b>装垫片对中 → 对齐法兰穿螺栓</b>（手带初扣）</li>
<li><b>对角初紧 30% → 星形终紧 100%（2~3 遍）→ 水压试验</b></li></ul>
<p><span class="hl">排序练习</span>：步骤已打乱，按正确顺序点选，错序即时拦截并给原因；每步正确推进法兰闭合动画。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    c.appendChild(mkBtn('↺ 重排练习', () => sortReset()));
    c.appendChild(mkHint('先试试点「⑥ 水压试验」看拦截效果——再按正确顺序走一遍'));
  },
  enter() { refreshSortUI(); },
  hud(box) {
    const c = hudCard([
      ['紧固进度', 'pg', '0/6'],
      ['间隙闭合', 'tk', `${Math.round(Math.min(100, state.tightK * 100))} %`],
      ['力矩', 'tq', `${P.torque} N·m`],
      ['流程状态', 'st', state.sort.done ? '全流程正确' : '进行中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${state.sort.progress}/6`;
    c.tk.textContent = `${Math.round(Math.min(100, state.tightK * 100))} %`;
    c.tq.textContent = `${P.torque} N·m`;
    c.st.innerHTML = state.sort.done ? '<span class="ev-good">全流程正确</span>' : '进行中';
  },
});

CHAPTERS.push({
  title: '星形顺序与错序演示',
  cam: { pos: [2.0, 5.4, 4.6], tgt: [0, 3.6, -0.4] },
  lesson: `<p><b>星形对角顺序</b>（8 螺栓编号 1~8）：1→5（对侧）→3→7→2→6→4→8，每遍递增 30%→70%→100% 力矩。</p>
<p><b>错序后果</b>：按相邻顺序（1→2→3→4）紧固，先紧侧垫片被压死、对侧张口——<span class="hl">法兰翘曲应力不均，试压必漏</span>。</p>
<p class="hl">双向演示：点「错序紧固演示」看法兰翘曲+告警；再按排序练习走正确全流程恢复。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '点「错序紧固演示」看法兰翘曲动画；再回第 3 章走正确全流程恢复。');
    cap.id = 'gjWrongCap';
    c.append(cap);
    c.appendChild(mkWideBtn('⚠ 错序紧固演示（相邻顺序）', () => wrongSeqDemo(), true));
    c.appendChild(mkBtn('↺ 复位法兰', () => { state.seqWrongDemo = false; state.warped = false; state.leaking = false; state.tightK = 0; flangeBGroup.rotation.z = 0; flangeBGroup.position.y = 3.6; flangeBGroup.position.x = 2.15; clearAlarm(); cap.textContent = '已复位。'; }));
    c.appendChild(mkHint('翘曲识别：法兰 B 倾斜+上方张口——这是错序紧固的典型现场缺陷'));
  },
  hud(box) {
    const c = hudCard([
      ['演示状态', 'dm', state.seqWrongDemo ? '错序动画中' : '待机'],
      ['法兰状态', 'wp', state.warped ? '翘曲张口' : '平贴'],
      ['泄漏', 'lk', state.leaking ? '有' : '无'],
      ['紧固度', 'tk', `${Math.round(state.tightK * 100)}%`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dm.textContent = state.seqWrongDemo ? '错序动画中' : '待机';
    c.wp.innerHTML = state.warped ? '<span class="ev-bad">翘曲张口</span>' : '<span class="ev-good">平贴</span>';
    c.lk.innerHTML = state.leaking ? '<span class="ev-bad">泄漏</span>' : '无';
    c.tk.textContent = `${Math.round(state.tightK * 100)}%`;
  },
});

CHAPTERS.push({
  title: '力矩与垫片联动（试压判定）',
  cam: { pos: [2.4, 5.2, 4.8], tgt: [0, 3.5, -0.4] },
  lesson: `<p>密封质量 = <b>力矩 × 垫片选型</b>双因素：</p>
<ul><li><b>力矩 140~170 N·m</b>：不足面压不够渗漏；过大压溃垫片（橡胶/石棉最敏感）</li>
<li><b>垫片匹配</b>：金属缠绕/石棉耐蒸汽；橡胶垫 90°C 会老化失效</li></ul>
<p>拉力矩滑块 + 切垫片，点「水压试验」看判定与泄漏粒子：<span class="hl">双因素全对才合格</span>。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '紧固力矩', min: 80, max: 200, step: 10, value: P.torque, unit: ' N·m', onInput: (v) => { P.torque = v; } }));
    const chips = mkChips([['rubber', '橡胶垫'], ['asbestos', '石棉垫'], ['spiral', '金属缠绕垫']], P.gasket, (k) => setGasket(k));
    c.append(chips);
    c.appendChild(mkWideBtn('💧 水压试验（保压检漏）', () => hydroTest(), true));
    c.appendChild(mkHint('正确组合：力矩 140~170 + 金属缠绕/石棉。试试橡胶垫、力矩 100/200 的不同失败模式'));
  },
  hud(box) {
    const c = hudCard([
      ['力矩', 'tq', `${P.torque} N·m`],
      ['垫片', 'gk', { rubber: '橡胶', asbestos: '石棉', spiral: '金属缠绕' }[P.gasket]],
      ['力矩判定', 'tq2', torqueOk() ? '达标' : '不达标'],
      ['密封判定', 'sk', sealOk() ? '合格' : '不合格'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.tq.innerHTML = `${P.torque} N·m${torqueOk() ? '' : ' <span class="ev-bad">超区间</span>'}`;
    c.tq2.innerHTML = torqueOk() ? '<span class="ev-good">达标</span>' : '<span class="ev-bad">不达标</span>';
    c.sk.innerHTML = sealOk() ? '<span class="ev-good">合格</span>' : '<span class="ev-bad">不合格</span>';
  },
});

CHAPTERS.push({
  title: '水压试验与验收',
  cam: { pos: [6.4, 4.4, 9.0], tgt: [0.6, 3.2, 0] },
  lesson: `<p>水压试验是法兰连接验收的底线（1.5 倍工作压力保压检漏）：</p>
<ul><li>试验前：紧固全流程完成（排序练习达标）+ 力矩/垫片匹配</li>
<li>保压 10 min 压降为零 → 密封合格可交付；渗漏 → 泄漏粒子现形，返查紧固</li>
<li>验收记录：垫片类型、力矩值、保压结果三项齐全</li></ul>
<p class="hl">先完成第 3 章排序练习，试压按钮才会放行——流程不到不许试压。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('💧 水压试验（保压检漏）', () => hydroTest(), true));
    c.appendChild(mkBtn('看试压泵特写', () => { flyTo([5.6, 2.8, 4.2], [4.4, 1.9, 1.4]); setPicked('panel'); }));
    c.appendChild(mkHint('验收三项记录：垫片类型 / 力矩值 / 保压结果'));
  },
  hud(box) {
    const c = hudCard([
      ['紧固完成', 'td', state.tightDone ? '是' : '否'],
      ['已试压', 'ts', state.tested ? '是' : '否'],
      ['泄漏', 'lk', state.leaking ? '有' : '无'],
      ['验收', 'ac', state.tested ? (state.leaking ? '不合格' : '合格') : '未进行'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.td.innerHTML = state.tightDone ? '<span class="ev-good">是</span>' : '否';
    c.ts.textContent = state.tested ? '是' : '否';
    c.lk.innerHTML = state.leaking ? '<span class="ev-bad">有泄漏</span>' : '无';
    c.ac.innerHTML = state.tested ? (state.leaking ? '<span class="ev-bad">不合格</span>' : '<span class="ev-good">合格</span>') : '未进行';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-8, 12, 24], tgt: [0, 3.6, 0] },
  lesson: `<p>管道安装工安全十条（对应标准基本要求·安全生产知识）：</p>
<div class="gj-safe">
<div>作业平台/tools 摆放稳固，防高空坠落</div>
<div>紧固时身体避开扳手回弹方向</div>
<div>法兰内侧对接前<b>确认管线无压</b>、已置换</div>
<div>垫片选型<b>按介质温度压力</b>核对规格</div>
<div>螺栓紧固<b>星形对角、分遍递增</b></div>
<div>力矩扳手<b>设定值复核</b>，用后归零</div>
<div>水压试验<b>升压缓慢</b>，人员避开法兰正面</div>
<div>发现渗漏<b>泄压后处理</b>，严禁带压紧固</div>
<div>管道同轴度复核，防别劲受力</div>
<div>完工清点工具，工完料尽场地清</div>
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

/* （超温实验已由水压试验取代） */

/* ============================== 顶栏工具与快捷键 ============================== */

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
    const key = 'edulab-gjfj-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'head-near', 'agitator-near', 'valve-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { // 紧固章起有进度
      state.tightK = 0.55; state.tightTarget = 0.55;
    }
    if (i === 3) { state.tightK = 0.9; state.tightTarget = 0.9; state.warped = true; }  // 错序章：翘曲态
    if (i === 4) { state.tightK = 1.0; state.tightTarget = 1.0; state.tightDone = true; P.torque = 200; } // 力矩章：过大态
    if (i === 5) { state.tightDone = true; state.tested = true; state.leaking = true; } // 试压章：泄漏态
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
  stepSim(dt);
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

window.__gjFlangeJoint = {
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
  setGasket,
  hydroTest,
  wrongSeqDemo,
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((x) => x.key),
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      torque: P.torque,
      gasket: P.gasket,
      gasketOk: gasketOk(),
      torqueOk: torqueOk(),
      sealOk: sealOk(),
      tightK: +state.tightK.toFixed(2),
      tightDone: state.tightDone,
      tested: state.tested,
      leaking: state.leaking,
      warped: state.warped,
      seqWrongDemo: state.seqWrongDemo,
      alarm: state.alarm,
      sort: {
        progress: state.sort.progress,
        done: state.sort.done,
        lastWrong: state.sort.lastWrong,
        msg: state.sort.msg.slice(0, 60),
        next: SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].key : null,
      },
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  skirtBuild();
  pipeBuild();
  testpumpBuild();
  leakBuild();
  bindParts(machine);
  scene.add(machine);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjFlangeJoint.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-flange-joint] boot failed:', err);
}
window.addEventListener('resize', onResize);
