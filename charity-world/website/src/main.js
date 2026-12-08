// 星火公益 · Charity World 网站端主入口
// 技术栈：Three.js 0.160 + 原生 ES Modules + importmap

import * as THREE from 'three';

/* ============== Mock 活动数据 ============== */
// MVP 阶段先用 Mock 数据，上线后替换为云函数 HTTP 接口
// 接口地址：https://<env>.service.tcloudbase.com/charity-xxx/http_activities
const MOCK_ACTIVITIES = [
  {
    id: 'act_001',
    title: '城市公园垃圾清理',
    category: '环境保护',
    location: '北京市朝阳区奥森公园',
    lng: 116.3974, lat: 40.008,
    date: '2026-12-14', time: '09:00 - 12:00',
    enrolled: 28, maxQuota: 40,
    status: 'warm', urgent: false,
    organizer: '绿色北京志愿者联盟',
    desc: '在奥林匹克森林公园开展徒步垃圾清理活动，保护城市绿肺。'
  },
  {
    id: 'act_002',
    title: '独居老人冬日陪伴',
    category: '关爱老人',
    location: '上海市浦东新区陆家嘴社区',
    lng: 121.490, lat: 31.2397,
    date: '2026-12-13', time: '14:00 - 17:00',
    enrolled: 12, maxQuota: 15,
    status: 'warm', urgent: true,
    organizer: '陆家嘴爱心汇',
    desc: '为社区独居老人提供陪伴聊天、代购代办、简单家务等服务。'
  },
  {
    id: 'act_003',
    title: '山区小学图书捐赠',
    category: '教育助学',
    location: '云南省临沧市云县',
    lng: 100.089, lat: 24.134,
    date: '2026-12-20', time: '全天',
    enrolled: 8, maxQuota: 20,
    status: 'cool', urgent: false,
    organizer: '云朵读书计划',
    desc: '为山区小学建立班级图书角，开展共读活动，点燃孩子们的阅读热情。'
  },
  {
    id: 'act_004',
    title: '流浪动物救助行动',
    category: '动物保护',
    location: '广州市天河区救助基地',
    lng: 113.331, lat: 23.134,
    date: '2026-12-15', time: '10:00 - 16:00',
    enrolled: 5, maxQuota: 12,
    status: 'warm', urgent: false,
    organizer: '广州流浪动物之家',
    desc: '为救助基地清理卫生、喂食遛狗、协助领养咨询。'
  },
  {
    id: 'act_005',
    title: '红色景区公益讲解',
    category: '文化传承',
    location: '江西省吉安市井冈山市',
    lng: 114.162, lat: 26.740,
    date: '2026-12-22', time: '08:00 - 17:00',
    enrolled: 15, maxQuota: 20,
    status: 'cool', urgent: false,
    organizer: '井冈山志愿讲解团',
    desc: '为游客提供免费红色历史讲解，传承革命精神。'
  },
  {
    id: 'act_006',
    title: '自闭症儿童手工陪伴',
    category: '特殊关爱',
    location: '成都市锦江区公益中心',
    lng: 104.080, lat: 30.657,
    date: '2026-12-16', time: '09:30 - 15:30',
    enrolled: 3, maxQuota: 8,
    status: 'warm', urgent: true,
    organizer: '星愿儿童关爱中心',
    desc: '陪同自闭症儿童进行手工创作、音乐治疗等康复活动。'
  }
];

/* ============== API 封装 ============== */
// TODO: 上线时替换为云函数 HTTP 接口
// const API_BASE = 'https://<env>.service.tcloudbase.com';
// async function fetchActivities() {
//   const res = await fetch(`${API_BASE}/charity-xxx/http_activities`);
//   return res.json();
// }
async function fetchActivities() {
  return new Promise(resolve => setTimeout(() => resolve(MOCK_ACTIVITIES), 300));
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

/** 简易 QR 码生成 —— 调用免费在线 QR API */
function drawQR(canvas, text) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  // 使用 Google Chart API 生成 QR（MVP 阶段可用，生产环境建议自建）
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    ctx.drawImage(img, 12, 12, size - 24, size - 24);
    // 中心 LOGO
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(size/2, size/2, 14, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#1a2236';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', size/2, size/2 + 1);
  };
  img.src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(text)}`;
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
    const pos = latLngToVec3(activity.lat, activity.lng, 2.52);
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
    const hits = raycaster.intersectObjects(markers, true);
    const tooltip = document.getElementById('globe-tooltip');
    if (hits.length) {
      const activity = hits[0].object.userData.activity || hits[0].object.parent.userData.activity;
      if (activity) {
        tooltip.classList.remove('hidden');
        tooltip.style.left = e.clientX + 'px';
        tooltip.style.top = e.clientY + 'px';
        document.getElementById('gt-name').textContent = activity.title;
        document.getElementById('gt-meta').textContent = `${activity.location} · ${activity.date}`;
        const left = activity.maxQuota - activity.enrolled;
        const quotaEl = document.getElementById('gt-quota');
        if (left > 0) { quotaEl.textContent = `剩余 ${left} 个名额`; quotaEl.style.color = '#ffd166'; }
        else { quotaEl.textContent = '名额已满'; quotaEl.style.color = '#ef476f'; }
        document.getElementById('gt-detail').onclick = () => openQRModal(activity);
        document.body.style.cursor = 'pointer';
      }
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
function renderActivities(activities) {
  const grid = document.getElementById('activities-grid');
  grid.innerHTML = '';

  const filters = document.querySelectorAll('.filter-btn');
  let currentFilter = 'all';

  filters.forEach(btn => {
    btn.addEventListener('click', () => {
      filters.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      applyFilter();
    });
  });

  function applyFilter() {
    const filtered = activities.filter(a => {
      if (currentFilter === 'all') return true;
      if (currentFilter === 'weekend') {
        const d = new Date(a.date);
        return d.getDay() === 0 || d.getDay() === 6;
      }
      if (currentFilter === 'urgent') return a.urgent || (a.maxQuota - a.enrolled <= 3);
      return true;
    });
    grid.innerHTML = '';
    filtered.forEach(a => grid.appendChild(createCard(a)));
  }

  function createCard(a) {
    const card = document.createElement('div');
    card.className = 'activity-card';

    const left = a.maxQuota - a.enrolled;
    const statusText = a.urgent ? '紧急招募' : (a.status === 'cool' ? '筹备中' : (left <= 3 ? '名额紧张' : '进行中'));
    const statusClass = a.urgent ? 'urgent' : a.status;

    card.innerHTML = `
      <div class="ac-status ${statusClass}">${statusText}</div>
      <div class="ac-category">${a.category}</div>
      <div class="ac-title">${a.title}</div>
      <div class="ac-location">📍 ${a.location}</div>
      <div class="ac-date">📅 ${a.date} · ${a.time}</div>
      <div class="ac-quota">
        <div class="ac-quota-text">已报名 <b>${a.enrolled}</b> / ${a.maxQuota} 人${a.urgent ? '' : (left > 0 ? ` · 剩 ${left}` : ' · 已满')}</div>
        <button class="ac-btn" ${left <= 0 ? 'disabled style="opacity:0.4;cursor:not-allowed;"' : ''}>扫码报名</button>
      </div>
    `;

    if (left > 0) {
      card.addEventListener('click', () => openQRModal(a));
      card.querySelector('.ac-btn').addEventListener('click', (e) => { e.stopPropagation(); openQRModal(a); });
    }

    return card;
  }

  activities.forEach(a => grid.appendChild(createCard(a)));
}

/* ============== QR 弹窗 ============== */
function openQRModal(activity) {
  const modal = document.getElementById('qr-modal');
  modal.classList.remove('hidden');
  document.getElementById('qr-act-name').textContent = activity.title;
  document.getElementById('qr-meta').innerHTML = `
    📍 ${activity.location}<br>
    📅 ${activity.date} · ${activity.time}<br>
    🏢 主办方：${activity.organizer}<br>
    <br>
    <span style="color:var(--accent)">二维码有效期至活动开始前</span>
  `;
  // 小程序参数二维码 —— 上线后替换为云函数 generate_qrcode 返回的真实图片
  // Mock 阶段直接把小程序路径编码成文字生成 QR
  const miniappPath = `pages/detail/index?id=${activity.id}`;
  drawQR(document.getElementById('qr-canvas'), miniappPath);

  document.body.style.overflow = 'hidden';
}

document.getElementById('qr-close').addEventListener('click', () => {
  document.getElementById('qr-modal').classList.add('hidden');
  document.body.style.overflow = '';
});
document.getElementById('qr-modal').querySelector('.modal-mask').addEventListener('click', () => {
  document.getElementById('qr-modal').classList.add('hidden');
  document.body.style.overflow = '';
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
  // 隐藏启动遮罩
  setTimeout(() => {
    const boot = document.getElementById('boot');
    boot.classList.add('done');
    setTimeout(() => boot.remove(), 700);
  }, 800);

  // 初始化地球
  const globe = createGlobe();

  // 加载活动数据
  const activities = await fetchActivities();

  // 渲染活动卡片
  renderActivities(activities);

  // 添加地球光点
  activities.forEach(a => globe.addActivityMarker(a));

  // 统计数据（Mock，上线后从云函数获取）
  animateNumber(document.getElementById('stat-volunteers'), 12847);
  animateNumber(document.getElementById('stat-hours'), 58321);
  animateNumber(document.getElementById('stat-projects'), 156);

  // 导航
  setupNav();

  toast('欢迎来到星火公益 · Charity World', 'good');
});
