const { POLICY_TOPICS, AI_DISCLAIMER } = require('../../utils/config');
const { callAIGateway } = require('../../utils/ai');
const { player } = require('../../utils/tts');
const storage = require('../../utils/storage');

Page({
  data: {
    fontScale: 'normal',
    // 两步分屏：ask（输入/主题/拍文件）| result（纯净解读结果屏）
    step: 'ask',
    topics: POLICY_TOPICS,
    inputText: '',
    imagePath: '',
    loading: false,
    resultText: '',
    playing: false,
    disclaimer: AI_DISCLAIMER
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
  },

  onUnload() {
    player.stop();
  },

  onBack() {
    player.stop();
    this.setData({ playing: false });
    if (this.data.step === 'result') {
      this.setData({ step: 'ask' });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
  },

  onSelectTopic(e) {
    if (this.data.loading) return;
    const text = e.currentTarget.dataset.text || '';
    if (!text) return;
    this.setData({ inputText: text, imagePath: '' });
    this.onExplain();
  },

  onInput(e) { this.setData({ inputText: e.detail.value }); },
  onClear() { this.setData({ inputText: '', imagePath: '' }); },

  onChoosePhoto() {
    if (this.data.loading) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      sizeType: ['compressed'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (file && file.tempFilePath) this.setData({ imagePath: file.tempFilePath });
      }
    });
  },

  onRemovePhoto() { this.setData({ imagePath: '' }); },

  _prepareImageBase64(filePath) {
    const MAX_LEN = 900 * 1024;
    return new Promise((resolve, reject) => {
      const readAsBase64 = (target, allowRetry) => {
        wx.getFileSystemManager().readFile({
          filePath: target,
          encoding: 'base64',
          success: (r) => {
            if (r.data.length > MAX_LEN && allowRetry) {
              wx.compressImage({
                src: target,
                quality: 35,
                success: (c2) => readAsBase64(c2.tempFilePath || target, false),
                fail: () => reject(new Error('文件照片过大，请重拍。'))
              });
              return;
            }
            resolve(`data:image/jpeg;base64,${r.data}`);
          },
          fail: () => reject(new Error('读取照片失败'))
        });
      };
      wx.compressImage({
        src: filePath,
        quality: 65,
        success: (c1) => readAsBase64(c1.tempFilePath || filePath, true),
        fail: () => readAsBase64(filePath, true)
      });
    });
  },

  async onExplain() {
    if (this.data.loading) return;
    const text = this.data.inputText.trim();
    const hasImg = !!this.data.imagePath;
    if (!text && !hasImg) {
      wx.showToast({ title: '请输入问题、选主题或拍文件', icon: 'none' });
      return;
    }

    player.stop();
    this.setData({ loading: true, playing: false });

    try {
      const imageBase64 = hasImg ? await this._prepareImageBase64(this.data.imagePath) : '';
      const res = await callAIGateway('policy_explain', { text, imageBase64 });

      this.setData({
        resultText: res.text,
        step: 'result'
      });

      storage.addHistory({
        scene: 'policy',
        sceneLabel: '政策解读',
        title: text ? (text.slice(0, 18) + (text.length > 18 ? '…' : '')) : '政策文件照片解读',
        content: res.text
      });
    } catch (err) {
      wx.showModal({
        title: '解读失败',
        content: (err && err.message) || '当前网络不稳定，请稍后重试。',
        showCancel: false
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  onToggleRead() {
    if (this.data.playing) {
      player.stop();
      this.setData({ playing: false });
      return;
    }
    if (!this.data.resultText) return;
    player.play(this.data.resultText, (st) => this.setData({ playing: !!st.playing }));
  },

  onCopyResult() {
    if (!this.data.resultText) return;
    wx.setClipboardData({
      data: this.data.resultText,
      success: () => wx.showToast({ title: '已复制全文', icon: 'success' })
    });
  },

  onAskAnother() {
    player.stop();
    this.setData({ playing: false, inputText: '', imagePath: '', step: 'ask' });
  }
});
