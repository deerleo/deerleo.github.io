/* EduLab · 工匠学院 lab-gj-jewelry-making.js — 贵金属首饰制作三维互动实训（贵金属首饰制作工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-3 smaw-welding 骨架上整编，场景为首饰制作工位重建）。
   培训依据：《贵金属首饰制作工国家职业技能标准》（2025 年版·试行）职业编码 6-09-03-15（人社厅发〔2025〕35 号颁布）。
     页面只引用标准名称与编码作培训依据；知识点对应「能配料并使用熔金机（熔金）」「磁力抛光机和滚筒抛光机抛光
     首饰」「检验抛光的工艺质量」层级，不编造条目号；术语（熔金/浇铸/压片/錾刻/抛光/过火氧化）为贵金属制作通用术语。
   教学核心：首饰工位（熔金机+坩埚+浇铸模+压片机+錾刻台+抛光轮+成品戒指+氧化色样板+测温仪）+
     熔金浇铸动画（金属液浇入模腔）+ 錾刻成形动画 + 炉温/锤击力度 → 成色/氧化色变联动 +
     过火分支（炉温超限 → 氧化色变告警，双向冒烟断言）。
   教学参数：熔金炉温 900~1100 ℃（金熔点 1064，工艺 1000~1064）；锤击力度 1~5 档；
     过火阈值 >1064 ℃ → 氧化色变告警（变色/发脆），双向。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 工件钢板（Q235 教学板）：400×240×12 mm，置于工作台上
const PLATE = { x: -0.2, z: 0, w: 4.0, d: 2.4, t: 0.12, y: 3.54 }; // y = 顶面高度
const BENCH = { y: 3.4, x: 0, z: 0, w: 6.4, d: 3.2 };
const SEAM_X0 = -1.6, SEAM_X1 = 1.0;   // 堆焊路径（工件坐标，沿 X）
const N_SEG = 48;                       // 焊缝分段数

// 板厚→推荐电流（直流反接，E43 系列焊条教学口径）
const PLATE_THICKNESS = [
  { key: 't3', label: 'δ3 mm', mm: 3, iLo: 90, iHi: 130 },
  { key: 't6', label: 'δ6 mm', mm: 6, iLo: 120, iHi: 170 },
  { key: 't10', label: 'δ10 mm', mm: 10, iLo: 150, iHi: 200 },
];

// 用户参数（跨章共享）
// 首饰制作教学基准（教学口径）
const SPEC = {
  tMin: 900, tMax: 1100, tMelt: 1064,  // 金熔点 1064 ℃；工艺上限即熔点（过火 >1064 氧化）
  hammerMin: 1, hammerMax: 5,          // 锤击力度档
};

const P = { furnaceT: 1000, hammer: 3, overheat: false }; // 炉温 / 锤击档 / 过火注入

// 成色判定：炉温 >1064 过火氧化（色变暗红/发脆）；正常金黄
const overheatOn = () => P.overheat || P.furnaceT > SPEC.tMelt;
const metalColor = () => overheatOn() ? 0x9a5a3a : 0xd9b23c;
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
let keyLight, arcLight;
let qualityHi = true;
let disposed = false;

function initRenderer() {
  const test = document.createElement('canvas');
  if (!test.getContext('webgl2')) {
    const loader = $('gjLoader');
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 首饰制作工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
    throw new Error('WebGL2 unavailable');
  }
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  els.stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x131a21, 30, 76);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(4.6, 7.2, 10.5);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 0.9;
  controls.maxDistance = 56;
  controls.target.set(0, 4.2, 0);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85));
  keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(9, 15, 12);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -12; keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12; keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 55;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.45);
  fill.position.set(-9, 8, -7);
  scene.add(fill);
  arcLight = new THREE.PointLight(0x9fd4ff, 0, 7, 2);   // 电弧光（焊接时闪烁）
  arcLight.position.set(0, PLATE.y + 0.1, 0);
  scene.add(arcLight);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2c3a45');
  gr.addColorStop(0.45, '#19232c');
  gr.addColorStop(1, '#0e141a');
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
  gr.addColorStop(0, '#e4ebf1'); gr.addColorStop(0.5, '#96a2ae'); gr.addColorStop(1, '#3a434b');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t })));
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  bench: () => stdMat(0x454e56, 0.62, 0.35),           // 工作台钢板面
  benchLeg: () => stdMat(0x333a41, 0.6, 0.4),
  plate: () => new THREE.MeshStandardMaterial({ color: 0x8f9aa4, roughness: 0.52, metalness: 0.62, map: null }),
  machine: () => new THREE.MeshPhysicalMaterial({ color: 0xc4553a, roughness: 0.44, metalness: 0.12, clearcoat: 0.5, clearcoatRoughness: 0.3 }), // 焊机橙红漆
  machineDark: () => stdMat(0x2e343a, 0.6, 0.2),
  holder: () => new THREE.MeshPhysicalMaterial({ color: 0xb03a30, roughness: 0.4, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.28 }), // 焊钳绝缘红
  holderJaw: () => stdMat(0x3c4249, 0.45, 0.7),
  flux: () => stdMat(0x6a6f6a, 0.72, 0.08),            // 焊条药皮（暗灰绿）
  wire: () => stdMat(0xc9ced4, 0.3, 0.85),             // 焊芯裸端
  cable: () => stdMat(0x24282c, 0.85, 0.05),           // 焊把线橡胶
  clamp: () => stdMat(0x5a626a, 0.45, 0.75),           // 地线夹黄铜钢
  helmet: () => new THREE.MeshPhysicalMaterial({ color: 0x2e4a6b, roughness: 0.42, metalness: 0.08, clearcoat: 0.6, clearcoatRoughness: 0.24 }), // 面罩深蓝
  lensDark: () => stdMat(0x14181c, 0.25, 0.3),
  beadHot: () => new THREE.MeshStandardMaterial({ color: 0xffa64d, emissive: 0xff7a1e, emissiveIntensity: 1.4, roughness: 0.5 }),
  beadCool: () => new THREE.MeshStandardMaterial({ color: 0x616b74, roughness: 0.36, metalness: 0.62 }),
  slag: () => stdMat(0x4a4438, 0.85, 0.1),             // 焊渣
  seam: () => stdMat(0x242a30, 0.7, 0.2),
  glove: () => stdMat(0xb8986a, 0.8, 0.02),
  glowSprite: null,
};

function mesh(geo, mat, opts = {}) {
  const o = new THREE.Mesh(geo, mat);
  if (opts.p) o.position.set(...opts.p);
  if (opts.r) o.rotation.set(...opts.r);
  o.castShadow = !!opts.cast;
  o.receiveShadow = !!opts.recv;
  if (opts.name) o.name = opts.name;
  return o;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 24, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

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
  { key: 'furnace', name: '熔金机（坩埚炉）', anchor: [-10, 3.5, -1], desc: '标准「能配料并使用熔金机」：坩埚内熔化贵金属——炉温超过熔点持续加热即过火氧化。' },
  { key: 'crucible', name: '坩埚（金液）', anchor: [-10, 5.4, 0.6], desc: '耐火坩埚盛金液：浇铸时沿浇口匀速倾倒，断流会冷隔。' },
  { key: 'mold', name: '浇铸模（戒指模）', anchor: [-5.5, 1.6, 1.5], desc: '浇铸模腔：金液冷却成形为戒指毛坯——模腔预热防冷隔与气孔。' },
  { key: 'mill', name: '压片机（轧辊）', anchor: [0, 3.2, -1], desc: '压片机将金锭轧成片材：轧辊间隙决定片厚——逐道次减小间隙防裂纹。' },
  { key: 'chasing', name: '錾刻台（錾刀+錾锤）', anchor: [5, 2.8, 1.8], desc: '錾刻成形：錾刀沿纹样走、錾锤按档施力（本页锤击力度联动）——过重会击穿片材。' },
  { key: 'polish', name: '抛光轮（磁力/滚筒）', anchor: [11, 3.5, 0], desc: '标准「能使用磁力抛光机、滚筒抛光机抛光首饰」：抛光后检验工艺质量（光亮度/无划痕）。' },
  { key: 'ring', name: '成品戒指', anchor: [11, 2, 2.6], desc: '成品戒指：过火氧化的戒指呈暗红失去金色光泽（本页色变演示）。' },
  { key: 'colorsample', name: '氧化色样板', anchor: [-2, 1.8, 2.6], desc: '过火氧化色样板对照：金黄（正常）→ 暗红/发紫（过火）——目检判温的辅助依据。' },
  { key: 'pyrometer', name: '测温仪', anchor: [-13, 6.5, 1.5], desc: '熔金炉测温仪：炉温读数联动——过火阈值 1064 ℃（金熔点）。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 场景建模 ============================== */

const machine = new THREE.Group();
function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

/* ============================== 首饰制作工位建模 ============================== */

let goldLiquid = null, pourStream = null, castRing = null, chaseHammer = null;
let polishWheel = null, ringGroup = null;
const EXPLODE = [];
let explodeK = 0, explodeTarget = 0;
const SPLIT_Y = 10;

function applyExplode() { explodeK = explodeTarget; }

/* 首饰工位材质（独立表） */
const CME = {
  machine: () => stdMat(0x4a545e, 0.5, 0.45),
  machineDark: () => stdMat(0x39434d, 0.55, 0.4),
  crucible: () => stdMat(0x6e4a32, 0.7, 0.15),
  goldHot: () => new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xc87a08, emissiveIntensity: 1.8, roughness: 0.3 }),
  gold: () => new THREE.MeshPhysicalMaterial({ color: 0xd9b23c, roughness: 0.22, metalness: 0.95, clearcoat: 0.4 }),
  goldBad: () => new THREE.MeshPhysicalMaterial({ color: 0x9a5a3a, roughness: 0.45, metalness: 0.7 }),
  tool: () => stdMat(0x7d8892, 0.42, 0.55),
  wheel: () => stdMat(0xb08d6a, 0.4, 0.3),
  bench: () => stdMat(0x5b636d, 0.6, 0.2),
  white: () => stdMat(0xdde2e6, 0.5, 0.1),
  steel: () => stdMat(0x9aa4ac, 0.35, 0.8),
  steelDark: () => stdMat(0x39434d, 0.55, 0.4),
  red: () => stdMat(0xb8433a, 0.5, 0.25),
};

/* 地面与工位台 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(40, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(mesh(box(34, 0.3, 14), stdMat(0x2f3844, 0.9, 0.03), { p: [0, 0.15, 0], recv: true }));
  machine.add(g);
}

/* 熔金机（炉体+坩埚+金液+倾倒口） */
function furnaceBuild() {
  const g = partGroup('furnace');
  g.add(bakedMesh([
    [box(6, 4.5, 4.4), 0, 2.25, 0],
    [box(6.4, 0.5, 4.8), 0, 4.7, 0],
    [box(1.2, 1.8, 1.2), 2.2, 5.6, 0],
  ], CME.machine()));
  const cr = mesh(new THREE.CylinderGeometry(1.3, 1.0, 1.8, 18), CME.crucible(), { p: [0, 5.0, 0.6], cast: true });
  g.add(cr);
  goldLiquid = mesh(cyl(1.05, 1.05, 0.35, 18), CME.goldHot(), { p: [0, 5.6, 0.6] });
  g.add(goldLiquid);
  g.add(mesh(box(1.4, 0.5, 0.16), CME.white(), { p: [0, 3.4, 2.24] })); // 铭牌
}

/* 浇铸模（模腔+浇口杯） */
function moldBuild() {
  const g = partGroup('mold');
  g.add(mesh(box(4.0, 2.0, 2.8), CME.machineDark(), { p: [0, 1.0, 0], cast: true }));
  g.add(mesh(new THREE.CylinderGeometry(1.0, 0.7, 0.7, 16), CME.machineDark(), { p: [-1.4, 2.3, 0] })); // 浇口杯
  g.add(mesh(box(0.9, 0.3, 0.9), CME.gold(), { p: [0.6, 2.05, 0] })); // 已铸毛坯
  castRing = mesh(box(0.9, 0.3, 0.9), CME.gold(), { p: [0.6, 2.05, 0] });
  // 浇铸金液流（坩埚口 → 浇口杯，斜柱）
  pourStream = mesh(cyl(0.28, 0.14, 5.2, 10), CME.goldHot(), { p: [-7.6, 3.9, 0.9], r: [0, 0, 0.85] });
  pourStream.visible = false;
  pourStream.name = 'part-none';
  machine.add(pourStream);
  g.position.set(-5.5, 0.6, 1.5);
}

/* 压片机（双轧辊+调节轮） */
function millBuild() {
  const g = partGroup('mill');
  g.add(bakedMesh([
    [box(4.2, 1.2, 3.0), 0, 0.6, 0],
    [box(3.4, 2.4, 1.0), 0, 2.6, 0],
  ], CME.machine()));
  for (const s of [1, -1]) g.add(mesh(cyl(0.9, 0.9, 3.0, 18), CME.tool(), { p: [0, 3.0, s * 0.62], r: [Math.PI / 2, 0, 0] }));
  g.add(mesh(cyl(0.5, 0.5, 0.3, 14), CME.white(), { p: [1.9, 2.6, 0.55], r: [0, 0, Math.PI / 2] })); // 间隙调节轮
  g.position.set(0, 0, -1);
}

/* 錾刻台（台面+錾刀+錾锤） */
function chasingBuild() {
  const g = partGroup('chasing');
  g.add(mesh(box(4.6, 2.4, 3.0), CME.bench(), { p: [0, 1.2, 0], cast: true }));
  chaseHammer = new THREE.Group();
  chaseHammer.add(mesh(cyl(0.22, 0.22, 1.6, 10), CME.tool(), { r: [0, 0, 0.4] }));
  chaseHammer.add(mesh(box(0.5, 0.4, 0.4), CME.machineDark(), { p: [0, 0.85, 0] }));
  chaseHammer.position.set(-0.8, 2.6, 0.2);
  chaseHammer.rotation.z = 0.5;
  g.add(chaseHammer);
  g.add(mesh(cyl(0.14, 0.05, 1.8, 10), CME.tool(), { p: [0.9, 2.8, 0.3], r: [0.5, 0, 0.5] })); // 錾刀
  g.add(mesh(box(1.4, 0.16, 1.0), CME.gold(), { p: [0.6, 2.45, 0.2] })); // 金片（錾刻件）
  g.position.set(5, 0, 1.8);
}

/* 抛光轮 */
function polishBuild() {
  const g = partGroup('polish');
  g.add(mesh(box(3.2, 2.6, 2.2), CME.machine(), { p: [0, 1.3, 0], cast: true }));
  polishWheel = mesh(cyl(1.5, 1.5, 0.5, 24), CME.wheel(), { p: [0, 3.2, 0.3], r: [0, 0, Math.PI / 2] });
  g.add(polishWheel);
  g.add(mesh(cyl(0.25, 0.25, 0.9, 10), CME.steel(), { p: [0, 3.2, 0.3], r: [0, 0, Math.PI / 2] }));
  g.position.set(11, 0, 0);
}

/* 成品戒指（大环展示） */
function ringBuild() {
  const g = partGroup('ring');
  ringGroup = new THREE.Group();
  const band = mesh(new THREE.TorusGeometry(1.1, 0.28, 12, 28), CME.gold(), { r: [Math.PI / 2.4, 0, 0] });
  ringGroup.add(band);
  ringGroup.add(mesh(box(0.9, 0.7, 0.4), CME.gold(), { p: [0, 1.05, 0], r: [Math.PI / 2.4, 0, 0], cast: true }));
  ringGroup.position.set(11, 2, 2.6);
  g.add(ringGroup);
}

/* 氧化色样板（正常金黄 vs 过火暗红） */
function sampleBuild() {
  const g = partGroup('colorsample');
  g.add(mesh(box(2.6, 0.3, 1.6), CME.machineDark(), { p: [0, 0.15, 0] }));
  g.add(mesh(box(1.0, 0.22, 1.2), CME.gold(), { p: [-0.65, 0.42, 0] }));
  g.add(mesh(box(1.0, 0.22, 1.2), new THREE.MeshPhysicalMaterial({ color: 0x9a5a3a, roughness: 0.5, metalness: 0.6 }), { p: [0.65, 0.42, 0] }));
  g.position.set(-2, 1.8, 2.6);
}

/* 测温仪（立柱+显示屏） */
function pyroBuild() {
  const g = partGroup('pyrometer');
  g.add(mesh(cyl(0.2, 0.25, 4.5, 10), CME.machineDark(), { p: [0, 2.25, 0] }));
  g.add(mesh(box(2.2, 1.5, 0.3), CME.machineDark(), { p: [0, 4.8, 0] }));
  g.add(mesh(box(1.7, 0.9, 0.12), CME.white(), { p: [0, 4.9, 0.2] }));
  g.position.set(-13, 0, 1.5);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与制作动态 ============================== */

const state = {
  alarm: null,
  pouring: false, pourT: 0,
  chaseT: 0, chaseSwing: 0,
  sort: { progress: 0, done: false, lastWrong: null, msg: '按制作工序依次点选步骤（配料熔金 → 浇铸 → 压片 → 錾刻 → 抛光检验）' },
  temp: 24, press: null, running2: false, runW: 0, cleaned: false,
  _lv: 0, formed: false,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 浇铸动画 */
function pourRun() { if (!state.pouring) { state.pouring = true; state.pourT = 0; } }

/* 过火氧化色变（工单双向落点） */
function applyOverheat() {
  const bad = overheatOn();
  const mat = bad ? CME.goldBad() : CME.gold();
  if (ringGroup) ringGroup.traverse((o) => { if (o.material && o.material.metalness) o.material = mat; });
  if (bad) setAlarm(`过火氧化告警：炉温 ${P.furnaceT} ℃ 超过金熔点 ${SPEC.tMelt} ℃——戒指氧化发暗发脆，成色受损`);
  else if (!state.sort.lastWrong) { clearAlarm(); }
  hudRefresh();
}

let chaseSwing = 0;
function stepJewel(dt) {
  // 浇铸动画：金液流从坩埚到浇口
  if (state.pouring) {
    state.pourT += dt;
    pourStream.visible = true;
    pourStream.scale.y = Math.min(1, state.pourT / 0.4);
    if (state.pourT > 1.6) {
      state.pouring = false;
      pourStream.visible = false;
      castRing.visible = true;
      toast('✓ 浇铸完成：金液充满模腔冷却成毛坯——转压片与錾刻', 'ok', 3400);
      hudRefresh();
    }
  } else if (pourStream) pourStream.visible = false;
  // 錾锤摆动（锤击力度联动摆幅）
  if (chaseHammer) {
    chaseSwing += dt * (2 + P.hammer * 1.6);
    chaseHammer.rotation.z = 0.5 + Math.sin(chaseSwing) * (0.08 + P.hammer * 0.06);
  }
  // 抛光轮旋转
  if (polishWheel) polishWheel.rotation.z += dt * (6 + P.hammer);
  // 金液微沸
  if (goldLiquid) goldLiquid.scale.y = 0.35 + Math.sin(performance.now() * 0.004) * 0.05;
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepJewel(dtv);
}

/* 錾刻工艺排序 */
const SORT_STEPS = [
  { key: 'melt',   name: '① 配料熔金', reason: '配料未称准成色偏差，熔金温度不足浇铸冷隔' },
  { key: 'cast',   name: '② 浇铸成毛坯', reason: '未成毛坯无法压片——模腔须预热防冷隔气孔' },
  { key: 'mill',   name: '③ 压片轧制', reason: '毛坯未轧片直接錾刻，厚度不足无法錾出纹样' },
  { key: 'chase',  name: '④ 錾刻成形', reason: '錾刻在片材上走纹样——未压片就錾会击穿' },
  { key: 'polish', name: '⑤ 抛光检验', reason: '錾刻后抛光提亮并检验工艺质量（光亮/无划痕）' },
];
function sortPick(key) {
  const s = state.sort;
  if (s.done) return;
  const next = SORT_STEPS[s.progress];
  if (next && key === next.key) {
    s.progress += 1;
    s.lastWrong = null;
    s.msg = `✓ ${next.name} 完成（${s.progress}/${SORT_STEPS.length}）`;
    if (s.progress >= SORT_STEPS.length) {
      s.done = true;
      clearAlarm();
      s.msg = '✓ 制作工序闭环——首饰检验合格交付。';
    }
  } else {
    const wrong = SORT_STEPS.find((x) => x.key === key);
    s.lastWrong = key;
    s.msg = `✗ 顺序错误：${wrong ? wrong.name.replace(/^[①-⑤] /, '') : key} —— ${wrong ? wrong.reason : '此刻不能执行'}`;
    setAlarm(`工序告警：${s.msg.slice(7, 64)}`);
  }
  refreshSortUI();
}
function sortReset() {
  state.sort.progress = 0;
  state.sort.done = false;
  state.sort.lastWrong = null;
  state.sort.msg = '按制作工序依次点选步骤（配料熔金 → 浇铸 → 压片 → 錾刻 → 抛光检验）';
  refreshSortUI();
}
function refreshSortUI() {
  const cnt = $('gjSortCnt');
  if (cnt) cnt.textContent = `${state.sort.progress}/${SORT_STEPS.length}`;
  const box = $('gjSort');
  if (box) {
    const msg = box.querySelector('.sort-msg');
    if (msg) { msg.textContent = state.sort.msg.slice(0, 130); msg.classList.toggle('bad', !!state.sort.lastWrong); }
    [...box.querySelectorAll('.sort-step')].forEach((b) => {
      const idx = SORT_STEPS.findIndex((x) => x.key === b.dataset.key);
      b.classList.toggle('ok', idx < state.sort.progress);
      b.classList.toggle('next', !!(SORT_STEPS[state.sort.progress] && SORT_STEPS[state.sort.progress].key === b.dataset.key));
      b.disabled = idx < state.sort.progress;
    });
  }
}

/* 排序 UI */
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `制作工序排序练习 <b id="gjSortCnt">${state.sort.progress}/${SORT_STEPS.length}</b>`));
  let seed = 20261129;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const arr = SORT_STEPS.map((s) => s.key);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  const steps = el('div', 'sort-steps');
  for (const key of arr) {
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
  wrap.appendChild(el('div', 'sort-msg' + (state.sort.lastWrong ? ' bad' : ''), state.sort.msg.slice(0, 130)));
  return wrap;
}

function checkOverheat() {
  const bad = overheatOn();
  showEval('过火氧化复核', [
    ['炉温', `${P.furnaceT} ℃`, bad],
    ['金熔点', `${SPEC.tMelt} ℃`, false],
    ['成色状态', bad ? '氧化发暗 ⚠' : '金黄正常', bad],
    ['处置', bad ? '停火降温重熔' : '继续浇铸', bad],
  ], bad ? '过火氧化——金料发脆成色受损，停火降温后重新熔炼。' : '炉温在工艺区间——可正常浇铸。');
}

/* 兼容空转（smaw 旧引用） */
function stepSim(dt) { stepJewel(dt); }
function setWireErr() {}
function drawLadder() {}
function thermalReset() {}
function plcInput() {}
function plcStart() {}
function plcStop() {}
function plcStartRelease() {}
function plcToggleRun() {}
function scanLadder() {}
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
  front: { pos: [2, 11, 26], tgt: [1, 6, 0] },
  side: { pos: [28, 11, 8], tgt: [1, 5, 0] },
  left: { pos: [-24, 12, 18], tgt: [-4, 5, 0] },
  right: { pos: [24, 12, 18], tgt: [4, 5, 0] },
  top: { pos: [1, 26, 6], tgt: [1, 3, 0] },
  near: { pos: [-4, 8, 8], tgt: [-9, 5.4, 0.6] },
  far: { pos: [18, 16, 30], tgt: [1, 4, 0] },
  'furnace-near': { pos: [-5, 8, 8], tgt: [-10, 5, 0.6] },
  'mold-near': { pos: [-3, 4, 6.5], tgt: [-5.5, 1.8, 1.5] },
  'chase-near': { pos: [3.5, 6, 6.5], tgt: [5, 2.6, 1.8] },
  'polish-near': { pos: [8, 6, 5], tgt: [11, 3.5, 0] },
  'ring-near': { pos: [14, 5, 7], tgt: [11, 2, 2.6] },
  'sample-near': { pos: [0, 4.5, 7], tgt: [-2, 1.8, 2.6] },
  'pyro-near': { pos: [-10, 7.5, 6], tgt: [-13, 5, 1.5] },
};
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

/* 评价卡（通用） */
function showEval(kind, rows, note) {
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `<div class="ev-title">${kind}</div>` +
    rows.map(([k, v, bad]) => `<div class="ev-row"><span>${k}</span><b class="${bad ? 'ev-bad' : 'ev-good'}">${v}</b></div>`).join('') +
    `<div class="ev-note">${note}</div>`;
}

/* 焊缝截面预览（2D canvas 实时联动） */
let previewCv = null, previewCtx = null;
function ensurePreview() {
  if (previewCv) return;
  previewCv = document.createElement('canvas');
  previewCv.width = 260; previewCv.height = 110;
  previewCv.style.width = '100%';
  previewCtx = previewCv.getContext('2d');
}
function drawPreview() {
  ensurePreview();
  const { W, H, grade } = beadProfile();
  const c = previewCtx;
  c.clearRect(0, 0, 260, 110);
  // 母材
  c.fillStyle = '#8a95a0';
  c.fillRect(10, 70, 240, 26);
  c.fillStyle = 'rgba(40,46,52,0.5)';
  c.fillRect(10, 70, 240, 2);
  // 焊缝截面
  const cx = 130, baseY = 70, s = 4.2;
  c.beginPath();
  if (grade === 'undercut') {
    c.moveTo(cx - W * s / 2 - 4, baseY);
    c.lineTo(cx - W * s / 2 + 1, baseY - H * s * 0.5);
    c.quadraticCurveTo(cx, baseY - H * s * 1.4, cx + W * s / 2 - 1, baseY - H * s * 0.5);
    c.lineTo(cx + W * s / 2 + 4, baseY);
  } else if (grade === 'cold') {
    c.moveTo(cx - W * s / 2, baseY);
    c.lineTo(cx - W * s / 2 + 1, baseY - H * s * 1.3);
    c.quadraticCurveTo(cx, baseY - H * s * 1.6, cx + W * s / 2 - 1, baseY - H * s * 1.3);
    c.lineTo(cx + W * s / 2, baseY);
  } else if (grade === 'roping') {
    c.moveTo(cx - W * s / 2, baseY);
    c.quadraticCurveTo(cx - W * s / 2 + 2, baseY - H * s * 1.2, cx + 4, baseY - H * s * 1.8);
    c.quadraticCurveTo(cx + W * s / 2 + 2, baseY - H * s * 1.1, cx + W * s / 2, baseY);
  } else {
    c.moveTo(cx - W * s / 2, baseY);
    c.quadraticCurveTo(cx, baseY - H * s * 1.7, cx + W * s / 2, baseY);
  }
  c.closePath();
  c.fillStyle = grade === 'good' ? '#e88a3a' : '#c96b62';
  c.fill();
  c.strokeStyle = '#2c3138';
  c.stroke();
  c.fillStyle = '#9aa4ae';
  c.font = '11px ui-monospace, monospace';
  c.fillText(`W=${W.toFixed(1)}mm`, 16, 20);
  c.fillText(`H=${H.toFixed(1)}mm`, 16, 34);
  c.fillText(grade === 'good' ? '截面：良好' : `截面：${grade === 'undercut' ? '咬边' : grade === 'cold' ? '未熔合' : grade === 'roping' ? '焊瘤' : '烧穿风险'}`, 170, 20);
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
    const hit = hits.find((h) => h.object.visible);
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
  { q: '熔金机熔炼时炉温持续超过金熔点（1064 ℃）的后果是？', opts: ['熔得更快更好', '过火氧化：金料发暗发脆成色受损', '没有影响', '纯度提高'], correct: 1, why: '过火使金料氧化吸入杂质——色变暗红、延展性变差（本页色变分支演示）。' },
  { q: '浇铸时浇铸模未预热会导致？', opts: ['更光亮', '冷隔与气孔（金液遇冷模急凝）', '收缩更大', '没有影响'], correct: 1, why: '冷模使金液流动前沿急凝——产生冷隔纹与气孔，浇口断流同理（教学要点）。' },
  { q: '錾刻过重的后果是？', opts: ['纹样更深更好', '击穿片材报废', '更光亮', '省时间'], correct: 1, why: '錾锤力度按档控制（本页 1~5 档联动摆幅）——过重击穿片材直接报废。' },
  { q: '磁力抛光机和滚筒抛光机抛光后要检验什么？', opts: ['重量', '工艺质量（光亮度/无划痕）', '温度', '导电性'], correct: 1, why: '标准「能检验磁力抛光和滚筒抛光的工艺质量」——光亮度与划痕是抛光检验两项。' },
  { q: '压片机轧制的正确操作是？', opts: ['一次轧到位', '逐道次减小辊隙防裂纹', '越厚越好', '反复来回轧'], correct: 1, why: '一次大变形量会裂纹——逐道次递减间隙是压片工艺要点（本页调节轮示意）。' },
  { q: '浇铸时金液断流的后果是？', opts: ['更密实', '冷隔（前后金液未熔合）', '更均匀', '无影响'], correct: 1, why: '浇铸须沿浇口匀速不断流——断流处前后金液未熔合形成冷隔缺陷。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '防护、焊条、引弧、运条、参数都过关，可以上手法练了。' : '回看第 1/5/6 章：防护检查与参数匹配是焊工的第一课。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '首饰制作工位组成',
  lesson: `<p>贵金属首饰制作工位链：<b>熔金机</b>（配料熔金）→ <b>浇铸模</b>（毛坯成形）→ <b>压片机</b>（轧制片材）→ <b>錾刻台</b>（錾刀錾锤走纹样）→ <b>抛光轮</b>（磁力/滚筒抛光提亮）→ 成品检验。</p><p>标准覆盖「能配料并使用熔金机」「能使用磁力抛光机、滚筒抛光机抛光首饰」「能检验抛光的工艺质量」——左侧点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['炉温', 't'], ['锤击档', 'hm'], ['成色状态', 'cl'], ['工序进度', 'fs'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.furnaceT} ℃`);
      hud.set('hm', `${P.hammer} 档`);
      hud.set('cl', overheatOn() ? '过火氧化 ⚠' : '金黄正常 ✓');
      hud.set('fs', `${state.sort.progress}/${SORT_STEPS.length}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2, 11, 26], tgt: [1, 6, 0] },
});
CHAPTERS.push({
  title: '配料熔金（过火分支）',
  lesson: `<p><b>配料熔金</b>（标准「能配料并使用熔金机」）：按成色配料入坩埚熔化。金熔点 <b>1064 ℃</b>——炉温滑块升至熔点以上持续加热即<b>过火氧化</b>：金料发暗发脆成色受损。</p><p><b>分支演示</b>：炉温 1000 → 金黄正常；升至 1080 或注入过火 → 暗红氧化告警（戒指与样板同步色变）。测温仪读数联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '炉温', min: SPEC.tMin, max: SPEC.tMax, step: 10, value: P.furnaceT, unit: ' ℃', fmt: (v) => String(v), onInput: (v) => { P.furnaceT = v; applyOverheat(); this._sync(); } }));
    c.appendChild(mkChips([['ok', '炉温 1000（正常）'], ['over', '过火 1080']], P.furnaceT > SPEC.tMelt ? 'over' : 'ok', (k) => { P.furnaceT = k === 'over' ? 1080 : 1000; applyOverheat(); this._sync(); }));
    c.appendChild(mkWideBtn('过火氧化复核', () => checkOverheat(), true));
    const hud = hudCard([
      ['炉温', 't'], ['金熔点', 'tm'], ['成色状态', 'cl'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('t', `${P.furnaceT} ℃`);
      hud.set('tm', `${SPEC.tMelt} ℃`);
      hud.set('cl', overheatOn() ? '氧化发暗 ⚠' : '金黄 ✓');
      hud.set('act', overheatOn() ? '停火降温重熔' : '可浇铸');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-5, 8, 8], tgt: [-10, 5, 0.6] },
});
CHAPTERS.push({
  title: '浇铸成型',
  lesson: `<p><b>浇铸</b>：金液沿浇口匀速倾倒进预热模腔——断流产生冷隔、冷模产生气孔。点「开始浇铸」看金液流动画：坩埚倾倒→金液流→模腔充满→毛坯成形。</p><p>浇铸毛坯转压片机轧制片材，或直接进錾刻（ depending 制品类型）——工艺链路见第 6 章排序练习。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('开始浇铸', () => pourRun(), true));
    const hud = hudCard([
      ['浇铸状态', 'po'], ['模腔', 'md'], ['毛坯', 'bl'], ['缺陷预防', 'df'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('po', state.pouring ? '浇铸中' : castRing && castRing.visible ? '已完成' : '待浇铸');
      hud.set('md', '已预热');
      hud.set('bl', castRing && castRing.visible ? '已成形' : '—');
      hud.set('df', '预热防冷隔气孔');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3, 4, 6.5], tgt: [-5.5, 1.8, 1.5] },
});
CHAPTERS.push({
  title: '压片与錾刻（力度联动）',
  lesson: `<p><b>压片机</b>轧制片材：逐道次减小辊隙防裂纹（一次大变形量会裂）。<b>錾刻</b>：錾刀沿纹样走、錾锤按档施力——<b>锤击力度滑块</b>（1~5 档）联动錾锤摆幅：过重击穿片材，过轻纹样浅。</p><p>观察錾刻台錾锤摆动动画随力度档变化——力度选择依赖片材厚度与纹样深浅。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '錾锤力度档', min: SPEC.hammerMin, max: SPEC.hammerMax, step: 1, value: P.hammer, unit: ' 档', fmt: (v) => String(v), onInput: (v) => { P.hammer = v; this._sync(); } }));
    const hud = hudCard([
      ['力度档', 'hm'], ['摆幅', 'sw'], ['片厚要求', 'th'], ['击穿风险', 'rk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('hm', `${P.hammer} 档`);
      hud.set('sw', ['很轻', '轻', '适中', '重', '很重'][P.hammer - 1]);
      hud.set('th', '≥0.5 mm');
      hud.set('rk', P.hammer >= 5 ? '高 ⚠' : P.hammer >= 4 ? '中' : '低');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3.5, 6, 6.5], tgt: [5, 2.6, 1.8] },
});
CHAPTERS.push({
  title: '抛光与检验',
  lesson: `<p>标准「能使用磁力抛光机、滚筒抛光机抛光首饰」「能检验磁力抛光和滚筒抛光的工艺质量」：抛光轮旋转提亮表面，检验两项——<b>光亮度</b>达标与<b>无划痕</b>。</p><p>抛光轮随锤击档变速旋转（示意）；成品戒指挂架展示：正常金黄 / 过火暗红两态对照（第 2 章分支联动）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['抛光轮', 'pw'], ['光亮度', 'br'], ['划痕检查', 'sc'], ['成色对照', 'cs'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('pw', '旋转中');
      hud.set('br', '达标');
      hud.set('sc', '无划痕');
      hud.set('cs', overheatOn() ? '过火暗红 ⚠' : '金黄正常');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [8, 6, 5], tgt: [11, 3.5, 0] },
});
CHAPTERS.push({
  title: '制作工序排序练习',
  lesson: `<p>首饰制作五步工序：<b>① 配料熔金 → ② 浇铸成毛坯 → ③ 压片轧制 → ④ 錾刻成形 → ⑤ 抛光检验</b>。跳步后果：成色偏差、冷隔气孔、无法錾纹、击穿片材。</p><p>下方排序练习按正确顺序点选，错序即时<b>工序告警</b>并说明原因——全部完成检验合格交付。</p>`,
  mount(c) {
    c.appendChild(buildSortBox());
    const hud = hudCard([
      ['工序进度', 'fp'], ['当前步', 'cur'], ['工序告警', 'al'], ['下一步', 'nx'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fp', `${state.sort.progress}/${SORT_STEPS.length}`);
      hud.set('cur', SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].name.replace(/^[①-⑤] /, '') : '已闭环');
      hud.set('al', state.sort.lastWrong ? '有（见提示）' : '无');
      hud.set('nx', SORT_STEPS[state.sort.progress] ? SORT_STEPS[state.sort.progress].name.replace(/^[①-⑤] /, '') : '完成');
    };
    this._sync();
    this._timer = 0;
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 10, 10], tgt: [2, 6, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：过火氧化、浇铸预热、錾刻力度、抛光检验、压片道次与浇铸断流。六题全对，贵金属首饰制作的工艺要点就算过关了。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 13, 30], tgt: [1, 5, 0] },
});
function resetAll() {
  clearAlarm();
  P.furnaceT = 1000;
  P.hammer = 3;
  P.overheat = false;
  state.pouring = false;
  state.pourT = 0;
  state.formed = false;
  if (pourStream) pourStream.visible = false;
  if (castRing) castRing.visible = false;
  applyOverheat();
  sortReset();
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
    const key = 'edulab-gjsw-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'furnace-near', 'mold-near', 'chase-near', 'polish-near', 'ring-near', 'sample-near', 'pyro-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 1) { P.furnaceT = 1080; applyOverheat(); }
    if (i === 2) { castRing.visible = true; }
    if (i === 5) { state.sort.progress = 4; }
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
  stepJewel(0.001);
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}
const clock = new THREE.Clock();
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepJewel(dt);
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

/* ============================== 调试 API ============================== */

window.__gjJewelry = {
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
  setParams(o) { Object.assign(P, o); applyOverheat(); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  pourRun,
  checkOverheat,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      furnaceT: P.furnaceT,
      hammer: P.hammer,
      overheat: overheatOn(),
      pouring: state.pouring,
      formed: castRing ? castRing.visible : false,
      alarm: state.alarm,
      sort: { progress: state.sort.progress, done: state.sort.done, lastWrong: state.sort.lastWrong, msg: state.sort.msg.slice(0, 60) },
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};
/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  furnaceBuild();
  moldBuild();
  millBuild();
  chasingBuild();
  polishBuild();
  ringBuild();
  sampleBuild();
  pyroBuild();
  bindParts(machine);
  scene.add(machine);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjJewelry.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-jewelry-making] boot failed:', err);
}
