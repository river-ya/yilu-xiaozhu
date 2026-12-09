const { callAIGateway } = require('../../utils/ai');
const { player } = require('../../utils/tts');
const storage = require('../../utils/storage');

const SAMPLE_CASES = [
  '短信说我的医保卡异常已停用，让我点链接重新认证',
  '微信群里发“国家发养老补贴，填银行卡和验证码立刻领2000元”',
  '陌生电话自称公检法，说我涉嫌洗钱要把存款转到安全账户'
];

const RISK_META = {
  high: { title: '高风险 · 高度疑似诈骗', sub: '请立即停止操作，切勿转账或透露验证码' },
  medium: { title: '中风险 · 请务必核实', sub: '涉及钱财或链接，请先联系家人或官方电话确认' },
  low: { title: '低风险 · 暂未发现明显诈骗', sub: '仍请保持警惕，不随意泄露银行卡密码' }
};

Page({
  data: {
    fontScale: 'normal',
    step: 'check', // check | result
    samples: SAMPLE_CASES,
    inputText: '',
    imagePath: '',
    loading: false,
    riskLevel: 'medium',
    riskTitle: RISK_META.medium.title,
    riskSub: RISK_META.medium.sub,
    resultText: '',
    playing: false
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
      this.setData({ step: 'check' });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
  },

  onInput(e) { this.setData({ inputText: e.detail.value }); },
  onPickSample(e) {
    const text = e.currentTarget.dataset.text || '';
    if (!text) return;
    this.setData({ inputText: text, imagePath: '' });
    this.onCheck();
  },

  onChooseScreenshot() {
    if (this.data.loading) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (file && file.tempFilePath) this.setData({ imagePath: file.tempFilePath });
      }
    });
  },

  onRemoveImage() { this.setData({ imagePath: '' }); },

  _prepareBase64(filePath) {
    const MAX_LEN = 900 * 1024;
    return new Promise((resolve, reject) => {
      const read = (target, retry) => {
        wx.getFileSystemManager().readFile({
          filePath: target,
          encoding: 'base64',
          success: (r) => {
            if (r.data.length > MAX_LEN && retry) {
              wx.compressImage({
                src: target,
                quality: 35,
                success: (c2) => read(c2.tempFilePath || target, false),
                fail: () => reject(new Error('截图过大，请重选'))
              });
              return;
            }
            resolve(`data:image/jpeg;base64,${r.data}`);
          },
          fail: () => reject(new Error('读取截图失败'))
        });
      };
      wx.compressImage({
        src: filePath,
        quality: 65,
        success: (c1) => read(c1.tempFilePath || filePath, true),
        fail: () => read(filePath, true)
      });
    });
  },

  async onCheck() {
    if (this.data.loading) return;
    const text = this.data.inputText.trim();
    const hasImg = !!this.data.imagePath;
    if (!text && !hasImg) {
      wx.showToast({ title: '请粘贴可疑文字或上传截图', icon: 'none' });
      return;
    }

    player.stop();
    this.setData({ loading: true, playing: false });

    try {
      const imageBase64 = hasImg ? await this._prepareBase64(this.data.imagePath) : '';
      const res = await callAIGateway('antifraud_check', { text, imageBase64 });
      const level = RISK_META[res.riskLevel] ? res.riskLevel : 'medium';
      const meta = RISK_META[level];
      const cleanText = String(res.text || '').replace(/^【(高|中|低)风险】\s*\n?/, '').trim();

      this.setData({
        riskLevel: level,
        riskTitle: meta.title,
        riskSub: meta.sub,
        resultText: cleanText || res.text,
        step: 'result'
      });

      storage.addHistory({
        scene: 'antifraud',
        sceneLabel: '防诈骗核查',
        title: text ? text.slice(0, 18) : '可疑截图核查',
        content: `${meta.title}\n${cleanText}`
      });
    } catch (err) {
      wx.showModal({
        title: '核查失败',
        content: (err && err.message) || '网络不太稳定，请稍后重试。',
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
    const full = `${this.data.riskTitle}。${this.data.resultText}`;
    player.play(full, (st) => this.setData({ playing: !!st.playing }));
  },

  onCall96110() {
    wx.showModal({
      title: '拨打全国反诈专线',
      content: '即将拨打 96110 反诈预警咨询热线，是否继续？',
      confirmText: '立即拨打',
      cancelText: '取消',
      success: (r) => {
        if (r.confirm) wx.makePhoneCall({ phoneNumber: '96110' });
      }
    });
  },

  onCheckAnother() {
    player.stop();
    this.setData({ playing: false, inputText: '', imagePath: '', step: 'check' });
  }
});
