/* EduLab · 工匠学院 lab-gj-battery-maintenance.js — 电池系统维修保养三维互动实训（电池及电池系统维修保养师方向·绿色职业）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-57 ev-battery 骨架上整编，场景为储能电池柜重建）。
   培训依据：《电池及电池系统维修保养师国家职业技能标准》（2025 年版）职业编码 4-12-01-03（人社厅发〔2025〕35 号颁布，绿色职业）。
     页面只引用标准名称与编码作培训依据；知识点对应「电池系统电性能状态评估（SOC/内阻/SOH）」「电池系统均衡维护
     操作」「储能单元连接及采样线可靠性」「绝缘防护及检测」「维修现场消防安全管理」「组件维修、更换操作」层级，
     不编造条目号；术语（电池簇/PCS 变流器/BMS/采样线/均衡/热失控/内阻/消防联动）与标准用词一致。
   教学核心：储能电池柜剖视（电池簇 8 层/PCS 变流器/BMS/消防管线/空调）+ 剖视电池包（模组/采样线/液冷板）+
     SOC·内阻 → SOH 容量健康度与均衡策略联动 + 热失控三级预警（45/60/75℃ → 预警/告警/消防联动）+
     内阻检测超限 → 均衡维护 vs 更换模组决策分支（双向冒烟断言）。
   教学参数：内阻基准 0.8 mΩ（模组级，教学值），超限判据 = 基准×1.5；SOH = 100 − max(0, 内阻倍率−1)×25（教学式）；
     温度动态 = 环境温 + 倍率²×内阻倍率×k 发热（教学压缩），热失控三级阈值 45/60/75℃（教学分档）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 电池系统教学基准（教学口径）
const SPEC = {
  socNom: 62,        // 默认 SOC %
  rBase: 0.8,        // 模组内阻基准 mΩ（教学值）
  rLimit: 1.5,       // 内阻超限判据：实测 > 基准 × 1.5
  t1: 45, t2: 60, t3: 75, // 热失控三级阈值 ℃（教学分档）
};

// 充放电倍率档（储能工况：削峰填谷慢充慢放 / 标准功率 / 高功率）
const RATES = [
  { key: '0.5C', rate: 0.5, label: '0.5C 削峰填谷', desc: '储能电站常用工况：发热小、寿命友好' },
  { key: '1C', rate: 1.0, label: '1C 标准功率', desc: '标准充放功率：温升可控' },
  { key: '2C', rate: 2.0, label: '2C 高功率', desc: '高功率工况：发热∝I²急剧增大，需冷却支撑' },
];

const P = { soc: 62, rMul: 1.0, rateIdx: 1, heatRun: false, decided: '' }; // SOC / 内阻倍率 / 倍率档 / 异常温升注入 / 决策结果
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器缺少 WebGL2 支持，3D 电池包渲染不可用。<br>请改用较新版本的 Chrome / Edge / Safari 打开本页。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 60, 180);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(12, 15, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 1, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -30; keyLight.shadow.camera.right = 30;
  keyLight.shadow.camera.top = 30; keyLight.shadow.camera.bottom = -30;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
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
  const win = new THREE.Mesh(new THREE.PlaneGeometry(28, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(16, 14, 20); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  frame: () => stdMat(0x39424b, 0.6, 0.4),           // 电池包框架（深灰铝型材）
  rubber: () => stdMat(0x23282d, 0.9, 0.02),         // 密封条
  cellBlue: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb6c4, roughness: 0.36, metalness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3 }), // 方形铝壳电芯
  cellTop: () => stdMat(0xc2c9cf, 0.4, 0.7),         // 电芯顶盖（极柱侧）
  tabPos: () => stdMat(0xb08d3e, 0.35, 0.78),        // 正极极柱（铜排）
  tabNeg: () => stdMat(0xa9b4ba, 0.4, 0.75),         // 负极极柱（镍排）
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),         // 模组端板/支架（亮铝）
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),      // 深色金属件
  hvOrange: () => new THREE.MeshPhysicalMaterial({ color: 0xd97a2a, roughness: 0.5, metalness: 0.1, clearcoat: 0.3 }), // 高压线缆（EV 橙）
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),            // 冷却水管接头
  coolant: () => new THREE.MeshPhysicalMaterial({ color: 0x64c8e8, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.55 }), // 冷却液
  plate: () => stdMat(0xa5adb4, 0.42, 0.72),         // 液冷板铝板
  panel: () => stdMat(0x2f5a3c, 0.55, 0.2),          // BMS 采样板（绿）
  chip: () => stdMat(0x1c2126, 0.5, 0.3),            // BMS 芯片黑
  relayCase: () => new THREE.MeshPhysicalMaterial({ color: 0x8a6a3a, roughness: 0.5, metalness: 0.25, clearcoat: 0.3 }), // 高压配电盒外壳
  busbar: () => stdMat(0xb08d3e, 0.35, 0.82),        // 高压母排（铜）
  ion: () => new THREE.MeshStandardMaterial({ color: 0x7ee0d0, emissive: 0x2a8a7a, emissiveIntensity: 1.6, roughness: 0.25 }), // 锂离子粒子
  ghostBlock: () => new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  ghostHead: () => new THREE.MeshStandardMaterial({ color: 0xa8c0cc, roughness: 0.6, metalness: 0.04, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  blockEdge: () => stdMat(0x5f707c, 0.5, 0.35),
  rod: () => new THREE.MeshPhysicalMaterial({ color: 0xb8bec4, roughness: 0.34, metalness: 0.72, clearcoat: 0.5, clearcoatRoughness: 0.24 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
  screenBezel: () => stdMat(0x242a30, 0.5, 0.4),     // 显示屏边框
  lampGlow: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 }), // 继电器状态灯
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
  { key: 'cabinet', name: '储能电池柜体', anchor: [0, 17, 5], desc: '电池簇的承载与防护壳体：柜门/立柱/层架横梁；维修前须确认柜体接地可靠、警示标识完好（对应「作业环境安全要求」）。' },
  { key: 'rack', name: '电池簇（8 层电池包架）', anchor: [-5.2, 17, 0], desc: '电池簇 = 多个电池包串联组成的储能单元：同簇电池包经汇流排串联升压；「检查系统次级储能单元连接」是维保基础项。' },
  { key: 'pack', name: '电池包（剖视教学件）', anchor: [1.5, 11, 0], desc: '簇内基本单元：壳体内含 4 个模组与液冷板；维保中可整包抽出更换（对应「组件维修、更换操作」）。' },
  { key: 'module', name: '电芯模组（特写）', anchor: [1.5, 10.4, 2.6], desc: '模组 = 端板夹紧的电芯组：内阻是模组健康度的关键指标——内阻增大伴随容量衰减与发热加剧。' },
  { key: 'sample', name: '采样线束', anchor: [1.5, 12.3, 2.2], desc: '从各模组采样点到 BMS 的电压/温度采集线：「电池系统内储能单元连接及采样线可靠」是标准明确要求。' },
  { key: 'bms', name: 'BMS 电池管理单元', anchor: [0, 31.5, 3], desc: '采集每串电压/温度、计算 SOC/SOH、执行均衡策略、热失控三级预警判断——储能系统的「大脑」。' },
  { key: 'pcs', name: 'PCS 双向变流器', anchor: [12.5, 10, 0], desc: 'PCS 双向变流器：充电时 AC→DC 整流储能、放电时 DC→AC 并网馈电——「削峰填谷」的电力变换核心。' },
  { key: 'busbar', name: '直流母排', anchor: [8.7, 7, 0], desc: '柜体与 PCS 之间的直流连接铜排：大电流路径，连接可靠性检查与绝缘防护是维保重点项目。' },
  { key: 'fire', name: '消防管线（喷头）', anchor: [0, 32.8, -3], desc: '柜内消防管路与喷头：热失控三级触发后联动喷放灭火介质（对应「维修现场消防安全管理」）。' },
  { key: 'exting', name: '灭火气瓶', anchor: [-4, 35.6, -2.5], desc: '柜顶灭火介质储存瓶组：压力表读数须在绿区，定期检查瓶组压力与管路密封。' },
  { key: 'hvac', name: '工业空调（温控）', anchor: [-11.5, 15, 0], desc: '柜内温控核心：电池簇发热经空调换热排出；温控失效会加速容量衰减并推高热失控风险。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 储能电池柜建模 ============================== */

const machine = new THREE.Group();
let bmsBoard, packShell, moduleRow = [], sprayDots = [], sprayT = 0, pumpRotor = null;
const spinGroups = [];

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

/* 柜体材质（独立表） */
const CME = {
  cab: () => stdMat(0x51616f, 0.5, 0.45),
  cabDark: () => stdMat(0x39434d, 0.55, 0.4),
  rack: () => stdMat(0x6a7683, 0.45, 0.5),
  packBox: () => stdMat(0x7d8a94, 0.42, 0.5),
  packGhost: () => new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.5, metalness: 0.1, transparent: true, opacity: 0.14, depthWrite: false }),
  cell: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb6c4, roughness: 0.36, metalness: 0.55, clearcoat: 0.4 }),
  tab: () => stdMat(0xb08d3e, 0.35, 0.78),
  panel: () => stdMat(0x2f5a3c, 0.55, 0.2),
  red: () => stdMat(0xb0413a, 0.45, 0.3),
  white: () => stdMat(0xd8dde2, 0.5, 0.1),
  grille: () => stdMat(0x2c343c, 0.7, 0.25),
  lamp: (hex, em) => new THREE.MeshStandardMaterial({ color: hex, emissive: em, emissiveIntensity: 1.2, roughness: 0.4 }),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(50, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(mesh(box(44, 0.3, 26), CME.cabDark(), { p: [2, 0.15, -1], recv: true })); // 设备基础平台
  machine.add(g);
}

/* 柜体（五面板正面开）+ 8 层横梁 + 柜门 */
function cabBuild() {
  const g = partGroup(machine, 'cabinet');
  g.add(bakedMesh([
    [box(16.6, 0.5, 10.6), 0, 34.2, 0],
    [box(16.6, 0.5, 10.6), 0, 0.25, 0],
    [box(0.5, 34.7, 10.6), -8.05, 17, 0],
    [box(0.5, 34.7, 10.6), 8.05, 17, 0],
    [box(16.6, 34.7, 0.5), 0, 17, -5.05],
  ], CME.cab()));
  for (let i = 0; i < 8; i++) g.add(mesh(box(15.4, 0.4, 9.6), CME.rack(), { p: [0, 1.2 + i * 4, 0] }));
  g.add(mesh(box(7.6, 34, 0.35), CME.cabDark(), { p: [-11.6, 17, 4.9], r: [0, 0.9, 0] })); // 打开的柜门
  g.add(mesh(box(1.2, 2.4, 0.2), CME.grille(), { p: [-8.4, 17, 5.05] })); // 铭牌
}

/* 电池簇：7 层实体电池包（层 3 为剖视教学件） */
function racksBuild() {
  const g = partGroup(machine, 'rack');
  for (let i = 0; i < 8; i++) {
    if (i === 2) continue;
    const y = 2.5 + i * 4;
    g.add(mesh(box(12, 2.5, 7.5), CME.packBox(), { p: [0, y, -0.5], cast: true }));
    g.add(mesh(box(12.2, 0.3, 7.7), CME.cabDark(), { p: [0, y + 1.25, -0.5] }));
    g.add(mesh(box(0.8, 0.5, 0.4), CME.tab(), { p: [-5.4, y + 0.6, 3.1] })); // 簇间汇流排极柱
    g.add(mesh(box(0.8, 0.5, 0.4), CME.tab(), { p: [5.4, y + 0.6, 3.1] }));
  }
}

/* 剖视电池包（层 3）：ghost 壳 + 4 模组 + 液冷板 */
function packBuild() {
  packShell = partGroup(machine, 'pack');
  packShell.add(mesh(box(12, 2.5, 7.5), CME.packGhost(), { p: [0, 11, -0.5] }));
  for (let m = 0; m < 4; m++) {
    const x = -4.2 + m * 2.8;
    packShell.add(mesh(box(2.5, 1.9, 6.6), CME.cell(), { p: [x, 11.1, -0.5], cast: true }));
    packShell.add(mesh(box(2.5, 0.3, 6.6), CME.cabDark(), { p: [x, 12.0, -0.5] }));
    moduleRow.push(x);
  }
  packShell.add(mesh(box(11.6, 0.25, 7.1), CM.plate ? CM.plate() : CME.rack(), { p: [0, 9.9, -0.5] })); // 液冷板
}

/* 特写模组（柜外地面教学件）：3 电芯 + 端板 + 极柱 */
function moduleBuild() {
  const g = partGroup(machine, 'module');
  g.add(bakedMesh([
    [box(0.5, 2.2, 3.2), -2.0, 1.1, 0],
    [box(0.5, 2.2, 3.2), 2.0, 1.1, 0],
    [box(0.9, 2.0, 2.8), -1.15, 1.15, 0],
    [box(0.9, 2.0, 2.8), 0, 1.15, 0],
    [box(0.9, 2.0, 2.8), 1.15, 1.15, 0],
  ], CME.cell()));
  g.add(mesh(box(0.35, 0.5, 0.5), CME.tab(), { p: [-2.0, 2.2, 1.0] }));
  g.add(mesh(box(0.35, 0.5, 0.5), CME.tab(), { p: [-2.0, 2.2, -1.0] }));
  g.position.set(1.5, 0, 8.2);
}

/* 采样线束（从各模组到 BMS 的采样线） */
function sampleBuild() {
  const g = partGroup(machine, 'sample');
  for (const x of moduleRow) {
    g.add(mesh(cyl(0.07, 0.07, 18.6, 8), CM.hvOrange ? CM.hvOrange() : CME.tab(), { p: [x, 21.4, 2.9] }));
  }
  g.add(mesh(box(7.2, 0.4, 0.5), CME.grille(), { p: [0, 12.4, 3.1] })); // 底部采样线槽
  g.add(mesh(box(7.2, 0.4, 0.5), CME.grille(), { p: [0, 30.6, 3.1] })); // 顶部入 BMS 线槽
}

/* BMS 单元（柜顶内侧） */
function bmsBuild() {
  bmsBoard = partGroup(machine, 'bms');
  bmsBoard.add(mesh(box(5.5, 2.0, 3.2), CME.cabDark(), { p: [0, 31.5, 2.6] }));
  bmsBoard.add(mesh(box(5.0, 1.4, 0.15), CME.panel(), { p: [0, 31.5, 4.25] }));
  bmsBoard.add(mesh(box(1.1, 0.9, 0.12), CME.lamp(0x3f9d5c, 0x0d3a1c), { p: [-1.6, 31.5, 4.34] }));
  bmsBoard.add(mesh(box(1.1, 0.9, 0.12), CME.lamp(0xc79a3a, 0x4d3405), { p: [0, 31.5, 4.34] }));
  bmsBoard.add(mesh(box(1.1, 0.9, 0.12), CME.lamp(0xb8433a, 0x5a100c), { p: [1.6, 31.5, 4.34] }));
}

/* PCS 双向变流器柜（右侧） */
function pcsBuild() {
  const g = partGroup(machine, 'pcs');
  g.add(bakedMesh([
    [box(6.4, 20, 8), 0, 10, 0],
    [box(5.4, 3.4, 0.2), 0, 16.5, 4.05],
    [box(5.4, 2.2, 0.15), 0, 6, 4.08],
  ], CME.cab()));
  g.add(mesh(box(2.6, 1.4, 0.14), CME.lamp(0x3f9d5c, 0x0d3a1c), { p: [0, 6.4, 4.16] }));
  for (let i = 0; i < 5; i++) g.add(mesh(box(5.2, 0.18, 0.2), CME.grille(), { p: [0, 14.2 + i * 0.62, 4.12] })); // 散热格栅
  g.position.set(12.5, 0, 0);
}

/* 直流母排（柜体↔PCS） */
function busBuild() {
  const g = partGroup(machine, 'busbar');
  g.add(bakedMesh([
    [box(1.6, 0.4, 0.35), 0, 7.6, 2.6],
    [box(1.6, 0.4, 0.35), 0, 7.0, 0],
    [box(1.6, 0.4, 0.35), 0, 6.4, -2.6],
  ], CME.tab()));
  g.position.set(8.7, 0, 0);
}

/* 消防管线 + 喷头 */
function fireBuild() {
  const g = partGroup(machine, 'fire');
  g.add(mesh(cyl(0.35, 0.35, 15, 12), CME.red(), { p: [0, 33.2, -3.4], r: [0, 0, Math.PI / 2] }));
  for (const x of [-5.4, -1.8, 1.8, 5.4]) {
    g.add(mesh(cyl(0.14, 0.28, 0.7, 10), CME.white(), { p: [x, 32.4, -3.4] }));
  }
}

/* 灭火气瓶（柜顶） */
function extingBuild() {
  const g = partGroup(machine, 'exting');
  for (const x of [-5.4, -2.6]) {
    g.add(mesh(cyl(1.0, 1.0, 3.2, 16), CME.white(), { p: [x, 35.6, -2.5], cast: true }));
    g.add(mesh(cyl(0.22, 0.22, 0.7, 8), CME.tab(), { p: [x, 37.5, -2.5] }));
  }
}

/* 工业空调（柜左侧挂壁） */
function hvacBuild() {
  const g = partGroup(machine, 'hvac');
  g.add(mesh(box(2.4, 6.4, 8), CME.white(), { p: 0, r: [0, 0, 0] }));
  g.add(mesh(box(0.3, 5.2, 7.2), CME.grille(), { p: [-1.15, 0, 0] }));
  for (let i = 0; i < 6; i++) g.add(mesh(cyl(1.9, 1.9, 0.16, 20), CME.cabDark(), { p: [1.2, 0, -2.4 + i * 0.96], r: [0, 0, Math.PI / 2] }));
  g.position.set(-11.5, 15, 0);
}

/* 喷淋演示粒子 */
function sprayBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  for (let i = 0; i < 14; i++) {
    const d = mesh(new THREE.SphereGeometry(0.13, 8, 6), CME.white(), {});
    d.position.set(-5 + (i % 4) * 3.2, 30 + (i % 5) * 0.8, -2.5 + (i % 3));
    d.visible = false;
    g.add(d);
    sprayDots.push(d);
  }
  machine.add(g);
}
const state = {
  alarm: null,
  mode: 'standby',       // standby | charge | discharge
  soc: 62,               // SOC %
  temp: 26,              // 代表温度 ℃
  soh: 100,              // SOH 容量健康度 %
  level: 0,              // 热失控预警级 0/1/2/3
  sprayT: 0,             // 喷淋计时
  decided: '',           // 更换决策结果
  _lv: 0,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 教学式：SOH = 100 − max(0, 内阻倍率−1)×25 */
const calcSoh = () => Math.round(100 - Math.max(0, P.rMul - 1) * 25);
const rActual = () => (SPEC.rBase * P.rMul).toFixed(2);
const rOver = () => P.rMul > SPEC.rLimit;
/* 离散度（教学式）：SOC 偏离 + 内阻偏差 → 单体间 SOC 差估计 */
const socDev = () => +(Math.abs(P.soc - 50) * 0.12 + Math.max(0, P.rMul - 1) * 6).toFixed(1);
const devTarget = () => 26 + (state.mode === 'standby' ? 0.15 : 1) * RATES[P.rateIdx].rate ** 2 * 14 * P.rMul + (P.heatRun ? 62 : 0);

function applyMode(m) { state.mode = m; }
function setRate(idx) { P.rateIdx = idx; }

function heatRunDemo() { P.heatRun = true; }
function stopHeat() { P.heatRun = false; }

/* 更换决策分支（工单双向落点） */
function decide(kind) {
  P.decided = kind;
  if (kind === 'balance') {
    if (rOver()) {
      setAlarm('决策复核：模组内阻已超限（' + rActual() + ' mΩ > 基准×1.5），均衡无法恢复容量衰减——应更换模组');
    } else {
      clearAlarm();
      toast('✓ 均衡维护已执行：单体间离散度改善，SOC 趋于一致', 'ok', 3400);
    }
  } else if (kind === 'replace') {
    if (rOver()) {
      clearAlarm();
      toast('✓ 已按流程更换模组：复测内阻合格（' + SPEC.rBase.toFixed(2) + ' mΩ），SOH 恢复', 'ok', 3600);
    } else {
      setAlarm('决策复核：内阻未超限，更换模组属于过度维修——先做均衡维护并复测');
    }
  }
  hudRefresh();
}

function stepCabinet(dt) {
  // 温度逼近目标（教学动态）
  const t = devTarget();
  state.temp += (t - state.temp) * Math.min(1, dt * 0.35);
  state.soh = calcSoh();
  // 热失控三级预警（沿触发）
  let lv = 0;
  if (state.temp >= SPEC.t3) lv = 3;
  else if (state.temp >= SPEC.t2) lv = 2;
  else if (state.temp >= SPEC.t1) lv = 1;
  if (lv !== state._lv) {
    state._lv = lv;
    state.level = lv;
    if (lv === 1) setAlarm('热失控一级预警：温度 ' + state.temp.toFixed(0) + '℃ ≥ 45℃，加强监测并核查冷却系统');
    else if (lv === 2) setAlarm('热失控二级告警：温度 ' + state.temp.toFixed(0) + '℃ ≥ 60℃，立即停机并断开簇内高压');
    else if (lv === 3) {
      setAlarm('热失控三级触发：温度 ' + state.temp.toFixed(0) + '℃ ≥ 75℃——消防联动启动，人员撤离');
      state.sprayT = 5;
    } else if (lv === 0 && !rOver()) clearAlarm();
  }
  // 喷淋粒子
  if (state.sprayT > 0) {
    state.sprayT -= dt;
    for (const d of sprayDots) {
      d.visible = true;
      d.position.y -= dt * (5 + Math.random() * 2);
      if (d.position.y < 4) d.position.y = 31 + Math.random() * 2;
    }
  } else {
    for (const d of sprayDots) d.visible = false;
  }
}

function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepCabinet(dtv);
}

/* 兼容保留（旧引用不炸） */
function updatePack() {}
function drawPackScreen() {}
function ionsBuild() {}
function shiftTo(m) { applyMode(m); }
/* ============================== 视角与分章机位 ============================== */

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
  front: { pos: [30, 25, 42], tgt: [0, 18, 0] },
  side: { pos: [38, 19, 8], tgt: [0, 15, 0] },
  left: { pos: [-30, 21, 24], tgt: [-2, 14, 0] },
  right: { pos: [33, 21, 21], tgt: [3, 14, 0] },
  top: { pos: [2, 50, 10], tgt: [0, 8, 0] },
  near: { pos: [11, 18, 17], tgt: [0, 14, 2] },
  far: { pos: [44, 36, 54], tgt: [2, 15, 0] },
  'pack-near': { pos: [8, 14, 13], tgt: [1.5, 11, 0] },
  'bms-near': { pos: [6, 34, 11], tgt: [0, 31.5, 2.6] },
  'pcs-near': { pos: [19, 15, 14], tgt: [12.5, 10, 0] },
  'fire-near': { pos: [6, 33.8, 8], tgt: [0, 33, -3.4] },
  'hvac-near': { pos: [-16, 18, 10], tgt: [-11.5, 15, 0] },
  'bus-near': { pos: [8.7, 8.5, 9.5], tgt: [8.7, 7, 0] },
  'module-near': { pos: [5.5, 3.5, 12.5], tgt: [1.5, 1.4, 8.2] },
};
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

/* ============================== 分章结构 ============================== */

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

/* ============================== 点选与标牌 ============================== */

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
  { q: '储能系统中「PCS 双向变流器」的作用是？', opts: ['给 BMS 供电', '充电时 AC→DC 整流储能、放电时 DC→AC 并网馈电', '测量单体电压', '柜内制冷'], correct: 1, why: 'PCS（双向变流器）是「削峰填谷」的电力变换核心：整流/逆变双向工作（对应「电池系统组成」知识）。' },
  { q: '采样线束的作用是？', opts: ['传输大电流', '把各模组的电压/温度采集到 BMS', '给空调供电', '消防喷放信号线'], correct: 1, why: '采样线把每串电压与温度送到 BMS；「电池系统内储能单元连接及采样线可靠」是标准明确的检查项。' },
  { q: '热失控三级响应的正确顺序是？', opts: ['直接喷淋→预警→断高压', '一级预警加强监测→二级告警停机断高压→三级消防联动撤离', '只报一次警', '先撤离再预警'], correct: 1, why: '三级递进：45℃ 预警监测、60℃ 告警停机断高压、75℃ 消防联动并撤离（对应「维修现场消防安全管理」知识）。' },
  { q: '模组内阻实测超过基准的 1.5 倍，正确处理是？', opts: ['继续观察', '只做均衡维护', '更换该模组并复测内阻', '整机退役'], correct: 2, why: '内阻超限伴随容量衰减不可逆，均衡无法恢复——按「组件维修、更换操作」更换模组并复测。' },
  { q: '均衡维护的目的是？', opts: ['提高额定电压', '消除单体间 SOC 离散度、恢复可用容量', '降低内阻到零', '增加循环次数'], correct: 1, why: '均衡让各单体 SOC 趋于一致，消除「木桶效应」恢复簇可用容量；但内阻超限型衰减均衡救不回（对应「均衡维护操作」知识）。' },
  { q: 'SOH（容量健康度）的含义是？', opts: ['当前实际容量与额定容量之比', '电池的电压等级', '充电倍率上限', '柜内温度'], correct: 0, why: 'SOH = 实际可用容量/额定容量：内阻增大、循环老化都表现为 SOH 下降，是退役判定依据（对应「电性能状态评估」知识）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? 'BMS/倍率/热失控/绝缘的要点都掌握了。' : '回看第 3/4/6 章，重点复习充放电原理与两大风险分支。'}</p></div>`;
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
  P.soc = SPEC.socNom;
  P.rMul = 1.0;
  P.rateIdx = 1;
  P.heatRun = false;
  P.decided = '';
  state.mode = 'standby';
  state.temp = 26;
  state.soh = 100;
  state.level = 0;
  state.sprayT = 0;
  state.decided = '';
  state._lv = 0;
  applyMode('standby');
}
CHAPTERS.push({
  title: '储能电池系统组成',
  lesson: `<p>电化学储能电站的基本单元是<b>储能电池柜</b>：柜内 8 层电池包串联组成<b>电池簇</b>，柜顶 BMS 电池管理单元负责采集与保护，右侧 <b>PCS 双向变流器</b>承担 AC/DC 变换，顶部消防管线与灭火气瓶构成消防系统，柜侧工业空调负责温控。</p><p>本实训以剖视柜体呈现全部核心部件：左侧点选部件查看名称与功能，先建立「电池簇—PCS—BMS—消防—温控」五大子系统的整机概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['SOC', 'soc'], ['SOH', 'soh'], ['代表温度', 't'], ['运行工况', 'mode'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('soc', `${Math.round(state.soc)} %`);
      hud.set('soh', `${state.soh} %`);
      hud.set('t', `${state.temp.toFixed(1)} ℃`);
      hud.set('mode', state.mode === 'standby' ? '待机' : state.mode === 'charge' ? '充电（储能）' : '放电（馈电）');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [24, 21, 32], tgt: [0, 16, 0] },
});
CHAPTERS.push({
  title: '电池簇与电池包结构',
  lesson: `<p><b>电池簇</b>由 8 层电池包经汇流排串联升压组成；每个电池包内含 4 个电芯模组与底部液冷板。柜内第 3 层为剖视教学件：可以直观看到 ghost 壳内的模组阵列、采样线束与液冷板。</p><p>柜外地面为模组特写件（3 电芯+端板+极柱）：模组端板夹紧电芯防鼓胀，极柱经汇流排串联。维保中「储能单元连接可靠性」检查就是核对这些连接点的紧固与温升。</p>`,
  mount(c) {
    const hud = hudCard([
      ['簇电压（教学）', 'v'], ['层数', 'n'], ['单包模组数', 'm'], ['液冷', 'cl'],
    ]);
    c.appendChild(hud.el);
    hud.set('v', `${(8 * 51.2).toFixed(0)} V（8 包串联）`);
    hud.set('n', '8 层');
    hud.set('m', '4 模组/包');
    hud.set('cl', '液冷板 + 空调双回路');
  },
  hud(c) { const h = hudCard([['簇拓扑', 'tp'], ['层高', 'fl']]); c.appendChild(h.el); h.set('tp', '8 包串联一簇'); h.set('fl', '4 层距'); return h; },
  cam: { pos: [8, 14, 13], tgt: [1.5, 11, 0] },
});
CHAPTERS.push({
  title: 'BMS 与采样线可靠性',
  lesson: `<p><b>BMS</b>（电池管理单元）装在柜顶内侧：三色状态灯（绿=正常/黄=预警/红=告警）对应运行状态。每层模组的<b>采样线束</b>把电压与温度送到 BMS——采样线接触不良会造成测量漂移与误告警，「储能单元连接及采样线可靠」是维保必检项。</p><p>BMS 依据采样数据计算 SOC（荷电状态）与 SOH（容量健康度），并在热失控风险时执行三级预警判断（下一章专述）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['BMS 状态灯', 'lamp'], ['采样通道', 'ch'], ['SOC', 'soc'], ['内阻（模组）', 'r'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('lamp', state.level >= 3 ? '红灯 ⚠' : state.level >= 1 ? '黄灯 预警' : '绿灯 正常');
      hud.set('ch', '32 通道（电压+温度）');
      hud.set('soc', `${Math.round(state.soc)} %`);
      hud.set('r', `${rActual()} mΩ`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [6, 34, 11], tgt: [0, 31.5, 2.6] },
});
CHAPTERS.push({
  title: 'SOC·内阻与均衡维护',
  lesson: `<p><b>SOC</b>（荷电状态）是剩余电量比例；<b>内阻</b>是模组健康度的关键指标——内阻增大伴随容量衰减与发热加剧。<b>SOH</b>（容量健康度）教学式：SOH = 100 − max(0, 内阻倍率−1)×25。</p><p><b>均衡维护</b>消除单体间 SOC 离散度（木桶效应）：离散度教学式 = |SOC−50|×0.12 + 内阻偏差×6，超过 5% 时 BMS 建议均衡。调整下方 SOC 与内阻滑块，观察 SOH 与均衡建议读数联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: 'SOC 荷电状态', min: 5, max: 98, step: 1, value: P.soc, unit: ' %', fmt: (v) => String(Math.round(v)), onInput: (v) => { P.soc = v; this._sync(); } }));
    c.appendChild(mkSlider({ label: '模组内阻（基准倍率）', min: 0.8, max: 2.2, step: 0.05, value: P.rMul, unit: ' ×', fmt: (v) => v.toFixed(2), onInput: (v) => { P.rMul = v; this._sync(); } }));
    c.appendChild(mkWideBtn('均衡维护（消除离散度）', () => decide('balance'), true));
    const hud = hudCard([
      ['SOH', 'soh'], ['内阻实测', 'r'], ['SOC 离散度', 'dev'], ['均衡建议', 'bal'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('soh', `${calcSoh()} %`);
      hud.set('r', `${rActual()} mΩ`);
      hud.set('dev', `${socDev()} %`);
      hud.set('bal', socDev() > 5 ? '建议均衡 ⚠' : '无需均衡');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [11, 18, 17], tgt: [0, 14, 2] },
});
CHAPTERS.push({
  title: '热失控三级预警与消防联动',
  lesson: `<p>热失控是储能安全的第一风险。本柜采用<b>三级递进响应</b>：温度 ≥45℃ <b>一级预警</b>（加强监测、核查冷却）→ ≥60℃ <b>二级告警</b>（立即停机、断开簇内高压）→ ≥75℃ <b>三级触发</b>（消防联动喷放灭火介质、人员撤离）。</p><p>点击「异常温升演示」注入热失控工况，观察 BMS 三色灯、温度读数与告警文案逐级变化；三级触发后柜内消防喷头喷放（粒子动画）。「维修现场消防安全管理」要求作业前确认消防设施完好、气瓶压力在绿区。</p>`,
  mount(c) {
    const row = mkChips([['heat', '异常温升演示'], ['cool', '恢复冷却（停止注入）']], null, (k) => (k === 'heat' ? heatRunDemo() : stopHeat()));
    c.appendChild(row);
    c.appendChild(mkWideBtn('消防设施检查', () => checkFire(), true));
    const hud = hudCard([
      ['温度', 't'], ['预警级别', 'lv'], ['BMS 灯', 'lamp'], ['消防状态', 'fire'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${state.temp.toFixed(1)} ℃`);
      hud.set('lv', state.level === 0 ? '正常' : state.level === 1 ? '一级预警 ⚠' : state.level === 2 ? '二级告警 ⚠⚠' : '三级触发 ⚠⚠⚠');
      hud.set('lamp', state.level >= 3 ? '红灯' : state.level >= 1 ? '黄灯' : '绿灯');
      hud.set('fire', state.sprayT > 0 ? '喷放中 ⚠' : '待命');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [16, 30, 26], tgt: [0, 20, 0] },
});
CHAPTERS.push({
  title: '内阻检测与更换决策',
  lesson: `<p>维保的核心决策之一：<b>内阻检测超限怎么处理</b>。判据：实测内阻 > 基准×1.5（本柜基准 0.8 mΩ → 超限线 1.2 mΩ）。</p><p>两条路径：<b>均衡维护</b>适用于「SOC 离散度大但内阻正常」的失衡工况；<b>更换模组</b>适用于「内阻超限、容量衰减不可逆」的老化工况——内阻超限时选均衡是无效维护，内阻正常时盲目更换属于过度维修。调整内阻滑块到不同区间，分别执行两种决策，体会决策依据。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '模组内阻（基准倍率）', min: 0.8, max: 2.2, step: 0.05, value: P.rMul, unit: ' ×', fmt: (v) => v.toFixed(2), onInput: (v) => { P.rMul = v; this._sync(); } }));
    const row = mkChips([['heat', '异常温升演示'], ['cool', '恢复冷却（停止注入）']], null, (k) => (k === 'heat' ? heatRunDemo() : stopHeat()));
    row.appendChild(mkBtn('决策 A：均衡维护', () => decide('balance')));
    row.appendChild(mkBtn('决策 B：更换模组', () => decide('replace')));
    c.appendChild(row);
    c.appendChild(mkWideBtn('检测复核（内阻+SOH+离散度）', () => checkR(), true));
    const hud = hudCard([
      ['内阻实测', 'r'], ['超限判据', 'lim'], ['SOH', 'soh'], ['决策结果', 'dec'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('r', `${rActual()} mΩ`);
      hud.set('lim', `> ${(SPEC.rBase * SPEC.rLimit).toFixed(2)} mΩ（基准×1.5）`);
      hud.set('soh', `${calcSoh()} %`);
      hud.set('dec', P.decided === 'balance' ? '已选均衡' : P.decided === 'replace' ? '已选更换' : '未决策');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [8, 15, 15], tgt: [1.5, 11, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页检测覆盖 PCS 变流、采样线、热失控三级响应、内阻超限决策、均衡维护与 SOH 六个知识点，全部答对说明你已具备储能电池系统维保的基本整机概念。</p>`,
  mount(c) {
    c.appendChild(mkHint('完成 6 题单选，即时亮分并给出讲解'));
    c.appendChild(mkWideBtn('开始随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [30, 26, 42], tgt: [0, 15, 0] },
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
    const key = 'edulab-gjbat-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'pack-near', 'bms-near', 'pcs-near', 'fire-near', 'hvac-near', 'bus-near', 'module-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) state.temp = 64;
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
  stepCabinet(dt);
  if (pumpRotor) pumpRotor.rotation.z += dt * 3;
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

/* ============================== 调试 API ============================== */

window.__gjBatteryMaint = {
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
  gotoFloor() {},
  decide,
  heatRun: () => heatRunDemo(),
  stopHeat: () => stopHeat(),
  shiftTo,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      soc: P.soc,
      rMul: P.rMul,
      rateIdx: P.rateIdx,
      rAct: +rActual(),
      soh: calcSoh(),
      dev: socDev(),
      temp: +state.temp.toFixed(1),
      level: state.level,
      spray: state.sprayT > 0,
      heatRun: P.heatRun,
      decided: P.decided,
      alarm: state.alarm,
      mode: state.mode,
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
  cabBuild();
  racksBuild();
  packBuild();
  moduleBuild();
  sampleBuild();
  bmsBuild();
  pcsBuild();
  busBuild();
  fireBuild();
  extingBuild();
  hvacBuild();
  sprayBuild();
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
  window.__gjBatteryMaint.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-battery-maintenance] boot failed:', err);
}
window.addEventListener('resize', onResize);
