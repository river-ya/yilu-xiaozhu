Component({
  properties: {
    title: {
      type: String,
      value: ''
    },
    fontScale: {
      type: String,
      value: 'normal'
    },
    showBackHome: {
      type: Boolean,
      value: true
    }
  },
  methods: {
    onBackHome() {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack({ delta: 1 });
      } else {
        wx.switchTab({ url: '/pages/chat/chat' });
      }
    },
    onToggleFont() {
      this.triggerEvent('togglefont');
    }
  }
});
