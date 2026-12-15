// pages/verify/verify.js
const app = getApp();

Page({
  data: {
    code: '',
    loading: false,
    result: null
  },

  onLoad(options) {
    const preset = options && options.code ? decodeURIComponent(options.code) : '';
    if (preset) {
      this.setData({ code: preset });
      this.doVerify();
    }
  },

  onInput(e) {
    this.setData({ code: e.detail.value || '', result: null });
  },

  async doVerify() {
    if (this.data.loading) return;

    const code = String(this.data.code || '').trim().toUpperCase();
    if (!code) {
      wx.showToast({ title: '请输入证书编号', icon: 'none' });
      return;
    }

    if (!app.globalData.cloudAvailable || !wx.cloud) {
      wx.showToast({ title: '云开发能力不可用，请使用支持云开发的微信环境', icon: 'none' });
      return;
    }

    this.setData({ loading: true, code });
    try {
      const res = await wx.cloud.callFunction({
        name: 'verify_certificate',
        data: { code }
      });
      const result = res.result || {};
      if (result.code !== 200) {
        throw new Error(result.msg || '核验失败，请稍后重试');
      }
      this.setData({ result: result.data || { valid: false } });
    } catch (err) {
      console.error('[Verify] 核验失败:', err);
      wx.showToast({ title: err.message || '核验失败，请稍后重试', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  }
});
