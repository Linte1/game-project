const newsData = require('../../utils/news-data.js');

Page({
  data: {
    article: null,
    notFound: false
  },

  onLoad(options) {
    const id = options.id || '';
    const article = newsData.find(item => item.id === id);
    if (!article) {
      this.setData({ notFound: true });
      return;
    }
    this.setData({ article });
    wx.setNavigationBarTitle({ title: article.tag || '公益资讯' });
  },

  goActivities() {
    wx.switchTab({ url: '/pages/index/index' });
  }
});
