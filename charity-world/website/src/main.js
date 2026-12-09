// 星心汇 · Charity World 网站端主入口
// 技术栈：Three.js 0.160 + 原生 ES Modules + importmap

import * as THREE from 'three';

// 星心汇云开发 HTTP 接口地址。
const ACTIVITIES_API_URL = 'https://charity-d7ge1ju7haad8a86e-1554508120.ap-shanghai.app.tcloudbase.com/charity/activities';
const QRCODE_API_URL = 'https://charity-d7ge1ju7haad8a86e-1554508120.ap-shanghai.app.tcloudbase.com/charity/qrcode';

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

/* ============== Three.js 地球 ============== */
function createGlobe() {
  const canvas = document.getElementById('globe');
  const isTouch = ('ontouchstart' in window);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.set(0, 0, 8);

  // ========== 地球 ==========
  const globeGroup = new THREE.Group();
  scene.add(globeGroup);

  // 地球主体 —— 使用渐变球体模拟
  const geo = new THREE.SphereGeometry(2.5, 64, 64);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      color1: { value: new THREE.Color('#1a2a4a') },
      color2: { value: new THREE.Color('#0d1526') },
      glowColor: { value: new THREE.Color('#ffd166') }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vPosition;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vPosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform vec3 color1;
      uniform vec3 color2;
      uniform vec3 glowColor;
      varying vec3 vNormal;
      varying vec3 vPosition;
      void main() {
        vec3 viewDir = normalize(-vPosition);
        float fresnel = 1.0 - max(dot(viewDir, vNormal), 0.0);
        fresnel = pow(fresnel, 2.5);

        // 基础颜色 + 昼夜
        float dayFactor = dot(vNormal, normalize(vec3(0.5, 0.3, 0.5)));
        dayFactor = smoothstep(-0.3, 0.6, dayFactor);
        vec3 baseColor = mix(color2, color1, dayFactor);

        // 边缘发光
        vec3 finalColor = baseColor + glowColor * fresnel * 0.4;

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `
  });
  const globe = new THREE.Mesh(geo, mat);
  globeGroup.add(globe);

  // 大气层光晕
  const haloGeo = new THREE.SphereGeometry(2.75, 64, 64);
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: { glowColor: { value: new THREE.Color('#ffd166') } },
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      uniform vec3 glowColor;
      void main() {
        float intensity = pow(0.6 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.0);
        gl_FragColor = vec4(glowColor, 1.0) * intensity;
      }
    `
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  globeGroup.add(halo);

  // 星尘粒子
  const starsGeo = new THREE.BufferGeometry();
  const starCount = 400;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    starPos[i*3] = (Math.random() - 0.5) * 40;
    starPos[i*3+1] = (Math.random() - 0.5) * 40;
    starPos[i*3+2] = (Math.random() - 0.5) * 40;
  }
  starsGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starsMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.03, transparent: true, opacity: 0.7 });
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

    // 主光点
    const dotGeo = new THREE.SphereGeometry(0.045, 16, 16);
    const dotMat = new THREE.MeshBasicMaterial({ color: color });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    group.add(dot);

    // 外光晕
    const ringGeo = new THREE.RingGeometry(0.055, 0.085, 24);
    const ringMat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: urgent ? 0.9 : 0.6, side: THREE.DoubleSide });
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

    globeGroup.add(group);
    markers.push(group);
  }

  // ========== 交互 ==========
  let isDragging = false;
  let prevMouse = { x: 0, y: 0 };
  let rotY = 0, rotX = 0;
  let targetRotY = 0, targetRotX = 0;

  function onPointerDown(e) {
    isDragging = true;
    prevMouse.x = e.clientX;
    prevMouse.y = e.clientY;
  }
  function onPointerMove(e) {
    // 拖拽旋转
    if (isDragging) {
      const dx = e.clientX - prevMouse.x;
      const dy = e.clientY - prevMouse.y;
      targetRotY += dx * 0.005;
      targetRotX -= dy * 0.005;
      targetRotX = Math.max(-Math.PI/3, Math.min(Math.PI/3, targetRotX));
      prevMouse.x = e.clientX;
      prevMouse.y = e.clientY;
    }
    // 悬停检测
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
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
      const left = getRemainingQuota(activity);
      const quotaEl = document.getElementById('gt-quota');
      if (left > 0) { quotaEl.textContent = `剩余 ${left} 个名额`; quotaEl.style.color = '#ffd166'; }
      else { quotaEl.textContent = '名额已满'; quotaEl.style.color = '#ef476f'; }
      document.getElementById('gt-detail').onclick = () => openQRModal(activity);
      document.body.style.cursor = 'pointer';
    } else {
      tooltip.classList.add('hidden');
      document.body.style.cursor = '';
    }
  }
  function onPointerUp() { isDragging = false; }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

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

    // 脉冲动画
    markers.forEach(m => {
      const ring = m.userData.ring;
      if (ring) {
        const s = 1 + Math.sin(t * ring.userData.pulseSpeed) * 0.3;
        ring.scale.setScalar(s);
        ring.material.opacity = ring.userData.baseScale * (0.6 + Math.sin(t * ring.userData.pulseSpeed) * 0.3);
      }
    });

    // 星星缓慢旋转
    stars.rotation.y += dt * 0.01;

    renderer.render(scene, camera);
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);

  animate();

  return { addActivityMarker };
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

/* ============== QR 弹窗 ============== */
let qrRequestSerial = 0;
let currentQrActivity = null;

async function openQRModal(activity) {
  const requestSerial = ++qrRequestSerial;
  currentQrActivity = activity;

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
    image.hidden = true;
    image.removeAttribute('src');
    status.hidden = false;
    status.classList.add('error');
    status.textContent = '官方小程序码生成失败，请稍后重试';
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
    } catch (error) {
      console.error('地球初始化失败：', error);
    }

    try {
      setupNav();
    } catch (error) {
      console.error('导航初始化失败：', error);
    }

    try {
      const data = await fetchActivities();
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
      boot.classList.add('done');
      setTimeout(() => boot.remove(), 700);
    }
  }
});
