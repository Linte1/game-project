// pages/index/index.js
const app = getApp();

Page({
  data: {
    activities: [],
    filtered: [],
    loading: true,
    filters: [
      { key: 'all', label: '全部' },
      { key: 'weekend', label: '本周末' },
      { key: 'urgent', label: '紧急' }
    ],
    activeFilter: 'all',
    location: null,
    bannerStats: { volunteers: '12,847', hours: '58,321', projects: '156' }
  },

  onLoad() {
    this.loadActivities();
  },

  onShow() {
    // 每次显示刷新数据
    if (!this.data.loading) {
      this.loadActivities();
    }
    this.tryGetLocation();
  },

  async loadActivities() {
    this.setData({ loading: true });
    try {
      // TODO: 上线时调用云函数
      // const res = await wx.cloud.callFunction({ name: 'http_activities' });
      // const activities = res.result.data;

      // Mock 阶段
      const activities = app.globalData.mockActivities.map(a => {
        const left = a.maxQuota - a.enrolled;
        let statusTag = 'tag-warm';
        let statusText = '进行中';
        if (a.urgent) { statusTag = 'tag-urgent'; statusText = '紧急招募'; }
        else if (a.status === 'cool') { statusTag = 'tag-cool'; statusText = '筹备中'; }
        else if (left <= 3) { statusTag = 'tag-warm'; statusText = '名额紧张'; }
        return { ...a, left, statusTag, statusText };
      });

      this.setData({ activities });
      this.applyFilter();
    } catch (err) {
      console.error('加载活动失败:', err);
      wx.showToast({ title: '加载失败，请重试', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  tryGetLocation() {
    wx.getLocation({
      type: 'gcj02',
      success: res => {
        this.setData({ location: `${res.latitude.toFixed(2)}, ${res.longitude.toFixed(2)}` });
      },
      fail: () => { /* 用户拒绝也没关系 */ }
    });
  },

  switchFilter(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ activeFilter: key });
    this.applyFilter();
  },

  applyFilter() {
    const { activities, activeFilter } = this.data;
    const filtered = activities.filter(a => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'urgent') return a.urgent || (a.maxQuota - a.enrolled <= 3);
      if (activeFilter === 'weekend') {
        const d = new Date(a.date);
        return d.getDay() === 0 || d.getDay() === 6;
      }
      return true;
    });
    this.setData({ filtered });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  onPullDownRefresh() {
    this.loadActivities().then(() => wx.stopPullDownRefresh());
  }
});
