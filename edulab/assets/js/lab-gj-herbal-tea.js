/* EduLab · 工匠学院 lab-gj-herbal-tea.js — 代用茶加工三维互动实训（代用茶加工工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为代用茶生产线四工位重建）。
   培训依据：〈代用茶加工工〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（原料筛选/烘焙/拼配/包装/水分/霉变/香气）为行业通用词；读数为教学口径示意。
   教学核心：生产线四工位（振动筛选机/滚筒烘焙机/拼配台/包装机）+传送带物料流动 +
     烘焙温度/时间 → 水分与香气读数联动（教学式：水分 = 12 − 0.08×(T−100)×(t/60)^0.5；香气 = 10 − 0.04×|T−170| − 0.03×|t−50|）+
     水分超标霉变分支双向（水分 >8% → 霉变风险告警；回炉复烘 → 清警）。
   教学参数：烘焙温度 120~220℃（标称 180）、时间 10~90 min（标称 50）；安全水分线 8%（教学口径，页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|roast-near|blend-near|pack-near|belt-near|screen-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  tMin: 120, tMax: 220, tNom: 180,  // 烘焙温度 ℃（标称 180）
  dMin: 10, dMax: 90, dNom: 50,     // 烘焙时间 min（标称 50）
  moistSafe: 8,                     // 安全水分线 %
};

const P = { temp: SPEC.tNom, dur: SPEC.dNom };
let rebaking = false;

// 水分（教学式）：moisture = 12 − 0.08×(T−100)×(t/60)^0.5
const calcMoist = () => Math.max(0, +(12 - 0.08 * (P.temp - 100) * Math.sqrt(P.dur / 60)).toFixed(1));
// 香气指数（教学式）：aroma = 10 − 0.04×|T−170| − 0.03×|t−50|
const calcAroma = () => Math.max(0, +(10 - 0.04 * Math.abs(P.temp - 170) - 0.03 * Math.abs(P.dur - 50)).toFixed(1));
const moistBad = () => calcMoist() > SPEC.moistSafe;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 代用茶产线。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0x9aa69a, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x6e7a6e, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  belt: () => stdMat(0x3a4249, 0.8, 0.1),
  leaf: () => stdMat(0x6a8a4f, 0.7, 0.05),
  leafDark: () => stdMat(0x4a6a3a, 0.7, 0.05),
  sieve: () => stdMat(0x8a9aa8, 0.5, 0.4),
  hopper: () => stdMat(0x4a7f9f, 0.55, 0.3),
  roastBody: () => stdMat(0x2b3238, 0.5, 0.5),
  roastHot: () => new THREE.MeshStandardMaterial({ color: 0xd8683a, emissive: 0x3a1408, emissiveIntensity: 0.8, roughness: 0.5 }),
  blendBox: () => stdMat(0x8a6a4f, 0.7, 0.05),
  blendLeaf: () => stdMat(0x7a9a5a, 0.7, 0.05),
  packBody: () => stdMat(0x3d6a8f, 0.55, 0.3),
  bag: () => new THREE.MeshStandardMaterial({ color: 0xd8cba8, roughness: 0.85 }),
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
  { key: 'hopper', name: '原料斗（投料口）', anchor: [-9.5, 2.4, -2], desc: '投料口：代用茶原料（菊花/金银花/陈皮/大麦等）入线——进料前核验收货记录与感官检查（霉变/异物）。' },
  { key: 'sieve', name: '振动筛选机', anchor: [-7.5, 1.3, -2], desc: '筛选工位：振动筛除碎末/杂质并分级——筛网规格与原料等级对应，筛上物回拣、筛下物另行处理。' },
  { key: 'roast', name: '滚筒烘焙机', anchor: [-2, 1.6, -2], desc: '烘焙工位：温度与时间决定水分与香气——滚筒受热均匀（本页温度/时间滑块联动水分、香气读数）。' },
  { key: 'blend', name: '拼配台', anchor: [4, 1.2, -2], desc: '拼配工位：按配方比例混合原料（四格料箱示意）——拼配均匀度与配方复核是风味一致性关键。' },
  { key: 'pack', name: '包装机', anchor: [9, 1.6, -2], desc: '包装工位：定量装袋/封口/喷码（生产日期批次）——包材密封性决定保质期内的水分回升控制。' },
  { key: 'belt', name: '输送带', anchor: [0, 0.9, -0.6], desc: '工位间输送：物料沿线流动——输送带清洁与交叉污染防控（代用茶属食品级要求）。' },
  { key: 'warn', name: '水分预警灯', anchor: [2, 2.2, 3], desc: '水分超标即红灯：水分 >8% 有霉变风险——复烘合格才能放行包装（本页双向分支）。' },
  { key: 'screen', name: '烘焙工艺屏', anchor: [1, 5.1, -6], desc: '工艺看板：温度/时间/水分/香气实时读数（教学式，页面注明）。' },
  { key: 'bags', name: '成品袋堆', anchor: [11, 0.6, 1.5], desc: '成品区：合格批次成袋码放待检——批次留样与检验记录对应后方可出厂。' },
  { key: 'bin', name: '原料箱', anchor: [-11, 0.6, 2], desc: '原料暂存箱：分原料品种码放、离地存放——防潮防污染是仓储基础要求。' },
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
machine.name = 'herbal-tea-line';

let warnMesh = null;      // 水分预警灯
let screenMesh = null;    // 工艺屏
let roastDrum = null;     // 烘焙滚筒（旋转）
let beltDots = [];        // 传送带物料
let beltT = 0;

function floorBuild() {
  machine.add(mesh(box(30, 0.24, 16), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(6, 0.02, 5), CM.zoneA(), { p: [-8, 0.02, -2] }));
  machine.add(mesh(box(4.5, 0.02, 5), CM.zoneB(), { p: [4, 0.02, -2] }));
  machine.add(mesh(box(4, 0.02, 4), CM.zoneC(), { p: [10.5, 0.02, 1] }));
  machine.add(mesh(box(30, 6, 0.4), CM.wall(), { p: [0, 3, -7], recv: true }));
}

function beltBuild() {
  const g = partGroup(machine, 'belt');
  g.add(mesh(box(21, 0.16, 0.7), CM.belt(), { p: [0, 0.78, -0.6], recv: true, name: 'part-belt' }));
  for (const x of [-9, -4.5, 0, 4.5, 9]) {
    g.add(mesh(cyl(0.34, 0.34, 0.2, 14), CM.steelD(), { r: [Math.PI / 2, 0, 0], p: [x, 0.42, -0.6], name: 'part-belt' }));
  }
  for (let i = 0; i < 5; i++) {
    const d = mesh(box(0.24, 0.14, 0.24), i % 2 ? CM.leaf() : CM.leafDark(), { p: [-9 + i * 4.5, 0.93, -0.6], name: 'part-belt' });
    beltDots.push(d);
    g.add(d);
  }
}

function sieveBuild() {
  const g = partGroup(machine, 'hopper');
  g.add(mesh(box(1.6, 1.6, 1.6), CM.hopper(), { p: [-9.5, 2.2, -2], cast: true, name: 'part-hopper' }));
  const sg = partGroup(machine, 'sieve');
  sg.add(mesh(box(3.6, 0.9, 1.3), CM.sieve(), { p: [-7.5, 1.15, -2], r: [0, 0, -0.06], cast: true, name: 'part-sieve' }));
  sg.add(mesh(box(0.5, 0.6, 0.9), CM.steelD(), { p: [-6.2, 1.0, -2], name: 'part-sieve' }));
  for (let i = 0; i < 6; i++) {
    sg.add(mesh(box(0.16, 0.1, 0.16), CM.leaf(), { p: [-8.8 + i * 0.5, 1.62 + (i % 2) * 0.06, -2], name: 'part-sieve' }));
  }
}

function roastBuild() {
  const g = partGroup(machine, 'roast');
  g.add(mesh(box(4.2, 1.5, 1.9), CM.roastBody(), { p: [-2, 1.15, -2], cast: true, name: 'part-roast' }));
  roastDrum = mesh(cyl(0.62, 0.62, 3.2, 18), CM.steel(), { r: [0, 0, Math.PI / 2], p: [-2, 1.75, -2], cast: true, name: 'part-roast' });
  g.add(roastDrum);
  g.add(mesh(box(0.9, 0.5, 0.08), CM.roastHot(), { p: [-2, 0.95, -1.03], name: 'part-roast' }));
  g.add(mesh(cyl(0.2, 0.26, 0.9, 12), CM.steelD(), { p: [-2, 0.45, -2], name: 'part-roast' }));
}

function blendBuild() {
  const g = partGroup(machine, 'blend');
  g.add(mesh(box(4.2, 0.14, 1.8), CM.blendBox(), { p: [4, 0.98, -2], cast: true, name: 'part-blend' }));
  for (const [x, z] of [[2.4, -2.7], [5.6, -2.7], [2.4, -1.3], [5.6, -1.3]]) {
    g.add(mesh(box(0.12, 0.9, 0.12), CM.steelD(), { p: [x, 0.45, z] }));
  }
  for (let i = 0; i < 4; i++) {
    g.add(mesh(box(0.8, 0.34, 0.6), CM.blendLeaf(), { p: [3.1 + (i % 2) * 1.8, 1.24, -2.45 + Math.floor(i / 2) * 0.9], name: 'part-blend' }));
  }
}

function packBuild() {
  const g = partGroup(machine, 'pack');
  g.add(mesh(box(1.8, 2.6, 1.5), CM.packBody(), { p: [9, 1.3, -2], cast: true, name: 'part-pack' }));
  g.add(mesh(box(0.9, 0.4, 0.06), CM.screenFace(), { p: [9, 1.9, -1.22], name: 'part-pack' }));
  const bg = partGroup(machine, 'bags');
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 3; i++) {
      bg.add(mesh(box(0.55, 0.4, 0.4), CM.bag(), { p: [10.3 + (i % 2) * 0.8, 0.42 + r * 0.44, 1.2 + Math.floor(i / 2) * 0.7], cast: true, name: 'part-bags' }));
    }
  }
}

function warnBuild() {
  const g = partGroup(machine, 'warn');
  g.add(mesh(cyl(0.1, 0.12, 1.9, 10), CM.steelD(), { p: [2, 0.95, 3] }));
  warnMesh = mesh(cyl(0.22, 0.22, 0.26, 12), CM.warnGreen(), { p: [2, 2.05, 3], name: 'part-warn' });
  g.add(warnMesh);
}

function screenBuild() {
  const g = partGroup(machine, 'screen');
  g.add(mesh(box(4.6, 2.3, 0.16), CM.steelD(), { p: [1, 5.1, -6.4], cast: true, name: 'part-screen' }));
  screenMesh = mesh(box(4.0, 1.8, 0.06), CM.screenFace(), { p: [1, 5.1, -6.28] });
  g.add(screenMesh);
}

function binBuild() {
  const g = partGroup(machine, 'bin');
  for (let i = 0; i < 3; i++) {
    g.add(mesh(box(1.1, 0.8, 0.9), CM.blendBox(), { p: [-11, 0.42, 1.2 + i * 1.1], cast: true, name: 'part-bin' }));
    g.add(mesh(box(0.95, 0.2, 0.75), CM.leafDark(), { p: [-11, 0.94, 1.2 + i * 1.1], name: 'part-bin' }));
  }
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  if (warnMesh) warnMesh.material = moistBad() ? CM.warnRed() : CM.warnGreen();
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
  ctx.fillText(`烘焙 ${P.temp.toFixed(0)} ℃ / ${P.dur.toFixed(0)} min`, 40, 90);
  ctx.fillText(`水分 ${calcMoist().toFixed(1)} %（安全线 8%）`, 40, 160);
  const ar = calcAroma();
  ctx.fillStyle = ar >= 9 ? '#4ad07e' : '#e0b34a';
  ctx.fillText(`香气指数 ${ar.toFixed(1)} / 10`, 40, 230);
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText(state.alarm ? '霉变风险告警：回炉复烘' : '水分合格 · 可放行包装', 40, 300);
  ctx.fillStyle = '#5a7a8a'; ctx.font = '24px sans-serif';
  ctx.fillText('教学式：水分=12−0.08×(T−100)×(t/60)^0.5', 40, 356);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  if (roastDrum) roastDrum.rotation.x += dt * 0.9;
  beltT += dt * 0.5;
  beltDots.forEach((d, i) => {
    const x = ((beltT + i * 0.2) % 1) * 21 - 10.5;
    d.position.set(x, 0.93, -0.6);
  });
}

function setLine(o) {
  Object.assign(P, o);
  checkMoist();
  applyParams();
}

function checkMoist() {
  if (moistBad()) {
    if (!state.alarm || !state.alarm.includes('霉变')) {
      setAlarm(`霉变风险告警：水分 ${calcMoist().toFixed(1)}% 超过安全线 ${SPEC.moistSafe}%——回炉复烘后再包装，超标批次不得放行`);
    } else {
      state.alarm = `霉变风险告警：水分 ${calcMoist().toFixed(1)}% 超过安全线 ${SPEC.moistSafe}%——回炉复烘后再包装，超标批次不得放行`;
    }
  } else if (state.alarm && state.alarm.includes('霉变')) {
    clearAlarm();
    toast(`✓ 复烘完成：水分 ${calcMoist().toFixed(1)}% 回到安全线内`, 'ok', 3200);
  }
}

function rebake() {
  // 回炉复烘：时间 +10（封顶 90）
  P.dur = Math.min(SPEC.dMax, P.dur + 10);
  rebaking = true;
  checkMoist();
  toast(`回炉复烘 +10 min：当前 ${P.dur.toFixed(0)} min，水分 ${calcMoist().toFixed(1)}%`, '', 3200);
  applyParams();
}

function checkEval() {
  const bad = state.alarm != null;
  const m = calcMoist();
  showEval('烘焙工艺复核（教学口径）', [
    ['烘焙温度', `${P.temp.toFixed(0)} ℃`, P.temp < 140],
    ['烘焙时间', `${P.dur.toFixed(0)} min`, false],
    ['水分', `${m.toFixed(1)} %`, moistBad()],
    ['香气指数', `${calcAroma().toFixed(1)} / 10`, calcAroma() < 8.5],
    ['霉变风险', moistBad() ? '超标 ⚠' : '合格 ✓', moistBad()],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', bad],
  ], bad ? '水分超标——回炉复烘（时间+10）至水分回线后再放行；香气以温度 170℃/时间 50min 为峰值窗口。' : '水分合格且香气在窗口——放行包装并留批次样。');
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
  front: { pos: [0, 5, 18], tgt: [0, 1.6, -1.5] },
  side: { pos: [19, 5, 8], tgt: [0, 1.5, -1] },
  left: { pos: [-19, 6, 10], tgt: [-7, 1.5, -1] },
  right: { pos: [19, 6, 10], tgt: [7, 1.5, -1] },
  top: { pos: [0, 17, 6], tgt: [0, 0.8, -1] },
  near: { pos: [-1, 3.5, 10], tgt: [-2, 1.4, -2] },
  far: { pos: [21, 11, 24], tgt: [0, 1.5, 0] },
  'roast-near': { pos: [2.5, 3.2, 3.5], tgt: [-2, 1.7, -2] },
  'blend-near': { pos: [1.5, 2.6, 2.5], tgt: [4, 1.1, -2] },
  'pack-near': { pos: [5.5, 2.8, 2.5], tgt: [9, 1.6, -2] },
  'belt-near': { pos: [4, 2.6, 4.5], tgt: [-1, 0.85, -0.6] },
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
  { q: '代用茶生产线四工位的正确顺序是？', opts: ['包装→烘焙→筛选→拼配', '筛选→烘焙→拼配→包装', '烘焙→筛选→包装→拼配', '拼配→包装→筛选→烘焙'], correct: 1, why: '工艺顺序：原料筛选（除杂分级）→烘焙（降水提香）→拼配（按配方混合）→包装（定量封口喷码）——顺序错则品质失控（本页产线布局）。' },
  { q: '按本页教学式，180℃/50min 时水分读数是？', opts: ['12.0%', '9.8%', '6.2%', '4.0%'], correct: 2, why: '教学式：水分 = 12 − 0.08×(180−100)×(50/60)^0.5 = 12 − 0.08×80×0.913 ≈ 6.2%（安全线 8% 以内，页面注明教学口径）。' },
  { q: '水分超过 8% 安全线的直接风险是？', opts: ['香气更浓', '霉变风险——超标批次不得放行，需回炉复烘', '包装更快', '没有影响'], correct: 1, why: '代用茶属食品级：水分超标即霉变风险——本页双向分支（超标告警/复烘清警），放行前必须复烘合格。' },
  { q: '香气指数峰值窗口按本页教学式是？', opts: ['120℃/20min', '170℃/50min', '220℃/90min', '150℃/80min'], correct: 1, why: '教学式 aroma = 10 − 0.04×|T−170| − 0.03×|t−50|：温度 170℃、时间 50min 偏离最小香气最高——过高温时长则香气损失（本页滑块联动）。' },
  { q: '拼配工位的关键控制点是？', opts: ['随意混合', '按配方比例与均匀度控制，保证批次风味一致', '拼得越多越好', '只用一种原料'], correct: 1, why: '拼配决定风味一致性：配方复核+均匀度是关键控制点（本页四格料箱示意）——批次间差异大即拼配失控。' },
  { q: '包装环节喷码（生产日期批次）的作用是？', opts: ['装饰袋面', '批次追溯与留样对应——质量问题可定位批次召回', '提高售价', '没有作用'], correct: 1, why: '批次喷码是追溯基础：成品批次留样与检验记录对应，质量问题可精准定位与召回（本页成品区/喷码示意）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '工位顺序/烘焙联动/霉变分支/拼配包装四关都过了，代用茶加工的要点就算过关。' : '回看第 3/5/6 章，重点复习水分联动与复烘分支。'}</p></div>`;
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
  title: '代用茶加工岗位与产线总览',
  lesson: `<p>〈代用茶加工工〉（2025 年第七批新职业）：从事代用茶（菊花/金银花/陈皮/大麦等非茶原料）的<b>筛选/烘焙/拼配/包装</b>加工（本页读数为教学口径示意）。</p><p>产线布局：左起原料斗+振动筛选机、滚筒烘焙机、拼配台、包装机，输送带串联，成品区码放。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['温度', 'tp'], ['时间', 'du'], ['水分', 'mo'], ['香气', 'ar'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tp', `${P.temp.toFixed(0)} ℃`);
      hud.set('du', `${P.dur.toFixed(0)} min`);
      hud.set('mo', `${calcMoist().toFixed(1)} %`);
      hud.set('ar', `${calcAroma().toFixed(1)}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 5, 18], tgt: [0, 1.6, -1.5] },
});
CHAPTERS.push({
  title: '原料筛选',
  lesson: `<p>投料前<b>感官检查</b>（霉变/异物/气味）与收货记录核对；<b>振动筛选</b>除碎末杂质并分级——筛网规格与等级对应，筛上物回拣。</p><p>代用茶属食品级加工：原料离地存放、防潮防交叉污染（本页原料箱离地码放）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['感官检查', 'sc'], ['筛网分级', 'sv'], ['回拣', 'pk'], ['存放', 'st'],
    ]);
    c.appendChild(hud.el);
    hud.set('sc', '霉变/异物/气味');
    hud.set('sv', '规格对等级');
    hud.set('pk', '筛上物回拣');
    hud.set('st', '离地防潮');
  },
  hud(c) { const h = hudCard([['筛选', 's'], ['分级', 'g']]); c.appendChild(h.el); h.set('s', '除杂第一关'); h.set('g', '筛网定级'); return h; },
  cam: { pos: [-3, 3.2, 4], tgt: [-8, 1.4, -2] },
});
CHAPTERS.push({
  title: '烘焙联动（水分与香气）',
  lesson: `<p>烘焙是核心工位：<b>温度/时间 → 水分与香气</b>（教学式：水分 = 12 − 0.08×(T−100)×(t/60)^0.5；香气 = 10 − 0.04×|T−170| − 0.03×|t−50|）。</p><p>滚筒受热均匀是品质基础：温度过低降水不足（霉变风险），温度过高香气损失——本页双滑块实时联动工艺屏。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '烘焙温度', min: SPEC.tMin, max: SPEC.tMax, step: 10, value: P.temp, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ temp: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '烘焙时间', min: SPEC.dMin, max: SPEC.dMax, step: 5, value: P.dur, unit: ' min', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ dur: v }); this._sync(); } }));
    const hud = hudCard([
      ['温度', 'tp'], ['时间', 'du'], ['水分', 'mo'], ['香气', 'ar'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tp', `${P.temp.toFixed(0)} ℃`);
      hud.set('du', `${P.dur.toFixed(0)} min`);
      hud.set('mo', `${calcMoist().toFixed(1)} %`);
      hud.set('ar', `${calcAroma().toFixed(1)}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.5, 3.2, 3.5], tgt: [-2, 1.7, -2] },
});
CHAPTERS.push({
  title: '拼配与包装',
  lesson: `<p><b>拼配</b>：按配方比例混合（四格料箱示意），均匀度决定批次风味一致——配方复核后投料。<b>包装</b>：定量装袋/封口/喷码（生产日期+批次）——包材密封性决定保质期内水分回升控制。</p><p>合格批次留样并与检验记录对应后方可出厂（本页成品袋堆）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['配方复核', 'fc'], ['均匀度', 'un'], ['封口', 'se'], ['喷码', 'cd'],
    ]);
    c.appendChild(hud.el);
    hud.set('fc', '比例投料');
    hud.set('un', '混合一致性');
    hud.set('se', '密封防潮');
    hud.set('cd', '日期+批次');
  },
  hud(c) { const h = hudCard([['拼配', 'b'], ['包装', 'p']]); c.appendChild(h.el); h.set('b', '配方一致'); h.set('p', '封口喷码'); return h; },
  cam: { pos: [1.5, 2.6, 2.5], tgt: [4, 1.1, -2] },
});
CHAPTERS.push({
  title: '霉变风险分支（双向）',
  lesson: `<p><b>水分超标双向演示</b>：温度/时间不足 → 水分 >8% → 预警灯红+「霉变风险告警」（超标批次不得放行）；点<b>回炉复烘</b>（时间+10）→ 水分回线 → 清警放行。</p><p>「先复烘、再包装」是硬规矩——水分超标出厂即霉变退货与投诉。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '烘焙温度', min: SPEC.tMin, max: SPEC.tMax, step: 10, value: P.temp, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ temp: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('回炉复烘（+10 min）', () => { rebake(); this._sync(); }, true));
    c.appendChild(mkWideBtn('烘焙工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['预警灯', 'wl'], ['水分', 'mo'], ['香气', 'ar'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wl', moistBad() ? '红 ⚠' : '绿 ✓');
      hud.set('mo', `${calcMoist().toFixed(1)} %`);
      hud.set('ar', `${calcAroma().toFixed(1)}`);
      hud.set('al', state.alarm ? '霉变 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [5, 3.4, 7], tgt: [2, 1.6, 2] },
});
CHAPTERS.push({
  title: '仓储与出厂',
  lesson: `<p>成品仓储：成袋码放离地、批次分区、<b>先进先出</b>；出厂前批次留样+检验记录核对——「无检验记录不放行」。</p><p>保质期管理：包材密封性抽检、仓储温湿度监控（本页成品区与原料箱对照）。复核弹层收口全链读数。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('烘焙工艺复核', () => checkEval(), true));
    const hud = hudCard([
      ['码放', 'st'], ['批次', 'bt'], ['留样', 'sp'], ['放行', 'rl'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('st', '离地分区');
      hud.set('bt', '先进先出');
      hud.set('sp', '每批留样');
      hud.set('rl', moistBad() ? '扣发 ⚠' : '放行 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [10, 4.5, 10], tgt: [9, 1, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：工位顺序、水分计算、霉变处置、香气窗口、拼配要点与喷码追溯。六题全对，代用茶加工的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 16], tgt: [0, 2.5, 0] },
});

function resetAll() {
  clearAlarm();
  P.temp = SPEC.tNom;
  P.dur = SPEC.dNom;
  rebaking = false;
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
    const key = 'edulab-gjht-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'roast-near', 'blend-near', 'pack-near', 'belt-near', 'screen-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.temp = 130; P.dur = 20; checkMoist(); applyParams(); }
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

window.__gjHerbalTea = {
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
  rebake,
  checkMoist,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      temp: P.temp,
      dur: P.dur,
      moist: calcMoist(),
      aroma: calcAroma(),
      moistBad: moistBad(),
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
  beltBuild();
  sieveBuild();
  roastBuild();
  blendBuild();
  packBuild();
  warnBuild();
  screenBuild();
  binBuild();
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
  window.__gjHerbalTea.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-herbal-tea] boot failed:', err);
}

window.addEventListener('resize', onResize);
