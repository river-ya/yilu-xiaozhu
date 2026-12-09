const { enhancePhotoPixels } = require('../../utils/photo-enhance');

const PHOTO_MODES = [
  { id: 'clear', name: '清晰去黄', desc: '去除发黄泛灰，轮廓更清晰' },
  { id: 'color', name: '焕新润色', desc: '恢复褪色色彩与温润层次' }
];

Page({
  data: {
    fontScale: 'normal',
    // 两步分屏：pick（选模式与选图）| result（纯净前后对比屏）
    step: 'pick',
    modes: PHOTO_MODES,
    selectedMode: 'clear',
    origPath: '',
    restoredPath: '',
    imgRatio: 0.75,
    sliderPos: 50,
    processing: false,
    saving: false
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
  },

  onBack() {
    if (this.data.step === 'result') {
      this.setData({ step: 'pick' });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  onSelectMode(e) {
    if (this.data.processing) return;
    const id = e.currentTarget.dataset.id;
    if (id) this.setData({ selectedMode: id });
  },

  onChoosePhoto(e) {
    if (this.data.processing) return;
    const source = e.currentTarget.dataset.source || 'album';
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: [source],
      sizeType: ['original', 'compressed'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        wx.getImageInfo({
          src: file.tempFilePath,
          success: (info) => {
            const ratio = info.width ? Math.min(1.15, Math.max(0.55, info.height / info.width)) : 0.75;
            this.setData({ origPath: file.tempFilePath, restoredPath: '', imgRatio: ratio, sliderPos: 50 });
          },
          fail: () => {
            this.setData({ origPath: file.tempFilePath, restoredPath: '', imgRatio: 0.75, sliderPos: 50 });
          }
        });
      }
    });
  },

  onClearPhoto() {
    this.setData({ origPath: '', restoredPath: '' });
  },

  onStartRestore() {
    if (this.data.processing || !this.data.origPath) return;
    this.setData({ processing: true });

    const query = wx.createSelectorQuery().in(this);
    query
      .select('#enhanceCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        const canvas = res && res[0] && res[0].node;
        if (!canvas) {
          this.setData({ processing: false });
          wx.showToast({ title: '当前版本暂不支持本地修复', icon: 'none' });
          return;
        }
        this._processOnCanvas(canvas, this.data.origPath, this.data.selectedMode);
      });
  },

  _processOnCanvas(canvas, srcPath, mode) {
    const ctx = canvas.getContext('2d');
    const img = canvas.createImage();

    img.onload = () => {
      try {
        const maxSide = 960;
        let w = img.width || 600;
        let h = img.height || 600;
        if (Math.max(w, h) > maxSide) {
          const scale = maxSide / Math.max(w, h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
        }

        canvas.width = w;
        canvas.height = h;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const imageData = ctx.getImageData(0, 0, w, h);
        enhancePhotoPixels(imageData.data, w, h, mode);
        ctx.putImageData(imageData, 0, 0);

        wx.canvasToTempFilePath({
          canvas,
          fileType: 'jpg',
          quality: 0.92,
          success: (exportRes) => {
            this.setData({
              restoredPath: exportRes.tempFilePath,
              sliderPos: 50,
              processing: false,
              step: 'result'
            });
          },
          fail: () => {
            this.setData({ processing: false });
            wx.showToast({ title: '导出失败，请重试', icon: 'none' });
          }
        });
      } catch (err) {
        this.setData({ processing: false });
        wx.showToast({ title: '处理失败，请换一张重试', icon: 'none' });
      }
    };

    img.onerror = () => {
      this.setData({ processing: false });
      wx.showToast({ title: '读取照片失败', icon: 'none' });
    };
    img.src = srcPath;
  },

  onSliderChange(e) { this.setData({ sliderPos: e.detail.value }); },
  onQuickCompare(e) { this.setData({ sliderPos: Number(e.currentTarget.dataset.pos) }); },

  onPreviewRestored() {
    if (!this.data.restoredPath) return;
    wx.previewImage({
      current: this.data.restoredPath,
      urls: [this.data.restoredPath, this.data.origPath]
    });
  },

  onSaveAlbum() {
    if (!this.data.restoredPath || this.data.saving) return;
    this.setData({ saving: true });

    const doSave = () => {
      wx.saveImageToPhotosAlbum({
        filePath: this.data.restoredPath,
        success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
        fail: (err) => {
          const msg = (err && err.errMsg) || '';
          if (msg.includes('auth') || msg.includes('deny')) {
            wx.showModal({
              title: '需要相册权限',
              content: '开启后即可保存修复好的照片到手机相册。',
              confirmText: '去设置',
              cancelText: '取消',
              success: (r) => { if (r.confirm) wx.openSetting(); }
            });
          } else {
            wx.showToast({ title: '保存失败', icon: 'none' });
          }
        },
        complete: () => this.setData({ saving: false })
      });
    };

    wx.authorize({ scope: 'scope.writePhotosAlbum', success: doSave, fail: doSave });
  }
});
