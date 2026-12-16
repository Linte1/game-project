// pages/admin/admin.js
const app = getApp();

const EMPTY_FORM = {
  title: '',
  category: '',
  organizer: '',
  date: '',
  time: '',
  province: '',
  city: '',
  regionText: '',
  address: '',
  maxQuota: '20',
  desc: '',
  phone: '',
  lat: '',
  lng: '',
  urgent: false
};

Page({
  data: {
    loading: true,
    noPermission: false,
    loadError: '',
    activeTab: 'publish',
    tabs: [
      { key: 'publish', label: '1 发布' },
      { key: 'review', label: '2 审核' },
      { key: 'export', label: '3 导出' }
    ],
    activities: [],
    pendingActivities: [],
    onlineActivities: [],
    form: { ...EMPTY_FORM },
    submitting: false,
    approvingId: '',
    exportingId: ''
  },

  onLoad() {
    this.loadActivities();
  },

  async callAdmin(data) {
    if (!app.globalData.cloudAvailable || !wx.cloud) {
      throw new Error('云开发能力不可用，请使用支持云开发的微信环境');
    }
    const res = await wx.cloud.callFunction({ name: 'admin_activities', data });
    const result = res.result || {};
    if (result.code !== 200) {
      const error = new Error(result.msg || '管理操作失败，请稍后重试');
      error.code = result.code;
      throw error;
    }
    return result.data || {};
  },

  async loadActivities() {
    this.setData({ loading: true, loadError: '', noPermission: false });
    try {
      const payload = await this.callAdmin({ action: 'list' });
      const activities = Array.isArray(payload.activities) ? payload.activities : [];
      this.setData({
        activities,
        pendingActivities: activities.filter(item => item.status === 'pending'),
        onlineActivities: activities.filter(item => item.status === 'online')
      });
      return true;
    } catch (err) {
      console.error('[Admin] 加载活动失败:', err);
      this.setData({
        noPermission: err.code === 403 || err.code === 401,
        loadError: err.code === 403 || err.code === 401 ? '' : (err.message || '活动加载失败')
      });
      return false;
    } finally {
      this.setData({ loading: false });
    }
  },

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.key });
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ [`form.${field}`]: e.detail.value || '' });
  },

  onDateChange(e) {
    this.setData({ 'form.date': e.detail.value || '' });
  },

  onRegionChange(e) {
    const value = e.detail.value || [];
    const province = value[0] || '';
    const city = value[1] || value[0] || '';
    this.setData({
      'form.province': province,
      'form.city': city,
      'form.regionText': city === province ? province : `${province} ${city}`
    });
  },

  onUrgentChange(e) {
    this.setData({ 'form.urgent': Boolean(e.detail.value) });
  },

  validateForm() {
    const form = this.data.form;
    const required = [
      ['title', '请填写活动名称'],
      ['category', '请填写活动分类'],
      ['organizer', '请填写主办方'],
      ['date', '请选择活动日期'],
      ['time', '请填写活动时间'],
      ['city', '请选择所在地区'],
      ['address', '请填写详细活动地点'],
      ['desc', '请填写活动说明']
    ];
    for (const [key, message] of required) {
      if (!String(form[key] || '').trim()) {
        wx.showToast({ title: message, icon: 'none' });
        return false;
      }
    }
    const quota = Number(form.maxQuota);
    if (!Number.isInteger(quota) || quota < 1 || quota > 10000) {
      wx.showToast({ title: '招募人数需为 1 至 10000 的整数', icon: 'none' });
      return false;
    }
    return true;
  },

  async publishActivity() {
    if (this.data.submitting || !this.validateForm()) return;
    this.setData({ submitting: true });
    try {
      const form = this.data.form;
      await this.callAdmin({
        action: 'create',
        activity: {
          ...form,
          maxQuota: Number(form.maxQuota)
        }
      });
      this.setData({ form: { ...EMPTY_FORM }, activeTab: 'review' });
      await this.loadActivities();
      wx.showToast({ title: '已提交审核', icon: 'success' });
    } catch (err) {
      console.error('[Admin] 发布活动失败:', err);
      wx.showToast({ title: err.message || '发布失败，请稍后重试', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  approveActivity(e) {
    const activityId = e.currentTarget.dataset.id;
    if (!activityId || this.data.approvingId) return;
    wx.showModal({
      title: '确认审核上线',
      content: '上线后活动将展示在小程序和官网，并向志愿者开放报名。',
      confirmText: '确认上线',
      success: async modalRes => {
        if (!modalRes.confirm) return;
        this.setData({ approvingId: activityId });
        try {
          await this.callAdmin({ action: 'approve', activityId });
          this.setData({ activeTab: 'export' });
          await this.loadActivities();
          wx.showToast({ title: '已审核上线', icon: 'success' });
        } catch (err) {
          console.error('[Admin] 审核活动失败:', err);
          wx.showToast({ title: err.message || '审核失败，请稍后重试', icon: 'none' });
        } finally {
          this.setData({ approvingId: '' });
        }
      }
    });
  },

  writeExportFile(fileName, content) {
    return new Promise((resolve, reject) => {
      const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
      wx.getFileSystemManager().writeFile({
        filePath,
        data: content,
        encoding: 'utf8',
        success: () => resolve(filePath),
        fail: reject
      });
    });
  },

  copyExport(content) {
    wx.setClipboardData({
      data: content,
      success: () => {
        wx.showModal({
          title: '名单内容已复制',
          content: '当前环境无法直接分享文件，可粘贴到表格或文本文件中保存。',
          showCancel: false
        });
      },
      fail: () => wx.showToast({ title: '导出失败，请稍后重试', icon: 'none' })
    });
  },

  shareExport(filePath, fileName, content) {
    if (typeof wx.shareFileMessage === 'function') {
      wx.shareFileMessage({
        filePath,
        fileName,
        fail: err => {
          const message = String((err && err.errMsg) || '');
          if (!/cancel/i.test(message)) this.copyExport(content);
        }
      });
      return;
    }
    this.copyExport(content);
  },

  async exportRegistrations(e) {
    const activityId = e.currentTarget.dataset.id;
    if (!activityId || this.data.exportingId) return;
    this.setData({ exportingId: activityId });
    try {
      const payload = await this.callAdmin({ action: 'exportRegistrations', activityId });
      if (!payload.total) {
        wx.showToast({ title: '该活动暂无报名记录', icon: 'none' });
        return;
      }
      const filePath = await this.writeExportFile(payload.fileName, payload.content);
      this.shareExport(filePath, payload.fileName, payload.content);
    } catch (err) {
      console.error('[Admin] 导出名单失败:', err);
      wx.showToast({ title: err.message || '导出失败，请稍后重试', icon: 'none' });
    } finally {
      this.setData({ exportingId: '' });
    }
  }
});
