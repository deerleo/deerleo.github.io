/* EduLab · 工匠学院 lab-gj-renovation-butler.js — 装修管家项目管理三维互动实训（装修管家方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为住宅装修工段四阶段重建）。
   培训依据：〈装修管家〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（水电改造/瓦工/木工/油漆/工序交接/增项变更/工期/预算/竣工验收）为行业通用词。
   教学核心：同一住宅房间四阶段切换（水电管线/瓦工瓷砖/木工柜体/油漆涂刷）+
     施工顺序排序状态机（漏项/错序 → 工序返工告警双向；按序完成 → 工期预算锁定）+
     增项变更次数 → 工期/预算读数联动（教学式：工期 = 60 + 8×变更 天；预算 = 20 + 1.2×变更 万元）。
   教学参数：变更次数 0~8 次（标称 2）；工期/预算为教学口径（页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|pipe-near|tile-near|cab-near|paint-near|screen-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  chgMin: 0, chgMax: 8, chgNom: 2, // 增项变更次数（标称 2）
};

const PHASES = ['水电', '瓦工', '木工', '油漆'];
const P = { phase: -1, changes: SPEC.chgNom }; // phase -1 = 毛坯未开工

// 工期（教学式）：days = 60 + 8×变更次数
const calcDays = () => 60 + 8 * P.changes;
// 预算（教学式）：budget = 20 + 1.2×变更次数（万元）
const calcBudget = () => +(20 + 1.2 * P.changes).toFixed(1);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 装修工段。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  floor: () => stdMat(0x9a948a, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05),
  wall: () => stdMat(0x8a8578, 0.9, 0.05),
  wallPainted: () => stdMat(0xe8e2d4, 0.85, 0.0),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  pipeR: () => stdMat(0xc25a48, 0.5, 0.2),
  pipeB: () => stdMat(0x4a7fb8, 0.5, 0.2),
  trough: () => stdMat(0x6a6258, 0.7, 0.1),
  tile: () => new THREE.MeshStandardMaterial({ color: 0xc9c4b8, roughness: 0.35, metalness: 0.05 }),
  grout: () => stdMat(0xa8a29a, 0.8, 0.0),
  cabWood: () => stdMat(0x8a6a4f, 0.6, 0.1),
  cabDoor: () => stdMat(0x9a7a5f, 0.55, 0.1),
  doorFrame: () => stdMat(0x6e5640, 0.6, 0.1),
  paintFilm: () => new THREE.MeshStandardMaterial({ color: 0xf0ebe0, roughness: 0.85, transparent: true, opacity: 0.9 }),
  roller: () => stdMat(0xd8b53a, 0.5, 0.1),
  rollerHandle: () => stdMat(0x3a4249, 0.55, 0.4),
  brick: () => stdMat(0xb04a3a, 0.8, 0.05),
  cement: () => stdMat(0xa8a29a, 0.9, 0.0),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  lampG: () => stdMat(0x37c46f, 0.4, 0), lampR: () => new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.4, emissive: 0x4a0d08, emissiveIntensity: 0.3 }),
  chest: () => stdMat(0x8a7a5a, 0.8, 0.05),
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
  { key: 'pipe', name: '水电管线（给水/回水）', anchor: [-9, 2.6, -2], desc: '水电改造是装修第一步：给水（蓝）/电线管（红）沿墙敷设——「先水电后贴砖」，管线封槽后瓦工才能进场。' },
  { key: 'trough', name: '地面线槽', anchor: [-4, 0.1, 2], desc: '地面开槽布线（线槽盖板示意）：强弱电分离、横平竖直——水电验收要打压与摇表测试后才进入下一道工序。' },
  { key: 'tile', name: '瓦工瓷砖面', anchor: [3, 0.15, 1], desc: '瓦工阶段：地面瓷砖/墙砖铺贴——基底找平、留缝对缝；贴砖前必须完成水电验收（顺序错了要砸砖返工）。' },
  { key: 'cab', name: '木工柜体', anchor: [-8.6, 1.9, 1], desc: '木工阶段：定制柜体/门套/吊顶基层——柜体尺寸要与水电点位、瓷砖完成面配合（现场复尺）。' },
  { key: 'door', name: '门套', anchor: [8.6, 1.6, -1], desc: '门套安装：先瓦工后木工再油漆——门套压在瓷砖完成面上，顺序颠倒会出现缝隙返工。' },
  { key: 'paint', name: '油漆涂刷面', anchor: [0, 3.2, -6.2], desc: '油漆阶段（最后一道）：墙面涂刷/腻子打磨——油漆收尾后安装灯具洁具，竣工保洁与验收。' },
  { key: 'roller', name: '滚筒刷', anchor: [1.5, 2.2, -5], desc: '滚筒涂刷动画：滚涂方向一致、避免漏刷流坠——油漆工序是「顺序排序」的最后一环。' },
  { key: 'screen', name: '项目进度屏', anchor: [4.5, 3.4, -6], desc: '工期/预算/阶段实时读数：工期 = 60 + 8×变更（天）、预算 = 20 + 1.2×变更（万元）——装修管家的项目管理看板（教学口径）。' },
  { key: 'tools', name: '工具台', anchor: [-3.5, 1.05, 5], desc: '现场工具台与防护：成品保护、动线管理——项目管理不仅排工序，还要管现场安全与成品保护。' },
  { key: 'stack', name: '材料堆场', anchor: [6.5, 0.5, 4], desc: '材料堆场：砖块/水泥/漆桶分类码放——材料进场计划与工序匹配，避免占道与二次搬运。' },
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
machine.name = 'renovation-room';

let phaseGroups = [];      // 四阶段模型组（visible 切换）
let paintFilmMesh = null;  // 油漆覆盖膜（phase3 显示）
let rollerMesh = null;     // 滚筒刷（动画）
let screenMesh = null;
let rollerT = 0;

function floorBuild() {
  machine.add(mesh(box(24, 0.24, 16), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(6, 0.02, 4), CM.zoneA(), { p: [-4, 0.02, 4] }));
  machine.add(mesh(box(4.5, 0.02, 3.5), CM.zoneB(), { p: [6, 0.02, 4] }));
  machine.add(mesh(box(24, 5.5, 0.35), CM.wall(), { p: [0, 2.75, -7], recv: true, name: 'part-paint' }));   // 后墙（油漆对象）
  machine.add(mesh(box(0.35, 5.5, 16), CM.wall(), { p: [-11, 2.75, 0], recv: true, name: 'part-paint' }));  // 左墙
  machine.add(mesh(box(0.35, 5.5, 16), CM.wall(), { p: [11, 2.75, 0], recv: true, name: 'part-paint' }));   // 右墙
}

function pipeBuild() {
  const g = new THREE.Group();
  const mkPipe = (pts, mat) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const tube = mesh(new THREE.TubeGeometry(curve, 24, 0.075, 8), mat, { name: 'part-pipe' });
    g.add(tube);
  };
  // 给水管（蓝）沿左墙+后墙
  mkPipe([[-10.6, 0.5, 4], [-10.6, 2.2, 2], [-10.6, 2.2, -4], [-10.6, 2.2, -6.4], [-7, 2.2, -6.6], [-2, 2.2, -6.6]], CM.pipeB());
  // 电线管（红）沿左墙高位+后墙
  mkPipe([[-10.6, 3.4, 5], [-10.6, 3.4, -1], [-10.6, 3.4, -6.4], [-5, 3.4, -6.6], [0, 3.4, -6.6]], CM.pipeR());
  // 地面线槽
  const t = partGroup(g, 'trough');
  t.add(mesh(box(6, 0.06, 0.3), CM.trough(), { p: [-4, 0.14, 2], name: 'part-trough' }));
  t.add(mesh(box(0.3, 0.06, 5), CM.trough(), { p: [-1.2, 0.14, 4.2], name: 'part-trough' }));
  g.visible = false;
  phaseGroups.push(g);
  machine.add(g);
}

function tileBuild() {
  const g = new THREE.Group();
  // 地面大砖阵列（合并格纹：4×3 大板 + 缝隙底）
  g.add(mesh(box(11.6, 0.03, 9.6), CM.grout(), { p: [0, 0.13, 1], name: 'part-tile' }));
  const texCv = document.createElement('canvas');
  texCv.width = 512; texCv.height = 424;
  const ctx = texCv.getContext('2d');
  ctx.fillStyle = '#c9c4b8'; ctx.fillRect(0, 0, 512, 424);
  ctx.strokeStyle = '#a8a29a'; ctx.lineWidth = 6;
  for (let x = 0; x <= 512; x += 128) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 424); ctx.stroke(); }
  for (let y = 0; y <= 424; y += 106) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
  const tex = new THREE.CanvasTexture(texCv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.05, 9.2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.05 }));
  slab.position.set(0, 0.17, 1);
  slab.receiveShadow = true;
  slab.name = 'part-tile';
  g.add(slab);
  g.visible = false;
  phaseGroups.push(g);
  machine.add(g);
}

function cabBuild() {
  const g = new THREE.Group();
  const c = partGroup(g, 'cab');
  // 左墙通高柜体
  c.add(mesh(box(0.7, 2.9, 7.5), CM.cabWood(), { p: [-10.2, 1.5, 1], cast: true, name: 'part-cab' }));
  for (let i = 0; i < 4; i++) {
    c.add(mesh(box(0.08, 0.62, 7.1), CM.cabDoor(), { p: [-9.82, 0.72 + i * 0.72, 1], name: 'part-cab' }));
  }
  // 门套（右墙洞口）
  const d = partGroup(g, 'door');
  d.add(mesh(box(0.22, 2.6, 0.3), CM.doorFrame(), { p: [10.9, 1.3, -2.2], name: 'part-door' }));
  d.add(mesh(box(0.22, 2.6, 0.3), CM.doorFrame(), { p: [10.9, 1.3, -0.6], name: 'part-door' }));
  d.add(mesh(box(0.22, 0.24, 2.2), CM.doorFrame(), { p: [10.9, 2.55, -1.4], name: 'part-door' }));
  g.visible = false;
  phaseGroups.push(g);
  machine.add(g);
}

function paintBuild() {
  const g = new THREE.Group();
  // 油漆覆盖膜（三面墙内侧涂刷层）
  paintFilmMesh = new THREE.Group();
  paintFilmMesh.name = 'paint-film-root';
  paintFilmMesh.add(mesh(box(23.4, 5.2, 0.06), CM.paintFilm(), { p: [0, 2.7, -6.78], name: 'part-paint' }));
  paintFilmMesh.add(mesh(box(0.06, 5.2, 15.4), CM.paintFilm(), { p: [-10.78, 2.7, 0], name: 'part-paint' }));
  paintFilmMesh.add(mesh(box(0.06, 5.2, 15.4), CM.paintFilm(), { p: [10.78, 2.7, 0], name: 'part-paint' }));
  g.add(paintFilmMesh);
  // 滚筒刷（动画沿后墙移动）
  const rg = partGroup(g, 'roller');
  rollerMesh = new THREE.Group();
  rollerMesh.add(mesh(cyl(0.18, 0.18, 0.55, 12), CM.roller(), { r: [Math.PI / 2, 0, 0], name: 'part-roller' }));
  rollerMesh.add(mesh(box(0.07, 0.55, 0.07), CM.rollerHandle(), { p: [0, -0.5, 0], name: 'part-roller' }));
  rollerMesh.position.set(1.5, 2.2, -6.42);
  rg.add(rollerMesh);
  g.visible = false;
  phaseGroups.push(g);
  machine.add(g);
}

function windowBuild() {
  const g = partGroup(machine, 'door');
  g.add(mesh(box(2.6, 0.16, 0.34), CM.doorFrame(), { p: [4, 3.3, -6.9], name: 'part-door' }));
  g.add(mesh(box(2.6, 0.16, 0.34), CM.doorFrame(), { p: [4, 1.7, -6.9], name: 'part-door' }));
  g.add(mesh(box(0.16, 1.6, 0.34), CM.doorFrame(), { p: [2.8, 2.5, -6.9], name: 'part-door' }));
  g.add(mesh(box(0.16, 1.6, 0.34), CM.doorFrame(), { p: [5.2, 2.5, -6.9], name: 'part-door' }));
  g.add(mesh(box(2.3, 1.35, 0.05), CM.pipeB(), { p: [4, 2.5, -6.9] }));
}

function screenBuild() {
  const g = partGroup(machine, 'screen');
  g.add(mesh(box(4.0, 2.1, 0.16), CM.steelD(), { p: [4.5, 3.35, -6.55], cast: true, name: 'part-screen' }));
  screenMesh = mesh(box(3.6, 1.7, 0.06), CM.screenFace(), { p: [4.5, 3.35, -6.44] });
  g.add(screenMesh);
}

function toolsBuild() {
  const g = partGroup(machine, 'tools');
  g.add(mesh(box(3.2, 0.12, 1.4), CM.cabWood(), { p: [-3.5, 0.92, 5], cast: true, name: 'part-tools' }));
  for (const [x, z] of [[-4.9, 4.4], [-2.1, 4.4], [-4.9, 5.6], [-2.1, 5.6]]) {
    g.add(mesh(box(0.12, 0.86, 0.12), CM.steelD(), { p: [x, 0.43, z] }));
  }
  g.add(mesh(box(0.9, 0.22, 0.5), CM.rollerHandle(), { p: [-4.2, 1.1, 5] }));
  g.add(mesh(cyl(0.14, 0.16, 0.3, 12), CM.roller(), { p: [-3.2, 1.13, 5.1] }));
  g.add(mesh(box(0.7, 0.3, 0.45), CM.steel(), { p: [-2.4, 1.13, 4.8] }));
}

function stackBuild() {
  const g = partGroup(machine, 'stack');
  // 砖垛
  for (let r = 0; r < 3; r++) {
    g.add(mesh(box(1.4, 0.22, 0.9), CM.brick(), { p: [6.3, 0.2 + r * 0.24, 4.4], cast: true, name: 'part-stack' }));
  }
  // 水泥袋
  g.add(mesh(box(0.6, 0.3, 0.9), CM.cement(), { p: [7.4, 0.24, 3.6], cast: true, name: 'part-stack' }));
  g.add(mesh(box(0.6, 0.3, 0.9), CM.cement(), { p: [7.4, 0.55, 3.62], cast: true, name: 'part-stack' }));
  // 漆桶
  for (let i = 0; i < 2; i++) {
    g.add(mesh(cyl(0.2, 0.22, 0.36, 12), CM.roller(), { p: [5.4 + i * 0.5, 0.27, 3.5], cast: true, name: 'part-stack' }));
  }
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

const seq = { picks: [], wrong: false, done: false };

function applyParams() {
  if (screenMesh) drawScreen();
  hudRefresh();
}

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fd8e8'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`当前阶段：${P.phase < 0 ? '毛坯（未开工）' : PHASES[P.phase]}`, 36, 80);
  ctx.fillText(`工期读数 ${calcDays()} 天`, 36, 150);
  ctx.fillText(`预算读数 ${calcBudget().toFixed(1)} 万元`, 36, 220);
  ctx.fillStyle = '#e8c89f'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`增项变更 ${P.changes} 次（8 天/1.2 万·次）`, 36, 292);
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f';
  ctx.fillText(state.alarm ? '工序返工告警' : seq.done ? '四阶段排序完成 ✓' : '排序练习中', 36, 352);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {
  // 滚筒刷沿后墙往复（油漆阶段）
  if (rollerMesh && phaseGroups[3] && phaseGroups[3].visible) {
    rollerT += dt * 1.1;
    const k = (Math.sin(rollerT) + 1) / 2;
    rollerMesh.position.set(-2 + k * 6.5, 2.2 + Math.sin(rollerT * 2) * 0.5, -6.42);
    rollerMesh.rotation.y = k * 0.3;
  }
}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
}

function setPhase(i) {
  P.phase = i;
  phaseGroups.forEach((g, j) => { g.visible = (j === i); });
  applyParams();
}

function seqPick(i) {
  if (seq.done) return;
  if (seq.picks.includes(i)) return;
  const expect = seq.picks.length;
  if (i !== expect) {
    seq.wrong = true;
    setAlarm(`工序返工告警：第 ${expect + 1} 步应为「${PHASES[expect]}」，实际点了「${PHASES[i]}」——漏项/错序即返工（正确顺序：水电→瓦工→木工→油漆）`);
    applyParams();
    return;
  }
  seq.picks.push(i);
  seq.wrong = false;
  setPhase(i);
  if (seq.picks.length === 4) {
    seq.done = true;
    clearAlarm();
    toast('✓ 四阶段排序全部正确：水电→瓦工→木工→油漆，工期预算锁定', 'ok', 3800);
  }
  applyParams();
}

function seqReset() {
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  clearAlarm();
  setPhase(-1);
  toast('排序练习已重置（毛坯态）', '', 2600);
}

function checkEval() {
  const bad = state.alarm != null;
  showEval('项目管理复核（教学口径）', [
    ['当前阶段', P.phase < 0 ? '毛坯' : `${P.phase + 1}/4 ${PHASES[P.phase]}`, false],
    ['排序进度', `${seq.picks.length}/4（${seq.picks.map((i) => PHASES[i]).join('→') || '未开始'}）`, seq.wrong],
    ['增项变更', `${P.changes} 次`, P.changes > 5],
    ['工期读数', `${calcDays()} 天`, calcDays() > 100],
    ['预算读数', `${calcBudget().toFixed(1)} 万元`, calcBudget() > 26],
    ['工序告警', state.alarm ? '命中 ⚠' : '无 ✓', bad],
  ], bad ? '存在返工告警——按正确顺序（水电→瓦工→木工→油漆）重新排程，返工即工期与预算双超。' : '工序与读数正常——按周例会节奏跟踪节点，增项须书面确认后再变更。');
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
  front: { pos: [0, 6, 21], tgt: [0, 2, 0] },
  side: { pos: [21, 6, 8], tgt: [0, 2, 0] },
  left: { pos: [-20, 7, 12], tgt: [-4, 1.6, 0] },
  right: { pos: [20, 7, 12], tgt: [4, 2, 0] },
  top: { pos: [0, 20, 6], tgt: [0, 0.8, 0] },
  near: { pos: [1, 4, 12], tgt: [0, 1.6, 0] },
  far: { pos: [24, 12, 28], tgt: [0, 2, 0] },
  'pipe-near': { pos: [-2.5, 4.4, 9.5], tgt: [-9.2, 2.1, -3.2] },
  'tile-near': { pos: [1.5, 4.5, 8], tgt: [0, 0.3, 1] },
  'cab-near': { pos: [-4.6, 2.6, 6], tgt: [-10, 1.8, 1] },
  'paint-near': { pos: [0.5, 3.4, -0.5], tgt: [0, 3, -6.5] },
  'screen-near': { pos: [4.5, 3.8, -1.5], tgt: [4.5, 3.3, -6.4] },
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
  { q: '装修管家的核心职责是？', opts: ['亲自完成全部施工', '统筹工序排程/工期预算/材料进场与验收交接的项目管理', '只管买材料', '只负责打扫'], correct: 1, why: '装修管家定位（教学参考口径）：对工期、预算、质量与协调负总责的项目管理者——本页排序/工期/预算三项联动即其日常工作。' },
  { q: '住宅装修四阶段的正确顺序是？', opts: ['油漆→木工→瓦工→水电', '水电→瓦工→木工→油漆', '瓦工→水电→油漆→木工', '木工→油漆→水电→瓦工'], correct: 1, why: '「先水电后贴砖、先瓦工后木工、油漆收尾」：管线封槽后才能铺砖，柜体门套在瓷砖完成面之后，油漆是最后一道面层工序（本页排序练习）。' },
  { q: '跳过水电验收直接贴砖的风险是？', opts: ['没有风险', '管线隐蔽后无法打压/摇表测试，渗漏断路要砸砖返工', '贴砖更快', '省水泥'], correct: 1, why: '隐蔽工程验收是工序交接的前置条件——漏项即返工：本页排序状态机对漏项直接给出「工序返工告警」。' },
  { q: '按本页教学式，增项变更 2 次时工期/预算读数是？', opts: ['60 天 / 20 万', '76 天 / 22.4 万', '84 天 / 24.8 万', '68 天 / 21.2 万'], correct: 1, why: '教学式：工期 = 60 + 8×2 = 76 天；预算 = 20 + 1.2×2 = 22.4 万元（页面注明教学口径）。' },
  { q: '客户现场口头提出增项，管家首先应？', opts: ['直接开工', '书面确认变更内容与价差后再排入工序', '拒绝一切变更', '先干完再算钱'], correct: 1, why: '增项变更须书面确认（内容/价差/工期影响）后再变更——口头增项是结算纠纷的主要来源（本页变更滑块联动读数）。' },
  { q: '油漆阶段的施工要点是？', opts: ['一遍成活越厚越好', '基层打磨到位、滚涂方向一致、避免漏刷与流坠', '不需要保护成品', '先装灯具后油漆'], correct: 1, why: '油漆收尾讲究基层与工序：打磨/一致性涂刷防流坠；油漆后安装灯具洁具并做成品保护与竣工保洁（本页滚筒动画示意）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '工序认知/排序分支/读数联动/变更管理四关都过了，装修项目管理的要点就算过关。' : '回看第 2/5/6 章，重点复习工序顺序与工期预算联动。'}</p></div>`;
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
  title: '装修管家职责与工段总览',
  lesson: `<p>〈装修管家〉（2025 年第七批新职业）：对住宅装修项目的<b>工序排程/工期/预算/质量与协调</b>负总责的项目管理者。</p><p>同一房间四阶段（水电→瓦工→木工→油漆）：本页以「阶段切换」展示同一空间的改造演进，毛坯态起步。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['阶段', 'ph'], ['工期', 'dy'], ['预算', 'bg'], ['排序', 'sq'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ph', P.phase < 0 ? '毛坯' : `${PHASES[P.phase]}`);
      hud.set('dy', `${calcDays()} 天`);
      hud.set('bg', `${calcBudget().toFixed(1)} 万`);
      hud.set('sq', `${seq.picks.length}/4`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 6, 21], tgt: [0, 2, 0] },
});
CHAPTERS.push({
  title: '水电改造阶段',
  lesson: `<p>水电是装修第一步：给水管（蓝）沿墙敷设、电线管（红）高位走线、地面线槽布线——<b>横平竖直、强弱电分离</b>。</p><p>隐蔽工程验收（打压/摇表测试）是瓦工进场的前置条件：管线一旦被封在瓷砖下，返工成本极高。</p>`,
  mount(c) {
    const hud = hudCard([
      ['给水管', 'wp'], ['电线管', 'ep'], ['线槽', 'tg'], ['验收', 'ac'],
    ]);
    c.appendChild(hud.el);
    hud.set('wp', '蓝·沿墙中位');
    hud.set('ep', '红·高位走线');
    hud.set('tg', '横平竖直');
    hud.set('ac', '打压+摇表');
  },
  hud(c) { const h = hudCard([['管线', 'p'], ['验收', 'a']]); c.appendChild(h.el); h.set('p', '隐蔽工程'); h.set('a', '瓦工前置'); return h; },
  cam: { pos: [-2.5, 4.4, 9.5], tgt: [-9.2, 2.1, -3.2] },
});
CHAPTERS.push({
  title: '瓦工阶段',
  lesson: `<p>瓦工：<b>地面找平→瓷砖铺贴→墙砖</b>。基底找平决定空鼓率，留缝对缝决定观感——大板砖缝对齐是验收重点。</p><p>贴砖必须在水电验收合格后：本页瓷砖面（格纹地砖阵列）即瓦工完成态示意。</p>`,
  mount(c) {
    const hud = hudCard([
      ['基底', 'bs'], ['留缝', 'gv'], ['空鼓率', 'hw'], ['顺序', 'sq'],
    ]);
    c.appendChild(hud.el);
    hud.set('bs', '找平验收');
    hud.set('gv', '对缝一致');
    hud.set('hw', '敲击抽检');
    hud.set('sq', '水电之后');
  },
  hud(c) { const h = hudCard([['瓷砖', 't'], ['顺序', 's']]); c.appendChild(h.el); h.set('t', '大板对缝'); h.set('s', '水电验收后'); return h; },
  cam: { pos: [1.5, 4.5, 8], tgt: [0, 0.3, 1] },
});
CHAPTERS.push({
  title: '木工阶段',
  lesson: `<p>木工：<b>定制柜体/门套/吊顶基层</b>。柜体尺寸须现场复尺（与水电点位、瓷砖完成面配合）——门套压在瓷砖完成面上，顺序颠倒会出现缝隙。</p><p>本页左墙通高柜+右墙门套即木工完成态示意。</p>`,
  mount(c) {
    const hud = hudCard([
      ['柜体', 'cb'], ['门套', 'dr'], ['复尺', 'ms'], ['交接面', 'jn'],
    ]);
    c.appendChild(hud.el);
    hud.set('cb', '通高定制');
    hud.set('dr', '压瓷砖完成面');
    hud.set('ms', '现场复尺');
    hud.set('jn', '瓦工→木工');
  },
  hud(c) { const h = hudCard([['柜体', 'c'], ['门套', 'd']]); c.appendChild(h.el); h.set('c', '左墙通高'); h.set('d', '右墙洞口'); return h; },
  cam: { pos: [-4.6, 2.6, 6], tgt: [-10, 1.8, 1] },
});
CHAPTERS.push({
  title: '油漆阶段与工序排序练习（双向）',
  lesson: `<p>油漆是<b>最后一道面层工序</b>：基层打磨→滚涂（方向一致防流坠）→成品保护。正确顺序：<b>水电→瓦工→木工→油漆</b>。</p><p><b>双向演示</b>：错序点选 → 「工序返工告警」；重置后按序完成 → 四阶段锁定、工期预算落定——「漏项即返工」是项目管理的硬约束。</p>`,
  mount(c) {
    c.appendChild(mkChips(PHASES.map((t, i) => [String(i), `${i + 1} ${t}`]), '', (k) => { seqPick(+k); this._sync(); }));
    c.appendChild(mkWideBtn('重置排序练习', () => { seqReset(); this._sync(); }));
    c.appendChild(mkWideBtn('项目管理复核', () => checkEval(), true));
    const hud = hudCard([
      ['排序进度', 'sq'], ['当前阶段', 'ph'], ['告警', 'al'], ['锁定', 'lk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sq', `${seq.picks.length}/4（${seq.picks.map((i) => PHASES[i]).join('→') || '未开始'}）`);
      hud.set('ph', P.phase < 0 ? '毛坯' : PHASES[P.phase]);
      hud.set('al', state.alarm ? '返工 ⚠' : '无 ✓');
      hud.set('lk', seq.done ? '已锁定 ✓' : '练习中');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 6, 19], tgt: [0, 2, 0] },
});
CHAPTERS.push({
  title: '工期预算联动（增项变更）',
  lesson: `<p>项目管理两条主线读数：<b>工期 = 60 + 8×变更次数</b>（天）、<b>预算 = 20 + 1.2×变更次数</b>（万元）——每一次增项变更都同时消耗工期与预算（教学口径）。</p><p>变更管理：书面确认（内容/价差/工期影响）→ 排入工序 → 同步业主，口头增项是结算纠纷的主要来源。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '增项变更次数', min: SPEC.chgMin, max: SPEC.chgMax, step: 1, value: P.changes, unit: ' 次', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ changes: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('项目管理复核', () => checkEval(), true));
    const hud = hudCard([
      ['变更', 'ch'], ['工期', 'dy'], ['预算', 'bg'], ['风险', 'rk'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ch', `${P.changes} 次`);
      hud.set('dy', `${calcDays()} 天`);
      hud.set('bg', `${calcBudget().toFixed(1)} 万`);
      hud.set('rk', P.changes > 5 ? '工期预算双超 ⚠' : '可控 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.5, 3.8, -1.5], tgt: [4.5, 3.3, -6.4] },
});
CHAPTERS.push({
  title: '竣工验收与交付',
  lesson: `<p>竣工四步：油漆收尾 → 灯具洁具安装 → 竣工保洁 → <b>竣工验收</b>（逐项核对：瓷砖空鼓/柜体缝隙/油漆观感/水电点位）。</p><p>交付物：竣工图纸、保修卡、结算单（对照增项变更记录）——装修管家以「验收交接」收口项目管理（本页复核弹层收口）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('项目管理复核', () => checkEval(), true));
    const hud = hudCard([
      ['竣工保洁', 'cl'], ['逐项验收', 'ac'], ['结算', 'st'], ['保修', 'wr'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cl', '成品保护');
      hud.set('ac', '空鼓/缝隙/观感');
      hud.set('st', `对照 ${P.changes} 次变更`);
      hud.set('wr', '保修卡交付');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-6, 5, 16], tgt: [-2, 1.8, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：管家职责、工序顺序、漏项风险、工期预算计算、增项管理与油漆要点。六题全对，装修项目管理的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 16], tgt: [0, 3, 0] },
});

function resetAll() {
  clearAlarm();
  P.changes = SPEC.chgNom;
  seq.picks = [];
  seq.wrong = false;
  seq.done = false;
  setPhase(-1);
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'pipe-near', 'tile-near', 'cab-near', 'paint-near', 'screen-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { setPhase(3); seq.wrong = true; state.alarm = '工序返工告警（示意注入态）'; }
    if (i >= 1 && i <= 4 && P.phase !== i - 1 && i !== 4) setPhase(i === 4 ? 3 : i - 1);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    if (SHOT === 'pipe-near') setPhase(0);
    else if (SHOT === 'tile-near') setPhase(1);
    else if (SHOT === 'cab-near') setPhase(2);
    else if (SHOT === 'paint-near') setPhase(3);
    gotoChapter(0, true);
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  stepAnim(0.001);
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
  stepAnim(STILL ? 0 : dt);
  if (!STILL) controls.update();
  renderer.render(scene, camera);
}

/* ============================== 调试 API ============================== */

window.__gjRenovationButler = {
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
  setPhase,
  seqPick,
  seqReset,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      phase: P.phase,
      changes: P.changes,
      days: calcDays(),
      budget: calcBudget(),
      picks: seq.picks.slice(),
      done: seq.done,
      wrong: seq.wrong,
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
  pipeBuild();
  tileBuild();
  cabBuild();
  paintBuild();
  windowBuild();
  screenBuild();
  toolsBuild();
  stackBuild();
  drawScreenInit();
  bindParts(machine);
  scene.add(machine);
  setPhase(-1);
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
  window.__gjRenovationButler.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-renovation-butler] boot failed:', err);
}

window.addEventListener('resize', onResize);
