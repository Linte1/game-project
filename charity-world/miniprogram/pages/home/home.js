// pages/home/home.js
const app = getApp();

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
    }
  },

  onLoad() {
    this.loadActivities();
  },

  onShow() {
    if (!this.data.loading) {
      this.loadActivities();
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
    } finally {
      wx.stopPullDownRefresh();
    }
  }
});
