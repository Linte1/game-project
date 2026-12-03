// 大世界：体育公园场景、篮球场、足球场、田径跑道、教练 NPC 与环境

import * as THREE from 'three';
import { Player } from './player.js?v=12';

export const LAYOUT = {
  basketball: {
    center: new THREE.Vector3(-50, 0, -40),
    width: 15,
    length: 28,
    hoop: new THREE.Vector3(-50, 3.05, -52.45),
    backboardZ: -52.9,
    hoopSouth: new THREE.Vector3(-50, 3.05, -27.38),
    backboardZSouth: -27.1,
    rimRadius: 0.23,
    trainSpot: new THREE.Vector3(-50, 0, -45.7),
    zoneRadius: 17
  },
  football: {
    center: new THREE.Vector3(50, 0, -40),
    width: 26,
    length: 40,
    goalZ: -59,
    goalX: 50,
    goalWidth: 7.32,
    goalHeight: 2.44,
    penaltyZ: -48,
    gkZ: -58.2,
    zoneRadius: 20
  },
  badminton: {
    center: new THREE.Vector3(2, 0, 50),
    width: 6.1,
    length: 13.4,
    netX: 2,
    netHeight: 1.55,
    zoneRadius: 12
  }
};

const COLORS = {
  sky: 0x8fc3ef,
  grass: 0x3f7a39,
  plaza: 0x9aa3ad,
  line: 0xffffff
};

/* ===================== 纹理工具 ===================== */

function makeCanvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** 篮球场 15m x 28m，纹理顶部为北端篮筐 */
function basketballTexture() {
  return makeCanvasTexture(768, 1434, (g, W, H) => {
    const s = W / 15;
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#1d5099');
    grad.addColorStop(0.5, '#2465bd');
    grad.addColorStop(1, '#1d5099');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // 木纹
    g.strokeStyle = 'rgba(255,255,255,0.045)';
    g.lineWidth = 1;
    for (let y = 0; y < H; y += 9) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }

    g.strokeStyle = 'rgba(255,255,255,0.92)';
    g.lineWidth = 4;
    g.lineCap = 'round';

    // 外边界
    g.strokeRect(s * 0.2, s * 0.2, W - s * 0.4, H - s * 0.4);

    const mx = W / 2;
    const my = H / 2;

    // 中线 + 中圈
    g.beginPath(); g.moveTo(0, my); g.lineTo(W, my); g.stroke();
    g.beginPath(); g.arc(mx, my, 1.8 * s, 0, Math.PI * 2); g.stroke();

    for (let i = 0; i < 2; i += 1) {
      const dir = i === 0 ? 1 : -1;
      const hoopy = i === 0 ? 1.575 * s : H - 1.575 * s;
      const endYY = i === 0 ? 0 : H;

      // 三分弧
      g.save();
      g.translate(mx, hoopy);
      g.scale(1, dir);
      g.beginPath();
      g.arc(0, 0, 6.75 * s, Math.PI * 0.17, Math.PI * 0.83);
      g.stroke();
      const a0 = Math.PI * 0.17;
      const a1 = Math.PI * 0.83;
      const endY = -1.575 * s;
      g.beginPath();
      g.moveTo(Math.cos(a0) * 6.75 * s, Math.sin(a0) * 6.75 * s);
      g.lineTo(Math.cos(a0) * 6.75 * s, endY);
      g.stroke();
      g.beginPath();
      g.moveTo(Math.cos(a1) * 6.75 * s, Math.sin(a1) * 6.75 * s);
      g.lineTo(Math.cos(a1) * 6.75 * s, endY);
      g.stroke();
      g.restore();

      // 罚球区 4.9m x 5.8m
      const kw = 4.9 * s;
      const kl = 5.8 * s;
      const kx = mx - kw / 2;
      const ky = i === 0 ? s * 0.2 : H - s * 0.2 - kl;
      g.strokeRect(kx, ky, kw, kl);

      // 罚球圈
      g.beginPath();
      g.arc(mx, i === 0 ? ky + kl : ky, 1.8 * s, 0, Math.PI * 2);
      g.stroke();

      // 禁区小半圆
      g.beginPath();
      g.arc(mx, hoopy, 1.25 * s, i === 0 ? 0 : Math.PI, i === 0 ? Math.PI : Math.PI * 2);
      g.stroke();

      // 篮板标记
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(mx - 0.9 * s, endYY + dir * 1.2 * s);
      g.lineTo(mx + 0.9 * s, endYY + dir * 1.2 * s);
      g.stroke();
      g.lineWidth = 4;
    }

    // 中央 logo 圈
    g.strokeStyle = 'rgba(255,170,60,0.55)';
    g.lineWidth = 5;
    g.beginPath(); g.arc(mx, my, 0.9 * s, 0, Math.PI * 2); g.stroke();
  });
}

/** 足球场 26m x 40m，纹理顶部为北端球门 */
function footballTexture() {
  return makeCanvasTexture(1024, 1575, (g, W, H) => {
    const s = W / 26;
    // 草皮条纹
    const stripe = 4 * s;
    for (let y = 0; y < H; y += stripe) {
      g.fillStyle = Math.floor(y / stripe) % 2 === 0 ? '#3f8a3c' : '#489a44';
      g.fillRect(0, y, W, stripe);
    }

    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 4;
    g.lineCap = 'round';

    const pad = s * 0.6;
    g.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

    const mx = W / 2;
    const my = H / 2;
    g.beginPath(); g.moveTo(0, my); g.lineTo(W, my); g.stroke();
    g.beginPath(); g.arc(mx, my, 3.5 * s, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(mx, my, 0.35 * s, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();

    for (let i = 0; i < 2; i += 1) {
      const dir = i === 0 ? 1 : -1;
      const endY = i === 0 ? pad : H - pad;

      // 禁区 18m x 8m
      const pw = 18 * s;
      const pl = 8 * s;
      const px = mx - pw / 2;
      const py = i === 0 ? pad : H - pad - pl;
      g.strokeRect(px, py, pw, pl);

      // 球门区 9m x 3m
      const gw = 9 * s;
      const gl = 3 * s;
      g.strokeRect(mx - gw / 2, i === 0 ? pad : H - pad - gl, gw, gl);

      // 罚球点
      const spotY = endY + dir * 11 * s;
      g.beginPath(); g.arc(mx, spotY, 0.18 * s, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();

      // 罚球弧
      g.beginPath();
      g.arc(mx, spotY, 4.2 * s, dir > 0 ? Math.PI * 0.15 : Math.PI * 1.15, dir > 0 ? Math.PI * 0.85 : Math.PI * 1.85);
      g.stroke();

      // 角弧
      g.beginPath(); g.arc(pad, endY, 1.2 * s, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(W - pad, endY, 1.2 * s, 0, Math.PI * 2); g.stroke();
    }
  });
}

/* ===================== 辅助建模 ===================== */

function textSprite(text, { color = '#ffffff', bg = 'rgba(10,18,32,0.72)', size = 44, width = 512, height = 128, scale = 4 } = {}) {
  const tex = makeCanvasTexture(width, height, (g, W, H) => {
    g.fillStyle = bg;
    const r = 26;
    g.beginPath();
    g.roundRect ? g.roundRect(6, 22, W - 12, H - 44, r) : g.rect(6, 22, W - 12, H - 44);
    g.fill();
    g.strokeStyle = 'rgba(255,170,60,0.5)';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = color;
    g.font = `700 ${size}px "PingFang SC","Microsoft YaHei",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, W / 2, H / 2);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(scale, scale * (height / width), 1);
  return sprite;
}

function makeHoop(scene, x, z, facingSouth = true) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a4353, roughness: 0.5, metalness: 0.6 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.55 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.45, metalness: 0.3 });

  const dir = facingSouth ? 1 : -1; // 篮板朝向球场内侧，支架放在篮板外侧

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 1.1), metal);
  base.position.set(0, 0.08, -dir * 0.9);
  base.castShadow = true;
  group.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.4, 10), metal);
  pole.position.set(0, 1.7, -dir * 0.9);
  pole.castShadow = true;
  group.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.85), metal);
  arm.position.set(0, 3.3, -dir * 0.5);
  arm.castShadow = true;
  group.add(arm);

  const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.07), white);
  board.position.set(0, 3.42, 0);
  board.castShadow = true;
  group.add(board);

  // 篮板红框
  const rimFrame = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.025, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xff5a1f })
  );
  rimFrame.position.set(0, 3.05, dir * 0.28);
  rimFrame.rotation.x = Math.PI / 2;
  group.add(rimFrame);

  // 篮筐
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.022, 8, 28), rimMat);
  rim.position.set(0, 3.05, dir * 0.28);
  rim.rotation.x = Math.PI / 2;
  rim.castShadow = true;
  group.add(rim);

  // 网
  const netMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.35, wireframe: true, side: THREE.DoubleSide
  });
  const net = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.14, 0.42, 12, 3, true), netMat);
  net.position.set(0, 2.83, dir * 0.28);
  group.add(net);
  group.userData.net = net;

  group.position.set(x, 0, z);
  scene.add(group);
  return group;
}

function makeGoal(scene) {
  const { goalX, goalZ, goalWidth, goalHeight } = LAYOUT.football;
  const half = goalWidth / 2;
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf7f9fc, roughness: 0.35, metalness: 0.25 });

  const group = new THREE.Group();
  const postGeo = new THREE.CylinderGeometry(0.07, 0.07, goalHeight, 10);
  const left = new THREE.Mesh(postGeo, postMat);
  left.position.set(-half, goalHeight / 2, 0);
  left.castShadow = true;
  const right = new THREE.Mesh(postGeo, postMat);
  right.position.set(half, goalHeight / 2, 0);
  right.castShadow = true;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, goalWidth, 10), postMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, goalHeight, 0);
  bar.castShadow = true;
  group.add(left, right, bar);

  // 球网
  const netTex = makeCanvasTexture(256, 256, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 20) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, H); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(W, i); g.stroke();
    }
  });
  netTex.wrapS = THREE.RepeatWrapping;
  netTex.wrapT = THREE.RepeatWrapping;
  netTex.repeat.set(3, 1.5);
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false
  });

  const back = new THREE.Mesh(new THREE.PlaneGeometry(goalWidth, goalHeight), netMat);
  back.position.set(0, goalHeight / 2, -1.4);
  group.add(back);

  const sideGeo = new THREE.PlaneGeometry(1.4, goalHeight);
  const sideL = new THREE.Mesh(sideGeo, netMat);
  sideL.rotation.y = Math.PI / 2;
  sideL.position.set(-half, goalHeight / 2, -0.7);
  const sideR = new THREE.Mesh(sideGeo, netMat);
  sideR.rotation.y = Math.PI / 2;
  sideR.position.set(half, goalHeight / 2, -0.7);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(goalWidth, 1.4), netMat);
  top.rotation.x = Math.PI / 2;
  top.position.set(0, goalHeight, -0.7);
  group.add(sideL, sideR, top);

  group.position.set(goalX, 0, goalZ);
  scene.add(group);
  return group;
}

function makeTree(scene, x, z, scale) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b2c, roughness: 0.85 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.32 * scale, 2.2 * scale, 7), trunkMat);
  trunk.position.set(x, 1.1 * scale, z);
  trunk.castShadow = true;
  scene.add(trunk);

  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6 * scale, 1), leafMat);
  crown.position.set(x, 2.8 * scale, z);
  crown.castShadow = true;
  scene.add(crown);

  const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 * scale, 1), leafMat);
  crown2.position.set(x + 0.6 * scale, 3.5 * scale, z - 0.4 * scale);
  crown2.castShadow = true;
  scene.add(crown2);
  return [trunk, crown, crown2];
}

function makeStand(scene, x, z, rotationY, width, rows = 4) {
  const group = new THREE.Group();
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x2c3b57, roughness: 0.85 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1a2538, roughness: 0.9 });
  for (let i = 0; i < rows; i += 1) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(width, 0.45, 1.1), seatMat);
    step.position.set(0, 0.22 + i * 0.45, -i * 1.0);
    step.castShadow = true;
    step.receiveShadow = true;
    group.add(step);
    const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.45, 0.15), baseMat);
    base.position.set(0, 0.22 + i * 0.45, -i * 1.0 - 0.55);
    group.add(base);
  }
  group.position.set(x, 0, z);
  group.rotation.y = rotationY;
  scene.add(group);
  return group;
}

/* ===================== 世界 ===================== */

export class World {
  constructor(scene) {
    this.scene = scene;
    this.clouds = [];
    this.zones = [];
    this.npcs = [];
    this.cameraBlockers = [];
    this.basketballNets = [];
    this.stands = [];
    this.clock = 0;
    // 昼夜与天气
    this.dayTime = 55;
    this.dayCycle = 200;
    this.raining = false;
    this.weatherTimer = 0;
    this.weatherChanged = false;
    this.nightSky = new THREE.Color(0x0b1730);
    this.daySky = new THREE.Color(COLORS.sky);
    this.dayFog = new THREE.Color(0xa9cdf0);
    this.nightFog = new THREE.Color(0x101c33);

    this.buildSky();
    this.buildLights();
    this.buildGround();
    this.buildPlaza();
    this.buildBasketball();
    this.buildFootball();
    this.buildBadminton();
    this.buildCrowd();
    this.buildDecor();
    this.buildNpc();
    this.buildRain();
  }

  buildSky() {
    this.scene.background = new THREE.Color(COLORS.sky);
    this.scene.fog = new THREE.Fog(0xa9cdf0, 110, 280);

    const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff4d0 });
    const sun = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 12), sunMat);
    sun.position.set(90, 110, -90);
    this.scene.add(sun);
    this.sun = sun;
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xdcecff, 0x4a6b3a, 0.85);
    this.scene.add(hemi);
    this.hemi = hemi;

    const dir = new THREE.DirectionalLight(0xfff1d8, 1.35);
    dir.position.set(70, 110, 50);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 320;
    dir.shadow.camera.left = -120;
    dir.shadow.camera.right = 120;
    dir.shadow.camera.top = 120;
    dir.shadow.camera.bottom = -120;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);
    this.dir = dir;

    const fill = new THREE.DirectionalLight(0xa8c8ff, 0.25);
    fill.position.set(-60, 50, -60);
    this.scene.add(fill);
    this.fill = fill;
  }

  /** 简易雨幕粒子，配合天气循环使用 */
  buildRain() {
    const count = 700;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = (Math.random() - 0.5) * 200;
      pos[i * 3 + 1] = Math.random() * 55;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 200;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xbcd6ff, size: 0.14, transparent: true, opacity: 0.5, depthWrite: false
    });
    this.rain = new THREE.Points(geo, mat);
    this.rain.visible = false;
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  buildGround() {
    const grassTex = makeCanvasTexture(512, 512, (g, W, H) => {
      g.fillStyle = '#3f7a39';
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 12000; i += 1) {
        const x = Math.random() * W;
        const y = Math.random() * H;
        const a = Math.random();
        g.fillStyle = a > 0.55 ? 'rgba(120,180,90,0.16)' : 'rgba(20,60,20,0.12)';
        g.fillRect(x, y, 2, 2);
      }
    });
    grassTex.wrapS = THREE.RepeatWrapping;
    grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(24, 24);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 320),
      new THREE.MeshStandardMaterial({ map: grassTex, color: 0xffffff, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // 连接场地的小路
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x8d99a6, roughness: 0.95 });
    const roads = [
      { x: -30, z: -24, w: 34, d: 8, r: -0.55 },
      { x: 30, z: -24, w: 34, d: 8, r: 0.55 },
      { x: 0, z: 30, w: 8, d: 26, r: 0 }
    ];
    roads.forEach((r) => {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), roadMat);
      road.rotation.x = -Math.PI / 2;
      road.rotation.z = r.r;
      road.position.set(r.x, 0.015, r.z);
      road.receiveShadow = true;
      this.scene.add(road);
    });
  }

  buildPlaza() {
    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(17, 48),
      new THREE.MeshStandardMaterial({ color: COLORS.plaza, roughness: 0.9 })
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(14.5, 16.2, 48),
      new THREE.MeshStandardMaterial({ color: 0xb9c4d1, roughness: 0.8, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    this.scene.add(ring);

    // 中心雕塑
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 2.0, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: 0x6d7c90, roughness: 0.7 })
    );
    pedestal.position.y = 0.35;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.scene.add(pedestal);

    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.85, 1),
      new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.25, metalness: 0.6 })
    );
    orb.position.y = 1.7;
    orb.castShadow = true;
    this.scene.add(orb);
    this.orb = orb;

    // 广场灯柱
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.cos(a) * 15;
      const z = Math.sin(a) * 15;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 3.4, 8),
        new THREE.MeshStandardMaterial({ color: 0x2a3547, roughness: 0.6 })
      );
      pole.position.set(x, 1.7, z);
      pole.castShadow = true;
      this.scene.add(pole);
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xffe6a8, emissive: 0xffb347, emissiveIntensity: 1.4 })
      );
      lamp.position.set(x, 3.5, z);
      this.scene.add(lamp);
    }
  }

  buildBasketball() {
    const L = LAYOUT.basketball;
    const court = new THREE.Mesh(
      new THREE.PlaneGeometry(L.width, L.length),
      new THREE.MeshStandardMaterial({ map: basketballTexture(), roughness: 0.92 })
    );
    court.rotation.x = -Math.PI / 2;
    court.position.set(L.center.x, 0.04, L.center.z);
    court.receiveShadow = true;
    this.scene.add(court);

    // 北端篮架
    const northHoop = makeHoop(this.scene, L.hoop.x, L.backboardZ, true);
    // 南端篮架（装饰）
    const southHoop = makeHoop(this.scene, L.center.x, L.center.z + L.length / 2 - 1.1, false);
    this.basketballNets.push(northHoop.userData.net, southHoop.userData.net);
    this.cameraBlockers.push(northHoop, southHoop);

    // 场边看台
    this.addStand(L.center.x - 11.5, L.center.z, Math.PI / 2, 20, 4);
    this.addStand(L.center.x + 11.5, L.center.z, -Math.PI / 2, 20, 4);

    const sign = textSprite('🏀 篮球场', { scale: 5.2 });
    sign.position.set(L.center.x, 5.2, L.center.z + L.length / 2 - 1);
    this.scene.add(sign);

    this.zones.push({
      id: 'basketball',
      x: L.center.x,
      z: L.center.z,
      radius: L.zoneRadius,
      label: '篮球训练'
    });
  }

  buildFootball() {
    const L = LAYOUT.football;
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(L.width, L.length),
      new THREE.MeshStandardMaterial({ map: footballTexture(), roughness: 0.95 })
    );
    field.rotation.x = -Math.PI / 2;
    field.position.set(L.center.x, 0.04, L.center.z);
    field.receiveShadow = true;
    this.scene.add(field);

    const northGoal = makeGoal(this.scene);

    // 南端装饰球门
    const southGoal = makeGoal(this.scene);
    southGoal.position.set(L.goalX, 0, L.center.z + L.length / 2 - 0.2);
    southGoal.rotation.y = Math.PI;
    this.cameraBlockers.push(northGoal, southGoal);

    this.addStand(L.center.x - 16.5, L.center.z, Math.PI / 2, 26, 3);
    this.addStand(L.center.x + 16.5, L.center.z, -Math.PI / 2, 26, 3);

    const sign = textSprite('⚽ 足球场', { scale: 5.2 });
    sign.position.set(L.center.x, 5.2, L.center.z + L.length / 2 - 2);
    this.scene.add(sign);

    this.zones.push({
      id: 'football',
      x: L.center.x,
      z: L.center.z,
      radius: L.zoneRadius,
      label: '足球射门训练'
    });
  }

  buildBadminton() {
    const L = LAYOUT.badminton;
    const courtTex = makeCanvasTexture(1024, 466, (g, W, H) => {
      g.fillStyle = '#2d7f5e';
      g.fillRect(0, 0, W, H);
      const sm = W / 13.4;
      const pad = 0.45 * sm;
      g.strokeStyle = 'rgba(255,255,255,0.92)';
      g.lineWidth = 4;
      g.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
      // 中央球网线
      g.beginPath(); g.moveTo(W / 2, pad); g.lineTo(W / 2, H - pad); g.stroke();
      // 前发球线
      const ss = 1.98 * sm;
      g.beginPath(); g.moveTo(W / 2 - ss, pad); g.lineTo(W / 2 - ss, H - pad); g.stroke();
      g.beginPath(); g.moveTo(W / 2 + ss, pad); g.lineTo(W / 2 + ss, H - pad); g.stroke();
      // 双打后发球线
      const bs = 0.76 * sm;
      g.beginPath(); g.moveTo(pad + bs, pad); g.lineTo(pad + bs, H - pad); g.stroke();
      g.beginPath(); g.moveTo(W - pad - bs, pad); g.lineTo(W - pad - bs, H - pad); g.stroke();
      // 中线
      g.beginPath(); g.moveTo(pad, H / 2); g.lineTo(W - pad, H / 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.arc(W / 2, H / 2, 3, 0, Math.PI * 2); g.fill();
    });

    const court = new THREE.Mesh(
      new THREE.PlaneGeometry(L.length, L.width),
      new THREE.MeshStandardMaterial({ map: courtTex, roughness: 0.92 })
    );
    court.rotation.x = -Math.PI / 2;
    court.position.set(L.center.x, 0.05, L.center.z);
    court.receiveShadow = true;
    this.scene.add(court);

    // 场外缓冲区
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(L.length + 8, L.width + 7),
      new THREE.MeshStandardMaterial({ color: 0x2e6b4f, roughness: 0.95 })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(L.center.x, 0.03, L.center.z);
    pad.receiveShadow = true;
    this.scene.add(pad);

    // 网柱
    const postMat = new THREE.MeshStandardMaterial({ color: 0xdfe7f2, roughness: 0.45, metalness: 0.3 });
    const postGeo = new THREE.CylinderGeometry(0.06, 0.06, L.netHeight + 0.15, 8);
    [-1, 1].forEach((side) => {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(L.netX, (L.netHeight + 0.15) / 2, L.center.z + side * (L.width / 2 + 0.25));
      post.castShadow = true;
      this.scene.add(post);
    });

    // 网面
    const netTex = makeCanvasTexture(256, 128, (g, W, H) => {
      g.clearRect(0, 0, W, H);
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 1.5;
      for (let x = 0; x <= W; x += 12) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
      }
      for (let y = 0; y <= H; y += 12) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
      }
    });
    netTex.wrapS = THREE.RepeatWrapping;
    netTex.wrapT = THREE.RepeatWrapping;
    netTex.repeat.set(6, 1.5);

    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(L.width, 0.75),
      new THREE.MeshBasicMaterial({
        map: netTex, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false
      })
    );
    net.rotation.y = Math.PI / 2;
    net.position.set(L.netX, 1.15, L.center.z);
    this.scene.add(net);

    const tape = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.07, L.width),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })
    );
    tape.position.set(L.netX, L.netHeight, L.center.z);
    this.scene.add(tape);

    this.addStand(L.center.x, L.center.z + L.width / 2 + 9, Math.PI, 26, 3);

    const sign = textSprite('🏸 羽毛球场', { scale: 5.2 });
    sign.position.set(L.center.x - 9.5, 4.6, L.center.z - 3.5);
    this.scene.add(sign);

    this.zones.push({
      id: 'badminton',
      x: L.center.x,
      z: L.center.z,
      radius: L.zoneRadius,
      label: '羽毛球对打'
    });
  }

  buildDecor() {
    // 树
    const spots = [];
    let attempts = 0;
    while (spots.length < 34 && attempts < 500) {
      attempts += 1;
      const x = (Math.random() - 0.5) * 260;
      const z = (Math.random() - 0.5) * 260;
      if (Math.hypot(x, z) < 24) continue;
      if (x > -64 && x < -36 && z > -60 && z < -20) continue;
      if (x > 32 && x < 68 && z > -62 && z < -18) continue;
      if (x > -62 && x < 64 && z > 38 && z < 62) continue;
      spots.push({ x, z, scale: 0.8 + Math.random() * 0.7 });
    }
    spots.forEach((s) => {
      this.cameraBlockers.push(...makeTree(this.scene, s.x, s.z, s.scale));
    });

    // 云
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 1, transparent: true, opacity: 0.9
    });
    for (let i = 0; i < 9; i += 1) {
      const g = new THREE.Group();
      const n = 3 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k += 1) {
        const s = 3 + Math.random() * 3;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), cloudMat);
        puff.position.set(k * 3.4 - n * 1.6, Math.random() * 1.6, Math.random() * 2 - 1);
        puff.scale.y = 0.62;
        g.add(puff);
      }
      g.position.set((Math.random() - 0.5) * 220, 42 + Math.random() * 22, (Math.random() - 0.5) * 220);
      this.scene.add(g);
      this.clouds.push({ obj: g, speed: 0.6 + Math.random() * 0.9 });
    }

    // 场边长椅
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.85 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x3a4353, roughness: 0.6 });
    [[-50, -26.5], [50, -21.5], [9, 5]].forEach(([x, z]) => {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.55), benchMat);
      seat.position.set(x, 0.55, z);
      seat.castShadow = true;
      this.scene.add(seat);
      [-1, 1].forEach((s) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.5), legMat);
        leg.position.set(x + s * 1.05, 0.27, z);
        this.scene.add(leg);
      });
    });
  }

  buildNpc() {
    const coach = new Player(this.scene, { jersey: 0xdfe7f2, shorts: 0x2b3a55, skin: 0xe8bb8f });
    coach.teleport(0, -6.5, 0);
    this.npcs.push(coach);

    const sign = textSprite('👨‍🏫 教练 · 任务引导', { scale: 5, color: '#ffe1b0' });
    sign.position.set(0, 2.5, -6.5);
    this.scene.add(sign);

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.5, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x24334d, roughness: 0.7 })
    );
    board.position.set(3.2, 1.5, -7.5);
    board.rotation.y = -0.4;
    board.castShadow = true;
    this.scene.add(board);
    const boardLeg = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.5, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1a2538 })
    );
    boardLeg.position.set(3.2, 0.75, -7.5);
    this.scene.add(boardLeg);
  }

  addStand(x, z, rotationY, width, rows = 4) {
    const stand = makeStand(this.scene, x, z, rotationY, width, rows);
    this.cameraBlockers.push(stand);
    this.stands.push({ x, z, rotationY, width, rows });
    return stand;
  }

  /** 看台观众：InstancedMesh 批量渲染，整个观众席只占 2 个 draw call */
  buildCrowd() {
    const SHIRTS = [0x2f6fbd, 0xd9534f, 0xf0c75e, 0x4da86b, 0xe8eef7, 0x8a6bd1, 0x2f9fb5, 0xe07f3f];
    const SKINS = [0xf2c79b, 0xe3b183, 0xc98c5f, 0xa9744c, 0x8a5a3b, 0xf7d7b5];
    const seats = [];

    this.stands.forEach((stand) => {
      const perRow = Math.max(3, Math.round(stand.width / 2.4));
      const cos = Math.cos(stand.rotationY);
      const sin = Math.sin(stand.rotationY);
      for (let row = 0; row < stand.rows; row += 1) {
        for (let i = 0; i < perRow; i += 1) {
          if (Math.random() < 0.34) continue;
          const lx = -stand.width / 2 + (i + 0.5) * (stand.width / perRow) + (Math.random() - 0.5) * 0.35;
          const lz = -row * 1.0 - 0.05;
          seats.push({
            x: stand.x + lx * cos + lz * sin,
            z: stand.z - lx * sin + lz * cos,
            y: 0.445 + row * 0.45,
            yaw: stand.rotationY + (Math.random() - 0.5) * 0.35,
            shirt: SHIRTS[(Math.random() * SHIRTS.length) | 0],
            skin: SKINS[(Math.random() * SKINS.length) | 0],
            scale: 0.9 + Math.random() * 0.18,
            tilt: (Math.random() - 0.5) * 0.12
          });
        }
      }
    });

    if (!seats.length) return;

    const bodyGeo = new THREE.CylinderGeometry(0.13, 0.175, 0.54, 8);
    bodyGeo.translate(0, 0.27, 0);
    const shoulderGeo = new THREE.SphereGeometry(0.13, 8, 6);
    shoulderGeo.scale(1.35, 0.42, 0.9);
    shoulderGeo.translate(0, 0.5, 0);
    const headGeo = new THREE.SphereGeometry(0.112, 8, 6);
    headGeo.translate(0, 0.66, 0);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const shoulderMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });

    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, seats.length);
    const shoulders = new THREE.InstancedMesh(shoulderGeo, shoulderMat, seats.length);
    const heads = new THREE.InstancedMesh(headGeo, headMat, seats.length);
    const dummy = new THREE.Object3D();
    dummy.rotation.order = 'YXZ';
    const color = new THREE.Color();

    seats.forEach((seat, i) => {
      dummy.position.set(seat.x, seat.y, seat.z);
      dummy.rotation.set(seat.tilt, seat.yaw, 0);
      dummy.scale.setScalar(seat.scale);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);
      shoulders.setMatrixAt(i, dummy.matrix);
      heads.setMatrixAt(i, dummy.matrix);
      bodies.setColorAt(i, color.setHex(seat.shirt));
      shoulders.setColorAt(i, color.setHex(seat.shirt));
      heads.setColorAt(i, color.setHex(seat.skin));
    });
    bodies.instanceMatrix.needsUpdate = true;
    shoulders.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (shoulders.instanceColor) shoulders.instanceColor.needsUpdate = true;
    if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
    this.scene.add(bodies, shoulders, heads);
  }

  zoneAt(pos) {
    for (const z of this.zones) {
      if (Math.hypot(pos.x - z.x, pos.z - z.z) < z.radius) return z;
    }
    return null;
  }

  update(dt) {
    this.clock += dt;
    this.updateDayNight(dt);
    this.updateRain(dt);
    this.clouds.forEach((c) => {
      c.obj.position.x += c.speed * dt;
      if (c.obj.position.x > 130) c.obj.position.x = -130;
    });

    if (this.orb) {
      this.orb.rotation.y += dt * 0.5;
      this.orb.position.y = 1.7 + Math.sin(this.clock * 1.2) * 0.12;
    }
    this.npcs.forEach((npc) => npc.updateAnimation(dt, 0, 0));
  }

  /** 昼夜循环：天空、雾、主光源与太阳位置同步变化 */
  updateDayNight(dt) {
    this.dayTime = (this.dayTime + dt) % this.dayCycle;
    const angle = (this.dayTime / this.dayCycle) * Math.PI * 2;
    const sunH = Math.sin(angle);
    const day = Math.max(0, Math.min(1, sunH * 1.5 + 0.45));
    if (this.scene.background && this.scene.background.isColor) {
      this.scene.background.copy(this.nightSky).lerp(this.daySky, day);
    }
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.nightFog).lerp(this.dayFog, day);
    }
    if (this.hemi) this.hemi.intensity = 0.3 + day * 0.55;
    if (this.dir) this.dir.intensity = 0.22 + day * 1.13;
    if (this.fill) this.fill.intensity = 0.1 + day * 0.15;
    if (this.sun) {
      this.sun.position.set(Math.cos(angle) * 130, 35 + sunH * 95, Math.sin(angle) * 130);
      this.sun.visible = sunH > -0.15;
      this.sun.material.color.setHSL(0.11, 0.55, 0.55 + day * 0.35);
    }
  }

  /** 天气循环：晴朗一段时间后下雨，再放晴 */
  updateRain(dt) {
    this.weatherTimer += dt;
    if (!this.raining && this.weatherTimer > 55) {
      this.raining = true;
      this.weatherTimer = 0;
      this.weatherChanged = true;
    } else if (this.raining && this.weatherTimer > 22) {
      this.raining = false;
      this.weatherTimer = 0;
      this.weatherChanged = true;
    }
    if (!this.rain) return;
    this.rain.visible = this.raining;
    if (!this.raining) return;
    const arr = this.rain.geometry.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= 26 * dt;
      if (arr[i + 1] < 0) {
        arr[i + 1] = 55;
        arr[i] = (Math.random() - 0.5) * 200;
        arr[i + 2] = (Math.random() - 0.5) * 200;
      }
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }
}
