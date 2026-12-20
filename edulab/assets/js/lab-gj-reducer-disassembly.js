/* EduLab · 工匠学院 lab-gj-reducer-disassembly.js — 减速器拆解检修三维互动实训（装配钳工方向）
   由 lab-gj-reducer-assembly.js（装配钳工旗舰版）复制改编：流程反转——装配态起步按拆卸顺序练习。
   本批改编点：拆解顺序排序（放油→螺栓→箱盖→端盖→轴系→齿轮，含「先放油再拆盖」前置）/
   磨损检测情境（齿面点蚀/轴承滚道剥落材质可视化 + 判废决策分支）/ 塞尺实测齿侧间隙交互。
   培训依据：《装配钳工国家职业技能标准》（2009 年修订）职业编码 6-31-01-02（人社部颁布）。
     仅引用标准名称与编码作培训依据，不标具体条目号；术语（拆解/点蚀/剥落/判废/塞尺/齿侧间隙）
     与职业通用教材一致。
   教学核心：拆解排序逐级爆炸展开 + 磨损材质切换 + 塞尺选片实测反馈。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 减速器基准（教学口径，mm）
const SPEC = {
  z1: 20, z2: 80,          // 齿数
  i: 4,                    // 传动比
  aNom: 120,               // 名义中心距 mm
  n1: 480,                 // 输入转速 r/min
  clrBase: 0.15,           // 轴承游隙基准 mm
};

// 拆解顺序排序练习（本变体核心，与装配顺序相反）：正确顺序即数组顺序
const SORT_STEPS = [
  { key: 'oil',      name: '① 放油塞放净旧油', reason: '先放油再拆盖：不放油就开盖，旧油洒遍零件与平台，还看不清箱内结构' },
  { key: 'bolts',    name: '② 拆结合面螺栓', reason: '结合面螺栓不全拆完，箱盖还压着箱体——硬撬会伤结合面与定位销' },
  { key: 'cover',    name: '③ 吊开箱盖', reason: '螺栓未全部拆完就起吊会带翻箱体；拔定位销前不许硬撬结合面' },
  { key: 'endcovers', name: '④ 拆轴承端盖', reason: '端盖压着轴承外圈，不先拆端盖轴系抽不出来' },
  { key: 'shafts',   name: '⑤ 抽出轴系组件', reason: '齿轮还挂在轴上不能先拆——轴系应连轴承整体抽出，防磕伤齿面' },
  { key: 'gears',    name: '⑥ 齿轮从轴上拆下', reason: '轴系未抽出前拆齿轮无处安放；用拉拔器沿平键方向拆卸防拉伤轴颈' },
];

// 用户参数（跨章共享；重置复位）
const P = { a: 120.2, preload: 0.05 };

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 减速器。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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

/* 磨损材质（本变体新增）：齿面点蚀 = 密布锈斑；轴承滚道剥落 = 大块暗斑 */
function wearTexture(base, spot, n, big) {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = base;
  c.fillRect(0, 0, 128, 128);
  let seed = 20261119;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < n; i++) {
    const x = rnd() * 128, y = rnd() * 128, r = big ? (2 + rnd() * 5) : (0.8 + rnd() * 2);
    c.fillStyle = spot;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const pitTex = wearTexture('#c7a24e', 'rgba(74,58,32,0.85)', 160, false);
const spallTex = wearTexture('#9aa2ab', 'rgba(30,32,36,0.9)', 14, true);
const CM_PITTED = () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: pitTex, roughness: 0.55, metalness: 0.5 });
const CM_SPALLED = () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: spallTex, roughness: 0.6, metalness: 0.4 });

/* 磨损情境注入/撤销（材质贴图切换可视化） */
function setWear(part, level) {
  state.wear[part] = level;
  if (part === 'gear') {
    const mat = level === 'none' ? null : (level === 'light' ? CM_PITTED() : CM_PITTED());
    for (const wrap of [pinionWrap, gearWrap]) {
      if (!wrap) continue;
      wrap.traverse((o) => {
        if (o.isMesh) {
          if (level === 'none') { o.material = wrap === pinionWrap ? CM.pinion() : CM.gearBig(); }
          else { o.material = mat; }
        }
      });
    }
    toast(level === 'none' ? '齿面恢复完好状态' : (level === 'light' ? '检测情境：齿面少量点蚀（小点稀疏）' : '检测情境：齿面严重点蚀（密集扩大成片）'), 'ok', 3600);
  } else if (part === 'bearing') {
    for (const b of bearingMeshes) {
      b.traverse((o) => {
        if (o.isMesh) o.material = level === 'spall' ? CM_SPALLED() : CM.bearing();
      });
    }
    toast(level === 'spall' ? '检测情境：轴承滚道剥落（大面积暗斑）' : '轴承恢复完好状态', 'ok', 3600);
  }
}
/* 判废决策分支（双向：判对=ok，判错=告警） */
function judgeWear(part, decision) {
  // 正确判废口径：齿轮严重点蚀成片/轴承滚道剥落 → 判废更换；轻微点蚀 → 打磨后可用
  const correct = (part === 'gear')
    ? (state.wear.gear === 'severe' ? 'scrap' : 'reuse')
    : (state.wear.bearing === 'spall' ? 'scrap' : 'reuse');
  const name = part === 'gear' ? '齿轮' : '轴承';
  if (decision === correct) {
    state.judge[part] = 'ok';
    clearAlarm();
    const msg = decision === 'scrap'
      ? `✓ 判废正确：${name}损伤超标必须更换——${part === 'bearing' ? '剥落会持续扩展并碎裂进润滑油道' : '点蚀成片会扩展致断齿'}`
      : `✓ 判修正确：${name}损伤轻微，修整后可用——${part === 'gear' ? '油石打磨圆滑过渡并复测齿厚' : '清洗检查后复测游隙'}`;
    toast(msg, 'ok', 4600);
    return true;
  }
  state.judge[part] = 'wrong';
  const wrongMsg = decision === 'scrap'
    ? `判废过严：${name}损伤未达判废线，修整后可用——报废要按磨损标准说话`
    : `判修过宽：${name}损伤已超标仍在用——${part === 'bearing' ? '剥落碎屑会进入油道恶性循环' : '点蚀成片会扩展致断齿'}，必须更换`;
  setAlarm(wrongMsg);
  return false;
}
/* 塞尺实测齿侧间隙（本变体交互）：选片插入→松动/塞不进/恰好三态反馈 */
function feelerPick(mm) {
  const jn = Math.max(calcJn(), 0.01);
  state.feeler.blade = mm;
  if (mm < jn - 0.025) {
    state.feeler.result = 'loose';
    toast(`${mm.toFixed(2)}mm 片塞入后晃动：间隙比 ${mm.toFixed(2)} 大——换大一档再试`, 'warn', 3600);
  } else if (mm > jn + 0.025) {
    state.feeler.result = 'tight';
    toast(`${mm.toFixed(2)}mm 片塞不进去：间隙比 ${mm.toFixed(2)} 小——换小一档再试`, 'warn', 3600);
  } else {
    state.feeler.result = 'ok';
    toast(`✓ ${mm.toFixed(2)}mm 片恰能塞入：齿侧间隙实测 ≈ ${jn.toFixed(2)} mm`, 'ok', 4200);
  }
  return state.feeler.result;
}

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
  { key: 'box', name: '箱体（下箱座）', anchor: [-6.4, 3.6, 4.6], desc: '铸铁下箱座，承载轴系与齿轮；拆解时它是最后留在平台上的基准件，检修重点查轴承座孔磨损。' },
  { key: 'cover', name: '箱盖（上箱盖）', anchor: [3.2, 11.6, 3.4], desc: '吊开箱盖后才能取出轴系；起吊前必须拔出定位销、确认螺栓全部拆除，禁止硬撬结合面。' },
  { key: 'pinion', name: '主动齿轮（小齿轮 z₁=20）', anchor: [-3, 8.2, 0], desc: '高速轴小齿轮，与轴用平键连接。拆下后查齿面点蚀：少量小点可打磨续用，成片扩展判废。' },
  { key: 'gear', name: '从动齿轮（大齿轮 z₂=80）', anchor: [3, 8.2, 0], desc: '低速轴大齿轮 z₂=80，传动比 i=4。大齿轮通常配做，装轴前复测孔径。' },
  { key: 'inshaft', name: '输入轴（高速轴）', anchor: [-3, 7.6, 3.4], desc: '高速轴，两端轴颈配滚动轴承；拆解后复测轴颈尺寸、查磕碰拉伤。' },
  { key: 'outshaft', name: '输出轴（低速轴）', anchor: [3, 7.6, 3.4], desc: '低速轴，承受输出扭矩；轴上零件用轴肩+平键定位固定。' },
  { key: 'bearing', name: '滚动轴承 ×4', anchor: [-3, 8.4, 3.6], desc: '深沟球轴承：拆下后转动检查滚道——有剥落暗斑必须更换，剥落碎屑会进入油道恶性循环。' },
  { key: 'endcover', name: '轴承端盖 ×4', anchor: [-3, 7.6, 4.8], desc: '压住轴承外圈并封箱体孔，兼起轴向定位与密封作用；穿螺栓对角均匀紧固。' },
  { key: 'bolt', name: '螺栓组', anchor: [0, 8.1, 5.0], desc: '箱盖与箱体结合面螺栓组：按对角顺序分 2~3 次均匀紧固，防结合面翘曲渗漏；防松措施不可省。' },
  { key: 'oilgauge', name: '油标（油面指示器）', anchor: [6.4, 3.4, 5.3], desc: '指示箱内油面高度；修后回装注油到油标线，牌号按规定选。' },
  { key: 'plug', name: '放油塞', anchor: [0, 1.4, 5.3], desc: '箱座底部放油孔螺塞——拆解检修的第一步就是旋开它放净旧油；垫圈损坏须更换。' },
  { key: 'wrench', name: '活动扳手', anchor: [12.6, 2.6, 2.2], desc: '紧固螺栓的通用工具；成品紧固建议换扭力扳手控预紧力。' },
  { key: 'feeler', name: '塞尺', anchor: [14.4, 2.35, -1.6], desc: '测齿侧间隙、结合面间隙的量具，薄片组合按需抽叠。' },
  { key: 'dial', name: '千分表', anchor: [15.8, 3.3, 1.4], desc: '检查轴的径向跳动与轴向窜动；表座吸附在平台上，触头抵被测面。' },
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
const rig = new THREE.Group();      // 减速器本体（参与爆炸/装配）
const SPLIT_Y = 7.55;               // 分箱面高度（轴心线）
const A0 = 6;                       // 名义中心距（单位；120mm×5 倍教学放大）
const K_MM = 0.05;                  // 参数毫米 → 场景单位（5 倍教学放大）
let spinIn, spinOut;                // 轴系旋转组（输入/输出）
let pinionWrap, gearWrap;           // 齿轮包裹组（磨损材质切换用）
let bearingMeshes = [];             // 4 个轴承
let bearingState = [];              // {side: 'L'|'R', shaft: 'in'|'out', pressed: bool, seatZ}
let coverGroup, boltGroup, oilGroup, plugGroup;
const EXPLODE = [];                 // {obj, base, dir}
let explodeK = 0, explodeTarget = 0; // 拆解情境：装配态起步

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
  pinionWrap = new THREE.Group();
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
  gearWrap = new THREE.Group();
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
  sort: { progress: 0, done: false, lastWrong: null, msg: '装配态起步：按拆解顺序依次点选（放油 → 螺栓 → 箱盖 → 端盖 → 轴系 → 齿轮）' },
  press: null,       // {i, t} 轴承压装动画
  running: false,
  runW: 0,
  cleaned: false,
  wear: { gear: 'none', bearing: 'none' },   // none | light | severe / none | spall
  judge: { gear: null, bearing: null },      // 判废决策结果 'ok' | 'wrong'
  feeler: { blade: null, result: null },     // 塞尺实测 null | 'loose' | 'tight' | 'ok'
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

// 齿侧间隙（教学公式）：jn ≈ 0.68·Δa，Δa = a - 120
function calcJn() { return (P.a - SPEC.aNom) * 0.68; }
function jnAlarm() {
  const jn = calcJn();
  if (jn > 0.45) return `齿侧间隙 ${jn.toFixed(2)}mm 过大，啮合冲击与噪声加剧`;
  if (jn < 0.02) return `齿侧间隙 ${jn.toFixed(2)}mm 过小（接近干涉），需重新调整中心距`;
  return null;
}
function calcClr() { return SPEC.clrBase - P.preload; }
function clrAlarm() {
  const c = calcClr();
  if (c <= 0.01) return `轴承游隙 ${c.toFixed(2)}mm 已被预紧抵消，运转温升风险高`;
  return null;
}

// 中心距参数 → 输入轴系 x 位置（输出轴固定）
function applyParams() {
  spinIn.position.x = A0 / 2 - (P.a - SPEC.aNom) * K_MM;
  const ja = jnAlarm(), ca = clrAlarm();
  if (ja) setAlarm(ja);
  else if (ca) setAlarm(ca);
  else clearAlarm();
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
      s.msg = '✓ 拆解顺序全部正确：零件已逐级分离，进入清洗检测环节';
      explodeTarget = 1;
      toast('拆解全流程正确！放油 → 螺栓 → 箱盖 → 端盖 → 轴系 → 齿轮', 'ok', 4200);
    } else {
      explodeTarget = s.progress / SORT_STEPS.length;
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
  state.sort = { progress: 0, done: false, lastWrong: null, msg: '装配态起步：按拆解顺序依次点选（放油 → 螺栓 → 箱盖 → 端盖 → 轴系 → 齿轮）' };
  explodeTarget = 0;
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
  if (i == null || i < 0 || i >= bearingState.length) { toast('4 个轴承均已压装到位', 'ok'); return false; }
  state.press = { i, t: 0 };
  toast(`轴承压装中：${bearingState[i].shaft === 'in' ? '输入' : '输出'}轴${bearingState[i].side === 'L' ? '左' : '右'}端——压装力作用于内圈`, 'ok', 2600);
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
    toast('压装到位：内圈紧贴轴肩，转动灵活无卡滞', 'ok', 2400);
  }
}
function toggleRun() {
  if (!state.running && !state.sort.done) {
    setAlarm('检修流程未走完（拆解排序未通过），禁止试运转——先完成拆解排序练习');
    return;
  }
  clearAlarm();
  state.running = !state.running;
  toast(state.running ? `空运转试验中：输入 ${SPEC.n1} r/min → 输出 ${SPEC.n1 / SPEC.i} r/min` : '试运转停止', 'ok');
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
  // 中心距参数对输入轴的位移保持
  spinIn.position.x = A0 / 2 - (P.a - SPEC.aNom) * U;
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
  front: { pos: [12, 10, 18], tgt: [0, 6.5, 0] },
  side: { pos: [20, 9, 2], tgt: [0, 6.5, 0] },
  left: { pos: [-20, 10, 10], tgt: [-4, 6.5, 0] },
  right: { pos: [20, 10, 10], tgt: [4, 6.5, 0] },
  top: { pos: [0, 26, 4], tgt: [0, 4, 0] },
  near: { pos: [6, 8.5, 10], tgt: [0, 7.4, 0] },
  far: { pos: [22, 18, 34], tgt: [2, 5, 0] },
  'mesh-near': { pos: [6.0, 10.5, 11.0], tgt: [0, 7.55, 0] },
  'bearing-near': { pos: [-1.6, 9.2, 8.2], tgt: [-3, 7.55, 3.6] },
  'bolt-near': { pos: [1.4, 10.4, 10.6], tgt: [0, 8.2, 4.9] },
  exploded: { pos: [13, 14, 22], tgt: [0, 8, 0] },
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
  { q: '减速器拆解检修的第一步应该是？', opts: ['直接松螺栓拆箱盖', '先旋开放油塞放净旧油', '先吊开箱盖', '先拆齿轮'], correct: 1, why: '先放油再拆盖是拆解前置铁律：不放油就开盖，旧油洒遍零件与平台，清洗工作量翻倍——本页第 2 章拆解排序的第一步。' },
  { q: '起吊箱盖前必须确认的两件事是？', opts: ['天气好和人有劲', '结合面螺栓全部拆完 + 定位销已拔出', '齿轮已拆下 + 油已放净', '轴承已压装到位'], correct: 1, why: '螺栓没拆完就起吊会带翻箱体，定位销没拔就硬撬会撬伤结合面——箱盖与箱体还要先做配对标记。' },
  { q: '齿面点蚀成片扩展的齿轮，正确处置是？', opts: ['打磨后继续用', '判废更换', '涂油密封继续观察', '反转安装接着用'], correct: 1, why: '点蚀成片说明疲劳损伤进入扩展期，继续使用会发展成断齿——判废更换。少量稀疏小点才可油石打磨圆滑过渡后续用。' },
  { q: '轴承滚道发现剥落暗斑，正确处置是？', opts: ['清洗后继续用', '降低转速继续用', '必须更换', '换个方向安装'], correct: 2, why: '滚道剥落没有判修余地：剥落碎屑会进入润滑油道，造成其他摩擦副恶性磨损——轴承剥落一律更换（本页第 3 章决策分支）。' },
  { q: '塞尺测齿侧间隙，选的片塞入后能晃动，说明？', opts: ['间隙比这片小，换小一档', '间隙比这片大，换大一档', '间隙正好', '塞尺坏了'], correct: 1, why: '塞尺选片原则：晃动=间隙偏大换大档、塞不进=间隙偏小换小档、恰能塞入=实测值——本页第 4 章可双向练习。' },
  { q: '拆下轴承与齿轮的正确方法是？', opts: ['手锤直接敲套圈', '拉拔器沿平键方向拉拔，铜棒过渡敲击', '加热箱体让零件脱落', '随便用什么撬棍撬'], correct: 1, why: '直接锤击会打伤套圈与轴颈：拆卸用拉拔器受力均匀，敲击必须经铜棒/套筒过渡——对应标准轴承拆装工具使用要求。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '拆解顺序、磨损判废、塞尺测量三关都过了，可以独立检修了。' : '回看第 2/3/4 章，重点复习拆解顺序与判废标准。'}</p></div>`;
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
  P.a = 120.2;
  P.preload = 0.05;
  state.running = false;
  state.runW = 0;
  state.cleaned = false;
  state.press = null;
  state.wear = { gear: 'none', bearing: 'none' };
  state.judge = { gear: null, bearing: null };
  state.feeler = { blade: null, result: null };
  setWear('gear', 'none');
  setWear('bearing', 'none');
  for (const bs of bearingState) bs.pressed = false;
  sortReset();
  explodeTarget = 0;
  applyExplode();
  applyParams();
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：装配态/参数/拆解排序/磨损情境复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '拆解检修准备与工具',
  cam: { pos: [17, 10, 19], tgt: [3, 4.5, 0] },
  lesson: `<p>拆解检修前先做三件事：<b>①断电挂牌</b>（检修禁动牌）<b>②清理外表</b>（吹净箱体积尘油泥）<b>③做标记</b>（箱盖配对记号、轴系方向记号——装反装错全乱）。</p>
<p>本工位常备工具：</p>
<ul><li><b>活动扳手</b>：拆装螺栓螺母（终紧建议用扭力扳手）</li>
<li><b>塞尺</b>：测齿侧间隙、结合面间隙</li>
<li><b>千分表</b>：测轴的径向跳动与轴向窜动</li>
<li>拉拔器/铜棒：齿轮轴承拆卸（不许直接锤击套圈）</li></ul>
<p class="hl">工具量具用完归位、防磁防跌落——装配钳工的基本要求。</p>`,
  mount(c) {
    c.appendChild(mkHint('工作台右侧是扳手/塞尺/千分表，点击识别；减速器本体在左侧（装配态）'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['减速器类型', 'tp', '一级圆柱齿轮'],
      ['齿数 z₁/z₂', 'zz', '20 / 80'],
      ['检修模式', 'md', '拆解检修'],
      ['拆前标记', 'mk', '已做配对记号'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '拆解顺序排序练习',
  cam: { pos: [13, 12, 17], tgt: [0, 6.5, 0] },
  lesson: `<p><b>拆解顺序与装配顺序相反，还有一条前置铁律</b>：<span class="hl">先放油、再拆盖</span>。顺序练习规则：</p>
<ul><li>六个步骤已<b>打乱</b>，按正确拆解顺序依次点选</li>
<li><span class="hl">点错当场拦截</span>：讲清这步为什么放不进当前次序，零件保持不动</li>
<li>每点对一步，爆炸图就<b>分离一层</b>（放油→螺栓→箱盖→端盖→轴系→齿轮）</li>
<li>拆完才能进入清洗检测环节（第 3 章）</li></ul>`,
  mount(c) {
    c.appendChild(buildSortBox());
    c.appendChild(mkBtn('↺ 重排练习', () => sortReset()));
    c.appendChild(mkHint('先试试点「吊开箱盖」看拦截效果——放油塞还没拧呢！然后按正确顺序拆一遍'));
  },
  enter() {
    if (!state.sort.done) explodeTarget = 0;
    refreshSortUI();
  },
  hud(box) {
    const c = hudCard([
      ['拆解进度', 'pg', '0/6'],
      ['排序状态', 'st', '待开始'],
      ['前置步骤', 'pre', '放油（先放油再拆盖）'],
      ['拆出零件', 'pt', '0 批'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${state.sort.progress}/${SORT_STEPS.length}`;
    c.st.innerHTML = state.sort.done ? '<span class="ev-good">拆解完成</span>' : (state.sort.lastWrong ? '<span class="ev-bad">有错序拦截</span>' : '进行中');
    c.pt.textContent = `${state.sort.progress} 批`;
  },
});

CHAPTERS.push({
  title: '零件清洗与磨损检测',
  cam: { pos: [13, 15, 22], tgt: [0, 8.5, 0] },
  lesson: `<p>拆下的零件先清洗：<b>除油 → 刷洗 → 压缩空气吹干 → 检查</b>（清洗剂用碱性液/煤油，远离明火）。</p>
<p>然后做磨损检测（对应标准「零件检修」要求）：</p>
<ul><li><b>齿面点蚀</b>：少量小点→油石打磨圆滑过渡可续用；<b>点蚀成片扩展→判废更换</b>（会扩展致断齿）</li>
<li><b>轴承滚道剥落</b>：大面积暗斑剥落→<b>必须更换</b>（碎屑进油道恶性循环），没有判修余地</li></ul>
<p class="hl">分支练习：先「注入检测情境」，再按磨损标准做判废决策——判对判错当场给反馈。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '先清洗三步，再注入磨损情境做判废决策。');
    cap.id = 'gjCleanCap';
    const steps = el('div', 'gj-steps');
    const mk = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        if (b.classList.contains('done')) return;
        b.classList.add('done');
        cap.textContent = key === 'wash' ? '除油刷洗完成。继续吹干与检查。' : (key === 'dry' ? '吹干完成。最后检查配合面。' : '检查完成：磨损检测开始（右侧注入情境）。');
        if (key === 'check') { markClean(); explodeTarget = 1; }
      });
      steps.appendChild(b);
      return b;
    };
    mk('① 清洗剂除油·刷洗', 'wash');
    mk('② 压缩空气吹干', 'dry');
    mk('③ 检查配合面·复测尺寸', 'check');
    c.append(cap, steps);
    const w1 = mkChips([['none', '齿面完好'], ['light', '齿面轻度点蚀'], ['severe', '齿面严重点蚀']], 'none', (k) => setWear('gear', k));
    const w2 = mkChips([['none', '轴承完好'], ['spall', '滚道剥落']], 'none', (k) => setWear('bearing', k));
    c.append(mkHint('① 注入磨损情境（材质贴图当场变化）', false), w1, w2);
    const d1 = mkChips([['scrap', '判废更换'], ['reuse', '修整续用']], '', (k) => {
      const ok = judgeWear('gear', k);
      const cap2 = $('gjWearCap1');
      if (cap2) cap2.innerHTML = ok ? '<b style="color:#3fa96f">齿轮决策正确</b>' : '<b style="color:#c94b62">决策有误——按磨损标准重新判</b>';
    });
    const d2 = mkChips([['scrap', '判废更换'], ['reuse', '修整续用']], '', (k) => {
      const ok = judgeWear('bearing', k);
      const cap2 = $('gjWearCap2');
      if (cap2) cap2.innerHTML = ok ? '<b style="color:#3fa96f">轴承决策正确</b>' : '<b style="color:#c94b62">决策有误——剥落没有判修余地</b>';
    });
    const c1 = el('div', 'gj-step-cap', '齿轮判废决策（按当前点蚀程度）'); c1.id = 'gjWearCap1';
    const c2 = el('div', 'gj-step-cap', '轴承判废决策（按滚道状态）'); c2.id = 'gjWearCap2';
    c.append(c1, d1, c2, d2);
    c.appendChild(mkHint('试一次「严重点蚀后选修整续用」看拦截告警——判废要按标准说话'));
  },
  enter() { explodeTarget = 1; },
  hud(box) {
    const c = hudCard([
      ['清洗状态', 'cl', state.cleaned ? '已闭环' : '未开始'],
      ['齿面状态', 'wg', { none: '完好', light: '轻度点蚀', severe: '严重点蚀' }[state.wear.gear]],
      ['轴承状态', 'wb', state.wear.bearing === 'spall' ? '滚道剥落' : '完好'],
      ['判废决策', 'jd', state.judge.gear === 'ok' && state.judge.bearing === 'ok' ? '两项正确' : '待完成'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cl.innerHTML = state.cleaned ? '<span class="ev-good">已闭环</span>' : '未开始';
    c.jd.innerHTML = (state.judge.gear === 'ok' && state.judge.bearing === 'ok') ? '<span class="ev-good">两项正确</span>' : '待完成';
  },
});

CHAPTERS.push({
  title: '塞尺实测齿侧间隙',
  cam: { pos: [3.2, 8.6, 7.4], tgt: [0, 7.55, 0] },
  lesson: `<p>齿轮装复后要复测啮合质量：<b>齿侧间隙 jn ≈ 0.68·Δa</b>（中心距偏差驱动，压力角 20° 教学近似）。间隙过大冲击噪声、过小卡死发热。</p>
<p><b>塞尺实测三态</b>：选一片插入齿侧——<b>晃动</b>=间隙比片大，换大一档；<b>塞不进</b>=间隙比片小，换小一档；<b>恰能塞入</b>=间隙实测值。</p>
<p><span class="hl">拉「中心距」滑块改变实际间隙，再选塞尺片实测——双向都能试。</span></p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '中心距 a', min: 119, max: 121, step: 0.1, value: P.a, unit: ' mm', fmt: (v) => v.toFixed(1), onInput: (v) => { P.a = v; applyParams(); } }));
    c.appendChild(mkHint('先猜间隙多大，再选塞尺片实测：0.10 / 0.15 / 0.20 / 0.25 / 0.30 五档'));
    const chips = mkChips([['0.1', '0.10mm'], ['0.15', '0.15mm'], ['0.2', '0.20mm'], ['0.25', '0.25mm'], ['0.3', '0.30mm']], '', (k) => feelerPick(parseFloat(k)));
    chips.id = 'gjFeelerChips';
    c.appendChild(chips);
    const cap = el('div', 'gj-step-cap', '当前反馈：未测量');
    cap.id = 'gjFeelerCap';
    c.appendChild(cap);
  },
  enter() { explodeTarget = 0; },
  hud(box) {
    const c = hudCard([
      ['中心距 a', 'aa', `${P.a.toFixed(1)} mm`],
      ['理论间隙 jn', 'jn', `${calcJn().toFixed(2)} mm`],
      ['本次选片', 'fb', state.feeler.blade ? `${state.feeler.blade.toFixed(2)} mm` : '—'],
      ['塞入反馈', 'rs', state.feeler.result || '—'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.aa.textContent = `${P.a.toFixed(1)} mm`;
    c.fb.textContent = state.feeler.blade ? `${state.feeler.blade.toFixed(2)} mm` : '—';
    c.rs.innerHTML = state.feeler.result === 'ok' ? '<span class="ev-good">恰好塞入 ✓</span>' : (state.feeler.result === 'loose' ? '晃动（间隙偏大）' : state.feeler.result === 'tight' ? '塞不进（间隙偏小）' : '—');
  },
});

CHAPTERS.push({
  title: '轴承与轴系检修',
  cam: { pos: [-1.8, 10.2, 9.6], tgt: [-3, 7.6, 3] },
  lesson: `<p>轴系组件拆下后的检修要点（对应标准「轴承和轴组装配」逆向工序）：</p>
<ul><li>轴承滚道<b>转动检查</b>：有剥落暗斑必须更换——清洗后手感卡滞、异响即弃用</li>
<li>轴颈尺寸<b>复测</b>：磨损超差、有磕碰毛刺要修整</li>
<li>回装时<b>压装力作用于内圈</b>，预紧适度：过大温升风险高</li></ul>
<p><span class="hl">点「压装轴承」演练回装（逐个压入 4 个轴承位）；拉预紧滑块看游隙读数变化。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('⬇ 压装下一个轴承（回装演练）', () => pressBearing(), true));
    c.appendChild(mkSlider({ label: '轴承预紧量', min: 0, max: 0.18, step: 0.01, value: P.preload, unit: ' mm', fmt: (v) => v.toFixed(2), onInput: (v) => { P.preload = v; applyParams(); } }));
    c.appendChild(mkHint('预紧拉到 0.12mm 以上触发温升告警——预紧不是越大越好'));
  },
  enter() { explodeTarget = 0.5; },
  hud(box) {
    const c = hudCard([
      ['已压装轴承', 'bc', '0 / 4'],
      ['预紧量', 'pf', `${P.preload.toFixed(2)} mm`],
      ['剩余游隙', 'cl', `${calcClr().toFixed(2)} mm`],
      ['检修结论', 'cn', state.judge.bearing === 'ok' ? '已定' : '待判'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bc.textContent = `${bearingState.filter((b) => b.pressed).length} / 4`;
    c.pf.textContent = `${P.preload.toFixed(2)} mm`;
    c.cl.innerHTML = `${calcClr().toFixed(2)} mm${calcClr() <= 0.01 ? ' <span class="ev-bad">过预紧</span>' : ''}`;
  },
});

CHAPTERS.push({
  title: '修后装配要点与试运转',
  cam: { pos: [11, 11, 18], tgt: [0, 6.5, 0] },
  lesson: `<p>检修完回装，顺序与拆解<b>相反</b>：齿轮装轴 → 轴系落入箱体 → 端盖压外圈 → 合箱（对记号）→ 螺栓对角紧固 → 注油。</p>
<ul><li>结合面涂密封胶、打定位销；螺栓<b>对角分 2~3 次</b>均匀紧固</li>
<li>注油到油标线，盘车灵活无卡滞</li>
<li>空运转试验：输入 ${SPEC.n1} r/min → 输出 ${SPEC.n1 / SPEC.i} r/min，听音测温</li></ul>
<p><span class="hl">检修流程没走完（拆解排序未通过），试运转会被拒绝。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('▶ 空运转试验（开/停）', () => toggleRun(), true));
    c.appendChild(mkBtn('⟲ 爆炸图 / 装配态 切换', () => toggleExplode()));
    c.appendChild(mkHint('先回第 2 章把拆解排序做对，再回来试运转'));
  },
  enter() { if (!state.sort.done) explodeTarget = 0; },
  hud(box) {
    const c = hudCard([
      ['检修流程', 'pg', state.sort.done ? '已完成' : '未完成'],
      ['试运转', 'run', '停止'],
      ['输出转速', 'n2', `${SPEC.n1 / SPEC.i} r/min`],
      ['油位', 'ol', '油标线'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.innerHTML = state.sort.done ? '<span class="ev-good">已完成</span>' : '<span class="ev-bad">未完成</span>';
    c.run.innerHTML = state.running ? '<span class="ev-good">运转中</span>' : '停止';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [20, 16, 30], tgt: [0, 5, 0] },
  lesson: `<p>拆解检修安全十条（对应标准「安全文明生产与环境保护知识」）：</p>
<div class="gj-safe">
<div>检修前<b>断电挂牌</b>，防止误启动</div>
<div>拆解前<b>先放净润滑油</b>，接油盘到位</div>
<div>起吊箱盖<b>拔定位销</b>、确认螺栓全拆完</div>
<div>禁止直接锤击轴承套圈，必须<b>拉拔器/铜棒</b></div>
<div>清洗剂远离明火，废油废纱入指定桶</div>
<div>零件棱角锋利，<b>戴手套搬运</b>防划伤</div>
<div>试运转前确认防护罩到位、盘车无卡滞</div>
<div>运转中禁止把手伸进箱体检查</div>
<div>千分表表座吸附牢固防跌落</div>
<div>工作结束清理平台，工具清点归库</div>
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
  // 打乱后确保首项不是正确第一步（强化拦截观感）
  if (arr[0] === SORT_STEPS[0].key) [arr[0], arr[1]] = [arr[1], arr[0]];
  return arr;
}
function buildSortBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjSort';
  wrap.appendChild(el('div', 'sort-head', `拆解顺序排序练习 <b>${state.sort.progress}/${SORT_STEPS.length}</b>`));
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
    const key = 'edulab-gjrdd-acc-' + acc.dataset.acc;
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
    if (i === 1) {                        // 拆解排序章：拆到第 3 步的形态（放油/螺栓/箱盖已拆）
      state.sort.progress = 3;
      explodeTarget = 3 / SORT_STEPS.length;
    }
    if (i === 2) {                        // 清洗磨损章：全拆 + 齿面严重点蚀 + 轴承剥落
      explodeTarget = 1;
      state.sort.progress = SORT_STEPS.length;
      setWear('gear', 'severe');
      setWear('bearing', 'spall');
    }
    if (i === 4) {                        // 轴承检修章：预压装 2 个展示
      bearingState[1].pressed = true;
      bearingState[2].pressed = true;
    }
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (SHOT === 'exploded') {
    gotoChapter(1, true);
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

window.__gjReducerDisassembly = {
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
  setParams(o) { Object.assign(P, o); applyParams(); },
  sortPick,
  sortReset,
  sortSteps: () => SORT_STEPS.map((s) => s.key),
  pressBearing,
  toggleExplode,
  toggleRun,
  markClean,
  setWear,
  judgeWear,
  feelerPick,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      a: P.a,
      jn: +calcJn().toFixed(2),
      preload: P.preload,
      clr: +calcClr().toFixed(2),
      alarm: state.alarm,
      explodeK: +explodeK.toFixed(2),
      pressed: bearingState.filter((b) => b.pressed).length,
      cleaned: state.cleaned,
      running: state.running,
      wear: { ...state.wear },
      judge: { ...state.judge },
      feeler: { ...state.feeler },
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
  onResize(); // 首帧按舞台实际尺寸校画布与相机比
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
  window.__gjReducerDisassembly.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-reducer-disassembly] boot failed:', err);
}
window.addEventListener('resize', onResize);
