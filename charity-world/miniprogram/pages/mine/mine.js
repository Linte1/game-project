// pages/mine/mine.js
const app = getApp();

Page({
  data: {
    userInfo: null,
    openid: null,
    stats: {
      totalActivities: 0,
      completedActivities: 0,
      volunteerHours: 0,
      contribution: 0
    },
    registrations: [],
    loading: true
  },

  onLoad() {
    this.loadMyData();
  },

  onShow() {
    if (!this.data.loading) this.loadMyData();
  },

  async loadMyData() {
    this.setData({ loading: true });
    try {
      // TODO: 上线时从云数据库查询
      // const db = wx.cloud.database();
      // const res = await db.collection('registrations').where({ openid: app.globalData.openid }).get();

      // Mock 数据
      const openid = app.globalData.openid || 'mock_openid_xxx';
      const mockRegs = [
        {
          id: 'reg_001',
          activityId: 'act_001',
          activityTitle: '城市公园垃圾清理',
          date: '2026-12-14',
          time: '09:00 - 12:00',
          location: '北京市朝阳区奥森公园',
          status: 'registered', // registered | checked_in | completed | cancelled
          hours: 0
        },
        {
          id: 'reg_002',
          activityId: 'act_004',
          activityTitle: '流浪动物救助行动',
          date: '2026-12-15',
          time: '10:00 - 16:00',
          location: '广州市天河区救助基地',
          status: 'completed',
          hours: 6
        }
      ];

      const completed = mockRegs.filter(r => r.status === 'completed');

      this.setData({
        openid,
        userInfo: app.globalData.userInfo,
        registrations: mockRegs,
        stats: {
          totalActivities: mockRegs.length,
          completedActivities: completed.length,
          volunteerHours: completed.reduce((s, r) => s + (r.hours || 0), 0),
          contribution: completed.length * 100 + completed.reduce((s, r) => s + (r.hours || 0) * 50, 0)
        }
      });
    } catch (err) {
      console.error(err);
    } finally {
      this.setData({ loading: false });
    }
  },

  async handleLogin() {
    try {
      const profile = await wx.getUserProfile({ desc: '用于完善志愿者档案' });
      app.globalData.userInfo = profile.userInfo;
      this.setData({ userInfo: profile.userInfo });
      wx.showToast({ title: '登录成功', icon: 'success' });
    } catch (err) { /* 用户取消 */ }
  },

  goActivity(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  checkIn(e) {
    const regId = e.currentTarget.dataset.id;
    wx.showModal({
      title: '现场签到',
      content: '请确认已到达活动现场，需要使用 LBS 位置校验。',
      success: async res => {
        if (!res.confirm) return;
        try {
          wx.showLoading({ title: '签到中...', mask: true });
          // TODO: 调用 checkin_activity 云函数校验 LBS
          // await wx.cloud.callFunction({ name: 'checkin_activity', data: { registrationId: regId } });
          await new Promise(r => setTimeout(r, 600));
          wx.hideLoading();

          const updated = this.data.registrations.map(r =>
            r.id === regId ? { ...r, status: 'checked_in' } : r
          );
          this.setData({ registrations: updated });
          wx.showToast({ title: '签到成功！', icon: 'success' });
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: err.message || '签到失败', icon: 'none' });
        }
      }
    });
  },

  cancelReg(e) {
    const regId = e.currentTarget.dataset.id;
    wx.showModal({
      title: '取消报名',
      content: '取消后名额将释放给其他志愿者，确定取消吗？',
      confirmColor: '#ef476f',
      success: res => {
        if (!res.confirm) return;
        const updated = this.data.registrations.filter(r => r.id !== regId);
        this.setData({ registrations: updated });
        wx.showToast({ title: '已取消报名', icon: 'none' });
      }
    });
  },

  goWebsite() {
    // 小程序内打开网站需要用 web-view（需配置业务域名）
    // 这里直接复制链接
    wx.setClipboardData({
      data: 'https://linte1.github.io/game-project/charity-world/',
      success: () => wx.showToast({ title: '链接已复制', icon: 'none' })
    });
  },

  contactOrg() {
    wx.makePhoneCall({ phoneNumber: '4001234567', fail: () => {} });
  },

  openSettings() {
    wx.openSetting({ fail: () => {} });
  }
});
