// 益路小助 - 全局入口
const storage = require('./utils/storage');
const env = require('./env');

App({
  globalData: {
    // 云开发环境 ID：在 miniprogram/env.js 中配置，留空则自动使用本地演示模式
    cloudEnvId: (env && env.cloudEnvId) || '',
    cloudReady: false,
    // 字号档位：'normal'（标准大字 36rpx）| 'xlarge'（特大字 44rpx）
    fontScale: 'normal',
    // 全局提示标识
    appName: '益路小助'
  },

  onLaunch() {
    // 1. 恢复老人/用户的字号偏好
    this.globalData.fontScale = storage.getFontScale();

    // 2. 初始化微信云开发（未配置或基础库不支持时平滑降级，不阻塞体验）
    if (wx.cloud && this.globalData.cloudEnvId) {
      try {
        wx.cloud.init({
          env: this.globalData.cloudEnvId,
          traceUser: true
        });
        this.globalData.cloudReady = true;
        // 启动时静默按微信 openid 从云端恢复或备份个人记录（换手机不丢数据）
        storage.syncFromCloud().then((ok) => {
          if (ok) {
            this.globalData.fontScale = storage.getFontScale();
          }
        });
      } catch (err) {
        console.warn('云开发初始化失败，将使用本地演示模式：', err);
        this.globalData.cloudReady = false;
      }
    } else if (wx.cloud) {
      try {
        wx.cloud.init({ traceUser: true });
        this.globalData.cloudReady = false;
      } catch (err) {
        this.globalData.cloudReady = false;
      }
    }
  },

  setFontScale(scale) {
    const next = scale === 'xlarge' ? 'xlarge' : 'normal';
    this.globalData.fontScale = next;
    storage.saveFontScale(next);
    return next;
  }
});
