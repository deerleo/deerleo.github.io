/* EduLab · 工匠学院 lab-gj-copier-assembly.js — 复印设备制造（静电成像复印机剖视）三维互动实训（复印设备制造工方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 GJ-79 lock-making 单机剖视骨架上整编，场景语义全部重写为复印机剖视工位）。
   培训依据：《复印设备制造工国家职业技能标准》（2025 年版·试行）职业编码 6-20-07-03（人社厅发〔2025〕35 号颁布）。
     职业定义「使用专用设备、工具和仪器，装配和调试静电成像、喷墨成像……等图像采集和输出设备的人员」；
     知识点对应理论知识 5.1「静电成像设备知识」表：静电成像基本原理（充电原理/曝光原理/显影原理/转印原理/定影原理/清洁原理六小类原文）、
     关键部件构造和工作程序（输纸部件/成像部件/定影部件/转印部件/扫描组件）、静电成像墨粉知识、静电成像光导鼓知识（OPC drum），
     技能要求 4.1「鼓粉盒安装（充电辊、光导鼓、显影部件、刮板……能灌装墨粉）」层级；不编造条目号，术语与标准用词一致。
   教学核心：复印机剖视（机身/感光鼓 OPC/充电辊/激光曝光单元/显影辊/墨粉盒/转印辊/定影热辊+压力辊/输纸道/清洁刮刀/控制面板）+
     卡曼循环六步成像动画链（充电→曝光→显影→转印→定影→清洁，逐章推进+一键播放）+
     定影温度 → 墨粉固化质量联动（教学式：Q = 1 − 0.5×|T−180|/30，T<160°C 掉粉告警，样张掉粉标记双向）。
   教学参数：定影温度 T 140~220°C（默认 180）；告警下限 160°C；固化质量 Q 教学口径（页面注明，标准原文为「定影原理」概括描述）。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 ≈ 10 cm（复印机机身约 1.5 m 宽）
const SPEC = {
  tempMin: 140, tempMax: 220, tempNom: 180, // 定影温度 °C（教学值）
  fuseMin: 160,                              // 掉粉告警下限 °C
};

const P = { temp: SPEC.tempNom };

// 固化质量（教学式）：Q = 1 − 0.5×|T−180|/30（180°C 满分，±30°C 减半）
const calcQuality = () => +((1 - 0.5 * Math.abs(P.temp - SPEC.tempNom) / 30).toFixed(2));
const isPowder = () => P.temp < SPEC.fuseMin;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 复印机。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  camera.position.set(6, 7, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.52;
  controls.minDistance = 2.2;
  controls.maxDistance = 60;
  controls.target.set(0, 5, 0);

  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x39424c, 0.85);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(11, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -18; keyLight.shadow.camera.right = 18;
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
  dark: () => stdMat(0x39434d, 0.55, 0.4),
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
  { key: 'frame', name: '复印机机身（剖视外壳）', anchor: [0, 9.4, 0], desc: '职业定义「装配和调试静电成像……设备」——静电复印机基本结构与关键部位（标准 5.1 表第 1 项）：机壳包容成像/输纸/定影三大系统。' },
  { key: 'drum', name: '感光鼓（OPC 有机光导鼓）', anchor: [0, 5.6, -0.4], desc: '静电成像核心部件（标准 5.1 表第 6 项「静电成像光导鼓知识」，OPC drum 有机光导鼓）——表面充电后经曝光形成静电潜像。' },
  { key: 'charge', name: '充电辊（充电电晕）', anchor: [-1.7, 6.9, -0.4], desc: '「充电原理」：充电辊/电晕使鼓表面均匀带上静电——潜像形成的电荷基础（技能要求 4.1 鼓粉盒零部件「充电辊」）。' },
  { key: 'laser', name: '曝光单元（激光扫描组件）', anchor: [-5.2, 5.6, 1.8], desc: '「曝光原理」（标准 5.1 表第 3 项「扫描组件的基本构造和工作程序」）：激光束按图像数据扫过鼓面，明区电荷消除留下静电潜像。' },
  { key: 'develop', name: '显影辊（显影部件）', anchor: [1.9, 7.3, -0.4], desc: '「显影原理」：带电墨粉被吸附到鼓面潜像区——不可见潜像变成可见墨粉像（技能要求 4.1「显影部件」）。' },
  { key: 'hopper', name: '墨粉盒（鼓粉盒）', anchor: [5.2, 8.6, -0.4], desc: '静电成像墨粉知识（标准 5.1 表第 5 项）：墨粉分类/成分/储存——技能要求 4.1.2「能灌装墨粉」。' },
  { key: 'transfer', name: '转印辊（转印部件）', anchor: [0, 3.45, -0.4], desc: '「转印原理」：纸贴鼓面经过时电场把墨粉像从鼓面拉到纸上（标准 5.1 表「转印部件」）。' },
  { key: 'fuse', name: '定影辊组（热辊+压力辊）', anchor: [-4.2, 5.8, -0.4], desc: '「定影原理」：热辊加热+压力辊加压使墨粉熔融固化渗入纸纤维——温度不足即掉粉（本页温度联动）。' },
  { key: 'feed', name: '输纸道（进纸盒+导纸板）', anchor: [6.4, 2.6, 0.6], desc: '「输纸部件的基本构造和工作程序」（标准 5.1 表第 3 项）：搓纸/对位/输送，纸张沿导板依次穿过转印与定影间隙。' },
  { key: 'sheet', name: '样张（复印纸张）', anchor: [-8.3, 3.4, 0.6], desc: '印品载体：转印获得墨粉像、定影固化后输出——「印品图像质量检验检测」的对象（掉粉即样张缺陷）。' },
  { key: 'clean', name: '清洁刮刀（清洁组件）', anchor: [-1.4, 4.4, -0.4], desc: '「清洁原理」：清洁刮刀刮除转印后鼓面残余墨粉收入废粉盒——防底灰（技能要求「清洁刮刀」清洁组件）。' },
  { key: 'panel', name: '控制面板', anchor: [3.6, 8.8, 3.6], desc: '操作与显示单元：复印/浓度/纸张设定——电气电子元器件知识的用户界面（标准 5.1 表第 4 项）。' },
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

/* ============================== 复印机剖视建模 ============================== */

let drumSpin = null, chargeRoll = null, developRoll = null, transferRoll = null;
let fuseHotMesh = null, fusePressMesh = null, prismMesh = null;
let beamGroup = null, sheetMesh = null, sheetGroup = null;
let dustPoints = null, stateLamp = null;
let sheetFrom = new THREE.Vector3(), sheetTo = new THREE.Vector3();

/* 工位材质 */
const CME = {
  frameBody: () => new THREE.MeshPhysicalMaterial({ color: 0x9db2bf, roughness: 0.32, metalness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3, transparent: true, opacity: 0.32, depthWrite: false }),
  frameEdge: () => stdMat(0x51606c, 0.5, 0.4),
  drumBase: () => stdMat(0x8fa2ab, 0.35, 0.6),
  drumCap: () => stdMat(0x5b6a73, 0.4, 0.7),
  drumFaceTex: null, // 动态：CanvasTexture（在 drumBuild 里赋）
  chargeMat: () => stdMat(0x3c4650, 0.6, 0.3),
  laserMat: () => stdMat(0x44505c, 0.45, 0.5),
  mirrorMat: () => new THREE.MeshStandardMaterial({ color: 0xdfe6ec, roughness: 0.12, metalness: 0.95 }),
  beamMat: () => new THREE.MeshBasicMaterial({ color: 0x53e6ff, transparent: true, opacity: 0.85 }),
  developMat: () => stdMat(0x54493c, 0.55, 0.35),
  hopperMat: () => new THREE.MeshPhysicalMaterial({ color: 0x39628a, roughness: 0.42, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  tonerMat: () => stdMat(0x191b1f, 0.72, 0.1),
  transferMat: () => stdMat(0x8a6f4e, 0.62, 0.25),
  fuseHot: () => stdMat(0xb9bfc6, 0.3, 0.85),
  fusePress: () => stdMat(0x4a545e, 0.6, 0.3),
  paperMat: () => stdMat(0xf2f1ea, 0.85, 0.02),
  cleanBlade: () => stdMat(0x3d6a8f, 0.4, 0.55),
  dustBox: () => stdMat(0x3a434c, 0.6, 0.3),
  panelMat: () => stdMat(0x2c343c, 0.5, 0.35),
  bench: () => stdMat(0x3d464e, 0.7, 0.2),
  lampG: () => new THREE.MeshStandardMaterial({ color: 0x3f9d5c, emissive: 0x0d3a1c, emissiveIntensity: 1.4, roughness: 0.4 }),
  lampR: () => new THREE.MeshStandardMaterial({ color: 0xd03527, emissive: 0x8a1008, emissiveIntensity: 1.8, roughness: 0.4 }),
};

/* 地面/工作台 */
function floorBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(new THREE.CircleGeometry(30, 40), stdMat(0x272f38, 0.95, 0.04), { r: [-Math.PI / 2, 0, 0], recv: true }));
  g.add(mesh(box(26, 0.9, 12), CME.bench(), { p: [0, 0.45, 0], recv: true, cast: true }));
  machine.add(g);
}

/* 机身（半透外壳+框架边） */
function frameBuild() {
  const g = partGroup(machine, 'frame');
  g.add(mesh(box(15, 8.4, 7), CME.frameBody(), { p: [0, 5.4, 0] }));
  // 顶部盖板沿口 + 底裙边 + 前脸检修口框
  g.add(bakedMesh([
    [box(15.3, 0.5, 7.3), 0, 9.55, 0],
    [box(15.3, 0.6, 7.3), 0, 1.5, 0],
    [box(0.5, 8.4, 7.2), -7.4, 5.4, 0],
    [box(0.5, 8.4, 7.2), 7.4, 5.4, 0],
    [box(15.3, 8.4, 0.4), 0, 5.4, -3.5],
  ], CME.frameEdge()));
}

/* 感光鼓（OPC，沿 x 横置，鼓面动态纹理） */
const DRUM_LEN = 7.0;
function drumBuild() {
  const g = partGroup(machine, 'drum');
  drumSpin = new THREE.Group();
  drumSpin.position.set(0, 5.6, -0.4);
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  CME.drumFaceTex = tex;
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.2 });
  const body = mesh(cyl(1.7, 1.7, DRUM_LEN, 30), faceMat, { r: [0, 0, Math.PI / 2] });
  drumSpin.add(body);
  // 端盖与轴
  drumSpin.add(bakedMesh([
    [cyl(0.6, 0.6, 0.5, 16), -DRUM_LEN / 2 - 0.3, 0, 0, 0, 0, Math.PI / 2],
    [cyl(0.6, 0.6, 0.5, 16), DRUM_LEN / 2 + 0.3, 0, 0, 0, 0, Math.PI / 2],
    [cyl(0.24, 0.24, 2.6, 10), DRUM_LEN / 2 + 1.6, 0, 0, 0, 0, Math.PI / 2],
  ], CME.drumCap()));
  g.add(drumSpin);
  drawDrumFace(0);
}

/* 充电辊（鼓后上方贴面） */
function chargeBuild() {
  const g = partGroup(machine, 'charge');
  chargeRoll = mesh(cyl(0.5, 0.5, DRUM_LEN, 18), CME.chargeMat(), { p: [0, 0, 0], r: [0, 0, Math.PI / 2] });
  g.add(chargeRoll);
  g.add(mesh(box(0.5, 1.1, 1.0), CME.frameEdge(), { p: [-0.4, 0.8, 0] })); // 支架
  g.position.set(-1.7, 6.9, -0.4);
}

/* 曝光单元（激光器+多面扫描镜+反光镜+光束，ch2 教学可视） */
function laserBuild() {
  const g = partGroup(machine, 'laser');
  g.add(mesh(box(2.8, 1.3, 1.4), CME.laserMat(), { p: [0, 0, 0], cast: true }));
  // 六面扫描棱镜
  prismMesh = mesh(cyl(0.55, 0.55, 0.9, 6), CME.mirrorMat(), { p: [0.4, 1.0, 0] });
  prismMesh.material.userData.keepEmissive = true;
  g.add(prismMesh);
  // 出射反光镜片（斜置）
  g.add(mesh(box(0.16, 1.2, 1.0), CME.mirrorMat(), { p: [-0.9, 0.9, 0.3], r: [0, 0, 0.6] }));
  g.position.set(-5.2, 5.6, 1.8);
  // 光束（两段：激光器出射→折向鼓面），单独组便于开关
  beamGroup = new THREE.Group();
  beamGroup.add(mesh(box(1.6, 0.07, 0.07), CME.beamMat(), { p: [0.5, 0.25, 0], r: [0, 0, 0.14] }));
  beamGroup.add(mesh(box(3.6, 0.07, 0.07), CME.beamMat(), { p: [2.7, 0.05, -1.25], r: [0, -0.36, -0.08] }));
  beamGroup.position.set(-6.0, 6.3, 2.0);
  beamGroup.visible = false;
  machine.add(beamGroup);
}

/* 显影辊+显影仓（鼓前上方贴面） */
function developBuild() {
  const g = partGroup(machine, 'develop');
  developRoll = mesh(cyl(0.78, 0.78, DRUM_LEN, 18), CME.developMat(), { p: [0, 0, 0], r: [0, 0, Math.PI / 2] });
  g.add(developRoll);
  g.add(mesh(box(2.2, 1.5, 2.0), CME.frameEdge(), { p: [0.7, 1.4, 0] })); // 显影仓
  g.position.set(1.9, 7.3, -0.4);
}

/* 墨粉盒（机身右上，带灌装口） */
function hopperBuild() {
  const g = partGroup(machine, 'hopper');
  g.add(mesh(box(2.8, 1.3, 1.8), CME.hopperMat(), { p: [0, 0, 0], cast: true }));
  g.add(mesh(cyl(0.34, 0.34, 0.5, 12), CME.tonerMat(), { p: [0.9, 0.85, 0] })); // 灌装口
  g.add(mesh(box(0.5, 0.9, 0.9), CME.tonerMat(), { p: [-1.5, -1.0, 0] })); // 出粉口朝显影仓
  g.position.set(5.2, 8.6, -0.4);
}

/* 转印辊（鼓正下方贴面） */
function transferBuild() {
  const g = partGroup(machine, 'transfer');
  transferRoll = mesh(cyl(0.55, 0.55, DRUM_LEN, 18), CME.transferMat(), { p: [0, 0, 0], r: [0, 0, Math.PI / 2] });
  g.add(transferRoll);
  g.add(mesh(box(0.5, 0.9, 1.0), CME.frameEdge(), { p: [0, -0.7, 0] }));
  g.position.set(0, 3.45, -0.4);
}

/* 定影辊组（热辊上+压力辊下，机身左上内部） */
function fuseBuild() {
  const g = partGroup(machine, 'fuse');
  fuseHotMesh = mesh(cyl(0.6, 0.6, DRUM_LEN, 18), CME.fuseHot(), { p: [0, 0, 0], r: [0, 0, Math.PI / 2] });
  fuseHotMesh.material.userData.keepEmissive = true;
  fuseHotMesh.material.emissive = new THREE.Color(0xd4581f);
  fuseHotMesh.material.emissiveIntensity = 0.6;
  g.add(fuseHotMesh);
  fusePressMesh = mesh(cyl(0.5, 0.5, DRUM_LEN, 18), CME.fusePress(), { p: [0, -1.3, 0], r: [0, 0, Math.PI / 2] });
  g.add(fusePressMesh);
  g.add(mesh(box(0.5, 2.6, 1.1), CME.frameEdge(), { p: [0.9, -0.6, 0] })); // 支架
  g.position.set(-4.6, 5.9, -0.4);
}

/* 输纸道（进纸盒+纸堆+导纸板，右侧入纸） */
function feedBuild() {
  const g = partGroup(machine, 'feed');
  g.add(mesh(box(3.4, 0.5, 2.6), CME.frameEdge(), { p: [0, 0, 0], cast: true })); // 进纸盒
  g.add(mesh(box(2.8, 0.35, 2.0), CME.paperMat(), { p: [0, 0.4, 0] }));           // 纸堆
  g.add(bakedMesh([ // 导纸板（进纸斜坡+转印前导板）
    [box(2.6, 0.12, 1.6), -2.3, 0.55, 0, 0, 0, 0.18],
    [box(2.4, 0.12, 1.6), -5.0, 2.2, 0, 0, 0, 0.42],
  ], CME.dustBox()));
  g.position.set(6.4, 2.6, 0.6);
}

/* 清洁刮刀+废粉盒（鼓左下贴面） */
function cleanBuild() {
  const g = partGroup(machine, 'clean');
  g.add(mesh(box(DRUM_LEN, 1.3, 0.22), CME.cleanBlade(), { p: [0, 0.55, 0], r: [0, 0, 0.32], cast: true })); // 刮刀（沿鼓轴向长条）
  g.add(mesh(box(1.5, 1.3, 1.9), CME.dustBox(), { p: [-0.4, -0.5, 0], cast: true })); // 废粉盒
  g.position.set(-1.5, 4.35, -0.4);
}

/* 控制面板（前脸右上） */
function panelBuild() {
  const g = partGroup(machine, 'panel');
  g.add(mesh(box(3.6, 1.2, 0.3), CME.panelMat(), { p: [0, 0, 0], cast: true }));
  g.add(mesh(box(1.4, 0.55, 0.1), CME.mirrorMat(), { p: [-0.8, 0.1, 0.18] })); // 显示窗
  const dots = [];
  for (let i = 0; i < 4; i++) dots.push([box(0.3, 0.3, 0.1), 0.5 + (i % 2) * 0.5, (i < 2 ? 0.22 : -0.22), 0.18]);
  g.add(bakedMesh(dots, CME.developMat()));
  g.position.set(3.6, 8.8, 3.6);
}

/* 出纸托盘（左侧外） */
function trayBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(box(4.6, 0.14, 2.4), CME.frameEdge(), { p: [0, 0, 0], r: [0, 0, -0.28], cast: true }));
  g.add(mesh(box(0.5, 0.7, 2.4), CME.frameEdge(), { p: [2.0, 0.5, 0], r: [0, 0, -0.28] })); // 挡纸沿
  g.position.set(-8.6, 3.1, 0.6);
  machine.add(g);
}

/* 状态灯（机顶塔灯：立杆+灯罩） */
let lampMesh = null;
function lampBuild() {
  const g = new THREE.Group();
  g.name = 'part-none';
  g.add(mesh(cyl(0.08, 0.14, 0.9, 10), CME.frameEdge(), { p: [0, 0.45, 0] }));
  lampMesh = mesh(cyl(0.42, 0.42, 0.62, 12), CME.lampG(), { p: [0, 1.2, 0] });
  lampMesh.material.userData.keepEmissive = true;
  g.add(lampMesh);
  g.position.set(4.6, 9.8, 1.4);
  machine.add(g);
}

/* 掉粉粒子（Points，掉粉告警态显示于托盘上方） */
function dustBuild() {
  const n = 42;
  const pos = new Float32Array(n * 3);
  let seed = 20261123;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < n; i++) {
    pos[i * 3] = -9.4 + rnd() * 2.6;
    pos[i * 3 + 1] = 3.6 + rnd() * 1.3;
    pos[i * 3 + 2] = -0.3 + rnd() * 1.8;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustPoints = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xd03527, size: 0.26, sizeAttenuation: true }));
  dustPoints.visible = false;
  machine.add(dustPoints);
}

/* 样张（纸张，纸面动态纹理+路径动画） */
const PAPER_WAY = [
  new THREE.Vector3(6.4, 3.25, 0.6),   // 进纸盒顶
  new THREE.Vector3(3.4, 3.1, 0.2),    // 输纸斜坡
  new THREE.Vector3(0.1, 3.75, -0.4),  // 转印间隙（贴鼓）
  new THREE.Vector3(-2.8, 4.7, -0.3),  // 转印→定影导板
  new THREE.Vector3(-4.2, 5.55, -0.4), // 定影间隙
  new THREE.Vector3(-7.0, 4.3, 0.3),   // 出纸斜落
  new THREE.Vector3(-8.55, 3.45, 0.6), // 托盘
];
const PAPER_STEP_ANCHOR = [0, 1, 1, 1, 2, 4, 6, 6]; // demoStep → 纸张路径锚点（0~6）
function sheetBuild() {
  sheetGroup = partGroup(machine, 'sheet');
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  CME.sheetTex = tex;
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.02 });
  sheetMesh = mesh(box(4.2, 0.06, 2.9), faceMat, { p: [0, 0, 0] });
  sheetMesh.material.userData.keepEmissive = true;
  sheetGroup.add(sheetMesh);
  sheetGroup.position.copy(PAPER_WAY[0]);
  drawSheetFace();
}

/* 确定性伪随机（掉粉屑固定分布） */
function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 鼓面纹理：phase 0 原始 /1 充电电荷层 /2 曝光潜像 /3 显影墨粉像 /4 转印后残粉 /6 清洁完毕 */
function drawDrumFace(phase) {
  const g = CME.drumFaceTex ? CME.drumFaceTex.image.getContext('2d') : null;
  if (!g) return;
  g.fillStyle = '#8fa2ab';
  g.fillRect(0, 0, 256, 64);
  if (phase >= 1 && phase <= 4) {
    g.fillStyle = 'rgba(96,214,186,0.5)'; // 充电电荷层（青）
    g.fillRect(0, 0, 256, 64);
  }
  if (phase === 2) {
    g.fillStyle = 'rgba(240,255,250,0.9)'; // 曝光潜像（明区放电虚像点阵）
    const rnd = mulberry(7);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (rnd() > 0.35) g.fillRect(20 + c * 44, 9 + r * 11, 30, 5);
  }
  if (phase === 3) {
    g.fillStyle = '#17191d'; // 显影后墨粉像（黑）
    g.fillRect(20, 9, 150, 9); // 标题行
    const rnd = mulberry(7);
    for (let r = 1; r < 5; r++) for (let c = 0; c < 5; c++) if (rnd() > 0.35) g.fillRect(20 + c * 44, 9 + r * 11, 30, 5);
  }
  if (phase === 4) {
    g.fillStyle = 'rgba(23,25,29,0.3)'; // 转印后残粉微痕
    const rnd = mulberry(7);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (rnd() > 0.5) g.fillRect(22 + c * 44, 10 + r * 11, 26, 4);
  }
  CME.drumFaceTex.needsUpdate = true;
}

/* 纸面纹理：stage 由 demoStep+powder 决定（转印得像→定影固化→掉粉标记） */
function drawSheetFace() {
  const g = CME.sheetTex ? CME.sheetTex.image.getContext('2d') : null;
  if (!g) return;
  g.fillStyle = '#f2f1ea';
  g.fillRect(0, 0, 256, 128);
  const transferred = demoStep >= 4;
  const fused = demoStep >= 5;
  if (transferred) {
    g.fillStyle = fused ? '#1a1c20' : '#6a6d73';
    g.fillRect(28, 18, 130, 12); // 标题
    const rnd = mulberry(7);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) if (rnd() > 0.3) g.fillRect(28 + c * 68, 44 + r * 12, 52, 6);
    g.strokeStyle = fused ? '#1a1c20' : '#6a6d73';
    g.lineWidth = 3;
    g.strokeRect(24, 14, 208, 96);
  }
  if (state.powder) {
    const rnd = mulberry(99);
    g.fillStyle = '#c23a2e';
    for (let i = 0; i < 46; i++) {
      const x = 30 + rnd() * 190, y = 20 + rnd() * 90;
      g.fillRect(x, y, 3.4, 2.6);
    }
    g.fillStyle = 'rgba(194,58,46,0.5)';
    g.fillRect(96, 110, 64, 9); // 掉粉提示条
  }
  CME.sheetTex.needsUpdate = true;
}

const camTween = { on: false, t: 0, dur: 1.1, p0: null, p1: null, g0: null, g1: null };
/* ============================== 状态与工艺动态 ============================== */

const state = {
  alarm: null,
  powder: false,
};

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

/* 六步成像动画链（卡曼循环）：0 待机 /1 充电 /2 曝光 /3 显影 /4 转印 /5 定影 /6 清洁 /7 完成 */
const DEMO_NAME = ['待机', '充电', '曝光', '显影', '转印', '定影', '清洁', '完成'];
const DRUM_PHASE = [0, 1, 2, 3, 4, 4, 6, 6]; // demoStep → 鼓面 phase
const DEMO_DUR = 2.2;
let demoStep = 0, demoTimer = 0, demoPlaying = false;
let sheetFromIdx = 0;

function applyDemoVisuals() {
  drawDrumFace(DRUM_PHASE[Math.min(demoStep, 7)]);
  drawSheetFace();
  // 纸张位置：定格到该步锚点（播放中由 stepCopier 插值）
  const anchor = PAPER_STEP_ANCHOR[Math.min(demoStep, 7)];
  sheetGroup.position.copy(PAPER_WAY[anchor]);
  sheetGroup.rotation.z = anchor >= 6 ? -0.28 : anchor >= 4 ? 0.42 : anchor >= 2 ? 0.22 : 0.08;
  // 曝光光束（定格 ch2 教学：曝光步显示光束）
  beamGroup.visible = demoStep === 2;
  // 充电电晕微光
  chargeRoll.material.emissive.setHex(0x36c9ae);
  chargeRoll.material.emissiveIntensity = demoStep >= 1 ? 0.35 : 0;
  chargeRoll.material.userData.keepEmissive = true;
  // 定影热辊色温由 applyTemp 管
}

function runDemo() {
  demoStep = 0;
  demoTimer = 0;
  demoPlaying = true;
  sheetFromIdx = 0;
  applyDemoVisuals();
  toast('▶ 六步成像链播放：充电→曝光→显影→转印→定影→清洁', 'ok', 3200);
}

/* 定影温度 → 固化质量联动（工单双向落点） */
function applyTemp() {
  const powder = isPowder();
  state.powder = powder;
  // 热辊色温
  const k = THREE.MathUtils.clamp((P.temp - SPEC.tempMin) / (SPEC.tempMax - SPEC.tempMin), 0, 1);
  fuseHotMesh.material.emissiveIntensity = 0.12 + k * 1.15;
  // 告警分支
  if (powder) {
    setAlarm(`掉粉告警：定影温度 ${P.temp}°C 低于 ${SPEC.fuseMin}°C 下限——墨粉固化质量 Q=${calcQuality().toFixed(2)} 不足，样张掉粉，须调高定影温度`);
  } else if (state.alarm && state.alarm.includes('掉粉')) {
    clearAlarm();
    toast(`✓ 定影温度 ${P.temp}°C：固化质量 Q=${calcQuality().toFixed(2)} 恢复，掉粉告警解除`, 'ok', 3200);
  }
  dustPoints.visible = powder;
  lampMesh.material = powder ? CME.lampR() : CME.lampG();
  drawSheetFace();
  hudRefresh();
}

/* 低温注入/调温恢复（分支双向） */
function injectLow() { P.temp = 150; applyTemp(); }
function restoreTemp() { P.temp = SPEC.tempNom; applyTemp(); }

/* 固化质量复核 */
function checkFuse() {
  const ok = !state.powder;
  showEval('定影固化质量复核（教学口径）', [
    ['定影温度', `${P.temp} °C`, state.powder],
    ['固化质量 Q', calcQuality().toFixed(2), state.powder],
    ['掉粉判定', ok ? '固化合格 ✓' : '掉粉 ⚠', !ok],
    ['成像链位置', DEMO_NAME[Math.min(demoStep, 7)], false],
  ], ok ? `Q=${calcQuality().toFixed(2)} 在合格区——墨粉熔融渗入纸纤维，样张不掉粉。` : `T<${SPEC.fuseMin}°C 墨粉未熔透——调高定影温度至 180°C 附近后复印复测。`);
}

function stepCopier(dt) {
  // 六步链播放推进
  if (demoPlaying) {
    demoTimer += dt;
    // 纸张路径插值（转印/定影/出纸三步）
    const anchor = PAPER_STEP_ANCHOR[Math.min(demoStep, 7)];
    if (anchor !== sheetFromIdx) {
      const k = THREE.MathUtils.clamp(demoTimer / DEMO_DUR, 0, 1);
      const e = k * k * (3 - 2 * k);
      sheetGroup.position.lerpVectors(PAPER_WAY[sheetFromIdx], PAPER_WAY[anchor], e);
      sheetGroup.rotation.z = (anchor >= 4 ? 0.42 : 0.22) * e + (anchor >= 6 ? -0.28 : 0);
    }
    if (demoTimer >= DEMO_DUR) {
      demoTimer = 0;
      sheetFromIdx = PAPER_STEP_ANCHOR[Math.min(demoStep, 7)];
      demoStep += 1;
      if (demoStep > 7) { demoStep = 7; demoPlaying = false; }
      applyDemoVisuals();
      hudRefresh();
    }
  }
  // 旋转件：鼓/显影辊/转印辊/扫描棱镜（STILL 定格不动）
  if (!STILL) {
    const spin = demoPlaying || demoStep > 0 ? 1 : 0.25;
    drumSpin.rotation.x += dt * 0.9 * spin;
    developRoll.rotation.x += dt * 1.4 * (demoStep === 3 ? 2 : spin);
    transferRoll.rotation.x += dt * 1.1 * spin;
    prismMesh.rotation.y += dt * 6;
    if (beamGroup.visible) beamGroup.children[1].position.y = 1.05 + Math.sin(performance.now() * 0.006) * 0.25;
    if (dustPoints.visible) dustPoints.rotation.y = Math.sin(performance.now() * 0.001) * 0.08;
  }
}
function fastForward(sec) {
  const dtv = 0.05;
  for (let t = 0; t < sec; t += dtv) stepCopier(dtv);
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
  front: { pos: [4, 8, 24], tgt: [0, 5.2, 0] },
  side: { pos: [24, 8, 4], tgt: [0, 5.2, 0] },
  left: { pos: [-20, 9, 16], tgt: [-2, 5, 0] },
  right: { pos: [20, 9, 16], tgt: [2, 5, 0] },
  top: { pos: [0, 26, 8], tgt: [0, 4.5, 0] },
  near: { pos: [7, 8.5, 16], tgt: [0, 5.5, 0] },
  far: { pos: [26, 17, 32], tgt: [0, 4.5, 0] },
  'drum-near': { pos: [4.5, 8.5, 7], tgt: [0, 5.6, -0.4] },
  'laser-near': { pos: [-1.6, 8.8, 4.4], tgt: [-5.2, 5.6, 1.6] },
  'develop-near': { pos: [-2.6, 8.8, 3.2], tgt: [2.3, 7.2, -0.4] },
  'fuse-near': { pos: [-2.2, 9.6, 6.2], tgt: [-4.7, 5.5, -0.4] },
  'paper-near': { pos: [3.6, 5.6, 6.6], tgt: [4.9, 3.0, 0.4] },
  'clean-near': { pos: [-5.4, 6.2, 5.4], tgt: [-1.3, 4.6, -0.4] },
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
  { q: '静电成像（卡曼循环）六步的正确顺序是？', opts: ['曝光→充电→显影→转印→定影→清洁', '充电→曝光→显影→转印→定影→清洁', '充电→显影→曝光→定影→转印→清洁', '显影→充电→转印→曝光→清洁→定影'], correct: 1, why: '标准 5.1 表「静电成像基本原理」按充电原理→曝光原理→显影原理→转印原理→定影原理→清洁原理展开（本页六步动画链）——先给鼓面充电再曝光才是潜像。' },
  { q: '曝光步的作用是？', opts: ['把墨粉吸到鼓面', '激光扫过鼓面使明区电荷消除、留下静电潜像', '加热固化墨粉', '把纸送入机内'], correct: 1, why: '「曝光原理」：激光按图像数据扫描光导鼓，明区电荷消失形成不可见的静电潜像（扫描组件的工作程序）。' },
  { q: '定影温度不足（低于告警下限）的直接后果是？', opts: ['墨粉固化不良、样张掉粉', '感光鼓破裂', '纸张卡死', '颜色偏蓝'], correct: 0, why: '「定影原理」靠热辊加热熔融墨粉渗入纸纤维——温度不足墨粉浮于纸面即掉粉（本页 Q 教学式联动与分支演示）。' },
  { q: '复印机「感光鼓」常用的 OPC 鼓指？', opts: ['有机光导鼓', '陶瓷滚筒', '氧化铅鼓', '橡胶辊'], correct: 0, why: '标准 5.1 表第 6 项「静电成像光导鼓知识」：OPC drum＝有机光导（体）鼓——表面涂层光敏特性是充电/曝光的物理基础。' },
  { q: '转印辊在成像链中的作用是？', opts: ['给鼓面充电', '把鼓面墨粉像转移到纸上', '刮除残粉', '熔融墨粉'], correct: 1, why: '「转印原理」：纸张贴鼓面经过时，转印辊电场把墨粉像从鼓面拉附到纸上（标准 5.1 表「转印部件」）。' },
  { q: '清洁刮刀的作用是？', opts: ['给纸张对位', '刮除转印后鼓面残余墨粉防底灰', '加热墨粉', '压紧纸张'], correct: 1, why: '「清洁原理」：转印后鼓面残留墨粉由清洁刮刀刮入废粉盒——不清洁则下一张出现底灰（清洁组件装配技能）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '六步成像链、感光鼓、定影固化的要点都掌握了。' : '回看第 2/5/6 章，重点复习六步顺序与定影温度窗口。'}</p></div>`;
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
  P.temp = SPEC.tempNom;
  state.powder = false;
  demoStep = 0; demoTimer = 0; demoPlaying = false; sheetFromIdx = 0;
  applyDemoVisuals();
  applyTemp();
}
CHAPTERS.push({
  title: '复印设备与静电成像链',
  lesson: `<p>职业定义「使用专用设备、工具和仪器，<b>装配和调试静电成像</b>、喷墨成像……等图像采集和输出设备的人员」。静电复印机核心链：<b>感光鼓（OPC）+ 充电辊 + 激光曝光 + 显影 + 转印 + 定影 + 清洁</b>，机内循「卡曼循环」六步成像。</p><p>本页为复印机剖视工位：机身半透，能同时看到感光鼓、充电辊、激光单元、显影辊、转印辊、定影辊组与输纸道。左侧点选零部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选零部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['定影温度', 'tp'], ['固化质量', 'q'], ['成像链', 'ds'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tp', `${P.temp} °C`);
      hud.set('q', calcQuality().toFixed(2));
      hud.set('ds', DEMO_NAME[Math.min(demoStep, 7)]);
      hud.set('st', state.powder ? '掉粉 ⚠' : '正常 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(0); },
  cam: { pos: [4, 8, 24], tgt: [0, 5.2, 0] },
});
CHAPTERS.push({
  title: '充电与曝光：静电潜像',
  lesson: `<p><b>充电原理</b>：充电辊使光导鼓表面均匀带静电；<b>曝光原理</b>：激光扫描组件按图像数据扫过鼓面——明区电荷消失，形成不可见的<b>静电潜像</b>（标准 5.1 表：充电原理/曝光原理；扫描组件的工作程序）。OPC＝有机光导（体）鼓，表面光敏涂层是物理基础。</p><p>青色=充电电荷层，白色虚点=曝光潜像。点「播放六步成像链」从头看全流程。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('播放六步成像链', () => runDemo(), true));
    const hud = hudCard([
      ['充电辊', 'cg'], ['激光扫描', 'ls'], ['鼓面状态', 'df'], ['潜像', 'lt'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('cg', demoStep >= 1 ? '已充电 ✓' : '待充电');
      hud.set('ls', demoStep === 2 ? '扫描中' : demoStep > 2 ? '扫描完成' : '待扫描');
      hud.set('df', DEMO_NAME[Math.min(demoStep, 7)]);
      hud.set('lt', demoStep >= 2 ? '静电潜像 ✓' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(2); },
  cam: { pos: [-2, 8, 12], tgt: [-1, 5.8, 0] },
});
CHAPTERS.push({
  title: '显影与墨粉：潜像变可见',
  lesson: `<p><b>显影原理</b>：显影辊携带带电墨粉接近鼓面——墨粉被潜像电荷吸附，不可见潜像变成<b>可见墨粉像</b>（技能要求 4.1「显影部件」「能灌装墨粉」）。<b>墨粉知识</b>（标准 5.1 表第 5 项）：墨粉分类/化学成分/储存注意事项；ATDC 自动墨粉浓度传感器监控浓度。</p><p>鼓面点阵此时已呈黑色墨粉像——与第 2 章白色潜像对比。</p>`,
  mount(c) {
    const hud = hudCard([
      ['显影辊', 'dv'], ['墨粉', 'tn'], ['鼓面像', 'df'], ['浓度监控', 'at'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dv', demoStep >= 3 ? '显影完成 ✓' : '待显影');
      hud.set('tn', '静电成像墨粉');
      hud.set('df', demoStep >= 3 ? '墨粉像（黑）' : demoStep >= 2 ? '潜像（虚）' : '原始');
      hud.set('at', 'ATDC 传感器');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(3); },
  cam: { pos: [7, 10.5, 9], tgt: [2, 7.2, -0.4] },
});
CHAPTERS.push({
  title: '转印与输纸道：像到纸',
  lesson: `<p><b>转印原理</b>：纸张经输纸道贴鼓面通过，转印辊电场把墨粉像从鼓面拉附到纸上（标准 5.1 表「输纸部件」「转印部件」的工作程序）。转印后鼓面仅剩<b>残粉</b>——留给第 6 章清洁。</p><p>观察样张路径：进纸盒 → 输纸斜坡 → 转印间隙 → 定影间隙 → 出纸托盘。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('播放六步成像链', () => runDemo(), true));
    const hud = hudCard([
      ['转印辊', 'tf'], ['样张位置', 'pp'], ['鼓面残粉', 'rs'], ['输纸道', 'fd'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tf', demoStep >= 4 ? '转印完成 ✓' : '待转印');
      const anchor = PAPER_STEP_ANCHOR[Math.min(demoStep, 7)];
      hud.set('pp', ['进纸盒', '输纸道', '转印间隙', '转印间隙', '定影段', '出纸中', '托盘', '托盘'][Math.min(demoStep, 7)]);
      hud.set('rs', demoStep >= 4 ? '有（待清洁）' : '—');
      hud.set('fd', '导板输送正常');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(4); },
  cam: { pos: [6, 7, 11], tgt: [0, 4.2, 0] },
});
CHAPTERS.push({
  title: '定影温度与固化质量联动',
  lesson: `<p><b>定影原理</b>：热辊加热+压力辊加压，墨粉熔融渗入纸纤维固化。<b>固化质量教学式</b>：Q = 1 − 0.5×|T−180|/30（180°C 满分）；<b>告警下限 160°C</b>——T<160°C 墨粉未熔透，样张掉粉（教学口径，页面注明；标准原文为「定影原理」概括描述）。</p><p>拖动温度滑块：热辊色温、Q 读数、样张固化判定三方联动；低于 160°C 即触发掉粉告警。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '定影温度', min: SPEC.tempMin, max: SPEC.tempMax, step: 5, value: P.temp, unit: ' °C', fmt: (v) => String(v), onInput: (v) => { P.temp = v; applyTemp(); this._sync(); } }));
    const hud = hudCard([
      ['定影温度', 'tp'], ['固化质量 Q', 'q'], ['窗口判定', 'win'], ['热辊色温', 'ht'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tp', `${P.temp} °C`);
      hud.set('q', calcQuality().toFixed(2));
      hud.set('win', state.powder ? '低于下限 ⚠' : '窗口内 ✓');
      hud.set('ht', P.temp >= 190 ? '高温（橙红）' : P.temp >= 165 ? '工作温（微橙）' : '低温');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(5); },
  cam: { pos: [-7.5, 9, 9], tgt: [-4, 5.5, -0.4] },
});
CHAPTERS.push({
  title: '清洁与掉粉分支（双向）',
  lesson: `<p><b>清洁原理</b>：清洁刮刀刮除转印后鼓面残粉收入废粉盒——不清洁则下一张底灰（技能要求「清洁刮刀」清洁组件）。<b>分支双向演示</b>：注入低温 150°C → <b>掉粉告警</b>+样张红色掉粉标记+警示灯红；调温恢复 180°C → 告警解除、标记消失。</p><p>这是印品图像质量检验的闭环：先看告警、再查定影温度、调整后复测样张。</p>`,
  mount(c) {
    c.appendChild(mkChips([['std', '标准定影 180°C'], ['low', '注入低温 150°C']], state.powder ? 'low' : 'std', (k) => { k === 'low' ? injectLow() : restoreTemp(); this._sync(); }));
    c.appendChild(mkWideBtn('固化质量复核', () => checkFuse(), true));
    const hud = hudCard([
      ['定影温度', 'tp'], ['固化质量 Q', 'q'], ['掉粉判定', 'pw'], ['处置', 'act'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('tp', `${P.temp} °C`);
      hud.set('q', calcQuality().toFixed(2));
      hud.set('pw', state.powder ? '掉粉 ⚠' : '固化合格 ✓');
      hud.set('act', state.powder ? '调温复测' : '—');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  enter() { demoSet(6); },
  cam: { pos: [4.0, 11, 13], tgt: [0, 5.4, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>本页六道题依次检查：六步顺序、曝光作用、定影掉粉、OPC 光导鼓、转印辊与清洁刮刀。六题全对，静电成像复印机的原理与制造要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkHint('六题单选随堂小测，边答边看解析'));
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
  },
  hud(c) { const h = hudCard([['题量', 'n'], ['最佳成绩', 'best']]); c.appendChild(h.el); h.set('n', `共 ${QUESTIONS.length} 题`); h.set('best', `${quiz.best}/${QUESTIONS.length}`); return h; },
  enter() { demoSet(7); },
  cam: { pos: [6, 10, 20], tgt: [0, 5, 0] },
});
function demoSet(step) {
  demoStep = THREE.MathUtils.clamp(step, 0, 7);
  demoPlaying = false;
  demoTimer = 0;
  sheetFromIdx = PAPER_STEP_ANCHOR[Math.min(demoStep, 7)];
  applyDemoVisuals();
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
    const key = 'edulab-gjcpa-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'drum-near', 'laser-near', 'develop-near', 'fuse-near', 'paper-near', 'clean-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 5) { P.temp = 150; state.powder = true; dustPoints.visible = true; lampMesh.material = CME.lampR(); } // 分支章注入低温告警态
    gotoChapter(i, true);
    const cam = CHAPTERS[i].cam;
    camera.position.set(...cam.pos);
    controls.target.set(...cam.tgt);
  } else if (valid.includes(SHOT)) {
    gotoChapter(0, true);
    if (SHOT === 'laser-near') demoSet(2); // 曝光步定格：激光束教学可视
    const c = VIEW_CAMS[SHOT];
    camera.position.set(...c.pos);
    controls.target.set(...c.tgt);
  } else {
    gotoChapter(0, true);
  }
  camTween.on = false;
  stepCopier(0.001);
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
  stepCopier(dt);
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

window.__gjCopierAssembly = {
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
  setParams(o) { Object.assign(P, o); applyTemp(); },
  runDemo,
  demoSet,
  injectLow,
  restoreTemp,
  checkFuse,
  fastForward,
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      temp: P.temp,
      quality: calcQuality(),
      powder: state.powder,
      alarm: state.alarm,
      demoStep,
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
  frameBuild();
  drumBuild();
  chargeBuild();
  laserBuild();
  developBuild();
  hopperBuild();
  transferBuild();
  fuseBuild();
  feedBuild();
  cleanBuild();
  panelBuild();
  trayBuild();
  lampBuild();
  dustBuild();
  sheetBuild();
  bindParts(machine);
  scene.add(machine);
  applyDemoVisuals();
  applyTemp();
  buildChapNav();
  initPicking();
  initLabels();
  initTools();
  applyStill();
  if (!STILL) gotoChapter(0);
  const ld = $('gjLoader');
  if (ld) { ld.classList.add('hide'); ld.style.opacity = '0'; ld.style.pointerEvents = 'none'; ld.style.display = 'none'; }
  animate();
  window.__gjCopierAssembly.ready = true;
}
try {
  boot();
} catch (err) {
  console.error('[gj-copier-assembly] boot failed:', err);
}
window.addEventListener('resize', onResize);
