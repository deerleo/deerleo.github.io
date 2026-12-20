/* EduLab · 工匠学院 lab-gj-reactor-cstr.js — 连续反应釜（CSTR）三维互动实训（化工总控工方向）
   由 lab-gj-reactor-batch.js（间歇反应釜旗舰版）复制改编：改连续进出料稳态操作。
   本批改编点：连续进出料稳态（进料/出料阀常开 + 液位自动控制回路）/ 稳态扰动实验
     （进料温度/浓度阶跃 → 釜温一阶惯性响应曲线）/ 开车三步排序（升温→建立循环→切连续，
     与间歇开车顺序不同）/ 安全阀联锁阈值重设（92→86℃，连续操作窗口更窄）。
   培训依据：《化工总控工国家职业技能标准》（2019 年版）职业编码 6-11-01-03（人社部颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应标准职业功能层级：
     「2.1 开车操作（★按指令完成正常开车）/ 2.2 运行操作（★根据工艺变化调节工艺参数）/
     3.1 故障判断（联锁动作原因）」，不编造条目号；标准正文用词为「反应器」，
     页面标题按行业通用称呼「连续反应釜（CSTR）」，详解中注明。术语（稳态/阶跃扰动/
     一阶惯性/时间常数/液位控制/切连续/联锁/安全阀备用状态）与职业通用教材一致。
   教学核心：CSTR 稳态模型（釜温向稳态 Tss 一阶趋近：dT/dt=(Tss−T)/τ，τ≈6s 随搅拌加快；
     稳态 Tss = 78 + (Tin−45)×0.5 + (CA−1.0)×30 + (jacket−30)×0.9（教学近似，非真实工艺数据）；
     液位 LIC 回路：出料阀按液位偏差自动调节，进料量阶跃 → 液位先偏离后稳回；
     釜压 P=1+(T−25)/70×0.6（MPa 教学近似）；T≥86℃ 安全阀起跳。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 开车三步排序练习（本变体：CSTR 切连续开车，顺序与间歇不同；正确顺序即数组顺序）
const SORT_STEPS = [
  { key: 'heat', name: '① 升温', reason: '釜未达操作温度就切连续，冷进料会直接拉低釜温——反应速率不足甚至「熄火」，温度怎么也建不起来' },
  { key: 'circ', name: '② 建立循环', reason: '循环未建立就切连续，釜内浓度与温度不均，稳态建立不起来，转化率波动' },
  { key: 'switch', name: '③ 切连续', reason: '升温与循环都未建立就切连续进料，等于冷态直冲——釜温掉底、产品全不合格' },
];

// 用户参数（跨章共享；本变体按 CSTR 工况重设，母版为 stir180/jacket25/feed8 间歇口径）
const P = { stir: 220, jacket: 30, feed: 12, Tin: 45, CA: 1.0 }; // 搅拌 r/min / 夹套水温 ℃ / 进料量 L/min / 进料温度 ℃ / 进料浓度 mol/L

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
  { key: 'vessel', name: '釜体（反应器）', anchor: [3.4, 5.2, 0.6], desc: '带搅拌与传热装置的反应设备（标准正文用词「反应器」）：连续操作——进料出料日夜不断、釜内工况维持稳态。剖视沙盘可看到液相与搅拌。' },
  { key: 'jacket', name: '夹套', anchor: [-3.8, 4.6, 0.4], desc: '釜壁外的传热夹套：通冷热媒给釜内物料加热或移热。夹套水温是稳态控温的主要手段之一。' },
  { key: 'agitator', name: '搅拌桨', anchor: [0, 3.6, 0.9], desc: '涡轮式搅拌桨：混匀物料、强化传热，让釜内接近全混流（CSTR 的模型假设）。连续运行中搅拌保持常开。' },
  { key: 'shaft', name: '搅拌轴', anchor: [0, 7.4, 0.4], desc: '连接电机与搅拌桨的传动轴，填料密封处要定期检查泄漏。' },
  { key: 'motor', name: '电机（传动装置）', anchor: [0, 10.6, 0], desc: '驱动搅拌轴旋转；电流读数可间接反映釜内物料黏度变化。' },
  { key: 'safetyvalve', name: '安全阀', anchor: [1.7, 10.9, 0.5], desc: '超压起跳泄放的安全附件。开车前必须确认安全阀处于备用状态（标准★技能）。本装置联锁值 T≥86℃，连续操作温度窗口更窄。' },
  { key: 'thermowell', name: '温度计（温度计套管）', anchor: [-3.9, 8.3, 1.2], desc: '温度检测套管插至液相，测点位置影响控温品质；釜温是连续反应稳态操作的核心被控参数。' },
  { key: 'gauge', name: '压力表', anchor: [0, 11.4, 1.0], desc: '釜顶压力表：超压是反应失控的信号，联锁与安全阀是最后防线。' },
  { key: 'feedvalve', name: '进料阀（常开）', anchor: [4.6, 10.2, -0.8], desc: '连续进料口：稳态运行中保持常开，进料量与进料温度/浓度是主要扰动源（第 4 章阶跃实验）。' },
  { key: 'drainvalve', name: '出料阀（液位调节）', anchor: [2.4, 0.6, 1.4], desc: '釜底连续出料：由液位控制回路（LIC）自动调节开度，把液位稳在 55% 设定值附近。' },
  { key: 'loop', name: '外部循环管（循环泵）', anchor: [4.9, 4.6, -0.6], desc: '釜底抽出经循环泵打回釜顶：开车第二步「建立循环」——让釜内浓度温度均一，稳态才能建立。' },
  { key: 'reflux', name: '回流管（冷凝回流）', anchor: [-2.6, 12.2, -0.8], desc: '釜顶气相经冷凝器回流，控制轻组分损失、稳定反应温度。' },
  { key: 'condenser', name: '冷凝器', anchor: [-5.2, 12.0, -0.6], desc: '列管冷凝器：把回流气相冷凝成液体回釜，属回流系统的换热设备。' },
];
const partByKey = {};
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
  machine.add(liquidMesh, liquidTop);
}

/* 搅拌（电机+轴+涡轮桨，旋转） */
function agitatorBuild() {
  const motor = partGroup(machine, 'motor');
  motor.add(mesh(cyl(0.9, 0.9, 1.8, 28), CM.motor(), { p: [0, 11.6, 0], cast: true }));
  motor.add(mesh(box(1.0, 0.5, 1.0), CM.steelDark(), { p: [0, 10.55, 0] }));
  const shaft = partGroup(machine, 'shaft');
  shaft.add(mesh(cyl(0.14, 0.14, 8.2, 16), CM.steel(), { p: [0, 6.6, 0], cast: true }));
  agitatorGroup = partGroup(machine, 'agitator');
  agitatorGroup.position.set(0, 3.9, 0);
  agitatorGroup.add(mesh(cyl(0.85, 0.85, 0.12, 36), CM.steel(), { cast: true })); // 涡轮盘
  const blades = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    blades.push([box(0.7, 0.5, 0.1), Math.cos(a) * 0.85, 0.3, Math.sin(a) * 0.85, 0, -a, 0]);
  }
  agitatorGroup.add(bakedMesh(blades, CM.steelDark()));
  machine.add(shaft, agitatorGroup);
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

/* 出料阀（釜底，连续出料 + 液位调节） */
function drainBuild() {
  const dv = partGroup(machine, 'drainvalve');
  dv.add(mesh(cyl(0.26, 0.26, 1.2, 14), CM.pipe(), { p: [2.2, 0.9, 1.2], r: [0.5, 0, 0.4], cast: true }));
  dv.add(mesh(cyl(0.34, 0.34, 0.5, 14), CM.valveRed(), { p: [2.6, 0.55, 1.5] }));
  dv.add(mesh(new THREE.TorusGeometry(0.38, 0.07, 8, 24), CM.brass(), { p: [2.6, 1.0, 1.5], r: [Math.PI / 2, 0, 0] }));
  dv.add(mesh(cyl(0.24, 0.24, 3.4, 12), CM.pipe(), { p: [3.4, 0.5, 2.0], r: [0, 0, Math.PI / 2], cast: true })); // 出料总管（常开外送）
}

/* 外部循环管（釜底抽出 → 循环泵 → 釜顶返回，本变体新增「建立循环」载体） */
let loopPumpRot = null;
function loopBuild() {
  const lg = partGroup(machine, 'loop');
  // 立管（泵后上行至釜顶返回口）
  lg.add(mesh(cyl(0.2, 0.2, 8.6, 14), CM.pipe(), { p: [5.2, 5.9, -1.5], cast: true }));
  // 釜底抽出水平段（伸到釜壁内 x≈2.3，釜底封头该高度半径≈2.4）
  lg.add(mesh(cyl(0.18, 0.18, 2.8, 12), CM.pipe(), { p: [3.7, 1.9, -1.5], r: [0, 0, Math.PI / 2], cast: true }));
  // 釜顶返回水平段（伸到釜肩上方 x≈2.9，该高度釜体半径≈2.6）+ 下行短管插到封头
  lg.add(mesh(cyl(0.18, 0.18, 2.3, 12), CM.pipe(), { p: [4.05, 10.1, -1.5], r: [0, 0, Math.PI / 2], cast: true }));
  lg.add(mesh(cyl(0.16, 0.16, 0.9, 12), CM.pipe(), { p: [2.9, 9.75, -1.5], cast: true }));
  // 弯头
  lg.add(bakedMesh([
    [new THREE.SphereGeometry(0.2, 12, 10), 5.2, 1.9, -1.5],
    [new THREE.SphereGeometry(0.2, 12, 10), 5.2, 10.1, -1.5],
    [new THREE.SphereGeometry(0.18, 12, 10), 2.9, 1.9, -1.5],
    [new THREE.SphereGeometry(0.18, 12, 10), 2.9, 10.1, -1.5],
  ], CM.pipe()));
  // 循环泵（泵体+电机+底座，叶轮旋转动画）
  const pump = new THREE.Group();
  pump.add(mesh(cyl(0.42, 0.42, 0.7, 20), CM.motor(), { r: [0, 0, Math.PI / 2], p: [0, 0, 0], cast: true }));
  pump.add(mesh(box(1.1, 0.16, 0.8), CM.steelDark(), { p: [0, -0.55, 0] }));
  pump.position.set(5.2, 1.55, -1.5);
  lg.add(pump);
  loopPumpRot = new THREE.Group();
  const impeller = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    impeller.push([box(0.34, 0.05, 0.1), Math.cos(a) * 0.14, 0.36, Math.sin(a) * 0.14, 0, -a, 0]);
  }
  loopPumpRot.add(bakedMesh(impeller, CM.brass()));
  loopPumpRot.position.set(5.2, 1.9, -1.5);
  lg.add(loopPumpRot);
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
  T: 22,               // 釜温 ℃（连续操作目标稳态 ≈78）
  conv: 0,             // 转化率 0..1
  stirOn: false,
  heatOn: false,
  cooling: false,
  level: 0,            // 液位 0..1（设定值 0.55，LIC 自动调节）
  valveUp: 0,          // 安全阀起跳程度 0..1
  continuous: false,   // 切连续：进料/出料阀常开
  loopOn: false,       // 外部循环建立
  branch: { stirred: null }, // 升温搅拌联锁分支状态
  levelSP: 0.55,       // 液位设定值 %
  respHist: [],        // 釜温响应历史（阶跃实验曲线）
  respT0: 0,           // 响应计时
  sort: { progress: 0, done: false, lastWrong: null, msg: '按「升温→建立循环→切连续」顺序点选切连续开车步骤' },
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function setAlarmOnce(msg) {
  if (state.alarm !== msg) setAlarm(msg);
  state.alarm = msg;
}
function clearAlarm() {
  state.alarm = null;
}

function calcP() { return 1 + Math.max(0, state.T - 25) / 70 * 0.6; }
/* 稳态釜温（教学近似）：进料温度/浓度/夹套水温决定热平衡点 */
function calcTss() {
  let tss = 78 + (P.Tin - 45) * 0.5 + (P.CA - 1.0) * 30 + (P.jacket - 30) * 0.9;
  if (!state.stirOn) tss -= 6;             // 无搅拌传热差、反应不完全
  if (!state.loopOn) tss -= 3;             // 循环未建立浓度不均
  return tss;
}
/* 时间常数：搅拌越快响应越快（一阶惯性 τ） */
function calcTau() { return 4.5 / Math.sqrt(Math.max(0.2, P.stir / 220)); }
function calcRate() {
  // 相对反应速率（Arrhenius 教学近似：温度主导，搅拌不开无有效反应）
  if (!state.stirOn) return 0;
  return Math.exp((state.T - 70) / 12);
}
function calcConv() {
  // 稳态转化率：随釜温升、随搅拌/循环增强
  let x = 0.15 + (state.T - 60) * 0.022;
  x *= state.stirOn ? 1 : 0.55;
  if (!state.loopOn) x *= 0.85;
  return THREE.MathUtils.clamp(x, 0, 0.95);
}
function overTemp() { return state.T >= 86; }

/* 釜温响应历史记录（扰动实验曲线用，最多 240 点） */
function pushResp() {
  state.respHist.push(+state.T.toFixed(1));
  if (state.respHist.length > 240) state.respHist.shift();
}

function stepSim(dt) {
  // 一阶惯性：dT/dt = (Tss − T)/τ（连续稳态模型，本变体核心）
  const tss = calcTss();
  const tau = calcTau();
  state.T += (tss - state.T) * dt / tau;
  // 加热未开搅拌 → 局部过热额外爬升（联锁分支保留）
  if (state.heatOn && !state.stirOn) state.T += dt * 2.0;
  state.T = Math.max(12, Math.min(110, state.T));
  // 转化率向稳态值趋近
  state.conv += (calcConv() - state.conv) * Math.min(1, dt * 0.5);
  // 液位 LIC：切连续后进出料常开，出料阀按液位偏差自动调节（PI 简化）
  let outFlow = 0;
  if (state.continuous) {
    const err = state.level - state.levelSP;
    outFlow = P.feed * THREE.MathUtils.clamp(0.5 + err * 25, 0.1, 2.6);
    state.level = THREE.MathUtils.clamp(state.level + (P.feed - outFlow) * dt * 0.004, 0.05, 0.9);
    if (state.level > 0.68) setAlarmOnce(`液位高：${(state.level * 100).toFixed(0)}% 超过高限 68%——检查出料阀与 LIC 回路`);
    else if (state.level < 0.42 && state.sort.done) setAlarmOnce(`液位低：${(state.level * 100).toFixed(0)}% 低于低限 42%——检查进料量`);
  }
  // 超温 → 安全阀起跳（联锁阈值 86℃，连续操作窗口更窄）
  if (overTemp()) {
    state.valveUp = Math.min(1, state.valveUp + dt * 2);
    if (state.valveUp > 0.15 && !state._valveAlarmed) {
      state._valveAlarmed = true;
      setAlarm(`釜温 ${state.T.toFixed(0)}℃ 超过联锁值 86℃：安全阀起跳泄放——降负荷/强化移热、查找扰动源`);
    }
  } else {
    state.valveUp = Math.max(0, state.valveUp - dt);
    if (state.valveUp < 0.1) state._valveAlarmed = false;
  }
  // 搅拌动画
  const wTarget = state.stirOn ? P.stir / 60 / 10 : 0;
  state.stirW = (state.stirW || 0) + (wTarget - (state.stirW || 0)) * Math.min(1, dt * 2);
  if (agitatorGroup) agitatorGroup.rotation.y += (state.stirW || 0) * dt * 4;
  // 循环泵叶轮
  if (loopPumpRot) loopPumpRot.rotation.z += (state.loopOn ? dt * 6 : 0) * (state.loopOn ? 1 : 0);
  // 液位视觉
  liquidMesh.scale.y = Math.max(0.05, state.level * 5.6);
  liquidMesh.position.y = 1.9 + (state.level * 5.6) / 2;
  liquidTop.position.y = 1.9 + state.level * 5.6;
  // 物料色变（转化率 → 绿转琥珀）
  const c1 = new THREE.Color(0x5fa86e), c2 = new THREE.Color(0xd9a23a);
  const mixed = c1.clone().lerp(c2, Math.min(1, state.conv));
  liquidMesh.material.color.copy(mixed);
  liquidTop.material.color.copy(mixed).offsetHSL(0, 0, 0.08);
  // 响应历史采样（每 ~0.12s 一点）
  state.respT0 += dt;
  if (state.respT0 > 0.12) { state.respT0 = 0; pushResp(); }
  // 气泡（反应速率驱动）
  const dummy = new THREE.Object3D();
  let k = 0;
  const bubOn = calcRate() > 0.4 || state.continuous;
  for (const b of bubbles) {
    if (bubOn && state.level > 0.1) {
      b.y += b.v * dt * (1 + calcRate() * 0.3);
      if (b.y > 1.9 + state.level * 5.6) { b.y = 2.2; b.x = (Math.random() - 0.5) * 4.4; b.z = (Math.random() - 0.5) * 4.4; }
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.setScalar(Math.min(1.6, 0.6 + calcRate() * 0.2));
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.setScalar(0.001);
    }
    dummy.updateMatrix();
    bubbleInst.setMatrixAt(k++, dummy.matrix);
  }
  bubbleInst.instanceMatrix.needsUpdate = true;
  // 夹套水粒子
  stepJacket(dt);
  // 安全阀蒸汽
  for (const s of steamMeshes) {
    const u = s.userData;
    if (state.valveUp > 0.3) {
      if (!u.on) { u.on = true; u.t = u.seed % 1; }
      u.t += dt * 0.5;
      const kk = u.t % 1;
      s.visible = true;
      s.position.set(1.7 + Math.sin(kk * 9 + u.seed * 7) * 0.4 * kk, 11.8 + kk * 2.2, 0.5 + Math.cos(kk * 7 + u.seed * 5) * 0.4 * kk);
      s.scale.setScalar(0.5 + kk * 1.6);
      (s.material).opacity = 0.5 * (1 - kk);
    } else if (u.on) {
      u.on = false;
      s.visible = false;
    }
  }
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
  const on = state.heatOn || state.cooling;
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

/* 操作动作（CSTR 连续操作口径） */
function toggleStir() {
  state.stirOn = !state.stirOn;
  if (state.stirOn) {
    if (state.branch.stirred === false) state.branch.stirred = true;
    toast(`搅拌开启：${P.stir} r/min`, 'ok');
  } else {
    toast('搅拌停止（连续运行中禁止长停）', 'warn');
  }
}
function toggleHeat() {
  state.heatOn = !state.heatOn;
  if (state.heatOn && !state.stirOn) {
    state.branch.stirred = false;
    setAlarm('联锁提示：升温前未确认搅拌开启——釜内将局部过热（第 3 章分支演示）');
  } else if (state.heatOn) {
    clearAlarm();
    toast('加热开启：釜温向稳态爬升（一阶惯性）', 'ok');
  } else {
    toast('加热关闭', 'ok');
  }
}
function toggleCooling() {
  state.cooling = !state.cooling;
  if (state.cooling) {
    P.jacket = Math.min(P.jacket, 12);
    toast(`夹套冷却开启：水温 ${P.jacket}℃（强化移热，稳态釜温将下降）`, 'ok');
  } else {
    P.jacket = 30;
    toast('夹套冷却关闭：水温回 30℃', 'ok');
  }
}
/* 建立循环：启动外部循环泵（开车第二步） */
function toggleLoop() {
  state.loopOn = !state.loopOn;
  if (state.loopOn) {
    if (!state.stirOn) { state.stirOn = true; toast('循环泵启动：同步确认搅拌开启', 'ok'); }
    else toast(`循环建立：外部循环泵投运（${P.stir} r/min 搅拌协同）`, 'ok');
    clearAlarm();
  } else {
    toast('循环泵停运', 'warn');
  }
}
/* 切连续：进料/出料阀常开，转入稳态操作（开车第三步，本变体核心状态） */
function toggleContinuous() {
  if (!state.continuous) {
    if (state.level < 0.3) { setAlarm('切连续失败：釜内液位不足 30%——先建立初始液位再切连续'); return; }
    state.continuous = true;
    clearAlarm();
    toast(`切连续：进料 ${P.feed} L/min 常开 + 出料阀转 LIC 自动（液位设定 55%）`, 'ok', 3600);
  } else {
    state.continuous = false;
    toast('切回全回流状态（进出料阀关闭）', 'warn');
  }
}
/* 液位设定值调整（LIC 远设定） */
function setLevelSP(v) {
  state.levelSP = THREE.MathUtils.clamp(v, 0.3, 0.75);
}
/* 阶跃扰动：进料温度/浓度/进料量改变 → 观察釜温一阶惯性响应（第 4 章核心实验） */
function stepChange(label) {
  clearAlarm();
  state.respHist = [];
  pushResp();
  toast(`阶跃扰动【${label}】：观察釜温响应曲线（一阶惯性趋近新稳态）`, 'ok', 3400);
}

/* ch3 分支：不开搅拌升温 vs 先开搅拌再升温（开车升温步的联锁分支） */
function branchAction(key) {
  if (key === 'heat-no-stir') {
    state.stirOn = false;
    state.heatOn = true;
    state.branch.stirred = false;
    setAlarm('局部过热：未开搅拌直接升温，釜壁附近物料超温——搅拌必须先开（联锁）');
  } else if (key === 'heat-safe') {
    state.stirOn = true;
    state.heatOn = true;
    state.branch.stirred = true;
    clearAlarm();
    toast('✓ 规范操作：先确认搅拌开启，再升温', 'ok', 3200);
  } else if (key === 'stop-heat') {
    state.heatOn = false;
    state.cooling = true;
    P.jacket = 12;
    toast('异常处置：停止加热 + 夹套全量冷却（水温 12℃），釜温向低稳态回落', 'ok');
  }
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
    if (key === 'heat') { state.heatOn = true; state.stirOn = true; toast('① 升温：夹套加热+搅拌开启，釜温向操作稳态爬升', 'ok', 3000); }
    if (key === 'circ') { toggleLoop(); }
    if (key === 'switch') { state.level = Math.max(state.level, 0.45); toggleContinuous(); }
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      s.msg = '✓ 切连续开车顺序正确：升温 → 循环 → 连续';
      toast('切连续开车正确：升温 → 建立循环 → 切连续——稳态建立中', 'ok', 4200);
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
  state.sort = { progress: 0, done: false, lastWrong: null, msg: '按「升温→建立循环→切连续」顺序点选切连续开车步骤' };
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
  wrap.appendChild(el('div', 'sort-head', `开车顺序排序练习 <b>${state.sort.progress}/${SORT_STEPS.length}</b>`));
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
  front: { pos: [9, 9, 17], tgt: [0, 5, 0] },
  side: { pos: [17, 8, 8], tgt: [0, 5.4, 0] },
  left: { pos: [-18, 9, 6], tgt: [-3, 5.4, 0] },
  right: { pos: [18, 9, 6], tgt: [3, 5.4, 0] },
  top: { pos: [0, 26, 0.02], tgt: [0, 5, 0] },
  near: { pos: [4.4, 6.4, 8.0], tgt: [0, 5.2, 0] },
  far: { pos: [8, 14, 34], tgt: [0, 5.5, 0] },
  'head-near': { pos: [3.4, 12.4, 6.4], tgt: [0.6, 11.0, 0.3] },
  'agitator-near': { pos: [2.6, 4.6, 5.0], tgt: [0, 3.9, 0] },
  'valve-near': { pos: [6.4, 2.4, 5.6], tgt: [2.5, 0.9, 1.3] },
  'loop-near': { pos: [11.2, 7.4, 6.6], tgt: [4.4, 5.8, -1.2] },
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
  { q: '连续反应釜（CSTR）与间歇反应釜的本质区别是？', opts: ['CSTR 进出料连续不断，釜内维持稳态操作', 'CSTR 没有搅拌', '间歇釜温度更高', '没有区别'], correct: 0, why: '间歇釜一批一放；CSTR 进料/出料阀常开、日夜连续，操作目标从「走完一批流程」变成「把稳态守住」——本页第 2 章液位与稳态读数可对照。' },
  { q: '稳态运行中进料温度阶跃升高，釜温将如何变化？', opts: ['立即跳到新值', '按一阶惯性逐渐升到新稳态', '永远不变', '先降后升'], correct: 1, why: '釜温不能突变：dT/dt=(Tss−T)/τ，按时间常数 τ 逐渐趋近新稳态（本页第 4 章响应曲线可复现）。搅拌越快 τ 越小、响应越快。' },
  { q: '「一阶惯性」中时间常数 τ 变小意味着？', opts: ['响应变慢', '响应变快，釜温更快跟上新稳态', '超温风险消失', '转化率必然下降'], correct: 1, why: 'τ 小 = 曲线更快到位（约 3τ 达 95%）。本装置 τ≈6s 且随搅拌转速提高而缩短——加大搅拌既匀质又提速响应。' },
  { q: '出料阀由液位控制回路（LIC）自动调节，它的任务是？', opts: ['让出料量越 大越好', '把液位稳在设定值（55%）附近', '按釜温调节', '每班手动开关一次'], correct: 1, why: 'LIC 按液位偏差自动调出料阀开度：进料扰动使液位偏离后，回路把液位拉回设定值（本页第 2 章改进料量可看液位先偏后稳）。' },
  { q: 'CSTR 切连续开车的正确顺序是？', opts: ['切连续→升温→循环', '升温→建立循环→切连续', '循环→切连续→升温', '无所谓顺序'], correct: 1, why: '先升温到操作温度、再建立循环均化釜内条件，最后切连续进料——冷态直冲会让釜温掉底、产品不合格（本页第 3 章排序练习，顺序与间歇开车不同）。' },
  { q: '进料浓度阶跃升高过大的直接后果是？', opts: ['放热加大使釜温超过联锁值，安全阀起跳', '液位迅速排空', '搅拌自动加速', '釜压必然下降'], correct: 0, why: '浓度↑→反应放热↑→稳态温度上移；阶跃过大会把釜温顶过 86℃ 联锁线（本页第 4 章浓度阶跃实验可复现）——所以扰动要小步慢调。' },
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
  Object.assign(P, { stir: 220, jacket: 30, feed: 12, Tin: 45, CA: 1.0 });
  Object.assign(state, { T: 22, conv: 0, stirOn: false, heatOn: false, cooling: false, level: 0, valveUp: 0, stirW: 0, continuous: false, loopOn: false, levelSP: 0.55, respHist: [], respT0: 0 });
  state.branch = { stirred: null };
  state._valveAlarmed = false;
  sortReset();
  closeQuiz();
  toast('已重置：稳态工况/开车练习复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: 'CSTR 结构与部件',
  cam: { pos: [9, 9, 17], tgt: [0, 5, 0] },
  lesson: `<p>连续反应釜 CSTR（标准正文用词「反应器」）与间歇釜同一副骨架：<b>釜体、夹套、搅拌装置（电机+轴+桨）、安全阀、温度/压力仪表、回流冷凝系统</b>——差别在<b>进出料方式</b>：进料阀与出料阀<b>常开</b>，物料连续进、连续出，另有<b>外部循环管+循环泵</b>让釜内浓度温度均一。</p>
<p>釜体做了<span class="hl">剖视半透明处理</span>——能看到液相、搅拌桨与气泡；点击任意部件看名称与功能（新增「外部循环管」条目）。</p>
<p class="hl">连续操作的目标不是「走完一批」，而是<b>把稳态守住</b>：釜温、液位、转化率波动越小越好。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角观察 CSTR，重点看右侧外部循环管与循环泵；点击部件看名称与功能'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['设备类型', 'tp', '连续反应釜（CSTR）'],
      ['操作方式', 'op', '连续进出料·稳态'],
      ['传热方式', 'ht', '夹套冷/热媒'],
      ['安全附件', 'sv', '安全阀（联锁 86℃）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '稳态操作与液位控制',
  cam: { pos: [10, 10.5, 15], tgt: [0, 6.5, 0] },
  lesson: `<p>稳态是 CSTR 的日常（对应标准「★能根据工艺变化调节工艺参数」）：<b>进料阀常开（12 L/min）→ 出料阀由液位回路 LIC 自动调节 → 液位稳在 55%</b>。三个被控量：</p>
<ul><li><b>液位</b>：LIC 按偏差调出料阀——进料量扰动让液位先偏离、再被拉回</li>
<li><b>釜温</b>：由进料温度/浓度/夹套水温的热平衡决定稳态点</li>
<li><b>转化率</b>：随釜温稳定后趋于定值（本釜稳态约 55%）</li></ul>
<p><span class="hl">先「切连续」再拉进料量滑块：看液位先升后稳、出料自动跟上的回路作用。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('⇄ 切连续（进出料常开）', () => toggleContinuous(), true));
    c.appendChild(mkSlider({ label: '进料量', min: 4, max: 22, step: 1, value: P.feed, unit: ' L/min', onInput: (v) => { P.feed = v; } }));
    c.appendChild(mkSlider({ label: '液位设定值', min: 30, max: 75, step: 5, value: 55, unit: ' %', fmt: (v) => v.toFixed(0), onInput: (v) => setLevelSP(v / 100) }));
    c.appendChild(mkHint('连续运行中进料/出料阀保持常开——「出料」不再是批次动作，而是 LIC 回路的自动调节'));
  },
  enter() { if (state.sort.done) state.continuous = true; state.level = Math.max(state.level, 0.45); },
  hud(box) {
    const c = hudCard([
      ['运行方式', 'md', state.continuous ? '连续稳态' : '切连续前'],
      ['液位', 'lv', `${Math.round(state.level * 100)} %`],
      ['出料阀开度', 'ov', state.continuous ? 'LIC 自动' : '关'],
      ['釜温', 'T', `${state.T.toFixed(1)} ℃`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.md.innerHTML = state.continuous ? '<span class="ev-good">连续稳态</span>' : '切连续前';
    const lvBad = state.level > 0.68 || state.level < 0.42;
    c.lv.innerHTML = `${Math.round(state.level * 100)} %${lvBad ? ' <span class="ev-bad">超限</span>' : ''}`;
    c.ov.textContent = state.continuous ? 'LIC 自动' : '关';
    c.T.textContent = `${state.T.toFixed(1)} ℃`;
  },
});

CHAPTERS.push({
  title: '切连续开车排序（三步）',
  cam: { pos: [4.4, 6.4, 8.0], tgt: [0, 5.2, 0] },
  lesson: `<p>CSTR 切连续开车三步（对应标准「★能按指令完成正常开车」）——<b>与间歇开车（投料→升温→…→出料）顺序不同</b>：</p>
<ul><li><b>① 升温</b>：夹套加热+搅拌开启，釜温一阶爬升至操作稳态约 78℃</li>
<li><b>② 建立循环</b>：启动外部循环泵，釜内浓度温度均一（泵叶轮转起来）</li>
<li><b>③ 切连续</b>：进料/出料阀切常开，转入稳态操作</li></ul>
<p><span class="hl">排序练习</span>：三步已打乱，按正确顺序点选，错序即时拦截并给原因。升温步另有联锁分支：<b>不开搅拌升温 → 局部过热告警</b>（按钮可复现）。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    c.appendChild(mkBtn('↺ 重排练习', () => sortReset()));
    const cap = el('div', 'gj-step-cap', '联锁分支：先点「不开搅拌直接升温（错误）」看局部过热告警，再点「先开搅拌再升温（规范）」恢复。');
    const steps = el('div', 'gj-steps');
    const mk = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        branchAction(key);
        cap.textContent = key === 'heat-no-stir'
          ? '告警中：釜温异常加速上升。点「先开搅拌再升温」恢复规范操作。'
          : (key === 'heat-safe' ? '✓ 规范路径：搅拌+加热同时生效，温升平缓可控。' : '已停止加热并全量冷却。');
      });
      steps.appendChild(b);
      return b;
    };
    steps.append(mk('不开搅拌直接升温（错误）', 'heat-no-stir'), mk('先开搅拌再升温（规范）', 'heat-safe'), mk('停止加热+冷却', 'stop-heat'));
    c.append(cap, steps);
    c.appendChild(mkSlider({ label: '搅拌转速', min: 60, max: 320, step: 10, value: P.stir, unit: ' r/min', onInput: (v) => { P.stir = v; } }));
    c.appendChild(mkHint('先试试点「③ 切连续」看拦截效果——升温循环都没建立，切了也是白切'));
  },
  enter() { refreshSortUI(); },
  hud(box) {
    const c = hudCard([
      ['开车进度', 'pg', '0/3'],
      ['釜温', 'T', `${state.T.toFixed(1)} ℃`],
      ['循环泵', 'lp', state.loopOn ? '运转' : '停'],
      ['运行方式', 'md', state.continuous ? '连续' : '切连续前'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${state.sort.progress}/3`;
    c.T.textContent = `${state.T.toFixed(1)} ℃`;
    c.lp.innerHTML = state.loopOn ? '<span class="ev-good">运转</span>' : '<span class="ev-bad">停</span>';
    c.md.innerHTML = state.continuous ? '<span class="ev-good">连续</span>' : '切连续前';
  },
});

CHAPTERS.push({
  title: '稳态扰动实验（阶跃响应）',
  cam: { pos: [7.4, 4.4, 11.0], tgt: [1, 3.4, 0.6] },
  lesson: `<p>稳态扰动实验（对应标准「★能根据工艺变化调节工艺参数」）——本变体核心交互：</p>
<ul><li><b>阶跃</b>：把进料温度/浓度从 A 值一步改到 B 值，观察釜温响应</li>
<li><b>一阶惯性</b>：dT/dt = (Tss−T)/τ——釜温<b>不能突变</b>，按时间常数 τ 逐渐趋近新稳态（约 3τ 达 95%）</li>
<li>搅拌越快 τ 越小、响应越快；扰动越大离联锁线越近（本釜联锁 86℃）</li></ul>
<p><span class="hl">先点「切连续+建立稳态」让釜温稳在 78℃，再做阶跃：看响应曲线从旧稳态滑向新稳态。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('▶ 切连续+建立稳态（78℃）', () => steadyPrep(), true));
    c.appendChild(mkWideBtn('⚡ 阶跃：进料温度 45→60℃', () => { P.Tin = 60; stepChange('Tin 45→60℃'); }, true));
    c.appendChild(mkWideBtn('⚡ 阶跃：进料浓度 1.0→1.3', () => { P.CA = 1.3; stepChange('CA 1.0→1.3'); }, true));
    c.appendChild(mkWideBtn('↩ 扰动复原', () => { P.Tin = 45; P.CA = 1.0; stepChange('复原 45℃/1.0'); }));
    const pvBox = el('div', 'gj-panel');
    ensureRespChart();
    pvBox.appendChild(respChartCv);
    c.append(pvBox, mkSlider({ label: '搅拌转速（影响 τ）', min: 60, max: 320, step: 10, value: P.stir, unit: ' r/min', onInput: (v) => { P.stir = v; } }), mkHint('曲线绿线=釜温、灰虚线=稳态目标 Tss；浓度阶跃+1.3 会顶到联锁线，看安全阀'));
  },
  enter() { if (state.continuous && !state.heatOn) { state.heatOn = true; state.stirOn = true; state.loopOn = true; } ensureRespChart(); },
  hud(box) {
    const c = hudCard([
      ['釜温', 'T', `${state.T.toFixed(1)} ℃`],
      ['稳态目标 Tss', 'ts', `${calcTss().toFixed(1)} ℃`],
      ['时间常数 τ', 'ta', `${calcTau().toFixed(1)} s`],
      ['转化率', 'cv', `${(state.conv * 100).toFixed(0)} %`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const near = Math.abs(state.T - calcTss()) < 1.5;
    c.T.innerHTML = `${state.T.toFixed(1)} ℃${near ? ' <span class="ev-good">≈稳态</span>' : ' <span class="ev-bad">过渡中</span>'}`;
    c.ts.textContent = `${calcTss().toFixed(1)} ℃`;
    c.ta.textContent = `${calcTau().toFixed(1)} s`;
    c.cv.textContent = `${(state.conv * 100).toFixed(0)} %`;
  },
});

CHAPTERS.push({
  title: '温度-压力联锁保护',
  cam: { pos: [3.4, 12.4, 6.4], tgt: [0.6, 11.0, 0.3] },
  lesson: `<p>温度-压力联锁（对应标准「故障判断：能判断导致联锁动作的原因」）：</p>
<ul><li>釜压随釜温上升：P = 1 + (T-25)/70×0.6（教学近似）</li>
<li><b>T ≥ 86℃</b> → 超温联锁 → <b>安全阀起跳</b>泄放（红色阀瓣弹起 + 蒸汽）——连续操作稳态 78℃、窗口只有 8℃，比间歇釜（92℃ 联锁）更窄，扰动余量更小</li>
<li>安全阀是最后防线：靠的是开车前的备用状态确认与稳态控制质量</li></ul>
<p><span class="hl">点「超温实验」亲眼看安全阀起跳；连续操作的处置口诀：降负荷、强化移热、找扰动源。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('🔥 超温实验（演示联锁）', () => overheatDemo(), true));
    c.appendChild(mkWideBtn('❄ 停加热+全量冷却（处置）', () => branchAction('stop-heat')));
    c.appendChild(mkHint('安全阀起跳后：釜温回落、阀瓣复位；复盘是哪个扰动（浓度/进料温度/夹套）顶破了窗口'));
  },
  enter() {},
  hud(box) {
    const c = hudCard([
      ['釜温', 'T', `${state.T.toFixed(1)} ℃`],
      ['釜压', 'P', `${calcP().toFixed(2)} MPa`],
      ['联锁值', 'il', 'T≥86℃ 起跳'],
      ['安全阀', 'sv', state.valveUp > 0.2 ? '起跳泄放' : '备用'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.T.innerHTML = `${state.T.toFixed(1)} ℃${state.T >= 86 ? ' <span class="ev-bad">超温</span>' : ''}`;
    c.P.textContent = `${calcP().toFixed(2)} MPa`;
    c.sv.innerHTML = state.valveUp > 0.2 ? '<span class="ev-bad">起跳泄放</span>' : '<span class="ev-good">备用</span>';
  },
});

CHAPTERS.push({
  title: '异常工况处置',
  cam: { pos: [-9, 10, 15], tgt: [-2, 6, 0] },
  lesson: `<p>连续操作三类典型异常（对应标准「故障判断与处理」）：</p>
<ul><li><b>超温超压</b>：降负荷/强化移热 → 必要时泄压 → 查扰动源（联锁动作原因判断）</li>
<li><b>搅拌跳停</b>：立即停止加热，防局部过热；循环泵同步检查</li>
<li><b>液位失控</b>：出料阀/LIC 故障 → 液位超限——切手动、降进料、保液位</li></ul>
<p>三条演练按钮对应三种典型异常，处置正确与否有即时反馈。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '点任意异常注入按钮，再用处置按钮完成演练。');
    const steps = el('div', 'gj-steps');
    const mk = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        if (key === 'inject-overheat') { state.stirOn = true; state.heatOn = true; state.CA !== undefined && (P.CA = 1.35); state.continuous = true; toast('异常注入：进料浓度阶跃过大，反应放热陡增！', 'warn', 3000); state.cooling = false; }
        if (key === 'inject-stirfail') { state.stirOn = false; state.loopOn = false; state.heatOn = true; toast('异常注入：搅拌跳停+循环泵停，釜温将局部过热！', 'warn', 3000); }
        if (key === 'inject-levelhi') { state.continuous = true; state.level = 0.72; toast('异常注入：出料阀卡涩，液位冲过高限 68%！', 'warn', 3000); }
        if (key === 'handle') {
          state.heatOn = false;
          state.cooling = true;
          P.jacket = 12;
          P.CA = 1.0;
          state.level = Math.min(state.level, 0.6);
          clearAlarm();
          cap.innerHTML = '<b style="color:#3fa96f">处置完成：停加热、全量冷却、浓度回位、液位压回设定。</b>复盘：哪个扰动顶破了窗口？';
        }
      });
      steps.appendChild(b);
      return b;
    };
    steps.append(mk('注入异常：浓度阶跃超温', 'inject-overheat'), mk('注入异常：搅拌跳停', 'inject-stirfail'), mk('注入异常：液位冲高', 'inject-levelhi'), mk('✓ 处置：停加热+全冷却+复位', 'handle'));
    c.append(cap, steps, mkHint('处置后回看第 4 章：确认釜温响应曲线回到稳态'));
  },
  hud(box) {
    const c = hudCard([
      ['釜温', 'T', `${state.T.toFixed(1)} ℃`],
      ['液位', 'lv', `${Math.round(state.level * 100)} %`],
      ['冷却', 'cl', state.cooling ? '全量' : '关'],
      ['异常状态', 'al', state.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.T.innerHTML = `${state.T.toFixed(1)} ℃${state.T >= 86 ? ' <span class="ev-bad">超温</span>' : ''}`;
    const lvBad = state.level > 0.68 || state.level < 0.42;
    c.lv.innerHTML = `${Math.round(state.level * 100)} %${lvBad ? ' <span class="ev-bad">超限</span>' : ''}`;
    c.cl.innerHTML = state.cooling ? '<span class="ev-good">全量</span>' : '关';
    c.al.innerHTML = state.alarm ? '<span class="ev-bad">有告警</span>' : '无';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-8, 14, 26], tgt: [0, 6, 0] },
  lesson: `<p>化工总控工安全十条（连续操作口径，对应标准基本要求·安全生产与环境保护知识）：</p>
<div class="gj-safe">
<div>进入装置区戴安全帽，接触物料戴防护手套</div>
<div>开车前确认安全阀、爆破膜等安全附件备用</div>
<div>切连续严格按「升温→循环→切连续」顺序执行</div>
<div>升温先开搅拌，防止局部过热</div>
<div>进料温度/浓度扰动小步慢调，禁止大幅阶跃</div>
<div>液位高限/低限告警立即查 LIC 与出料阀</div>
<div>超温超压先降负荷、强化移热再查扰动源</div>
<div>安全阀起跳后必须复盘原因并记录</div>
<div>停车按「切回流→停进料→降温→倒空置换」执行</div>
<div>「三废」按规处置，禁止直排</div>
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

/* 超温实验（联锁阈值 86℃） */
function overheatDemo() {
  state.stirOn = true;
  state.heatOn = true;
  state.cooling = false;
  state.continuous = true;
  P.CA = 1.35;
  state.T = Math.max(state.T, 84);
  toast('超温实验：釜温将冲过联锁值 86℃，观察安全阀起跳', 'warn', 3200);
}

/* 稳态预备（第 4 章阶跃实验前置）：一步到位建立连续稳态（幂等，可重复点击） */
function steadyPrep() {
  state.stirOn = true;
  state.loopOn = true;
  state.heatOn = true;
  state.level = Math.max(state.level, 0.45);
  state.continuous = true;
  P.Tin = 45; P.CA = 1.0;
  clearAlarm();
  toast('稳态预备：连续切通+扰动归零，等待釜温稳到 78℃ 再做阶跃', 'ok', 3600);
}

/* 釜温阶跃响应曲线（2D canvas，本变体核心读数） */
let respChartCv = null, respChartCtx = null;
function ensureRespChart() {
  if (respChartCv) return;
  respChartCv = document.createElement('canvas');
  respChartCv.width = 300; respChartCv.height = 170;
  respChartCv.style.width = '100%';
  respChartCtx = respChartCv.getContext('2d');
}
function drawRespChart() {
  ensureRespChart();
  const c = respChartCtx;
  c.clearRect(0, 0, 300, 170);
  c.strokeStyle = '#5a6672'; c.lineWidth = 1;
  c.strokeRect(34, 12, 250, 130);
  c.fillStyle = '#9aa4ae'; c.font = '10px ui-monospace, monospace';
  c.fillText('T ℃', 8, 20);
  c.fillText('时间 →', 240, 158);
  const h = state.respHist;
  const lo = 40, hi = 96;
  const yOf = (t) => 142 - ((THREE.MathUtils.clamp(t, lo, hi) - lo) / (hi - lo)) * 126;
  // 联锁线 86℃（红虚线）
  c.strokeStyle = 'rgba(201,68,56,0.7)'; c.setLineDash([4, 3]);
  c.beginPath(); c.moveTo(34, yOf(86)); c.lineTo(284, yOf(86)); c.stroke();
  c.setLineDash([]);
  c.fillStyle = '#c94438'; c.fillText('联锁 86', 252, yOf(86) - 4);
  // 稳态目标线 Tss（灰虚线）
  const tss = calcTss();
  c.strokeStyle = 'rgba(154,164,174,0.75)'; c.setLineDash([3, 3]);
  c.beginPath(); c.moveTo(34, yOf(tss)); c.lineTo(284, yOf(tss)); c.stroke();
  c.setLineDash([]);
  c.fillStyle = '#9aa4ae'; c.fillText(`Tss ${tss.toFixed(0)}`, 40, yOf(tss) - 4);
  // 响应曲线
  if (h.length > 1) {
    c.strokeStyle = '#3fa96f'; c.lineWidth = 2;
    c.beginPath();
    const n = h.length;
    for (let i = 0; i < n; i++) {
      const px = 34 + (i / Math.max(80, n - 1)) * 250;
      const py = yOf(h[i]);
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.stroke();
    c.fillStyle = '#e8b04a';
    const lx = 34 + ((n - 1) / Math.max(80, n - 1)) * 250;
    c.beginPath(); c.arc(lx, yOf(h[n - 1]), 3.5, 0, 7); c.fill();
    c.fillText(`${h[n - 1].toFixed(1)}℃`, Math.min(262, lx + 5), yOf(h[n - 1]) - 6);
  } else {
    c.fillStyle = '#5a6672'; c.font = '12px ui-monospace, monospace';
    c.fillText('做一次阶跃扰动，曲线从这里开始', 60, 80);
  }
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
    const key = 'edulab-gjcstr-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'head-near', 'agitator-near', 'valve-near', 'loop-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 1) { // 稳态章起有液位与连续态
      state.level = 0.55;
      state.stirOn = true;
      state.continuous = true;
    }
    if (i >= 2) { state.loopOn = true; state.heatOn = true; }  // 开车章起循环建立
    if (i === 3) { // 扰动章：预填一阶响应曲线（Tin 阶跃 45→60 后向 Tss≈85.5 趋近中）
      P.Tin = 60;
      for (let k = 0; k <= 40; k++) state.respHist.push(+(70 + (85.5 - 70) * (1 - Math.exp(-k / 13))).toFixed(1));
      state.T = state.respHist[state.respHist.length - 1];
      state.conv = 0.62;
    }
    if (i === 4) { state.T = 88; state.conv = 0.68; }          // 联锁章：高温色变
    if (i === 4) { state.T = 88; state.valveUp = 1; }          // 联锁章：安全阀起跳态
    if (i === 5) { state.T = 60; state.level = 0.7; }          // 异常章：液位超限演示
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
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); drawRespChart(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API ============================== */

window.__gjReactorCstr = {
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
  branchAction,
  toggleStir,
  toggleHeat,
  toggleCooling,
  toggleContinuous,
  toggleLoop,
  steadyPrep,
  stepChange,
  setLevelSP,
  overheatDemo,
  simStep(sec) { const n = Math.round(sec / 0.05); for (let i = 0; i < n; i++) stepSim(0.05); }, // 冒烟确定性时间推进
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      T: +state.T.toFixed(1),
      P: +calcP().toFixed(2),
      conv: +(state.conv * 100).toFixed(0),
      level: +(state.level * 100).toFixed(0),
      levelSP: +(state.levelSP * 100).toFixed(0),
      tss: +calcTss().toFixed(1),
      tau: +calcTau().toFixed(1),
      Tin: P.Tin, CA: P.CA, feed: P.feed, jacket: P.jacket, stir: P.stir,
      stirOn: state.stirOn,
      heatOn: state.heatOn,
      cooling: state.cooling,
      continuous: state.continuous,
      loopOn: state.loopOn,
      valveUp: +state.valveUp.toFixed(2),
      alarm: state.alarm,
      respLen: state.respHist.length,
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
  vesselBuild();
  jacketBuild();
  liquidBuild();
  agitatorBuild();
  nozzlesBuild();
  drainBuild();
  loopBuild();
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
  window.__gjReactorCstr.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-reactor-cstr] boot failed:', err);
}
window.addEventListener('resize', onResize);
