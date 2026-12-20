/* EduLab · 工匠学院 lab-gj-auto-panel-repair.js — 汽车钣金修复三维互动实训（汽车维修方向）
   自研实现：three.js r170 程序化建模，零外部资产、零外部模型（在 gj 精简骨架上整编，场景为钣金工位重建）。
   培训依据：〈汽车车身钣金修复〉教学参考口径，国家职业标准文本未入库（汽车维修工钣金方向相关职业标准参用·教学口径，禁编造条目号），
     来源：人力资源社会保障部颁布（术语为车身钣金修复通用词）；
     累计拉拔量 L = F × n（N·次，教学式）；目标抬升 2400 N·次，残余凹陷 residual = max(0, 2 − L/1200)（mm）；
     过度拉拔分支双向：L > 3600 N·次 → 板面拉伸告警（凸起红热）/ 回窗 → 清警；
     页面读数为教学口径演示值（非真实工艺参数表）。
   教学核心：钣金工位（车门板+固定支架/拉拔器/打磨机/腻子刀/检测灯）+ 凹陷随拉拔收缩 + 过拉凸起红热。
   教学参数：拉拔力度 F 200~1200 N（标称 600）；拉拔次数 n 0~8 次（标称 4）；目标 L=2400、过拉阈值 3600。
   确定性截图：?still=1&shot=front|side|left|right|top|near|far|panel-near|puller-near|lamp-near|grinder-near|ch1..ch7[&theme=light|dark] */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ============================== 常量区 ============================== */

// 场景比例：1 单位 = 1 m
const SPEC = {
  fMin: 200, fMax: 1200, fNom: 600,   // 拉拔力度 N（标称 600）
  nMax: 8, nNom: 4,                    // 拉拔次数（标称 4）
  targetL: 2400, overL: 3600,          // 目标抬升 / 过拉阈值（N·次）
};

const P = { f: SPEC.fNom, n: 0, pulled: 0, stretch: false };
const state = { alarm: null };

// 累计拉拔量（教学式）：L = F × n
const calcL = () => Math.round(P.f * P.n);
// 残余凹陷（教学式）：residual = max(0, 2 − L/1200)（mm）
const calcR = () => +Math.max(0, 2 - calcL() / 1200).toFixed(2);
// 平整度偏差（教学式）：dev = residual / 2 × 100%
const calcDev = () => +(calcR() / 2 * 100).toFixed(1);
// 过拉判定
const overPull = () => calcL() > SPEC.overL;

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
    if (loader) loader.innerHTML = '<div style="max-width:420px;text-align:center;line-height:1.8">当前浏览器不支持 WebGL2，无法渲染 3D 钣金工位。<br>请更换最新版 Chrome / Edge / Safari 后再试。</div>';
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
  controls.minDistance = 1.6;
  controls.maxDistance = 60;
  controls.target.set(0, 1, 0);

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
  floor: () => stdMat(0x8f959b, 0.85, 0.05),
  wall: () => stdMat(0x6d747c, 0.9, 0.05),
  bedIron: () => stdMat(0x5d6a5e, 0.6, 0.35),
  bench: () => stdMat(0x565d64, 0.45, 0.55),
  panelM: () => stdMat(0x3a6a9f, 0.35, 0.65),
  panelHot: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8453a, roughness: 0.45, emissive: 0x8a1a08, emissiveIntensity: 0.9 });
    m.userData.keepEmissive = true;
    return m;
  },
  dent: () => stdMat(0x1d2732, 0.8, 0.2),
  bulge: () => stdMat(0xd8b53a, 0.5, 0.3),
  steel: () => stdMat(0xb9bfc6, 0.32, 0.85),
  steelD: () => stdMat(0x565d64, 0.4, 0.7),
  puller: () => stdMat(0xd8453a, 0.4, 0.3),
  rubber: () => stdMat(0x14171a, 0.85, 0.05),
  grinder: () => stdMat(0x2b3238, 0.45, 0.5),
  disc: () => stdMat(0xd8b53a, 0.4, 0.5),
  putty: () => stdMat(0xe8e4d8, 0.9, 0.05),
  lampBar: () => new THREE.MeshStandardMaterial({ color: 0xfff2d8, roughness: 0.2, emissive: 0xfff2d8, emissiveIntensity: 1.2 }),
  lampStand: () => stdMat(0x2b3238, 0.55, 0.4),
  screenFace: () => new THREE.MeshBasicMaterial({ color: 0x10161a }),
  panelFace: () => stdMat(0xe8e4d8, 0.6, 0.1),
  handle: () => stdMat(0x37c46f, 0.4, 0.1),
  dial: () => stdMat(0x2b3238, 0.5, 0.5),
  line: () => stdMat(0xe8e4d8, 0.8, 0.0),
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

/* 部件注册表（点选识别 + 标签，≥8） */
const partByKey = {};
const PARTS = [
  { key: 'panel', name: '车门板（待修板件）', anchor: [0, 1.05, 0], desc: '车门板：固定在支架上的待修板件——本页前缘有凹陷区，拉拔修复目标是恢复原曲面（平整度偏差 ≤5% 教学窗口）。' },
  { key: 'stand', name: '固定支架', anchor: [-0.9, 0.5, 0], desc: '固定支架：夹持板件防止拉拔时晃动——支架松动会让拉拔力白费还打滑，作业前先复核夹持（教学口径）。' },
  { key: 'dent', name: '凹陷区', anchor: [0.55, 1.2, 0.1], desc: '凹陷区：撞击形成的下陷——拉拔前先判断损伤范围，漆面完好可用免喷漆拉拔，折损线过深要换板（教学口径）。' },
  { key: 'puller', name: '拉拔器（吸盘式）', anchor: [0.55, 1.45, 0.3], desc: '拉拔器：吸盘吸住凹陷中心、按设定力度 F 反复拉抬——「小力多次」优于「大力一次」，过拉会拉伸板面（本页分支演示）。' },
  { key: 'bulge', name: '过拉凸起', anchor: [0.55, 1.2, -0.1], desc: '过拉凸起：拉过头板面外凸——比凹陷更难修，只能敲回再精修；本页 L>3600 N·次触发（教学口径）。' },
  { key: 'lamp', name: '检测灯（LED 线光）', anchor: [1.6, 1.5, 0.8], desc: '检测灯：线状 LED 光斜照板面，借光影判断平整度——光影连续即平、折射突变即高低点，是钣金师的眼睛（教学口径）。' },
  { key: 'grinder', name: '打磨机', anchor: [-1.5, 0.85, 0.6], desc: '打磨机：拉拔后打磨焊点/凸起，配合腻子找平——打磨过度会磨穿板件，先粗磨后细磨（教学口径）。' },
  { key: 'screen', name: '工艺参数屏', anchor: [-1.9, 1.45, 0.3], desc: '工艺参数屏：设定拉拔力度 F 与次数 n——L=F×n 决定修复效果，目标 2400 N·次、过拉阈值 3600（本页教学）。' },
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

let station = new THREE.Group();
station.name = 'auto-panel-repair';

let pullerGroup = null;  // 拉拔器（随拉拔移动）
let dentMesh = null;     // 凹陷（随进度收缩）
let bulgeMesh = null;    // 过拉凸起（过拉时出现）
let lampMesh = null;     // 检测灯
let screenMesh = null;   // 工艺参数屏

let envMats = null;
function applySceneTheme() {
  if (!envMats) return;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  envMats.floor.color.set(dark ? 0x3a4048 : 0x8f959b);
  envMats.wall.color.set(dark ? 0x242a31 : 0x6d747c);
}
function floorBuild() {
  const mFloor = CM.floor(), mWall = CM.wall();
  envMats = { floor: mFloor, wall: mWall };
  station.add(mesh(box(10, 0.24, 8), mFloor, { p: [0, -0.12, 0], recv: true }));
  station.add(mesh(box(10, 5, 0.4), mWall, { p: [0, 2.5, -4.2], recv: true }));
  applySceneTheme();
}

function benchBuild() {
  // 工作台 + 固定支架
  station.add(mesh(box(3.2, 0.16, 1.6), CM.bench(), { p: [0, 0.72, 0], cast: true, recv: true, name: 'part-stand' }));
  station.add(mesh(box(3.4, 0.5, 1.7), CM.bedIron(), { p: [0, 0.25, 0], cast: true, recv: true, name: 'part-stand' }));
  for (const [x, z] of [[-0.85, 0], [0, 0], [0.85, 0]]) {
    station.add(mesh(box(0.12, 0.3, 0.35), CM.steelD(), { p: [x, 0.95, z], cast: true, name: 'part-stand' }));
  }
}

function panelBuild() {
  const g = partGroup(station, 'panel');
  g.add(mesh(box(2.0, 0.85, 0.08), CM.panelM(), { p: [0, 1.5, 0], cast: true, recv: true, name: 'part-panel' }));
  // 门框窗沿示意
  g.add(mesh(box(0.9, 0.5, 0.09), CM.panelFace(), { p: [-0.4, 1.72, 0], name: 'part-panel' }));
  g.add(mesh(box(0.8, 0.4, 0.1), CM.carGlass ? CM.carGlass() : stdMat(0x18232e, 0.25, 0.5), { p: [-0.4, 1.72, 0], name: 'part-panel' }));
  // 把手座
  g.add(mesh(box(0.18, 0.06, 0.1), CM.steel(), { p: [0.7, 1.2, 0.06], name: 'part-panel' }));
  // 凹陷区（下陷暗斑，随拉拔收缩）
  dentMesh = mesh(cyl(0.22, 0.26, 0.03, 20), CM.dent(), { r: [Math.PI / 2, 0, 0], p: [0.55, 1.5, 0.045], name: 'part-dent' });
  g.add(dentMesh);
  // 过拉凸起（默认隐藏）
  bulgeMesh = mesh(sphere(0.2), CM.bulge(), { p: [0.55, 1.5, 0.05], name: 'part-bulge' });
  bulgeMesh.scale.z = 0.4;
  bulgeMesh.visible = false;
  g.add(bulgeMesh);
}

function pullerBuild() {
  const g = partGroup(station, 'puller');
  pullerGroup = new THREE.Group();
  pullerGroup.position.set(0.55, 1.62, 0.35);
  pullerGroup.add(mesh(cyl(0.12, 0.14, 0.06, 18), CM.rubber(), { r: [Math.PI / 2, 0, 0], name: 'part-puller' }));
  pullerGroup.add(mesh(cyl(0.03, 0.03, 0.5, 12), CM.steel(), { p: [0, 0.22, 0], cast: true, name: 'part-puller' }));
  pullerGroup.add(mesh(box(0.14, 0.1, 0.14), CM.puller(), { p: [0, 0.5, 0], cast: true, name: 'part-puller' }));
  g.add(pullerGroup);
}

function lampBuild() {
  const g = partGroup(station, 'lamp');
  g.add(mesh(cyl(0.03, 0.04, 1.7, 10), CM.lampStand(), { p: [1.6, 0.85, 0.8], cast: true, name: 'part-lamp' }));
  g.add(mesh(box(0.06, 0.9, 0.06), CM.lampStand(), { r: [0.5, 0, 0], p: [1.6, 1.6, 0.6], cast: true, name: 'part-lamp' }));
  lampMesh = mesh(box(0.05, 0.8, 0.05), CM.lampBar(), { r: [0.5, 0, 0], p: [1.6, 1.6, 0.56], name: 'part-lamp' });
  g.add(lampMesh);
}

function toolsBuild() {
  const g = partGroup(station, 'grinder');
  g.add(mesh(box(0.16, 0.14, 0.3), CM.grinder(), { r: [0, 0, 0.9], p: [-1.5, 0.9, 0.6], cast: true, name: 'part-grinder' }));
  g.add(mesh(cyl(0.09, 0.09, 0.02, 16), CM.disc(), { r: [0, 0, 0.9], p: [-1.35, 0.98, 0.6], name: 'part-grinder' }));
  g.add(mesh(box(0.28, 0.03, 0.1), CM.putty(), { p: [-1.2, 0.82, 0.3], name: 'part-grinder' }));
  g.add(mesh(box(0.1, 0.03, 0.16), CM.steelD(), { p: [-0.9, 0.82, 0.2], name: 'part-grinder' }));
}

function screenBuild() {
  const g = partGroup(station, 'screen');
  screenMesh = mesh(box(0.5, 0.4, 0.04), CM.screenFace(), { r: [0, -0.7, 0], p: [-1.86, 1.48, 0.32], name: 'part-screen' });
  g.add(screenMesh);
  g.add(mesh(box(0.58, 0.48, 0.06), CM.panelFace(), { r: [0, -0.7, 0], p: [-1.81, 1.46, 0.28], cast: true, name: 'part-screen' }));
  g.add(mesh(box(0.08, 0.5, 0.08), CM.steelD(), { p: [-1.68, 1.0, 0.2], name: 'part-screen' }));
}
/* ============================== 状态与工艺动态 ============================== */

function setAlarm(msg) { state.alarm = msg; toast('⚠ ' + msg, 'warn', 4200); }
function clearAlarm() { state.alarm = null; }

function drawScreen() {
  if (!screenMesh) return;
  const cv = screenMesh.material.map ? screenMesh.material.map.image : null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d141a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#9fc8d8'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`F = ${P.f.toFixed(0)} N × n = ${P.n} 次`, 26, 58);
  ctx.fillText(`累计拉拔 L = ${calcL()} N·次（目标 2400）`, 26, 108);
  ctx.fillText(`残余凹陷 = ${calcR().toFixed(2)} mm`, 26, 158);
  ctx.fillStyle = '#35d8c8'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`平整度偏差 = ${calcDev().toFixed(1)} %`, 26, 212);
  ctx.fillStyle = P.stretch ? '#ff6b57' : '#4ad07e'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText(P.stretch ? '板面拉伸 ⚠ 过拉' : '板面状态 正常 ✓', 26, 268);
  ctx.fillStyle = '#6f93a8'; ctx.font = '24px sans-serif';
  ctx.fillText('过拉阈值 L = 3600 N·次（教学口径）', 26, 320);
  if (state.alarm) {
    ctx.fillStyle = '#ff6b57'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText('过拉告警', 330, 268);
  }
  screenMesh.material.map.needsUpdate = true;
}

function sphere(r) { return new THREE.SphereGeometry(r, 18, 14); }

function applyParams() {
  drawScreen();
  // 凹陷收缩：残余比例决定凹陷尺寸
  const k = Math.max(0.06, calcR() / 2);
  if (dentMesh) dentMesh.scale.set(k, 1, k);
  // 过拉凸起
  if (bulgeMesh) bulgeMesh.visible = P.stretch;
}

/* 拉拔动画：吸盘贴板→拉抬→回位 */
const pull = { on: false, phase: 'idle', t: 0 };
function startPull() {
  if (pull.on) return;
  if (P.stretch || state.alarm) { toast('⚠ 存在过拉告警——先把 L 调回 ≤3600 N·次', 'warn', 3200); return; }
  if (P.n >= SPEC.nMax) { toast('拉拔次数已到上限（8 次）——重置后可再练', '', 3000); return; }
  pull.on = true; pull.phase = 'attach'; pull.t = 0;
}
function stepPull(dt) {
  if (!pull.on) return;
  pull.t += dt;
  if (pull.phase === 'attach') {
    pullerGroup.position.z = 0.35 - Math.min(1, pull.t / 0.8) * 0.3;
    if (pull.t > 0.8) { pull.phase = 'pull'; pull.t = 0; }
  } else if (pull.phase === 'pull') {
    pullerGroup.position.y = 1.62 + Math.min(1, pull.t / 0.6) * 0.14;
    if (pull.t > 0.6) { pull.phase = 'release'; pull.t = 0; }
  } else if (pull.phase === 'release') {
    pullerGroup.position.y = 1.76 - Math.min(1, pull.t / 0.5) * 0.14;
    if (pull.t > 0.5) {
      pullerGroup.position.z = 0.35;
      pull.phase = 'idle'; pull.on = false;
      P.n += 1;
      if (overPull() && !(state.alarm && state.alarm.includes('拉伸'))) {
        P.stretch = true;
        setAlarm('板面拉伸告警：累计拉拔 L = ' + calcL() + ' N·次 超过过拉阈值 ' + SPEC.overL + '——板面外凸红热，只能敲回精修（教学口径）');
      } else if (P.n >= 4 && calcR() <= 0.02 && !P.stretch) {
        toast('✓ 凹陷已拉平：残余 ' + calcR().toFixed(2) + 'mm——转入打磨腻子工序（教学演示）', 'ok', 3600);
      }
      applyParams();
    }
  }
}

function stepAnim(dt) {
  stepPull(dt);
}

function setLine(o) {
  Object.assign(P, o);
  if (overPull() && !P.stretch) {
    P.stretch = true;
    setAlarm('板面拉伸告警：累计拉拔 L = ' + calcL() + ' N·次 超过过拉阈值 ' + SPEC.overL + '——板面外凸红热，只能敲回精修（教学口径）');
  } else if (!overPull() && P.stretch) {
    P.stretch = false;
    clearAlarm();
    toast('✓ 拉拔量回窗：L ≤ 3600 N·次——板面状态恢复', 'ok', 3000);
  }
  applyParams();
}

function doPull() { startPull(); }

function checkEval() {
  const bad = !!state.alarm || P.stretch;
  showEval('钣金工况复核（教学口径）', [
    ['拉拔力度 F', `${P.f.toFixed(0)} N`, false],
    ['拉拔次数 n', `${P.n} 次`, false],
    ['累计拉拔 L', `${calcL()} N·次`, P.stretch],
    ['残余凹陷', `${calcR().toFixed(2)} mm`, calcR() > 0.2],
    ['平整度偏差', `${calcDev().toFixed(1)} %`, calcDev() > 5],
    ['板面状态', P.stretch ? '过拉 ⚠' : '正常 ✓', P.stretch],
    ['告警', state.alarm ? '命中 ⚠' : '无 ✓', !!state.alarm],
  ], bad ? '存在过拉告警——把 F×n 调回 ≤3600 N·次；凹陷偏深时「小力多次」逼近目标 2400（教学式）。' : '板面窗口正常——力度与次数均在教学窗口内，可继续实操练习。');
}

function resetAll() {
  clearAlarm();
  P.f = SPEC.fNom; P.n = 0; P.stretch = false;
  pull.on = false; pull.phase = 'idle';
  pullerGroup.position.set(0.55, 1.62, 0.35);
  applyParams();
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


const camTween = { on: false, t: 0, dur: 1, p0: null, p1: null, g0: null, g1: null };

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
  front: { pos: [2.0, 1.8, 3.2], tgt: [0.2, 1.2, 0] },
  side: { pos: [3.4, 1.9, -1.9], tgt: [0.1, 1.15, 0] },
  left: { pos: [-3.0, 2.0, 2.0], tgt: [-1.2, 1.2, 0] },
  right: { pos: [3.0, 2.0, 1.7], tgt: [0.6, 1.15, 0] },
  top: { pos: [0.4, 4.2, 0.9], tgt: [0.1, 0.7, 0] },
  near: { pos: [1.3, 1.5, 1.9], tgt: [0.4, 1.3, 0] },
  far: { pos: [5.4, 3.1, 5.4], tgt: [0.1, 1.0, 0] },
  'panel-near': { pos: [1.05, 1.7, 1.3], tgt: [0.55, 1.45, 0] },
  'puller-near': { pos: [1.0, 1.95, 1.15], tgt: [0.55, 1.6, 0.3] },
  'lamp-near': { pos: [1.15, 1.8, 1.75], tgt: [1.6, 1.6, 0.7] },
  'grinder-near': { pos: [-0.9, 1.35, 1.5], tgt: [-1.45, 0.92, 0.6] },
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
    const hits = raycaster.intersectObjects(station.children, true);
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
  { q: '钣金拉拔修复的「小力多次」原则是指？', opts: ['每次大力拉一次到位', '较小力度 F 反复多次拉拔，逐步抬升凹陷', '只拉凹陷边缘', '拉完再敲回去'], correct: 1, why: 'L = F×n：小力多次可控性好、不易过拉——大力一次极易过头拉伸板面（本页联动与分支的教学落点）。' },
  { q: '本页教学式 L = F×n = 2400 N·次时残余凹陷为？', opts: ['2.0mm', '0mm——恰好拉平', '1.0mm', '0.5mm'], correct: 1, why: 'residual = max(0, 2 − L/1200)：L=2400 时 2−2=0——凹陷拉平，平整度偏差 0%（教学式演示）。' },
  { q: '本页过拉阈值 L>3600 N·次触发告警，过拉的后果是？', opts: ['凹陷变深', '板面被拉伸外凸——比凹陷更难修，只能敲回精修', '漆面更亮', '没有后果'], correct: 1, why: '过度拉拔让金属晶格拉伸、板面外凸——「凹陷好拉、凸起难修」，所以设过拉保护（本页双向演示）。' },
  { q: '检测灯（LED 线光）在钣金作业中的作用是？', opts: ['加热板件方便成型', '斜照板面借光影判断平整度', '给拉拔器充电', '固化腻子'], correct: 1, why: '线光斜照：光影连续即平、折射突变即高低点——肉眼+灯影是钣金平整度判定的主要手段（教学口径）。' },
  { q: '拉拔拉平后的下道工序是？', opts: ['直接喷漆', '打磨焊点/凸起 + 腻子找平，再做喷漆前处理', '立即交车', '重新拉拔一轮'], correct: 1, why: '钣金修复链条：拉拔成形 → 打磨 → 腻子找平 → 喷漆前处理——跳过打磨腻子会在漆面留下轮廓痕（教学口径）。' },
  { q: '凹陷拉拔前先要判断损伤范围，原因是？', opts: ['为了多收费', '漆面完好可免喷漆拉拔，折损线过深须换板——路径不同工艺不同', '拉拔器吸不住旧车', '与拉拔力度无关'], correct: 1, why: '损伤评估决定修复路径：免喷漆拉拔 vs 钣金喷漆 vs 换板——本页凹陷区点选说明即为评估起点（教学口径）。' },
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
  card.innerHTML = `<div class="q-result"><div class="q-progress">随堂检测完成</div><div class="big">${pct} 分</div><p>答对 ${quiz.score} / ${QUESTIONS.length} 题</p><p style="color:var(--text-faint);font-size:13px">${pct >= 80 ? '间隙/毛刺/卡模/卸料/导柱/料厚六关都过了，冲压模具岗位的要点就算过关。' : '回看第 4/5 章，重点复查间隙-毛刺联动与卡模保护这条安全主线。'}</p></div>`;
  const again = mkBtn('再来一次', () => { closeQuiz(); quizOpen(); });
  card.appendChild(again);
}
function closeQuiz() {
  quiz.open = false;
  const p = $('gjQuiz');
  if (p) p.remove();
}


CHAPTERS.push({
  title: '岗位与钣金修复认知',
  lesson: `<p>钣金岗位（汽车维修工·钣金方向·教学参考口径）的核心：会<b>评估损伤、会定拉拔参数、会判平整度、会防过拉</b>——「凹陷好拉、凸起难修」是本页安全主线。</p><p>工位布局：固定支架+车门板（前缘凹陷区）+ 拉拔器 + 检测灯（LED 线光）+ 打磨机与腻子刀 + 工艺参数屏。<b>本页读数均为教学口径演示</b>。点选部件查看说明。</p>`,
  mount(c) {
    c.appendChild(mkHint('点选部件查看说明 · 左侧大纲切章'));
    const hud = hudCard([
      ['拉拔力度', 'f'], ['已拉次数', 'n'], ['累计拉拔', 'l'], ['平整度偏差', 'dev'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('f', `${P.f.toFixed(0)} N`);
      hud.set('n', `${P.n} 次`);
      hud.set('l', `${calcL()} N·次`);
      hud.set('dev', `${calcDev().toFixed(1)} %`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [2.0, 1.9, 3.3], tgt: [0.2, 1.2, 0] },
});
CHAPTERS.push({
  title: '工位与板件结构',
  lesson: `<p>车门板结构：<b>外面板</b>（本页修复对象，前缘有凹陷区）+ <b>窗框</b> + <b>把手座</b>——板件用三点夹持固定在支架上，拉拔时不得晃动。</p><p>工位三件套：<b>检测灯</b>（光影判断平整度）、<b>拉拔器</b>（吸盘+拉杆）、<b>打磨机+腻子刀</b>（后道找平）——先照光评估、再定拉拔方案（教学口径）。</p>`,
  mount(c) {
    const hud = hudCard([
      ['板件', 'pl'], ['支架', 'st'], ['检测灯', 'lp'], ['打磨', 'gr'],
    ]);
    c.appendChild(hud.el);
    hud.set('pl', '外面板+窗框+把手座');
    hud.set('st', '三点夹持防晃动');
    hud.set('lp', 'LED 线光判平');
    hud.set('gr', '粗磨→细磨→腻子');
  },
  hud(c) { const h = hudCard([['部件', 'p'], ['点选', 'k']]); c.appendChild(h.el); h.set('p', '钣金工位八件'); h.set('k', '高亮+说明'); return h; },
  cam: { pos: [-2.3, 2.0, 2.7], tgt: [-0.4, 1.2, 0] },
});
CHAPTERS.push({
  title: '拉拔修复原理与流程',
  lesson: `<p>拉拔修复流程：<b>评估凹陷</b>（范围/漆面/折损线）→ 吸盘定位 → <b>按 F 拉抬</b>（每次抬升一点）→ 复检光影 → 逼近拉平 → <b>打磨腻子</b>。</p><p>点「拉拔演示」看全过程：吸盘贴板→拉抬→回位，凹陷随次数收缩——每拉一次 L 增加一份，残余凹陷按教学式递减（教学演示）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('拉拔演示（单次拉拔）', () => { doPull(); this._sync(); }, true));
    const hud = hudCard([
      ['拉拔器', 'pu'], ['凹陷', 'dn'], ['本杆状态', 'st'], ['次数', 'n'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      const names = { idle: '待机', attach: '吸盘贴板', pull: '拉抬', release: '回位' };
      hud.set('pu', pull.on ? names[pull.phase] : '待机');
      hud.set('dn', `残余 ${calcR().toFixed(2)} mm`);
      hud.set('st', P.stretch ? '过拉 ⚠' : '正常 ✓');
      hud.set('n', `${P.n} 次`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.35, 1.7, 2.1], tgt: [0.55, 1.45, 0.1] },
});
CHAPTERS.push({
  title: '力度-次数-平整度联动',
  lesson: `<p>教学式：<b>L = F×n</b>（累计拉拔量）；<b>残余 = max(0, 2 − L/1200) mm</b>；<b>平整度偏差 = 残余/2×100%</b>。</p><p>拖滑块看联动：F600×n4=2400 恰好拉平（偏差 0%）；F300×n4=1200 残余 1.0mm（偏差 50%）；F600×n8=4800 <b>过拉告警</b>——「力大不如次多」，逼近目标即停手（教学式演示）。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '拉拔力度 F', min: SPEC.fMin, max: SPEC.fMax, step: 50, value: P.f, unit: ' N', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ f: v }); this._sync(); } }));
    c.appendChild(mkSlider({ label: '拉拔次数 n', min: 0, max: SPEC.nMax, step: 1, value: P.n, unit: ' 次', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ n: v }); this._sync(); } }));
    const hud = hudCard([
      ['F × n', 'fn'], ['累计 L', 'l'], ['残余凹陷', 'r'], ['偏差', 'dev'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('fn', `${P.f.toFixed(0)} × ${P.n}`);
      hud.set('l', `${calcL()} N·次`);
      hud.set('r', `${calcR().toFixed(2)} mm`);
      hud.set('dev', `${calcDev().toFixed(1)} %`);
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [-1.1, 1.8, 1.6], tgt: [-1.82, 1.46, 0.3] },
});
CHAPTERS.push({
  title: '过度拉拔分支（双向）',
  lesson: `<p>过拉是钣金最贵的错误（教学口径主因：大力猛拉、次数失控）。本页演示：<b>L &gt; 3600 N·次 → 板面拉伸告警+凸起红热</b>。</p><p><b>双向演示</b>：把 n 拖到 7（F600→L4200）→ 屏显「板面拉伸⚠过拉」+ 凸起出现；拖回 5（L3000）→ 清警凸起消失。过拉后只能敲回再精修——比多拉两三次的工时贵一倍不止。</p>`,
  mount(c) {
    c.appendChild(mkSlider({ label: '拉拔次数 n（过拉阈值 L3600）', min: 0, max: SPEC.nMax, step: 1, value: P.n, unit: ' 次', fmt: (v) => v.toFixed(0), onInput: (v) => { setLine({ n: v }); this._sync(); } }));
    c.appendChild(mkWideBtn('拉拔演示', () => { doPull(); this._sync(); }, true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['L 判定', 'jd'], ['凸起', 'bg'], ['板面', 'pl'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('jd', P.stretch ? '过拉 ⚠' : '窗口内 ✓');
      hud.set('bg', bulgeMesh.visible ? '红热凸起 ⚠' : '无');
      hud.set('pl', P.stretch ? '拉伸 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.15, 1.75, 1.85], tgt: [0.55, 1.4, 0] },
});
CHAPTERS.push({
  title: '打磨腻子与前处理',
  lesson: `<p>拉平只是第一步：<b>打磨</b>（粗磨焊点→细磨过渡）→ <b>腻子</b>（薄刮多遍找平）→ <b>喷漆前处理</b>（除油/除尘/遮蔽）。点「拉拔演示」把凹陷拉平后，本页打磨机与腻子刀就是下道工序的主角。</p><p>质量要点（教学口径）：腻子每遍≤薄层、干透再磨；打磨勿磨穿板件；前处理不净会让漆面起泡脱落——「七分前处理、三分喷漆」。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('拉拔演示', () => { doPull(); this._sync(); }, true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['凹陷', 'dn'], ['板面', 'pl'], ['偏差', 'dev'], ['状态', 'st'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('dn', `残余 ${calcR().toFixed(2)} mm`);
      hud.set('pl', P.stretch ? '过拉 ⚠' : '正常 ✓');
      hud.set('dev', `${calcDev().toFixed(1)} %`);
      hud.set('st', calcR() <= 0.02 && !P.stretch ? '可转打磨 ✓' : '拉拔中');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [1.6, 1.5, 2.4], tgt: [0.2, 1.05, 0] },
});
CHAPTERS.push({
  title: '随堂检测',
  lesson: `<p>六道题依次检查：小力多次原则、L 教学式、过拉后果、检测灯作用、下道工序、损伤评估。六题全对，钣金岗位的要点就算过关（教学口径）。</p>`,
  mount(c) {
    c.appendChild(mkWideBtn('进入随堂检测', () => quizOpen(), true));
    c.appendChild(mkWideBtn('工况复核', () => checkEval(), false));
    const hud = hudCard([
      ['题量', 'n'], ['最佳成绩', 'best'], ['工况', 'wc'], ['告警', 'al'],
    ]);
    c.appendChild(hud.el);
    this._hud = hud;
    this._sync = () => {
      hud.set('n', `共 ${QUESTIONS.length} 题`);
      hud.set('best', `${quiz.best}/${QUESTIONS.length}`);
      hud.set('wc', state.alarm || P.stretch ? '带告警 ⚠' : '正常 ✓');
      hud.set('al', state.alarm ? '命中 ⚠' : '无 ✓');
    };
    this._sync();
  },
  hud(c) { c.appendChild(this._hud.el); return this._hud; },
  hudUpdate(h) { this._sync(); },
  cam: { pos: [4.6, 3.0, 4.6], tgt: [0.1, 1.0, 0] },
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
    const key = 'edulab-gjpr-acc-' + acc.dataset.acc;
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
  const valid = ['front', 'side', 'left', 'right', 'top', 'near', 'far', 'panel-near', 'puller-near', 'lamp-near', 'grinder-near'];
  const chM = SHOT.match(/^ch([1-7])$/);
  controls.enabled = false;
  if (chM) {
    const i = parseInt(chM[1], 10) - 1;
    if (i === 3) setLine({ f: 300, n: 4 });
    if (i === 4) setLine({ f: 600, n: 7 });
    if (i === 5) { P.n = 4; applyParams(); }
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
  drawScreen();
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
  stepLabels();
  renderer.render(scene, camera);
}
/* ============================== 启动 ============================== */

window.__gjAutoPanelRepair = {
  ready: false,
  scene: () => scene,
  gotoChapter,
  setLine,
  doPull,
  startPull,
  fastForward(sec) { const n = Math.round((sec || 1) / 0.05); for (let i = 0; i < n; i++) stepAnim(0.05); },
  quizOpen, quizAnswer: (i) => { const card = document.querySelector('#gjQuiz .quiz-card'); const b = card.querySelectorAll('.quiz-opt')[i]; if (b) b.click(); }, quizNext, closeQuiz,
  quiz: () => quiz,
  question: (i) => QUESTIONS[i],
  getState() {
    return {
      chapter: currentCh + 1,
      f: P.f, n: P.n,
      l: calcL(), r: calcR(), dev: calcDev(),
      stretch: P.stretch,
      phase: pull.phase,
      alarm: state.alarm,
      quizBest: quiz.best,
      calls: renderer.info.render.calls,
    };
  },
};

function boot() {
  initRenderer();
  buildEnv();
  onResize();
  floorBuild();
  benchBuild();
  panelBuild();
  pullerBuild();
  lampBuild();
  toolsBuild();
  screenBuild();
  drawScreenInit();
  bindParts(station);
  scene.add(station);
  P.stretch = overPull();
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
  new MutationObserver(applySceneTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.__gjAutoPanelRepair.ready = true;
}

try {
  boot();
} catch (err) {
  console.error('[gj-auto-panel-repair] boot failed:', err);
}

window.addEventListener('resize', onResize);
