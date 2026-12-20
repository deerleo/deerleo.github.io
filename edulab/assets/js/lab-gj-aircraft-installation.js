/* EduLab · 工匠学院 lab-gj-aircraft-installation.js — 飞机系统安装调试三维互动实训（飞机系统安装调试工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（复用 GJ-61 reducer-assembly 装配骨架，场景为客舱段剖面重建）。
   培训依据：《飞机系统安装调试工国家职业技能标准》（2025 年版·试行）职业编码 6-23-03-02（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「电缆线束的捆扎、分线、敷设与防护」「管路安装间隙与接头
     （扩口接头/球形接头）」「管路耐压性、密封性」「安装完整性、协调性、密封性记录」层级，不编造条目号。
   教学核心：客舱段剖面（框环×4+桁条×8+蒙皮弧+地板+舷窗+管路×2+线束束）+ 座舱气压差/液压压力 → 结构载荷与
     管路压力读数联动（液压超限告警）+ 线束敷设路径分支（穿越高温区未加防护套 → 告警，双向）+
     紧固件力矩紧固流程 6 步排序（错序拦截，双向冒烟断言）。
   教学参数：座舱气压差 Δp 0~60 kPa（巡航 55）；液压系统压力 0~35 MPa（额定 21，超 28 告警）；
     力矩紧固流程：对角预紧 → 顺序紧固 → 力矩校验 → 防松标记 → 复检 → 记录（教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 飞机安装教学基准（教学口径）
const SPEC = {
  dpCruise: 55,        // 巡航座舱气压差 kPa
  hydNom: 21, hydMax: 28, // 液压额定/告警 MPa
  dpMin: 0, dpMax: 60,
  hydMin: 0, hydMax2: 35,
};

// 紧固件力矩紧固流程排序练习（正确顺序即数组顺序；错序 → 质量告警）
const SORT_STEPS = [
  { key: 'pre',    name: '① 对角预紧', reason: '不预紧直接拧到位会让结合面受力不均、蒙皮翘曲' },
  { key: 'seq',    name: '② 顺序紧固到位', reason: '未按对角/顺序分次紧固，个别螺栓过载而其余欠紧' },
  { key: 'torque', name: '③ 力矩校验', reason: '紧固后未用力矩扳手校验，无法确认达到规定力矩值' },
  { key: 'mark',   name: '④ 防松标记', reason: '漏画防松标记线，运行中螺栓松脱无法目检发现' },
  { key: 'recheck', name: '⑤ 复检', reason: '未复检即转入下道工序，漏装欠紧流入总装' },
  { key: 'record', name: '⑥ 记录', reason: '安装完整性、协调性须记录原始技术数据（标准要求），漏记不可追溯' },
];

const P = { dp: 0, hyd: 21, hotRoute: false }; // 座舱气压差 kPa / 液压压力 MPa / 线束走高温区未防护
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 客舱段剖面。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x131920, 48, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(14, 11, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.4;
  controls.maxDistance = 90;
  controls.target.set(0, 6.5, 0);

  const hemi = new THREE.HemisphereLight(0xe0eaf2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -28; keyLight.shadow.camera.right = 28;
  keyLight.shadow.camera.top = 26; keyLight.shadow.camera.bottom = -26;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 90;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 60, 50, 2);
  topl.position.set(0, 18, 8);
  scene.add(topl);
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
  const win = new THREE.Mesh(new THREE.PlaneGeometry(28, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(16, 14, 20); win.lookAt(0, 0, 0);
  env.add(win);
  const win2 = win.clone();
  win2.position.set(-22, 9, -14); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  cast: () => new THREE.MeshPhysicalMaterial({ color: 0x6f8a7c, roughness: 0.6, metalness: 0.15, clearcoat: 0.3, clearcoatRoughness: 0.35, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), // 箱体铸件（剖视 ghost，减淡便于读内部）
  castHi: () => new THREE.MeshPhysicalMaterial({ color: 0x7c9a8c, roughness: 0.5, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.28, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  steel: () => stdMat(0xb9bfc6, 0.3, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  pinion: () => stdMat(0xc7a24e, 0.34, 0.7),   // 主动齿轮（合金钢发黄）
  gearBig: () => stdMat(0x3e5a72, 0.5, 0.55),  // 从动齿轮（暗蓝降饱和）
  bearing: () => stdMat(0x9aa2ab, 0.28, 0.88),
  rubberSeal: () => stdMat(0x2c3238, 0.85, 0.05),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),   // 油标/放油塞黄铜件
  bench: () => stdMat(0x51575e, 0.72, 0.25),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  wood: () => stdMat(0x8a6a44, 0.7, 0.05),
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'frame', name: '机身框（环形框 ×4）', anchor: [-6, 12, 0], desc: '机身横向承力环：维持机身截面形状并与桁条/蒙皮连接——框与桁条交叉点用角片连接紧固。' },
  { key: 'stringer', name: '桁条（纵向 ×8）', anchor: [-3, 15, 2.6], desc: '纵向长桁：与蒙皮铆接承纵向载荷，与框正交构成机身网格骨架。' },
  { key: 'skin', name: '蒙皮（半透明剖视弧段）', anchor: [0, 13.5, -5.2], desc: '机身外壳蒙皮：与桁条/框铆接；剖视半透明呈现内部安装空间（真实为铝合金壁板铆接结构）。' },
  { key: 'floor', name: '客舱地板与滑轨', anchor: [0, 8.5, 2.2], desc: '客舱地板梁与座椅滑轨：地板下是系统安装密集区（管路/线束走线走廊）。' },
  { key: 'duct', name: '空调管路（扩口接头）', anchor: [-4, 9.6, -1.2], desc: '座舱空调供气管路：扩口接头形式，安装须检查间隙与接头紧密——耐压性、密封性试验后记录。' },
  { key: 'hydline', name: '液压管路', anchor: [2, 9.8, -2.2], desc: '液压系统管路：接头渗漏是隐患高发点——按压力等级做耐压密封检查并记录。' },
  { key: 'wire', name: '电缆线束', anchor: [-1, 10.8, 0.8], desc: '电缆线束捆扎、分线、敷设与防护（标准明确要求）：穿越高温区须加隔热防护套并留松弛量。' },
  { key: 'fastener', name: '紧固件组（螺栓/铆钉）', anchor: [3, 12, 3], desc: '框桁角片与蒙皮连接紧固件：力矩紧固流程六步闭环（本页第 6 章排序练习）。' },
  { key: 'seal', name: '密封条与舷窗', anchor: [4.5, 13.5, 2], desc: '舷窗密封条与窗框：座舱增压依赖密封完整性——密封性检查纳入安装记录。' },
  { key: 'gauge', name: '座舱气压/液压表', anchor: [-8, 11, 2.6], desc: '座舱气压差 Δp 与液压系统压力双表：参数联动与超限告警演示（本页第 2/4 章）。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 客舱段剖面建模 ============================== */

const machine = new THREE.Group();
let hydNeedle = null, cabinNeedle = null, wireHot = [], wireCold = [];
const EXPLODE = [];
let explodeK = 0, explodeTarget = 0;
const SPLIT_Y = 10;

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}
function registerExplode() {}
function applyExplode() { explodeK = explodeTarget; }

/* 客舱材质（独立表） */
const CME = {
  alu: () => stdMat(0xa9b4bd, 0.35, 0.55),
  aluDark: () => stdMat(0x6a7683, 0.45, 0.5),
  skinGhost: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb4c4, roughness: 0.3, metalness: 0.4, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }),
  floorM: () => stdMat(0x5b636d, 0.6, 0.2),
  duct: () => stdMat(0xc8ccd2, 0.4, 0.3),
  hyd: () => new THREE.MeshPhysicalMaterial({ color: 0x3d6a94, roughness: 0.35, metalness: 0.3 }),
  wireB: () => stdMat(0x2e343b, 0.85, 0.05),
  sleeve: () => new THREE.MeshPhysicalMaterial({ color: 0xd97a2a, roughness: 0.5, metalness: 0.1 }),
  seat: () => stdMat(0x3d5a72, 0.6, 0.15),
  gaugeFace: () => stdMat(0xe8eef4, 0.3, 0.05),
  red: () => stdMat(0xb8433a, 0.5, 0.25),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(44, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 机身框 ×4（环形） */
function frameBuild() {
  const g = partGroup(machine, 'frame');
  for (let i = 0; i < 4; i++) {
    const z = -6 + i * 4;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.42, 10, 36), CME.aluDark());
    ring.position.set(0, 9.4, z);
    g.add(ring);
  }
}

/* 桁条 ×8（纵向沿半圆） */
function stringerBuild() {
  const g = partGroup(machine, 'stringer');
  for (let i = 0; i < 8; i++) {
    const ang = Math.PI * (0.12 + 0.76 * (i / 7));
    const x = Math.cos(ang) * 7.2;
    const y = 9.4 + Math.sin(ang) * 7.2;
    const bar = mesh(box(0.32, 0.32, 12.6), CME.alu(), { p: [x, y, 0], r: [0, 0, ang - Math.PI / 2] });
    g.add(bar);
  }
}

/* 蒙皮弧段（半透明剖视，顶部开口） */
function skinBuild() {
  const g = partGroup(machine, 'skin');
  const dome = mesh(new THREE.SphereGeometry(7.4, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2.1), CME.skinGhost(), { p: [0, 9.4, 0] });
  dome.scale.set(1, 1, 18.4 / 14.8);
  g.add(dome);
}

/* 客舱地板 */
function floorPanelBuild() {
  const g = partGroup(machine, 'floor');
  g.add(mesh(box(13.6, 0.5, 18.2), CME.floorM(), { p: [0, 8.7, 0], cast: true }));
  g.add(bakedMesh([
    [box(13.6, 0.14, 0.5), 0, 9.05, -5],
    [box(13.6, 0.14, 0.5), 0, 9.05, 0],
    [box(13.6, 0.14, 0.5), 0, 9.05, 5],
  ], CME.aluDark()));
  // 座椅示意 ×2 排
  for (const x of [-3.4, 0, 3.4]) {
    g.add(mesh(box(2.2, 0.5, 2.0), CME.seat(), { p: [x, 9.3, 3.6], cast: true }));
    g.add(mesh(box(2.2, 1.8, 0.4), CME.seat(), { p: [x, 10.2, 4.6], r: [-0.15, 0, 0], cast: true }));
  }
}

/* 空调管路（扩口接头） */
function ductBuild() {
  const g = partGroup(machine, 'duct');
  g.add(mesh(cyl(0.7, 0.7, 15.6, 16), CME.duct(), { p: [-4, 9.6, 0.5], r: [Math.PI / 2, 0, 0], cast: true }));
  for (const z of [-4.5, 3.5]) g.add(mesh(cyl(0.85, 0.85, 0.6, 16), CME.aluDark(), { p: [-4, 9.6, z], r: [Math.PI / 2, 0, 0] })); // 扩口接头
  g.add(mesh(cyl(0.95, 0.95, 0.5, 16), CME.aluDark(), { p: [-4, 9.6, -7.6], r: [Math.PI / 2, 0, 0] }));
}

/* 液压管路 */
function hydBuild() {
  const g = partGroup(machine, 'hydline');
  g.add(mesh(cyl(0.45, 0.45, 15.6, 14), CME.hyd(), { p: [2, 9.8, -0.5], r: [Math.PI / 2, 0, 0], cast: true }));
  g.add(mesh(cyl(0.62, 0.62, 0.55, 14), CME.aluDark(), { p: [2, 9.8, -5.2], r: [Math.PI / 2, 0, 0] }));
}

/* 电缆线束（两组：常温区 + 高温区可选） */
function wireBuild() {
  const g = partGroup(machine, 'wire');
  const mk = (pts, mat) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    return mesh(new THREE.TubeGeometry(curve, 24, 0.22, 8, false), mat, {});
  };
  // 常温路径（地板下走廊）
  wireCold.push(mk([[-6.5, 9.1, 7.5], [-3, 9.2, 6.5], [1, 9.1, 5.5], [5, 9.2, 4.2], [6.5, 9.3, 2.5]], CME.wireB()));
  wireCold.push(mk([[-6, 9.0, 6.8], [-2.5, 9.05, 5.8], [1.5, 9.0, 4.8], [5.5, 9.1, 3.2]], CME.wireB()));
  for (const w of wireCold) g.add(w);
  // 高温区路径（靠近框加热段——须加防护套）
  const hot = mk([[-6.2, 9.4, -7.8], [-2.8, 10.6, -7.2], [0.6, 11.4, -6.6], [3.4, 11.0, -5.4], [5.8, 9.4, -4.2]], CME.wireB());
  wireHot.push(hot);
  g.add(hot);
}

/* 紧固件组（框桁交点角片+螺栓点） */
function fastenerBuild() {
  const g = partGroup(machine, 'fastener');
  const items = [];
  for (let i = 0; i < 4; i++) {
    const z = -6 + i * 4;
    for (let k = 0; k < 5; k++) {
      const ang = Math.PI * (0.25 + 0.125 * k);
      const x = Math.cos(ang) * 6.6;
      const y = 9.4 + Math.sin(ang) * 6.6;
      items.push([cyl(0.16, 0.16, 0.3, 8), x, y, z]);
    }
  }
  g.add(bakedMesh(items, CME.aluDark()));
}

/* 密封条与舷窗 */
function sealBuild() {
  const g = partGroup(machine, 'seal');
  for (let i = 0; i < 3; i++) {
    const z = -4.5 + i * 4.5;
    const ang = Math.PI * 0.62;
    const x = Math.cos(ang) * 7.05;
    const y = 9.4 + Math.sin(ang) * 7.05;
    const win = mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.35, 18), CME.gaugeFace(), { p: [x, y, z], r: [0, 0, ang - Math.PI / 2] });
    g.add(win);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.14, 8, 20), CME.aluDark());
    ring.position.set(x, y, z);
    ring.rotation.y = Math.PI / 2;
    ring.rotation.x = ang - Math.PI / 2;
    g.add(ring);
  }
}

/* 气压/液压双表 */
function gaugeBuild() {
  const g = partGroup(machine, 'gauge');
  g.add(bakedMesh([
    [box(3.6, 2.6, 0.3), 0, 0, 0],
    [cyl(1.0, 1.0, 0.16, 20), -0.95, 0.1, 0.22, Math.PI / 2.3, 0, 0],
    [cyl(1.0, 1.0, 0.16, 20), 0.95, 0.1, 0.22, Math.PI / 2.3, 0, 0],
  ], CME.aluDark()));
  cabinNeedle = mesh(box(0.08, 0.8, 0.05), CME.red(), { p: [-0.95, 0.4, 0.3], r: [0.5, 0, 0] });
  hydNeedle = mesh(box(0.08, 0.8, 0.05), CME.red(), { p: [0.95, 0.4, 0.3], r: [0.5, 0, 0] });
  cabinNeedle.material.userData.keepEmissive = true;
  hydNeedle.material.userData.keepEmissive = true;
  g.add(cabinNeedle);
  g.add(hydNeedle);
  g.position.set(-8, 12.4, 2.6);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与参数联动 ============================== */

const state = {
  alarm: null,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按力矩紧固流程依次点选步骤（对角预紧 → 顺序紧固 → 力矩校验 → 防松标记 → 复检 → 记录）' },
  running: false, runW: 0, cleaned: false, press: null,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 参数联动：座舱气压差 Δp → 框载荷读数；液压压力 → 管路压力读数（超 28 MPa 告警） */
function overHyd() { return P.hyd > SPEC.hydMax ? `液压超压告警：${P.hyd.toFixed(0)} MPa 超过告警值 ${SPEC.hydMax} MPa——检查调压阀与管路接头` : null; }

function applyParams() {
  const needleAng = (P.dp / SPEC.dpMax) * 2.2 - 0.9;
  cabinNeedle.rotation.z = -needleAng;
  const hydAng = (P.hyd / SPEC.hydMax2) * 2.2 - 0.9;
  hydNeedle.rotation.z = -hydAng;
  const bad = overHyd();
  if (bad) setAlarm(bad);
  else if (!state.sort.lastWrong) clearAlarm();
  hudRefresh();
}

/* 线束敷设路径分支（工单双向落点） */
function setHotRoute(b) {
  P.hotRoute = !!b;
  for (const w of wireHot) w.material = b ? CME.wireB() : CME.sleeve();
  if (b) setAlarm('敷设违规告警：线束穿越高温区未加隔热防护套——须按规范加套并留松弛量');
  else { clearAlarm(); toast('✓ 已加隔热防护套：高温区线束防护合规', 'ok', 3000); }
  hudRefresh();
}

function sortPick(key) {
  const s = state.sort;
  if (s.done) return;
  const next = SORT_STEPS[s.progress];
  if (next && key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${next.name} 完成（${s.progress}/${SORT_STEPS.length}）`;
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      clearAlarm();
      s.msg = '✓ 紧固流程闭环——完整性、协调性记录齐全，可转下道工序。';
    }
  } else {
    const wrong = SORT_STEPS.find((x) => x.key === key);
    s.lastWrong = key;
    s.msg = `✗ 顺序错误：${wrong ? wrong.name.replace(/^[①-⑥] /, '') : key} —— ${wrong ? wrong.reason : '此刻不能执行'}`;
    setAlarm(`质量告警：${s.msg.slice(7, 66)}`);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort.progress = 0;
  state.sort.done = false;
  state.sort.lastWrong = null;
  state.sort.msg = '按力矩紧固流程依次点选步骤（对角预紧 → 顺序紧固 → 力矩校验 → 防松标记 → 复检 → 记录）';
  refreshSortUI();
}
function refreshSortUI() {
  const cnt = $('gjSortCnt');
  if (cnt) cnt.textContent = `${state.sort.progress}/${SORT_STEPS.length}`;
  const box = $('gjSort');
  if (box) {
    const msg = box.querySelector('.sort-msg');
    if (msg) { msg.textContent = state.sort.msg.slice(0, 130); msg.classList.toggle('bad', !!state.sort.lastWrong); }
    [...box.querySelectorAll('.sort-step')].forEach((b) => {
      const idx = SORT_STEPS.findIndex((x) => x.key === b.dataset.key);
      b.classList.toggle('ok', idx < state.sort.progress);
      b.classList.toggle('next', !!(SORT_STEPS[state.sort.progress] && SORT_STEPS[state.sort.progress].key === b.dataset.key));
      b.disabled = idx < state.sort.progress;
    });
  }
}

/* 排序 UI */
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `力矩紧固流程排序练习 <b id="gjSortCnt">${state.sort.progress}/${SORT_STEPS.length}</b>`));
  let seed = 20261126;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = SORT_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  const steps = el('div', 'sort-steps');
  for (const key of arr) {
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
  wrap.appendChild(el('div', 'sort-msg' + (state.sort.lastWrong ? ' bad' : ''), state.sort.msg.slice(0, 130)));
  return wrap;
}

function checkHyd() {
  const bad = overHyd();
  showEval('管路耐压密封复核', [
    ['系统压力', `${P.hyd.toFixed(0)} MPa`, !!bad],
    ['额定压力', `${SPEC.hydNom} MPa`, false],
    ['接头状态', bad ? '渗漏风险 ⚠' : '无渗漏', !!bad],
    ['耐压记录', bad ? '未通过' : '通过并记录', !!bad],
  ], bad ? '液压超压——先排除调压阀故障，再做耐压性、密封性检查并记录。' : '管路压力在额定范围——耐压密封检查通过并记录。');
}

function stepSim(dt) {
  // 针杆微摆（活性感）
  if (cabinNeedle) cabinNeedle.rotation.z += Math.sin(performance.now() * 0.002) * dt * 0.02;
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepSim(dtv);
}

/* 兼容空转 */
function pressBearing() {}
function toggleRun() { state.running = !state.running; }
function markClean() { state.cleaned = true; }
function stepPress() {}
function stepExplode() {}
function toggleExplode() {}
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
  front: { pos: [16, 14, 26], tgt: [0, 10, 0] },
  side: { pos: [28, 13, 4], tgt: [0, 10, 0] },
  left: { pos: [-26, 14, 18], tgt: [-3, 10, 0] },
  right: { pos: [26, 14, 18], tgt: [3, 10, 0] },
  top: { pos: [0, 30, 8], tgt: [0, 8, 0] },
  near: { pos: [5, 12, 12], tgt: [0, 10, 0] },
  far: { pos: [26, 22, 36], tgt: [0, 9, 0] },
  'wire-near': { pos: [3, 11, 6], tgt: [-1, 10.4, 0.8] },
  'duct-near': { pos: [-1, 11, 6], tgt: [-4, 9.6, 0.5] },
  'gauge-near': { pos: [-14, 15, 9], tgt: [-8, 12.4, 2.6] },
  'skin-near': { pos: [4, 17, 10], tgt: [0, 13.5, -3] },
  'fast-near': { pos: [7, 14, 8], tgt: [3, 12, 3] },
  'seat-near': { pos: [4, 12, 10], tgt: [0, 9.5, 3.6] },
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
    const targets = [...rig.children, ...machine.children];
    const hits = raycaster.intersectObjects(targets, true);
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
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0);
      });
    }
  }
  pickedKey = key;
  const card = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20);
      });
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
  { q: '电缆线束穿越高温区时的规范做法是？', opts: ['直接敷设', '加隔热防护套并留松弛量', '加粗线径', '改走明面'], correct: 1, why: '标准明确「捆扎、分线、敷设电缆、线束的方法」与防护要求——高温区线束须加隔热防护套并留热胀松弛量（本页分支演示）。' },
  { q: '液压管路接头的常见形式是？', opts: ['焊接一体', '扩口接头和球形接头', '胶粘', '磁吸'], correct: 1, why: '标准明确管路采用「扩口接头和球形接头等形式」——安装须检查间隙与接头处紧密。' },
  { q: '管路系统安装后须做哪些试验并记录？', opts: ['只看外观', '耐压性、密封性试验并记录原始数据', '通电试一下', '称重'], correct: 1, why: '标准明确管路「耐压性、密封性」试验方法，安装「完整性、协调性、密封性」须记录原始技术数据。' },
  { q: '紧固件「防松标记」的作用是？', opts: ['美观标识', '运行中通过目检标记线错位发现螺栓松脱', '防锈', '计数'], correct: 1, why: '力矩校验后画防松标记线：标记错位即提示螺栓松动——漏画则松脱无法目检发现（本页排序第 4 步）。' },
  { q: '座舱气压差 Δp 增大时机身结构载荷如何变化？', opts: ['不变', '框与蒙皮承受的环向拉力增大', '变小', '只影响门窗'], correct: 1, why: '座舱增压使框与蒙皮承受环向拉力——巡航 Δp 约 55 kPa，安装质量直接关系增压安全。' },
  { q: '液压系统压力超过告警值（28 MPa）时首先应？', opts: ['继续观察', '排除调压阀故障并做耐压密封检查', '提高额定值', '不管它'], correct: 1, why: '超压先查调压阀故障，再对管路做耐压性、密封性检查——接头渗漏是液压系统隐患高发点（本页告警演示）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '清洗、压装、预紧、间隙、紧固、试运转六关都过了。' : '回看第 3/4/5/6 章，重点复习装配工艺要点。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* 评价卡 */
function showEval(kind, rows, note) {
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `<div class="ev-title">检查 · ${kind}</div>` +
    rows.map(([k, v, bad]) => `<div class="ev-row"><span>${k}</span><b class="${bad ? 'ev-bad' : 'ev-good'}">${v}</b></div>`).join('') +
    `<div class="ev-note">${note}</div>`;
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.dp = 0;
  P.hyd = 21;
  P.hotRoute = false;
  for (const w of wireHot) w.material = CME.wireB();
  state.running = false;
  state.runW = 0;
  state.cleaned = false;
  state.press = null;
  sortReset();
  applyParams();
}
CHAPTERS.push({
  title: '机身结构与安装环境',
  lesson: `<p>客舱段剖面呈现机身安装环境：<b>框</b>（横向环形承力）+<b>桁条</b>（纵向长桁）+<b>蒙皮</b>（半透明剖视）+<b>地板</b>（下部系统走线走廊）。飞机系统安装调试工在此空间内完成管路、电缆线束、设备的安装与调试。</p><p>标准要求安装记录「完整性、协调性、密封性」——每一项安装都有检查与数据记录。左侧点选部件查看功能说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['座舱气压差', 'dp'], ['液压压力', 'hyd'], ['线束防护', 'wire'], ['紧固流程', 'fs'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dp', `${P.dp.toFixed(0)} kPa`);
      hud.set('hyd', `${P.hyd.toFixed(0)} MPa`);
      hud.set('wire', P.hotRoute ? '未防护 ⚠' : '已加套 ✓');
      hud.set('fs', `${state.sort.progress}/${SORT_STEPS.length}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [16, 14, 26], tgt: [0, 10, 0] },
});
CHAPTERS.push({
  title: '座舱气压与液压参数联动',
  lesson: `<p>座舱增压使框与蒙皮承受环向拉力：<b>气压差 Δp 滑块</b>（0~60 kPa，巡航 55）驱动气压表针与结构载荷读数联动。<b>液压系统</b>额定 21 MPa：压力滑块升高超过 28 MPa 触发<b>超压告警</b>（调压阀故障情形）。</p><p>点「管路耐压密封复核」出检查卡——标准要求管路「耐压性、密封性」试验后记录原始数据。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '座舱气压差 Δp', min: SPEC.dpMin, max: SPEC.dpMax, step: 5, value: P.dp, unit: ' kPa', fmt: (v) => String(v), onInput: (v) => { P.dp = v; applyParams(); this._sync(); } }));
    c.appendChild(mkSlider({ label: '液压系统压力', min: SPEC.hydMin, max: SPEC.hydMax2, step: 1, value: P.hyd, unit: ' MPa', fmt: (v) => String(v), onInput: (v) => { P.hyd = v; applyParams(); this._sync(); } }));
    c.appendChild(mkWideBtn('管路耐压密封复核', () => checkHyd(), true));
    const hud = hudCard([
      ['Δp', 'dp'], ['液压', 'hyd'], ['告警', 'al'], ['框载荷', 'ld'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dp', `${P.dp.toFixed(0)} kPa`);
      hud.set('hyd', `${P.hyd.toFixed(0)} MPa`);
      hud.set('al', overHyd() ? '超压 ⚠' : '正常');
      hud.set('ld', `${(P.dp * 0.86).toFixed(0)}%（示意）`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-6, 13.5, 7], tgt: [-8, 12.4, 2.6] },
});
CHAPTERS.push({
  title: '管路安装（耐压与密封）',
  lesson: `<p>座舱空调供气管路采用<b>扩口接头</b>，液压管路接头形式含<b>扩口接头和球形接头</b>——安装须检查间隙与接头处紧密。管路支架间距与卡箍紧固防止振动磨穿。</p><p>安装完成后按压力等级做<b>耐压性、密封性</b>试验：保压期间压降超标即接头渗漏，须重新扩口并复验，原始数据记录归档。</p>`,
  mount(c) {
    const hud = hudCard([
      ['接头形式', 'jt'], ['卡箍', 'clamp'], ['保压压降', 'drop'], ['记录', 'rec'],
    ]);
    c.appendChild(hud.el);
    hud.set('jt', '扩口接头');
    hud.set('clamp', '间距合规');
    hud.set('drop', '合格范围内');
    hud.set('rec', '原始数据归档');
  },
  hud(c) { const h = hudCard([['管路', 'p'], ['试验', 't']]); c.appendChild(h.el); h.set('p', '空调+液压'); h.set('t', '耐压+密封'); return h; },
  cam: { pos: [-1, 11, 6], tgt: [-4, 9.6, 0.5] },
});
CHAPTERS.push({
  title: '电缆线束敷设（分支）',
  lesson: `<p>标准明确「能捆扎、分线、敷设电缆、线束」及其防护方法：<b>高温区</b>（框加热段/发动机引气区）线束必须<b>加隔热防护套</b>并留松弛量；敷设密集区域要防振动磨损。</p><p><b>分支演示</b>：切换「穿越高温区未防护」→ 敷设违规告警；切回「已加防护套」→ 合规确认。观察地板下常温走廊与后部高温区两条线束路径的材质差异。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '已加防护套'], ['hot', '穿越高温区未防护']], P.hotRoute ? 'hot' : 'ok', (k) => setHotRoute(k === 'hot')));
    const hud = hudCard([
      ['线束路径', 'rt'], ['高温区防护', 'sv'], ['松弛量', 'sl'], ['捆扎间距', 'bd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('rt', P.hotRoute ? '后部高温区' : '地板下走廊');
      hud.set('sv', P.hotRoute ? '未加套 ⚠' : '隔热套 ✓');
      hud.set('sl', '热胀余量已留');
      hud.set('bd', '300~400 mm');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3, 11, 6], tgt: [-1, 10.4, 0.8] },
});
CHAPTERS.push({
  title: '紧固件与力矩流程（排序练习）',
  lesson: `<p>框桁角片与蒙皮连接的紧固件实行<b>力矩紧固流程六步闭环</b>：<b>① 对角预紧 → ② 顺序紧固到位 → ③ 力矩校验 → ④ 防松标记 → ⑤ 复检 → ⑥ 记录</b>。跳步后果：结合面受力不均蒙皮翘曲、松脱无法目检、数据不可追溯。</p><p>下方排序练习按正确顺序点选，错序即时<b>质量告警</b>并说明原因——全部完成流程闭环。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    const hud = hudCard([
      ['流程进度', 'fp'], ['当前步', 'cur'], ['质量告警', 'al'], ['防松标记', 'mk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fp', `${state.sort.progress}/${SORT_STEPS.length}`);
      hud.set('cur', SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].name.replace(/^[①-⑥] /, '') : '已闭环');
      hud.set('al', state.sort.lastWrong ? '有（见提示）' : '无');
      hud.set('mk', state.sort.progress >= 4 ? '已画' : '未到');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [7, 14, 8], tgt: [3, 12, 3] },
});
CHAPTERS.push({
  title: '密封检查与安装记录',
  lesson: `<p><b>舷窗密封条</b>与窗框安装质量关系座舱增压安全：密封性检查纳入安装记录。全部安装项目按「完整性、协调性、密封性」三项核对并记录原始技术数据。</p><p>记录是飞机安装调试的职业底线——漏记即不可追溯。试验器上的双表（座舱气压差/液压）在增压与液压测试中同步读数。</p>`,
  mount(c) {
    const hud = hudCard([
      ['密封检查', 'seal'], ['完整性', 'int'], ['协调性', 'coord'], ['记录归档', 'rec'],
    ]);
    c.appendChild(hud.el);
    hud.set('seal', '窗框密封合格');
    hud.set('int', '项目齐全');
    hud.set('coord', '接口协调');
    hud.set('rec', '原始数据归档');
  },
  hud(c) { const h = hudCard([['记录', 'r'], ['密封', 's']]); c.appendChild(h.el); h.set('r', '三项核对'); h.set('s', '增压合格'); return h; },
  cam: { pos: [4, 17, 10], tgt: [0, 13.5, -3] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：高温区线束防护、管路接头形式、耐压密封试验、防松标记、座舱增压载荷与液压超压处置。六题全对，飞机系统安装的质量要点就算过关了。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [20, 17, 30], tgt: [0, 9, 0] },
});
function checkMesh() {
  checkHyd();
}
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
    const key = 'edulab-gjair-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'wire-near', 'duct-near', 'gauge-near', 'skin-near', 'fast-near', 'seat-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.hotRoute = true; for (const w of wireHot) w.material = CME.wireB(); }
    if (i === 5) { state.sort.progress = 4; }
    if (i === 1) { P.dp = 55; applyParams(); }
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
  stepSim(0.001);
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
  if (hudTimer > 0.25) { hudTimer = 0; hudRefresh(); }
  renderer.render(scene, camera);
}
function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjAircraft = {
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
  setParams(o) { Object.assign(P, o); applyParams(); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  setHotRoute,
  checkHyd,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      dp: P.dp,
      hyd: P.hyd,
      overHyd: !!overHyd(),
      hotRoute: P.hotRoute,
      alarm: state.alarm,
      sort: { progress: state.sort.progress, done: state.sort.done, lastWrong: state.sort.lastWrong, msg: state.sort.msg.slice(0, 60) },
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
  frameBuild();
  stringerBuild();
  skinBuild();
  floorPanelBuild();
  ductBuild();
  hydBuild();
  wireBuild();
  fastenerBuild();
  sealBuild();
  gaugeBuild();
  bindParts(machine);
  scene.add(machine);
  applyExplode();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjAircraft.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-aircraft-installation] boot failed:', err);
}
window.addEventListener('resize', onResize);
