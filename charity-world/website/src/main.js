// 星心汇 · Charity World 网站端主入口
// 技术栈：Three.js 0.160 + 原生 ES Modules + importmap

import * as THREE from 'three';

// 星心汇云开发 HTTP 接口地址。
const ACTIVITIES_API_URL = 'https://charity-d7ge1ju7haad8a86e-1554508120.ap-shanghai.app.tcloudbase.com/charity/activities';
const QRCODE_API_URL = 'https://charity-d7ge1ju7haad8a86e-1554508120.ap-shanghai.app.tcloudbase.com/charity/qrcode';

// 当前已加载的活动（用于地区面板聚合）
let allActivities = [];
// 地球交互控制（聚焦/复位）
let globeApi = null;

/* ============== API 封装 ============== */
async function fetchActivities() {
  if (!ACTIVITIES_API_URL) throw new Error('活动接口未配置');

  const res = await fetch(ACTIVITIES_API_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`活动接口 HTTP 错误：${res.status}`);

  const payload = await res.json();
  if (payload.code !== 200) throw new Error(payload.message || '活动接口业务错误');
  if (!payload.data || !Array.isArray(payload.data.activities)) {
    throw new Error('活动接口数据格式错误');
  }
  return payload.data;
}

async function fetchOfficialQRCode(activityId) {
  if (!QRCODE_API_URL) throw new Error('小程序码接口未配置');

  const res = await fetch(`${QRCODE_API_URL}?activityId=${encodeURIComponent(activityId)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`小程序码接口 HTTP 错误：${res.status}`);

  const payload = await res.json();
  if (payload.code !== 200) throw new Error(payload.message || '小程序码接口业务错误');
  const base64 = payload.data && payload.data.base64;
  if (typeof base64 !== 'string' || !base64.startsWith('data:image/png;base64,')) {
    throw new Error('小程序码接口数据格式错误');
  }
  return base64;
}

/* ============== 工具函数 ============== */
function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast glass ' + type;
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(-20px)'; el.style.transition = '0.4s'; }, 2800);
  setTimeout(() => el.remove(), 3200);
}

/** 经纬度 → 球面坐标 */
function latLngToVec3(lat, lng, radius = 1) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function toFiniteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function getRemainingQuota(activity) {
  const fallback = toFiniteNumber(activity.maxQuota) - toFiniteNumber(activity.enrolled);
  return Math.max(0, toFiniteNumber(activity.left, fallback));
}

/* ============== 地区识别（用于无活动区域的提示） ============== */
const REGION_CITIES = [
  { name: '北京市', lat: 39.90, lng: 116.40 },
  { name: '上海市', lat: 31.23, lng: 121.47 },
  { name: '广州市', lat: 23.13, lng: 113.26 },
  { name: '深圳市', lat: 22.54, lng: 114.06 },
  { name: '杭州市', lat: 30.27, lng: 120.15 },
  { name: '南京市', lat: 32.06, lng: 118.80 },
  { name: '武汉市', lat: 30.59, lng: 114.31 },
  { name: '长沙市', lat: 28.23, lng: 112.94 },
  { name: '成都市', lat: 30.57, lng: 104.07 },
  { name: '重庆市', lat: 29.56, lng: 106.55 },
  { name: '西安市', lat: 34.34, lng: 108.94 },
  { name: '南昌市', lat: 28.68, lng: 115.86 },
  { name: '福州市', lat: 26.07, lng: 119.30 },
  { name: '济南市', lat: 36.65, lng: 117.12 },
  { name: '郑州市', lat: 34.75, lng: 113.62 },
  { name: '沈阳市', lat: 41.80, lng: 123.43 }
];

let emptyTipTimer = 0;

function nearestRegionCity(lat, lng) {
  let best = null;
  let bestDistance = Infinity;
  REGION_CITIES.forEach(city => {
    const dLat = city.lat - lat;
    const dLng = (city.lng - lng) * Math.cos(lat * Math.PI / 180);
    const distance = dLat * dLat + dLng * dLng;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = city;
    }
  });
  return bestDistance <= 12 ? best : null;
}

function showEmptyRegionTip(clientX, clientY, lat, lng) {
  const tip = document.getElementById('globe-empty-tip');
  if (!tip) return;
  const city = nearestRegionCity(lat, lng);
  tip.innerHTML = city
    ? `<b>${city.name}</b> 暂未新增活动<br>敬请期待下一场公益行动`
    : '该地区暂未新增活动<br>敬请期待下一场公益行动';
  tip.style.left = clientX + 'px';
  tip.style.top = clientY + 'px';
  tip.classList.remove('hidden');
  clearTimeout(emptyTipTimer);
  emptyTipTimer = setTimeout(() => tip.classList.add('hidden'), 3000);
}

/* ============== Three.js 地球 ============== */
const EARTH_DAY_URL = './assets/earth-day.jpg?v=3';
const EARTH_NIGHT_URL = './assets/earth-night.jpg?v=3';

/** 贴图加载失败时的备用海洋贴图 */
function createFallbackTexture(colors) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  colors.forEach(([stop, color]) => g.addColorStop(stop, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);
  // 细微纹理，避免纯色平板感
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 512;
    const r = 4 + Math.random() * 30;
    ctx.beginPath();
    ctx.fillStyle = `rgba(255,255,255,${0.01 + Math.random() * 0.035})`;
    ctx.ellipse(x, y, r * 2.2, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** 生成圆形柔光贴图，用于活动光点与背景辉光 */
function createGlowTexture(innerColor = 'rgba(255,255,255,1)', midColor = 'rgba(255,209,102,0.55)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.35, midColor);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function createGlobe() {
  const canvas = document.getElementById('globe');
  const isTouch = ('ontouchstart' in window);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.75 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
  // 手机端适当拉远镜头，避免地球显得拥挤
  let baseCamZ = window.innerWidth < 768 ? 10.8 : 8;
  camera.position.set(0, 0, baseCamZ);

  // ========== 地球 ==========
  const globeGroup = new THREE.Group();
  // 使用 YXZ 顺序，便于把某个经纬度精确转到镜头正前方
  globeGroup.rotation.order = 'YXZ';
  // 初始把亚欧大陆转向镜头
  globeGroup.rotation.y = THREE.MathUtils.degToRad(165);
  scene.add(globeGroup);

  const sunDirection = new THREE.Vector3(-0.55, 0.42, 0.85).normalize();

  // 地球主体 —— 日照贴图 + 夜间灯光
  const dayMap = createFallbackTexture([
    [0, '#081120'],
    [0.35, '#0f2743'],
    [0.5, '#143456'],
    [0.65, '#0f2743'],
    [1, '#081120']
  ]);
  const nightMap = createFallbackTexture([
    [0, '#000000'],
    [1, '#000000']
  ]);

  const geo = new THREE.SphereGeometry(2.5, 128, 128);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      dayMap: { value: dayMap },
      nightMap: { value: nightMap },
      sunDirection: { value: sunDirection },
      rimColor: { value: new THREE.Color('#7fc8ff') }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D dayMap;
      uniform sampler2D nightMap;
      uniform vec3 sunDirection;
      uniform vec3 rimColor;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(sunDirection);

        // 晨昏线过渡
        float sun = dot(N, L);
        float dayAmt = smoothstep(-0.18, 0.32, sun);

        vec3 dayColor = texture2D(dayMap, vUv).rgb;
        vec3 nightColor = texture2D(nightMap, vUv).rgb;

        // 适度提升陆地对比，同时保留海洋细节
        dayColor = clamp(dayColor * 1.1 + 0.015, 0.0, 1.0);

        // 白昼侧：轻微暖化并提亮
        vec3 lit = dayColor * (0.98 + 0.16 * dayAmt);
        lit *= mix(vec3(1.0), vec3(1.06, 1.0, 0.93), dayAmt);

        // 夜晚侧：城市灯光，暖金色
        vec3 night = nightColor * vec3(1.0, 0.78, 0.48) * 1.15;

        vec3 color = lit * dayAmt + night * (1.0 - dayAmt);

        // 海面高光
        vec3 H = normalize(V + L);
        float spec = pow(max(dot(N, H), 0.0), 64.0);
        color += vec3(0.5, 0.72, 1.0) * spec * 0.28 * dayAmt;

        // 边缘大气散射
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        color += mix(vec3(0.35, 0.62, 1.0), rimColor, 0.6) * fres * 0.5;

        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
  const globe = new THREE.Mesh(geo, mat);
  globeGroup.add(globe);

  // 异步加载真实贴图，失败则保留备用贴图
  const textureLoader = new THREE.TextureLoader();
  textureLoader.setCrossOrigin('anonymous');
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  let resolveDayReady;
  const dayReady = new Promise((resolve) => { resolveDayReady = resolve; });
  textureLoader.load(EARTH_DAY_URL, (tex) => {
    tex.anisotropy = maxAniso;
    mat.uniforms.dayMap.value = tex;
    resolveDayReady();
  }, undefined, () => resolveDayReady());
  textureLoader.load(EARTH_NIGHT_URL, (tex) => {
    tex.anisotropy = maxAniso;
    mat.uniforms.nightMap.value = tex;
  }, undefined, () => { /* 静默降级 */ });

  // 云层 —— 程序化噪声
  const cloudGeo = new THREE.SphereGeometry(2.512, 96, 96);
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      time: { value: 0 },
      sunDirection: { value: sunDirection }
    },
    vertexShader: `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      void main() {
        vObjPos = position;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform vec3 sunDirection;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash(i + vec3(0.0, 0.0, 0.0));
        float n100 = hash(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash(i + vec3(1.0, 1.0, 1.0));
        return mix(
          mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
          mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p *= 2.02;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 p = normalize(vObjPos) * 3.4 + vec3(time * 0.018, 0.0, time * 0.012);
        float n = fbm(p);
        float cloud = smoothstep(0.55, 0.8, n);

        float sun = dot(normalize(vWorldNormal), normalize(sunDirection));
        float lightAmt = smoothstep(-0.25, 0.45, sun);

        gl_FragColor = vec4(vec3(1.0) * (0.35 + 0.65 * lightAmt), cloud * (0.08 + 0.20 * lightAmt));
      }
    `
  });
  const clouds = new THREE.Mesh(cloudGeo, cloudMat);
  globeGroup.add(clouds);

  // 经纬网格 —— 增加细节与科技感
  const gridPositions = [];
  const gridRadius = 2.508;
  const latStep = 15;
  const lngStep = 15;
  for (let lat = -75; lat <= 75; lat += latStep) {
    const pts = [];
    for (let lng = -180; lng <= 180; lng += 3) {
      pts.push(latLngToVec3(lat, lng, gridRadius));
    }
    for (let i = 0; i < pts.length - 1; i++) {
      gridPositions.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
    }
  }
  for (let lng = -180; lng < 180; lng += lngStep) {
    const pts = [];
    for (let lat = -90; lat <= 90; lat += 3) {
      pts.push(latLngToVec3(lat, lng, gridRadius));
    }
    for (let i = 0; i < pts.length - 1; i++) {
      gridPositions.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
    }
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
  const gridMat = new THREE.LineBasicMaterial({
    color: 0x9fc6ff, transparent: true, opacity: 0.055, depthWrite: false
  });
  const gridLines = new THREE.LineSegments(gridGeo, gridMat);
  globeGroup.add(gridLines);

  // 双层大气辉光
  const atmosphereGeo = new THREE.SphereGeometry(2.62, 96, 96);
  const atmosphereMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    uniforms: {
      glowColor: { value: new THREE.Color('#5fa8ff') },
      strength: { value: 1.15 }
    },
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      uniform float strength;
      varying vec3 vNormal;
      void main() {
        float intensity = pow(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 4.5);
        gl_FragColor = vec4(glowColor, 1.0) * intensity * strength;
      }
    `
  });
  globeGroup.add(new THREE.Mesh(atmosphereGeo, atmosphereMat));

  const outerHaloGeo = new THREE.SphereGeometry(3.1, 96, 96);
  const outerHaloMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    uniforms: {
      glowColor: { value: new THREE.Color('#ffd166') },
      strength: { value: 0.42 }
    },
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      uniform float strength;
      varying vec3 vNormal;
      void main() {
        float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 6.0);
        gl_FragColor = vec4(glowColor, 1.0) * intensity * strength;
      }
    `
  });
  globeGroup.add(new THREE.Mesh(outerHaloGeo, outerHaloMat));

  // 地球身后的柔光光斑
  const backGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: createGlowTexture('rgba(255,255,255,0.85)', 'rgba(255,209,102,0.32)'),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.55
  }));
  backGlow.scale.set(9.5, 9.5, 1);
  backGlow.position.set(0, 0, -0.6);
  scene.add(backGlow);

  // 装饰轨道圈
  const orbitRings = [];
  const ringSpecs = [
    { radius: 3.25, color: 0xffd166, opacity: 0.16, tiltX: 1.15, tiltZ: 0.28, speed: 0.05 },
    { radius: 3.6, color: 0x7f8cff, opacity: 0.10, tiltX: 1.42, tiltZ: -0.5, speed: -0.032 }
  ];
  ringSpecs.forEach(spec => {
    const pts = [];
    for (let i = 0; i <= 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * spec.radius, Math.sin(a) * spec.radius, 0));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const ringMat = new THREE.LineBasicMaterial({
      color: spec.color, transparent: true, opacity: spec.opacity, depthWrite: false
    });
    const ring = new THREE.Line(ringGeo, ringMat);
    ring.rotation.x = spec.tiltX;
    ring.rotation.z = spec.tiltZ;
    ring.userData.speed = spec.speed;
    scene.add(ring);
    orbitRings.push(ring);
  });

  // 星空 —— 带闪烁的多层星点
  const starCount = isTouch ? 800 : 1600;
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  const starPhase = new Float32Array(starCount);
  const starColor = new Float32Array(starCount * 3);
  const palette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#cfe3ff'),
    new THREE.Color('#ffe9c2'),
    new THREE.Color('#a9c4ff')
  ];
  for (let i = 0; i < starCount; i++) {
    const r = 14 + Math.random() * 14;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 4;
    starSize[i] = 0.8 + Math.random() * 2.4;
    starPhase[i] = Math.random() * Math.PI * 2;
    const color = palette[Math.floor(Math.random() * palette.length)];
    starColor[i * 3] = color.r;
    starColor[i * 3 + 1] = color.g;
    starColor[i * 3 + 2] = color.b;
  }
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starsGeo.setAttribute('size', new THREE.BufferAttribute(starSize, 1));
  starsGeo.setAttribute('phase', new THREE.BufferAttribute(starPhase, 1));
  starsGeo.setAttribute('starColor', new THREE.BufferAttribute(starColor, 3));
  const starsMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      attribute float size;
      attribute float phase;
      attribute vec3 starColor;
      uniform float time;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * (180.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
        vAlpha = 0.45 + 0.55 * abs(sin(time * 0.6 + phase));
        vColor = starColor;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float alpha = smoothstep(0.5, 0.05, d) * vAlpha;
        gl_FragColor = vec4(vColor, alpha);
      }
    `
  });
  const stars = new THREE.Points(starsGeo, starsMat);
  scene.add(stars);

  // ========== 活动光点 ==========
  const markers = [];
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  function addActivityMarker(activity) {
    if (activity.lat == null || activity.lng == null || String(activity.lat).trim() === '' || String(activity.lng).trim() === '') {
      return;
    }
    const lat = Number(activity.lat);
    const lng = Number(activity.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return;
    }

    const pos = latLngToVec3(lat, lng, 2.52);
    const color = activity.status === 'warm' ? 0xff9f1c : activity.status === 'cool' ? 0x7f8cff : 0x666666;
    const urgent = activity.urgent;

    const group = new THREE.Group();

    // 柔光贴片（叠加发光）
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: createGlowTexture('rgba(255,255,255,1)', `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},0.6)`),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.9
    }));
    glow.scale.set(0.5, 0.5, 1);
    group.add(glow);

    // 主光点
    const dotGeo = new THREE.SphereGeometry(0.04, 16, 16);
    const dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: color }));
    group.add(dot);

    // 高光核心
    const coreGeo = new THREE.SphereGeometry(0.018, 12, 12);
    const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    group.add(core);

    // 脉冲光环
    const ringGeo = new THREE.RingGeometry(0.055, 0.075, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: color, transparent: true, opacity: urgent ? 0.9 : 0.6,
      side: THREE.DoubleSide, depthWrite: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.lookAt(new THREE.Vector3().copy(pos).normalize());
    ring.userData.baseScale = 1;
    ring.userData.pulseSpeed = urgent ? 3 : 1.5;
    group.add(ring);

    // 连接线
    const lineGeo = new THREE.BufferGeometry();
    const start = pos.clone().multiplyScalar(1.02);
    const end = pos.clone().multiplyScalar(1.12);
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute([start.x, start.y, start.z, end.x, end.y, end.z], 3));
    const lineMat = new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.8 });
    const line = new THREE.Line(lineGeo, lineMat);
    group.add(line);

    group.position.copy(pos);
    group.userData.activity = activity;
    group.userData.ring = ring;
    group.userData.dot = dot;
    group.userData.glow = glow;
    group.userData.phase = Math.random() * Math.PI * 2;

    globeGroup.add(group);
    markers.push(group);
  }

  // ========== 交互 ==========
  let isDragging = false;
  let prevMouse = { x: 0, y: 0 };
  let downPos = { x: 0, y: 0 };
  let rotY = THREE.MathUtils.degToRad(165), rotX = 0;
  let targetRotY = rotY, targetRotX = 0;
  let targetCamZ = baseCamZ;
  let pointerDownOnCanvas = false;

  // 把指定活动所在的经纬度转到镜头前，并拉近视角
  function focusActivity(activity) {
    const lat = Number(activity && activity.lat);
    const lng = Number(activity && activity.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const local = latLngToVec3(lat, lng, 1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(local, new THREE.Vector3(0, 0, 1));
    const euler = new THREE.Euler().setFromQuaternion(quat, 'YXZ');
    let y = euler.y;
    while (y - rotY > Math.PI) y -= Math.PI * 2;
    while (rotY - y > Math.PI) y += Math.PI * 2;

    targetRotY = y;
    targetRotX = euler.x;
    targetCamZ = baseCamZ * 0.74;
    autoRotate = false;
    idleTime = -4;
  }

  function resetView() {
    targetCamZ = baseCamZ;
  }

  function onPointerDown(e) {
    isDragging = true;
    pointerDownOnCanvas = true;
    prevMouse.x = e.clientX;
    prevMouse.y = e.clientY;
    downPos.x = e.clientX;
    downPos.y = e.clientY;
    canvas.classList.add('dragging');
    const overlay = document.querySelector('.globe-overlay');
    if (overlay) {
      overlay.classList.add('is-engaged');
      clearTimeout(overlay._restoreTimer);
    }
  }
  function onPointerMove(e) {
    // 拖拽旋转
    if (isDragging) {
      const dx = e.clientX - prevMouse.x;
      const dy = e.clientY - prevMouse.y;
      targetRotY += dx * 0.005;
      targetRotX += dy * 0.005;
      targetRotX = Math.max(-Math.PI/3, Math.min(Math.PI/3, targetRotX));
      prevMouse.x = e.clientX;
      prevMouse.y = e.clientY;
    }
    // 悬停检测
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    const tooltipEl = document.getElementById('globe-tooltip');
    if (!isDragging && e.target !== canvas) {
      tooltipEl.classList.add('hidden');
      document.body.style.cursor = '';
      return;
    }
    raycaster.setFromCamera(mouse, camera);
    const hits = markers.length ? raycaster.intersectObjects(markers, true) : [];
    const tooltip = document.getElementById('globe-tooltip');
    const hitObject = hits.length ? hits[0].object : null;
    const activity = hitObject && (hitObject.userData.activity || hitObject.parent?.userData.activity);
    if (activity) {
      tooltip.classList.remove('hidden');
      tooltip.style.left = e.clientX + 'px';
      tooltip.style.top = e.clientY + 'px';
      document.getElementById('gt-name').textContent = activity.title || '';
      document.getElementById('gt-meta').textContent = `${activity.location || ''} · ${activity.date || ''}`;
      document.getElementById('gt-quota').textContent = left > 0 ? `剩余 ${left} 个名额` : '名额已满';
      document.getElementById('gt-quota').style.color = left > 0 ? '#ffd166' : '#ef476f';
      document.body.style.cursor = 'pointer';
    } else {
      tooltip.classList.add('hidden');
      document.body.style.cursor = '';
    }
  }
  function onPointerUp(e) {
    isDragging = false;
    canvas.classList.remove('dragging');
    const overlay = document.querySelector('.globe-overlay');
    if (overlay) {
      clearTimeout(overlay._restoreTimer);
      overlay._restoreTimer = setTimeout(() => {
        const panel = document.getElementById('region-panel');
        if (!panel || panel.classList.contains('hidden')) {
          overlay.classList.remove('is-engaged');
        }
      }, 2400);
    }

    // 区分拖拽与点击：位移很小时视为点击（以按下时是否在地球上为准）
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    const startedOnCanvas = pointerDownOnCanvas;
    pointerDownOnCanvas = false;
    if (moved > 6 || !startedOnCanvas) return;

    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    const hits = markers.length ? raycaster.intersectObjects(markers, true) : [];
    if (hits.length) {
      const hitObject = hits[0].object;
      const activity = hitObject.userData.activity || hitObject.parent?.userData.activity;
      if (activity) {
        document.getElementById('globe-tooltip')?.classList.add('hidden');
        openRegionPanel(activity);
        return;
      }
    }

    // 点击没有活动的地区：识别大致位置并给出提示
    const earthHits = raycaster.intersectObject(globe, false);
    if (!earthHits.length) return;
    closeRegionPanel();
    const local = globeGroup.worldToLocal(earthHits[0].point.clone()).normalize();
    const lat = Math.asin(Math.max(-1, Math.min(1, local.y))) * 180 / Math.PI;
    let lng = Math.atan2(local.z, -local.x) * 180 / Math.PI - 180;
    if (lng < -180) lng += 360;
    showEmptyRegionTip(e.clientX, e.clientY, lat, lng);
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  // touch-action:none 之外再加一层保险，避免个别安卓浏览器抢占纵向手势
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });

  // ========== 主循环 ==========
  const clock = new THREE.Clock();
  let autoRotate = true;
  let idleTime = 0;

  canvas.addEventListener('pointerdown', () => { autoRotate = false; idleTime = 0; });

  function animate() {
    requestAnimationFrame(animate);
    const dt = clock.getDelta();
    const t = clock.getElapsedTime();

    // 自动旋转（空闲3秒后恢复）
    if (!isDragging) {
      idleTime += dt;
      if (idleTime > 3) autoRotate = true;
    }
    if (autoRotate) {
      targetRotY += dt * 0.08;
    }

    // 平滑旋转
    rotY += (targetRotY - rotY) * 0.05;
    rotX += (targetRotX - rotX) * 0.05;
    globeGroup.rotation.y = rotY;
    globeGroup.rotation.x = rotX;

    // 云层飘动与星空闪烁
    cloudMat.uniforms.time.value = t;
    starsMat.uniforms.time.value = t;
    clouds.rotation.y += dt * 0.006;
    stars.rotation.y += dt * 0.006;
    orbitRings.forEach(ring => { ring.rotation.z += dt * ring.userData.speed; });
    backGlow.material.opacity = 0.5 + Math.sin(t * 0.6) * 0.06;

    // 光点脉冲动画
    markers.forEach(m => {
      const ring = m.userData.ring;
      if (ring) {
        const speed = ring.userData.pulseSpeed;
        const pulse = Math.sin(t * speed);
        ring.scale.setScalar(1 + pulse * 0.35);
        ring.material.opacity = 0.45 + pulse * 0.3;
      }
      const glow = m.userData.glow;
      if (glow) {
        const phase = m.userData.phase || 0;
        glow.scale.setScalar(0.5 * (1 + Math.sin(t * 2 + phase) * 0.18));
      }
    });

    // 镜头拉近 / 复位
    camera.position.z += (targetCamZ - camera.position.z) * 0.08;

    renderer.render(scene, camera);
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    const nextBase = w < 768 ? 10.8 : 8;
    if (nextBase !== baseCamZ) {
      const atBase = Math.abs(camera.position.z - baseCamZ) < 0.3;
      baseCamZ = nextBase;
      if (atBase) targetCamZ = baseCamZ;
    }
  }
  window.addEventListener('resize', resize);

  animate();

  return { addActivityMarker, ready: dayReady, focusActivity, resetView };
}

/* ============== 活动卡片渲染 ============== */
function showActivityState(title, description, isError = false) {
  const grid = document.getElementById('activities-grid');
  grid.innerHTML = `
    <div class="activity-state${isError ? ' activity-error' : ''}">
      <h3>${title}</h3>
      <p>${description}</p>
    </div>
  `;
}

function renderActivities(activities) {
  const grid = document.getElementById('activities-grid');
  const filters = document.querySelectorAll('.filter-btn');
  let currentFilter = 'all';

  function applyFilter() {
    const filtered = activities.filter(a => {
      if (currentFilter === 'all') return true;
      if (currentFilter === 'weekend') {
        const d = new Date(a.date);
        return !Number.isNaN(d.getTime()) && (d.getDay() === 0 || d.getDay() === 6);
      }
      if (currentFilter === 'urgent') return Boolean(a.urgent) || getRemainingQuota(a) <= 3;
      return true;
    });

    grid.innerHTML = '';
    if (activities.length === 0) {
      showActivityState('暂无公益活动', '当前尚未发布真实公益活动');
      return;
    }
    if (filtered.length === 0) {
      showActivityState('暂无符合条件的活动', '请切换其他筛选条件查看');
      return;
    }
    filtered.forEach(a => grid.appendChild(createCard(a)));
  }

  function createCard(a) {
    const card = document.createElement('div');
    card.className = 'activity-card';

    const enrolled = Math.max(0, toFiniteNumber(a.enrolled));
    const maxQuota = Math.max(0, toFiniteNumber(a.maxQuota));
    const left = getRemainingQuota(a);
    const statusText = a.urgent ? '紧急招募' : (a.status === 'cool' ? '筹备中' : (left <= 3 ? '名额紧张' : '进行中'));
    const statusClass = a.urgent ? 'urgent' : (a.status === 'cool' ? 'cool' : 'warm');

    card.innerHTML = `
      <div class="ac-status ${statusClass}">${statusText}</div>
      <div class="ac-category">${escapeHtml(a.category)}</div>
      <div class="ac-title">${escapeHtml(a.title)}</div>
      <div class="ac-location">📍 ${escapeHtml(a.location)}</div>
      <div class="ac-date">📅 ${escapeHtml(a.date)} · ${escapeHtml(a.time)}</div>
      <div class="ac-quota">
        <div class="ac-quota-text">已报名 <b>${enrolled}</b> / ${maxQuota} 人${a.urgent ? '' : (left > 0 ? ` · 剩 ${left}` : ' · 已满')}</div>
        <button class="ac-btn" ${left <= 0 ? 'disabled style="opacity:0.4;cursor:not-allowed;"' : ''}>扫码报名</button>
      </div>
    `;

    if (left > 0) {
      card.addEventListener('click', () => openQRModal(a));
      card.querySelector('.ac-btn').addEventListener('click', (e) => { e.stopPropagation(); openQRModal(a); });
    }

    return card;
  }

  filters.forEach(btn => {
    btn.addEventListener('click', () => {
      filters.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      applyFilter();
    });
  });

  applyFilter();
}

/* ============== 地区信息面板 ============== */
function getRegionKey(activity) {
  const province = String(activity.province || '').trim();
  const city = String(activity.city || '').trim();
  return `${province}|${city}`;
}

function getRegionLabel(activity) {
  const province = String(activity.province || '').trim();
  const city = String(activity.city || '').trim();
  if (province && city) return `${province} · ${city}`;
  return city || province || '活动所在地区';
}

function closeRegionPanel() {
  document.getElementById('region-panel')?.classList.add('hidden');
  const overlay = document.querySelector('.globe-overlay');
  if (overlay) overlay.classList.remove('is-engaged');
  if (globeApi) globeApi.resetView();
}

function openRegionPanel(activity) {
  const panel = document.getElementById('region-panel');
  if (!panel || !activity) return;

  const key = getRegionKey(activity);
  const grouped = allActivities.filter(item => getRegionKey(item) === key);
  const activities = grouped.length ? grouped : [activity];
  const online = activities.filter(item => (item.status || 'online') === 'online');

  document.getElementById('region-name').textContent = getRegionLabel(activity);

  const organizer = activities[0].organizer || '星心汇公益团队';
  const phones = [...new Set(activities.map(item => item.phone).filter(Boolean))];
  document.getElementById('region-sub').textContent =
    `${organizer} · 服务覆盖本地区` + (phones.length ? ` · 联系电话 ${phones.join(' / ')}` : '');

  const totalLeft = activities.reduce((sum, item) => sum + Math.max(0, getRemainingQuota(item)), 0);
  const totalEnrolled = activities.reduce((sum, item) => sum + Number(item.enrolled || 0), 0);
  document.getElementById('region-stats').innerHTML = `
    <div class="region-stat"><b>${activities.length}</b><span>活动数量</span></div>
    <div class="region-stat"><b>${totalLeft}</b><span>剩余名额</span></div>
    <div class="region-stat"><b>${totalEnrolled}</b><span>已报名</span></div>
  `;

  const listEl = document.getElementById('region-list');
  if (!online.length) {
    listEl.innerHTML = '<div class="region-empty">该地区暂无进行中的活动，敬请期待新的公益招募。</div>';
  } else {
    listEl.innerHTML = online.map(item => `
      <div class="region-item" data-id="${escapeHtml(item.id)}">
        <h4>${escapeHtml(item.title)}</h4>
        <div class="region-meta">
          <span>${escapeHtml(item.category || '公益')}</span>
          <span>📅 ${escapeHtml(item.date || '')} ${escapeHtml(item.time || '')}</span>
          <span>${getRemainingQuota(item) > 0 ? `剩余 ${getRemainingQuota(item)} 个名额` : '名额已满'}</span>
        </div>
      </div>
    `).join('');
    listEl.querySelectorAll('.region-item').forEach(el => {
      el.addEventListener('click', () => {
        const target = online.find(item => item.id === el.dataset.id);
        if (!target) return;
        closeRegionPanel();
        openQRModal(target);
      });
    });
  }

  panel.classList.remove('hidden');
  document.querySelector('.globe-overlay')?.classList.add('is-engaged');
  if (globeApi) globeApi.focusActivity(online[0] || activities[0] || activity);
}

function renderRegionChips(activities) {
  const container = document.getElementById('gc-regions');
  if (!container) return;

  const groups = new Map();
  activities.forEach(item => {
    if (!item || (!item.province && !item.city)) return;
    const key = getRegionKey(item);
    if (!groups.has(key)) groups.set(key, { item, count: 0 });
    groups.get(key).count += 1;
  });

  container.innerHTML = '';
  groups.forEach(({ item, count }) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'region-chip';
    chip.innerHTML = `<span>${escapeHtml(getRegionLabel(item))}</span><b>${count}</b>`;
    chip.addEventListener('click', () => openRegionPanel(item));
    container.appendChild(chip);
  });
}

function setupRegionPanel() {
  const panel = document.getElementById('region-panel');
  if (!panel) return;

  document.getElementById('region-close')?.addEventListener('click', closeRegionPanel);

  const card = document.querySelector('.globe-card');
  document.getElementById('gc-toggle')?.addEventListener('click', () => {
    if (card) card.classList.toggle('is-collapsed');
  });

  // 地球区不再承担翻页手势，改由底部提示条滚动到活动列表
  document.getElementById('scroll-hint')?.addEventListener('click', () => {
    const target = document.getElementById('activities-section');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeRegionPanel();
  });

  document.addEventListener('pointerdown', (e) => {
    if (panel.classList.contains('hidden') || panel.contains(e.target)) return;
    // 点击地球区域由 3D 点击逻辑处理，避免闪关
    if (e.target && e.target.id === 'globe') return;
    closeRegionPanel();
  });
}

/* ============== QR 弹窗 ============== */
let qrRequestSerial = 0;
let currentQrActivity = null;

// 微信接口不可用时的静态小程序码（扫码进入小程序首页）
const STATIC_QR_URL = './assets/miniapp-code-static.jpg?v=1';

async function tryStaticQRCode(image, status) {
  const available = await new Promise((resolve) => {
    const probe = new Image();
    probe.onload = () => resolve(true);
    probe.onerror = () => resolve(false);
    probe.src = STATIC_QR_URL;
  });
  if (!available) return false;

  image.src = STATIC_QR_URL;
  image.hidden = false;
  status.hidden = true;
  const tip = document.querySelector('.qr-tip');
  if (tip) tip.textContent = '微信扫码进入小程序 · 在活动列表中选择该活动';
  const desc = document.querySelector('.qr-desc');
  if (desc) desc.textContent = '微信扫码进入小程序，在活动列表中选择该活动即可报名，名额以小程序实时数据为准。';
  return true;
}

async function openQRModal(activity) {
  const requestSerial = ++qrRequestSerial;
  currentQrActivity = activity;
  closeRegionPanel();

  const modal = document.getElementById('qr-modal');
  const image = document.getElementById('qr-image');
  const status = document.getElementById('qr-status');
  const retry = document.getElementById('qr-retry');

  modal.classList.remove('hidden');
  document.getElementById('qr-act-name').textContent = activity.title || '';
  document.getElementById('qr-meta').innerHTML = `
    📍 ${escapeHtml(activity.location)}<br>
    📅 ${escapeHtml(activity.date)} · ${escapeHtml(activity.time)}<br>
    🏢 主办方：${escapeHtml(activity.organizer)}
  `;
  image.alt = `「${activity.title || '公益活动'}」官方小程序码`;
  image.hidden = true;
  image.removeAttribute('src');
  status.hidden = false;
  status.classList.remove('error');
  status.textContent = '官方小程序码加载中…';
  retry.hidden = true;
  const tip = document.querySelector('.qr-tip');
  if (tip) tip.textContent = '微信扫一扫 · 查看活动详情';
  const desc = document.querySelector('.qr-desc');
  if (desc) desc.textContent = '微信扫码进入活动详情，名额以小程序实时数据为准。';
  document.body.style.overflow = 'hidden';

  try {
    const base64 = await fetchOfficialQRCode(activity.id);
    if (requestSerial !== qrRequestSerial || currentQrActivity !== activity) return;
    image.src = base64;
    image.hidden = false;
    status.hidden = true;
  } catch (error) {
    if (requestSerial !== qrRequestSerial || currentQrActivity !== activity) return;
    console.error('官方小程序码加载失败：', error);
    const usingStatic = await tryStaticQRCode(image, status);
    if (usingStatic) return;
    image.hidden = true;
    image.removeAttribute('src');
    status.hidden = false;
    status.classList.add('error');
    status.textContent = '小程序码加载失败，可重试或微信搜索「星心汇」';
    retry.hidden = false;
  }
}

function closeQRModal() {
  qrRequestSerial += 1;
  currentQrActivity = null;
  document.getElementById('qr-modal').classList.add('hidden');
  const image = document.getElementById('qr-image');
  image.hidden = true;
  image.removeAttribute('src');
  document.body.style.overflow = '';
}

document.getElementById('qr-close').addEventListener('click', closeQRModal);
document.getElementById('qr-modal').querySelector('.modal-mask').addEventListener('click', closeQRModal);
document.getElementById('qr-retry').addEventListener('click', () => {
  if (currentQrActivity) openQRModal(currentQrActivity);
});

/* ============== 统计数字动画 ============== */
function animateNumber(el, target, duration = 1500, suffix = '') {
  const start = 0;
  const startTime = performance.now();
  function update() {
    const p = Math.min((performance.now() - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(start + (target - start) * eased).toLocaleString() + suffix;
    if (p < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}

function updateStats(stats = {}) {
  animateNumber(document.getElementById('stat-activities'), Math.max(0, toFiniteNumber(stats.activityCount)));
  animateNumber(document.getElementById('stat-registrations'), Math.max(0, toFiniteNumber(stats.registrationCount)));
  animateNumber(document.getElementById('stat-quota'), Math.max(0, toFiniteNumber(stats.remainingQuota)));
}

/* ============== 导航高亮 ============== */
function setupNav() {
  const sections = ['globe-section', 'activities-section', 'about-section'];
  const links = document.querySelectorAll('.nav-link');

  window.addEventListener('scroll', () => {
    const scrollY = window.scrollY + 200;
    let current = sections[0];
    sections.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.offsetTop <= scrollY) current = id;
    });
    links.forEach(l => {
      l.classList.toggle('active', l.dataset.target === current);
    });
  });
}

/* ============== 启动 ============== */
window.addEventListener('load', async () => {
  let globe = null;

  try {
    try {
      globe = createGlobe();
      globeApi = globe;
    } catch (error) {
      console.error('地球初始化失败：', error);
    }

    try {
      setupNav();
      setupRegionPanel();
      // 手机（含横屏小高度）默认收起介绍卡，让地球完整露出
      if (window.innerWidth <= 768 || window.innerHeight <= 520) {
        document.querySelector('.globe-card')?.classList.add('is-collapsed');
      }
    } catch (error) {
      console.error('导航初始化失败：', error);
    }

    try {
      const data = await fetchActivities();
      allActivities = data.activities || [];
      renderRegionChips(allActivities);
      renderActivities(data.activities);
      updateStats(data.activities.length === 0 ? {} : data.stats);
      if (globe) data.activities.forEach(activity => globe.addActivityMarker(activity));
    } catch (error) {
      console.error('活动数据加载失败：', error);
      showActivityState('活动加载失败，请稍后重试', '真实活动数据暂时无法获取', true);
      updateStats();
    }
  } finally {
    const boot = document.getElementById('boot');
    if (boot) {
      // 等地球贴图就绪后再揭开遮罩，避免先看到备用贴图
      if (globe && globe.ready) {
        await Promise.race([globe.ready, new Promise(resolve => setTimeout(resolve, 3000))]);
      }
      boot.classList.add('done');
      setTimeout(() => boot.remove(), 700);
    }
  }
});
