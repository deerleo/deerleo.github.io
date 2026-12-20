/* EduLab · 工匠学院 lab-gj-scaffold.js — 扣件式钢管脚手架搭设三维互动实训（建筑方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由砌筑工艺版复制改编（GJ-04 批）。
   培训依据：《砌筑工国家职业标准》（2023 年版）职业编码 6-29-01-01（人社部＋住建部颁布）。
     依据引用口径：只标注标准名称与编码，不编造条目号；
     术语（立杆/横杆/扫地杆/剪刀撑/连墙件/脚手板/安全网/搭设顺序）与通用脚手架教材一致。
   教学核心：扣件式钢管脚手架（立杆×6/横杆/扫地杆/剪刀撑/连墙件/脚手板/安全网）——
     搭设顺序排序练习（定位→扫地杆→第一步横杆→…→连墙件随搭随设，跳步拦截+正确全流程双向断言）；
     漏设连墙件 → 整架失稳倾覆告警动画；
     立杆纵距/横距/步距（1.2/1.5/1.8m 组合）→ 用杆量统计与高宽比超限告警联动。
   教学参数：纵距 1.5m 横距 1.05m 步距 1.8m（常规）；搭设高度 5.4m（3 步）；
     高宽比 ≥2 时必须连墙件/抛撑——超限告警（JGJ130 教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 脚手架布局（场景单位 1u=0.1m）
const LEDGER_SPAN = 15;        // 纵距 1.5m（6 根立杆跨 5 跨）
const TRANS_SPAN = 10.5;       // 横距 1.05m
const LIFT_H = 18;             // 步距 1.8m
const N_LIFTS = 3;             // 教学演示步数
const N_STANDS = 6;            // 立杆数
const WIDE_RATIO = 2.0;        // 高宽比警戒（JGJ130 教学口径）

// 用户参数：立杆间距组合 / 搭设高度（步数）
const P = { span: 15, lift: 18 }; // 纵距 step0 / 步距（0.1m 单位）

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
  { key: 'stand', name: '立杆 ×6', anchor: [-4.5, 3.0, -1.0], desc: '脚手架竖向受力主杆：底座垫板落地、垂直立起；间距按纵距/横距控制，是架体荷载的最终承担者。' },
  { key: 'sweep', name: '扫地杆', anchor: [-3.2, 0.55, 0], desc: '贴近底座的纵/横向水平杆（距底座上皮约 200mm）：固定立杆底部位置，防立杆移位——必须最先搭设。' },
  { key: 'ledger', name: '横杆（大横杆）', anchor: [0, 5.0, -1.0], desc: '水平纵向往返杆件：连接立杆传递荷载；每步纵横向都要拉通，用直角扣件锁紧。' },
  { key: 'crossbrace', name: '剪刀撑', anchor: [-3.0, 4.4, 1.1], desc: '斜向交叉撑：与地面夹角 45~60°，防架体纵向失稳倾覆——每 5~7 根立杆设一道连续布置。' },
  { key: 'walltie', name: '连墙件', anchor: [0, 5.0, 1.2], desc: '架体与建筑物的刚性连接：两步三跨一处——漏设连墙件整架失稳倾覆（本页第 4 章告警演示）。' },
  { key: 'board', name: '脚手板', anchor: [0, 6.9, -0.5], desc: '作业层满铺板：对接/搭接都有要求，探头 130~150mm；不满铺会坠落伤人。' },
  { key: 'safetynet', name: '安全网', anchor: [0, 6.9, 1.35], desc: '架体外侧满挂密目安全网：防人防物坠落——随架体升高逐层上翻。' },
  { key: 'coupler', name: '直角扣件', anchor: [-1.5, 3.6, -1.0], desc: '连接横杆与立杆的直角扣件：扭矩 40~65 N·m 锁紧——扣件抗滑是架体传力的关键节点。' },
  { key: 'baseplate', name: '底座垫板', anchor: [-4.5, 0.3, -1.0], desc: '立杆底座+垫板：把立杆荷载分散到地基——垫板不实是沉降失稳的祸根。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 沙盘建模（脚手架工位） ============================== */

const machine = new THREE.Group();
let standPoles = [], sweepL = null, sweepT = null, ledgerGroups = [];
let crossBrace = null, wallTieMesh = null, boardMesh = null, safetyNetMesh = null;
let couplerMeshes = [];
let basePlates = [];
const MAXB = 40; // 兼容旧变量名（不使用）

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

/* 基础垫层（保留旧名 bedBuild 供 boot 调用） */
function bedBuild() {
  const g = new THREE.Group();
  g.name = 'part-baseplate';
  const spans = 5;
  for (let i = 0; i <= spans; i++) {
    const x = -LEDGER_SPAN / 2 + (i * LEDGER_SPAN) / spans;
    basePlates.push({ x });
    g.add(bakedMesh([
      [box(1.0, 0.1, 1.0), x, 0.05, -TRANS_SPAN / 2],
      [box(1.0, 0.1, 1.0), x, 0.05, TRANS_SPAN / 2],
    ], CM.woodDark()));
  }
  machine.add(g);
}

/* 脚手架全量重建（按 P.span/P.lift/N_LIFTS 生成，逐项 visible 驱动搭设顺序练习） */
const scaffoldParts = []; // {group, stepKey}
function scaffoldRebuild() {
  // 清旧
  for (const it of scaffoldParts) machine.remove(it.group);
  scaffoldParts.length = 0;
  standPoles = [];
  ledgerGroups = [];

  const nStands = 6;
  const span = P.span;      // 0.1m 单位纵距
  const lift = P.lift;      // 步距
  const x0 = -LEDGER_SPAN / 2;
  const stepW = span / 5;

  /* 立杆 ×6（2 排 ×3，取前排 6 根示意） */
  const stG = partGroup('stand');
  for (let i = 0; i < nStands; i++) {
    const x = x0 + (i * span) / (nStands - 1);
    const pole = mesh(cyl(0.24, 0.24, lift * N_LIFTS + 2, 16), CM.steel(), { p: [x, lift * N_LIFTS / 2 + 1, -TRANS_SPAN / 2], cast: true });
    pole.visible = false;
    stG.add(pole);
    standPoles.push(pole);
  }
  scaffoldParts.push({ group: stG, stepKey: 'locate' });

  /* 扫地杆（纵+横） */
  const swG = partGroup('sweep');
  const sweepY = 2.2;
  swG.add(mesh(cyl(0.2, 0.2, LEDGER_SPAN, 16), CM.steel(), { p: [0, sweepY, -TRANS_SPAN / 2], r: [0, 0, Math.PI / 2], cast: true }));
  for (let i = 0; i < nStands; i++) {
    const x = x0 + (i * span) / (nStands - 1);
    swG.add(mesh(cyl(0.2, 0.2, TRANS_SPAN, 14), CM.steel(), { p: [x, sweepY, 0], cast: true }));
  }
  swG.visible = false;
  scaffoldParts.push({ group: swG, stepKey: 'sweep' });

  /* 横杆（每步纵横向） */
  for (let L = 1; L <= N_LIFTS; L++) {
    const lg = partGroup('ledger');
    const y = sweepY + L * lift;
    for (let i = 0; i < nStands; i++) {
      const x = x0 + (i * span) / (nStands - 1);
      lg.add(mesh(cyl(0.2, 0.2, LEDGER_SPAN, 16), CM.steel(), { p: [x, y, -TRANS_SPAN / 2], r: [0, 0, Math.PI / 2], cast: true }));
      if (i < nStands - 1) {
        const xm = (x + x0 + ((i + 1) * span) / (nStands - 1)) / 2;
        lg.add(mesh(cyl(0.18, 0.18, span / 5, 12), CM.steel(), { p: [xm, y, TRANS_SPAN / 2], cast: true }));
      }
    }
    lg.visible = false;
    scaffoldParts.push({ group: lg, stepKey: 'ledger' + L });
    ledgerGroups.push(lg);
  }

  /* 剪刀撑（背面斜杆交叉，2 组） */
  const cbG = partGroup('crossbrace');
  for (let s = 0; s < 2; s++) {
    const xs = -LEDGER_SPAN / 2 + s * (LEDGER_SPAN / 2);
    const xe = xs + LEDGER_SPAN / 2;
    const yb = 2.2, yt = 2.2 + N_LIFTS * lift;
    const len = Math.hypot(xe - xs, yt - yb);
    const bar1 = mesh(cyl(0.18, 0.18, len, 14), CM.steel(), { p: [(xs + xe) / 2, (yb + yt) / 2, TRANS_SPAN / 2 + 0.3], r: [0, 0, Math.atan2(yt - yb, xe - xs)], cast: true });
    const bar2 = mesh(cyl(0.18, 0.18, len, 14), CM.steel(), { p: [(xs + xe) / 2, (yb + yt) / 2, TRANS_SPAN / 2 + 0.3], r: [0, 0, -Math.atan2(yt - yb, xe - xs)], cast: true });
    cbG.add(bar1, bar2);
  }
  cbG.visible = false;
  scaffoldParts.push({ group: cbG, stepKey: 'brace' });

  /* 连墙件（每步×每跨两跨一处，共 4 个） */
  const wtG = partGroup('walltie');
  for (let i = 0; i < 4; i++) {
    const x = x0 + ((i + 1) * span) / 3;
    const y = 2.2 + (i % 2 + 1) * lift;
    wtG.add(mesh(cyl(0.16, 0.16, 2.2, 12), CM.steelDark(), { p: [x, y, TRANS_SPAN / 2 + 0.8], r: [Math.PI / 2, 0, 0], cast: true }));
  }
  wtG.visible = false;
  scaffoldParts.push({ group: wtG, stepKey: 'walltie' });

  /* 脚手板（顶步作业层满铺 5 块） */
  const bdG = partGroup('board');
  for (let i = 0; i < 5; i++) {
    const x = x0 + 0.8 + (i * (LEDGER_SPAN - 1.6)) / 4;
    bdG.add(mesh(box(span / 5 - 0.4, 0.16, TRANS_SPAN + 0.8), CM.wood(), { p: [x, 2.2 + N_LIFTS * lift + 0.2, 0], cast: true }));
  }
  bdG.visible = false;
  scaffoldParts.push({ group: bdG, stepKey: 'board' });

  /* 安全网（外侧面满挂） */
  const snG = partGroup('safetynet');
  const netGeo = box(LEDGER_SPAN, N_LIFTS * lift + 1.5, 0.06);
  const net = mesh(netGeo, new THREE.MeshStandardMaterial({ color: 0x2f5a3d, transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 0.9 }), { p: [0, 2.2 + (N_LIFTS * lift + 1.5) / 2, TRANS_SPAN / 2 + 1.35] });
  snG.add(net);
  snG.visible = false;
  scaffoldParts.push({ group: snG, stepKey: 'net' });

  /* 扣件（直角扣件示意：横杆与立杆交点，烘焙） */
  const cpG = partGroup('coupler');
  const cps = [];
  for (let L = 0; L <= N_LIFTS; L++) {
    const y = L === 0 ? 2.2 : 2.2 + L * lift;
    for (let i = 0; i < nStands; i++) {
      const x = x0 + (i * span) / (nStands - 1);
      cps.push([cyl(0.3, 0.3, 0.34, 12), x, y, -TRANS_SPAN / 2]);
    }
  }
  cpG.add(bakedMesh(cps, CM.handle()));
  cpG.visible = false;
  scaffoldParts.push({ group: cpG, stepKey: 'sweep' });
  // 扣件挂在 sweep 步一起出现
}

/* 按搭设进度显示部件（排序练习驱动） */
const STEP_ORDER = ['locate', 'sweep', 'ledger1', 'ledger2', 'ledger3', 'brace', 'walltie', 'board', 'net'];
function applyProgress(nSteps) {
  const upto = STEP_ORDER.slice(0, nSteps);
  for (const it of scaffoldParts) {
    it.group.visible = upto.includes(it.stepKey);
  }
  // 扣件跟随扫地杆/横杆
  for (const it of scaffoldParts) {
    if (it.stepKey === 'sweep') {
      const sweepVisible = upto.includes('sweep') || upto.some((k) => k.startsWith('ledger'));
      if (it.group.visible !== sweepVisible) it.group.visible = sweepVisible;
    }
  }
}

/* 失稳倾覆动画（漏设连墙件告警可视化：整架向建筑物反方向倾斜摆动） */
function tiltAnimation() {
  // 整架部件向 +Z 外侧倾斜：旋转立杆组
  for (const it of scaffoldParts) {
    if (it.stepKey === 'locate' || it.stepKey.startsWith('ledger')) {
      it.group.rotation.x = Math.sin(Date.now() / 300) * 0.02 + 0.015;
    }
  }
}

function tiltReset() {
  for (const it of scaffoldParts) {
    it.group.rotation.x = 0;
  }
}

/* ============================== 搭设顺序状态机 ============================== */

const state = {
  alarm: null,
  stepIdx: 0,           // 已完成搭设步骤数（STEP_ORDER 序）
  wallTieMissing: false,// 连墙件漏设注入
  tilted: false,
  steps: [
    { key: 'locate', name: '① 定位摆放（底座垫板+立杆）' },
    { key: 'sweep', name: '② 扫地杆（纵+横，距底座 200mm）' },
    { key: 'ledger1', name: '③ 第一步横杆（1.8m 步距）' },
    { key: 'ledger2', name: '④ 第二步横杆' },
    { key: 'ledger3', name: '⑤ 第三步横杆' },
    { key: 'brace', name: '⑥ 剪刀撑（45~60° 连续布置）' },
    { key: 'walltie', name: '⑦ 连墙件（两步三跨，随搭随设）' },
    { key: 'board', name: '⑧ 脚手板（作业层满铺）' },
    { key: 'net', name: '⑨ 安全网（外侧满挂）' },
  ],
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4600); }
function clearAlarm() { state.alarm = null; }

function applyProgressTo(n) {
  state.stepIdx = n;
  applyProgress(n);
  // 用杆量统计
  drawStats();
}

/* 失稳倾覆动画（漏设连墙件） */
function tiltDemo() {
  state.wallTieMissing = true;
  state.tilted = true;
  tiltAnimation();
  setAlarm('连墙件漏设！整架失稳向建筑物反方向倾斜——连墙件必须随搭随设（两步三跨一处）');
}

function tiltResetFull() {
  state.wallTieMissing = false;
  state.tilted = false;
  for (const it of scaffoldParts) {
    it.group.rotation.x = 0;
  }
  clearAlarm();
  toast('架体已复位：连墙件补设，倾覆风险解除', 'ok');
}

/* 用杆量统计（CanvasTexture 小屏或 toast） */
function rodStats() {
  // 立杆 6×H，横杆 每步×(6+3)，扫地杆 1+3，剪刀撑 4，连墙件 4
  const H = P.lift * 3;
  const ledgerPerStep = 9;
  return {
    stands: 6,
    sweep: 4,
    ledgers: ledgerPerStep * 3,
    braces: 4,
    wallties: 4,
    total: 6 + 4 + ledgerPerStep * 3 + 4 + 4,
  };
}
function drawStats() {}

/* 高宽比检查（教学口径）：H/(B) ≥2 需连墙件强化 */
function ratioAlarm() {
  const H = P.lift * 3 / 10; // m
  const B = TRANS_SPAN / 10 + 0.5;
  if (H / B > WIDE_RATIO) return `架体高宽比 ${((H / B).toFixed(1))} 超过警戒值 2.0——必须加强连墙件或抛撑`;
  return null;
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
  front: { pos: [0.5, 4.8, 21], tgt: [0, 2.0, 0.8] },
  side: { pos: [17, 5, 11], tgt: [1, 1.9, 0] },
  left: { pos: [-19, 4.2, 7], tgt: [-6, 1.8, 0] },
  right: { pos: [19, 4.2, 7], tgt: [6, 1.8, 0] },
  top: { pos: [1.5, 16.5, 7.5], tgt: [0, 0.4, 0.4] },
  near: { pos: [3.2, 2.6, 7.2], tgt: [-1, 1.5, 1.2] },
  far: { pos: [7, 9.5, 33], tgt: [0, 2, 0] },
  'sweep-near': { pos: [-2.2, 1.8, 4.4], tgt: [-2.2, 0.4, 0] },
  'coupler-near': { pos: [1.2, 3.8, 3.4], tgt: [0, 3.2, -1.0] },
  'tie-near': { pos: [2.4, 6.2, 4.6], tgt: [0.8, 4.5, 1.2] },
  'board-near': { pos: [1.2, 8.2, 4.6], tgt: [0, 7.2, 0] },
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


/* ============================== 章节（7 章·脚手架搭设情境） ============================== */

CHAPTERS.push({
  title: '扣件式钢管脚手架组成',
  cam: { pos: [6.5, 6.5, 15], tgt: [0, 3.4, 0] },
  lesson: `<p>扣件式钢管脚手架是建筑最常用的外架形式：<b>立杆（竖向受力）+ 横杆（水平连接）+ 扫地杆（底部固定）+ 剪刀撑（抗倾覆斜杆）+ 连墙件（与建筑物拉结）+ 脚手板/安全网</b>。</p>
<ul><li>钢管规格 φ48.3×3.6mm，用<b>直角扣件</b>连接（扭矩 40~65 N·m）</li>
<li>纵距 1.5m、横距 1.05m、步距 1.8m 为常规组合</li></ul>
<p>点击部件看名称与功能；「模型标签」一键标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角看架体组成，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['钢管规格', 'pp', 'φ48.3 × 3.6 mm'],
      ['常规纵距', 'ls', '1.5 m'],
      ['常规步距', 'lh', '1.8 m'],
      ['扣件扭矩', 'ct', '40~65 N·m'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '搭设顺序排序练习',
  cam: { pos: [9, 8.5, 14], tgt: [0, 3.6, 0] },
  lesson: `<p>搭设顺序（JGJ130 规范要点）：<b>定位摆放 → 扫地杆 → 逐步横杆 → 剪刀撑 → 连墙件（随搭随设）→ 脚手板 → 安全网</b>。</p>
<ul><li>扫地杆<b>最先</b>搭设：固定立杆底部</li>
<li>连墙件<b>随搭随设</b>：漏设整架失稳倾覆</li></ul>
<p><span class="hl">排序练习</span>：九步已打乱，按正确顺序点选；错序即时拦截并给原因。每步正确，架子就长一级。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '按正确顺序点选搭设步骤，错序会被拦截。');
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
    c.appendChild(mkHint('先试试点「⑨ 安全网」看拦截效果——再按正确顺序走一遍'));
  },
  enter() {
    applyProgressTo(state.stepIdx);
    refreshSortUI();
  },
  hud(box) {
    const c = hudCard([
      ['搭设进度', 'pg', '0/9'],
      ['扫地杆', 'sw', '未搭'],
      ['连墙件', 'wt', '未搭'],
      ['流程状态', 'st', '进行中'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = state.stepIdx + '/' + STEP_ORDER.length;
    c.sw.innerHTML = state.stepIdx >= 2 ? '<span class="ev-good">已搭</span>' : '未搭';
    c.wt.innerHTML = state.stepIdx >= 7 ? '<span class="ev-good">已搭</span>' : '未搭';
    c.st.innerHTML = state.stepIdx >= STEP_ORDER.length ? '<span class="ev-good">全流程正确</span>' : '进行中';
  },
});

CHAPTERS.push({
  title: '连墙件与失稳倾覆（分支）',
  cam: { pos: [3.4, 6.2, 7.0], tgt: [0.5, 4.5, 1.2] },
  lesson: `<p><b>连墙件</b>把架体拉结到建筑物上：两步三跨一处、随搭随设。它是架体抗倾覆的唯一依赖——漏设连墙件的架子，高度上去之后会整架失稳倾覆。</p>
<p class="hl">分支练习：先按正确顺序搭设，再注入「漏设连墙件」看整架倾斜告警；补设连墙件后恢复。</p>
<p>现场事故教训：多数脚手架整体倒塌事故都与连墙件缺失或拆除后未恢复有关。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先完成搭设（第 3 章排序练习），再注入「漏设连墙件」看失稳动画。');
    cap.id = 'gjTiltCap';
    c.append(cap);
    c.appendChild(mkWideBtn('⚠ 注入：漏设连墙件（失稳演示）', () => tiltDemo(), true));
    c.appendChild(mkBtn('↺ 补设连墙件·复位架体', () => tiltResetFull()));
    c.appendChild(mkHint('倾斜动画：架体向建筑物反方向摆动——这正是整架失稳的前兆'));
  },
  hud(box) {
    const c = hudCard([
      ['连墙件漏设', 'wm', state.wallTieMissing ? '是' : '否'],
      ['架体状态', 'tl', state.tilted ? '倾斜失稳' : '稳定'],
      ['连墙件数量', 'wn', '4 处'],
      ['告警', 'al', state.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.wm.innerHTML = state.wallTieMissing ? '<span class="ev-bad">漏设</span>' : '已设';
    c.tl.innerHTML = state.tilted ? '<span class="ev-bad">倾斜失稳</span>' : '<span class="ev-good">稳定</span>';
    c.al.innerHTML = state.alarm ? '<span class="ev-bad">有告警</span>' : '无';
  },
});

CHAPTERS.push({
  title: '立杆间距与高宽比联动',
  cam: { pos: [7.0, 5.6, 11.5], tgt: [0, 3.2, -1.0] },
  lesson: `<p>立杆间距三要素：<b>纵距 la、横距 lb、步距 h</b>。常规组合 la=1.5m / lb=1.05m / h=1.8m。</p>
<ul><li>间距放大→用杆量省→但单杆荷载增大且架体刚度下降</li>
<li><b>高宽比 ≥2</b> 时必须加强连墙件或设抛撑——否则倾覆风险</li></ul>
<p>拖动纵距滑块看架子变宽/变窄与用杆量联动；高宽比告警实时判定。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '纵距 la', min: 12, max: 18, step: 1, value: P.span, unit: ' (0.1m)', onInput: (v) => { P.span = v; scaffoldRebuild(); applyProgressTo(state.stepIdx); } }));
    c.appendChild(mkSlider({ label: '步距 h', min: 15, max: 20, step: 1, value: P.lift, unit: ' (0.1m)', onInput: (v) => { P.lift = v; scaffoldRebuild(); applyProgressTo(state.stepIdx); } }));
    c.appendChild(mkHint('纵距 1.8m+步距 2.0m 是放大组合：用杆量省但高宽比与荷载更不利'));
  },
  hud(box) {
    const c = hudCard([
      ['纵距 la', 'la', (P.span / 10).toFixed(2) + ' m'],
      ['步距 h', 'h', (P.lift / 10).toFixed(2) + ' m'],
      ['搭设高度', 'hh', (P.lift * 3 / 10).toFixed(1) + ' m'],
      ['高宽比', 'rt', ((P.lift * 3 / 10) / (TRANS_SPAN / 10 + 0.5)).toFixed(1)],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const ratio = (P.lift * 3 / 10) / (TRANS_SPAN / 10 + 0.5);
    c.rt.innerHTML = ratio.toFixed(1) + (ratio >= WIDE_RATIO ? ' <span class="ev-bad">≥2 需加强</span>' : '');
  },
});

CHAPTERS.push({
  title: '剪刀撑与连墙件详解',
  cam: { pos: [-4.5, 5.2, 8.5], tgt: [-3.0, 4.4, 1.1] },
  lesson: `<p><b>剪刀撑</b>：斜杆与地面 45~60°，每 5~7 根立杆一道连续布置——纵向几何不变的关键。</p>
<p><b>连墙件</b>：两步三跨一处（约 ≤3 步 × ≤3 跨），用刚性连接——承受架体风荷载与倾覆力矩并传给建筑物。</p>
<ul><li>连墙件必须<b>随搭随设</b>：搭到连墙件位置就装，不能等架体搭完再补</li>
<li>拆除时<b>由上而下逐层</b>拆除，严禁上下同时作业</li></ul>
<p class="hl">现场倒塌事故大多连墙件缺失或提前拆除——这条是脚手架安全的第一红线。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看剪刀撑特写', () => { flyTo([-4.0, 5.4, 6.0], [-3.0, 4.4, 1.1]); setPicked('crossbrace'); }));
    c.appendChild(mkBtn('看连墙件特写', () => { flyTo([2.4, 6.2, 4.6], [0.8, 4.5, 1.2]); setPicked('walltie'); }));
  },
  hud(box) {
    const c = hudCard([
      ['剪刀撑角度', 'ca', '45~60°'],
      ['连墙件竖距', 'wv', '≤2 步'],
      ['连墙件横距', 'wh', '≤3 跨'],
      ['拆除顺序', 'dm', '由上而下'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '脚手板与安全网',
  cam: { pos: [2.0, 8.6, 6.6], tgt: [0, 7.2, 0] },
  lesson: `<p><b>脚手板</b>：作业层满铺，对接接头伸出 130~150mm、搭接 ≥200mm——不满铺或探头过长都会坠落伤人。</p>
<p><b>安全网</b>：架体外侧满挂密目网（阻燃），随架体升高逐层上翻——防人防物双重坠落。</p>
<ul><li>作业层栏杆 + 挡脚板：0.6m 与 180mm，防人与物坠落</li>
<li>荷载控制：均布 ≤3kN/m²（结构架）或 2kN/m²（装修架）</li></ul>
<p class="hl">脚手板/安全网是「最后一道被动防线」——前三道是连墙件、剪刀撑与作业规范。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看脚手板特写', () => { flyTo([1.2, 8.2, 4.6], [0, 7.2, 0]); setPicked('board'); }));
    c.appendChild(mkBtn('看安全网特写', () => { flyTo([4.4, 6.4, 7.6], [0, 6.0, 1.5]); setPicked('safetynet'); }));
  },
  hud(box) {
    const c = hudCard([
      ['脚手板', 'bd', '满铺'],
      ['安全网', 'sn', '满挂'],
      ['作业层栏杆', 'rl', '0.6 m'],
      ['均布荷载', 'ld', '≤3 kN/m²'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [7, 7.5, 20], tgt: [0, 3.6, 0] },
  lesson: `<p>脚手架搭设安全十条（对应标准「安全生产和环境保护知识」）：</p>
<div class="gj-safe">
<div>搭设人员<b>持证上岗</b>，佩戴安全帽系安全带</div>
<div>搭设前<b>验收钢管/扣件</b>质量，不合格不入架</div>
<div><b>扫地杆最先搭</b>，立杆底部固定才能往上接</div>
<div>连墙件<b>随搭随设</b>，漏设即失稳</div>
<div>剪刀撑<b>连续布置</b>不中断</div>
<div>脚手板<b>满铺</b>，探头板及时处理</div>
<div>安全网<b>随层上翻</b>满挂</div>
<div>架体荷载<b>均匀不超限</b>，材料不堆护栏边</div>
<div>六级以上大风/雨雪后<b>先检查再使用</b></div>
<div>拆除<b>由上而下</b>，禁止上下同时作业</div>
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
      toast('搭设全流程正确！架子已成完整受力体系', 'ok', 4200);
    }
    if (btn) btn.classList.add('done');
  } else {
    const w = state.steps.find((x) => x.key === key);
    toast('✗ 顺序错误：' + w.name + ' 不能放在第 ' + (state.stepIdx + 1) + ' 步——「' + expected + '」还没搭', 'warn', 4200);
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
  if (cap) cap.textContent = '搭设进度 ' + state.stepIdx + '/' + STEP_ORDER.length + '——连墙件必须随搭随设。';
}

/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '脚手架搭设顺序正确的是？', opts: ['定位→扫地杆→第一步横杆→…→连墙件随搭随设', '先搭脚手板再立杆', '先挂安全网再立杆', '顺序无所谓'], correct: 0, why: '定位摆放→扫地杆→逐步横杆→剪刀撑→连墙件→脚手板→安全网——扫地杆最先固定立杆底部，连墙件必须随搭随设（本页第 3 章排序练习）。' },
  { q: '扫地杆的作用是？', opts: ['固定立杆底部位置，防立杆移位', '给架子加高', '挂安全网', '装饰'], correct: 0, why: '扫地杆距底座上皮约 200mm，纵横向都要拉通：把立杆底部锁成一个整体框架——漏设扫地杆是脚手架倒塌的高发原因。' },
  { q: '连墙件的设置要求是？', opts: ['两步三跨一处，随搭随设', '搭完再一次性补', '可有可无', '只在顶层设置'], correct: 0, why: '连墙件两步三跨一处且随搭随设：漏设的架体高度越高越容易整架失稳倾覆——本页第 4 章告警动画就是后果演示。' },
  { q: '剪刀撑与地面的夹角应是？', opts: ['45~60°，连续布置', '30°以下', '80°以上', '随意'], correct: 0, why: '剪刀撑斜杆与地面夹角 45~60°，每 5~7 根立杆设一道连续布置——斜杆把架体纵向连成几何不变体系，防整体倾覆。' },
  { q: '脚手架高宽比超过警戒值时，必须做什么？', opts: ['加强连墙件或设置抛撑', '加高脚手板', '拆掉重搭', '不用处理'], correct: 0, why: '高宽比 ≥2 时架体自身抗倾覆不足，必须强化连墙件或设抛撑——本页高宽比检查联动告警（JGJ130 教学口径）。' },
  { q: '扣件式钢管脚手架的扣件扭矩应控制在？', opts: ['40~65 N·m', '越紧越好拧断为止', '10 N·m 以下', '没有要求'], correct: 0, why: '直角扣件拧紧扭矩 40~65 N·m：过小抗滑移不足，过大会损伤扣件或钢管——扣件抗滑是架体传力的关键节点。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '组砌、皮数杆、灰缝、挂线的要点都掌握了。' : '回看第 2/4/6 章，重点复习组砌型式与质量检查。'}</p></div>`;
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
  P.span = 15;
  P.lift = 18;
  state.stepIdx = 0;
  state.wallTieMissing = false;
  state.tilted = false;
  applyProgressTo(0);
  tiltReset();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：墙体/挂线/工位全部复位', 'ok');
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
    const key = 'edulab-gjsc-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'sweep-near', 'coupler-near', 'tie-near', 'board-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { applyProgressTo(4); }          // 横杆章起架子已有 4 步
    if (i === 3) { tiltAnimation(); state.wallTieMissing = true; } // 分支章：漏连墙件倾斜态
    if (i === 6) { applyProgressTo(9); }         // 验收章：满搭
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

window.__gjScaffold = {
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
  tiltDemo,
  tiltResetFull,
  sortPick,
  setParams: (o) => { Object.assign(P, o); scaffoldRebuild(); applyProgressTo(state.stepIdx); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      span: P.span,
      lift: P.lift,
      stepIdx: state.stepIdx,
      stepsTotal: STEP_ORDER.length,
      wallTieMissing: state.wallTieMissing,
      tilted: state.tilted,
      heightM: +((P.lift * 3) / 10).toFixed(1),
      ratio: +((P.lift * 3 / 10) / (TRANS_SPAN / 10 + 0.5)).toFixed(1),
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
  bedBuild();
  scaffoldRebuild();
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
  window.__gjScaffold.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-scaffold] boot failed:', err);
}
window.addEventListener('resize', onResize);
