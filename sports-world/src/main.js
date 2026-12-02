// 主入口：场景初始化、状态机、相机、输入与主循环

import * as THREE from 'three';
import { World, LAYOUT } from './world.js';
import { Player } from './player.js';
import { UI } from './ui.js';
import { SportsManager } from './sports.js';
import * as S from './state.js';
import { initAudio, sfx } from './audio.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 600);
camera.position.set(0, 8, 28);
camera.lookAt(0, 1, 0);

const world = new World(scene);
const player = new Player(scene);
player.teleport(0, 8, Math.PI);

const ui = new UI();
const sports = new SportsManager({
  scene,
  camera,
  player,
  ui,
  onFinish: handleFinish
});

/* ===================== 状态 ===================== */
let mode = 'start'; // start | explore | sport | result
let paused = false;
let activeZone = null;
let returnPos = null;
let locked = false;
let pauseOpenedAt = -9999;

const keys = Object.create(null);

// 第三人称相机
let camYaw = 0;
let camPitch = 0.30;
const camDist = 7.6;

/* ===================== 初始化 ===================== */
S.loadState();
ui.bind({
  onStart: handleStart,
  onSelect: handleSelect,
  onResultBack: handleResultBack,
  onResume: closePause,
  onReset: handleReset,
  onClosePanel: () => closePanel()
});

ui.showStart(true, S.hasProgress());
ui.updateHud();
ui.drawMinimap(player.position, { x: 0, z: -6.5 });

if (S.hasProgress()) {
  player.teleport(0, 8, Math.PI);
}

/* ===================== 流程 ===================== */

function handleStart() {
  initAudio();
  ui.showStart(false);
  if (!S.state.mainSport) {
    ui.showSelect(true);
  } else {
    startExplore();
  }
}

function handleSelect(id) {
  if (!S.SPORTS[id]) return;
  S.state.mainSport = id;
  S.saveState();
  ui.showSelect(false);
  ui.toast(`已选择主修项目：${S.SPORTS[id].icon} ${S.SPORTS[id].name}`, 'quest');
  startExplore();
  setTimeout(() => {
    ui.toast('靠近球场按 E 开始训练，主线任务只是引导，随时可以自由练习', '');
  }, 900);
}

function startExplore() {
  mode = 'explore';
  paused = false;
  player.locked = false;
  player.teleport(0, 8, Math.PI);
  camYaw = 0;
  camPitch = 0.30;
  snapCamera();
  ui.showSelect(false);
  ui.hideResult();
  ui.showHud(true);
  ui.showSportHud(false);
  ui.hideSportUI();
  ui.showPause(false);
  ui.updateHud();
  ui.toast('欢迎来到体育公园', 'good');
  requestLock();
}

function handleReset() {
  S.resetState();
  window.location.reload();
}

/* ===================== 训练 ===================== */

function startTraining(id) {
  if (mode !== 'explore') return;
  if (S.state.stamina < 12) {
    ui.toast('体力不足，先休息一下再训练', 'warn');
    return;
  }
  returnPos = { x: player.position.x, z: player.position.z, facing: player.facing };
  mode = 'sport';
  activeZone = null;
  player.locked = true;
  ui.setPrompt(null);
  ui.showHud(false);
  ui.showSportHud(true);
  ui.setCountdown(null);
  sports.start(id);
  requestLock();
}

function handleFinish(result) {
  if (mode !== 'sport') return;
  sports.stop();
  ui.hideSportUI();
  ui.showSportHud(false);
  ui.showHud(false);

  // 成长结算
  S.recordTraining(result.sportId, result);
  const beforeLevel = S.state.skills[result.sportId].level;
  const beforeGrowth = S.state.growth;
  const expRes = S.addSkillExp(result.sportId, result.exp || 0);
  const quests = S.checkQuests();
  const afterLevel = S.state.skills[result.sportId].level;
  const growthGained = S.state.growth - beforeGrowth;
  S.saveState();

  mode = 'result';
  ui.showResult({
    ...result,
    expGained: expRes.gained,
    growthGained: Math.round(growthGained),
    levelUp: { levelUp: afterLevel > beforeLevel, from: beforeLevel, to: afterLevel }
  });

  if (afterLevel > beforeLevel) sfx.levelup();
  quests.forEach((q, i) => {
    setTimeout(() => ui.toast(`主线任务完成：${q.title}`, 'quest'), 600 + i * 500);
    setTimeout(() => sfx.quest(), 650 + i * 500);
  });

  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function handleResultBack() {
  ui.hideResult();
  mode = 'explore';
  player.locked = false;
  if (returnPos) player.teleport(returnPos.x, returnPos.z, returnPos.facing);
  else player.teleport(0, 8, Math.PI);
  S.state.stamina = Math.min(S.maxStamina(), S.state.stamina + 25);
  S.saveState();
  ui.showHud(true);
  ui.showSportHud(false);
  ui.updateHud();
  snapCamera();
  requestLock();
}

function exitTraining() {
  if (mode !== 'sport') return;
  sports.stop();
  ui.hideSportUI();
  ui.showSportHud(false);
  mode = 'explore';
  player.locked = false;
  if (returnPos) player.teleport(returnPos.x, returnPos.z, returnPos.facing);
  else player.teleport(0, 8, Math.PI);
  ui.showHud(true);
  ui.updateHud();
  snapCamera();
  ui.toast('已退出训练，训练进度未保存', 'warn');
}

/* ===================== 暂停与面板 ===================== */

function openPause() {
  if (paused) return;
  paused = true;
  pauseOpenedAt = performance.now();
  ui.showPause(true);
  ui.setPrompt(null);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function closePause() {
  paused = false;
  pauseOpenedAt = -9999;
  ui.showPause(false);
  requestLock();
}

function openPanel(name) {
  if (mode !== 'explore') return;
  paused = true;
  pauseOpenedAt = performance.now();
  ui.showPanel(name);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function closePanel() {
  paused = false;
  pauseOpenedAt = -9999;
  ui.hidePanels();
  requestLock();
}

function handleEscape() {
  if (performance.now() - pauseOpenedAt < 380) return;
  if (mode === 'result') return;
  if (mode === 'sport') { exitTraining(); return; }
  if (ui.panelOpen()) { closePanel(); return; }
  if (paused) { closePause(); return; }
  if (mode === 'explore') openPause();
}

/* ===================== 输入 ===================== */

function requestLock() {
  if (document.pointerLockElement === canvas) return;
  try {
    const p = canvas.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (e) {
    /* 浏览器可能拒绝，用户点击画面即可重新锁定 */
  }
}

document.addEventListener('pointerlockchange', () => {
  const isLocked = document.pointerLockElement === canvas;
  const was = locked;
  locked = isLocked;
  if (isLocked) return;
  if (!was) return;
  if (paused || ui.panelOpen()) return;
  if (mode === 'explore') openPause();
  else if (mode === 'sport') exitTraining();
});

document.addEventListener('pointerlockerror', () => {
  ui.toast('鼠标锁定失败，点击画面即可继续', 'warn');
});

document.addEventListener('mousemove', (e) => {
  if (!locked || paused) return;
  if (mode === 'explore') {
    camYaw -= e.movementX * 0.0024;
    camPitch = Math.max(-0.12, Math.min(1.05, camPitch + e.movementY * 0.0019));
  } else if (mode === 'sport') {
    sports.onMouseMove(e.movementX, e.movementY);
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (paused || mode === 'start' || mode === 'result') return;
  if (mode === 'sport') {
    if (!locked) { requestLock(); return; }
    sports.onMouseDown();
    return;
  }
  if (!locked) requestLock();
});

window.addEventListener('mouseup', (e) => {
  if (e.button !== 0) return;
  if (mode === 'sport' && !paused) sports.onMouseUp();
});

document.addEventListener('wheel', (e) => {
  if (mode === 'explore' && locked && !paused) {
    // 预留：滚轮缩放（固定距离即可）
    e.preventDefault();
  }
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();

  if (e.code === 'Escape') {
    handleEscape();
    return;
  }

  if (e.repeat) {
    if (mode === 'explore') keys[e.code] = true;
    return;
  }

  if (mode === 'sport' && !paused) {
    sports.onKeyDown(e.code);
    return;
  }

  if (mode !== 'explore' || paused) return;

  keys[e.code] = true;

  if (e.code === 'KeyE' && activeZone) {
    startTraining(activeZone.id);
  } else if (e.code === 'KeyK') {
    openPanel('skills');
  } else if (e.code === 'KeyJ') {
    openPanel('quests');
  } else if (e.code === 'Space') {
    player.jump();
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ===================== 探索更新 ===================== */

function moveInput() {
  let fx = 0;
  let fz = 0;
  if (keys['KeyW']) fz -= 1;
  if (keys['KeyS']) fz += 1;
  if (keys['KeyA']) fx -= 1;
  if (keys['KeyD']) fx += 1;

  if (fx === 0 && fz === 0) return { x: 0, z: 0 };

  const fwdX = -Math.sin(camYaw);
  const fwdZ = -Math.cos(camYaw);
  const rightX = Math.cos(camYaw);
  const rightZ = -Math.sin(camYaw);

  // 屏幕前后 -> 世界
  let mx = fwdX * (-fz) + rightX * fx;
  let mz = fwdZ * (-fz) + rightZ * fx;
  const len = Math.hypot(mx, mz) || 1;
  mx /= len;
  mz /= len;
  return { x: mx, z: mz };
}

function updateExplore(dt) {
  const mv = moveInput();
  const wantsSprint = (keys['ShiftLeft'] || keys['ShiftRight']) && (mv.x || mv.z) && S.state.stamina > 2;
  const moving = !!(mv.x || mv.z);

  if (wantsSprint) {
    S.spendStamina(8.5 * dt);
  } else {
    S.regenStamina(dt, moving ? 3.2 : 8.5);
  }

  player.update(dt, { moveX: mv.x, moveZ: mv.z, sprint: wantsSprint });
  updateOrbitCamera(dt);

  const zone = world.zoneAt(player.position);
  activeZone = zone;
  if (zone) {
    ui.setPrompt(`开始${S.SPORTS[zone.id].name}训练`);
  } else {
    ui.setPrompt(null);
  }
}

function updateOrbitCamera(dt) {
  const p = player.position;
  const target = new THREE.Vector3(p.x, p.y + 1.32, p.z);
  const off = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch)
  ).multiplyScalar(camDist);
  const desired = target.clone().add(off);
  camera.position.lerp(desired, Math.min(1, dt * 9));
  camera.lookAt(target);
}

function snapCamera() {
  const p = player.position;
  const target = new THREE.Vector3(p.x, p.y + 1.32, p.z);
  const off = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch)
  ).multiplyScalar(camDist);
  camera.position.copy(target).add(off);
  camera.lookAt(target);
}

/* ===================== 主循环 ===================== */

const clock = new THREE.Clock();
let hudAcc = 0;
let mapAcc = 0;

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (!paused) {
    if (mode === 'explore') {
      updateExplore(dt);
    } else if (mode === 'sport') {
      sports.update(dt);
    }
    world.update(dt);
  }

  if (mode === 'explore' && !paused) {
    hudAcc += dt;
    mapAcc += dt;
    if (hudAcc >= 0.1) { ui.updateHud(); hudAcc = 0; }
    if (mapAcc >= 0.12) { ui.drawMinimap(player.position, { x: 0, z: -6.5 }); mapAcc = 0; }
  }

  renderer.render(scene, camera);
}

loop();

// 首次相机对准
snapCamera();
