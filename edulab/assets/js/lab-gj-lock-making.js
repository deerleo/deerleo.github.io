/* EduLab · 工匠学院 lab-gj-lock-making.js — 锁具制作（弹子锁）三维互动实训（锁具制作工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 mto 精简骨架上整编，场景为弹子锁剖视工位重建）。
   培训依据：《锁具制作工国家职业技能标准》（2025 年版·试行）职业编码 6-19-01-03（人社厅发〔2025〕35 号颁布）。
     职业定义「使用专用设备、工装和手工工具，将金属等材料制成钥匙、锁芯、锁头体、锁体等零部件，并装配成锁具的人员」；
     知识点对应「钥匙牙花加工（能铣或冲钥匙牙花）」「弹子孔加工（弹子机车削/钻削）」「零部件装配与检验」层级，
     不编造条目号；术语（牙花/弹子/锁芯/锁头体/锁梁/弹簧/互开率/保密性）与标准用词一致。
   教学核心：弹子锁剖视（锁体/锁芯/下弹子×5/上弹子×5/弹簧/封片/锁梁/钥匙槽）+
     钥匙牙花误差 → 弹子对位联动（教学式：对位偏差=牙花误差直传；|err|≤0.3mm 开启成功）+
     配钥匙误差 → 开启失败反馈分支（双向冒烟断言：超差失败告警 / 修配合格锁梁弹开）+
     开启力矩读数联动（弹簧预紧 → 力矩教学式）。
   教学参数：5 齿标准牙花深度 [0.5, 0.8, 0.6, 0.9, 0.7] mm（教学值）；误差窗口 ±0.3mm；
     开启力矩 T = 1.2 + 0.9×弹簧预紧 + 2.5×|误差| N·m（教学口径，页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 弹子锁教学基准（教学口径）
const SPEC = {
  depths: [0.5, 0.8, 0.6, 0.9, 0.7], // 5 齿标准牙花深度 mm
  errWin: 0.3,                        // 配匙误差窗口 mm
  springMin: 0.4, springMax: 1.6, springNom: 0.9, // 弹簧预紧 N（教学值）
};

const P = { err: 0, spring: SPEC.springNom, open: false };

// 对位偏差（教学式）：最大错位 = |误差|（牙花误差直传到弹子剪切线）
const calcOffset = () => +Math.abs(P.err).toFixed(2);
// 开启力矩（教学式）：T = 1.2 + 0.9×弹簧预紧 + 2.5×|误差|
const calcTorque = () => +(1.2 + 0.9 * P.spring + 2.5 * Math.abs(P.err)).toFixed(2);
const canOpen = () => calcOffset() <= SPEC.errWin;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 锁具。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  { key: 'shell', name: '锁体（外壳）', anchor: [0, 4.2, 0], desc: '职业定义零部件「锁体」：包容锁芯与弹子系统、连接锁梁的主体——压铸/切削成型后精修。' },
  { key: 'core', name: '锁芯（芯筒）', anchor: [0, 4.2, 1.2], desc: '职业定义零部件「锁芯/锁头体」：钥匙插入旋转的芯筒——弹子孔沿轴向钻削（弹子机车削/钻削加工）。' },
  { key: 'pin', name: '下弹子（平弹子）', anchor: [-1.4, 5.2, 1.2], desc: '弹子孔内与钥匙齿面接触的圆柱销——齿深决定其在孔内的高度，顶端须与剪切线齐平才能转动。' },
  { key: 'driver', name: '上弹子（平头弹子）', anchor: [-1.4, 6.0, 1.2], desc: '被弹簧压向剪切线的弹子——钥匙正确时下/上弹子在剪切线分界断开，锁芯才能旋转。' },
  { key: 'spring', name: '弹子弹簧', anchor: [1.4, 6.2, 1.2], desc: '压紧上弹子回位——「能操作弹簧机加工」：预紧力影响回位可靠性与开启手感（本页力矩联动）。' },
  { key: 'shear', name: '剪切线（对位线）', anchor: [0, 5.4, 1.2], desc: '锁芯与锁体的分界圆柱面——弹子系统在此线断开是开启的几何条件（本页对位判定的基准）。' },
  { key: 'shackle', name: '锁梁', anchor: [0, 8.6, -1], desc: 'U 形闭合梁：锁芯转动释放锁梁卡口——开启成功时弹开（本页开启反馈）。' },
  { key: 'keyblade', name: '钥匙（牙花齿形）', anchor: [0, 2.2, 1.2], desc: '职业定义产品「钥匙」：齿形按牙花编码铣/冲成型（「能铣或冲钥匙牙花」）——齿深与弹子高度一一对应。' },
  { key: 'mill', name: '配钥匙铣刀（牙花机）', anchor: [-7, 2.2, 0], desc: '钥匙牙花铣削设备：按牙花编码逐齿铣削——误差超窗即开启失败（本页分支演示的来源）。' },
  { key: 'cap', name: '弹子孔封片', anchor: [0, 7.0, 1.2], desc: '弹子孔口的封片（压装封口）：装配后防止弹子/弹簧脱出——「弹子孔封片的工艺」。' },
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

/* ============================== 弹子锁剖视建模 ============================== */

let shackleGroup = null, keyGroup = null, pinGroup = null, millBlade = null;
const pinPins = []; // { lower, upper, spring, x, stdDepth }
let shackleAngle = 0, shackleTarget = 0;

/* 工位材质 */
const CME = {
  shellBody: () => new THREE.MeshPhysicalMaterial({ color: 0x8fa8b8, roughness: 0.3, metalness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.3, transparent: true, opacity: 0.38, depthWrite: false }),
  shellEdge: () => stdMat(0x5f7580, 0.5, 0.4),
  coreMat: () => new THREE.MeshPhysicalMaterial({ color: 0xc8b070, roughness: 0.28, metalness: 0.75, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  pinLo: () => stdMat(0xd8d2c0, 0.3, 0.8),
  pinHi: () => stdMat(0x9aa4ac, 0.35, 0.8),
  springMat: () => stdMat(0xb08050, 0.4, 0.6),
  shearLine: () => new THREE.MeshStandardMaterial({ color: 0x40e080, emissive: 0x0d5a30, emissiveIntensity: 1.1, roughness: 0.4 }),
  shearBad: () => new THREE.MeshStandardMaterial({ color: 0xe05545, emissive: 0x5a140c, emissiveIntensity: 1.1, roughness: 0.4 }),
  shackleMat: () => new THREE.MeshPhysicalMaterial({ color: 0xb9bfc6, roughness: 0.22, metalness: 0.9, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
  keyMat: () => new THREE.MeshPhysicalMaterial({ color: 0xd4cba8, roughness: 0.3, metalness: 0.7, clearcoat: 0.4 }),
  millMat: () => stdMat(0x565e66, 0.5, 0.5),
  bladeMat: () => new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.2, metalness: 0.9 }),
  capMat: () => stdMat(0x6a7683, 0.45, 0.6),
  bench: () => stdMat(0x3d464e, 0.7, 0.2),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xb8433a, emissive: 0x5a100c, emissiveIntensity: 1.4, roughness: 0.4 }),
};

/* 地面/工作台 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(30, 40), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(mesh(box(26, 0.9, 12), CME.bench(), { p: [0, 0.45, -0.5], recv: true, cast: true })); // 工作台
  machine.add(g);
}

/* 锁体（半透外壳+锁梁耳） */
function shellBuild() {
  const g = partGroup(machine, 'shell');
  g.add(mesh(cyl(2.3, 2.3, 5.6, 26), CME.shellBody(), { p: [0, 4.2, -0.6] }));
  g.add(bakedMesh([
    [cyl(2.36, 2.36, 0.5, 26), 0, 6.9, -0.6],
    [cyl(2.36, 2.36, 0.5, 26), 0, 1.5, -0.6],
    [box(4.2, 1.2, 1.2), 0, 8.0, -1.0],
  ], CME.shellEdge()));
  g.position.set(0, 0, 0);
}

/* 锁芯（芯筒，前伸半透壳外） */
function coreBuild() {
  const g = partGroup(machine, 'core');
  g.add(mesh(cyl(1.25, 1.25, 6.4, 22), CME.coreMat(), { p: [0, 4.2, 0.9], r: [Math.PI / 2, 0, 0] }));
  // 键槽（钥匙槽）
  g.add(mesh(box(0.5, 0.5, 6.5), stdMat(0x8a7648, 0.4, 0.7), { p: [0, 3.0, 0.9] }));
  // 芯筒前端面（旋钮示意）
  g.add(mesh(cyl(0.55, 0.55, 0.4, 16), CME.coreMat(), { p: [0, 4.2, 4.2], r: [Math.PI / 2, 0, 0] }));
  g.position.set(0, 0, 0);
}

/* 弹子系统：5 组下弹子+上弹子+弹簧（沿芯筒轴向 x? ——芯筒沿 z，弹子孔垂直 y） */
function pinsBuild() {
  const g = partGroup(machine, 'pin');
  const gd = partGroup(machine, 'driver');
  const gs = partGroup(machine, 'spring');
  const xs = [-1.6, -0.8, 0, 0.8, 1.6];
  for (let i = 0; i < 5; i++) {
    const x = xs[i];
    const stdDepth = SPEC.depths[i];
    const loH = 1.8 - stdDepth; // 下弹子高度（齿深越深弹子越短）
    const lower = mesh(cyl(0.34, 0.34, 1, 14), CME.pinLo(), { p: [x, 0, 1.2] });
    lower.geometry = cyl(0.34, 0.34, loH, 14);
    lower.geometry.translate(0, loH / 2, 0);
    lower.position.set(x, 4.2 - loH + 0.35, 1.2); // 从芯筒底竖起
    const upper = mesh(cyl(0.34, 0.34, 0.9, 14), CME.pinHi(), { p: [x, 5.45, 1.2] });
    const spr = mesh(cyl(0.2, 0.2, 0.9, 8), CME.springMat(), { p: [x, 6.35, 1.2] });
    g.add(lower);
    gd.add(upper);
    gs.add(spr);
    pinPins.push({ lower, upper, spring: spr, x, stdDepth, loH });
  }
}

/* 剪切线（芯筒/锁体分界环——判定基准） */
function shearBuild() {
  const g = partGroup(machine, 'shear');
  shearRing = mesh(new THREE.TorusGeometry(1.27, 0.045, 8, 30), CME.shearLine(), { p: [0, 5.4, 1.2], r: [Math.PI / 2, 0, 0] });
  shearRing.material.userData.keepEmissive = true;
  g.add(shearRing);
}
let shearRing = null;

/* 弹子孔封片 */
function capBuild() {
  const g = partGroup(machine, 'cap');
  const caps = [];
  for (const x of [-1.6, -0.8, 0, 0.8, 1.6]) caps.push([cyl(0.4, 0.4, 0.12, 12), x, 6.85, 1.2]);
  g.add(bakedMesh(caps, CME.capMat()));
}

/* 锁梁（U 形，开启弹开） */
function shackleBuild() {
  shackleGroup = partGroup(machine, 'shackle');
  const legL = mesh(cyl(0.32, 0.32, 3.4, 14), CME.shackleMat(), { p: [-1.1, 8.6, -0.9] });
  const legR = mesh(cyl(0.32, 0.32, 3.4, 14), CME.shackleMat(), { p: [1.1, 8.6, -0.9] });
  const top = mesh(new THREE.TorusGeometry(1.1, 0.32, 12, 24, Math.PI), CME.shackleMat(), { p: [0, 10.3, -0.9], r: [0, 0, 0] });
  shackleGroup.add(legL);
  shackleGroup.add(legR);
  shackleGroup.add(top);
  // 锁梁开合 pivot 在右腿根部：将整组绕右腿 x=1.1 旋转
  shackleGroup.position.set(1.1, 6.9, -0.9);
  legL.position.set(-2.2, 1.7, 0);
  legR.position.set(0, 1.7, 0);
  top.position.set(-1.1, 3.4, 0);
}

/* 钥匙（齿形随误差联动） */
function keyBuild() {
  keyGroup = partGroup(machine, 'keyblade');
  keyGroup.add(mesh(cyl(0.28, 0.28, 5.6, 12), CME.keyMat(), { p: [0, 0, 0], r: [Math.PI / 2, 0, 0] }));
  keyGroup.add(mesh(box(0.9, 0.9, 0.5), CME.keyMat(), { p: [0, 0, 3.0] })); // 钥匙柄
  const teeth = [];
  for (let i = 0; i < 5; i++) {
    const t = mesh(box(0.62, 1, 0.34), CME.keyMat(), { p: [-1.6 + i * 0.8, 0, 0] });
    teeth.push(t);
    keyGroup.add(t);
  }
  keyGroup.position.set(0, 2.3, 6.2);
}

/* 配钥匙机（铣刀+夹具） */
function millBuild() {
  const g = partGroup(machine, 'mill');
  g.add(mesh(box(4.4, 1.0, 2.2), CME.millMat(), { p: [0, 0.5, 0], cast: true }));
  g.add(mesh(box(1.2, 2.2, 1.2), CME.millMat(), { p: [-1.2, 1.8, 0] }));
  // 工作台钥匙坯 + 夹钳（配钥匙对象：坯料夹持在铣刀正下方）
  g.add(mesh(box(3.0, 0.28, 0.6), CME.keyMat(), { p: [-0.3, 1.14, 0], cast: true }));
  g.add(mesh(box(0.3, 0.42, 0.9), CME.millMat(), { p: [-1.5, 1.35, 0] }));
  g.add(mesh(box(0.3, 0.42, 0.9), CME.millMat(), { p: [0.9, 1.35, 0] }));
  millBlade = mesh(cyl(0.5, 0.5, 0.16, 18), CME.bladeMat(), { p: [0.3, 2.05, 0], r: [Math.PI / 2, 0, 0] });
  millBlade.material.userData.keepEmissive = true;
  g.add(millBlade);
  g.add(mesh(cyl(0.24, 0.24, 1.2, 10), CME.bladeMat(), { p: [0.3, 2.9, 0] }));
  g.position.set(-7, 0.9, 0);
}

/* 开启状态灯 */
let stateLamp = null;
function lampBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  stateLamp = mesh(cyl(0.3, 0.3, 0.4, 12), CME.lampG(), { p: [2.9, 6.9, -0.6] });
  stateLamp.material.userData.keepEmissive = true;
  g.add(stateLamp);
  machine.add(g);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与工艺动态 ============================== */

const state = {
  alarm: null,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 牙花误差注入 → 弹子对位联动 */
function applyErr() {
  const off = P.err;
  for (let i = 0; i < pinPins.length; i++) {
    const pp = pinPins[i];
    const shift = off * 10; // mm→场景 0.1u/mm：1mm=10u 过大，取 1mm=0.9u 视觉比例
    const vis = off * 0.9;
    // 下弹子顶端位置：标准=剪切线 5.4；误差使下弹子高（正误差齿浅→下弹子长→顶端高于剪切线）
    pp.lower.scale.y = 1 + off * 0.45;
    // 上弹子跟随位移
    const loTop = (4.2 - pp.loH + 0.35) + pp.loH * (1 + off * 0.45);
    pp.upper.position.y = Math.max(5.4, loTop) + 0.45 + Math.max(0, off) * 0.0;
    pp.spring.position.y = pp.upper.position.y + 0.9;
  }
  // 剪切线配色 + 灯
  const ok = canOpen();
  if (shearRing) shearRing.material = ok ? CME.shearLine() : CME.shearBad();
  if (stateLamp) stateLamp.material = ok ? CME.lampG() : CME.lampR();
  drawKeyTeeth();
}

/* 钥匙齿形重建（齿高 = 标准深度 + 误差） */
function drawKeyTeeth() {
  let i = 0;
  keyGroup.traverse((o) => {
    if (o.geometry && o.geometry.type === 'BoxGeometry' && o.geometry.parameters.height === 1) {
      const std = SPEC.depths[i % 5];
      const d = Math.max(0.15, std + P.err);
      o.scale.set(1, d * 0.95, 1);
      o.position.y = -(d * 0.95) / 2 + 0.28;
      i++;
    }
  });
}

/* 开启/失败分支（工单双向落点） */
function tryOpen() {
  const ok = canOpen();
  if (ok) {
    P.open = true;
    shackleTarget = 0.9; // 锁梁弹开角度
    clearAlarm();
    toast(`✓ 开启成功：弹子在剪切线齐平（对位偏差 ${calcOffset().toFixed(2)} mm ≤ ${SPEC.errWin}），开启力矩 ${calcTorque().toFixed(2)} N·m`, 'ok', 3600);
  } else {
    P.open = false;
    shackleTarget = 0;
    setAlarm(`开启失败：对位偏差 ${calcOffset().toFixed(2)} mm 超出 ±${SPEC.errWin} mm 窗口——弹子错位锁芯无法转动，须重新修配牙花`);
  }
  hudRefresh();
}

/* 修配回标准 */
function refitKey() {
  P.err = 0;
  P.open = false;
  shackleTarget = 0;
  applyErr();
  clearAlarm();
  toast('✓ 牙花重新铣削回标准深度：对位偏差 0.00 mm，可试开', 'ok', 3000);
  hudRefresh();
}

/* 工艺复核 */
function checkFit() {
  const ok = canOpen();
  showEval('配匙质量复核（教学口径）', [
    ['牙花误差', `${P.err >= 0 ? '+' : ''}${P.err.toFixed(1)} mm`, Math.abs(P.err) > SPEC.errWin],
    ['对位偏差', `${calcOffset().toFixed(2)} mm`, !ok],
    ['开启力矩', `${calcTorque().toFixed(2)} N·m`, false],
    ['试开结论', ok ? '开启成功' : '开启失败', !ok],
  ], ok ? '对位偏差在窗口内——弹子齐平剪切线，开启合格。' : '误差超出 ±0.3mm 窗口——弹子错位，须重新修配牙花后复测。');
}

function stepLock(dt) {
  // 铣刀旋转
  if (millBlade) millBlade.rotation.y += dt * 8;
  // 锁梁弹开动画
  shackleAngle += (shackleTarget - shackleAngle) * Math.min(1, dt * 4);
  if (shackleGroup) shackleGroup.rotation.z = shackleAngle;
  // 弹簧呼吸微动（预紧可视化）
  const sq = 1 - P.spring * 0.12;
  for (const pp of pinPins) pp.spring.scale.y = sq + Math.sin(performance.now() * 0.003 + pp.x) * 0.02;
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepLock(dtv);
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
  front: { pos: [4, 7, 18], tgt: [0, 4.5, 0] },
  side: { pos: [18, 7, 4], tgt: [0, 4.5, 0] },
  left: { pos: [-14, 8, 12], tgt: [-3, 4, 0] },
  right: { pos: [14, 8, 12], tgt: [3, 4, 0] },
  top: { pos: [0, 20, 5], tgt: [0, 3, 0] },
  near: { pos: [3, 6.5, 9], tgt: [0, 4.8, 1.2] },
  far: { pos: [18, 14, 26], tgt: [0, 4, 0] },
  'pins-near': { pos: [2.5, 7.5, 6], tgt: [-0.2, 5.8, 1.2] },
  'key-near': { pos: [4.5, 5.5, 10.5], tgt: [-0.4, 2.3, 5.6] },
  'shackle-near': { pos: [4.5, 9.5, 6], tgt: [0, 8.8, -0.9] },
  'mill-near': { pos: [-3.8, 4.8, 6.6], tgt: [-7.1, 2.1, 0] },
  'shear-near': { pos: [2, 6, 5.5], tgt: [0, 5.4, 1.2] },
  'core-near': { pos: [3, 5, 8], tgt: [0, 4.2, 2] },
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
  { q: '弹子锁开启的几何条件是？', opts: ['钥匙越深越好', '下弹子顶端与剪切线齐平', '弹簧全部压紧', '锁梁拉直'], correct: 1, why: '钥匙齿形把每个下弹子顶到正确高度——上/下弹子在剪切线（锁芯与锁体分界面）断开，锁芯才能转动。' },
  { q: '配钥匙牙花误差超出窗口（±0.3mm）的直接后果是？', opts: ['没有影响', '对应弹子错位、开启失败', '弹簧断裂', '锁梁变形'], correct: 1, why: '齿深误差直传为弹子对位偏差——错位弹子卡在剪切线上锁芯转不动（本页分支演示，须重新修配牙花）。' },
  { q: '钥匙牙花加工对应的技能是？', opts: ['「能铣或冲钥匙牙花」', '焊接锁梁', '热处理锁体', '电镀钥匙'], correct: 0, why: '标准技能点「能铣或冲钥匙牙花」——牙花机按编码逐齿铣削齿形（本页配钥匙机）。' },
  { q: '弹子在锁芯孔内的正确装配顺序（从孔底向上）是？', opts: ['弹簧→上弹子→下弹子', '下弹子→上弹子→弹簧', '上弹子→弹簧→下弹子', '弹簧→下弹子→上弹子'], correct: 1, why: '孔底放下弹子（接触钥匙）、中间上弹子、孔口弹簧压紧后封片封口——装配次序错则对位失效。' },
  { q: '「互开率」这个检验指标衡量的是？', opts: ['锁具开启速度', '不同钥匙误开他锁的概率（保密性）', '锁梁强度', '钥匙寿命'], correct: 1, why: '互开率反映牙花编码的保密性——编码组合差异越大互开率越低（装配检验教学要点）。' },
  { q: '弹簧预紧力过大对锁具的影响是？', opts: ['开启力矩变大、插拔费力', '弹子丢失', '锁芯变松', '没有影响'], correct: 0, why: '教学式 T=1.2+0.9×预紧+2.5×误差：预紧过大力矩变大、手感差；过小则弹子易跳位（本页力矩联动）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '结构/联动/分支/检验四关都过了，弹子锁的原理与制作要点就算过关。' : '回看第 2/3/4/5 章，重点复习弹子对位与误差窗口。'}</p></div>`;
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
  P.err = 0;
  P.spring = SPEC.springNom;
  P.open = false;
  shackleTarget = 0;
  applyErr();
}
CHAPTERS.push({
  title: '弹子锁结构与制作流程',
  lesson: `<p>职业定义「将金属材料制成<b>钥匙、锁芯、锁头体、锁体</b>等零部件，并装配成锁具」。一把弹子挂锁的核心链：<b>锁体压铸 → 锁芯弹子孔钻削 → 弹子/弹簧装配 → 封片封口 → 钥匙牙花铣削 → 试开检验</b>。</p><p>本页为弹子锁剖视工位：锁体半透，能同时看到芯筒、5 组弹子、弹簧与剪切线。左侧点选零部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选零部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['牙花误差', 'err'], ['对位偏差', 'off'], ['开启力矩', 'tq'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('err', `${P.err >= 0 ? '+' : ''}${P.err.toFixed(1)} mm`);
      hud.set('off', `${calcOffset().toFixed(2)} mm`);
      hud.set('tq', `${calcTorque().toFixed(2)} N·m`);
      hud.set('st', P.open ? '已开启 ✓' : canOpen() ? '可开启' : '错位 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4, 7, 18], tgt: [0, 4.5, 0] },
});
CHAPTERS.push({
  title: '锁芯解剖：弹子·弹簧·剪切线',
  lesson: `<p>锁芯（芯筒）沿轴向钻 5 个<b>弹子孔</b>：孔底<b>下弹子</b>（接触钥匙齿面）、中间<b>上弹子</b>、孔口<b>弹簧</b>压紧后封片封口。<b>剪切线</b>是芯筒与锁体的分界圆柱面——开启=每个下弹子顶端恰好齐平剪切线。</p><p>绿环=剪切线基准。标准牙花深度（教学值）[0.5, 0.8, 0.6, 0.9, 0.7] mm，齿深越深下弹子越短。</p>`,
  mount(c) {
    const hud = hudCard([
      ['弹子组数', 'pn'], ['剪切线', 'sl'], ['弹簧预紧', 'sp'], ['封片', 'cp'],
    ]);
    c.appendChild(hud.el);
    hud.set('pn', '5 组');
    hud.set('sl', '对位基准（绿环）');
    hud.set('sp', `${P.spring.toFixed(1)} N`);
    hud.set('cp', '压装封口');
  },
  hud(c) { const h = hudCard([['弹子', 'p'], ['剪切线', 's']]); c.appendChild(h.el); h.set('p', '下弹子+上弹子'); h.set('s', '开启基准'); return h; },
  cam: { pos: [2.5, 7.5, 6], tgt: [-0.2, 5.8, 1.2] },
});
CHAPTERS.push({
  title: '钥匙牙花与齿形联动',
  lesson: `<p>钥匙齿形按<b>牙花编码</b>铣削（「能铣或冲钥匙牙花」）：每个齿深对应一枚下弹子高度——齿深+误差 → 下弹子长短变化 → 对位偏移。误差滑块直接驱动钥匙齿形与弹子系统联动。</p><p><b>对位偏差教学式</b>：偏差 = |牙花误差|；开启力矩 T = 1.2 + 0.9×弹簧预紧 + 2.5×|误差|（N·m）。拖动误差滑块观察齿形、弹子、剪切线环与力矩读数四方联动。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '牙花误差', min: -1.2, max: 1.2, step: 0.1, value: P.err, unit: ' mm', fmt: (v) => (v >= 0 ? '+' : '') + v.toFixed(1), onInput: (v) => { P.err = v; P.open = false; shackleTarget = 0; applyErr(); this._sync(); } }));
    c.appendChild(mkSlider({ label: '弹簧预紧', min: SPEC.springMin, max: SPEC.springMax, step: 0.1, value: P.spring, unit: ' N', fmt: (v) => v.toFixed(1), onInput: (v) => { P.spring = v; this._sync(); } }));
    const hud = hudCard([
      ['牙花误差', 'err'], ['对位偏差', 'off'], ['开启力矩', 'tq'], ['窗口判定', 'win'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('err', `${P.err >= 0 ? '+' : ''}${P.err.toFixed(1)} mm`);
      hud.set('off', `${calcOffset().toFixed(2)} mm`);
      hud.set('tq', `${calcTorque().toFixed(2)} N·m`);
      hud.set('win', canOpen() ? '窗口内 ✓' : '超差 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [3, 4, 10], tgt: [0, 3.6, 2] },
});
CHAPTERS.push({
  title: '配钥匙误差与开启失败分支',
  lesson: `<p><b>误差窗口 ±0.3mm</b>：窗口内弹子齐平剪切线可开启；超差则弹子错位锁芯转不动。<b>双向演示</b>：注入误差 → 试开 → 「开启失败」告警+剪切线变红；修配合格 → 试开 → <b>锁梁弹开</b>+剪切线恢复绿。</p><p>这正是配钥匙质检逻辑：先量牙花、再试开、超差即返工——「不合格零部件不装配」。</p>`,
  mount(c) {
    c.appendChild(mkChips([['std', '标准钥匙（误差 0）'], ['bad', '注入误差 +0.8mm']], Math.abs(P.err) > SPEC.errWin ? 'bad' : 'std', (k) => { P.err = k === 'bad' ? 0.8 : 0; P.open = false; shackleTarget = 0; applyErr(); this._sync(); }));
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('试开锁具', () => tryOpen(), true));
    row.appendChild(mkBtn('重新修配牙花', () => refitKey()));
    c.appendChild(row);
    c.appendChild(mkWideBtn('配匙质量复核', () => checkFit(), true));
    const hud = hudCard([
      ['对位偏差', 'off'], ['试开结论', 'res'], ['锁梁', 'sh'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('off', `${calcOffset().toFixed(2)} mm`);
      hud.set('res', P.open ? '开启成功 ✓' : canOpen() ? '可开启' : '失败 ⚠');
      hud.set('sh', P.open ? '弹开' : '闭合');
      hud.set('act', canOpen() ? '—' : '返工修配');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.5, 8.5, 9], tgt: [0, 5.5, 0] },
});
CHAPTERS.push({
  title: '装配与检验要点',
  lesson: `<p>装配链与检验要点：<b>弹子装配次序</b>（下弹子→上弹子→弹簧→封片压装）；<b>灵活度</b>——钥匙插拔顺畅、锁芯回转无卡滞；<b>互开率</b>——牙花编码组合差异决定保密性，抽检互开合格才算成品。</p><p>锁梁装配后做开启/闭合循环试验——本页锁梁弹开动画即开启反馈（教学示意）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['装配次序', 'seq'], ['灵活度', 'fl'], ['互开率', 'mr'], ['锁梁试验', 'sh'],
    ]);
    c.appendChild(hud.el);
    hud.set('seq', '弹子→弹簧→封片');
    hud.set('fl', '插拔顺畅无卡滞');
    hud.set('mr', '抽检合格');
    hud.set('sh', '开合循环试验');
  },
  hud(c) { const h = hudCard([['装配', 'a'], ['检验', 'i']]); c.appendChild(h.el); h.set('a', '次序正确'); h.set('i', '灵活+互开'); return h; },
  cam: { pos: [3.5, 8, 10], tgt: [0, 5, 0] },
});
CHAPTERS.push({
  title: '保密性与牙花编码',
  lesson: `<p>牙花编码是保密性的核心：编码组合数=齿深档数^弹子数——5 弹子×4 档深即 1024 种牙花（教学口径）。<b>互开率</b>检验不同钥匙误开他锁的概率；编码编排还须避免「不合理牙花」（如全等深、相邻等深过长序列）。</p><p>标准要求掌握「复杂形状钥匙牙花（含异形牙花）」加工——异形弹子（弹子加叶片）结构进一步提高保密性。</p>`,
  mount(c) {
    const hud = hudCard([
      ['弹子数', 'pn'], ['齿深档', 'lv'], ['编码组合', 'cb'], ['不合理牙花', 'bd'],
    ]);
    c.appendChild(hud.el);
    hud.set('pn', '5');
    hud.set('lv', '4 档（教学）');
    hud.set('cb', '4⁵ = 1024 种');
    hud.set('bd', '编排时规避');
  },
  hud(c) { const h = hudCard([['编码', 'c'], ['保密', 's']]); c.appendChild(h.el); h.set('c', '牙花编码'); h.set('s', '互开率控制'); return h; },
  cam: { pos: [3, 6, 9], tgt: [0, 4.8, 1.2] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：开启条件、误差后果、牙花技能点、装配次序、互开率与弹簧预紧。六题全对，弹子锁的原理与制作要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 18], tgt: [0, 4.5, 0] },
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'pins-near', 'key-near', 'shackle-near', 'mill-near', 'shear-near', 'core-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) { P.err = 0.8; applyErr(); }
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
  stepLock(0.001);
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
  stepLock(dt);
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

window.__gjLockMaking = {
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
  setParams(o) { Object.assign(P, o); applyErr(); },
  tryOpen,
  refitKey,
  checkFit,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      err: P.err,
      spring: P.spring,
      off: calcOffset(),
      torque: calcTorque(),
      canOpen: canOpen(),
      open: P.open,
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
  shellBuild();
  coreBuild();
  pinsBuild();
  shearBuild();
  capBuild();
  shackleBuild();
  keyBuild();
  millBuild();
  lampBuild();
  bindParts(machine);
  scene.add(machine);
  applyErr();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjLockMaking.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-lock-making] boot failed:', err);
}
window.addEventListener('resize', onResize);
