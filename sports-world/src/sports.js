// 三大体育项目玩法：篮球自由投篮 / 足球自由带球射门 / 羽毛球隔网对打
// 玩家可在场地内自由移动，球有真实飞行、落地、捡球与得分反馈

import * as THREE from 'three';
import { LAYOUT } from './world.js?v=12';
import { state, spendStamina, regenStamina, maxStamina, checkAchievements, currentSkin } from './state.js?v=12';
import { sfx } from './audio.js?v=12';
import { Player } from './player.js?v=12';

const G = 9.8;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/* ===================== 纹理与球 ===================== */

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function basketballTexture() {
  return canvasTex(256, 128, (g, W, H) => {
    g.fillStyle = '#c96a24';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(30,16,8,0.9)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    g.beginPath(); g.moveTo(W * 0.25, 0); g.lineTo(W * 0.25, H); g.stroke();
    g.beginPath(); g.moveTo(W * 0.75, 0); g.lineTo(W * 0.75, H); g.stroke();
    g.beginPath(); g.arc(W * 0.25, H / 2, H * 0.42, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(W * 0.75, H / 2, H * 0.42, 0, Math.PI * 2); g.stroke();
  });
}

function footballTexture() {
  return canvasTex(256, 128, (g, W, H) => {
    g.fillStyle = '#f4f6f8';
    g.fillRect(0, 0, W, H);
    const spots = [
      [0.12, 0.3], [0.3, 0.7], [0.46, 0.25], [0.58, 0.62],
      [0.72, 0.32], [0.88, 0.68], [0.2, 0.88], [0.82, 0.12]
    ];
    g.fillStyle = '#1c2430';
    spots.forEach(([fx, fy]) => {
      const cx = fx * W;
      const cy = fy * H;
      const r = 10;
      g.beginPath();
      for (let i = 0; i < 5; i += 1) {
        const a = -Math.PI / 2 + i * (Math.PI * 2 / 5);
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
    });
  });
}

function makeBall(radius, type) {
  if (type === 'shuttle') {
    const group = new THREE.Group();
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
    );
    head.castShadow = true;
    group.add(head);
    const featherMat = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff, roughness: 0.8, transparent: true, opacity: 0.9, side: THREE.DoubleSide
    });
    for (let i = 0; i < 6; i += 1) {
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.11, 4, 1, true), featherMat);
      const a = (i / 6) * Math.PI * 2;
      feather.position.set(Math.cos(a) * 0.035, 0.055, Math.sin(a) * 0.035);
      feather.rotation.z = Math.cos(a) * 0.5;
      feather.rotation.x = Math.sin(a) * 0.5;
      group.add(feather);
    }
    return group;
  }
  const tex = type === 'basketball' ? basketballTexture() : footballTexture();
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 14),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.02 })
  );
  mesh.castShadow = true;
  return mesh;
}

function disposeGroup(group) {
  group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    }
  });
}

/* ===================== 自由运动基类 ===================== */

class FreeSportBase {
  constructor(ctx, ballRadius, ballType, opts = {}) {
    this.ctx = ctx;
    this.mode = opts.mode === 'ai' ? 'ai' : 'free';
    this.ai = null;
    this.aiLabel = '简单';
    this.pickupBlock = 0;
    this.group = new THREE.Group();
    this.ball = makeBall(ballRadius, ballType);
    this.ball.position.set(0, 1, 0);
    this.group.add(this.ball);
    this.ballVel = new THREE.Vector3();
    this.camYaw = 0;
    this.camPitch = 0.32;
    this.camDist = 7.2;
    this.ballState = 'held';
    this.heldOffset = 0.55;
    this.autoReturnTimer = -1;
    this.finished = false;
    this.lastHitToast = 0;
    this.fx = [];
    this.shake = 0;
    this.punch = 0;
    this.raycaster = new THREE.Raycaster();
    ctx.scene.add(this.group);
  }

  enterCamera(x, z, facing, camYaw, dist = 7.2) {
    this.ctx.player.teleport(x, z, facing);
    this.ctx.player.locked = false;
    this.camYaw = camYaw;
    this.camPitch = 0.32;
    this.camDist = dist;
    this.snapCamera();
  }

  dispose() {
    this.ctx.scene.remove(this.group);
    disposeGroup(this.group);
  }

  onMouseMove(dx, dy) {
    this.camYaw -= dx * 0.0024;
    this.camPitch = clamp(this.camPitch + dy * 0.0019, -0.12, 1.0);
  }

  onKeyDown() {}
  onMouseDown() {}
  onMouseUp() {}

  forwardYaw() {
    return this.camYaw + Math.PI;
  }

  /** 按设备切换提示文案：触屏用虚拟按键说法，桌面用键鼠说法 */
  tip(desktop, mobile) {
    this.ctx.ui.sportTip(this.ctx.isTouch ? (mobile || desktop) : desktop);
  }

  movePlayer(dt, input) {
    const cy = this.camYaw;
    const fx = -Math.sin(cy);
    const fz = -Math.cos(cy);
    const rx = Math.cos(cy);
    const rz = -Math.sin(cy);
    let mx = fx * (input.forward || 0) + rx * (input.right || 0);
    let mz = fz * (input.forward || 0) + rz * (input.right || 0);
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const sprint = !!input.sprint && len > 0.1 && state.stamina > 2;
    if (sprint) spendStamina(8.5 * dt);
    else if (len < 0.1) regenStamina(dt, 4);
    this.ctx.player.update(dt, { moveX: mx, moveZ: mz, sprint, dribble: !!input.dribble });
    return { mx, mz, len, sprint };
  }

  updateCamera(dt) {
    const p = this.ctx.player.position;
    const target = new THREE.Vector3(p.x, p.y + 1.35, p.z);
    const off = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch),
      Math.sin(this.camPitch),
      Math.cos(this.camYaw) * Math.cos(this.camPitch)
    ).multiplyScalar(this.camDist);
    const desired = target.clone().add(off);
    this.resolveCameraCollision(target, desired);
    // 进球/得分后的镜头轻推
    this.punch = Math.max(0, this.punch - dt * 3.2);
    if (this.punch > 0) desired.lerp(target, this.punch * 0.07);
    this.ctx.camera.position.lerp(desired, Math.min(1, dt * 9));
    this.ctx.camera.lookAt(target);
    this.applyShake(dt, target);
  }

  snapCamera() {
    const p = this.ctx.player.position;
    const target = new THREE.Vector3(p.x, p.y + 1.35, p.z);
    const off = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch),
      Math.sin(this.camPitch),
      Math.cos(this.camYaw) * Math.cos(this.camPitch)
    ).multiplyScalar(this.camDist);
    const desired = target.clone().add(off);
    this.resolveCameraCollision(target, desired);
    this.ctx.camera.position.copy(desired);
    this.ctx.camera.lookAt(target);
  }

  /** 防止相机穿入看台/树木等大型物体，并保持在地面之上 */
  resolveCameraCollision(target, desired) {
    desired.y = Math.max(desired.y, 0.7);
    const blockers = this.ctx.world && this.ctx.world.cameraBlockers;
    if (!blockers || !blockers.length) return;
    const dir = desired.clone().sub(target);
    const dist = dir.length();
    if (dist < 0.01) return;
    dir.divideScalar(dist);
    this.raycaster.set(target, dir);
    this.raycaster.far = dist;
    const hits = this.raycaster.intersectObjects(blockers, true);
    if (hits.length && hits[0].distance < dist - 0.05) {
      desired.copy(target).addScaledVector(dir, Math.max(1.5, hits[0].distance - 0.35));
    }
  }

  addShake(v) {
    this.shake = Math.max(this.shake, v);
  }

  /** 得分冲击：镜头轻推 + 震动 + 短促慢动作 */
  impact(power = 1) {
    this.punch = Math.max(this.punch, 0.6 * power);
    this.addShake(0.45 * power);
    if (this.ctx.slowmo) this.ctx.slowmo(power);
  }

  applyShake(dt, target) {
    if (this.shake <= 0.001) return;
    const k = this.shake;
    this.ctx.camera.position.x += (Math.random() - 0.5) * k * 0.35;
    this.ctx.camera.position.y += (Math.random() - 0.5) * k * 0.35;
    this.ctx.camera.position.z += (Math.random() - 0.5) * k * 0.35;
    this.ctx.camera.lookAt(target);
    this.shake = Math.max(0, this.shake - dt * 1.8);
  }

  /** 命中粒子：一次性爆发，自动回收 */
  spawnBurst(pos, color = 0xffffff, count = 18, speed = 4.2) {
    const positions = new Float32Array(count * 3);
    const vels = [];
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y;
      positions[i * 3 + 2] = pos.z;
      const a = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 0.9;
      vels.push(new THREE.Vector3(
        Math.cos(a) * (0.4 + Math.random() * 0.6),
        up,
        Math.sin(a) * (0.4 + Math.random() * 0.6)
      ).multiplyScalar(speed * (0.5 + Math.random() * 0.6)));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color, size: 0.11, transparent: true, opacity: 1, depthWrite: false
    });
    const points = new THREE.Points(geo, mat);
    this.group.add(points);
    this.fx.push({ points, geo, mat, vels, life: 0.7, max: 0.7 });
  }

  updateFx(dt) {
    for (let i = this.fx.length - 1; i >= 0; i -= 1) {
      const fx = this.fx[i];
      fx.life -= dt;
      const arr = fx.geo.attributes.position.array;
      for (let k = 0; k < fx.vels.length; k += 1) {
        const v = fx.vels[k];
        v.y -= G * dt * 0.55;
        arr[k * 3] += v.x * dt;
        arr[k * 3 + 1] += v.y * dt;
        arr[k * 3 + 2] += v.z * dt;
      }
      fx.geo.attributes.position.needsUpdate = true;
      fx.mat.opacity = Math.max(0, fx.life / fx.max);
      if (fx.life <= 0) {
        this.group.remove(fx.points);
        fx.geo.dispose();
        fx.mat.dispose();
        this.fx.splice(i, 1);
      }
    }
  }

  /** 持球时球贴在角色前方（可带运球弹跳） */
  heldBall(dt, offset, bounce = true, baseY = 0.14) {
    const p = this.ctx.player.position;
    const f = this.ctx.player.facing;
    let y = baseY;
    if (bounce) {
      const t = performance.now() / 1000;
      const speed = Math.hypot(this.ctx.player.velocity.x, this.ctx.player.velocity.z);
      const freq = 4 + Math.min(speed, 9) * 0.55;
      y = baseY + Math.abs(Math.sin(t * freq)) * 0.55;
    }
    this.ball.position.set(p.x + Math.sin(f) * offset, y, p.z + Math.cos(f) * offset);
    this.ball.rotation.y += dt * 2;
  }

  farFromPlayer() {
    const p = this.ctx.player.position;
    return Math.hypot(this.ball.position.x - p.x, this.ball.position.z - p.z);
  }

  /* ---------- AI 对抗：随熟练度缩放的防守者 ---------- */

  /** 按该项目熟练度生成 AI 防守者，等级越高反应越快、抢断范围越大 */
  setupAiDefender(level, colors, spawn) {
    this.aiDiff = level <= 2 ? 0 : level <= 4 ? 1 : 2;
    this.aiLabel = ['简单', '普通', '困难'][this.aiDiff];
    this.aiReaction = [0.34, 0.18, 0.07][this.aiDiff];
    this.aiStealRange = [1.05, 1.35, 1.7][this.aiDiff];
    this.aiStealCdBase = [3.2, 2.2, 1.4][this.aiDiff];
    this.aiSprint = this.aiDiff === 2;
    this.aiStealCd = 1.2;
    this.aiThink = 0;
    this.aiSeed = Math.random() * 10;
    this.aiTargetX = spawn.x;
    this.aiTargetZ = spawn.z;
    this.ai = new Player(this.ctx.scene, colors);
    this.ai.teleport(spawn.x, spawn.z, Math.PI);
  }

  disposeAiDefender() {
    if (!this.ai) return;
    this.ai.locked = true;
    this.ctx.scene.remove(this.ai.root);
    this.ai = null;
  }

  /** 每帧驱动防守 AI：追踪持球者，靠近后按冷却尝试抢断 */
  updateAiDefender(dt) {
    const ai = this.ai;
    if (!ai) return;
    this.aiStealCd = Math.max(0, this.aiStealCd - dt);
    this.pickupBlock = Math.max(0, this.pickupBlock - dt);
    const p = this.ctx.player.position;
    const a = ai.position;
    const engage = this.ballState === 'held';

    if (engage) {
      this.aiThink -= dt;
      if (this.aiThink <= 0) {
        this.aiThink = this.aiReaction;
        this.aiTargetX = p.x;
        this.aiTargetZ = p.z;
      }
    } else {
      // 球不在玩家手里：停住不动，给玩家留出捡球空间
      this.aiTargetX = a.x;
      this.aiTargetZ = a.z;
    }

    const dx = this.aiTargetX - a.x;
    const dz = this.aiTargetZ - a.z;
    const distTarget = Math.hypot(dx, dz);
    const gap = Math.hypot(p.x - a.x, p.z - a.z);

    // 简单难度会周期性愣神，给玩家出手空间
    const distracted = this.aiDiff === 0 && engage
      && ((performance.now() / 1000 + this.aiSeed) % 2.2) < 0.5;

    let mx = 0;
    let mz = 0;
    if (engage && !distracted && distTarget > this.aiStealRange * 0.9) {
      mx = dx / distTarget;
      mz = dz / distTarget;
    }
    ai.update(dt, {
      moveX: mx,
      moveZ: mz,
      sprint: this.aiSprint && engage && gap > 2.6 && !distracted
    });

    if (gap > 0.15) {
      const yaw = Math.atan2(p.x - a.x, p.z - a.z);
      ai.facing = yaw;
      ai.body.rotation.y = yaw;
    }

    if (engage && this.aiStealCd <= 0 && gap < this.aiStealRange) this.aiSteal();
  }

  /** 抢断：把球从玩家手里拨向 AI 一侧，玩家需要重新捡球 */
  aiSteal() {
    this.aiStealCd = this.aiStealCdBase;
    const p = this.ctx.player.position;
    const a = this.ai.position;
    const dx = a.x - p.x;
    const dz = a.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    this.ballState = 'loose';
    this.ball.visible = true;
    this.pickupBlock = 0.85;
    this.ball.position.set(
      p.x + (dx / len) * 1.2,
      1.05,
      p.z + (dz / len) * 1.2
    );
    this.ballVel.set((dx / len) * 5.5 + rand(-0.8, 0.8), 2.6, (dz / len) * 5.5 + rand(-0.8, 0.8));
    this.charging = false;
    this.layup = null;
    if (this.aimLine) this.aimLine.visible = false;
    if (this.landingRing) this.landingRing.visible = false;
    this.ctx.ui.showPower(false);
    this.ctx.ui.setPower(0, null, null);
    this.ctx.ui.toast('被 AI 抢断了！', 'warn');
    this.ctx.vibrate?.(35);
    this.addShake(0.22);
    sfx.bounce();
    this.ai.playCelebrate();
    this.syncTip();
  }
}

/* ===================== 篮球 ===================== */

class BasketballGame extends FreeSportBase {
  constructor(ctx, opts = {}) {
    super(ctx, 0.12, 'basketball', opts);
    this.id = 'basketball';
    this.hoops = [
      { x: -50, y: 3.05, z: -52.45, boardZ: -52.9, side: -1 },
      { x: -50, y: 3.05, z: -27.38, boardZ: -27.1, side: 1 }
    ];
    this.bounds = { x1: -57.5, x2: -42.5, z1: -54, z2: -26 };
    this.score = 0;
    this.made = 0;
    this.shots = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.charging = false;
    this.power = 0;
    this.points = 2;
    this.targetHoop = null;
    this.perfect = { start: 0.3, end: 0.45 };
    this.dribblePhase = 0;
    this.netShake = 0;
    this.layup = null;
    this.layupCd = 0;

    // 投篮轨迹预览（虚线）
    this.aimCount = 26;
    const aimGeo = new THREE.BufferGeometry();
    aimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.aimCount * 3), 3));
    this.aimLine = new THREE.Line(aimGeo, new THREE.LineDashedMaterial({
      color: 0x8dffb0, dashSize: 0.22, gapSize: 0.14, transparent: true, opacity: 0.9
    }));
    this.aimLine.visible = false;
    this.aimLine.frustumCulled = false;
    this.group.add(this.aimLine);
  }

  enter() {
    this.enterCamera(-50, -40, Math.PI, 0);
    this.ballState = 'held';
    this.ball.visible = true;
    const ui = this.ctx.ui;
    ui.showPower(true);
    ui.setPower(0, this.perfect.start, this.perfect.end);
    this.tip(
      '按住左键蓄力投篮 · 靠近球自动拾取',
      '按住「投篮」蓄力 · 靠近球自动拾取'
    );
    if (this.mode === 'ai') {
      this.setupAiDefender(state.skills.basketball.level, {
        jersey: 0xef4444, shorts: 0x1b2a45, skin: 0xe8bb8f, number: '23'
      }, { x: -50, z: -45.5 });
    }
    this.syncTop();
  }

  exit() {
    this.disposeAiDefender();
    this.dispose();
  }

  syncTop() {
    const rate = this.shots ? Math.round((this.made / this.shots) * 100) : 0;
    let zone = '';
    if (this.ballState === 'held') {
      const p = this.ctx.player.position;
      const hoop = this.pickHoop(new THREE.Vector3(p.x, 1.9, p.z));
      if (hoop) zone = Math.hypot(p.x - hoop.x, p.z - hoop.z) >= 6.75 ? ' · 三分线外' : ' · 三分线内';
    }
    this.ctx.ui.sportTop({
      icon: '🏀',
      name: this.mode === 'ai' ? '篮球 AI 对抗' : '篮球自由训练',
      sub: `命中 ${this.made} / ${this.shots}（${rate}%）· ${this.streak > 0 ? `连中 ${this.streak}` : '自由练习'}${zone}${this.mode === 'ai' ? ` · AI:${this.aiLabel}` : ''}`,
      score: String(this.score),
      scoreLabel: '分'
    });
  }

  onMouseDown() {
    if (this.ballState !== 'held' || this.charging) return;
    if (state.stamina < 4) {
      this.ctx.ui.toast('体力不足，先走动休息一下', 'warn');
      return;
    }
    this.charging = true;
    this.power = 0;
    this.ctx.player.playShoot();
    sfx.click();
  }

  onMouseUp() {
    if (this.charging) this.shoot();
  }

  onKeyDown(code) {
    if (code === 'KeyR') this.giveBall('已呼叫篮球回到手中');
    else if (code === 'ShiftLeft' || code === 'ShiftRight') this.tryLayup();
  }

  /** 篮下上篮 / 高等级扣篮 */
  tryLayup() {
    if (this.ballState !== 'held' || this.charging || this.layup || this.layupCd > 0) return;
    const p = this.ctx.player.position;
    let best = null;
    let bestD = 3.6;
    this.hoops.forEach((h) => {
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      if (d < bestD) { bestD = d; best = h; }
    });
    if (!best) {
      this.ctx.ui.toast(this.ctx.isTouch ? '靠近篮筐再按「冲刺」上篮' : '靠近篮筐再按 Shift 上篮', 'warn');
      return;
    }
    if (state.stamina < 4) {
      this.ctx.ui.toast('体力不足，先休息一下', 'warn');
      return;
    }
    const level = state.skills.basketball.level;
    const dunk = level >= 3 && bestD < 2.5;
    this.charging = false;
    this.aimLine.visible = false;
    this.ctx.ui.showPower(false);
    this.ctx.ui.setPower(0, null, null);
    this.targetHoop = best;
    this.ctx.player.facing = Math.atan2(best.x - p.x, best.z - p.z);
    this.ctx.player.body.rotation.y = this.ctx.player.facing;
    this.ctx.player.playShoot();
    this.ctx.player.jump();
    this.layup = {
      hoop: best,
      from: this.ball.position.clone(),
      t: 0,
      dur: dunk ? 0.5 : 0.42,
      dunk,
      success: Math.random() < (dunk ? 0.94 : clamp(0.72 + level * 0.02, 0.72, 0.95))
    };
    this.ballState = 'layup';
    this.shots += 1;
    spendStamina(dunk ? 7 : 4);
    sfx.whoosh();
    this.ctx.ui.toast(dunk ? '扣篮！' : '上篮！', '');
    this.syncTip();
  }

  /** 上篮/扣篮的球体轨迹 */
  stepLayup(dt) {
    const L = this.layup;
    if (!L) return;
    L.t += dt;
    const k = Math.min(1, L.t / L.dur);
    const h = L.hoop;
    const x = lerp(L.from.x, h.x, k);
    const z = lerp(L.from.z, h.z, k);
    const y = lerp(L.from.y, h.y + 0.08, k) + Math.sin(k * Math.PI) * (L.dunk ? 0.85 : 0.4);
    this.ball.position.set(x, y, z);
    this.ball.rotation.x += dt * 7;
    if (k < 1) return;
    this.layup = null;
    this.layupCd = 0.9;
    if (L.success) {
      this.points = 2;
      this.pendingLabel = L.dunk ? '扣篮得分！' : '上篮得分！';
      this.netShake = 0.7;
      this.onScored();
      this.ballState = 'loose';
      this.ball.position.set(h.x + rand(-0.2, 0.2), 1.2, h.z + rand(0.1, 0.4));
      this.ballVel.set(0, -0.6, 0);
    } else {
      this.ballVel.set(rand(-1.4, 1.4), 2.1, rand(-0.8, 0.8));
      this.ball.position.set(h.x + rand(-0.35, 0.35), h.y - 0.05, h.z + rand(-0.2, 0.35));
      this.ballState = 'loose';
      sfx.miss();
      this.ctx.ui.toast('上篮不中，球弹了出来', 'warn');
    }
    this.syncTip();
    this.syncTop();
  }

  giveBall(msg) {
    this.ballState = 'held';
    this.ball.visible = true;
    this.ballVel.set(0, 0, 0);
    this.autoReturnTimer = -1;
    this.ball.position.copy(this.ctx.player.position);
    if (msg) this.ctx.ui.toast(msg, 'warn');
    this.syncTip();
  }

  /** 选择投篮目标：优先相机朝向附近的篮筐 */
  pickHoop(p0) {
    const aim = this.forwardYaw();
    let best = null;
    let bestDiff = 0.42;
    this.hoops.forEach((h) => {
      const yaw = Math.atan2(h.x - p0.x, h.z - p0.z);
      const diff = Math.abs(angleDiff(yaw, aim));
      if (diff < bestDiff) { bestDiff = diff; best = h; }
    });
    return best;
  }

  calcShot(p0, hoop) {
    const theta = THREE.MathUtils.degToRad(50);
    let target;
    if (hoop) {
      target = new THREE.Vector3(hoop.x, hoop.y, hoop.z);
    } else {
      const yaw = this.forwardYaw();
      target = new THREE.Vector3(p0.x + Math.sin(yaw) * 8, p0.y + 0.8, p0.z + Math.cos(yaw) * 8);
    }
    const dx = target.x - p0.x;
    const dz = target.z - p0.z;
    const d = Math.hypot(dx, dz);
    const h = target.y - p0.y;
    const denom = 2 * Math.cos(theta) ** 2 * (d * Math.tan(theta) - h);
    const vIdeal = denom > 0 ? Math.sqrt((G * d * d) / denom) : 13;
    const vMin = 5;
    const vMax = 16;
    const pPerfect = clamp((vIdeal - vMin) / (vMax - vMin), 0.06, 0.94);
    const level = state.skills.basketball.level;
    const tol = clamp(0.11 - (level - 1) * 0.01, 0.04, 0.11);
    return {
      target, d, theta, vIdeal, vMin, vMax, pPerfect, tol,
      perfectStart: pPerfect - tol,
      perfectEnd: pPerfect + tol
    };
  }

  shoot() {
    this.charging = false;
    this.aimLine.visible = false;
    const p = this.ctx.player.position;
    const aimYaw = this.forwardYaw();
    this.ctx.player.facing = aimYaw;
    this.ctx.player.body.rotation.y = aimYaw;

    const p0 = new THREE.Vector3(
      p.x + Math.sin(aimYaw) * 0.4,
      1.9,
      p.z + Math.cos(aimYaw) * 0.4
    );
    const hoop = this.pickHoop(p0);
    this.targetHoop = hoop;
    const calc = this.calcShot(p0, hoop);
    this.perfect = { start: calc.perfectStart, end: calc.perfectEnd };

    const inPerfect = Math.abs(this.power - calc.pPerfect) <= calc.tol;
    const speed = inPerfect ? calc.vIdeal : lerp(calc.vMin, calc.vMax, this.power);

    let yaw;
    if (hoop) {
      yaw = Math.atan2(hoop.x - p0.x, hoop.z - p0.z);
      if (!inPerfect) {
        const level = state.skills.basketball.level;
        yaw += rand(-1, 1) * (0.012 + (1 - this.power) * 0.02) * (1.2 - level * 0.08);
      }
      this.points = calc.d >= 6.75 ? 3 : 2;
    } else {
      yaw = aimYaw;
      this.points = 2;
    }

    const vh = speed * Math.cos(calc.theta);
    this.ballVel.set(Math.sin(yaw) * vh, speed * Math.sin(calc.theta), Math.cos(yaw) * vh);
    this.ball.position.copy(p0);
    this.ballState = 'flying';
    this.shots += 1;

    spendStamina(4);
    if (inPerfect) {
      sfx.perfectHit();
      this.ctx.vibrate?.(20);
      this.ctx.ui.toast('完美出手！', 'good');
    } else {
      sfx.shoot();
    }
    this.ctx.ui.setPower(0, null, null);
    this.ctx.ui.showPower(false);
    this.syncTop();
    this.syncTip();
  }

  syncTip() {
    const ui = this.ctx.ui;
    if (this.ballState === 'held') {
      const level = state.skills.basketball.level;
      this.tip(
        `按住左键蓄力投篮 · 篮下 Shift 上篮${level >= 3 ? '/扣篮' : ''}`,
        `按住「投篮」蓄力 · 篮下「冲刺」上篮${level >= 3 ? '/扣篮' : ''}`
      );
      ui.showPower(true);
    } else if (this.ballState === 'flying') {
      this.tip('球已出手…');
      ui.showPower(false);
    } else {
      this.tip('靠近篮球自动拾取 · R 要球', '靠近篮球自动拾取');
      ui.showPower(false);
    }
  }

  update(dt, input) {
    const inp = input || {};
    this.layupCd = Math.max(0, this.layupCd - dt);
    this.movePlayer(dt, { ...inp, dribble: this.ballState === 'held' && !this.charging });
    this.updateAiDefender(dt);

    if (this.ballState === 'layup') {
      this.stepLayup(dt);
      this.updateNetShake(dt);
      this.updateCamera(dt);
      this.syncTop();
      return;
    }

    if (this.ballState === 'held') {
      if (this.charging) {
        this.power = Math.min(1, this.power + dt / 1.3);
        this.heldBall(dt, 0.42, false, 1.42);
      } else {
        this.heldBall(dt, 0.52);
        this.playDribble();
      }
      const p = this.ctx.player.position;
      const aimYaw = this.forwardYaw();
      const p0 = new THREE.Vector3(p.x + Math.sin(aimYaw) * 0.4, 1.9, p.z + Math.cos(aimYaw) * 0.4);
      const calc = this.calcShot(p0, this.pickHoop(p0));
      this.perfect = { start: calc.perfectStart, end: calc.perfectEnd };
      this.ctx.ui.setPower(this.power, calc.perfectStart, calc.perfectEnd);
      this.updateAimPreview();
    } else if (this.ballState === 'flying') {
      this.aimLine.visible = false;
      this.stepBall(dt);
      this.checkBounds(dt);
    } else if (this.ballState === 'loose') {
      this.aimLine.visible = false;
      this.stepLoose(dt);
      this.checkBounds(dt);
      if (this.pickupBlock <= 0 && this.farFromPlayer() < 1.25 && this.ball.position.y < 1.4) {
        this.ballState = 'held';
        this.ballVel.set(0, 0, 0);
        sfx.click();
        this.syncTip();
      }
    }

    this.updateNetShake(dt);
    this.updateCamera(dt);
    this.syncTop();
  }

  /** 运球触地节奏音效 */
  playDribble() {
    const speed = Math.hypot(this.ctx.player.velocity.x, this.ctx.player.velocity.z);
    const freq = 4 + Math.min(speed, 9) * 0.55;
    const phase = Math.floor((performance.now() / 1000) * freq / Math.PI);
    if (phase !== this.dribblePhase) {
      this.dribblePhase = phase;
      sfx.bounce();
    }
  }

  /** 蓄力时显示抛物线预览 */
  updateAimPreview() {
    if (!this.charging) {
      this.aimLine.visible = false;
      return;
    }
    const p = this.ctx.player.position;
    const aimYaw = this.forwardYaw();
    const p0 = new THREE.Vector3(p.x + Math.sin(aimYaw) * 0.4, 1.9, p.z + Math.cos(aimYaw) * 0.4);
    const hoop = this.pickHoop(p0);
    const calc = this.calcShot(p0, hoop);
    const inPerfect = Math.abs(this.power - calc.pPerfect) <= calc.tol;
    const speed = inPerfect ? calc.vIdeal : lerp(calc.vMin, calc.vMax, this.power);
    const yaw = hoop ? Math.atan2(hoop.x - p0.x, hoop.z - p0.z) : aimYaw;
    const vh = speed * Math.cos(calc.theta);
    const v = new THREE.Vector3(Math.sin(yaw) * vh, speed * Math.sin(calc.theta), Math.cos(yaw) * vh);
    const arr = this.aimLine.geometry.attributes.position.array;
    const step = 0.075;
    let x = p0.x;
    let y = p0.y;
    let z = p0.z;
    const vy0 = v.y;
    for (let i = 0; i < this.aimCount; i += 1) {
      const t = i * step;
      arr[i * 3] = x + v.x * t;
      arr[i * 3 + 1] = Math.max(0.1, y + vy0 * t - 0.5 * G * t * t);
      arr[i * 3 + 2] = z + v.z * t;
    }
    this.aimLine.geometry.attributes.position.needsUpdate = true;
    this.aimLine.computeLineDistances();
    this.aimLine.visible = true;
  }

  /** 进球后篮网晃动 */
  updateNetShake(dt) {
    const nets = this.ctx.world && this.ctx.world.basketballNets;
    if (!nets || !nets.length) {
      this.netShake = 0;
      return;
    }
    const target = this.targetHoop;
    let best = nets[0];
    let bestD = Infinity;
    const tmp = new THREE.Vector3();
    nets.forEach((n) => {
      n.getWorldPosition(tmp);
      const d = Math.hypot(tmp.x - (target ? target.x : 0), tmp.z - (target ? target.z : 0));
      if (d < bestD) { bestD = d; best = n; }
    });
    if (this.netShake > 0) {
      this.netShake = Math.max(0, this.netShake - dt);
      const k = this.netShake / 0.7;
      const t = performance.now() / 1000;
      best.scale.y = 1 + Math.sin(t * 34) * 0.16 * k;
      best.rotation.z = Math.sin(t * 26) * 0.12 * k;
    } else if (best.scale.y !== 1) {
      best.scale.y = 1;
      best.rotation.z = 0;
    }
  }

  stepBall(dt) {
    const steps = 6;
    const h = Math.min(dt, 0.05) / steps;
    for (let i = 0; i < steps; i += 1) {
      this.ballVel.y -= G * h;
      const prev = this.ball.position.clone();
      this.ball.position.addScaledVector(this.ballVel, h);
      const spin = this.ballVel.length() * h;
      this.ball.rotation.x += spin * 0.8;
      this.ball.rotation.z += spin * 0.3;

      this.checkRim(prev);
      this.checkBoard();
      if (this.checkGround()) return;
      if (this.ballState !== 'flying') return;
    }
  }

  checkRim(prev) {
    const b = this.ball.position;
    for (const h of this.hoops) {
      const dxh = b.x - h.x;
      const dzh = b.z - h.z;
      const dist = Math.hypot(dxh, dzh);
      // 进球：从上往下穿过篮圈内部
      if (prev.y > h.y && b.y <= h.y && this.ballVel.y < 0 && dist < 0.2) {
        this.onScored();
        return;
      }
      // 篮圈圆环碰撞：球心接近圈沿时反弹
      if (Math.abs(b.y - h.y) < 0.14 && dist > 0.19 && dist < 0.36) {
        const nx = dxh / (dist || 1);
        const nz = dzh / (dist || 1);
        const vn = this.ballVel.x * nx + this.ballVel.z * nz;
        if (vn < 0) {
          this.ballVel.x -= 1.75 * vn * nx;
          this.ballVel.z -= 1.75 * vn * nz;
          this.ballVel.y = Math.abs(this.ballVel.y) * 0.45 + 0.7;
          b.x = h.x + nx * 0.36;
          b.z = h.z + nz * 0.36;
          sfx.bounce();
          this.addShake(0.18);
          const now = performance.now();
          if (now - this.lastHitToast > 900) {
            this.lastHitToast = now;
            this.ctx.ui.toast('打铁！差一点', 'warn');
            sfx.miss();
          }
        }
      }
    }
  }

  checkBoard() {
    for (const h of this.hoops) {
      const b = this.ball.position;
      const nearZ = h.side === -1
        ? (b.z <= h.boardZ + 0.14 && b.z >= h.boardZ - 0.3 && this.ballVel.z < 0)
        : (b.z >= h.boardZ - 0.14 && b.z <= h.boardZ + 0.3 && this.ballVel.z > 0);
      if (nearZ && Math.abs(b.x - h.x) < 0.94 && b.y > 2.88 && b.y < 3.98) {
        b.z = h.boardZ + (h.side === -1 ? 0.15 : -0.15);
        this.ballVel.z = -this.ballVel.z * 0.55;
        this.ballVel.x *= 0.8;
        this.ballVel.y *= 0.7;
        sfx.bounce();
      }
    }
  }

  checkGround() {
    const b = this.ball.position;
    if (b.y <= 0.12) {
      b.y = 0.12;
      if (Math.abs(this.ballVel.y) > 1.1) sfx.bounce();
      this.ballVel.y = Math.abs(this.ballVel.y) * 0.5;
      this.ballVel.x *= 0.86;
      this.ballVel.z *= 0.86;
      if (Math.abs(this.ballVel.y) < 0.5) this.ballVel.y = 0;
      if (Math.hypot(this.ballVel.x, this.ballVel.z) < 0.7) {
        this.ballVel.set(0, 0, 0);
        this.ballState = 'loose';
        this.syncTip();
        return true;
      }
    }
    return false;
  }

  stepLoose(dt) {
    if (this.ball.position.y > 0.13) {
      this.ballVel.y -= G * dt;
      this.ball.position.addScaledVector(this.ballVel, dt);
      if (this.ball.position.y <= 0.12) {
        this.ball.position.y = 0.12;
        this.ballVel.y = 0;
      }
    }
  }

  checkBounds(dt) {
    const b = this.ball.position;
    const o = this.bounds;
    const out = b.x < o.x1 - 4 || b.x > o.x2 + 4 || b.z < o.z1 - 4 || b.z > o.z2 + 4;
    if (out && this.autoReturnTimer < 0) this.autoReturnTimer = 2.2;
    if (this.autoReturnTimer > 0) {
      this.autoReturnTimer -= dt;
      if (this.autoReturnTimer <= 0) {
        this.autoReturnTimer = -1;
        this.giveBall('球出界了，已送回手中');
      }
    }
  }

  onScored() {
    this.made += 1;
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    state.stats.totalScores += 1;
    state.stats.bestStreak = Math.max(state.stats.bestStreak, this.streak);
    if (this.layup?.dunk) state.stats.dunks += 1;
    // 连中 3 球起给额外奖励分，连中越多奖励越高（上限 +3）
    const bonus = this.streak >= 3 ? Math.min(3, Math.floor(this.streak / 3)) : 0;
    this.score += this.points + bonus;
    this.netShake = 0.7;
    this.impact(1);
    const h = this.targetHoop || this.hoops[0];
    this.spawnBurst(new THREE.Vector3(h.x, Math.max(2.6, h.y - 0.2), h.z), 0xffd08a, 24, 5.2);
    sfx.score();
    sfx.cheer();
    sfx.celebrate();
    this.ctx.player.playCelebrate();
    this.ctx.vibrate?.(50);
    // 检查成就
    const unlocked = checkAchievements();
    unlocked.forEach((a) => this.ctx.ui.toast(`成就解锁：${a.title} · 获得新皮肤！`, 'good'));
    const label = this.pendingLabel || (this.points === 3 ? '三分命中！' : '进球！');
    this.pendingLabel = null;
    this.ctx.ui.toast(`${label} +${this.points}${bonus ? ` · 连中奖励 +${bonus}` : ''}`, 'good');
    this.syncTop();
  }

  endTraining() {
    if (this.finished) return;
    this.finished = true;
    const rate = this.shots ? this.made / this.shots : 0;
    let grade = 'D';
    if (rate >= 0.8 && this.shots >= 3) grade = 'S';
    else if (rate >= 0.6) grade = 'A';
    else if (rate >= 0.4) grade = 'B';
    else if (rate >= 0.2) grade = 'C';
    const exp = this.made * 7 + Math.max(0, this.shots - this.made) * 2;
    sfx.whistle();
    this.ctx.onFinish({
      sportId: 'basketball',
      title: this.mode === 'ai' ? '篮球 AI 对抗结束' : '篮球自由训练结束',
      icon: '🏀',
      grade,
      score: this.score,
      made: this.made,
      shots: this.shots,
      exp,
      stats: [
        { label: '总得分', value: `${this.score}` },
        { label: '命中', value: `${this.made} / ${this.shots}` },
        { label: '命中率', value: `${Math.round(rate * 100)}%` },
        { label: '最高连中', value: `${this.bestStreak}` },
        { label: '模式', value: this.mode === 'ai' ? `AI · ${this.aiLabel}` : '自由训练' }
      ]
    });
  }
}

/* ===================== 足球 ===================== */

class FootballGame extends FreeSportBase {
  constructor(ctx, opts = {}) {
    super(ctx, 0.12, 'football', opts);
    this.id = 'football';
    const L = LAYOUT.football;
    this.goals = [
      { x: L.goalX, z: L.goalZ, dir: -1, keeper: true },
      { x: L.goalX, z: L.center.z + L.length / 2 - 0.2, dir: 1, keeper: true }
    ];
    this.bounds = { x1: 37, x2: 63, z1: -60, z2: -20 };
    this.goalWidth = L.goalWidth;
    this.goalHeight = L.goalHeight;
    this.score = 0;
    this.shots = 0;
    this.onTarget = 0;
    this.saves = 0;
    this.charging = false;
    this.power = 0;
    this.curveAim = 0;
    this.ballCurve = 0;
    this.pendingReturn = -1;

    // 南北两个球门各配置一名门将
    this.keepers = [
      this.buildKeeper(this.goals[0], 0x2ec27e),
      this.buildKeeper(this.goals[1], 0x2e7ec2)
    ];
    this.keepers.forEach((k) => this.group.add(k.group));

    // 射门轨迹预览（虚线）
    this.aimCount = 24;
    const aimGeo = new THREE.BufferGeometry();
    aimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.aimCount * 3), 3));
    this.aimLine = new THREE.Line(aimGeo, new THREE.LineDashedMaterial({
      color: 0xffd08a, dashSize: 0.3, gapSize: 0.18, transparent: true, opacity: 0.85
    }));
    this.aimLine.visible = false;
    this.aimLine.frustumCulled = false;
    this.group.add(this.aimLine);

    // 落点预测圈：水平圆环，随瞄准方向实时移动
    this.landingRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.68, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffe066, transparent: true, opacity: 0.95,
        side: THREE.DoubleSide, depthWrite: false
      })
    );
    this.landingRing.rotation.x = -Math.PI / 2;
    this.landingRing.position.y = 0.08;
    this.landingRing.renderOrder = 3;
    this.landingRing.visible = false;
    this.group.add(this.landingRing);
  }

  buildKeeper(goal, kitColor) {
    const g = new THREE.Group();
    const kit = new THREE.MeshStandardMaterial({ color: kitColor, roughness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf2c79b, roughness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x17202f, roughness: 0.8 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.3), kit);
    torso.position.y = 1.08;
    torso.castShadow = true;
    g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), skin);
    head.position.y = 1.63;
    head.castShadow = true;
    g.add(head);
    const arms = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.13, 0.14), kit);
    arms.position.y = 1.3;
    arms.castShadow = true;
    g.add(arms);
    [-1, 1].forEach((s) => {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), dark);
      glove.position.set(s * 0.75, 1.3, 0);
      g.add(glove);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.16), dark);
      leg.position.set(s * 0.16, 0.36, 0);
      leg.castShadow = true;
      g.add(leg);
    });
    // 北门门将站在球门线内侧 +0.8，南门则 -0.8
    const keeperZ = goal.z + (goal.dir === -1 ? 0.8 : -0.8);
    g.position.set(goal.x, 0, keeperZ);
    return {
      group: g,
      arms,
      goal,
      z: keeperZ,
      x: 0,
      targetX: 0,
      dir: 1,
      reaction: 0,
      dive: 0,
      diveDir: 1,
      diveCd: 0
    };
  }

  enter() {
    this.enterCamera(50, -41, Math.PI, 0);
    this.ballState = 'held';
    this.ball.visible = true;
    const ui = this.ctx.ui;
    ui.showPower(true);
    ui.setPower(0, null, null);
    this.tip(
      '按住左键蓄力射门 · 左右移动鼠标踢弧线',
      '按住「射门」蓄力 · 左右滑动踢弧线'
    );
    if (this.mode === 'ai') {
      this.setupAiDefender(state.skills.football.level, {
        jersey: 0x3b82f6, shorts: 0x122033, skin: 0xe8bb8f, number: '9'
      }, { x: 50, z: -46 });
    }
    this.syncTop();
  }

  exit() {
    this.disposeAiDefender();
    this.dispose();
  }

  syncTop() {
    const rate = this.shots ? Math.round((this.score / this.shots) * 100) : 0;
    const curveTag = this.charging
      ? (this.curveAim > 0.12 ? ' · 右弧线' : this.curveAim < -0.12 ? ' · 左弧线' : ' · 直线')
      : '';
    this.ctx.ui.sportTop({
      icon: '⚽',
      name: this.mode === 'ai' ? '足球 AI 对抗' : '足球自由训练',
      sub: `进球 ${this.score} / 射门 ${this.shots}（${rate}%）· ${this.mode === 'ai' ? `AI:${this.aiLabel}` : '自由带球'}${curveTag}`,
      score: String(this.score),
      scoreLabel: '球'
    });
  }

  syncTip() {
    const ui = this.ctx.ui;
    if (this.ballState === 'held') {
      this.tip(
        '按住左键蓄力射门 · 左右摆动鼠标踢弧线',
        '按住「射门」蓄力 · 左右滑动踢弧线'
      );
      ui.showPower(true);
    } else if (this.ballState === 'flying') {
      this.tip('射门！');
      ui.showPower(false);
    } else {
      this.tip('捡球 · R 要球', '捡球 · 点「要球」');
      ui.showPower(false);
    }
  }

  onMouseDown() {
    if (this.ballState !== 'held' || this.charging) return;
    if (state.stamina < 5) {
      this.ctx.ui.toast('体力不足，先休息一下', 'warn');
      return;
    }
    this.charging = true;
    this.power = 0;
    this.curveAim = 0;
    sfx.click();
  }

  onMouseUp() {
    if (this.charging) this.shoot();
  }

  onKeyDown(code) {
    if (code === 'KeyR') this.giveBall('已呼叫足球回到脚下');
  }

  /** 蓄力时左右摆动鼠标累积侧旋 */
  onMouseMove(dx, dy) {
    super.onMouseMove(dx, dy);
    if (this.charging) {
      this.curveAim = clamp(this.curveAim + dx * 0.0026, -1, 1);
    }
  }

  giveBall(msg) {
    this.ballState = 'held';
    this.ball.visible = true;
    this.ballVel.set(0, 0, 0);
    this.ballCurve = 0;
    this.pendingReturn = -1;
    if (this.aimLine) this.aimLine.visible = false;
    if (this.landingRing) this.landingRing.visible = false;
    this.ball.position.copy(this.ctx.player.position);
    if (msg) this.ctx.ui.toast(msg, 'warn');
    this.syncTip();
  }

  shoot() {
    this.charging = false;
    this.aimLine.visible = false;
    this.landingRing.visible = false;
    const aimYaw = this.forwardYaw();
    this.ctx.player.facing = aimYaw;
    this.ctx.player.body.rotation.y = aimYaw;

    const p0 = this.ball.position.clone();
    const level = state.skills.football.level;

    // 自然射门：方向由人物朝向决定，力度决定球速与飞行距离；力度越大弧线越平
    const speed = 10 + this.power * 16;
    const theta = 0.24 - this.power * 0.10;
    // 力度过大时方向略抖，技能等级越高越稳
    const over = Math.max(0, this.power - 0.72);
    const jitter = over * (1.05 - Math.min(0.5, level * 0.06));
    const yaw = aimYaw + rand(-1, 1) * jitter * 0.09;

    // 蓄力时的鼠标摆动转成侧旋，飞行中被横向加速度带弯
    const curvePower = clamp(0.5 + level * 0.08, 0.5, 1.1);
    const curve = this.curveAim * (5 + this.power * 10) * curvePower;
    this.ballCurve = Math.abs(curve) > 0.25 ? curve : 0;

    const vh = speed * Math.cos(theta);
    this.ballVel.set(
      Math.sin(yaw) * vh,
      speed * Math.sin(theta),
      Math.cos(yaw) * vh
    );
    this.ballState = 'flying';
    this.shots += 1;
    const reaction = 0.14 + level * 0.012;
    this.keepers.forEach((k) => { k.reaction = Math.max(k.reaction, reaction); });
    this.pendingReturn = -1;

    spendStamina(5);
    this.ctx.player.playKick();
    sfx.kick();
    this.ctx.ui.setPower(0, null, null);
    this.ctx.ui.showPower(false);
    this.syncTop();
    this.syncTip();
  }

  /** 蓄力时显示射门轨迹与落点预览（包含侧旋弧线） */
  updateAimPreview() {
    if (!this.charging) {
      this.aimLine.visible = false;
      this.landingRing.visible = false;
      return;
    }
    const p0 = this.ball.position.clone();
    const yaw = this.forwardYaw();
    const speed = 10 + this.power * 16;
    const theta = 0.24 - this.power * 0.10;
    const vh = speed * Math.cos(theta);
    let vx = Math.sin(yaw) * vh;
    let vy = speed * Math.sin(theta);
    let vz = Math.cos(yaw) * vh;
    const level = state.skills.football.level;
    const curve = this.curveAim * (5 + this.power * 10) * clamp(0.5 + level * 0.08, 0.5, 1.1);
    let x = p0.x;
    let y = p0.y;
    let z = p0.z;
    const arr = this.aimLine.geometry.attributes.position.array;
    const step = 0.075;
    let landX = x;
    let landZ = z;
    let landed = false;
    for (let i = 0; i < this.aimCount; i += 1) {
      arr[i * 3] = x;
      arr[i * 3 + 1] = Math.max(0.08, y);
      arr[i * 3 + 2] = z;
      vy -= G * step;
      if (Math.abs(curve) > 0.25) {
        const hs = Math.hypot(vx, vz);
        if (hs > 0.5) {
          const nx = vz / hs;
          const nz = -vx / hs;
          vx += nx * curve * step;
          vz += nz * curve * step;
        }
      }
      x += vx * step;
      y += vy * step;
      z += vz * step;
      // 记录落点（y 首次 <= 0.08 时的位置）
      if (!landed && y <= 0.08) {
        landX = x;
        landZ = z;
        landed = true;
      }
    }
    this.aimLine.geometry.attributes.position.needsUpdate = true;
    this.aimLine.computeLineDistances();
    this.aimLine.visible = true;
    // 落点圆圈：只有真正算出落点时才显示，避免停在脚边误导
    if (landed) {
      this.landingRing.position.set(landX, 0.06, landZ);
      this.landingRing.visible = true;
    } else {
      this.landingRing.visible = false;
    }
  }

  update(dt, input) {
    this.movePlayer(dt, input);
    this.updateKeeper(dt);
    this.updateAiDefender(dt);

    if (this.ballState === 'held') {
      if (this.charging) this.power = Math.min(1, this.power + dt / 1.45);
      // 带球：球略带惯性跟随脚边，并有触球节奏
      const p = this.ctx.player.position;
      const f = this.ctx.player.facing;
      const tx = p.x + Math.sin(f) * 0.55;
      const tz = p.z + Math.cos(f) * 0.55;
      const follow = 1 - Math.exp(-dt * 11);
      this.ball.position.x += (tx - this.ball.position.x) * follow;
      this.ball.position.z += (tz - this.ball.position.z) * follow;
      const speed = Math.hypot(this.ctx.player.velocity.x, this.ctx.player.velocity.z);
      this.ball.position.y = 0.12 + (speed > 1 ? Math.abs(Math.sin(performance.now() / 1000 * 7)) * 0.08 : 0);
      this.ball.rotation.x += Math.max(0, speed) * dt * 2.4;
      this.touchTimer = (this.touchTimer || 0) - dt;
      if (speed > 1.2 && this.touchTimer <= 0) {
        this.touchTimer = 0.34;
        sfx.step();
      }
      this.ctx.ui.setPower(this.power, null, null);
      this.updateAimPreview();
    } else if (this.ballState === 'flying') {
      this.aimLine.visible = false;
      this.stepBall(dt);
      this.checkBounds(dt);
    } else if (this.ballState === 'loose') {
      this.aimLine.visible = false;
      this.stepLoose(dt);
      this.checkBounds(dt);
      if (this.pickupBlock <= 0 && this.farFromPlayer() < 1.25 && this.ball.position.y < 1.2) {
        this.ballState = 'held';
        this.ballVel.set(0, 0, 0);
        sfx.click();
        this.syncTip();
      }
    }

    if (this.pendingReturn > 0) {
      this.pendingReturn -= dt;
      if (this.pendingReturn <= 0) {
        this.pendingReturn = -1;
        this.giveBall('球回到脚下');
      }
    }

    this.updateCamera(dt);
    this.syncTop();
  }

  updateKeeper(dt) {
    const level = state.skills.football.level;
    const maxSpeed = Math.max(2.4, 4.2 - level * 0.12);
    this.keepers.forEach((k, idx) => {
      if (k.diveCd > 0) k.diveCd -= dt;
      if (this.ballState === 'flying') {
        if (k.reaction > 0) {
          k.reaction -= dt;
        } else {
          const vz = this.ballVel.z;
          const toward = k.goal.dir === -1 ? vz < 0 : vz > 0;
          if (toward) {
            const tLine = (k.z - this.ball.position.z) / vz;
            if (tLine > 0 && tLine < 2.2) {
              const px = this.ball.position.x + this.ballVel.x * tLine;
              k.targetX = clamp(px - k.goal.x, -3.3, 3.3);
              // 判断出需要侧扑时触发扑救动作
              if (k.dive <= 0 && k.diveCd <= 0 && Math.abs(k.targetX - k.x) > 0.55) {
                k.dive = 0.55;
                k.diveCd = 1.1;
                k.diveDir = Math.sign(k.targetX - k.x) || 1;
              }
            }
          }
        }
      } else {
        k.targetX = k.dir * (2.2 + idx * 0.2);
        if (Math.abs(k.x - k.targetX) < 0.3) k.dir *= -1;
      }
      const diff = k.targetX - k.x;
      k.x += clamp(diff, -maxSpeed * dt, maxSpeed * dt);
      k.group.position.x = k.goal.x + k.x;

      if (k.dive > 0) {
        k.dive = Math.max(0, k.dive - dt);
        const t = 1 - k.dive / 0.55;
        const bend = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
        const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
        k.group.rotation.z = -k.diveDir * 1.05 * bend * fade;
        k.group.position.y = Math.sin(t * Math.PI) * 0.22;
        k.arms.scale.x += (1.4 - k.arms.scale.x) * Math.min(1, dt * 14);
      } else {
        k.group.rotation.z *= 0.82;
        k.group.position.y *= 0.82;
        k.arms.scale.x += (1 - k.arms.scale.x) * Math.min(1, dt * 8);
        k.arms.rotation.z = Math.sin(performance.now() / 220 + idx) * 0.05;
      }
    });
  }

  stepBall(dt) {
    const steps = 6;
    const h = Math.min(dt, 0.05) / steps;
    for (let i = 0; i < steps; i += 1) {
      this.ballVel.y -= G * h;
      // 侧旋：沿水平速度的垂直方向施加加速度，形成弧线
      if (this.ballCurve) {
        const hs = Math.hypot(this.ballVel.x, this.ballVel.z);
        if (hs > 0.5) {
          const nx = this.ballVel.z / hs;
          const nz = -this.ballVel.x / hs;
          this.ballVel.x += nx * this.ballCurve * h;
          this.ballVel.z += nz * this.ballCurve * h;
        }
      }
      // 雨天球速衰减
      if (this.ctx.world && this.ctx.world.raining) {
        this.ballVel.multiplyScalar(Math.exp(-0.1 * h));
      }
      const prev = this.ball.position.clone();
      this.ball.position.addScaledVector(this.ballVel, h);
      const spin = this.ballVel.length() * h;
      this.ball.rotation.x += spin * 0.8;
      this.ball.rotation.y += this.ballCurve * h * 0.5;

      // 门将扑救（南北门都有）
      for (const k of this.keepers) {
        const crossed = k.goal.dir === -1
          ? (prev.z > k.z && this.ball.position.z <= k.z)
          : (prev.z < k.z && this.ball.position.z >= k.z);
        if (!crossed) continue;
        const kk = (prev.z - k.z) / (prev.z - this.ball.position.z);
        const cx = lerp(prev.x, this.ball.position.x, kk);
        const cy = lerp(prev.y, this.ball.position.y, kk);
        const reach = 0.72 + (k.dive > 0 ? 0.55 : 0);
        if (Math.abs(cx - (k.goal.x + k.x)) < reach && cy < 2.05 && cy > -0.1) {
          this.ballVel.z *= -0.35;
          this.ballVel.x = (cx - (k.goal.x + k.x)) * 4;
          this.ballVel.y = Math.abs(this.ballVel.y) * 0.5 + 1.1;
          this.ball.position.z = k.z + (k.goal.dir === -1 ? 0.12 : -0.12);
          this.ballCurve = 0;
          this.saves += 1;
          this.onTarget += 1;
          sfx.bounce();
          this.spawnBurst(new THREE.Vector3(cx, Math.max(0.5, cy), k.z), 0x9fe8ff, 10, 2.6);
          this.ctx.ui.toast('被守门员扑出！', 'warn');
          this.ballState = 'loose';
          this.syncTip();
          return;
        }
      }

      // 球门判定
      for (const goal of this.goals) {
        const crossed = goal.dir === -1
          ? (prev.z > goal.z && this.ball.position.z <= goal.z)
          : (prev.z < goal.z && this.ball.position.z >= goal.z);
        if (!crossed) continue;
        const k = (prev.z - goal.z) / (prev.z - this.ball.position.z);
        const cx = lerp(prev.x, this.ball.position.x, k);
        const cy = lerp(prev.y, this.ball.position.y, k);
        const half = this.goalWidth / 2;
        // 门柱与横梁碰撞
        const onPost = (Math.abs(cx - (goal.x - half)) < 0.14 || Math.abs(cx - (goal.x + half)) < 0.14)
          && cy < this.goalHeight + 0.1;
        const onBar = Math.abs(cy - this.goalHeight) < 0.12 && Math.abs(cx - goal.x) < half + 0.1;
        if (onPost || onBar) {
          this.ballVel.z *= -0.5;
          this.ballVel.x *= 0.6;
          this.ballVel.y = Math.abs(this.ballVel.y) * 0.5 + 0.5;
          this.ball.position.z = goal.z + (goal.dir === -1 ? 0.3 : -0.3);
          this.onTarget += 1;
          sfx.bounce();
          this.addShake(0.12);
          this.ctx.ui.toast('击中门柱！', 'warn');
          this.syncTip();
          return;
        }
        if (Math.abs(cx - goal.x) < this.goalWidth / 2 - 0.08 && cy > 0 && cy < this.goalHeight - 0.03) {
          this.onGoal(goal);
          return;
        }
        this.ballState = 'loose';
        this.syncTip();
        return;
      }

      if (this.checkGround()) return;
    }
  }

  checkGround() {
    const b = this.ball.position;
    if (b.y <= 0.12) {
      b.y = 0.12;
      if (Math.abs(this.ballVel.y) > 1) sfx.bounce();
      this.ballVel.y = Math.abs(this.ballVel.y) * 0.42;
      this.ballVel.x *= 0.9;
      this.ballVel.z *= 0.9;
      if (Math.abs(this.ballVel.y) < 0.4) this.ballVel.y = 0;
      if (Math.hypot(this.ballVel.x, this.ballVel.z) < 0.8) {
        this.ballVel.set(0, 0, 0);
        this.ballState = 'loose';
        this.syncTip();
        return true;
      }
    }
    return false;
  }

  stepLoose(dt) {
    if (this.ball.position.y > 0.13) {
      this.ballVel.y -= G * dt;
      this.ball.position.addScaledVector(this.ballVel, dt);
      if (this.ball.position.y <= 0.12) {
        this.ball.position.y = 0.12;
        this.ballVel.y = 0;
      }
    }
  }

  checkBounds(dt) {
    const b = this.ball.position;
    const o = this.bounds;
    const out = b.x < o.x1 - 5 || b.x > o.x2 + 5 || b.z < o.z1 - 4 || b.z > o.z2 + 4;
    if (out && this.pendingReturn < 0) this.pendingReturn = 2.2;
  }

  onGoal(goal) {
    this.score += 1;
    this.onTarget += 1;
    this.ballCurve = 0;
    this.impact(1);
    if (goal) this.spawnBurst(new THREE.Vector3(goal.x, this.goalHeight * 0.55, goal.z), 0x7cfc9b, 24, 5);
    sfx.score();
    sfx.cheer();
    sfx.celebrate();
    this.ctx.player.playCelebrate();
    this.ctx.vibrate?.(50);
    state.stats.totalScores += 1;
    const unlocked = checkAchievements();
    unlocked.forEach((a) => this.ctx.ui.toast(`成就解锁：${a.title} · 获得新皮肤！`, 'good'));
    this.ctx.ui.toast('进球！漂亮！', 'good');
    this.ballState = 'loose';
    this.pendingReturn = 1.6;
    this.syncTop();
    this.syncTip();
  }

  endTraining() {
    if (this.finished) return;
    this.finished = true;
    const rate = this.shots ? this.score / this.shots : 0;
    let grade = 'D';
    if (this.score >= 5 && rate >= 0.7) grade = 'S';
    else if (rate >= 0.6) grade = 'A';
    else if (rate >= 0.4) grade = 'B';
    else if (this.score >= 1) grade = 'C';
    const exp = this.score * 9 + Math.max(0, this.shots - this.score) * 2;
    const onTargetRate = this.shots ? Math.round((this.onTarget / this.shots) * 100) : 0;
    sfx.whistle();
    this.ctx.onFinish({
      sportId: 'football',
      title: this.mode === 'ai' ? '足球 AI 对抗结束' : '足球自由训练结束',
      icon: '⚽',
      grade,
      score: this.score,
      goals: this.score,
      shots: this.shots,
      exp,
      stats: [
        { label: '进球', value: `${this.score}` },
        { label: '射门', value: `${this.shots}` },
        { label: '射正率', value: `${onTargetRate}%` },
        { label: '被扑救', value: `${this.saves}` },
        { label: '模式', value: this.mode === 'ai' ? `AI · ${this.aiLabel}` : '自由训练' }
      ]
    });
  }
}

/* ===================== 羽毛球 ===================== */

class BadmintonGame extends FreeSportBase {
  constructor(ctx) {
    super(ctx, 0.045, 'shuttle');
    this.id = 'badminton';
    const L = LAYOUT.badminton;
    this.L = L;
    this.playerScore = 0;
    this.aiScore = 0;
    this.targetScore = 11;
    this.lastHitter = 'player';
    this.server = 'player';
    this.input = {};
    this.pointTimer = 0;
    this.aiCooldown = 0;
    this.ballState = 'serve';
    this.ai = null;
    this.aiFake = 0;
    this.lastFakeAt = 0;
    this.landFx = [];
    this.lastShot = 'normal';   // 玩家上一拍类型：smash / lift / drop / normal
    this.aiReactTimer = 0;      // AI 对快球的反应延迟
  }

  enter() {
    const L = this.L;
    this.enterCamera(-2.6, L.center.z, Math.PI / 2, -Math.PI / 2, 8.2);
    this.ctx.player.attachRacket();
    this.ballState = 'serve';
    this.ball.visible = true;

    this.ai = new Player(this.ctx.scene, {
      jersey: 0x2ec27e, shorts: 0x1b2a45, skin: 0xe8bb8f
    });
    this.ai.teleport(6.2, 0, L.center.z, -Math.PI / 2);
    this.ai.attachRacket();

    const ui = this.ctx.ui;
    ui.showPower(false);
    ui.setPower(0, null, null);
    this.tip(
      '左键发球/挥拍 · Shift 扣杀 · F 挑高球',
      '点「挥拍」击球 · 「冲刺」扣杀 · 「挑高」高远球'
    );
    this.syncTop();
  }

  exit() {
    this.ctx.player.detachRacket();
    if (this.ai) {
      this.ai.detachRacket();
      this.ctx.scene.remove(this.ai.root);
      this.ai = null;
    }
    this.dispose();
  }

  syncTop() {
    this.ctx.ui.sportTop({
      icon: '🏸',
      name: '羽毛球对打',
      sub: `11 分制 · 你 ${this.playerScore} : ${this.aiScore} 对手 · ${this.server === 'player' ? '你发球' : '对手发球'}`,
      score: `${this.playerScore} : ${this.aiScore}`,
      scoreLabel: ''
    });
  }

  syncTip() {
    const ui = this.ctx.ui;
    if (this.ballState === 'serve') {
      this.tip('按左键发球', '点「挥拍」发球');
    } else if (this.ballState === 'point') {
      this.tip('下一球…');
    } else if (this.lastHitter === 'ai' && this.canPlayerHit()) {
      this.tip('可以击球！按左键挥拍', '可以击球！点「挥拍」');
    } else if (this.lastHitter === 'ai') {
      this.tip('跑到位、面向球再挥拍');
    } else {
      this.tip('准备下一拍');
    }
  }

  /**
   * 击球判定：返回 'perfect' | 'good' | 'weak' | null
   * 收紧范围 + 方向扇区 + 高度窗口，让"一拍就中"不再发生
   */
  canPlayerHit() {
    if (this.ballState !== 'rally' || this.lastHitter !== 'ai') return null;
    const b = this.ball.position;
    const p = this.ctx.player.position;

    // 球必须在玩家半场（不能隔网打）
    if (b.x > this.L.netX + 0.3) return null;

    // 高度窗口：0.35m ~ 2.35m（腰下到头顶略上方）
    if (b.y < 0.35 || b.y > 2.35) return null;

    // 水平距离：以身体中心为基准，收紧到 1.5m
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1.5) return null;

    // 方向扇区：球必须在玩家前方 ±110°（背对球打不到）
    const facing = this.ctx.player.facing;
    const toBall = Math.atan2(dx, dz);
    let diff = toBall - facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 1.92) return null;

    // 质量分档：近距离正前方=完美，中距离=正常，极限距离=勉强
    if (dist < 0.65 && Math.abs(diff) < 0.6 && b.y > 0.6 && b.y < 2.0) return 'perfect';
    if (dist < 1.0) return 'good';
    return 'weak';
  }

  onMouseDown() {
    if (this.ballState === 'serve') {
      this.doServe();
      return;
    }
    const quality = this.canPlayerHit();
    if (quality) {
      this.doPlayerHit(quality);
      return;
    }
    // 空挥：始终播放动画，给玩家"没打到"的即时反馈
    this.ctx.player.playSwing();
    sfx.whoosh();
    this.tryFake();
  }

  /** 移动端「挑高」按钮：在可击球时直接打一拍高远球 */
  liftHit() {
    if (this.ballState === 'serve') return;
    const quality = this.canPlayerHit();
    if (quality) {
      this.doPlayerHit(quality, { lift: true });
      return;
    }
    this.ctx.player.playSwing();
    sfx.whoosh();
    this.tryFake();
  }

  /** 空挥假动作：骗对手提前向网前移动 */
  tryFake() {
    if (this.ballState !== 'rally' || this.lastHitter !== 'ai') return;
    const now = performance.now();
    if (now - this.lastFakeAt < 900) return;
    const b = this.ball.position;
    const p = this.ctx.player.position;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 4.5) return;
    this.lastFakeAt = now;
    this.ctx.player.playSwing();
    sfx.whoosh();
    const lv = state.skills.badminton.level;
    const fooled = Math.random() < Math.max(0.35, 0.8 - lv * 0.045);
    this.aiFake = fooled ? 0.55 : 0;
    this.ctx.ui.toast(fooled ? '假动作骗到了对手！' : '对手没有被假动作骗到', fooled ? 'good' : 'warn');
  }

  launch(p0, target, time) {
    this.ball.position.copy(p0);
    // 初速度补偿空气阻力，使球更接近目标落点
    this.ballVel.set(
      ((target.x - p0.x) / time) * 1.22,
      ((target.y - p0.y + 0.5 * G * time * time) / time) * 1.12,
      ((target.z - p0.z) / time) * 1.22
    );
  }

  doServe() {
    const p = this.ctx.player.position;
    const f = this.ctx.player.facing;
    const p0 = new THREE.Vector3(p.x + Math.sin(f) * 0.45, 1.35, p.z + Math.cos(f) * 0.45);
    const target = new THREE.Vector3(
      rand(5.0, 7.0), rand(0.9, 1.5), this.L.center.z + rand(-1.6, 1.6)
    );
    this.launch(p0, target, 1.05);
    this.ballState = 'rally';
    this.lastHitter = 'player';
    this.aiCooldown = 0.25;
    this.ctx.player.playSwing();
    spendStamina(2);
    sfx.whoosh();
    this.syncTip();
  }

  doPlayerHit(quality = 'good', opts = {}) {
    const b = this.ball.position;
    const p0 = b.clone();
    const forward = this.forwardYaw();
    const p = this.ctx.player.position;
    const reach = Math.hypot(b.x - p.x, b.z - p.z);
    const smash = !!opts.smash || (!!this.input.smash && b.y > 1.2);
    const lift = !!(opts.lift || this.input.lift);
    // 网前 + W：放小球，让球刚过网就下落
    const drop = !!this.input.forward && this.input.forward > 0.5 && (this.L.netX - p.x) < 1.9;
    const perfect = quality === 'perfect';
    const weak = quality === 'weak';
    let target;
    let time;
    if (drop) {
      target = new THREE.Vector3(
        this.L.netX + rand(0.55, 0.95),
        rand(0.75, 1.05),
        this.L.center.z + rand(-1.1, 1.1)
      );
      time = rand(0.95, 1.1);
    } else if (smash) {
      // 扣杀打两条边线、贴地急坠，逼对手横向移动
      const side = Math.random() < 0.5 ? -1 : 1;
      target = new THREE.Vector3(
        rand(6.6, 8.3),
        rand(0.3, 0.6),
        this.L.center.z + side * rand(2.3, 2.85)
      );
      time = perfect ? rand(0.5, 0.6) : rand(0.58, 0.7);
    } else if (lift) {
      target = new THREE.Vector3(rand(7.0, 8.4), rand(2.4, 3.1), this.L.center.z + rand(-2.4, 2.4));
      time = rand(1.4, 1.6);
    } else {
      const aimZ = clamp(Math.cos(forward) * 3.2, -2.6, 2.6);
      // 勉强击球可能下网或出界
      const mishit = weak && Math.random() < 0.22;
      target = new THREE.Vector3(
        mishit ? this.L.netX + rand(-0.2, 0.6) : rand(4.6, 7.2),
        mishit ? rand(0.15, 0.55) : rand(0.9, 1.5),
        this.L.center.z + aimZ * (weak ? 0.7 : 1) + rand(-0.6, 0.6)
      );
      time = rand(0.95, 1.1) + (weak ? 0.2 : 0) - (perfect ? 0.12 : 0);
    }
    this.launch(p0, target, time);
    this.lastHitter = 'player';
    this.lastShot = smash ? 'smash' : lift ? 'lift' : drop ? 'drop' : 'normal';
    // 快球给 AI 更长的反应延迟；挑高球则让 AI 有时间回位
    const lvNow = state.skills.badminton.level;
    if (smash) this.aiReactTimer = Math.max(0.14, rand(0.22, 0.30) - lvNow * 0.006);
    else if (lift) this.aiReactTimer = 0.05;
    else this.aiReactTimer = rand(0.1, 0.14);
    this.ctx.player.playSwing();
    if (smash) {
      this.addShake(perfect ? 0.45 : 0.3);
      this.spawnBurst(p0, 0xfff2c0, perfect ? 20 : 12, perfect ? 4.2 : 3.4);
    } else if (perfect) {
      this.spawnBurst(p0, 0xaaffcc, 8, 2.2);
      this.ctx.ui.toast('完美击球！', 'good');
    } else if (weak) {
      this.ctx.ui.toast('勉强够到！', 'warn');
    }
    spendStamina(smash ? 4 : 2);
    // 音效分层：完美清脆、正常有力、勉强闷响
    if (perfect) { sfx.perfectHit(); this.ctx.vibrate?.(15); }
    else if (weak) sfx.weakHit();
    else sfx.normalHit();
    this.syncTip();
  }

  aiHit() {
    const lv = state.skills.badminton.level;
    const b = this.ball.position;
    const p0 = b.clone();
    const p = this.ctx.player.position;
    const miss = Math.random() < Math.max(0.03, 0.14 - lv * 0.02);
    // 打反手位：把球送到玩家所在半场的另一侧
    const backhandZ = clamp(
      this.L.center.z + (p.z > this.L.center.z ? -1 : 1) * rand(1.9, 2.8),
      this.L.center.z - 2.7,
      this.L.center.z + 2.7
    );
    const depth = this.L.netX - p.x;
    const lastShot = this.lastShot || 'normal';
    let target;
    let time = 1.0 + Math.random() * 0.2;
    if (miss) {
      target = new THREE.Vector3(
        rand(2.5, 7.5),
        rand(0.4, 1.1),
        this.L.center.z + (Math.random() < 0.5 ? -3.6 : 3.6)
      );
    } else if (lastShot === 'smash') {
      // 被扣杀压制：只能被动挑高过渡，下一拍仍由玩家进攻
      target = new THREE.Vector3(rand(-4.2, -3.2), rand(1.0, 1.4), backhandZ);
      time = rand(1.3, 1.5);
    } else if (lastShot === 'lift') {
      // 被高远球压到后场：回半场高球，把进攻机会让给你
      target = new THREE.Vector3(rand(-3.6, -2.5), rand(0.9, 1.3), backhandZ);
      time = rand(1.2, 1.4);
    } else if (depth > 3.0) {
      // 玩家退得太深：放网前小球把人拉上来
      target = new THREE.Vector3(
        this.L.netX - rand(0.5, 0.95),
        rand(0.7, 1.05),
        this.L.center.z + rand(-1.2, 1.2)
      );
      time = rand(0.92, 1.08);
    } else if (lv >= 3 && b.y > 1.7 && b.x < this.L.netX + 5.0 && Math.random() < 0.22) {
      // 高等级 AI 抓中场高球突击（压到底线的挑高球无法突击）
      target = new THREE.Vector3(rand(-2.4, -0.4), rand(0.8, 1.4), backhandZ);
      time = rand(0.5, 0.64);
    } else {
      // 拉吊结合：后场高远球压反手位
      target = new THREE.Vector3(rand(-4.4, -3.4), rand(0.7, 1.1), backhandZ);
      time = rand(1.25, 1.45);
    }
    this.launch(p0, target, time);
    this.lastHitter = 'ai';
    this.aiCooldown = Math.max(0.28, 0.5 - lv * 0.03);
    this.ai.playSwing();
    sfx.whoosh();
    this.syncTip();
  }

  stepShuttle(dt) {
    const steps = 5;
    const h = Math.min(dt, 0.05) / steps;
    for (let i = 0; i < steps; i += 1) {
      this.ballVel.y -= G * h;
      // 羽毛球空气阻力：雨天阻力更大
      const dragK = this.ctx.world && this.ctx.world.raining ? 0.55 : 0.42;
      this.ballVel.multiplyScalar(Math.exp(-dragK * h));
      const prev = this.ball.position.clone();
      this.ball.position.addScaledVector(this.ballVel, h);
      this.ball.rotation.x += this.ballVel.length() * h * 1.2;

      // 过网 / 触网
      const netX = this.L.netX;
      if ((prev.x < netX && this.ball.position.x >= netX)
        || (prev.x > netX && this.ball.position.x <= netX)) {
        const k = (netX - prev.x) / (this.ball.position.x - prev.x);
        const cy = lerp(prev.y, this.ball.position.y, k);
        if (cy < this.L.netHeight) {
          this.ballVel.set(0, -1, 0);
          this.ball.position.set(netX + (prev.x < netX ? 0.2 : -0.2), Math.min(cy, this.L.netHeight - 0.05), this.ball.position.z);
          this.onPoint(this.lastHitter === 'player' ? 'ai' : 'player', '触网');
          return;
        }
      }

      // 落地
      if (this.ball.position.y <= 0.06) {
        this.resolveLanding();
        return;
      }
    }
  }

  resolveLanding() {
    const L = this.L;
    const x = this.ball.position.x;
    const z = this.ball.position.z;
    this.ball.position.y = 0.06;
    const halfW = L.width / 2;
    const x1 = L.center.x - L.length / 2;
    const x2 = L.center.x + L.length / 2;
    const z1 = L.center.z - halfW;
    const z2 = L.center.z + halfW;
    const inX = x >= x1 && x <= x2;
    const inZ = z >= z1 && z <= z2;
    const lineDist = Math.min(Math.abs(x - x1), Math.abs(x - x2), Math.abs(z - z1), Math.abs(z - z2));
    this.spawnLandMark(x, z, inX && inZ);
    if (!inX || !inZ) {
      const cm = Math.max(1, Math.round(lineDist * 100));
      this.ctx.ui.toast(`鹰眼：出界 ${cm} cm`, 'warn');
      this.onPoint(this.lastHitter === 'player' ? 'ai' : 'player', '出界');
      return;
    }
    if (lineDist < 0.1) this.ctx.ui.toast('鹰眼：压线！界内有效', 'good');
    if (x < L.netX) {
      this.onPoint('ai', '落在你半场');
    } else {
      this.onPoint('player', '落在对手半场');
    }
  }

  /** 落地鹰眼标记：界内绿色，界外红色 */
  spawnLandMark(x, z, isIn) {
    const geo = new THREE.RingGeometry(0.12, 0.19, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: isIn ? 0x7cffb2 : 0xff6b6b,
      transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.07, z);
    this.group.add(ring);
    this.landFx.push({ ring, geo, mat, life: 1.2, max: 1.2 });
  }

  updateLandFx(dt) {
    for (let i = this.landFx.length - 1; i >= 0; i -= 1) {
      const f = this.landFx[i];
      f.life -= dt;
      f.mat.opacity = Math.max(0, f.life / f.max);
      f.ring.scale.setScalar(1 + (1 - f.life / f.max) * 1.6);
      if (f.life <= 0) {
        this.group.remove(f.ring);
        f.geo.dispose();
        f.mat.dispose();
        this.landFx.splice(i, 1);
      }
    }
  }

  onPoint(winner, reason) {
    if (this.ballState === 'point') return;
    this.ballState = 'point';
    this.pointTimer = 1.4;
    this.server = winner;
    if (winner === 'player') {
      this.playerScore += 1;
      this.impact(0.8);
      sfx.score();
      sfx.cheer();
      sfx.celebrate();
      this.ctx.player.playCelebrate();
      this.ctx.vibrate?.(30);
      state.stats.totalScores += 1;
      const unlocked = checkAchievements();
      unlocked.forEach((a) => this.ctx.ui.toast(`成就解锁：${a.title} · 获得新皮肤！`, 'good'));
      this.ctx.ui.toast(`得分！${reason}`, 'good');
    } else {
      this.aiScore += 1;
      sfx.miss();
      this.ctx.ui.toast(`对手得分 · ${reason}`, 'warn');
    }
    this.syncTop();
    this.syncTip();
    if (this.playerScore >= this.targetScore || this.aiScore >= this.targetScore) {
      this.pointTimer = 999;
      this.endTraining();
    }
  }

  resetServe() {
    this.ballVel.set(0, 0, 0);
    this.syncTop();
    // 上一球得分方发球
    if (this.server === 'ai' && this.ai) {
      const b = this.ai.position;
      this.ball.position.set(b.x - 0.45, 1.35, b.z);
      this.ballState = 'rally';
      this.lastHitter = 'ai';
      this.aiCooldown = 0.1;
      const target = new THREE.Vector3(rand(-4.4, -0.4), rand(0.9, 1.5), this.L.center.z + rand(-2, 2));
      this.launch(this.ball.position.clone(), target, 1.05);
      this.ai.playSwing();
      sfx.whoosh();
      this.syncTip();
      return;
    }
    this.ballState = 'serve';
    this.lastHitter = 'player';
    const p = this.ctx.player.position;
    const f = this.ctx.player.facing;
    this.ball.position.set(p.x + Math.sin(f) * 0.45, 1.35, p.z + Math.cos(f) * 0.45);
    this.syncTip();
  }

  updateAI(dt) {
    if (!this.ai) return;
    const b = this.ball.position;
    let tx = 6.2;
    let tz = this.L.center.z;
    if (this.aiFake > 0) {
      // 被假动作骗到：短暂向网前移动
      this.aiFake -= dt;
      tx = this.L.netX + 1.1;
      tz = this.L.center.z;
    } else if (this.ballState === 'rally' && this.lastHitter === 'player') {
      // 反应延迟内先不启动，快球因此更容易打穿
      if (this.aiReactTimer > 0) {
        this.aiReactTimer = Math.max(0, this.aiReactTimer - dt);
      } else {
        tx = clamp(b.x, this.L.netX + 0.6, 8.4);
        tz = clamp(b.z, this.L.center.z - 4.2, this.L.center.z + 4.2);
      }
    }
    const dx = tx - this.ai.position.x;
    const dz = tz - this.ai.position.z;
    const dist = Math.hypot(dx, dz);
    const aiSpeed = 3.4 + Math.min(8, state.skills.badminton.level) * 0.18;
    if (dist > 0.2) {
      const step = Math.min(dist, aiSpeed * dt);
      this.ai.position.x += dx / dist * step;
      this.ai.position.z += dz / dist * step;
    }
    if (this.ballState === 'rally') {
      const face = Math.atan2(b.x - this.ai.position.x, b.z - this.ai.position.z);
      this.ai.facing = face;
      this.ai.body.rotation.y = face;
    } else {
      this.ai.facing = -Math.PI / 2;
      this.ai.body.rotation.y = -Math.PI / 2;
    }
    this.ai.updateAnimation(dt, dist > 0.2 ? aiSpeed : 0, 0);

    this.aiCooldown = Math.max(0, this.aiCooldown - dt);
    if (this.ballState === 'rally' && this.lastHitter === 'player' && this.aiCooldown <= 0) {
      const d = Math.hypot(b.x - this.ai.position.x, b.z - this.ai.position.z);
      // 快球更难接：水平速度越快，拦截半径越小
      const flatSpeed = Math.hypot(this.ballVel.x, this.ballVel.z);
      const reach = flatSpeed > 10 ? 1.6 : 2.1;
      if (b.x > this.L.netX + 0.2 && b.y < 2.7 && d < reach) this.aiHit();
    }
  }

  update(dt, input) {
    this.input = input || {};
    this.movePlayer(dt, input);
    const p = this.ctx.player.position;
    p.x = clamp(p.x, -6.2, this.L.netX - 0.5);
    p.z = clamp(p.z, this.L.center.z - 4.6, this.L.center.z + 4.6);

    if (this.ballState === 'serve') {
      const f = this.ctx.player.facing;
      this.ball.position.set(
        p.x + Math.sin(f) * 0.45, 1.35, p.z + Math.cos(f) * 0.45
      );
    } else if (this.ballState === 'rally') {
      this.stepShuttle(dt);
    } else if (this.ballState === 'point') {
      this.pointTimer -= dt;
      if (this.pointTimer <= 0 && !this.finished) this.resetServe();
    }

    this.updateAI(dt);
    this.updateLandFx(dt);
    this.updateCamera(dt);
    this.syncTop();
    this.syncTip();
  }

  endTraining() {
    if (this.finished) return;
    this.finished = true;
    const won = this.playerScore > this.aiScore;
    const diff = Math.abs(this.playerScore - this.aiScore);
    let grade = 'C';
    if (won) grade = diff >= 4 ? 'S' : diff >= 2 ? 'A' : 'B';
    else if (diff <= 1) grade = 'C';
    else grade = 'D';
    const exp = 18 + (won ? 15 : 5) + this.playerScore * 2;
    sfx.whistle();
    this.ctx.onFinish({
      sportId: 'badminton',
      title: won ? '羽毛球对打胜利！' : '羽毛球对打结束',
      icon: '🏸',
      grade,
      score: this.playerScore,
      won,
      exp,
      stats: [
        { label: '比分', value: `${this.playerScore} : ${this.aiScore}` },
        { label: '结果', value: won ? '胜利' : '惜败' },
        { label: '目标分', value: `${this.targetScore} 分` },
        { label: '对手', value: 'AI 陪练' }
      ]
    });
  }
}

/* ===================== 管理器 ===================== */

const GAMES = {
  basketball: BasketballGame,
  football: FootballGame,
  badminton: BadmintonGame
};

export class SportsManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.current = null;
    this.activeId = null;
  }

  start(id, mode = 'free') {
    this.stop();
    const Ctor = GAMES[id];
    if (!Ctor) return;
    this.ctx.ui.showSportGuide(id, this.ctx.isTouch, mode);
    this.current = new Ctor(this.ctx, { mode });
    this.activeId = id;
    this.current.enter();
  }

  stop() {
    if (this.current) {
      if (this.current.exit) this.current.exit();
      this.current = null;
      this.activeId = null;
    }
  }

  endTraining() {
    if (this.current && this.current.endTraining) this.current.endTraining();
  }

  /** 移动端「挑高」按钮 */
  liftHit() {
    if (this.current && this.current.liftHit) this.current.liftHit();
  }

  update(dt, input) {
    if (this.current) {
      this.current.update(dt, input || {});
      if (this.current.updateFx) this.current.updateFx(dt);
    }
  }

  onMouseDown() { if (this.current && this.current.onMouseDown) this.current.onMouseDown(); }
  onMouseUp() { if (this.current && this.current.onMouseUp) this.current.onMouseUp(); }
  onMouseMove(dx, dy) {
    if (!this.current) return;
    if (this.current.onMouseMove) this.current.onMouseMove(dx, dy);
    else if (this.current.camYaw !== undefined) {
      this.current.camYaw -= dx * 0.0024;
      this.current.camPitch = clamp(this.current.camPitch + dy * 0.0019, -0.12, 1.0);
    }
  }
  onKeyDown(code) { if (this.current && this.current.onKeyDown) this.current.onKeyDown(code); }
}
