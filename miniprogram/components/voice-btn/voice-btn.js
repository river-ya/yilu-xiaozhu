const { callAIGateway } = require('../../utils/ai');

const MAX_SECONDS = 30; // 智谱 GLM-ASR 最佳推荐单次上限 30 秒

Component({
  properties: {
    fontScale: {
      type: String,
      value: 'normal'
    },
    disabled: {
      type: Boolean,
      value: false
    }
  },

  data: {
    mode: 'tap', // 'tap' | 'hold'
    recording: false,
    recognizing: false,
    seconds: 0
  },

  lifetimes: {
    attached() {
      this.recorder = wx.getRecorderManager();
      this._bindRecorderEvents();
    },
    detached() {
      this._clearTimer();
      if (this.data.recording && this.recorder) {
        try { this.recorder.stop(); } catch (e) {}
      }
    }
  },

  methods: {
    _bindRecorderEvents() {
      this.recorder.onStart(() => {
        this._startTimer();
        this.setData({ recording: true, seconds: 0 });
      });

      this.recorder.onStop((res) => {
        this._clearTimer();
        this.setData({ recording: false, seconds: 0 });
        if (!res || !res.tempFilePath) return;
        if ((res.duration || 0) < 600) {
          wx.showToast({ title: '说话时间太短，请多说几个字', icon: 'none' });
          return;
        }
        this._transcribeFile(res.tempFilePath);
      });

      this.recorder.onError((err) => {
        this._clearTimer();
        this.setData({ recording: false, seconds: 0 });
        const msg = (err && err.errMsg) || '';
        if (msg.includes('auth') || msg.includes('deny')) {
          wx.showModal({
            title: '请开启麦克风权限',
            content: '开启后可将您说的话自动转为文字。',
            confirmText: '去设置',
            cancelText: '取消',
            success: (r) => { if (r.confirm) wx.openSetting(); }
          });
        } else {
          wx.showToast({ title: '录音中断，请重试', icon: 'none' });
        }
      });
    },

    _transcribeFile(filePath) {
      this.setData({ recognizing: true });
      wx.getFileSystemManager().readFile({
        filePath,
        encoding: 'base64',
        success: async (r) => {
          try {
            const res = await callAIGateway('speech_to_text', {
              audioBase64: r.data,
              format: 'mp3'
            });
            const text = (res && res.text || '').trim();
            if (text) {
              this.triggerEvent('result', { text });
            } else {
              wx.showToast({ title: '未听清，请离手机近一点再说', icon: 'none', duration: 2200 });
            }
          } catch (err) {
            wx.showToast({ title: (err && err.message) || '语音转文字失败，请重试', icon: 'none', duration: 2400 });
          } finally {
            this.setData({ recognizing: false });
          }
        },
        fail: () => {
          this.setData({ recognizing: false });
          wx.showToast({ title: '读取录音失败，请重试', icon: 'none' });
        }
      });
    },

    _startTimer() {
      this._clearTimer();
      this._timer = setInterval(() => {
        const next = this.data.seconds + 1;
        if (next >= MAX_SECONDS) {
          this.stopRecord();
        } else {
          this.setData({ seconds: next });
        }
      }, 1000);
    },

    _clearTimer() {
      if (this._timer) {
        clearInterval(this._timer);
        this._timer = null;
      }
    },

    toggleMode() {
      if (this.data.recording || this.data.recognizing) return;
      this.setData({ mode: this.data.mode === 'tap' ? 'hold' : 'tap' });
    },

    onTapBtn() {
      if (this.properties.disabled || this.data.recognizing || this.data.mode !== 'tap') return;
      if (this.data.recording) this.stopRecord();
      else this.startRecord();
    },

    onTouchStart() {
      if (this.properties.disabled || this.data.recognizing || this.data.mode !== 'hold') return;
      this.startRecord();
    },

    onTouchEnd() {
      if (this.data.mode !== 'hold' || !this.data.recording) return;
      this.stopRecord();
    },

    startRecord() {
      wx.authorize({
        scope: 'scope.record',
        success: () => {
          this.recorder.start({
            duration: MAX_SECONDS * 1000,
            format: 'mp3',
            sampleRate: 16000,
            numberOfChannels: 1,
            encodeBitRate: 32000
          });
        },
        fail: () => {
          wx.showModal({
            title: '请开启麦克风权限',
            content: '开启后可直接语音输入文字。',
            confirmText: '去设置',
            cancelText: '取消',
            success: (r) => { if (r.confirm) wx.openSetting(); }
          });
        }
      });
    },

    stopRecord() {
      if (this.recorder && this.data.recording) {
        try { this.recorder.stop(); } catch (e) {}
      }
    }
  }
});
