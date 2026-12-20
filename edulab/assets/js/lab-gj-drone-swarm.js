/* EduLab · 工匠学院 lab-gj-drone-swarm.js — 无人机群飞行规划三维互动实训（无人机群飞行规划员方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为城市夜空空域重建）。
   培训依据：〈无人机群飞行规划员〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（航线/航点/禁飞区/编队/返航/重规划/空域）为行业通用词。
   教学核心：城市夜空（12 栋楼体+发光窗点阵+2 个半透明红色禁飞区柱+无人机群 14 枚：机身+发光点）+
     编队变换动画（横排/三角/菱形 chips→目标位平滑插值）+
     风速/电量/信号 → 航线可行性读数联动（教学式：可飞=风速<8 且 电量>30% 且 信号≥0.6；
     可行性指数=风速因子×0.4+电量因子×0.3+信号因子×0.3，页面注明教学口径）+
     禁飞区侵入 → 中断返航分支双向（注入穿区航线→「禁区侵入」告警+群中断+目标位改返航坪环形位→
     重规划绕行→清警恢复编队）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|city-near|nfz-near|drone-near|route-near|pad-near|mast-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

const lerp = (a, b, k) => a + (b - a) * k;
const cl = (v, a, b) => Math.min(b, Math.max(a, v));

// 机群与空域教学基准（教学口径）
const SPEC = {
  swarmN: 14,                       // 无人机数量
  nfz: [ { x: 11, z: -5, r: 3, h: 14 }, { x: -12, z: 7, r: 2.5, h: 18 } ], // 禁飞区圆柱
  pad: [0, 18],                     // 返航坪
  windMax: 8, battMin: 30, sigMin: 0.6, // 可飞三因子阈值（教学）
};

const P = {
  wind: 4, batt: 76, sig: 0.85,     // 气象/电量/链路（教学默认）
  formation: 'line',
  nfz: false, replanned: false, hold: false,
};

// 可行性三因子（教学式，页面注明）：风速（越低越好）/电量/信号
const windScore = () => cl(1 - P.wind / 10, 0, 1);
const battScore = () => cl(P.batt / 60, 0, 1);
const sigScore = () => cl(P.sig / 0.9, 0, 1);
const calcIndex = () => Math.round((windScore() * 0.4 + battScore() * 0.3 + sigScore() * 0.3) * 100);
const canFly = () => P.wind < SPEC.windMax && P.batt > SPEC.battMin && P.sig >= SPEC.sigMin;

/* 编队目标位（14 枚，确定性） */
function formationTargets(kind) {
  const t = [];
  if (kind === 'line') {
    for (let i = 0; i < SPEC.swarmN; i++) t.push([ (i - 6.5) * 1.0, 12 + (i % 2) * 0.35, 0 ]);
  } else if (kind === 'vee') {
    t.push([0, 13, -2.5]);
    for (let k = 1; k <= 6; k++) { t.push([k, 13, -2.5 + k * 0.9]); t.push([-k, 13, -2.5 + k * 0.9]); }
    t.push([0, 13, 3.0]);
  } else {
    t.push([0, 12.5, -4.5], [0, 12.5, 4.5], [-4.5, 12.5, 0], [4.5, 12.5, 0]);
    t.push([2.2, 13.1, 2.2], [2.2, 13.1, -2.2], [-2.2, 13.1, 2.2], [-2.2, 13.1, -2.2]);
    t.push([2.2, 12.8, 0], [-2.2, 12.8, 0], [0, 12.8, 2.2], [0, 12.8, -2.2]);
    t.push([0, 13.6, 0], [0, 12, 0]);
  }
  return t;
}
/* 返航环形等待位（每机一格，绕返航坪一圈） */
function homeTargets() {
  const t = [];
  for (let i = 0; i < SPEC.swarmN; i++) {
    const a = (i / SPEC.swarmN) * Math.PI * 2;
    t.push([Math.cos(a) * 2.1, 1.7 + (i % 2) * 0.45, SPEC.pad[1] + Math.sin(a) * 2.1]);
  }
  return t;
}

/* 航线航点（教学演示）：正常 / 穿区（注入）/ 绕行（重规划） */
const ROUTES = {
  normal: [ [-16, 10, -16], [-4, 11, -4], [8, 11, 2], [18, 10, 10] ],
  violate: [ [-16, 10, -16], [11, 10, -5], [18, 10, 10] ],
  detour: [ [-16, 10, -16], [2, 11, -3], [4.5, 11, 0.5], [18, 10, 10] ],
};
const routeKind = () => (P.nfz ? (P.replanned ? 'detour' : 'violate') : 'normal');
const routeActive = () => ROUTES[routeKind()];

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 夜景。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
    throw new Error('WebGL2 unavailable');
  }
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  els.stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = makeBackdrop();
  scene.fog = new THREE.Fog(0x0a1024, 70, 170);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
  camera.position.set(0, 16, 46);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.53;
  controls.minDistance = 3;
  controls.maxDistance = 130;
  controls.target.set(0, 9, -2);

  const hemi = new THREE.HemisphereLight(0x9db2d8, 0x242e44, 0.8);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xbfd4ff, 1.0);
  keyLight.position.set(-24, 42, -30);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -36; keyLight.shadow.camera.right = 36;
  keyLight.shadow.camera.top = 40; keyLight.shadow.camera.bottom = -30;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 120;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const cityGlow = new THREE.PointLight(0x6f86b8, 0.9, 55, 1.6);
  cityGlow.position.set(0, 12, 0);
  scene.add(cityGlow);
  const padGlow = new THREE.PointLight(0x3f9d5c, 0.8, 16, 1.6);
  padGlow.position.set(0, 3.5, SPEC.pad[1]);
  scene.add(padGlow);
}

function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#0a1026');
  gr.addColorStop(0.55, '#101a38');
  gr.addColorStop(1, '#1b2440');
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
  gr.addColorStop(0, '#26304e'); gr.addColorStop(0.5, '#141b32'); gr.addColorStop(1, '#0a0f1e');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(24, 10), new THREE.MeshBasicMaterial({ color: 0x8fa8d8 }));
  win.position.set(-16, 16, 20); win.lookAt(0, 0, 0);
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
  { key: 'city', name: '城市建筑群（障碍）', anchor: [-16, 10, -16], desc: '楼高与位置是航线规划的障碍数据：规划员须让航点与航段与楼体保持垂直与水平双余量，夜航还得评估灯光干扰。' },
  { key: 'nfz', name: '禁飞区柱（NFZ）', anchor: [11, 8, -5], desc: '空域中的圆柱形禁飞区：航点与航段都不得进入，绕行须留安全余量——本页注入穿区航线即触发「禁区侵入」分支。' },
  { key: 'drone', name: '无人机群（14 枚）', anchor: [0, 12.5, 0], desc: '集群的基本单元：位置灯标识航向，编队由每机的目标位决定——切换队形即整群换目标位平滑插值。' },
  { key: 'route', name: '航线（航点链）', anchor: [-4, 11, -4], desc: '航点依序连接成航线：正常（青）/穿区（红）/绕行（橙）三态——规划员按空域与因子读数选择并重规划。' },
  { key: 'pad', name: '返航坪', anchor: [0, 0.4, 18], desc: '中断后的群返航点：每机分配一个环形等待位，落位保持间隔——复航时再从等待位插值回编队。' },
  { key: 'gs', name: '地面控制站', anchor: [7, 1, 13], desc: '集群的指挥与遥测节点：航线指令、编队目标位与返航决策都从这里下发——信号因子即链路质量读数。' },
  { key: 'mast', name: '气象桅杆（风速）', anchor: [18, 2.2, -3], desc: '空域气象探测：风速计实时回传——风速因子进入航线可行性教学式（<8 m/s 判可飞）。' },
  { key: 'link', name: '通信基站', anchor: [-19, 4.5, 15], desc: '链路中继节点：与地面站共同决定信号因子（≥0.6 判可飞）——信号掉门限须回链或就近返航。' },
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

/* ============================== 夜景城市建模 ============================== */

// 固定伪随机（确定性截图）
let seed = 20251123;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

let droneBodies = null, droneGlows = null;
const drones = [];           // { pos: Vector3 }
let routeLine = null;
let nfzMats = [];
let droneMat = null, glowMat = null;

/* 工位材质 */
const CME = {
  ground: () => stdMat(0x232c42, 0.95, 0.05),
  road: () => stdMat(0x303c5c, 0.9, 0.05),
  buildA: () => stdMat(0x3c4a78, 0.8, 0.2),
  buildB: () => stdMat(0x475591, 0.8, 0.2),
  nfzWall: () => new THREE.MeshStandardMaterial({ color: 0xff4433, transparent: true, opacity: 0.2, emissive: 0x881008, emissiveIntensity: 0.7, roughness: 0.5, side: THREE.DoubleSide, depthWrite: false }),
  nfzRing: () => new THREE.MeshStandardMaterial({ color: 0xff5340, emissive: 0x881008, emissiveIntensity: 1.3, roughness: 0.4 }),
  padMat: () => stdMat(0x22304a, 0.7, 0.3),
  padMark: () => new THREE.MeshStandardMaterial({ color: 0x54e08c, emissive: 0x0d4a24, emissiveIntensity: 1.3, roughness: 0.4 }),
  mastMat: () => stdMat(0x8b95a6, 0.4, 0.7),
  towerMat: () => stdMat(0x46536b, 0.5, 0.6),
  beaconR: () => new THREE.MeshStandardMaterial({ color: 0xd8402e, emissive: 0x6a1208, emissiveIntensity: 1.8, roughness: 0.4 }),
  gsMat: () => stdMat(0x51606d, 0.55, 0.4),
  droneMat: () => stdMat(0x51607e, 0.45, 0.5),
};

/* 地面与路网 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.PlaneGeometry(76, 64), CME.ground(), { p: [0, 0, 2], r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(bakedMesh([
    [box(76, 0.04, 2.6), 0, 0.02, -11],
    [box(76, 0.04, 2.6), 0, 0.02, 13],
    [box(2.6, 0.04, 64), -27, 0.02, 2],
    [box(2.6, 0.04, 64), 27, 0.02, 2],
    [box(2.6, 0.04, 8), 0, 0.02, 17],
  ], CME.road()));
  machine.add(g);
}

/* 城市建筑群（12 栋合并 1 draw + 光窗点阵合并 1 draw） */
const BUILDINGS = [
  [-18, -16, 6, 6, 14], [-8, -21, 7, 5, 10], [4, -22, 6, 6, 18], [16, -18, 8, 6, 12],
  [-22, -4, 6, 8, 9], [23, -2, 7, 7, 16], [-21, 10, 7, 6, 12], [21, 10, 6, 7, 10],
  [-10, 23, 8, 5, 8], [2, 25, 6, 5, 11], [14, 22, 7, 6, 9], [-31, -14, 6, 6, 7],
];
function cityBuild() {
  const g = partGroup(machine, 'city');
  const solids = [], wins = [];
  let tallest = 0;
  for (let bi = 0; bi < BUILDINGS.length; bi++) {
    const [bx, bz, bw, bd, bh] = BUILDINGS[bi];
    tallest = Math.max(tallest, bh);
    const body = box(bw, bh, bd);
    const m = new THREE.Matrix4().setPosition(bx, bh / 2, bz);
    solids.push(body.clone().applyMatrix4(m));
    // 光窗：四立面网格点阵（lit 才入何批次）
    const faces = [
      { n: [0, 0, 1], u: [1, 0, 0], off: bd / 2 + 0.06 },
      { n: [0, 0, -1], u: [1, 0, 0], off: -bd / 2 - 0.06 },
      { n: [1, 0, 0], u: [0, 0, 1], off: bw / 2 + 0.06 },
      { n: [-1, 0, 0], u: [0, 0, 1], off: -bw / 2 - 0.06 },
    ];
    for (const f of faces) {
      const spanU = (f.u[0] !== 0 ? bw : bd) - 1.2;
      const nu = Math.max(1, Math.floor(spanU / 1.3));
      const nl = Math.max(1, Math.floor((bh - 1.6) / 1.3));
      for (let iu = 0; iu < nu; iu++) {
        for (let il = 0; il < nl; il++) {
          if (rnd() > 0.62) continue;
          const u = -spanU / 2 + (iu + 0.5) * (spanU / nu);
          const y = 1.4 + (il + 0.5) * ((bh - 1.6) / nl);
          const warm = rnd() > 0.4;
          const wq = new THREE.PlaneGeometry(0.52, 0.62);
          const mm = new THREE.Matrix4();
          const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(
            f.n[1] !== 0 ? Math.PI / 2 : 0,
            f.n[2] !== 0 ? (f.n[2] > 0 ? 0 : Math.PI) : (f.n[0] > 0 ? Math.PI / 2 : -Math.PI / 2),
            0));
          mm.multiplyMatrices(rot, new THREE.Matrix4().makeTranslation(
            bx + f.u[0] * u + f.n[0] * f.off, y, bz + f.u[2] * u + f.n[2] * f.off));
          const q = wq.clone().applyMatrix4(mm);
          const col = new THREE.Color(warm ? (rnd() > 0.5 ? 0xffd9a0 : 0xffc06a) : (rnd() > 0.5 ? 0xbfd8ff : 0x9fd0e8));
          const cnt = q.attributes.position.count;
          const cols = new Float32Array(cnt * 3);
          for (let ci = 0; ci < cnt; ci++) { cols[ci * 3] = col.r; cols[ci * 3 + 1] = col.g; cols[ci * 3 + 2] = col.b; }
          q.setAttribute('color', new THREE.BufferAttribute(cols, 3));
          wins.push(q);
        }
      }
    }
  }
  // 楼体分色：A/B 交替两组材质（solids 内几何已带位姿）→ 两 draw
  const ga = [], gb = [];
  for (let i = 0; i < BUILDINGS.length; i++) (i % 2 ? gb : ga).push(solids[i]);
  g.add(new THREE.Mesh(mergeGeos(ga), CME.buildA()));
  g.add(new THREE.Mesh(mergeGeos(gb), CME.buildB()));
  const winGeo = mergeGeos(wins.map((q) => (q.index ? q.toNonIndexed() : q)));
  const winMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  g.add(new THREE.Mesh(winGeo, winMat));
  g.userData.tallest = tallest;
}

/* 星空 + 月亮 */
function skyBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  const n = 240, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, rr = 95 + rnd() * 55, y = 18 + rnd() * 90;
    pos[i * 3] = Math.cos(a) * rr; pos[i * 3 + 1] = y; pos[i * 3 + 2] = Math.sin(a) * rr;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xc3d4ee, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.8 }));
  g.add(stars);
  g.add(mesh(new THREE.SphereGeometry(2.4, 20, 16), new THREE.MeshBasicMaterial({ color: 0xe8f0ff }), { p: [-34, 40, -46] }));
  machine.add(g);
}

/* 禁飞区柱 ×2（半透明红墙+顶环底环） */
function nfzBuild() {
  const g = partGroup(machine, 'nfz');
  for (const z of SPEC.nfz) {
    const wallMat = CME.nfzWall();
    nfzMats.push(wallMat);
    const wall = mesh(new THREE.CylinderGeometry(z.r, z.r, z.h, 26, 1, true), wallMat, { p: [z.x, z.h / 2, z.z] });
    wall.name = 'part-nfz';
    g.add(wall);
    const ring = mesh(new THREE.TorusGeometry(z.r + 0.08, 0.09, 8, 30), CME.nfzRing(), { p: [z.x, z.h, z.z], r: [Math.PI / 2, 0, 0] });
    ring.material.userData.keepEmissive = true;
    ring.name = 'part-nfz';
    g.add(ring);
    const base = mesh(new THREE.TorusGeometry(z.r + 0.08, 0.07, 8, 30), CME.nfzRing(), { p: [z.x, 0.15, z.z], r: [Math.PI / 2, 0, 0] });
    base.material.userData.keepEmissive = true;
    base.name = 'part-nfz';
    g.add(base);
  }
}

/* 返航坪（停机环+H 标识） */
function padBuild() {
  const g = partGroup(machine, 'pad');
  g.add(mesh(cyl(2.6, 2.8, 0.16, 30), CME.padMat(), { p: [SPEC.pad[0], 0.08, SPEC.pad[1]], recv: true }));
  g.add(bakedMesh([
    [box(0.28, 0.06, 1.6), SPEC.pad[0] - 0.55, 0.19, SPEC.pad[1]],
    [box(0.28, 0.06, 1.6), SPEC.pad[0] + 0.55, 0.19, SPEC.pad[1]],
    [box(0.9, 0.06, 0.26), SPEC.pad[0], 0.19, SPEC.pad[1]],
  ], CME.padMark()));
  g.children.forEach((o) => { if (o.material && o.material.emissive) o.material.userData.keepEmissive = true; if (o.name === '') o.name = 'part-pad'; });
  const mark = mesh(box(1.7, 0.05, 1.7), CME.padMat(), { p: [SPEC.pad[0], 0.17, SPEC.pad[1]] });
  mark.name = 'part-pad';
  g.add(mark);
}

/* 地面控制站（方舱+碟形天线） */
function gsBuild() {
  const g = partGroup(machine, 'gs');
  g.add(mesh(box(1.7, 1.0, 1.3), CME.gsMat(), { p: [7, 0.5, 13], cast: true }));
  const dish = mesh(cyl(0.55, 0.12, 0.5, 16, true), CME.mastMat(), { p: [7, 1.75, 12.7], r: [-0.7, 0, 0] });
  dish.name = 'part-gs';
  g.add(dish);
  g.add(mesh(cyl(0.06, 0.06, 1.2, 8), CME.mastMat(), { p: [7, 1.5, 12.7] }));
  g.add(mesh(box(0.3, 0.2, 0.14), CME.padMark(), { p: [7.3, 1.15, 13.4] }));
}

/* 气象桅杆（立杆+三风杯+顶灯） */
function mastBuild() {
  const g = partGroup(machine, 'mast');
  g.add(mesh(cyl(0.07, 0.09, 3.6, 10), CME.mastMat(), { p: [18, 1.8, -3] }));
  const cups = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    cups.push([new THREE.SphereGeometry(0.16, 10, 8), 18 + Math.cos(a) * 0.34, 3.5, -3 + Math.sin(a) * 0.34]);
  }
  const cup = bakedMesh(cups, CME.mastMat());
  cup.name = 'part-mast';
  g.add(cup);
  const tip = mesh(new THREE.SphereGeometry(0.1, 8, 6), CME.beaconR(), { p: [18, 3.72, -3] });
  tip.material.userData.keepEmissive = true;
  tip.name = 'part-mast';
  g.add(tip);
}

/* 通信基站（格构塔+红色航空灯） */
function linkBuild() {
  const g = partGroup(machine, 'link');
  g.add(bakedMesh([
    [box(0.9, 0.16, 0.9), -19, 0.1, 15],
    [box(0.66, 2.2, 0.66), -19, 1.2, 15],
    [box(0.5, 1.6, 0.5), -19, 3.0, 15],
    [box(0.34, 1.6, 0.34), -19, 4.5, 15],
    [box(1.1, 0.14, 0.14), -19, 3.8, 15],
  ], CME.towerMat()));
  const lamp = mesh(new THREE.SphereGeometry(0.14, 10, 8), CME.beaconR(), { p: [-19, 5.4, 15] });
  lamp.material.userData.keepEmissive = true;
  lamp.name = 'part-link';
  g.add(lamp);
  g.add(mesh(box(0.5, 0.5, 0.5), CME.towerMat(), { p: [-19, 2.6, 15] }));
}

/* 无人机群（InstancedMesh：机身×1 + 发光点×1） */
function swarmBuild() {
  const g = partGroup(machine, 'drone');
  const bodyItems = [
    [new THREE.SphereGeometry(0.3, 12, 10), 0, 0, 0],
    [box(1.06, 0.06, 0.16), 0, -0.08, 0, 0, 0, Math.PI / 4],
    [box(1.06, 0.06, 0.16), 0, -0.08, 0, 0, 0, -Math.PI / 4],
    [new THREE.CylinderGeometry(0.24, 0.24, 0.03, 12), 0.36, -0.04, 0.36],
    [new THREE.CylinderGeometry(0.24, 0.24, 0.03, 12), -0.36, -0.04, 0.36],
    [new THREE.CylinderGeometry(0.24, 0.24, 0.03, 12), 0.36, -0.04, -0.36],
    [new THREE.CylinderGeometry(0.24, 0.24, 0.03, 12), -0.36, -0.04, -0.36],
  ];
  const bodyGeo = mergeGeos(bodyItems.map(([geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
    m.setPosition(x, y, z);
    return geo.clone().applyMatrix4(m);
  }));
  droneMat = CME.droneMat();
  droneBodies = new THREE.InstancedMesh(bodyGeo, droneMat, SPEC.swarmN);
  droneBodies.name = 'part-drone';
  glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  droneGlows = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), glowMat, SPEC.swarmN);
  droneGlows.name = 'part-drone';
  const targets = currentTargets();
  for (let i = 0; i < SPEC.swarmN; i++) {
    drones.push({ pos: new THREE.Vector3(...targets[i]) });
    droneGlows.setColorAt(i, new THREE.Color(0x54e08c));
  }
  g.add(droneBodies);
  g.add(droneGlows);
}

/* 航线（航点链 Line，三态换色换点） */
function routeBuild() {
  const g = partGroup(machine, 'route');
  const geo = new THREE.BufferGeometry().setFromPoints(ROUTES.normal.map((p) => new THREE.Vector3(...p)));
  routeLine = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x59d2ff, transparent: true, opacity: 0.95 }));
  routeLine.name = 'part-route';
  g.add(routeLine);
  updateRouteVisual();
}
function updateRouteVisual() {
  const kind = routeKind();
  const pts = routeActive().map((p) => new THREE.Vector3(...p));
  routeLine.geometry.dispose();
  routeLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  routeLine.material.color.setHex(kind === 'violate' ? 0xff5340 : kind === 'detour' ? 0xffa02e : 0x59d2ff);
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

let tSim = 0;
const currentTargets = () => (P.hold ? homeTargets() : formationTargets(P.formation));

/* 目标位插值 + 呼吸浮动（全部为时钟的确定性函数） */
function stepSwarm(dt) {
  tSim += dt;
  const tg = currentTargets();
  const k = 1 - Math.exp(-dt * 1.6);
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color(P.hold ? 0xffb02e : 0x54e08c);
  let glowDirty = false;
  for (let i = 0; i < SPEC.swarmN; i++) {
    const d = drones[i];
    d.pos.x = lerp(d.pos.x, tg[i][0], k);
    d.pos.y = lerp(d.pos.y, tg[i][1], k);
    d.pos.z = lerp(d.pos.z, tg[i][2], k);
    const bob = Math.sin(tSim * 2 + i * 1.3) * 0.1;
    m4.makeTranslation(d.pos.x, d.pos.y + bob, d.pos.z);
    droneBodies.setMatrixAt(i, m4);
    m4.makeTranslation(d.pos.x, d.pos.y - 0.28 + bob, d.pos.z);
    droneGlows.setMatrixAt(i, m4);
    const want = P.hold ? 0xffb02e : 0x54e08c;
    if (droneGlows.instanceColor && droneGlows.instanceColor.getX(i) !== want.r) glowDirty = true;
    droneGlows.setColorAt(i, col);
  }
  droneBodies.instanceMatrix.needsUpdate = true;
  droneGlows.instanceMatrix.needsUpdate = true;
  if (droneGlows.instanceColor) droneGlows.instanceColor.needsUpdate = true;
  // 禁飞区呼吸（侵入告警期更亮）
  const pulse = 0.55 + Math.sin(performance.now() * 0.004) * 0.25;
  for (const m of nfzMats) m.emissiveIntensity = P.nfz && !P.replanned ? 1.1 + pulse : 0.7;
}
const settleMetric = () => {
  const tg = currentTargets();
  let s = 0;
  for (let i = 0; i < SPEC.swarmN; i++) s += drones[i].pos.distanceTo(new THREE.Vector3(...tg[i]));
  return s / SPEC.swarmN;
};
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepSwarm(dtv);
}

/* 分支动作（工单双向落点） */
function injectNFZ() {
  if (P.nfz) return;
  P.nfz = true;
  P.replanned = false;
  P.hold = true;
  updateRouteVisual();
  setAlarm('禁区侵入：航线穿越禁飞区——群中断返航，请重规划绕行');
  hudRefresh();
}
function replanRoute() {
  if (!P.nfz) { toast('当前航线未涉禁飞区，无需重规划', '', 2400); return; }
  if (P.replanned) { toast('绕行航线已生成，等待恢复编队', '', 2400); return; }
  P.replanned = true;
  P.hold = true;
  updateRouteVisual();
  setAlarm('绕行已规划：航线避开禁飞区（侵入告警维持，恢复编队后清警）');
  hudRefresh();
}
function resumeSwarm() {
  if (!P.nfz && !P.hold) { toast('机群已在编队飞行', '', 2400); return; }
  P.nfz = false;
  P.replanned = false;
  P.hold = false;
  updateRouteVisual();
  clearAlarm();
  toast('✓ 空域恢复正常：航线回到主链，机群恢复编队', 'ok', 3200);
  hudRefresh();
}

/* 编队切换 */
function setFormation(kind) {
  if (!['line', 'vee', 'diamond'].includes(kind)) return;
  P.formation = kind;
  hudRefresh();
}

/* 参数联动 */
function applyParams(v) {
  if (v.wind != null) P.wind = cl(+v.wind, 0, 14);
  if (v.batt != null) P.batt = cl(+v.batt, 10, 100);
  if (v.sig != null) P.sig = cl(+v.sig, 0, 1);
  hudRefresh();
}

/* 工艺复核 */
function checkPlan() {
  const ok = canFly();
  showEval('航线可行性复核（教学口径）', [
    ['风速因子', `${windScore().toFixed(2)}（${P.wind.toFixed(1)} m/s）`, P.wind >= SPEC.windMax],
    ['电量因子', `${battScore().toFixed(2)}（${P.batt.toFixed(0)} %）`, P.batt <= SPEC.battMin],
    ['信号因子', `${sigScore().toFixed(2)}（${P.sig.toFixed(2)}）`, P.sig < SPEC.sigMin],
    ['可行性指数', `${calcIndex()} / 100`, !ok],
    ['航线状态', routeKind() === 'violate' ? '穿区（红）' : routeKind() === 'detour' ? '绕行（橙）' : '正常（青）', routeKind() === 'violate'],
    ['放行结论', ok ? '可飞' : '不可飞', !ok],
  ], ok ? '三因子全部过阈：按教学式放行，编队按目标位插值飞行。' : '至少一个因子不过阈：不放行——调整参数或就近返航（本页分支）。');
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
  front: { pos: [0, 16, 46], tgt: [0, 9, -2] },
  side: { pos: [46, 15, 8], tgt: [0, 9, -2] },
  left: { pos: [-42, 18, 32], tgt: [-6, 8, -4] },
  right: { pos: [36, 12, 30], tgt: [8, 7, -6] },
  top: { pos: [0, 54, 4], tgt: [0, 0, 0] },
  near: { pos: [9, 25, 19], tgt: [0, 11.5, -1] },
  far: { pos: [0, 24, 66], tgt: [0, 9, -2] },
  'city-near': { pos: [-4, 9, 12], tgt: [-17, 8, -15] },
  'nfz-near': { pos: [27, 19, 12], tgt: [9, 4, -5] },
  'drone-near': { pos: [5, 14.5, 7], tgt: [-1, 12.5, -1] },
  'route-near': { pos: [30, 22, 0], tgt: [4, 2, 12] },
  'pad-near': { pos: [5, 3.5, 25], tgt: [0, 0.6, 18] },
  'mast-near': { pos: [23, 4.5, 4], tgt: [18, 2.2, -3] },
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
  { q: '航线经过禁飞区（NFZ）边缘时，规划员的正确做法是？', opts: ['贴着边界飞最省电', '绕行并留出安全余量，航点航段都不进区', '提高速度冲过去', '降低高度从下方穿过'], correct: 1, why: '禁飞区是圆柱体空域——航点与航段都不得进入，绕行路径须与边界保持余量（本页绕行分支的橙色航线）。' },
  { q: '本页航线可行性的三因子教学阈值是？', opts: ['风速<8 且 电量>30% 且 信号≥0.6', '风速<15 且 电量>10% 且 信号≥0.2', '只看电量即可', '只看风速即可'], correct: 0, why: '三因子任一不过阈即判不可飞：风速<8 m/s、电量>30%、信号≥0.6（教学口径，HUD 联动演示）。' },
  { q: '「禁区侵入」群中断后，14 枚机的返航目标位是？', opts: ['原地悬停不动', '各自降落回地面', '返航坪的环形等待位（每机一格）', '全部挤到坪心一点'], correct: 2, why: '返航坪按机数分配环形等待位，落位保持间隔——复航时再从等待位插值回编队（本页返航动画）。' },
  { q: '切换编队（横排→菱形）时机群如何运动？', opts: ['全部炸散重飞', '向新目标位平滑插值，逐机到位', '瞬间 teleport 到新位置', '只换队长位置'], correct: 1, why: '编队=每机一个目标位；切换即整组换目标位并平滑插值——到位后队形保持（本页 chips 联动）。' },
  { q: '绕行重规划生成后，「禁区侵入」告警何时解除？', opts: ['重规划完立即解除', '恢复编队（清警动作）时才解除', '永不清除', '换个页面就没了'], correct: 1, why: '处置闭环要求留痕：重规划期间告警维持提示，恢复编队动作才算清警（本页分支三步）。' },
  { q: '任务中信号因子掉到 0.4，按教学口径应判？', opts: ['照样可飞', '低于 0.6 门限判不可飞——回链或就近返航', '自动升高飞行高度解决', '无关紧要'], correct: 1, why: '信号<0.6 不过阈即不放行：链路不稳时集群须回链恢复或就近返航，避免失联散群。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '空域/联动/编队/分支四步全过，无人机群的规划要点你已经掌握。' : '回看第 3/5/6 章，重点补禁飞区规则与可行性三因子。'}</p></div>`;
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
  P.wind = 4; P.batt = 76; P.sig = 0.85;
  P.formation = 'line';
  P.nfz = false; P.replanned = false; P.hold = false;
  updateRouteVisual();
}
CHAPTERS.push({
  title: '城市夜空与飞行空域',
  lesson: `<p>城市夜航的三要素：<b>障碍（建筑群）、空域（禁飞区）、机群（编队）</b>。规划员先把楼高与位置录成障碍数据，再划禁飞区，最后在剩余空域里布航线、排编队。</p><p>本页为夜空全景：12 栋楼体+发光窗点阵、2 个红色禁飞区柱、14 枚位置灯机群与一条青色主航线。左侧点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['建筑障碍', 'bd'], ['禁飞区', 'nz'], ['机群', 'sw'], ['航线状态', 'rt'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('bd', `12 栋（最高 18 m）`);
      hud.set('nz', '2 处圆柱空域');
      hud.set('sw', `${SPEC.swarmN} 架 · ${P.formation === 'line' ? '横排' : P.formation === 'vee' ? '三角' : '菱形'}`);
      hud.set('rt', routeKind() === 'violate' ? '穿区（红）⚠' : routeKind() === 'detour' ? '绕行（橙）' : '正常（青）');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 16, 46], tgt: [0, 9, -2] },
});
CHAPTERS.push({
  title: '建筑群与障碍数据',
  lesson: `<p>建筑是航线的第一约束：规划前要把<b>楼高、位置、顶部障碍（天线/吊机）</b>录成数据。夜航还要评估窗光与广告灯对视觉导航的干扰——本页楼体窗点阵即夜景光环境示意。</p><p>航线与楼体的安全余量：水平方向避开楼体投影，垂直方向留隔离高度——高楼旁的航段要特别核对。</p>`,
  mount(c) {
    const hud = hudCard([
      ['楼栋', 'bn'], ['最高楼', 'tb'], ['窗光环境', 'wn'], ['障碍入库', 'dk'],
    ]);
    c.appendChild(hud.el);
    hud.set('bn', '12 栋（合并建模）');
    hud.set('tb', '18 m');
    hud.set('wn', '暖/冷光窗点阵');
    hud.set('dk', '全部录入规划底表');
  },
  hud(c) { const h = hudCard([['障碍', 'a'], ['隔离', 'b']]); c.appendChild(h.el); h.set('a', '楼高+位置'); h.set('b', '水平+垂直余量'); return h; },
  cam: { pos: [-4, 9, 12], tgt: [-17, 8, -15] },
});
CHAPTERS.push({
  title: '禁飞区与空域规则',
  lesson: `<p>禁飞区（NFZ）是圆柱体空域：本页 2 处（半径 3.0 / 2.5、高 14 / 18 m）。规则：<b>航点不得落区内，航段不得穿区，绕行须留安全余量</b>。</p><p>红色半透明柱即禁区可视化——顶部红环为警示标识。第 6 章将注入一条穿区航线，演示「禁区侵入」分支的完整处置。</p>`,
  mount(c) {
    const hud = hudCard([
      ['禁飞区', 'nz'], ['规格', 'sp'], ['当前航线', 'rt'], ['判定', 'vd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('nz', '2 处（红柱）');
      hud.set('sp', 'r 3.0/2.5 · h 14/18 m');
      hud.set('rt', routeKind() === 'violate' ? '穿区（红）⚠' : routeKind() === 'detour' ? '绕行（橙）' : '正常（青）');
      hud.set('vd', P.nfz ? '侵入 ⚠' : '无侵入');
    };
    this._sync();
  },
  hud(c) { const h = hudCard([['禁区', 'a'], ['规则', 'b']]); c.appendChild(h.el); h.set('a', '点+线双不进'); h.set('b', '绕行留余量'); return h; },
  cam: { pos: [27, 19, 12], tgt: [9, 4, -5] },
});
CHAPTERS.push({
  title: '编队变换与目标位插值',
  lesson: `<p>编队=每机一个目标位。切换队形即整组换目标位：<b>横排（14 机一字展开）、三角（尖头 V 队）、菱形（双层四角）</b>——机群向新目标位平滑插值，到位后保持。</p><p>教学要点：队形选择看任务（横排覆盖宽、三角穿越快、菱形稳定），目标位间距要大于安全间隔防止追尾。</p>`,
  mount(c) {
    c.appendChild(mkChips([['line', '横排'], ['vee', '三角'], ['diamond', '菱形']], P.formation, (k) => setFormation(k)));
    const hud = hudCard([
      ['队形', 'fm'], ['机数', 'sn'], ['到位', 'st'], ['间隔', 'gp'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fm', P.formation === 'line' ? '横排' : P.formation === 'vee' ? '三角' : '菱形');
      hud.set('sn', `${SPEC.swarmN} 架`);
      hud.set('st', settleMetric() < 0.5 ? '到位 ✓' : `插值中（${settleMetric().toFixed(1)} m）`);
      hud.set('gp', '1.0 m 安全间隔');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [9, 25, 19], tgt: [0, 11.5, -1] },
});
CHAPTERS.push({
  title: '风速·电量·信号与航线可行性',
  lesson: `<p><b>可行性教学式（页面口径）</b>：可飞 = 风速<8 m/s 且 电量>30% 且 信号≥0.6；可行性指数 = 风速因子×0.4 + 电量因子×0.3 + 信号因子×0.3（各因子归一化后加权）。</p><p>拖动三根滑块观察指数与判定联动：任一因子不过阈即不放行——规划员须换时段、换航线或就近返航。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '风速', min: 0, max: 14, step: 0.5, value: P.wind, unit: ' m/s', fmt: (v) => v.toFixed(1), onInput: (v) => applyParams({ wind: v }) }));
    c.appendChild(mkSlider({ label: '电量', min: 10, max: 100, step: 1, value: P.batt, unit: ' %', fmt: (v) => `${Math.round(v)}`, onInput: (v) => applyParams({ batt: v }) }));
    c.appendChild(mkSlider({ label: '信号', min: 0, max: 1, step: 0.05, value: P.sig, fmt: (v) => v.toFixed(2), onInput: (v) => applyParams({ sig: v }) }));
    c.appendChild(mkWideBtn('航线可行性复核', () => checkPlan(), true));
    const hud = hudCard([
      ['风速', 'wd'], ['电量', 'bt'], ['信号', 'sg'], ['指数/判定', 'ix'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('wd', `${P.wind.toFixed(1)} m/s（<8 可飞）`);
      hud.set('bt', `${Math.round(P.batt)} %（>30 可飞）`);
      hud.set('sg', `${P.sig.toFixed(2)}（≥0.6 可飞）`);
      hud.set('ix', `${calcIndex()} / 100 · ${canFly() ? '可飞 ✓' : '不可飞 ⚠'}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 16, 46], tgt: [0, 9, -2] },
});
CHAPTERS.push({
  title: '禁区侵入与返航·重规划分支',
  lesson: `<p><b>双向演示</b>：注入穿区航线 → 「禁区侵入」告警+群中断（机群转返航坪环形等待位、位置灯转黄）；<b>重规划绕行</b> → 航线变橙避开禁区（告警维持留痕）；<b>清警恢复编队</b> → 航线回主链、机群插值回队形。</p><p>处置闭环：侵入即中断是安全底线，绕行方案核对余量后才恢复——告警从注入到解除全程在案。</p>`,
  mount(c) {
    c.appendChild(mkChips([['ok', '正常航线'], ['bad', '注入穿区航线']], P.nfz ? 'bad' : 'ok', (k) => { if (k === 'bad') injectNFZ(); else resumeSwarm(); }));
    const row = el('div', 'chip-row');
    row.appendChild(mkBtn('重规划绕行', () => replanRoute(), true));
    row.appendChild(mkBtn('清警·恢复编队', () => resumeSwarm()));
    c.appendChild(row);
    c.appendChild(mkWideBtn('航线可行性复核', () => checkPlan(), true));
    const hud = hudCard([
      ['航线', 'rt'], ['机群', 'sw'], ['位置灯', 'lt'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('rt', routeKind() === 'violate' ? '穿区（红）⚠' : routeKind() === 'detour' ? '绕行（橙）' : '正常（青）');
      hud.set('sw', P.hold ? '返航坪等待' : '编队飞行');
      hud.set('lt', P.hold ? '黄（返航）' : '绿（编队）');
      hud.set('al', state.alarm ? '留痕' : '无');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [30, 22, 0], tgt: [4, 2, 12] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六题依次过关：禁飞区绕行、可行性三因子、返航位分配、编队插值、告警解除时机与信号掉链处置。全对的话，无人机群的规划要点你已经掌握（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [0, 24, 66], tgt: [0, 9, -2] },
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
    const key = 'edulab-gjds-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'city-near', 'nfz-near', 'drone-near', 'route-near', 'pad-near', 'mast-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 5) { injectNFZ(); fastForward(4); }
    if (i === 3) { setFormation('diamond'); fastForward(3); }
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
  stepSwarm(0.001);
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
  stepSwarm(dt);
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

window.__gjDroneSwarm = {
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
  setParams(o) { applyParams(o); },
  setFormation,
  targets: () => currentTargets().map((t) => t.map((n) => +n.toFixed(3))),
  injectNFZ, replanRoute, resumeSwarm,
  checkPlan,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      wind: P.wind, batt: P.batt, sig: P.sig,
      index: calcIndex(),
      flyable: canFly(),
      formation: P.formation,
      nfz: P.nfz, replanned: P.replanned, hold: P.hold,
      route: routeKind(),
      settle: +settleMetric().toFixed(3),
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
  cityBuild();
  skyBuild();
  nfzBuild();
  padBuild();
  gsBuild();
  mastBuild();
  linkBuild();
  swarmBuild();
  routeBuild();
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
  window.__gjDroneSwarm.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-drone-swarm] boot failed:', err);
}
window.addEventListener('resize', onResize);
