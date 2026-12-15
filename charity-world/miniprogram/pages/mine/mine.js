// pages/mine/mine.js
const app = getApp();

function normalizeStats(stats) {
  const value = stats || {};
  return {
    totalRecords: Number(value.totalRecords) || 0,
    activeCount: Number(value.activeCount) || 0,
    checkedInCount: Number(value.checkedInCount) || 0,
    cancelledCount: Number(value.cancelledCount) || 0
  };
}

const LEVELS = [
  { name: '见习志愿者', min: 0 },
  { name: '一星志愿者', min: 10 },
  { name: '二星志愿者', min: 30 },
  { name: '三星志愿者', min: 60 },
  { name: '金牌志愿者', min: 100 }
];

function calcHours(timeText) {
  const match = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(String(timeText || ''));
  if (!match) return 2;
  const minutes = (Number(match[3]) * 60 + Number(match[4])) - (Number(match[1]) * 60 + Number(match[2]));
  if (!Number.isFinite(minutes) || minutes <= 0) return 2;
  return Math.round((minutes / 60) * 10) / 10;
}

function buildLevel(hours) {
  let current = LEVELS[0];
  let next = null;
  LEVELS.forEach((level, index) => {
    if (hours >= level.min) {
      current = level;
      next = LEVELS[index + 1] || null;
    }
  });
  const span = next ? next.min - current.min : 0;
  return {
    levelName: current.name,
    nextName: next ? next.name : '',
    toNext: next ? Math.round((next.min - hours) * 10) / 10 : 0,
    progress: next
      ? Math.max(0, Math.min(100, Math.round(((hours - current.min) / span) * 100)))
      : 100
  };
}

// 未登录/加载失败时的成长信息
const EMPTY_GROWTH = {
  hours: 0,
  ...buildLevel(0)
};

Page({
  data: {
    userInfo: null,
    formAvatar: '',
    formNickName: '',
    formCity: '',
    showProfileModal: false,
    savingProfile: false,
    stats: normalizeStats(),
    registrations: [],
    footprints: [],
    needLogin: false,
    ...EMPTY_GROWTH,
    loading: true,
    loadError: '',
    submitting: false
  },

  onLoad() {
    this.loadMyData();
  },

  onShow() {
    if (!this.data.loading && !this.data.submitting) {
      this.loadMyData();
    }
  },

  async loadMyData() {
    this.setData({
      loading: true,
      loadError: '',
      userInfo: app.globalData.userInfo
    });

    try {
      if (!app.globalData.cloudAvailable || !wx.cloud) {
        const error = new Error('当前环境不支持云开发');
        error.displayMessage = '云开发能力不可用，请使用支持云开发的微信环境';
        throw error;
      }

      const res = await wx.cloud.callFunction({
        name: 'my_registrations',
        data: {}
      });
      const result = res.result;
      if (!result || result.code !== 200) {
        throw new Error((result && result.msg) || '报名记录接口返回异常');
      }

      const payload = result.data || {};
      const userInfo = payload.userInfo || null;
      app.globalData.userInfo = userInfo;
      const registrations = Array.isArray(payload.registrations) ? payload.registrations : [];

      // 未设置资料时不展示个人记录：记录仍绑定在微信账号上，登录后自动恢复
      if (!userInfo) {
        this.setData({
          userInfo: null,
          needLogin: true,
          registrations: [],
          footprints: [],
          stats: normalizeStats(),
          ...EMPTY_GROWTH,
          formAvatar: '',
          formNickName: '',
          formCity: ''
        });
        return true;
      }

      const hours = registrations.reduce((sum, item) => {
        return item.status === 'checked_in' ? sum + calcHours(item.time) : sum;
      }, 0);
      const footprints = registrations
        .slice()
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, 3)
        .map(item => ({
          id: item.id,
          activityTitle: item.activityTitle,
          date: item.date || '',
          statusText: item.status === 'checked_in'
            ? '已签到'
            : (item.status === 'cancelled' ? '已取消' : '已报名'),
          statusClass: item.status === 'checked_in'
            ? 'ok'
            : (item.status === 'cancelled' ? 'off' : 'wait')
        }));
      this.setData({
        registrations,
        footprints,
        needLogin: false,
        stats: normalizeStats(payload.stats),
        hours: Math.round(hours * 10) / 10,
        ...buildLevel(hours),
        userInfo,
        formAvatar: userInfo ? (userInfo.avatarUrl || '') : '',
        formNickName: userInfo ? (userInfo.nickName || '') : '',
        formCity: userInfo ? (userInfo.city || '') : ''
      });
      return true;
    } catch (err) {
      const loadError = err.displayMessage || '报名记录加载失败，请稍后重试';
      console.error('[Mine] 加载报名记录失败:', err);
      this.setData({
        registrations: [],
        footprints: [],
        stats: normalizeStats(),
        ...EMPTY_GROWTH,
        loadError
      });
      wx.showToast({ title: loadError, icon: 'none' });
      return false;
    } finally {
      this.setData({ loading: false });
    }
  },

  openProfileModal() {
    const { userInfo } = this.data;
    this.setData({
      showProfileModal: true,
      formAvatar: userInfo ? (userInfo.avatarUrl || '') : '',
      formNickName: userInfo ? (userInfo.nickName || '') : '',
      formCity: userInfo ? (userInfo.city || '') : ''
    });
  },

  closeProfileModal() {
    this.setData({ showProfileModal: false });
  },

  noop() {},

  onChooseAvatar(e) {
    const { avatarUrl } = e.detail || {};
    if (avatarUrl) {
      this.setData({ formAvatar: avatarUrl });
    }
  },

  onNickNameInput(e) {
    this.setData({ formNickName: e.detail.value || '' });
  },

  onNickNameBlur(e) {
    // type="nickname" 的输入框在 blur 时会回填微信昵称
    const value = e.detail.value || '';
    if (value) {
      this.setData({ formNickName: value });
    }
  },

  // 地区选择器只取城市，省份作为兜底
  onCityChange(e) {
    const value = e.detail.value || [];
    this.setData({ formCity: value[1] || value[0] || '' });
  },

  async saveProfile() {
    if (this.data.savingProfile) return;

    const { userInfo } = this.data;
    const nickName = (this.data.formNickName || '').trim();
    const city = (this.data.formCity || '').trim();
    let avatarUrl = this.data.formAvatar || '';

    if (!nickName && !avatarUrl) {
      wx.showToast({ title: '请先设置头像或昵称', icon: 'none' });
      return;
    }

    if (!app.globalData.cloudAvailable || !wx.cloud) {
      wx.showToast({ title: '云开发能力不可用', icon: 'none' });
      return;
    }

    this.setData({ savingProfile: true });
    try {
      // chooseAvatar 返回的是临时路径，需上传云存储才能永久保存
      if (avatarUrl && avatarUrl.indexOf('cloud://') !== 0 && avatarUrl.indexOf('http') !== 0) {
        const cloudPath = `avatars/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
        const uploadRes = await wx.cloud.uploadFile({
          cloudPath,
          filePath: avatarUrl
        });
        avatarUrl = uploadRes.fileID;
      }

      const res = await wx.cloud.callFunction({
        name: 'save_user_profile',
        data: { nickName, avatarUrl, city }
      });
      const result = res.result || {};
      if (result.code !== 200) {
        throw new Error(result.msg || '资料保存失败');
      }

      const saved = result.data || { nickName, avatarUrl, city };
      app.globalData.userInfo = saved;
      this.setData({
        userInfo: saved,
        showProfileModal: false
      });
      wx.showToast({ title: userInfo ? '资料已更新' : '登录成功', icon: 'success' });
    } catch (err) {
      console.error('[Mine] 保存资料失败:', err);
      wx.showToast({ title: err.message || '资料保存失败', icon: 'none' });
    } finally {
      this.setData({ savingProfile: false });
    }
  },

  goActivity(e) {
    const { id, available } = e.currentTarget.dataset;
    if (available === false) {
      wx.showToast({ title: '活动不可用', icon: 'none' });
      return;
    }
    if (!id) return;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  checkIn(e) {
    if (this.data.submitting) return;

    if (!app.globalData.userInfo) {
      wx.showModal({
        title: '请先登录',
        content: '签到需要先登录，是否前往设置资料？',
        confirmText: '去登录',
        success: res => { if (res.confirm) this.openProfileModal(); }
      });
      return;
    }

    const registrationId = e.currentTarget.dataset.id;
    const registration = this.data.registrations.find(item => item.id === registrationId);
    if (!registration || registration.status !== 'registered') {
      wx.showToast({ title: '当前记录不可签到', icon: 'none' });
      return;
    }
    if (registration.activityAvailable === false) {
      wx.showToast({ title: '活动不可用', icon: 'none' });
      return;
    }
    if (!app.globalData.cloudAvailable || !wx.cloud) {
      wx.showToast({ title: '云开发能力不可用，请使用支持云开发的微信环境', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '现场签到',
      editable: true,
      placeholderText: '请输入组织者提供的 6 位签到码',
      content: '',
      confirmText: '确认签到',
      success: async res => {
        if (!res.confirm || this.data.submitting) return;
        const code = String(res.content || '').trim();
        if (!code) {
          wx.showToast({ title: '请输入签到码', icon: 'none' });
          return;
        }

        this.setData({ submitting: true });
        try {
          const response = await wx.cloud.callFunction({
            name: 'checkin_activity',
            data: { registrationId, code }
          });
          const result = response.result || {};
          if (result.code !== 200) {
            throw new Error(result.msg || '签到失败，请稍后重试');
          }

          const refreshed = await this.loadMyData();
          if (refreshed) {
            wx.showToast({ title: '签到成功', icon: 'success' });
          }
        } catch (err) {
          console.error('[Mine] 签到失败:', err);
          wx.showToast({ title: err.message || '签到失败，请稍后重试', icon: 'none' });
        } finally {
          this.setData({ submitting: false });
        }
      }
    });
  },

  cancelReg(e) {
    if (this.data.submitting) return;

    if (!app.globalData.userInfo) {
      wx.showModal({
        title: '请先登录',
        content: '取消报名需要先登录，是否前往设置资料？',
        confirmText: '去登录',
        success: res => { if (res.confirm) this.openProfileModal(); }
      });
      return;
    }

    const registrationId = e.currentTarget.dataset.id;
    const registration = this.data.registrations.find(item => item.id === registrationId);
    if (!registration || registration.status !== 'registered') {
      wx.showToast({ title: '当前记录不可取消', icon: 'none' });
      return;
    }
    if (!app.globalData.cloudAvailable || !wx.cloud) {
      wx.showToast({ title: '云开发能力不可用，请使用支持云开发的微信环境', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '取消报名',
      content: '取消后名额将释放给其他志愿者，确定取消吗？',
      confirmColor: '#C0554F',
      success: async res => {
        if (!res.confirm || this.data.submitting) return;

        this.setData({ submitting: true });
        try {
          const response = await wx.cloud.callFunction({
            name: 'cancel_registration',
            data: { registrationId }
          });
          const result = response.result || {};
          if (result.code !== 200) {
            throw new Error(result.msg || '取消失败，请稍后重试');
          }

          const refreshed = await this.loadMyData();
          if (refreshed) {
            wx.showToast({ title: '已取消报名', icon: 'none' });
          }
        } catch (err) {
          console.error('[Mine] 取消报名失败:', err);
          wx.showToast({ title: err.message || '取消失败，请稍后重试', icon: 'none' });
        } finally {
          this.setData({ submitting: false });
        }
      }
    });
  },

  goWebsite() {
    wx.setClipboardData({
      data: 'https://linte1.github.io/game-project/charity-world/website/',
      success: () => wx.showToast({ title: '链接已复制', icon: 'none' })
    });
  },

  goTodo() {
    wx.switchTab({ url: '/pages/todo/todo' });
  },

  goVerify() {
    wx.navigateTo({ url: '/pages/verify/verify' });
  },

  openSettings() {
    wx.openSetting({ fail: () => {} });
  },

  async logout() {
    const res = await wx.showModal({
      title: '退出登录',
      content: '确定要退出登录吗？云端头像昵称将被清除，下次需重新设置。',
      confirmColor: '#C0554F'
    });
    if (!res.confirm) return;

    try {
      if (app.globalData.cloudAvailable && wx.cloud) {
        await wx.cloud.callFunction({ name: 'delete_user_profile' });
      }
    } catch (err) {
      console.error('[Mine] 删除云端资料失败:', err);
    }

    app.globalData.userInfo = null;
    this.setData({
      userInfo: null,
      needLogin: true,
      registrations: [],
      footprints: [],
      stats: normalizeStats(),
      ...EMPTY_GROWTH
    });
    wx.showToast({ title: '已退出登录', icon: 'none' });
  },

  switchAccount() {
    wx.showModal({
      title: '切换账号',
      content: '微信小程序的账号与微信绑定，如需切换，请在微信「我 → 设置 → 切换账号」中操作，然后重新进入小程序。',
      showCancel: false,
      confirmText: '我知道了',
      success: () => {
        // 清除本地登录态，便于切换后重新设置资料
        app.globalData.userInfo = null;
        this.setData({
          userInfo: null,
          needLogin: true,
          registrations: [],
          footprints: [],
          stats: normalizeStats(),
          ...EMPTY_GROWTH
        });
      }
    });
  }
});
