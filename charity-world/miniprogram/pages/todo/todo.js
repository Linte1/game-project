const app = getApp();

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
  let index = 0;
  for (let i = 0; i < LEVELS.length; i += 1) {
    if (hours >= LEVELS[i].min) index = i;
  }
  const current = LEVELS[index];
  const next = LEVELS[index + 1] || null;
  let progress = 100;
  let toNext = 0;
  if (next) {
    const span = next.min - current.min;
    progress = Math.max(0, Math.min(100, Math.round(((hours - current.min) / span) * 100)));
    toNext = Math.max(0, Math.round((next.min - hours) * 10) / 10);
  }
  return { name: current.name, nextName: next ? next.name : '', progress, toNext };
}

function dayText(dateStr) {
  if (!dateStr) return '';
  const target = new Date(String(dateStr).replace(/-/g, '/'));
  if (Number.isNaN(target.getTime())) return dateStr;
  const today = new Date();
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const t1 = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const diff = Math.round((t1 - t0) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff > 1) return `${diff} 天后`;
  if (diff === -1) return '昨天';
  return `${Math.abs(diff)} 天前`;
}

Page({
  data: {
    loading: true,
    loadError: '',
    needLogin: false,
    stats: { hours: 0, pendingCount: 0, completedCount: 0, certificateCount: 0 },
    level: buildLevel(0),
    pending: [],
    completed: [],
    submitting: false
  },

  onLoad() {
    this.loadData();
  },

  onShow() {
    if (!this.data.loading && !this.data.submitting) {
      this.loadData();
    }
  },

  async loadData() {
    this.setData({ loading: true, loadError: '' });
    try {
      if (!app.globalData.cloudAvailable || !wx.cloud) {
        throw new Error('云开发能力不可用，请使用支持云开发的微信环境');
      }

      const res = await wx.cloud.callFunction({ name: 'my_registrations', data: {} });
      const result = res.result;
      if (!result || result.code !== 200) {
        throw new Error((result && result.msg) || '记录接口返回异常');
      }

      const payload = result.data || {};
      const registrations = Array.isArray(payload.registrations) ? payload.registrations : [];
      const userInfo = payload.userInfo || null;
      if (userInfo) app.globalData.userInfo = userInfo;

      // 未设置资料时不展示个人记录：记录仍绑定在微信账号上，登录后自动恢复
      if (!userInfo) {
        this.setData({
          needLogin: true,
          pending: [],
          completed: [],
          stats: { hours: 0, pendingCount: 0, completedCount: 0, certificateCount: 0 },
          level: buildLevel(0)
        });
        return;
      }

      let hours = 0;
      const pending = [];
      const completed = [];

      registrations.forEach(item => {
        if (item.status === 'checked_in') {
          const recordHours = calcHours(item.time);
          hours += recordHours;
          completed.push({
            ...item,
            hours: recordHours,
            whenText: dayText(item.date)
          });
        } else if (item.status === 'registered') {
          pending.push({
            ...item,
            whenText: dayText(item.date),
            canCheckIn: item.activityAvailable !== false
          });
        }
      });

      pending.sort((a, b) => String(a.date).localeCompare(String(b.date)));
      completed.sort((a, b) => String(b.date).localeCompare(String(a.date)));

      this.setData({
        pending,
        completed,
        needLogin: false,
        stats: {
          hours: Math.round(hours * 10) / 10,
          pendingCount: pending.length,
          completedCount: completed.length,
          certificateCount: completed.length
        },
        level: buildLevel(hours)
      });
    } catch (err) {
      console.error('[Todo] 加载失败:', err);
      this.setData({
        loadError: err.message || '加载失败，请稍后重试',
        needLogin: false,
        pending: [],
        completed: [],
        stats: { hours: 0, pendingCount: 0, completedCount: 0, certificateCount: 0 },
        level: buildLevel(0)
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  goDetail(e) {
    const { id, available } = e.currentTarget.dataset;
    if (!id || available === false) {
      wx.showToast({ title: '活动不可用', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  goIndex() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  goMine() {
    wx.switchTab({ url: '/pages/mine/mine' });
  },

  goCertificate(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/certificate/certificate?registrationId=${encodeURIComponent(id)}` });
  },

  checkIn(e) {
    if (this.data.submitting) return;
    const registrationId = e.currentTarget.dataset.id;
    if (!registrationId) return;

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
          const certificateNo = result.data && result.data.certificateNo;
          wx.showModal({
            title: '签到成功',
            content: certificateNo ? `已生成志愿服务证书\n证书编号：${certificateNo}` : '签到成功',
            confirmText: certificateNo ? '领取证书' : '知道了',
            showCancel: !!certificateNo,
            cancelText: '稍后',
            success: modalRes => {
              if (modalRes.confirm && certificateNo) {
                wx.navigateTo({
                  url: `/pages/certificate/certificate?registrationId=${encodeURIComponent(registrationId)}`
                });
              }
            }
          });
          await this.loadData();
        } catch (err) {
          console.error('[Todo] 签到失败:', err);
          wx.showToast({ title: err.message || '签到失败，请稍后重试', icon: 'none' });
        } finally {
          this.setData({ submitting: false });
        }
      }
    });
  },

  cancelReg(e) {
    if (this.data.submitting) return;
    const registrationId = e.currentTarget.dataset.id;
    if (!registrationId) return;

    wx.showModal({
      title: '取消报名',
      content: '取消后名额将释放给其他志愿者，确定取消吗？',
      confirmColor: '#ef476f',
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
          wx.showToast({ title: '已取消报名', icon: 'none' });
          await this.loadData();
        } catch (err) {
          console.error('[Todo] 取消失败:', err);
          wx.showToast({ title: err.message || '取消失败，请稍后重试', icon: 'none' });
        } finally {
          this.setData({ submitting: false });
        }
      }
    });
  },

  async onPullDownRefresh() {
    try {
      await this.loadData();
    } finally {
      wx.stopPullDownRefresh();
    }
  }
});
