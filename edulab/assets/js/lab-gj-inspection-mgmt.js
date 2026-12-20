/* EduLab · 工匠学院 lab-gj-inspection-mgmt.js — 检验检测管理三维互动实训（检验检测管理工程技术人员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为检测机构大厅重建）。
   培训依据：〈检验检测管理工程技术人员〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（样品接收/编码/流转/检测/审核/留样/超期/报告签发）为行业通用词；读数为教学口径示意。
   教学核心：检测机构大厅（接收台/编码机/流转车/检测仪器/审核台/留样柜/报告窗口）+
     样品流转链动画（接收→编码→检测→审核→签发五节点光点流转）+
     样品量/检测周期 → 超期读数联动（教学式：超期 = max(0, 样品量 − 10×周期)；日产能 10 样）+
     超期未检分支双向（超期 >0 → 告警红灯；加急扩容 → 清警）。
   教学参数：样品量 10~100 件（标称 40）、检测周期 1~10 天（标称 5）；期限 7 天为演示口径（页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|recv-near|chain-near|store-near|issue-near|screen-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  smpMin: 10, smpMax: 100, smpNom: 40,   // 样品量 件（标称 40）
  cycMin: 1, cycMax: 10, cycNom: 5,      // 检测周期 天（标称 5）
  cap: 10,                                // 日检测产能 件/日（标称；加急 +5）
  limit: 7,                               // 期限 天（演示口径）
};

const P = { samples: SPEC.smpNom, cycle: SPEC.cycNom };
let rushed = false;

// 日产能（教学式）：加急扩容 +5 件/日
const calcCap = () => SPEC.cap + (rushed ? 5 : 0);
// 超期件数（教学式）：超期 = max(0, 样品量 − 日产能×周期)
const calcOverdue = () => Math.max(0, P.samples - calcCap() * P.cycle);
// 按期完成率（教学式）：done = min(100, 日产能×周期/样品量×100)
const calcDone = () => Math.min(100, +((calcCap() * P.cycle) / P.samples * 100).toFixed(0));
const isOverdue = () => calcOverdue() > 0;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 检测机构大厅。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 30, 90);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(8, 7, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 60;
  controls.target.set(0, 4, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(11, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 18; keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 60;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-10, 8, -9);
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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(20, 9), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(12, 10, 15); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  floor: () => stdMat(0x9aa2ac, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x646b73, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  desk: () => stdMat(0x3a4650, 0.6, 0.25),
  counter: () => stdMat(0x6e5640, 0.7, 0.05),
  bottle: () => new THREE.MeshStandardMaterial({ color: 0x9fc8d8, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.6 }),
  bottleCap: () => stdMat(0xc23a2e, 0.4, 0.1),
  vialRack: () => stdMat(0x3d6a8f, 0.55, 0.3),
  instr: () => stdMat(0x2b3238, 0.5, 0.5),
  instrWin: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, emissive: 0x0a3018, emissiveIntensity: 0.9, roughness: 0.4 }),
  shelf: () => stdMat(0x3d6a8f, 0.55, 0.3),
  storeBox: () => stdMat(0x8a7a5a, 0.75, 0.05),
  cart: () => stdMat(0x4a5a66, 0.6, 0.3),
  nodeLamp: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, emissive: 0x0a3018, emissiveIntensity: 0.6, roughness: 0.4 }),
  nodeLampHot: () => new THREE.MeshStandardMaterial({ color: 0xd8b53a, emissive: 0x3a2a06, emissiveIntensity: 1.2, roughness: 0.4 }),
  warnRed: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 }),
  warnGreen: () => stdMat(0x37c46f, 0.4, 0),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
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


/* 部件注册表（点选识别 + 标签，≥8） */
const partByKey = {};
const PARTS = [
  { key: 'recv', name: '样品接收台', anchor: [-9, 1.2, 2], desc: '样品接收：核对委托单/样品状态（完好/异常记录）——接收登记是流转链第一环，状态记录决定后续责任边界。' },
  { key: 'code', name: '样品编码机', anchor: [-6.5, 1.2, 0], desc: '唯一性编码（编号-条码）：样品流转全程以编码追溯——「检不完的样品」与「检错样」都靠编码链防混。' },
  { key: 'cart', name: '流转车', anchor: [-3.5, 0.7, -1], desc: '样品流转车：按流转单在区间交接——交接双签（交/接方核对数量与状态）是管理要求。' },
  { key: 'instr', name: '检测仪器', anchor: [0, 1.5, -3], desc: '检测区仪器（分析工位）：按标准方法检测并记录原始数据——检测环节是周期消耗的主体（本页产能滑块）。' },
  { key: 'review', name: '审核台', anchor: [4, 1.3, -1], desc: '结果审核：原始数据复核/判定规则核对——审核未过退回检测，审核通过才可进入签发。' },
  { key: 'issue', name: '报告出具窗口', anchor: [8, 1.4, 1], desc: '报告签发窗口：授权签字人签发报告——报告是检测机构的最终产品，签发前完成三级审核。' },
  { key: 'store', name: '留样柜', anchor: [-9, 1.8, -4], desc: '留样柜（分格存储）：检毕样品按期限留存备查——留样标签（编码/留样期限）与台账一致是检查重点。' },
  { key: 'warn', name: '超期预警灯', anchor: [-1, 2.3, 4], desc: '超期预警：样品超过期限未检出即红灯——超期要启动加急/告知委托方，不可静默超期（本页双向分支）。' },
  { key: 'screen', name: '流转看板', anchor: [1, 5.1, -6], desc: '流转看板：样品量/周期/日产能/超期数/按期完成率实时读数（教学式，页面注明）。' },
  { key: 'rack', name: '样品瓶架', anchor: [-9, 1.15, 2], desc: '待检样品瓶架：接收后样品按编码排列候检——瓶身标签朝外便于核对。' },
];

function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}
/* ============================== 场景建模 ============================== */

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

let machine = new THREE.Group();
machine.name = 'inspection-hall';

let nodeLamps = [];       // 流转链五节点灯（轮询点亮）
let warnMesh = null;      // 超期预警灯
let screenMesh = null;    // 流转看板
let cartMesh = null;      // 流转车（沿链移动）
let chainT = 0;

// 流转链节点坐标（接收→编码→检测→审核→签发）
const CHAIN = [
  [-9, 1.25, 2],
  [-6.5, 1.25, 0],
  [0, 1.55, -3],
  [4, 1.35, -1],
  [8, 1.45, 1],
];

function floorBuild() {
  machine.add(mesh(box(28, 0.24, 18), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(6, 0.02, 5), CM.zoneA(), { p: [-8, 0.02, 2] }));
  machine.add(mesh(box(5, 0.02, 5), CM.zoneB(), { p: [0, 0.02, -3] }));
  machine.add(mesh(box(5, 0.02, 5), CM.zoneC(), { p: [8, 0.02, 1] }));
  machine.add(mesh(box(28, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
}

function recvBuild() {
  const g = partGroup(machine, 'recv');
  g.add(mesh(box(3.4, 0.14, 1.5), CM.counter(), { p: [-9, 1.0, 2], cast: true, name: 'part-recv' }));
  for (const [x, z] of [[-10.5, 1.4], [-7.5, 1.4], [-10.5, 2.6], [-7.5, 2.6]]) {
    g.add(mesh(box(0.12, 0.94, 0.12), CM.steelD(), { p: [x, 0.47, z] }));
  }
  const rg = partGroup(machine, 'rack');
  rg.add(mesh(box(2.6, 0.08, 0.7), CM.vialRack(), { p: [-9, 1.2, 1.4], name: 'part-rack' }));
  for (let i = 0; i < 5; i++) {
    rg.add(mesh(cyl(0.1, 0.1, 0.32, 10), CM.bottle(), { p: [-10 + i * 0.5, 1.4, 1.4], name: 'part-rack' }));
    rg.add(mesh(cyl(0.06, 0.06, 0.06, 10), CM.bottleCap(), { p: [-10 + i * 0.5, 1.6, 1.4], name: 'part-rack' }));
  }
}

function codeBuild() {
  const g = partGroup(machine, 'code');
  g.add(mesh(box(1.6, 1.15, 0.9), CM.instr(), { p: [-6.5, 0.95, 0], cast: true, name: 'part-code' }));
  g.add(mesh(box(0.9, 0.3, 0.06), CM.instrWin(), { p: [-6.5, 1.3, 0.46], name: 'part-code' }));
}

function cartBuild() {
  const g = partGroup(machine, 'cart');
  cartMesh = new THREE.Group();
  cartMesh.add(mesh(box(1.2, 0.1, 0.7), CM.cart(), { p: [0, 0.62, 0], cast: true, name: 'part-cart' }));
  for (const [x, z] of [[-0.45, -0.25], [0.45, -0.25], [-0.45, 0.25], [0.45, 0.25]]) {
    cartMesh.add(mesh(box(0.08, 0.55, 0.08), CM.steelD(), { p: [x, 0.28, z] }));
  }
  cartMesh.add(mesh(box(0.5, 0.36, 0.4), CM.bottle(), { p: [0, 0.86, 0], name: 'part-cart' }));
  cartMesh.position.set(...CHAIN[0]);
  g.add(cartMesh);
}

function instrBuild() {
  const g = partGroup(machine, 'instr');
  g.add(mesh(box(2.6, 1.6, 1.2), CM.instr(), { p: [0, 0.85, -3], cast: true, name: 'part-instr' }));
  g.add(mesh(box(1.6, 0.5, 0.08), CM.instrWin(), { p: [0, 1.3, -2.37], name: 'part-instr' }));
  g.add(mesh(box(2.4, 0.12, 1.0), CM.steelD(), { p: [0, 1.72, -3], name: 'part-instr' }));
}

function reviewBuild() {
  const g = partGroup(machine, 'review');
  g.add(mesh(box(2.2, 0.12, 1.1), CM.desk(), { p: [4, 0.98, -1], cast: true, name: 'part-review' }));
  for (const [x, z] of [[3.1, -1.4], [4.9, -1.4], [3.1, -0.6], [4.9, -0.6]]) {
    g.add(mesh(box(0.1, 0.92, 0.1), CM.steelD(), { p: [x, 0.46, z] }));
  }
  g.add(mesh(box(1.1, 0.7, 0.08), CM.screen(), { p: [4, 1.5, -1.3], r: [0, 0, 0], name: 'part-review' }));
  g.add(mesh(box(0.95, 0.56, 0.02), CM.screenFace(), { p: [4, 1.5, -1.25], name: 'part-review' }));
}

function issueBuild() {
  const g = partGroup(machine, 'issue');
  g.add(mesh(box(2.8, 0.14, 1.3), CM.counter(), { p: [8, 1.05, 1], cast: true, name: 'part-issue' }));
  g.add(mesh(box(1.2, 0.9, 0.08), CM.screen(), { p: [8, 1.75, 0.6], r: [0, 0, 0], name: 'part-issue' }));
  g.add(mesh(box(1.0, 0.7, 0.02), CM.screenFace(), { p: [8, 1.75, 0.65], name: 'part-issue' }));
}

function storeBuild() {
  const g = partGroup(machine, 'store');
  g.add(mesh(box(3.2, 3.4, 1.2), CM.shelf(), { p: [-9, 1.7, -4.6], cast: true, name: 'part-store' }));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      g.add(mesh(box(0.6, 0.5, 0.55), CM.storeBox(), { p: [-10 + c * 1.0, 0.85 + r * 1.0, -4.0], cast: true, name: 'part-store' }));
    }
  }
}

function warnBuild() {
  const g = partGroup(machine, 'warn');
  g.add(mesh(cyl(0.1, 0.12, 2.0, 10), CM.steelD(), { p: [-1, 1.0, 4] }));
  warnMesh = mesh(cyl(0.24, 0.24, 0.28, 12), CM.warnGreen(), { p: [-1, 2.15, 4], name: 'part-warn' });
  g.add(warnMesh);
}

function screenBuild() {
  const g = partGroup(machine, 'screen');
  g.add(mesh(box(4.6, 2.3, 0.16), CM.steelD(), { p: [1, 5.1, -6.4], cast: true, name: 'part-screen' }));
  screenMesh = mesh(box(4.0, 1.8, 0.06), CM.screenFace(), { p: [1, 5.1, -6.28] });
  g.add(screenMesh);
}

function chainLampsBuild() {
  // 流转链五节点灯
  for (const [x, y, z] of CHAIN) {
    const l = mesh(cyl(0.12, 0.12, 0.1, 10), CM.nodeLamp(), { p: [x, y + 0.25, z] });
    nodeLamps.push(l);
    machine.add(l);
  }
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  if (warnMesh) {
    warnMesh.material = isOverdue() ? CM.warnRed() : CM.warnGreen();
  }
  if (screenMesh) drawScreen();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8e8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`样品 ${P.samples.toFixed(0)} 件 / 周期 ${P.cycle} 天`, 40, 90);
  ctx.fillText(`日产能 ${calcCap()} 件（${rushed ? '加急' : '标准'}）`, 40, 160);
  const od = calcOverdue();
  ctx.fillStyle = od > 0 ? '#ff6b57' : '#4ad07e';
  ctx.fillText(`超期 ${od} 件 / 按期率 ${calcDone()}%`, 40, 230);
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(state.alarm ? '超期告警：启动加急/告知委托方' : '流转链正常（接收→编码→检测→审核→签发）', 40, 300);
  ctx.fillStyle = '#5a7a8a'; ctx.font = '24px sans-serif';
  ctx.fillText('教学式：超期 = max(0, 样品量 − 日产能×周期)', 40, 356);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  // 流转链轮询点亮 + 流转车移动
  chainT += dt * (1 / (0.9 + P.cycle * 0.08));
  const k = chainT % 1;
  const seg = Math.min(3, Math.floor(k * 5));
  const frac = k * 5 - seg;
  nodeLamps.forEach((l, i) => {
    l.material = (i === seg || (i === seg + 1 && frac > 0.7)) ? CM.nodeLampHot() : CM.nodeLamp();
  });
  if (cartMesh) {
    const a = CHAIN[seg], b = CHAIN[seg + 1];
    cartMesh.position.set(a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac, a[2] + (b[2] - a[2]) * frac);
  }
}

function setLine(o) {
  Object.assign(P, o);
  checkOverdue();
  applyParams();
}

function checkOverdue() {
  if (isOverdue()) {
    if (!state.alarm || !state.alarm.includes('超期')) {
      setAlarm(`超期未检告警：${calcOverdue()} 件样品超过期限未检出——立即启动加急并告知委托方，不可静默超期`);
    } else {
      state.alarm = `超期未检告警：${calcOverdue()} 件样品超过期限未检出——立即启动加急并告知委托方，不可静默超期`;
    }
  } else if (state.alarm && state.alarm.includes('超期')) {
    clearAlarm();
    toast('✓ 超期清零：全部样品在期限内检出', 'ok', 3000);
  }
}

function rushOn() {
  rushed = true;
  checkOverdue();
  toast(`✓ 加急扩容：日产能 ${calcCap()} 件（+5），超期件数 ${calcOverdue()} 件`, 'ok', 3200);
  applyParams();
}

function rushOff() {
  rushed = false;
  checkOverdue();
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('流转链复核（教学口径）', [
    ['在检样品', `${P.samples.toFixed(0)} 件`, false],
    ['检测周期', `${P.cycle} 天`, false],
    ['日产能', `${calcCap()} 件（${rushed ? '加急' : '标准'}）`, false],
    ['超期件数', `${calcOverdue()} 件`, isOverdue()],
    ['按期完成率', `${calcDone()}%`, calcDone() < 80],
    ['告警', state.alarm ? '超期 ⚠' : '无 ✓', bad],
  ], bad ? '存在超期告警——按「加急扩容 / 分流委托 / 告知委托方改期」处置并留痕。' : '流转链在期限内——按「接收→编码→检测→审核→签发」五节点继续跟踪，留样按期限入柜。');
}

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
  const show = (v) => (fmt ? fmt(v) : v) + unit;
  const val = el('span', 'ctl-val', show(value));
  const apply = () => {
    const v = parseFloat(inp.value);
    val.textContent = show(v);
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

/* 简易复核弹层 */
function showEval(title, rows, foot) {
  if (STILL) return;
  let ov = document.querySelector('.gj-eval');
  if (!ov) {
    ov = el('div', 'gj-eval');
    const card = el('div', 'gj-eval-card');
    ov.appendChild(card);
    els.stage.appendChild(ov);
    const close = el('button', 'ctl-btn', '关闭');
    close.type = 'button';
    close.addEventListener('click', () => ov.classList.remove('show'));
    card.appendChild(close);
  }
  const card = ov.querySelector('.gj-eval-card');
  let h = `<h3>${title}</h3><table class="gj-eval-t">`;
  for (const [k, v, bad] of rows) h += `<tr class="${bad ? 'bad' : 'ok'}"><td>${k}</td><td>${v}</td></tr>`;
  h += `</table><p>${foot}</p>`;
  const old = card.querySelector('.gj-eval-body');
  if (old) old.remove();
  const body = el('div', 'gj-eval-body', h);
  card.insertBefore(body, card.firstChild);
  ov.classList.add('show');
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



let screenCanvas = null;
function drawScreenInit() {
  if (!screenMesh) return;
  screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512; screenCanvas.height = 384;
  const tex = new THREE.CanvasTexture(screenCanvas);
  screenMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  screenMesh.material.map.image = screenCanvas;
  drawScreen();
}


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
  front: { pos: [0, 5, 21], tgt: [-1, 1.8, -1] },
  side: { pos: [21, 6, 8], tgt: [0, 1.5, 0] },
  left: { pos: [-20, 6, 12], tgt: [-7, 1.2, 0] },
  right: { pos: [20, 6, 12], tgt: [6, 1.2, 0] },
  top: { pos: [0, 18, 6], tgt: [0, 0.8, 0] },
  near: { pos: [-1, 3.5, 11], tgt: [-2, 1.2, 0] },
  far: { pos: [22, 12, 26], tgt: [0, 1.5, 0] },
  'recv-near': { pos: [-4.5, 2.6, 6.5], tgt: [-9, 1.2, 2] },
  'chain-near': { pos: [3.5, 4.2, 9.5], tgt: [1.5, 1.2, -2.5] },
  'store-near': { pos: [-4.2, 3.0, 1.5], tgt: [-9, 1.8, -4.4] },
  'issue-near': { pos: [4.4, 2.6, 6], tgt: [8, 1.5, 1] },
  'screen-near': { pos: [1, 5.6, -1.4], tgt: [1, 5.1, -6.2] },
};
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
  { q: '样品流转链的正确顺序是？', opts: ['检测→接收→编码→审核→签发', '接收→编码→检测→审核→签发', '编码→接收→签发→检测→审核', '接收→检测→编码→签发→审核'], correct: 1, why: '流转链五节点：接收（状态登记）→编码（唯一性标识）→检测（原始数据）→审核（复核判定）→签发（授权签字）——顺序不可乱（本页链动画）。' },
  { q: '样品唯一性编码的作用是？', opts: ['美化标签', '全流程追溯防混样/防检错样', '统计产量', '计费依据'], correct: 1, why: '编码是流转全程的唯一标识：防混样、防检错样、支持超期追溯——「检错样」事故多源于编码管理失控（本页编码机）。' },
  { q: '按本页教学式，样品 80 件/周期 5 天/标准产能 10 件日时超期件数是？', opts: ['0 件', '30 件', '50 件', '80 件'], correct: 1, why: '教学式：超期 = max(0, 80 − 10×5) = 30 件——超期 >0 即触发告警（页面注明教学口径）。' },
  { q: '发现样品超期未检，管理上首先应？', opts: ['静默等检完再说', '启动加急/分流并主动告知委托方，处置留痕', '删掉台账记录', '把样品退回'], correct: 1, why: '超期不可静默：加急扩容、分流委托或与委托方改期并留痕——静默超期是检验检测管理的合规红线（本页双向分支）。' },
  { q: '留样柜管理的要点是？', opts: ['全部扔掉节省空间', '检毕样品按期限留存，标签（编码/留样期）与台账一致', '留样越多越好无限期', '只留合格样品'], correct: 1, why: '留样备查是争议仲裁依据：按期限留存、标签与台账一致——本页留样柜分格存储示意。' },
  { q: '报告签发前必须完成的环节是？', opts: ['直接打印', '三级审核（检测/审核/授权签字人签发）', '客户确认', '领导口头同意即可'], correct: 1, why: '报告是机构最终产品：检测结果经审核复核后由授权签字人签发（三级审核制度）——本页审核台与签发窗口即对应环节。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '流转顺序/产能联动/超期分支/留样要点四关都过了，检验检测管理的要点就算过关。' : '回看第 3/5/6 章，重点复习超期联动与处置留痕。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}



/* ============================== 章节内容（7 章） ============================== */

CHAPTERS.push({
  title: '检测管理岗位与大厅总览',
  lesson: `<p>〈检验检测管理工程技术人员〉（2025 年第七批新职业）：统筹检测机构的<b>样品流转/周期管理/留样与报告签发</b>等管理环节（本页读数为教学口径示意）。</p><p>大厅布局：左侧接收台+样品瓶架、编码机、流转车，中部检测仪器与审核台，右侧报告出具窗口，后墙留样柜与流转看板。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['样品量', 'sm'], ['周期', 'cy'], ['超期', 'od'], ['按期率', 'dn'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sm', `${P.samples.toFixed(0)} 件`);
      hud.set('cy', `${P.cycle} 天`);
      hud.set('od', `${calcOverdue()} 件`);
      hud.set('dn', `${calcDone()}%`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 5, 21], tgt: [-1, 1.8, -1] },
});
CHAPTERS.push({
  title: '样品接收与编码',
  lesson: `<p><b>接收</b>：核对委托单与样品状态（完好/异常要记录）——接收登记是责任边界；<b>编码</b>：唯一性编号/条码贴样，全流程以编码追溯防混样。</p><p>本页接收台+样品瓶架+编码机：瓶身标签朝外、编码机亮屏待扫——「先登记后流转」是硬规矩。</p>`,
  mount(c) {
    const hud = hudCard([
      ['接收登记', 'rc'], ['样品状态', 'st'], ['编码', 'cd'], ['候检架', 'rk'],
    ]);
    c.appendChild(hud.el);
    hud.set('rc', '委托单核对');
    hud.set('st', '完好/异常记录');
    hud.set('cd', '唯一编号+条码');
    hud.set('rk', '标签朝外');
  },
  hud(c) { const h = hudCard([['接收', 'r'], ['编码', 'c']]); c.appendChild(h.el); h.set('r', '第一环'); h.set('c', '防混追溯'); return h; },
  cam: { pos: [-4.5, 2.6, 6.5], tgt: [-9, 1.2, 2] },
});
CHAPTERS.push({
  title: '流转与检测',
  lesson: `<p><b>流转</b>：流转车按流转单区间交接，交接双签（数量与状态核对）；<b>检测</b>：按标准方法检测并记录原始数据——检测环节消耗周期主体。</p><p>本页流转车沿链移动+节点灯轮询：周期与产能决定按期率（下一章联动）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['流转交接', 'tr'], ['双签', 'ds'], ['检测工位', 'it'], ['原始记录', 'rd'],
    ]);
    c.appendChild(hud.el);
    hud.set('tr', '流转单驱动');
    hud.set('ds', '交/接核对');
    hud.set('it', '标准方法');
    hud.set('rd', '实时记录');
  },
  hud(c) { const h = hudCard([['流转', 't'], ['检测', 'd']]); c.appendChild(h.el); h.set('t', '车沿链动'); h.set('d', '周期主体'); return h; },
  cam: { pos: [3.5, 4.2, 9.5], tgt: [1.5, 1.2, -2.5] },
});
CHAPTERS.push({
  title: '审核与留样',
  lesson: `<p><b>审核</b>：原始数据复核/判定规则核对，未过退回检测；<b>留样</b>：检毕样品按期限入留样柜，标签（编码/留样期）与台账一致——留样是争议仲裁的依据。</p><p>本页审核台+留样柜分格存储示意。</p>`,
  mount(c) {
    const hud = hudCard([
      ['审核要点', 'rv'], ['退回机制', 'bk'], ['留样期限', 'sl'], ['台账一致', 'lg'],
    ]);
    c.appendChild(hud.el);
    hud.set('rv', '数据+判定复核');
    hud.set('bk', '未过退检测');
    hud.set('sl', '按类定期限');
    hud.set('lg', '标签=台账');
  },
  hud(c) { const h = hudCard([['审核', 'r'], ['留样', 's']]); c.appendChild(h.el); h.set('r', '签发前置'); h.set('s', '备查仲裁'); return h; },
  cam: { pos: [-4.2, 3.0, 1.5], tgt: [-9, 1.8, -4.4] },
});
CHAPTERS.push({
  title: '超期预警分支（双向）',
  lesson: `<p><b>超期双向演示</b>：样品量 > 日产能×周期 → 超期件数上升 → 预警灯变红+「超期未检告警」；点<b>加急扩容</b>（日产能 +5）→ 超期清零 → 清警。</p><p>超期处置三选一：加急扩容 / 分流委托 / 告知委托方改期——共同点是<b>留痕</b>，静默超期是合规红线。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '在检样品量', min: SPEC.smpMin, max: SPEC.smpMax, step: 5, value: P.samples, unit: ' 件', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ samples: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('加急扩容（日产能 +5）', () => { rushOn(); this._sync(); }, true));
    c.appendChild(mkWideBtn('取消加急', () => { rushOff(); this._sync(); }));
    c.appendChild(mkWideBtn('流转链复核', () => checkEval(), true));
    const hud = hudCard([
      ['预警灯', 'wl'], ['超期', 'od'], ['日产能', 'cp'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wl', isOverdue() ? '红 ⚠' : '绿 ✓');
      hud.set('od', `${calcOverdue()} 件`);
      hud.set('cp', `${calcCap()} 件/日`);
      hud.set('al', state.alarm ? '超期 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 3.4, 9], tgt: [-1, 1.6, 3] },
});
CHAPTERS.push({
  title: '周期与产能联动',
  lesson: `<p>管理两条主线：<b>检测周期</b>（承诺期限）与<b>日产能</b>（工位/人手/仪器）——按期率 = min(100, 日产能×周期/样品量×100)（教学式）。</p><p>接单要算产能账：样品量超过产能×周期即超期风险前置——看板读数合判再承诺交期（本页滑块联动）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '在检样品量', min: SPEC.smpMin, max: SPEC.smpMax, step: 5, value: P.samples, unit: ' 件', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ samples: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '检测周期', min: SPEC.cycMin, max: SPEC.cycMax, step: 1, value: P.cycle, unit: ' 天', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ cycle: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('流转链复核', () => checkEval(), true));
    const hud = hudCard([
      ['样品量', 'sm'], ['周期', 'cy'], ['按期率', 'dn'], ['超期', 'od'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sm', `${P.samples.toFixed(0)} 件`);
      hud.set('cy', `${P.cycle} 天`);
      hud.set('dn', `${calcDone()}%`);
      hud.set('od', isOverdue() ? `${calcOverdue()} 件 ⚠` : '0 件 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1, 5.6, -1.4], tgt: [1, 5.1, -6.2] },
});
CHAPTERS.push({
  title: '报告签发',
  lesson: `<p><b>报告签发</b>是流转链终点：检测结果经三级审核（检测/审核/授权签字人）后签发——报告带 CMA 标志对外承担质量责任。</p><p>签发窗口即授权边界：非授权签字人不得签发（本页签发窗口示意）。全链复盘用「流转链复核」弹层收口。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('流转链复核', () => checkEval(), true));
    const hud = hudCard([
      ['三级审核', 'au'], ['授权签字', 'sg'], ['报告交付', 'dl'], ['留痕', 'rc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('au', '检测/审核/签发');
      hud.set('sg', '授权签字人');
      hud.set('dl', '客户+存档');
      hud.set('rc', '全链留痕');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.4, 2.6, 6], tgt: [8, 1.5, 1] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：流转顺序、编码作用、超期计算、超期处置、留样要点与签发制度。六题全对，检验检测管理的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 17], tgt: [0, 2.5, 0] },
});

function resetAll() {
  clearAlarm();
  P.samples = SPEC.smpNom;
  P.cycle = SPEC.cycNom;
  rushed = false;
  applyParams();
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
    const key = 'edulab-gjim-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'recv-near', 'chain-near', 'store-near', 'issue-near', 'screen-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.samples = 80; checkOverdue(); applyParams(); }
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
  stepAnim(0.001);
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  stepAnim(STILL ? 0 : dt);
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjInspectionMgmt = {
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
  setLine,
  rushOn,
  rushOff,
  checkOverdue,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      samples: P.samples,
      cycle: P.cycle,
      cap: calcCap(),
      overdue: calcOverdue(),
      done: calcDone(),
      rushed,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
/* ============================== 启动 ============================== */

const camTween = { on: false, t: 0, dur: 1, p0: null, p1: null, g0: null, g1: null };

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  recvBuild();
  codeBuild();
  cartBuild();
  instrBuild();
  reviewBuild();
  issueBuild();
  storeBuild();
  warnBuild();
  screenBuild();
  chainLampsBuild();
  drawScreenInit();
  bindParts(machine);
  scene.add(machine);
  applyParams();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjInspectionMgmt.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-inspection-mgmt] boot failed:', err);
}

window.addEventListener('resize', onResize);
