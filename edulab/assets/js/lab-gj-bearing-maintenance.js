/* EduLab · 工匠学院 lab-gj-bearing-maintenance.js — 轴承安装与维护实训（制造业·装配钳工，GJ-36）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由减速器装配版复制改编（GJ-05 批）。
   培训依据：《装配钳工国家职业技能标准》（2009 年修订）职业编码 6-31-01-02（人社部颁布）。
     页面只标标准名与职业编码、不落具体条目号；术语（深沟球轴承/角接触轴承/圆锥滚子轴承/
     感应加热/热装/游隙/预紧/敲击冷装）与职业通用教材一致。
   教学核心：轴承感应加热安装——温度滑块（80~110℃）→ 热膨胀读数与轴承红热色联动 →
     热装动画顺畅装入；冷装（<80℃）分支 → 敲击伤轴承告警+游隙劣化（双向）；装配后
     游隙检测（千分表）读数联动。装配工序六步排序（清洗→检查→加热→热装→定位→检测）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 轴承装配基准（教学口径，mm/℃）
const SPEC = {
  boreDia: 50,             // 轴承内径（内圈孔）mm
  clrBase: 0.15,           // 新轴承径向游隙基准 mm
  heatMin: 80,             // 热装最低温度 ℃（低于此值=冷装）
  heatMax: 110,            // 感应加热上限 ℃（超 120℃ 回火软化）
  steelExp: 0.0000115,     // 轴承钢线膨胀系数 1/℃
};

// 安装工序排序练习：正确顺序即数组顺序（工序推进=爆炸图逐步合拢）
const SORT_STEPS = [
  { key: 'clean',  name: '① 零件清洗检查', reason: '未清洗检查就加热，磕碰毛刺与杂质会被压入滚道——先清洗检查' },
  { key: 'heat',   name: '② 感应加热（80~110℃）', reason: '未加热就装配=冷装硬敲，滚道会打出压痕——先加热膨胀' },
  { key: 'mount',  name: '③ 热套装入轴颈', reason: '轴承未加热膨胀，内孔装不进轴颈——先加热后套装' },
  { key: 'seat',   name: '④ 贴紧轴肩定位', reason: '热装后未贴紧轴肩，冷却收缩会窜动——先定位贴紧' },
  { key: 'check',  name: '⑤ 游隙检测（千分表）', reason: '定位未完成无法测游隙——先定位再检测' },
  { key: 'lube',   name: '⑥ 润滑脂封装', reason: '游隙未检测合格就封装，不合格品会流到运转工序——先检测后润滑' },
];

// 用户参数（跨章共享；重置复位）
const P = { temp: 95, force: 12 }; // 感应加热温度 ℃ / 冷装冲击力 kN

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 装配台。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x131920, 48, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(14, 11, 15);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.4;
  controls.maxDistance = 90;
  controls.target.set(0, 6.5, 0);

  const hemi = new THREE.HemisphereLight(0xe0eaf2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -28; keyLight.shadow.camera.right = 28;
  keyLight.shadow.camera.top = 26; keyLight.shadow.camera.bottom = -26;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 90;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
  scene.add(fill);
  const topl = new THREE.PointLight(0xe8f1fa, 60, 50, 2);
  topl.position.set(0, 18, 8);
  scene.add(topl);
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
  const win2 = win.clone();
  win2.position.set(-22, 9, -14); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  cast: () => new THREE.MeshPhysicalMaterial({ color: 0x6f8a7c, roughness: 0.6, metalness: 0.15, clearcoat: 0.3, clearcoatRoughness: 0.35, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), // 箱体铸件（剖视 ghost，减淡便于读内部）
  castHi: () => new THREE.MeshPhysicalMaterial({ color: 0x7c9a8c, roughness: 0.5, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.28, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  steel: () => stdMat(0xb9bfc6, 0.3, 0.85),
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),
  pinion: () => stdMat(0xc7a24e, 0.34, 0.7),   // 主动齿轮（合金钢发黄）
  gearBig: () => stdMat(0x3e5a72, 0.5, 0.55),  // 从动齿轮（暗蓝降饱和）
  bearing: () => stdMat(0x9aa2ab, 0.28, 0.88),
  rubberSeal: () => stdMat(0x2c3238, 0.85, 0.05),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),   // 油标/放油塞黄铜件
  bench: () => stdMat(0x51575e, 0.72, 0.25),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  wood: () => stdMat(0x8a6a44, 0.7, 0.05),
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

/* 部件注册表（点选识别 + 标签） */
const PARTS = [
  { key: 'box', name: '轴承座底座', anchor: [-6.4, 3.6, 4.6], desc: '剖分式轴承座底座（铸铁）：承载两个轴系组件；装配第一步底座就位找正调平（装配基准）。' },
  { key: 'cover', name: '轴承座上盖', anchor: [3.2, 11.6, 3.4], desc: '剖分式轴承座上盖：合盖前确认轴承已热装定位，结合面垫调整垫片控制游隙——压紧后螺栓对角紧固。' },
  { key: 'pinion', name: '传动小齿轮', anchor: [-3, 8.2, 0], desc: '高速轴齿轮，与轴用平键连接；轴组装配时与轴承同时清洗检查。' },
  { key: 'gear', name: '传动大齿轮', anchor: [3, 8.2, 0], desc: '低速轴齿轮，装轴前复测孔径与键槽；与轴承同批清洗检查。' },
  { key: 'inshaft', name: '输入轴（高速轴）', anchor: [-3, 7.6, 3.4], desc: '两端轴颈装滚动轴承；装配前先复核轴颈尺寸、表面无磕碰锈蚀。' },
  { key: 'outshaft', name: '输出轴（低速轴）', anchor: [3, 7.6, 3.4], desc: '低速轴，承受输出扭矩；轴肩定位轴承内圈——热装后必须贴紧轴肩。' },
  { key: 'bearing', name: '滚动轴承 ×4（深沟球）', anchor: [-3, 8.4, 3.6], desc: '深沟球轴承 φ50：内圈热套装轴颈、外圈装入座孔。装配后千分表测游隙——冷装硬敲会压伤滚道。' },
  { key: 'endcover', name: '轴承端盖 ×4', anchor: [-3, 7.6, 4.8], desc: '压住轴承外圈并封座孔，兼轴向定位与密封；穿螺栓对角均匀紧固。' },
  { key: 'bolt', name: '压盖螺栓组', anchor: [0, 8.1, 5.0], desc: '轴承座上盖压紧螺栓：按对角顺序分 2~3 次均匀紧固，防端盖变形卡滞轴承外圈；防松措施不可省。' },
  { key: 'oilgauge', name: '润滑脂杯', anchor: [6.4, 3.4, 5.3], desc: '轴承润滑脂补给杯：按牌号定量补充——过多运转发热、过少干磨。' },
  { key: 'plug', name: '放油塞', anchor: [0, 1.4, 5.3], desc: '座底放油孔螺塞，清洗换油时旋开；密封垫圈损坏须更换。' },
  { key: 'wrench', name: '活动扳手', anchor: [12.6, 2.6, 2.2], desc: '压盖螺栓通用紧固工具；成品紧固建议用扭力扳手把预紧力矩打到工艺值。' },
  { key: 'feeler', name: '塞尺', anchor: [14.4, 2.35, -1.6], desc: '薄片组合量具：可粗测轴承径向自由游隙与结合面间隙。' },
  { key: 'dial', name: '千分表', anchor: [15.8, 3.3, 1.4], desc: '打表法测装配后径向游隙：表头抵轴颈、抬动轴读数差即游隙。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 沙盘建模 ============================== */

const machine = new THREE.Group();  // 地台/工作台（不参与爆炸）
const rig = new THREE.Group();      // 轴承座装配台本体（参与爆炸/装配）
const SPLIT_Y = 7.55;               // 分箱面高度（轴心线）
const A0 = 6;                       // 名义中心距（单位；120mm×5 倍教学放大）
const K_MM = 0.05;                  // 参数毫米 → 场景单位（5 倍教学放大）
let spinIn, spinOut;                // 轴系旋转组（输入/输出）
let bearingMeshes = [];             // 4 个轴承
let heaterMesh = null;              // 感应加热器（套在轴承外）
let bearingState = [];              // {side: 'L'|'R', shaft: 'in'|'out', pressed: bool, seatZ}
let coverGroup, boltGroup, oilGroup, plugGroup;
const EXPLODE = [];                 // {obj, base, dir}
let explodeK = 1, explodeTarget = 1;

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}
function registerExplode(obj, dir) {
  EXPLODE.push({ obj, base: obj.position.clone(), dir: new THREE.Vector3(...dir) });
}

/* 地面 + 装配平台 */
function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(52, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -5; i <= 5; i++) {
    lines.push([box(0.04, 0.01, 22), i * 2.8, 0.02, 2]);
    lines.push([box(30, 0.01, 0.04), 0, 0.02, i * 2.2 + 2]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.32 }));
  scene.add(groundDisc, groundDisc.userData.grid);
}
function benchBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(box(26, 1.2, 13), CM.bench(), { p: [2, 0.6, 0], cast: true, recv: true }));
  g.add(bakedMesh([
    [box(26.2, 0.14, 13.2), 2, 1.26, 0],
    [box(0.12, 1.2, 0.12), -10.4, 0.6, 5.8],
    [box(0.12, 1.2, 0.12), 14.4, 0.6, 5.8],
    [box(0.12, 1.2, 0.12), -10.4, 0.6, -5.8],
    [box(0.12, 1.2, 0.12), 14.4, 0.6, -5.8],
  ], CM.steelDark()));
  machine.add(g);
}

/* 箱体（下箱座，剖视 ghost：四面墙+底+法兰） */
function boxBuild() {
  const g = partGroup(rig, 'box');
  const H = 7.2, W = 15.2, D = 10.4, t = 0.6;
  const mats = CM.cast();
  const walls = [
    [box(W, t, D), 0, t / 2, 0],                       // 底
    [box(W, H - t, t), 0, (H + t) / 2, (D - t) / 2],   // 前墙
    [box(W, H - t, t), 0, (H + t) / 2, -(D - t) / 2],  // 后墙
    [box(t, H - t, D - 2 * t), -(W - t) / 2, (H + t) / 2, 0],
    [box(t, H - t, D - 2 * t), (W - t) / 2, (H + t) / 2, 0],
    // 结合面法兰沿
    [box(W, 0.7, D), 0, H + 0.35, 0],
  ];
  // 轴承座半圆凸台（下箱）：4 个半圆环座
  for (const sx of [-A0 / 2, A0 / 2]) {
    for (const sz of [-3.6, 3.6]) {
      walls.push([new THREE.CylinderGeometry(1.25, 1.25, 0.9, 24, 1, false), sx, H + 0.35, sz, Math.PI / 2, 0, 0]);
    }
  }
  g.add(bakedMesh(walls, mats));
  g.add(bakedMesh([
    [box(W - 0.4, 0.06, 0.06), 0, H + 0.71, D / 2 - 0.06],
    [box(W - 0.4, 0.06, 0.06), 0, H + 0.71, -D / 2 + 0.06],
    [box(0.06, 0.06, D - 0.4), -W / 2 + 0.06, H + 0.71, 0],
    [box(0.06, 0.06, D - 0.4), W / 2 - 0.06, H + 0.71, 0],
  ], CM.castHi()));
  registerExplode(g, [0, 0, 0]);
}

/* 箱盖（上箱盖，剖视 ghost：拱顶+轴承座凸台+检查孔） */
function coverBuild() {
  coverGroup = partGroup(rig, 'cover');
  const W = 15.2, D = 10.4;
  const items = [
    // 顶板（拱顶简化为斜面板两块）+ 法兰沿
    [box(W, 0.6, D), 0, SPLIT_Y + 3.6, 0],
    [box(W, 0.7, D), 0, SPLIT_Y + 0.35, 0],
    // 前后低墙
    [box(W, 2.2, 0.6), 0, SPLIT_Y + 1.8, (D - 0.6) / 2],
    [box(W, 2.2, 0.6), 0, SPLIT_Y + 1.8, -(D - 0.6) / 2],
    [box(0.6, 2.2, D - 1.2), -(W - 0.6) / 2, SPLIT_Y + 1.8, 0],
    [box(0.6, 2.2, D - 1.2), (W - 0.6) / 2, SPLIT_Y + 1.8, 0],
  ];
  for (const sx of [-A0 / 2, A0 / 2]) {
    for (const sz of [-3.6, 3.6]) {
      items.push([new THREE.CylinderGeometry(1.15, 1.15, 1.4, 24), sx, SPLIT_Y + 1.4, sz, Math.PI / 2, 0, 0]);
    }
  }
  coverGroup.add(bakedMesh(items, CM.cast()));
  // 检查孔盖（小凸 box）
  coverGroup.add(mesh(box(3.2, 0.3, 2.6), CM.castHi(), { p: [-1.5, SPLIT_Y + 4.0, 1.2] }));
  registerExplode(coverGroup, [0, 6, 0]);
}

/* 齿轮对（渐开线示意：盘体+轮缘齿块烘焙合并，轴孔穿轴；模数教学口径 m=2.4，5 倍放大） */
function gearMesh(r, teeth, width, mat, hubR) {
  const g = new THREE.Group();
  const disc = mesh(cyl(r - 0.12, r - 0.12, width * 0.6, 48), mat, { r: [Math.PI / 2, 0, 0] });
  const web = mesh(cyl(Math.max(0.2, r - 0.3), Math.max(0.2, r - 0.3), width * 0.24, 48), mat, { r: [Math.PI / 2, 0, 0] });
  const hub = mesh(cyl(hubR, hubR, width * 1.1, 28), CM.steelDark(), { r: [Math.PI / 2, 0, 0] });
  const bore = mesh(cyl(hubR - 0.12, hubR - 0.12, width * 1.2, 20), CM.steelDark(), { r: [Math.PI / 2, 0, 0] });
  g.add(disc, web, hub, bore);
  const teethArr = [];
  const tw = Math.max(0.12, (Math.PI * 2 * r / teeth) * 0.45), th = 0.16;
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    teethArr.push([box(tw, width * 0.9, th), Math.cos(a) * (r - 0.05), 0, Math.sin(a) * (r - 0.05), 0, -a, 0]);
  }
  const tg = bakedMesh(teethArr, mat);
  g.add(tg);
  return g;
}

/* 轴系（输入/输出）：轴+平键+齿轮+旋转组 */
function shaftBuild() {
  // 输入轴组
  spinIn = new THREE.Group();
  const gIn = partGroup(spinIn, 'inshaft');
  gIn.add(mesh(cyl(0.55, 0.55, 9.6, 28), CM.steel(), { r: [Math.PI / 2, 0, 0], cast: true }));
  gIn.add(mesh(cyl(0.68, 0.68, 0.5, 28), CM.steel(), { p: [0, 0, 1.05], r: [Math.PI / 2, 0, 0] })); // 轴肩
  gIn.add(mesh(box(0.16, 0.16, 1.5), CM.steelDark(), { p: [0.34, 0, 0] })); // 平键
  const pinion = gearMesh(1.2, SPEC.z1, 1.4, CM.pinion(), 0.72);
  const pinionWrap = new THREE.Group();
  pinionWrap.name = 'part-pinion';
  pinionWrap.add(pinion);
  spinIn.add(pinionWrap);
  spinIn.position.set(-A0 / 2, SPLIT_Y, 0);
  spinIn.name = 'spin-in';
  rig.add(spinIn);
  registerExplode(spinIn, [0, 0, -9]);
  const pIn = { obj: pinionWrap, base: new THREE.Vector3(0, 0, 0), dir: new THREE.Vector3(0, 0, 4.5) };
  EXPLODE.push(pIn);

  // 输出轴组
  spinOut = new THREE.Group();
  const gOut = partGroup(spinOut, 'outshaft');
  gOut.add(mesh(cyl(0.78, 0.78, 9.6, 32), CM.steel(), { r: [Math.PI / 2, 0, 0], cast: true }));
  gOut.add(mesh(cyl(0.95, 0.95, 0.6, 32), CM.steel(), { p: [0, 0, 1.3], r: [Math.PI / 2, 0, 0] }));
  gOut.add(mesh(box(0.2, 0.2, 1.6), CM.steelDark(), { p: [0.46, 0, 0] }));
  const gearB = gearMesh(4.8, SPEC.z2, 1.4, CM.gearBig(), 0.95);
  const gearWrap = new THREE.Group();
  gearWrap.name = 'part-gear';
  gearWrap.add(gearB);
  spinOut.add(gearWrap);
  spinOut.position.set(A0 / 2, SPLIT_Y, 0);
  spinOut.name = 'spin-out';
  rig.add(spinOut);
  registerExplode(spinOut, [0, 0, -9]);
  const pOut = { obj: gearWrap, base: new THREE.Vector3(0, 0, 0), dir: new THREE.Vector3(0, 0, 4.5) };
  EXPLODE.push(pOut);
}

/* 轴承 ×4 + 端盖 ×4 */
function bearingBuild() {
  const defs = [
    { shaft: 'in', side: 'L', x: -A0 / 2, z: -3.6 },
    { shaft: 'in', side: 'R', x: -A0 / 2, z: 3.6 },
    { shaft: 'out', side: 'L', x: A0 / 2, z: -3.6 },
    { shaft: 'out', side: 'R', x: A0 / 2, z: 3.6 },
  ];
  for (const d of defs) {
    const rIn = d.shaft === 'in' ? 0.56 : 0.79;
    const rOut = d.shaft === 'in' ? 0.95 : 1.15;
    const b = new THREE.Group();
    b.name = 'part-bearing';
    b.add(mesh(cyl(rOut, rOut, 0.7, 36, true), CM.bearing(), { r: [Math.PI / 2, 0, 0] }));
    b.add(mesh(cyl(rIn + 0.06, rIn + 0.06, 0.72, 30, true), CM.steelDark(), { r: [Math.PI / 2, 0, 0] }));
    // 保持架铆点
    const dots = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      dots.push([new THREE.SphereGeometry(0.09, 8, 6), Math.cos(a) * ((rIn + rOut) / 2), 0, Math.sin(a) * ((rIn + rOut) / 2)]);
    }
    b.add(bakedMesh(dots, CM.steelDark()));
    b.position.set(d.x, SPLIT_Y, d.z);
    rig.add(b);
    bearingMeshes.push(b);
    bearingState.push({ ...d, seatZ: d.z, pressed: false, offZ: d.side === 'L' ? -2.6 : 2.6 });
    registerExplode(b, [0, 0, (d.side === 'L' ? -1 : 1) * 2.6]);
    // 端盖
    const er = d.shaft === 'in' ? 1.05 : 1.3;
    const ec = new THREE.Group();
    ec.name = 'part-endcover';
    ec.add(mesh(cyl(er, er, 0.34, 36), CM.steelDark(), { r: [Math.PI / 2, 0, 0] }));
    ec.add(mesh(cyl(er - 0.72, er - 0.72, 0.4, 30), CM.steel(), { r: [Math.PI / 2, 0, 0] }));
    const z = d.z + (d.side === 'L' ? -1.35 : 1.35);
    ec.position.set(d.x, SPLIT_Y, z);
    rig.add(ec);
    registerExplode(ec, [0, 0, (d.side === 'L' ? -1 : 1) * 1.6]);
  }
}

/* 螺栓组（结合面一圈，烘焙为单 mesh）+ 油标 + 放油塞 */
function hardwareBuild() {
  boltGroup = partGroup(rig, 'bolt');
  const items = [];
  const W = 15.2, D = 10.4, y = SPLIT_Y + 0.35;
  for (let i = 0; i < 6; i++) { // 长边各 6（前后）
    const x = -W / 2 + 1.2 + i * ((W - 2.4) / 5);
    items.push([cyl(0.22, 0.26, 1.1, 12), x, y + 0.3, D / 2 - 0.4]);
    items.push([cyl(0.22, 0.26, 1.1, 12), x, y + 0.3, -D / 2 + 0.4]);
  }
  for (let i = 0; i < 3; i++) { // 短边各 3（左右）
    const z = -D / 2 + 1.6 + i * ((D - 3.2) / 2);
    items.push([cyl(0.22, 0.26, 1.1, 12), -W / 2 + 0.4, y + 0.3, z]);
    items.push([cyl(0.22, 0.26, 1.1, 12), W / 2 - 0.4, y + 0.3, z]);
  }
  // 六角头
  const heads = [];
  for (const [g, x, yy, z, rx, ry, rz] of items) heads.push([cyl(0.3, 0.3, 0.26, 6), x, yy + 0.55, z, 0, 0, 0]);
  boltGroup.add(bakedMesh(items, CM.steel()));
  boltGroup.add(bakedMesh(heads, CM.steelDark()));
  registerExplode(boltGroup, [0, 3.2, 0]);

  oilGroup = partGroup(rig, 'oilgauge');
  oilGroup.add(mesh(cyl(0.22, 0.22, 2.6, 16), CM.brass(), { p: [6.4, 3.4, D / 2 + 0.28], r: [Math.PI / 2, 0, 0] }));
  oilGroup.add(mesh(box(0.7, 0.16, 0.12), CM.brass(), { p: [6.4, 4.2, D / 2 + 0.62] }));
  oilGroup.add(mesh(cyl(0.1, 0.1, 2.2, 10), CM.rubberSeal(), { p: [6.4, 3.4, D / 2 + 0.36], r: [Math.PI / 2, 0, 0] }));
  registerExplode(oilGroup, [0.6, 0, 2.4]);

  plugGroup = partGroup(rig, 'plug');
  plugGroup.add(mesh(cyl(0.34, 0.34, 0.4, 6), CM.brass(), { p: [1.6, 1.05, D / 2 + 0.16], r: [Math.PI / 2, 0, 0] }));
  plugGroup.add(mesh(cyl(0.42, 0.42, 0.14, 6), CM.steelDark(), { p: [1.6, 1.05, D / 2 + 0.42], r: [Math.PI / 2, 0, 0] }));
  registerExplode(plugGroup, [0.6, -0.6, 2.2]);
}

/* 装配工具（活动扳手/塞尺/千分表，工作台右侧，落地） */
function toolsBuild() {
  const BY = 1.36; // 工作台面标高
  // 活动扳手
  const wr = partGroup(machine, 'wrench');
  wr.add(mesh(box(2.6, 0.16, 0.5), CM.steel(), { p: [12.2, BY + 0.08, 2.2], r: [0, 0.4, 0], cast: true }));
  wr.add(mesh(box(0.9, 0.3, 0.62), CM.steel(), { p: [13.45, BY + 0.15, 2.75], r: [0, 0.4, 0] }));
  wr.add(mesh(cyl(0.3, 0.3, 0.34, 20), CM.handle(), { p: [12.6, BY + 0.27, 2.66], r: [0, 0.4, 0] }));
  // 塞尺（薄片组）
  const fl = partGroup(machine, 'feeler');
  const blades = [];
  for (let i = 0; i < 7; i++) {
    blades.push([box(2.2, 0.012, 0.5), 14.3 + i * 0.014, BY + 0.06 + i * 0.014, -1.6 + i * 0.02, 0, 0.2, 0]);
  }
  fl.add(bakedMesh(blades, CM.steel()));
  fl.add(mesh(box(0.5, 0.3, 0.7), CM.steelDark(), { p: [15.7, BY + 0.15, -1.42], r: [0, 0.2, 0] }));
  // 千分表（立式带座）
  const dl = partGroup(machine, 'dial');
  dl.add(mesh(cyl(0.75, 0.75, 0.34, 32), CM.steel(), { p: [15.8, BY + 1.05, 1.4], r: [Math.PI / 2, 0, 0], cast: true }));
  dl.add(mesh(cyl(0.62, 0.62, 0.06, 32), stdMat(0xf0efe6, 0.4, 0.05), { p: [15.8, BY + 1.23, 1.4], r: [Math.PI / 2, 0, 0] }));
  dl.add(mesh(box(0.06, 0.5, 0.04), CM.handle(), { p: [15.8, BY + 1.28, 1.28], r: [0, 0, 0.5] }));
  dl.add(mesh(cyl(0.07, 0.07, 0.84, 10), CM.steel(), { p: [15.8, BY + 0.42, 1.4] }));
  dl.add(mesh(cyl(0.16, 0.16, 0.12, 14), CM.steelDark(), { p: [15.8, BY + 0.06, 1.4] }));
}

/* ============================== 状态与参数联动 ============================== */

const state = {
  alarm: null,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按安装工序依次点选步骤（清洗→加热→热装→定位→检测→润滑）' },
  press: null,       // {i, t} 轴承热装动画
  running: false,
  runW: 0,
  cleaned: false,
  heated: false,     // 当前加热状态（≥80℃）
  coldHit: false,    // 冷装敲击分支（游隙劣化标记）
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

/* 热膨胀量（教学式）：δ = 线膨胀系数 × 内径 × (t−20) */
function calcExpansion() { return Math.max(0, (P.temp - 20) * SPEC.steelExp * SPEC.boreDia); }
/* 装配后径向游隙：热装顺畅=基准-0.02；冷装敲击=基准-0.06（滚道压痕游隙劣化） */
function calcClr() {
  return SPEC.clrBase - (state.coldHit ? 0.06 : 0.02);
}
function clrAlarm() {
  const c = calcClr();
  if (state.coldHit) return `冷装敲击伤轴承：游隙 ${c.toFixed(3)}mm 劣化（滚道压痕），必须报废更换`;
  if (P.temp > 120) return `加热 ${P.temp}℃ 超上限 120℃：回火软化硬度下降`;
  return null;
}
/* 加热状态判定（滑块联动） */
function applyHeat() {
  state.heated = P.temp >= SPEC.heatMin && P.temp <= 120;
  if (P.temp > 120) setAlarm(`加热 ${P.temp}℃ 超上限：轴承钢回火软化（硬度下降），感应加热上限 120℃`);
  else if (!state.heated) toast(`当前 ${P.temp}℃ 低于热装下限 80℃——直接装配就是冷装硬敲`, 'warn', 3600);
  else toast(`感应加热 ${P.temp}℃：内圈膨胀 ${calcExpansion().toFixed(3)}mm（≥0.03mm 滑装裕度）`, 'ok', 3200);
  // 轴承红热色：温度 80~120 线性映射到 emissive
  const heat = THREE.MathUtils.clamp((P.temp - 60) / 70, 0, 1);
  for (const bm of bearingMeshes) {
    bm.traverse((o) => {
      if (o.isMesh && o.material && o.material.emissive) {
        o.material.emissive.setRGB(0.85 * heat, 0.25 * heat, 0.05 * heat);
        o.material.emissiveIntensity = heat * 0.9;
      }
    });
  }
}


/* ============================== 装配顺序排序练习（模板） ============================== */

function sortPick(key) {
  const s = state.sort;
  const next = SORT_STEPS[s.progress];
  if (!next) return;
  if (key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${next.name} 完成（${s.progress}/${SORT_STEPS.length}）`;
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      s.msg = '✓ 安装工序全部正确：游隙合格 → 润滑封装 → 可以交付运转';
      explodeTarget = 0;
      toast('安装全流程正确！清洗 → 加热 → 热装 → 定位 → 检测 → 润滑', 'ok', 4200);
    } else {
      explodeTarget = 1 - s.progress / SORT_STEPS.length * 0.92;
      toast(`${next.name} 完成`, 'ok', 2200);
    }
  } else {
    const wrong = SORT_STEPS.find((x) => x.key === key);
    s.lastWrong = key;
    s.msg = `✗ 顺序错误：${wrong ? wrong.name : key} 不能放在第 ${s.progress + 1} 步——${wrong ? wrong.reason : ''}。应先做：${next.name}`;
    toast('✗ ' + s.msg, 'warn', 4200);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort = { progress: 0, done: false, lastWrong: null, msg: '按安装工序依次点选步骤（清洗→加热→热装→定位→检测→润滑）' };
  explodeTarget = 1;
  refreshSortUI();
}
function refreshSortUI() {
  const boxEl = $('gjSort');
  if (!boxEl) return;
  const s = state.sort;
  boxEl.querySelectorAll('.sort-step').forEach((b) => {
    const key = b.dataset.key;
    const idx = SORT_STEPS.findIndex((x) => x.key === key);
    b.classList.toggle('done', idx < s.progress);
  });
  const msgEl = boxEl.querySelector('.sort-msg');
  if (msgEl) {
    msgEl.textContent = s.msg;
    msgEl.className = 'sort-msg' + (s.lastWrong ? ' bad' : (s.progress > 0 ? ' good' : ''));
  }
  const cnt = boxEl.querySelector('.sort-head b');
  if (cnt) cnt.textContent = `${s.progress}/${SORT_STEPS.length}`;
}

/* ============================== 轴承压装 / 试运转 / 清洗 ============================== */

function pressBearing(i) {
  if (state.press) return false;
  if (i == null) i = bearingState.findIndex((b) => !b.pressed);
  if (i == null || i < 0 || i >= bearingState.length) { toast('4 个轴承均已热装到位', 'ok'); return false; }
  if (!state.heated) {
    state.coldHit = true;
    setAlarm(`冷装！轴承 ${P.temp}℃ 未达热装下限 80℃——硬敲硬压会打出滚道压痕，游隙劣化至 ${calcClr().toFixed(3)}mm 报废`);
    return false;
  }
  state.press = { i, t: 0 };
  toast(`热套装入中：${bearingState[i].shaft === 'in' ? '输入' : '输出'}轴${bearingState[i].side === 'L' ? '左' : '右'}端——内圈受热膨胀 ${calcExpansion().toFixed(3)}mm，滑装免敲击`, 'ok', 3000);
  return true;
}
function stepPress(dt) {
  const pr = state.press;
  if (!pr) return;
  pr.t += dt;
  const b = bearingMeshes[pr.i], bs = bearingState[pr.i];
  const k = THREE.MathUtils.clamp(pr.t / 0.9, 0, 1);
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const from = bs.seatZ + bs.offZ;
  b.position.z = from + (bs.seatZ - from) * e;
  if (k >= 1) {
    bs.pressed = true;
    state.press = null;
    toast('热装到位：内圈滑入轴颈贴紧轴肩，冷却后获得过盈配合', 'ok', 2600);
  }
}
function toggleRun() {
  if (!state.running && !state.sort.done) {
    setAlarm('安装工序未完成（排序练习未通过），禁止试运转——先完成六步安装');
    return;
  }
  clearAlarm();
  state.running = !state.running;
  toast(state.running ? `转动检查：手动盘车灵活无卡滞，游隙 ${calcClr().toFixed(3)}mm 合格` : '转动检查停止', 'ok');
}
function markClean() {
  state.cleaned = true;
  toast('零件已清洗吹干：清洗剂除油 → 刷洗 → 压缩空气吹干 → 检查无磕碰毛刺', 'ok', 3600);
}

/* ============================== 爆炸图 ============================== */

function toggleExplode(v) {
  explodeTarget = (v == null) ? (explodeTarget > 0.5 ? 0 : 1) : v;
  toast(explodeTarget > 0.5 ? '爆炸图：零件按装配分离面展开' : '装配态：零件归位', 'ok', 2200);
}
function stepExplode(dt) {
  const d = explodeTarget - explodeK;
  if (Math.abs(d) < 0.001) { explodeK = explodeTarget; return; }
  explodeK += Math.sign(d) * Math.min(Math.abs(d), dt * 1.4);
  applyExplode();
}
function applyExplode() {
  for (const it of EXPLODE) {
    it.obj.position.copy(it.base).addScaledVector(it.dir, explodeK);
  }
  // 压装过的轴承少偏移（视觉：已压装轴承留在轴上）
  for (let i = 0; i < bearingMeshes.length; i++) {
    const bs = bearingState[i];
    const b = bearingMeshes[i];
    const kEff = bs.pressed ? explodeK * 0.25 : explodeK;
    b.position.z = bs.seatZ + bs.offZ * kEff;
  }
  // 输入轴位置保持名义中心距（本变体不调中心距）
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
  front: { pos: [12, 10, 18], tgt: [0, 7.5, 0] },
  side: { pos: [20, 9, 2], tgt: [0, 7.5, 0] },
  left: { pos: [-20, 10, 10], tgt: [-4, 7.5, 0] },
  right: { pos: [20, 10, 10], tgt: [4, 7.5, 0] },
  top: { pos: [0, 26, 4], tgt: [0, 5, 0] },
  near: { pos: [6, 8.5, 10], tgt: [0, 8.4, 0] },
  far: { pos: [22, 18, 34], tgt: [2, 6, 0] },
  'mesh-near': { pos: [6.0, 10.5, 11.0], tgt: [0, 8.55, 0] },
  'bearing-near': { pos: [-6, 10.5, -10.5], tgt: [-3, 8.55, -6.2] },
  'bolt-near': { pos: [0, 9.8, 10], tgt: [0, 8.1, 4.9] },
  exploded: { pos: [13, 14, 22], tgt: [0, 9, 0] },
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
    const targets = [...rig.children, ...machine.children];
    const hits = raycaster.intersectObjects(targets, true);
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
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0);
      });
    }
  }
  pickedKey = key;
  const card = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => {
        if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20);
      });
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
    if (key === 'inshaft') v.set(spinIn.position.x, SPLIT_Y + 0.9, 3.6);
    if (key === 'pinion') v.set(spinIn.position.x, SPLIT_Y + 2.2, 0);
    if (key === 'bearing') v.set(-A0 / 2, SPLIT_Y + 1.3, bearingState[1].seatZ + 1.1);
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
  { q: '轴承热装时，感应加热的温度一般控制在多少？', opts: ['30~50℃', '80~110℃（最高不超 120℃）', '200~300℃', '越热越好'], correct: 1, why: '热装温度 80~110℃ 让内圈膨胀 0.03mm 以上滑装裕度即可；超过 120℃ 轴承钢回火软化硬度下降——本页第 4 章滑块联动可见。' },
  { q: '轴承「冷装硬敲」最直接的后果是？', opts: ['装得更紧', '滚道打出压痕、游隙劣化，轴承提前报废', '没有影响', '游隙变大更好'], correct: 1, why: '冷态硬敲的冲击力通过滚珠传到滚道，打出压痕后运转噪声振动、游隙劣化——必须报废（本页分支可复现游隙 0.15→0.09mm 劣化）。' },
  { q: '轴承游隙的检测通常用什么工具？', opts: ['钢卷尺', '千分表（打表法）', '游标卡尺直接量滚珠', '塞尺塞滚道'], correct: 1, why: '装配后径向游隙用千分表打表法：表头抵轴颈、上下抬动轴读数差即游隙——塞尺只用于可触及的自由游隙粗测（本页工具台有千分表）。' },
  { q: '感应加热器加热轴承时，加热的是哪个部分？', opts: ['整个轴承均匀加热', '只加热内圈（内孔膨胀套入轴颈）', '只加热外圈', '只加热滚动体'], correct: 1, why: '热装目的是让内孔膨胀套到轴颈上——感应加热器套在轴端只对内圈感应加热，外圈保持常温（效率高、外圈游隙不受影响）。' },
  { q: '深沟球轴承与角接触球轴承的主要区别是？', opts: ['深沟球轴承能承受轴向力更大', '角接触球轴承接触角可承受单向轴向力，成对使用承受双向', '没有区别', '深沟球轴承不能径向受力'], correct: 1, why: '深沟球轴承主要承径向、少量双向轴向；角接触接触角（如 40°）承单向轴向力——径向-轴向联合载荷需成对（对应标准「轴承和轴组装配」认知）。' },
  { q: '轴承装配前为什么要先清洗检查？', opts: ['为了让轴承好看', '去除防锈油与杂质，检查磕碰毛刺——杂质进滚道是早期磨损首因', '厂商要求', '不清洗装不上'], correct: 1, why: '新轴承带防锈油、库存可能磕碰：清洗剂除油→压缩空气吹干→检查滚道无压痕——杂质与毛刺进滚道就是早期点蚀（本页工序第一步）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '清洗、压装、预紧、间隙、紧固、试运转六关都过了。' : '回看第 3/4/5/6 章，重点复习装配工艺要点。'}</p></div>`;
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
  P.temp = 95;
  P.force = 12;
  state.heated = false;
  state.coldHit = false;
  state.running = false;
  state.runW = 0;
  state.cleaned = false;
  state.press = null;
  for (const bs of bearingState) bs.pressed = false;
  sortReset();
  explodeTarget = 1;
  applyExplode();
  applyHeat();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：装配状态/参数/排序练习复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '轴承认知与装配工位',
  cam: { pos: [10, 15, 21], tgt: [0, 6.5, 0] },
  lesson: `<p>轴承是旋转机械的「关节」。本工位装配对象是<b>剖分式轴承座轴组</b>（φ50 内径轴承 ×4），装配台上备有扳手/塞尺/千分表三类工具。</p>
<p>三类常见滚动轴承：<b>深沟球轴承</b>（径向为主+少量双向轴向）、<b>角接触球轴承</b>（接触角承单向轴向、成对用）、<b>圆锥滚子轴承</b>（径向+单向大轴向，可预紧调游隙）——点击模型看结构差异。</p>
<p class="hl">安全底线：感应加热器外壳必须接地；加热中的轴承用夹钳取放，禁止徒手触碰。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认部件与三类轴承，点击看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['装配对象', 'wp', 'φ50 轴承 ×4 轴组'],
      ['热装温度', 'ht', `${P.temp.toFixed(0)} ℃`],
      ['游隙基准', 'cl', `${SPEC.clrBase.toFixed(2)} mm`],
      ['工序', 'pr', `${0}/${SORT_STEPS.length}`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ht.textContent = `${P.temp.toFixed(0)} ℃`;
    c.pr.textContent = `${state.sort.progress}/${SORT_STEPS.length}`;
  },
});

CHAPTERS.push({
  title: '装配工位与工具认知',
  cam: { pos: [16, 7, 14], tgt: [7, 4.5, 0] },
  lesson: `<p>工位布置：<b>左侧轴承座装配台</b>（轴系+轴承座+上盖），<b>右侧工具台</b>（活动扳手/塞尺/千分表）+<b>感应加热器</b>。</p>
<p>工具对应工序：<b>塞尺</b>测自由游隙粗值、<b>千分表</b>打表法测装配后游隙、<b>扳手</b>紧固压盖螺栓。<span class="hl">千分表打表法：表头抵轴颈、沿轴向抬动轴，读数差=径向游隙</span>。</p>`,
  mount(c) {
    c.appendChild(mkHint('点击右侧工具台三件套识别，对照工序用途'));
    c.appendChild(mkBtn('看工具台特写', () => { flyTo([12.5, 5.2, 3.6], [14.5, 2.2, 0]); setPicked('wrench'); }));
  },
  hud(box) {
    const c = hudCard([
      ['塞尺', 'f1', '自由游隙粗测'],
      ['千分表', 'f2', '装配游隙打表'],
      ['扳手', 'f3', '压盖螺栓紧固'],
      ['感应加热器', 'f4', '内圈加热 80~110℃'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '清洗检查（工序①）',
  cam: { pos: [13, 13, 17], tgt: [0, 9.5, 0] },
  lesson: `<p>装配前第一步：<b>清洗检查</b>。新轴承带防锈油，库存件可能有磕碰——<b>清洗剂除油 → 刷洗 → 压缩空气吹干 → 检查滚道无压痕、无毛刺</b>。</p>
<p>检查要点：<span class="hl">滚道面光亮无划痕、滚动体转动灵活、保持架无变形、倒角无磕碰</span>——任何一项不合格直接报废，不进装配线。</p>
<p class="hl">分支：跳过清洗直接加热装配——杂质与防锈油会被烧焦在滚道上。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '工序①：点「清洗检查」完成本步——不清洗就装，杂质进滚道是早期磨损首因。');
    cap.id = 'gjDialCap';
    c.appendChild(cap);
    c.appendChild(mkWideBtn('🧽 清洗检查（除油→吹干→检查）', () => { markClean(); }, true));
    c.appendChild(mkHint('防锈油残留会被感应加热烧焦碳化粘在滚道上——清洗是加热的前提'));
  },
  hud(box) {
    const c = hudCard([
      ['清洗状态', 'cl', state.cleaned ? '✓ 已清洗' : '未清洗'],
      ['检查项', 'ck', '滚道/滚动体/保持架/倒角'],
      ['不合格处置', 'rp', '直接报废'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cl.innerHTML = state.cleaned ? '<span class="ev-good">✓ 已清洗吹干</span>' : '<span class="ev-bad">未清洗</span>';
  },
});

CHAPTERS.push({
  title: '感应加热安装（工序②·本页核心）',
  cam: { pos: [-5.5, 10, -10], tgt: [-3, 8.55, -6.2] },
  lesson: `<p>轴承内圈与轴颈是<b>过盈配合</b>，常温硬装装不进——把内圈<b>感应加热到 80~110℃</b>，内孔热膨胀 0.03mm 以上即可滑装到轴颈上，冷却后自然获得过盈。</p>
<ul><li><b>热膨胀量 δ = 线膨胀系数 11.5×10⁻⁶ × 内径 × 温升</b>：φ50 加热到 95℃ → δ≈0.043mm</li>
<li><b>上限 120℃</b>：超过则轴承钢回火软化，硬度下降报废</li>
<li><b>感应加热只热内圈</b>：外圈常温、游隙不受影响</li></ul>
<p class="hl">右侧拖动温度滑块看轴承红热色与膨胀读数联动——低于 80℃ 就是冷装硬敲（分支）。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', `当前 ${P.temp.toFixed(0)}℃：膨胀 ${calcExpansion().toFixed(3)}mm——${P.temp >= SPEC.heatMin ? '<b style="color:#3fa96f">可热装</b>' : '<b style="color:#c96b62">低于下限 80℃，是冷装</b>'}。`);
    cap.id = 'gjDialCap';
    const sT = mkSlider({ label: '感应加热温度', min: 20, max: 130, step: 5, value: P.temp, unit: ' ℃', fmt: (v) => v.toFixed(0), onInput: (v) => { P.temp = v; applyHeat(); cap.innerHTML = `当前 ${P.temp.toFixed(0)}℃：膨胀 ${calcExpansion().toFixed(3)}mm——${P.temp >= SPEC.heatMin && P.temp <= 120 ? '<b style="color:#3fa96f">可热装</b>' : '<b style="color:#c96b62">' + (P.temp > 120 ? '超上限回火' : '低于下限 80℃ 是冷装') + '</b>'}。`; } });
    c.append(cap, sT);
    c.appendChild(mkHint('拖温度滑块：轴承红热色随温度变化——80℃ 以上才允许热装（分支判定线）'));
  },
  hud(box) {
    const c = hudCard([
      ['加热温度', 'ht', `${P.temp.toFixed(0)} ℃`],
      ['热膨胀量', 'ex', `${calcExpansion().toFixed(3)} mm`],
      ['热装下限', 'hm', '80 ℃'],
      ['回火上限', 'hu', '120 ℃'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ht.innerHTML = P.temp > 120 ? `<span class="ev-bad">${P.temp.toFixed(0)} ℃ 超上限</span>` : `${P.temp.toFixed(0)} ℃`;
    c.ex.textContent = `${calcExpansion().toFixed(3)} mm`;
  },
});

CHAPTERS.push({
  title: '热装工序与游隙检测',
  cam: { pos: [-9, 11, 15], tgt: [-0.5, 8.3, 0] },
  lesson: `<p>热装操作链：<b>加热到位 → 夹钳取轴承 → 滑装到轴颈 → 推贴轴肩 → 自然冷却（获得过盈）→ 千分表测游隙</b>。</p>
<p>游隙判定：<span class="hl">热装顺畅=游隙基准 -0.02mm（正常收缩损失）；冷装硬敲=游隙 -0.06mm（滚道压痕劣化报废）</span>。装配后转动检查：手动盘车灵活无卡滞。</p>
<p class="hl">六步工序按右侧排序练习推进——跳步会被拦截并给原因，全部正确爆炸图合拢为装配态。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    c.appendChild(mkBtn('▶ 热装下一个轴承（需已加热）', () => { pressBearing(null); }, true));
    c.appendChild(mkBtn('⚠ 冷装演示（故意不加热）', () => { const t0 = P.temp; P.temp = 20; pressBearing(null); P.temp = t0; }));
    c.appendChild(mkHint('排序练习通过=爆炸图合拢为装配态；冷装演示会触发游隙劣化告警（分支）'));
  },
  hud(box) {
    const c = hudCard([
      ['工序进度', 'pr', `${state.sort.progress}/${SORT_STEPS.length}`],
      ['装配后游隙', 'cl', `${calcClr().toFixed(3)} mm`],
      ['冷装标记', 'ch', state.coldHit ? '劣化' : '无'],
      ['转动检查', 'rt', state.running ? '灵活' : '未检'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pr.textContent = `${state.sort.progress}/${SORT_STEPS.length}`;
    c.cl.innerHTML = state.coldHit ? `<span class="ev-bad">${calcClr().toFixed(3)} mm 劣化</span>` : `${calcClr().toFixed(3)} mm`;
    c.ch.innerHTML = state.coldHit ? '<span class="ev-bad">冷装损伤</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '冷装损伤与游隙辨识',
  cam: { pos: [-4.0, 12.6, 7.0], tgt: [-3, 8.55, 3.6] },
  lesson: `<p>错误装配的三种典型损伤：<b>冷装压痕</b>（硬敲冲击经滚珠压出凹坑，运转噪声振动）、<b>加热过温</b>（>120℃ 回火软化，硬度下降滚道 early 疲劳）、<b>游隙选错</b>（游隙过小运转抱死过热、过大冲击噪声）。</p>
<p>辨识方法：<span class="hl">千分表打表测游隙——新轴承 0.15mm 合格；冷装损伤后 ≤0.09mm 劣化判定报废；手盘车听滚道是否有「咔哒」周期异响</span>。</p>
<p class="hl">双向复现：右侧「冷装分支」触发劣化告警；重置后游隙恢复正常基准。</p>`,
  mount(c) {
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('复现：冷装敲击（游隙劣化）', () => { const t0 = P.temp; P.temp = 20; pressBearing(null); P.temp = t0; }, true),
      mkBtn('复现：加热过温（130℃）', () => { P.temp = 130; applyHeat(); setAlarm(`加热 ${P.temp}℃ 超上限 120℃——回火软化，硬度下降报废`); }),
      mkBtn('恢复：正确热装态（游隙合格）', () => { state.coldHit = false; P.temp = 95; applyHeat(); clearAlarm(); toast(`游隙恢复 ${calcClr().toFixed(3)}mm（基准 -0.02 正常收缩损失）`, 'ok', 3200); }),
    );
    c.appendChild(row);
    c.appendChild(mkHint('看游隙读数：冷装劣化 0.090 → 恢复后 0.130——千分表打表就是这个差值'));
  },
  hud(box) {
    const c = hudCard([
      ['当前游隙', 'cl', `${calcClr().toFixed(3)} mm`],
      ['合格带', 'ok', '0.12~0.18 mm'],
      ['劣化判定', 'bd', state.coldHit ? '≤0.09 报废' : '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cl.innerHTML = state.coldHit ? `<span class="ev-bad">${calcClr().toFixed(3)} mm</span>` : `${calcClr().toFixed(3)} mm`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-5, 14, 22], tgt: [0, 6.5, 0] },
  lesson: `<p>轴承安装安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>感应加热器<b>外壳接地</b>，通电时人离开口</div>
<div>加热中的轴承<b>用夹钳取放</b>，严禁徒手</div>
<div>热装温度<b>80~110℃</b>，超 120℃ 回火报废</div>
<div>冷装敲击<b>禁止用铁锤直接打轴承</b>，用铜棒对称轻击套筒</div>
<div>清洗剂与加热器<b>远离明火</b>，通风作业</div>
<div>轴承报废<b>单独摆放</b>，不合格品不回流</div>
<div>打表检测<b>表座吸牢</b>，抬轴轻放防崩表</div>
<div>润滑脂<b>按牌号定量填充</b>，过多运转发热</div>
<div>压盖螺栓<b>对角分次</b>紧固，防端盖变形</div>
<div>工作结束<b>断开加热器电源</b>、清理工位油污</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先通读左侧安全十条，点「开始随堂检测」——答完即时亮分'));
    c.appendChild(mkWideBtn('📝 开始随堂检测（6 题）', () => quizOpen(), true));
    if (quiz.best) c.appendChild(mkWideBtn('查看上次成绩', () => { toast(`最好成绩 ${quiz.best}/${QUESTIONS.length} 题`, 'ok'); }));
  },
  hud(box) {
    const c = hudCard([
      ['检测题数', 'total', `${QUESTIONS.length} 题`],
      ['最好成绩', 'best', quiz.best ? `${quiz.best} / ${QUESTIONS.length}` : '—'],
      ['及格线', 'pass', '80 分（答对 5 题）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});




/* 排序练习 UI（确定性乱序：固定种子，保证截图与冒烟可复现） */
function shuffledDisplay() {
  let seed = 20261119;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = SORT_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // 首个显示项故意避开正确首步（强化「拦截」教学观感）
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  return arr;
}
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `装配顺序排序练习 <b>${state.sort.progress}/${SORT_STEPS.length}</b>`));
  const steps = el('div', 'sort-steps');
  for (const key of shuffledDisplay()) {
    const st = SORT_STEPS.find((x) => x.key === key);
    const b = el('button', 'sort-step', st.name);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', () => {
      const s = state.sort;
      const isNext = SORT_STEPS[s.progress] && SORT_STEPS[s.progress].key === key;
      sortPick(key);
      if (!isNext) {
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      }
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg' + (state.sort.lastWrong ? ' bad' : ''), state.sort.msg));
  return wrap;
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
    const key = 'edulab-gjbm-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'mesh-near', 'bearing-near', 'bolt-near', 'exploded'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    explodeTarget = 0;                    // 章节态默认装配态（防初始爆炸值泄漏）
    if (i === 2) explodeTarget = 1;      // 清洗章：爆炸态截图
    if (i === 3) {                        // 加热章：L 侧轴承红热特写（爆炸态孤立可见）
      explodeTarget = 1;
      P.temp = 95;
      applyHeat();
    }
    if (i === 5) {                        // 总装章：装配到第 4 步的形态
      state.sort.progress = 4;
      explodeTarget = 1 - 4 / SORT_STEPS.length * 0.92;
    }
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (SHOT === 'bearing-near') {   // 轴承本体特写：爆炸态（装配态下轴承被端盖罩住）
    gotoChapter(0, true);
    explodeTarget = 1;
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else if (SHOT === 'exploded') {
    gotoChapter(2, true);
    explodeTarget = 1;
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    explodeTarget = 0;
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  explodeK = explodeTarget;
  applyExplode();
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
  stepExplode(dt);
  stepPress(dt);
  // 试运转旋转（输入 480r/min 视觉压缩，输出按 i=4 减速）
  const wTarget = state.running ? 2.6 : 0;
  state.runW += (wTarget - state.runW) * Math.min(1, dt * 2.2);
  if (state.runW > 0.001) {
    spinIn.rotation.z -= state.runW * dt * 4;
    spinOut.rotation.z -= state.runW * dt;
  }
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

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjBearingMaintenance = {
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
  setParams(o) { Object.assign(P, o); applyHeat(); },
  applyHeat,
  sortPick,
  sortReset,
  resetAll,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  pressBearing,
  toggleExplode,
  toggleRun,
  markClean,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      temp: P.temp,
      force: P.force,
      gearExp: +calcExpansion().toFixed(3),
      clr: +calcClr().toFixed(3),
      alarm: state.alarm,
      explodeK: +explodeK.toFixed(2),
      pressed: bearingState.filter((b) => b.pressed).length,
      cleaned: state.cleaned,
      running: state.running,
      inX: +spinIn.position.x.toFixed(3),
      sort: {
        progress: state.sort.progress,
        done: state.sort.done,
        lastWrong: state.sort.lastWrong,
        msg: state.sort.msg.slice(0, 60),
        next: SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].key : null,
      },
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize(); // 首帧按舞台真实尺寸对齐画幅与相机视锥
  floorBuild();
  benchBuild();
  boxBuild();
  coverBuild();
  shaftBuild();
  bearingBuild();
  hardwareBuild();
  toolsBuild();
  rig.position.set(0, 1, 0);
  machine.add(rig);
  bindParts(machine);
  scene.add(machine);
  applyExplode();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjBearingMaintenance.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-bearing-maintenance] boot failed:', err);
}
window.addEventListener('resize', onResize);
