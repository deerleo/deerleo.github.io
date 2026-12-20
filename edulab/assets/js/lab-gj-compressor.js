/* EduLab · 工匠学院 lab-gj-compressor.js — 螺杆空压机组三维互动实训（化工总控工方向·压缩空气站情境）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由间歇反应釜版复制改编（GJ-05 批）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人社厅发〔2019〕107 号）。
     依据引用口径：只标注标准名称与编码，不编造条目号；术语（阴阳转子/进气阀/加载卸载/
     油气分离/储气罐/安全阀/排气压力）与通用压缩空气站教材一致。
   教学核心：螺杆空压机组剖视（螺杆主机阴阳转子旋转+进气阀开闭+油气分离器+储气罐+安全阀）——
     用气量/排气压力设定双滑块 → 加卸载切换与储气罐压力动态联动（压力带控制）；
     超压分支（安全阀起跳排汽，双向断言：超压起跳/泄压回座）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 开车顺序排序练习（工单模板；正确顺序即数组顺序）

const P = { demand: 55, setP: 0.80 };  // 用气量 %（0~100）/ 排气压力设定 MPa（0.6~0.9）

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
  { key: 'vessel', name: '储气罐（受压容器）', anchor: [3.4, 5.2, 0.6], desc: '立式储气罐：缓冲压缩空气、稳定排气压力，并分离部分冷凝水——罐顶安全阀是超压最后防线。' },
  { key: 'jacket', name: '罐体加强箍', anchor: [-3.8, 4.6, 0.4], desc: '储气罐筒体加强箍与裙座支承：受压容器定期检验的重点部位。' },
  { key: 'agitator', name: '阴阳转子（螺杆主机）', anchor: [0, 3.6, 0.9], desc: '螺杆主机的核心：阳转子经同步齿轮带动阴转子反向旋转，齿槽容积缩小完成吸气-压缩-排气。' },
  { key: 'shaft', name: '转子轴系', anchor: [0, 7.4, 0.4], desc: '转子主轴与轴承：轴向力由平衡活塞抵消，轴承磨损会引发转子接触碰擦。' },
  { key: 'motor', name: '主机电机', anchor: [0, 10.6, 0], desc: '驱动阳转子旋转；加载/卸载时电流表读数差异明显（卸载空载电流约为加载的 60%）。' },
  { key: 'safetyvalve', name: '安全阀', anchor: [1.7, 10.9, 0.5], desc: '储气罐超压起跳泄放的安全附件。开车前的标准★技能：确认安全阀等附件处于备用状态。' },
  { key: 'thermowell', name: '排气温度计', anchor: [-3.9, 8.3, 1.2], desc: '排气温度检测：喷油螺杆机排气温度一般 70~100℃——超温提示油冷却器故障。' },
  { key: 'gauge', name: '压力表', anchor: [0, 11.4, 1.0], desc: '储气罐压力表：与压力控制器（加载/卸载设定）对照读数。' },
  { key: 'feedvalve', name: '进气阀（空气滤器入口）', anchor: [4.6, 10.2, -0.8], desc: '进气阀开=加载打气，关=卸载空转——加卸载切换就是进气阀的开闭控制。' },
  { key: 'drainvalve', name: '用气阀（管网出口）', anchor: [2.4, 0.6, 1.4], desc: '压缩空气外送管网接口：用气量是加卸载频率的第一影响因素。' },
  { key: 'reflux', name: '油气分离管线', anchor: [-2.6, 12.2, -0.8], desc: '含油压缩空气经管线送油气分离器——分离油回到主机循环。' },
  { key: 'condenser', name: '油气分离器', anchor: [-5.2, 12.0, -0.6], desc: '立式油气分离筒：过滤分离压缩空气中的润滑油，油回主机、洁净空气送储气罐。' },
];
const partByKey = {};
let rotorMale, rotorFemale, intakeValveMesh;
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模 ============================== */

const machine = new THREE.Group();
let agitatorGroup, safetyPlug, steamMeshes = [], liquidMesh, liquidTop, jacketMesh;
const bubbles = [];
let bubbleInst;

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

/* 裙座平台 */
function skirtBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(box(9.4, 1.1, 9.4), CM.plate(), { p: [0, 0.55, 0], cast: true, recv: true }));
  g.add(bakedMesh([
    [box(9.6, 0.12, 9.6), 0, 1.16, 0],
    [cyl(3.4, 3.4, 0.25, 40), 0, 1.3, 0],
  ], CM.steelDark()));
  machine.add(g);
}

/* 釜体（剖视 ghost：直段+上下碟形封头，LatheGeometry） */
function vesselBuild() {
  const g = partGroup(machine, 'vessel');
  const pts = [];
  // 主体直段 r3.2 y2..9，上封头收口，下封头收底
  pts.push(new THREE.Vector2(0.01, 1.6));
  pts.push(new THREE.Vector2(2.4, 1.7));
  pts.push(new THREE.Vector2(3.2, 2.6));
  pts.push(new THREE.Vector2(3.2, 8.6));
  pts.push(new THREE.Vector2(2.6, 9.5));
  pts.push(new THREE.Vector2(1.4, 10.0));
  pts.push(new THREE.Vector2(0.9, 10.1));
  const geo = new THREE.LatheGeometry(pts, 48);
  g.add(mesh(geo, CM.vessel()));
  // 剖口封边（半边轮廓亮线）
  g.add(bakedMesh([
    [cyl(3.26, 3.26, 0.14, 48), 0, 2.6, 0],
    [cyl(3.26, 3.26, 0.14, 48), 0, 8.6, 0],
    [cyl(1.0, 1.0, 0.12, 32), 0, 10.1, 0],
  ], CM.vesselEdge()));
  // 法兰
  g.add(mesh(cyl(2.9, 2.9, 0.3, 40), CM.flange(), { p: [0, 10.0, 0] }));
}

/* 夹套（下段外套 + 接管） */
function jacketBuild() {
  jacketMesh = partGroup(machine, 'jacket');
  jacketMesh.add(mesh(cyl(3.75, 3.75, 5.6, 48, true), CM.jacket(), { p: [0, 5.0, 0] }));
  jacketMesh.add(bakedMesh([
    [cyl(3.85, 3.85, 0.22, 48), 0, 2.3, 0],
    [cyl(3.85, 3.85, 0.22, 48), 0, 7.7, 0],
    [cyl(0.16, 0.16, 1.2, 12), 3.6, 2.1, 0, 0, 0, Math.PI / 2],  // 冷却水进口
    [cyl(0.16, 0.16, 1.2, 12), -3.6, 7.4, 0, 0, 0, -Math.PI / 2], // 冷却水出口
  ], CM.steelDark()));
}

/* 液相（液面随进料/出料变化，色随转化率变化） */
function liquidBuild() {
  liquidMesh = mesh(cyl(3.05, 3.05, 1, 48), CM.liquid(), { p: [0, 2.6, 0] });
  liquidTop = mesh(cyl(3.05, 3.05, 0.1, 48), new THREE.MeshStandardMaterial({ color: 0x7cc290, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.9 }), { p: [0, 3.1, 0] });
  liquidMesh.visible = false;   // 储气罐无液相（冷凝水微可见略）
  liquidTop.visible = false;
  machine.add(liquidMesh, liquidTop);
}

/* 搅拌（电机+轴+涡轮桨，旋转） */
function agitatorBuild() {
  const motor = partGroup(machine, 'motor');
  motor.add(mesh(cyl(0.9, 0.9, 1.8, 28), CM.motor(), { p: [0, 11.6, 0], cast: true }));
  motor.add(mesh(box(1.0, 0.5, 1.0), CM.steelDark(), { p: [0, 10.55, 0] }));
  const shaft = partGroup(machine, 'shaft');
  shaft.add(mesh(cyl(0.14, 0.14, 8.2, 16), CM.steel(), { p: [0, 6.6, 0], cast: true }));
  // 阳转子（螺旋带叶组，剖视可见旋转）——立式布置示意
  rotorMale = partGroup(machine, 'agitator');
  rotorMale.position.set(0, 3.9, 0);
  rotorMale.add(mesh(cyl(0.85, 0.85, 0.12, 36), CM.steel(), { cast: true }));
  const helix = [];
  for (let i = 0; i < 7; i++) {
    helix.push([box(1.9, 0.3, 0.1), 0, 0.35 + i * 0.52, 0, 0, i * 0.62, 0]);
  }
  rotorMale.add(bakedMesh(helix, stdMat(0x3e6fa8, 0.4, 0.55)));
  // 阴转子（反向叶组，直径较小，剖视半露）
  rotorFemale = partGroup(machine, 'rotorf');
  rotorFemale.position.set(1.45, 3.9, 0.9);
  const fem = [];
  for (let i = 0; i < 8; i++) {
    fem.push([box(1.2, 0.2, 0.08), 0, 0.2 + i * 0.46, 0, 0, -i * 0.78 + 0.3, 0]);
  }
  rotorFemale.add(bakedMesh(fem, stdMat(0x8a4a3a, 0.4, 0.55)));
  rotorFemale.add(mesh(cyl(0.5, 0.5, 4.2, 18), stdMat(0x6a4638, 0.4, 0.5), { p: [0, 2.1, 0] }));
  // 进气阀（主机吸气口蝶阀：加载开/卸载关）
  intakeValveMesh = mesh(cyl(0.35, 0.35, 0.1, 20), stdMat(0xc44238, 0.45, 0.3), { p: [-2.2, 1.4, 1.6], r: [Math.PI / 2, 0, 0.5], cast: true });
  intakeValveMesh.name = 'part-feedvalve';
  machine.add(shaft, rotorMale, rotorFemale, intakeValveMesh);
}

/* 釜顶附件：安全阀 / 压力表 / 进料阀 / 回流管+冷凝器 / 温度计套管 */
function nozzlesBuild() {
  // 安全阀
  const sv = partGroup(machine, 'safetyvalve');
  sv.add(mesh(cyl(0.28, 0.28, 0.9, 18), CM.steel(), { p: [1.7, 10.6, 0.5] }));
  sv.add(mesh(cyl(0.42, 0.42, 0.3, 18), CM.steelDark(), { p: [1.7, 11.2, 0.5] }));
  safetyPlug = mesh(cyl(0.3, 0.34, 0.4, 18), CM.valveRed(), { p: [1.7, 11.55, 0.5] });
  sv.add(safetyPlug);
  // 蒸汽团（起跳泄放演示）
  for (let i = 0; i < 6; i++) {
    const s = mesh(new THREE.SphereGeometry(0.34, 10, 8), CM.steam(), { p: [0, -50, 0] });
    s.visible = false;
    s.userData = { t: 0, on: false, seed: i * 0.6 };
    scene.add(s);
    steamMeshes.push(s);
  }
  // 压力表
  const pg = partGroup(machine, 'gauge');
  pg.add(mesh(cyl(0.55, 0.55, 0.22, 28), CM.steel(), { p: [0, 11.4, 1.0], r: [Math.PI / 2 - 0.35, 0, 0], cast: true }));
  pg.add(mesh(cyl(0.44, 0.44, 0.06, 28), stdMat(0xf0efe6, 0.4, 0.05), { p: [0, 11.47, 1.22], r: [Math.PI / 2 - 0.35, 0, 0] }));
  pg.add(mesh(box(0.05, 0.34, 0.03), CM.valveRed(), { p: [0.06, 11.5, 1.29], r: [0, 0, -0.5] }));
  // 进料阀（顶部侧面入口 + 手轮）
  const fv = partGroup(machine, 'feedvalve');
  fv.add(mesh(cyl(0.2, 0.2, 2.6, 14), CM.pipe(), { p: [4.0, 10.6, -0.8], r: [0, 0, Math.PI / 2 - 0.5], cast: true }));
  fv.add(mesh(cyl(0.34, 0.34, 0.5, 14), CM.valveRed(), { p: [4.9, 10.2, -0.8] }));
  fv.add(mesh(new THREE.TorusGeometry(0.4, 0.07, 8, 24), CM.brass(), { p: [4.9, 10.65, -0.8], r: [Math.PI / 2, 0, 0] }));
  // 回流管 + 冷凝器
  const rf = partGroup(machine, 'reflux');
  rf.add(mesh(cyl(0.2, 0.2, 2.6, 14), CM.pipe(), { p: [-1.6, 11.6, -0.8], r: [Math.PI / 2, 0, 0.3], cast: true }));
  rf.add(mesh(cyl(0.2, 0.2, 2.4, 14), CM.pipe(), { p: [-3.4, 12.4, -0.8], r: [0, 0, Math.PI / 2], cast: true }));
  const cd = partGroup(machine, 'condenser');
  cd.add(mesh(cyl(0.75, 0.75, 2.2, 22), CM.steel(), { p: [-5.2, 12.0, -0.6], r: [0, 0, Math.PI / 2], cast: true }));
  cd.add(bakedMesh([
    [cyl(0.85, 0.85, 0.14, 22), -4.15, 12.0, -0.6, 0, 0, Math.PI / 2],
    [cyl(0.85, 0.85, 0.14, 22), -6.25, 12.0, -0.6, 0, 0, Math.PI / 2],
  ], CM.steelDark()));
  // 温度计套管（侧面斜插）
  const tw = partGroup(machine, 'thermowell');
  tw.add(mesh(cyl(0.14, 0.14, 2.4, 14), CM.brass(), { p: [-3.5, 8.6, 1.2], r: [0, 0, 0.5], cast: true }));
  tw.add(mesh(cyl(0.2, 0.2, 0.3, 14), CM.brass(), { p: [-3.8, 9.7, 1.2], r: [0, 0, 0.5] }));
}

/* 出料阀（釜底） */
function drainBuild() {
  const dv = partGroup(machine, 'drainvalve');
  dv.add(mesh(cyl(0.26, 0.26, 1.2, 14), CM.pipe(), { p: [2.2, 0.9, 1.2], r: [0.5, 0, 0.4], cast: true }));
  dv.add(mesh(cyl(0.34, 0.34, 0.5, 14), CM.valveRed(), { p: [2.6, 0.55, 1.5] }));
  dv.add(mesh(new THREE.TorusGeometry(0.38, 0.07, 8, 24), CM.brass(), { p: [2.6, 1.0, 1.5], r: [Math.PI / 2, 0, 0] }));
}

/* 液内气泡（反应时上浮） */
function bubbleBuild() {
  bubbleInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), CM.bubble(), 30);
  bubbleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bubbleInst.frustumCulled = false;
  scene.add(bubbleInst);
  for (let i = 0; i < 30; i++) {
    bubbles.push({ x: (Math.random() - 0.5) * 4.4, z: (Math.random() - 0.5) * 4.4, y: Math.random() * 4 + 2.2, v: 0.5 + Math.random() * 0.7, on: false });
  }
}

/* ============================== 工况模拟（放热反应简化模型） ============================== */

const state = {
  alarm: null,
  running: false,      // 主机运行（电机合闸）
  loading: false,      // 加载（进气阀开，打气）
  pressure: 0.42,      // 储气罐压力 MPa
  safety: false,       // 安全阀起跳
  blowT: 0,
  cycles: 0,           // 加载次数（加卸载频率统计）
  ctrlFail: false,     // 压力控制器失灵演示（持续加载不卸载）
  rotorW: 0,           // 转子视觉转速
  alarm: null,
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

/* 空压机组动态模型（每帧）：
   加载 = 运行中且罐压 < 设定值（压力带下沿回加载）；罐压到设定+0.02 → 卸载（进气阀关、空转）；
   用气量持续耗气 → 罐压下降回到加载；加载/卸载切换即进气阀开闭与转子负载变化；
   超压：罐压 > 0.95（安全阀整定）→ 起跳排汽 2.5s 强制泄放（分支双向）。 */
function stepSim(dt) {
  // 加卸载判定（滞环压力带）
  if (state.running) {
    if (state.ctrlFail) {
      // 压力控制器失灵演示：持续加载不卸载（罐压越过上限一路上升 → 超压）
      if (!state.loading) { state.loading = true; state.cycles += 1; }
    } else if (!state.loading && state.pressure < P.setP - 0.02) {
      state.loading = true;
      state.cycles += 1;
      toast(`加载：进气阀开启，主机满载打气（第 ${state.cycles} 次加载）`, 'ok', 2400);
    } else if (state.loading && state.pressure >= P.setP + 0.02) {
      state.loading = false;
      toast(`卸载：罐压 ${state.pressure.toFixed(2)} MPa 到设定 ${P.setP.toFixed(2)} MPa——进气阀关闭，主机空转`, 'ok', 2400);
    }
  } else state.loading = false;
  // 罐压动态：加载打气 +0.085/s；卸载微降；用气 demand 持续耗气
  const use = P.demand / 100 * 0.055;
  let dp = 0;
  if (state.loading) dp += 0.085;
  else if (state.running) dp -= 0.012;
  dp -= use;
  state.pressure = Math.max(0.05, state.pressure + dp * dt);
  // 超压安全阀（双向分支：起跳排汽 / 泄压回座）
  if (!state.safety && state.pressure > 0.95) {
    state.safety = true;
    state.blowT = 2.5;
    setAlarm(`储气罐超压起跳：压力 ${state.pressure.toFixed(2)} MPa 超过安全阀整定 0.95 MPa——自动开启排汽泄放，请检查用气量与压力设定`);
  }
  if (state.safety) {
    state.blowT -= dt;
    state.pressure -= dt * 0.22;
    if (state.blowT <= 0 || state.pressure < 0.82) {
      state.safety = false;
      clearAlarm();
      if (state.ctrlFail) { state.ctrlFail = false; toast('安全阀回座：压力控制器已复位，恢复按压力带加卸载', 'ok', 3000); }
    }
  }
  // 转子动画：加载满速正转、卸载空转慢速（阳转子正向/阴转子反向）
  const wTarget = state.running ? (state.loading ? 5.2 : 1.6) : 0;
  state.rotorW += (wTarget - state.rotorW) * Math.min(1, dt * 2.5);
  if (rotorMale) rotorMale.rotation.x += state.rotorW * dt * 2.4;
  if (rotorFemale) rotorFemale.rotation.x -= state.rotorW * dt * 2.4;
  if (intakeValveMesh) intakeValveMesh.rotation.z = 0.9 * (state.loading ? 1 : 0);  // 进气阀开闭
  // 安全阀蒸汽粒子
  for (const s2 of steamMeshes) {
    const u = s2.userData;
    if (state.safety) {
      if (!u.on) { u.on = true; u.t = u.seed % 1; }
      u.t += dt * 0.5;
      const kk = u.t % 1;
      s2.visible = true;
      s2.position.set(1.7 + Math.sin(kk * 9 + u.seed * 7) * 0.4 * kk, 11.8 + kk * 2.2, 0.5 + Math.cos(kk * 7 + u.seed * 5) * 0.4 * kk);
      s2.scale.setScalar(0.5 + kk * 1.6);
      (s2.material).opacity = 0.5 * (1 - kk);
    } else if (u.on) {
      u.on = false;
      s2.visible = false;
    }
  }
}
/* 压力控制器失灵演示（超压分支入口） */
function setControllerFail(bad) {
  state.ctrlFail = !!bad;
  if (bad) toast('演示模式：压力控制器失灵——机组持续加载不卸载，罐压将一路上升', 'warn', 3600);
  else toast('压力控制器已恢复：按压力带正常加卸载', 'ok', 2800);
}
/* 主机启停（双向分支入口） */
function toggleRun() {
  if (state.running) {
    state.running = false;
    state.loading = false;
    toast('主机停机：电机断电，进气阀全关', 'ok');
    return;
  }
  state.running = true;
  toast('主机启动：电机合闸，等待压力带到下沿自动加载', 'ok', 3000);
}
/* 夹套冷却水粒子（冷却开启时流动） */
let jacketInst = null;
const jacketDots = [];
function jacketInstBuild() {
  jacketInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), CM.bubble(), 24);
  jacketInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  jacketInst.frustumCulled = false;
  scene.add(jacketInst);
  for (let i = 0; i < 24; i++) {
    jacketDots.push({ a: Math.random() * Math.PI * 2, y: 2.4 + Math.random() * 5.2, v: 0.6 + Math.random() * 0.5 });
  }
}
function stepJacket(dt) {
  if (!jacketInst) return;
  const dummy = new THREE.Object3D();
  const on = state.cooling || state.jacket < 20;
  let k = 0;
  for (const d of jacketDots) {
    if (on) {
      d.y += d.v * dt * 2;
      if (d.y > 7.7) d.y = 2.5;
      dummy.position.set(Math.cos(d.a) * 3.58, d.y, Math.sin(d.a) * 3.58);
      dummy.scale.setScalar(1);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    jacketInst.setMatrixAt(k++, dummy.matrix);
  }
  jacketInst.instanceMatrix.needsUpdate = true;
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
  front: { pos: [9, 9, 17], tgt: [0, 5, 0] },
  side: { pos: [17, 8, 8], tgt: [0, 5.4, 0] },
  left: { pos: [-18, 9, 6], tgt: [-3, 5.4, 0] },
  right: { pos: [18, 9, 6], tgt: [3, 5.4, 0] },
  top: { pos: [0, 26, 0.02], tgt: [0, 5, 0] },
  near: { pos: [4.4, 6.4, 8.0], tgt: [0, 5.2, 0] },
  far: { pos: [8, 14, 34], tgt: [0, 5.5, 0] },
  'head-near': { pos: [3.4, 12.4, 6.4], tgt: [0.6, 11.0, 0.3] },
  'agitator-near': { pos: [2.2, 5.8, -2.3], tgt: [0.5, 3.9, 0.5] },
  'valve-near': { pos: [6.4, 2.4, 5.6], tgt: [2.5, 0.9, 1.3] },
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
function mkSlider({ label, min, max, step, value, unit = '', onInput }) {
  const wrap = el('div', 'ctl');
  const lab = el('label', '', label);
  const inp = document.createElement('input');
  inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
  const val = el('span', 'ctl-val', value + unit);
  const apply = () => {
    const v = parseFloat(inp.value);
    val.textContent = v + unit;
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
  { q: '螺杆空压机的「阴阳转子」是指？', opts: ['两根互相啮合、反向旋转的螺旋转子', '一阴一阳两台电机', '进气阀与排气阀', '油滤芯的两层'], correct: 0, why: '阳转子（主动）经同步齿轮带动阴转子（从动）反向旋转——齿槽容积沿轴向缩小完成吸气→压缩→排气（本页剖视可看两转子反向转）。' },
  { q: '空压机的「加载」与「卸载」切换由什么控制？', opts: ['储气罐压力带上/下沿（压力控制器）', '电机温度', '油气分离器压差', '操作员随机切换'], correct: 0, why: '罐压降到压力带下沿 → 加载（进气阀开、满载打气）；升到上沿 → 卸载（进气阀关、空转）——本页第 3 章压力表与进气阀开闭联动可验证。' },
  { q: '卸载运行时电机电流约为加载时的 60%，原因是？', opts: ['进气阀关闭，主机空转不打气只维持旋转', '电机坏了', '电压升高了', '油温太低'], correct: 0, why: '卸载=进气阀关闭+主机空转：不产生压缩功耗但有机械摩擦与油循环损耗——长期频繁加卸载浪费电，应核对用气量匹配机组容量。' },
  { q: '储气罐安全阀整定 0.95 MPa，罐压到多少时它会动作？', opts: ['达到 0.95 MPa 时自动开启排汽', '0.5 MPa 就跳', '永远不动作', '只有手动才开启'], correct: 0, why: '安全阀整定压力=起跳压力：达到整定值自动开启泄放，压力回落到回座压力自动关闭（本页第 5 章超压分支演示）。' },
  { q: '油气分离器的作用是？', opts: ['把压缩空气中的润滑油分离出来回用，输出洁净空气', '给空气加热', '压缩空气', '储存燃气'], correct: 0, why: '喷油螺杆机排出的含油空气经旋风+滤芯两级分离：油回主机循环、含油量降到 3ppm 以下——滤芯压差大时按指示器更换。' },
  { q: '储气罐底部定期排污（冷凝水）的频率是？', opts: ['每班一次', '一年一次', '坏了再排', '不用排'], correct: 0, why: '压缩空气中的水蒸气在罐内冷凝积聚：不排会减少储气容积、加速罐底腐蚀并带入管网——每班排污一次（本页第 6 章维护口诀）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '加卸载机制、安全阀、油气分离都过关，可以持证管站了。' : '回看第 3/5 章：压力带控制与超压保护是空压站的命门。'}</p></div>`;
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
  Object.assign(P, { demand: 55, setP: 0.80 });
  Object.assign(state, { running: false, loading: false, pressure: 0.42, safety: false, blowT: 0, cycles: 0, rotorW: 0 });
  closeQuiz();
  stepSim(0.001);
  toast('已重置：主机停机、罐压 0.42 MPa、参数复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '螺杆空压机组结构',
  cam: { pos: [10, 9, 16], tgt: [0, 5, 0] },
  lesson: `<p>螺杆空压机组四大件：</p>
<ul><li><b>螺杆主机</b>：阳转子经同步齿轮带动阴转子反向旋转——齿槽容积从吸气端到排气端不断缩小，完成「吸气→压缩→排气」</li>
<li><b>油气分离器</b>：含油压缩空气分离润滑油，油回主机循环、洁净空气外送</li>
<li><b>储气罐</b>：缓冲稳压并析出冷凝水——罐顶安全阀是超压最后防线</li>
<li><b>进气阀</b>：开=加载打气，关=卸载空转——加卸载切换就是它的开闭</li></ul>
<p class="hl">剖视可见阴阳转子（蓝=阳/红=阴）——运行时看它们反向旋转。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认四大件，点击部件看说明；运行时观察阴阳转子反向旋转'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['主机', 'rn', state.running ? '运行' : '停'],
      ['状态', 'ld', state.loading ? '加载' : '卸载'],
      ['罐压', 'pr', `${state.pressure.toFixed(2)} MPa`],
      ['安全阀', 'sv', state.safety ? '起跳' : '回座'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rn.innerHTML = state.running ? '<span class="ev-good">运行</span>' : '停';
    c.ld.innerHTML = state.loading ? '<span class="ev-good">加载（阀开）</span>' : '卸载（阀关）';
    c.pr.textContent = `${state.pressure.toFixed(2)} MPa`;
    c.sv.innerHTML = state.safety ? '<span class="ev-bad">起跳排汽</span>' : '<span class="ev-good">回座</span>';
  },
});

CHAPTERS.push({
  title: '压缩原理与机组流程',
  cam: { pos: [-8, 12, 10], tgt: [-3, 8, -0.5] },
  lesson: `<p><b>空气流程</b>：空气滤器 → 进气阀 → 螺杆主机（喷油压缩）→ 油气分离器 → 后冷却器 → 储气罐 → 管网用气点。</p>
<ul><li><b>喷油压缩</b>：油注入转子腔密封齿间隙并带走压缩热——排气温度 70~100℃</li>
<li><b>压力带控制</b>：压力控制器设定上限/下限——罐压到上限卸载、降到下限加载</li></ul>
<p class="hl">加载=进气阀开+电机满载；卸载=进气阀关+电机空转（耗电约 60%）——频繁加卸载浪费电。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看油气分离器', () => { flyTo([-8.5, 13.2, 4.6], [-5.2, 12.0, -0.6]); setPicked('condenser'); }));
    c.appendChild(mkBtn('看进气阀', () => { flyTo([-4.4, 2.6, 4.2], [-2.2, 1.4, 1.6]); setPicked('feedvalve'); }));
  },
  hud(box) {
    const c = hudCard([
      ['用气量', 'dm', `${P.demand.toFixed(0)} %`],
      ['压力设定', 'sp', `${P.setP.toFixed(2)} MPa`],
      ['加载次数', 'cy', `${state.cycles} 次`],
      ['进气阀', 'vv', state.loading ? '开（加载）' : '关（卸载）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.dm.textContent = `${P.demand.toFixed(0)} %`;
    c.sp.textContent = `${P.setP.toFixed(2)} MPa`;
    c.cy.textContent = `${state.cycles} 次`;
    c.vv.innerHTML = state.loading ? '<span class="ev-good">开</span>' : '关';
  },
});

CHAPTERS.push({
  title: '加载与卸载（核心）',
  cam: { pos: [10, 7, 12], tgt: [0.6, 4.2, 0] },
  lesson: `<p><b>压力带控制</b>是空压机的灵魂：压力控制器设定上限（本页=设定值+0.02）与下限（−0.02）——</p>
<ul><li>罐压降到<b>下沿</b> → 加载：进气阀开、电机满载打气</li>
<li>罐压升到<b>上沿</b> → 卸载：进气阀关、电机空转（不打气只耗电）</li>
<li>用气量越大 → 卸载期越短、加载越频繁</li></ul>
<p>点「启动主机」看压力爬到上限自动卸载、再等用气耗到下沿自动加载——<span class="hl">进气阀开闭与转子负载切换一目了然</span>。</p>`,
  mount(c) {
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('▶ 启动主机', () => toggleRun(), true),
      mkBtn('■ 停机', () => toggleRun()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('启动后盯三处：进气阀开闭、转子转速变化、加载次数计数'));
  },
  hud(box) {
    const c = hudCard([
      ['主机', 'rn', state.running ? '运行' : '停'],
      ['状态', 'ld', state.loading ? '加载' : '卸载'],
      ['罐压', 'pr', `${state.pressure.toFixed(2)} MPa`],
      ['加载次数', 'cy', `${state.cycles} 次`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rn.innerHTML = state.running ? '<span class="ev-good">运行</span>' : '停';
    c.ld.innerHTML = state.loading ? '<span class="ev-good">加载（阀开）</span>' : '卸载（阀关）';
    c.pr.textContent = `${state.pressure.toFixed(2)} MPa`;
    c.cy.textContent = `${state.cycles} 次`;
  },
});

CHAPTERS.push({
  title: '排气压力与用气量调节',
  cam: { pos: [12, 11, 13], tgt: [3.4, 5.2, 0.6] },
  lesson: `<p>两个可调参数：</p>
<ul><li><b>用气量</b>：管网端消耗——用气越大罐压降得越快，加载越频繁</li>
<li><b>排气压力设定</b>：压力带上限——设得越高罐压越高（能耗越大），设低了供气压力不足</li></ul>
<p>实验：<span class="hl">设定 0.80 MPa、用气 55%——观察加卸载节奏；再拉用气到 90%——卸载期几乎消失、机组持续加载</span>。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '用气量', min: 0, max: 100, step: 5, value: P.demand, unit: ' %', onInput: (v) => { P.demand = v; } }));
    c.appendChild(mkSlider({ label: '排气压力设定', min: 0.6, max: 0.9, step: 0.05, value: P.setP, unit: ' MPa', onInput: (v) => { P.setP = v; } }));
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('▶ 启动主机', () => toggleRun()),
      mkBtn('■ 停机', () => toggleRun()),
      mkBtn('用气 90%（高峰）', () => { P.demand = 90; }),
      mkBtn('用气 30%（低谷）', () => { P.demand = 30; }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('高峰工况加载频繁甚至持续加载；低谷工况卸载期长'));
  },
  hud(box) {
    const c = hudCard([
      ['罐压', 'pr', `${state.pressure.toFixed(2)} MPa`],
      ['设定', 'sp', `${P.setP.toFixed(2)} MPa`],
      ['用气量', 'dm', `${P.demand.toFixed(0)} %`],
      ['状态', 'ld', state.loading ? '加载' : '卸载'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pr.textContent = `${state.pressure.toFixed(2)} MPa`;
    c.sp.textContent = `${P.setP.toFixed(2)} MPa`;
    c.dm.textContent = `${P.demand.toFixed(0)} %`;
    c.ld.innerHTML = state.loading ? '<span class="ev-good">加载</span>' : '卸载';
  },
});

CHAPTERS.push({
  title: '超压与安全阀（分支）',
  cam: { pos: [8, 15, 9], tgt: [1.7, 10.5, 0.5] },
  lesson: `<p><b>超压链路</b>：压力控制器失灵/用气骤停 → 罐压持续上升 → <b>安全阀起跳排汽</b>（整定 0.95 MPa，最后防线）。</p>
<p>安全阀起跳后强制泄放——压力回落后回座。<span class="hl">安全阀铅封不得随意调整，起跳后必须查原因（压力控制器/进气阀失控）</span>。</p>
<p class="hl">分支实验：拉高压力设定到 0.90 + 用气 0%——罐压越过 0.95 看安全阀起跳排汽（白色蒸汽）；泄压后自动回座。</p>`,
  mount(c) {
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('▶ 启动主机', () => toggleRun()),
      mkBtn('控制器失灵演示（持续加载）', () => setControllerFail(true), true),
      mkBtn('恢复控制器', () => setControllerFail(false)),
      mkBtn('■ 停机', () => toggleRun()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('失灵演示：启主机 → 控制器失灵持续加载 → 罐压过 0.95 安全阀起跳排汽 → 泄压回座自动恢复'));
  },
  hud(box) {
    const c = hudCard([
      ['罐压', 'pr', `${state.pressure.toFixed(2)} MPa`],
      ['整定值', 'sv', '0.95 MPa'],
      ['安全阀', 'sv2', state.safety ? '起跳' : '回座'],
      ['设定', 'sp', `${P.setP.toFixed(2)} MPa`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pr.innerHTML = state.pressure > 0.9 ? `<span class="ev-bad">${state.pressure.toFixed(2)} MPa 超压</span>` : `${state.pressure.toFixed(2)} MPa`;
    c.sv.textContent = '0.95 MPa';
    c.sv2.innerHTML = state.safety ? '<span class="ev-bad">起跳排汽</span>' : '<span class="ev-good">回座</span>';
    c.sp.textContent = `${P.setP.toFixed(2)} MPa`;
  },
});

CHAPTERS.push({
  title: '油气分离与维护要点',
  cam: { pos: [-9, 13.5, 6], tgt: [-5.2, 12.0, -0.6] },
  lesson: `<p><b>油气分离器</b>：含油压缩空气经旋风预分离+精密滤芯两级分离——油回主机循环、含油量降到 3ppm 以下。</p>
<ul><li><b>油位</b>：每班看油位镜——低于下限补同牌号油</li>
<li><b>滤芯压差</b>：压差大提示堵——按压差指示器更换</li>
<li><b>冷凝水</b>：储气罐/分离器底部定期排污（每班一次）</li></ul>
<p class="hl">排气温度超 105℃ 报警——先查油冷却器与油位，再查环境温度与通风。</p>`,
  mount(c) {
    c.appendChild(mkHint('看油气分离器与管线路由；维护口诀：看油位、查压差、排冷凝水'));
  },
  hud(box) {
    const c = hudCard([
      ['排气温度', 'tt', '82 ℃'],
      ['油位', 'ol', '正常'],
      ['滤芯压差', 'dp', '正常'],
      ['冷凝水', 'cw', '每班排污'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [14, 14, 18], tgt: [0, 6, 0] },
  lesson: `<p>空压机站安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>启动前确认<b>安全阀处于备用状态</b></div>
<div>储气罐/分离器<b>每班排污</b>（冷凝水）</div>
<div>安全阀<b>铅封完好</b>，定期排汽试验</div>
<div>排气温度<b>超 105℃ 报警</b>，先查油冷器</div>
<div>压力控制器失灵<b>立即停机</b>改手动</div>
<div>检修<b>断电挂牌泄压</b>后操作</div>
<div>进气滤器<b>按压差更换</b>，防堵塞降量</div>
<div>储气罐<b>定期检验</b>（一年一检）</div>
<div>机房通风良好，<b>燃气泄漏禁火</b></div>
<div>异常声响/振动/超温<b>立即停机</b>报告</div>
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

function applyStill() {
  if (!STILL) return;
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'head-near', 'agitator-near', 'valve-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { state.running = true; }                 // 原理章起：运行态
    if (i === 2) { state.loading = true; }                // 加卸载章：加载态定格
    if (i === 3) { state.pressure = 0.78; P.demand = 90; P.setP = 0.80; }  // 调节章：高峰工况
    if (i === 4) {                                        // 超压章：控制器失灵+安全阀起跳定格
      P.setP = 0.90; P.demand = 30; state.running = true;
      state.ctrlFail = true; state.loading = true;
      state.pressure = 0.97; state.safety = true;
      setAlarm('储气罐超压起跳：压力 0.97 MPa 超过安全阀整定 0.95 MPa——自动开启排汽泄放，请检查用气量与压力设定');
    }
    stepSim(0.001);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    stepSim(0.001);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  camera.lookAt(controls.target);
  controls.update();
  window.__gjCompressor.ready = false;  // 占位防误判（下行即置 true）
  window.__gjCompressor.ready = true;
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

window.__gjCompressor = {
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
  toggleRun, setControllerFail,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      demand: P.demand, setP: P.setP,
      running: state.running, loading: state.loading,
      pressure: +state.pressure.toFixed(3),
      safety: state.safety, cycles: state.cycles,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

/* ============================== 工具绑定 ============================== */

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
    const key = 'edulab-gjcomp-acc-' + acc.dataset.acc;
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

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  skirtBuild();
  vesselBuild();
  jacketBuild();
  liquidBuild();
  agitatorBuild();
  nozzlesBuild();
  drainBuild();
  bubbleBuild();
  jacketInstBuild();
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
  window.__gjCompressor.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-reactor-batch] boot failed:', err);
}
window.addEventListener('resize', onResize);
