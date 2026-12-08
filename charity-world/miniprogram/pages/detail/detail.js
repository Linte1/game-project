// pages/detail/detail.js
const app = getApp();

Page({
  data: {
    activity: null,
    enrolled: false,
    quotaLeft: 0,
    loading: true
  },

  onLoad(options) {
    const id = options.id;
    this.loadActivity(id);
  },

  async loadActivity(id) {
    this.setData({ loading: true });
    try {
      // TODO: 上线时调用云函数
      // const res = await wx.cloud.callFunction({ name: 'http_activities', data: { id } });
      // const activity = res.result.data;

      // Mock
      const activity = app.globalData.mockActivities.find(a => a.id === id);
      if (!activity) {
        wx.showToast({ title: '活动不存在', icon: 'none' });
        setTimeout(() => wx.navigateBack(), 1500);
        return;
      }

      // 检查报名状态（Mock：随机一个）
      const enrolled = Math.random() > 0.7;
      const quotaLeft = Math.max(0, activity.maxQuota - activity.enrolled);

      // 计算状态显示
      let statusTag = 'tag-warm', statusText = '进行中';
      if (activity.urgent) { statusTag = 'tag-urgent'; statusText = '紧急招募'; }
      else if (activity.status === 'cool') { statusTag = 'tag-cool'; statusText = '筹备中'; }
      else if (quotaLeft <= 3 && quotaLeft > 0) { statusTag = 'tag-warm'; statusText = '名额紧张'; }
      else if (quotaLeft <= 0) { statusTag = 'tag-cool'; statusText = '名额已满'; }

      this.setData({
        activity: { ...activity, statusTag, statusText },
        enrolled,
        quotaLeft
      });
    } catch (err) {
      console.error(err);
      wx.showToast({ title: '加载失败', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  async handleEnroll() {
    if (this.data.enrolled) {
      wx.showModal({
        title: '已报名',
        content: '您已报名此活动，是否查看我的报名记录？',
        confirmText: '查看记录',
        success: res => { if (res.confirm) { wx.switchTab({ url: '/pages/mine/mine' }); } }
      });
      return;
    }
    if (this.data.quotaLeft <= 0) {
      wx.showToast({ title: '名额已满', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '提交报名中...', mask: true });
    try {
      // TODO: 上线时调用云函数 register_activity
      // const res = await wx.cloud.callFunction({
      //   name: 'register_activity',
      //   data: { activityId: this.data.activity.id }
      // });
      // if (res.result.code !== 200) throw new Error(res.result.msg);

      await new Promise(r => setTimeout(r, 800)); // Mock 延迟
      wx.hideLoading();

      this.setData({
        enrolled: true,
        quotaLeft: this.data.quotaLeft - 1,
        'activity.enrolled': this.data.activity.enrolled + 1
      });

      wx.showToast({ title: '报名成功！', icon: 'success' });

      // 分享提示
      wx.showModal({
        title: '报名成功 🎉',
        content: `「${this.data.activity.title}」\n${this.data.activity.date} · ${this.data.activity.time}\n\n我们将通过微信消息推送活动提醒。`,
        showCancel: false,
        confirmText: '好的'
      });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '报名失败', icon: 'none' });
    }
  },

  openLocation() {
    // Mock 坐标，上线后从活动数据获取
    wx.openLocation({
      latitude: 40.008,
      longitude: 116.3974,
      name: this.data.activity.location,
      scale: 15
    });
  },

  makeCall() {
    wx.makePhoneCall({ phoneNumber: '4001234567', fail: () => {} });
  },

  onShareAppMessage() {
    const a = this.data.activity;
    return {
      title: `【星火公益】${a.title} —— 加入我们，让善意可及`,
      path: `/pages/detail/detail?id=${a.id}`
    };
  },

  onShareTimeline() {
    const a = this.data.activity;
    return { title: `星火公益 · ${a.title}`, query: `id=${a.id}` };
  }
});
