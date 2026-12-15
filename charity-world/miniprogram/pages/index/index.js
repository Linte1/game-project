// pages/index/index.js
const app = getApp();
const newsData = require('../../utils/news-data.js');

function formatToday() {
  const now = new Date();
  const months = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  return `${months[now.getMonth()]}月${now.getDate()}日 · 星期${'日一二三四五六'[now.getDay()]}`;
}

Page({
  data: {
    activities: [],
    filtered: [],
    loading: true,
    loadError: '',
    todayText: formatToday(),
    newsList: newsData.slice(0, 3).map(item => ({
      id: item.id,
      tag: item.tag,
      title: item.title,
      date: item.date,
      readTime: item.readTime
    })),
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
      remainingQuota: 0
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

      this.setData({
        activities,
        filters,
        bannerStats: {
          activityCount: Number(stats.activityCount) || 0,
          registrationCount: Number(stats.registrationCount) || 0,
          remainingQuota: Number(stats.remainingQuota) || 0
        }
      });
      this.applyFilter();
    } catch (err) {
      const loadError = err.displayMessage || '活动加载失败，请稍后重试';
      console.error('[Index] 加载活动失败:', err);
      this.setData({
        activities: [],
        filtered: [],
        bannerStats: {
          activityCount: 0,
          registrationCount: 0,
          remainingQuota: 0
        },
        loadError
      });
      wx.showToast({ title: loadError, icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  switchFilter(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ activeFilter: key });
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
    const { activities, activeFilter, keyword } = this.data;
    const text = String(keyword || '').trim().toLowerCase();
    const filtered = activities.filter(item => {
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

  goNews() {
    wx.navigateTo({ url: '/pages/news/news' });
  },

  goArticle(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/article/article?id=${id}` });
  },

  async onPullDownRefresh() {
    try {
      await this.loadActivities();
    } finally {
      wx.stopPullDownRefresh();
    }
  }
});
