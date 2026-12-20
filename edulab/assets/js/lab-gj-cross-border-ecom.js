/* EduLab · 工匠学院 lab-gj-cross-border-ecom.js — 跨境电商运营三维互动实训（跨境电商运营管理师方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为跨境运营工作台重建）。
   培训依据：〈跨境电商运营管理师〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（选品/listing/广告投放/漏斗/库存水位/断货预警/毛利/海外仓）为行业通用词；读数为教学口径。
   教学核心：运营工作台（选品墙/listing 屏/广告位/物流链路/库存沙盘/毛利屏）+
     选品→listing→广告投放漏斗流动动画 +
     广告竞价 → 订单量/日毛利读数联动（教学式：订单 = 30 + 40×竞价；日毛利 = (10.9 − 竞价)×订单）+
     库存水位 → 可售天数联动；断货预警分支双向（库存 <50 件 → 断货告警；补货 → 清警）。
   教学参数：竞价 0.2~2.0 美元（标称 0.8）；库存 0~500 件（标称 200，安全水位 50）；售价 19.9/成本 6/物流 3 美元固定（页面注明教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|wall-near|funnel-near|link-near|inv-near|profit-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  bidMin: 0.2, bidMax: 2.0, bidNom: 0.8,     // 广告竞价 美元/次（标称 0.8）
  invMin: 0, invMax: 500, invNom: 200,        // 库存 件（标称 200）
  invSafe: 50,                                // 安全水位 件
  price: 19.9, cost: 6, ship: 3,              // 售价/货成本/物流 美元（固定教学值）
};

const P = { bid: SPEC.bidNom, inv: SPEC.invNom };
let restocking = false;

// 订单量（教学式）：orders = 30 + 40×竞价
const calcOrders = () => Math.round(30 + 40 * P.bid);
// 日毛利（教学式）：profit = (10.9 − 竞价)×订单
const calcProfit = () => +((SPEC.price - SPEC.cost - SPEC.ship - P.bid) * calcOrders()).toFixed(1);
// 可售天数（教学式）：days = 库存/订单
const calcDays = () => P.inv <= 0 ? 0 : +(P.inv / calcOrders()).toFixed(1);
const shortOfStock = () => P.inv < SPEC.invSafe;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 跨境运营工作台。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  shelf: () => stdMat(0x3d6a8f, 0.55, 0.3),
  goodsA: () => stdMat(0xc2803a, 0.6, 0.1), goodsB: () => stdMat(0x4a9f6a, 0.6, 0.1), goodsC: () => stdMat(0x8a5fb0, 0.6, 0.1),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  profitFace: () => new THREE.MeshBasicMaterial({ color: 0x0d141a }),
  adCard: () => new THREE.MeshStandardMaterial({ color: 0xd88a3a, roughness: 0.45, emissive: 0x301a06, emissiveIntensity: 0.5 }),
  flowDot: () => new THREE.MeshStandardMaterial({ color: 0x37c46f, emissive: 0x0a3018, emissiveIntensity: 1.4, roughness: 0.4 }),
  carton: () => stdMat(0xb08a5a, 0.8, 0.05),
  cartonLow: () => stdMat(0x8a6a44, 0.85, 0.05),
  lane: () => stdMat(0x4a5a66, 0.7, 0.1),
  planeBody: () => stdMat(0xd8dce2, 0.4, 0.5),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 }),
  lampG: () => stdMat(0x37c46f, 0.4, 0),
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
  { key: 'wall', name: '选品墙（3×4 商品格）', anchor: [7, 2.6, -4], desc: '选品是运营起点：市场需求/竞争度/利润空间三维筛选——本页 12 格商品示意，选品质量决定后续漏斗转化基础。' },
  { key: 'listing', name: 'listing 优化屏', anchor: [-6.5, 2.1, -4], desc: 'listing（商品详情页）：标题关键词/主图/卖点文案——listing 质量影响转化率，是漏斗第二级。' },
  { key: 'ad', name: '广告投放位', anchor: [-6.5, 3.6, -4], desc: '站内广告（漏斗第三级）：竞价滑块联动曝光与订单——竞价越高订单越多但单件毛利越薄（本页教学式演示）。' },
  { key: 'link', name: '物流链路（干线城市）', anchor: [3, 3.4, 2], desc: '头程物流链路：国内仓→干线（海/空）→海外仓→末端配送——时效与运费是跨境运营的核心约束。' },
  { key: 'inv', name: '库存沙盘', anchor: [7, 0.8, 3], desc: '库存水位沙盘：箱堆高度随库存联动——水位低于安全线（50 件）触发断货预警，断货即链接权重下滑。' },
  { key: 'desk', name: '运营工作台', anchor: [-2, 1.3, 1], desc: '运营工位：双屏（数据屏+listing 屏）——选品/投放/调价/库存监控的日常操作面。' },
  { key: 'profit', name: '毛利读数屏', anchor: [1, 5.1, -6], desc: '毛利看板：订单量/日毛利/可售天数/库存水位实时读数（教学式，页面注明）。' },
  { key: 'warn', name: '断货预警灯', anchor: [8.8, 2.2, 3], desc: '库存预警信号灯：绿=水位安全、红=低于安全线——补货决策的触发器（本页双向分支演示）。' },
  { key: 'plane', name: '干线运输机', anchor: [3, 4.4, 2], desc: '空运干线示意：高时效高运费——与海运（低成本慢时效）组合成物流方案。' },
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
machine.name = 'cross-border-ecom-room';

let invGroup = null;      // 库存沙盘箱堆（水位联动）
let warnMesh = null;      // 预警灯
let profitMesh = null;    // 毛利屏
let flowDots = [];        // 漏斗流动光点
let planeMesh = null;     // 干线运输机
let flowT = 0;

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 20), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(7, 0.02, 6), CM.zoneA(), { p: [-2, 0.02, 1] }));
  machine.add(mesh(box(5.5, 0.02, 5), CM.zoneB(), { p: [7, 0.02, -4] }));
  machine.add(mesh(box(5, 0.02, 5), CM.zoneC(), { p: [7, 0.02, 3] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
}

function wallBuild() {
  const g = partGroup(machine, 'wall');
  g.add(mesh(box(4.4, 3.2, 0.2), CM.shelf(), { p: [7, 1.9, -4.7], cast: true, name: 'part-wall' }));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const mat = [CM.goodsA(), CM.goodsB(), CM.goodsC()][(r + c) % 3];
      g.add(mesh(box(0.82, 0.62, 0.6), mat, { p: [5.7 + c * 0.9, 2.55 - r * 0.95, -4.4], cast: true, name: 'part-wall' }));
    }
  }
}

function listingBuild() {
  const g = partGroup(machine, 'listing');
  g.add(mesh(box(3.0, 2.0, 0.16), CM.steelD(), { p: [-6.5, 2.4, -5.2], cast: true }));
  const l = mesh(box(2.6, 1.6, 0.06), CM.screenFace(), { p: [-6.5, 2.3, -5.08], name: 'part-listing' });
  g.add(l);
  g.add(mesh(box(2.6, 0.5, 0.08), CM.adCard(), { p: [-6.5, 4.0, -5.1], name: 'part-ad' }));
}

function deskBuild() {
  const g = partGroup(machine, 'desk');
  g.add(mesh(box(4.4, 0.14, 1.7), CM.desk(), { p: [-2, 0.95, 1], cast: true, name: 'part-desk' }));
  for (const [x, z] of [[-4, 0.3], [0, 0.3], [-4, 1.7], [0, 1.7]]) {
    g.add(mesh(box(0.12, 0.88, 0.12), CM.steelD(), { p: [x, 0.44, z] }));
  }
  g.add(mesh(box(1.5, 0.95, 0.08), CM.screen(), { p: [-2.6, 1.75, 0.55], r: [0, 0.1, 0], name: 'part-desk' }));
  g.add(mesh(box(1.35, 0.8, 0.02), CM.screenFace(), { p: [-2.58, 1.76, 0.61], r: [0, 0.1, 0] }));
  g.add(mesh(box(1.2, 0.8, 0.08), CM.screen(), { p: [-1.2, 1.7, 0.6], r: [0, -0.18, 0], name: 'part-desk' }));
  g.add(mesh(box(1.05, 0.66, 0.02), CM.screenFace(), { p: [-1.22, 1.71, 0.66], r: [0, -0.18, 0] }));
  g.add(mesh(box(1.5, 0.06, 0.5), CM.steelD(), { p: [-2, 1.06, 1.2] }));
}

function profitBuild() {
  const g = partGroup(machine, 'profit');
  g.add(mesh(box(4.6, 2.3, 0.16), CM.steelD(), { p: [1, 5.1, -6.4], cast: true, name: 'part-profit' }));
  profitMesh = mesh(box(4.0, 1.8, 0.06), CM.profitFace(), { p: [1, 5.1, -6.28] });
  g.add(profitMesh);
}

function linkBuild() {
  const g = partGroup(machine, 'link');
  // 地面链路带
  g.add(mesh(box(7.5, 0.03, 0.5), CM.lane(), { p: [1.5, 0.15, 2.5], r: [0, 0.2, 0], name: 'part-link' }));
  // 节点：国内仓/干线/海外仓
  g.add(mesh(box(1.1, 0.9, 0.9), CM.shelf(), { p: [-1.6, 0.6, 1.8], cast: true, name: 'part-link' }));
  g.add(mesh(box(1.1, 0.9, 0.9), CM.steelD(), { p: [3, 0.6, 2.6], cast: true, name: 'part-link' }));
  g.add(mesh(box(1.1, 0.9, 0.9), CM.shelf(), { p: [5.2, 0.6, 3.4], cast: true, name: 'part-link' }));
  // 干线运输机（动画沿链路）
  const pg = partGroup(g, 'plane');
  planeMesh = new THREE.Group();
  planeMesh.add(mesh(cyl(0.16, 0.24, 1.1, 10), CM.planeBody(), { r: [Math.PI / 2, 0, 0], name: 'part-plane' }));
  planeMesh.add(mesh(box(1.1, 0.06, 0.3), CM.planeBody(), { p: [0, 0.05, 0], name: 'part-plane' }));
  planeMesh.position.set(0.6, 3.2, 2.2);
  pg.add(planeMesh);
}

function invBuild() {
  const g = partGroup(machine, 'inv');
  g.add(mesh(box(3.6, 0.06, 2.6), CM.lane(), { p: [7, 0.14, 3], name: 'part-inv' }));
  invGroup = new THREE.Group();
  invGroup.name = 'inv-stack-root';
  g.add(invGroup);
  const wg = partGroup(g, 'warn');
  g.add(mesh(cyl(0.1, 0.12, 1.9, 10), CM.steelD(), { p: [8.8, 0.95, 3] }));
  warnMesh = mesh(cyl(0.22, 0.22, 0.24, 12), CM.lampG(), { p: [8.8, 2.05, 3], name: 'part-warn' });
  g.add(warnMesh);
}

function invRestock() {
  // 按库存水位重建箱堆（4 级：0 / 低 / 中 / 满）
  while (invGroup.children.length) invGroup.remove(invGroup.children[0]);
  const k = P.inv / SPEC.invMax;
  const n = P.inv <= 0 ? 0 : k < 0.25 ? 1 : k < 0.55 ? 2 : 3;
  for (let row = 0; row < n; row++) {
    for (let i = 0; i < 3; i++) {
      const c = mesh(box(0.72, 0.5, 0.62), row === 0 && P.inv < SPEC.invSafe ? CM.cartonLow() : CM.carton(), { p: [6.3 + (i % 2) * 0.95, 0.42 + row * 0.54, 2.6 + Math.floor(i / 2) * 0.8], cast: true, name: 'part-inv' });
      invGroup.add(c);
    }
  }
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  invRestock();
  if (warnMesh) {
    warnMesh.material = shortOfStock() ? CM.lampR() : CM.lampG();
  }
  if (profitMesh) drawProfit();
  hudRefresh();
}

function drawProfit() {
  if (!profitMesh) return;
  const cv = profitMesh.material.map ? profitMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8e8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`订单量 ${calcOrders()} 单/日`, 40, 90);
  ctx.fillText(`日毛利 $${calcProfit().toFixed(1)}`, 40, 160);
  ctx.fillText(`库存 ${P.inv.toFixed(0)} 件 · 可售 ${calcDays().toFixed(1)} 天`, 40, 230);
  ctx.fillStyle = shortOfStock() ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(shortOfStock() ? '断货预警：低于安全水位 50 件' : '库存水位安全 ✓', 40, 310);
  screenFillNote(ctx);
  profitMesh.material.map.needsUpdate = true;
}
function screenFillNote(ctx) {
  ctx.fillStyle = '#5a7a8a'; ctx.font = '26px sans-serif';
  ctx.fillText('教学口径：订单=30+40×竞价 毛利=(10.9−竞价)×订单', 40, 360);
}

function stepAnim(dt) {
  // 漏斗流动：选品墙 → listing → 广告位 的光点
  flowT += dt;
  flowDots.forEach((d, i) => {
    const k = ((flowT * 0.25 + i / flowDots.length) % 1);
    if (k < 0.5) {
      // 墙 → listing
      d.position.set(7 - k * 2 * 13.4, 2.2 + Math.sin(k * 6) * 0.2, -4.4 + k * 2 * 0.68 + 0.1);
      d.visible = true;
    } else {
      const kk = (k - 0.5) * 2;
      d.position.set(-6.5 + kk * 0.6, 2.3 + kk * 1.6, -5.0 + kk * 0.1);
      d.visible = true;
    }
  });
  // 干线运输机沿链路
  if (planeMesh) {
    const k = (flowT * 0.12) % 1;
    planeMesh.position.set(0.6 + k * 4.6, 3.2, 2.2 + k * 1.3);
    planeMesh.rotation.y = 0.28;
  }
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

function checkShort() {
  if (shortOfStock() && !state.alarm) {
    setAlarm(`断货预警：库存 ${P.inv.toFixed(0)} 件低于安全水位 ${SPEC.invSafe} 件——断货即链接权重下滑，立即补货或调低投放`);
  } else if (!shortOfStock() && state.alarm && state.alarm.includes('断货')) {
    clearAlarm();
  }
}

function restock(qty) {
  P.inv = Math.min(SPEC.invMax, P.inv + qty);
  restocking = false;
  if (state.alarm && state.alarm.includes('断货')) {
    clearAlarm();
    toast(`✓ 补货 ${qty} 件入仓：库存恢复 ${P.inv.toFixed(0)} 件，断货预警解除`, 'ok', 3400);
  } else {
    toast(`✓ 补货 ${qty} 件入仓（库存 ${P.inv.toFixed(0)} 件）`, 'ok', 2800);
  }
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('运营复盘（教学口径）', [
    ['广告竞价', `$${P.bid.toFixed(2)}`, false],
    ['订单量', `${calcOrders()} 单/日`, false],
    ['日毛利', `$${calcProfit().toFixed(1)}`, calcProfit() < 400],
    ['库存水位', `${P.inv.toFixed(0)} 件（可售 ${calcDays().toFixed(1)} 天）`, shortOfStock()],
    ['断货预警', shortOfStock() ? '命中 ⚠' : '无 ✓', shortOfStock()],
  ], bad ? '存在断货预警——按「补货上量 / 调低投放节奏」处置后再复盘选品与广告效率。' : '漏斗与库存正常——按「选品→listing→广告→物流」四环复盘继续放大盈利链接。');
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


function drawProfitInit() {
  if (!profitMesh) return;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 384;
  const tex = new THREE.CanvasTexture(cv);
  profitMesh.material = new THREE.MeshBasicMaterial({ map: tex });
  profitMesh.material.map.image = cv;
  drawProfit();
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
  front: { pos: [0, 5, 22], tgt: [-1, 2.2, -1] },
  side: { pos: [22, 6, 8], tgt: [0, 2, 0] },
  left: { pos: [-20, 7, 12], tgt: [-5, 1.8, 0] },
  right: { pos: [20, 7, 12], tgt: [5, 2, 1] },
  top: { pos: [0, 20, 6], tgt: [0, 1, 0] },
  near: { pos: [1, 4, 12], tgt: [-2, 1.6, 1] },
  far: { pos: [24, 12, 28], tgt: [0, 2, 0] },
  'wall-near': { pos: [7, 3, 2.2], tgt: [7, 2.2, -4.5] },
  'funnel-near': { pos: [-1, 3.4, 6], tgt: [-6, 2.6, -4.6] },
  'link-near': { pos: [-2.5, 3.6, 7.5], tgt: [3.4, 1.4, 2.6] },
  'inv-near': { pos: [3.4, 2.6, 8], tgt: [7, 0.8, 3] },
  'profit-near': { pos: [1, 5.6, -1.4], tgt: [1, 5.1, -6.2] },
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
  { q: '跨境电商运营漏斗的正确顺序是？', opts: ['广告→选品→listing', '选品→listing→广告投放', 'listing→选品→物流', '广告→物流→选品'], correct: 1, why: '漏斗顺序：先选品（市场需求/竞争/利润三维筛选）→ 再做 listing（承接流量）→ 最后广告投放放大——顺序颠倒会浪费投放预算（本页漏斗动画）。' },
  { q: '按本页教学式，竞价 $0.8 时订单量读数是？', opts: ['38 单', '62 单', '110 单', '30 单'], correct: 1, why: '教学式：订单 = 30 + 40×0.8 = 62 单/日（页面注明教学口径）。' },
  { q: '竞价从 $0.8 提到 $2.0，订单量上升但日毛利会？', opts: ['毛利同步上升更快', '单件毛利变薄（10.9−竞价），毛利增速放缓甚至下滑', '毛利不变', '订单不变'], correct: 1, why: '教学式：日毛利 = (10.9 − 竞价)×订单——竞价抬升让单件利润空间收窄，投放要算边际账（本页竞价滑块联动）。' },
  { q: '库存低于安全水位（50 件）时应？', opts: ['继续加大投放', '触发断货预警：立即补货或调低投放节奏', '下架全部链接', '不用理会'], correct: 1, why: '断货预警分支：水位 <50 件即告警——断货导致链接权重下滑，处置是补货上量或收紧投放（本页双向演示）。' },
  { q: '物流链路「干线」环节的含义是？', opts: ['末端快递配送', '国内仓到海外仓之间的国际运输段（海运/空运）', '退货处理', '包装环节'], correct: 1, why: '链路三段：国内仓→干线（海/空）→海外仓+末端——空运快但贵、海运便宜但慢，按货值与时效组合（本页链路与运输机动画）。' },
  { q: '运营复盘时最应优先看的一组读数是？', opts: ['只看订单量', '订单量+日毛利+库存可售天数（盈利与断货双约束）', '只看粉丝数', '只看曝光量'], correct: 1, why: '运营复盘（教学参考口径）：订单是规模、毛利是质量、可售天数是风险——三者合看才是完整漏斗健康度（本页毛利屏读数）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '漏斗联动/物流认知/库存分支/复盘口径四关都过了，跨境电商运营的要点就算过关。' : '回看第 3/5/6 章，重点复习竞价边际账与断货预警分支。'}</p></div>`;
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
  title: '跨境运营岗位认知与工作台总览',
  lesson: `<p>〈跨境电商运营管理师〉（2025 年第七批新职业）：统筹<b>选品/listing/广告投放/物流/库存</b>五环的店铺操盘手。</p><p>工作台布局：后方选品墙与 listing/广告屏、左前工作台、右前物流链路与库存沙盘、上方毛利看板。读数为教学口径。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['竞价', 'bd'], ['订单', 'od'], ['日毛利', 'pf'], ['库存', 'iv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('bd', `$${P.bid.toFixed(2)}`);
      hud.set('od', `${calcOrders()} 单/日`);
      hud.set('pf', `$${calcProfit().toFixed(1)}`);
      hud.set('iv', `${P.inv.toFixed(0)} 件`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 5, 22], tgt: [-1, 2.2, -1] },
});
CHAPTERS.push({
  title: '选品与 listing 优化',
  lesson: `<p><b>选品</b>是漏斗起点：市场需求、竞争度、利润空间三维筛选（选品墙 12 格示意）。</p><p><b>listing</b> 是承接：标题关键词覆盖、主图点击率、卖点文案——listing 质量决定转化率，流量来了接不住等于白烧广告。选品与 listing 都确认后，才进入投放放大。</p>`,
  mount(c) {
    const hud = hudCard([
      ['选品三维', 'sc'], ['listing', 'ls'], ['转化率', 'cv'], ['下一步', 'nx'],
    ]);
    c.appendChild(hud.el);
    hud.set('sc', '需求/竞争/利润');
    hud.set('ls', '标题+主图+卖点');
    hud.set('cv', 'listing 质量');
    hud.set('nx', '广告投放');
  },
  hud(c) { const h = hudCard([['选品', 's'], ['listing', 'l']]); c.appendChild(h.el); h.set('s', '漏斗起点'); h.set('l', '承接流量'); return h; },
  cam: { pos: [7, 3, 2.2], tgt: [7, 2.2, -4.5] },
});
CHAPTERS.push({
  title: '广告投放漏斗（竞价联动）',
  lesson: `<p>漏斗动画：选品 → listing → 广告位的光点流动即流量路径。<b>竞价</b>抬升曝光与订单，但单件毛利变薄（教学式：订单 = 30 + 40×竞价；日毛利 = (10.9 − 竞价)×订单）。</p><p>投放是边际账：竞价加到毛利增速放缓即收手——本页竞价滑块联动毛利屏读数。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '广告竞价', min: SPEC.bidMin, max: SPEC.bidMax, step: 0.1, value: P.bid, unit: ' $', fmt: (v) => v.toFixed(2), onInput: (v) => { setLine({ bid: v }); this._sync(); } }));
    const hud = hudCard([
      ['竞价', 'bd'], ['订单', 'od'], ['单件毛利', 'up'], ['日毛利', 'pf'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('bd', `$${P.bid.toFixed(2)}`);
      hud.set('od', `${calcOrders()} 单/日`);
      hud.set('up', `$${(SPEC.price - SPEC.cost - SPEC.ship - P.bid).toFixed(2)}`);
      hud.set('pf', `$${calcProfit().toFixed(1)}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1, 3.4, 6], tgt: [-6, 2.6, -4.6] },
});
CHAPTERS.push({
  title: '物流链路',
  lesson: `<p>链路三段：<b>国内仓 → 干线（海/空）→ 海外仓+末端配送</b>。空运快但贵、海运便宜但慢——按货值与客户时效要求组合方案。</p><p>本页链路带+干线运输机动画：货物经三节点流向海外仓。物流时效影响断货风险（下一章库存联动）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['国内仓', 'a'], ['干线', 'b'], ['海外仓', 'c'], ['方式', 'm'],
    ]);
    c.appendChild(hud.el);
    hud.set('a', '集货打包');
    hud.set('b', '海/空运');
    hud.set('c', '末端配送');
    hud.set('m', '按货值组合');
  },
  hud(c) { const h = hudCard([['链路', 'l'], ['时效', 't']]); c.appendChild(h.el); h.set('l', '三段式'); h.set('t', '影响断货'); return h; },
  cam: { pos: [-2.5, 3.6, 7.5], tgt: [3.4, 1.4, 2.6] },
});
CHAPTERS.push({
  title: '库存沙盘与毛利联动',
  lesson: `<p><b>库存水位</b>沙盘随库存滑块联动（箱堆 0/低/中/满四级）；可售天数 = 库存/订单（教学式）。</p><p>投放放量时订单↑→可售天数↓——「一边放大投放、一边盯补货节奏」是运营的基本功：日毛利与可售天数要合看。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '库存水位', min: SPEC.invMin, max: SPEC.invMax, step: 10, value: P.inv, unit: ' 件', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ inv: v }); checkShort(); this._sync(); } }));
    const hud = hudCard([
      ['库存', 'iv'], ['订单', 'od'], ['可售天数', 'dy'], ['水位', 'lv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('iv', `${P.inv.toFixed(0)} 件`);
      hud.set('od', `${calcOrders()} 单/日`);
      hud.set('dy', `${calcDays().toFixed(1)} 天`);
      hud.set('lv', shortOfStock() ? '低于安全线 ⚠' : '安全 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.4, 2.6, 8], tgt: [7, 0.8, 3] },
});
CHAPTERS.push({
  title: '断货预警分支（双向）',
  lesson: `<p><b>断货预警双向演示</b>：库存降到安全水位（50 件）以下 → 预警灯变红+「断货预警」告警（断货即链接权重下滑）；点<b>补货</b> → 库存回补、预警解除清警。</p><p>预警处置两选一：补货上量（保链接）或调低投放节奏（省预算）——「先保链接不断货」是运营红线。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '库存水位', min: SPEC.invMin, max: SPEC.invMax, step: 10, value: P.inv, unit: ' 件', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ inv: v }); checkShort(); this._sync(); } }));
    c.appendChild(mkWideBtn('补货 +100 件', () => { restock(100); this._sync(); }, true));
    c.appendChild(mkWideBtn('运营复盘', () => checkEval(), true));
    const hud = hudCard([
      ['预警灯', 'wl'], ['水位', 'lv'], ['告警', 'al'], ['处置', 'ac'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wl', shortOfStock() ? '红 ⚠' : '绿 ✓');
      hud.set('lv', `${P.inv.toFixed(0)} 件`);
      hud.set('al', state.alarm ? '断货预警 ⚠' : '无 ✓');
      hud.set('ac', shortOfStock() ? '补货/降投放' : '正常运营');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.4, 3.4, 9], tgt: [7.6, 1.6, 3] },
});
CHAPTERS.push({
  title: '复盘与放大',
  lesson: `<p>运营复盘四环：<b>选品</b>（利润空间复核）→ <b>listing</b>（转化率）→ <b>广告</b>（边际账）→ <b>物流/库存</b>（断货风险）——盈利链接复制放大，亏损链接收缩下架。</p><p>本页运营复盘弹层收口：竞价/订单/毛利/水位四读数合判（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('运营复盘', () => checkEval(), true));
    const hud = hudCard([
      ['选品', 'sc'], ['listing', 'ls'], ['广告', 'ad'], ['库存', 'iv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sc', '利润复核');
      hud.set('ls', '转化跟踪');
      hud.set('ad', `竞价 $${P.bid.toFixed(2)}`);
      hud.set('iv', shortOfStock() ? '断货风险 ⚠' : '水位安全 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10, 8, 18], tgt: [0, 2.5, -1] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：漏斗顺序、竞价联动计算、毛利边际、断货处置、物流干线与复盘口径。六题全对，跨境电商运营的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [0, 3, 0] },
});

function resetAll() {
  clearAlarm();
  P.bid = SPEC.bidNom;
  P.inv = SPEC.invNom;
  restocking = false;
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
    const key = 'edulab-gjcb-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'wall-near', 'funnel-near', 'link-near', 'inv-near', 'profit-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 5) { P.inv = 30; checkShort(); applyParams(); }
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

window.__gjCrossBorderEcom = {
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
  restock,
  checkShort,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      bid: P.bid,
      inv: P.inv,
      orders: calcOrders(),
      profit: calcProfit(),
      days: calcDays(),
      short: shortOfStock(),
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
  wallBuild();
  listingBuild();
  deskBuild();
  profitBuild();
  linkBuild();
  invBuild();
  // 漏斗流动光点
  for (let i = 0; i < 5; i++) {
    const d = mesh(new THREE.SphereGeometry(0.09, 8, 6), CM.flowDot());
    flowDots.push(d);
    machine.add(d);
  }
  drawProfitInit();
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
  window.__gjCrossBorderEcom.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-cross-border-ecom] boot failed:', err);
}

window.addEventListener('resize', onResize);
