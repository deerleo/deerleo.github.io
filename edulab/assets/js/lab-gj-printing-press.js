/* EduLab · 工匠学院 lab-gj-printing-press.js — 印刷设备装配调试（胶印机）三维互动实训（印刷设备装配调试工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 mto 精简骨架上整编，场景为胶印机机组剖视重建）。
   培训依据：《印刷设备装配调试工国家职业技能标准》（2025 年版·试行）职业编码 6-21-02-00（人社厅发〔2025〕35 号颁布）。
     职业定义「使用机械设备或工装、工具、量具及检测仪器等，装配、调试印刷设备的人员」；
     知识点对应「给纸/输纸装置装配调试」「润湿与着墨装置（墨辊）装配调试」「压印滚筒装配调试」「收纸装置」层级，
     不编造条目号；术语（给纸/输纸/润湿/着墨/压印/收纸/滚筒/墨辊/套印/色组）为标准高频用词。
   教学核心：胶印机组剖视链（给纸机→输纸台→润湿装置→着墨装置→三滚筒压印（印版/橡皮/压印）→收纸堆）+
     墨辊压力/水量 → 水墨平衡指数联动（教学式 WB = 1 − 0.8×|墨−3|/3 − 0.6×|水−2.5|/2.5，≥0.75 合格）+
     糊版/脏版双向分支（墨大水小→糊版告警；水大墨小→脏版告警；恢复→合格清警）+
     三滚筒相对旋转动画+印品样张三态切换。
   教学参数：墨辊压力窗口 2~4（教学刻度）、水量窗口 1.5~3.5；糊版阈值：墨>4 且 水<1.5；
     脏版阈值：水>3.5 且 墨<3（教学口径，页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 水墨平衡教学基准（教学口径）
const SPEC = {
  inkMin: 1, inkMax: 6, inkLo: 2, inkHi: 4, inkNom: 3,   // 墨辊压力刻度
  watMin: 0.5, watMax: 5, watLo: 1.5, watHi: 3.5, watNom: 2.5, // 水量刻度
  wbOk: 0.75,                                            // 水墨平衡合格线
};

const P = { ink: 3, water: 2.5, defect: 'none' }; // 墨辊压力 / 水量 / 缺陷态（none|paste|dirty）

// 水墨平衡指数（教学式）：WB = 1 − 0.8×|墨−3|/3 − 0.6×|水−2.5|/2.5
const calcWB = () => Math.max(0, +(1 - 0.8 * Math.abs(P.ink - 3) / 3 - 0.6 * Math.abs(P.water - 2.5) / 2.5).toFixed(2));
const wbOk = () => calcWB() >= SPEC.wbOk && P.defect === 'none';
// 缺陷判定：墨大水小 → 糊版；水大墨小 → 脏版
function judgeDefect() {
  if (P.ink > 4 && P.water < 1.5) return 'paste';
  if (P.water > 3.5 && P.ink < 3) return 'dirty';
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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 胶印机。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 40, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(12, 9, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 80;
  controls.target.set(0, 5, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(13, 22, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -24; keyLight.shadow.camera.right = 24;
  keyLight.shadow.camera.top = 24; keyLight.shadow.camera.bottom = -20;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-13, 10, -12);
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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  plate: () => stdMat(0x2f363d, 0.62, 0.3),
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
const PARTS = [
  { key: 'feeder', name: '给纸机', anchor: [-13, 4.5, 0], desc: '职业定义装配调试对象「给纸装置」：分纸/递纸把纸堆纸张逐张送入输纸台——飞达调试是机组开工第一关。' },
  { key: 'conveyor', name: '输纸台（输纸带）', anchor: [-7, 3.4, 0], desc: '标准高频词「输纸」：输纸带+压轮把纸张平稳送向前规——输纸不畅直接造成套印不准。' },
  { key: 'damping', name: '润湿装置（水斗）', anchor: [-1.5, 7.6, 0], desc: '润湿装置向印版供润湿液：水斗辊/串水辊——水量过大即「脏版/花版」（本页分支）。' },
  { key: 'inking', name: '着墨装置（墨斗墨辊）', anchor: [3.5, 7.6, 0], desc: '着墨装置由墨斗+串墨辊+着墨辊组构成：墨辊压力决定下墨量——墨量过大即「糊版」（本页分支）。' },
  { key: 'plate', name: '印版滚筒', anchor: [7, 5.2, 0], desc: '图文载体滚筒：润湿后图文区着墨、空白区亲水——三滚筒压印链的第一级。' },
  { key: 'blanket', name: '橡皮滚筒', anchor: [7, 3.6, 1.9], desc: '胶印核心：橡皮布把印版图文转印到承印物（间接印刷=「胶印」之名）——包衬压力须调试。' },
  { key: 'impression', name: '压印滚筒', anchor: [7, 2.2, -1.6], desc: '压印滚筒把纸张压向橡皮滚筒完成图文转移——滚筒压力/咬牙精度影响印品质量与套印。' },
  { key: 'delivery', name: '收纸堆', anchor: [14, 3.2, 0], desc: '标准高频词「收纸」：收纸链排把印张运到收纸堆垛——收纸不齐/蹭脏是末道质量关。' },
  { key: 'sideframe', name: '传动侧墙板', anchor: [2, 5, -3.2], desc: '机组机架：墙板孔的同轴度是滚筒装配件的定位基准——「装配、调试印刷设备」的结构基础。' },
  { key: 'panel', name: '控制屏（水墨平衡）', anchor: [2, 11.5, 1.6], desc: '水墨平衡指数/墨压/水量三读数：调试人员据此判断印品质量趋势（本页参数联动显示终端）。' },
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
function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

/* ============================== 胶印机组建模 ============================== */

let plateCyl = null, blanketCyl = null, impressCyl = null, sheetMesh = null;
let screenCanvas = null, screenMesh = null;
const rollSpeed = 1.4;

/* 工位材质 */
const CME = {
  frame: () => stdMat(0x565e66, 0.5, 0.5),
  frameLight: () => stdMat(0x8b96a0, 0.4, 0.6),
  rollerRubber: () => new THREE.MeshPhysicalMaterial({ color: 0x3a3f45, roughness: 0.6, metalness: 0.1, clearcoat: 0.3 }),
  rollerSteel: () => new THREE.MeshPhysicalMaterial({ color: 0xb9bfc6, roughness: 0.22, metalness: 0.9, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
  rollerPlate: () => new THREE.MeshPhysicalMaterial({ color: 0xc8b070, roughness: 0.3, metalness: 0.6, clearcoat: 0.4 }),
  inkMat: () => new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.4, metalness: 0.2 }),
  waterMat: () => new THREE.MeshStandardMaterial({ color: 0x5aa8d8, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.7 }),
  paperMat: () => new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.85, metalness: 0 }),
  sheetGood: () => new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.85, metalness: 0 }),
  sheetPaste: () => new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: 0.7, metalness: 0.1 }),   // 糊版：发灰发黑
  sheetDirty: () => new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9, metalness: 0 }),   // 脏版：发浅脱墨
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampY: () => new THREE.MeshStandardMaterial({ color: 0xd0a030, emissive: 0x5a3c06, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.4, roughness: 0.4 }),
  rack: () => stdMat(0x565e66, 0.5, 0.5),
  screenBg: () => stdMat(0x0d1a14, 0.5, 0.1),
};

/* 地面 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(40, 48), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  machine.add(g);
}

/* 给纸机（纸堆+飞达头） */
function feederBuild() {
  const g = partGroup(machine, 'feeder');
  g.add(mesh(box(3.6, 2.2, 3.2), CME.paperMat(), { p: [0, 1.1, 0], cast: true })); // 纸堆
  g.add(mesh(box(4.0, 1.6, 3.4), CME.frameLight(), { p: [0, 3.0, 0], cast: true })); // 飞达头罩
  g.add(mesh(cyl(0.5, 0.5, 3.2, 14), CME.rollerSteel(), { p: [0, 4.3, 0], r: [Math.PI / 2, 0, 0] }));
  g.position.set(-13, 0, 0);
}

/* 输纸台 */
function conveyorBuild() {
  const g = partGroup(machine, 'conveyor');
  g.add(mesh(box(9.5, 0.3, 3.0), CME.frameLight(), { p: [0, 3.2, 0], recv: true }));
  const rolls = [];
  for (let i = 0; i < 6; i++) rolls.push([cyl(0.22, 0.22, 3.0, 10), -4.2 + i * 1.7, 2.95, 0, Math.PI / 2, 0, 0]);
  g.add(bakedMesh(rolls, CME.rollerSteel()));
  g.add(mesh(box(9.5, 0.12, 3.0), CME.paperMat(), { p: [0, 3.42, 0] })); // 输纸带
  g.position.set(-7, 0, 0);
}

/* 润湿装置（水斗辊组） */
function dampingBuild() {
  const g = partGroup(machine, 'damping');
  g.add(mesh(box(3.4, 1.4, 2.6), CME.frame(), { p: [0, 6.9, 0], cast: true }));
  const w1 = mesh(cyl(0.55, 0.55, 2.4, 14), CME.waterMat(), { p: [-0.7, 7.9, 0], r: [Math.PI / 2, 0, 0] });
  const w2 = mesh(cyl(0.45, 0.45, 2.4, 14), CME.rollerSteel(), { p: [0.7, 7.9, 0], r: [Math.PI / 2, 0, 0] });
  w1.material.userData.keepEmissive = true;
  g.add(w1);
  g.add(w2);
  g.add(mesh(box(3.0, 0.5, 2.2), CME.waterMat(), { p: [0, 6.4, 0] })); // 水斗液面
  g.position.set(-1.5, 0, 0);
}

/* 着墨装置（墨斗+墨辊组 3 辊） */
function inkingBuild() {
  const g = partGroup(machine, 'inking');
  g.add(mesh(box(4.2, 1.2, 2.6), CME.frame(), { p: [0, 6.8, 0], cast: true }));
  g.add(mesh(box(3.4, 0.5, 2.2), CME.inkMat(), { p: [0, 7.5, 0] })); // 墨斗
  const r1 = mesh(cyl(0.5, 0.5, 2.4, 14), CME.inkMat(), { p: [-1.0, 6.0, 0], r: [Math.PI / 2, 0, 0] });
  const r2 = mesh(cyl(0.42, 0.42, 2.4, 14), CME.rollerSteel(), { p: [0.1, 6.0, 0], r: [Math.PI / 2, 0, 0] });
  const r3 = mesh(cyl(0.55, 0.55, 2.4, 14), CME.rollerRubber(), { p: [1.2, 6.0, 0], r: [Math.PI / 2, 0, 0] });
  g.add(r1);
  g.add(r2);
  g.add(r3);
  g.position.set(3.5, 0, 0);
}

/* 三滚筒压印机构（印版/橡皮/压印 品字排列） */
function cylinderBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  plateCyl = mesh(cyl(1.5, 1.5, 3.0, 26), CME.rollerPlate(), { p: [7, 5.2, 0], r: [Math.PI / 2, 0, 0], cast: true });
  blanketCyl = mesh(cyl(1.4, 1.4, 3.0, 26), CME.rollerRubber(), { p: [7, 3.6, 1.9], r: [Math.PI / 2, 0, 0], cast: true });
  impressCyl = mesh(cyl(1.4, 1.4, 3.0, 26), CME.rollerSteel(), { p: [7, 2.2, -1.6], r: [Math.PI / 2, 0, 0], cast: true });
  // 印版滚筒图文条（emissive 示意）
  const img = mesh(box(2.6, 0.12, 0.8), new THREE.MeshStandardMaterial({ color: 0x384860, emissive: 0x18283c, emissiveIntensity: 0.8, roughness: 0.5 }), { p: [7, 6.6, 0] });
  img.material.userData.keepEmissive = true;
  g.add(plateCyl);
  g.add(blanketCyl);
  g.add(impressCyl);
  g.add(img);
  // 印张（穿过压印点的纸）
  sheetMesh = mesh(box(2.2, 0.06, 3.0), CME.sheetGood(), { p: [7, 2.2, 2.4] });
  g.add(sheetMesh);
  machine.add(g);
}

/* 传动侧墙板 */
function sideframeBuild() {
  const g = partGroup(machine, 'sideframe');
  g.add(bakedMesh([
    [box(1.0, 9.5, 0.7), 0, 4.75, 0],
    [box(20.5, 0.6, 0.7), -6, 9.3, 0],
    [box(20.5, 0.5, 0.7), -6, 0.35, 0],
  ], CME.frame()));
  // 滚筒轴承孔（同心圆示意）
  const holes = [];
  for (const y of [5.2, 3.6, 2.2]) holes.push([new THREE.TorusGeometry(1.7, 0.09, 8, 20), 8.6, y, 0, 0, Math.PI / 2, 0]);
  g.add(bakedMesh(holes, CME.frameLight()));
  g.position.set(1.5, 0, -3.0);
}

/* 收纸堆 */
function deliveryBuild() {
  const g = partGroup(machine, 'delivery');
  g.add(mesh(box(3.4, 2.4, 3.0), CME.paperMat(), { p: [0, 1.2, 0], cast: true }));
  g.add(mesh(box(3.0, 0.5, 2.6), CME.paperMat(), { p: [0, 2.65, 0] }));
  // 收纸链排臂
  g.add(bakedMesh([
    [box(3.2, 0.16, 0.16), 0, 4.6, 0.6],
    [box(0.16, 0.5, 0.16), -1.4, 4.3, 0.6],
    [box(0.16, 0.5, 0.16), 1.4, 4.3, 0.6],
  ], CME.frame()));
  g.position.set(14, 0, 0);
}

/* 控制屏 */
function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(5.2, 3.6, 0.5), CME.rack(), { p: [0, 1.8, 0], cast: true }));
  screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256; screenCanvas.height = 96;
  const tex = new THREE.CanvasTexture(screenCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  screenMesh = mesh(box(4.4, 2.6, 0.12), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.5 }), { p: [0, 2.0, 0.3] });
  screenMesh.material.userData.keepEmissive = true;
  g.add(screenMesh);
  g.position.set(2, 9.8, 1.6);
}

function drawScreen() {
  if (!screenCanvas) return;
  const c = screenCanvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = '#7d97a8';
  c.font = '10px sans-serif';
  c.fillText(`墨压=${P.ink.toFixed(1)}  水量=${P.water.toFixed(1)}`, 12, 16);
  const wb = calcWB();
  c.font = '22px sans-serif';
  c.fillStyle = wbOk() ? '#5ad0a0' : '#e06a5a';
  c.fillText(`水墨平衡 ${wb.toFixed(2)}`, 40, 52);
  c.font = '12px sans-serif';
  c.fillStyle = P.defect === 'paste' ? '#e06a5a' : P.defect === 'dirty' ? '#e0a05a' : '#5ad0a0';
  c.fillText(P.defect === 'paste' ? '糊版 ⚠ 降墨/加水' : P.defect === 'dirty' ? '脏版 ⚠ 减水/校墨' : wbOk() ? '水墨平衡 ✓ 印品合格' : '失衡趋势，调整参数', 40, 80);
  if (screenMesh) screenMesh.material.map.needsUpdate = true;
}

/* 缺陷分支（工单双向落点） */
let lampMesh = null;
function lampBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  lampMesh = mesh(cyl(0.28, 0.28, 0.36, 12), CME.lampG(), { p: [4.9, 9.3, 1.6] });
  lampMesh.material.userData.keepEmissive = true;
  g.add(lampMesh);
  machine.add(g);
}
function applyInkWater() {
  P.defect = judgeDefect();
  if (sheetMesh) {
    sheetMesh.material = P.defect === 'paste' ? CME.sheetPaste() : P.defect === 'dirty' ? CME.sheetDirty() : CME.sheetGood();
  }
  if (lampMesh) lampMesh.material = P.defect === 'paste' ? CME.lampR() : P.defect === 'dirty' ? CME.lampY() : CME.lampG();
  drawScreen();
}
function setInkWater(ink, water) {
  P.ink = ink; P.water = water;
  applyInkWater();
}
function clearDefect() {
  P.ink = SPEC.inkNom; P.water = SPEC.watNom;
  P.defect = 'none';
  applyInkWater();
  clearAlarm();
  toast('✓ 水墨恢复平衡：墨压 3.0 / 水量 2.5，印品合格', 'ok', 3200);
  hudRefresh();
}
function pasteDemo() {
  setInkWater(5.2, 1.0);
  setAlarm('糊版告警：墨量过大+水量不足——网点堵塞发糊，降低墨辊压力/增大润湿液');
  hudRefresh();
}
function dirtyDemo() {
  setInkWater(2.2, 4.4);
  setAlarm('脏版告警：水量过大+墨量不足——印迹发浅脱墨（花版），减小水量并校准墨辊');
  hudRefresh();
}

/* 工艺复核 */
function checkBalance() {
  const wb = calcWB();
  const bad = !wbOk();
  showEval('水墨平衡复核（教学口径）', [
    ['墨辊压力', `${P.ink.toFixed(1)}（窗口 2~4）`, P.ink < SPEC.inkLo || P.ink > SPEC.inkHi],
    ['水量', `${P.water.toFixed(1)}（窗口 1.5~3.5）`, P.water < SPEC.watLo || P.water > SPEC.watHi],
    ['水墨平衡指数', `${wb.toFixed(2)}`, !wbOk()],
    ['印品判定', wbOk() ? '合格' : P.defect === 'paste' ? '糊版' : P.defect === 'dirty' ? '脏版' : '失衡趋势', bad],
  ], bad ? '水墨失衡——按糊版降墨加水 / 脏版减水校墨的方向调整。' : '水墨平衡在窗口内——印品合格，记录调试参数。');
}

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function stepPress(dt) {
  // 三滚筒相对旋转（品字：印版顺、橡皮逆、压印顺）
  if (plateCyl) plateCyl.rotation.x += dt * rollSpeed;
  if (blanketCyl) blanketCyl.rotation.x -= dt * rollSpeed * 1.07;
  if (impressCyl) impressCyl.rotation.x += dt * rollSpeed;
  // 印张间歇前移（收纸方向）
  if (sheetMesh) {
    const t = (performance.now() * 0.0006) % 1;
    sheetMesh.position.z = 2.4 + t * 6;
    sheetMesh.visible = t < 0.85;
  }
  drawScreen();
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepPress(dtv);
}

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
  front: { pos: [4, 9, 24], tgt: [1, 5, 0] },
  side: { pos: [26, 10, 6], tgt: [1, 5, 0] },
  left: { pos: [-18, 10, 16], tgt: [-5, 4.5, 0] },
  right: { pos: [20, 10, 16], tgt: [7, 4.5, 0] },
  top: { pos: [1, 24, 6], tgt: [1, 3, 0] },
  near: { pos: [12, 8, 10], tgt: [7, 4, 0] },
  far: { pos: [24, 16, 32], tgt: [1, 5, 0] },
  'feeder-near': { pos: [-9, 6, 8], tgt: [-13, 3.5, 0] },
  'conv-near': { pos: [-7, 6, 7], tgt: [-7, 3.4, 0] },
  'damp-near': { pos: [1.5, 9.5, 5.5], tgt: [-1.5, 7.6, 0] },
  'ink-near': { pos: [6.5, 9.5, 5.5], tgt: [3.5, 7, 0] },
  'cyl-near': { pos: [11, 6.5, 8], tgt: [7, 3.8, 0] },
  'delivery-near': { pos: [18, 7, 8], tgt: [14, 2.8, 0] },
  'panel-near': { pos: [6, 12, 7], tgt: [2, 11.5, 1.6] },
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
  { q: '胶印机组的正确工艺链顺序是？', opts: ['压印→给纸→着墨', '给纸→输纸→润湿/着墨→压印→收纸', '收纸→压印→输纸', '着墨→给纸→压印'], correct: 1, why: '职业定义装配调试对象覆盖全链：给纸机分纸→输纸台输送→润湿/着墨供墨供水→三滚筒压印→收纸堆垛。' },
  { q: '胶印「间接印刷」的核心部件是？', opts: ['印版滚筒直接压纸', '橡皮滚筒转印图文', '收纸链排', '水斗辊'], correct: 1, why: '印版图文先转到橡皮滚筒、再由橡皮布压印到纸上——这就是「胶印（offset）」名称的由来。' },
  { q: '墨量过大+水量不足的典型印品缺陷是？', opts: ['脏版（发浅脱墨）', '糊版（网点堵塞发糊）', '套印不准', '纸张褶皱'], correct: 1, why: '墨大水小→油墨乳化不足网点并糊——「糊版」告警；处置方向是降低墨辊压力/增大润湿液（本页分支演示）。' },
  { q: '水量过大+墨量不足会发生什么？', opts: ['糊版', '脏版/花版（印迹发浅脱墨）', '滚筒磨损', '收纸不齐'], correct: 1, why: '水大墨小→图文区被润湿液侵占脱墨——「脏版」告警；处置方向是减小水量并校准墨辊（本页分支演示）。' },
  { q: '输纸不畅（歪张/空张）最先影响的质量指标是？', opts: ['墨色深浅', '套印精度', '纸张克重', '收纸堆高度'], correct: 1, why: '纸张到位不准前规即套印不准——「输纸」「套印」是标准高频词，输纸调试是套印的前提。' },
  { q: '传动侧墙板对装配的意义是？', opts: ['只是外观罩壳', '墙板孔同轴度是滚筒装配件的定位基准', '承载印张', '储存墨料'], correct: 1, why: '滚筒轴颈装入墙板孔——孔系同轴度决定滚筒压力均匀与运转平稳，是「装配、调试印刷设备」的结构基准。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '机组链/三滚筒/水墨平衡/缺陷处置四关都过了，胶印机调试要点就算过关。' : '回看第 3/4/5 章，重点复习水墨平衡与缺陷方向。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.ink = SPEC.inkNom;
  P.water = SPEC.watNom;
  P.defect = 'none';
  applyInkWater();
}
CHAPTERS.push({
  title: '胶印机机组总览',
  lesson: `<p>职业定义「使用机械设备或工装、工具、量具及检测仪器等，<b>装配、调试印刷设备</b>」。单色胶印机组工艺链：<b>给纸机 → 输纸台 → 润湿装置 → 着墨装置 → 三滚筒压印（印版/橡皮/压印）→ 收纸堆</b>，两侧墙板为机架基准。</p><p>左侧点选部件查看装配调试要点。三滚筒做相对旋转动画、印张间歇向收纸方向输出（教学示意）。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['墨辊压力', 'ink'], ['水量', 'wat'], ['水墨平衡', 'wb'], ['印品', 'q'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ink', `${P.ink.toFixed(1)}`);
      hud.set('wat', `${P.water.toFixed(1)}`);
      hud.set('wb', `${calcWB().toFixed(2)}`);
      hud.set('q', P.defect === 'none' ? '合格 ✓' : P.defect === 'paste' ? '糊版 ⚠' : '脏版 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 9, 24], tgt: [1, 5, 0] },
});
CHAPTERS.push({
  title: '给纸与输纸系统',
  lesson: `<p><b>给纸机（飞达）</b>分纸/递纸把纸堆纸张逐张送入输纸台；<b>输纸带+压轮</b>把纸张平稳送向前规定位。飞达调试是机组开工第一关——输纸不畅（歪张/空张/双张）直接造成套印不准与停机。</p><p>输纸带上的纸张按「前规+侧规」两方向定位后由递纸牙咬住交给压印滚筒——定位精度=套印精度的基础。</p>`,
  mount(c) {
    const hud = hudCard([
      ['飞达状态', 'fd'], ['输纸带', 'cv'], ['前规定位', 'fg'], ['双张控制', 'dc'],
    ]);
    c.appendChild(hud.el);
    hud.set('fd', '分纸正常');
    hud.set('cv', '压轮贴合');
    hud.set('fg', '到位一致');
    hud.set('dc', '双张停机');
  },
  hud(c) { const h = hudCard([['给纸', 'f'], ['输纸', 'c']]); c.appendChild(h.el); h.set('f', '逐张分离'); h.set('c', '平稳输送'); return h; },
  cam: { pos: [-9, 6, 8], tgt: [-13, 3.5, 0] },
});
CHAPTERS.push({
  title: '润湿与着墨装置',
  lesson: `<p>胶印原理=油水相斥：<b>润湿装置</b>（水斗辊/串水辊）给印版空白区供润湿液；<b>着墨装置</b>（墨斗+串墨辊+着墨辊组）给图文区供墨。<b>水墨平衡</b>是胶印质量的命门：水大墨小→脏版，墨大水小→糊版。</p><p>墨辊压力决定下墨量（本页「墨压」滑块）；水斗液供给量对应「水量」滑块——下一章看它们如何驱动印品质量。</p>`,
  mount(c) {
    const hud = hudCard([
      ['水斗辊', 'wr'], ['墨斗', 'ib'], ['串墨辊', 'or'], ['水墨平衡', 'wb'],
    ]);
    c.appendChild(hud.el);
    hud.set('wr', `水量 ${P.water.toFixed(1)}`);
    hud.set('ib', `墨压 ${P.ink.toFixed(1)}`);
    hud.set('or', '匀墨串动');
    hud.set('wb', `${calcWB().toFixed(2)} ${wbOk() ? '✓' : '⚠'}`);
  },
  hud(c) { const h = hudCard([['润湿', 'd'], ['着墨', 'i']]); c.appendChild(h.el); h.set('d', '供水空白区'); h.set('i', '供墨图文区'); return h; },
  cam: { pos: [3, 11, 9], tgt: [1, 7.3, 0] },
});
CHAPTERS.push({
  title: '三滚筒压印与参数联动',
  lesson: `<p>压印机构三滚筒品字排列：<b>印版滚筒</b>（图文载体）→ <b>橡皮滚筒</b>（转印）→ <b>压印滚筒</b>（压纸完成转移）。橡皮滚筒是「胶印」间接印刷的核心——包衬压力须逐滚筒调试。</p><p><b>水墨平衡指数教学式</b>：WB = 1 − 0.8×|墨−3|/3 − 0.6×|水−2.5|/2.5，≥0.75 合格。调整双滑块观察控制屏指数与印张样张联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '墨辊压力', min: SPEC.inkMin, max: SPEC.inkMax, step: 0.1, value: P.ink, unit: '', fmt: (v) => v.toFixed(1), onInput: (v) => { setInkWater(v, P.water); this._sync(); } }));
    c.appendChild(mkSlider({ label: '水量', min: SPEC.watMin, max: SPEC.watMax, step: 0.1, value: P.water, unit: '', fmt: (v) => v.toFixed(1), onInput: (v) => { setInkWater(P.ink, v); this._sync(); } }));
    const hud = hudCard([
      ['墨压', 'ink'], ['水量', 'wat'], ['平衡指数', 'wb'], ['判定', 'win'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ink', `${P.ink.toFixed(1)}${P.ink > SPEC.inkHi || P.ink < SPEC.inkLo ? ' ⚠' : ''}`);
      hud.set('wat', `${P.water.toFixed(1)}${P.water > SPEC.watHi || P.water < SPEC.watLo ? ' ⚠' : ''}`);
      hud.set('wb', `${calcWB().toFixed(2)}`);
      hud.set('win', wbOk() ? '合格 ✓' : P.defect === 'paste' ? '糊版 ⚠' : P.defect === 'dirty' ? '脏版 ⚠' : '失衡 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [11, 6.5, 8], tgt: [7, 3.8, 0] },
});
CHAPTERS.push({
  title: '糊版与脏版分支（双向）',
  lesson: `<p>两大典型缺陷反向对偶：<b>糊版</b>=墨大（>4）+水小（<1.5）→网点堵塞发糊；<b>脏版/花版</b>=水大（>3.5）+墨小（<3）→印迹发浅脱墨。</p><p><b>双向演示</b>：注入糊版 → 印张发灰+红灯+告警；注入脏版 → 印张发浅+黄灯+告警；「恢复水墨平衡」→ 清警回合格。调试口诀：<b>糊版降墨加水，脏版减水校墨</b>。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '水墨平衡'], ['paste', '注入糊版工况'], ['dirty', '注入脏版工况']], P.defect === 'paste' ? 'paste' : P.defect === 'dirty' ? 'dirty' : 'ok', (k) => {
      if (k === 'ok') clearDefect();
      else if (k === 'paste') pasteDemo();
      else dirtyDemo();
      this._sync();
    }));
    c.appendChild(mkWideBtn('水墨平衡复核', () => checkBalance(), true));
    const hud = hudCard([
      ['缺陷态', 'df'], ['印张样张', 'sh'], ['状态灯', 'lp'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('df', P.defect === 'none' ? '无 ✓' : P.defect === 'paste' ? '糊版 ⚠' : '脏版 ⚠');
      hud.set('sh', P.defect === 'paste' ? '发灰发糊' : P.defect === 'dirty' ? '发浅脱墨' : '网点清晰');
      hud.set('lp', P.defect === 'paste' ? '红 ⚠' : P.defect === 'dirty' ? '黄 ⚠' : '绿 ✓');
      hud.set('act', P.defect === 'paste' ? '降墨/加水' : P.defect === 'dirty' ? '减水/校墨' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [13.5, 8.5, 13.5], tgt: [5.5, 3.5, 0] },
});
CHAPTERS.push({
  title: '套印与收纸',
  lesson: `<p><b>套印</b>是多色组印刷的命门：第 2~4 色组的滚筒须与第一色组套准（色组间规矩与传纸滚筒咬牙精度）——输纸定位误差与滚筒压力波动都会破坏套印。</p><p><b>收纸</b>：收纸链排把印张运到收纸堆垛，喷粉防蹭脏、理纸机构收齐——收纸不齐/背面蹭脏是末道质量关。</p>`,
  mount(c) {
    const hud = hudCard([
      ['套印精度', 'rg'], ['色组间传纸', 'tr'], ['收纸链排', 'dl'], ['防蹭脏', 'sp'],
    ]);
    c.appendChild(hud.el);
    hud.set('rg', '±0.1mm（教学）');
    hud.set('tr', '咬牙交接平稳');
    hud.set('dl', '链排运转');
    hud.set('sp', '喷粉开启');
  },
  hud(c) { const h = hudCard([['套印', 'r'], ['收纸', 'd']]); c.appendChild(h.el); h.set('r', '多色套准'); h.set('d', '堆垛整齐'); return h; },
  cam: { pos: [18, 8, 12], tgt: [12, 4, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：机组链、间接印刷、糊版、脏版、套印与墙板基准。六题全对，胶印机装配调试的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [7, 13, 24], tgt: [1, 5, 0] },
});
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
    const key = 'edulab-gjpp-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'feeder-near', 'conv-near', 'damp-near', 'ink-near', 'cyl-near', 'delivery-near', 'panel-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { pasteDemo(); }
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
  stepPress(0.001);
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
  stepPress(dt);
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

window.__gjPrintingPress = {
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
  setInkWater,
  clearDefect,
  pasteDemo,
  dirtyDemo,
  checkBalance,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      ink: P.ink,
      water: P.water,
      wb: calcWB(),
      wbOk: wbOk(),
      defect: P.defect,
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
  onResize();
  floorBuild();
  feederBuild();
  conveyorBuild();
  dampingBuild();
  inkingBuild();
  cylinderBuild();
  sideframeBuild();
  deliveryBuild();
  panelBuild();
  lampBuild();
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
  window.__gjPrintingPress.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-printing-press] boot failed:', err);
}
window.addEventListener('resize', onResize);
