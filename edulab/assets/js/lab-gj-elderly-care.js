/* EduLab · 工匠学院 lab-gj-elderly-care.js — 养老服务三维互动实训（养老服务师方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为养老居室+助浴间重建）。
   培训依据：〈养老服务师〉（2025 年第七批新职业）·教学参考口径，国家职业标准文本未入库；
     不编造标准条目号，术语（护理床/起身辅助/扶手/呼叫系统/轮椅回转空间/助浴/防滑/跌倒风险分级）为行业通用词；
     本页为养老服务教学示意，不涉医疗护理建议。
   教学核心：养老居室（护理床床背可抬升/床头呼叫/墙面扶手/走廊连续扶手/轮椅回转圈 1.5m/夜灯）+助浴间（浴凳/扶手/防滑垫）+
     起身辅助操作动画（床背抬升角度联动）+
     跌倒风险指数联动（教学式：R = 70 − 0.4×床背角 − 15×扶手档 − 10×夜灯档；<30 低 / 30~55 中 / >55 高）+
     分级处置分支双向（风险档与处置档不匹配 → 处置等级不足告警；匹配 → 处置匹配确认清警）。
   教学参数：床背角 0~70°（标称 30）、扶手档 0/1/2（标称 2）、夜灯 0/1（标称 1）；R 与分级为教学口径（页面注明）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|bed-near|rail-near|bath-near|call-near|screen-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  backMin: 0, backMax: 70, backNom: 30,  // 床背抬升角 °（标称 30）
  railNom: 2,                            // 扶手档 0/1/2（标称 2 双侧）
  lightNom: 1,                           // 夜灯 0/1（标称 1）
};

const P = { back: SPEC.backNom, rail: SPEC.railNom, night: SPEC.lightNom, care: 1 }; // care: 处置档 0自主/1陪护/2双人

// 跌倒风险指数（教学式）：R = 70 − 0.4×床背角 − 15×扶手档 − 10×夜灯
const calcR = () => Math.max(0, Math.round(70 - 0.4 * P.back - 15 * P.rail - 10 * P.night));
const riskLevel = () => calcR() < 30 ? 0 : calcR() <= 55 ? 1 : 2; // 0低/1中/2高
const LEVEL_NAMES = ['低风险（自主活动）', '中风险（陪护活动）', '高风险（双人辅助）'];
const CARE_NAMES = ['自主活动', '陪护活动', '双人辅助'];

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 养老居室。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  floor: () => stdMat(0xa39a8c, 0.85, 0.05),
  zoneA: () => stdMat(0x4a7f9f, 0.9, 0.05), zoneB: () => stdMat(0x9f8f5a, 0.9, 0.05), zoneC: () => stdMat(0x4a9f6a, 0.9, 0.05),
  wall: () => stdMat(0x8a8578, 0.9, 0.05),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  bedWood: () => stdMat(0x8a6a4f, 0.6, 0.1),
  mattress: () => stdMat(0xd8cdbd, 0.85, 0.0),
  sheet: () => stdMat(0x7fa8b8, 0.9, 0.05),
  backRest: () => stdMat(0xc9c0ae, 0.8, 0.0),
  rail: () => new THREE.MeshStandardMaterial({ color: 0xd8b53a, roughness: 0.35, metalness: 0.6 }),
  callBtn: () => new THREE.MeshStandardMaterial({ color: 0xc23a2e, roughness: 0.35, emissive: 0x300a06, emissiveIntensity: 0.5 }),
  callPlate: () => stdMat(0xe8e2d4, 0.6, 0.1),
  wheelchair: () => stdMat(0x3d6a8f, 0.5, 0.3),
  wheelDark: () => stdMat(0x2a3238, 0.6, 0.2),
  circle: () => stdMat(0x37c46f, 0.8, 0.0),
  stool: () => stdMat(0x4a9f6a, 0.6, 0.1),
  mat: () => stdMat(0x5aa0c8, 0.9, 0.0),
  nightLamp: () => new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc878, emissiveIntensity: 1.4 }),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.35, metalness: 0.2, emissive: 0x0a2a1a, emissiveIntensity: 0.5 }),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  cabinet: () => stdMat(0x6e5640, 0.7, 0.05),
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
  { key: 'bed', name: '护理床', anchor: [-6, 1.0, -2], desc: '护理床三功能：床背抬升辅助起身、床高调节、护栏——起身辅助先摇床背（分次抬升）再助坐床沿，忌直接拉拽老人手臂。' },
  { key: 'backrest', name: '床背（抬升联动）', anchor: [-4.2, 1.6, -2], desc: '床背抬升角度滑块联动：分次抬升让老人适应体位变化——起身体位性低血压防范（先坐 30 秒再站）。' },
  { key: 'call', name: '呼叫按钮（床头+助浴间）', anchor: [-6, 1.1, -3.4], desc: '呼叫系统：床头与助浴间双点位——跌倒/不适一键呼叫，响应时效是服务硬指标（本页呼叫按钮标注）。' },
  { key: 'rail', name: '墙面扶手（L 型+连续）', anchor: [-10.5, 1.6, 2], desc: '扶手安装高度 0.75~0.85m、连续无间断——起身/行走/如厕全程有依撑，是跌倒预防的核心工程措施（本页扶手档滑块联动）。' },
  { key: 'circle', name: '轮椅回转圈（1.5m）', anchor: [0, 0.05, 2.5], desc: '轮椅回转空间直径≥1.5m：居室/助浴间动线都要满足——回转不足即转向磕碰风险（本页地面绿色圈标）。' },
  { key: 'bathstool', name: '助浴凳', anchor: [8, 0.6, -3], desc: '助浴间浴凳：坐姿洗浴防滑倒——助浴全程坐位、先试水温，浴间不离人（本页助浴场景）。' },
  { key: 'antislip', name: '防滑垫', anchor: [8, 0.06, -1.5], desc: '助浴间防滑垫（满铺）：湿区防滑是跌倒预防第一关——垫边翘起也要即时抚平（隐患点）。' },
  { key: 'night', name: '夜灯', anchor: [-8.2, 0.9, 0.5], desc: '夜灯（床边低位）：夜间起夜的照明保障——夜间如厕是跌倒高发场景，夜灯档联动风险指数。' },
  { key: 'screen', name: '风险评估屏', anchor: [1, 5.1, -6], desc: '跌倒风险指数与分级实时读数（教学式 R，页面注明）：低/中/高三级对应三种处置档。' },
  { key: 'cab', name: '床头柜', anchor: [-8.2, 0.7, -2], desc: '床头柜：常用物（水杯/眼镜/呼叫器）置于伸手可及范围——减少起身取物的跌倒诱因。' },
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
machine.name = 'elderly-care-room';

let backRestMesh = null;   // 床背（抬升动画）
let backPivot = null;      // 床背铰点
let railSideMeshes = [];   // 双侧扶手（档位显隐）
let nightLampMesh = null;  // 夜灯
let screenMesh = null;     // 风险评估屏
let callMesh = null;

function floorBuild() {
  machine.add(mesh(box(26, 0.24, 18), CM.floor(), { p: [0, -0.12, 0], recv: true }));
  machine.add(mesh(box(6, 0.02, 5), CM.zoneA(), { p: [-6, 0.02, -1] }));
  machine.add(mesh(box(4.6, 0.02, 4.6), CM.circle(), { p: [0, 0.021, 2.5] }));
  machine.add(mesh(box(4.6, 0.02, 3.4), CM.zoneC(), { p: [8, 0.02, -2.5] }));
  machine.add(mesh(box(26, 5.5, 0.35), CM.wall(), { p: [0, 2.75, -6.5], recv: true }));
  machine.add(mesh(box(0.35, 5.5, 18), CM.wall(), { p: [-11.5, 2.75, 0], recv: true }));
  machine.add(mesh(box(2.6, 4.6, 0.22), CM.wall(), { p: [5.4, 2.3, -6.5], recv: true }));  // 助浴间隔墙
}

function bedBuild() {
  const g = partGroup(machine, 'bed');
  g.add(mesh(box(4.2, 0.34, 2.0), CM.bedWood(), { p: [-6, 0.62, -2], cast: true, name: 'part-bed' }));
  g.add(mesh(box(3.9, 0.18, 1.7), CM.mattress(), { p: [-6.05, 0.88, -2], recv: true, name: 'part-bed' }));
  g.add(mesh(box(3.6, 0.05, 1.5), CM.sheet(), { p: [-6.15, 0.99, -2] }));
  // 床背（抬升联动，绕床尾铰点旋转）
  backPivot = new THREE.Group();
  backPivot.position.set(-4.75, 0.97, -2);
  backRestMesh = mesh(box(1.3, 0.16, 1.7), CM.backRest(), { p: [0.62, 0.05, 0], name: 'part-backrest' });
  backPivot.add(backRestMesh);
  g.add(backPivot);
  // 床腿+护栏
  for (const [x, z] of [[-7.8, -2.8], [-4.2, -2.8], [-7.8, -1.2], [-4.2, -1.2]]) {
    g.add(mesh(box(0.14, 0.46, 0.14), CM.steelD(), { p: [x, 0.23, z] }));
  }
  g.add(mesh(box(0.06, 0.5, 1.8), CM.steel(), { p: [-7.9, 1.05, -2], name: 'part-bed' }));
  g.add(mesh(box(3.4, 0.06, 0.06), CM.steelD(), { p: [-6, 1.3, -2.85], name: 'part-bed' }));
  // 床头柜
  const cg = partGroup(machine, 'cab');
  cg.add(mesh(box(1.0, 0.9, 0.7), CM.cabinet(), { p: [-8.6, 0.45, -2], cast: true, name: 'part-cab' }));
}

function callBuild() {
  const g = partGroup(machine, 'call');
  g.add(mesh(box(0.3, 0.4, 0.08), CM.callPlate(), { p: [-6, 1.1, -3.4], name: 'part-call' }));
  callMesh = mesh(cyl(0.09, 0.1, 0.08, 12), CM.callBtn(), { r: [Math.PI / 2, 0, 0], p: [-6, 1.1, -3.33], name: 'part-call' });
  g.add(callMesh);
  // 助浴间呼叫
  g.add(mesh(box(0.3, 0.4, 0.08), CM.callPlate(), { p: [8, 1.2, -6.3], name: 'part-call' }));
  g.add(mesh(cyl(0.09, 0.1, 0.08, 12), CM.callBtn(), { r: [Math.PI / 2, 0, 0], p: [8, 1.2, -6.23], name: 'part-call' }));
}

function railBuild() {
  const g = partGroup(machine, 'rail');
  // 左墙连续扶手（常显）
  const mkRail = (pts, key) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const tube = mesh(new THREE.TubeGeometry(curve, 24, 0.05, 8), CM.rail(), { name: 'part-rail' });
    g.add(tube);
    return tube;
  };
  mkRail([[-11.2, 0.8, 6], [-11.2, 0.8, -6], [-11.2, 1.6, -6]], 'rail');
  // 右侧扶手段（档位 2 显示）
  railSideMeshes.push(mkRail([[-0.5, 0.8, 5.5], [-0.5, 0.8, 0.5], [-0.5, 1.2, 0.5]], 'rail'));
  railSideMeshes.push(mkRail([[5.2, 0.8, 0.5], [5.2, 0.8, -5.5]], 'rail'));
  // 助浴间扶手（常显）
  mkRail([[6.6, 0.85, -5.8], [6.6, 0.85, -1.2]], 'rail');
  mkRail([[9.4, 0.85, -5.8], [9.4, 0.85, -1.2]], 'rail');
}

function bathBuild() {
  const g = partGroup(machine, 'bathstool');
  // 浴凳
  g.add(mesh(box(1.1, 0.1, 0.9), CM.stool(), { p: [8, 0.6, -3], cast: true, name: 'part-bathstool' }));
  for (const [x, z] of [[7.6, -3.3], [8.4, -3.3], [7.6, -2.7], [8.4, -2.7]]) {
    g.add(mesh(box(0.09, 0.55, 0.09), CM.steelD(), { p: [x, 0.28, z] }));
  }
  // 防滑垫
  const m = partGroup(machine, 'antislip');
  m.add(mesh(box(2.6, 0.04, 2.2), CM.mat(), { p: [8, 0.15, -2.5], recv: true, name: 'part-antislip' }));
  // 淋浴位
  g.add(mesh(cyl(0.35, 0.35, 0.08, 14), CM.steel(), { p: [8, 0.14, -5.5], name: 'part-bathstool' }));
}

function wheelBuild() {
  const g = partGroup(machine, 'circle');
  // 回转圈描边（绿色地面圈标）
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.06, 8, 48), CM.circle());
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, 0.06, 2.5);
  ring.name = 'part-circle';
  g.add(ring);
  // 轮椅（简化：座+靠背+两大轮）
  const w = new THREE.Group();
  w.position.set(-1.2, 0, 2.5);
  w.rotation.y = 0.6;
  w.add(mesh(box(0.85, 0.1, 0.8), CM.wheelchair(), { p: [0, 0.72, 0], cast: true, name: 'part-circle' }));
  w.add(mesh(box(0.85, 0.75, 0.1), CM.wheelchair(), { p: [0, 1.15, -0.38], cast: true, name: 'part-circle' }));
  for (const sx of [-1, 1]) {
    w.add(mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), CM.wheelDark(), { p: [sx * 0.52, 0.42, 0], r: [0, Math.PI / 2, 0], name: 'part-circle' }));
    w.add(mesh(box(0.55, 0.06, 0.06), CM.wheelDark(), { p: [sx * 0.3, 0.15, 0.42], name: 'part-circle' }));
  }
  g.add(w);
}

function nightBuild() {
  const g = partGroup(machine, 'night');
  nightLampMesh = mesh(box(0.5, 0.16, 0.1), CM.nightLamp(), { p: [-8.2, 0.9, 0.5], name: 'part-night' });
  g.add(nightLampMesh);
}

function screenBuild() {
  const g = partGroup(machine, 'screen');
  g.add(mesh(box(4.2, 2.2, 0.16), CM.steelD(), { p: [1, 5.1, -6.3], cast: true, name: 'part-screen' }));
  screenMesh = mesh(box(3.7, 1.75, 0.06), CM.screenFace(), { p: [1, 5.1, -6.18] });
  g.add(screenMesh);
}
/* ============================== 状态与工艺动态 ============================== */

const state = { alarm: null };
function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function applyParams() {
  // 床背抬升（绕铰点）
  if (backPivot) {
    backPivot.rotation.z = (P.back * Math.PI / 180) * 0.85;
  }
  // 扶手档显隐
  railSideMeshes.forEach((r, i) => { r.visible = P.rail === 2 || (P.rail === 1 && i === 0); });
  // 夜灯
  if (nightLampMesh) nightLampMesh.material.emissiveIntensity = P.night ? 1.4 : 0.05;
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
  ctx.fillText(`风险指数 R = ${calcR()}`, 40, 90);
  ctx.fillStyle = ['#4ad07e', '#e0b34a', '#ff6b57'][riskLevel()]; ctx.font = 'bold 40px sans-serif';
  ctx.fillText(`分级：${LEVEL_NAMES[riskLevel()]}`, 40, 165);
  ctx.fillStyle = '#9fb8c8'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`床背 ${P.back.toFixed(0)}° · 扶手 ${['无', '单侧', '双侧'][P.rail]} · 夜灯 ${P.night ? '开' : '关'}`, 40, 235);
  ctx.fillStyle = state.alarm ? '#ff6b57' : '#3a8f5f';
  ctx.fillText(state.alarm ? '处置等级不足告警' : `处置档：${CARE_NAMES[P.care]}`, 40, 305);
  ctx.fillStyle = '#5a7a8a'; ctx.font = '24px sans-serif';
  ctx.fillText('教学式 R = 70 − 0.4×床背角 − 15×扶手档 − 10×夜灯', 40, 356);
  screenMesh.material.map.needsUpdate = true;
}

function stepAnim(dt) {}

function setLine(o) {
  Object.assign(P, o);
  applyParams();
  checkMatch();
}

function setCare(v) {
  P.care = v;
  checkMatch();
  applyParams();
}

function checkMatch() {
  const lv = riskLevel();
  if (P.care < lv) {
    if (!state.alarm || !state.alarm.includes('处置')) {
      setAlarm(`处置等级不足告警：当前${LEVEL_NAMES[lv].split('（')[0]}需「${CARE_NAMES[lv]}」，实际处置档为「${CARE_NAMES[P.care]}」——高风险老人单人不看护即跌倒风险`);
    } else {
      state.alarm = `处置等级不足告警：当前${LEVEL_NAMES[lv].split('（')[0]}需「${CARE_NAMES[lv]}」，实际处置档为「${CARE_NAMES[P.care]}」——高风险老人单人不看护即跌倒风险`;
    }
  } else if (state.alarm && state.alarm.includes('处置')) {
    clearAlarm();
    toast(`✓ 处置匹配确认：${LEVEL_NAMES[lv].split('（')[0]} → ${CARE_NAMES[P.care]}`, 'ok', 3000);
  }
}

function drillOn() {
  // 风险演练：撤保护（床背放平/扶手撤/夜灯关）→ 高风险
  P.back = 0;
  P.rail = 0;
  P.night = 0;
  applyParams();
  checkMatch();
  toast('风险演练：撤除床背/扶手/夜灯——观察风险指数变化', 'warn', 3400);
}

function drillOff() {
  P.back = SPEC.backNom;
  P.rail = SPEC.railNom;
  P.night = SPEC.lightNom;
  P.care = Math.min(P.care, riskLevel());
  applyParams();
  checkMatch();
  toast('✓ 保护恢复：床背 30°/双侧扶手/夜灯开', 'ok', 3000);
}

function checkEval() {
  const lv = riskLevel();
  const bad = state.alarm != null;
  showEval('跌倒风险复核（教学口径）', [
    ['风险指数', `R = ${calcR()}`, false],
    ['风险分级', LEVEL_NAMES[lv], false],
    ['处置档', CARE_NAMES[P.care], P.care < lv],
    ['环境措施', `床背 ${P.back.toFixed(0)}°/扶手 ${['无', '单侧', '双侧'][P.rail]}/夜灯 ${P.night ? '开' : '关'}`, P.rail < 2 || !P.night],
    ['呼叫系统', '床头+助浴间双点位 ✓', false],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', bad],
  ], bad ? '处置档低于风险档——按「升级处置（陪护/双人辅助）或补足环境措施」调整后再执行照护。' : '分级与处置匹配——按起身辅助流程（摇床背→助坐 30 秒→搀扶站立）执行。');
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
  front: { pos: [0, 5, 20], tgt: [-2, 1.6, 0] },
  side: { pos: [20, 6, 8], tgt: [0, 1.5, 0] },
  left: { pos: [-20, 6, 12], tgt: [-6, 1.2, 0] },
  right: { pos: [20, 6, 12], tgt: [6, 1.2, -1] },
  top: { pos: [0, 18, 6], tgt: [0, 0.8, 0] },
  near: { pos: [-1, 3.5, 10], tgt: [-5, 1.2, -1] },
  far: { pos: [22, 12, 26], tgt: [0, 1.5, 0] },
  'bed-near': { pos: [-2.2, 2.8, 3.4], tgt: [-5.5, 1.1, -2] },
  'rail-near': { pos: [-6.5, 2.4, 6], tgt: [-11, 0.9, 1] },
  'bath-near': { pos: [4.4, 3.2, 2.5], tgt: [8, 0.9, -3.2] },
  'call-near': { pos: [-3.6, 2.0, -0.4], tgt: [-6, 1.15, -3.3] },
  'screen-near': { pos: [1, 5.6, -1.2], tgt: [1, 5.1, -6.1] },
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
  { q: '起身辅助的正确流程是？', opts: ['直接拉拽老人手臂快速站起', '摇高床背→助坐床沿 30 秒→搀扶站立（分次体位过渡）', '让老人自己猛起身', '先站后坐'], correct: 1, why: '起身辅助（教学参考口径）：分次抬升床背让体位过渡、坐 30 秒防体位性低血压、再搀扶站立——直接拉拽手臂易致肩关节损伤与跌倒。' },
  { q: '按本页教学式，床背 30°/双侧扶手/夜灯开时 R 读数是？', opts: ['70', '18', '35', '55'], correct: 1, why: '教学式 R = 70 − 0.4×30 − 15×2 − 10×1 = 70 − 12 − 30 − 10 = 18（低风险，页面注明教学口径）。' },
  { q: '跌倒高风险（R>55）的对应处置档是？', opts: ['自主活动', '陪护活动', '双人辅助', '无需处置'], correct: 2, why: '分级处置：低风险自主活动、中风险陪护活动、高风险双人辅助——处置档必须不低于风险档（本页双向分支演示）。' },
  { q: '轮椅回转空间的直径要求是？', opts: ['0.8m', '1.0m', '≥1.5m', '3m'], correct: 2, why: '轮椅回转空间直径 ≥1.5m：居室与助浴间动线均需满足，回转不足即转向磕碰风险（本页地面绿色圈标示意）。' },
  { q: '助浴安全的核心措施是？', opts: ['站着快速冲完', '坐浴凳、先试水温、浴间不离人、满铺防滑垫', '水温越高越好', '锁门保护隐私优先于安全'], correct: 1, why: '助浴（教学参考口径）：坐姿洗浴防滑倒、试水温防烫、全程不离人可即时呼叫施救、防滑垫满铺——湿区是跌倒高发区（本页助浴场景）。' },
  { q: '扶手安装的正确做法是？', opts: ['只在卫生间装一段', '高度 0.75~0.85m、连续无间断、覆盖起身/行走/如厕动线', '越高越好', '用绳子代替'], correct: 1, why: '扶手是跌倒预防的核心工程措施：安装高度 0.75~0.85m 且连续——本页扶手档滑块联动风险指数（撤扶手 R 升高）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '环境认知/起身联动/分级分支/助浴要点四关都过了，养老服务的要点就算过关。' : '回看第 2/4/5 章，重点复习风险分级与处置匹配分支。'}</p></div>`;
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
  title: '养老服务师职责与居室总览',
  lesson: `<p>〈养老服务师〉（2025 年第七批新职业）：面向老年人提供<b>生活照护/起居辅助/安全防护</b>等服务（本页为教学示意，不涉医疗护理）。</p><p>居室布局：左侧护理床+床头柜+呼叫、中部轮椅回转圈（≥1.5m）、右侧助浴间（浴凳/扶手/防滑垫）、墙面连续扶手与夜灯。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['风险指数', 'r'], ['分级', 'lv'], ['处置档', 'cr'], ['夜灯', 'ni'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('r', `R = ${calcR()}`);
      hud.set('lv', LEVEL_NAMES[riskLevel()].split('（')[0]);
      hud.set('cr', CARE_NAMES[P.care]);
      hud.set('ni', P.night ? '开 ✓' : '关 ⚠');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [0, 5, 20], tgt: [-2, 1.6, 0] },
});
CHAPTERS.push({
  title: '居室环境认知（扶手/回转/夜灯）',
  lesson: `<p>居室三大工程措施：<b>扶手</b>（0.75~0.85m 连续安装）、<b>轮椅回转空间</b>（直径 ≥1.5m）、<b>夜灯</b>（床边低位照明，防夜间如厕跌倒）。</p><p>环境措施与风险指数直接挂钩（教学式）：本页扶手档与夜灯开关都可实时联动 R 读数——环境改造是最先做的跌倒预防。</p>`,
  mount(c) {
    c.appendChild(mkChips([['0', '扶手：无'], ['1', '单侧'], ['2', '双侧']], String(P.rail), (k) => { setLine({ rail: +k }); this._sync(); }));
    c.appendChild(mkChips([['0', '夜灯：关'], ['1', '开']], String(P.night), (k) => { setLine({ night: +k }); this._sync(); }));
    const hud = hudCard([
      ['扶手档', 'rl'], ['夜灯', 'ni'], ['回转圈', 'wc'], ['风险', 'r'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('rl', ['无', '单侧', '双侧'][P.rail]);
      hud.set('ni', P.night ? '开 ✓' : '关 ⚠');
      hud.set('wc', '直径 1.5m ✓');
      hud.set('r', `R = ${calcR()}`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-6.5, 2.4, 6], tgt: [-11, 0.9, 1] },
});
CHAPTERS.push({
  title: '起身辅助操作（床背联动）',
  lesson: `<p>起身辅助三步：<b>摇高床背</b>（分次抬升）→ <b>助坐床沿 30 秒</b>（防体位性低血压）→ <b>搀扶站立</b>（护理员站位在老人患侧/弱侧）。</p><p>本页床背角滑块联动床背姿态与风险指数：床背放平即高 R 起点——「先摇床再扶人」忌直接拉拽手臂。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '床背抬升角', min: SPEC.backMin, max: SPEC.backMax, step: 5, value: P.back, unit: ' °', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ back: v }); this._sync(); } }));
    const hud = hudCard([
      ['床背角', 'bk'], ['风险指数', 'r'], ['流程', 'fl'], ['禁忌', 'tb'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('bk', `${P.back.toFixed(0)}°`);
      hud.set('r', `R = ${calcR()}`);
      hud.set('fl', '摇床→坐 30s→搀扶');
      hud.set('tb', '忌拉拽手臂');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-2.2, 2.8, 3.4], tgt: [-5.5, 1.1, -2] },
});
CHAPTERS.push({
  title: '跌倒风险评估分级',
  lesson: `<p>风险指数（教学式）：<b>R = 70 − 0.4×床背角 − 15×扶手档 − 10×夜灯档</b>；分级：<b>&lt;30 低（自主）/ 30~55 中（陪护）/ &gt;55 高（双人辅助）</b>。</p><p>评估三要素：环境措施（扶手/夜灯）、体位状态（床背角）、活动能力——评估不是一次性的，环境或身体状态变化都要复评（本页风险评估屏实时联动）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['指数', 'r'], ['分级', 'lv'], ['复评触发', 'rv'], ['记录', 'rc'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('r', `R = ${calcR()}`);
      hud.set('lv', LEVEL_NAMES[riskLevel()]);
      hud.set('rv', '环境/状态变化');
      hud.set('rc', '分级留痕');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1, 5.6, -1.2], tgt: [1, 5.1, -6.1] },
});
CHAPTERS.push({
  title: '分级处置分支（双向）',
  lesson: `<p><b>分级处置双向演示</b>：处置档必须不低于风险档——高风险（R&gt;55）若选「自主活动」→ <b>处置等级不足告警</b>；选「双人辅助」→ 处置匹配确认清警。</p><p><b>风险演练</b>：一键撤除保护（床背放平/扶手撤/夜灯关）→ R 冲高至 70 高风险档；恢复保护 → R 回落——环境措施与处置档要动态匹配。</p>`,
  mount(c) {
    c.appendChild(mkChips([['0', '自主活动'], ['1', '陪护活动'], ['2', '双人辅助']], String(P.care), (k) => { setCare(+k); this._sync(); }));
    c.appendChild(mkWideBtn('风险演练（撤保护）', () => { drillOn(); this._sync(); }));
    c.appendChild(mkWideBtn('恢复保护', () => { drillOff(); this._sync(); }));
    c.appendChild(mkWideBtn('跌倒风险复核', () => checkEval(), true));
    const hud = hudCard([
      ['风险档', 'lv'], ['处置档', 'cr'], ['匹配', 'mt'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const lv = riskLevel();
      hud.set('lv', LEVEL_NAMES[lv].split('（')[0]);
      hud.set('cr', CARE_NAMES[P.care]);
      hud.set('mt', P.care >= lv ? '匹配 ✓' : '不足 ⚠');
      hud.set('al', state.alarm ? '处置不足 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-3, 3, 9], tgt: [-2, 1.4, 0] },
});
CHAPTERS.push({
  title: '助浴安全',
  lesson: `<p>助浴四要点：<b>坐浴凳</b>（坐姿洗浴防滑倒）、<b>先试水温</b>（防烫，40℃ 左右为宜）、<b>浴间不离人</b>（呼叫按钮在手边）、<b>防滑垫满铺</b>（垫边翘起即时抚平）。</p><p>助浴间扶手连续覆盖坐立转换区——湿区是跌倒高发区，工程措施与看护必须同时到位（本页助浴场景）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['浴凳', 'st'], ['水温', 'wt'], ['不离人', 'wt2'], ['防滑垫', 'as'],
    ]);
    c.appendChild(hud.el);
    hud.set('st', '坐姿洗浴');
    hud.set('wt', '先试水温 40℃');
    hud.set('wt2', '呼叫在手边');
    hud.set('as', '满铺+抚平');
  },
  hud(c) { const h = hudCard([['助浴', 'b'], ['呼叫', 'c']]); c.appendChild(h.el); h.set('b', '坐浴防滑'); h.set('c', '双点位 ✓'); return h; },
  cam: { pos: [4.4, 3.2, 2.5], tgt: [8, 0.9, -3.2] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：起身流程、风险指数计算、高风险处置、回转空间、助浴要点与扶手安装。六题全对，养老服务的要点就算过关（教学参考口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  cam: { pos: [6, 10, 16], tgt: [0, 2.5, 0] },
});

function resetAll() {
  clearAlarm();
  P.back = SPEC.backNom;
  P.rail = SPEC.railNom;
  P.night = SPEC.lightNom;
  P.care = 1;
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
    const key = 'edulab-gjec-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'bed-near', 'rail-near', 'bath-near', 'call-near', 'screen-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 4) { P.back = 0; P.rail = 0; P.night = 0; P.care = 0; applyParams(); checkMatch(); }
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

window.__gjElderlyCare = {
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
  setCare,
  drillOn,
  drillOff,
  checkEval,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      back: P.back,
      rail: P.rail,
      night: P.night,
      care: P.care,
      r: calcR(),
      level: riskLevel(),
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
  bedBuild();
  callBuild();
  railBuild();
  bathBuild();
  wheelBuild();
  nightBuild();
  screenBuild();
  drawScreenInit();
  bindParts(machine);
  scene.add(machine);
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
  window.__gjElderlyCare.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-elderly-care] boot failed:', err);
}

window.addEventListener('resize', onResize);
