const { AI_DISCLAIMER } = require('../../utils/config');
const { callAIGateway } = require('../../utils/ai');
const { player } = require('../../utils/tts');
const storage = require('../../utils/storage');

Page({
  data: {
    fontScale: 'normal',
    // 分屏步骤：pick（拍照选图屏）| result（纯净结果屏）
    step: 'pick',
    imagePath: '',
    loading: false,
    resultTitle: '识别结果',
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
      this.setData({ step: 'pick' });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
  },

  onChoosePhoto(e) {
    if (this.data.loading) return;
    const source = e.currentTarget.dataset.source || 'camera';
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: [source],
      sizeType: ['compressed'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        this.setData({ imagePath: file.tempFilePath });
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (!msg.includes('cancel')) {
          wx.showToast({ title: '未能打开相机或相册', icon: 'none' });
        }
      }
    });
  },

  onClearPhoto() {
    this.setData({ imagePath: '' });
  },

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
                fail: () => reject(new Error('图片过大，请重新拍摄。'))
              });
              return;
            }
            resolve(`data:image/jpeg;base64,${r.data}`);
          },
          fail: () => reject(new Error('读取照片失败，请重试。'))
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

  async onReadImage() {
    if (this.data.loading || !this.data.imagePath) return;
    player.stop();
    this.setData({ loading: true, playing: false });

    try {
      const imageBase64 = await this._prepareImageBase64(this.data.imagePath);
      const res = await callAIGateway('read_image', {
        docType: 'auto',
        docTypeName: '图片',
        imageBase64
      });

      this.setData({
        resultTitle: res.title || '识别重点',
        resultText: res.text,
        step: 'result'
      });

      storage.addHistory({
        scene: 'reader',
        sceneLabel: '拍照识字',
        title: '拍照识字结果',
        content: res.text
      });
    } catch (err) {
      wx.showModal({
        title: '识别失败',
        content: (err && err.message) || '照片可能反光或模糊，请调整光线重拍。',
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

  onPickAgain() {
    player.stop();
    this.setData({ playing: false, imagePath: '', step: 'pick' });
  }
});
