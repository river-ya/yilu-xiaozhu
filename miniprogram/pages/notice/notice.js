const { NOTICE_TEMPLATES, AI_DISCLAIMER } = require('../../utils/config');
const { callAIGateway } = require('../../utils/ai');
const { player } = require('../../utils/tts');
const storage = require('../../utils/storage');

Page({
  data: {
    fontScale: 'normal',
    // 分屏步骤：type（选文稿类型）| input（纯净口述/输入）| result（纯净结果屏）
    step: 'type',
    templates: NOTICE_TEMPLATES,
    selectedTemplateId: NOTICE_TEMPLATES[0].id,
    currentTemplate: NOTICE_TEMPLATES[0],
    inputText: '',
    loading: false,
    resultTitle: '',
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
      this.setData({ step: 'input' });
      return;
    }
    if (this.data.step === 'input') {
      this.setData({ step: 'type' });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
  },

  onSelectTemplate(e) {
    const id = e.currentTarget.dataset.id;
    const tpl = this.data.templates.find((item) => item.id === id) || this.data.templates[0];
    const changed = id !== this.data.selectedTemplateId;
    this.setData({
      selectedTemplateId: tpl.id,
      currentTemplate: tpl,
      inputText: changed ? '' : this.data.inputText,
      step: 'input'
    });
  },

  onFillDemo() {
    this.setData({ inputText: this.data.currentTemplate.demoInput });
  },

  onVoiceResult(e) {
    const spoken = (e.detail && e.detail.text) || '';
    if (!spoken) return;
    const prev = this.data.inputText.trim();
    this.setData({ inputText: prev ? `${prev} ${spoken}` : spoken });
  },

  onInput(e) { this.setData({ inputText: e.detail.value }); },
  onClearInput() { this.setData({ inputText: '' }); },

  async onGenerate() {
    if (this.data.loading) return;
    const text = this.data.inputText.trim();
    if (!text) {
      wx.showToast({ title: '请先说几句或输入要点', icon: 'none' });
      return;
    }

    player.stop();
    this.setData({ loading: true, playing: false });

    try {
      const res = await callAIGateway('write_notice', {
        templateId: this.data.selectedTemplateId,
        templateName: this.data.currentTemplate.name,
        text
      });

      this.setData({
        resultTitle: res.title || `${this.data.currentTemplate.name}草稿`,
        resultText: res.text,
        step: 'result'
      });

      storage.addHistory({
        scene: 'notice',
        sceneLabel: this.data.currentTemplate.name,
        title: text.slice(0, 18) + (text.length > 18 ? '…' : ''),
        content: res.text
      });
    } catch (err) {
      wx.showModal({
        title: '生成失败',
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

  onRetry() {
    this.onGenerate();
  }
});
