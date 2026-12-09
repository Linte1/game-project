// 星心汇小程序 全局入口

App({
  onLaunch() {
    const cloudAvailable = !!(wx.cloud && typeof wx.cloud.init === 'function');
    this.globalData.cloudAvailable = cloudAvailable;

    if (!cloudAvailable) {
      console.error('[App] 当前环境不支持云开发');
      return;
    }

    wx.cloud.init({
      env: 'charity-d7ge1ju7haad8a86e',
      traceUser: true,
    });
  },

  globalData: {
    userInfo: null,
    cloudAvailable: false
  }
});
