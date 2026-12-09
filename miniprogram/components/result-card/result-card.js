const { player } = require('../../utils/tts');
const { AI_DISCLAIMER } = require('../../utils/config');

Component({
  properties: {
    title: {
      type: String,
      value: '整理结果'
    },
    content: {
      type: String,
      value: ''
    },
    isDemo: {
      type: Boolean,
      value: false
    },
    fontScale: {
      type: String,
      value: 'normal'
    }
  },

  data: {
    playing: false,
    disclaimer: AI_DISCLAIMER
  },

  lifetimes: {
    detached() {
      player.stop();
    }
  },

  methods: {
    onToggleRead() {
      if (this.data.playing) {
        player.stop();
        this.setData({ playing: false });
        return;
      }
      if (!this.properties.content) return;
      player.play(this.properties.content, (state) => {
        this.setData({ playing: !!state.playing });
      });
    },

    onCopyWechat() {
      if (!this.properties.content) return;
      wx.setClipboardData({
        data: this.properties.content,
        success: () => {
          wx.showToast({
            title: '已复制，可直接粘贴发送',
            icon: 'success',
            duration: 2000
          });
        }
      });
    },

    onRetry() {
      player.stop();
      this.setData({ playing: false });
      this.triggerEvent('retry');
    }
  }
});
