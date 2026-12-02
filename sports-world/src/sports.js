// 三大体育项目核心玩法：篮球投篮 / 足球射门 / 百米短跑
// 包含瞄准、蓄力、抛体物理、进球判定、守门员 AI、步频节奏与体力消耗

import * as THREE from 'three';
import { LAYOUT } from './world.js';
import { state, spendStamina, maxStamina } from './state.js';
import { sfx } from './audio.js';

const G = 9.8;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

/* ===================== 球体纹理 ===================== */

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
  const tex = type === 'basketball' ? basketballTexture() : footballTexture();
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 14),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.02 })
  );
  mesh.castShadow = true;
  return mesh;
}

/* ===================== 篮球 ===================== */

class BasketballGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'basketball';
    this.group = new THREE.Group();
    this.hoop = LAYOUT.basketball.hoop.clone();

    this.spots = [
      { x: 0, z: 6.75, name: '弧顶三分' },
      { x: -4.9, z: 4.7, name: '左翼三分' },
      { x: 4.9, z: 4.7, name: '右翼三分' },
      { x: 0, z: 4.3, name: '罚球线' },
      { x: -4.8, z: 2.1, name: '左侧中距离' },
      { x: 4.8, z: 2.1, name: '右侧中距离' },
      { x: -6.2, z: 1.0, name: '左侧底角' },
      { x: 6.2, z: 1.0, name: '右侧底角' }
    ];

    this.maxShots = 10;
    this.shots = 0;
    this.score = 0;
    this.made = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.exp = 0;

    this.phase = 'ready'; // ready | charging | flying | between
    this.power = 0;
    this.aimYaw = 0;
    this.aimPitch = 0;
    this.betweenTimer = 0;
    this.flyTime = 0;
    this.prevBallY = 0;
    this.prevBallZ = 0;
    this.shotDistance = 6.7;
    this.points = 2;
    this.touchedRim = false;

    this.ball = makeBall(0.12, 'basketball');
    this.ball.position.set(0, 1.2, 0);
    this.group.add(this.ball);
    this.ballVel = new THREE.Vector3();

    ctx.scene.add(this.group);
  }

  /* ---------- 生命周期 ---------- */
  enter() {
    const ui = this.ctx.ui;
    ui.showSportHud(true);
    ui.showPower(true);
    ui.showSprintHud(false);
    ui.sportTip('按住鼠标左键蓄力，松开投篮 · 绿色区域是最佳力度');
    this.moveToSpot(0);
    this.syncTop();
    this.syncPowerUI();
    this.ballInHand();
  }

  exit() {
    this.ctx.scene.remove(this.group);
    this.disposeGroup(this.group);
  }

  disposeGroup(group) {
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
  }

  moveToSpot(index) {
    const spot = this.spots[index % this.spots.length];
    const px = this.hoop.x + spot.x;
    const pz = this.hoop.z + spot.z;
    const yaw = Math.atan2(this.hoop.x - px, this.hoop.z - pz);
    this.ctx.player.teleport(px, 0, pz, yaw);
    this.ctx.player.locked = true;
    this.shotDistance = Math.hypot(spot.x, spot.z);
    this.points = this.shotDistance >= 6.75 ? 3 : 2;
    this.aimYaw = 0;
    this.aimPitch = 0;
    this.power = 0;
  }

  ballInHand() {
    const p = this.ctx.player.position;
    const fwd = this.forward();
    this.ball.position.set(p.x + fwd.x * 0.32, 1.16, p.z + fwd.z * 0.32);
    this.ballVel.set(0, 0, 0);
    this.ball.visible = true;
  }

  forward() {
    const p = this.ctx.player.position;
    const dx = this.hoop.x - p.x;
    const dz = this.hoop.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    return new THREE.Vector3(dx / len, 0, dz / len);
  }

  /* ---------- 输入 ---------- */
  onMouseDown() {
    if (this.phase !== 'ready') return;
    if (state.stamina < 4) {
      this.ctx.ui.toast('体力不足，先休息一下', 'warn');
      return;
    }
    this.phase = 'charging';
    this.power = 0;
    sfx.click();
  }

  onMouseUp() {
    if (this.phase !== 'charging') return;
    this.shoot();
  }

  onMouseMove(dx, dy) {
    if (this.phase !== 'ready' && this.phase !== 'charging') return;
    this.aimYaw = clamp(this.aimYaw + dx * 0.00035, -0.13, 0.13);
    this.aimPitch = clamp(this.aimPitch - dy * 0.00025, -0.10, 0.10);
  }

  /* ---------- 投篮 ---------- */
  shoot() {
    const p = this.ctx.player.position;
    const fwd = this.forward();
    const p0 = new THREE.Vector3(p.x + fwd.x * 0.35, 1.92, p.z + fwd.z * 0.35);

    const dx = this.hoop.x - p0.x;
    const dz = this.hoop.z - p0.z;
    const d = Math.hypot(dx, dz);
    const h = this.hoop.y - p0.y;
    const theta = THREE.MathUtils.degToRad(50) + this.aimPitch;
    const denom = 2 * Math.cos(theta) ** 2 * (d * Math.tan(theta) - h);
    const vIdeal = denom > 0 ? Math.sqrt((G * d * d) / denom) : 14;

    const level = state.skills.basketball.level;
    const tol = clamp(0.105 - (level - 1) * 0.009, 0.035, 0.105);
    const vMin = 5.5;
    const vMax = 15;
    const pPerfect = clamp((vIdeal - vMin) / (vMax - vMin), 0.05, 0.95);
    const inPerfect = Math.abs(this.power - pPerfect) <= tol;

    const baseYaw = Math.atan2(dx, dz);
    const aimScale = inPerfect ? 0.18 : 1;
    const yaw = baseYaw + this.aimYaw * aimScale;
    const speed = inPerfect ? vIdeal : lerp(vMin, vMax, this.power);

    const vh = speed * Math.cos(theta);
    this.ballVel.set(Math.sin(yaw) * vh, speed * Math.sin(theta), Math.cos(yaw) * vh);

    this.ball.position.copy(p0);
    this.prevBallY = p0.y;
    this.prevBallZ = p0.z;
    this.flyTime = 0;
    this.touchedRim = false;
    this.phase = 'flying';

    spendStamina(4);
    this.ctx.player.playShoot();
    sfx.shoot();
    this.ctx.ui.showPower(false);
    this.ctx.ui.setPower(0, null, null);
  }

  /* ---------- 每帧 ---------- */
  update(dt) {
    const ui = this.ctx.ui;

    if (this.phase === 'charging') {
      this.power = Math.min(1, this.power + dt / 1.25);
    }

    if (this.phase === 'ready' || this.phase === 'charging') {
      this.ballInHand();
      this.updateCamera(dt);
      this.syncPowerUI();
    } else if (this.phase === 'flying') {
      this.stepBall(dt);
      this.updateCamera(dt);
    } else if (this.phase === 'between') {
      this.betweenTimer -= dt;
      this.stepBall(dt, true);
      this.updateCamera(dt);
      if (this.betweenTimer <= 0) this.nextShot();
    }

    this.ctx.player.updateAnimation(dt, 0, 0);
    ui.sportTop(this.topData());
  }

  stepBall(dt, slow = false) {
    const steps = 4;
    const h = Math.min(dt, 0.05) / steps;
    for (let i = 0; i < steps; i += 1) {
      this.ballVel.y -= G * h;
      const prev = this.ball.position.clone();
      this.ball.position.addScaledVector(this.ballVel, h);

      // 旋转
      const spin = this.ballVel.length() * h;
      this.ball.rotation.x += spin * 0.9;
      this.ball.rotation.z += spin * 0.35;

      this.checkRim(prev);
      this.checkBackboard(prev);
      this.checkGround();
      this.checkOut();
    }
    this.flyTime += dt;
    if (!slow && this.flyTime > 5.5 && this.phase === 'flying') {
      this.endShot(false);
    }
  }

  checkRim(prev) {
    if (this.phase !== 'flying') return;
    const rimY = this.hoop.y;
    const y = this.ball.position.y;
    if (this.prevBallY > rimY && y <= rimY && this.ballVel.y < 0) {
      const dx = this.ball.position.x - this.hoop.x;
      const dz = this.ball.position.z - this.hoop.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.26) {
        this.onScored();
        return;
      }
      if (dist < 0.38) this.touchedRim = true;
    }
    this.prevBallY = y;
  }

  checkBackboard() {
    const boardZ = LAYOUT.basketball.backboardZ;
    const b = this.ball.position;
    if (this.ballVel.z < 0 && b.z <= boardZ + 0.14 && b.z >= boardZ - 0.3) {
      if (Math.abs(b.x - this.hoop.x) < 0.94 && b.y > 2.88 && b.y < 3.98) {
        b.z = boardZ + 0.15;
        this.ballVel.z = Math.abs(this.ballVel.z) * 0.55;
        this.ballVel.x *= 0.8;
        this.ballVel.y *= 0.7;
        this.touchedRim = true;
        sfx.bounce();
      }
    }
  }

  checkGround() {
    if (this.ball.position.y <= 0.12) {
      this.ball.position.y = 0.12;
      if (Math.abs(this.ballVel.y) > 1.2) sfx.bounce();
      this.ballVel.y = Math.abs(this.ballVel.y) * 0.52;
      this.ballVel.x *= 0.82;
      this.ballVel.z *= 0.82;
      if (this.ballVel.y < 0.6) this.ballVel.y = 0;
    }
  }

  checkOut() {
    const b = this.ball.position;
    if (this.phase !== 'flying') return;
    if (Math.abs(b.x - this.hoop.x) > 22 || b.z > this.hoop.z + 22 || b.z < this.hoop.z - 12) {
      this.endShot(false);
      return;
    }
    if (this.flyTime > 1.2
      && this.ballVel.length() < 0.7
      && this.ball.position.y <= 0.13) {
      this.endShot(false);
    }
  }

  onScored() {
    const madePoints = this.points;
    this.score += madePoints;
    this.made += 1;
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.exp += madePoints === 3 ? 8 : 6;
    sfx.score();
    this.ctx.ui.toast(madePoints === 3 ? '三分命中！ +3' : '进球！ +2', 'good');
    this.endShot(true);
  }

  endShot(made) {
    if (this.phase === 'between') return;
    if (!made) {
      this.streak = 0;
      this.exp += 2;
      sfx.miss();
    }
    this.shots += 1;
    this.phase = 'between';
    this.betweenTimer = 0.85;
    this.syncTop();
  }

  nextShot() {
    if (this.shots >= this.maxShots) {
      this.finish();
      return;
    }
    this.moveToSpot(this.shots);
    this.phase = 'ready';
    this.power = 0;
    this.ballInHand();
    this.ctx.ui.showPower(true);
    this.ctx.ui.setPower(0, null, null);
    this.syncTop();
  }

  finish() {
    const rate = this.made / this.maxShots;
    let grade = 'C';
    if (rate >= 0.8) grade = 'S';
    else if (rate >= 0.6) grade = 'A';
    else if (rate >= 0.4) grade = 'B';
    sfx.whistle();
    this.ctx.onFinish({
      sportId: 'basketball',
      title: '篮球训练结束',
      icon: '🏀',
      grade,
      score: this.score,
      made: this.made,
      shots: this.maxShots,
      exp: this.exp,
      stats: [
        { label: '总得分', value: `${this.score}` },
        { label: '命中', value: `${this.made} / ${this.maxShots}` },
        { label: '命中率', value: `${Math.round(rate * 100)}%` },
        { label: '最高连中', value: `${this.bestStreak}` }
      ]
    });
  }

  /* ---------- 相机 / UI ---------- */
  updateCamera(dt) {
    const cam = this.ctx.camera;
    const p = this.ctx.player.position;
    const fwd = this.forward();
    const targetPos = new THREE.Vector3(
      p.x - fwd.x * 7.2,
      3.55,
      p.z - fwd.z * 7.2
    );
    cam.position.lerp(targetPos, Math.min(1, dt * 5));
    cam.lookAt(this.hoop.x, 2.55, this.hoop.z);
  }

  topData() {
    return {
      icon: '🏀',
      name: '篮球训练',
      sub: `第 ${Math.min(this.shots + 1, this.maxShots)} / ${this.maxShots} 球 · ${this.points} 分球`,
      score: String(this.score),
      scoreLabel: '分'
    };
  }

  syncTop() {
    this.ctx.ui.sportTop(this.topData());
  }

  syncPowerUI() {
    const level = state.skills.basketball.level;
    const tol = clamp(0.105 - (level - 1) * 0.009, 0.035, 0.105);
    const p = this.ctx.player.position;
    const fwd = this.forward();
    const px = p.x + fwd.x * 0.35;
    const pz = p.z + fwd.z * 0.35;
    const dx = this.hoop.x - px;
    const dz = this.hoop.z - pz;
    const d = Math.hypot(dx, dz);
    const h = this.hoop.y - 1.92;
    const theta = THREE.MathUtils.degToRad(50) + this.aimPitch;
    const denom = 2 * Math.cos(theta) ** 2 * (d * Math.tan(theta) - h);
    const vIdeal = denom > 0 ? Math.sqrt((G * d * d) / denom) : 14;
    const pPerfect = clamp((vIdeal - 5.5) / 9.5, 0.05, 0.95);
    this.ctx.ui.setPower(this.power, pPerfect - tol, pPerfect + tol);
  }
}

/* ===================== 足球 ===================== */

class FootballGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'football';
    this.group = new THREE.Group();
    const L = LAYOUT.football;
    this.goalZ = L.goalZ;
    this.goalX = L.goalX;
    this.halfW = L.goalWidth / 2 - 0.08;
    this.goalHeight = L.goalHeight;
    this.gkZ = L.gkZ;

    this.maxShots = 5;
    this.shots = 0;
    this.goals = 0;
    this.exp = 0;
    this.phase = 'aim'; // aim | charging | flying | between
    this.power = 0;
    this.aimX = 0;
    this.aimY = 1.1;
    this.betweenTimer = 0;
    this.flyTime = 0;
    this.keeperReaction = 0;

    this.ball = makeBall(0.12, 'football');
    this.group.add(this.ball);
    this.ballVel = new THREE.Vector3();

    // 守门员
    this.gk = this.buildKeeper();
    this.group.add(this.gk);
    this.gkX = 0;
    this.gkDir = 1;
    this.gkTargetX = 0;
    this.gkSpeed = 4.0;
    this.reactionDelay = 0.14;

    // 3D 准星
    this.reticle = this.buildReticle();
    this.group.add(this.reticle);

    // 球门框辅助（复用世界里的球门，这里只做参考平面）
    this.prevZ = 0;

    ctx.scene.add(this.group);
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

    g.position.set(this.goalX, 0, this.gkZ);
    return g;
  }

  buildReticle() {
    const tex = canvasTex(128, 128, (g, W, H) => {
      g.clearRect(0, 0, W, H);
      g.strokeStyle = '#ffb347';
      g.lineWidth = 7;
      g.beginPath(); g.arc(W / 2, H / 2, 42, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(W / 2, 8); g.lineTo(W / 2, 34); g.stroke();
      g.beginPath(); g.moveTo(W / 2, H - 8); g.lineTo(W / 2, H - 34); g.stroke();
      g.beginPath(); g.moveTo(8, H / 2); g.lineTo(34, H / 2); g.stroke();
      g.beginPath(); g.moveTo(W - 8, H / 2); g.lineTo(W - 34, H / 2); g.stroke();
      g.fillStyle = '#ff8a2b';
      g.beginPath(); g.arc(W / 2, H / 2, 5, 0, Math.PI * 2); g.fill();
    });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, transparent: true, depthTest: true, depthWrite: false
    }));
    sprite.scale.set(0.95, 0.95, 1);
    sprite.position.set(this.goalX, 1.1, this.goalZ + 0.08);
    return sprite;
  }

  enter() {
    const ui = this.ctx.ui;
    const p = LAYOUT.football;
    const px = this.goalX;
    const pz = p.penaltyZ;
    this.ctx.player.teleport(px, 0, pz, Math.PI);
    this.ctx.player.locked = true;

    this.ball.position.set(px, 0.13, pz - 0.55);
    this.ball.visible = true;

    ui.showSportHud(true);
    ui.showPower(true);
    ui.showSprintHud(false);
    ui.sportTip('移动鼠标瞄准球门 · 按住左键蓄力 · 松开射门');
    ui.setPower(0, null, null);
    this.updateReticle();
    this.syncTop();
  }

  exit() {
    this.ctx.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
  }

  /* ---------- 输入 ---------- */
  onMouseMove(dx, dy) {
    if (this.phase !== 'aim' && this.phase !== 'charging') return;
    this.aimX = clamp(this.aimX + dx * 0.0075, -3.4, 3.4);
    this.aimY = clamp(this.aimY - dy * 0.0065, 0.28, 2.3);
    this.updateReticle();
  }

  onMouseDown() {
    if (this.phase !== 'aim') return;
    if (state.stamina < 5) {
      this.ctx.ui.toast('体力不足，先休息一下', 'warn');
      return;
    }
    this.phase = 'charging';
    this.power = 0;
    sfx.click();
  }

  onMouseUp() {
    if (this.phase !== 'charging') return;
    this.shoot();
  }

  updateReticle() {
    this.reticle.position.set(this.goalX + this.aimX, this.aimY, this.goalZ + 0.08);
  }

  shoot() {
    const p0 = this.ball.position.clone();
    const level = state.skills.football.level;

    // 力量过大导致精度抖动
    const over = Math.max(0, this.power - 0.7);
    const jitterScale = over * 1.5 * (1.15 - level * 0.07);
    const jx = rand(-1, 1) * jitterScale;
    const jy = rand(-1, 1) * jitterScale * 0.7;

    const tx = this.goalX + this.aimX + jx;
    const ty = this.aimY + jy;
    const tz = this.goalZ;

    const dist = Math.hypot(tx - p0.x, ty - p0.y, tz - p0.z);
    const speed = 16 + this.power * 17;
    const t = Math.max(0.16, dist / speed);
    this.ballVel.set(
      (tx - p0.x) / t,
      (ty - p0.y + 0.5 * G * t * t) / t,
      (tz - p0.z) / t
    );

    this.prevZ = p0.z;
    this.flyTime = 0;
    this.phase = 'flying';
    this.reticle.visible = false;
    this.keeperReaction = this.reactionDelay;

    spendStamina(5);
    this.ctx.player.playKick();
    sfx.kick();
    this.ctx.ui.showPower(false);
    this.ctx.ui.setPower(0, null, null);
  }

  /* ---------- 每帧 ---------- */
  update(dt) {
    const ui = this.ctx.ui;

    if (this.phase === 'charging') {
      this.power = Math.min(1, this.power + dt / 1.45);
      ui.setPower(this.power, null, null);
    }

    this.updateKeeper(dt);

    if (this.phase === 'flying') {
      this.stepBall(dt);
      this.flyTime += dt;
      if (this.flyTime > 4) this.endShot(false);
    } else if (this.phase === 'between') {
      this.betweenTimer -= dt;
      if (this.betweenTimer <= 0) this.nextShot();
    } else if (this.phase === 'aim' || this.phase === 'charging') {
      // 球随脚边轻微晃动
      this.ball.position.y = 0.13;
    }

    // 相机
    const cam = this.ctx.camera;
    const p = this.ctx.player.position;
    const targetPos = new THREE.Vector3(p.x, 3.5, p.z + 8.2);
    cam.position.lerp(targetPos, Math.min(1, dt * 5));
    cam.lookAt(this.goalX + this.aimX * 0.35, 1.25, this.goalZ);

    this.ctx.player.updateAnimation(dt, 0, 0);
    ui.sportTop(this.topData());
  }

  updateKeeper(dt) {
    const level = state.skills.football.level;
    const maxSpeed = Math.max(2.6, 4.2 - level * 0.12);

    if (this.phase === 'flying') {
      if (this.keeperReaction > 0) {
        this.keeperReaction -= dt;
      } else if (this.ballVel.z < 0) {
        const tLine = (this.gkZ - this.ball.position.z) / this.ballVel.z;
        if (tLine > 0 && tLine < 2) {
          const px = this.ball.position.x + this.ballVel.x * tLine;
          this.gkTargetX = clamp(px, -3.25, 3.25);
        }
      }
    } else {
      // 巡逻
      this.gkTargetX = this.gkDir * 2.4;
      if (Math.abs(this.gkX - this.gkTargetX) < 0.3) this.gkDir *= -1;
    }

    const diff = this.gkTargetX - this.gkX;
    const move = clamp(diff, -maxSpeed * dt, maxSpeed * dt);
    this.gkX = clamp(this.gkX + move, -3.25, 3.25);
    this.gk.position.x = this.goalX + this.gkX;
    if (this.gkArms) {
      this.gkArms.rotation.z = Math.sin(this.flyTime * 10) * 0.04;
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

      // 守门员平面
      if (prev.z > this.gkZ && this.ball.position.z <= this.gkZ) {
        const k = (prev.z - this.gkZ) / (prev.z - this.ball.position.z);
        const cx = lerp(prev.x, this.ball.position.x, k);
        const cy = lerp(prev.y, this.ball.position.y, k);
        if (Math.abs(cx - (this.goalX + this.gkX)) < 0.78 && cy < 2.05 && cy > -0.1) {
          // 扑救
          this.ballVel.z *= -0.35;
          this.ballVel.x = (cx - (this.goalX + this.gkX)) * 4;
          this.ballVel.y = Math.abs(this.ballVel.y) * 0.5 + 1.2;
          this.ball.position.z = this.gkZ + 0.12;
          sfx.bounce();
          this.ctx.ui.toast('被守门员扑出！', 'warn');
          this.endShot(false);
          return;
        }
      }

      // 门线
      if (prev.z > this.goalZ && this.ball.position.z <= this.goalZ) {
        const k = (prev.z - this.goalZ) / (prev.z - this.ball.position.z);
        const cx = lerp(prev.x, this.ball.position.x, k);
        const cy = lerp(prev.y, this.ball.position.y, k);
        const inGoal = Math.abs(cx - this.goalX) < this.halfW && cy > 0 && cy < this.goalHeight - 0.04;
        if (inGoal) {
          this.onGoal();
          return;
        }
        // 门柱
        if (Math.abs(Math.abs(cx - this.goalX) - this.halfW - 0.08) < 0.16 && cy < this.goalHeight) {
          this.ballVel.z *= -0.4;
          this.ballVel.x *= 0.4;
          sfx.bounce();
          this.ctx.ui.toast('击中门柱！', 'warn');
        }
        this.endShot(false);
        return;
      }

      // 地面
      if (this.ball.position.y <= 0.12) {
        this.ball.position.y = 0.12;
        this.ballVel.y = Math.abs(this.ballVel.y) * 0.35;
        this.ballVel.x *= 0.7;
        this.ballVel.z *= 0.7;
      }
    }
  }

  onGoal() {
    this.goals += 1;
    this.exp += 10;
    sfx.score();
    this.ctx.ui.toast('进球！ 漂亮！', 'good');
    this.endShot(true);
  }

  endShot(scored) {
    if (this.phase === 'between') return;
    if (!scored && this.phase === 'flying') this.exp += 3;
    this.shots += 1;
    this.phase = 'between';
    this.betweenTimer = 1.0;
    this.reticle.visible = true;
    this.syncTop();
  }

  nextShot() {
    if (this.shots >= this.maxShots) {
      this.finish();
      return;
    }
    this.phase = 'aim';
    this.power = 0;
    this.aimX = 0;
    this.aimY = 1.1;
    this.updateReticle();
    this.reticle.visible = true;
    const p = this.ctx.player.position;
    this.ball.position.set(p.x, 0.13, p.z - 0.55);
    this.ballVel.set(0, 0, 0);
    this.ctx.ui.showPower(true);
    this.ctx.ui.setPower(0, null, null);
    this.syncTop();
  }

  finish() {
    let grade = 'D';
    if (this.goals >= 5) grade = 'S';
    else if (this.goals === 4) grade = 'A';
    else if (this.goals === 3) grade = 'B';
    else if (this.goals === 2) grade = 'C';
    sfx.whistle();
    this.ctx.onFinish({
      sportId: 'football',
      title: '足球射门训练结束',
      icon: '⚽',
      grade,
      score: this.goals,
      goals: this.goals,
      shots: this.maxShots,
      exp: this.exp,
      stats: [
        { label: '进球', value: `${this.goals} / ${this.maxShots}` },
        { label: '命中率', value: `${Math.round((this.goals / this.maxShots) * 100)}%` },
        { label: '射门次数', value: `${this.maxShots}` },
        { label: '训练评价', value: this.goals >= 3 ? '射术精湛' : '继续练习' }
      ]
    });
  }

  topData() {
    return {
      icon: '⚽',
      name: '足球射门',
      sub: `第 ${Math.min(this.shots + 1, this.maxShots)} / ${this.maxShots} 球`,
      score: String(this.goals),
      scoreLabel: '球'
    };
  }

  syncTop() {
    this.ctx.ui.sportTop(this.topData());
  }
}

/* ===================== 短跑 ===================== */

class SprintGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'sprint';
    this.L = LAYOUT.sprint;
    this.phase = 'countdown'; // countdown | running | done
    this.countdown = 3.4;
    this.time = 0;
    this.distance = 0;
    this.cadence = 0;
    this.nextKey = 'a';
    this.speed = 0;
    this.drainRate = 6.4;
    this.finished = false;
    this.lastCount = 4;
  }

  enter() {
    const ui = this.ctx.ui;
    const L = this.L;
    this.ctx.player.teleport(L.startX, L.z, Math.PI / 2);
    this.ctx.player.locked = true;
    this.ctx.player.body.rotation.y = Math.PI / 2;
    this.ctx.player.position.z = L.z;

    ui.showSportHud(true);
    ui.showPower(false);
    ui.showSprintHud(true);
    ui.sportTip('发令后交替按 A / D 保持步频，节奏越快跑得越快');
    ui.setPower(0, null, null);
    ui.setCadence(0, this.nextKey);
    ui.setSprintDist(0, 0);

    const level = state.skills.sprint.level;
    this.drainRate = Math.max(4.8, 6.9 - level * 0.22);
    this.syncTop();
    this.setCountdown('3');
    sfx.countdown(false);
  }

  exit() {}

  setCountdown(text) {
    this.ctx.ui.setCountdown(text);
  }

  onKeyDown(code) {
    if (this.phase !== 'running') return;
    let key = null;
    if (code === 'KeyA' || code === 'ArrowLeft') key = 'a';
    else if (code === 'KeyD' || code === 'ArrowRight') key = 'd';
    if (!key) return;

    if (key === this.nextKey) {
      this.cadence = Math.min(1, this.cadence + 0.22);
      this.nextKey = this.nextKey === 'a' ? 'd' : 'a';
      sfx.step();
      this.ctx.ui.flashCadenceKey(key);
    } else {
      this.cadence = Math.max(0, this.cadence - 0.12);
      this.ctx.ui.flashCadenceKey(key, true);
    }
    this.ctx.ui.setCadence(this.cadence, this.nextKey);
  }

  update(dt) {
    const ui = this.ctx.ui;
    const player = this.ctx.player;

    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (this.countdown <= 0) {
        this.phase = 'running';
        ui.setCountdown('GO!');
        ui.sportTip('交替按 A / D 保持步频！');
        sfx.countdown(true);
        setTimeout(() => ui.setCountdown(null), 550);
      } else if (n !== this.lastCount) {
        this.lastCount = n;
        ui.setCountdown(String(n));
        sfx.countdown(false);
      }
      this.lookCamera(dt);
      player.updateAnimation(dt, 0, 0);
      this.syncTop();
      return;
    }

    if (this.phase === 'running') {
      this.time += dt;
      this.cadence = Math.max(0, this.cadence - dt * 0.52);

      const drained = spendStamina(this.drainRate * dt);
      if (!drained) {
        // 没体力了，速度自然下降
      }

      const level = state.skills.sprint.level;
      const base = 6.0 + level * 0.32;
      const staminaFactor = 0.5 + 0.5 * (state.stamina / maxStamina());
      const targetSpeed = base * (0.72 + this.cadence * 0.55) * staminaFactor;
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 3.2);

      player.position.x += this.speed * dt;
      player.position.z = this.L.z;
      player.facing = Math.PI / 2;
      player.body.rotation.y = Math.PI / 2;
      player.updateAnimation(dt, this.speed, 0);

      this.distance = clamp(player.position.x - this.L.startX, 0, 100);
      ui.setCadence(this.cadence, this.nextKey);
      ui.setSprintDist(this.distance, this.time);

      if (this.distance >= 100) {
        this.finish();
        return;
      }
    }

    this.lookCamera(dt);
    ui.sportTop(this.topData());
  }

  lookCamera(dt) {
    const cam = this.ctx.camera;
    const p = this.ctx.player.position;
    const target = new THREE.Vector3(p.x - 6.6, 4.0, p.z + 6.8);
    cam.position.lerp(target, Math.min(1, dt * 5));
    cam.lookAt(p.x + 4.5, 1.05, p.z);
  }

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.phase = 'done';
    this.speed = 0;

    let grade = 'D';
    if (this.time < 11.5) grade = 'S';
    else if (this.time < 13) grade = 'A';
    else if (this.time < 15) grade = 'B';
    else if (this.time < 17) grade = 'C';

    const bonus = { S: 18, A: 10, B: 4, C: 0, D: 0 }[grade];
    const exp = 18 + bonus;
    sfx.whistle();
    this.ctx.ui.setCountdown(null);
    this.ctx.onFinish({
      sportId: 'sprint',
      title: '百米短跑结束',
      icon: '🏃',
      grade,
      time: Number(this.time.toFixed(2)),
      score: Number(this.time.toFixed(2)),
      exp,
      stats: [
        { label: '用时', value: `${this.time.toFixed(2)} 秒` },
        { label: '评级', value: grade },
        { label: '平均速度', value: `${(100 / Math.max(0.1, this.time)).toFixed(1)} m/s` },
        { label: '剩余体力', value: `${Math.round(state.stamina)}` }
      ]
    });
  }

  topData() {
    return {
      icon: '🏃',
      name: '百米短跑',
      sub: '100 米计时',
      score: this.time.toFixed(2),
      scoreLabel: '秒'
    };
  }

  syncTop() {
    this.ctx.ui.sportTop(this.topData());
  }
}

/* ===================== 管理器 ===================== */

const GAMES = {
  basketball: BasketballGame,
  football: FootballGame,
  sprint: SprintGame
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

  update(dt) {
    if (this.current) this.current.update(dt);
  }

  onMouseDown() { if (this.current && this.current.onMouseDown) this.current.onMouseDown(); }
  onMouseUp() { if (this.current && this.current.onMouseUp) this.current.onMouseUp(); }
  onMouseMove(dx, dy) { if (this.current && this.current.onMouseMove) this.current.onMouseMove(dx, dy); }
  onKeyDown(code) { if (this.current && this.current.onKeyDown) this.current.onKeyDown(code); }
}
