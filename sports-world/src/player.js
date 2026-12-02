// 火柴人角色：建模、移动、跑步/投篮/踢球动画

import * as THREE from 'three';
import { sfx } from './audio.js';

const WORLD_LIMIT = 140;

const DEFAULTS = {
  jersey: 0xff8a2b,
  shorts: 0x1e2b45,
  skin: 0xf2c79b,
  shoe: 0x0c1424
};

function mat(color, roughness = 0.75) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });
}

export class Player {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.colors = { ...DEFAULTS, ...options };
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    scene.add(this.root);

    this.velocity = new THREE.Vector3();
    this.vy = 0;
    this.grounded = true;
    this.facing = 0;
    this.locked = false;
    this.animTime = 0;
    this.moveBlend = 0;
    this.sprintBlend = 0;
    this.shootTimer = 0;
    this.kickTimer = 0;
    this.swingTimer = 0;
    this.racket = null;
    this.idleTime = Math.random() * 10;
    this.stepPhase = 0;
    this.speedNow = 0;
    this.dribble = false;

    this.build();
  }

  build() {
    const c = this.colors;
    const jerseyMat = mat(c.jersey, 0.62);
    const shortsMat = mat(c.shorts, 0.8);
    const skinMat = mat(c.skin, 0.85);
    const shoeMat = mat(c.shoe, 0.5);

    // 躯干
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.52, 12), jerseyMat);
    torso.position.y = 1.14;
    torso.castShadow = true;
    this.body.add(torso);

    // 短裤
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.22, 12), shortsMat);
    shorts.position.y = 0.83;
    shorts.castShadow = true;
    this.body.add(shorts);

    // 脖子 + 头
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.08, 8), skinMat);
    neck.position.y = 1.43;
    this.body.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), skinMat);
    head.position.y = 1.58;
    head.castShadow = true;
    this.body.add(head);
    this.head = head;

    // 手臂
    this.armL = this.makeLimb(-0.2, 1.33, 0.052, 0.52, jerseyMat, skinMat, true);
    this.armR = this.makeLimb(0.2, 1.33, 0.052, 0.52, jerseyMat, skinMat, true);
    this.handR = this.armR.userData.hand;

    // 腿
    this.legL = this.makeLimb(-0.095, 0.9, 0.065, 0.88, shortsMat, skinMat, false);
    this.legR = this.makeLimb(0.095, 0.9, 0.065, 0.88, shortsMat, skinMat, false);
    // 鞋
    [this.legL, this.legR].forEach((leg) => {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.075, 0.24), shoeMat);
      shoe.position.set(0, -0.895, 0.045);
      shoe.castShadow = true;
      leg.add(shoe);
    });
  }

  /**
   * 生成一节肢体。pivot 位于关节处，网格向下延伸。
   */
  makeLimb(x, y, radius, length, upperMat, lowerMat, isArm) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    this.body.add(pivot);

    const upperLen = length * (isArm ? 0.55 : 0.5);
    const lowerLen = length - upperLen;

    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 0.9, upperLen, 8),
      upperMat
    );
    upper.position.y = -upperLen / 2;
    upper.castShadow = true;
    pivot.add(upper);

    const lowerPivot = new THREE.Group();
    lowerPivot.position.y = -upperLen;
    pivot.add(lowerPivot);

    const lower = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.85, radius * 0.7, lowerLen, 8),
      lowerMat
    );
    lower.position.y = -lowerLen / 2;
    lower.castShadow = true;
    lowerPivot.add(lower);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.15, 10, 8), lowerMat);
    hand.position.y = -lowerLen;
    hand.castShadow = true;
    lowerPivot.add(hand);

    pivot.userData.lowerPivot = lowerPivot;
    pivot.userData.hand = hand;
    return pivot;
  }

  get position() {
    return this.root.position;
  }

  getHandWorld(target = new THREE.Vector3()) {
    return this.handR.getWorldPosition(target);
  }

  setFacing(yaw) {
    this.facing = yaw;
  }

  teleport(x, z, yaw = this.facing) {
    this.root.position.set(x, 0, z);
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.grounded = true;
    this.facing = yaw;
    this.body.rotation.y = yaw;
  }

  jump() {
    if (!this.grounded || this.locked) return;
    this.vy = 5.2;
    this.grounded = false;
  }

  playShoot() {
    this.shootTimer = 0.55;
  }

  playKick() {
    this.kickTimer = 0.5;
  }

  playSwing() {
    this.swingTimer = 0.45;
  }

  attachRacket() {
    if (this.racket) return;
    const group = new THREE.Group();
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x1b2433, roughness: 0.8 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x35d6e8, roughness: 0.4, metalness: 0.3 });
    const faceMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.18, side: THREE.DoubleSide
    });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6), handleMat);
    handle.position.y = -0.15;
    group.add(handle);
    const head = new THREE.Mesh(new THREE.CircleGeometry(0.14, 18), faceMat);
    head.position.y = -0.44;
    group.add(head);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 6, 18), frameMat);
    frame.position.y = -0.44;
    group.add(frame);
    group.position.y = -0.234;
    this.armR.userData.lowerPivot.add(group);
    this.racket = group;
  }

  detachRacket() {
    if (!this.racket) return;
    this.armR.userData.lowerPivot.remove(this.racket);
    this.racket.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    this.racket = null;
  }

  /**
   * @param {number} dt
   * @param {{moveX:number, moveZ:number, sprint:boolean, locked?:boolean}} input
   * @returns {{moving:boolean, sprinting:boolean, speed:number}}
   */
  update(dt, input) {
    const locked = !!input.locked || this.locked;
    let mx = locked ? 0 : (input.moveX || 0);
    let mz = locked ? 0 : (input.moveZ || 0);
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const moving = len > 0.05;
    const sprinting = moving && !!input.sprint;

    const targetSpeed = moving ? (sprinting ? 9.2 : 5.4) : 0;
    const accel = moving ? 16 : 20;
    const cur = this.velocity;
    const targetVX = mx * targetSpeed;
    const targetVZ = mz * targetSpeed;
    cur.x += (targetVX - cur.x) * Math.min(1, accel * dt);
    cur.z += (targetVZ - cur.z) * Math.min(1, accel * dt);

    this.root.position.x += cur.x * dt;
    this.root.position.z += cur.z * dt;
    this.root.position.x = THREE.MathUtils.clamp(this.root.position.x, -WORLD_LIMIT, WORLD_LIMIT);
    this.root.position.z = THREE.MathUtils.clamp(this.root.position.z, -WORLD_LIMIT, WORLD_LIMIT);

    // 跳跃与重力
    if (!this.grounded || this.vy > 0) {
      this.vy -= 18 * dt;
      this.root.position.y += this.vy * dt;
      if (this.root.position.y <= 0) {
        this.root.position.y = 0;
        this.vy = 0;
        this.grounded = true;
      }
    }

    // 朝向
    const planarSpeed = Math.hypot(cur.x, cur.z);
    if (moving && planarSpeed > 0.2) {
      const targetYaw = Math.atan2(cur.x, cur.z);
      let diff = targetYaw - this.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facing += diff * Math.min(1, 14 * dt);
    }
    this.body.rotation.y = this.facing;

    this.speedNow = planarSpeed;
    this.dribble = !!input.dribble;
    this.updateAnimation(dt, planarSpeed, targetSpeed);

    // 脚步声
    if (planarSpeed > 1 && this.grounded) {
      this.stepPhase += dt * (planarSpeed > 7 ? 11 : 7.5);
      if (this.stepPhase > Math.PI) {
        this.stepPhase -= Math.PI;
        sfx.step();
      }
    }

    return { moving, sprinting, speed: planarSpeed };
  }

  updateAnimation(dt, speed, targetSpeed) {
    this.idleTime += dt;
    this.shootTimer = Math.max(0, this.shootTimer - dt);
    this.kickTimer = Math.max(0, this.kickTimer - dt);
    this.swingTimer = Math.max(0, this.swingTimer - dt);

    const moveTarget = THREE.MathUtils.clamp(speed / 5.4, 0, 1);
    this.moveBlend += (moveTarget - this.moveBlend) * Math.min(1, 10 * dt);
    const sprintTarget = THREE.MathUtils.clamp((speed - 6) / 3.4, 0, 1);
    this.sprintBlend += (sprintTarget - this.sprintBlend) * Math.min(1, 8 * dt);

    const b = this.moveBlend;
    const s = this.sprintBlend;
    const rate = 4.6 + s * 5.2;
    this.animTime += dt * rate;

    const swing = Math.sin(this.animTime);
    const amp = (0.55 + s * 0.5) * b;

    // 默认姿态
    let legLX = swing * amp;
    let legRX = -swing * amp;
    let armLX = -swing * amp * 0.85;
    let armRX = swing * amp * 0.85;
    let lowerL = Math.max(0, -swing) * 0.45 * b;
    let lowerR = Math.max(0, swing) * 0.45 * b;

    // 待机呼吸
    const idle = 1 - b;
    let bodyY = Math.sin(this.idleTime * 2) * 0.012 * idle;
    let bodyTilt = b * (0.08 + s * 0.22);
    let lowerArmL = -0.12 - s * 0.25;
    let lowerArmR = -0.12 - s * 0.25;

    // 跑步时上下起伏
    bodyY += Math.abs(Math.sin(this.animTime * 2)) * 0.045 * b;

    // 运球：右手持续拍球
    if (this.dribble) {
      const beat = Math.sin(performance.now() / 1000 * 9);
      armRX = 0.5 + beat * 0.42;
      lowerArmR = -0.75 + beat * 0.3;
      armLX = -0.12;
      lowerArmL = -0.2;
      bodyTilt += 0.04 + Math.abs(beat) * 0.03;
    }

    // 投篮动作覆盖
    if (this.shootTimer > 0) {
      const t = 1 - this.shootTimer / 0.55; // 0 -> 1
      const raise = Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5);
      armLX = -2.35 * raise;
      armRX = -2.35 * raise;
      lowerArmL = -0.18 * raise;
      lowerArmR = -0.18 * raise;
      bodyTilt = -0.06 * raise;
      bodyY += 0.03 * raise;
      legLX *= 1 - raise;
      legRX *= 1 - raise;
    }

    // 踢球动作覆盖
    if (this.kickTimer > 0) {
      const t = 1 - this.kickTimer / 0.5;
      const k = Math.sin(t * Math.PI);
      legRX = -1.65 * k;
      lowerR = 0.7 * k;
      legLX = 0.25 * k;
      armLX = 0.9 * k;
      armRX = -0.7 * k;
      bodyTilt = 0.16 * k;
    }

    // 挥拍动作覆盖
    if (this.swingTimer > 0) {
      const t = 1 - this.swingTimer / 0.45;
      const k = Math.sin(t * Math.PI);
      armRX = -2.15 * k;
      lowerArmR = -0.55 * k;
      armLX = 0.45 * k;
      bodyTilt += 0.07 * k;
      bodyY += 0.02 * k;
    }

    // 应用
    this.legL.rotation.x = legLX;
    this.legR.rotation.x = legRX;
    this.legL.userData.lowerPivot.rotation.x = lowerL;
    this.legR.userData.lowerPivot.rotation.x = lowerR;
    this.armL.rotation.x = armLX;
    this.armR.rotation.x = armRX;
    this.armL.userData.lowerPivot.rotation.x = lowerArmL;
    this.armR.userData.lowerPivot.rotation.x = lowerArmR;

    this.armL.rotation.z = 0.08 + s * 0.05;
    this.armR.rotation.z = -0.08 - s * 0.05;

    this.body.position.y = bodyY;
    this.body.rotation.x = bodyTilt;

    // 头部轻微朝向运动方向
    this.head.rotation.x = -bodyTilt * 0.6;
  }
}

/** 创建观众/NPC 用的简易火柴人（复用 Player 类，但更轻） */
export function createNpc(scene, x, z, yaw, colors) {
  const npc = new Player(scene, colors);
  npc.teleport(x, z, yaw);
  return npc;
}
