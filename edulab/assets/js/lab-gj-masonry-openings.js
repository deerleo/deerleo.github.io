/* EduLab · 工匠学院 lab-gj-masonry-openings.js — 门窗洞口与拱券砌筑三维互动实训（砌筑工方向）
   由 lab-gj-masonry.js（砌筑工艺旗舰版）复制改编：墙体开窗洞专题（清水墙窗间墙情境）。
   本批改编点：窗洞口排砖（洞边裁剪排砖 + 七分头找活可视化）/ 钢筋砖过梁与拱券发璇两种
     洞口过梁形式对比 / 拱券 7 块（奇数）对称砌筑顺序排序练习（错序拦截，双向断言）/
     灰缝与皮数控制沿用但情境重设（清水墙窗间墙）。
   培训依据：《砌筑工国家职业标准》（2023 年版）职业编码 6-29-01-01（人社部＋住建部颁布）。
     本页仅以标准名称与编号作培训出处，不编造条目号；术语（窗间墙/七分头/钢筋砖过梁/
     拱券/发璇/拱脚/拱心锁砖/支模/清水墙/勾缝）与职业通用教材一致。
   教学参数：普通砖 240×115×53（mm），灰缝默认 10mm；窗洞宽 360mm、自第 3 皮起开洞；
     拱券 7 块奇数对称砌筑（两侧拱脚→对称向上→拱心锁砖，公开施工工艺图册教学口径）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 普通砖 240×115×53（mm）→ 场景单位
const BRICK_L = 2.4;   // 顺砖长（沿墙）
const BRICK_W = 1.15;  // 顺砖宽（墙厚方向）
const BRICK_H = 0.53;  // 皮高（砖厚）
const COURSES = 6;     // 教学演示皮数
const BASE_H = 0.3;    // 首皮砖底标高（垫层 + 找平层）
const WALL_LEN = 15.9; // 墙段净长（教学沙盘 1.59 m）
const WALL_T = 2.4;    // 墙厚 240

// 组砌形式（标准「砖墙组砌型式」层级，行业通用名称）
const BONDS = {
  yishunyiding: '一顺一丁',
  sanshunyiding: '三顺一丁',
  meihuading: '梅花丁',
};

// 用户参数（跨章共享；重置复位）
const P = { bond: 'yishunyiding', joint: 10, lintelMode: 'arch' }; // joint: 灰缝 mm；lintelMode: 'arch'拱券 | 'steel'钢筋砖过梁

// 窗洞口（本变体核心）：宽 3.6u（360mm），自第 3 皮（c>=2）起开洞至墙顶
const OPEN = { x0: -1.8, x1: 1.8, courseFrom: 2 };

// 拱券 7 块（奇数）对称砌筑顺序：两侧拱脚 → 对称向上 → 拱心锁砖最后（排序练习真源）
const ARCH_ORDER = [
  { i: 0, name: '① 左拱脚', reason: '发璇先稳两侧拱脚：没有拱脚支承，拱砖无处落脚——拱脚必须先砌好并坐在支模（胎模）上' },
  { i: 6, name: '② 右拱脚', reason: '单侧拱脚没对侧呼应，拱砖无法对称受力——两侧拱脚都就位才能往上对称砌' },
  { i: 1, name: '③ 左第二块', reason: '拱脚未对称就先砌上部，砖块重力失衡会把支模压偏——应两侧对称逐块向上' },
  { i: 5, name: '④ 右第二块', reason: '跳过对侧直接砌第三块会偏载压歪胎模——每层左右对称着砌' },
  { i: 2, name: '⑤ 左第三块', reason: '仍是单侧推进——拱要左右对称升，落差超过一块就有坍落风险' },
  { i: 4, name: '⑥ 右第三块', reason: '两侧都砌到第三块后才能合龙——现在该砌拱心锁砖了' },
  { i: 3, name: '⑦ 拱心锁砖（合龙）', reason: '锁砖必须在两侧都砌到只剩拱心时最后打入——先放锁砖等于没有对称挤压，拱券受力不成立' },
];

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 砌筑沙盘。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  scene.fog = new THREE.Fog(0x141a20, 40, 95);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(10, 6.5, 17);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.0;
  controls.maxDistance = 80;
  controls.target.set(0, 1.8, 0);

  const hemi = new THREE.HemisphereLight(0xe3ecf3, 0x3a424b, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(12, 22, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -26; keyLight.shadow.camera.right = 26;
  keyLight.shadow.camera.top = 22; keyLight.shadow.camera.bottom = -22;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xc9d9e8, 0.5);
  fill.position.set(-14, 10, -10);
  scene.add(fill);
  const topl = new THREE.PointLight(0xeef4fb, 46, 44, 2);
  topl.position.set(-2, 14, 8);
  scene.add(topl);
}

/* 深青渐变棚拍背景（程序化） */
function makeBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2e3a41');
  gr.addColorStop(0.45, '#1b242b');
  gr.addColorStop(1, '#0e1418');
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* 程序化环境贴图（PMREM）：金属件反射来源 */
function buildEnv() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 128;
  const g2 = cv.getContext('2d');
  const gr = g2.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#eaeff4'); gr.addColorStop(0.5, '#9ba7b2'); gr.addColorStop(1, '#414a52');
  g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: t }));
  env.add(dome);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(15, 13, 19); win.lookAt(0, 0, 0);
  env.add(win);
  const win2 = win.clone();
  win2.position.set(-21, 9, -13); win2.lookAt(0, 0, 0);
  env.add(win2);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  brick: () => new THREE.MeshStandardMaterial({ color: 0xb2603f, roughness: 0.82, metalness: 0.02 }),
  brickDing: () => new THREE.MeshStandardMaterial({ color: 0xa75838, roughness: 0.84, metalness: 0.02 }),
  brickCut: () => new THREE.MeshStandardMaterial({ color: 0xc97a55, roughness: 0.9, metalness: 0.02 }),
  mortar: () => stdMat(0x59514a, 0.94, 0.02),   // 砂浆/灰缝
  bed: () => stdMat(0x6a6e72, 0.9, 0.05),       // 混凝土垫层
  ground: () => stdMat(0x2b3239, 0.95, 0.04),
  wood: () => stdMat(0x9a6b3f, 0.72, 0.04),     // 皮数杆木杆
  woodDark: () => stdMat(0x6e4a2a, 0.68, 0.05),
  steel: () => stdMat(0xb7bcc2, 0.32, 0.82),    // 靠尺金属面
  steelDark: () => stdMat(0x4b535b, 0.5, 0.6),
  handle: () => new THREE.MeshPhysicalMaterial({ color: 0xb04a3a, roughness: 0.5, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  blade: () => stdMat(0xc4cad0, 0.28, 0.85),    // 大铲钢刃
  plasticTub: () => new THREE.MeshPhysicalMaterial({ color: 0x37628f, roughness: 0.46, metalness: 0.08, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  lineNylon: () => new THREE.MeshBasicMaterial({ color: 0xf2c14e }),
  chalk: () => new THREE.MeshBasicMaterial({ color: 0x8e2f3a }),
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

/* 极简几何合并：同类小细节合一个 mesh 控 draw call */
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
  { key: 'brick', name: '砖（普通砖）', anchor: [0, 2.6, 1.4], desc: '普通砖 240×115×53。砌筑时按组砌型式排砖撂底，上下皮错缝搭接，避免通缝。' },
  { key: 'joint', name: '灰缝（砂浆缝）', anchor: [2.2, 1.3, 1.3], desc: '水平灰缝与竖向灰缝：厚度一般 10mm（规范允许 8~12mm）。灰缝一厚，墙体沉降变多、浆料也费。' },
  { key: 'ganggan', name: '皮数杆', anchor: [-8.7, 2.3, 0.4], desc: '按每皮砖加灰缝厚度刻好格的木杆，控制墙体各皮标高与灰缝均匀；先立皮数杆再砌筑。' },
  { key: 'kaoshi', name: '靠尺（垂直度检测尺）', anchor: [10.6, 2.1, 2.4], desc: '2m 靠尺加塞尺量墙面的竖向与平整；每层墙垂直度允许偏差 5mm。' },
  { key: 'xianchui', name: '线锤', anchor: [-7.7, 0.7, 1.6], desc: '吊挂在线端靠自重下垂，用于校核准线张紧与墙体垂直；是挂线砌筑的配套工具。' },
  { key: 'zhunxian', name: '准线（挂线）', anchor: [-4, 2.7, 1.4], desc: '两端系在皮数杆上的细线，按线砌筑保证每皮砖平直；「三皮一吊、五皮一靠」离不开它。' },
  { key: 'huidou', name: '灰斗', anchor: [-14, 0.6, 3.1], desc: '盛砌筑砂浆的料斗。砂浆须随拌随用，过了初凝不许再加水搅回重用。' },
  { key: 'dachan', name: '大铲', anchor: [-12.3, 0.4, 3.3], desc: '铲浆铺浆的主要工具，「铲浆→铺浆→放砖→敲实」一气呵成（三一砌筑法）。' },
  { key: 'dianceng', name: '基础垫层', anchor: [5, 0.15, 2.3], desc: '混凝土垫层找平基层；砌前先清掉垫层浮浆，照图弹好墙身墨线。' },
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

const machine = new THREE.Group();
let brickPool = [], coreMesh, bedMesh, outlineGroup;
let gaugeL, gaugeR, gaugeTexL, lineMesh, plumbBob, plumbString;
let tubGroup, trowelGroup, mortarBall, mortarStrip, ruleMesh, pointingTool;
const MAXB = 110;

function partGroup(key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  machine.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(44, 64), CM.ground(), { r: [-Math.PI / 2, 0, 0], recv: true });
  const edge = mesh(new THREE.RingGeometry(38, 38.8, 64), new THREE.MeshBasicMaterial({ color: 0x41505c, transparent: true, opacity: 0.5 }), { r: [-Math.PI / 2, 0, 0], p: [0, 0.01, 0] });
  const lines = [];
  for (let i = -4; i <= 4; i++) {
    lines.push([box(0.04, 0.01, 17), i * 2.6, 0.02, 1]);
    lines.push([box(22, 0.01, 0.04), 0, 0.02, i * 2.0 + 1]);
  }
  groundDisc.userData.grid = bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x36424c, transparent: true, opacity: 0.32 }));
  scene.add(groundDisc, edge, groundDisc.userData.grid);
}

/* 基础垫层 + 墙身边线（放线） */
function bedBuild() {
  const g = new THREE.Group();
  g.name = 'part-dianceng';
  g.add(mesh(box(WALL_LEN + 2.6, 0.24, 4.2), CM.bed(), { p: [0, 0.12, 0.2], cast: true, recv: true }));
  g.add(bakedMesh([
    [box(WALL_LEN + 2.66, 0.03, 0.1), 0, 0.235, -1.92],
    [box(WALL_LEN + 2.66, 0.03, 0.1), 0, 0.235, 2.32],
  ], CM.steelDark()));
  machine.add(g);
  // 墙身边线（红墨线，ch3 显示）
  outlineGroup = new THREE.Group();
  outlineGroup.name = 'wall-outline';
  const lw = WALL_LEN / 2, lt = WALL_T / 2;
  outlineGroup.add(bakedMesh([
    [box(WALL_LEN + 0.2, 0.012, 0.07), 0, 0.246, -lt],
    [box(WALL_LEN + 0.2, 0.012, 0.07), 0, 0.246, lt],
    [box(0.07, 0.012, WALL_T + 0.2), -lw - 0.1, 0.246, 0],
    [box(0.07, 0.012, WALL_T + 0.2), lw + 0.1, 0.246, 0],
  ], CM.chalk()));
  outlineGroup.visible = false;
  machine.add(outlineGroup);
}

/* 墙芯（灰缝底色 + 墙体剖视芯体） */
function coreBuild() {
  coreMesh = mesh(box(1, 1, 1), CM.mortar(), { name: 'part-joint', recv: true });
  coreMesh.receiveShadow = true;
  coreMesh.name = 'part-joint';
  machine.add(coreMesh);
}

/* 砖块池：预分配 MAXB 个砖 mesh，组砌排布驱动显隐与位置 */
function brickPoolBuild() {
  const geo = box(1, 1, 1);
  for (let i = 0; i < MAXB; i++) {
    const b = mesh(geo, CM.brick(), { name: 'part-brick', cast: true, recv: true });
    b.visible = false;
    b.userData.brickIdx = i;
    machine.add(b);
    brickPool.push(b);
  }
}

/* 组砌排布引擎：返回每皮砖段列表 [{x(中心), w, kind}] */
function fillRow(j, kind, lead) {
  const bw = kind === 'shun' ? BRICK_L : BRICK_W;
  const segs = [];
  let x = -WALL_LEN / 2;
  if (lead) { // 端头半砖起头（错缝用）
    const w0 = bw / 2;
    segs.push({ x: x + w0 / 2, w: w0, kind });
    x += w0 + j;
  }
  while (WALL_LEN / 2 - x >= bw + j - 0.03) {
    segs.push({ x: x + bw / 2, w: bw, kind });
    x += bw + j;
  }
  const rem = WALL_LEN / 2 - x;
  if (rem > 0.08) segs.push({ x: x + rem / 2, w: rem, kind });
  return segs;
}
function fillMixed(j, startDing) {
  const segs = [];
  let x = -WALL_LEN / 2;
  let ding = startDing;
  for (;;) {
    const bw = ding ? BRICK_W : BRICK_L;
    if (x + bw > WALL_LEN / 2 + 0.02) {
      const rem = WALL_LEN / 2 - x;
      if (rem > 0.08) segs.push({ x: x + rem / 2, w: rem, kind: ding ? 'ding' : 'shun' });
      break;
    }
    segs.push({ x: x + bw / 2, w: bw, kind: ding ? 'ding' : 'shun' });
    x += bw + j;
    ding = !ding;
  }
  return segs;
}
function layoutBond(jmm) {
  const j = jmm * U;
  const rows = [];
  for (let c = 0; c < COURSES; c++) {
    let segs;
    if (P.bond === 'yishunyiding') segs = (c % 2 === 0) ? fillRow(j, 'shun', false) : fillRow(j, 'ding', false);
    else if (P.bond === 'sanshunyiding') segs = (c % 4 === 3) ? fillRow(j, 'ding', false) : fillRow(j, 'shun', c % 4 === 1);
    else segs = fillMixed(j, c % 2 === 1);
    rows.push(segs);
  }
  return rows;
}

/* 洞口裁剪：段与窗洞区间求交，洞内部分裁掉；剩余短段标七分头（本变体核心） */
function carveOpening(segs, c) {
  if (c < OPEN.courseFrom) return segs;
  const out = [];
  for (const seg of segs) {
    const a0 = seg.x - seg.w / 2, a1 = seg.x + seg.w / 2;
    const left = Math.min(a1, OPEN.x0) - a0;
    const right = a1 - Math.max(a0, OPEN.x1);
    if (left > 0.1) {
      const w = left;
      const isCut = w < (seg.kind === 'shun' ? BRICK_L : BRICK_W) - 0.08;
      out.push({ x: a0 + w / 2, w, kind: seg.kind, qifen: isCut });
    }
    if (right > 0.1) {
      const w = right;
      const isCut = w < (seg.kind === 'shun' ? BRICK_L : BRICK_W) - 0.08;
      out.push({ x: a1 - w / 2, w, kind: seg.kind, qifen: isCut });
    }
  }
  return out;
}

/* 墙体（砖 + 墙芯）按当前组砌与灰缝重排（含洞口裁剪） */
let layoutCache = [];
function rebuildWall(keepBuilt) {
  const j = P.joint * U;
  layoutCache = layoutBond(P.joint).map((segs, c) => carveOpening(segs, c));
  let idx = 0;
  for (let c = 0; c < COURSES; c++) {
    const y = BASE_H + c * (BRICK_H + j) + BRICK_H / 2;
    for (const seg of layoutCache[c]) {
      if (idx >= MAXB) break;
      const b = brickPool[idx];
      const depth = seg.kind === 'ding' ? WALL_T : BRICK_W;
      b.scale.set(seg.w, BRICK_H, depth);
      b.position.set(seg.x, y, WALL_T / 2 - depth / 2);
      const isCut = seg.qifen || seg.w < (seg.kind === 'shun' ? BRICK_L : BRICK_W) - 0.08;
      b.material = isCut ? CM.brickCut() : (seg.kind === 'ding' ? CM.brickDing() : CM.brick());
      b.userData.course = c;
      b.userData.built = !keepBuilt || idx < state.builtCount;
      b.visible = b.userData.built;
      if (state.lined === false) applyDeviation(b);
      else b.position.z = WALL_T / 2 - depth / 2;
      idx++;
    }
  }
  state.brickCount = idx;
  for (let i = idx; i < MAXB; i++) brickPool[i].visible = false;
  // 墙芯（顶面随砌筑进度/墙体总高同步）
  syncCoreHeight();
  rebuildGauges();
}

/* 墙芯顶面同步：整墙模式=总高；砌筑模式=已砌最高砖顶（芯不外露悬空） */
function syncCoreHeight() {
  let top = BASE_H;
  if (state.wallMode === 'build') {
    for (const b of brickPool) if (b.visible) top = Math.max(top, b.position.y + b.scale.y / 2);
  } else {
    const j = P.joint * U;
    top = BASE_H + (COURSES - 1) * (BRICK_H + j) + BRICK_H;
  }
  const bottom = 0.26; // 垫层顶
  const h = Math.max(0.25, top - bottom + 0.02);
  coreMesh.scale.set(WALL_LEN + 0.06, h, WALL_T - 0.08);
  coreMesh.position.set(0, bottom + h / 2 - 0.02, -0.04);
}

/* 垂直度偏差可视化：不挂线砌筑 → 上部皮逐皮向外错位 */
function applyDeviation(b) {
  const c = b.userData.course ?? 0;
  const depth = b.scale.z;
  if (c >= 3) {
    const off = state.devMm * U * 1.8 * (c - 2);
    b.position.z = WALL_T / 2 - depth / 2 + off;
  }
}
function refreshDeviation() {
  for (const b of brickPool) {
    if (!b.visible) continue;
    if (state.lined === false) applyDeviation(b);
    else b.position.z = WALL_T / 2 - b.scale.z / 2;
  }
}

/* 皮数杆（CanvasTexture 刻度，随灰缝厚度重绘） */
function gaugeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 512;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { cv, tex };
}
function paintGauge(cv, tex) {
  const c = cv.getContext('2d');
  const jmm = P.joint;
  c.fillStyle = '#d8b078';
  c.fillRect(0, 0, 128, 512);
  c.strokeStyle = '#4a3010';
  c.lineWidth = 10;
  c.strokeRect(5, 5, 118, 502);
  c.fillStyle = '#4a3010';
  c.font = 'bold 30px sans-serif';
  c.fillText('皮数杆', 22, 42);
  const topPad = 62, botPad = 20;
  const H = 512 - topPad - botPad;
  const totalMm = COURSES * (53 + jmm);
  for (let i = 0; i <= COURSES; i++) {
    const y = topPad + (i * (53 + jmm) / totalMm) * H;
    c.strokeStyle = '#2a1c08';
    c.lineWidth = i % 2 === 0 ? 10 : 6;
    c.beginPath(); c.moveTo(8, y); c.lineTo(120, y); c.stroke();
    c.fillStyle = '#2a1c08';
    c.font = 'bold 26px sans-serif';
    c.fillText(String(COURSES - i), 10, y - 6);
  }
  // 灰缝标注
  c.fillStyle = '#8e1f1f';
  c.font = 'bold 28px sans-serif';
  c.fillText(`缝${jmm}`, 30, 504);
  tex.needsUpdate = true;
}
function gaugeBuild() {
  const mk = () => {
    const g = new THREE.Group();
    g.name = 'part-ganggan';
    const { cv, tex } = gaugeTexture();
    const stick = mesh(box(0.2, 1, 0.24), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, map: tex }));
    stick.name = 'gauge-stick';
    g.add(stick);
    // 杆脚垫块
    g.add(mesh(box(0.5, 0.08, 0.5), CM.woodDark(), { p: [0, -0.04 - 0.0, 0], cast: true }));
    g.userData.tex = tex;
    g.userData.cv = cv;
    return g;
  };
  gaugeL = mk();
  gaugeL.position.set(-WALL_LEN / 2 - 0.65, 0, 0);
  gaugeR = mk();
  gaugeR.position.set(WALL_LEN / 2 + 0.65, 0, 0);
  machine.add(gaugeL, gaugeR);
  rebuildGauges();
}
function rebuildGauges() {
  const wallH = wallHeightU();
  for (const g of [gaugeL, gaugeR]) {
    const stick = g.children.find((o) => o.name === 'gauge-stick');
    stick.scale.y = wallH + 0.3;
    stick.position.y = (wallH + 0.3) / 2 - 0.06;
    paintGauge(g.userData.cv, g.userData.tex);
  }
  // 准线挂到当前砌筑皮顶
  const j = P.joint * U;
  const built = state.wallMode === 'build' ? Math.max(state.builtCourse(), 1) : 2;
  const lineY = BASE_H + built * (BRICK_H + j);
  if (lineMesh) { lineMesh.scale.y = WALL_LEN + 1.3; lineMesh.position.y = lineY; }
  if (plumbString) plumbString.position.y = lineY;
  if (plumbBob) plumbBob.position.y = lineY - 0.85;
}
function wallHeightU() { return BASE_H + COURSES * (BRICK_H + P.joint * U); }

/* 准线 + 线锤（挂线演示；准线贴墙面外侧） */
function lineBuild() {
  lineMesh = mesh(cyl(0.014, 0.014, 1, 8), CM.lineNylon(), { r: [0, 0, Math.PI / 2], p: [0, 0, 1.34] });
  lineMesh.name = 'part-zhunxian';
  machine.add(lineMesh);
  // 线锤：吊线 + 锥形锤
  plumbString = mesh(cyl(0.01, 0.01, 0.7, 6), CM.lineNylon(), { p: [-WALL_LEN / 2 + 0.6, 0, 1.5] });
  plumbString.name = 'part-zhunxian';
  plumbBob = mesh(new THREE.ConeGeometry(0.09, 0.3, 16), CM.steel(), { p: [-WALL_LEN / 2 + 0.6, 0, 1.5], cast: true });
  plumbBob.rotation.x = Math.PI;
  plumbBob.name = 'part-xianchui';
  machine.add(plumbString, plumbBob);
  setLinedVisual(true);
}
function setLinedVisual(on) {
  lineMesh.visible = on;
  plumbString.visible = on;
  plumbBob.visible = on;
}

/* 灰斗 + 大铲 + 砂浆球（砌筑动画道具） */
function toolBuild() {
  tubGroup = new THREE.Group();
  tubGroup.name = 'part-huidou';
  const t = 0.07, w = 1.7, h = 0.85, d = 1.7;
  tubGroup.add(bakedMesh([
    [box(w, h, t), 0, h / 2, -d / 2],
    [box(w, h, t), 0, h / 2, d / 2],
    [box(t, h, d), -w / 2, h / 2, 0],
    [box(t, h, d), w / 2, h / 2, 0],
    [box(w, 0.09, d), 0, 0.045, 0],
  ], CM.plasticTub()));
  tubGroup.add(mesh(box(w - 0.2, 0.56, d - 0.2), CM.mortar(), { p: [0, 0.52, 0] })); // 砂浆（近满斗）
  tubGroup.position.set(-13.6, 0.02, 3.2);
  machine.add(tubGroup);
  // 大铲：铲刃平放 + 铲柄斜倚（落地姿态）
  trowelGroup = new THREE.Group();
  trowelGroup.name = 'part-dachan';
  trowelGroup.add(mesh(box(0.62, 0.045, 0.8), CM.blade(), { p: [0, 0.05, 0], cast: true }));
  trowelGroup.add(mesh(box(0.16, 0.09, 0.2), CM.steelDark(), { p: [0.3, 0.1, 0] }));
  const hdl = mesh(cyl(0.045, 0.05, 0.9, 12), CM.handle(), { p: [0.72, 0.36, 0], cast: true });
  hdl.rotation.z = -1.15;
  trowelGroup.add(hdl);
  trowelGroup.position.set(-12.1, 0.02, 3.4);
  trowelGroup.rotation.set(0, 0.5, 0);
  machine.add(trowelGroup);
  mortarBall = mesh(new THREE.SphereGeometry(0.16, 14, 10), CM.mortar());
  mortarBall.visible = false;
  mortarBall.scale.set(1, 0.55, 1);
  trowelGroup.add(mortarBall);
  // 勾缝条（动画用小工具）
  pointingTool = mesh(box(0.1, 0.12, 0.5), CM.steelDark());
  pointingTool.visible = false;
  machine.add(pointingTool);
}

/* 铺浆砂浆条（动画中生长，砖落位后隐藏） */
function mortarStripBuild() {
  mortarStrip = mesh(box(1, 0.07, 1.3), CM.mortar());
  mortarStrip.visible = false;
  mortarStrip.name = 'mortar-strip';
  machine.add(mortarStrip);
}

/* 靠尺（2m 垂直度检测尺） */
function ruleBuild() {
  ruleMesh = new THREE.Group();
  ruleMesh.name = 'part-kaoshi';
  ruleMesh.add(mesh(box(0.14, 4.1, 0.22), CM.steel(), { cast: true }));
  ruleMesh.add(bakedMesh([
    [box(0.16, 0.06, 0.24), 0, 1.4, 0],
    [box(0.16, 0.06, 0.24), 0, -1.4, 0],
    [box(0.1, 0.5, 0.03), 0, 1.75, 0.12],
  ], CM.steelDark()));
  ruleMesh.position.set(10.4, 2.15, 2.6);
  ruleMesh.rotation.y = -0.22;
  machine.add(ruleMesh);
}

/* ============================== 洞口过梁：拱券发璇 + 钢筋砖过梁（本变体核心） ============================== */

let archBricks = [], archGroup, archCenterY, lintelGroup, archFormMesh;
const ARCH_R_IN = 1.8;   // 拱内半径（=洞宽半跨）
const ARCH_T = 0.6;      // 拱砖径向厚
const ARCH_N = 7;        // 拱砖块数（奇数，对称砌筑）

function archBuild() {
  const j = P.joint * U;
  archCenterY = BASE_H + COURSES * (BRICK_H + j) + 0.02; // 洞顶上方起拱（教学示意：拱券凸出墙顶）
  archGroup = new THREE.Group();
  archGroup.name = 'part-gongquan';
  // 胎模（支模）轮廓：半圆环线，讲解「先支模后发璇」
  archFormMesh = mesh(new THREE.TorusGeometry(ARCH_R_IN + 0.02, 0.05, 8, 40, Math.PI), CM.steelDark(), { p: [0, archCenterY, 0] });
  archFormMesh.name = 'part-gongquan';
  archGroup.add(archFormMesh);
  // 7 块拱砖（楔形示意：切向 box 旋转对齐），初始隐藏，按排序逐块显示
  const midR = ARCH_R_IN + ARCH_T / 2;
  for (let i = 0; i < ARCH_N; i++) {
    // 从左拱脚（i=0）经拱顶（i=3，锁砖位）到右拱脚（i=6）沿上半圆分布
    const ang = Math.PI - (Math.PI * (i + 0.5)) / ARCH_N;
    const b = mesh(box(ARCH_T, 0.92, WALL_T - 0.2), CM.brickDing(), { cast: true });
    b.position.set(Math.cos(ang) * midR, archCenterY + Math.sin(ang) * midR, WALL_T / 2 - 0.1);
    b.rotation.z = ang; // 厚边(ARCH_T)沿径向、长边沿切向——楔砌示意
    b.visible = false;
    b.userData.archIdx = i;
    archGroup.add(b);
    archBricks.push(b);
  }
  machine.add(archGroup);

  // 钢筋砖过梁（对比形式）：洞顶上皮 2 根钢筋 + 平砌砖带
  lintelGroup = new THREE.Group();
  lintelGroup.name = 'part-guoliang';
  const lintelY = archCenterY + 0.32;
  lintelGroup.add(mesh(cyl(0.07, 0.07, 4.6, 10), CM.steel(), { p: [0, lintelY - 0.115, 0.55], r: [0, 0, Math.PI / 2], cast: true }));
  lintelGroup.add(mesh(cyl(0.07, 0.07, 4.6, 10), CM.steel(), { p: [0, lintelY - 0.115, 1.95], r: [0, 0, Math.PI / 2], cast: true }));
  lintelGroup.add(mesh(box(4.7, BRICK_H, WALL_T - 0.2), CM.brick(), { p: [0, lintelY + BRICK_H / 2, WALL_T / 2 - 0.1], cast: true }));
  lintelGroup.add(mesh(box(2.3, BRICK_H, WALL_T - 0.2), CM.brickCut(), { p: [-1.16, lintelY + BRICK_H / 2 + BRICK_H + 0.04, WALL_T / 2 - 0.1], cast: true }));
  lintelGroup.visible = false;
  machine.add(lintelGroup);
  applyLintelMode();
}

/* 过梁形式切换：'arch' 拱券发璇 / 'steel' 钢筋砖过梁（两种洞口过梁形式对比） */
function setLintelMode(mode) {
  P.lintelMode = mode === 'steel' ? 'steel' : 'arch';
  applyLintelMode();
  toast(P.lintelMode === 'arch' ? '拱券发璇形式：竖向拱承洞口荷载，跨中大、用料省' : '钢筋砖过梁形式：钢筋承担拉力，适小跨度洞口（≤1.5m）', 'ok', 3200);
}
function applyLintelMode() {
  if (archGroup) archGroup.visible = P.lintelMode === 'arch';
  if (lintelGroup) lintelGroup.visible = P.lintelMode === 'steel';
}

/* 拱券砌筑排序练习（对称顺序，错序拦截） */
const archSort = { progress: 0, done: false, lastWrong: null, msg: '按「左拱脚→右拱脚→对称向上→拱心锁砖」顺序点选发璇步骤' };
function archPick(pos) {
  const s = archSort;
  const next = ARCH_ORDER[s.progress];
  if (!next) return;
  if (pos === s.progress) {
    s.progress += 1;
    s.lastWrong = null;
    const b = archBricks[next.i];
    if (b) b.visible = true;
    s.msg = `✓ ${next.name} 就位（${s.progress}/${ARCH_ORDER.length}）`;
    if (s.progress >= ARCH_ORDER.length) {
      s.done = true;
      s.msg = '✓ 发璇顺序正确：拱券合龙，锁砖打紧后可拆胎模';
      toast('发璇顺序正确！两侧拱脚 → 对称向上 → 拱心锁砖合龙', 'ok', 4200);
    } else {
      toast(`${next.name} 就位`, 'ok', 2200);
    }
  } else {
    s.lastWrong = pos;
    const w = ARCH_ORDER[pos];
    s.msg = `✗ 顺序错误：${w ? w.name.replace(/^\d+\s/, '') : ''} 不能第 ${s.progress + 1} 块砌——${w ? w.reason : ''}。当前应砌：${next.name}`;
    toast('✗ ' + s.msg, 'warn', 4200);
  }
  archRefreshUI();
}
function archReset() {
  archSort.progress = 0; archSort.done = false; archSort.lastWrong = null;
  archSort.msg = '按「左拱脚→右拱脚→对称向上→拱心锁砖」顺序点选发璇步骤';
  for (const b of archBricks) b.visible = false;
  archRefreshUI();
}
function archRefreshUI() {
  const boxEl = $('gjArch');
  if (!boxEl) return;
  const s = archSort;
  boxEl.querySelectorAll('.sort-step').forEach((b) => {
    const idx = ARCH_ORDER.findIndex((x) => String(x.i) === b.dataset.key);
    b.classList.toggle('done', idx < s.progress);
  });
  const msgEl = boxEl.querySelector('.sort-msg');
  if (msgEl) {
    msgEl.textContent = s.msg;
    msgEl.className = 'sort-msg' + (s.lastWrong !== null ? ' bad' : (s.progress > 0 ? ' good' : ''));
  }
  const cnt = boxEl.querySelector('.sort-head b');
  if (cnt) cnt.textContent = `${s.progress}/${ARCH_ORDER.length}`;
}
function buildArchBox() {
  const wrap = el('div', 'gj-sort');
  wrap.id = 'gjArch';
  wrap.appendChild(el('div', 'sort-head', `拱券发璇顺序练习 <b>${archSort.progress}/${ARCH_ORDER.length}</b>`));
  const steps = el('div', 'sort-steps');
  // 确定性乱序展示（点选仍按真源顺序判定）
  let seed = 20261124;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const order = ARCH_ORDER.map((a, pos) => ({ ...a, pos }));
  for (let i = order.length - 1; i > 0; i--) {
    const jx = Math.floor(rnd() * (i + 1));
    [order[i], order[jx]] = [order[jx], order[i]];
  }
  if (order[0].pos === 0) [order[0], order[1]] = [order[1], order[0]];
  for (const a of order) {
    const b = el('button', 'sort-step', a.name.replace(/^\d+\s/, ''));
    b.type = 'button';
    b.dataset.key = String(a.i);
    b.addEventListener('click', () => {
      const isNext = archSort.progress === a.pos;
      archPick(a.pos);
      if (!isNext) {
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
      }
    });
    steps.appendChild(b);
  }
  wrap.appendChild(steps);
  wrap.appendChild(el('div', 'sort-msg' + (archSort.lastWrong !== null ? ' bad' : ''), archSort.msg));
  return wrap;
}

/* ============================== 施工状态与砌筑动画 ============================== */

const state = {
  wallMode: 'full',       // full=整墙展示 / build=逐砖砌筑
  builtCount: 0,          // build 模式已砌砖数
  lined: true,            // 挂线状态：true 挂线 / false 不挂线 / null 未选
  devMm: 0,               // 垂直度偏差累积 mm
  alarm: null,
  seq: null,              // 砌筑动画 {stage, t, brick, target}
  builtCourse() {
    let maxC = -1;
    for (const b of brickPool) if (b.visible && b.userData.built) maxC = Math.max(maxC, b.userData.course ?? 0);
    return maxC + 1;
  },
};

function setAlarm(msg) {
  state.alarm = msg;
  toast('⚠ ' + msg, 'warn', 4200);
}
function clearAlarm() {
  state.alarm = null;
}

/* 砌筑五工序：铲浆 → 铺浆 → 放砖 → 敲实 → 勾缝 */
const SEQ_STAGES = ['scoop', 'spread', 'place', 'tap', 'point'];
const SEQ_DUR = 0.52;
function buildOne() {
  if (state.seq) return false;
  if (state.wallMode !== 'build') enterBuildMode();
  const idx = state.builtCount;
  if (idx >= state.brickCount) { toast('本段演示墙已砌完（6 皮），点「重置」再来一遍', 'warn'); return false; }
  const b = brickPool[idx];
  state.seq = { stage: 'scoop', t: 0, brick: b, from: b.position.clone(), placed: false };
  toast(`砌筑第 ${b.userData.course + 1} 皮：铲浆 → 铺浆 → 放砖 → 敲实 → 勾缝`, 'ok', 3000);
  return true;
}
function enterBuildMode() {
  state.wallMode = 'build';
  state.builtCount = Math.floor(state.brickCount / 3); // 预砌 1/3 作示范基础
  for (let i = 0; i < state.brickCount; i++) {
    const b = brickPool[i];
    b.userData.built = i < state.builtCount;
    b.visible = b.userData.built;
  }
  rebuildGauges();
}
function stepSeq(dt) {
  const s = state.seq;
  if (!s) return;
  s.t += dt;
  const k = THREE.MathUtils.clamp(s.t / SEQ_DUR, 0, 1);
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const b = s.brick;
  if (s.stage === 'scoop') {
    // 大铲飞向灰斗上方，砂浆球贴铲
    const home = new THREE.Vector3(-13.3, 1.25, 3.2);
    trowelGroup.position.lerpVectors(s.from, home, e);
    mortarBall.visible = k > 0.35;
    mortarBall.position.set(0, 0.16, 0);
  } else if (s.stage === 'spread') {
    // 大铲移到砌筑位上方，砂浆条生长
    const tgt = new THREE.Vector3(b.position.x, b.position.y + 0.55, b.position.z + 0.3);
    trowelGroup.position.lerpVectors(s.from, tgt, e);
    mortarBall.visible = true;
    const j = P.joint * U;
    mortarStrip.visible = true;
    mortarStrip.position.set(b.position.x, b.position.y - BRICK_H / 2 - j / 2 + 0.045, b.position.z + (b.scale.z - 1.3) / 2 + 0.05);
    mortarStrip.scale.set(Math.max(0.01, b.scale.x) * e, 0.07, 1.25);
  } else if (s.stage === 'place') {
    // 砖从上方落位
    mortarBall.visible = false;
    b.visible = true;
    const y0 = s.from.y + 2.6, y1 = s.from.y;
    b.position.y = y0 + (y1 - y0) * e;
  } else if (s.stage === 'tap') {
    // 敲实：下沉 + 微摆
    const sink = Math.sin(k * Math.PI * 3) * 0.008 * (1 - k);
    b.position.y = s.from.y - 0.012 * e + sink;
    b.rotation.z = sink * 2.4;
    trowelGroup.position.set(b.position.x + 0.4, b.position.y + 0.5, b.position.z + 0.6);
  } else if (s.stage === 'point') {
    // 勾缝：勾缝条沿水平缝扫过
    b.position.y = s.from.y - 0.012;
    b.rotation.z = 0;
    trowelGroup.visible = true;
    pointingTool.visible = true;
    const sweep = -b.scale.x / 2 + b.scale.x * e;
    pointingTool.position.set(b.position.x + sweep, b.position.y - BRICK_H / 2 + 0.02, b.position.z + b.scale.z / 2 + 0.02);
    trowelGroup.position.set(b.position.x + 0.5, b.position.y + 0.45, b.position.z + 0.8);
  }
  if (k >= 1) {
    advanceSeq();
  }
}
function advanceSeq() {
  const s = state.seq;
  if (!s) return;
  const next = SEQ_STAGES.indexOf(s.stage) + 1;
  if (s.stage === 'tap') {
    // 敲实完成：砖定位、判偏差
    s.brick.position.copy(s.from);
    s.brick.rotation.z = 0;
    state.builtCount += 1;
    s.brick.userData.built = true;
    syncCoreHeight();
    if (state.lined === false) {
      state.devMm += 2;
      refreshDeviation();
      if (state.devMm > 5 && state.devMm - 2 <= 5) setAlarm(`垂直度偏差 ${state.devMm}mm 已超允许值 5mm——不挂线砌筑的后果`);
      else if (state.lined === false) toast(`未挂线：垂直度偏差累积到 ${state.devMm}mm`, 'warn', 2400);
    } else {
      state.devMm = Math.max(0, state.devMm - 0); // 挂线不累积
    }
  }
  if (next >= SEQ_STAGES.length) {
    // 收尾：道具归位
    trowelGroup.visible = true;
    trowelGroup.position.set(-12.1, 0.02, 3.4);
    trowelGroup.rotation.set(0, 0.5, 0);
    mortarBall.visible = false;
    mortarStrip.visible = false;
    pointingTool.visible = false;
    state.seq = null;
    rebuildGauges();
  } else {
    s.stage = SEQ_STAGES[next];
    s.t = 0;
    s.from = s.brick.position.clone();
  }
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
  front: { pos: [0.5, 4.8, 21], tgt: [0, 2.0, 0.8] },
  side: { pos: [17, 5, 11], tgt: [1, 1.9, 0] },
  left: { pos: [-19, 4.2, 7], tgt: [-6, 1.8, 0] },
  right: { pos: [19, 4.2, 7], tgt: [6, 1.8, 0] },
  top: { pos: [1.5, 16.5, 7.5], tgt: [0, 0.4, 0.4] },
  near: { pos: [3.2, 2.6, 7.2], tgt: [-1, 1.5, 1.2] },
  far: { pos: [7, 9.5, 33], tgt: [0, 2, 0] },
  'bond-near': { pos: [2.6, 2.9, 5.6], tgt: [0.4, 1.8, 1.1] },
  'gauge-near': { pos: [-11.4, 2.2, 4.6], tgt: [-8.6, 1.5, 0.4] },
  'tool-near': { pos: [-10.6, 2.0, 6.6], tgt: [-13.2, 0.3, 3.3] },
  'opening-near': { pos: [3.2, 3.6, 8.2], tgt: [0, 2.6, 0.6] },
  'arch-near': { pos: [3.0, 7.0, 6.8], tgt: [0, 5.9, 0] },
  'plumb-near': { pos: [-4.5, 2.3, 6.4], tgt: [-1, 2.2, 1.2] },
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
  const wrap = el('div', 'gj-chips');
  const btns = [];
  for (const [key, label] of items) {
    const b = el('button', 'gj-chip' + (key === current ? ' on' : ''), label);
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
    v.copy(d._anchor);
    if (key === 'brick') v.set(brickAnchorX(), wallHeightU() - 0.6, 1.4);
    if (key === 'zhunxian') v.set(-4, lineMesh && lineMesh.visible ? lineMesh.position.y : 2.4, 1.4);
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
function brickAnchorX() {
  for (const b of brickPool) if (b.visible) return b.position.x;
  return 0;
}

/* ============================== 随堂检测（6 题） ============================== */

const QUESTIONS = [
  { q: '窗洞口两侧排砖用的「七分头」是什么？', opts: ['七成新的旧砖', '长度约为整顺砖 3/4 的砍砖，用来找活对缝', '一种砂浆配比', '第七皮砖'], correct: 1, why: '七分头是把顺砖砍成约 3/4 长（约 180mm）的找活砖：洞口边排砖凑不上整砖时用它补位，保证洞边竖缝对齐、上下皮错缝——本页洞口两侧可见（深色砍砖）。' },
  { q: '墙身开洞口后，洞口上方荷载如何传递？', opts: ['洞口上方没有荷载', '由洞口过梁（钢筋砖过梁或拱券）承担并传到两侧窗间墙', '由窗框承担', '荷载会自动消失'], correct: 1, why: '洞口削弱了墙体：上方砖重与楼面荷载由过梁承担、传给两侧窗间墙——过梁是洞口墙的关键受力构件（本页两种过梁形式可切换对比）。' },
  { q: '钢筋砖过梁中钢筋应放在什么位置？', opts: ['过梁顶部', '过梁底部砂浆层内', '墙两侧', '随便放'], correct: 1, why: '过梁受力是下缘受拉：钢筋放在洞口顶部第一皮砖下的砂浆层内（本页 3D 银色钢筋可见），承受拉力——放顶部起不到抗拉作用。' },
  { q: '拱券发璇必须用奇数块拱砖、对称砌筑，原因是？', opts: ['省砖', '两侧对称受力均衡，拱心锁砖最后合龙才能成拱', '好看', '规范硬性数字要求无道理'], correct: 1, why: '奇数块保证有正中一块锁砖：两侧对称逐块向上、最后打拱心锁砖，拱内产生挤压受力成拱——先放锁砖或单侧推进都会受力失衡（第 5 章排序练习）。' },
  { q: '发璇前为什么必须先支模（胎模）？', opts: ['为了好看', '拱砖砌筑时砂浆未硬化没有承载力，由胎模临时承托到合龙', '省砂浆', '规范没有要求'], correct: 1, why: '拱砖一块块往上砌，砂浆还没强度，整拱重量靠胎模托住；锁砖打紧、砂浆达到强度后才可拆模——本页 3D 中半圆环就是胎模轮廓。' },
  { q: '清水墙窗间墙的最后一道面层工序是？', opts: ['抹水泥砂浆', '勾缝', '刷涂料', '贴瓷砖'], correct: 1, why: '清水墙不抹灰，靠勾缝防水美观：砌完抠缝 2~3mm 深、清墙面后勾缝——窗间墙是清水墙观感重点部位（沿用标准「清水墙勾缝」要求，情境为本页窗间墙）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '组砌、皮数杆、灰缝、挂线的要点都掌握了。' : '回看第 2/4/6 章，重点复习组砌型式与质量检查。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}

/* 质量检查评价卡 */
function showEval(kind, rows, note) {
  let bx = $('gjEval');
  if (!bx) { bx = el('div', 'gj-eval'); bx.id = 'gjEval'; els.lcData.prepend(bx); }
  bx.innerHTML = `<div class="ev-title">质量检查 · ${kind}</div>` +
    rows.map(([k, v, bad]) => `<div class="ev-row"><span>${k}</span><b class="${bad ? 'ev-bad' : 'ev-good'}">${v}</b></div>`).join('') +
    `<div class="ev-note">${note}</div>`;
}

/* ============================== 重置 ============================== */

function resetAll() {
  clearAlarm();
  P.bond = 'yishunyiding';
  P.joint = 10;
  state.wallMode = 'full';
  state.builtCount = 0;
  state.lined = true;
  state.devMm = 0;
  state.seq = null;
  trowelGroup.visible = true;
  trowelGroup.position.set(-12.1, 0.02, 3.4);
  trowelGroup.rotation.set(0, 0.5, 0);
  mortarBall.visible = false;
  mortarStrip.visible = false;
  pointingTool.visible = false;
  ruleMesh.position.set(10.4, 2.15, 2.6);
  ruleMesh.rotation.set(0, -0.22, 0);
  P.lintelMode = 'arch';
  archReset();
  applyLintelMode();
  rebuildWall(false);
  setLinedVisual(true);
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：墙体/挂线/工位全部复位', 'ok');
}

/* ============================== 章节（7 章） ============================== */

CHAPTERS.push({
  title: '洞口墙与窗间墙总体',
  cam: { pos: [7, 7.5, 20], tgt: [0, 2.4, 0] },
  lesson: `<p>窗洞口墙段（清水墙情境）：<b>窗间墙</b>（洞口两侧墙体）承载洞口上方传来的荷载，<b>洞口过梁</b>（钢筋砖过梁或拱券）跨越洞口传力。本沙盘：360mm 宽窗洞自第 3 皮起开洞、洞边排砖用<b>七分头</b>找活。</p>
<p>点击部件看名称与功能；「模型标签」一键标注。右侧调组砌形式与灰缝，看洞口排砖跟着重排。</p>
<p class="hl">窗间墙是清水墙的观感重点：排砖讲究、灰缝均匀、勾缝到位。</p>`,
  mount(c) {
    c.appendChild(mkHint('俯视沙盘：中间洞口、两侧窗间墙；洞上方是过梁区（第 3~4 章专讲）'));
    c.appendChild(mkBtn('看洞口特写', () => { flyTo(VIEW_CAMS['opening-near'].pos, VIEW_CAMS['opening-near'].tgt); }));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
  },
  hud(box) {
    const c = hudCard([
      ['洞口宽度', 'ow', '360 mm'],
      ['开洞起始', 'oc', '第 3 皮'],
      ['过梁形式', 'lf', P.lintelMode === 'arch' ? '拱券发璇' : '钢筋砖过梁'],
      ['组砌形式', 'bd', BONDS[P.bond]],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lf.textContent = P.lintelMode === 'arch' ? '拱券发璇' : '钢筋砖过梁';
    c.bd.textContent = BONDS[P.bond];
  },
});

CHAPTERS.push({
  title: '洞口排砖与七分头',
  cam: { pos: [-3.5, 3.0, 7.5], tgt: [-1, 1.8, 1.2] },
  lesson: `<p>洞口排砖原则（标准「排砖撂底」要求）：洞口两边竖缝对齐、上下皮错缝搭接，凑不上整砖用<b>七分头</b>（约 3/4 顺砖长的砍砖）找活：</p>
<ul><li>排砖先排洞口两边——「找活」定下砍砖尺寸再开砌</li>
<li>洞边上下皮竖缝错开至少 1/4 砖长，不允许通缝</li>
<li>本页洞口两侧<b>深色砍砖</b>就是七分头——切换组砌形式与灰缝，看洞边排砖自动重排</li></ul>
<p><span class="hl">调灰缝滑块（8~12mm）：洞边七分头尺寸跟着变——这就是「先排砖后开砌」的道理。</span></p>`,
  enter() { rebuildWall(state.wallMode === 'build'); },
  mount(c) {
    const chips = mkChips(Object.entries(BONDS), P.bond, (k) => setBond(k));
    c.appendChild(chips);
    c.appendChild(mkSlider({ label: '灰缝厚度', min: 8, max: 12, step: 1, value: P.joint, unit: ' mm', onInput: (v) => setJoint(v) }));
    c.appendChild(mkHint('盯着洞口两侧：换组砌或调灰缝，七分头位置与尺寸实时重排（深色砖）'));
  },
  hud(box) {
    const c = hudCard([
      ['组砌形式', 'bd', BONDS[P.bond]],
      ['灰缝厚度', 'jt', `${P.joint} mm（8~12）`],
      ['洞边找活', 'qf', '七分头'],
      ['错缝搭接', 'cc', '≥1/4 砖长'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.bd.textContent = BONDS[P.bond];
    c.jt.innerHTML = `${P.joint} mm${P.joint < 8 || P.joint > 12 ? ' <span class="ev-bad">超差</span>' : ''}`;
  },
});

CHAPTERS.push({
  title: '钢筋砖过梁',
  cam: { pos: [2.4, 6.2, 8.4], tgt: [0, 4.6, 0.4] },
  lesson: `<p><b>钢筋砖过梁</b>：洞口顶部第一皮砖下埋通长钢筋（本页银色两根），上砌 4~6 皮砖形成抗弯过梁：</p>
<ul><li>钢筋放在<b>过梁底部砂浆层</b>内——下缘受拉，钢筋抗拉</li>
<li>适用于<b>小跨度洞口</b>（≤1.5m）</li>
<li>底部第一皮砖用 M10 砂浆满铺，钢筋搭接长度按规范</li></ul>
<p><span class="hl">点「切换到钢筋砖过梁」：拱券换成平砌砖带+钢筋——两种过梁形式直接对比。</span></p>`,
  enter() { setLintelMode('steel'); },
  leave() { setLintelMode('arch'); },
  mount(c) {
    c.appendChild(mkBtn('⇄ 切换：拱券发璇形式对比', () => setLintelMode(P.lintelMode === 'arch' ? 'steel' : 'arch')));
    c.appendChild(mkHint('注意看钢筋位置在过梁底部——受拉在下缘；跨度大时这种形式就不够了'));
  },
  hud(box) {
    const c = hudCard([
      ['过梁形式', 'lf', P.lintelMode === 'steel' ? '钢筋砖过梁' : '拱券发璇'],
      ['钢筋位置', 'rp', '底部砂浆层'],
      ['适用跨度', 'sp', '≤1.5 m'],
      ['受力特征', 'fc', '下缘受拉'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.lf.textContent = P.lintelMode === 'steel' ? '钢筋砖过梁' : '拱券发璇';
  },
});

CHAPTERS.push({
  title: '拱券发璇原理',
  cam: { pos: [2.8, 7.4, 7.6], tgt: [0, 5.6, 0] },
  lesson: `<p><b>拱券发璇</b>：洞口上方用拱砖砌成弧形拱，竖向荷载沿弧面传到两侧窗间墙——跨中大、用料省：</p>
<ul><li><b>先支模（胎模）</b>：砂浆未硬化前拱砖没有承载力，整拱重量由半圆胎模托住</li>
<li><b>奇数块拱砖对称砌</b>：两侧拱脚起、对称向上，最后<b>拱心锁砖</b>合龙——本券 7 块</li>
<li>锁砖打紧后拱内产生挤压，砂浆达到强度才可拆模</li></ul>
<p><span class="hl">看 3D：半圆环=胎模轮廓；7 块拱砖此刻已收起——第 5 章按顺序把它们一块块砌回去。</span></p>`,
  enter() { setLintelMode('arch'); archReset(); },
  mount(c) {
    c.appendChild(mkBtn('看拱券特写', () => { flyTo(VIEW_CAMS['arch-near'].pos, VIEW_CAMS['arch-near'].tgt); }));
    c.appendChild(mkHint('拱脚坐两侧窗间墙上——没有拱脚，发璇无从谈起'));
  },
  hud(box) {
    const c = hudCard([
      ['过梁形式', 'lf', '拱券发璇'],
      ['拱砖块数', 'an', '7 块（奇数）'],
      ['砌筑顺序', 'ao', '对称向上'],
      ['合龙件', 'lk', '拱心锁砖'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '拱券发璇排序练习（核心）',
  cam: { pos: [2.8, 7.4, 7.6], tgt: [0, 5.6, 0] },
  lesson: `<p>发璇七步（对称顺序）：<b>① 左拱脚 → ② 右拱脚 → ③④ 左右第二块 → ⑤⑥ 左右第三块 → ⑦ 拱心锁砖</b>：</p>
<ul><li>两侧对称逐块向上，落差不超过一块——偏载会压歪胎模</li>
<li><b>拱心锁砖最后打</b>：两侧都砌到只剩拱心时合龙，挤压成拱</li>
<li><span class="hl">排序练习</span>：七块已打乱，按正确顺序点选，错序即时拦截并给原因。</li></ul>`,
  enter() { setLintelMode('arch'); archReset(); archRefreshUI(); },
  mount(c) {
    c.appendChild(buildArchBox());
    c.appendChild(mkBtn('↺ 重排练习', () => archReset()));
    c.appendChild(mkHint('先试试点「拱心锁砖」看拦截效果——两侧没砌到合龙位，锁砖打不进去'));
  },
  hud(box) {
    const c = hudCard([
      ['发璇进度', 'pg', `${archSort.progress}/7`],
      ['当前步骤', 'nx', ARCH_ORDER[archSort.progress] ? ARCH_ORDER[archSort.progress].name : '已完成'],
      ['对称原则', 'dp', '两侧落差≤1块'],
      ['合龙', 'lk', archSort.done ? '<span class="ev-good">锁砖已打</span>' : '待合龙'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.pg.textContent = `${archSort.progress}/7`;
    c.nx.textContent = ARCH_ORDER[archSort.progress] ? ARCH_ORDER[archSort.progress].name : '已完成';
    c.lk.innerHTML = archSort.done ? '<span class="ev-good">锁砖已打</span>' : '待合龙';
  },
});

CHAPTERS.push({
  title: '砌筑实训与质量检查（清水墙）',
  cam: { pos: [-3.5, 3.0, 7.5], tgt: [-1, 1.8, 1.2] },
  lesson: `<p>窗间墙砌筑五工序：<b>铲浆 → 铺浆 → 放砖 → 敲实 → 勾缝</b>（点「砌一皮砖」逐皮动画）；清水墙砌完抠缝 2~3mm、清墙后勾缝。</p>
<ul><li><b>挂线是生命线</b>：不挂线砌，垂直度偏差逐皮累积</li>
<li>质量三查：靠尺垂直度（≤5mm）/ 塞尺灰缝（8~12mm）/ 百格网饱满度（≥80%）</li>
<li>先走「不挂线」分支，再到质量检查看垂直度现原形</li></ul>
<p><span class="hl">分支演练：挂线 vs 不挂线直接砌，偏差距可视化。</span></p>`,
  mount(c) {
    c.appendChild(mkWideBtn('🧱 砌一皮砖（五工序动画）', () => buildOne(), true));
    const cap = el('div', 'gj-step-cap', '分支：先「盘角挂线」规范流程，或故意「不挂线直接砌」看偏差累积。');
    cap.id = 'gjPlumbCap';
    const steps = el('div', 'gj-steps');
    steps.id = 'gjPlumbSteps';
    const mk = (label, key) => {
      const b = el('button', 'gj-step', label);
      b.type = 'button';
      b.dataset.act = key;
      b.addEventListener('click', () => branchAction(key, b));
      steps.appendChild(b);
      return b;
    };
    steps.append(mk('① 基层检查', 'check'), mk('② 盘角', 'corner'), mk('✓ 挂线砌筑', 'hang-line'), mk('✗ 不挂线直接砌', 'skip-line'));
    c.append(cap, steps);
    c.appendChild(mkWideBtn('📐 靠尺检测垂直度', () => checkPlumb()));
    c.appendChild(mkWideBtn('📏 塞尺检测灰缝厚度', () => checkJoint()));
    c.appendChild(mkWideBtn('🧮 百格网检测砂浆饱满度', () => checkFullness()));
    c.appendChild(mkHint('三项检查出评价卡；走「不挂线」分支后垂直度一查现原形'));
  },
  enter() {
    rebuildWall(state.wallMode === 'build');
  },
  hud(box) {
    const c = hudCard([
      ['垂直度偏差', 'dv', '—'],
      ['灰缝厚度', 'jt', `${P.joint} mm`],
      ['挂线状态', 'ln', state.lined ? '挂线' : '未挂线'],
      ['组砌形式', 'bd', BONDS[P.bond]],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    const bad = state.devMm > 5;
    c.dv.innerHTML = `${state.devMm.toFixed(1)} mm${bad ? ' <span class="ev-bad">超差</span>' : ''}`;
    c.jt.innerHTML = `${P.joint} mm${P.joint < 8 || P.joint > 12 ? ' <span class="ev-bad">超差</span>' : ''}`;
    c.ln.innerHTML = state.lined ? '<span class="ev-good">挂线</span>' : '<span class="ev-bad">未挂线</span>';
    c.bd.textContent = BONDS[P.bond];
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [7, 7.5, 20], tgt: [0, 2.4, 0] },
  lesson: `<p>砌筑工安全十条（对应标准「安全生产和环境保护知识」）：</p>
<div class="gj-safe">
<div>进场戴好安全帽，高处作业系安全带</div>
<div>脚手架上堆料均匀、不超荷载，不坐靠护栏</div>
<div>严禁站在墙顶上砌筑、刮缝或检查</div>
<div>发璇作业胎模未稳前禁止上人</div>
<div>拱券合龙、砂浆达强度后才可拆胎模</div>
<div>砍砖应面向墙面，防止碎砖伤人</div>
<div>砖浇水湿润，干砖上墙禁止</div>
<div>砂浆落地灰及时清理回收</div>
<div>雨天遮盖砌体，防止砂浆冲失</div>
<div>发现脚手架不稳立即报告，禁止冒险作业</div>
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

/* 分支动作（ch4 盘角挂线） */
function branchAction(key, btn) {
  const cap = $('gjPlumbCap');
  const order = ['check', 'corner'];
  if (order.includes(key)) {
    if (key === 'check' && btn && !btn.classList.contains('done')) {
      btn.classList.add('done');
      if (cap) cap.textContent = '基层检查完成：垫层标高复核通过。下一步「盘角」。';
    }
    if (key === 'corner') {
      const chk = document.querySelector('#gjPlumbSteps [data-act="check"]');
      if (!chk || !chk.classList.contains('done')) { toast('先完成「基层检查」', 'warn'); return; }
      if (!btn.classList.contains('done')) {
        btn.classList.add('done');
        if (cap) cap.textContent = '盘角完成：两端角部砖已立好标高基准。现在选择「挂线」或「不挂线直接砌」。';
      }
    }
    return;
  }
  if (key === 'hang-line') {
    const cn = document.querySelector('#gjPlumbSteps [data-act="corner"]');
    if (!cn || !cn.classList.contains('done')) { toast('先「盘角」再挂线', 'warn'); return; }
    state.lined = true;
    setLinedVisual(true);
    state.devMm = 0;
    refreshDeviation();
    clearAlarm();
    if (cap) cap.innerHTML = '<b style="color:#3fa96f">准线已张紧、线锤校核垂直。</b>点「砌一皮砖」按线砌筑。';
    return;
  }
  if (key === 'skip-line') {
    const cn = document.querySelector('#gjPlumbSteps [data-act="corner"]');
    if (!cn || !cn.classList.contains('done')) { toast('先「盘角」再试错误分支', 'warn'); return; }
    state.lined = false;
    setLinedVisual(false);
    toast('⚠ 未挂线直接砌筑——每砌一皮偏差累积 2mm', 'warn', 3800);
    if (cap) cap.innerHTML = '<b style="color:#c96b62">错误示范开始：不挂线砌筑。</b>连续点「砌一皮砖」，看垂直度偏差累积。';
    return;
  }
  if (key === 'lay') {
    if (state.lined === null) { toast('先选「挂线」或「不挂线直接砌」', 'warn'); return; }
    buildOne();
  }
}

/* 质量检查动作（ch6） */
let ruleTimer = null;
function ruleToWall() {
  if (STILL) return;
  ruleMesh.position.set(-1, 2.15, 1.62);
  ruleMesh.rotation.set(0, 0, 0);
  clearTimeout(ruleTimer);
  ruleTimer = setTimeout(() => {
    ruleMesh.position.set(10.4, 2.15, 2.6);
    ruleMesh.rotation.set(0, -0.22, 0);
  }, 4200);
}
function checkPlumb() {
  ruleToWall();
  const dev = state.devMm;
  const bad = dev > 5;
  showEval('靠尺检测垂直度', [
    ['实测偏差', `${dev.toFixed(1)} mm`, bad],
    ['允许偏差（每层）', '≤ 5 mm', false],
    ['结论', bad ? '超差，拆返重砌' : '合格', bad],
  ], bad ? '不挂线砌筑的墙连 5mm 都保不住——垂直度必须靠挂线控制。' : '挂线＋三皮一吊、五皮一靠，垂直度稳稳合格。');
  toast(bad ? `垂直度 ${dev.toFixed(1)}mm 超差（>5mm）` : `垂直度 ${dev.toFixed(1)}mm 合格`, bad ? 'warn' : 'ok');
}
function checkJoint() {
  const j = P.joint;
  const bad = j < 8 || j > 12;
  showEval('塞尺检测灰缝厚度', [
    ['设定灰缝', `${j} mm`, bad],
    ['允许范围', '8 ~ 12 mm', false],
    ['结论', bad ? '超差，调整砂浆稠度与铺浆手法' : '合格', bad],
  ], '皮数杆刻度就是灰缝厚度的直观标尺——调厚 1mm，6 皮墙总高就多 6mm。');
  toast(bad ? `灰缝 ${j}mm 超出 8~12mm 允许范围` : `灰缝 ${j}mm 合格`, bad ? 'warn' : 'ok');
}
function checkFullness() {
  const full = state.lined === false ? 76 : 95;
  const bad = full < 80;
  showEval('百格网检测砂浆饱满度', [
    ['水平灰缝饱满度', `${full} %`, bad],
    ['合格线', '≥ 80 %', false],
    ['结论', bad ? '不合格，挤揉不到位' : '合格', bad],
  ], '敲实挤揉是饱满度的关键：砖落位后轻敲挤出砂浆，灰缝才饱满。');
}

/* 参数联动：组砌形式 / 灰缝厚度 */
function setBond(key) {
  if (!BONDS[key]) return;
  P.bond = key;
  rebuildWall(state.wallMode === 'build');
  toast(`组砌形式切换：${BONDS[key]}（墙面实时重排）`, 'ok');
}
function setJoint(mm) {
  P.joint = mm;
  rebuildWall(state.wallMode === 'build');
  if (mm < 8 || mm > 12) setAlarm(`灰缝厚度 ${mm}mm 超差：规范允许 8~12mm`);
  else { clearAlarm(); toast(`灰缝厚度 ${mm}mm：皮数杆刻度与墙体已重排`, 'ok'); }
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
    const key = 'edulab-gjmaso-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'bond-near', 'gauge-near', 'tool-near', 'plumb-near', 'opening-near', 'arch-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 1) { state.wallMode = 'full'; rebuildWall(false); }                 // 排砖章：整墙（洞口裁剪）展示
    if (i === 5) { // 砌筑与质量章：预砌 2/3 展示工序感
      state.wallMode = 'build';
      state.builtCount = Math.floor(state.brickCount * 0.62);
      for (let k = 0; k < state.brickCount; k++) {
        brickPool[k].userData.built = k < state.builtCount;
        brickPool[k].visible = brickPool[k].userData.built;
      }
    }
    gotoChapter(i, true);
    // 拱砖预置必须在 gotoChapter 之后：ch4/ch5 的 enter() 含 archReset()，先置会被清空
    if (i === 3) { setLintelMode('arch'); archReset(); for (let k = 0; k < 5; k++) archBricks[ARCH_ORDER[k].i].visible = true; } // 发璇原理章：5 块已砌态
    if (i === 4) { setLintelMode('arch'); archReset(); for (let k = 0; k < 3; k++) archBricks[ARCH_ORDER[k].i].visible = true; } // 排序章：3 块进行态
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
  camera.lookAt(controls.target);
  controls.update();
  window.__gjStill = true;
}

/* ============================== 主循环 ============================== */

const clock = new THREE.Clock();
let hudTimer = 0;
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepSeq(dt);
  stepLabels();
  hudTimer += dt;
  if (hudTimer > 0.2) { hudTimer = 0; hudRefresh(); }
  renderer.render(scene, camera);
}

function onResize() {
  const w = els.stage.clientWidth, h = els.stage.clientHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* ============================== 调试 API（冒烟/截图与页面同代码路径） ============================== */

window.__gjMasonryOpenings = {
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
  setBond,
  setJoint,
  buildOne,
  branchAction,
  setLintelMode,
  archReset,
  archPick,
  archOrder: () => ARCH_ORDER,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      bond: P.bond,
      joint: P.joint,
      brickCount: state.brickCount,
      builtCount: state.builtCount,
      wallMode: state.wallMode,
      lined: state.lined,
      devMm: +state.devMm.toFixed(1),
      wallHmm: Math.round(wallHeightU() * 100),
      alarm: state.alarm,
      seqStage: state.seq ? state.seq.stage : null,
      lintelMode: P.lintelMode,
      archProgress: archSort.progress,
      archDone: archSort.done,
      archMsg: archSort.msg,
      archVisible: archBricks.filter((b) => b.visible).length,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

/* ============================== 启动 ============================== */

function boot() {
  initRenderer();
  buildEnv();
  onResize(); // 启动时先按舞台真实尺寸同步画布与相机比例（防默认 300×150 拉伸失真）
  floorBuild();
  bedBuild();
  coreBuild();
  brickPoolBuild();
  gaugeBuild();
  lineBuild();
  toolBuild();
  mortarStripBuild();
  ruleBuild();
  archBuild();
  bindParts(machine);
  scene.add(machine);
  rebuildWall(false);
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjMasonryOpenings.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-masonry-openings] boot failed:', err);
}
window.addEventListener('resize', onResize);
