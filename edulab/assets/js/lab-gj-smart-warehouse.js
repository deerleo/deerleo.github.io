/* EduLab · 工匠学院 lab-gj-smart-warehouse.js — 智慧仓运维三维互动实训（智慧仓运维员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为自动化立体仓工位重建）。
   培训依据：〈智慧仓运维员〉（2025 年第七批新工种，物流服务师L 下设）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（立体仓库/堆垛机/输送线/AGV/货位/波次/出入库/调度）为行业通用词。
   教学核心：自动化立体仓（3 巷道堆垛机 / 4 排×5 列×3 层货架阵列 / 输送线 / 2 台 AGV）+
     入库-存储-拣选出库全流程动画（托盘上载→堆垛机上架→波次拣选→AGV 接驳→出库泊位）+
     订单波次滑块 → AGV 调度读数联动（教学式：完成率=已送达/波次需求，AGV 2 台固定）+
     巷道堵塞 → 改路分支双向（A 巷道红闪告警 → 改路指令 → B 巷道代跑 → 恢复清警）。
   教学参数：AGV 单循环 9 s（接驳 1 s + 重载行驶 3 s + 泊位卸载 0.5 s + 空载返回 4.5 s），双机错峰 4.5 s；
     出库节拍 = 9/2 = 4.5 s/单，波次预计耗时 = 波次需求×4.5 s（教学口径，页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|rack-near|stacker-near|conveyor-near|agv-near|dock-near|jam-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const U = 1;
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);
const mod = (v, n) => ((v % n) + n) % n;

// 立体仓教学基准（教学口径）
const SPEC = {
  aisles: [7.5, 0, -7.5],           // 巷道中心 z：A / B / C（沿 x 走向）
  rows: [3, 10.5, -3, -10.5],       // 货架排中心 z（排 1~4，巷道两侧）
  cols: [-8, -4, 0, 4, 8],          // 货位列中心 x（列 1~5）
  levels: [2, 4, 6],                // 层（1~3 层横梁顶高）
  craneHomeX: 12.6,                 // 堆垛机待接位（输送线侧巷道口）
  cycleT: 18,                       // 堆垛机全流程循环周期 s
  agvPeriod: 9, agvOffset: 4.5,     // AGV 单循环周期 / 双机错峰
  pickPt: [15.4, 12.5], dockPt: [22, 12.5], // AGV 接驳点 / 出库泊位
  cvSpeed: 2.5,                     // 输送线带速 u/s
  agvN: 2,                          // AGV 数量固定 2 台（教学设定）
};

const P = { wave: 16, jam: false, reroute: false };

/* 运行时钟（确定性：所有位置=时钟的纯函数） */
let tG = 0;               // 全局调度钟（AGV 循环与送达计数；堵塞且未改路时冻结）
let tA = 0, tB = 0, tC = 0; // 堆垛机 A（主流程）/ B / C 巡航钟
let baseU0 = 0, baseU1 = 0; // 波次重设时的送达基线
const uCnt = (t, off) => (t >= off + 4.5 ? Math.floor((t - off - 4.5) / SPEC.agvPeriod) + 1 : 0);
const doneNow = () => uCnt(tG, 0) + uCnt(tG, SPEC.agvOffset);
const rebaseWave = () => { tG = 0; baseU0 = 0; baseU1 = 0; };
const delivered = () => Math.min(P.wave, doneNow() - baseU0 - baseU1);

// 单台分担（教学式）：quota = [⌈波次/2⌉, ⌊波次/2⌋]（AGV 2 台固定）
const quota = () => [Math.ceil(P.wave / 2), Math.floor(P.wave / 2)];
// 波次预计耗时（教学式）：需求×节拍 4.5 s
const etaSec = () => +(P.wave * SPEC.agvPeriod / 2).toFixed(1);
// 完成率（教学式）：已送达 ÷ 波次需求
const ratePct = () => Math.round((delivered() / P.wave) * 100);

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 立体仓。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x141a20, 60, 150);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
  camera.position.set(8, 18, 46);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 3;
  controls.maxDistance = 120;
  controls.target.set(5, 4, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x3a4046, 0.9);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(14, 26, 20);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -30; keyLight.shadow.camera.right = 30;
  keyLight.shadow.camera.top = 34; keyLight.shadow.camera.bottom = -26;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 90;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.45);
  fill.position.set(-16, 14, -18);
  scene.add(fill);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#31414e');
  gr.addColorStop(0.5, '#1d2830');
  gr.addColorStop(1, '#10161b');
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
  gr.addColorStop(0, '#eef2f6'); gr.addColorStop(0.5, '#9aa6b2'); gr.addColorStop(1, '#40484f');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(16, 14, 22); win.lookAt(0, 0, 0);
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
  { key: 'rack', name: '货架阵列（排·列·层）', anchor: [-4, 4, 10.5], desc: '自动化立体仓的存储本体：4 排×5 列×3 层=60 货位。每个货位按「排-列-层」编码唯一定位，WMS 按码指派存取任务。' },
  { key: 'stacker', name: '巷道堆垛机', anchor: [12.6, 4.5, 7.5], desc: '每条巷道一台：立柱+载货台+行走机构，沿地轨在巷道内走行、载货台沿立柱升降，完成「到列-到层」的存取动作。' },
  { key: 'platform', name: '载货台（货叉）', anchor: [11.6, 1.6, 7.5], desc: '堆垛机的取放单元：货叉向货架侧伸叉存取托盘，升降跟随目标层高——存取效率取决于走行与升降合程。' },
  { key: 'conveyor', name: '输送线', anchor: [13, 1.2, 0], desc: '衔接巷道口与出入库工位：入库段把来货送到堆垛机接驳位，出库段把拣出托盘送往 AGV 接驳点。' },
  { key: 'agv', name: 'AGV 搬运机器人', anchor: [17, 0.8, 12.5], desc: '地面自动导引车（本页固定 2 台）：在输送线末端接驳点与出库泊位间往返搬运托盘，按波次错峰并发。' },
  { key: 'pallet', name: '托盘（货位单元）', anchor: [-4, 2.2, 3], desc: ' standardized 的存储与搬运单元：入库上架、波次拣选、AGV 接驳都以托盘为单位流转与计数。' },
  { key: 'inbound', name: '入库口', anchor: [13, 1.6, -9.5], desc: '来货上线工位：托盘扫码后进入输送线，由系统分配目标货位并触发堆垛机上架。' },
  { key: 'outbound', name: '出库泊位', anchor: [22, 1, 12.5], desc: '波次拣出托盘的交付点：AGV 按调度错峰送达、逐单计数——完成率=已送达÷波次需求。' },
  { key: 'beacon', name: '巷道警示灯', anchor: [12.2, 5.6, 7.5], desc: '巷道口状态灯：绿=正常、红闪=巷道堵塞、橙=改路代跑中——运维员按灯处置并下达改路指令。' },
  { key: 'rail', name: '巷道地轨', anchor: [4, 0.1, 7.5], desc: '堆垛机走行导轨：沿巷道通长铺设，行走机构在轨上定位到目标列——轨道偏差会直接造成货位取放误差。' },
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

/* ============================== 立体仓建模 ============================== */

let agvUnits = [];      // { root, top, carry }
let cranes = [];        // { mast, plat, aisle }
let inboundPallet = null, outboundPallet = null, reroutePallet = null;
let beaconLampA = null, beaconLampB = null, beaconLampC = null, barrier = null;
let stagedPallets = null;

/* 工位材质 */
const CME = {
  frame: () => stdMat(0xd8762a, 0.5, 0.45),      // 货架横梁（工业橙）
  upright: () => stdMat(0x3d6ea5, 0.45, 0.55),   // 货架立柱（蓝）
  palletMat: () => stdMat(0xb98a4e, 0.75, 0.12), // 托盘木色
  cargoMat: () => stdMat(0x9fb4c4, 0.6, 0.2),
  craneMat: () => stdMat(0xe8b23a, 0.42, 0.6),   // 堆垛机（工程黄）
  platMat: () => stdMat(0x565e66, 0.5, 0.5),
  cvFrame: () => stdMat(0x49525b, 0.55, 0.4),
  cvBelt: () => stdMat(0x2b323a, 0.8, 0.1),
  roller: () => stdMat(0x8b959e, 0.35, 0.8),
  agvBody: () => stdMat(0xe8b23a, 0.4, 0.55),
  agvDark: () => stdMat(0x2e353c, 0.6, 0.4),
  floor: () => stdMat(0x2a323a, 0.95, 0.04),
  stripe: () => stdMat(0xd9c23a, 0.6, 0.1),
  dockMat: () => stdMat(0x51606d, 0.6, 0.3),
  signIn: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.2, roughness: 0.4 }),
  signOut: () => new THREE.MeshStandardMaterial({ color: 0x3f7dd0, emissive: 0x0c2c5a, emissiveIntensity: 1.2, roughness: 0.4 }),
  beaconG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.3, roughness: 0.4 }),
  beaconR: () => new THREE.MeshStandardMaterial({ color: 0xd8402e, emissive: 0x6a1208, emissiveIntensity: 1.9, roughness: 0.4 }),
  beaconO: () => new THREE.MeshStandardMaterial({ color: 0xe0902a, emissive: 0x5a3208, emissiveIntensity: 1.7, roughness: 0.4 }),
  barrierMat: () => new THREE.MeshStandardMaterial({ color: 0xe0442e, transparent: true, opacity: 0.34, emissive: 0x4a0c04, emissiveIntensity: 0.8, roughness: 0.5 }),
};

/* 地面与区域标线 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.PlaneGeometry(64, 44), CME.floor(), { p: [6, 0, 2], r: [-Math.PI / 2, 0, 0], recv: true }));
  // AGV 路径双黄线（接驳点→出库泊位）
  g.add(bakedMesh([
    [box(7.2, 0.04, 0.12), 18.4, 0.02, 11.55],
    [box(7.2, 0.04, 0.12), 18.4, 0.02, 13.45],
    [box(1.6, 0.04, 0.12), 15.4, 0.02, 11.55, 0, 0, 0],
  ], CME.stripe()));
  g.add(mesh(box(3.4, 0.05, 3.2), CME.stripe(), { p: [22, 0.02, 12.5] }));
  machine.add(g);
}

/* 货架阵列：4 排 × 5 列 × 3 层 */
const cellFill = (r, c, l) => ((c * 7 + l * 5 + r * 3) % 10) < 4; // 固定填充图案（约 40%）
let storedCount = 0;
function racksBuild() {
  const g = partGroup(machine, 'rack');
  const frames = [], beams = [], pallets = [];
  for (let r = 0; r < 4; r++) {
    const zc = SPEC.rows[r];
    for (const fx of [-10, -6, -2, 2, 6, 10]) {
      frames.push([box(0.16, 7, 0.16), fx, 3.5, zc - 1.4]);
      frames.push([box(0.16, 7, 0.16), fx, 3.5, zc + 1.4]);
    }
    for (const ly of SPEC.levels) {
      beams.push([box(20.2, 0.12, 0.14), 0, ly, zc - 1.4]);
      beams.push([box(20.2, 0.12, 0.14), 0, ly, zc + 1.4]);
    }
    for (let c = 0; c < 5; c++) {
      for (let l = 0; l < 3; l++) {
        if (!cellFill(r, c, l)) continue;
        storedCount++;
        const y = SPEC.levels[l] + 0.14;
        pallets.push([box(1.15, 0.16, 2.3), SPEC.cols[c], y, zc]);
        pallets.push([box(1.0, 0.72, 1.9), SPEC.cols[c], y + 0.44, zc]);
      }
    }
  }
  g.add(bakedMesh(frames, CME.upright(), 'rackUprights'));
  g.add(bakedMesh(beams, CME.frame(), 'rackBeams'));
  const palMesh = bakedMesh(pallets, CME.palletMat(), 'rackPallets');
  g.add(palMesh);
  // 货位填充也计入 part-pallet 便于点选
  palMesh.name = 'part-pallet';
}

/* 巷道地轨（3 巷道合并） */
function railsBuild() {
  const g = partGroup(machine, 'rail');
  const items = [];
  for (const az of SPEC.aisles) {
    items.push([box(24, 0.12, 0.5), 0.6, 0.06, az]);
    items.push([box(24, 0.05, 0.14), 0.6, 0.14, az - 0.22]);
    items.push([box(24, 0.05, 0.14), 0.6, 0.14, az + 0.22]);
  }
  g.add(bakedMesh(items, CME.roller()));
}

/* 堆垛机 ×3（立柱+载货台，位置由时钟驱动） */
function stackersBuild() {
  for (let i = 0; i < 3; i++) {
    const az = SPEC.aisles[i];
    const g = partGroup(machine, 'stacker');
    const mast = bakedMesh([
      [box(0.42, 7.2, 0.55), 0, 3.7, 0],
      [box(1.3, 0.5, 1.1), 0, 0.5, 0],     // 底座行走机构
      [box(0.5, 0.4, 0.9), 0, 6.9, 0],     // 顶部
    ], CME.craneMat());
    mast.name = 'part-stacker';
    g.add(mast);
    const pg = partGroup(machine, 'platform');
    const plat = bakedMesh([
      [box(1.5, 0.22, 1.5), 0, 0, -0.55],
      [box(0.14, 0.5, 2.1), -0.62, 0.3, -0.85], // 货叉
      [box(0.14, 0.5, 2.1), 0.62, 0.3, -0.85],
      [box(1.3, 0.7, 0.12), 0, 0.75, 0.5],      // 护栏
    ], CME.platMat());
    plat.name = 'part-platform';
    pg.add(plat);
    const carry = bakedMesh([
      [box(1.15, 0.16, 2.3), 0, 0.1, -0.55],
      [box(1.0, 0.62, 1.9), 0, 0.52, -0.55],
    ], CME.cargoMat());
    carry.name = 'part-pallet';
    carry.visible = false;
    pg.add(carry);
    pg.position.set(SPEC.craneHomeX, 0.9, az);
    mast.position.set(SPEC.craneHomeX, 0, az);
    cranes.push({ mast, plat: pg, carry, aisle: az });
    machine.add(g);
  }
}

/* 输送线（入库段→巷道口→AGV 接驳） */
function conveyorBuild() {
  const g = partGroup(machine, 'conveyor');
  g.add(mesh(box(1.7, 0.55, 26.5), CME.cvFrame(), { p: [13.1, 0.62, 2.2], cast: true, recv: true }));
  g.add(mesh(box(1.3, 0.1, 26.2), CME.cvBelt(), { p: [13.1, 0.95, 2.2] }));
  const legs = [], rolls = [];
  for (let z = -9; z <= 14.5; z += 3.2) legs.push([box(0.18, 0.62, 0.18), 12.5, 0.31, z]);
  for (let z = -9.6; z <= 15.2; z += 0.85) rolls.push([cyl(0.16, 0.16, 1.1, 10), 13.1, 1.02, z, Math.PI / 2, 0, 0]);
  g.add(bakedMesh(legs, CME.cvFrame()));
  g.add(bakedMesh(rolls, CME.roller()));
  // 入库口龙门+绿灯
  const gi = partGroup(machine, 'inbound');
  gi.add(bakedMesh([
    [box(0.2, 2.4, 0.2), 13.1, 1.2, -10.4],
    [box(2.2, 0.2, 0.2), 13.1, 2.4, -10.4],
  ], CME.cvFrame()));
  const inLamp = mesh(box(0.5, 0.34, 0.3), CME.signIn(), { p: [13.1, 2.05, -10.4] });
  inLamp.material.userData.keepEmissive = true;
  inLamp.name = 'part-inbound';
  gi.add(inLamp);
  machine.add(g);
}

/* AGV ×2（车体+顶升板+载运托盘） */
function agvBuild() {
  const g = partGroup(machine, 'agv');
  for (let i = 0; i < SPEC.agvN; i++) {
    const root = new THREE.Group();
    const body = bakedMesh([
      [box(1.7, 0.44, 2.5), 0, 0.44, 0],
      [box(1.3, 0.16, 2.0), 0, 0.76, 0],                 // 顶升板
      [box(0.5, 0.3, 0.12), 0, 0.62, 1.28],              // 前向激光标志
      [cyl(0.28, 0.28, 0.2, 12), -0.7, 0.26, 0.85, Math.PI / 2, 0, 0],
      [cyl(0.28, 0.28, 0.2, 12), 0.7, 0.26, 0.85, Math.PI / 2, 0, 0],
      [cyl(0.28, 0.28, 0.2, 12), -0.7, 0.26, -0.85, Math.PI / 2, 0, 0],
      [cyl(0.28, 0.28, 0.2, 12), 0.7, 0.26, -0.85, Math.PI / 2, 0, 0],
    ], CME.agvBody());
    body.name = 'part-agv';
    root.add(body);
    const carry = mesh(box(1.15, 0.16, 2.3), CME.palletMat(), { p: [0, 0.94, 0] });
    carry.name = 'part-pallet';
    carry.visible = false;
    root.add(carry);
    root.position.set(SPEC.pickPt[0] + 1.4, 0, SPEC.pickPt[1]);
    machine.add(root);
    agvUnits.push({ root, carry, idx: i });
  }
  machine.add(g);
}

/* 出库泊位（交付点+暂存垛） */
function dockBuild() {
  const g = partGroup(machine, 'outbound');
  g.add(mesh(box(5.6, 0.28, 4.6), CME.dockMat(), { p: [22, 0.14, 12.5], cast: true, recv: true }));
  stagedPallets = bakedMesh([
    [box(1.15, 0.16, 2.3), 21.2, 0.44, 12.5],
    [box(1.0, 0.6, 1.9), 21.2, 0.84, 12.5],
    [box(1.15, 0.16, 2.3), 23.0, 0.44, 11.4],
    [box(1.0, 0.6, 1.9), 23.0, 0.84, 11.4],
    [box(1.15, 0.16, 2.3), 23.0, 0.44, 13.6],
  ], CME.palletMat());
  stagedPallets.name = 'part-pallet';
  g.add(stagedPallets);
  const sign = mesh(box(0.9, 0.5, 0.14), CME.signOut(), { p: [22, 1.5, 14.9] });
  sign.material.userData.keepEmissive = true;
  sign.name = 'part-outbound';
  g.add(sign);
  g.add(bakedMesh([[box(0.14, 1.3, 0.14), 22, 0.8, 14.9]], CME.cvFrame()));
}

/* 巷道口警示灯×3 + A 巷道堵塞护栏 */
function beaconBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  const lampGeo = box(0.42, 0.34, 0.42);
  for (let i = 0; i < 3; i++) {
    const az = SPEC.aisles[i];
    const gg = bakedMesh([
      [box(0.16, 5.2, 0.16), 12.2, 2.6, az - 1.4],
      [box(0.16, 5.2, 0.16), 12.2, 2.6, az + 1.4],
      [box(0.2, 0.2, 3.1), 12.2, 5.2, az],
    ], CME.platMat());
    gg.name = 'part-beacon';
    g.add(gg);
    const lamp = mesh(lampGeo, i === 0 ? CME.beaconG() : CME.beaconG(), { p: [12.2, 5.62, az] });
    lamp.material.userData.keepEmissive = true;
    lamp.name = 'part-beacon';
    g.add(lamp);
    if (i === 0) beaconLampA = lamp;
    if (i === 1) beaconLampB = lamp;
    if (i === 2) beaconLampC = lamp;
  }
  barrier = mesh(box(0.16, 2.4, 3.0), CME.barrierMat(), { p: [12.2, 1.35, 7.5] });
  barrier.material.userData.keepEmissive = true;
  barrier.visible = false;
  g.add(barrier);
  machine.add(g);
}

/* 流程中的动态托盘（入库上线 / 出库拣出 / 改路代跑） */
function flowPalletsBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  const mk = () => {
    const grp = new THREE.Group();
    const body = bakedMesh([
      [box(1.15, 0.16, 2.3), 0, 0.08, 0],
      [box(1.0, 0.62, 1.9), 0, 0.5, 0],
    ], CME.cargoMat());
    body.name = 'part-pallet';
    grp.add(body);
    grp.visible = false;
    machine.add(grp);
    return grp;
  };
  inboundPallet = mk();
  outboundPallet = mk();
  reroutePallet = mk();
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 入库目标/拣选目标（按循环序号轮转，确定性） */
const inCell = (cyc) => ({ x: SPEC.cols[cyc % 5], y: SPEC.levels[cyc % 3], z: 3 });
const outCell = (cyc) => ({ x: SPEC.cols[(cyc * 2 + 3) % 5], y: SPEC.levels[(cyc + 1) % 3], z: 3 });
const rrCell = (cyc) => ({ x: SPEC.cols[(cyc * 2 + 1) % 5], y: SPEC.levels[cyc % 3], z: -3 });

/* 堆垛机主循环位姿（时钟的纯函数，18 s 循环） */
function cranePose(tt, cellIn, cellOut) {
  const t = mod(tt, SPEC.cycleT);
  const hx = SPEC.craneHomeX, y0 = 0.9;
  const seg = (a, b) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));
  if (t < 1) return { x: hx, y: y0, carry: false };
  if (t < 1.5) return { x: hx, y: y0, carry: true };
  if (t < 5.5) { const k = seg(1.5, 5.5); return { x: lerp(hx, cellIn.x, k), y: lerp(y0, cellIn.y + 0.04, k), carry: true }; }
  if (t < 6) return { x: cellIn.x, y: cellIn.y + 0.04, carry: false };
  if (t < 8.5) { const k = seg(6, 8.5); return { x: lerp(cellIn.x, hx, k), y: lerp(cellIn.y + 0.04, y0, k), carry: false }; }
  if (t < 9) return { x: hx, y: y0, carry: false };
  if (t < 12) { const k = seg(9, 12); return { x: lerp(hx, cellOut.x, k), y: lerp(y0, cellOut.y + 0.04, k), carry: false }; }
  if (t < 12.5) return { x: cellOut.x, y: cellOut.y + 0.04, carry: true };
  if (t < 14.5) { const k = seg(12.5, 14.5); return { x: lerp(cellOut.x, hx, k), y: lerp(cellOut.y + 0.04, y0, k), carry: true }; }
  if (t < 15) return { x: hx, y: y0, carry: false };
  return { x: hx, y: y0, carry: false };
}

/* 堆垛机巡航位姿（B/C 待机巡逻） */
function patrolPose(tt, ph) {
  return { x: 2 + Math.sin(tt * 0.22 + ph) * 8, y: 2.1 + Math.sin(tt * 0.31 + ph * 2) * 1.4 };
}

/* AGV 位姿（9 s 循环：接驳→重载→泊位卸载→空载返回） */
function agvPose(tg, off) {
  const p = mod(tg - off, SPEC.agvPeriod);
  const [px, pz] = SPEC.pickPt, [dx, dz] = SPEC.dockPt;
  const seg = (a, b) => ease(Math.min(1, Math.max(0, (p - a) / (b - a))));
  if (p < 1) return { x: px + 1.4, z: pz, ry: Math.PI / 2, carry: true };
  if (p < 4) { const k = seg(1, 4); return { x: lerp(px + 1.4, dx, k), z: pz, ry: Math.PI / 2, carry: true }; }
  if (p < 4.5) return { x: dx, z: dz, ry: Math.PI / 2, carry: false };
  if (p < 8.5) { const k = seg(4.5, 8.5); return { x: lerp(dx, px + 1.4, k), z: dz, ry: -Math.PI / 2, carry: false }; }
  return { x: px + 1.4, z: pz, ry: Math.PI / 2, carry: true };
}

const stageName = () => {
  const t = mod(tA, SPEC.cycleT);
  if (t < 1) return '入库对接（输送线上货）';
  if (t < 1.5) return '托盘上载（载货台取货）';
  if (t < 5.5) return '堆垛机上架（走行+升降）';
  if (t < 6) return '货位入位（排-列-层到位）';
  if (t < 8.5) return '空载返回待接位';
  if (t < 12) return '波次拣选出库（取货）';
  if (t < 14.5) return '载货返回巷道口';
  if (t < 15) return '交接输送线（出库上线）';
  return '输送出库 · AGV 接驳';
};

/* 主步进：所有位置=时钟的纯函数 */
function stepWh(dt) {
  // 时钟推进：A 巷道堵塞时冻结全局调度钟与主堆垛机
  const frozen = P.jam && !P.reroute;
  if (!frozen) tG += dt;
  if (!P.jam) tA += dt;
  tB += dt; tC += dt;

  // 堆垛机 A：主流程（入库+波次拣选）
  const cyc = Math.floor(tA / SPEC.cycleT);
  const poseA = cranePose(tA, inCell(cyc), outCell(cyc));
  cranes[0].mast.position.x = poseA.x;
  cranes[0].plat.position.x = poseA.x;
  cranes[0].plat.position.y = poseA.y;
  cranes[0].carry.visible = poseA.carry;
  // 堆垛机 B：改路代跑或巡航；C：巡航
  if (P.reroute) {
    const rc = rrCell(Math.floor(tG / SPEC.cycleT));
    const poseB = cranePose(tG + 9, rc, rc);
    cranes[1].mast.position.x = poseB.x;
    cranes[1].plat.position.x = poseB.x;
    cranes[1].plat.position.y = poseB.y;
    cranes[1].carry.visible = poseB.carry;
  } else {
    const pp = patrolPose(tB, 1.7);
    cranes[1].mast.position.x = pp.x;
    cranes[1].plat.position.x = pp.x;
    cranes[1].plat.position.y = pp.y;
    cranes[1].carry.visible = false;
  }
  const pc = patrolPose(tC, 4.1);
  cranes[2].mast.position.x = pc.x;
  cranes[2].plat.position.x = pc.x;
  cranes[2].plat.position.y = pc.y;
  cranes[2].carry.visible = false;

  // 动态托盘：入库上线（tA 15→18 从入库口移到巷道口）
  const ta = mod(tA, SPEC.cycleT);
  if (ta >= 15 || ta < 1) {
    inboundPallet.visible = true;
    const z = ta >= 15 ? lerp(-9, 7.5, ease((ta - 15) / 3)) : 7.5;
    inboundPallet.position.set(13.1, 1.03, z);
  } else inboundPallet.visible = false;
  // 出库托盘：交接后沿输送线移向 AGV 接驳点
  if (ta >= 14.5 && ta < 17.2) {
    outboundPallet.visible = true;
    const z = lerp(7.5, SPEC.pickPt[1], Math.min(1, (ta - 14.5) / 2.7));
    outboundPallet.position.set(13.1, 1.03, z);
  } else outboundPallet.visible = false;
  // 改路托盘：B 巷道口上线
  if (P.reroute) {
    const tb = mod(tG + 9, SPEC.cycleT);
    if (tb >= 14.5 && tb < 17.2) {
      reroutePallet.visible = true;
      const z = lerp(0, SPEC.pickPt[1], Math.min(1, (tb - 14.5) / 2.7));
      reroutePallet.position.set(13.1, 1.03, z);
    } else reroutePallet.visible = false;
  } else reroutePallet.visible = false;

  // AGV ×2：错峰循环
  const feedOn = !(P.jam && !P.reroute);
  const waveDone = delivered() >= P.wave;
  for (const a of agvUnits) {
    const pose = agvPose(tG, a.idx * SPEC.agvOffset);
    a.root.position.set(pose.x, 0, pose.z);
    a.root.rotation.y = pose.ry;
    a.carry.visible = pose.carry && feedOn && !waveDone;
  }

  // 警示灯：A=堵塞红闪（呼吸脉动）/ 改路橙 / 正常绿
  const pulse = 0.75 + Math.sin(performance.now() * 0.006) * 0.55;
  if (beaconLampA) {
    beaconLampA.material = P.jam ? CME.beaconR() : CME.beaconG();
    if (P.jam) beaconLampA.material.emissiveIntensity = 1.2 + pulse * 0.9;
  }
  if (beaconLampB) beaconLampB.material = P.reroute ? CME.beaconO() : CME.beaconG();
  if (beaconLampC) beaconLampC.material = CME.beaconG();
  if (barrier) barrier.visible = P.jam;
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepWh(dtv);
}

/* 分支动作（工单双向落点） */
function injectJam() {
  if (P.jam) return;
  P.jam = true;
  P.reroute = false;
  setAlarm('A 巷道堵塞：堆垛机停机、出库接驳中断——请下达改路指令');
  hudRefresh();
}
function rerouteDispatch() {
  if (!P.jam) { toast('当前无巷道堵塞，无需改路', '', 2400); return; }
  P.reroute = true;
  setAlarm('已改路：B 巷道代跑出库任务（A 巷道堵塞告警维持，恢复后自动回切）');
  hudRefresh();
}
function resolveJam() {
  if (!P.jam && !P.reroute) { toast('调度已在 A 巷道正常运行', '', 2400); return; }
  P.jam = false;
  P.reroute = false;
  clearAlarm();
  toast('✓ A 巷道恢复：调度回切 A 巷道，堵塞告警解除', 'ok', 3200);
  hudRefresh();
}

/* 波次联动（滑块与 API 共用） */
function applyWave(v) {
  P.wave = Math.max(2, Math.round(v));
  hudRefresh();
}
function setWaveRebase(v) {
  P.wave = Math.max(2, Math.round(v));
  rebaseWave();
  hudRefresh();
}

/* 工艺复核 */
function checkDispatch() {
  const frozen = P.jam && !P.reroute;
  showEval('波次调度复核（教学口径）', [
    ['波次需求', `${P.wave} 单`, false],
    ['单台分担', `${quota()[0]} / ${quota()[1]} 单`, false],
    ['已送达', `${delivered()} 单`, delivered() < P.wave],
    ['完成率', `${ratePct()} %`, delivered() < P.wave],
    ['调度通道', P.reroute ? 'B 巷道代跑' : 'A 巷道', frozen],
    ['出库节拍', '4.5 s/单（教学）', false],
  ], frozen ? 'A 巷道堵塞且未改路：全局调度冻结、送达计数暂停——先下达改路指令再恢复。'
    : delivered() >= P.wave ? '波次需求已全部送达，完成率 100%。' : '波次执行中：完成率=已送达÷波次需求，AGV 2 台固定错峰接驳。');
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
  front: { pos: [9, 11.5, 32], tgt: [6, 3.5, 1] },
  side: { pos: [42, 15, 14], tgt: [5, 4, 2] },
  left: { pos: [-26, 16, 30], tgt: [-4, 4, 2] },
  right: { pos: [36, 13, 28], tgt: [14, 3, 6] },
  top: { pos: [5, 48, 8], tgt: [5, 0, 1] },
  near: { pos: [20, 9, 26], tgt: [14, 2, 9] },
  far: { pos: [12, 26, 60], tgt: [5, 4, 0] },
  'rack-near': { pos: [4, 4.5, 8.2], tgt: [-6, 3.2, 2.6] },
  'stacker-near': { pos: [21, 7.5, 15], tgt: [11, 3, 7.5] },
  'conveyor-near': { pos: [18, 6, -4.5], tgt: [12.8, 1.4, -9.8] },
  'agv-near': { pos: [12, 4, 21], tgt: [17, 1, 12.5] },
  'dock-near': { pos: [16, 5, 21], tgt: [22, 1.2, 12.5] },
  'jam-near': { pos: [-7, 4.5, 8.2], tgt: [12.5, 2.5, 7.4] },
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
  { q: '自动化立体仓用「排-列-层」给货位编码，主要目的是？', opts: ['方便喷漆编号', '让每个货位有唯一地址，系统按码存取', '增加货架自重', '区分新旧托盘'], correct: 1, why: '货位编码是 WMS 指派任务的地址系统——堆垛机按「到列-到层」定位，编码唯一才能准确存取。' },
  { q: '巷道堆垛机的核心组成是？', opts: ['立柱+载货台+行走机构', '货叉+传送带+分拣机', 'AGV+磁条+充电桩', '横梁+立柱+托盘'], correct: 0, why: '堆垛机沿地轨走行（到列）、载货台沿立柱升降（到层）、货叉伸叉存取——三机构合成一次存取动作。' },
  { q: '订单「波次」在出库调度里的作用是？', opts: ['把同批订单合成一批任务统一下发', '给托盘称重', '给 AGV 充电排序', '统计货架层高'], correct: 0, why: '波次把分散订单按策略合成一批拣选任务，按波次下发堆垛机与 AGV——批量调度减少空驶。' },
  { q: 'AGV 出库「完成率」的教学计算式是？', opts: ['已送达÷波次需求', 'AGV 台数÷巷道数', '波次需求÷货位总数', '输送线速度÷AGV 速度'], correct: 0, why: '完成率=已送达÷波次需求（本页 HUD 联动）；AGV 2 台固定，单均节拍=单循环÷2=4.5 s（教学口径）。' },
  { q: 'A 巷道堵塞后的规范处置顺序是？', opts: ['直接断电等维修', '告警确认→下达改路指令→邻巷代跑→恢复后清警', '把托盘搬出人工找车', '提高输送线速度'], correct: 1, why: '本页分支演示：堵塞红闪告警→改路指令→B 巷道代跑（告警维持）→故障恢复回切清警——处置留痕闭环。' },
  { q: '一件货从入库到出库的完整流转顺序是？', opts: ['出库→AGV→入库', '入库口上线→堆垛机上架→波次拣选→AGV 接驳→出库泊位', 'AGV→货架→输送线→入库', '泊位→巷道→波次'], correct: 1, why: '入库-存储-拣选-出库主链：上线→上架→波次触发拣选→输送线→AGV 接驳→泊位交付（本页全流程动画）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '编码/调度/流程/处置四关全过，自动化立体仓的运维你已经拿下。' : '回看第 2/4/5/6 章，重点补货位编码与波次调度两块。'}</p></div>`;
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
  P.jam = false;
  P.reroute = false;
  setWaveRebase(16);
}
CHAPTERS.push({
  title: '自动化立体仓与作业主链',
  lesson: `<p>自动化立体仓的核心链：<b>入库口上线 → 输送线 → 堆垛机上架 → 存储 → 波次拣选 → AGV 接驳 → 出库泊位</b>。系统按「排-列-层」给 60 个货位编码，托盘是全程流转与计数的基本单元。</p><p>本页为立体仓全貌：3 条巷道各一台堆垛机，输送线沿巷道口布置，2 台 AGV 在接驳点与出库泊位间往返。左侧点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['货位规模', 'cap'], ['巷道/堆垛机', 'cr'], ['AGV', 'av'], ['调度通道', 'fd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cap', '4 排×5 列×3 层 = 60');
      hud.set('cr', '3 巷道 / 3 台');
      hud.set('av', `${SPEC.agvN} 台（固定）`);
      hud.set('fd', P.reroute ? 'B 巷道代跑' : 'A 巷道');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [9, 11.5, 32], tgt: [6, 3.5, 1] },
});
CHAPTERS.push({
  title: '货架阵列与货位编码',
  lesson: `<p>货架按<b>排-列-层</b>三维编码：4 排（巷道两侧）、5 列（沿巷道走向）、3 层（横梁高度）。货位编码是 WMS 的地址系统——入库分配目标货位、出库按码定位取货，堆垛机按「到列-到层」一次到位。</p><p>橙色横梁+蓝色立柱为货架受力单元；码放密度（本页约 40%）影响存取效率：密集存储省空间，但同列多层的取货路径变长。</p>`,
  mount(c) {
    const hud = hudCard([
      ['货位编码', 'cd'], ['总容量', 'cp'], ['当前在库', 'st'], ['层高', 'lv'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cd', '排-列-层 唯一地址');
      hud.set('cp', '60 货位');
      hud.set('st', `${storedCount} 托盘在库`);
      hud.set('lv', '3 层 / 2 m 层距');
    };
    this._sync();
  },
  hud(c) { const h = hudCard([['编码', 'a'], ['容量', 'b']]); c.appendChild(h.el); h.set('a', '排-列-层'); h.set('b', '60 货位'); return h; },
  cam: { pos: [4, 4.5, 8.2], tgt: [-6, 3.2, 2.6] },
});
CHAPTERS.push({
  title: '堆垛机结构与存取动作',
  lesson: `<p>堆垛机三机构：<b>行走机构</b>沿地轨到列、<b>载货台</b>沿立柱升降到层、<b>货叉</b>向货架侧伸叉存取托盘。存取效率取决于走行与升降的合程——本页循环 18 s 内完成「上载→上架→返回→拣选→交接」五步。</p><p>载货台行程 0.9~6.1 m（对应 3 个层位），巷道口待接位在输送线侧。观察黄色机架与货叉的动作时序。</p>`,
  mount(c) {
    const hud = hudCard([
      ['机构', 'mg'], ['载货台行程', 'tr'], ['循环周期', 'cy'], ['当前环节', 'ph'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('mg', '行走+升降+货叉');
      hud.set('tr', '0.9 ~ 6.1 m');
      hud.set('cy', `${SPEC.cycleT} s / 循环`);
      hud.set('ph', stageName());
    };
    this._sync();
  },
  hud(c) { const h = hudCard([['堆垛机', 'a'], ['动作', 'b']]); c.appendChild(h.el); h.set('a', '3 台在巷'); h.set('b', '到列-到层'); return h; },
  cam: { pos: [21, 7.5, 15], tgt: [11, 3, 7.5] },
});
CHAPTERS.push({
  title: '入库-存储-拣选出库全流程',
  lesson: `<p>一件货的完整流转：<b>入库口上线 → 输送线到巷道口 → 堆垛机上载→上架（存储）→ 波次触发拣选 → 载货返回 → 交接输送线 → 输送至 AGV 接驳点 → AGV 送达出库泊位</b>。绿色入库灯与蓝色出库标牌分别标注起止工位。</p><p>本页动画按 18 s 循环自动推进，数据读数实时显示当前环节——对照读数看托盘走到哪一步。</p>`,
  mount(c) {
    c.appendChild(mkHint('动画自动循环 · 对照右侧读数看环节流转'));
    const hud = hudCard([
      ['当前环节', 'ph'], ['循环序号', 'cn'], ['入库托盘', 'ip'], ['出库托盘', 'op'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('ph', stageName());
      hud.set('cn', `第 ${Math.floor(tA / SPEC.cycleT) + 1} 轮`);
      hud.set('ip', inboundPallet && inboundPallet.visible ? '输送线在途' : '已入货位');
      hud.set('op', outboundPallet && outboundPallet.visible ? '送往接驳点' : '待拣选');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [16, 10, 28], tgt: [10, 2, 5] },
});
CHAPTERS.push({
  title: '订单波次与 AGV 调度联动',
  lesson: `<p><b>波次调度教学式</b>：完成率 = 已送达 ÷ 波次需求；AGV 2 台固定、错峰 4.5 s 接驳，单均节拍 4.5 s/单，波次预计耗时 = 需求×4.5 s。拖动波次滑块，观察需求、单台分担与完成率的联动。</p><p>调度含义：波次越大，批处理越省空驶，但单波交付时间拉长——运维员按时效承诺选波次粒度。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '波次需求', min: 4, max: 40, step: 1, value: P.wave, unit: ' 单', fmt: (v) => `${Math.round(v)}`, onInput: (v) => applyWave(v) }));
    const hud = hudCard([
      ['波次需求', 'wv'], ['已送达', 'dl'], ['完成率', 'rt'], ['预计耗时', 'et'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const q = quota();
      hud.set('wv', `${P.wave} 单（分担 ${q[0]}/${q[1]}）`);
      hud.set('dl', `${delivered()} 单`);
      hud.set('rt', `${ratePct()} %`);
      hud.set('et', `${etaSec()} s`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [12, 4, 21], tgt: [17, 1, 12.5] },
});
CHAPTERS.push({
  title: '巷道堵塞与改路分支',
  lesson: `<p><b>双向演示</b>：注入堵塞 → A 巷道警示灯红闪+护栏落下+全局调度冻结（送达暂停）；下达<b>改路指令</b> → B 巷道代跑出库任务（B 灯转橙、堵塞告警维持）；故障恢复 → 回切 A 巷道、解除清警。</p><p>运维要点：改路是「保交付」的临时调度，必须留痕——告警从注入到解除全程在案，恢复后复核通道回到 A 巷道。</p>`,
  mount(c) {
    c.appendChild(mkChips([['norm', '正常'], ['jam', '注入 A 巷道堵塞']], P.jam ? 'jam' : 'norm', (k) => { if (k === 'jam') injectJam(); else resolveJam(); }));
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('下达改路指令', () => rerouteDispatch(), true));
    row.appendChild(mkBtn('恢复并清警', () => resolveJam()));
    c.appendChild(row);
    c.appendChild(mkWideBtn('波次调度复核', () => checkDispatch(), true));
    const hud = hudCard([
      ['巷道 A', 'sa'], ['调度通道', 'fd'], ['送达计数', 'dl'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('sa', P.jam ? '堵塞红闪 ⚠' : '正常');
      hud.set('fd', P.reroute ? 'B 巷道代跑' : 'A 巷道');
      hud.set('dl', (P.jam && !P.reroute) ? `${delivered()} 单（冻结）` : `${delivered()} 单`);
      hud.set('al', state.alarm ? '在案' : '无');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-7, 4.5, 8.2], tgt: [12.5, 2.5, 7.4] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题覆盖：货位编码、堆垛机组成、订单波次、完成率算式、堵塞改路与全流程链路。六题全对，智慧仓运维这一课就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [12, 26, 60], tgt: [5, 4, 0] },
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'rack-near', 'stacker-near', 'conveyor-near', 'agv-near', 'dock-near', 'jam-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 5) injectJam();
    if (i === 3) fastForward(9.5);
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
  stepWh(0.001);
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
  stepWh(dt);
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

window.__gjSmartWarehouse = {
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
  setParams(o) { if (o.wave != null) setWaveRebase(o.wave); },
  injectJam, rerouteDispatch, resolveJam,
  checkDispatch,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      wave: P.wave,
      delivered: delivered(),
      rate: ratePct(),
      eta: etaSec(),
      quota: quota(),
      jam: P.jam,
      reroute: P.reroute,
      feed: P.reroute ? 'B' : 'A',
      alarm: state.alarm,
      stage: stageName(),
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
  racksBuild();
  railsBuild();
  stackersBuild();
  conveyorBuild();
  agvBuild();
  dockBuild();
  beaconBuild();
  flowPalletsBuild();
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
  window.__gjSmartWarehouse.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-smart-warehouse] boot failed:', err);
}
window.addEventListener('resize', onResize);
