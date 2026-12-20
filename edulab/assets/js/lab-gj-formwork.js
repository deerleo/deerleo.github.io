/* EduLab · 工匠学院 lab-gj-formwork.js — 框架柱梁模板支设三维互动实训（建筑方向·模板工程）
   three.js r170 程序化建模，无外部资产与模型文件；本版在脚手架版骨架上整编（GJ-06 批）。
   培训依据：《砌筑工国家职业标准》（2023 年版）职业编码 6-29-01-01（人社部＋住建部颁布），
     模板工程属建筑施工配套工种，本页按建筑系兜底口径引用该标准（同脚手架/钢筋工版）；
     术语（模板面板/背楞/柱箍/对拉螺栓/支撑架/放线/校正/涨模/起拱/拆模强度）与通用模板工程教材一致。
   教学核心：框架柱/梁模板支设区剖视（柱模四面面板+柱箍背楞+对拉螺栓+梁底侧模+钢管支撑架）——
     支模顺序排序练习（放线定位→垫板底座→柱模→梁底模→梁侧模→校正→加固→斜撑→验线验收，
     九步打乱点选、错序拦截+正确全流程双向断言）；漏加固 → 浇筑涨模告警动画（面板外鼓+螺栓缺失，双向）；
     对拉螺栓间距（400/500/600mm）→ 螺栓拉力与面板变形读数联动（600 档变形超限告警）。
   教学参数：柱截面 0.6×0.6m 柱模高 3.0m；梁跨 4.0m×0.6m×0.4m；支模高度 2.2m；
     侧压力教学值 F≈30kN/m²；螺栓拉力=F·a²；面板变形 w=F·a⁴（演示式）；变形限 3mm。
   截图协议：?still=1&shot=视角名或章节号，theme 可选 light|dark（共 7 基准 + 4 特写 + 7 章） */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 模板工程布局（1u = 0.1m）
const COL_SIZE = 6;         // 柱截面 0.6m
const COL_H = 30;           // 柱模高 3.0m
const BEAM_SPAN = 40;       // 梁跨 4.0m
const BEAM_H = 6;           // 梁高 0.6m
const BEAM_W = 4;           // 梁宽 0.4m
const PROP_H = 21;          // 支模高度（梁底模下）2.1m
const COL_X = -3.2;         // 柱模中心 x

// 对拉螺栓间距档位与教学读数（F≈30kN/m²；拉力=F·a²；变形 w=F·a⁴ mm 演示式；限 3mm）
const TIE_STEPS = [
  { mm: 400, force: 4.8, deflect: 0.8, bands: 4, ok: true },
  { mm: 500, force: 7.5, deflect: 1.9, bands: 3, ok: true },
  { mm: 600, force: 10.8, deflect: 3.9, bands: 2, ok: false },
];
const DEFLECT_LIMIT = 3.0; // 面板变形限值 mm（教学口径）

const P = { tieIdx: 1 }; // 当前对拉螺栓间距档位（默认 500）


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
  panel: () => new THREE.MeshStandardMaterial({ color: 0xc8a06a, roughness: 0.8, metalness: 0.02 }),   // 胶合板模板面
  panelEdge: () => stdMat(0x8a6a45, 0.85, 0.03),                                                       // 板边封漆
  timber: () => stdMat(0x9a6b3f, 0.72, 0.04),                                                          // 木方背楞
  steel: () => stdMat(0xb7bcc2, 0.32, 0.82),                                                           // 钢管（柱箍/支撑架）
  steelDark: () => stdMat(0x4b535b, 0.5, 0.6),
  tube: () => stdMat(0x8d949b, 0.42, 0.72),                                                            // 支撑架横杆
  tieRod: () => new THREE.MeshPhysicalMaterial({ color: 0x6f7c86, roughness: 0.35, metalness: 0.75, clearcoat: 0.3 }), // 对拉螺栓杆
  tieNut: () => stdMat(0x3f474e, 0.4, 0.8),                                                            // 螺母碟扣
  ground: () => stdMat(0x2b3239, 0.95, 0.04),
  bed: () => stdMat(0x6a6e72, 0.9, 0.05),                                                              // 混凝土垫层
  chalkRed: () => new THREE.MeshBasicMaterial({ color: 0xd94a3a }),                                    // 墨线（红）
  chalkBlue: () => new THREE.MeshBasicMaterial({ color: 0x4a8ab4 }),                                   // 轴线（蓝）
  plumb: () => stdMat(0xc4cad0, 0.28, 0.85),                                                           // 靠尺铝面
  plumbTip: () => stdMat(0x2e343a, 0.5, 0.5),                                                          // 线锤锥
  okTag: () => new THREE.MeshStandardMaterial({ color: 0x3f8f5f, roughness: 0.6, metalness: 0.1 }),    // 验收合格牌
  concrete: () => stdMat(0x9aa0a4, 0.92, 0.02),                                                        // 混凝土（剖视示意芯）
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
  { key: 'markLine', name: '放线墨线', anchor: [-5.5, 0.15, 3.0], desc: '在垫层上弹出柱截面线与梁轴线：支模的基准——线错则柱位错，浇筑后无法纠正。' },
  { key: 'base', name: '垫板与底座', anchor: [-2.0, 0.3, 0], desc: '支撑架立杆下铺垫板（木垫板/槽钢）：把集中荷载分散到楼面——垫板不实支撑架沉降、梁模下挠。' },
  { key: 'prop', name: '钢管支撑架', anchor: [0.8, 4.2, 0], desc: '梁模下的满堂支撑立杆+可调顶托+水平拉杆：承受梁板自重与施工荷载——立杆间距按计算布置。' },
  { key: 'columnForm', name: '柱模板（四面面板）', anchor: [COL_X, 8, 3.2], desc: '四面胶合板围合柱截面：承受新浇混凝土侧压力——面板外必须设柱箍与背楞抵抗胀力。' },
  { key: 'beamBottom', name: '梁底模板', anchor: [0.5, 10.5, 0], desc: '梁底铺板：跨度 ≥4m 应按 1~3‰ 起拱抵消受弯下挠——本页 4m 梁起拱约 8mm。' },
  { key: 'beamSide', name: '梁侧模板', anchor: [0.5, 13, 2.2], desc: '梁两侧立板：用斜撑与夹木固定，上口与板模交接——侧模在混凝土强度能保证棱角不受损后先拆。' },
  { key: 'backling', name: '背楞与柱箍', anchor: [COL_X, 12, 3.4], desc: '柱模外的水平木方背楞+双钢管柱箍：把面板箍成整体——间距越小侧向刚度越好。' },
  { key: 'tieBolt', name: '对拉螺栓', anchor: [COL_X, 15, 3.6], desc: '穿墙对拉螺栓拉结两侧柱箍：直接抵抗混凝土侧压力拉力——间距过大是涨模事故的首要原因。' },
  { key: 'braceTie', name: '斜撑', anchor: [COL_X - 2.5, 8, 1.5], desc: '柱模侧面斜撑（钢管+花篮螺栓）：校正垂直度并固定柱位——校正后锁紧才能进入加固工序。' },
  { key: 'plumbTool', name: '靠尺与线锤', anchor: [COL_X + 2.2, 6, 2.8], desc: '2m 靠尺查柱模垂直度（偏差 ≤5mm/2m），线锤对中检查轴线——校正工序的量具。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模（模板支设工位） ============================== */

const machine = new THREE.Group();
let formParts = [];        // {group, stepKey}
let columnPanelGroups = [];// 柱模四面面板组（涨模外鼓动画）
let columnBands = null;    // 柱箍组（按间距档重建）
let tieMeshes = null;      // 对拉螺栓组
let plumbGroup = null;     // 靠尺线锤
let okTagGroup = null;     // 验收牌
let propPoles = [];        // 支撑架立杆
const bulgeState = { on: false };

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

/* 垫层与垫板（base 步） */
function bedBuild() {
  const g = new THREE.Group();
  g.name = 'part-base';
  const pads = [];
  // 梁下支撑架垫板 ×4
  for (let i = 0; i < 4; i++) {
    const x = -BEAM_SPAN / 2 + 2 + (i * (BEAM_SPAN - 4)) / 3;
    pads.push([box(2.2, 0.18, 2.2), x, 0.09, 0]);
  }
  // 柱下垫板
  pads.push([box(2.6, 0.18, 2.6), COL_X, 0.09, 0]);
  g.add(bakedMesh(pads, CM.woodDark()));
  // 垫层条
  g.add(mesh(box(20, 0.3, 8), CM.bed(), { p: [-2, 0.15, 1], recv: true }));
  machine.add(g);
  formParts.push({ group: g, stepKey: 'base' });
}

/* 放线墨线（locate 步）：柱截面框线 + 梁轴线 */
function markLineBuild() {
  const g = partGroup('markLine');
  // 柱截面弹线（红框）
  g.add(bakedMesh([
    [box(7, 0.02, 0.1), COL_X, 0.33, -3.5],
    [box(7, 0.02, 0.1), COL_X, 0.33, 3.5],
    [box(0.1, 0.02, 7), COL_X - 3.5, 0.33, 0],
    [box(0.1, 0.02, 7), COL_X + 3.5, 0.33, 0],
  ], CM.chalkRed()));
  // 梁轴线（蓝）
  g.add(mesh(box(BEAM_SPAN + 8, 0.02, 0.12), CM.chalkBlue(), { p: [0, 0.33, 0] }));
  g.add(mesh(box(0.12, 0.02, 6), CM.chalkBlue(), { p: [BEAM_SPAN / 2 + 3, 0.33, 0] }));
  machine.add(g);
  formParts.push({ group: g, stepKey: 'locate' });
}

/* 支撑架（base→brace 两步复用；立杆+顶托+拉杆） */
function propBuild() {
  const g = partGroup('prop');
  propPoles = [];
  const xs = [];
  for (const v of [-18, -14, 10, 18]) xs.push(v); // 立杆避让柱模面板（外面 x=7u）
  for (const x of xs) {
    const pole = mesh(cyl(0.24, 0.24, PROP_H, 14), CM.steel(), { p: [x, PROP_H / 2 + 0.4, 0], cast: true });
    g.add(pole);
    propPoles.push(pole);
    // 可调顶托（梁底模下）
    g.add(mesh(box(1.6, 0.5, 1.6), CM.steelDark(), { p: [x, PROP_H + 0.7, 0], cast: true }));
  }
  // 水平拉杆两道
  for (const y of [7, 14]) {
    g.add(mesh(cyl(0.16, 0.16, BEAM_SPAN - 4, 12), CM.tube(), { p: [0, y, 0], r: [0, 0, Math.PI / 2], cast: true }));
  }
  machine.add(g);
  formParts.push({ group: g, stepKey: 'base2' });
}

/* 柱模（panel1 步）+ 柱箍背楞螺栓（fasten 步，按 P.tieIdx 重建道数） */
function columnBuild() {
  // 四面面板（组 pivot 在柱中心，便于涨模外鼓）
  const g = partGroup('columnForm');
  const S = COL_SIZE + 0.8, T = 0.5;
  const defs = [
    [box(S + T * 2, COL_H, T), 0, COL_H / 2 + 0.5, (S + T) / 2, 'z+'],
    [box(S + T * 2, COL_H, T), 0, COL_H / 2 + 0.5, -(S + T) / 2, 'z-'],
    [box(T, COL_H, S), (S + T) / 2, COL_H / 2 + 0.5, 0, 'x+'],
    [box(T, COL_H, S), -(S + T) / 2, COL_H / 2 + 0.5, 0, 'x-'],
  ];
  for (const [geo, x, y, z] of defs) {
    const pg = new THREE.Group();
    pg.position.set(COL_X, 0, 0);
    pg.add(mesh(geo, CM.panel(), { p: [x, y, z], cast: true }));
    g.add(pg);
    columnPanelGroups.push(pg);
  }
  // 混凝土芯（示意已浇/未浇剖视——默认无，涨模章演示浇入侧压）
  machine.add(g);
  formParts.push({ group: g, stepKey: 'panel1' });

  // 柱箍+背楞+对拉螺栓（fasten 步）
  rebuildBands();
}

/* 柱箍/背楞/螺栓重建（参数联动：间距档 → 道数） */
function rebuildBands() {
  if (columnBands) machine.remove(columnBands);
  if (tieMeshes) machine.remove(tieMeshes);
  const st = TIE_STEPS[P.tieIdx];
  columnBands = partGroup('backling');
  tieMeshes = partGroup('tieBolt');
  const bandsSteel = [], bandsTimber = [], ties = [];
  const S = COL_SIZE + 2.6;
  for (let b = 0; b < st.bands; b++) {
    const y = 5 + (b * (COL_H - 8)) / Math.max(1, st.bands - 1);
    // 双钢管柱箍（横纵各一）
    bandsSteel.push([cyl(0.3, 0.3, S, 12), COL_X, y, (S - 1) / 2 + 0.4, 0, 0, Math.PI / 2]);
    bandsSteel.push([cyl(0.3, 0.3, S, 12), COL_X, y, -(S - 1) / 2 - 0.4, 0, 0, Math.PI / 2]);
    bandsSteel.push([cyl(0.3, 0.3, S, 12), COL_X + (S - 1) / 2 + 0.4, y, 0, Math.PI / 2, 0, 0]);
    bandsSteel.push([cyl(0.3, 0.3, S, 12), COL_X - (S - 1) / 2 - 0.4, y, 0, Math.PI / 2, 0, 0]);
    // 木方背楞（水平围檩贴面板）
    bandsTimber.push([box(S + 1.2, 1.0, 0.8), COL_X, y + 1.2, (S + 0.8) / 2 - 0.5]);
    bandsTimber.push([box(0.8, 1.0, S + 1.2), COL_X + (S + 0.8) / 2 - 0.5, y + 1.2, 0]);
    // 对拉螺栓头（四角伸出 + 碟扣）
    for (const [tx, tz] of [[(S - 1) / 2 + 1.1, (S - 1) / 2 + 1.1], [-(S - 1) / 2 - 1.1, (S - 1) / 2 + 1.1], [(S - 1) / 2 + 1.1, -(S - 1) / 2 - 1.1], [-(S - 1) / 2 - 1.1, -(S - 1) / 2 - 1.1]]) {
      ties.push([cyl(0.14, 0.14, 1.6, 8), COL_X + tx * 0.95, y, tz * 0.95, 0, 0, Math.PI / 2]);
      ties.push([cyl(0.3, 0.24, 0.5, 10), COL_X + tx * 1.08, y, tz * 1.08, 0, 0, Math.PI / 2]);
    }
  }
  columnBands.add(bakedMesh(bandsSteel, CM.steel()));
  columnBands.add(bakedMesh(bandsTimber, CM.timber()));
  tieMeshes.add(bakedMesh(ties, CM.tieRod()));
  machine.add(columnBands, tieMeshes);
  formParts = formParts.filter((it) => it.stepKey !== 'fasten');
  formParts.push({ group: columnBands, stepKey: 'fasten' });
  formParts.push({ group: tieMeshes, stepKey: 'fasten' });
}

/* 梁底模 + 梁侧模（panel2/panel3 步） */
function beamBuild() {
  const bg = partGroup('beamBottom');
  bg.add(mesh(box(BEAM_SPAN + 2, 0.5, BEAM_W + 1.2), CM.panel(), { p: [0.5, PROP_H + 1.0, 0], cast: true }));
  bg.add(mesh(box(BEAM_SPAN + 2, 0.3, BEAM_W + 2.2), CM.timber(), { p: [0.5, PROP_H + 0.45, 0] }));
  machine.add(bg);
  formParts.push({ group: bg, stepKey: 'panel2' });

  const sg = partGroup('beamSide');
  sg.add(mesh(box(BEAM_SPAN + 2, BEAM_H, 0.5), CM.panel(), { p: [0.5, PROP_H + 1.3 + BEAM_H / 2, (BEAM_W + 1) / 2], cast: true }));
  sg.add(mesh(box(BEAM_SPAN + 2, BEAM_H, 0.5), CM.panel(), { p: [0.5, PROP_H + 1.3 + BEAM_H / 2, -(BEAM_W + 1) / 2], cast: true }));
  // 夹木（上口压条）
  sg.add(bakedMesh([
    [box(BEAM_SPAN + 2, 0.8, 1.0), 0.5, PROP_H + 2.2 + BEAM_H, (BEAM_W + 1.6) / 2],
    [box(BEAM_SPAN + 2, 0.8, 1.0), 0.5, PROP_H + 2.2 + BEAM_H, -(BEAM_W + 1.6) / 2],
  ], CM.woodDark()));
  machine.add(sg);
  formParts.push({ group: sg, stepKey: 'panel3' });
}

/* 斜撑（brace 步） */
function braceBuild() {
  const g = partGroup('braceTie');
  const S = COL_SIZE + 2.6;
  const defs = [
    [COL_X - S / 2 - 2.4, 0, -S / 2 - 2.4, COL_X - S / 2, COL_H * 0.75, -S / 2],
    [COL_X + S / 2 + 2.4, 0, S / 2 + 2.4, COL_X + S / 2, COL_H * 0.75, S / 2],
    [COL_X - S / 2 - 2.4, 0, S / 2 + 2.4, COL_X - S / 2, COL_H * 0.75, S / 2],
  ];
  for (const [x1, , z1, x2, y2, z2] of defs) {
    const len = Math.hypot(x2 - x1, y2, z2 - z1);
    const bar = mesh(cyl(0.2, 0.2, len, 10), CM.steel(), { p: [(x1 + x2) / 2, y2 / 2, (z1 + z2) / 2], cast: true });
    // 斜杆朝向：绕 z 倾斜（x-y 平面）+ 绕 x 倾斜（z-y 平面）
    bar.rotation.z = Math.atan2(y2, Math.hypot(x2 - x1, z2 - z1)) * (x2 > x1 ? -1 : 1);
    bar.rotation.x = (z2 > z1 ? 1 : -1) * Math.atan2(Math.abs(z2 - z1), y2);
    g.add(bar);
    g.add(mesh(box(1.4, 0.16, 1.4), CM.steelDark(), { p: [x1, 0.08, z1] }));
  }
  machine.add(g);
  formParts.push({ group: g, stepKey: 'brace' });
}

/* 靠尺与线锤（straighten 步） */
function plumbBuild() {
  const g = partGroup('plumbTool');
  const S = COL_SIZE + 2.6;
  plumbGroup = g;
  g.add(mesh(box(0.5, 22, 1.2), CM.plumb(), { p: [COL_X + S / 2 + 1.2, 11, 0], cast: true }));
  g.add(mesh(cyl(0.1, 0.1, 4, 8), CM.tieNut(), { p: [COL_X + S / 2 + 2.6, 18, 0] }));
  g.add(mesh(cyl(0.02, 0.5, 1.6, 10), CM.plumbTip(), { p: [COL_X + S / 2 + 2.6, 15, 0], cast: true }));
  machine.add(g);
  formParts.push({ group: g, stepKey: 'straighten' });
}

/* 验收合格牌（check 步） */
function okTagBuild() {
  const g = partGroup('check');
  okTagGroup = g;
  g.add(mesh(box(5, 3.4, 0.3), CM.okTag(), { p: [1.5, 18.5, 5.5], cast: true }));
  g.add(mesh(box(5.4, 0.5, 0.5), CM.steelDark(), { p: [1.5, 20.4, 5.5] }));
  g.add(mesh(box(3.2, 0.5, 0.36), CM.panel(), { p: [1.2, 18.6, 5.66], r: [0, 0, 0.08] }));
  g.add(mesh(box(2.6, 0.5, 0.36), CM.panel(), { p: [1.4, 17.4, 5.66], r: [0, 0, -0.05] }));
  machine.add(g);
  formParts.push({ group: g, stepKey: 'check' });
}

/* 全量重建（参数档位变化时调用；保留 stepIdx 进度可见性） */
function formworkRebuild() {
  for (const it of formParts) machine.remove(it.group);
  formParts = [];
  columnPanelGroups = [];
  markLineBuild();
  bedBuild();
  propBuild();
  columnBuild();
  beamBuild();
  braceBuild();
  plumbBuild();
  okTagBuild();
  applyProgress(state.stepIdx);
}

/* 按支模进度显示部件 */
const STEP_ORDER = ['locate', 'base', 'base2', 'panel1', 'panel2', 'panel3', 'straighten', 'fasten', 'brace', 'check'];
function applyProgress(nSteps) {
  const upto = STEP_ORDER.slice(0, nSteps);
  for (const it of formParts) {
    it.group.visible = upto.includes(it.stepKey);
  }
}

/* 涨模动画（漏加固 → 浇筑侧压把柱模面板顶外鼓） */
function bulgeAnimation() {
  bulgeState.on = true;
  const k = 1 + Math.sin(Date.now() / 260) * 0.04;
  for (const pg of columnPanelGroups) {
    if (!pg.userData.baseX) pg.userData.baseX = pg.children[0].position.x;
    if (!pg.userData.baseZ) pg.userData.baseZ = pg.children[0].position.z;
    const bx = pg.userData.baseX, bz = pg.userData.baseZ;
    pg.children[0].scale.y = k;
    pg.children[0].position.x = bx + Math.sign(bx) * 0.6;
    pg.children[0].position.z = bz + Math.sign(bz) * 0.6;
  }
}
function bulgeReset() {
  bulgeState.on = false;
  for (const pg of columnPanelGroups) {
    if (pg.userData.baseX != null) {
      pg.children[0].position.x = pg.userData.baseX;
      pg.children[0].position.z = pg.userData.baseZ;
      pg.children[0].scale.y = 1;
    }
  }
}

/* 涨模注入/复位（分支双向） */
function bulgeDemo() {
  state.fastenMissing = true;
  if (columnBands) columnBands.visible = false;
  if (tieMeshes) tieMeshes.visible = false;
  bulgeAnimation();
  setAlarm('涨模！柱模加固被撤（背楞/对拉螺栓缺失）——浇筑侧压力把面板顶得外鼓开裂，必须停浇重新加固');
}
function bulgeRestore() {
  state.fastenMissing = false;
  if (columnBands) columnBands.visible = true;
  if (tieMeshes) tieMeshes.visible = true;
  bulgeReset();
  clearAlarm();
  toast('加固已恢复：背楞+对拉螺栓重新锁紧，涨模风险解除', 'ok');
}

/* 间距档位切换（参数联动） */
function setTieIdx(idx) {
  P.tieIdx = idx;
  const wasMissing = state.fastenMissing;
  const vis = STEP_ORDER.slice(0, state.stepIdx);
  rebuildBands();
  columnBands.visible = vis.includes('fasten') && !wasMissing;
  tieMeshes.visible = vis.includes('fasten') && !wasMissing;
  drawTieScreen();
}

/* 间距超限判定 */
function deflectAlarm() {
  const st = TIE_STEPS[P.tieIdx];
  if (!st.ok) return `对拉螺栓间距 ${st.mm}mm 偏大：面板变形 ${st.deflect}mm 已超 ${DEFLECT_LIMIT}mm 限值——加密螺栓或加背楞`;
  return null;
}


/* ============================== 支模顺序状态机 ============================== */

const state = {
  alarm: null,
  stepIdx: 0,           // 已完成支模步骤数（STEP_ORDER 序）
  fastenMissing: false, // 漏加固注入
  bulged: false,
  steps: [
    { key: 'locate', name: '① 放线定位（弹柱截面线+梁轴线）' },
    { key: 'base', name: '② 铺垫板、设支撑架垫板' },
    { key: 'base2', name: '③ 立支撑架（顶托调到梁底标高）' },
    { key: 'panel1', name: '④ 安装柱模板（四面面板就位）' },
    { key: 'panel2', name: '⑤ 铺梁底模板（4m 跨起拱 8mm）' },
    { key: 'panel3', name: '⑥ 安装梁侧模板与夹木' },
    { key: 'straighten', name: '⑦ 校正（靠尺查垂直度、线锤对中）' },
    { key: 'fasten', name: '⑧ 加固（上背楞柱箍、拧对拉螺栓）' },
    { key: 'brace', name: '⑨ 加斜撑并锁紧' },
    { key: 'check', name: '⑩ 验线验收（浇筑前联合检查）' },
  ],
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { state.alarm = null; }

function applyProgressTo(n) {
  state.stepIdx = n;
  applyProgress(n);
}

function drawTieScreen() {} // 读数走 HUD，屏为空实现

/* 对拉螺栓参数读数（教学式：拉力 F·a² / 变形 F·a⁴） */
function tieReadings() {
  const st = TIE_STEPS[P.tieIdx];
  return { mm: st.mm, force: st.force, deflect: st.deflect, ok: st.ok, bands: st.bands };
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
  front: { pos: [4, 4.5, 55], tgt: [-1, 2.6, 0] },
  side: { pos: [16, 6, 13], tgt: [0.5, 3.0, 0] },
  left: { pos: [-14, 6, 16], tgt: [-4, 3.0, 0] },
  right: { pos: [16, 5.5, 9], tgt: [2, 3.0, 0] },
  top: { pos: [0, 85, 10], tgt: [-1, 0.4, 0.4] },
  near: { pos: [8, 4, 7], tgt: [0.8, 3.0, 0] },
  far: { pos: [10, 12, 55], tgt: [-1, 2.6, 0] },
  'column-near': { pos: [-16, 7, 14], tgt: [-7.3, 4.5, 2.5] },
  'tie-near': { pos: [-10.5, 5.5, 8.0], tgt: [-7.4, 8.5, 4.2] },
  'prop-near': { pos: [5, 2.5, 6], tgt: [1.8, 2.2, 0] },
  'beam-near': { pos: [9, 14, 11], tgt: [0.5, 10.5, 3.0] },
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


/* ============================== 章节（7 章·模板支设情境） ============================== */

CHAPTERS.push({
  title: '模板工程总体构造',
  cam: { pos: [10, 8, 45], tgt: [-1, 1.7, 0] },
  lesson: `<p>框架结构模板支设区两件套：<b>柱模（左：四面面板+柱箍背楞+对拉螺栓）+ 梁模（右：底模+侧模+钢管支撑架）</b>，地面弹出定位墨线。</p>
<ul><li><b>柱模</b>：承受新浇混凝土侧压力，靠柱箍+背楞+对拉螺栓成体系抗力</li>
<li><b>梁模</b>：底模承重（支撑架顶托传力）+ 侧模固定，跨中要起拱</li>
<li><b>支撑架</b>：立杆+可调顶托+水平拉杆——垫板落地、间距按计算</li></ul>
<p>点选部件看名称与用途；「模型标签」开关整体标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('拖转视角核对布局：左柱模、右梁模、下方支撑架'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['柱截面', 'cs', '0.6 × 0.6 m'],
      ['柱模高', 'ch', '3.0 m'],
      ['梁跨 × 截面', 'bs', '4.0 × 0.6 × 0.4 m'],
      ['面板', 'pm', '胶合板 + 木方背楞'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '模板体系组成与受力',
  cam: { pos: [-26, 6, 36], tgt: [-6.5, 1.7, 0] },
  lesson: `<p>柱模板四层抗力结构（从内到外）：<b>面板 → 木方背楞 → 双钢管柱箍 → 对拉螺栓</b>。</p>
<ul><li><b>面板</b>：直接接触混凝土，承受侧压力（胶合板 15~18mm）</li>
<li><b>背楞</b>：把面板连成整片，小间距刚度好</li>
<li><b>柱箍</b>：圈住四面面板，把胀力传给螺栓</li>
<li><b>对拉螺栓</b>：拉结两侧，是抗涨模的最后防线</li></ul>
<p><span class="hl">浇筑瞬间侧压力 ≈30kN/m²（泵送速度 2m/h）——四层抗力缺一层就是涨模事故。</span></p>`,
  mount(c) {
    c.appendChild(mkBtn('看柱模特写', () => { flyTo([-16, 7, 14], [-7.3, 4.5, 2.5]); setPicked('columnForm'); }));
    c.appendChild(mkBtn('看对拉螺栓', () => { flyTo([-9.0, 6.0, 6.5], [-6.4, 8.0, 3.2]); setPicked('tieBolt'); }));
    c.appendChild(mkHint('点选四层部件逐个看受力说明——理解「抗力链」'));
  },
  hud(box) {
    const c = hudCard([
      ['侧压力', 'pr', '≈30 kN/m²'],
      ['螺栓拉力', 'tf', `${tieReadings().force} kN/根`],
      ['面板变形', 'df', `${tieReadings().deflect} mm`],
      ['抗力链', 'ln', '面板→背楞→柱箍→螺栓'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const r = tieReadings();
    c.tf.textContent = `${r.force} kN/根`;
    c.df.textContent = `${r.deflect} mm`;
  },
});

CHAPTERS.push({
  title: '支模顺序排序练习（核心）',
  cam: { pos: [10, 8, 45], tgt: [-1, 1.7, 0] },
  lesson: `<p>支模顺序（五步主链展开）：<b>放线定位 → 垫板底座 → 支撑架 → 支模（柱模/梁底/梁侧）→ 校正 → 加固 → 斜撑 → 验线验收</b>。</p>
<ul><li><b>放线最先</b>：线是基准，柱位错了浇筑后无法纠正</li>
<li><b>校正后必须加固</b>：跳过加固就浇筑 = 涨模事故（第 6 章演示）</li></ul>
<p><span class="hl">排序练习</span>：十步顺序已洗乱，依次点选正确的施工动作；点错会被当场拦下并说明原因。每答对一步，模板体系就长一级。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按正确顺序点选支模步骤，错序会被拦截。');
    cap.id = 'gjSortCap';
    const steps = el('div', 'gj-steps');
    steps.id = 'gjSortSteps';
    const shuffled = [...state.steps].map((x) => x.key);
    let seed = 20261123;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = t;
    }
    if (shuffled[0] === 'locate') { const t2 = shuffled[0]; shuffled[0] = shuffled[1]; shuffled[1] = t2; }
    for (const key of shuffled) {
      const st = state.steps.find((x) => x.key === key);
      const b = el('button', 'gj-step', st.name);
      b.type = 'button';
      b.dataset.key = key;
      b.addEventListener('click', () => sortPick(key, b));
      steps.appendChild(b);
    }
    c.append(cap, steps);
    c.appendChild(mkHint('可以先点「⑩ 验线验收」感受拦截——然后按真实工序走一遍'));
  },
  enter() {
    applyProgressTo(state.stepIdx);
    refreshSortUI();
  },
  hud(box) {
    const c = hudCard([
      ['支模进度', 'pg', '0/10'],
      ['柱模', 'cf', '未装'],
      ['加固', 'fs', '未加固'],
      ['流程状态', 'st', '进行中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = state.stepIdx + '/' + STEP_ORDER.length;
    c.cf.innerHTML = state.stepIdx >= 4 ? '<span class="ev-good">已装</span>' : '未装';
    c.fs.innerHTML = state.stepIdx >= 8 ? '<span class="ev-good">已加固</span>' : '未加固';
    c.st.innerHTML = state.stepIdx >= STEP_ORDER.length ? '<span class="ev-good">全流程正确</span>' : '进行中';
  },
});

CHAPTERS.push({
  title: '对拉螺栓间距与变形联动',
  cam: { pos: [-12, 4, 10], tgt: [-7.38, 5.5, 4.18] },
  lesson: `<p>对拉螺栓间距直接决定抗力分配（教学式：拉力 = F·a²，变形 = F·a⁴，F≈30kN/m²）：</p>
<ul><li><b>400mm</b>：每根拉 4.8kN，面板变形 0.8mm——安全</li>
<li><b>500mm</b>：7.5kN、变形 1.9mm——常规</li>
<li><b>600mm</b>：10.8kN、变形 <b>3.9mm 超 3mm 限值</b>——涨模风险</li></ul>
<p class="hl">切到 600 档看告警：变形与间距是四次方关系——间距放大一点，变形翻倍涨。现场必须按计算布置，不许随意放大。</p>`,
  mount(c) {
    const chips = mkChips([['0', '400mm'], ['1', '500mm'], ['2', '600mm']], String(P.tieIdx), (k) => setTieIdx(parseInt(k, 10)));
    c.append(chips);
    c.appendChild(mkBtn('看螺栓特写', () => { flyTo([-9.0, 6.0, 6.5], [-6.4, 8.0, 3.2]); setPicked('tieBolt'); }));
    c.appendChild(mkHint('600mm 档触发变形超限告警——柱箍道数也会随间距变疏'));
  },
  hud(box) {
    const c = hudCard([
      ['螺栓间距', 'mm', `${tieReadings().mm} mm`],
      ['单根拉力', 'fc', `${tieReadings().force} kN`],
      ['面板变形', 'df', `${tieReadings().deflect} mm`],
      ['限值判定', 'ok', tieReadings().ok ? '合格' : '超限'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const r = tieReadings();
    c.mm.textContent = `${r.mm} mm`;
    c.fc.textContent = `${r.force} kN`;
    c.df.innerHTML = r.ok ? `${r.deflect} mm` : `<span class="ev-bad">${r.deflect} mm 超 3mm</span>`;
    c.ok.innerHTML = r.ok ? '<span class="ev-good">合格</span>' : '<span class="ev-bad">超限</span>';
  },
});

CHAPTERS.push({
  title: '校正与验收要点',
  cam: { pos: [6, 5, 12], tgt: [2.8, 4.5, 0.5] },
  lesson: `<p>浇筑前三查：<b>垂直度、轴线、加固</b>。</p>
<ul><li><b>垂直度</b>：2m 靠尺检查，柱模偏差 ≤5mm——超了回返松开斜撑重新校正</li>
<li><b>轴线</b>：线锤对中+墨线复核，柱位偏差 ≤8mm</li>
<li><b>起拱</b>：跨度 ≥4m 的梁底模跨中起拱 1~3‰（本页 4m 跨约 8mm）</li>
<li><b>拆模</b>：侧模「保棱角即可拆」，底模按跨度 75%/100% 强度拆</li></ul>
<p class="hl">验收合格挂牌才能进浇筑——验线是浇筑前最后一道关。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看靠尺线锤', () => { flyTo([-2.5, 7.0, 8.5], [0.5, 6.0, 1.2]); setPicked('plumbTool'); }));
    c.appendChild(mkBtn('看梁底模', () => { flyTo([4.0, 8.6, 7.2], [0.5, 9.0, 0]); setPicked('beamBottom'); }));
    c.appendChild(mkHint('校正靠「测」，加固靠「拧」——两步都不能省'));
  },
  hud(box) {
    const c = hudCard([
      ['垂直度允许', 'vt', '≤5 mm / 2m'],
      ['柱位允许', 'ax', '≤8 mm'],
      ['起拱值', 'cg', '8 mm（4m 跨 2‰）'],
      ['底模拆模', 'dm', '跨度 <8m：75% 强度'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '涨模事故分支（漏加固）',
  cam: { pos: [-17, 8, 22], tgt: [-6.5, 4.5, 0] },
  lesson: `<p><b>涨模</b>：浇筑时混凝土侧压力把模板顶得外鼓、胀开——直接原因是加固缺位（背楞/柱箍没上、对拉螺栓漏拧或间距过大）。</p>
<ul><li><b>征兆</b>：浇筑中模板「砰」响、螺栓孔崩开、面板外鼓</li>
<li><b>后果</b>：柱截面胀大、钢筋位移、混凝土喷溅伤人，严重时整体坍塌</li>
<li><b>预防</b>：加固工序不许跳；浇筑中设专人看模，发现异常立即停浇</li></ul>
<p class="hl">分支练习（双向）：注入「撤走加固」看面板外鼓告警；恢复加固后复位。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '分支演示：漏加固 → 浇筑侧压顶外鼓（涨模）；恢复加固 → 复位。');
    cap.id = 'gjBulgeCap';
    c.append(cap);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('⚠ 注入：撤走加固（涨模演示）', () => bulgeDemo(), true),
      mkBtn('↺ 恢复加固·复位模板', () => bulgeRestore()),
    );
    c.appendChild(row);
    c.appendChild(mkHint('外鼓动画：面板向外胀开——真实事故里这一瞬间是爆开的'));
  },
  hud(box) {
    const c = hudCard([
      ['加固状态', 'fs', state.fastenMissing ? '已撤走' : '在位'],
      ['柱模面板', 'pn', bulgeState.on ? '外鼓' : '正常'],
      ['螺栓拉力', 'tf', state.fastenMissing ? '0 kN（缺失）' : `${tieReadings().force} kN`],
      ['告警', 'al', state.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.fs.innerHTML = state.fastenMissing ? '<span class="ev-bad">已撤走</span>' : '<span class="ev-good">在位</span>';
    c.pn.innerHTML = bulgeState.on ? '<span class="ev-bad">外鼓！</span>' : '<span class="ev-good">正常</span>';
    c.al.innerHTML = state.alarm ? '<span class="ev-bad">有告警</span>' : '无';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [10, 7, 45], tgt: [-1, 1.7, 0] },
  lesson: `<p>模板工程安全十条（对照标准中「安全生产与环境保护」相关作业要求整理）：</p>
<div class="gj-safe">
<div>支模作业<b>高处系安全带</b>，工具随手入袋</div>
<div>模板堆放<b>高度受限</b>，防止倾倒伤人</div>
<div><b>放线复核</b>合格才能支模，禁止无图作业</div>
<div>支撑架立杆<b>垫板落地</b>，严禁浮搁</div>
<div>柱模<b>校正后立即加固</b>，不加固不得离人</div>
<div>对拉螺栓<b>按计算布置</b>，随意放大间距必查</div>
<div>浇筑中<b>设专人看模</b>，异响立即停浇</div>
<div>泵管口<b>不许对准人</b>，防止喷射伤人</div>
<div>拆模<b>申请批准</b>后进行，底模按强度控制</div>
<div>拆模区<b>警戒隔离</b>，双层作业禁止交叉</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先浏览左边安全十条全文，再点检测按钮作答——每题即时判分'));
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
      toast('支模全流程正确！模板体系已具备浇筑条件', 'ok', 4200);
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
  if (cap) cap.textContent = '支模进度 ' + state.stepIdx + '/' + STEP_ORDER.length + '——校正后必须加固再验收。';
}

/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '框架柱模板支设的正确顺序是？', opts: ['放线定位→垫板底座→支模→校正→加固→验线验收', '先浇筑再支模', '先加固再放线', '顺序无所谓'], correct: 0, why: '放线→支模→校正→加固→验线是支模五步主链：线是基准、校正保证垂直、加固抵抗侧压力——本页第 3 章排序练习。' },
  { q: '对拉螺栓在柱模板中的作用是？', opts: ['拉结两侧柱箍、直接抵抗新浇混凝土侧压力', '吊运模板用', '装饰柱面', '排气用'], correct: 0, why: '混凝土浇筑时对模板产生侧压力，对拉螺栓把两侧模板拉住——它是抗涨模的最后防线（本页第 4 章受力联动）。' },
  { q: '对拉螺栓间距 600mm 时面板变形 3.9mm 已超 3mm 限值，正确做法是？', opts: ['加密螺栓间距或增设背楞', '继续浇筑观察', '减小浇筑速度到忽略不计', '拆掉靠尺'], correct: 0, why: '变形超限说明面板刚度不足：加密螺栓或加背楞提高抗力——放任下去就是涨模事故（本页第 4 章告警联动）。' },
  { q: '「涨模」事故的直接原因是？', opts: ['加固不足：背楞/柱箍缺失或对拉螺栓间距过大、未锁紧', '混凝土强度太高', '模板太新', '气温太低'], correct: 0, why: '侧压力是恒定载荷，抗力不足（加固缺位）面板就外鼓开裂——本页第 6 章涨模分支演示了这一过程。' },
  { q: '梁跨度 4m 铺梁底模时为什么要起拱？', opts: ['预抵混凝土浇筑后梁底的受弯下挠（1~3‰）', '美观', '省模板材料', '方便拆除'], correct: 0, why: '梁底模受浇筑荷载会下挠，跨中起拱 1~3‰（4m 跨约 8mm）让拆模后梁底保持平直（本页第 5 章）。' },
  { q: '侧模板拆除的时机是？', opts: ['混凝土强度能保证其表面及棱角不受损伤即可先拆', '必须等 28 天', '浇筑当天就拆', '永不拆除'], correct: 0, why: '侧模受力小，强度达到能保棱角不受损即可拆；底模才按跨度要求 75%/100% 强度拆除（本页第 5 章拆模要点）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '支模顺序、对拉螺栓、涨模、起拱的要点都掌握了。' : '回看第 3/4/6 章，重点复习支模工序与涨模风险。'}</p></div>`;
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
  P.tieIdx = 1;
  state.stepIdx = 0;
  state.fastenMissing = false;
  state.bulged = false;
  bulgeReset();
  rebuildBands();
  applyProgressTo(0);
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：支模进度/加固/螺栓间距全部复位', 'ok');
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
    const key = 'edulab-gjfw-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'column-near', 'tie-near', 'prop-near', 'beam-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    applyProgressTo(0);
    if (i >= 1) { applyProgressTo(8); }                 // 第 2 章起模板体系含加固（教学主题即四层抗力）
    if (i >= 2) { applyProgressTo(8); }                 // 排序章起含加固
    if (i === 2) { applyProgressTo(5); }                // 排序章：支模中段（排序进行中态）
    if (i === 3) { setTieIdx(2); }                      // 参数章：600mm 超限档
    if (i === 5) { applyProgressTo(8); bulgeDemo(); }   // 涨模章：外鼓告警态
    if (i === 6) { applyProgressTo(STEP_ORDER.length); }// 验收章：满流程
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

window.__gjFormwork = {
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
  bulgeDemo,
  bulgeRestore,
  sortPick,
  setTieIdx,
  setParams: (o) => { Object.assign(P, o); formworkRebuild(); applyProgressTo(state.stepIdx); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      stepIdx: state.stepIdx,
      stepsTotal: STEP_ORDER.length,
      tieIdx: P.tieIdx,
      tieMM: TIE_STEPS[P.tieIdx].mm,
      tieForce: TIE_STEPS[P.tieIdx].force,
      deflect: TIE_STEPS[P.tieIdx].deflect,
      deflectOk: TIE_STEPS[P.tieIdx].ok,
      fastenMissing: state.fastenMissing,
      bulged: bulgeState.on,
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
  formworkRebuild();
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
  window.__gjFormwork.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-formwork] boot failed:', err);
}
window.addEventListener('resize', onResize);
