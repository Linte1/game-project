// pages/home/home.js
const app = getApp();

const LEVELS = [
  { name: '见习志愿者', min: 0 },
  { name: '一星志愿者', min: 10 },
  { name: '二星志愿者', min: 30 },
  { name: '三星志愿者', min: 60 },
  { name: '金牌志愿者', min: 100 }
];

const WEEK_NAMES = ['日', '一', '二', '三', '四', '五', '六'];
const DAY_LIMIT = 4;

function pad(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatToday() {
  const now = new Date();
  const months = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  return `${months[now.getMonth()]}月${now.getDate()}日 · 星期${WEEK_NAMES[now.getDay()]}`;
}

function formatDayLabel(dateText) {
  const parts = String(dateText || '').split('-');
  if (parts.length < 3) return '';
  const date = new Date(`${parts[0]}/${parts[1]}/${parts[2]}`);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const isToday = date.toDateString() === today.toDateString();
  return `${isToday ? '今天' : `周${WEEK_NAMES[date.getDay()]}`} · ${Number(parts[1])}月${Number(parts[2])}日`;
}

// 从今天起的 7 天
function buildWeekDays() {
  const days = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(today.getTime() + i * 86400000);
    days.push({
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      weekday: i === 0 ? '今天' : `周${WEEK_NAMES[d.getDay()]}`,
      day: d.getDate(),
      has: false
    });
  }
  return days;
}

function calcHours(timeText) {
  const match = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(String(timeText || ''));
  if (!match) return 2;
  const minutes = (Number(match[3]) * 60 + Number(match[4])) - (Number(match[1]) * 60 + Number(match[2]));
  if (!Number.isFinite(minutes) || minutes <= 0) return 2;
  return Math.round((minutes / 60) * 10) / 10;
}

function buildGrowth(hours) {
  let current = LEVELS[0];
  let next = null;
  LEVELS.forEach((level, index) => {
    if (hours >= level.min) {
      current = level;
      next = LEVELS[index + 1] || null;
    }
  });
  const span = next ? next.min - current.min : 0;
  const done = next ? hours - current.min : 0;
  return {
    logged: true,
    hours: Math.round(hours * 10) / 10,
    levelName: current.name,
    nextName: next ? next.name : '',
    toNext: next ? Math.round((next.min - hours) * 10) / 10 : 0,
    progress: next ? Math.max(0, Math.min(100, Math.round((done / span) * 100))) : 100
  };
}

Page({
  data: {
    todayText: formatToday(),
    weekDays: buildWeekDays(),
    selectedDate: buildWeekDays()[0].date,
    selectedLabel: formatDayLabel(buildWeekDays()[0].date),
    dayActivities: [],
    dayTotal: 0,
    dayMore: 0,
    mapCells: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    loading: true,
    bannerStats: {
      activityCount: 0,
      registrationCount: 0,
      remainingQuota: 0,
      cityCount: 0
    },
    growth: {
      logged: false,
      hours: 0,
      levelName: LEVELS[0].name,
      nextName: LEVELS[1].name,
      toNext: LEVELS[1].min,
      progress: 0
    }
  },

  onLoad() {
    this.loadActivities();
    this.loadGrowth();
  },

  onShow() {
    if (!this.data.loading) {
      this.loadActivities();
      this.loadGrowth();
    }
  },

  async loadActivities() {
    this.setData({ loading: true });
    try {
      if (!app.globalData.cloudAvailable || !wx.cloud) {
        throw new Error('云开发能力不可用');
      }

      const res = await wx.cloud.callFunction({ name: 'http_activities', data: {} });
      const result = res.result;
      if (!result || result.code !== 200) {
        throw new Error((result && result.msg) || '活动接口返回异常');
      }

      const payload = result.data || {};
      const list = Array.isArray(payload.activities) ? payload.activities : [];
      const activities = list.map(item => {
        const enrolled = Number(item.enrolled) || 0;
        const maxQuota = Number(item.maxQuota) || 0;
        return {
          id: item.id,
          title: item.title,
          category: item.category,
          date: item.date,
          time: item.time,
          location: item.location,
          province: item.province,
          city: item.city,
          enrolled,
          maxQuota,
          left: Math.max(
            0,
            Number.isFinite(Number(item.left)) ? Number(item.left) : maxQuota - enrolled
          )
        };
      });
      this.activities = activities;

      const stats = payload.stats || {};
      const citySet = new Set();
      activities.forEach(item => {
        const city = [item.province, item.city].filter(Boolean).join('-');
        if (city) citySet.add(city);
      });

      const weekDays = buildWeekDays().map(day => ({
        ...day,
        has: activities.some(item => item.date === day.date)
      }));

      this.setData({
        weekDays,
        bannerStats: {
          activityCount: Number(stats.activityCount) || 0,
          registrationCount: Number(stats.registrationCount) || 0,
          remainingQuota: Number(stats.remainingQuota) || 0,
          cityCount: citySet.size
        }
      });
      this.applyDay(this.data.selectedDate);
    } catch (err) {
      console.error('[Home] 加载活动失败:', err);
      this.activities = [];
      this.setData({
        weekDays: buildWeekDays(),
        dayActivities: [],
        dayTotal: 0,
        dayMore: 0,
        bannerStats: {
          activityCount: 0,
          registrationCount: 0,
          remainingQuota: 0,
          cityCount: 0
        }
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  // 首页成长条：登录态静默加载，失败不影响主流程
  async loadGrowth() {
    if (!app.globalData.cloudAvailable || !wx.cloud) return;
    try {
      const res = await wx.cloud.callFunction({ name: 'my_registrations', data: {} });
      const result = res.result;
      if (!result || result.code !== 200) return;

      const payload = result.data || {};
      if (!payload.userInfo) {
        this.setData({
          growth: {
            logged: false,
            hours: 0,
            levelName: LEVELS[0].name,
            nextName: LEVELS[1].name,
            toNext: LEVELS[1].min,
            progress: 0
          }
        });
        return;
      }

      const registrations = Array.isArray(payload.registrations) ? payload.registrations : [];
      const hours = registrations.reduce((sum, item) => {
        return item.status === 'checked_in' ? sum + calcHours(item.time) : sum;
      }, 0);
      this.setData({ growth: buildGrowth(hours) });
    } catch (err) {
      console.error('[Home] 加载成长数据失败:', err);
    }
  },

  tapDay(e) {
    this.applyDay(e.currentTarget.dataset.date);
  },

  applyDay(date) {
    const activities = this.activities || [];
    const matched = activities.filter(item => item.date === date);
    this.setData({
      selectedDate: date,
      selectedLabel: formatDayLabel(date),
      dayActivities: matched.slice(0, DAY_LIMIT),
      dayTotal: matched.length,
      dayMore: Math.max(0, matched.length - DAY_LIMIT)
    });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  goActivities() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  goMine() {
    wx.switchTab({ url: '/pages/mine/mine' });
  },

  // 官网无备案，只能复制链接在浏览器打开
  goWebsite() {
    wx.setClipboardData({
      data: 'https://linte1.github.io/game-project/charity-world/website/',
      success: () => wx.showToast({ title: '官网链接已复制', icon: 'none' })
    });
  },

  async onPullDownRefresh() {
    try {
      await this.loadActivities();
      await this.loadGrowth();
    } finally {
      wx.stopPullDownRefresh();
    }
  }
});
