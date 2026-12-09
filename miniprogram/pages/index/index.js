const storage = require('../../utils/storage');

Page({
  data: {
    fontScale: 'normal',
    greeting: '您好',
    historyCount: 0
  },

  onShow() {
    const app = getApp();
    const hour = new Date().getHours();
    let greeting = '您好';
    if (hour >= 5 && hour < 12) greeting = '早上好';
    else if (hour >= 12 && hour < 14) greeting = '中午好';
    else if (hour >= 14 && hour < 18) greeting = '下午好';
    else greeting = '晚上好';

    const history = storage.getHistory();
    this.setData({
      fontScale: app.globalData.fontScale,
      greeting,
      historyCount: history.length
    });
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
    wx.showToast({
      title: next === 'xlarge' ? '已切换为特大字号' : '已切换为标准字号',
      icon: 'none'
    });
  },

  goNotice() {
    wx.navigateTo({ url: '/pages/notice/notice' });
  },

  goReader() {
    wx.navigateTo({ url: '/pages/reader/reader' });
  },

  goComingSoon(e) {
    const name = e.currentTarget.dataset.name || '该功能';
    wx.showModal({
      title: name,
      content: '该功能正在筹备中，后续版本将陆续开放。',
      showCancel: false,
      confirmText: '知道了'
    });
  },

  goHistory() {
    wx.navigateTo({ url: '/pages/history/history' });
  }
});
