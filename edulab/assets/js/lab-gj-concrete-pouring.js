/* EduLab · 工匠学院 lab-gj-concrete-pouring.js — 梁板混凝土浇筑三维互动实训（建筑方向·混凝土工）
   three.js r170 程序化建模，无外部资产与模型文件；本版在模板工程版骨架上整编（GJ-06 批）。
   培训依据：《砌筑工国家职业标准》（2023 年版）职业编码 6-29-01-01（建筑工种兜底口径·混凝土浇筑），
     与模板工程版同口径引用；术语（坍落度/分层浇筑/振捣/蜂窝麻面/离析/泌水/收面/养护）
     与通用混凝土结构工程施工教材一致（GB50666 教学口径）。
   教学核心：梁模浇筑区剖视（钢筋网在模+泵管布料+插入式振捣棒+坍落度筒）——
     浇筑工序排序练习（浇筑前检查→坍落度检测→润管→分层布料→逐层振捣→收面→养护，
     十步打乱点选、错序拦截+正确全流程双向断言）；
     欠振分支 → 密实度掉到 82% + 蜂窝麻面告警（双向：重新振捣回升解除）；
     坍落度四档（35/80/120/180mm）→ 流动性与振捣需求联动；
     振捣三档（欠振 15s/合格 30s/过振 60s）→ 密实度 82/95/99% 联动（过振离析提示）。
   教学参数：分层厚度 ≤500mm；振捣棒作用半径 1.25 倍直径；搭接插入下层 50mm；
     密实度合格窗 90~97%；蜂窝＝粗骨料架空无浆填充（教学演示）。
   截图协议：?still=1&shot=视角名或章节号，theme 可选 light|dark（共 7 基准 + 4 特写 + 7 章） */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 浇筑对象与布局（1u = 0.1m，沿用模板工程版：梁模空腔为浇筑对象）
const BEAM_SPAN = 40;
const BEAM_H = 6;
const BEAM_W = 4;
const PROP_H = 21;
const COL_X = -3.2;
const COL_SIZE = 6;
const COL_H = 30;

// 坍落度四档（GB50666 教学分档）：流动性与振捣需求联动（振捣时间系数）
const SLUMPS = [
  { mm: 35, label: '35mm 干硬性', vibK: 1.4, flow: '差（需强制振捣）', ok: true },
  { mm: 80, label: '80mm 低塑性', vibK: 1.15, flow: '一般', ok: true },
  { mm: 120, label: '120mm 塑性', vibK: 1.0, flow: '良好（泵送常用）', ok: true },
  { mm: 180, label: '180mm 大流动性', vibK: 0.85, flow: '很好（易离析需慢浇）', ok: false },
];
// 振捣三档：时间 → 密实度（合格窗 90~97%；过振离析）
const VIBS = [
  { key: 'under', t: 15, dense: 82, ok: false, label: '欠振（~15s）' },
  { key: 'proper', t: 30, dense: 95, ok: true, label: '合格（~30s）' },
  { key: 'over', t: 60, dense: 99, ok: false, label: '过振（~60s·离析）' },
];
const DENSE_MIN = 90;  // 密实度合格下限 %

const P = { slumpIdx: 2, vibIdx: 1 }; // 坍落度档 / 振捣档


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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 砌筑沙盘。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
    throw new Error('WebGL2 unavailable');
  }
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  els.stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x141a20, 40, 95);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 6.5, 17);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.0;
  controls.maxDistance = 80;
  controls.target.set(0, 1.8, 0);

  const hemi = new THREE.HemisphereLight(0xe3ecf3, 0x3a424b, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(12, 22, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -26; keyLight.shadow.camera.right = 26;
  keyLight.shadow.camera.top = 22; keyLight.shadow.camera.bottom = -22;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xc9d9e8, 0.5);
  fill.position.set(-14, 10, -10);
  scene.add(fill);
  const topl = new THREE.PointLight(0xeef4fb, 46, 44, 2);
  topl.position.set(-2, 14, 8);
  scene.add(topl);
}

/* 深青渐变棚拍背景（程序化） */
function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2e3a41');
  gr.addColorStop(0.45, '#1b242b');
  gr.addColorStop(1, '#0e1418');
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* 程序化环境贴图（PMREM）：金属件反射来源 */
function buildEnv() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 128;
  const g2 = cv.getContext('2d');
  const gr = g2.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#eaeff4'); gr.addColorStop(0.5, '#9ba7b2'); gr.addColorStop(1, '#414a52');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  const win2 = win.clone();
  win2.position.set(-21, 9, -13); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  concrete: () => stdMat(0x9aa0a4, 0.9, 0.02),                                                       // 新拌混凝土
  concreteDense: () => stdMat(0x7e858a, 0.78, 0.04),                                                 // 振捣密实后（色深）
  slurry: () => new THREE.MeshPhysicalMaterial({ color: 0xa8a49a, roughness: 0.35, metalness: 0, clearcoat: 0.5 }), // 表面泛浆
  honeycomb: () => stdMat(0x6b6560, 0.95, 0.02),                                                     // 蜂窝麻面（骨料架空）
  rebar: () => stdMat(0x8a6a4a, 0.6, 0.55),                                                          // 钢筋（带锈色）
  panel: () => new THREE.MeshStandardMaterial({ color: 0xc8a06a, roughness: 0.8, metalness: 0.02 }),
  timber: () => stdMat(0x9a6b3f, 0.72, 0.04),
  steel: () => stdMat(0xb7bcc2, 0.32, 0.82),
  steelDark: () => stdMat(0x4b535b, 0.5, 0.6),
  tube: () => stdMat(0x8d949b, 0.42, 0.72),
  pumpPipe: () => stdMat(0xc46a2a, 0.55, 0.35),                                                      // 泵管（橙红）
  vibrator: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.4, metalness: 0.4, clearcoat: 0.3 }), // 振捣棒
  vibHose: () => stdMat(0x2e343a, 0.7, 0.1),                                                         // 振捣棒软管
  slumpCone: () => stdMat(0x9fb6c4, 0.4, 0.7),                                                       // 坍落度筒（金属）
  slumpPaste: () => new THREE.MeshPhysicalMaterial({ color: 0xa8a49a, roughness: 0.5, metalness: 0, clearcoat: 0.2 }), // 浆饼
  bubble: () => new THREE.MeshStandardMaterial({ color: 0xdfe8ea, emissive: 0x4a5a5e, emissiveIntensity: 0.5, transparent: true, opacity: 0.7, roughness: 0.15 }), // 气泡
  cureFilm: () => new THREE.MeshStandardMaterial({ color: 0x8fb8d8, transparent: true, opacity: 0.45, roughness: 0.3, side: THREE.DoubleSide }), // 养护薄膜
  ground: () => stdMat(0x2b3239, 0.95, 0.04),
  bed: () => stdMat(0x6a6e72, 0.9, 0.05),
  chalkBlue: () => new THREE.MeshBasicMaterial({ color: 0x4a8ab4 }),
  chalkRed: () => new THREE.MeshBasicMaterial({ color: 0xd94a3a }),
  plumb: () => stdMat(0xc4cad0, 0.28, 0.85),
  plumbTip: () => stdMat(0x2e343a, 0.5, 0.5),
  okTag: () => new THREE.MeshStandardMaterial({ color: 0x3f8f5f, roughness: 0.6, metalness: 0.1 }),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  woodDark: () => stdMat(0x6e4a2a, 0.68, 0.05),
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

/* 极简几何合并：同类小细节合一个 mesh 控 draw call */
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
  { key: 'checkTool', name: '浇筑前检查（靠尺线锤）', anchor: [COL_X + 2.2, 6, 2.8], desc: '浇筑前联合验收：模板支撑稳定、钢筋绑扎到位、预埋件定位——隐蔽工程验收合格才能浇混凝土。' },
  { key: 'slumpCone', name: '坍落度筒', anchor: [4.5, 1.6, 3.4], desc: '截锥筒实测坍落度：装料插捣→垂直提起→量落差。泵送混凝土常测 120~180mm——每车抽检防离析。' },
  { key: 'pumpPipe', name: '混凝土泵管', anchor: [3.5, 10, 2.2], desc: '拖泵+输送管把混凝土送到浇筑点：布料口移动范围覆盖梁板——管口悬空 ≤1m 防离析。' },
  { key: 'layerBox', name: '混凝土分层体', anchor: [0.5, 22.5, 0], desc: '分层布料每层 ≤500mm：层厚过大振捣棒够不到底层——分层是密实的前提。' },
  { key: 'vibrator', name: '插入式振捣棒', anchor: [1.5, 20, 1.5], desc: '快插慢拔、梅花形布点：作用半径 1.25 倍棒径——插入下层 50mm 搭接消层间缝。' },
  { key: 'bubbles', name: '气泡排出', anchor: [0.8, 24, 0.8], desc: '振捣有效征兆：混凝土表面泛浆冒泡、骨料下沉——气泡排不尽就是蜂窝孔洞。' },
  { key: 'rebarMesh', name: '梁内钢筋网', anchor: [0.5, 20.5, 0], desc: '浇筑前钢筋在模：纵筋+箍筋定位——浇筑时振动棒不许碰钢筋，防止绑扎位移。' },
  { key: 'beamShell', name: '梁模板壳', anchor: [0.5, 25, 2.6], desc: '模板在位承受新拌混凝土压力（侧压力+竖向荷载）——浇筑中设专人看模防涨模。' },
  { key: 'honeycomb', name: '蜂窝麻面（缺陷面）', anchor: [0.5, 23, 2.9], desc: '欠振后果：粗骨料架空、浆液没填满——拆模后露石孔洞。修补要凿除松动骨料后高一等级微膨胀细石混凝土填补。' },
  { key: 'cureFilm', name: '养护覆盖', anchor: [0.5, 27.5, 0], desc: '收面后覆膜洒水养护 ≥7 天（掺缓凝/抗渗 ≥14 天）——早期失水是开裂的头号原因。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模（浇筑工位：模板在位 + 浇筑系统） ============================== */

const machine = new THREE.Group();
let pourParts = [];         // {group, stepKey}
let concreteLayers = [];    // 三层混凝土 mesh
let vibRod = null;          // 振捣棒组（动画下沉）
let bubbleDots = [];        // 气泡粒子
let layerFill = 0;          // 布料进度（0~3 层）
let vibActive = false;      // 振捣动画开关
let honeycombMesh = null;   // 蜂窝面（欠振拆模显示）
let pumpOutlet = null;      // 布料口

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(44, 64), CM.ground(), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -4; i <= 4; i++) {
    lines.push([box(0.04, 0.01, 18), i * 2.8, 0.02, 1]);
    lines.push([box(24, 0.01, 0.04), 0, 0.02, i * 2.2 + 1]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x36424c, transparent: true, opacity: 0.3 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}

/* 垫层与垫板（背景：支撑体系已在位） */
function bedBuild() {
  const g = new THREE.Group();
  g.name = 'part-bed';
  const pads = [];
  for (const v of [-18, -14, 10, 18]) pads.push([box(2.2, 0.18, 2.2), v, 0.09, 0]);
  pads.push([box(2.6, 0.18, 2.6), COL_X, 0.09, 0]);
  pads.push([box(2.6, 0.18, 2.6), 6.5, 0.09, 3.5]);
  g.add(bakedMesh(pads, CM.woodDark()));
  g.add(mesh(box(20, 0.3, 8), CM.bed(), { p: [-2, 0.15, 1], recv: true }));
  machine.add(g);
}

/* 检查工具（check 步：靠尺线锤——沿用模板版语义） */
function checkToolBuild() {
  const g = partGroup('checkTool');
  g.add(mesh(box(0.5, 22, 1.2), CM.plumb(), { p: [COL_X + 4.3, 11, 0], cast: true }));
  g.add(mesh(cyl(0.1, 0.1, 4, 8), CM.steelDark(), { p: [COL_X + 5.7, 18, 0] }));
  g.add(mesh(cyl(0.02, 0.5, 1.6, 10), CM.plumbTip(), { p: [COL_X + 5.7, 15, 0], cast: true }));
  machine.add(g);
  pourParts.push({ group: g, stepKey: 'check' });
}

/* 梁内钢筋网（浇筑前在模——浇筑过程中被混凝土包住） */
function rebarBuild() {
  const g = partGroup('rebarMesh');
  const bars = [];
  // 纵筋 3 下 2 上
  for (let k = 0; k < 3; k++) bars.push([cyl(0.14, 0.14, BEAM_SPAN - 4, 8), 0, PROP_H + 3.2, -1.2 + k * 1.2, 0, 0, Math.PI / 2]);
  for (let k = 0; k < 2; k++) bars.push([cyl(0.14, 0.14, BEAM_SPAN - 4, 8), 0, PROP_H + 6.2, -0.6 + k * 1.2, 0, 0, Math.PI / 2]);
  g.add(bakedMesh(bars, CM.rebar()));
  // 箍筋 6 道
  const stirs = [];
  for (let i = 0; i < 6; i++) {
    const x = -BEAM_SPAN / 2 + 4 + i * (BEAM_SPAN - 8) / 5;
    stirs.push([cyl(0.1, 0.1, 3.4, 8), x, PROP_H + 4.8, -1.2, 0, 0, 0]);
    stirs.push([cyl(0.1, 0.1, 3.4, 8), x, PROP_H + 4.8, 1.2, 0, 0, 0]);
    stirs.push([cyl(0.1, 0.1, 2.6, 8), x, PROP_H + 3.1, 0, Math.PI / 2, 0, 0]);
    stirs.push([cyl(0.1, 0.1, 2.6, 8), x, PROP_H + 6.5, 0, Math.PI / 2, 0, 0]);
  }
  g.add(bakedMesh(stirs, CM.rebar()));
  machine.add(g);
}

/* 梁模板壳（背景：面板+背楞在位——浇筑对象容器） */
function shellBuild() {
  const g = partGroup('beamShell');
  // 底模+侧模面板
  g.add(mesh(box(BEAM_SPAN + 2, 0.5, BEAM_W + 1.2), CM.panel(), { p: [0.5, PROP_H + 1.0, 0], cast: true }));
  g.add(mesh(box(BEAM_SPAN + 2, BEAM_H, 0.5), CM.panel(), { p: [0.5, PROP_H + 1.3 + BEAM_H / 2, (BEAM_W + 1) / 2], cast: true }));
  g.add(mesh(box(BEAM_SPAN + 2, BEAM_H, 0.5), CM.panel(), { p: [0.5, PROP_H + 1.3 + BEAM_H / 2, -(BEAM_W + 1) / 2], cast: true }));
  // 背楞木方+钢管
  const ribs = [];
  for (let i = 0; i < 5; i++) {
    const x = -BEAM_SPAN / 2 + 2 + i * (BEAM_SPAN - 4) / 4;
    ribs.push([box(1.2, BEAM_H + 1, 0.8), x, PROP_H + 4.3, (BEAM_W + 1.8) / 2]);
    ribs.push([box(1.2, BEAM_H + 1, 0.8), x, PROP_H + 4.3, -(BEAM_W + 1.8) / 2]);
  }
  g.add(bakedMesh(ribs, CM.timber()));
  const tubes = [];
  for (let i = 0; i < 4; i++) {
    const y = PROP_H + 2.2 + i * 1.8;
    tubes.push([cyl(0.25, 0.25, BEAM_SPAN + 2, 12), 0.5, y, (BEAM_W + 2.2) / 2, 0, 0, Math.PI / 2]);
    tubes.push([cyl(0.25, 0.25, BEAM_SPAN + 2, 12), 0.5, y, -(BEAM_W + 2.2) / 2, 0, 0, Math.PI / 2]);
  }
  g.add(bakedMesh(tubes, CM.steel()));
  // 支撑架立杆（梁下，避让柱模）
  const xs = [-18, -14, 10, 18];
  const props = [];
  for (const x of xs) {
    props.push([cyl(0.24, 0.24, PROP_H, 12), x, PROP_H / 2 + 0.4, 0]);
  }
  g.add(bakedMesh(props, CM.steel()));
  const caps = [];
  for (const x of xs) caps.push([box(1.6, 0.5, 1.6), x, PROP_H + 0.7, 0]);
  g.add(bakedMesh(caps, CM.steelDark()));
  machine.add(g);
}

/* 蜂窝麻面缺陷面（欠振拆模显示：梁侧外露骨料孔洞） */
function honeycombBuild() {
  const g = partGroup('honeycomb');
  // 梁侧缺陷面板（骨料色块+孔洞点阵示意）
  const plate = mesh(box(BEAM_SPAN - 6, BEAM_H - 1, 0.3), CM.honeycomb(), { p: [0.5, PROP_H + 4.3, (BEAM_W + 1.9) / 2], cast: true });
  g.add(plate);
  const holes = [];
  for (let i = 0; i < 12; i++) {
    const hx = -BEAM_SPAN / 2 + 4 + (i % 6) * (BEAM_SPAN - 8) / 5;
    const hy = PROP_H + 3.4 + Math.floor(i / 6) * 1.8;
    holes.push([cyl(0.3, 0.22, 0.5, 8), hx, hy, (BEAM_W + 1.95) / 2, Math.PI / 2, 0, 0]);
  }
  g.add(bakedMesh(holes, CM.steelDark()));
  honeycombMesh = g;
  g.visible = false;
  machine.add(g);
}

/* 泵管（prime 步：地面拖泵→弯管→水平管→布料口悬在梁上方） */
function pumpBuild() {
  const g = partGroup('pumpPipe');
  const segs = [];
  // 地面段
  segs.push([cyl(0.35, 0.35, 12, 14), 8, 0.6, 4.2, 0, 0, Math.PI / 2]);
  // 立弯管
  segs.push([cyl(0.35, 0.35, 14, 14), 14, 7.6, 4.2, 0, 0, 0.5]);
  // 竖直段（升到梁模上方）
  segs.push([cyl(0.35, 0.35, 24, 14), 15.4, 19, 3.4, 0.4, 0, 0]);
  // 水平布料段（梁模上方——布料杆位）
  segs.push([cyl(0.35, 0.35, 14, 14), 8.6, 31, 3.2, 0, 0, Math.PI / 2]);
  // 布料口竖直短管
  segs.push([cyl(0.35, 0.35, 4, 14), 2.2, 33, 3.2, 0, 0, 0]);
  g.add(bakedMesh(segs, CM.pumpPipe()));
  // 布料口锥形口（悬在梁顶上方）
  pumpOutlet = mesh(cyl(0.2, 0.42, 1.6, 12), CM.pumpPipe(), { p: [2.2, 30.2, 3.2], cast: true });
  g.add(pumpOutlet);
  machine.add(g);
  pourParts.push({ group: g, stepKey: 'prime' });
}

/* 坍落度筒（slump 步：截锥筒+底板+浆饼） */
function slumpBuild() {
  const g = partGroup('slumpCone');
  g.add(mesh(cyl(1.0, 1.5, 3.0, 20, true), CM.slumpCone(), { p: [6.5, 1.9, 3.5], cast: true }));
  g.add(mesh(cyl(1.05, 1.05, 0.15, 20), CM.steelDark(), { p: [6.5, 3.4, 3.5] }));
  // 提手 ×2
  g.add(bakedMesh([
    [box(2.4, 0.12, 0.12), 6.5, 3.6, 4.4],
    [box(2.4, 0.12, 0.12), 6.5, 3.6, 2.6],
  ], CM.handle()));
  // 已塌落的浆饼（实测示意）
  g.add(mesh(cyl(2.2, 2.4, 0.8, 20), CM.slumpPaste(), { p: [6.5, 0.55, 3.5], cast: true }));
  machine.add(g);
  pourParts.push({ group: g, stepKey: 'slump' });
}

/* 混凝土分层体（layer1~3 + vib1~3 步驱动） */
function concreteBuild() {
  const g = partGroup('layerBox');
  const LH = BEAM_H / 3;
  for (let i = 0; i < 3; i++) {
    const lg = new THREE.Group();
    lg.position.set(0.5, PROP_H + 1.3 + LH / 2 + i * LH, 0);
    const cm = mesh(box(BEAM_SPAN - 3, LH, BEAM_W - 0.4), CM.concrete(), { cast: true });
    cm.scale.y = 0.01;
    lg.add(cm);
    g.add(lg);
    concreteLayers.push({ group: lg, box: cm, height: LH, filled: false, densified: false });
  }
  machine.add(g);
  pourParts.push({ group: g, stepKey: 'layer1' }); // 第 1 层步起可见
}

/* 振捣棒（vib 步插入动画）+ 气泡粒子 */
function vibratorBuild() {
  const g = partGroup('vibrator');
  vibRod = new THREE.Group();
  vibRod.position.set(1.5, 26, 1.5);
  // 棒体（细长圆柱）+ 软管
  vibRod.add(mesh(cyl(0.3, 0.22, 6, 12), CM.vibrator(), { p: [0, -3, 0], cast: true }));
  vibRod.add(mesh(cyl(0.16, 0.16, 10, 10), CM.vibHose(), { p: [0.9, 3, 0.4], r: [0.2, 0, 0.12] }));
  g.add(vibRod);
  g.visible = false;
  machine.add(g);
  pourParts.push({ group: g, stepKey: 'vib1' });

  // 气泡粒子（振捣时从层表面冒出）
  const bg = partGroup('bubbles');
  for (let i = 0; i < 14; i++) {
    const d = mesh(new THREE.SphereGeometry(0.09 + (i % 3) * 0.03, 8, 6), CM.bubble(), { cast: false });
    d.position.set(0.5 + (i % 5) * 1.4 - 2.8, PROP_H + 2.4 + Math.floor(i / 5) * 1.8, (i % 3) * 0.8 - 0.8);
    d.userData.baseY = d.position.y;
    d.userData.phase = i * 0.9;
    bg.add(d);
    bubbleDots.push(d);
  }
  bg.visible = false;
  machine.add(bg);
  pourParts.push({ group: bg, stepKey: 'vib1' });
}

/* 收面（finish 步：表面浆液层+抹平板） */
function finishBuild() {
  const g = partGroup('finish');
  g.add(mesh(box(BEAM_SPAN - 3, 0.15, BEAM_W - 0.4), CM.slurry(), { p: [0.5, PROP_H + 1.3 + BEAM_H + 0.08, 0] }));
  g.add(mesh(box(3.2, 0.25, 1.4), CM.timber(), { p: [4.5, PROP_H + 1.3 + BEAM_H + 0.4, 0], r: [0, 0.3, 0], cast: true }));
  machine.add(g);
  pourParts.push({ group: g, stepKey: 'finish' });
}

/* 养护覆盖（cure 步：半透明薄膜） */
function cureBuild() {
  const g = partGroup('cureFilm');
  g.add(mesh(box(BEAM_SPAN - 2.4, 0.1, BEAM_W + 1.4), CM.cureFilm(), { p: [0.5, PROP_H + 2.2 + BEAM_H, 0] }));
  machine.add(g);
  pourParts.push({ group: g, stepKey: 'cure' });
}

/* 全量重建 */
function pourRebuild() {
  for (const it of pourParts) machine.remove(it.group);
  pourParts = [];
  concreteLayers = [];
  bubbleDots = [];
  checkToolBuild();
  rebarBuild();
  shellBuild();
  honeycombBuild();
  pumpBuild();
  slumpBuild();
  concreteBuild();
  vibratorBuild();
  finishBuild();
  cureBuild();
  applyProgress(state.stepIdx);
}

/* 浇筑工序步序 */
const STEP_ORDER = ['check', 'slump', 'prime', 'layer1', 'vib1', 'layer2', 'vib2', 'layer3', 'finish', 'cure'];
function applyProgress(nSteps) {
  const upto = STEP_ORDER.slice(0, nSteps);
  for (const it of pourParts) {
    if (['layerBox', 'vibrator', 'bubbles'].includes(it.stepKey)) continue; // 分层体/振捣棒单独控制
    it.group.visible = upto.includes(it.stepKey);
  }
  // 分层布料/振捣进度驱动
  layerFill = upto.filter((k) => k === 'layer1' || k === 'layer2' || k === 'layer3').length;
  for (let i = 0; i < 3; i++) {
    const L = concreteLayers[i];
    if (!L) continue;
    L.filled = i < layerFill;
    L.densified = L.filled && upto.includes('vib' + (i + 1));
    L.group.visible = L.filled;
    L.box.scale.y = L.filled ? 1 : 0.01;
    L.box.material = L.densified ? CM.concreteDense() : CM.concrete();
  }
  // 振捣棒/气泡随第一振捣步出现
  const vibOn = upto.includes('vib1');
  for (const it of pourParts) {
    if (it.stepKey === 'vibrator' || it.stepKey === 'bubbles') it.group.visible = vibOn;
  }
  vibActive = vibOn && upto.length < STEP_ORDER.length;
  // 蜂窝面：欠振且全流程走完（拆模检查）才显示
  if (honeycombMesh) honeycombMesh.visible = state.stepIdx >= STEP_ORDER.length && !VIBS[P.vibIdx].ok;
}

/* 欠振/合格振捣注入（分支双向） */
function setVib(idx) {
  P.vibIdx = idx;
  const v = VIBS[idx];
  // 全流程已完成的场景下重算蜂窝面
  if (state.stepIdx >= STEP_ORDER.length) {
    honeycombMesh.visible = !v.ok;
    if (!v.ok) {
      setAlarm(`蜂窝麻面！振捣密实度 ${v.dense}%（低于 ${DENSE_MIN}% 合格线）——粗骨料架空无浆填充，拆模即露石孔洞，须凿除松散骨料后补强`);
    } else {
      clearAlarm();
      toast(`振捣合格：密实度 ${v.dense}%，表面泛浆冒泡正常`, 'ok');
    }
  }
  applyProgress(state.stepIdx);
}

/* 欠振判定（步序中实时提示） */
function denseAlarm() {
  const v = VIBS[P.vibIdx];
  if (!v.ok && state.stepIdx >= 5) return `欠振！密实度仅 ${v.dense}%——蜂窝麻面风险，须重新振捣至泛浆`;
  return null;
}


/* ============================== 浇筑工序状态机 ============================== */

const state = {
  alarm: null,
  stepIdx: 0,           // 已完成浇筑工序数（STEP_ORDER 序）
  steps: [
    { key: 'check', name: '① 浇筑前检查（模板/钢筋/预埋验收）' },
    { key: 'slump', name: '② 坍落度检测（每车抽检）' },
    { key: 'prime', name: '③ 泵管润管（砂浆润滑）' },
    { key: 'layer1', name: '④ 第一层布料（≤500mm）' },
    { key: 'vib1', name: '⑤ 振捣第一层（快插慢拔）' },
    { key: 'layer2', name: '⑥ 第二层布料' },
    { key: 'vib2', name: '⑦ 振捣第二层（搭接下层 50mm）' },
    { key: 'layer3', name: '⑧ 第三层布料+振捣' },
    { key: 'finish', name: '⑨ 表面收面（抹平压光）' },
    { key: 'cure', name: '⑩ 养护覆盖（覆膜洒水 ≥7 天）' },
  ],
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { state.alarm = null; }

function applyProgressTo(n) {
  state.stepIdx = n;
  applyProgress(n);
}

/* 坍落度档读数 */
function slumpReadings() {
  const st = SLUMPS[P.slumpIdx];
  return { mm: st.mm, label: st.label, vibK: st.vibK, flow: st.flow, ok: st.ok };
}

/* 振捣档读数 */
function vibReadings() {
  const v = VIBS[P.vibIdx];
  const k = SLUMPS[P.slumpIdx].vibK;
  return { t: Math.round(v.t * k), dense: v.dense, ok: v.ok, label: v.label };
}

/* 振捣动画（animate 主循环驱动）：棒体震动下沉 + 气泡上升循环 */
function stepPourAnimation(dt) {
  if (STILL) return;
  if (vibActive) {
    if (vibRod) {
      vibRod.position.y = 26 - 2.2 + Math.sin(Date.now() / 25) * 0.08;
      vibRod.rotation.z = Math.sin(Date.now() / 30) * 0.03;
    }
    for (const d of bubbleDots) {
      d.position.y += dt * 1.4;
      if (d.position.y > d.userData.baseY + 2.2) d.position.y = d.userData.baseY;
    }
  } else if (vibRod) {
    vibRod.position.y = 26;
    vibRod.rotation.z = 0;
  }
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
  front: { pos: [4, 30, 55], tgt: [-1, 25, 0] },
  side: { pos: [16, 26, 13], tgt: [0.5, 25, 0] },
  left: { pos: [-14, 26, 16], tgt: [-4, 24, 0] },
  right: { pos: [16, 26, 9], tgt: [2, 24, 0] },
  top: { pos: [0, 85, 10], tgt: [-1, 0.4, 0.4] },
  near: { pos: [9, 27, 8], tgt: [1, 24, 0] },
  far: { pos: [10, 30, 55], tgt: [-1, 25, 0] },
  'pump-near': { pos: [12, 36, 9], tgt: [5, 31, 3.2] },
  'vib-near': { pos: [6, 36, 7], tgt: [1.5, 27, 1.5] },
  'slump-near': { pos: [9, 3.5, 7], tgt: [6.5, 1.5, 3.5] },
  'defect-near': { pos: [5, 26, 6.5], tgt: [0.5, 25, 3.2] },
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
function mkChips(items, current, onPick) {
  const wrap = el('div', 'gj-chips');
  const btns = [];
  for (const [key, label] of items) {
    const b = el('button', 'gj-chip' + (key === current ? ' on' : ''), label);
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
let hudTick = 0;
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
    const hit = hits.find((h) => {
      if (!h.object.visible) return false;
      let o = h.object;
      while (o) { if (o.userData && o.userData.noPick) return false; o = o.parent; }
      return true;
    });
    if (!hit) { setPicked(null); return; }
    let o = hit.object, key = null;
    while (o && !key) {
      const m = o.name && o.name.match(/^part-(\w+)$/);
      if (m) key = m[1];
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


/* ============================== 章节（7 章·混凝土浇筑情境） ============================== */

CHAPTERS.push({
  title: '浇筑工位总体构造',
  cam: { pos: [9.5, 28, 26], tgt: [-1, 24, 0] },
  lesson: `<p>梁板混凝土浇筑工位全景：<b>梁模板壳在位（内含钢筋网）+ 泵管布料系统 + 插入式振捣棒 + 坍落度筒</b>。</p>
<ul><li><b>模板壳</b>：承受新拌混凝土压力——浇筑中专人看模防涨模</li>
<li><b>泵管</b>：拖泵→输送管→布料口，覆盖梁板浇筑面</li>
<li><b>振捣棒</b>：插入式，作用半径约 1.25 倍棒径</li></ul>
<p>点选部件读名称与用途说明；「模型标签」可整体开关标牌。</p>`,
  mount(c) {
    c.appendChild(mkHint('拖转视角核对工位布局：梁模居中、泵管系统在右、检测筒在地面'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['浇筑对象', 'ob', '框架梁 4.0×0.6×0.4 m'],
      ['分层厚度', 'lt', '≤500 mm'],
      ['振捣作用半径', 'vr', '≈1.25×棒径'],
      ['坍落度档', 'sm', SLUMPS[P.slumpIdx].label],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.sm.textContent = SLUMPS[P.slumpIdx].label;
  },
});

CHAPTERS.push({
  title: '浇筑工序排序练习（核心）',
  cam: { pos: [10, 30, 45], tgt: [-1, 24, 0] },
  lesson: `<p>浇筑工序十步主链：<b>浇筑前检查 → 坍落度检测 → 润管 → 分层布料 → 逐层振捣 → … → 收面 → 养护</b>。</p>
<ul><li><b>先检查后浇筑</b>：隐蔽工程验收合格是铁门槛</li>
<li><b>先布料后振捣</b>：每层布完立刻振，不能隔层补振</li></ul>
<p><span class="hl">排序练习</span>：十道工序顺序已打乱，请按施工先后逐一点选；点错当场拦下并说明理由。每做对一步，浇筑面就长一级。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按正确顺序点选浇筑工序，错序会被拦截。');
    cap.id = 'gjSortCap';
    const steps = el('div', 'gj-steps');
    steps.id = 'gjSortSteps';
    const shuffled = [...state.steps].map((x) => x.key);
    let seed = 20261124;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = t;
    }
    if (shuffled[0] === 'check') { const t2 = shuffled[0]; shuffled[0] = shuffled[1]; shuffled[1] = t2; }
    for (const key of shuffled) {
      const st = state.steps.find((x) => x.key === key);
      const b = el('button', 'gj-step', st.name);
      b.type = 'button';
      b.dataset.key = key;
      b.addEventListener('click', () => sortPick(key, b));
      steps.appendChild(b);
    }
    c.append(cap, steps);
    c.appendChild(mkHint('可以先点「⑩ 养护覆盖」体验一下拦截——再按真实工序走一遍'));
  },
  enter() {
    applyProgressTo(state.stepIdx);
    refreshSortUI();
  },
  hud(box) {
    const c = hudCard([
      ['浇筑进度', 'pg', '0/10'],
      ['布料层数', 'lf', '0/3'],
      ['密实度', 'dn', '—'],
      ['流程状态', 'st', '进行中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = state.stepIdx + '/' + STEP_ORDER.length;
    c.lf.textContent = layerFill + '/3';
    c.dn.innerHTML = state.stepIdx >= 5 ? `<span class="${vibReadings().ok ? 'ev-good' : 'ev-bad'}">${vibReadings().dense}%</span>` : '—';
    c.st.innerHTML = state.stepIdx >= STEP_ORDER.length ? '<span class="ev-good">全流程正确</span>' : '进行中';
  },
});

CHAPTERS.push({
  title: '坍落度与工作性联动',
  cam: { pos: [9, 3.5, 7], tgt: [6.5, 1.5, 3.5] },
  lesson: `<p>坍落度 = 坍落度筒提起后的塌落差（mm），反映<b>流动性</b>：</p>
<ul><li><b>35mm 干硬性</b>：预制构件/碾压——必须强制振捣（振捣时间 ×1.4）</li>
<li><b>80mm 低塑性</b> / <b>120mm 塑性</b>：现浇常用，120mm 泵送主流</li>
<li><b>180mm 大流动性</b>：好泵送但<b>易离析</b>——布料口要悬空低、慢浇</li></ul>
<p class="hl">切四档看振捣需求联动：坍落度越低越要振，越大越防离析。</p>`,
  mount(c) {
    const chips = mkChips([['0', '35'], ['1', '80'], ['2', '120'], ['3', '180']], String(P.slumpIdx), (k) => { P.slumpIdx = parseInt(k, 10); });
    c.append(chips);
    c.appendChild(mkBtn('看坍落度筒特写', () => { flyTo([9, 3.5, 7], [6.5, 1.5, 3.5]); setPicked('slumpCone'); }));
    c.appendChild(mkHint('每车抽检：坍落度超差（过大离析/过小堵管）退回拒收'));
  },
  hud(box) {
    const c = hudCard([
      ['坍落度', 'mm', `${SLUMPS[P.slumpIdx].mm} mm`],
      ['流动性', 'fl', SLUMPS[P.slumpIdx].flow],
      ['振捣系数', 'vk', `×${SLUMPS[P.slumpIdx].vibK}`],
      ['离析风险', 'sg', SLUMPS[P.slumpIdx].ok ? '低' : '高（慢浇）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const r = SLUMPS[P.slumpIdx];
    c.mm.textContent = `${r.mm} mm`;
    c.fl.textContent = r.flow;
    c.vk.textContent = `×${r.vibK}`;
    c.sg.innerHTML = r.ok ? '<span class="ev-good">低</span>' : '<span class="ev-bad">高（慢浇）</span>';
  },
});

CHAPTERS.push({
  title: '分层布料与振捣要点',
  cam: { pos: [7, 30, 11], tgt: [1, 24, 3.2] },
  lesson: `<p>分层浇筑三要点：<b>层厚 ≤500mm、逐层振捣、搭接 50mm</b>。</p>
<ul><li><b>分层</b>：每层布完立刻振——隔层补振等于没振</li>
<li><b>快插慢拔</b>：快插防离析、慢拔让气泡排出填浆</li>
<li><b>梅花形布点</b>：间距 ≤1.5 倍作用半径，插到下层 50mm 消层间缝</li>
<li><b>振捣到位征兆</b>：表面泛浆冒泡、骨料下沉、无明显下沉</li></ul>
<p><span class="hl">看画面：振捣棒插入 → 气泡逸出 → 混凝土色变深（密实）。</span></p>`,
  mount(c) {
    const chips = mkChips([['0', '欠振'], ['1', '合格'], ['2', '过振']], String(P.vibIdx), (k) => setVib(parseInt(k, 10)));
    c.append(chips);
    c.appendChild(mkBtn('看振捣棒特写', () => { flyTo([5.5, 26, 6.0], [1.5, 23, 3.1]); setPicked('vibrator'); }));
    c.appendChild(mkHint('欠振密实度掉到 82%——蜂窝风险；过振离析泛浆过厚'));
  },
  hud(box) {
    const c = hudCard([
      ['振捣档', 'vb', VIBS[P.vibIdx].label],
      ['有效时间', 'vt', `${vibReadings().t} s（含坍落度系数）`],
      ['密实度', 'dn', `${vibReadings().dense}%`],
      ['判定', 'ok', vibReadings().ok ? '合格' : VIBS[P.vibIdx].key === 'over' ? '离析风险' : '蜂窝风险'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const v = VIBS[P.vibIdx];
    c.vb.textContent = v.label;
    c.vt.textContent = `${vibReadings().t} s（含坍落度系数）`;
    c.dn.innerHTML = v.ok ? `<span class="ev-good">${v.dense}%</span>` : `<span class="ev-bad">${v.dense}%</span>`;
    c.ok.innerHTML = v.ok ? '<span class="ev-good">合格</span>' : `<span class="ev-bad">${v.key === 'over' ? '离析风险' : '蜂窝风险'}</span>`;
  },
});

CHAPTERS.push({
  title: '欠振蜂窝分支',
  cam: { pos: [5, 26, 6.5], tgt: [0.5, 25, 3.2] },
  lesson: `<p><b>蜂窝麻面</b>：振捣不足时粗骨料架空、砂浆没填满缝隙——拆模后表面露石、孔洞成片。</p>
<ul><li><b>成因</b>：欠振、层厚超限、漏振点、钢筋密集区卡棒</li>
<li><b>危害</b>：截面削弱+钢筋保护层失效——锈蚀通道</li>
<li><b>修补</b>：凿除松散骨料→冲洗→高一等级微膨胀细石混凝土填补</li></ul>
<p class="hl">分支练习（双向）：切「欠振」走完工序看拆模蜂窝面与告警；切回「合格」重新振捣即解除。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '分支演示：欠振 → 蜂窝告警；重新合格振捣 → 解除。');
    cap.id = 'gjBulgeCap';
    c.append(cap);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('⚠ 注入：欠振（蜂窝演示）', () => setVib(0), true),
      mkBtn('↺ 重新振捣（合格档）', () => setVib(1)),
    );
    c.appendChild(row);
    c.appendChild(mkHint('拆模检查在工序走完后——蜂窝面在梁侧外露'));
  },
  hud(box) {
    const c = hudCard([
      ['振捣档', 'vb', VIBS[P.vibIdx].label],
      ['密实度', 'dn', `${vibReadings().dense}%`],
      ['蜂窝面', 'hc', state.stepIdx >= STEP_ORDER.length && !vibReadings().ok ? '外露' : '无'],
      ['告警', 'al', state.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const v = VIBS[P.vibIdx];
    c.vb.textContent = v.label;
    c.dn.innerHTML = v.ok ? `<span class="ev-good">${v.dense}%</span>` : `<span class="ev-bad">${v.dense}%</span>`;
    c.hc.innerHTML = state.stepIdx >= STEP_ORDER.length && !v.ok ? '<span class="ev-bad">外露！</span>' : '<span class="ev-good">无</span>';
    c.al.innerHTML = state.alarm ? '<span class="ev-bad">有告警</span>' : '无';
  },
});

CHAPTERS.push({
  title: '收面与养护',
  cam: { pos: [8, 36, 18], tgt: [0.5, 29, 0] },
  lesson: `<p>最后两道工序决定表面质量与耐久性：</p>
<ul><li><b>收面</b>：初凝前抹平压光——表面泛浆层过厚要撒洗骨料防起砂</li>
<li><b>养护</b>：覆膜/洒水保湿 ≥7 天（掺缓凝抗渗 ≥14 天）；冬期还要保温防冻</li>
<li><b>拆模强度</b>：侧模「保棱角即可拆」；底模跨 ≤8m 需 75% 强度</li></ul>
<p class="hl">浇筑完不是结束——养护期失水开裂、过早上人堆载都是质量杀手。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看养护覆盖', () => { flyTo([8, 36, 18], [0.5, 29, 0]); setPicked('cureFilm'); }));
    c.appendChild(mkHint('薄膜半透明覆盖=保湿层；现场还配测温与洒水记录'));
  },
  hud(box) {
    const c = hudCard([
      ['养护时间', 'ct', '≥7 天（抗渗 ≥14）'],
      ['拆模：侧模', 'sm', '保棱角即可'],
      ['拆模：底模', 'bm', '跨 ≤8m：75% 强度'],
      ['冬期施工', 'wt', '保温+防冻剂'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [10, 30, 45], tgt: [-1, 24, 0] },
  lesson: `<p>混凝土浇筑安全十条（按浇筑作业常见风险整理，对应职业标准通用安全要求）：</p>
<div class="gj-safe">
<div>泵管<b>专人扶管</b>，管口不许对人</div>
<div>布料口<b>悬空 ≤1m</b>，防止离析与飞溅</div>
<div>浇筑平台<b>满铺脚手板</b>，系安全带</div>
<div>振捣工<b>绝缘手套+胶靴</b>，湿手禁接线</div>
<div>振捣棒电线<b>悬空挂起</b>，不泡浆水里</div>
<div>浇筑中<b>专人看模</b>，异响立即停浇</div>
<div>夜间浇筑<b>照明全覆盖</b>，禁止单人作业</div>
<div>泵送<b>先润管</b>，堵管拆卸前先泄压</div>
<div>作业面<b>警戒隔离</b>，与钢筋作业错开</div>
<div>养护用水<b>就近取材</b>，废水沉淀排放</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先读完左侧安全十条，再进入检测作答——每题当场亮对错'));
    c.appendChild(mkWideBtn('📝 进入随堂检测（本页共 6 题）', () => quizOpen(), true));
    if (quiz.best) c.appendChild(mkWideBtn('回看最近成绩', () => { toast(`历史最佳 ${quiz.best}/${QUESTIONS.length} 题`, 'ok'); }));
  },
  hud(box) {
    const c = hudCard([
      ['题目总数', 'total', `${QUESTIONS.length} 题`],
      ['历史最佳', 'best', quiz.best ? `${quiz.best} / ${QUESTIONS.length}` : '—'],
      ['合格线', 'pass', '80 分（须对 5 题）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

/* 排序练习动作 */
function sortPick(key, btn) {
  const expected = STEP_ORDER[state.stepIdx];
  if (key === expected) {
    state.stepIdx += 1;
    applyProgressTo(state.stepIdx);
    const st = state.steps.find((x) => x.key === key);
    toast('✓ ' + st.name + ' 完成（' + state.stepIdx + '/' + STEP_ORDER.length + '）', 'ok', 2200);
    if (state.stepIdx >= STEP_ORDER.length) {
      toast('浇筑全流程正确！' + (vibReadings().ok ? '密实度合格，进入养护' : '但振捣欠佳——拆模见蜂窝（第 5 章）'), vibReadings().ok ? 'ok' : 'warn', 4200);
      if (honeycombMesh) honeycombMesh.visible = !vibReadings().ok;
      if (!vibReadings().ok) setAlarm(`蜂窝麻面！振捣密实度 ${vibReadings().dense}%（低于 ${DENSE_MIN}% 合格线）——粗骨料架空无浆填充，拆模即露石孔洞，须凿除松散骨料后补强`);
    }
    if (btn) btn.classList.add('done');
  } else {
    const w = state.steps.find((x) => x.key === key);
    const expStep = state.steps.find((x) => x.key === expected);
    toast('✗ 顺序错误：' + w.name + ' 不能放在第 ' + (state.stepIdx + 1) + ' 步——「' + expStep.name + '」还没做', 'warn', 4200);
    if (btn) {
      btn.classList.add('shake');
      setTimeout(() => btn.classList.remove('shake'), 500);
    }
  }
  refreshSortUI();
}
function refreshSortUI() {
  const boxEl = $('gjSortSteps');
  if (!boxEl) return;
  boxEl.querySelectorAll('.gj-step').forEach((b) => {
    const key = b.dataset.key;
    const idx = STEP_ORDER.indexOf(key);
    b.classList.toggle('done', idx < state.stepIdx);
  });
  const cap = $('gjSortCap');
  if (cap) cap.textContent = '浇筑进度 ' + state.stepIdx + '/' + STEP_ORDER.length + '——每层布完立刻振，不能隔层补。';
}

/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '混凝土浇筑前必须完成哪项工作？', opts: ['模板支撑/钢筋/预埋件的隐蔽工程联合验收', '先把混凝土拌好等着', '直接浇筑边浇边查', '只看坍落度'], correct: 0, why: '混凝土一旦浇筑就被覆盖——钢筋/预埋错位无法纠正，必须隐蔽验收合格再浇（本页第 2 章工序第一步）。' },
  { q: '「坍落度 120mm」的含义是？', opts: ['坍落度筒提起后混凝土塌落的毫米数——反映流动性', '混凝土厚度 120mm', '泵管直径', '振捣时间'], correct: 0, why: '坍落度是工作性指标：泵送常用 120~180mm；每车抽检防离析——本页第 3 章四档联动。' },
  { q: '分层浇筑的每层厚度为什么要控制在 ≤500mm？', opts: ['层厚过大振捣棒作用不到层底，底部振不实', '省混凝土', '模板装不下', '美观'], correct: 0, why: '振捣棒作用半径约 1.25 倍棒径（约 30~50cm）：层厚超过作用深度，底部的粗骨料架空就是蜂窝（本页第 4 章）。' },
  { q: '插入式振捣棒操作正确的做法是？', opts: ['快插慢拔、梅花形布点、插入下层 50mm 搭接', '慢插快拔随便插', '只振表面', '振到不出泡为止越久越好'], correct: 0, why: '快插防止离析、慢拔让气泡排出填浆；插入下层 50mm 消除层间缝——过振反而离析泛浆（本页第 4 章）。' },
  { q: '拆模后发现梁侧蜂窝麻面（骨料架空露石），正确的处理是？', opts: ['凿除松动骨料冲洗干净后用高一等级微膨胀细石混凝土填补', '抹水泥浆盖住', '不管它', '重新浇筑整根梁'], correct: 0, why: '蜂窝是振捣不足的结构缺陷：表层覆盖会隐藏继续发展的孔洞，必须凿除松散层后补强（本页第 5 章分支演示）。' },
  { q: '混凝土浇筑收面后的养护要求是？', opts: ['覆膜或洒水养护 ≥7 天（抗渗/缓凝 ≥14 天）', '不用养护', '只养护 1 天', '太阳暴晒加速硬化'], correct: 0, why: '早期失水是混凝土开裂头号原因：覆盖保温保湿保证水化——本页第 6 章。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '工序顺序、坍落度、振捣、养护的要点都掌握了。' : '回看第 2/4/5 章，重点复习浇筑工序与蜂窝风险。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* 质量检查评价卡 */
function showEval(kind, rows, note) {
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `<div class="ev-title">质量检查 · ${kind}</div>` +
    rows.map(([k, v, bad]) => `<div class="ev-row"><span>${k}</span><b class="${bad ? 'ev-bad' : 'ev-good'}">${v}</b></div>`).join('') +
    `<div class="ev-note">${note}</div>`;
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.slumpIdx = 2;
  P.vibIdx = 1;
  state.stepIdx = 0;
  applyProgressTo(0);
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：浇筑进度/坍落度/振捣档全部复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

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
    const key = 'edulab-gjcp-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'pump-near', 'vib-near', 'slump-near', 'defect-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    applyProgressTo(0);
    if (i >= 1) { applyProgressTo(8); }                  // 排序章起含两层布料振捣
    if (i === 1) { applyProgressTo(4); }                 // 排序章：浇筑中段
    if (i === 2) { applyProgressTo(3); }                 // 坍落度章：检测阶段
    if (i === 4) { applyProgressTo(STEP_ORDER.length); setVib(0); } // 蜂窝分支章：满流程+欠振拆模态
    if (i === 6) { applyProgressTo(STEP_ORDER.length); } // 验收章：满流程
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    applyProgressTo(8);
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
let hudTimer = 0;
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();

  stepLabels();
  stepPourAnimation(dt);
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

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjConcretePouring = {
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
  applyProgressTo,
  setVib,
  sortPick,
  setParams: (o) => { Object.assign(P, o); applyProgressTo(state.stepIdx); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      stepIdx: state.stepIdx,
      stepsTotal: STEP_ORDER.length,
      slumpIdx: P.slumpIdx,
      slumpMM: SLUMPS[P.slumpIdx].mm,
      vibIdx: P.vibIdx,
      vibT: vibReadings().t,
      dense: VIBS[P.vibIdx].dense,
      denseOk: VIBS[P.vibIdx].ok,
      layerFill: layerFill,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize(); // 启动时按舞台实际尺寸对齐画布与相机宽高比（防默认 300×150 拉伸失真）
  floorBuild();
  pourRebuild();
  bindParts(machine);
  scene.add(machine);
  applyProgressTo(0);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjConcretePouring.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-concrete-pouring] boot failed:', err);
}
window.addEventListener('resize', onResize);
