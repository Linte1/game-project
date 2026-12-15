// pages/detail/detail.js
const app = getApp();

const CATEGORY_GLYPH = {
  环保: '🌿',
  敬老: '🧡',
  助老: '🧡',
  助学: '📚',
  助残: '🤝',
  社区服务: '🏘️',
  义诊: '🩺',
  文化: '🎭'
};

Page({
  data: {
    activity: null,
    myRegistration: null,
    enrolled: false,
    quotaLeft: 0,
    needLogin: false,
    enrollText: '',
    loading: true,
    loadError: '',
    submitting: false
  },

  onLoad(options) {
    wx.showShareMenu({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline']
    });

    const id = options && options.id;
    this.activityId = id;
    if (!id) {
      const loadError = '活动不存在或已下线';
      this.setData({ loading: false, loadError });
      wx.showToast({ title: loadError, icon: 'none' });
      return;
    }
    this.loadActivity(id);
  },

  onShow() {
    if (this.activityId && this.data.activity && !this.data.loading && !this.data.submitting) {
      this.loadActivity(this.activityId);
    }
  },

  async loadActivity(id) {
    const activityId = id || this.activityId;
    if (!activityId) return;

    this.setData({ loading: true, loadError: '' });
    try {
      if (!app.globalData.cloudAvailable || !wx.cloud) {
        const error = new Error('当前环境不支持云开发');
        error.displayMessage = '云开发能力不可用，请使用支持云开发的微信环境';
        throw error;
      }

      const res = await wx.cloud.callFunction({
        name: 'http_activities',
        data: { id: activityId }
      });
      const result = res.result;
      if (!result || result.code !== 200) {
        const notFound = result && result.code === 404;
        const error = new Error((result && result.msg) || '活动详情接口返回异常');
        error.displayMessage = notFound ? '活动不存在或已下线' : '活动加载失败，请稍后重试';
        throw error;
      }

      const payload = result.data || {};
      const activity = payload.activity;
      if (!activity) {
        const error = new Error('活动不存在');
        error.displayMessage = '活动不存在或已下线';
        throw error;
      }

      const myRegistration = payload.myRegistration || null;
      const userInfo = payload.userInfo || null;
      app.globalData.userInfo = userInfo;
      const needLogin = !userInfo;
      const enrolled = !!myRegistration && (
        myRegistration.status === 'registered' || myRegistration.status === 'checked_in'
      );
      const enrolledCount = Number(activity.enrolled) || 0;
      const maxQuota = Number(activity.maxQuota) || 0;
      const quotaLeft = Math.max(
        0,
        Number.isFinite(Number(activity.left)) ? Number(activity.left) : maxQuota - enrolledCount
      );
      let statusTag = 'tag-warm';
      let statusText = '进行中';

      if (quotaLeft <= 0) {
        statusTag = 'tag-cool';
        statusText = '名额已满';
      } else if (activity.urgent) {
        statusTag = 'tag-urgent';
        statusText = '紧急招募';
      } else if (quotaLeft <= 3) {
        statusText = '名额紧张';
      }

      this.setData({
        activity: {
          ...activity,
          enrolled: enrolledCount,
          maxQuota,
          left: quotaLeft,
          percent: maxQuota > 0 ? Math.min(100, Math.round((enrolledCount / maxQuota) * 100)) : 0,
          glyph: CATEGORY_GLYPH[activity.category] || '🌱',
          statusTag,
          statusText
        },
        myRegistration,
        enrolled,
        quotaLeft,
        needLogin,
        enrollText: needLogin ? '登录后报名' : `立即报名 · 剩 ${quotaLeft} 位`
      });
    } catch (err) {
      const loadError = err.displayMessage || '活动加载失败，请稍后重试';
      console.error('[Detail] 加载活动失败:', err);
      this.setData({
        activity: null,
        myRegistration: null,
        enrolled: false,
        quotaLeft: 0,
        loadError
      });
      wx.showToast({ title: loadError, icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  retryLoad() {
    this.loadActivity(this.activityId);
  },

  async handleEnroll() {
    if (this.data.submitting) return;

    const activity = this.data.activity;
    if (!activity) {
      wx.showToast({ title: this.data.loadError || '活动尚未加载', icon: 'none' });
      return;
    }

    if (!app.globalData.userInfo) {
      wx.showModal({
        title: '请先登录',
        content: '报名需要先设置头像昵称，是否前往「我的」登录？',
        confirmText: '去登录',
        cancelText: '取消',
        success: res => {
          if (res.confirm) {
            wx.switchTab({ url: '/pages/mine/mine' });
          }
        }
      });
      return;
    }

    if (this.data.enrolled) {
      const checkedIn = this.data.myRegistration && this.data.myRegistration.status === 'checked_in';
      wx.showModal({
        title: checkedIn ? '已签到' : '已报名',
        content: checkedIn ? '你已签到此活动，是否查看我的报名记录？' : '你已报名此活动，是否查看我的报名记录？',
        confirmText: '查看记录',
        success: res => {
          if (res.confirm) {
            wx.switchTab({ url: '/pages/mine/mine' });
          }
        }
      });
      return;
    }

    if (!app.globalData.cloudAvailable || !wx.cloud) {
      wx.showToast({ title: '云开发能力不可用，请使用支持云开发的微信环境', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    try {
      if (this.data.quotaLeft <= 0) {
        await this.loadActivity(activity.id);
        wx.showToast({ title: '名额已满', icon: 'none' });
        return;
      }

      const res = await wx.cloud.callFunction({
        name: 'register_activity',
        data: { activityId: activity.id }
      });
      const result = res.result || {};
      const message = result.msg || '';

      if (result.code === 200) {
        await this.loadActivity(activity.id);
        wx.showModal({
          title: '报名成功',
          content: '报名记录已保存，是否前往「我的」查看？',
          confirmText: '查看我的报名',
          cancelText: '继续浏览',
          success: res => {
            if (res.confirm) {
              wx.switchTab({ url: '/pages/mine/mine' });
            }
          }
        });
        return;
      }

      const isFull = /满员|名额已满|名额不足/.test(message);
      if (result.code === 401) {
        await this.loadActivity(activity.id);
        wx.showModal({
          title: '请先登录',
          content: message || '报名前请先在「我的」设置头像昵称',
          confirmText: '去登录',
          cancelText: '稍后',
          success: modalRes => {
            if (modalRes.confirm) {
              wx.switchTab({ url: '/pages/mine/mine' });
            }
          }
        });
        return;
      }
      if (result.code === 409 || isFull) {
        await this.loadActivity(activity.id);
        wx.showToast({
          title: message || (isFull ? '名额已满' : '报名状态已更新，请查看当前状态'),
          icon: 'none'
        });
        return;
      }

      throw new Error(message || '报名失败，请稍后重试');
    } catch (err) {
      console.error('[Detail] 报名失败:', err);
      wx.showToast({ title: err.message || '报名失败，请稍后重试', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  openLocation() {
    const activity = this.data.activity;
    const hasCoordinates = activity &&
      typeof activity.lat === 'number' && Number.isFinite(activity.lat) &&
      typeof activity.lng === 'number' && Number.isFinite(activity.lng);

    if (!hasCoordinates) {
      wx.showToast({ title: '未提供地图坐标', icon: 'none' });
      return;
    }

    wx.openLocation({
      latitude: activity.lat,
      longitude: activity.lng,
      name: activity.location || activity.title || '活动地点',
      address: activity.location || '',
      scale: 15
    });
  },

  makeCall() {
    const activity = this.data.activity;
    const phone = activity && activity.phone ? String(activity.phone).trim() : '';
    if (!phone) {
      wx.showToast({ title: '未提供联系电话', icon: 'none' });
      return;
    }
    wx.makePhoneCall({ phoneNumber: phone, fail: () => {} });
  },

  onShareAppMessage() {
    const activity = this.data.activity;
    if (!activity) {
      return {
        title: '星心汇 · 发现公益活动',
        path: '/pages/index/index'
      };
    }
    return {
      title: `【星心汇】${activity.title} —— 加入我们，让善意可及`,
      path: `/pages/detail/detail?id=${activity.id}`
    };
  },

  onShareTimeline() {
    const activity = this.data.activity;
    if (!activity) {
      return { title: '星心汇 · 发现公益活动' };
    }
    return {
      title: `星心汇 · ${activity.title}`,
      query: `id=${activity.id}`
    };
  }
});
