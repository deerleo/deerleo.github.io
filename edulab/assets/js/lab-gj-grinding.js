/* EduLab · 工匠学院 lab-gj-grinding.js — 磨削加工三维互动实训（机械加工方向·外圆磨床）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型。由细长轴车削版复制改编（GJ-06 批 GJ-48）。
   培训依据：《数控铣工国家职业标准》（2008 版·教学参考），来源：人力资源社会保障部颁布。
     依据引用口径：只标注标准名称与编码，不编造条目号（磨工专项标准未入库，按机械加工系既有兜底口径标注——与 boring/gear-machining 同口径）；
     术语（砂轮/磨头/双顶尖/粗磨/精磨/光磨/磨削烧伤/表面粗糙度 Ra）与通用磨削教材一致。
   教学核心：精密外圆磨削（φ32→φ30 h6）——
     工件转速/径向进给/光磨次数 → 表面粗糙度 Ra（0.4~1.6μm 精磨区间）读数联动；
     磨削火花粒子（橙红）+冷却液喷嘴；
     分支：高转速+关冷却液 → 磨削烧伤色变告警（双向断言）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学型数控车床基准（公开样本口径；细长轴工况收紧转速上限）
const SPEC = {
  swingDia: 360,      // 床身上最大回转直径 φ360
  speedMin: 60,       // 磨床工件转速常用 60~180 r/min
  speedMax: 200,
  motorKw: 7.5,       // 砂轮电机 7.5 kW
  wheelSpeed: 30,     // 砂轮线速度 30 m/s（额定）
};

// 用户可调参数（跨章共享；重置按钮复位）——导程 pitch 为本变体新增
const P = { S: 120, feed: 8, sparkout: 3, coolant: true, wear: 0 }; // 工件转速 rpm / 径向进给 mm/min / 光磨次数 / 冷却液
const PITCHES = [1.5, 2, 2.5]; // 螺纹导程选项（单线，导程=螺距）

// 工件几何基准（mm）：毛坯 φ50×400 传动轴，一夹一顶跨卡盘-尾座；工件坐标系原点 = 自由端面中心
const STOCK_R = 16;          // 毛坯半径 mm（φ32 磨削毛坯）
const STOCK_LEN = 400;       // 毛坯总长 mm（长径比 12.5）
const N_ST = 201;            // 剖面站位数（每 2 mm 一站）
const FACE_X = 0.35;         // 自由端面（Z0）在场景中的 x（卡盘前端 -3.65 + 400mm）
const CTR_Y = 6.0;           // 主轴中心线高度
const CHUCK_X = -3.9;        // 卡盘中心 x
const TURRET_Z = -1.9;       // 刀塔中心 z（工件后方，后移避让尾座）
const THREAD_Z0 = -44;       // 螺纹段起点（mm，靠近自由端）
const THREAD_Z1 = -6;        // 螺纹段终点（mm）
const GROOVE_Z = -52;        // 退刀槽中心（mm，螺纹端内侧越程槽）
const GROOVE_W = 5;          // 槽宽 mm

// 场景坐标换算：工件坐标 z(mm，端面为 0，向主轴为负) → 场景 x
const zToX = (z) => FACE_X - z * U;

/* 演示程序（直径编程，教学用精简框架）：磨削循环 = 粗磨 → 精磨 → 光磨×sparkout（砂轮无轴向排刀） */
function mkGrindProgram() {
  const lines = [
    { n: 'O0008', code: 'O0008（外圆磨削·粗磨→精磨→光磨）', m: 'title' },
    { n: 'N10', code: 'G50 S200', cm: '工件转速钳制（磨削烧伤防护）' },
    { n: 'N20', code: 'M03 S120', cm: '工件正转 120 r/min（头架主轴）', spin: 120 },
    { n: 'N30', code: 'G00 X34. Z2.', cm: '砂轮快速进给至循环起点', x: 34, z: 2, rapid: true },
    { n: 'N40', code: 'G01 X31.2 F12', cm: '粗磨第一行程（径向余量 0.4mm×2）', x: 31.2, z: -360, f: 0.2, grind: 1 },
    { n: 'N50', code: 'G00 X34.', cm: '砂轮快速退回', x: 34, z: -360, rapid: true },
    { n: 'N60', code: 'G00 Z2.', cm: '返回循环起点', x: 34, z: 2, rapid: true },
    { n: 'N70', code: 'G01 X30.4 F8', cm: '粗磨第二行程（余量 0.4mm×2）', x: 30.4, z: -360, f: 0.12, grind: 2 },
    { n: 'N80', code: 'G00 X34.', cm: '砂轮快速退回', x: 34, z: -360, rapid: true },
    { n: 'N90', code: 'G00 Z2.', cm: '返回循环起点', x: 34, z: 2, rapid: true },
    { n: 'N100', code: 'G01 X30.0 F5', cm: '精磨至公称尺寸 φ30（余量 0.2mm×2）', x: 30, z: -360, f: 0.08, grind: 3 },
  ];
  let no = 110;
  for (let k = 0; k < P.sparkout; k++) {
    lines.push({ n: 'N' + no, code: 'G01 Z-360. F1.5', cm: `光磨第 ${k + 1} 行程（无径向进给，消除弹性让刀）`, x: 30, z: -360, f: 0.02, grind: 3 + k + 1, spark: true });
    no += 10;
  }
  lines.push({ n: 'N' + no, code: 'G00 X60. Z40.', cm: '砂轮退出至安全位', x: 60, z: 40, rapid: true });
  no += 10;
  lines.push({ n: 'N' + no, code: 'M09', cm: '关冷却液', cool: false });
  no += 10;
  lines.push({ n: 'N' + no, code: 'M05', cm: '工件停转', stop: true });
  no += 10;
  lines.push({ n: 'N' + no, code: 'M30', cm: '程序结束·光标复位', end: true });
  return lines;
}
let PROGRAM = mkGrindProgram();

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 数控车床。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  // 深色棚拍背景（渐变 CanvasTexture，工艺标准：深色背景高对比）
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x10161d, 42, 95);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 13, 22);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 7.8, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -24; keyLight.shadow.camera.right = 24;
  keyLight.shadow.camera.top = 24; keyLight.shadow.camera.bottom = -24;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 10, -12);
  scene.add(fill);
  // 车间顶灯：冷白点光补台
  const topl = new THREE.PointLight(0xe8f1fa, 60, 46, 2);
  topl.position.set(0, 17, 5);
  scene.add(topl);
}

/* 深青渐变棚拍背景（程序化，零外部资产） */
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

/* 程序化环境贴图（PMREM）：竖直渐变天穹 + 两块亮板，金属件反射来源 */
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

/* ============================== 材质工厂（分层：主体 Physical / 次要 Standard / 发光 emissive） ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
// 主体：护罩漆面（Physical + clearcoat，金属度低防反射发黑）
const CM = {
  shell: () => new THREE.MeshPhysicalMaterial({ color: 0xd4d9dc, roughness: 0.42, metalness: 0.08, clearcoat: 0.7, clearcoatRoughness: 0.24 }),
  shellDark: () => new THREE.MeshPhysicalMaterial({ color: 0x3c4650, roughness: 0.5, metalness: 0.14, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  panel: () => new THREE.MeshPhysicalMaterial({ color: 0x99a4ab, roughness: 0.44, metalness: 0.1, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  base: () => stdMat(0x2f363d, 0.62, 0.3),
  bedIron: () => stdMat(0x46525c, 0.68, 0.28),
  way: () => stdMat(0xb9c2c9, 0.3, 0.85),
  spindle: () => stdMat(0xb8bec4, 0.32, 0.85),
  chuck: () => stdMat(0x4d545c, 0.42, 0.8),
  jaw: () => stdMat(0x646b73, 0.38, 0.78),
  turret: () => new THREE.MeshPhysicalMaterial({ color: 0x46525e, roughness: 0.46, metalness: 0.2, clearcoat: 0.45, clearcoatRoughness: 0.3 }),
  toolShank: () => stdMat(0x44484e, 0.5, 0.6),
  carbide: () => stdMat(0xc9a24a, 0.35, 0.5),
  dial: () => stdMat(0x24292e, 0.5, 0.4),
  handle: () => stdMat(0xb04a3a, 0.5, 0.3),
  rubber: () => stdMat(0x272b30, 0.9, 0),
  seam: () => stdMat(0x232a30, 0.7, 0.2),
  plate: () => stdMat(0x9aa2a8, 0.4, 0.6),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.14, transmission: 0.6, ior: 1.5, depthWrite: false, side: THREE.DoubleSide }),
  lampGreen: () => new THREE.MeshStandardMaterial({ color: 0x1d3a28, emissive: 0x2fae5e, emissiveIntensity: 1.6, roughness: 0.4 }),
  lampRed: () => new THREE.MeshStandardMaterial({ color: 0x3a1d1d, emissive: 0xd9483a, emissiveIntensity: 0.4, roughness: 0.4 }),
  lcd: null, // 程序化屏幕贴图材质（buildPanelScreen 内创建）
  stock: () => new THREE.MeshStandardMaterial({ color: 0x8b929a, roughness: 0.5, metalness: 0.72, map: null }),
  wheel: () => new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.85, metalness: 0.1 }), // 砂轮（灰白磨料）
};

function mesh(geo, mat, opts = {}) {
  const o = new THREE.Mesh(geo, mat);
  if (opts.p) o.position.set(...opts.p);
  if (opts.r) o.rotation.set(...opts.r);
  if (opts.s) o.scale.setScalar(opts.s);
  o.castShadow = !!opts.cast;
  o.receiveShadow = !!opts.recv;
  if (opts.name) o.name = opts.name;
  return o;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 32, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

/* 极简几何合并：转 non-indexed 后拼接 position/normal/uv，同类小细节合一个 mesh 控 draw call */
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
/* 批量小件烘焙：[geo, x?, y?, z?, rx?, ry?, rz?] → 单 mesh（共享材质） */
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
  { key: 'headstock', name: '头架（主轴箱）', anchor: [-7.0, 8.4, 1.2], desc: '磨床头架：带动工件低速旋转（60~200 r/min），拨盘+鸡心夹带动工件与主轴同步回转——磨削的主运动在砂轮，工件只做圆周进给。' },
  { key: 'chuck', name: '拨盘与鸡心夹', anchor: [-3.9, 7.6, 1.2], desc: '头架端传动件：拨盘旋转通过鸡心夹带动工件——外圆磨床不用卡盘夹紧（避免夹紧变形），两端都用顶尖支承。' },
  { key: 'workpiece', name: '磨削轴工件', anchor: [0.4, 6.9, 0.4], desc: 'φ32×400 毛坯磨至 φ30 h6：磨削是精加工最后一道工序，余量小（0.4~0.6mm），磨后尺寸精度 IT6、Ra 0.4~1.6μm。' },
  { key: 'turret', name: '砂轮磨头', anchor: [0.2, 7.6, -1.9], desc: '砂轮主轴箱：砂轮线速度 30m/s 高速旋转，磨料切削刃切除微薄切屑——磨头沿导轨纵向进给、径向切入。' },
  { key: 'toolpost', name: '砂轮与罩壳', anchor: [-0.8, 6.7, -0.7], desc: '砂轮（氧化铝磨料）+安全罩壳：砂轮是高速旋转件，法兰盘装夹必须平衡——罩壳挡飞屑也是安全第一道防线。' },
  { key: 'follower', name: '冷却液系统', anchor: [0.6, 6.9, 0.9], desc: '冷却液喷嘴对准磨削点：磨削温度高（磨屑细小易塞气孔），冷却液承担降温、清洗与防锈——关液磨削必烧伤（本页第 6 章演示）。' },
  { key: 'tailstock', name: '尾座（后顶尖）', anchor: [2.55, 7.6, 0.8], desc: '双顶尖支承的后端：顶尖顶住轴端中心孔——磨削力小但顶尖精度直接复映到工件，故用死顶尖/活顶尖按精度选。' },
  { key: 'enclosure', name: '全封闭防护罩', anchor: [2.2, 11.0, 1.6], desc: '磨床全封闭防护：磨屑微粒+冷却液雾全被挡住——砂轮爆裂是磨床最严重事故，防护门是最后一道屏障。' },
  { key: 'bed', name: '床身与导轨', anchor: [1.5, 4.6, 1.6], desc: '磨床床身导轨精度要求最高（液压驱动平稳）：导轨误差直接复映到工件母线直线度。' },
  { key: 'panel', name: '磨床操作面板', anchor: [4.3, 10.2, 1.7], desc: '磨削用量三要素在这里调：工件转速、砂轮径向进给、光磨次数——以及冷却液开关。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 整机建模 ============================== */

const machine = new THREE.Group();
let spindleGroup, chuckGroup, chuckJaws = [], stockGroup, stockMesh, faceCap;
let turretDisc, carriage, toolArm, toolHolder, toolBit, toolTip;
let wheelDisc = null, coolantNozzle = null, coolantStream = null;
let tailstock, doorPanel, ledGreen, ledRed;
let followerRollTop, followerRollSide, bulgeMesh;
let panelScreenMat, chipMesh;

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(60, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const edge = mesh(new THREE.RingGeometry(52, 53, 64), new THREE.MeshBasicMaterial({ color: 0x3d4a55, transparent: true, opacity: 0.5 }), { r: [-Math.PI / 2, 0, 0], p: [0, 0.01, 0] });
  // 防滑格纹（淡线，贴地）
  const lines = [];
  for (let i = -5; i <= 5; i++) {
    lines.push([box(0.04, 0.01, 19), i * 2.4, 0.02, 0]);
    lines.push([box(24, 0.01, 0.04), 0, 0.02, i * 1.7]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.35 }));
  scene.add(groundDisc, edge, groundDisc.userData.grid);
}

/* 底座 + 床身 + 导轨（垂直堆叠：底座 0..1.4 → 床身 1.4..3.6 → 导轨顶 3.9 → 中心线 6.0） */
function bedBuild() {
  const g = partGroup('base');
  g.add(mesh(box(17.5, 1.4, 4.8), CM.base(), { p: [-0.6, 0.7, 0], cast: true, recv: true }));
  g.add(mesh(box(17.3, 0.22, 4.6), CM.seam(), { p: [-0.6, 1.5, 0] }));
  // 底座地脚螺栓座
  g.add(bakedMesh([
    [cyl(0.36, 0.42, 0.24, 20), -7.4, 0.12, 1.9],
    [cyl(0.36, 0.42, 0.24, 20), -7.4, 0.12, -1.9],
    [cyl(0.36, 0.42, 0.24, 20), 6.4, 0.12, 1.9],
    [cyl(0.36, 0.42, 0.24, 20), 6.4, 0.12, -1.9],
  ], CM.base()));
  const bed = new THREE.Group(); bed.name = 'part-bed';
  // 床身铸件（平床身）
  bed.add(mesh(box(15.2, 2.2, 3.9), CM.bedIron(), { p: [-0.4, 2.5, 0], cast: true, recv: true }));
  // 两条平导轨（亮金属棱条，顶面 y≈3.9）
  bed.add(bakedMesh([
    [box(15.2, 0.4, 0.5), -0.4, 3.7, 0.9],
    [box(15.2, 0.4, 0.5), -0.4, 3.7, -0.9],
    [box(15.2, 0.2, 0.62), -0.4, 3.5, 0.9],
    [box(15.2, 0.2, 0.62), -0.4, 3.5, -0.9],
  ], CM.way()));
  // 床身侧壁分缝与铭牌
  bed.add(bakedMesh([
    [box(15.24, 0.06, 0.06), -0.4, 2.5, 1.97],
    [box(15.24, 0.06, 0.06), -0.4, 1.7, 1.97],
    [box(0.06, 2.2, 0.06), -4.6, 2.5, 1.97],
    [box(0.06, 2.2, 0.06), 3.4, 2.5, 1.97],
  ], CM.seam()));
  bed.add(mesh(box(1.5, 0.5, 0.06), CM.plate(), { p: [2.2, 2.6, 1.98] }));
  bed.add(mesh(box(1.32, 0.36, 0.07), CM.shell(), { p: [2.2, 2.6, 2.0] }));
  machine.add(bed);
}

/* 主轴箱 + 卡盘 + 毛坯（主轴箱 1.4..7.4，中心线 6.0 穿箱体前脸） */
function headstockBuild() {
  const g = partGroup('headstock');
  g.add(mesh(box(5.0, 6.0, 4.3), CM.shell(), { p: [-7.0, 4.4, 0], cast: true, recv: true }));
  g.add(mesh(box(5.1, 0.4, 4.4), CM.shellDark(), { p: [-7.0, 7.4, 0], cast: true }));
  // 前面板层次：两块浅灰凸面板 + 中央竖缝 + 上下横缝
  g.add(mesh(box(2.2, 4.6, 0.1), CM.panel(), { p: [-8.05, 4.4, 2.17], cast: true }));
  g.add(mesh(box(2.2, 4.6, 0.1), CM.panel(), { p: [-5.95, 4.4, 2.17], cast: true }));
  g.add(bakedMesh([
    [box(0.1, 5.6, 0.08), -7.0, 4.4, 2.24],
    [box(5.04, 0.07, 0.08), -7.0, 6.9, 2.24],
    [box(5.04, 0.07, 0.08), -7.0, 2.2, 2.24],
  ], CM.seam()));
  // 观察油窗 + 铭牌
  g.add(mesh(cyl(0.3, 0.3, 0.06, 40), CM.glass(), { p: [-7.0, 5.8, 2.24], r: [Math.PI / 2, 0, 0] }));
  g.add(mesh(cyl(0.34, 0.34, 0.05, 40), CM.plate(), { p: [-7.0, 5.8, 2.22], r: [Math.PI / 2, 0, 0] }));
  g.add(mesh(box(1.2, 0.55, 0.05), CM.plate(), { p: [-7.0, 3.0, 2.26] }));
  g.add(mesh(box(1.02, 0.38, 0.06), CM.shell(), { p: [-7.0, 3.0, 2.28] }));
  // 主轴 + 卡盘（part-chuck 组：主轴端 -4.46..-3.74，卡盘 -4.2..-3.4，端面压环 -3.36）
  spindleGroup = new THREE.Group();
  spindleGroup.name = 'part-chuck';
  spindleGroup.position.set(-4.1, CTR_Y, 0);
  spindleGroup.add(mesh(cyl(0.62, 0.62, 0.72, 44), CM.spindle(), { r: [0, 0, Math.PI / 2], cast: true }));
  chuckGroup = new THREE.Group();
  chuckGroup.position.x = 0.3;
  chuckGroup.add(mesh(cyl(0.95, 1.02, 0.8, 52), CM.chuck(), { r: [0, 0, Math.PI / 2], cast: true }));
  chuckGroup.add(mesh(cyl(0.9, 0.9, 0.1, 52), CM.chuck(), { p: [0.44, 0, 0], r: [0, 0, Math.PI / 2] }));
  chuckGroup.add(mesh(cyl(0.2, 0.2, 0.14, 28), stdMat(0x1d2125, 0.6, 0.5), { p: [0.5, 0, 0], r: [0, 0, Math.PI / 2] }));
  chuckGroup.add(mesh(cyl(1.03, 1.03, 0.34, 52), CM.chuck(), { p: [0.23, 0, 0], r: [0, 0, Math.PI / 2] }));
  // 三爪（120° 布置，夹持 φ50，前伸到卡盘端面外）
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const jaw = mesh(box(0.34, 0.34, 0.62), CM.jaw(), { cast: true });
    jaw.position.set(0.5, Math.cos(a) * 0.42, Math.sin(a) * 0.42);
    jaw.rotation.x = -a;
    chuckGroup.add(jaw);
    chuckJaws.push(jaw);
  }
  spindleGroup.add(chuckGroup);
  g.add(spindleGroup);
  // 主轴箱尾部电机罩
  g.add(mesh(box(1.6, 2.4, 1.8), CM.shellDark(), { p: [-9.6, 4.4, 0], cast: true }));
}

/* 毛坯工件（剖面轮廓 → LatheGeometry 重建） */
function stockBuild() {
  stockGroup = new THREE.Group();
  stockGroup.name = 'part-workpiece';
  stockMesh = mesh(new THREE.CylinderGeometry(1, 1, 1, 64, 1), CM.stock(), { cast: true });
  stockMesh.geometry.dispose();
  stockMesh.geometry = buildStockGeo();
  stockGroup.add(stockMesh);
  // 端面贴图
  faceCap = mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.6, map: ensureFaceTex() }), { r: [0, Math.PI / 2, 0], cast: true });
  stockGroup.add(faceCap);
  machine.add(stockGroup);
  resetWorkpiece(true);
}

/* 工件表面 Canvas 纹理（横轴=圆周，纵轴=轴向站位；车过的区间画进刀纹） */
const surfCanvas = document.createElement('canvas');
surfCanvas.width = 512; surfCanvas.height = 256;
const surfCtx = surfCanvas.getContext('2d');
let surfaceTex = null;
let rngSeed = 20261119;
function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return (rngSeed - 1) / 2147483646; }

function paintStockSurface() {
  surfCtx.fillStyle = '#6f7479';
  surfCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 800; i++) {
    const x = rnd() * 512, y = rnd() * 256, w = 8 + rnd() * 40;
    surfCtx.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '20,24,28'},${0.04 + rnd() * 0.07})`;
    surfCtx.fillRect(x, y, w, 1.5 + rnd() * 2);
  }
}
// 在站位 [i0..i1] 区间画一刀新鲜表面：f 大→纹粗，v 偏低→发灰起鳞
// 画布映射：canvas y=0（顶）= 端面站位 0，向下依次进入卡盘端
function paintRegion(i0, i1, opts) {
  const { f, vFactor, vib } = opts;
  const ctx = surfCtx;
  const y0 = Math.max(0, Math.round((i0 / N_ST) * 256));
  const y1 = Math.min(256, Math.round(((i1 + 1) / N_ST) * 256));
  if (y1 <= y0) return;
  const bright = Math.round(120 + 110 * vFactor);
  ctx.fillStyle = `rgb(${bright},${bright},${Math.min(255, bright + 6)})`;
  ctx.fillRect(0, y0, 512, y1 - y0);
  const fStep = Math.max(1.5, f * 640);
  for (let y = y0; y < y1; y += fStep) {
    ctx.fillStyle = `rgba(30,34,40,${0.14 + 0.2 * (1 - vFactor)})`;
    ctx.fillRect(0, y, 512, Math.max(1, fStep * 0.34));
  }
  const speckN = Math.round((y1 - y0) * (0.8 + (1 - vFactor) * 3));
  for (let i = 0; i < speckN; i++) {
    const x = rnd() * 512, y = y0 + rnd() * (y1 - y0), s = 1 + rnd() * 3;
    ctx.fillStyle = `rgba(${rnd() > 0.5 ? '250,250,255' : '25,28,34'},${0.1 + rnd() * 0.3})`;
    ctx.fillRect(x, y, s, s);
  }
  if (vib) {
    for (let y = y0; y < y1; y += 6) {
      ctx.fillStyle = 'rgba(40,26,26,0.26)';
      ctx.fillRect(0, y, 512, 3);
    }
  }
  if (surfaceTex) surfaceTex.needsUpdate = true;
}
const passRegions = [];
function repaintAllSurface() {
  paintStockSurface();
  for (const rg of passRegions) paintRegion(rg.i0, Math.min(rg.i1, N_ST - 1), rg);
  if (surfaceTex) surfaceTex.needsUpdate = true;
}
function ensureSurfaceTex() {
  paintStockSurface();
  surfaceTex = new THREE.CanvasTexture(surfCanvas);
  surfaceTex.colorSpace = THREE.SRGBColorSpace;
  surfaceTex.wrapS = THREE.RepeatWrapping;
  surfaceTex.anisotropy = 8;
  CM.stock().map = surfaceTex;
  CM.stock().needsUpdate = true;
  return surfaceTex;
}

/* 端面贴图：毛坯面 / 车光面 两态 */
const faceCanvas = document.createElement('canvas');
faceCanvas.width = faceCanvas.height = 128;
const faceCtx = faceCanvas.getContext('2d');
let faceTex = null;
function paintFace(kind) {
  const c = faceCtx, R = 64;
  const img = c.createRadialGradient(R, R, 0, R, R, R);
  img.addColorStop(0, kind === 'fresh' ? '#e2e6ea' : '#8f959c');
  img.addColorStop(0.72, kind === 'fresh' ? '#d3d9de' : '#7d848c');
  img.addColorStop(1, kind === 'fresh' ? '#b7bec5' : '#666d75');
  c.fillStyle = img;
  c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 44; i++) {
    const r = 6 + rnd() * 56, a = rnd() * Math.PI * 2;
    c.strokeStyle = `rgba(${kind === 'fresh' ? '60,66,74' : '40,44,50'},${0.07 + rnd() * 0.13})`;
    c.beginPath();
    c.arc(R, R, r, a, a + 0.6 + rnd());
    c.stroke();
  }
  if (faceTex) faceTex.needsUpdate = true;
}
function ensureFaceTex() {
  paintFace('raw');
  faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  return faceTex;
}

/* 工件状态与剖面重建 */
const WP = {
  r: new Float32Array(N_ST),   // 每站半径 mm
  cutLen: 0,                   // 已车外圆的最远 -Z（mm）
  faced: false,
  cutVol: 0,
  passes: [],
};
function buildStockGeo() {
  const pts = [];
  // 站位 0 = 端面（场景 x 大），站位 N_ST-1 = 卡盘端（x 小）：Lathe 点序沿 +Y，旋转后 +Y→+X
  for (let i = N_ST - 1; i >= 0; i--) pts.push(new THREE.Vector2(Math.max(WP.r[i], 0.5) * U, (N_ST - 1 - i) * 2 * U));
  pts.push(new THREE.Vector2(0.5 * U, (N_ST - 1) * 2 * U)); // 端面收口（φ1mm 视觉极小）
  const g = new THREE.LatheGeometry(pts, 64);
  g.rotateZ(-Math.PI / 2);
  g.translate(FACE_X - STOCK_LEN * U, 0, 0); // 卡盘端对齐 FACE_X - 1.8，端面落在 FACE_X
  return g;
}
function rebuildWork() {
  stockMesh.geometry.dispose();
  stockMesh.geometry = buildStockGeo();
  faceCap.position.set(FACE_X + 0.006, 0, 0);
  const rFace = Math.max(WP.r[0], 0.5) * U;
  faceCap.scale.setScalar(rFace);
}
function resetWorkpiece(silent) {
  for (let i = 0; i < N_ST; i++) WP.r[i] = STOCK_R;
  WP.cutLen = 0; WP.faced = false; WP.cutVol = 0;
  passRegions.length = 0;
  paintStockSurface();
  if (surfaceTex) surfaceTex.needsUpdate = true;
  paintFace('raw');
  stockMesh.material.roughness = 0.5;
  stockGroup.position.set(0, CTR_Y, 0);
  rebuildWork();
  if (!silent) toast('工件复位：毛坯 φ32×400 磨削轴', 'ok');
}

/* 回转刀塔（四工位）+ 滑板 + 车刀（滑板 4.0..5.1，刀塔盘 5.1..6.8，刀具在中心线 6.0 高度伸向工件） */
function turretBuild() {
  carriage = new THREE.Group(); // 滑板（沿场景 X = 工件 Z 向移动；z 向收窄以避让尾座）
  carriage.position.set(-1.9, 0, 0);
  // 下滑板（贴导轨，底面落在导轨顶 3.9）
  carriage.add(mesh(box(2.6, 0.62, 1.5), CM.bedIron(), { p: [0, 4.21, 0.1], cast: true, recv: true }));
  // 上滑板 + 分层缝
  carriage.add(mesh(box(2.2, 0.5, 1.3), CM.shellDark(), { p: [0, 4.77, 0.1], cast: true }));
  carriage.add(bakedMesh([
    [box(2.24, 0.05, 0.05), 0, 4.55, 0.66],
    [box(2.24, 0.05, 0.05), 0, 4.55, -0.46],
  ], CM.seam()));
  // 丝杠箱（滑板后侧）
  carriage.add(mesh(box(2.0, 0.72, 0.7), CM.shell(), { p: [0, 4.9, -0.75], cast: true }));
  const tg = new THREE.Group(); tg.name = 'part-turret';
  // 磨头基座
  tg.add(mesh(box(1.9, 0.5, 1.7), CM.turret(), { p: [0, 5.37, TURRET_Z], cast: true }));
  // 磨头体：罩壳 + 主轴箱 + 砂轮主轴（rotation.x = 砂轮自转）
  turretDisc = new THREE.Group();
  turretDisc.position.set(0, 5.95, TURRET_Z);
  turretDisc.add(mesh(box(1.5, 1.15, 1.3), CM.turret(), { p: [0, 0.1, 0.45], cast: true })); // 磨头体
  // 磨头支架臂 ×2（磨头体 → 砂轮法兰，向前伸到切点）
  turretDisc.add(bakedMesh([
    [box(0.16, 0.6, 1.15), -0.32, -0.12, 0.62],
    [box(0.16, 0.6, 1.15), 0.32, -0.12, 0.62],
  ], CM.shellDark()));
  turretDisc.add(mesh(cyl(0.1, 0.1, 0.6, 20), CM.dial(), { r: [0, 0, Math.PI / 2], p: [0, 0, 1.12], cast: true })); // 砂轮主轴（沿 X）
  const wheel = mesh(cyl(0.62, 0.62, 0.2, 52), CM.wheel(), { r: [0, 0, Math.PI / 2], p: [0, 0, 1.12], cast: true });
  turretDisc.add(wheel);
  wheelDisc = wheel;
  // 砂轮罩壳（半环壳绕 X 轴，罩住砂轮上半与外侧）
  turretDisc.add(mesh(new THREE.TorusGeometry(0.74, 0.05, 10, 40, Math.PI), CM.shellDark(), { r: [0, Math.PI / 2, 0], p: [0.16, 0, 1.12], cast: true }));
  turretDisc.add(mesh(box(0.1, 1.0, 0.55), CM.shellDark(), { p: [0.22, 0.18, 1.12], cast: true }));
  tg.add(turretDisc);
  carriage.add(tg);
  // 车刀组件（刀柄从刀盘前脸伸向工件，刀尖在中心线高度、距离=当前切削半径）
  toolArm = new THREE.Group();
  toolArm.name = 'part-toolpost';
  toolArm.position.set(0, CTR_Y, 0);
  const tl = toolArm;
  toolHolder = mesh(box(0.32, 0.3, 0.5), CM.toolShank(), { p: [0, 0.1, -0.55], cast: true });
  toolBit = new THREE.Group();
  toolBit.name = 'toolBit';
  toolBit.add(mesh(box(0.24, 0.16, 0.22), CM.toolShank(), { p: [0, 0, -0.2], cast: true }));
  toolBit.add(mesh(cyl(0.05, 0.05, 0.16, 14), CM.dial(), { p: [0, 0, -0.34], r: [0, 0, Math.PI / 2], cast: true }));
  tl.add(toolHolder, toolBit);
  carriage.add(tl);
  // 跟刀架（本变体新增：床鞍随动支承，两爪顶在车刀后方已加工面，抵抗切削力防让刀）
  const fg = new THREE.Group();
  fg.name = 'part-follower';
  fg.add(mesh(box(0.44, 1.3, 0.36), CM.turret(), { p: [0.62, 5.35, 0.72], cast: true }));
  fg.add(mesh(box(0.44, 0.32, 1.05), CM.turret(), { p: [0.62, 6.0, 0.42], cast: true }));
  fg.add(mesh(cyl(0.07, 0.07, 0.3, 12), CM.spindle(), { p: [0.62, 5.6, 0.52], r: [Math.PI / 2, 0, 0], cast: true }));
  // 两只支承爪滚轮：上爪 + 前爪，贴在 φ47 已加工外圆上（半径 0.235 + 滚轮 0.1）
  followerRollTop = mesh(cyl(0.1, 0.1, 0.16, 20), CM.way(), { p: [0.62, CTR_Y + 0.335, 0.16], r: [0, 0, Math.PI / 2], cast: true });
  followerRollSide = mesh(cyl(0.1, 0.1, 0.16, 20), CM.way(), { p: [0.62, CTR_Y, 0.335], r: [Math.PI / 2, 0, 0], cast: true });
  fg.add(followerRollTop, followerRollSide);
  carriage.add(fg);
  // 冷却液喷嘴（磨头罩前下方，指向磨削点）
  coolantNozzle = mesh(cyl(0.035, 0.05, 0.3, 12), CM.shellDark(), { p: [-0.3, 5.45, -0.55], r: [1.1, 0.2, 0], cast: true });
  carriage.add(coolantNozzle);
  coolantStream = mesh(cyl(0.018, 0.03, 0.85, 10), new THREE.MeshPhysicalMaterial({ color: 0x4a9fd9, transparent: true, opacity: 0.4, roughness: 0.2 }), { p: [-0.52, 5.2, -0.42], r: [0.75, 0.2, 0] });
  coolantStream.visible = P.coolant;
  carriage.add(coolantStream);
  machine.add(carriage);
  toolTip = toolBit;
}

/* 尾座（底座 3.9..4.4，箱体 4.4..6.8，套筒顶尖在中心线 6.0；x 向收窄避让刀塔行程）
   一夹一顶：顶紧时尾座前移（x 2.55，锥尖压住自由端面中心孔），松开时退回 2.88 */
function tailstockBuild() {
  tailstock = new THREE.Group();
  tailstock.name = 'part-tailstock';
  tailstock.position.set(2.88, 0, 0);
  tailstock.add(mesh(box(1.1, 0.5, 1.5), CM.shellDark(), { p: [0, 4.15, 0], cast: true }));
  tailstock.add(mesh(box(1.1, 2.4, 1.3), CM.shell(), { p: [0, 5.6, 0], cast: true, recv: true }));
  tailstock.add(mesh(box(1.0, 0.4, 1.1), CM.shellDark(), { p: [0, 6.95, 0], cast: true }));
  tailstock.add(bakedMesh([
    [box(1.14, 0.05, 0.05), 0, 5.0, 0.66],
    [box(1.14, 0.05, 0.05), 0, 6.2, 0.66],
  ], CM.seam()));
  // 套筒 + 顶尖（尖端朝 -X 指向自由端面）
  tailstock.add(mesh(cyl(0.3, 0.3, 2.0, 24), CM.spindle(), { r: [0, 0, Math.PI / 2], p: [-1.2, CTR_Y, 0], cast: true }));
  const tip = mesh(new THREE.ConeGeometry(0.13, 0.4, 20), CM.chuck(), { p: [-2.2, CTR_Y, 0] });
  tip.rotation.z = -Math.PI / 2; // ConeGeometry 尖端 +Y，转到 -X
  tailstock.add(tip);
  // 手轮 + 锁紧杆
  tailstock.add(mesh(cyl(0.34, 0.34, 0.14, 24), CM.dial(), { p: [0.75, CTR_Y, 0], r: [0, 0, Math.PI / 2] }));
  tailstock.add(mesh(cyl(0.05, 0.05, 0.6, 10), CM.handle(), { p: [0.2, 6.5, 0.75], r: [0.6, 0, 0] }));
  machine.add(tailstock);
}

/* 半封闭防护罩（钢框架 1.4..10.6 + 透明门，门可滑动开合；罩体包住刀塔行程） */
function enclosureBuild() {
  const g = new THREE.Group();
  g.name = 'part-enclosure';
  const frameMat = CM.shellDark();
  const Z_F = 2.95, Z_B = -2.85, X_L = -4.7, X_R = 3.4;
  // 钢框架立柱与横梁（烘焙合并）
  g.add(bakedMesh([
    [box(0.24, 9.2, 0.24), X_L, 6.0, Z_F],
    [box(0.24, 9.2, 0.24), X_L, 6.0, Z_B],
    [box(0.24, 9.2, 0.24), X_R, 6.0, Z_F],
    [box(0.24, 9.2, 0.24), X_R, 6.0, Z_B],
    [box(8.4, 0.24, 0.24), -0.65, 10.6, Z_F],
    [box(8.4, 0.24, 0.24), -0.65, 10.6, Z_B],
    [box(8.4, 0.24, 0.24), -0.65, 1.52, Z_F],
    [box(8.4, 0.24, 0.24), -0.65, 1.52, Z_B],
    [box(0.24, 0.24, 6.04), X_L, 10.6, 0.05],
    [box(0.24, 0.24, 6.04), X_R, 10.6, 0.05],
    [box(0.24, 0.24, 6.04), X_L, 1.52, 0.05],
    [box(0.24, 0.24, 6.04), X_R, 1.52, 0.05],
  ], frameMat));
  // 半透明顶盖 + 后墙 + 左端墙 + 前墙固定段（玻璃，不参与点选拾取）
  const gm = (geo, p) => { const m = mesh(geo, CM.glass(), { p }); m.userData.noPick = true; return m; };
  g.add(gm(box(8.1, 0.08, 5.7), [-0.65, 10.52, 0.05]));
  g.add(gm(box(8.1, 8.9, 0.08), [-0.65, 5.95, Z_B + 0.04]));
  g.add(gm(box(0.08, 8.9, 5.7), [X_L + 0.04, 5.95, 0.05]));
  g.add(gm(box(2.5, 8.9, 0.08), [2.12, 5.95, Z_F - 0.04]));
  g.add(gm(box(2.5, 8.9, 0.08), [-3.42, 5.95, Z_F - 0.04]));
  // 滑动防护门（前墙中段，可沿 X 滑开）
  doorPanel = new THREE.Group();
  doorPanel.add(gm(box(2.7, 8.6, 0.1), [0, 0, 0]));
  doorPanel.add(bakedMesh([
    [box(2.8, 0.22, 0.16), 0, 4.3, 0],
    [box(2.8, 0.22, 0.16), 0, -4.3, 0],
    [box(0.16, 8.6, 0.16), 1.35, 0, 0],
    [box(0.16, 8.6, 0.16), -1.35, 0, 0],
    [box(0.5, 0.09, 0.2), 1.0, 0, 0.14],
  ], frameMat));
  doorPanel.position.set(-0.65, 5.9, Z_F - 0.03);
  // 门顶警示条（黄黑斜纹 CanvasTexture）
  const stripeTex = makeStripeTexture();
  doorPanel.add(mesh(box(2.8, 0.3, 0.18), new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 }), { p: [0, 4.52, 0] }));
  g.add(doorPanel);
  // 状态灯（绿=就绪 红=告警，右前柱顶部）
  ledGreen = new THREE.Mesh(box(0.28, 0.28, 0.12), CM.lampGreen());
  ledGreen.position.set(X_R, 10.2, Z_F + 0.06);
  ledRed = new THREE.Mesh(box(0.28, 0.28, 0.12), CM.lampRed());
  ledRed.position.set(X_R - 0.4, 10.2, Z_F + 0.06);
  g.add(ledGreen, ledRed);
  machine.add(g);
}

/* 黄黑警示斜纹纹理 */
function makeStripeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 32;
  const c = cv.getContext('2d');
  c.fillStyle = '#d8a418';
  c.fillRect(0, 0, 64, 32);
  c.strokeStyle = '#23282e';
  c.lineWidth = 9;
  for (let x = -32; x < 96; x += 22) {
    c.beginPath();
    c.moveTo(x, 36);
    c.lineTo(x + 24, -4);
    c.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

/* 电柜（背景组合件，0..6.4） */
function cabinetBuild() {
  const g = new THREE.Group();
  g.name = 'part-cabinet';
  g.add(mesh(box(2.6, 6.4, 2.2), CM.shellDark(), { p: [-9.3, 3.2, -3.4], cast: true, recv: true }));
  g.add(bakedMesh([
    [box(2.66, 0.08, 2.26), -9.3, 6.4, -3.4],
    [box(0.06, 6.4, 0.06), -8.02, 3.2, -2.31],
    [box(0.06, 6.4, 0.06), -10.58, 3.2, -2.31],
  ], CM.seam()));
  // 柜门把手 + 散热格栅
  g.add(mesh(cyl(0.045, 0.045, 0.7, 12), CM.spindle(), { p: [-8.0, 3.5, -2.3], r: [Math.PI / 2, 0, 0] }));
  g.add(bakedMesh([
    [box(1.2, 0.05, 0.06), -9.3, 5.2, -2.28],
    [box(1.2, 0.05, 0.06), -9.3, 4.8, -2.28],
    [box(1.2, 0.05, 0.06), -9.3, 4.4, -2.28],
  ], CM.dial()));
  machine.add(g);
}

/* 操作面板（3D 挂箱 6.8..9.9 + 程序化屏幕贴图；面板交互在右栏 DOM 卡完成） */
function panelBuild() {
  const g = new THREE.Group();
  g.name = 'part-panel';
  // 立柱支臂（从底座 1.5 到 6.8）
  g.add(mesh(box(0.5, 5.3, 0.4), CM.shellDark(), { p: [4.3, 4.15, 1.2], cast: true }));
  g.add(mesh(box(0.7, 0.3, 1.3), CM.shellDark(), { p: [4.3, 6.2, 1.35], cast: true }));
  // 挂箱
  g.add(mesh(box(2.2, 3.1, 0.5), CM.shellDark(), { p: [4.3, 8.35, 1.6], cast: true }));
  // 屏幕（CanvasTexture：绿色字符）
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 160;
  const c = cv.getContext('2d');
  c.fillStyle = '#10202b';
  c.fillRect(0, 0, 256, 160);
  c.strokeStyle = '#24404e';
  c.strokeRect(3, 3, 250, 154);
  c.fillStyle = '#7ee08a';
  c.font = '13px ui-monospace, monospace';
  const lines = ['X  52.000   Z  2.000', 'S 0700  F 0.25', 'T0100  READY', 'EDIT  O0002 N0000'];
  lines.forEach((l, i) => c.fillText(l, 10, 26 + i * 22));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  panelScreenMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0x3fae70, emissiveIntensity: 0.55, emissiveMap: tex, roughness: 0.4 });
  panelScreenMat.userData.cv = cv;
  panelScreenMat.userData.tex = tex;
  g.add(mesh(box(1.8, 1.5, 0.1), panelScreenMat, { p: [4.3, 9.0, 1.87], r: [-0.16, 0, 0] }));
  // 面板按键区（点阵小键烘焙）
  const keys = [];
  for (let r = 0; r < 3; r++) for (let col = 0; col < 5; col++) {
    keys.push([box(0.24, 0.2, 0.08), 3.7 + col * 0.3, 8.2 - r * 0.32, 1.87, 0, 0, 0]);
  }
  g.add(bakedMesh(keys, CM.dial()));
  // 急停蘑菇头
  g.add(mesh(cyl(0.2, 0.22, 0.16, 24), CM.handle(), { p: [4.95, 7.2, 1.88], r: [-0.3, 0, 0], cast: true }));
  machine.add(g);
}

/* 切屑粒子（InstancedMesh，切削时从刀尖飞出） */
const CHIPS_N = 42;
function initChips() {
  const g = new THREE.TorusGeometry(0.035, 0.012, 6, 8, Math.PI * 1.4);
  const m = new THREE.MeshBasicMaterial({ color: 0xff8c3a });
  chipMesh = new THREE.InstancedMesh(g, m, CHIPS_N);
  chipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chipMesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < CHIPS_N; i++) {
    chipMesh.setMatrixAt(i, dummy.matrix);
  }
  scene.add(chipMesh);
}
const chips = [];
function spawnChip(px, py, pz, hot) {
  if (chips.length >= CHIPS_N) chips.shift();
  chips.push({
    p: new THREE.Vector3(px, py, pz),
    v: new THREE.Vector3((rnd() - 0.3) * 2.2, 1.6 + rnd() * 2.4, 1.2 + rnd() * 2.2),
    spin: rnd() * 9, life: 0.9 + rnd() * 0.5, t: 0, hot,
  });
}
function stepChips(dt) {
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const c of chips) {
    c.t += dt;
    if (c.t >= c.life) continue;
    c.v.y -= 7.5 * dt;
    c.p.addScaledVector(c.v, dt);
    dummy.position.copy(c.p);
    dummy.rotation.set(c.spin * c.t, c.spin * c.t * 0.7, 0);
    const fade = 1 - c.t / c.life;
    dummy.scale.setScalar(fade * 1.2);
    dummy.updateMatrix();
    chipMesh.setMatrixAt(k++, dummy.matrix);
  }
  for (let i = chips.length - 1; i >= 0; i--) if (chips[i].t >= chips[i].life) chips.splice(i, 1);
  for (let i = k; i < CHIPS_N; i++) {
    dummy.position.set(0, -50, 0);
    dummy.updateMatrix();
    chipMesh.setMatrixAt(i, dummy.matrix);
  }
  chipMesh.instanceMatrix.needsUpdate = true;
}

/* ============================== 仿真引擎（G 代码逐行解释执行） ============================== */

const sim = {
  powered: false, mode: '编辑', doorClosed: true,
  spinning: false, spinAngle: 0, nVisual: 0,
  homed: false, alarm: null,
  centerEngaged: false, tailX: 2.88,   // 一夹一顶：顶尖支承状态（false=未顶紧→鼓形让刀）
  turretIdx: 0, turretTarget: 0, turretAngle: 0,
  running: false, progIdx: -1, progT: 0, progDur: 0,
  tipZ: 2, tipX: 52, tipPlunge: 0, armExt: 0,
  lineDone: null, feedHold: false,
  cutSession: null,
  burnWarned: false, burned: false, // 磨削烧伤分支
};

/* 顶尖支承（本变体新增分支核心）：顶紧 = 两点支承刚性足够；未顶紧 = 悬臂 400mm → 让刀鼓形 */
function engageCenter() {
  sim.centerEngaged = true;
  sim.tailX = 2.55;
  if (sim.alarm && (sim.alarm.includes('振纹') || sim.alarm.includes('鼓形'))) clearAlarm();
  toast('双顶尖顶紧：工件回转基准建立，同轴度有了保障', 'ok');
}
function releaseCenter() {
  sim.centerEngaged = false;
  sim.tailX = 2.88;
  setAlarm('顶尖未顶紧：工件回转跳动大，磨削将出现振纹与圆度超差——先完成双顶尖装夹');
}
/* 鼓形可视化：中段半透明琥珀色鼓包（z=-200 中点），顶尖顶紧后隐藏 */
function buildBulge() {
  bulgeMesh = new THREE.Group();
  const m = mesh(cyl(0.285, 0.285, 1.7, 36), new THREE.MeshStandardMaterial({ color: 0xd9913a, emissive: 0x8a4d12, emissiveIntensity: 0.5, transparent: true, opacity: 0.22, depthWrite: false }), { r: [0, 0, Math.PI / 2], p: [-1.6, CTR_Y, 0] });
  const ringL = mesh(new THREE.TorusGeometry(0.3, 0.02, 10, 40), new THREE.MeshStandardMaterial({ color: 0xd9913a, emissive: 0x8a4d12, emissiveIntensity: 0.9 }), { r: [0, Math.PI / 2, 0], p: [-1.6 - 0.85, CTR_Y, 0] });
  const ringR = ringL.clone(); ringR.position.x = -1.6 + 0.85;
  bulgeMesh.add(m, ringL, ringR);
  bulgeMesh.visible = false;
  scene.add(bulgeMesh);
}

// 教学公式：线速度 v=πDN/1000 (m/min)；Ra≈24·F^1.6·k；P=kc·ap·F·v/60000 (kW)
// 细长轴工况：切削速度上限收紧到 160 m/min（长轴悬伸大，高速易振），功率上限 5.2 kW
function calcV(d) { return (Math.PI * d * P.S) / 1000; }
// 磨削表面粗糙度 Ra（教学式 μm）：Ra ≈ 1.6 − 0.18×光磨 − 0.04×(feed−8) +（无冷却 +0.35）
function calcRa() {
  let ra = 1.6 - P.sparkout * 0.18 - (P.feed - 8) * 0.04 + (P.coolant ? 0 : 0.35);
  return THREE.MathUtils.clamp(ra, 0.32, 2.2);
}
// 磨削功率（教学式）：P ≈ 2.4 + feed×0.28（kW，砂轮电机 7.5kW 上限）
function calcP(d) { return 2.4 + P.feed * 0.28; }
function calcTone(len) { return len / (Math.max(P.feed, 2) / 60); }
// 磨削烧伤风险：工件线速度超 90 m/min 等效（S>170）或大进给+无冷却
function burnRisk() { return P.S > 170 || (P.feed > 13 && !P.coolant); }
function overSpeed() { return P.S > SPEC.speedMax; }
function overLoad(d) { return calcP(d) > 6.4; }

function setAlarm(msg) {
  sim.alarm = msg;
  if (ledRed) ledRed.material.emissiveIntensity = 2.2;
  if (ledGreen) ledGreen.material.emissiveIntensity = 0.25;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  sim.alarm = null;
  if (ledRed) ledRed.material.emissiveIntensity = 0.4;
  if (ledGreen) ledGreen.material.emissiveIntensity = 1.6;
}

/* 刀塔转位 */
function turretIndex(idx, cb) {
  sim.turretTarget = idx % 4;
  sim.turretCb = cb || null;
}
function stepTurret(dt) {
  const targetA = -sim.turretTarget * (Math.PI / 2);
  const cur = sim.turretAngle;
  if (Math.abs(cur - targetA) > 0.001) {
    sim.turretAngle += Math.sign(targetA - cur) * Math.min(Math.abs(targetA - cur), dt * 2.6);
    turretDisc.rotation.y = sim.turretAngle;
    if (Math.abs(sim.turretAngle - targetA) <= 0.001) {
      sim.turretAngle = targetA;
      sim.turretIdx = sim.turretTarget;
      if (sim.turretCb) { const cb = sim.turretCb; sim.turretCb = null; cb(); }
    }
  } else if (sim.turretCb) {
    // 已在目标刀位：直接兑现回调（含程序换刀行）
    sim.turretIdx = sim.turretTarget;
    const cb = sim.turretCb; sim.turretCb = null; cb();
  }
}

/* 面板动作（DOM 面板与状态机唯一入口） */
function panelAction(key) {
  switch (key) {
    case 'power':
      if (!sim.powered) {
        sim.powered = true;
        if (!sim.homed) setAlarm('未回参考点：机床坐标系未建立，先执行回零');
        else toast('系统上电，方式：编辑', 'ok');
      } else {
        sim.powered = false;
        sim.spinning = false;
        stopProgram();
        toast('系统断电');
      }
      break;
    case 'home':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.homed = true;
      clearAlarm();
      sim.homeFlash = 1.2;
      toast('回参考点完成：机床坐标系已建立', 'ok');
      break;
    case 'skip-home':
      // 分支：跳过回零直接对刀 → 坐标错位告警
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.homed = false;
      setAlarm('坐标错位：参考点未建立，工件坐标偏移 -3.7mm，禁止对刀');
      sim.coordOffset = -3.7;
      break;
    case 'mode-auto':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      sim.mode = '自动';
      toast('方式切换：自动', 'ok');
      break;
    case 'mode-edit':
      sim.mode = '编辑';
      stopProgram();
      break;
    case 'door':
      if (sim.running) { setAlarm('程序运行中禁止开门'); return; }
      sim.doorClosed = !sim.doorClosed;
      toast(sim.doorClosed ? '防护门已关好' : '防护门已打开', sim.doorClosed ? 'ok' : '');
      break;
    case 'spindle':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      if (!sim.spinning) {
        if (P.S > SPEC.speedMax) { setAlarm('主轴转速超上限'); return; }
        sim.spinning = true;
        toast(`主轴正转 ${P.S} r/min`, 'ok');
      }
      break;
    case 'spindle-stop':
      sim.spinning = false;
      break;
    case 'cycle-start':
      if (!sim.powered) { toast('先按「电源」上电', 'warn'); return; }
      if (!sim.doorClosed) { setAlarm('防护门未关好，禁止启动循环'); return; }
      if (sim.mode !== '自动') { toast('方式不在「自动」，先切到自动方式', 'warn'); return; }
      if (!sim.homed) { setAlarm('未回参考点，坐标系未建立，禁止循环启动'); return; }
      startProgram();
      break;
    case 'feed-hold':
      if (sim.running) { sim.feedHold = true; toast('进给保持'); }
      break;
    case 'reset':
      clearAlarm();
      sim.homed = false;
      sim.spinning = false;
      stopProgram();
      sim.mode = '编辑';
      break;
    case 'estop':
      sim.spinning = false;
      stopProgram();
      setAlarm('急停！主轴停止、进给停止，复位后需重新回零');
      sim.homed = false;
      break;
  }
}
function resetAll() {
  clearAlarm();
  sim.powered = false; sim.mode = '编辑';
  sim.spinning = false; sim.doorClosed = true;
  sim.homed = false;
  sim.centerEngaged = false; sim.tailX = 2.88;
  sim.turretTarget = 0;
  stopProgram();
  Object.assign(P, { S: 120, feed: 8, sparkout: 3, coolant: true, wear: 0 });
  sim.burnWarned = false; sim.burned = false;
  PROGRAM = mkGrindProgram();
  sim.tipZ = 2; sim.tipX = 52; sim.tipPlunge = 0;
  turretIndex(0);
  resetWorkpiece(true);
  quiz.best = quiz.best; // 保留最好成绩
  closeQuiz();
  toast('已重置：参数/程序复位，转速 120rpm/进给 8/光磨 3 次/冷却液开', 'ok');
}

/* 程序运行状态机 */
function startProgram() {
  if (sim.running) return;
  stopProgram(true);
  sim.demoMode = false;
  WP.passes.length = 0;
  sim.running = true;
  sim.feedHold = false;
  sim.progIdx = -1;
  sim.bulgeWarned = false;
  sim.groovePainted = false;
  sim.threadPass = 0;
  sim.burnWarned = false;
  advanceLine();
}
function stopProgram(silent) {
  sim.demoMode = false;
  if (!sim.running) { if (!silent) sim.progIdx = -1; return; }
  sim.running = false;
  sim.progIdx = -1;
  sim.lineDone = null;
  sim.tipPlunge = 0;
  if (!silent) toast('程序停止', 'warn');
}
function advanceLine() {
  sim.progIdx += 1;
  if (sim.progIdx >= PROGRAM.length) {
    finishProgram();
    return;
  }
  const L = PROGRAM[sim.progIdx];
  sim.progT = 0;
  sim.lineDone = null;
  sim.activeKind = null;
  if (L.tool != null) {
    // 换刀：转位动画完成后（且仍在同一行）继续下一行
    const idx = sim.progIdx;
    turretIndex(L.tool, () => { if (sim.running && sim.progIdx === idx) advanceLine(); });
    sim.progDur = Infinity; // 等转位回调推进
    return;
  }
  if (L.cool != null) { P.coolant = L.cool; }
  if (L.grind != null) {
    // 磨削行程：径向切至目标直径 + 轴向走全程；火花粒子在 stepProgram 落点喷发（本变体核心联动）
    sim.fromX = 34; sim.fromZ = 2;
    sim.toX = L.x; sim.toZ = L.z;
    sim.progDur = THREE.MathUtils.clamp(2.2 - (L.spark ? 0.5 : 0), 0.9, 2.2);
    sim.activeF = L.f; sim.activeKind = 'grind'; sim.grindPass = L.grind;
    sim.burnAt = burnRisk();
    return;
  }
  if (L.spin != null) { P.S = L.spin; sim.spinning = true; }
  if (L.stop) sim.spinning = false;
  if (L.x != null || L.z != null) {
    const tx = L.x != null ? L.x : sim.tipX;
    const tz = L.z != null ? L.z : sim.tipZ;
    const distZ = Math.abs(tz - sim.tipZ), distX = Math.abs(tx - sim.tipX);
    if (L.rapid) {
      sim.progDur = Math.max(0.35, (distZ + distX) * 0.004);
    } else {
      const fRate = (L.f || P.feed * 0.02) * (sim.spinning ? Math.max(P.S, 60) / 60 : 300); // 视觉 mm/s
      sim.progDur = THREE.MathUtils.clamp((distZ + distX) / fRate * 0.4, 0.5, 2.8);
      sim.activeF = L.f || P.feed * 0.02;
    }
    sim.fromX = sim.tipX; sim.fromZ = sim.tipZ;
    sim.toX = tx; sim.toZ = tz;
  } else {
    sim.progDur = 0.5; // M 指令停顿
  }
}
function stepProgram(dt) {
  if (!sim.running || sim.feedHold) return;
  const L = PROGRAM[sim.progIdx];
  if (!L) { advanceLine(); return; }
  sim.progT += dt;
  const k = THREE.MathUtils.clamp(sim.progT / sim.progDur, 0, 1);
  if (L.x != null || L.z != null || L.thread != null) {
    const e = k;
    sim.tipX = sim.fromX + (sim.toX - sim.fromX) * e;
    sim.tipZ = sim.fromZ + (sim.toZ - sim.fromZ) * e;
    // 切削效应：进给类指令沿 Z 车外圆/走螺纹 → 半径写到剖面（螺纹行程按导程计时）
    if (!L.rapid && (L.z != null || L.thread != null) && Math.abs(sim.toZ - sim.fromZ) > 1) {
      const targetR = sim.toX / 2 - P.wear;
      const zHi = Math.max(sim.fromZ, sim.tipZ), zLo = Math.min(sim.fromZ, sim.tipZ);
      const i0 = Math.max(0, Math.floor(-zHi / 2)), i1 = Math.min(N_ST - 1, Math.ceil(-zLo / 2));
      if (i1 >= i0 && i0 >= 0) {
        for (let i = i0; i <= i1; i++) {
          if (WP.r[i] > targetR) WP.r[i] = targetR;
        }
        WP.cutLen = Math.max(WP.cutLen, -zLo);
        rebuildWork();
        paintRegionThrottled(i0, i1, sim.activeF || P.feed, sim.activeKind);
        // 磨削烧伤分支：高转速+无冷却 → 走过即烧伤（双向断言核心，一次/程序）
        if (burnRisk() && -sim.tipZ > 30 && !sim.burnWarned) {
          sim.burnWarned = true;
          sim.burned = true;
          paintBurnRegion(i0, i1);
          setAlarm('磨削烧伤！工件转速过高且无冷却液——表面出现黄褐/蓝紫色回火色带，Ra 超差报废');
        }
        // 磨削火花：橙红粒子从磨削点喷出（本变体核心动画）
        if (rnd() > 0.3) {
          const tipX = zToX(sim.tipZ);
          spawnChip(tipX, CTR_Y + (sim.toX / 2) * U, 0.1, true);
        }
      }
    }
    // 切槽（磨床无此工序，保留兜底）：X 直进切深，槽底半径按行进度写进剖面
    if (L.groove) {
      const fullR = L.x / 2 - P.wear;
      const startR = 16 - P.wear; // 毛坯外圆半径
      const curR = startR + (fullR - startR) * Math.min(1, k * 1.1);
      const gi0 = Math.max(0, Math.floor((-GROOVE_Z - GROOVE_W / 2) / 2));
      const gi1 = Math.min(N_ST - 1, Math.ceil((-GROOVE_Z + GROOVE_W / 2) / 2));
      let touched = false;
      for (let i = gi0; i <= gi1; i++) { if (WP.r[i] > curR) { WP.r[i] = curR; touched = true; } }
      if (touched) rebuildWork();
      if (k >= 0.86 && !sim.groovePainted) { paintGrooveRegion(gi0, gi1); sim.groovePainted = true; }
      if (rnd() > 0.4) spawnChip(zToX(GROOVE_Z), CTR_Y + curR * U, 0.12, true);
    }
    // 端面车削：X 向到中心，端面刷新
    if (L.face) {
      const kk = Math.max(0, k);
      if (!WP.faced && kk > 0.98) {
        WP.faced = true;
        paintFace('fresh');
      }
    }
    // 径向进给：刀臂伸出量随 X 变化
    const rNow = (L.rapid ? STOCK_R + 2 : sim.toX / 2 - P.wear);
    sim.tipPlunge = THREE.MathUtils.clamp((STOCK_R + 1 - rNow) * U, -0.05, 0.28);
  }
  if (k >= 1) {
    if (L.end) { finishProgram(); return; }
    advanceLine();
  }
}
let paintAcc = 0;
function paintRegionThrottled(i0, i1, f, kind) {
  paintAcc += 1;
  if (paintAcc % 3 !== 1) return;
  const v = calcV(30);
  const vFactor = THREE.MathUtils.clamp(1.15 - Math.abs(P.S - 120) / 320, 0.3, 1);
  paintRegion(i0, i1, { f, vFactor, vib: !P.coolant });
}

/* 磨削烧伤色带贴图：黄褐→蓝紫渐变窄带（烧伤分支可视化） */
function paintBurnRegion(i0, i1) {
  const ctx = surfCtx;
  const y0 = Math.max(0, Math.round((i0 / N_ST) * 256));
  const y1 = Math.min(256, Math.round(((i1 + 1) / N_ST) * 256));
  if (y1 <= y0) return;
  const gr = ctx.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, 'rgba(196,148,60,0.55)');
  gr.addColorStop(0.55, 'rgba(150,96,120,0.5)');
  gr.addColorStop(1, 'rgba(72,88,150,0.5)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, y0, 512, y1 - y0);
  if (surfaceTex) surfaceTex.needsUpdate = true;
}

/* 螺纹段贴图（本变体新增）：按导程画牙纹——演示放大间距 = pitch×12px，1.5/2/2.5 三档肉眼可辨 */
function paintThreadRegion(i0, i1, { pass, pitch }) {
  const ctx = surfCtx;
  const y0 = Math.max(0, Math.round((i0 / N_ST) * 256));
  const y1 = Math.min(256, Math.round(((i1 + 1) / N_ST) * 256));
  if (y1 <= y0) return;
  const bright = Math.round(104 + 34 * (pass / 3));
  ctx.fillStyle = `rgb(${bright},${bright},${bright + 6})`;
  ctx.fillRect(0, y0, 512, y1 - y0);
  const step = Math.max(2.2, pitch * 1.4);
  for (let y = y0; y < y1; y += step) {
    ctx.fillStyle = 'rgba(14,18,24,0.85)';
    ctx.fillRect(0, y, 512, Math.max(1.2, step * 0.52));
    ctx.fillStyle = 'rgba(246,248,252,0.62)';
    ctx.fillRect(0, y + step * 0.52, 512, Math.max(0.7, step * 0.24));
  }
  if (surfaceTex) surfaceTex.needsUpdate = true;
}

/* 退刀槽贴图（本变体新增）：深色窄带（φ38×5 砂轮越程槽） */
function paintGrooveRegion(i0, i1) {
  const ctx = surfCtx;
  const y0 = Math.max(0, Math.round((i0 / N_ST) * 256));
  const y1 = Math.min(256, Math.round(((i1 + 1) / N_ST) * 256));
  ctx.fillStyle = '#3b4046';
  ctx.fillRect(0, y0, 512, Math.max(2, y1 - y0));
  ctx.fillStyle = 'rgba(12,14,18,0.55)';
  ctx.fillRect(0, Math.max(0, y1 - 1.5), 512, 1.5);
  if (surfaceTex) surfaceTex.needsUpdate = true;
}

function finishProgram() {
  sim.running = false;
  sim.progIdx = -1;
  sim.spinning = false;
  const dia = (WP.r[30] * 2).toFixed(2);
  const ev = {
    dia: +dia,
    ra: +calcRa().toFixed(2),
    vol: +(WP.cutVol).toFixed(0),
  };
  sim.lastEval = ev;
  toast(`程序运行完成：φ45 传动轴成形（外圆+退刀槽+螺纹），Ra≈${ev.ra} μm`, 'ok', 4200);
  showEval();
}

/* 切削体积（教学估算：粗精车外圆 φ50→φ45 贯通体积） */
function computeCutVol() {
  let vol = 0;
  const lenMm = Math.min(WP.cutLen, 360);
  vol += Math.PI * (STOCK_R * STOCK_R - 22.5 * 22.5) * lenMm;
  return vol;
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
  front: { pos: [-8, 10.5, 27], tgt: [-1, 5.8, 0] },
  side: { pos: [16, 9, 17], tgt: [-1, 6, 0] },
  left: { pos: [28, 9, 0.01], tgt: [-1.5, 6, 0] },
  right: { pos: [-24, 10, 8], tgt: [-5, 5.8, 0] },
  top: { pos: [-1, 38, 0.01], tgt: [-1, 5.2, 0] },
  near: { pos: [-5.0, 7.6, 6.4], tgt: [-1.4, 6.0, -0.3] },
  far: { pos: [3, 17, 50], tgt: [-1, 5.6, 0] },
  'tailstock-near': { pos: [-0.4, 7.2, 3.2], tgt: [2.55, 6.1, 0] },
  'follower-near': { pos: [-1.7, 7.3, 3.2], tgt: [1.0, 6.0, 0.3] },
  'thread-near': { pos: [1.9, 7.5, 1.9], tgt: [-0.1, 5.95, -0.95] },
  'panel-near': { pos: [2.4, 8.2, 5.0], tgt: [4.3, 8.3, 1.6] },
};

/* ============================== UI 工厂（复用 lab.css 的 ctl 视觉） ============================== */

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

/* 数据读数（每章 HUD 定义，5Hz 刷新） */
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
  if (sim.running) stopProgram(true);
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
  const box = $('gjPartCard');
  if (key && partByKey[key]) {
    const p = partByKey[key];
    for (const o of p.objs) {
      o.traverse((c) => { if (c.material && c.material.emissive && !c.material.userData.keepEmissive) c.material.emissive.setHex(0x8a4a20); });
    }
    if (box) box.innerHTML = `<b>${p.name}</b>${p.desc}`;
    const ch = CHAPTERS[currentCh];
    if (ch.pickInfo) ch.pickInfo(p);
  } else if (box) {
    box.innerHTML = '';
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
    if (key === 'workpiece') v.set(FACE_X + 0.5, CTR_Y + 0.8, 0.3);
    if (key === 'toolpost') v.set(carriage.position.x, CTR_Y + 0.6, -0.6);
    if (key === 'follower') v.set(carriage.position.x + 0.62, CTR_Y + 1.15, 0.7);
    if (key === 'turret') v.set(carriage.position.x, 7.7, TURRET_Z - 0.4);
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

/* 工件坐标系箭头（ch3 显示） */
let axesGroup = null;
function buildAxes() {
  axesGroup = new THREE.Group();
  const org = new THREE.Vector3(FACE_X, CTR_Y, 0);
  axesGroup.add(new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), org, 1.5, 0xe8b04a, 0.18, 0.1)); // +Z 朝尾座
  axesGroup.add(new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), org, 1.2, 0x5aa8d9, 0.18, 0.1)); // +X 径向
  axesGroup.visible = false;
  scene.add(axesGroup);
}

/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '外圆磨削的主运动是？', opts: ['砂轮的高速旋转（线速度约 30 m/s）', '工件低速回转', '磨头纵向进给', '冷却液喷射'], correct: 0, why: '砂轮高速旋转承担切削（主运动），工件回转是圆周进给、磨头纵走是轴向进给——三运动配合完成磨削（本页第 3 章动画）。' },
  { q: '磨削 Ra 与光磨次数的关系是？', opts: ['光磨次数越多 Ra 越低（滑擦抛光逐行程改善）', '光磨越多 Ra 越差', '光磨不改变 Ra', '光磨只影响尺寸'], correct: 0, why: '本页教学式 Ra≈1.6−0.18×光磨次数：光磨（无进给走刀）让弹性让刀恢复、滑擦抛光表面——2 次与 5 次差约 0.54μm（第 5 章联动）。' },
  { q: '磨削烧伤的本质是？', opts: ['磨削区温度过高，表面发生回火氧化出现色带', '砂轮太硬', '工件太软', '冷却液太多'], correct: 0, why: '磨屑极薄、能量高度集中转化为热：磨削区超回火温度即出现黄褐→蓝紫回火色带，伴残余应力甚至裂纹——Ra 再低也报废（本页第 6 章双向演示）。' },
  { q: '外圆磨床为什么用双顶尖装夹而不用卡盘？', opts: ['卡盘夹紧力引起变形，磨削余量小（0.4~0.6mm）变形直接超差', '卡盘太贵', '顶尖转速更高', '习惯问题'], correct: 0, why: '双顶尖+鸡心夹传动：工件无夹紧变形、以中心孔为统一基准——磨削作为精加工必须保护已达到的形位精度（本页第 2 章）。' },
  { q: '磨削用量三要素里，影响 Ra 最直接的「无进给走刀」叫？', opts: ['光磨（清根/火花约 0.1mm 内无径向切深）', '粗磨', '切深磨', '往复磨'], correct: 0, why: '光磨（sparkout）：径向不再进刀，砂轮滑擦抛光——弹性让刀逐行程恢复，是磨削的灵魂（本页第 7 章 LCD 行程计数可见）。' },
  { q: '防止磨削烧伤最直接的手段？', opts: ['冷却液对准磨削点 + 控制工件转速与进给', '提高砂轮转速到爆裂边缘', '完全干磨', '加大进给一次磨到位'], correct: 0, why: '冷却液带走磨削热、合适的工件转速与进给控制热输入——关液+高转速是典型烧伤组合（本页第 6 章注入参数即此组合）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '磨削用量、光磨与烧伤的要点都掌握了，可以上磨床了。' : '回看第 4/5 章：光磨次数与烧伤预防是磨削的命门。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* 走刀评价卡 */
function showEval() {
  const ev = sim.lastEval;
  if (!ev) return;
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `
    <div class="ev-title">程序运行评价 · 传动轴 φ45 全工序</div>
    <div class="ev-row"><span>成形直径</span><b>φ${ev.dia} mm</b></div>
    <div class="ev-row"><span>估算 Ra</span><b>${ev.ra} μm</b></div>
    <div class="ev-row"><span>去除体积</span><b>≈ ${(ev.vol / 1000).toFixed(1)} cm³</b></div>
    <div class="ev-row"><span>光磨</span><b>${P.sparkout} 行程 · 冷却液${P.coolant ? '开' : '关'}</b></div>
    <div class="ev-note">φ45 贯通 360mm；退刀槽 φ38×5；螺纹三刀 44.2/43.5/43.2。顶尖支承状态决定有无鼓形。</div>`;
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '外圆磨床组成与安全',
  cam: { pos: [-8, 10.5, 27], tgt: [-1, 5.8, 0] },
  lesson: `<p>外圆磨床四件套：<b>头架（工件回转）+ 砂轮磨头（主运动 30m/s）+ 尾座（双顶尖支承）+ 冷却液系统</b>。</p>
<ul><li>磨削是<b>精加工</b>：磨后达 IT6 精度、Ra 0.4~1.6μm</li>
<li>安全红线：<b>砂轮是高速旋转脆性件</b>——法兰装夹必须平衡，防护罩不可拆</li></ul>
<p>本页加工 φ32×400 毛坯至 <b>φ30 h6</b>。点击部件看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('转动视角认磨床，点击部件看说明'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    c.appendChild(mkBtn('看砂轮特写', () => { flyTo(VIEW_CAMS['thread-near'].pos, VIEW_CAMS['thread-near'].tgt); setPicked('turret'); }));
  },
  hud(box) {
    const c = hudCard([
      ['砂轮线速', 'ws', '30 m/s'],
      ['工件转速', 'ws2', `${P.S} r/min`],
      ['目标尺寸', 'tg', 'φ30 h6'],
      ['目标 Ra', 'tra', `${calcRa().toFixed(2)} μm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '双顶尖装夹与工线速度',
  cam: { pos: [16, 9, 17], tgt: [-1, 6, 0] },
  lesson: `<p><b>双顶尖装夹</b>：头架拨盘+鸡心夹带动工件，两端顶尖支承——<b>不用卡盘</b>（夹紧力会引起变形，磨削余量小到 0.4mm，变形直接超差）。</p>
<ul><li>工件圆周进给速度 v=πDN/1000：φ30×120rpm ≈ 11.3 m/min</li>
<li>顶尖顶紧才能保证同轴度——松顶尖会出现让刀与振纹</li></ul>
<p>先上电→回零→关门→自动，再循环启动。</p>`,
  mount(c) {
    c.appendChild(mkBtn('电源上电', () => panelAction('power')));
    c.appendChild(mkBtn('回参考点', () => panelAction('home')));
    c.appendChild(mkBtn('关/开防护门', () => panelAction('door')));
    c.appendChild(mkBtn('⚠ 跳过回零（分支演示）', () => panelAction('skip-home')));
    c.appendChild(mkBtn('顶尖顶紧/松开', () => (sim.centerEngaged ? releaseCenter() : engageCenter())));
    c.appendChild(mkHint('双顶尖是磨削装夹基准——先顶紧再开磨'));
  },
  hud(box) {
    const c = hudCard([
      ['电源', 'pw', sim.powered ? '开' : '关'],
      ['回零', 'hm', sim.homed ? '已回' : '未回'],
      ['顶尖', 'ct', sim.centerEngaged ? '顶紧' : '松'],
      ['工件线速', 'vw', `${calcV(30).toFixed(1)} m/min`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pw.innerHTML = sim.powered ? '<span class="ev-good">开</span>' : '关';
    c.hm.innerHTML = sim.homed ? '<span class="ev-good">已回</span>' : '<span class="ev-bad">未回</span>';
    c.ct.innerHTML = sim.centerEngaged ? '<span class="ev-good">顶紧</span>' : '松';
    c.vw.textContent = `${calcV(30).toFixed(1)} m/min`;
  },
});

CHAPTERS.push({
  title: '磨削运动与火花（核心动画）',
  cam: { pos: [-1.6, 7.0, 2.5], tgt: [-0.5, 6.0, -0.6] },
  lesson: `<p><b>磨削三运动</b>：砂轮高速旋转（主运动 30m/s）+ 工件低速回转（圆周进给）+ 磨头纵向往复（轴向进给）。</p>
<ul><li>磨屑极薄（几微米）：磨粒负前角切削，<b>大量能量变成热</b>——所以冷却液是磨削的命</li>
<li>火花即燃烧的磨屑：火花颜色/密度反映热输入大小</li></ul>
<p class="hl">看磨削动画：橙红火花从磨削点喷出，冷却液浇在磨点上。</p>`,
  mount(c) {
    c.appendChild(mkChips([[true, '冷却液 开'], [false, '冷却液 关']], P.coolant, (k) => { P.coolant = k === true || k === 'true'; }));
    c.appendChild(mkBtn('⚡ 起砂轮试磨（demo）', () => demoCut(), true));
    c.appendChild(mkHint('关液试磨看火花变密变红——热输入直接的视觉反馈'));
  },
  hud(box) {
    const c = hudCard([
      ['冷却液', 'cl', P.coolant ? '开' : '关'],
      ['砂轮', 'wh', sim.spinning ? '回转' : '停'],
      ['Ra 读数', 'ra', `${calcRa().toFixed(2)} μm`],
      ['烧伤风险', 'br', burnRisk() ? '高' : '低'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cl.innerHTML = P.coolant ? '<span class="ev-good">开</span>' : '<span class="ev-bad">关</span>';
    c.wh.innerHTML = sim.spinning ? '<span class="ev-good">回转</span>' : '停';
    c.ra.textContent = `${calcRa().toFixed(2)} μm`;
    c.br.innerHTML = burnRisk() ? '<span class="ev-bad">高</span>' : '<span class="ev-good">低</span>';
  },
});

CHAPTERS.push({
  title: '磨削用量与 Ra 联动（核心）',
  cam: { pos: [-4.6, 8.6, 12.5], tgt: [0.2, 6.0, 0] },
  lesson: `<p><b>Ra 教学式</b>：Ra ≈ 1.6 − 0.18×光磨次数 − 0.04×(feed−8) +（无冷却 +0.35）μm。</p>
<ul><li><b>光磨次数</b>（无进给走刀）越多：滑擦抛光效果越强，Ra 越低</li>
<li><b>径向进给</b>越大：磨粒切削越深，Ra 变差</li>
<li><b>工件转速</b>过高+无液：<b>磨削烧伤</b>——表面回火色带，Ra 再低也报废</li></ul>
<p>拖滑块看 Ra 读数；程序行数随光磨次数联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '工件转速 S', min: 60, max: 200, step: 10, value: P.S, unit: ' r/min', onInput: (v) => { P.S = v; } }));
    c.appendChild(mkSlider({ label: '径向进给 feed', min: 4, max: 16, step: 1, value: P.feed, unit: ' mm/min', onInput: (v) => { P.feed = v; } }));
    c.appendChild(mkChips([[2, '光磨 2 次'], [3, '光磨 3 次'], [5, '光磨 5 次']], String(P.sparkout), (key) => {
      if (sim.running) { toast('程序运行中禁止改光磨次数', 'warn'); return; }
      P.sparkout = parseInt(key, 10); PROGRAM = mkGrindProgram();
      toast(`光磨 ${P.sparkout} 次：程序 ${PROGRAM.length} 行，Ra→${calcRa().toFixed(2)} μm`, 'ok');
    }));
    c.appendChild(mkBtn('▶ 完整磨削运行', () => { autoPrep(); startProgram(); }, true));
    c.appendChild(mkHint('对比光磨 2/5 次：Ra 读数差 ≈0.54μm——这就是光磨的意义'));
  },
  hud(box) {
    const c = hudCard([
      ['Ra 读数', 'ra', `${calcRa().toFixed(2)} μm`],
      ['光磨次数', 'so', `${P.sparkout} 次`],
      ['程序行数', 'lc', `${PROGRAM.length} 行`],
      ['冷却液', 'cl', P.coolant ? '开' : '关'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.ra.textContent = `${calcRa().toFixed(2)} μm`;
    c.so.textContent = `${P.sparkout} 次`;
    c.lc.textContent = `${PROGRAM.length} 行`;
    c.cl.innerHTML = P.coolant ? '<span class="ev-good">开</span>' : '<span class="ev-bad">关</span>';
  },
});

CHAPTERS.push({
  title: '磨削烧伤分支（双向）',
  cam: { pos: [-1.6, 7.0, 2.5], tgt: [0.2, 6.0, 0] },
  lesson: `<p><b>磨削烧伤链路</b>：热输入过大（高工件转速/无冷却液/大进给）→ 磨削区温度超回火温度 → 表面<b>回火色带（黄褐→蓝紫）</b>+残余应力，甚至磨削裂纹。</p>
<p>烧伤件 Ra 再低也<b>直接报废</b>——色带是眼睛能看见的废品信号。</p>
<p class="hl">双向练习：注入「180rpm+关液」磨一段 → 烧伤色带+告警；恢复「120rpm+开液」重磨 → 色带消失表面正常。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先注入高风险参数磨一段看烧伤，再恢复重磨对比。');
    cap.id = 'gjIgCap';
    c.append(cap);
    c.appendChild(mkBtn('⚠ 注入：大进给 15 + 关冷却液', () => { P.feed = 15; P.coolant = false; sim.burnWarned = false; sim.burned = false; resetWorkpiece(true); toast('已注入：feed 15mm/min + 无冷却液——开磨看烧伤', 'warn', 3600); }, true));
    c.appendChild(mkBtn('↺ 恢复：进给 8 + 开冷却液', () => { P.feed = 8; P.coolant = true; sim.burnWarned = false; sim.burned = false; clearAlarm(); resetWorkpiece(true); toast('已恢复：进给 8 + 冷却液开，工件复位', 'ok'); }));
    c.appendChild(mkBtn('▶ 开磨', () => { autoPrep(); startProgram(); }, true));
    c.appendChild(mkBtn('看工件特写', () => { flyTo(VIEW_CAMS['thread-near'].pos, VIEW_CAMS['thread-near'].tgt); setPicked('workpiece'); }));
    c.appendChild(mkHint('对比两轮：工件表面的回火色带与告警行就是判据'));
  },
  hud(box) {
    const c = hudCard([
      ['烧伤命中', 'bh', sim.burned ? '已发生' : '未发生'],
      ['转速', 'sp', `${P.S} r/min`],
      ['冷却液', 'cl', P.coolant ? '开' : '关'],
      ['告警', 'al', sim.alarm ? '有' : '无'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bh.innerHTML = sim.burned ? '<span class="ev-bad">已发生</span>' : '<span class="ev-good">未发生</span>';
    c.sp.textContent = `${P.S} r/min`;
    c.cl.innerHTML = P.coolant ? '<span class="ev-good">开</span>' : '<span class="ev-bad">关</span>';
    c.al.innerHTML = sim.alarm ? '<span class="ev-bad">有告警</span>' : '<span class="ev-good">无</span>';
  },
});

CHAPTERS.push({
  title: '光磨与尺寸精度',
  cam: { pos: [2.4, 8.2, 5.0], tgt: [4.3, 8.3, 1.6] },
  lesson: `<p><b>光磨（无进给磨削）</b>：径向不再进刀，砂轮只滑擦抛光——工艺系统的弹性让刀逐行程恢复，尺寸逼近理论值、Ra 逐行程下降。</p>
<ul><li>磨削力引起砂轮+工件<b>弹性变形</b>：名义进给 ≠ 实际切除</li>
<li>光磨 2→5 次：Ra 约降 0.54μm，圆度同步改善</li>
<li>尺寸控制：末行程 X 到位后按光磨次数走完，<b>停机测量</b>不可抢时间</li></ul>
<p class="hl">「光磨是磨削的灵魂」——精磨段的最后几个行程决定最终 Ra 与圆度。</p>`,
  mount(c) {
    c.appendChild(mkBtn('⚡ 光磨行程演示', () => demoThread(), true));
    c.appendChild(mkBtn('▶ 完整磨削运行', () => { autoPrep(); startProgram(); }));
    c.appendChild(mkBtn('看 LCD 程序段', () => { flyTo(VIEW_CAMS['panel-near'].pos, VIEW_CAMS['panel-near'].tgt); }));
    c.appendChild(mkHint('光磨行 N110 起无径向进给——LCD 显示行程计数'));
  },
  hud(box) {
    const c = hudCard([
      ['光磨次数', 'so', `${P.sparkout} 次`],
      ['末刀位置', 'lx', 'X30.0'],
      ['程序行数', 'lc', `${PROGRAM.length} 行`],
      ['Ra', 'ra', `${calcRa().toFixed(2)} μm`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.so.textContent = `${P.sparkout} 次`;
    c.lx.textContent = 'X30.0';
    c.lc.textContent = `${PROGRAM.length} 行`;
    c.ra.textContent = `${calcRa().toFixed(2)} μm`;
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-8, 11, 28], tgt: [-1, 5.8, 0] },
  lesson: `<p>磨削加工安全十条（对应标准「安全操作」要求）：</p>
<div class="gj-safe">
<div>砂轮<b>法兰装夹+静平衡</b>，敲击检查有无裂纹</div>
<div>防护罩<b>不可拆卸</b>，砂轮爆裂是磨床第一事故</div>
<div>开机<b>空转 2 分钟</b>，人站侧面防飞溅</div>
<div>双顶尖<b>顶紧再开磨</b>，防工件甩出</div>
<div>冷却液<b>对准磨削点</b>，关液必烧伤</div>
<div>测量前<b>工件停转</b>，禁止运转量尺寸</div>
<div>砂轮磨损<b>及时修整</b>，钝化会烧伤与振纹</div>
<div>磨屑微粒<b>戴护目镜</b>，防护门常闭</div>
<div>进给<b>由小到大</b>，严禁猛进给撞砂轮</div>
<div>异响/振纹<b>立即退刀</b>，排查后再续磨</div>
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

function demoCut() {
  if (sim.running) return;
  checkLimits();
  sim.spinning = true;
  sim.fromX = 46; sim.fromZ = 2; sim.toX = 46; sim.toZ = -60;
  sim.progDur = 1.6; sim.progT = 0; sim.activeF = P.feed * 0.02;
  sim.running = true;
  sim.progIdx = 5;
  sim.demoMode = true;
  sim.demoEval = true;
  toast(`试磨一刀：feed=${P.feed} mm/min——观察火花与 Ra 读数`, 'ok', 3600);
}
function demoThread() {
  if (sim.running) return;
  sim.spinning = true;
  sim.fromX = 30; sim.fromZ = 2;
  sim.toX = 30; sim.toZ = -360;
  sim.progDur = THREE.MathUtils.clamp(2.0, 0.9, 2.2);
  sim.progT = 0; sim.activeF = P.feed * 0.02; sim.activeKind = 'grind';
  sim.running = true;
  sim.progIdx = PROGRAM.findIndex((L) => L.spark === true); // 挂在第一条光磨行（演示模式）
  sim.demoMode = true;
  toast(`光磨行程演示：无径向进给消除弹性让刀——Ra 逼近 ${calcRa().toFixed(2)} μm`, 'ok', 3800);
}
function checkLimits() {
  if (overSpeed()) setAlarm(`工件转速 ${P.S} r/min 超限（磨床工件轴 ≤${SPEC.speedMax}），离心力与烧伤风险陡增`);
  else if (overLoad(30)) setAlarm(`估算砂轮功率 ${calcP(30).toFixed(2)} kW 超电机 85% 额定，进给过大存在闷车风险`);
  else if (burnRisk()) setAlarm('烧伤风险：转速过高或无冷却液大进给——表面会出现回火色带');
  else clearAlarm();
}
function autoPrep() {
  if (!sim.powered) panelAction('power');
  panelAction('home');
  panelAction('mode-auto');
  if (!sim.doorClosed) panelAction('door');
  toast('开机准备就绪：上电→回零→自动→门已关', 'ok');
}
function refreshLcd() {
  const lcd = $('gjLcd');
  if (!lcd) return;
  const runLine = sim.progIdx >= 0 ? PROGRAM[sim.progIdx].n : '0000';
  lcd.innerHTML = sim.alarm
    ? `<b>ALM</b> ${sim.alarm.slice(0, 26)}\n方式:${sim.mode}  门:${sim.doorClosed ? '关' : '开'}  顶尖:${sim.centerEngaged ? '顶紧' : '松'}`
    : `X ${sim.tipX.toFixed(3)}   Z ${sim.tipZ.toFixed(3)}\n方式:${sim.mode}  门:${sim.doorClosed ? '关' : '开'}  顶尖:${sim.centerEngaged ? '顶紧' : '松'}  <b>${runLine}</b>`;
}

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
    const key = 'edulab-gjgr-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'tailstock-near', 'follower-near', 'thread-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  sim.spinAngle = 0.65;
  // 预置成形磨削面：φ30 贯通 + 磨削纹（供联动/分支章与特写截图）
  const presetShaft = () => {
    for (let k = 0; k <= 180; k++) WP.r[k] = 15;
    WP.cutLen = 360; WP.faced = true;
    paintStockSurface();
    paintRegion(0, 180, { f: 0.08, vFactor: 0.95, vib: false });
    paintFace('fresh');
    rebuildWork();
  };
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i >= 2) { // 磨削章起预置成形件 + 顶尖顶紧
      presetShaft();
      sim.centerEngaged = true; sim.tailX = 2.55;
      if (tailstock) tailstock.position.x = 2.55;
      sim.spinning = true;
    }
    if (i === 3) { // 用量章：Ra 默认态
      P.S = 120; P.feed = 8; P.sparkout = 3; P.coolant = true;
      PROGRAM = mkGrindProgram();
    }
    if (i === 4) { // 烧伤分支章：烧伤色带定格
      P.S = 180; P.coolant = false; sim.burned = true;
      presetShaft();
      paintBurnRegion(30, 120);
    }
    if (i === 5) { // 光磨章：高光磨态
      P.sparkout = 5; PROGRAM = mkGrindProgram(); presetShaft();
    }
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    if (SHOT === 'tailstock-near' || SHOT === 'follower-near' || SHOT === 'thread-near') {
      presetShaft();
      sim.centerEngaged = true; sim.tailX = 2.55;
      if (tailstock) tailstock.position.x = 2.55;
      sim.spinning = true;
    }
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  camera.lookAt(controls.target);
  controls.update();
  sim.turretAngle = -sim.turretTarget * (Math.PI / 2);
  turretDisc.rotation.y = sim.turretAngle;
  window.__gjGrinding.ready = true;
}

/* ============================== 主循环 ============================== */

const clock = new THREE.Clock();
let hudTimer = 0;
let lcdTimer = 0;
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  // 主轴视觉转速（真实最高 2000rpm 视觉不可辨，按比例压缩）
  const nTarget = sim.spinning ? THREE.MathUtils.clamp(P.S / 60 / 10, 0, 3.4) : 0;
  sim.nVisual += (nTarget - sim.nVisual) * Math.min(1, dt * 2.5);
  sim.spinAngle = (sim.spinAngle + sim.nVisual * 2 * Math.PI * dt) % (Math.PI * 2);
  spindleGroup.rotation.x = sim.spinAngle;
  if (wheelDisc) wheelDisc.rotation.x = sim.spinAngle * 14; // 砂轮高速自转（视觉放大）
  if (coolantStream) coolantStream.visible = P.coolant;
  // 程序运行
  if (sim.running) {
    if (sim.demoMode) {
      sim.progT += dt;
      const k = THREE.MathUtils.clamp(sim.progT / sim.progDur, 0, 1);
      const e = k;
      sim.tipX = sim.fromX + (sim.toX - sim.fromX) * e;
      sim.tipZ = sim.fromZ + (sim.toZ - sim.fromZ) * e;
      const targetR = sim.toX / 2 - P.wear;
      const zHi = Math.max(sim.fromZ, sim.tipZ), zLo = Math.min(sim.fromZ, sim.tipZ);
      const i0 = Math.max(0, Math.floor(-zHi / 2)), i1 = Math.min(N_ST - 1, Math.ceil(-zLo / 2));
      if (i1 >= i0 && targetR < STOCK_R) {
        let touched = false;
        for (let i = i0; i <= i1; i++) { if (WP.r[i] > targetR) { WP.r[i] = targetR; touched = true; } }
        if (touched) {
          rebuildWork();
          const v = calcV(30);
          const vFactor = THREE.MathUtils.clamp(1.15 - Math.abs(P.S - 120) / 320, 0.3, 1);
          paintRegion(i0, i1, { f: sim.activeF || P.feed, vFactor, vib: !P.coolant });
          if (burnRisk() && !sim.burnWarned) { sim.burnWarned = true; sim.burned = true; paintBurnRegion(i0, i1); setAlarm('磨削烧伤！表面出现回火色带——降转速或开冷却液'); }
        }
        if (rnd() > 0.5) spawnChip(zToX(sim.tipZ), CTR_Y + targetR * U, 0.12, true);
      }
      sim.tipPlunge = THREE.MathUtils.clamp((STOCK_R + 1 - targetR) * U, -0.05, 0.28);
      stepChips(dt);
      if (k >= 1) {
        sim.running = false;
        sim.demoMode = false;
        sim.progIdx = -1;
        sim.tipPlunge = 0;
        if (sim.spinning) sim.spinning = false;
        if (sim.demoEval) { toast(`试磨完成：Ra≈${calcRa().toFixed(2)} μm（feed=${P.feed} mm/min）`, 'ok', 3800); sim.demoEval = false; }
        else toast('见光完成：直径读数即砂轮 X 基准', 'ok', 3200);
      }
    } else {
      stepProgram(dt);
      stepChips(dt);
      // 程序列表高亮
      const pl = document.querySelector('#gjProgList');
      if (pl) {
        [...pl.children].forEach((row, i) => {
          row.classList.toggle('cur', i === sim.progIdx);
          row.classList.toggle('done', i < sim.progIdx);
        });
      }
    }
  }
  stepTurret(dt);
  // 滑板/刀具跟随：滑板沿 X（工件 Z 向），刀尖距轴线=当前切削半径
  const rTipMm = Math.max(((sim.running || sim.demoMode) ? (sim.toX / 2 - P.wear) : STOCK_R + 1.5), 3);
  carriage.position.x = THREE.MathUtils.clamp(zToX(sim.tipZ), -4.2, 3.95);
  toolArm.position.set(carriage.position.x, CTR_Y, 0);
  const rTipU = Math.min(rTipMm * U, 0.42);
  toolHolder.position.z = -0.45 - rTipU;
  toolBit.position.z = -rTipU;
  sim.tipPlunge = THREE.MathUtils.clamp((STOCK_R - rTipMm) * U, -0.06, 0.3);
  // 尾座顶尖支承（本变体）：顶紧前移 / 松开退回 的平滑过渡
  if (tailstock) tailstock.position.x += (sim.tailX - tailstock.position.x) * Math.min(1, dt * 5);
  // 鼓形可视化：未顶紧且正在切削（或讲解章）→ 中段鼓包可见
  if (bulgeMesh) {
    const chNow = CHAPTERS[currentCh];
    bulgeMesh.visible = !sim.centerEngaged && ((sim.running && !sim.demoMode) || !!(chNow && chNow.showBulge));
  }
  if (sim.homeFlash > 0) sim.homeFlash -= dt;
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); }
  lcdTimer += dt;
  if (lcdTimer > 0.5) { lcdTimer = 0; refreshLcd(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjGrinding = {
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
  panelAction,
  engageCenter, releaseCenter,
  setParams(o) { Object.assign(P, o); if (o.sparkout != null) PROGRAM = mkGrindProgram(); },
  runProgram: () => { if (!sim.powered) panelAction('power'); panelAction('home'); panelAction('mode-auto'); startProgram(); },
  stopProgram,
  turretIndex,
  demoCut,
  demoThread,
  quizOpen, quizAnswer: (i) => { const q = QUESTIONS[quiz.idx]; const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      powered: sim.powered, mode: sim.mode, doorClosed: sim.doorClosed, homed: sim.homed,
      alarm: sim.alarm, running: sim.running, progIdx: sim.progIdx,
      turretIdx: sim.turretIdx, spinning: sim.spinning,
      centerEngaged: sim.centerEngaged,
      S: P.S, feed: P.feed, sparkout: P.sparkout, coolant: P.coolant, wear: P.wear,
      v: +calcV(30).toFixed(1),
      ra: +calcRa().toFixed(2),
      pw: +calcP(30).toFixed(2),
      progLines: PROGRAM.length,
      burned: !!sim.burned,
      dia: +(30 + P.wear * 2).toFixed(2),
      cutLen: WP.cutLen, faced: WP.faced, rAct: +(WP.r[30] * 2).toFixed(2),
      grooveDone: true,
      threadDone: WP.r[10] < 15.2,
      bulgeVisible: bulgeMesh ? bulgeMesh.visible : false,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  floorBuild();
  bedBuild();
  headstockBuild();
  turretBuild();
  tailstockBuild();
  enclosureBuild();
  cabinetBuild();
  panelBuild();
  stockBuild();
  ensureSurfaceTex();
  resetWorkpiece(true);
  buildBulge();
  bindParts(machine);
  scene.add(machine);
  initChips();
  buildAxes();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; }
  animate();
  window.__gjGrinding.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-grinding] boot failed:', err);
}
