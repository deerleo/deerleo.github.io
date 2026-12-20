/* EduLab · 工匠学院 lab-gj-rebar.js — 钢筋加工与绑扎三维互动实训（建筑方向·框架梁钢筋工程）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由脚手架搭设版复制改编（GJ-05 批 GJ-45）。
   培训依据：《砌筑工国家职业标准》（2023 年版）职业编码 6-29-01-01（人社部＋住建部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号（钢筋专项标准未入库，按建筑方向既有口径标注并自查术语）；
     术语（受力钢筋/架立筋/箍筋/节点加密/保护层垫块/绑扎搭接/锚固长度）与混凝土结构工程施工教材一致。
   教学核心：梁钢筋骨架绑扎（下部纵筋 3φ25/箍筋 φ8@150/上部架立筋 2φ22/节点加密 φ8@100/垫块）——
     绑扎排序练习（下筋→箍筋→上筋→节点加密→垫块收口，跳步拦截+正确全流程双向断言）；
     漏绑箍筋 → 骨架散架告警动画（下部纵筋下坠/架立筋下沉/箍筋倾倒）；
     箍筋间距（100/150/200mm）→ 箍筋数量/用筋量/抗剪承载力读数联动（教学近似式）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 梁骨架布局（场景单位 1u=100mm）
const L_BEAM = 30;             // 梁长 3.0m（x -15~+15）
const B_BEAM = 2.5;            // 梁宽 250mm
const H_BEAM = 6.0;            // 梁高 600mm
const FORM_TOP = 3.0;          // 底模顶面高度
const DENSE_LEN = 9;           // 节点加密区长度 900mm（max(1.5h, 500) 教学口径）
const STIR_DEF = 15;           // 默认箍筋间距 150mm

// 用户参数：箍筋间距（100/150/200mm → 10/15/20 场景单位）
const P = { stir: STIR_DEF };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 钢筋加工棚。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  brick: () => new THREE.MeshStandardMaterial({ color: 0xb2603f, roughness: 0.82, metalness: 0.02 }),
  brickDing: () => new THREE.MeshStandardMaterial({ color: 0xa75838, roughness: 0.84, metalness: 0.02 }),
  brickCut: () => new THREE.MeshStandardMaterial({ color: 0xc97a55, roughness: 0.9, metalness: 0.02 }),
  mortar: () => stdMat(0x59514a, 0.94, 0.02),   // 砂浆/灰缝
  bed: () => stdMat(0x6a6e72, 0.9, 0.05),       // 混凝土垫层
  ground: () => stdMat(0x2b3239, 0.95, 0.04),
  wood: () => stdMat(0x9a6b3f, 0.72, 0.04),     // 皮数杆木杆
  woodDark: () => stdMat(0x6e4a2a, 0.68, 0.05),
  steel: () => stdMat(0xb7bcc2, 0.32, 0.82),    // 靠尺金属面
  steelDark: () => stdMat(0x4b535b, 0.5, 0.6),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  blade: () => stdMat(0xc4cad0, 0.28, 0.85),    // 大铲钢刃
  plasticTub: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.46, metalness: 0.08, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  rebar: () => stdMat(0x8a6a52, 0.52, 0.62),    // 钢筋（锈棕金属）
  rebarFine: () => stdMat(0x9d7d62, 0.5, 0.6),  // 箍筋（细径）
  concrete: () => stdMat(0x9aa0a6, 0.88, 0.02), // 垫块/底模混凝土
  wireTie: () => stdMat(0xc9a44a, 0.4, 0.7),    // 绑扎丝（镀锌）
  machineBody: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.44, metalness: 0.14, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  lineNylon: () => new THREE.MeshBasicMaterial({ color: 0xf2c14e }),
  chalk: () => new THREE.MeshBasicMaterial({ color: 0x8e2f3a }),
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'straightener', name: '钢筋调直切断机', anchor: [-21, 1.6, -2], desc: '盘圆钢筋调直并按下料长度切断：调直不直的箍筋会影响保护层厚度——下料尺寸偏差是骨架成型的第一关。' },
  { key: 'bender', name: '钢筋弯曲机', anchor: [-15.5, 1.6, -2.5], desc: '弯制箍筋 135°/90° 弯钩与纵筋弯锚：弯钩平直段长度不足会降低锚固与抗滑移能力。' },
  { key: 'stock', name: '钢筋原材料堆', anchor: [-21.5, 0.8, 2.5], desc: '进场钢筋按炉批号分类堆放、下垫上盖：使用前复验合格证与力学性能——不合格钢筋不得加工。' },
  { key: 'formwork', name: '梁底模绑扎台架', anchor: [0, 2.4, 0], desc: '梁底模+支墩组成的绑扎台架：骨架在模内绑扎成型后整体入模——底模标高即梁底标高。' },
  { key: 'bottom', name: '下部纵向受力钢筋 3φ25', anchor: [-8, 3.4, 0.8], desc: '承受梁底拉力的主筋：绑扎搭接长度与锚固长度必须满足要求，接头要错开布置。' },
  { key: 'stirrup', name: '箍筋 φ8@150', anchor: [0, 8.5, 0], desc: '承受剪力、约束核心混凝土并固定纵筋位置——间距过大抗剪不足，漏绑会骨架散架（本页第 4 章演示）。' },
  { key: 'top', name: '上部架立筋 2φ22', anchor: [8, 8.3, 0.55], desc: '与箍筋绑扎组成骨架、固定箍筋位置并承受负弯矩区拉力——支座处负筋不能随意截断。' },
  { key: 'dense', name: '节点加密箍 φ8@100', anchor: [11, 5.5, 0], desc: '梁端节点加密区（≥1.5h 且 ≥500mm）：地震组合下节点剪力最大——加密区间距必须 100mm 且不多漏。' },
  { key: 'spacer', name: '保护层垫块与绑扎丝', anchor: [-5, 3.1, -1.2], desc: '垫块保证保护层厚度（环境类别定，梁通常 25mm）、绑扎丝 8 号镀锌线绑扎固定——漏放垫块露筋锈蚀。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 场景建模（钢筋加工棚工位） ============================== */

const machine = new THREE.Group();
let basePlates = [];
let stirGroup = null, topGroup = null, bottomGroup = null;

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
    lines.push([box(0.04, 0.01, 17), i * 2.6, 0.02, 1]);
    lines.push([box(22, 0.01, 0.04), 0, 0.02, i * 2.0 + 1]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x36424c, transparent: true, opacity: 0.32 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}

/* 钢筋加工棚设备 + 梁底模绑扎台架（保留旧名 bedBuild 供 boot 调用） */
function bedBuild() {
  const g = new THREE.Group();
  g.name = 'part-straightener';
  // 调直切断机：机身+进料辊×3+控制箱+出料槽
  g.add(bakedMesh([
    [box(3.4, 1.3, 1.6), -21, 0.75, -2],
    [box(0.9, 0.9, 0.9), -19.4, 1.85, -2],
    [box(2.6, 0.16, 0.5), -17.6, 0.55, -2],
  ], CM.machineBody()));
  const rolls = [];
  for (let i = 0; i < 3; i++) rolls.push([cyl(0.22, 0.22, 1.8, 16), -22.4 + i * 0.7, 1.05, -2, Math.PI / 2, 0, 0]);
  g.add(bakedMesh(rolls, CM.steel()));
  machine.add(g);
  // 弯曲机：底箱+工作盘+操纵杆
  const bg = new THREE.Group();
  bg.name = 'part-bender';
  bg.add(mesh(box(2.2, 0.9, 1.5), CM.machineBody(), { p: [-15.5, 0.55, -2.5], cast: true }));
  bg.add(mesh(cyl(1.0, 1.0, 0.22, 26), CM.steelDark(), { p: [-15.5, 1.1, -2.5], cast: true }));
  bg.add(mesh(cyl(0.16, 0.16, 1.1, 12), CM.steel(), { p: [-15.5, 1.5, -1.9], r: [0.5, 0, 0] }));
  machine.add(bg);
  // 原材料堆：垫木+成捆钢筋
  const sg = new THREE.Group();
  sg.name = 'part-stock';
  sg.add(bakedMesh([
    [box(2.6, 0.24, 0.4), -21.5, 0.12, 2.5],
    [box(2.6, 0.24, 0.4), -21.5, 0.12, 3.3],
  ], CM.woodDark()));
  const bars = [];
  for (let i = 0; i < 5; i++) bars.push([cyl(0.18, 0.18, 9, 12), -21.5, 0.42 + i * 0.05, 2.6 + i * 0.14, 0, 0, Math.PI / 2]);
  sg.add(bakedMesh(bars, CM.rebar()));
  machine.add(sg);
  // 梁底模绑扎台架：支墩×2 + 底模面板 + 侧挡
  const fg = new THREE.Group();
  fg.name = 'part-formwork';
  fg.add(bakedMesh([
    [box(1.8, 2.4, 3.0), -10, 1.2, 0],
    [box(1.8, 2.4, 3.0), 10, 1.2, 0],
    [box(L_BEAM + 4, 0.5, 3.4), 0, 2.65, 0],
    [box(L_BEAM + 4, 0.7, 0.16), 0, 3.2, -1.7],
    [box(L_BEAM + 4, 0.7, 0.16), 0, 3.2, 1.7],
  ], CM.concrete()));
  machine.add(fg);
}

/* 梁钢筋骨架全量重建（按 P.stir 生成箍筋数量，逐项 visible 驱动绑扎排序练习） */
const beamParts = []; // {group, stepKey}
function stirrupItems(xList, w = 1.9, h = 5.2, y0 = 3.3) {
  const t = 0.14;
  const items = [];
  for (const x of xList) {
    items.push([box(w, t, t), x, y0 + h, 0]);
    items.push([box(w, t, t), x, y0, 0]);
    items.push([box(t, h, t), x - w / 2 + t / 2, y0 + h / 2, 0]);
    items.push([box(t, h, t), x + w / 2 - t / 2, y0 + h / 2, 0]);
  }
  return items;
}
function stirCounts() {
  const sU = P.stir / 10;                       // 间距（场景单位 1u=100mm）
  const uniformN = Math.floor((11 - sU) / sU) + 1; // 均布段 11u
  const denseN = Math.floor(DENSE_LEN / 1.0) + 1;  // 加密区 100mm 定距
  return { uniformN, denseN, total: uniformN + denseN * 2 };
}
function beamRebuild() {
  // 清旧
  for (const it of beamParts) machine.remove(it.group);
  beamParts.length = 0;

  const sU = P.stir / 10;
  const { uniformN, denseN } = stirCounts();

  /* 下部纵向受力筋 ×3（3φ25） */
  const btG = partGroup('bottom');
  const bars = [];
  for (const z of [-0.8, 0, 0.8]) bars.push([cyl(0.16, 0.16, L_BEAM - 2, 14), 0, 3.42, z, 0, 0, Math.PI / 2]);
  btG.add(bakedMesh(bars, CM.rebar()));
  btG.visible = false;
  beamParts.push({ group: btG, stepKey: 'bottom' });

  /* 箍筋（均布段 φ8@间距 P.stir） */
  const stG = partGroup('stirrup');
  const xs = [];
  for (let i = 0; i < uniformN; i++) xs.push(-5.5 + i * sU);
  stG.add(bakedMesh(stirrupItems(xs), CM.rebarFine()));
  stirGroup = stG;
  stG.visible = false;
  beamParts.push({ group: stG, stepKey: 'stirrup' });

  /* 上部架立筋 ×2（2φ22） */
  const tpG = partGroup('top');
  const tops = [];
  for (const z of [-0.55, 0.55]) tops.push([cyl(0.15, 0.15, L_BEAM - 2, 14), 0, 8.32, z, 0, 0, Math.PI / 2]);
  tpG.add(bakedMesh(tops, CM.rebar()));
  topGroup = tpG;
  tpG.visible = false;
  beamParts.push({ group: tpG, stepKey: 'top' });

  /* 节点加密箍（两端 φ8@100 ×denseN） */
  const dnG = partGroup('dense');
  const dItems = [];
  const xsL = [], xsR = [];
  for (let i = 0; i < denseN; i++) { xsL.push(-14.5 + i * 1.0); xsR.push(14.5 - i * 1.0); }
  dItems.push(...stirrupItems(xsL), ...stirrupItems(xsR));
  dnG.add(bakedMesh(dItems, CM.rebarFine()));
  dnG.visible = false;
  beamParts.push({ group: dnG, stepKey: 'dense' });

  /* 垫块与绑扎丝（保护层垫块 ×8 + 交点扎丝环 ×6） */
  const spG = partGroup('spacer');
  const pads = [];
  for (let i = 0; i < 8; i++) {
    const x = -13 + i * (26 / 7);
    pads.push([box(0.5, 0.3, 0.5), x, 3.15, -0.8]);
    pads.push([box(0.5, 0.3, 0.5), x, 3.15, 0.8]);
  }
  spG.add(bakedMesh(pads, CM.concrete()));
  const ties = [];
  for (let i = 0; i < 6; i++) {
    const x = -10 + i * 4;
    ties.push([new THREE.TorusGeometry(0.2, 0.035, 8, 16), x, 8.32, 0.55, Math.PI / 2, 0, 0]);
    ties.push([new THREE.TorusGeometry(0.2, 0.035, 8, 16), x, 8.32, -0.55, Math.PI / 2, 0, 0]);
  }
  spG.add(bakedMesh(ties, CM.wireTie()));
  spG.visible = false;
  beamParts.push({ group: spG, stepKey: 'spacer' });
}

/* 按绑扎进度显示部件（排序练习驱动） */
const STEP_ORDER = ['bottom', 'stirrup', 'top', 'dense', 'spacer'];
function applyProgress(nSteps) {
  const upto = STEP_ORDER.slice(0, nSteps);
  for (const it of beamParts) {
    it.group.visible = upto.includes(it.stepKey);
  }
}

/* 骨架散架动画（漏绑箍筋告警可视化：箍筋倾倒下坠、纵筋下沉） */
function collapseAnimation() {
  for (const it of beamParts) {
    if (it.stepKey === 'stirrup') { it.group.position.y = -0.5; it.group.rotation.z = 0.16; }
    if (it.stepKey === 'top') { it.group.position.y = -0.6; it.group.rotation.z = -0.12; }
    if (it.stepKey === 'bottom') { it.group.position.y = -0.3; }
    if (it.stepKey === 'dense') { it.group.rotation.z = 0.07; }
  }
}

function collapseReset() {
  for (const it of beamParts) {
    it.group.position.set(0, 0, 0);
    it.group.rotation.set(0, 0, 0);
  }
}

/* ============================== 绑扎顺序状态机 ============================== */

const state = {
  alarm: null,
  stepIdx: 0,           // 已完成绑扎步骤数（STEP_ORDER 序）
  stirMissing: false,   // 箍筋漏绑注入
  collapsed: false,
  steps: [
    { key: 'bottom', name: '① 穿下部纵筋（3φ25 受力筋）' },
    { key: 'stirrup', name: '② 套箍筋（φ8@150 均布段）' },
    { key: 'top', name: '③ 绑上部架立筋（2φ22）' },
    { key: 'dense', name: '④ 节点加密箍（φ8@100 两端）' },
    { key: 'spacer', name: '⑤ 垫块与绑扎丝收口' },
  ],
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { state.alarm = null; }

function applyProgressTo(n) {
  state.stepIdx = n;
  applyProgress(n);
}

/* 漏绑箍筋散架演示 */
function collapseDemo() {
  state.stirMissing = true;
  state.collapsed = true;
  collapseAnimation();
  setAlarm('箍筋漏绑！剪力无约束——箍筋倾倒、架立筋下沉、骨架散架（间距过大或漏绑都是同一类病根）');
}

function collapseResetFull() {
  state.stirMissing = false;
  state.collapsed = false;
  collapseReset();
  clearAlarm();
  toast('箍筋已按间距补绑，骨架恢复成型', 'ok');
}

/* 用筋量统计（教学近似）：箍筋周长 1.9m + 纵筋 */
function steelStats() {
  const { total } = stirCounts();
  const stirLen = +(total * 1.9).toFixed(1);         // 箍筋总长 m
  const mainLen = +((3 * (L_BEAM - 2) / 10) + (2 * (L_BEAM - 2) / 10)).toFixed(1); // 纵筋总长 m
  return { stirN: total, stirLen, mainLen, totalLen: +(stirLen + mainLen).toFixed(1) };
}

/* 抗剪承载力读数（教学近似式：V = 92 + 66×(150/间距) kN，箍筋贡献与间距成反比） */
function shearReadout() {
  return Math.round(92 + 66 * (STIR_DEF / P.stir));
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
  front: { pos: [2, 7.5, 30], tgt: [0, 5, 0] },
  side: { pos: [30, 8, 16], tgt: [0, 5, 0] },
  left: { pos: [-30, 7, 12], tgt: [-8, 4, 0] },
  right: { pos: [30, 7, 12], tgt: [8, 4, 0] },
  top: { pos: [2, 24, 8], tgt: [0, 3, 0] },
  near: { pos: [4, 6.5, 12], tgt: [-1, 4, 0] },
  far: { pos: [10, 12, 44], tgt: [0, 4, 0] },
  'stir-near': { pos: [1.5, 6.8, 5.5], tgt: [0, 5.6, 0] },
  'bar-near': { pos: [-4, 4.4, 3.8], tgt: [-3, 3.4, 0] },
  'dense-near': { pos: [16.5, 6.8, 6.5], tgt: [12, 5.5, 0] },
  'machine-near': { pos: [-17.5, 4.2, 5.2], tgt: [-19.5, 1.6, -2] },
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


/* ============================== 章节（7 章·框架梁钢筋工程情境） ============================== */

CHAPTERS.push({
  title: '钢筋加工与绑扎区组成',
  cam: { pos: [6, 8, 26], tgt: [-2, 3.5, 0] },
  lesson: `<p>框架梁钢筋工程两条作业线：<b>加工线</b>（调直切断机→弯曲机→成品箍筋/弯锚纵筋）与<b>绑扎线</b>（梁底模台架上绑扎骨架）。</p>
<ul><li>梁骨架五件套：<b>下部受力筋 3φ25 + 箍筋 φ8@150 + 架立筋 2φ22 + 节点加密箍 φ8@100 + 垫块/绑扎丝</b></li>
<li>箍筋 135° 弯钩、平直段 ≥10d——弯钩不到位抗震锚固打折</li></ul>
<p>点击部件看名称与功能；「模型标签」一键标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角看加工棚与绑扎台架，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看加工设备', () => { flyTo(VIEW_CAMS['machine-near'].pos, VIEW_CAMS['machine-near'].tgt); setPicked('straightener'); }));
  },
  hud(box) {
    const c = hudCard([
      ['梁断面', 'bm', '250 × 600 mm'],
      ['梁长', 'bl', '3.0 m'],
      ['箍筋', 'st', 'φ8 @150'],
      ['弯钩', 'hk', '135° ≥10d'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '骨架绑扎排序练习',
  cam: { pos: [4, 9, 20], tgt: [0, 5, 0] },
  lesson: `<p>梁骨架绑扎顺序（模内绑扎常规）：<b>穿下部纵筋 → 套箍筋 → 绑架立筋 → 节点加密箍 → 垫块扎丝收口</b>。</p>
<ul><li>箍筋<b>先套后绑</b>：开口侧交错布置，与纵筋垂直贴紧</li>
<li>加密区<b>不得漏绑</b>：节点剪力最大处是抗震第一道防线</li></ul>
<p><span class="hl">排序练习</span>：五步已打乱，按正确顺序点选；错序即时拦截并给原因。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按正确顺序点选绑扎步骤，错序会被拦截。');
    cap.id = 'gjSortCap';
    const steps = el('div', 'gj-steps');
    steps.id = 'gjSortSteps';
    const shuffled = [...state.steps].map((x) => x.key);
    let seed = 20261122;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = t;
    }
    if (shuffled[0] === 'bottom') { const t2 = shuffled[0]; shuffled[0] = shuffled[1]; shuffled[1] = t2; }
    for (const key of shuffled) {
      const st = state.steps.find((x) => x.key === key);
      const b = el('button', 'gj-step', st.name);
      b.type = 'button';
      b.dataset.key = key;
      b.addEventListener('click', () => sortPick(key, b));
      steps.appendChild(b);
    }
    c.append(cap, steps);
    c.appendChild(mkHint('先试试点「⑤ 垫块收口」看拦截效果——再按正确顺序走一遍'));
  },
  enter() {
    applyProgressTo(state.stepIdx);
    refreshSortUI();
  },
  hud(box) {
    const c = hudCard([
      ['绑扎进度', 'pg', '0/5'],
      ['箍筋', 'sy', '未绑'],
      ['加密箍', 'dn', '未绑'],
      ['流程状态', 'st', '进行中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = state.stepIdx + '/' + STEP_ORDER.length;
    c.sy.innerHTML = state.stepIdx >= 2 ? '<span class="ev-good">已绑</span>' : '未绑';
    c.dn.innerHTML = state.stepIdx >= 4 ? '<span class="ev-good">已绑</span>' : '未绑';
    c.st.innerHTML = state.stepIdx >= STEP_ORDER.length ? '<span class="ev-good">全流程正确</span>' : '进行中';
  },
});

CHAPTERS.push({
  title: '箍筋漏绑与骨架散架（分支）',
  cam: { pos: [2, 9.5, 23], tgt: [0, 5, 0] },
  lesson: `<p><b>箍筋</b>承担梁剪力并约束核心混凝土、固定纵筋位置。漏绑或间距过大：剪力无处传递、纵筋失去侧向约束——<span class="hl">骨架散架：箍筋倾倒、架立筋下沉</span>，混凝土浇筑前必须返工。</p>
<p class="hl">分支练习：注入「漏绑箍筋」看散架动画 → 补绑复位恢复成型。</p>
<p>隐蔽验收时箍筋间距是必查项：尺量间距偏差不得超过 ±20mm（常规口径）。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先完成绑扎（第 3 章排序练习），再注入「漏绑箍筋」看散架动画。');
    cap.id = 'gjTiltCap';
    c.append(cap);
    c.appendChild(mkWideBtn('⚠ 注入：漏绑箍筋（散架演示）', () => collapseDemo(), true));
    c.appendChild(mkBtn('↺ 补绑箍筋·复位骨架', () => collapseResetFull()));
    c.appendChild(mkHint('散架动画：箍筋倾倒下沉、架立筋弯曲下垂——这就是无箍约束的形态'));
  },
  hud(box) {
    const c = hudCard([
      ['箍筋漏绑', 'wm', state.stirMissing ? '是' : '否'],
      ['骨架状态', 'tl', state.collapsed ? '散架' : '成型'],
      ['箍筋间距', 'sp', (P.stir) + ' mm'],
      ['告警', 'al', state.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.wm.innerHTML = state.stirMissing ? '<span class="ev-bad">漏绑</span>' : '已绑';
    c.tl.innerHTML = state.collapsed ? '<span class="ev-bad">散架</span>' : '<span class="ev-good">成型</span>';
    c.al.innerHTML = state.alarm ? '<span class="ev-bad">有告警</span>' : '无';
  },
});

CHAPTERS.push({
  title: '箍筋间距与抗剪联动',
  cam: { pos: [1, 7, 14], tgt: [0, 5.5, 0] },
  lesson: `<p><b>箍筋间距三档</b>：100 / 150 / 200mm。抗剪承载力教学近似式 <b>V = 92 + 66×(150/s) kN</b>——箍筋贡献与间距成反比。</p>
<ul><li>s=100mm：V≈191kN，箍筋总数 31 根，用筋量最大</li>
<li>s=150mm：V≈158kN（常规，总数 27 根）</li>
<li>s=200mm：V≈142kN（总数 25 根），抗剪不足时须加大直径而非只放间距</li></ul>
<p>拖动「箍筋间距」滑块看箍筋数量实时增减、用筋量与抗剪读数联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '箍筋间距', min: 10, max: 20, step: 5, value: P.stir, unit: ' (0.1m)', onInput: (v) => { P.stir = v; beamRebuild(); applyProgressTo(state.stepIdx); } }));
    c.appendChild(mkHint('间距从 150→100：箍筋总数 27→31 根，抗剪读数 158→191kN 同步上升'));
  },
  hud(box) {
    const stats = steelStats();
    const c = hudCard([
      ['间距', 'sp', P.stir + ' mm'],
      ['箍筋总数', 'sn', stats.stirN + ' 根'],
      ['用筋量', 'sl', stats.totalLen + ' m'],
      ['抗剪承载力', 'vr', shearReadout() + ' kN'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const stats = steelStats();
    c.sp.textContent = P.stir + ' mm';
    c.sn.textContent = stats.stirN + ' 根';
    c.sl.textContent = stats.totalLen + ' m';
    c.vr.textContent = shearReadout() + ' kN';
  },
});

CHAPTERS.push({
  title: '节点加密与锚固详解',
  cam: { pos: [14, 7, 9], tgt: [11, 5, 0] },
  lesson: `<p><b>节点加密区</b>：梁端 ≥1.5 倍梁高且 ≥500mm 范围内箍筋加密（本页 900mm @100mm）——地震组合下节点剪力最大、纵筋易压屈，加密箍是约束的第一道防线。</p>
<p><b>锚固</b>：下部受力筋伸入支座 ≥12d（带肋）且过柱中线；弯锚时平直段 ≥15d。</p>
<ul><li>加密与 non 加密区交界处第一根箍筋必须定位准确</li>
<li>弯钩 135°：平直段不足=锚固打折=抗震性能打折</li></ul>
<p class="hl">「加密区少一根」是隐蔽验收最常见的返工项——节点是框架抗震的命门。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看加密区特写', () => { flyTo(VIEW_CAMS['dense-near'].pos, VIEW_CAMS['dense-near'].tgt); setPicked('dense'); }));
    c.appendChild(mkBtn('看箍筋特写', () => { flyTo(VIEW_CAMS['stir-near'].pos, VIEW_CAMS['stir-near'].tgt); setPicked('stirrup'); }));
  },
  hud(box) {
    const c = hudCard([
      ['加密区长度', 'dl', '900 mm'],
      ['加密间距', 'ds', '100 mm'],
      ['弯钩角度', 'ha', '135°'],
      ['锚固长度', 'an', '≥12d / 弯锚 ≥15d'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '保护层与质量验收',
  cam: { pos: [-4, 5.5, 9], tgt: [-3, 3.6, 0] },
  lesson: `<p><b>保护层厚度</b>：环境类别定，梁通常 25mm——靠<b>垫块</b>保证，不靠目测。垫块漏放 → 露筋锈蚀 → 承载力退化。</p>
<p><b>隐蔽验收四查</b>：①钢筋规格数量对图纸 ②间距偏差 ±20mm 内 ③绑扎点牢固（跳绑率控制）④垫块到位、保护层合格。</p>
<ul><li>绑扎丝 8 号镀锌线，外露丝头向内弯（防顶破保护层）</li>
<li>浇筑前隐蔽验收必须留影像与签字记录</li></ul>
<p class="hl">「钢筋工程验收通过」才能封模浇筑——这是结构施工里最刚性的前置门。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看垫块扎丝特写', () => { flyTo(VIEW_CAMS['bar-near'].pos, VIEW_CAMS['bar-near'].tgt); setPicked('spacer'); }));
    c.appendChild(mkBtn('看下部纵筋特写', () => { flyTo([-4, 4.4, 3.8], [-3, 3.4, 0]); setPicked('bottom'); }));
  },
  hud(box) {
    const c = hudCard([
      ['保护层', 'cv', '25 mm'],
      ['垫块', 'pd', '底部两排 ×8'],
      ['绑扎丝', 'wt', '8 号镀锌'],
      ['间距偏差', 'dv', '≤ ±20 mm'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [8, 9, 30], tgt: [0, 4, 0] },
  lesson: `<p>钢筋工程安全十条（对应标准「安全生产和环境保护知识」）：</p>
<div class="gj-safe">
<div>加工机械<b>持证操作</b>，先空载试运行</div>
<div>调直机/弯曲机运转时<b>严禁手伸入</b></div>
<div>切断短料<b>用套管夹持</b>，防回弹伤人</div>
<div>钢筋堆放<b>垫平码齐</b>，高度不超限</div>
<div>搬运长钢筋<b>同肩协同</b>，转弯喊号</div>
<div>绑扎台架<b>临边防护</b>，工具随手入袋</div>
<div>扎丝头<b>弯向内侧</b>，防刺伤</div>
<div>高处绑扎<b>系安全带</b>，骨架未固定不上人</div>
<div>成品骨架<b>临时加固</b>防倾倒</div>
<div>浇筑前<b>隐蔽验收合格</b>才能封模</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先通读左侧安全十条，点「开始随堂检测」——答完即时亮分'));
    c.appendChild(mkWideBtn('📝 开始随堂检测（6 题）', () => quizOpen(), true));
    if (quiz.best) c.appendChild(mkWideBtn('查看上次成绩', () => { toast('最好成绩 ' + quiz.best + '/' + QUESTIONS.length + ' 题', 'ok'); }));
  },
  hud(box) {
    const c = hudCard([
      ['检测题数', 'total', QUESTIONS.length + ' 题'],
      ['最好成绩', 'best', quiz.best ? quiz.best + ' / ' + QUESTIONS.length : '—'],
      ['及格线', 'pass', '80 分（答对 5 题）'],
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
      toast('绑扎全流程正确！骨架已成完整受力体系', 'ok', 4200);
    }
    if (btn) btn.classList.add('done');
  } else {
    const w = state.steps.find((x) => x.key === key);
    toast('✗ 顺序错误：' + w.name + ' 不能放在第 ' + (state.stepIdx + 1) + ' 步——「' + expected + '」还没绑', 'warn', 4200);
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
  if (cap) cap.textContent = '绑扎进度 ' + state.stepIdx + '/' + STEP_ORDER.length + '——加密区箍筋不得漏绑。';
}

/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '梁骨架模内绑扎的合理顺序是？', opts: ['穿下筋→套箍筋→绑架立筋→节点加密→垫块收口', '先绑加密箍再穿任何筋', '先放垫块再穿筋', '顺序无所谓'], correct: 0, why: '先穿下部受力筋给箍筋「托底」，再套箍筋、绑架立筋组成骨架，然后加密区补齐，最后垫块扎丝收口（本页第 3 章排序练习）。' },
  { q: '梁端节点加密箍的要求是？', opts: ['加密区 ≥1.5h 且 ≥500mm，间距 100mm 不得漏绑', '全梁统一 200mm 即可', '只在跨中加密', '可有可无'], correct: 0, why: '节点区地震组合剪力最大：加密区长度 ≥1.5 倍梁高且 ≥500mm、间距 100mm——漏绑一根都是隐蔽验收返工项（本页第 6 章特写）。' },
  { q: '箍筋漏绑的最大隐患是？', opts: ['剪力无约束、纵筋失去侧向约束，骨架散架且抗剪不足', '梁重一点', '混凝土省一点', '外观不好看'], correct: 0, why: '箍筋承担剪力并约束核心混凝土、固定纵筋位置——漏绑后剪力传不出去、纵筋压屈，本页第 4 章散架动画就是可视化后果。' },
  { q: '箍筋间距从 150mm 改为 100mm，抗剪承载力（教学式）会？', opts: ['上升（箍筋贡献与间距成反比）', '下降', '不变', '先降后升'], correct: 0, why: '本页教学式 V=92+66×(150/s)：s=100 → ≈191kN、s=150 → ≈158kN——间距加密抗剪上升，但用筋量也上升，需按设计选定。' },
  { q: '保护层厚度靠什么保证？', opts: ['垫块（梁通常 25mm），不靠目测', '把箍筋绑紧一点', '模板涂油', '振捣密实'], correct: 0, why: '垫块把纵筋架空在设计位置：漏放垫块 → 露筋锈蚀 → 承载力退化——本页第 7 章垫块特写即其形态。' },
  { q: '箍筋 135° 弯钩的意义是？', opts: ['抗震锚固与抗滑移（平直段 ≥10d）', '美观', '省料', '方便穿筋'], correct: 0, why: '135° 弯钩+平直段 ≥10d 才能在反复荷载下锚住纵筋不滑脱——弯钩不到位等于抗震构造打折（本页第 2 章弯曲机要点）。' },
];const quiz = { open: false, idx: 0, score: 0, answered: false, best: 0 };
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '绑扎顺序、加密要求、间距与承载力的要点都掌握了。' : '回看第 3/5/6 章，重点复习绑扎顺序与加密区要求。'}</p></div>`;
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
  P.stir = STIR_DEF;
  state.stepIdx = 0;
  state.stirMissing = false;
  state.collapsed = false;
  beamRebuild();
  applyProgressTo(0);
  collapseReset();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：骨架/排序进度复位，箍筋间距恢复 150mm', 'ok');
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
    const key = 'edulab-gjrb-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'stir-near', 'bar-near', 'dense-near', 'machine-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 0) { applyProgressTo(5); }         // 认知章：全骨架可见（部件识别）
    if (i === 1) { applyProgressTo(2); }         // 排序章：下筋+箍筋已绑态
    if (i >= 2) { applyProgressTo(5); }          // 分支章起骨架已完整绑扎
    if (i === 2) { collapseAnimation(); state.stirMissing = true; state.collapsed = true; } // 分支章 ch3：漏绑散架态
    if (i === 3) { P.stir = 10; beamRebuild(); applyProgressTo(5); } // 间距章 ch4：@100 加密态
    if (i === 6) { applyProgressTo(5); }         // 验收章：满绑
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    applyProgressTo(5);
    gotoChapter(0, true);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    applyProgressTo(5);
    gotoChapter(0, true);
  }
  camTween.on = false;
  camera.lookAt(controls.target);
  controls.update();
  window.__gjRebar.ready = true;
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

window.__gjRebar = {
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
  collapseDemo,
  collapseResetFull,
  sortPick,
  setParams: (o) => { Object.assign(P, o); beamRebuild(); applyProgressTo(state.stepIdx); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    const stats = steelStats();
    return {
      chapter: currentCh + 1,
      stir: P.stir,
      stepIdx: state.stepIdx,
      stepsTotal: STEP_ORDER.length,
      stirMissing: state.stirMissing,
      collapsed: state.collapsed,
      stirN: stats.stirN,
      totalLen: stats.totalLen,
      shearKN: shearReadout(),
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
  onResize(); // 首帧按舞台真实宽高对齐画布比例（避免默认 300×150 拉伸）
  floorBuild();
  bedBuild();
  beamRebuild();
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
  window.__gjRebar.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-rebar] boot failed:', err);
}
window.addEventListener('resize', onResize);
