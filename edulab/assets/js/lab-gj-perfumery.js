/* EduLab · 工匠学院 lab-gj-perfumery.js — 调香实训（香精调配）三维互动实训（调香师方向）
   自研实现：three.js r170 程序化建模（香调金字塔三叠棱台），零外部资产、零外部模型（在 mto 精简骨架上整编）。
   培训依据：《调香师国家职业技能标准》（2025 年版）职业编码 6-11-10-07（人社厅发〔2025〕35 号颁布）。
     职业定义「研制香精配方，使用香料及相应辅料调配产品香气和香味的人员」；
     知识点对应「香精知识（基本概念/用途分类/调配方法）」「感官辨别香料的香气特征」「天然/合成香料辨别」层级，
     不编造条目号；前调/中调/尾调三调结构与配比窗口为调香行业通用概念的教学口径（页面注明）。
   教学核心：调香工作台（香原料瓶阵/天平/试香纸筒）+
     前中后三调配比滑块 → 香调金字塔可视化联动（三层高度按配比缩放）+
     平衡指数教学式：BI = 1 − 0.25×|前调−3|/3 − 0.25×|中调−4|/4 − 0.3×|尾调−2|/2，≥0.70 合格 +
     配比超界 → 气味失衡提示分支（双向冒烟断言：注入失衡告警 / 恢复清警）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|bottles-near|pyramid-near|scale-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  topNom: 3, midNom: 4, baseNom: 2,     // 前调/中调/尾调配比（份，标称）
  tolTop: 2, tolMid: 2.5, tolBase: 2,   // 各调超界容差
  biOk: 0.70,                           // 平衡指数合格线
};

const P = { top: SPEC.topNom, mid: SPEC.midNom, base: SPEC.baseNom, bal: true };

// 平衡指数（教学式）：BI = 1 − 0.25×|前调−3|/3 − 0.25×|中调−4|/4 − 0.3×|尾调−2|/2
const calcBI = () => Math.max(0, +(1 - 0.25 * Math.abs(P.top - 3) / 3 - 0.25 * Math.abs(P.mid - 4) / 4 - 0.3 * Math.abs(P.base - 2) / 2).toFixed(2));
const biOk = () => calcBI() >= SPEC.biOk && P.bal;
// 超界判定：任一调偏离标称超过容差
function judgeImbalance() {
  if (Math.abs(P.top - SPEC.topNom) > SPEC.tolTop) return 'top';
  if (Math.abs(P.mid - SPEC.midNom) > SPEC.tolMid) return 'mid';
  if (Math.abs(P.base - SPEC.baseNom) > SPEC.tolBase) return 'base';
  return 'none';
}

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 调香工作台。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  floor: () => stdMat(0x9aa2a8, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05),
  wall: () => stdMat(0x666e74, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  tableW: () => stdMat(0x6e5640, 0.72, 0.05),
  glass: () => new THREE.MeshStandardMaterial({ color: 0xdfeef2, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.42 }),
  liquidTop: () => new THREE.MeshStandardMaterial({ color: 0x9fd86a, roughness: 0.2, transparent: true, opacity: 0.6 }),
  liquidMid: () => new THREE.MeshStandardMaterial({ color: 0xe88ab0, roughness: 0.2, transparent: true, opacity: 0.6 }),
  liquidBase: () => new THREE.MeshStandardMaterial({ color: 0x8a6a3f, roughness: 0.25, transparent: true, opacity: 0.65 }),
  capGold: () => stdMat(0xc8a850, 0.3, 0.7),
  pyramidTop: () => new THREE.MeshStandardMaterial({ color: 0x9fd86a, roughness: 0.4, transparent: true, opacity: 0.55 }),
  pyramidMid: () => new THREE.MeshStandardMaterial({ color: 0xe88ab0, roughness: 0.4, transparent: true, opacity: 0.55 }),
  pyramidBase: () => new THREE.MeshStandardMaterial({ color: 0x8a6a3f, roughness: 0.4, transparent: true, opacity: 0.55 }),
  scaleBody: () => stdMat(0x3d6a8f, 0.4, 0.5),
  paperStrip: () => stdMat(0xf2eee0, 0.95, 0.0),
  lampShade: () => stdMat(0x3a4249, 0.55, 0.4),
  lampWarm: () => new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc878, emissiveIntensity: 1.6 }),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampG: () => stdMat(0x37c46f, 0.4, 0), lampY: () => stdMat(0xd8b53a, 0.4, 0), lampR: () => stdMat(0xd8453a, 0.4, 0),
  panelBody: () => stdMat(0x2b3238, 0.6, 0.3),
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
  { key: 'bottles', name: '香原料瓶阵', anchor: [-3.5, 1.5, -0.5], desc: '香料（天然/合成）原料瓶：标准技能「通过感官辨别香料的香气特征」「辨别香料中天然香料的来源、合成香料加工工艺对香气的影响」。' },
  { key: 'scale', name: '配比天平', anchor: [-0.8, 1.3, 0.3], desc: '配方称量器具：调配方法要求配比精确——「研制香精配方」以称量记录为配方化基础。' },
  { key: 'strips', name: '试香纸筒', anchor: [0.9, 1.3, -0.3], desc: '试香纸（闻香纸）：蘸取香精后静置闻香——感官评价贯穿调配全程（前调 10min/中调 1h/尾调 数小时后的分段闻香为行业惯例，教学口径）。' },
  { key: 'pyramid', name: '香调金字塔（可视化）', anchor: [3.6, 1.9, -1], desc: '前调（头香）/中调（体香）/尾调（基香）三调结构可视化：层高随配比缩放——三调配比是香精调配方法的核心结构（教学口径）。' },
  { key: 'lamp', name: '工作灯', anchor: [1.8, 2.9, -1.4], desc: '调香工作位照明：色温中性、避免阳光直射瓶内香料变质（香料避光是储存常识，教学口径）。' },
  { key: 'panel', name: '读数屏', anchor: [-1, 4.6, -5.5], desc: '工位读数屏：三调配比、平衡指数与失衡判定实时读数（教学演示面板）。' },
  { key: 'table', name: '调香工作台', anchor: [-1, 0.95, 0], desc: '标准职业环境：调香操作台——清洁无异味是感官评价的环境前提（嗅觉灵敏是职业能力特征）。' },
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
machine.name = 'perfumery-bench';

let pyrTop = null, pyrMid = null, pyrBase = null;
let screenMesh = null;

function floorBuild() {
  machine.add(mesh(box(26, 0.24, 18), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(9, 0.02, 7), CM.zoneA(), { p: [-1, 0.02, 0] }));
  machine.add(mesh(box(4, 0.02, 4), CM.zoneB(), { p: [3.6, 0.02, -1] }));
  machine.add(mesh(box(26, 6, 0.4), CM.wall(), { p: [0, 3, -6.5], recv: true }));
}

function tableBuild() {
  const g = partGroup(machine, 'table');
  g.add(mesh(box(10, 0.18, 3.2), CM.tableW(), { p: [-1, 0.9, 0], cast: true, recv: true, name: 'part-table' }));
  for (const [x, z] of [[-5.5, -1.3], [3.5, -1.3], [-5.5, 1.3], [3.5, 1.3]]) {
    g.add(mesh(box(0.16, 0.82, 0.16), CM.steelD(), { p: [x, 0.45, z] }));
  }
}

function bottlesBuild() {
  const g = partGroup(machine, 'bottles');
  const cols = [CM.liquidTop(), CM.liquidMid(), CM.liquidBase(), CM.liquidTop(), CM.liquidMid(), CM.liquidBase()];
  for (let i = 0; i < 6; i++) {
    const bx = -5.2 + i * 0.72;
    g.add(mesh(cyl(0.14, 0.14, 0.42, 14), CM.glass(), { p: [bx, 1.21, -0.7] }));
    g.add(mesh(cyl(0.11, 0.11, 0.24, 12), cols[i], { p: [bx, 1.16, -0.7] }));
    g.add(mesh(cyl(0.06, 0.06, 0.1, 10), CM.capGold(), { p: [bx, 1.47, -0.7] }));
  }
  // 后排大瓶×2（琥珀色原料）
  for (const bx of [-4.3, -1.4]) {
    g.add(mesh(cyl(0.2, 0.2, 0.6, 16), CM.glass(), { p: [bx, 1.3, -1.1] }));
    g.add(mesh(cyl(0.16, 0.16, 0.36, 14), CM.liquidBase(), { p: [bx, 1.22, -1.1] }));
  }
}

function scaleBuild() {
  const g = partGroup(machine, 'scale');
  g.add(mesh(box(0.7, 0.1, 0.42), CM.scaleBody(), { p: [-0.8, 1.04, 0.3], cast: true, name: 'part-scale' }));
  g.add(mesh(cyl(0.02, 0.02, 0.5, 8), CM.steel(), { p: [-0.8, 1.3, 0.3] }));
  g.add(mesh(box(0.5, 0.03, 0.03), CM.steel(), { p: [-0.8, 1.55, 0.3], r: [0, 0, -0.12] }));
  g.add(mesh(cyl(0.11, 0.13, 0.04, 14), CM.steel(), { p: [-1.05, 1.38, 0.3] }));
  g.add(mesh(cyl(0.11, 0.13, 0.04, 14), CM.steel(), { p: [-0.55, 1.72, 0.3] }));
}

function stripsBuild() {
  const g = partGroup(machine, 'strips');
  g.add(mesh(cyl(0.22, 0.22, 0.3, 16), CM.glass(), { p: [0.9, 1.14, -0.3] }));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.add(mesh(box(0.035, 0.62, 0.014), CM.paperStrip(), { p: [0.9 + Math.cos(a) * 0.08, 1.5, -0.3 + Math.sin(a) * 0.08], r: [Math.sin(a) * 0.16, 0, Math.cos(a) * 0.16] }));
  }
}

function pyramidBuild() {
  const g = partGroup(machine, 'pyramid');
  // 三叠棱台（层高按配比缩放，animate 内更新）
  pyrBase = mesh(new THREE.CylinderGeometry(0.62, 0.78, 1, 4), CM.pyramidBase(), { p: [3.6, 0.9, -1], cast: true, name: 'part-pyramid' });
  pyrMid = mesh(new THREE.CylinderGeometry(0.44, 0.6, 1, 4), CM.pyramidMid(), { p: [3.6, 1.4, -1], cast: true, name: 'part-pyramid' });
  pyrTop = mesh(new THREE.CylinderGeometry(0.02, 0.42, 1, 4), CM.pyramidTop(), { p: [3.6, 1.9, -1], cast: true, name: 'part-pyramid' });
  g.add(pyrBase, pyrMid, pyrTop);
}

function lampBuild() {
  const g = partGroup(machine, 'lamp');
  g.add(mesh(cyl(0.05, 0.05, 1.3, 10), CM.steelD(), { p: [1.8, 1.9, -1.4] }));
  g.add(mesh(new THREE.ConeGeometry(0.4, 0.3, 14, 1, true), CM.lampShade(), { p: [1.8, 2.6, -1.4], r: [Math.PI, 0, 0] }));
  g.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), CM.lampWarm(), { p: [1.8, 2.5, -1.4] }));
}

function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(4.2, 2.2, 0.16), CM.panelBody(), { p: [-1, 4.5, -6.3], cast: true, name: 'part-panel' }));
  screenMesh = mesh(box(3.6, 1.7, 0.06), CM.screenFace(), { p: [-1, 4.5, -6.18] });
  g.add(screenMesh);
}

/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  // 金字塔层高按配比缩放（视觉联动，层间无缝叠放）
  const hB = Math.max(0.25, (P.base + 1) / 4.5);
  const hM = Math.max(0.25, (P.mid + 1) / 5.5);
  const hT = Math.max(0.25, (P.top + 1) / 4.5);
  if (pyrBase) { pyrBase.scale.y = hB; pyrBase.position.y = 0.6 + hB / 2; }
  if (pyrMid) { pyrMid.scale.y = hM; pyrMid.position.y = 0.6 + hB + hM / 2; }
  if (pyrTop) { pyrTop.scale.y = hT; pyrTop.position.y = 0.6 + hB + hM + hT / 2; }
  if (screenMesh) drawScreen();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d1a14'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8b8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`前调 ${P.top.toFixed(1)} 份 · 中调 ${P.mid.toFixed(1)} 份`, 40, 90);
  ctx.fillText(`尾调 ${P.base.toFixed(1)} 份`, 40, 155);
  const bi = calcBI();
  ctx.fillStyle = biOk() ? '#4ad07e' : '#e0b34a';
  ctx.fillText(`平衡指数 ${bi.toFixed(2)} ${biOk() ? '✓' : '⚠'}`, 40, 230);
  const imb = judgeImbalance();
  ctx.fillStyle = imb !== 'none' ? '#ff6b57' : '#3a8f5f'; ctx.font = 'bold 36px sans-serif';
  const names = { none: '三调平衡 · 配方在窗', top: '前调超界：头香冲鼻', mid: '中调超界：体香浊闷', base: '尾调超界：压垮整体' };
  ctx.fillText(names[imb], 40, 300);
  screenMesh.material.map.needsUpdate = true;
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

function injectImbalance() {
  setLine({ top: 6, mid: 4, base: 5 });
  P.bal = false;
  setAlarm('气味失衡告警：前调与尾调均超界——头香冲鼻且尾调压垮整体，需回调配比重新称量');
  applyParams();
}

function recoverBalance() {
  setLine({ top: SPEC.topNom, mid: SPEC.midNom, base: SPEC.baseNom });
  P.bal = true;
  clearAlarm();
  toast('✓ 配比回调至窗口：三调平衡，试香纸复闻确认', 'ok', 3200);
  applyParams();
}

function checkBI() {
  const bi = calcBI();
  const imb = judgeImbalance();
  const bad = !biOk();
  showEval('配方平衡复核（教学口径）', [
    ['前调（头香）', `${P.top.toFixed(1)} 份（标称 ${SPEC.topNom}±${SPEC.tolTop}）`, Math.abs(P.top - SPEC.topNom) > SPEC.tolTop],
    ['中调（体香）', `${P.mid.toFixed(1)} 份（标称 ${SPEC.midNom}±${SPEC.tolMid}）`, Math.abs(P.mid - SPEC.midNom) > SPEC.tolMid],
    ['尾调（基香）', `${P.base.toFixed(1)} 份（标称 ${SPEC.baseNom}±${SPEC.tolBase}）`, Math.abs(P.base - SPEC.baseNom) > SPEC.tolBase],
    ['平衡指数', `${bi.toFixed(2)}`, !biOk()],
  ], bad ? '配方失衡——按「超界回调 / 天平复称」的方向调整，试香纸复闻后定稿。' : '三调平衡在窗——记录配方并留样陈化熟成（教学口径）。');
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
  front: { pos: [1, 5, 20], tgt: [-1, 1.8, -0.5] },
  side: { pos: [20, 5.5, 6], tgt: [-1, 1.6, 0] },
  left: { pos: [-18, 6, 10], tgt: [-4, 1.4, 0] },
  right: { pos: [18, 6, 10], tgt: [2, 1.6, 0] },
  top: { pos: [0, 16, 5], tgt: [0, 1, 0] },
  near: { pos: [3, 3.5, 9], tgt: [-0.5, 1.4, 0] },
  far: { pos: [22, 10, 24], tgt: [0, 1.6, 0] },
  'bottles-near': { pos: [-2.5, 2.2, 2], tgt: [-4.3, 1.2, -0.8] },
  'pyramid-near': { pos: [1.6, 2.6, 1.8], tgt: [3.6, 1.7, -1] },
  'scale-near': { pos: [-1.6, 2.2, 2], tgt: [-0.8, 1.3, 0.3] },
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
  { q: '调香师的职业定义核心是？', opts: ['销售香水', '研制香精配方，使用香料及辅料调配产品香气和香味', '种植香料作物', '包装设计'], correct: 1, why: '职业定义原文：研制香精配方，使用香料及相应辅料调配产品香气和香味的人员——配方研制与调配是核心职能。' },
  { q: '前调/中调/尾调的三调结构指？', opts: ['三种品牌', '头香（挥发快）→体香（主体气息）→基香（留香持久）的香气层次', '三种容器', '三次过滤'], correct: 1, why: '三调结构是香精调配方法的核心层次（行业通用概念，教学口径）：前调挥发快、中调为主体、尾调留香最久（本页金字塔层高随配比缩放）。' },
  { q: '尾调（基香）配比超界（过重）的典型后果是？', opts: ['头香更清新', '气味失衡——基香压垮整体、气息沉闷', '留香更短', '没有影响'], correct: 1, why: '本页失衡判定：尾调超界即「压垮整体」告警——三调配比须在窗口内（本页分支演示）。' },
  { q: '标准要求「辨别香料中天然/合成香料」的能力指？', opts: ['看价格', '通过感官依据香气香味辨别天然来源与合成工艺对香气的影响', '看颜色', '称重量'], correct: 1, why: '标准技能原文：根据香气香味，辨别香料中天然香料的来源、加工工艺对香气香味的影响/合成香料不同加工工艺的影响——感官辨别是基本功。' },
  { q: '配比称量环节的意义是？', opts: ['仪式感', '配方化记录——「研制香精配方」要求配比精确可复现', '越随意越好', '只为了好看'], correct: 1, why: '职业定义以「研制香精配方」为首——天平称量使配比精确、配方可复现（本页天平+称量章节）。' },
  { q: '试香纸（闻香纸）的作用是？', opts: ['装饰瓶口', '蘸取香精分段闻香做感官评价——避免直接闻瓶口串味', '过滤杂质', '封口防漏'], correct: 1, why: '感官评价贯穿调配全程：试香纸蘸取后分段闻香（前/中/尾调随时间展开）——直接闻瓶口易串味且嗅感失真（本页试香纸章节）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '原料/配比联动/失衡分支/感官检验四关都过了，调香的要点就算过关。' : '回看第 3/5 章，重点复习三调配比联动与气味失衡分支。'}</p></div>`;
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
  title: '调香工作台总览与调香师职责',
  lesson: `<p>职业定义「<b>研制香精配方</b>，使用香料及相应辅料<b>调配产品香气和香味</b>的人员」。职业能力特征：嗅觉、味觉灵敏，对香料及辅料无严重过敏反应。</p><p>工作台布局：香原料瓶阵（前/中/尾调原料瓶）+配比天平+试香纸筒+香调金字塔可视化+读数屏。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['前调', 'tp'], ['中调', 'md'], ['尾调', 'bs'], ['平衡指数', 'bi'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tp', `${P.top.toFixed(1)} 份`);
      hud.set('md', `${P.mid.toFixed(1)} 份`);
      hud.set('bs', `${P.base.toFixed(1)} 份`);
      hud.set('bi', `${calcBI().toFixed(2)} ${biOk() ? '✓' : '⚠'}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1, 5, 20], tgt: [-1, 1.8, -0.5] },
});
CHAPTERS.push({
  title: '香原料瓶阵与感官辨别',
  lesson: `<p>标准技能「<b>通过感官辨别香料的香气特征及应用范围</b>」「辨别香料中<b>天然香料</b>的来源、<b>合成香料</b>不同加工工艺对香气香味的影响」——闻香识料是调香师第一基本功。</p><p>本页瓶阵按三调归位（绿=前调原料/粉=中调/棕=尾调示意）——「香料是否变质」也靠感官辨别（1.2.1），瓶阵标签与开封日期管理是储存纪律。</p>`,
  mount(c) {
    const hud = hudCard([
      ['天然/合成', 'ns'], ['感官辨别', 'sn'], ['变质检查', 'bd'], ['标签管理', 'lb'],
    ]);
    c.appendChild(hud.el);
    hud.set('ns', '来源可辨');
    hud.set('sn', '香气特征');
    hud.set('bd', '是否变质');
    hud.set('lb', '开封日期');
  },
  hud(c) { const h = hudCard([['原料', 'p'], ['感官', 's']]); c.appendChild(h.el); h.set('p', '三调归位'); h.set('s', '闻香识料'); return h; },
  cam: { pos: [-2.5, 2.2, 2], tgt: [-4.3, 1.2, -0.8] },
});
CHAPTERS.push({
  title: '前中后三调与金字塔联动',
  lesson: `<p>三调结构（行业通用概念，教学口径）：<b>前调（头香）</b>挥发快、第一印象；<b>中调（体香）</b>主体气息；<b>尾调（基香）</b>留香持久。标称配比 <b>3 : 4 : 2</b> 份。</p><p><b>平衡指数教学式</b>：BI = 1 − 0.25×|前调−3|/3 − 0.25×|中调−4|/4 − 0.3×|尾调−2|/2，≥0.70 合格。拖动三滑块观察金字塔层高与平衡指数联动——配比即配方骨架。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '前调（头香）', min: 0.5, max: 6, step: 0.5, value: P.top, unit: ' 份', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ top: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '中调（体香）', min: 1, max: 7, step: 0.5, value: P.mid, unit: ' 份', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ mid: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '尾调（基香）', min: 0.5, max: 5, step: 0.5, value: P.base, unit: ' 份', fmt: (v) => v.toFixed(1), onInput: (v) => { setLine({ base: v }); this._sync(); } }));
    const hud = hudCard([
      ['三调配比', 'rt'], ['超界判定', 'jb'], ['平衡指数', 'bi'], ['金字塔', 'py'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const imb = judgeImbalance();
      hud.set('rt', `${P.top.toFixed(1)} : ${P.mid.toFixed(1)} : ${P.base.toFixed(1)}`);
      hud.set('jb', imb === 'none' ? '在窗 ✓' : `${{ top: '前调', mid: '中调', base: '尾调' }[imb]}超界 ⚠`);
      hud.set('bi', calcBI().toFixed(2));
      hud.set('py', '层高联动中');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.6, 2.6, 1.8], tgt: [3.6, 1.7, -1] },
});
CHAPTERS.push({
  title: '称量与天平（配方化）',
  lesson: `<p>「研制<b>香精配方</b>」要求配比精确可复现：天平称量每一份原料、记录配方单——配比数据化才能从试香走向量产。</p><p>本页天平演示：左右盘+横梁倾斜随配比微动（示意）——称量误差是配方失衡的隐形来源，「先称准、再调香」。</p>`,
  mount(c) {
    const hud = hudCard([
      ['称量精度', 'ac'], ['配方记录', 'rc'], ['留样', 'sp'], ['复现性', 'rp'],
    ]);
    c.appendChild(hud.el);
    hud.set('ac', '精确称量');
    hud.set('rc', '配方单留痕');
    hud.set('sp', '批号留样');
    hud.set('rp', '可复现');
  },
  hud(c) { const h = hudCard([['称量', 'p'], ['配方', 'f']]); c.appendChild(h.el); h.set('p', '天平精确'); h.set('f', '单据留痕'); return h; },
  cam: { pos: [-1.6, 2.2, 2], tgt: [-0.8, 1.3, 0.3] },
});
CHAPTERS.push({
  title: '配比超界与气味失衡分支（双向）',
  lesson: `<p>任一调偏离标称超过容差（前调 ±2 / 中调 ±2.5 / 尾调 ±2）即<b>气味失衡</b>：前调过冲→头香冲鼻；中调过重→体香浊闷；尾调过重→压垮整体。</p><p><b>双向演示</b>：注入失衡工况（前调 6+尾调 5）→ 「气味失衡告警」+金字塔变形；回调标称 → 清警+试香纸复闻确认。「失衡必回调、复闻再定稿」。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '平衡（常态）'], ['bad', '注入失衡工况']], P.bal ? 'ok' : 'bad', (k) => { k === 'bad' ? injectImbalance() : recoverBalance(); this._sync(); }));
    c.appendChild(mkWideBtn('配方平衡复核', () => checkBI(), true));
    const hud = hudCard([
      ['超界判定', 'jb'], ['平衡指数', 'bi'], ['处置', 'act'], ['复闻', 'sm'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const imb = judgeImbalance();
      hud.set('jb', imb === 'none' ? '在窗 ✓' : `${{ top: '前调', mid: '中调', base: '尾调' }[imb]}超界 ⚠`);
      hud.set('bi', `${calcBI().toFixed(2)} ${biOk() ? '✓' : '⚠'}`);
      hud.set('act', imb !== 'none' ? '回调配比重称' : '—');
      hud.set('sm', '复闻确认');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.5, 3.8, 8], tgt: [0.8, 1.9, -0.6] },
});
CHAPTERS.push({
  title: '试香纸与陈化熟成',
  lesson: `<p><b>试香纸</b>（闻香纸）蘸取香精后分段闻香：前调 10 分钟展开、中调 1 小时、尾调数小时后余韵（行业惯例，教学口径）——避免直接闻瓶口串味与嗅疲劳。</p><p>定稿后<b>留样陈化</b>：香精在避光环境中熟成使香气融合圆润；批号留样保证批次可追溯——「配方+陈化+留样」是香精定稿的三件套。</p>`,
  mount(c) {
    const hud = hudCard([
      ['分段闻香', 'sm'], ['嗅疲劳防护', 'ft'], ['陈化熟成', 'ag'], ['批号留样', 'sp'],
    ]);
    c.appendChild(hud.el);
    hud.set('sm', '试香纸分段');
    hud.set('ft', '间歇闻香');
    hud.set('ag', '避光静置');
    hud.set('sp', '批次追溯');
  },
  hud(c) { const h = hudCard([['试香', 'p'], ['陈化', 'a']]); c.appendChild(h.el); h.set('p', '分段闻香'); h.set('a', '熟成融合'); return h; },
  cam: { pos: [2.5, 2.4, 3], tgt: [0.9, 1.3, -0.3] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：职业定义、三调结构、尾调超界后果、天然合成辨别、称量意义与试香纸作用。六题全对，调香的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [0, 2.5, 0] },
});

function resetAll() {
  clearAlarm();
  P.top = SPEC.topNom;
  P.mid = SPEC.midNom;
  P.base = SPEC.baseNom;
  P.bal = true;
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
    const key = 'edulab-gjlk-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'bottles-near', 'pyramid-near', 'scale-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { injectImbalance(); }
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
  applyParams();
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
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjPerfumery = {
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
  injectImbalance,
  recoverBalance,
  checkBI,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      top: P.top,
      mid: P.mid,
      base: P.base,
      bi: calcBI(),
      biOk: biOk(),
      imbalance: judgeImbalance(),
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
  tableBuild();
  bottlesBuild();
  scaleBuild();
  stripsBuild();
  pyramidBuild();
  lampBuild();
  panelBuild();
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
  window.__gjPerfumery.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-perfumery] boot failed:', err);
}
window.addEventListener('resize', onResize);
