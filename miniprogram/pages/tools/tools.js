const storage = require('../../utils/storage');

Page({
  data: {
    fontScale: 'normal',
    historyCount: 0,
    pendingMedCount: 0
  },

  onShow() {
    const app = getApp();
    const history = storage.getHistory();
    const pendingMedCount = storage.getTodayPendingMedCount ? storage.getTodayPendingMedCount() : 0;
    this.setData({
      fontScale: app.globalData.fontScale,
      historyCount: history.length,
      pendingMedCount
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

  goPolicy() {
    wx.navigateTo({ url: '/pages/policy/policy' });
  },

  goPhoto() {
    wx.navigateTo({ url: '/pages/photo/photo' });
  },

  goDiary() {
    wx.navigateTo({ url: '/pages/diary/diary' });
  },

  goMedicine() {
    wx.navigateTo({ url: '/pages/medicine/medicine' });
  },

  goAntifraud() {
    wx.navigateTo({ url: '/pages/antifraud/antifraud' });
  },

  goContacts() {
    wx.navigateTo({ url: '/pages/contacts/contacts' });
  },

  goHistory() {
    wx.navigateTo({ url: '/pages/history/history' });
  }
});
