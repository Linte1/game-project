const newsData = require('../../utils/news-data.js');

Page({
  data: {
    list: newsData,
    activeTag: '全部',
    tags: ['全部', ...new Set(newsData.map(item => item.tag))]
  },

  switchTag(e) {
    const tag = e.currentTarget.dataset.tag;
    const list = tag === '全部' ? newsData : newsData.filter(item => item.tag === tag);
    this.setData({ activeTag: tag, list });
  },

  goArticle(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/article/article?id=${id}` });
  }
});
