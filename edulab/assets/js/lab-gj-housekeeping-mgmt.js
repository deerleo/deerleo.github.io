/* EduLab · 工匠学院 lab-gj-housekeeping-mgmt.js — 家政服务管理三维互动实训（家政服务经理人方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为家政服务调度中心重建）。
   培训依据：〈家政服务经理人〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（派单调度/人均日单量/响应时长/服务人员看板/投诉处置/回访/培训质检）为行业通用词；
     页面读数（订单/人均单量/响应时长）为教学口径演示值，非真实企业运营数据。
   教学核心：家政调度中心（城市街区沙盘 4×3 楼块/服务人员看板 6 卡/派单屏/培训教室角/调度台）+
     教学式联动：人均日单量 = 订单数/在岗人数；响应时长 = 40 − 2×在岗人数 + 0.05×订单数（min）+
     投诉处置排序状态机（安抚→记录→整改→回访四步：跳步 → 投诉处置告警；按序 → 闭环锁定清警）。
   教学参数：订单数 10~80 单（标称 40）、在岗人数 3~8 人（标称 6）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|sandbox-near|board-near|screen-near|train-near|console-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  orderMin: 10, orderMax: 80, orderNom: 40, // 订单数 单（标称 40）
  staffMin: 3, staffMax: 8, staffNom: 6,    // 在岗人数 人（标称 6）
};

const STEPS = ['安抚', '记录', '整改', '回访'];
const P = { orders: SPEC.orderNom, staff: SPEC.staffNom };
const state = { alarm: null, locked: false };
const seq = { picks: [], wrong: false, done: false };

// 人均日单量（教学式）：订单数/在岗人数
const calcPer = () => +(P.orders / P.staff).toFixed(1);
// 响应时长（教学式，min）：40 − 2×在岗 + 0.05×订单
const calcResp = () => +(40 - 2 * P.staff + 0.05 * P.orders).toFixed(1);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 家政调度中心。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0x8f959c, 0.85, 0.05),
  wall: () => stdMat(0x6d747c, 0.9, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  desk: () => stdMat(0x3a4650, 0.6, 0.25),
  deskW: () => stdMat(0x8a7a62, 0.7, 0.05),
  sandBase: () => stdMat(0x6a7a68, 0.8, 0.05),
  sandRoad: () => stdMat(0x9a9a94, 0.9, 0.0),
  bld: () => stdMat(0x7d8a96, 0.6, 0.15),
  bldLit: () => new THREE.MeshStandardMaterial({ color: 0xc9b06a, roughness: 0.5, emissive: 0x5a4410, emissiveIntensity: 0.85 }),
  card: () => stdMat(0xdfe3e8, 0.7, 0.05),
  dotG: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, emissive: 0x0a3018, emissiveIntensity: 1.1, roughness: 0.4 }),
  dotY: () => new THREE.MeshStandardMaterial({ color: 0xd8b53a, emissive: 0x3a2c06, emissiveIntensity: 1.0, roughness: 0.4 }),
  dotD: () => stdMat(0x8a9098, 0.6, 0.1),
  board: () => stdMat(0x2b3238, 0.6, 0.3),
  wbFace: () => stdMat(0xeef0f2, 0.5, 0.0),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  chair: () => stdMat(0x46525e, 0.7, 0.1),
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
  { key: 'sandbox', name: '城市街区沙盘（服务范围）', anchor: [-4.5, 1, 1.5], desc: '调度范围沙盘：4×3 街区楼块网格——经理人的派单半径/时段排班都以街区为单元；沙盘与订单地图联动是调度决策底座。' },
  { key: 'blocksLit', name: '订单户楼块（亮灯）', anchor: [-6.3, 1.9, 0.3], desc: '亮灯楼块=当日有服务订单的用户户：亮灯数量即「订单数」读数来源——派单屏按楼块就近分派服务人员。' },
  { key: 'roadnet', name: '路网（沙盘路格）', anchor: [-4.5, 1, 1.05], desc: '街区间路网：家政服务动线沿路格走——派单路径优化就是「谁顺路谁接单」，减少空跑即是利润。' },
  { key: 'board', name: '服务人员看板（6 卡）', anchor: [-12.8, 2.6, 1.5], desc: '墙面人员卡×6：状态灯绿=在岗接单、黄=培训中、灰=休班——在岗人数直接进入响应时长公式，排班是经理人每日第一件事。' },
  { key: 'screen', name: '派单屏（调度大屏）', anchor: [-2.5, 4.3, -6.6], desc: '后墙派单屏：订单数/人均日单量/响应时长实时读数——「人均单量 = 订单数/在岗人数」是效率核心指标（教学口径）。' },
  { key: 'console', name: '调度台', anchor: [2.5, 1, 4.2], desc: '调度工位：接单→核地址→选人→派单→跟踪完成——异常订单（超时/改约）从这里发起处置。' },
  { key: 'desks', name: '培训桌椅', anchor: [7.5, 0.9, 3], desc: '培训教室角：新员工入职培训+每周服务规范复训——培训覆盖率决定服务质量稳定性，是经理人的长期投资。' },
  { key: 'whiteboard', name: '培训白板', anchor: [12.8, 2.2, 2.5], desc: '白板用于讲解服务规范与投诉案例复盘：把投诉处置四步（安抚→记录→整改→回访）写进流程，人人过关。' },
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
machine.name = 'housekeeping-dispatch-center';

let screenMesh = null;
let litBlocks = [];

function floorBuild() {
  machine.add(mesh(box(26, 0.24, 14), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(8, 0.02, 6), CM.zoneA(), { p: [-4.5, 0.02, 1.5] }));
  machine.add(mesh(box(6, 0.02, 5), CM.zoneB(), { p: [8, 0.02, 3] }));
  machine.add(mesh(box(26, 6, 0.4), CM.wall(), { p: [0, 3, -7.1], recv: true }));
  machine.add(mesh(box(0.35, 6, 14), CM.wall(), { p: [-13.1, 3, 0], recv: true }));
  machine.add(mesh(box(0.35, 6, 14), CM.wall(), { p: [13.1, 3, 0], recv: true }));
}

function sandboxBuild() {
  // 沙盘台体
  const g = partGroup(machine, 'sandbox');
  g.add(mesh(box(7.4, 0.16, 5.2), CM.sandBase(), { p: [-4.5, 0.9, 1.5], cast: true, name: 'part-sandbox' }));
  for (const [x, z] of [[-7.9, -0.7], [-1.1, -0.7], [-7.9, 3.7], [-1.1, 3.7]]) {
    g.add(mesh(box(0.16, 0.82, 0.16), CM.steelD(), { p: [x, 0.41, z] }));
  }
  // 路网（沙盘台面灰格）
  const r = partGroup(machine, 'roadnet');
  for (const z of [1.05, 2.55]) {
    r.add(mesh(box(6.6, 0.02, 0.32), CM.sandRoad(), { p: [-4.5, 1.0, z], name: 'part-roadnet' }));
  }
  for (const x of [-6.35, -4.65, -2.95]) {
    r.add(mesh(box(0.32, 0.02, 4.2), CM.sandRoad(), { p: [x, 1.0, 1.5], name: 'part-roadnet' }));
  }
  // 4×3 楼块（6 栋亮灯=订单户）
  const b = partGroup(machine, 'blocksLit');
  const cols = [-7.2, -5.5, -3.8, -2.1], rows = [0.3, 1.8, 3.3];
  const litSet = new Set(['0-0', '1-1', '2-0', '3-2', '0-2', '2-2']);
  let li = 0;
  cols.forEach((x, ci) => {
    rows.forEach((z, ri) => {
      const h = 0.5 + ((ci * 3 + ri) % 4) * 0.26;
      const lit = litSet.has(`${ci}-${ri}`);
      const blk = mesh(box(0.8, h, 0.8), lit ? CM.bldLit() : CM.bld(), { p: [x, 0.98 + h / 2, z], cast: true, name: lit ? 'part-blocksLit' : undefined });
      if (lit) { litBlocks.push(blk); li += 1; }
      b.add(blk);
      if (lit) b.add(mesh(box(0.84, 0.05, 0.84), CM.bldLit(), { p: [x, 0.99, z] }));
    });
  });
}

function boardBuild() {
  const g = partGroup(machine, 'board');
  g.add(mesh(box(0.14, 2.4, 3.6), CM.board(), { p: [-12.9, 2.6, 1.5], cast: true, name: 'part-board' }));
  const dots = [CM.dotG(), CM.dotG(), CM.dotG(), CM.dotG(), CM.dotY(), CM.dotD()];
  for (let i = 0; i < 6; i++) {
    const col = i % 2, row = Math.floor(i / 2);
    const z = 0.45 + col * 1.9, y = 3.32 - row * 0.8;
    g.add(mesh(box(0.05, 0.62, 1.5), CM.card(), { p: [-12.8, y, z], name: 'part-board' }));
    g.add(mesh(cyl(0.06, 0.06, 0.05, 10), dots[i], { p: [-12.75, y + 0.17, z + 0.48] }));
    g.add(mesh(box(0.03, 0.07, 0.95), CM.steelD(), { p: [-12.76, y - 0.09, z - 0.15] }));
    g.add(mesh(box(0.03, 0.06, 0.7), CM.steelD(), { p: [-12.76, y - 0.19, z - 0.15] }));
  }
}

function screenBuild() {
  const g = partGroup(machine, 'screen');
  g.add(mesh(box(4.6, 2.4, 0.16), CM.steelD(), { p: [-2.5, 4.4, -6.75], cast: true, name: 'part-screen' }));
  screenMesh = mesh(box(4.2, 2.0, 0.06), CM.screenFace(), { p: [-2.5, 4.4, -6.62] });
  g.add(screenMesh);
}

function consoleBuild() {
  const g = partGroup(machine, 'console');
  g.add(mesh(box(3.4, 0.12, 1.4), CM.desk(), { p: [2.5, 0.95, 4.2], cast: true, name: 'part-console' }));
  for (const [x, z] of [[1, 3.6], [4, 3.6], [1, 4.8], [4, 4.8]]) {
    g.add(mesh(box(0.12, 0.9, 0.12), CM.steelD(), { p: [x, 0.45, z] }));
  }
  g.add(mesh(box(1.3, 0.8, 0.08), CM.screen(), { p: [1.9, 1.6, 4], r: [0, 0.18, 0], name: 'part-console' }));
  g.add(mesh(box(1.15, 0.66, 0.02), CM.screenFace(), { p: [1.88, 1.6, 4.05], r: [0, 0.18, 0] }));
  g.add(mesh(box(0.8, 0.06, 0.5), CM.steelD(), { p: [3.3, 1.06, 4.3] }));
  g.add(mesh(box(0.7, 0.5, 0.6), CM.chair(), { p: [2.5, 0.55, 5.4] }));
}

function trainBuild() {
  const g = partGroup(machine, 'desks');
  const spots = [[6.6, 2.2], [6.6, 4.2], [8.6, 2.2], [8.6, 4.2]];
  spots.forEach(([x, z], i) => {
    g.add(mesh(box(1.5, 0.08, 0.8), CM.deskW(), { p: [x, 0.78, z], cast: true, name: 'part-desks' }));
    for (const [dx, dz] of [[-0.65, -0.3], [0.65, -0.3], [-0.65, 0.3], [0.65, 0.3]]) {
      g.add(mesh(box(0.09, 0.74, 0.09), CM.steelD(), { p: [x + dx, 0.37, z + dz] }));
    }
    g.add(mesh(box(0.5, 0.45, 0.45), CM.chair(), { p: [x, 0.35, z + (i % 2 ? 0.85 : -0.85)] }));
  });
  const w = partGroup(machine, 'whiteboard');
  w.add(mesh(box(0.1, 1.7, 2.8), CM.board(), { p: [12.85, 2.2, 2.5], cast: true, name: 'part-whiteboard' }));
  w.add(mesh(box(0.04, 1.5, 2.6), CM.wbFace(), { p: [12.78, 2.2, 2.5] }));
  // 白板字迹示意（三条彩条）
  w.add(mesh(box(0.02, 0.07, 1.7), CM.dotG(), { p: [12.75, 2.62, 2.3], r: [0, 0, 0] }));
  w.add(mesh(box(0.02, 0.07, 1.2), CM.dotY(), { p: [12.75, 2.35, 2.1] }));
  w.add(mesh(box(0.02, 0.07, 1.5), CM.dotG(), { p: [12.75, 2.08, 2.6] }));
}
/* ============================== 状态与工艺动态 ============================== */

let flashT = 0;

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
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
  ctx.fillText(`订单数 ${P.orders.toFixed(0)} 单 · 在岗 ${P.staff.toFixed(0)} 人`, 36, 80);
  ctx.fillText(`人均日单量 ${calcPer().toFixed(1)} 单/人`, 36, 150);
  ctx.fillText(`响应时长 ${calcResp().toFixed(1)} min`, 36, 220);
  ctx.fillStyle = '#e8c89f'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`亮灯订单户 ${litBlocks.length} 户（教学口径）`, 36, 292);
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f';
  ctx.fillText(state.alarm ? '投诉处置告警' : seq.done ? '处置闭环锁定 ✓' : '调度运行中', 36, 352);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  // 亮灯楼块呼吸闪烁（订单在途示意）
  flashT += dt;
  litBlocks.forEach((b, i) => {
    b.material.emissiveIntensity = 0.7 + Math.sin(flashT * 2.2 - i * 0.7) * 0.25;
  });
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

/* 投诉处置排序状态机：安抚→记录→整改→回访（双向分支） */
function seqPick(i) {
  if (seq.done) return;
  if (seq.picks.includes(i)) return;
  const expect = seq.picks.length;
  if (i !== expect) {
    seq.wrong = true;
    setAlarm(`投诉处置告警：第 ${expect + 1} 步应为「${STEPS[expect]}」，实际点了「${STEPS[i]}」——跳步（如先整改后安抚）会激化矛盾（正确顺序：${STEPS.join('→')}）`);
    applyParams();
    return;
  }
  seq.picks.push(i);
  seq.wrong = false;
  if (seq.picks.length === 4) {
    seq.done = true;
    state.locked = true;
    clearAlarm();
    toast('✓ 投诉处置闭环完成：安抚→记录→整改→回访，客户确认后锁定归档', 'ok', 3800);
  }
  applyParams();
}

function seqReset() {
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  state.locked = false;
  clearAlarm();
  toast('投诉处置练习已重置', '', 2400);
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('服务质量复核（教学口径）', [
    ['订单数', `${P.orders.toFixed(0)} 单`, false],
    ['在岗人数', `${P.staff.toFixed(0)} 人`, P.staff < 4],
    ['人均日单量', `${calcPer().toFixed(1)} 单/人`, calcPer() > 16],
    ['响应时长', `${calcResp().toFixed(1)} min`, calcResp() > 36],
    ['处置排序', `${seq.picks.length}/4（${seq.picks.map((i) => STEPS[i]).join('→') || '未开始'}）`, seq.wrong],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', bad],
  ], bad ? '存在投诉处置告警——先安抚情绪，再补记录/整改/回访，跳步即流程违规。' : '读数窗口正常——关注人均单量与响应时长的平衡，排班优先保响应时长。');
}

function resetAll() {
  clearAlarm();
  P.orders = SPEC.orderNom;
  P.staff = SPEC.staffNom;
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  state.locked = false;
  applyParams();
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
  front: { pos: [0, 6.5, 19.5], tgt: [0, 1.8, 0] },
  side: { pos: [17, 6, 6], tgt: [0, 1.6, 0] },
  left: { pos: [-17, 6, 9], tgt: [-6, 1.6, 0.5] },
  right: { pos: [17, 6, 9], tgt: [6, 1.6, 1] },
  top: { pos: [0, 21, 4], tgt: [-3, 0.8, 1] },
  near: { pos: [-3.5, 3.8, 9.5], tgt: [-4.5, 1, 1.5] },
  far: { pos: [20, 12, 22], tgt: [0, 2, 0] },
  'sandbox-near': { pos: [-0.2, 4.4, 8.2], tgt: [-4.6, 1.0, 1.2] },
  'board-near': { pos: [-8, 3, 4], tgt: [-12.8, 2.6, 1.5] },
  'screen-near': { pos: [-2.5, 4.6, -1], tgt: [-2.5, 4.3, -6.6] },
  'train-near': { pos: [3.2, 2.8, 8], tgt: [7.6, 0.9, 3] },
  'console-near': { pos: [2.5, 2.6, 8.6], tgt: [2.5, 1, 4.2] },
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
  { q: '家政服务经理人的核心职责是？', opts: ['亲自上门做保洁', '统筹人员排班调度/培训质检/投诉处置与运营管理', '只负责采购用品', '只管收钱记账'], correct: 1, why: '经理人定位（教学参考口径）：对人员、调度、质量与经营负总责——本页沙盘/看板/派单屏/培训角即其工作场域。' },
  { q: '按本页教学式，订单 40 单、在岗 6 人时人均日单量是？', opts: ['7.5 单/人', '6.7 单/人', '5.0 单/人', '8.0 单/人'], correct: 1, why: '人均日单量 = 订单数/在岗人数 = 40/6 ≈ 6.7 单/人（页面注明教学口径）。' },
  { q: '响应时长 = 40 − 2×在岗 + 0.05×订单：在岗 6、订单 40 时是？', opts: ['20.0 min', '30.0 min', '34.0 min', '26.5 min'], correct: 1, why: '40 − 12 + 2 = 30.0 min：加人在岗压缩响应、订单增多拉长响应——排班要在两者间找平衡（教学口径）。' },
  { q: '客户投诉处置的正确顺序是？', opts: ['整改→安抚→回访→记录', '安抚→记录→整改→回访', '记录→回访→安抚→整改', '回访→整改→记录→安抚'], correct: 1, why: '先安抚情绪再做事：安抚→记录（留痕定责）→整改（修正服务）→回访（确认闭环）——本页排序状态机即此流程。' },
  { q: '跳过安抚直接进入整改的最大风险是？', opts: ['整改变慢', '客户情绪未平复、矛盾升级为差评与退费', '记录丢失', '回访变多'], correct: 1, why: '投诉 first response 是情绪：未安抚就谈方案会被理解为敷衍——本页跳步即触发「投诉处置告警」。' },
  { q: '沙盘中的亮灯楼块在本页代表？', opts: ['路灯故障', '当日有服务订单的用户户（派单目标）', '待装修房屋', '空置房源'], correct: 1, why: '亮灯=有单：派单屏按亮灯楼块就近分派人员——「谁顺路谁接单」是路径优化的基本逻辑（本页沙盘联动）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '岗位认知/派单联动/投诉分支/质量复核四关都过了，家政服务管理的要点就算过关。' : '回看第 3/4 章，重点复查人均单量与响应时长联动、处置排序。'}</p></div>`;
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
  title: '岗位认知与调度中心总览',
  lesson: `<p>〈家政服务经理人〉（2025 年第七批新职业）：对家政企业的<b>人员排班、派单调度、培训质检与投诉处置</b>负总责的经营管理岗。</p><p>调度中心布局：中央城市街区沙盘（亮灯=订单户）、左墙服务人员看板（6 卡状态灯）、后墙派单屏、右侧培训教室角与调度台。<b>页面读数为教学口径演示值</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['订单数', 'od'], ['在岗', 'st'], ['人均单量', 'per'], ['响应时长', 'rp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('od', `${P.orders.toFixed(0)} 单`);
      hud.set('st', `${P.staff.toFixed(0)} 人`);
      hud.set('per', `${calcPer().toFixed(1)} 单/人`);
      hud.set('rp', `${calcResp().toFixed(1)} min`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 6.5, 19.5], tgt: [0, 1.8, 0] },
});
CHAPTERS.push({
  title: '城市街区沙盘认知',
  lesson: `<p>沙盘 = 服务范围地图：4×3 街区楼块中<b>亮灯楼块即订单户</b>，路网决定服务动线——派单的基本逻辑是「就近顺路」。</p><p>经理人的排班视角：把亮灯户按街区聚类 → 看在岗人员位置与技能标签（看板 6 卡）→ 沿路网规划当日路线。沙盘越大，路径优化的价值越高。</p>`,
  mount(c) {
    const hud = hudCard([
      ['街区规模', 'g'], ['订单户', 'lit'], ['路网动线', 'rd'], ['派单原则', 'pp'],
    ]);
    c.appendChild(hud.el);
    hud.set('g', '4×3 楼块');
    hud.set('lit', `${litBlocks.length} 户亮灯`);
    hud.set('rd', '沿路格就近');
    hud.set('pp', '顺路优先');
  },
  hud(c) { const h = hudCard([['沙盘', 's'], ['亮灯户', 'l']]); c.appendChild(h.el); h.set('s', '服务范围底图'); h.set('l', `${litBlocks.length} 户在单`); return h; },
  cam: { pos: [-1.4, 3.4, 6.8], tgt: [-4.8, 1.15, 1.4] },
});
CHAPTERS.push({
  title: '派单联动（人均单量/响应时长）',
  lesson: `<p>调度两条核心读数（教学式）：<b>人均日单量 = 订单数/在岗人数</b>——效率指标；<b>响应时长 = 40 − 2×在岗 + 0.05×订单</b>（min）——体验指标。</p><p>两式联动：订单涨而人不加 → 响应变慢（体验受损）；人加多而单不足 → 人均单量下滑（效率受损）。经理人的日常就是用排班把两条读数同时稳住。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '订单数', min: SPEC.orderMin, max: SPEC.orderMax, step: 5, value: P.orders, unit: ' 单', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ orders: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '在岗人数', min: SPEC.staffMin, max: SPEC.staffMax, step: 1, value: P.staff, unit: ' 人', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ staff: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('服务质量复核', () => checkEval(), true));
    const hud = hudCard([
      ['订单数', 'od'], ['在岗', 'st'], ['人均单量', 'per'], ['响应时长', 'rp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('od', `${P.orders.toFixed(0)} 单`);
      hud.set('st', `${P.staff.toFixed(0)} 人`);
      hud.set('per', `${calcPer().toFixed(1)} 单/人`);
      hud.set('rp', `${calcResp().toFixed(1)} min`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2.5, 4.6, -1], tgt: [-2.5, 4.3, -6.6] },
});
CHAPTERS.push({
  title: '投诉处置排序（分支·双向）',
  lesson: `<p>投诉处置四步状态机：<b>安抚 → 记录 → 整改 → 回访</b>。安抚是第一反应，记录定责留痕，整改修正服务，回访确认闭环。</p><p><b>双向反馈</b>：跳步（如先整改后安抚）→ 「投诉处置告警」；按序完成 → 闭环锁定、清警归档。「先处理心情，再处理事情」。</p>`,
  mount(c) {
    c.appendChild(mkChips(STEPS.map((t, i) => [String(i), `${i + 1} ${t}`]), '', (k) => { seqPick(+k); this._sync(); }));
    c.appendChild(mkWideBtn('重置处置练习', () => { seqReset(); this._sync(); }));
    c.appendChild(mkWideBtn('服务质量复核', () => checkEval(), true));
    const hud = hudCard([
      ['处置进度', 'sq'], ['当前步骤', 'cs'], ['告警', 'al'], ['锁定', 'lk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sq', `${seq.picks.length}/4（${seq.picks.map((i) => STEPS[i]).join('→') || '未开始'}）`);
      hud.set('cs', seq.done ? '已归档' : STEPS[seq.picks.length]);
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
      hud.set('lk', state.locked ? '闭环锁定 ✓' : '练习中');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 5, 15], tgt: [0, 1.5, 0] },
});
CHAPTERS.push({
  title: '培训与质检',
  lesson: `<p>培训教室角（桌椅+白板）承载两件事：<b>新人入职培训</b>（服务规范/安全常识/礼仪）与<b>每周复训</b>（投诉案例复盘上白板）。</p><p>质检闭环：回访评分 → 周质检抽样 → 问题进白板复盘 → 下周复训验证——培训覆盖率决定服务稳定性，是经理人的长期投资而非成本。</p>`,
  mount(c) {
    const hud = hudCard([
      ['入职培训', 'nb'], ['周复训', 'wk'], ['质检抽样', 'qc'], ['案例复盘', 'rv'],
    ]);
    c.appendChild(hud.el);
    hud.set('nb', '规范+安全+礼仪');
    hud.set('wk', '投诉案例上白板');
    hud.set('qc', '回访评分驱动');
    hud.set('rv', '复盘→复训验证');
  },
  hud(c) { const h = hudCard([['培训角', 't'], ['白板', 'w']]); c.appendChild(h.el); h.set('t', '桌椅 4 套'); h.set('w', '案例复盘载体'); return h; },
  cam: { pos: [3.2, 2.8, 8], tgt: [7.6, 0.9, 3] },
});
CHAPTERS.push({
  title: '服务质量读数复核',
  lesson: `<p>经营例会前的读数复核：<b>订单/在岗/人均单量/响应时长</b>逐项过窗——人均单量 &gt;16 单/人或响应时长 &gt;36 min 即黄线，排班或接单策略需要调整。</p><p>复核弹层同时检查投诉处置进度：有告警未清的处置流程不允许归档——质量与经营读数同表收口。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('服务质量复核', () => checkEval(), true));
    const hud = hudCard([
      ['订单数', 'od'], ['人均单量', 'per'], ['响应时长', 'rp'], ['处置', 'sq'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('od', `${P.orders.toFixed(0)} 单`);
      hud.set('per', `${calcPer().toFixed(1)} 单/人`);
      hud.set('rp', `${calcResp().toFixed(1)} min`);
      hud.set('sq', `${seq.picks.length}/4${seq.done ? ' 已归档' : ''}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.5, 2.6, 8.6], tgt: [2.5, 1, 4.2] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：岗位职责、人均单量计算、响应时长计算、投诉处置顺序、安抚优先逻辑与亮灯楼块含义。六题全对，家政服务管理的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 16], tgt: [0, 3, 0] },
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
    const key = 'edulab-gjhk-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'sandbox-near', 'board-near', 'screen-near', 'train-near', 'console-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) seqPick(0);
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

window.__gjHousekeepingMgmt = {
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
  seqPick,
  seqReset,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      orders: P.orders,
      staff: P.staff,
      per: calcPer(),
      resp: calcResp(),
      picks: seq.picks.slice(),
      done: seq.done,
      wrong: seq.wrong,
      locked: state.locked,
      alarm: state.alarm,
      litCount: litBlocks.length,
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
  sandboxBuild();
  boardBuild();
  screenBuild();
  consoleBuild();
  trainBuild();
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
  window.__gjHousekeepingMgmt.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-housekeeping-mgmt] boot failed:', err);
}

window.addEventListener('resize', onResize);
