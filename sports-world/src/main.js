// 主入口：场景初始化、状态机、相机、输入与主循环

import * as THREE from 'three';
import { World, LAYOUT } from './world.js?v=11';
import { Player } from './player.js?v=11';
import { UI } from './ui.js?v=11';
import { SportsManager } from './sports.js?v=11';
import * as S from './state.js?v=11';
import { initAudio, sfx, startMusic, setMusicDucked, startAmbient } from './audio.js?v=11';
import { currentSkin } from './state.js?v=11';

const canvas = document.getElementById('game');
const isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;

/** 移动端震动反馈 */
export function vibrate(ms = 30) {
  if (isTouch && navigator.vibrate) navigator.vibrate(ms);
}

// 移动端：尝试锁定横屏（需要用户交互后才能生效）
if (isTouch) {
  const tryLockLandscape = () => {
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  };
  document.addEventListener('touchstart', tryLockLandscape, { once: true });
  document.addEventListener('click', tryLockLandscape, { once: true });
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
// 尺寸交给 CSS（fixed inset:0 + 100%），这里只同步绘制缓冲，避免移动端地址栏导致画布超出屏幕
renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

/* 后处理：桌面端轻量泛光（让灯光、篮筐、计分牌更有质感）；移动端与低端设备自动跳过 */
let composer = null;
let bloomEnabled = !isTouch;
if (bloomEnabled) {
  (async () => {
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'),
        import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'),
        import('three/addons/postprocessing/OutputPass.js')
      ]);
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.34, 0.6, 0.86));
      composer.addPass(new OutputPass());
      syncViewport();
    } catch (err) {
      composer = null;
    }
  })();
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  62,
  (canvas.clientWidth || window.innerWidth) / (canvas.clientHeight || window.innerHeight),
  0.1,
  600
);
camera.position.set(0, 8, 28);
camera.lookAt(0, 1, 0);

const world = new World(scene);
// 应用当前皮肤
const skin = currentSkin();
const player = new Player(scene, { jersey: skin.jersey, shorts: skin.shorts, number: skin.number });
player.teleport(0, 8, Math.PI);

const ui = new UI();
const sports = new SportsManager({
  scene,
  camera,
  player,
  ui,
  world,
  vibrate,
  isTouch,
  slowmo: triggerSlowmo,
  onFinish: handleFinish
});

/* 进球/得分时的短促慢动作 */
let hitStop = 0;
function triggerSlowmo(power = 1) {
  hitStop = Math.max(hitStop, 0.16 + 0.1 * power);
}

/* ===================== 状态 ===================== */
let mode = 'start'; // start | explore | sport | result
let paused = false;
let activeZone = null;
let returnPos = null;
let locked = false;
let pauseOpenedAt = -9999;
let lastResultSport = null;
let lastResultMode = 'free';
let pendingSportId = null;
let trainMode = 'free';

const keys = Object.create(null);

// 第三人称相机
let camYaw = 0;
let camPitch = 0.30;
const camDist = 7.6;
const camRay = new THREE.Raycaster();
let introT = 1;
function startCameraIntro() { introT = 0; }

/* ===================== 初始化 ===================== */
S.loadState();
ui.bind({
  onStart: handleStart,
  onSelect: handleSelect,
  onResultBack: handleResultBack,
  onResultRetry: handleResultRetry,
  onResume: closePause,
  onReset: handleReset,
  onClosePanel: () => closePanel(),
  onModeSelect: chooseSportMode,
  onModeBack: closeSportMode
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
  startMusic();
  ui.showStart(false);
  if (!S.state.mainSport) {
    ui.showSelect(true);
  } else {
    startExplore();
    ui.toast('欢迎回来', 'good');
  }
}

function handleSelect(id) {
  if (!S.SPORTS[id]) return;
  S.state.mainSport = id;
  S.saveState();
  ui.showSelect(false);
  ui.toast(`已选择主修项目：${S.SPORTS[id].name}`, 'quest');
  startExplore();
}

function startExplore() {
  mode = 'explore';
  paused = false;
  player.locked = false;
  player.teleport(0, 8, Math.PI);
  camYaw = 0;
  camPitch = 0.30;
  startCameraIntro();
  snapCamera();
  startAmbient();
  ui.showSelect(false);
  ui.hideResult();
  ui.showHud(true);
  ui.showSportHud(false);
  ui.hideSportUI();
  ui.showPause(false);
  ui.updateHud();
  setActionLabel('explore');
  requestLock();
}

function handleReset() {
  S.resetState();
  window.location.reload();
}

/* ===================== 训练 ===================== */

/** 走到球场按 E / 点触屏「训练」：先选择训练方式 */
function openSportMode(id) {
  if (mode !== 'explore' || paused) return;
  if (S.state.stamina < 12) {
    ui.toast('体力不足，先休息一下再训练', 'warn');
    return;
  }
  // 羽毛球仍保持原样：直接开打，不需要选择模式
  if (id === 'badminton') {
    startTraining(id, 'free');
    return;
  }
  pendingSportId = id;
  paused = true;
  pauseOpenedAt = performance.now();
  setMusicDucked(true);
  ui.showMode(id);
  ui.setPrompt(null);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function closeSportMode() {
  if (!ui.modeOpen()) return;
  pendingSportId = null;
  paused = false;
  pauseOpenedAt = -9999;
  setMusicDucked(false);
  ui.hideMode();
  requestLock();
}

function chooseSportMode(m) {
  const id = pendingSportId;
  if (!id) return;
  pendingSportId = null;
  paused = false;
  pauseOpenedAt = -9999;
  setMusicDucked(false);
  ui.hideMode();
  startTraining(id, m === 'ai' ? 'ai' : 'free');
}

function startTraining(id, chosenMode = 'free') {
  if (mode !== 'explore') return;
  if (S.state.stamina < 12) {
    ui.toast('体力不足，先休息一下再训练', 'warn');
    return;
  }
  trainMode = chosenMode;
  returnPos = { x: player.position.x, z: player.position.z, facing: player.facing };
  mode = 'sport';
  activeZone = null;
  player.locked = false;
  ui.setPrompt(null);
  ui.showHud(false);
  ui.showSportHud(true);
  ui.setCountdown(null);
  sports.start(id, trainMode);
  setActionLabel(id);
  requestLock();
}

function handleFinish(result) {
  if (mode !== 'sport') return;
  lastResultSport = result.sportId;
  lastResultMode = trainMode;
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
  const unlock = unlockHint(result.sportId, afterLevel);
  if (unlock) setTimeout(() => ui.toast(unlock, 'quest'), 900);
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
  setActionLabel('explore');
  startCameraIntro();
  snapCamera();
  requestLock();
}

function exitTraining() {
  if (mode !== 'sport') return;
  sports.endTraining();
}

/** 结算界面「再来一次」：直接重新开始同一项目 */
function handleResultRetry() {
  if (!lastResultSport) return;
  ui.hideResult();
  mode = 'sport';
  activeZone = null;
  player.locked = false;
  ui.showHud(false);
  ui.showSportHud(true);
  ui.hideSportUI();
  S.state.stamina = Math.max(S.state.stamina, 40);
  S.saveState();
  trainMode = lastResultMode;
  sports.start(lastResultSport, trainMode);
  setActionLabel(lastResultSport);
  requestLock();
}

/* ===================== 暂停与面板 ===================== */

function openPause() {
  if (paused) return;
  paused = true;
  pauseOpenedAt = performance.now();
  setMusicDucked(true);
  ui.showPause(true);
  ui.setPrompt(null);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function closePause() {
  paused = false;
  pauseOpenedAt = -9999;
  setMusicDucked(false);
  ui.showPause(false);
  requestLock();
}

function openPanel(name) {
  if (mode !== 'explore') return;
  paused = true;
  pauseOpenedAt = performance.now();
  setMusicDucked(true);
  ui.showPanel(name);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function closePanel() {
  paused = false;
  pauseOpenedAt = -9999;
  setMusicDucked(false);
  ui.hidePanels();
  requestLock();
}

/** 技能等级达到阈值时提示解锁的新动作 */
function unlockHint(id, level) {
  if (id === 'football' && level === 2) return '解锁动作：弧线球（蓄力时左右摆动鼠标）';
  if (id === 'basketball' && level === 3) return '解锁动作：扣篮（靠近篮下按 Shift）';
  if (id === 'badminton' && level === 3) return '解锁战术：网前小球与假动作';
  return '';
}

function handleEscape() {
  if (performance.now() - pauseOpenedAt < 380) return;
  if (mode === 'result') return;
  if (ui.modeOpen()) { closeSportMode(); return; }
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
  if (isTouch) return;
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
    keys[e.code] = true;
    if (mode === 'sport' && !paused) sports.onKeyDown(e.code);
    return;
  }

  keys[e.code] = true;

  if (mode === 'sport' && !paused) {
    sports.onKeyDown(e.code);
    return;
  }

  if (mode !== 'explore' || paused) return;

  if (e.code === 'KeyE' && activeZone) {
    openSportMode(activeZone.id);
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

function syncViewport() {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  if (composer) {
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  }
}

window.addEventListener('resize', syncViewport);
window.addEventListener('orientationchange', () => setTimeout(syncViewport, 120));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncViewport);
}

/* ===================== 触屏控制 ===================== */
const touchMove = { x: 0, y: 0 };
let touchSprint = false;
const touchEl = document.getElementById('touch-ui');
const stickEl = document.getElementById('touch-stick');
const knobEl = document.getElementById('touch-knob');

// 自由摇杆状态：手指按在左半屏任意位置即以该点为圆心生成
const stick = { id: null, ox: 0, oy: 0 };

// 触屏动作按钮：根据项目动态改文案
let actionBtn = null;
const ACTION_LABELS = { explore: '训练', basketball: '投篮', football: '射门', badminton: '挥拍' };
function setActionLabel(id) {
  if (actionBtn) actionBtn.textContent = ACTION_LABELS[id] || '动作';
  // 羽毛球用「挑高」替换无用的「要球」
  const ballEl = document.getElementById('touch-ball');
  const liftEl = document.getElementById('touch-lift');
  if (ballEl) ballEl.classList.toggle('hidden', id === 'badminton');
  if (liftEl) liftEl.classList.toggle('hidden', id !== 'badminton');
}
let lastActionHint = 0;

function stickShow(x, y) {
  stick.ox = x;
  stick.oy = y;
  if (!stickEl) return;
  stickEl.style.left = `${x}px`;
  stickEl.style.top = `${y}px`;
  stickEl.classList.add('active');
  if (knobEl) knobEl.style.transform = 'translate(0px, 0px)';
}

function stickMove(x, y) {
  if (!stickEl) return;
  const max = stickEl.offsetWidth * 0.42;
  let dx = x - stick.ox;
  let dy = y - stick.oy;
  const len = Math.hypot(dx, dy);
  if (len > max) {
    dx = (dx / len) * max;
    dy = (dy / len) * max;
  }
  touchMove.x = dx / max;
  touchMove.y = -dy / max;
  if (knobEl) knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
}

function stickEnd() {
  stick.id = null;
  touchMove.x = 0;
  touchMove.y = 0;
  if (knobEl) knobEl.style.transform = 'translate(0px, 0px)';
  if (stickEl) stickEl.classList.remove('active');
}

if (isTouch && touchEl) {
  let lookPointer = null;
  let lastLook = { x: 0, y: 0 };

  // 左半屏按下 = 自由摇杆；右半屏按下 = 转视角
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || paused) return;
    if (mode !== 'explore' && mode !== 'sport') return;
    if (stick.id === null && e.clientX < window.innerWidth * 0.46) {
      stick.id = e.pointerId;
      stickShow(e.clientX, e.clientY);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    } else {
      lookPointer = e.pointerId;
      lastLook = { x: e.clientX, y: e.clientY };
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.id) {
      e.preventDefault();
      stickMove(e.clientX, e.clientY);
      return;
    }
    if (e.pointerId !== lookPointer) return;
    const dx = e.clientX - lastLook.x;
    const dy = e.clientY - lastLook.y;
    lastLook = { x: e.clientX, y: e.clientY };
    if (mode === 'explore') {
      camYaw -= dx * 0.005;
      camPitch = Math.max(-0.12, Math.min(1.05, camPitch + dy * 0.004));
    } else if (mode === 'sport') {
      sports.onMouseMove(dx, dy);
    }
  }, { passive: false });

  const releasePointer = (e) => {
    if (e.pointerId === stick.id) stickEnd();
    if (e.pointerId === lookPointer) lookPointer = null;
  };
  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);
  window.addEventListener('blur', stickEnd);

  // 统一的按压绑定：按住期间锁定指针，手指滑出按钮也不会丢事件
  const bindPress = (el, handlers) => {
    if (!el) return;
    let pid = null;
    let lastX = 0;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pid !== null) return;
      pid = e.pointerId;
      lastX = e.clientX;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      el.classList.add('pressed');
      vibrate(10);
      if (handlers.down) handlers.down(e);
    });
    const finish = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      el.classList.remove('pressed');
      if (handlers.up) handlers.up(e);
    };
    // 监听 window，确保滑出按钮后松手也能正确结束
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    if (handlers.move) {
      window.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        e.preventDefault();
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        handlers.move(dx, e);
      }, { passive: false });
    }
  };

  const actionEl = document.getElementById('touch-action');
  bindPress(actionEl, {
    down: () => {
      if (mode === 'sport') sports.onMouseDown();
      else if (mode === 'explore' && activeZone) openSportMode(activeZone.id);
      else if (mode === 'explore' && performance.now() - lastActionHint > 1600) {
        lastActionHint = performance.now();
        ui.toast('走到球场边再点「训练」开始', 'warn');
      }
    },
    up: () => { if (mode === 'sport') sports.onMouseUp(); },
    // 按住「动作」时左右滑动：篮球/足球可调整方向与弧线
    move: (dx) => { if (mode === 'sport' && !paused) sports.onMouseMove(dx, 0); }
  });

  const sprintEl = document.getElementById('touch-sprint');
  bindPress(sprintEl, {
    down: () => {
      touchSprint = true;
      // 篮球：按住冲刺键在篮下触发上篮/扣篮（等同端游 Shift）
      if (mode === 'sport') sports.onKeyDown('ShiftLeft');
    },
    up: () => { touchSprint = false; }
  });

  const ballEl = document.getElementById('touch-ball');
  bindPress(ballEl, { down: () => sports.onKeyDown('KeyR') });

  const liftEl = document.getElementById('touch-lift');
  bindPress(liftEl, { down: () => { if (mode === 'sport') sports.liftHit(); } });

  const escEl = document.getElementById('touch-esc');
  bindPress(escEl, {
    down: () => {
      if (mode === 'sport') exitTraining();
      else if (mode === 'explore') handleEscape();
    }
  });
  actionBtn = actionEl;
}

/* ===================== 探索更新 ===================== */

function moveInput() {
  let fx = 0;
  let fz = 0;
  if (keys['KeyW']) fz -= 1;
  if (keys['KeyS']) fz += 1;
  if (keys['KeyA']) fx -= 1;
  if (keys['KeyD']) fx += 1;

  // 触屏摇杆（y 向上为前进）
  if (Math.abs(touchMove.x) > 0.15) fx += touchMove.x;
  if (Math.abs(touchMove.y) > 0.15) fz -= touchMove.y;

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
  const wantsSprint = ((keys['ShiftLeft'] || keys['ShiftRight']) || touchSprint) && (mv.x || mv.z) && S.state.stamina > 2;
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

function resolveCameraObstacle(target, desired) {
  desired.y = Math.max(desired.y, 0.7);
  const dir = desired.clone().sub(target);
  const dist = dir.length();
  if (dist < 0.01) return;
  dir.divideScalar(dist);
  camRay.set(target, dir);
  camRay.far = dist;
  const hits = camRay.intersectObjects(world.cameraBlockers, true);
  if (hits.length && hits[0].distance < dist - 0.05) {
    desired.copy(target).addScaledVector(dir, Math.max(1.4, hits[0].distance - 0.35));
  }
}

function updateOrbitCamera(dt) {
  const p = player.position;
  const target = new THREE.Vector3(p.x, p.y + 1.32, p.z);
  const off = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch)
  ).multiplyScalar(camDist * (1 + 0.26 * (1 - introT)));
  const desired = target.clone().add(off);
  resolveCameraObstacle(target, desired);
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
  ).multiplyScalar(camDist * (1 + 0.26 * (1 - introT)));
  const desired = target.clone().add(off);
  resolveCameraObstacle(target, desired);
  camera.position.copy(desired);
  camera.lookAt(target);
}

/* ===================== 主循环 ===================== */

const clock = new THREE.Clock();
let hudAcc = 0;
let mapAcc = 0;
let perfTime = 0;
let perfFrames = 0;
let perfDone = false;

function loop() {
  requestAnimationFrame(loop);
  const rawDt = Math.min(clock.getDelta(), 0.05);
  // 得分瞬间的短促慢动作
  if (hitStop > 0) hitStop = Math.max(0, hitStop - rawDt);
  const dt = hitStop > 0 ? rawDt * 0.32 : rawDt;
  // 进入场地时的镜头推进
  if (mode === 'explore' && introT < 1) introT = Math.min(1, introT + rawDt / 1.1);

  if (!paused) {
    if (mode === 'explore') {
      updateExplore(dt);
    } else if (mode === 'sport') {
      const kf = (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0);
      const kr = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0);
      sports.update(dt, {
        forward: kf + (Math.abs(touchMove.y) > 0.15 ? touchMove.y : 0),
        right: kr + (Math.abs(touchMove.x) > 0.15 ? touchMove.x : 0),
        sprint: !!(keys['ShiftLeft'] || keys['ShiftRight']) || touchSprint,
        smash: !!(keys['ShiftLeft'] || keys['ShiftRight']) || touchSprint,
        lift: !!keys['KeyF']
      });
    }
    world.update(dt);
    if (world.weatherChanged) {
      world.weatherChanged = false;
      ui.toast(world.raining ? '下雨了，球速会变慢，注意手感' : '雨停了，天气放晴', world.raining ? 'warn' : 'good');
    }
  }

  if (mode === 'explore' && !paused) {
    hudAcc += dt;
    mapAcc += dt;
    if (hudAcc >= 0.1) { ui.updateHud(); hudAcc = 0; }
    if (mapAcc >= 0.12) { ui.drawMinimap(player.position, { x: 0, z: -6.5 }); mapAcc = 0; }
  }

  if (touchEl) {
    const showTouch = isTouch && !paused && (mode === 'explore' || mode === 'sport');
    touchEl.classList.toggle('hidden', !showTouch);
    if (!showTouch && stick.id !== null) stickEnd();
  }

  // 性能自适应：低帧率时降低分辨率并关闭阴影
  if (!perfDone) {
    perfTime += dt;
    perfFrames += 1;
    if (perfTime >= 4) {
      perfDone = true;
      const fps = perfFrames / perfTime;
      if (fps < 42) {
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
        bloomEnabled = false;
        composer = null;
      }
    }
  }

  if (composer && bloomEnabled) composer.render();
  else renderer.render(scene, camera);
}

/* ===================== 开场与交互音 ===================== */

function hideBoot() {
  const b = document.getElementById('boot');
  if (!b) return;
  b.classList.add('done');
  setTimeout(() => b.remove(), 700);
}
setTimeout(hideBoot, 900);
window.addEventListener('load', () => setTimeout(hideBoot, 250));

// 所有主按钮统一点击音
document.addEventListener('pointerdown', (e) => {
  const t = e.target.closest && e.target.closest('.btn, .sport-card, .panel-close');
  if (t && !t.disabled) sfx.click();
}, true);

// 首次相机对准
snapCamera();

loop();

