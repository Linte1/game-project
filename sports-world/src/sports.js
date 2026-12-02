// 三大体育项目玩法：篮球自由投篮 / 足球自由带球射门 / 羽毛球隔网对打
// 玩家可在场地内自由移动，球有真实飞行、落地、捡球与得分反馈

import * as THREE from 'three';
import { LAYOUT } from './world.js';
import { state, spendStamina, regenStamina, maxStamina } from './state.js';
import { sfx } from './audio.js';
import { Player } from './player.js';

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
  constructor(ctx, ballRadius, ballType) {
    this.ctx = ctx;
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
    this.ctx.player.update(dt, { moveX: mx, moveZ: mz, sprint });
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
    this.ctx.camera.position.lerp(target.clone().add(off), Math.min(1, dt * 9));
    this.ctx.camera.lookAt(target);
  }

  snapCamera() {
    const p = this.ctx.player.position;
    const target = new THREE.Vector3(p.x, p.y + 1.35, p.z);
    const off = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch),
      Math.sin(this.camPitch),
      Math.cos(this.camYaw) * Math.cos(this.camPitch)
    ).multiplyScalar(this.camDist);
    this.ctx.camera.position.copy(target.clone().add(off));
    this.ctx.camera.lookAt(target);
  }

  /** 持球时球贴在角色前方（可带运球弹跳） */
  heldBall(dt, offset, bounce = true) {
    const p = this.ctx.player.position;
    const f = this.ctx.player.facing;
    let y = 0.14;
    if (bounce) {
      const t = performance.now() / 1000;
      const speed = Math.hypot(this.ctx.player.velocity.x, this.ctx.player.velocity.z);
      const freq = 4 + Math.min(speed, 9) * 0.55;
      y = 0.14 + Math.abs(Math.sin(t * freq)) * 0.55;
    }
    this.ball.position.set(p.x + Math.sin(f) * offset, y, p.z + Math.cos(f) * offset);
    this.ball.rotation.y += dt * 2;
  }

  farFromPlayer() {
    const p = this.ctx.player.position;
    return Math.hypot(this.ball.position.x - p.x, this.ball.position.z - p.z);
  }
}

/* ===================== 篮球 ===================== */

class BasketballGame extends FreeSportBase {
  constructor(ctx) {
    super(ctx, 0.12, 'basketball');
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
  }

  enter() {
    this.enterCamera(-50, -40, Math.PI, 0);
    this.ballState = 'held';
    this.ball.visible = true;
    const ui = this.ctx.ui;
    ui.showPower(true);
    ui.setPower(0, this.perfect.start, this.perfect.end);
    ui.sportTip('WASD 移动 · 鼠标视角 · 按住左键蓄力投篮 · 靠近球自动拾取');
    this.syncTop();
  }

  exit() {
    this.dispose();
  }

  syncTop() {
    const rate = this.shots ? Math.round((this.made / this.shots) * 100) : 0;
    this.ctx.ui.sportTop({
      icon: '🏀',
      name: '篮球自由训练',
      sub: `命中 ${this.made} / ${this.shots}（${rate}%）· ${this.streak > 0 ? `连中 ${this.streak}` : '自由练习'}`,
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
    sfx.shoot();
    this.ctx.ui.setPower(0, null, null);
    this.ctx.ui.showPower(false);
    this.syncTop();
    this.syncTip();
  }

  syncTip() {
    const ui = this.ctx.ui;
    if (this.ballState === 'held') {
      ui.sportTip('WASD 移动 · 按住左键蓄力投篮 · 力度落在绿区最佳 · R 要球');
      ui.showPower(true);
    } else if (this.ballState === 'flying') {
      ui.sportTip('球已出手，看看这一球的结果…');
      ui.showPower(false);
    } else {
      ui.sportTip('跑到篮球旁边自动拾取 · 按 R 可直接要球');
      ui.showPower(false);
    }
  }

  update(dt, input) {
    this.movePlayer(dt, input);

    if (this.ballState === 'held') {
      if (this.charging) this.power = Math.min(1, this.power + dt / 1.3);
      this.heldBall(dt, 0.52);
      const p = this.ctx.player.position;
      const aimYaw = this.forwardYaw();
      const p0 = new THREE.Vector3(p.x + Math.sin(aimYaw) * 0.4, 1.9, p.z + Math.cos(aimYaw) * 0.4);
      const calc = this.calcShot(p0, this.pickHoop(p0));
      this.perfect = { start: calc.perfectStart, end: calc.perfectEnd };
      this.ctx.ui.setPower(this.power, calc.perfectStart, calc.perfectEnd);
    } else if (this.ballState === 'flying') {
      this.stepBall(dt);
      this.checkBounds(dt);
    } else if (this.ballState === 'loose') {
      this.stepLoose(dt);
      this.checkBounds(dt);
      if (this.farFromPlayer() < 1.25 && this.ball.position.y < 1.4) {
        this.ballState = 'held';
        this.ballVel.set(0, 0, 0);
        sfx.click();
        this.syncTip();
      }
    }

    this.updateCamera(dt);
    this.syncTop();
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
    for (const h of this.hoops) {
      if (prev.y > h.y && this.ball.position.y <= h.y && this.ballVel.y < 0) {
        const dist = Math.hypot(this.ball.position.x - h.x, this.ball.position.z - h.z);
        if (dist < 0.28) {
          this.onScored();
          return;
        }
        if (dist < 0.42) {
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
    this.score += this.points;
    this.made += 1;
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    sfx.score();
    this.ctx.ui.toast(this.points === 3 ? '三分命中！ +3' : '进球！ +2', 'good');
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
      title: '篮球自由训练结束',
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
        { label: '最高连中', value: `${this.bestStreak}` }
      ]
    });
  }
}

/* ===================== 足球 ===================== */

class FootballGame extends FreeSportBase {
  constructor(ctx) {
    super(ctx, 0.12, 'football');
    this.id = 'football';
    const L = LAYOUT.football;
    this.goals = [
      { x: L.goalX, z: L.goalZ, dir: -1, keeper: true },
      { x: L.goalX, z: L.center.z + L.length / 2 - 0.2, dir: 1, keeper: false }
    ];
    this.bounds = { x1: 37, x2: 63, z1: -60, z2: -20 };
    this.goalWidth = L.goalWidth;
    this.goalHeight = L.goalHeight;
    this.score = 0;
    this.shots = 0;
    this.charging = false;
    this.power = 0;
    this.gkX = 0;
    this.gkDir = 1;
    this.gkTargetX = 0;
    this.keeperReaction = 0;
    this.pendingReturn = -1;

    this.gk = this.buildKeeper();
    this.group.add(this.gk);
  }

  buildKeeper() {
    const g = new THREE.Group();
    const kit = new THREE.MeshStandardMaterial({ color: 0x2ec27e, roughness: 0.7 });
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
    this.gkArms = arms;
    [-1, 1].forEach((s) => {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), dark);
      glove.position.set(s * 0.75, 1.3, 0);
      g.add(glove);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.16), dark);
      leg.position.set(s * 0.16, 0.36, 0);
      leg.castShadow = true;
      g.add(leg);
    });
    g.position.set(this.goals[0].x, 0, LAYOUT.football.gkZ);
    return g;
  }

  enter() {
    this.enterCamera(50, -41, Math.PI, 0);
    this.ballState = 'held';
    this.ball.visible = true;
    const ui = this.ctx.ui;
    ui.showPower(true);
    ui.setPower(0, null, null);
    ui.sportTip('WASD 带球移动 · 鼠标瞄准 · 按住左键蓄力射门 · 靠近球自动拾取');
    this.syncTop();
  }

  exit() {
    this.dispose();
  }

  syncTop() {
    const rate = this.shots ? Math.round((this.score / this.shots) * 100) : 0;
    this.ctx.ui.sportTop({
      icon: '⚽',
      name: '足球自由训练',
      sub: `进球 ${this.score} / 射门 ${this.shots}（${rate}%）· 自由带球`,
      score: String(this.score),
      scoreLabel: '球'
    });
  }

  syncTip() {
    const ui = this.ctx.ui;
    if (this.ballState === 'held') {
      ui.sportTip('WASD 带球移动 · 按住左键蓄力射门 · R 要球');
      ui.showPower(true);
    } else if (this.ballState === 'flying') {
      ui.sportTip('射门！看看守门员能不能扑到…');
      ui.showPower(false);
    } else {
      ui.sportTip('跑过去把球捡回来 · 按 R 可直接要球');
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
    sfx.click();
  }

  onMouseUp() {
    if (this.charging) this.shoot();
  }

  onKeyDown(code) {
    if (code === 'KeyR') this.giveBall('已呼叫足球回到脚下');
  }

  giveBall(msg) {
    this.ballState = 'held';
    this.ball.visible = true;
    this.ballVel.set(0, 0, 0);
    this.pendingReturn = -1;
    this.ball.position.copy(this.ctx.player.position);
    if (msg) this.ctx.ui.toast(msg, 'warn');
    this.syncTip();
  }

  pickGoal(p0) {
    const aim = this.forwardYaw();
    let best = null;
    let bestDiff = 0.5;
    this.goals.forEach((g) => {
      const yaw = Math.atan2(g.x - p0.x, g.z - p0.z);
      const diff = Math.abs(angleDiff(yaw, aim));
      if (diff < bestDiff) { bestDiff = diff; best = g; }
    });
    return best;
  }

  shoot() {
    this.charging = false;
    const p = this.ctx.player.position;
    const aimYaw = this.forwardYaw();
    this.ctx.player.facing = aimYaw;
    this.ctx.player.body.rotation.y = aimYaw;

    const p0 = this.ball.position.clone();
    const goal = this.pickGoal(p0);
    const level = state.skills.football.level;
    const over = Math.max(0, this.power - 0.72);
    const jitter = over * 1.4 * (1.15 - level * 0.07);

    let target;
    if (goal) {
      target = new THREE.Vector3(
        goal.x + rand(-1, 1) * jitter,
        Math.min(1.7, this.goalHeight * 0.7) + rand(-1, 1) * jitter * 0.7,
        goal.z
      );
    } else {
      target = new THREE.Vector3(
        p0.x + Math.sin(aimYaw) * 18 + rand(-1, 1) * jitter,
        1.4,
        p0.z + Math.cos(aimYaw) * 18 + rand(-1, 1) * jitter
      );
    }

    const dist = Math.hypot(target.x - p0.x, target.y - p0.y, target.z - p0.z);
    const speed = 16 + this.power * 17;
    const t = Math.max(0.16, dist / speed);
    this.ballVel.set(
      (target.x - p0.x) / t,
      (target.y - p0.y + 0.5 * G * t * t) / t,
      (target.z - p0.z) / t
    );
    this.ballState = 'flying';
    this.shots += 1;
    this.keeperReaction = 0.14 + level * 0.012;
    this.pendingReturn = -1;

    spendStamina(5);
    this.ctx.player.playKick();
    sfx.kick();
    this.ctx.ui.setPower(0, null, null);
    this.ctx.ui.showPower(false);
    this.syncTop();
    this.syncTip();
  }

  update(dt, input) {
    this.movePlayer(dt, input);
    this.updateKeeper(dt);

    if (this.ballState === 'held') {
      if (this.charging) this.power = Math.min(1, this.power + dt / 1.45);
      this.heldBall(dt, 0.55, false);
      this.ball.position.y = 0.12;
      this.ctx.ui.setPower(this.power, null, null);
    } else if (this.ballState === 'flying') {
      this.stepBall(dt);
      this.checkBounds(dt);
    } else if (this.ballState === 'loose') {
      this.stepLoose(dt);
      this.checkBounds(dt);
      if (this.farFromPlayer() < 1.25 && this.ball.position.y < 1.2) {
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
    if (this.ballState === 'flying') {
      if (this.keeperReaction > 0) {
        this.keeperReaction -= dt;
      } else if (this.ballVel.z < 0) {
        const tLine = (LAYOUT.football.gkZ - this.ball.position.z) / this.ballVel.z;
        if (tLine > 0 && tLine < 2) {
          const px = this.ball.position.x + this.ballVel.x * tLine;
          this.gkTargetX = clamp(px - this.goals[0].x, -3.3, 3.3);
        }
      }
    } else {
      this.gkTargetX = this.gkDir * 2.4;
      if (Math.abs(this.gkX - this.gkTargetX) < 0.3) this.gkDir *= -1;
    }
    const diff = this.gkTargetX - this.gkX;
    this.gkX += clamp(diff, -maxSpeed * dt, maxSpeed * dt);
    this.gk.position.x = this.goals[0].x + this.gkX;
    if (this.gkArms) this.gkArms.rotation.z = Math.sin(performance.now() / 200) * 0.05;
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

      // 守门员（仅北门）
      if (prev.z > LAYOUT.football.gkZ && this.ball.position.z <= LAYOUT.football.gkZ) {
        const k = (prev.z - LAYOUT.football.gkZ) / (prev.z - this.ball.position.z);
        const cx = lerp(prev.x, this.ball.position.x, k);
        const cy = lerp(prev.y, this.ball.position.y, k);
        if (Math.abs(cx - (this.goals[0].x + this.gkX)) < 0.78 && cy < 2.05 && cy > -0.1) {
          this.ballVel.z *= -0.35;
          this.ballVel.x = (cx - (this.goals[0].x + this.gkX)) * 4;
          this.ballVel.y = Math.abs(this.ballVel.y) * 0.5 + 1.1;
          this.ball.position.z = LAYOUT.football.gkZ + 0.12;
          sfx.bounce();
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
        if (Math.abs(cx - goal.x) < this.goalWidth / 2 - 0.08 && cy > 0 && cy < this.goalHeight - 0.03) {
          this.onGoal();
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

  onGoal() {
    this.score += 1;
    sfx.score();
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
    sfx.whistle();
    this.ctx.onFinish({
      sportId: 'football',
      title: '足球自由训练结束',
      icon: '⚽',
      grade,
      score: this.score,
      goals: this.score,
      shots: this.shots,
      exp,
      stats: [
        { label: '进球', value: `${this.score}` },
        { label: '射门', value: `${this.shots}` },
        { label: '命中率', value: `${Math.round(rate * 100)}%` },
        { label: '训练评价', value: this.score >= 3 ? '射术精湛' : '继续练习' }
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
    this.targetScore = 7;
    this.lastHitter = 'player';
    this.pointTimer = 0;
    this.aiCooldown = 0;
    this.ballState = 'serve';
    this.ai = null;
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
    ui.sportTip('按左键发球 · WASD 移动 · 球靠近时按左键挥拍');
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
      sub: `7 分制 · 你 ${this.playerScore} : ${this.aiScore} 对手`,
      score: `${this.playerScore} : ${this.aiScore}`,
      scoreLabel: ''
    });
  }

  syncTip() {
    const ui = this.ctx.ui;
    if (this.ballState === 'serve') {
      ui.sportTip('按左键发球，把球打过网');
    } else if (this.ballState === 'point') {
      ui.sportTip('本球结束，准备下一球…');
    } else if (this.lastHitter === 'ai' && this.canPlayerHit()) {
      ui.sportTip('球来了！按左键挥拍回球');
    } else if (this.lastHitter === 'ai') {
      ui.sportTip('移动到球的落点附近，准备挥拍');
    } else {
      ui.sportTip('球飞向对手半场，准备下一拍');
    }
  }

  canPlayerHit() {
    if (this.ballState !== 'rally' || this.lastHitter !== 'ai') return false;
    const b = this.ball.position;
    const p = this.ctx.player.position;
    return b.x < this.L.netX + 0.4
      && b.y < 2.9 && b.y > 0.1
      && Math.hypot(b.x - p.x, b.z - p.z) < 2.3;
  }

  onMouseDown() {
    if (this.ballState === 'serve') {
      this.doServe();
    } else if (this.canPlayerHit()) {
      this.doPlayerHit();
    }
  }

  launch(p0, target, time) {
    this.ball.position.copy(p0);
    this.ballVel.set(
      (target.x - p0.x) / time,
      (target.y - p0.y + 0.5 * G * time * time) / time,
      (target.z - p0.z) / time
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

  doPlayerHit() {
    const p0 = this.ball.position.clone();
    const forward = this.forwardYaw();
    const aimZ = clamp(Math.cos(forward) * 3.2, -2.6, 2.6);
    const target = new THREE.Vector3(
      rand(4.6, 7.2),
      rand(0.9, 1.5),
      this.L.center.z + aimZ + rand(-0.6, 0.6)
    );
    this.launch(p0, target, rand(0.95, 1.1));
    this.lastHitter = 'player';
    this.ctx.player.playSwing();
    spendStamina(2);
    sfx.whoosh();
    this.syncTip();
  }

  aiHit() {
    const p0 = this.ball.position.clone();
    const miss = Math.random() < 0.08;
    const target = miss
      ? new THREE.Vector3(
        rand(2.5, 7.5),
        rand(0.4, 1.1),
        this.L.center.z + (Math.random() < 0.5 ? -3.6 : 3.6)
      )
      : new THREE.Vector3(
        rand(-4.2, 0.4),
        rand(0.9, 1.5),
        this.L.center.z + rand(-2.2, 2.2)
      );
    this.launch(p0, target, 1.0 + Math.random() * 0.2);
    this.lastHitter = 'ai';
    this.aiCooldown = 0.5;
    this.ai.playSwing();
    sfx.whoosh();
    this.syncTip();
  }

  stepShuttle(dt) {
    const steps = 5;
    const h = Math.min(dt, 0.05) / steps;
    for (let i = 0; i < steps; i += 1) {
      this.ballVel.y -= G * h;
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

      // 出界（先落界外）
      const z = this.ball.position.z;
      if ((z < this.L.center.z - this.L.width / 2 - 0.3
        || z > this.L.center.z + this.L.width / 2 + 0.3
        || this.ball.position.x < -4.9
        || this.ball.position.x > 8.9) && this.ball.position.y < 1.2) {
        this.onPoint(this.lastHitter === 'player' ? 'ai' : 'player', '出界');
        return;
      }
    }
  }

  resolveLanding() {
    const x = this.ball.position.x;
    const z = this.ball.position.z;
    const inZ = z > this.L.center.z - this.L.width / 2 && z < this.L.center.z + this.L.width / 2;
    const inX = x > -4.8 && x < 8.8;
    this.ball.position.y = 0.06;
    if (!inZ || !inX) {
      this.onPoint(this.lastHitter === 'player' ? 'ai' : 'player', '出界');
      return;
    }
    if (x < this.L.netX) {
      this.onPoint('ai', '落在你半场');
    } else {
      this.onPoint('player', '落在对手半场');
    }
  }

  onPoint(winner, reason) {
    if (this.ballState === 'point') return;
    this.ballState = 'point';
    this.pointTimer = 1.4;
    if (winner === 'player') {
      this.playerScore += 1;
      sfx.score();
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
    this.ballState = 'serve';
    this.lastHitter = 'player';
    this.ballVel.set(0, 0, 0);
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
    if (this.ballState === 'rally' && this.lastHitter === 'player') {
      tx = clamp(b.x, this.L.netX + 0.6, 8.4);
      tz = clamp(b.z, this.L.center.z - 4.2, this.L.center.z + 4.2);
    }
    const dx = tx - this.ai.position.x;
    const dz = tz - this.ai.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.2) {
      const step = Math.min(dist, 4.0 * dt);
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
    this.ai.updateAnimation(dt, dist > 0.2 ? 4.0 : 0, 0);

    this.aiCooldown = Math.max(0, this.aiCooldown - dt);
    if (this.ballState === 'rally' && this.lastHitter === 'player' && this.aiCooldown <= 0) {
      const d = Math.hypot(b.x - this.ai.position.x, b.z - this.ai.position.z);
      if (b.x > this.L.netX + 0.2 && b.y < 2.7 && d < 2.1) this.aiHit();
    }
  }

  update(dt, input) {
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

  start(id) {
    this.stop();
    const Ctor = GAMES[id];
    if (!Ctor) return;
    this.current = new Ctor(this.ctx);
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

  update(dt, input) {
    if (this.current) this.current.update(dt, input || {});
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
