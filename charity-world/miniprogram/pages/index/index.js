// pages/index/index.js
const app = getApp();

const LEVELS = [
  { name: '见习志愿者', min: 0 },
  { name: '一星志愿者', min: 10 },
  { name: '二星志愿者', min: 30 },
  { name: '三星志愿者', min: 60 },
  { name: '金牌志愿者', min: 100 }
];

const WEEK_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

function formatToday() {
  const now = new Date();
  const months = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  return `${months[now.getMonth()]}月${now.getDate()}日 · 星期${WEEK_NAMES[now.getDay()]}`;
}

function pad(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

// 生成从今天起的 7 天日期条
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
    activities: [],
    filtered: [],
    loading: true,
    loadError: '',
    todayText: formatToday(),
    weekDays: buildWeekDays(),
    dateFilter: '',
    mapCells: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    filters: [
      { key: 'all', label: '全部' },
      { key: 'weekend', label: '本周末' },
      { key: 'urgent', label: '紧急' }
    ],
    activeFilter: 'all',
    keyword: '',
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
    this.setData({ loading: true, loadError: '' });
    try {
      if (!app.globalData.cloudAvailable || !wx.cloud) {
        const error = new Error('当前环境不支持云开发');
        error.displayMessage = '云开发能力不可用，请使用支持云开发的微信环境';
        throw error;
      }

      const res = await wx.cloud.callFunction({
        name: 'http_activities',
        data: {}
      });
      const result = res.result;
      if (!result || result.code !== 200) {
        throw new Error((result && result.msg) || '活动接口返回异常');
      }

      const payload = result.data || {};
      const activityList = Array.isArray(payload.activities) ? payload.activities : [];
      const activities = activityList.map(item => {
        const enrolled = Number(item.enrolled) || 0;
        const maxQuota = Number(item.maxQuota) || 0;
        const left = Math.max(
          0,
          Number.isFinite(Number(item.left)) ? Number(item.left) : maxQuota - enrolled
        );
        let statusTag = 'tag-warm';
        let statusText = '进行中';

        if (left <= 0) {
          statusTag = 'tag-cool';
          statusText = '名额已满';
        } else if (item.urgent) {
          statusTag = 'tag-urgent';
          statusText = '紧急招募';
        } else if (left <= 3) {
          statusText = '名额紧张';
        }

        const dateParts = String(item.date || '').split('-');
        const monthText = dateParts.length >= 2 ? `${Number(dateParts[1])}月` : '待定';
        const dayText = dateParts.length >= 3 ? dateParts[2] : '--';
        const percent = maxQuota > 0 ? Math.min(100, Math.round((enrolled / maxQuota) * 100)) : 0;

        return { ...item, enrolled, maxQuota, left, statusTag, statusText, monthText, dayText, percent };
      });
      const stats = payload.stats || {};

      // 动态生成分类筛选：全部 + 活动分类 + 本周末 + 紧急
      const categories = [...new Set(activityList.map(item => item.category).filter(Boolean))];
      const filters = [
        { key: 'all', label: '全部' },
        ...categories.map(c => ({ key: `cat_${c}`, label: c })),
        { key: 'weekend', label: '本周末' },
        { key: 'urgent', label: '紧急' }
      ];

      // 覆盖城市：按 省-市 去重
      const citySet = new Set();
      activities.forEach(item => {
        const city = [item.province, item.city].filter(Boolean).join('-');
        if (city) citySet.add(city);
      });

      // 日期条高亮：标出今天起 7 天内有活动的日子
      const weekDays = buildWeekDays().map(day => ({
        ...day,
        has: activities.some(item => item.date === day.date)
      }));

      this.setData({
        activities,
        filters,
        weekDays,
        bannerStats: {
          activityCount: Number(stats.activityCount) || 0,
          registrationCount: Number(stats.registrationCount) || 0,
          remainingQuota: Number(stats.remainingQuota) || 0,
          cityCount: citySet.size
        }
      });
      this.applyFilter();
    } catch (err) {
      const loadError = err.displayMessage || '活动加载失败，请稍后重试';
      console.error('[Index] 加载活动失败:', err);
      this.setData({
        activities: [],
        filtered: [],
        weekDays: buildWeekDays(),
        bannerStats: {
          activityCount: 0,
          registrationCount: 0,
          remainingQuota: 0,
          cityCount: 0
        },
        loadError
      });
      wx.showToast({ title: loadError, icon: 'none' });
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
      console.error('[Index] 加载成长数据失败:', err);
    }
  },

  switchFilter(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ activeFilter: key });
    this.applyFilter();
  },

  // 点击日期条筛选当天活动，再次点击取消
  tapDay(e) {
    const date = e.currentTarget.dataset.date;
    this.setData({ dateFilter: this.data.dateFilter === date ? '' : date });
    this.applyFilter();
  },

  clearDateFilter() {
    this.setData({ dateFilter: '' });
    this.applyFilter();
  },

  onSearch(e) {
    this.setData({ keyword: e.detail.value || '' });
    this.applyFilter();
  },

  clearSearch() {
    this.setData({ keyword: '' });
    this.applyFilter();
  },

  applyFilter() {
    const { activities, activeFilter, keyword, dateFilter } = this.data;
    const text = String(keyword || '').trim().toLowerCase();
    const filtered = activities.filter(item => {
      if (dateFilter && item.date !== dateFilter) return false;
      if (text) {
        const haystack = [item.title, item.location, item.category, item.organizer]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (haystack.indexOf(text) < 0) return false;
      }
      if (activeFilter === 'all') return true;
      if (activeFilter === 'urgent') return item.urgent || item.left <= 3;
      if (activeFilter === 'weekend') {
        if (!item.date) return false;
        const date = new Date(String(item.date).replace(/-/g, '/'));
        if (Number.isNaN(date.getTime())) return false;
        return date.getDay() === 0 || date.getDay() === 6;
      }
      if (activeFilter.indexOf('cat_') === 0) {
        return item.category === activeFilter.slice(4);
      }
      return true;
    });
    this.setData({ filtered });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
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
