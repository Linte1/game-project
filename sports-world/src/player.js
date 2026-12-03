// 低多边形人形角色：1:7 头身比例，含五官、发型、球衣号码、手掌手指与球鞋
// 保留原有移动 / 投篮 / 踢球 / 挥拍 / 羽毛球场 AI 所需的全部接口

import * as THREE from 'three';
import { sfx } from './audio.js?v=11';

const WORLD_LIMIT = 140;
// 髋关节高度（脚底为 0，头顶约 1.75m）
const HIP_HEIGHT = 0.92;

const DEFAULTS = {
  jersey: 0xff8a2b,
  shorts: 0x1e2b45,
  skin: 0xf2c79b,
  shoe: 0x0c1424,
  hair: 0x241a14,
  sock: 0xf4f7fc,
  number: '7'
};

function mat(color, roughness = 0.75, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

/** 球衣号码贴图 */
function numberTexture(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 128, 160);
  g.fillStyle = color;
  g.font = '800 106px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 88);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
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
    this.celebrateTimer = 0;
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
    const shoeMat = mat(c.shoe, 0.55);
    const soleMat = mat(0xf2f4f8, 0.6);
    const hairMat = mat(c.hair, 0.88);
    const sockMat = mat(c.sock, 0.85);
    const eyeMat = mat(0xf7f7fa, 0.5);
    const pupilMat = mat(0x1a1a1f, 0.6);
    const mouthMat = mat(0xa4524f, 0.8);
    const trimMat = mat(0xffffff, 0.6);

    // 身体以髋关节为轴心：前倾、转身都围绕髋部，更像真人
    this.body.rotation.order = 'YXZ';
    this.body.position.y = HIP_HEIGHT;

    // 短裤（一体式，避免与球衣/裤腿的接缝互相穿插）
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.196, 0.34, 12), shortsMat);
    pelvis.position.y = -0.03;
    pelvis.scale.z = 0.82;
    pelvis.castShadow = true;
    this.body.add(pelvis);

    // 躯干（可做轻微扭转）：旋转体做出腰—胸—肩的自然曲线
    this.torso = new THREE.Group();
    this.torso.position.y = 0.10;
    this.body.add(this.torso);

    const profile = [
      [0.150, 0.00],
      [0.160, 0.05],
      [0.176, 0.12],
      [0.185, 0.20],
      [0.182, 0.27],
      [0.168, 0.31],
      [0.138, 0.35],
      [0.104, 0.38],
      [0.080, 0.40]
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 14), jerseyMat);
    torsoMesh.scale.z = 0.8;
    torsoMesh.castShadow = true;
    this.torso.add(torsoMesh);

    // 领口
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.011, 6, 16), trimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.405;
    this.torso.add(collar);

    // 胸前 / 背后的号码
    const jerseyColor = new THREE.Color(c.jersey);
    const light = jerseyColor.r * 0.299 + jerseyColor.g * 0.587 + jerseyColor.b * 0.114;
    const numberMat = new THREE.MeshBasicMaterial({
      map: numberTexture(String(c.number), light > 0.6 ? '#16202f' : '#ffffff'),
      transparent: true,
      depthWrite: false
    });
    const numGeo = new THREE.PlaneGeometry(0.16, 0.18);
    const numFront = new THREE.Mesh(numGeo, numberMat);
    numFront.position.set(0, 0.225, 0.152);
    this.torso.add(numFront);
    const numBack = new THREE.Mesh(numGeo, numberMat);
    numBack.position.set(0, 0.225, -0.152);
    numBack.rotation.y = Math.PI;
    this.torso.add(numBack);

    // 脖子
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.057, 0.11, 10), skinMat);
    neck.position.y = 0.455;
    neck.castShadow = true;
    this.torso.add(neck);

    // 头部（整体可转头）
    this.head = new THREE.Group();
    this.head.position.y = 0.50;
    this.torso.add(this.head);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 12), skinMat);
    skull.scale.set(0.94, 1.06, 0.96);
    skull.position.y = 0.105;
    skull.castShadow = true;
    this.head.add(skull);

    // 头发：顶部短发 + 后脑覆盖
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.123, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.38),
      hairMat
    );
    hairTop.position.y = 0.105;
    hairTop.scale.set(0.96, 1.06, 0.98);
    this.head.add(hairTop);

    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.121, 12, 9, 0, Math.PI, 0, Math.PI * 0.9),
      hairMat
    );
    hairBack.rotation.y = Math.PI;
    hairBack.position.y = 0.105;
    hairBack.scale.set(0.96, 1.06, 0.98);
    this.head.add(hairBack);

    // 五官
    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), eyeMat);
      eye.position.set(side * 0.043, 0.128, 0.096);
      eye.scale.set(1, 1.1, 0.55);
      this.head.add(eye);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 8, 6), pupilMat);
      pupil.position.set(side * 0.043, 0.126, 0.104);
      this.head.add(pupil);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.009, 0.012), hairMat);
      brow.position.set(side * 0.045, 0.165, 0.097);
      brow.rotation.z = -side * 0.14;
      this.head.add(brow);

      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), skinMat);
      ear.position.set(side * 0.109, 0.112, 0);
      ear.scale.set(0.55, 1, 0.85);
      this.head.add(ear);
    });

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.045, 6), skinMat);
    nose.position.set(0, 0.104, 0.108);
    nose.rotation.x = Math.PI / 2;
    this.head.add(nose);

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.011, 0.01), mouthMat);
    mouth.position.set(0, 0.056, 0.104);
    this.head.add(mouth);

    // 四肢
    this.armL = this.makeArm(-1, skinMat);
    this.armR = this.makeArm(1, skinMat);
    this.handR = this.armR.userData.hand;

    this.legL = this.makeLeg(-1, skinMat, sockMat, shoeMat, soleMat, trimMat);
    this.legR = this.makeLeg(1, skinMat, sockMat, shoeMat, soleMat, trimMat);
  }

  /** 手臂：肩 → 肘 → 腕 → 手掌 + 手指 + 拇指 */
  makeArm(side, skinMat) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.19, 0.315, 0);
    this.torso.add(pivot);

    // 三角肌：填补肩膀与手臂之间的接缝
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), skinMat);
    deltoid.scale.set(1, 1.25, 1);
    deltoid.position.y = -0.015;
    deltoid.castShadow = true;
    pivot.add(deltoid);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.049, 0.28, 8), skinMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    pivot.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    pivot.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.037, 0.25, 8), skinMat);
    forearm.position.y = -0.125;
    forearm.castShadow = true;
    elbow.add(forearm);

    const wrist = new THREE.Group();
    wrist.position.y = -0.25;
    elbow.add(wrist);

    const hand = new THREE.Group();
    wrist.add(hand);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.082, 0.034), skinMat);
    palm.position.y = -0.045;
    palm.castShadow = true;
    hand.add(palm);

    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.05, 0.03), skinMat);
    fingers.position.set(0, -0.104, 0.002);
    hand.add(fingers);

    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.05, 0.026), skinMat);
    thumb.position.set(-side * 0.036, -0.05, 0.008);
    thumb.rotation.z = side * 0.5;
    hand.add(thumb);

    pivot.userData.lowerPivot = elbow;
    pivot.userData.hand = hand;
    return pivot;
  }

  /** 腿：髋 → 膝 → 踝 → 球鞋（鞋底贴地 y=0） */
  makeLeg(side, skinMat, sockMat, shoeMat, soleMat, trimMat) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0, 0);
    this.body.add(hip);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 0.3, 10), skinMat);
    thigh.position.y = -0.27;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.42;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.045, 0.32, 10), skinMat);
    shin.position.y = -0.16;
    shin.castShadow = true;
    knee.add(shin);

    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.051, 0.1, 10), sockMat);
    sock.position.y = -0.33;
    knee.add(sock);

    const ankle = new THREE.Group();
    ankle.position.y = -0.4;
    knee.add(ankle);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.072, 0.235), shoeMat);
    shoe.position.set(0, -0.03, 0.045);
    shoe.castShadow = true;
    ankle.add(shoe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.032, 0.25), soleMat);
    sole.position.set(0, -0.082, 0.045);
    ankle.add(sole);

    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.06), shoeMat);
    toe.position.set(0, -0.06, 0.155);
    ankle.add(toe);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.012, 0.025), trimMat);
    stripe.position.set(0, -0.002, 0.09);
    ankle.add(stripe);

    hip.userData.lowerPivot = knee;
    hip.userData.footPivot = ankle;
    return hip;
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

  /** 得分庆祝：举手 + 跳跃 */
  playCelebrate() {
    this.celebrateTimer = 0.9;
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
    group.position.y = -0.26;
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
    this.celebrateTimer = Math.max(0, this.celebrateTimer - dt);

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

    // 庆祝动作覆盖：双手高举 + 小跳 + 身体后仰
    if (this.celebrateTimer > 0) {
      const t = 1 - this.celebrateTimer / 0.9;
      const k = Math.sin(t * Math.PI);
      armLX = -2.8 * k;
      armRX = -2.8 * k;
      lowerArmL = -0.3 * k;
      lowerArmR = -0.3 * k;
      bodyTilt = -0.12 * k;
      bodyY += Math.abs(Math.sin(t * Math.PI * 2)) * 0.12 * k;
      legLX *= 1 - k * 0.8;
      legRX *= 1 - k * 0.8;
    }

    // 应用：腿部抵消躯干前倾，脚不容易离地
    this.legL.rotation.x = legLX - bodyTilt;
    this.legR.rotation.x = legRX - bodyTilt;
    this.legL.userData.lowerPivot.rotation.x = lowerL;
    this.legR.userData.lowerPivot.rotation.x = lowerR;
    this.armL.rotation.x = armLX;
    this.armR.rotation.x = armRX;
    this.armL.userData.lowerPivot.rotation.x = lowerArmL;
    this.armR.userData.lowerPivot.rotation.x = lowerArmR;

    this.armL.rotation.z = -0.06 - s * 0.04;
    this.armR.rotation.z = 0.06 + s * 0.04;

    this.body.position.y = HIP_HEIGHT + bodyY;
    this.body.rotation.x = bodyTilt;

    // 躯干随步伐轻微扭转，胸口呼吸起伏
    this.torso.rotation.y = swing * 0.1 * b * (0.7 + s * 0.3);
    this.torso.rotation.z = -swing * 0.02 * b;
    this.torso.scale.y = 1 + Math.sin(this.idleTime * 1.8) * 0.008 * idle;

    // 头部：抵消前倾 + 待机时轻轻转头
    this.head.rotation.x = -bodyTilt * 0.55;
    this.head.rotation.y = Math.sin(this.idleTime * 0.4) * 0.35 * idle;
  }
}

/** 创建观众/NPC 用的简易角色（复用 Player 类） */
export function createNpc(scene, x, z, yaw, colors) {
  const npc = new Player(scene, colors);
  npc.teleport(x, z, yaw);
  return npc;
}
