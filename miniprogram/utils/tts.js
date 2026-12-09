// 益路小助 - 微信同声传译（WechatSI）分段连续朗读管理器
const { splitForTTS } = require('./text');

let pluginCache = undefined;

function getWechatSI() {
  if (pluginCache !== undefined) return pluginCache;
  try {
    pluginCache = requirePlugin('WechatSI');
  } catch (e) {
    pluginCache = null;
  }
  return pluginCache;
}

class TTSPlayer {
  constructor() {
    this.audioCtx = null;
    this.queue = [];
    this.index = 0;
    this.playing = false;
    this.sessionId = 0;
    this.onStateChange = null;
  }

  isSupported() {
    const plugin = getWechatSI();
    return !!(plugin && typeof plugin.textToSpeech === 'function');
  }

  stop() {
    this.sessionId += 1;
    this.playing = false;
    this.queue = [];
    this.index = 0;
    if (this.audioCtx) {
      try {
        this.audioCtx.stop();
        this.audioCtx.destroy();
      } catch (e) {
        // 忽略销毁异常
      }
      this.audioCtx = null;
    }
    if (typeof this.onStateChange === 'function') {
      this.onStateChange({ playing: false });
    }
  }

  play(text, onStateChange) {
    this.stop();
    this.onStateChange = onStateChange || null;

    if (!this.isSupported()) {
      wx.showModal({
        title: '语音朗读暂不可用',
        content: '当前环境未启用语音播报服务，您可直接阅读上方文字或复制使用。',
        showCancel: false,
        confirmText: '知道了'
      });
      return false;
    }

    const chunks = splitForTTS(text);
    if (!chunks.length) return false;

    this.queue = chunks;
    this.index = 0;
    this.playing = true;
    const currentSession = this.sessionId;
    if (typeof this.onStateChange === 'function') {
      this.onStateChange({ playing: true, index: 0, total: chunks.length });
    }
    this._playNext(currentSession);
    return true;
  }

  _playNext(sessionId) {
    if (!this.playing || sessionId !== this.sessionId) return;
    if (this.index >= this.queue.length) {
      this.stop();
      return;
    }

    const plugin = getWechatSI();
    const content = this.queue[this.index];
    plugin.textToSpeech({
      lang: 'zh_CN',
      tts: true,
      content,
      success: (res) => {
        if (!this.playing || sessionId !== this.sessionId) return;
        if (!res || !res.filename) {
          this.stop();
          return;
        }
        const ctx = wx.createInnerAudioContext();
        this.audioCtx = ctx;
        ctx.src = res.filename;
        ctx.onEnded(() => {
          if (sessionId !== this.sessionId) return;
          try { ctx.destroy(); } catch (e) {}
          this.audioCtx = null;
          this.index += 1;
          this._playNext(sessionId);
        });
        ctx.onError(() => {
          if (sessionId !== this.sessionId) return;
          this.stop();
          wx.showToast({ title: '朗读中断，请重试', icon: 'none' });
        });
        ctx.play();
      },
      fail: () => {
        if (sessionId !== this.sessionId) return;
        this.stop();
        wx.showToast({ title: '语音播报暂时不可用，请稍后重试', icon: 'none' });
      }
    });
  }
}

const player = new TTSPlayer();

module.exports = {
  getWechatSI,
  player
};
