/* EduLab · 工匠学院 lab-gj-ev-battery.js — 新能源动力电池包三维互动实训（汽车维修工方向·新能源汽车）
   three.js r170 程序化建模，无外部资产与模型文件；本版在 AT 版骨架上整编（GJ-06 批）。
   培训依据：《汽车维修工国家职业技能标准》（2018 年版）职业编码 4-12-01-01（人社部＋交通运输部颁布）。
     依据引用口径：仅标注标准名与编码，不虚构条目号；新能源汽车检修属汽车维修工职业
     电动化方向，术语（电芯/模组/电池包/BMS 电池管理系统/SOC 荷电状态/充电倍率/
     液冷板/高压继电器/母排/热失控/绝缘电阻）与通用新能源汽车教材一致。
   教学核心：动力电池包剖视（高压配电盒+电芯模组阵列+BMS 采样线+液冷板）+ 充放电动画
     （锂离子嵌入/脱出示意+SOC 读数联动）+ 充电倍率（0.5C/1C/2C）→ 充电时间与温升联动 +
     高倍率发热 ∝ I² 教学模型 → 热失控预警告警；故障分支：绝缘失效 → 高压告警（双向）。
   教学参数：容量 120Ah（包级）；倍率 0.5C/1C/2C → 满充 2h/1h/0.5h；
     发热 = 倍率²×k（教学压缩），散热 = 基础+温差比例；热失控预警阈值 65℃；
     绝缘电阻 正常>500Ω/V、失效<100Ω/V（教学简化分档）。
   截图协议：?still=1&shot=视角名或章节号，theme 可选 light|dark（共 7 基准 + 6 特写 + 7 章） */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 100 mm
const U = 0.01;

// 教学参数：充电倍率档位（C-Rate）与充放电工况（教学口径）
const RATES = [
  { key: '0.5C', rate: 0.5, hours: 2, label: '0.5C 慢充（60A · 2h）', desc: '交流慢充常用倍率：发热小、温升低，对电池寿命最友好' },
  { key: '1C', rate: 1.0, hours: 1, label: '1C 标准充电（120A · 1h）', desc: '直流标准快充：1 小时充满额定容量，发热与温升可控' },
  { key: '2C', rate: 2.0, hours: 0.5, label: '2C 大倍率快充（240A · 0.5h）', desc: '大倍率快充：发热∝I² 急剧增大，温升快，需强冷却支撑' },
];
const TEMP_WARN = 65;   // 热失控预警阈值 ℃
const TEMP_MAX = 100;   // 显示上限 ℃
const INSUL_OK = 500;   // 绝缘电阻合格线 Ω/V
const INSUL_BAD = 100;  // 绝缘失效线 Ω/V

const P = { rateIdx: 1, insulFail: false }; // 当前倍率档 / 绝缘失效注入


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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器缺少 WebGL2 支持，3D 电池包渲染不可用。<br>请改用较新版本的 Chrome / Edge / Safari 打开本页。</div>';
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
  scene.fog = new THREE.Fog(0x10161d, 52, 110);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(12, 15, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 90;
  controls.target.set(0, 1, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 26, 17);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -30; keyLight.shadow.camera.right = 30;
  keyLight.shadow.camera.top = 30; keyLight.shadow.camera.bottom = -30;
  keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 80;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xbcd4ea, 0.5);
  fill.position.set(-16, 12, -12);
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
  const win = new THREE.Mesh(new THREE.PlaneGeometry(28, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  win.position.set(16, 14, 20); win.lookAt(0, 0, 0);
  env.add(win);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
}

/* ============================== 材质工厂 ============================== */

const stdMat = (c, r = 0.7, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const CM = {
  frame: () => stdMat(0x39424b, 0.6, 0.4),           // 电池包框架（深灰铝型材）
  rubber: () => stdMat(0x23282d, 0.9, 0.02),         // 密封条
  cellBlue: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb6c4, roughness: 0.36, metalness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3 }), // 方形铝壳电芯
  cellTop: () => stdMat(0xc2c9cf, 0.4, 0.7),         // 电芯顶盖（极柱侧）
  tabPos: () => stdMat(0xb08d3e, 0.35, 0.78),        // 正极极柱（铜排）
  tabNeg: () => stdMat(0xa9b4ba, 0.4, 0.75),         // 负极极柱（镍排）
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),         // 模组端板/支架（亮铝）
  steelDark: () => stdMat(0x565e66, 0.45, 0.7),      // 深色金属件
  hvOrange: () => new THREE.MeshPhysicalMaterial({ color: 0xd97a2a, roughness: 0.5, metalness: 0.1, clearcoat: 0.3 }), // 高压线缆（EV 橙）
  pipe: () => stdMat(0x8d949b, 0.4, 0.7),            // 冷却水管接头
  coolant: () => new THREE.MeshPhysicalMaterial({ color: 0x64c8e8, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.55 }), // 冷却液
  plate: () => stdMat(0xa5adb4, 0.42, 0.72),         // 液冷板铝板
  panel: () => stdMat(0x2f5a3c, 0.55, 0.2),          // BMS 采样板（绿）
  chip: () => stdMat(0x1c2126, 0.5, 0.3),            // BMS 芯片黑
  relayCase: () => new THREE.MeshPhysicalMaterial({ color: 0x8a6a3a, roughness: 0.5, metalness: 0.25, clearcoat: 0.3 }), // 高压配电盒外壳
  busbar: () => stdMat(0xb08d3e, 0.35, 0.82),        // 高压母排（铜）
  ion: () => new THREE.MeshStandardMaterial({ color: 0x7ee0d0, emissive: 0x2a8a7a, emissiveIntensity: 1.6, roughness: 0.25 }), // 锂离子粒子
  ghostBlock: () => new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.6, metalness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  ghostHead: () => new THREE.MeshStandardMaterial({ color: 0xa8c0cc, roughness: 0.6, metalness: 0.04, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.1 }),
  blockEdge: () => stdMat(0x5f707c, 0.5, 0.35),
  rod: () => new THREE.MeshPhysicalMaterial({ color: 0xb8bec4, roughness: 0.34, metalness: 0.72, clearcoat: 0.5, clearcoatRoughness: 0.24 }),
  brass: () => stdMat(0xb08d3e, 0.35, 0.72),
  screenBezel: () => stdMat(0x242a30, 0.5, 0.4),     // 显示屏边框
  lampGlow: () => new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 }), // 继电器状态灯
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

/* 部件注册表（点选识别 + 标签，≥10） */
const PARTS = [
  { key: 'pack', name: '电池包壳体（剖视）', anchor: [0, 5.2, -1.6], desc: '铝合金包体 + 密封防护等级 IP67：包住全部高压部件；剖视开口可见模组阵列、液冷板与采样线束。' },
  { key: 'relay', name: '高压配电盒（正负主继电器+预充）', anchor: [-3.8, 3.0, 1.4], desc: '上电时预充继电器先闭合给母线电容预充电，防止主继电器直接闭合拉弧；正负主继电器受 BMS 控制通断高压。' },
  { key: 'busbar', name: '高压母排', anchor: [-2.6, 2.6, 0.4], desc: '铜排把配电盒高压分送到各模组汇流排——大电流路径，截面按载流量设计，绝缘失效在此最危险。' },
  { key: 'module', name: '电芯模组 ×8', anchor: [-0.7, 2.2, 1.2], desc: '两行四列共 8 个模组：端板夹紧电芯防鼓胀，模组内电芯经汇流排串并联组合成电池包总电压。' },
  { key: 'cell', name: '电芯单体', anchor: [0.4, 2.3, 0], desc: '方形铝壳电芯：充电时锂离子从正极脱出嵌入负极（石墨），放电反向——SOC 就是嵌入负极的锂量比例。' },
  { key: 'bms', name: 'BMS 采样板', anchor: [0, 3.45, 0.5], desc: '电池管理系统：采集每串电芯电压与模组温度、计算 SOC、控制继电器与均衡——电池包的「大脑」。' },
  { key: 'wire', name: '采样线束', anchor: [0, 3.1, -1.1], desc: '从每模组采样点到 BMS 板的电压/温度采样线——线束破损或接触不良会造成采样漂移与误告警。' },
  { key: 'cooling', name: '液冷板', anchor: [0, 1.45, 0], desc: '包底液冷板内流冷却液，带走电芯发热：倍率越高发热∝I²越大，液冷能力决定可持续充电倍率。' },
  { key: 'pipeIn', name: '冷却水管（进出）', anchor: [4.3, 1.5, 0.9], desc: '冷却液进出管路：进液/回液双管接整车热管理回路；漏水会导致绝缘下降与冷却失效双重风险。' },
  { key: 'screen', name: '参数显示屏', anchor: [-5.4, 3.8, 1.6], desc: '实时显示 SOC、电芯温度、充电倍率与绝缘状态：热失控预警与绝缘告警都在此屏与 HUD 同步提示。' },
];
const partByKey = {};
function bindParts(root) {
  for (const p of PARTS) {
    p.objs = [];
    root.traverse((o) => { if (o.name === 'part-' + p.key) p.objs.push(o); });
    partByKey[p.key] = p;
  }
}

/* ============================== 建模（动力电池包剖视） ============================== */

const machine = new THREE.Group();
let relayBox, bmsBoard, coolingPlate, screenMat, screenCanvas;
let ionDots = [];        // 锂离子粒子
let pumpRotor = null;    // 液冷泵叶轮（旋转示意）
const spinGroups = [];

function partGroup(parent, key) {
  const g = new THREE.Group();
  g.name = 'part-' + key;
  parent.add(g);
  return g;
}

function floorBuild() {
  const groundDisc = mesh(new THREE.CircleGeometry(44, 64), stdMat(0x2a333c, 0.95, 0.05), { r: [-Math.PI / 2, 0, 0], recv: true });
  const lines = [];
  for (let i = -4; i <= 4; i++) lines.push([box(0.04, 0.01, 16), i * 2.4, 0.02, 0]);
  scene.add(groundDisc, bakedMesh(lines, new THREE.MeshBasicMaterial({ color: 0x334049, transparent: true, opacity: 0.32 })));
  scene.add(mesh(box(13, 0.8, 6.4), stdMat(0x3c444c, 0.6, 0.35), { p: [0, 0.4, 0], cast: true, recv: true }));
}

/* 电池包壳体（剖视：底板+后壁+左右端壁实体，前壁+顶盖 ghost 半透明） */
function packBuild() {
  const g = partGroup(machine, 'pack');
  const parts = [];
  // 底板（液冷板下方承托）
  parts.push([box(9.2, 0.22, 4.4), 0, 1.14, 0]);
  // 后壁
  parts.push([box(9.2, 4.4, 0.16), 0, 3.5, -2.1]);
  // 左端壁（配电盒侧）
  parts.push([box(0.16, 4.4, 4.4), -4.5, 3.5, 0]);
  // 右端壁（出口侧，留水管孔视觉）
  parts.push([box(0.16, 4.4, 4.4), 4.5, 3.5, 0]);
  g.add(bakedMesh(parts, CM.frame()));
  // 前壁 + 顶盖 ghost（半透明剖视面）
  const front = mesh(box(9.2, 4.4, 0.12), CM.ghostBlock(), { p: [0, 3.5, 2.1] });
  front.name = 'part-pack';
  g.add(front);
  const top = mesh(box(9.2, 0.12, 4.4), CM.ghostHead(), { p: [0, 5.62, 0] });
  top.name = 'part-pack';
  g.add(top);
  // 密封条与包体棱边
  g.add(bakedMesh([
    [box(9.2, 0.08, 0.08), 0, 5.68, 2.12],
    [box(9.2, 0.08, 0.08), 0, 5.68, -2.12],
    [box(0.08, 0.08, 4.2), -4.52, 5.68, 0],
    [box(0.08, 0.08, 4.2), 4.52, 5.68, 0],
  ], CM.rubber()));
  machine.add(g);
}

/* 高压配电盒（左端：正/负主继电器+预充继电器+充电口） */
function relayBuild() {
  const g = partGroup(machine, 'relay');
  const bx = new THREE.Group();
  bx.position.set(-3.8, 2.9, 0);
  // 盒体（下半实体 + 上盖 ghost）
  bx.add(mesh(box(1.5, 2.0, 3.2), CM.relayCase(), { p: [0, -0.3, 0], cast: true }));
  const lid = mesh(box(1.5, 0.1, 3.2), CM.ghostHead(), { p: [0, 0.75, 0] });
  bx.add(lid);
  // 正/负主继电器（大圆柱）+ 预充继电器（小）
  bx.add(mesh(cyl(0.34, 0.34, 0.5, 20), CM.steelDark(), { p: [-0.35, 0.55, -0.9], cast: true }));
  bx.add(mesh(cyl(0.34, 0.34, 0.5, 20), CM.steelDark(), { p: [-0.35, 0.55, 0.9], cast: true }));
  bx.add(mesh(cyl(0.22, 0.22, 0.4, 16), CM.rod(), { p: [0.4, 0.5, 0], cast: true }));
  // 状态灯 ×3（预充/主正/主负）
  const lampDefs = [[-0.35, 0.9, -0.9], [-0.35, 0.9, 0.9], [0.4, 0.82, 0]];
  bx.add(bakedMesh(lampDefs.map(([x, y, z]) => [cyl(0.09, 0.09, 0.1, 12), x, y, z]), CM.lampGlow()));
  g.add(bx);
  relayBox = bx;
  // 充电口（左端壁外侧）+ 充电电缆（EV 橙）
  g.add(mesh(box(0.7, 0.9, 0.14), CM.screenBezel(), { p: [-4.62, 3.6, 0.6], r: [0, Math.PI / 2, 0], cast: true }));
  const cable = mesh(cyl(0.11, 0.11, 2.6, 12), CM.hvOrange(), { p: [-5.7, 2.2, 0.6], r: [Math.PI / 2.6, 0, Math.PI / 2.4], cast: true });
  g.add(cable);
  g.add(mesh(cyl(0.13, 0.13, 0.5, 12), CM.hvOrange(), { p: [-6.5, 1.4, 0.6], cast: true }));
  machine.add(g);
}

/* 电芯模组阵列（2 行 × 4 列）+ 高压母排 */
function moduleBuild() {
  const COLS = [-1.9, -0.75, 0.4, 1.55];
  const ROWS = [-1.12, 1.12];
  for (let r = 0; r < ROWS.length; r++) {
    for (let c = 0; c < COLS.length; c++) {
      const cx = COLS[c], cz = ROWS[r];
      const g = partGroup(machine, 'module');
      g.position.set(cx, 0, cz);
      // 模组底托 + 两端板
      g.add(bakedMesh([
        [box(1.0, 0.1, 0.92), 0, 1.5, 0],
        [box(0.07, 0.72, 0.92), -0.48, 1.9, 0],
        [box(0.07, 0.72, 0.92), 0.48, 1.9, 0],
      ], CM.steel()));
      // 电芯 ×3（方形铝壳，baked 合并）
      const cells = [];
      for (let k = 0; k < 3; k++) cells.push([box(0.8, 0.6, 0.24), 0, 1.88, (k - 1) * 0.28]);
      const cellMesh = bakedMesh(cells, CM.cellBlue());
      cellMesh.name = 'part-cell';
      g.add(cellMesh);
      // 电芯顶盖极柱（正铜/负镍交替 baked）
      const tabs = [];
      for (let k = 0; k < 3; k++) {
        const tz = (k - 1) * 0.28;
        tabs.push([cyl(0.05, 0.05, 0.08, 10), -0.22, 2.22, tz - 0.06]);
        tabs.push([cyl(0.05, 0.05, 0.08, 10), 0.22, 2.22, tz + 0.06]);
      }
      g.add(bakedMesh(tabs, CM.tabPos()));
      // 模组顶汇流排（铜排连接三电芯极柱）
      g.add(bakedMesh([
        [box(0.5, 0.03, 0.7), 0, 2.25, 0],
      ], CM.busbar()));
      // 模组 ghost 罩（可见电芯布局）
      const hood = mesh(box(1.02, 0.85, 0.98), CM.ghostBlock(), { p: [0, 1.95, 0] });
      hood.name = 'part-module';
      g.add(hood);
      machine.add(g);
    }
  }
  // 高压母排：配电盒 → 模组区总汇流排
  const bb = partGroup(machine, 'busbar');
  bb.add(bakedMesh([
    [box(1.4, 0.12, 0.2), -3.0, 2.6, 0.85, 0, 0, 0.35],
    [box(3.4, 0.12, 0.2), -1.3, 2.35, 0.85],
    [box(3.4, 0.12, 0.2), -1.3, 2.35, -0.85],
  ], CM.busbar()));
  machine.add(bb);
}

/* BMS 采样板 + 采样线束 */
function bmsBuild() {
  const g = partGroup(machine, 'bms');
  const bd = new THREE.Group();
  bd.position.set(0, 4.55, 0);
  bd.add(mesh(box(6.6, 0.12, 1.5), CM.panel(), { cast: true }));
  bd.add(bakedMesh([
    [box(0.5, 0.08, 0.4), -2.4, 0.1, -0.3],
    [box(0.5, 0.08, 0.4), 0, 0.1, 0.2],
    [box(0.5, 0.08, 0.4), 2.4, 0.1, -0.2],
  ], CM.chip()));
  bd.add(mesh(box(0.9, 0.06, 0.5), CM.screenBezel(), { p: [1.3, 0.09, 0.45] }));
  // 支架柱（后壁 → 板）
  bd.add(bakedMesh([
    [cyl(0.05, 0.05, 2.0, 10), -3.0, -1.05, -0.6],
    [cyl(0.05, 0.05, 2.0, 10), 3.0, -1.05, -0.6],
  ], CM.steelDark()));
  g.add(bd);
  bmsBoard = bd;
  // 采样线束：8 模组顶 → BMS 板（细圆柱烘焙合并）
  const COLS = [-1.9, -0.75, 0.4, 1.55];
  const ROWS = [-1.12, 1.12];
  const wires = [];
  for (const cz of ROWS) for (const cx of COLS) {
    wires.push([cyl(0.02, 0.02, 1.95, 8), cx, 3.55, cz]);
  }
  const wireMesh = bakedMesh(wires, CM.steelDark());
  wireMesh.name = 'part-wire';
  machine.add(wireMesh);
}

/* 液冷板 + 进出水管 + 水泵叶轮 */
function coolingBuild() {
  const g = partGroup(machine, 'cooling');
  coolingPlate = mesh(box(8.4, 0.24, 3.7), CM.plate(), { p: [0, 1.36, 0], cast: true });
  coolingPlate.name = 'part-cooling';
  g.add(coolingPlate);
  // 流道凸筋（蛇形示意，baked）
  const ribs = [];
  for (let i = 0; i < 6; i++) ribs.push([box(7.8, 0.05, 0.16), 0, 1.5, -1.35 + i * 0.54]);
  for (let i = 0; i < 5; i++) ribs.push([box(0.16, 0.05, 0.54), -3.9 + i * 1.95, 1.5, -1.08 + i * 0.54]);
  g.add(bakedMesh(ribs, CM.plate()));
  machine.add(g);

  const pg = partGroup(machine, 'pipeIn');
  // 进/出水管（右端壁穿出）
  pg.add(bakedMesh([
    [cyl(0.14, 0.14, 3.9, 14), 2.4, 1.55, 0.9, Math.PI / 2, 0, Math.PI / 2],
    [cyl(0.14, 0.14, 3.9, 14), 2.4, 1.55, -0.9, Math.PI / 2, 0, Math.PI / 2],
  ], CM.pipe()));
  pg.add(bakedMesh([
    [cyl(0.15, 0.15, 0.8, 14), 4.7, 1.55, 0.9, Math.PI / 2, 0, Math.PI / 2],
    [cyl(0.15, 0.15, 0.8, 14), 4.7, 1.55, -0.9, Math.PI / 2, 0, Math.PI / 2],
  ], CM.coolant()));
  // 水泵（右端外）+ 叶轮（旋转示意）
  pg.add(mesh(cyl(0.4, 0.5, 0.7, 20), CM.steelDark(), { p: [5.6, 1.55, 0.9], cast: true }));
  pumpRotor = new THREE.Group();
  pumpRotor.position.set(5.6, 1.55, 0.9);
  const blades = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    blades.push([box(0.5, 0.05, 0.12), Math.cos(a) * 0.22, 0.42, Math.sin(a) * 0.22, 0, -a, 0]);
  }
  pumpRotor.add(bakedMesh(blades, CM.rod()));
  pg.add(pumpRotor);
  spinGroups.push(pumpRotor);
  machine.add(pg);
}

/* 参数显示屏（SOC/温度/倍率/绝缘，CanvasTexture） */
function screenBuild() {
  const g = partGroup(machine, 'screen');
  const sc = new THREE.Group();
  sc.position.set(-5.5, 0, 1.5);
  // 支架柱
  sc.add(mesh(cyl(0.07, 0.09, 3.0, 10), CM.steelDark(), { p: [0, 1.5, 0], cast: true }));
  sc.add(mesh(box(0.9, 0.08, 0.7), CM.steelDark(), { p: [0, 0.06, 0] }));
  // 屏体
  sc.add(mesh(box(2.7, 1.7, 0.1), CM.screenBezel(), { p: [0, 3.9, 0], cast: true }));
  screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256; screenCanvas.height = 160;
  drawPackScreen();
  screenMat = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(screenCanvas), emissive: 0x224433, emissiveIntensity: 0.3, roughness: 0.5 });
  screenMat.map.colorSpace = THREE.SRGBColorSpace;
  sc.add(mesh(box(2.5, 1.5, 0.04), screenMat, { p: [0, 3.9, 0.06] }));
  g.add(sc);
  machine.add(g);
}

function drawPackScreen() {
  const c = screenCanvas.getContext('2d');
  c.fillStyle = '#0e161a';
  c.fillRect(0, 0, 256, 160);
  c.strokeStyle = '#24404e';
  c.strokeRect(3, 3, 250, 154);
  c.fillStyle = '#7ee08a';
  c.font = '15px ui-monospace, monospace';
  c.fillText('SOC ' + state.soc.toFixed(0) + ' %', 12, 26);
  c.fillText('工况 ' + (state.mode === 'standby' ? '待机' : state.mode === 'charge' ? '充电' : '放电'), 12, 50);
  c.fillText('温度 ' + state.temp.toFixed(1) + ' ℃', 12, 74);
  c.fillStyle = '#ffd479';
  c.fillText('倍率 ' + RATES[P.rateIdx].key, 150, 26);
  c.fillText('绝缘 ' + (P.insulFail ? '失效' : state.insulRes + 'Ω/V'), 150, 50);
  // 温度条
  c.fillStyle = '#12303a';
  c.fillRect(12, 92, 160, 14);
  const tfrac = THREE.MathUtils.clamp((state.temp - 20) / (TEMP_MAX - 20), 0, 1);
  c.fillStyle = state.temp >= TEMP_WARN ? '#ff6a4a' : '#3aa8a0';
  c.fillRect(12, 92, 160 * tfrac, 14);
  c.strokeStyle = '#3a5a66';
  c.strokeRect(12, 92, 160, 14);
  c.fillStyle = '#cfe8ee';
  c.font = '11px ui-monospace, monospace';
  c.fillText('20', 10, 120);
  c.fillText(String(TEMP_WARN) + '℃预警', 74, 120);
  c.fillText('100', 216, 120);
  // SOC 条
  c.fillStyle = '#12303a';
  c.fillRect(12, 132, 160, 14);
  c.fillStyle = '#7ee08a';
  c.fillRect(12, 132, 160 * (state.soc / 100), 14);
  c.strokeStyle = '#3a5a66';
  c.strokeRect(12, 132, 160, 14);
  c.fillStyle = state.mode === 'charge' ? '#ffd479' : state.mode === 'discharge' ? '#7eb8e0' : '#8a9aa4';
  c.fillRect(180, 128, 16, 22);
  if (screenMat && screenMat.map) screenMat.map.needsUpdate = true;
}


/* ============================== 状态与工况（充放电状态机 + 热模型） ============================== */

const state = {
  alarm: null,
  mode: 'standby',       // standby | charge | discharge
  soc: 55,               // 荷电状态 %
  temp: 28,              // 电芯代表温度 ℃
  insulRes: 600,         // 绝缘电阻 Ω/V
  _thermalAlarmed: false,
  _insulAlarmed: false,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 锂离子粒子（充电 Li+ 移向负极，放电反向） */
function ionsBuild() {
  const g = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const d = mesh(new THREE.SphereGeometry(0.06, 10, 8), CM.ion(), { cast: false });
    d.position.set(-2.3 + (i % 8) * 0.58, 2.5 + (i % 3) * 0.12, (i < 8 ? -0.95 : 0.95) + ((i % 4) - 1.5) * 0.08);
    g.add(d);
    ionDots.push(d);
  }
  machine.add(g);
}

function setRate(idx) {
  P.rateIdx = idx;
  drawPackScreen();
}

function applyMode(m) {
  state.mode = m;
  drawPackScreen();
}

/* 发热功率（教学压缩 ℃/s 尺度）：发热 ∝ I²（倍率²）；散热 = 液冷基础 + 温差比例 */
function heatRate() {
  const r = RATES[P.rateIdx].rate;
  return state.mode === 'charge' ? r * r * 1.0 : state.mode === 'discharge' ? r * r * 0.8 : 0;
}
function coolRate() { return 0.3 + 0.05 * Math.max(0, state.temp - 25); }

function updatePack(dt) {
  // 温度积分（欧拉）+ SOC 积分（同时算温升速率：速率异常是热失控先兆）
  const t0 = state.temp;
  state.temp = THREE.MathUtils.clamp(state.temp + (heatRate() - coolRate()) * dt, 20, TEMP_MAX);
  const tempSpeed = dt > 0.0001 ? (state.temp - t0) / dt : 0;
  if (state.mode === 'charge') {
    if (state.soc >= 100) {
      applyMode('standby');
      toast('SOC 已到 100%：满充自动停充（BMS 充电管理）', 'ok', 3200);
    } else state.soc = Math.min(100, state.soc + RATES[P.rateIdx].rate * 4 * dt);
  } else if (state.mode === 'discharge') {
    if (state.soc <= 5) {
      applyMode('standby');
      toast('SOC 过低：请及时充电（避免过放损伤电芯）', 'warn', 3200);
    } else state.soc = Math.max(5, state.soc - RATES[P.rateIdx].rate * 3.2 * dt);
  }
  state.insulRes = P.insulFail ? 45 : 600;
  // 热失控预警判定（双向：温度超硬线或「55℃+温升速率异常」先兆触发；回落安全区解除）
  const thermalNow = state.temp >= TEMP_WARN || (state.temp >= 55 && tempSpeed >= 1.8);
  if (thermalNow && !state._thermalAlarmed) {
    state._thermalAlarmed = true;
    setAlarm(`热失控预警！${RATES[P.rateIdx].key} 大倍率充电电芯温度 ${state.temp.toFixed(0)}℃ ${state.temp >= TEMP_WARN ? '已超' : '逼近'} ${TEMP_WARN}℃ 预警线，温升速率异常——检查液冷系统，必要时立即停止充电`);
  } else if (state._thermalAlarmed && state.temp < 55) {
    state._thermalAlarmed = false;
    if (!P.insulFail) clearAlarm();
    toast('温度已回落到安全区，热失控预警解除', 'ok', 3000);
  }
}

/* 绝缘失效注入（故障分支双向） */
function injectInsulation(on) {
  P.insulFail = on;
  if (on) {
    state._insulAlarmed = true;
    state.insulRes = 45;
    setAlarm(`绝缘失效！绝缘电阻 ${state.insulRes}Ω/V 低于 ${INSUL_BAD}Ω/V 安全线——高压系统告警，禁止触碰高压部件，立即下电检修`);
  } else {
    state._insulAlarmed = false;
    state.insulRes = 600;
    if (!state._thermalAlarmed) clearAlarm();
    toast('绝缘恢复正常，高压告警解除', 'ok', 3000);
  }
}

function stepSim(dt) {
  updatePack(dt);
  // 离子迁移动画：充电 Li+ 移向负极（-x），放电反向
  const dir = state.mode === 'charge' ? -1 : state.mode === 'discharge' ? 1 : 0;
  if (dir !== 0) {
    const sp = RATES[P.rateIdx].rate * 1.4 * dt;
    for (const d of ionDots) {
      d.position.x += dir * sp;
      if (d.position.x < -2.4) d.position.x = 2.1;
      if (d.position.x > 2.1) d.position.x = -2.4;
    }
  }
  // 液冷泵叶轮（运行工况加速旋转示意）
  if (pumpRotor) pumpRotor.rotation.z += (state.mode === 'standby' ? 1.5 : 4.5) * dt;
  drawPackScreen();
}

/* 工况切换操作（供章节调用） */
function shiftTo(m) { applyMode(m); }


/* ============================== 视角与分章机位 ============================== */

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
  front: { pos: [10, 8, 15], tgt: [0, 3.4, 0] },
  side: { pos: [22, 8, 6], tgt: [2, 2.5, 0] },
  left: { pos: [-24, 9, 10], tgt: [-6, 2.5, 0] },
  right: { pos: [24, 9, -10], tgt: [5, 2.5, 0] },
  top: { pos: [0, 34, 0.02], tgt: [0, 0, 0] },
  near: { pos: [-11, 5.4, 5.0], tgt: [-5.2, 3.4, 1.4] },
  far: { pos: [8, 24, 42], tgt: [0, 0, 0] },
  'relay-near': { pos: [-6.0, 4.8, 4.0], tgt: [-3.8, 3.0, 0] },
  'module-near': { pos: [2.8, 4.4, 4.8], tgt: [0.2, 2.0, 0] },
  'cell-near': { pos: [1.5, 3.2, 2.6], tgt: [0.4, 1.9, 0] },
  'bms-near': { pos: [1.0, 5.6, 3.4], tgt: [0, 3.5, 0] },
  'cooling-near': { pos: [4.6, 3.2, 4.8], tgt: [2.6, 1.5, 0] },
  'screen-near': { pos: [-3.7, 4.6, 3.8], tgt: [-5.5, 3.9, 1.5] },
};

/* ============================== 界面控件工厂 ============================== */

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

/* ============================== 分章结构 ============================== */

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

/* ============================== 点选与标牌 ============================== */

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
    v.copy(d._anchor);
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
  { q: 'BMS（电池管理系统）的核心职责是？', opts: ['采样电压/温度、计算 SOC、控制继电器与均衡', '只负责显示剩余电量', '给电芯制冷', '管理车载音响用电'], correct: 0, why: 'BMS 采集每串电芯电压与模组温度、计算 SOC/SOH、控制继电器通断与均衡——是电池包的「大脑」（本页第 5 章）。' },
  { q: '「1C」充电倍率的含义是？', opts: ['用 1 小时充满额定容量的电流倍率', '1 安培电流充电', '充电 1 分钟', '1 次完整循环'], correct: 0, why: '倍率 = 充电电流/额定容量：1C 即 1 小时充满，0.5C 两小时，2C 半小时——理论满充时间 = 1/倍率（本页第 4 章联动）。' },
  { q: '2C 快充比 1C 温升快得多，根本原因是？', opts: ['发热功率 ∝ I²，2C 电流是 1C 的 2 倍、发热是 4 倍', '充电时间短所以更热', '2C 电压更高', '隔膜在 2C 下失效'], correct: 0, why: '内阻发热 P=I²R：电流翻倍发热翻 4 倍，散热能力不变时温升速率骤增——这就是大倍率必须配强液冷的原因（本页第 4 章）。' },
  { q: '充电时锂离子（Li⁺）的去向是？', opts: ['从正极脱出、经电解液穿过隔膜嵌入负极（石墨）', '从负极回到正极', '停留在电解液中', '变成锂金属析出在正极'], correct: 0, why: '充电 = Li⁺ 从正极脱出嵌入负极石墨层间，放电反向——SOC 就是嵌入负极的锂量比例（本页第 3 章离子动画）。' },
  { q: '检测到绝缘电阻 45Ω/V（远低于 100Ω/V 安全线），正确处置是？', opts: ['立即下电、禁止触碰高压部件、排除泄漏点后复检', '继续充电观察', '把告警屏蔽掉', '直接用手拔高压线缆'], correct: 0, why: '绝缘失效意味着漏电风险：必须立即下电检修——冷却液泄漏是常见诱因，排除后复测合格才能上电（本页第 6 章分支演示）。' },
  { q: '液冷板在电池包中的作用是？', opts: ['带走电芯发热、控制模组间温差', '给电芯保温加热', '固定电芯', '采集电芯电压'], correct: 0, why: '液冷板内冷却液循环带走 I²R 发热：倍率越高发热越大，液冷能力决定可持续充电倍率；温差过大还会加速老化（本页第 5 章）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? 'BMS/倍率/热失控/绝缘的要点都掌握了。' : '回看第 3/4/6 章，重点复习充放电原理与两大风险分支。'}</p></div>`;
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
  Object.assign(P, { rateIdx: 1, insulFail: false });
  state.mode = 'standby';
  state.soc = 55;
  state.temp = 28;
  state.insulRes = 600;
  state._thermalAlarmed = false;
  state._insulAlarmed = false;
  stepSim(0.01);
  const bx = $('gjEval');
  if (bx) bx.remove();
  closeQuiz();
  toast('已重置：待机、SOC 55%、1C 档、绝缘正常', 'ok');
}

/* ============================== 章节（7 章·动力电池包情境） ============================== */

CHAPTERS.push({
  title: '动力电池包总体构造',
  cam: { pos: [10, 8, 15], tgt: [0, 3.4, 0] },
  lesson: `<p>动力电池包剖视四层：<b>高压配电盒（左）→ 电芯模组阵列（中）→ 液冷板（底）→ BMS 采样板（上）</b>，参数屏立在包外。</p>
<ul><li><b>高压配电盒</b>：正负主继电器+预充继电器——上电先预充防拉弧</li>
<li><b>模组阵列</b>：2×4 共 8 模组，端板夹紧电芯、汇流排串并联</li>
<li><b>液冷板</b>：包底水道带走电芯发热，决定可持续倍率</li>
<li><b>BMS</b>：采集电压/温度、算 SOC、控制继电器与均衡</li></ul>
<p>点选任意部件可读名称与用途；「模型标签」开关整体标注。</p>`,
  mount(c) {
    c.appendChild(mkHint('拖转视角核对布局：左侧配电盒、中部模组阵、底部液冷、顶部 BMS'));
    c.appendChild(mkBtn('↺ 复位视角', () => { const cam = CHAPTERS[currentCh].cam; flyTo(cam.pos, cam.tgt); }));
    const chips = mkChips([['standby', '待机'], ['charge', '充电'], ['discharge', '放电']], state.mode, (k) => { applyMode(k); });
    c.append(chips);
    c.appendChild(mkHint('切充电/放电：SOC 读数与参数屏实时变化'));
  },
  hud(box) {
    const c = hudCard([
      ['工况', 'md', state.mode],
      ['SOC', 'soc', `${state.soc.toFixed(0)} %`],
      ['电芯温度', 'tp', `${state.temp.toFixed(1)} ℃`],
      ['充电倍率', 'rt', RATES[P.rateIdx].key],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.md.innerHTML = state.mode === 'charge' ? '<span class="ev-good">充电</span>' : state.mode === 'discharge' ? '<span class="ev-good">放电</span>' : '待机';
    c.soc.textContent = `${state.soc.toFixed(0)} %`;
    c.tp.textContent = `${state.temp.toFixed(1)} ℃`;
  },
});

CHAPTERS.push({
  title: '电芯模组与单体结构',
  cam: { pos: [1.8, 4.2, 4.0], tgt: [0.4, 2.1, 0] },
  lesson: `<p>模组是电芯的机械+电气组合单元：<b>端板夹紧 + 电芯排列 + 汇流排串并联</b>。</p>
<ul><li><b>端板</b>：夹紧电芯防充放电鼓胀（电芯寿命后内压升高会鼓包）</li>
<li><b>汇流排</b>：把电芯极柱串并联起来，决定模组总电压/容量</li>
<li><b>方形铝壳电芯</b>：正极（锂金属氧化物）/负极（石墨）/隔膜/电解液</li></ul>
<p><span class="hl">充电时锂离子从正极脱出、经电解液穿过隔膜嵌入负极——SOC 就是嵌入负极的锂量比例。</span></p>`,
  mount(c) {
    c.appendChild(mkBtn('看模组阵列特写', () => { flyTo([1.8, 4.2, 4.0], [0.4, 2.1, 0]); setPicked('module'); }));
    c.appendChild(mkBtn('看单体电芯', () => { flyTo([1.2, 3.4, 2.2], [0.4, 1.9, 0]); setPicked('cell'); }));
    c.appendChild(mkHint('端板+电芯+极柱+汇流排——模组四件套，鼓包先看端板间隙'));
  },
  hud(box) {
    const c = hudCard([
      ['模组数量', 'mn', '8 个（2 行 × 4 列）'],
      ['单模组电芯', 'cn', '3 串（示意）'],
      ['端板作用', 'ep', '夹紧防鼓胀'],
      ['汇流排材质', 'bb', '铜（镀镍防氧化）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

CHAPTERS.push({
  title: '充放电原理与锂离子迁移（核心演示）',
  cam: { pos: [3.2, 5.6, 6.0], tgt: [0, 3.0, 0] },
  lesson: `<p>锂离子电池的充放电 = <b>锂离子（Li⁺）在正负极之间的往返迁移</b>：</p>
<ul><li><b>充电</b>：Li⁺ 从正极脱出 → 电解液 → 穿过隔膜 → 嵌入负极（石墨层间）</li>
<li><b>放电</b>：Li⁺ 从负极脱出回到正极，电子经外电路做功（驱动电机）</li>
<li><b>SOC</b>（荷电状态）= 当前嵌入负极的锂量 / 满嵌容量 ×100%</li></ul>
<p><span class="hl">切充电看青色离子向左（负极）迁移、SOC 上升；切放电反向。过充/过放都会损伤电芯——BMS 把 SOC 限制在安全窗口。</span></p>`,
  mount(c) {
    const chips = mkChips([['standby', '待机'], ['charge', '充电'], ['discharge', '放电']], state.mode, (k) => { applyMode(k); });
    c.append(chips);
    c.appendChild(mkBtn('看离子迁移特写', () => { flyTo([0.6, 4.6, 3.2], [0, 3.3, 0]); setPicked('cell'); }));
    c.appendChild(mkHint('离子方向 = 电流方向的「内部视角」：充电 Li⁺ 向负极堆积'));
  },
  hud(box) {
    const c = hudCard([
      ['工况', 'md', state.mode],
      ['SOC', 'soc', `${state.soc.toFixed(0)} %`],
      ['离子迁移方向', 'io', state.mode === 'charge' ? '→ 负极（嵌入）' : state.mode === 'discharge' ? '→ 正极（脱出）' : '静止'],
      ['安全窗口', 'wd', '5% ~ 100%（BMS 管理）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.md.innerHTML = state.mode === 'charge' ? '<span class="ev-good">充电</span>' : state.mode === 'discharge' ? '<span class="ev-good">放电</span>' : '待机';
    c.soc.textContent = `${state.soc.toFixed(0)} %`;
    c.io.textContent = state.mode === 'charge' ? '→ 负极（嵌入）' : state.mode === 'discharge' ? '→ 正极（脱出）' : '静止';
  },
});

CHAPTERS.push({
  title: '充电倍率与温升联动（教学式）',
  cam: { pos: [-2.4, 4.4, 6.8], tgt: [-4.2, 3.5, 0] },
  lesson: `<p>充电倍率（C-Rate）= 充电电流 / 额定容量。理论满充时间 = <b>1 / 倍率（小时）</b>：</p>
<ul><li><b>0.5C</b>：2h 满充，发热小、温升低，寿命最友好</li>
<li><b>1C</b>：1h 满充，直流快充常用档，温升可控</li>
<li><b>2C</b>：0.5h 满充，发热 ∝ I² 是 1C 的 <b>4 倍</b>——温升速率骤增</li></ul>
<p class="hl">先切 2C 再开充电：看温度条爬向 65℃ 预警线（第 6 章演示告警）。充电时间缩短的代价就是热管理压力。</p>`,
  mount(c) {
    const chips = mkChips([['0', '0.5C'], ['1', '1C'], ['2', '2C']], String(P.rateIdx), (k) => { setRate(parseInt(k, 10)); });
    c.append(chips);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('开始充电（当前倍率）', () => applyMode('charge')),
      mkBtn('停止（待机散热）', () => applyMode('standby')),
    );
    c.appendChild(row);
    c.appendChild(mkBtn('看参数屏特写', () => { flyTo([-3.6, 4.6, 3.4], [-5.5, 3.9, 1.5]); setPicked('screen'); }));
    c.appendChild(mkHint('充电时间与温升都随倍率变化：倍率是「时间换热量」的旋钮'));
  },
  hud(box) {
    const c = hudCard([
      ['充电倍率', 'rt', RATES[P.rateIdx].key],
      ['理论满充时间', 'th', `${RATES[P.rateIdx].hours} h`],
      ['电芯温度', 'tp', `${state.temp.toFixed(1)} ℃`],
      ['净温升速率', 'sr', `${(heatRate() - coolRate()).toFixed(1)} ℃/s（教学压缩）`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.rt.textContent = RATES[P.rateIdx].key;
    c.th.textContent = `${RATES[P.rateIdx].hours} h`;
    c.tp.textContent = `${state.temp.toFixed(1)} ℃`;
    c.sr.textContent = `${(heatRate() - coolRate()).toFixed(1)} ℃/s（教学压缩）`;
  },
});

CHAPTERS.push({
  title: 'BMS 采样与热管理',
  cam: { pos: [0.6, 6.6, 3.8], tgt: [0, 3.4, 0] },
  lesson: `<p>BMS（电池管理系统）是电池包的「大脑」：</p>
<ul><li><b>采样</b>：每串电芯电压 + 模组温度——经采样线束汇聚到 BMS 板</li>
<li><b>计算</b>：安时积分+开路电压修正算 SOC；内阻估算 SOH</li>
<li><b>控制</b>：继电器通断、均衡（把高电压电芯的电量泄放/转移）、故障保护</li></ul>
<p><b>热管理</b>：液冷板+冷却液回路按温度需求调节流量——模组间温差过大也会加速老化（BMS 会限制功率）。</p>`,
  mount(c) {
    c.appendChild(mkBtn('看 BMS 板特写', () => { flyTo([0.8, 5.2, 3.0], [0, 3.5, 0]); setPicked('bms'); }));
    c.appendChild(mkBtn('看液冷板特写', () => { flyTo([3.4, 3.6, 4.2], [2.0, 1.5, 0]); setPicked('cooling'); }));
    c.appendChild(mkHint('采样线 = BMS 的「神经」；液冷板 = 电池包的「血管」'));
  },
  hud(box) {
    const c = hudCard([
      ['电压采样点', 'vp', '24 串（示意）'],
      ['温度采样点', 'tmp', '8 模组各 1'],
      ['液冷状态', 'cl', state.mode === 'standby' ? '低速循环' : '强冷运行'],
      ['绝缘电阻', 'ir', `${state.insulRes} Ω/V`],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.cl.textContent = state.mode === 'standby' ? '低速循环' : '强冷运行';
    c.ir.innerHTML = P.insulFail ? '<span class="ev-bad">45 Ω/V（失效）</span>' : '<span class="ev-good">600 Ω/V</span>';
  },
});

CHAPTERS.push({
  title: '热失控预警与绝缘失效分支',
  cam: { pos: [3.0, 5.6, 5.0], tgt: [0, 3.4, 0] },
  lesson: `<p>动力电池两大典型风险分支：</p>
<ul><li><b>热失控链</b>：温升速率异常 → 鼓包/开阀 → 起火连锁。预警线 <b>65℃</b>（教学阈值）——2C 大倍率充电最容易触发，先兆是温度爬升过快</li>
<li><b>绝缘失效</b>：冷却液泄漏/线束破损 → 绝缘电阻骤降 → 漏电风险。绝缘电阻合格线 <b>500Ω/V</b>，低于 <b>100Ω/V</b> 立即高压告警</li></ul>
<p class="hl">分支练习（双向）：①切 2C 开充电看温度穿线触发热失控预警，再停充降温解除；②注入绝缘失效看高压告警，再解除恢复。</p>`,
  mount(c) {
    const cap = el('div', 'gj-step-cap', '分支演示：热失控预警（参数型）与绝缘失效（注入型）双向练习。');
    cap.id = 'gjBrCap';
    c.append(cap);
    const row = el('div', 'lc-controls');
    row.append(
      mkBtn('2C 快充（触发预警）', () => { setRate(2); applyMode('charge'); }),
      mkBtn('停充降温（解除预警）', () => { applyMode('standby'); }),
    );
    c.appendChild(row);
    const row2 = el('div', 'lc-controls');
    row2.append(
      mkBtn('注入绝缘失效', () => injectInsulation(true)),
      mkBtn('解除绝缘失效', () => injectInsulation(false)),
    );
    c.appendChild(row2);
    c.appendChild(mkHint('热失控预警在温度回落到 55℃ 以下自动解除；绝缘告警在解除注入后恢复'));
  },
  hud(box) {
    const c = hudCard([
      ['电芯温度', 'tp', `${state.temp.toFixed(1)} ℃`],
      ['热失控预警', 'tw', state._thermalAlarmed ? '已触发' : '正常'],
      ['绝缘电阻', 'ir', `${state.insulRes} Ω/V`],
      ['高压状态', 'hv', state.alarm ? '告警' : '正常'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate(c) {
    c.tp.innerHTML = state.temp >= TEMP_WARN ? '<span class="ev-bad">' + state.temp.toFixed(1) + ' ℃</span>' : state.temp.toFixed(1) + ' ℃';
    c.tw.innerHTML = state._thermalAlarmed ? '<span class="ev-bad">已触发</span>' : '<span class="ev-good">正常</span>';
    c.ir.innerHTML = P.insulFail ? '<span class="ev-bad">45 Ω/V（失效）</span>' : '<span class="ev-good">600 Ω/V</span>';
    c.hv.innerHTML = state.alarm ? '<span class="ev-bad">告警</span>' : '<span class="ev-good">正常</span>';
  },
});

CHAPTERS.push({
  title: '安全规程与随堂检测',
  cam: { pos: [-7, 12, 22], tgt: [0, 3.4, 0] },
  lesson: `<p>动力电池检修安全十条（对应标准「电动汽车高压系统检修」作业要求）：</p>
<div class="gj-safe">
<div>检修前<b>下电并等待 ≥5 分钟</b>（母线电容放电）</div>
<div>验电确认：用绝缘表测母线电压 <b>低于 36V</b> 才可作业</div>
<div>全程佩戴<b>绝缘手套（耐压 1000V 以上）</b></div>
<div>高压线缆与连接器<b>只许目检与专用工具拆装</b>，橙色标识禁止徒手触碰</div>
<div>拆模组前<b>先断开维修开关（MSD）</b></div>
<div>绝缘失效告警未排除<b>禁止上电</b></div>
<div>冷却液泄漏先处理再查绝缘——液体是绝缘天敌</div>
<div>电芯鼓包/漏液模组<b>整组隔离</b>，禁止继续充电</div>
<div>热失控预警触发后<b>人员撤离并通知消防</b>，勿开盖</div>
<div>更换模组按<b>同批次同 SOC</b> 配组，压差合格才装车</div>
</div>`,
  mount(c) {
    c.appendChild(mkHint('先浏览左边安全十条全文，再点检测按钮作答——每题即时判分'));
    c.appendChild(mkWideBtn('📝 进入随堂检测（本页共 6 题）', () => quizOpen(), true));
    if (quiz.best) c.appendChild(mkWideBtn('回看最近成绩', () => { toast(`历史最佳 ${quiz.best}/${QUESTIONS.length} 题`, 'ok'); }));
  },
  hud(box) {
    const c = hudCard([
      ['题目总数', 'total', `${QUESTIONS.length} 题`],
      ['历史最佳', 'best', quiz.best ? `${quiz.best} / ${QUESTIONS.length}` : '—'],
      ['合格线', 'pass', '80 分（须对 5 题）'],
    ]);
    box.appendChild(c.el);
    return c;
  },
  hudUpdate() {},
});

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
    const key = 'edulab-gjeb-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'relay-near', 'module-near', 'cell-near', 'bms-near', 'cooling-near', 'screen-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    state.mode = 'standby'; state.soc = 55; state.temp = 28;
    state._thermalAlarmed = false; state._insulAlarmed = false; P.insulFail = false; state.insulRes = 600;
    setRate(1);
    if (i === 2) { applyMode('charge'); state.soc = 70; }
    if (i === 3) { setRate(2); applyMode('charge'); state.temp = 52; }
    if (i === 5) {
      setRate(2); applyMode('charge'); state.temp = 68;
      state._thermalAlarmed = true;
      state.alarm = `热失控预警！2C 大倍率充电电芯温度 68℃ 已超 65℃ 预警线——温升速率异常，检查液冷系统，必要时立即停止充电`;
    }
    stepSim(0.05);
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    state.mode = 'standby'; state.soc = 55; state.temp = 28; setRate(1);
    stepSim(0.05);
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
function animate() {
  if (disposed) return;
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  stepCamTween(dt);
  if (!STILL) controls.update();
  stepSim(dt);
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

/* ============================== 调试 API ============================== */

window.__gjEvBattery = {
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
  setParams(o) { Object.assign(P, o); },
  applyMode,
  setRate,
  setSOC(v) { state.soc = THREE.MathUtils.clamp(v, 5, 100); },
  fastForward(sec) { const n = Math.round(sec / 0.05); for (let i = 0; i < n; i++) stepSim(0.05); },
  injectInsulation,
  shiftTo,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      mode: state.mode,
      soc: +state.soc.toFixed(1),
      temp: +state.temp.toFixed(1),
      rateIdx: P.rateIdx,
      rateKey: RATES[P.rateIdx].key,
      insulFail: P.insulFail,
      insulRes: state.insulRes,
      thermalAlarmed: state._thermalAlarmed,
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
  packBuild();
  relayBuild();
  moduleBuild();
  bmsBuild();
  coolingBuild();
  screenBuild();
  ionsBuild();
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
  window.__gjEvBattery.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-ev-battery] boot failed:', err);
}
window.addEventListener('resize', onResize);
