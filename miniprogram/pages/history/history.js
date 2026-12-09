const storage = require('../../utils/storage');
const { player } = require('../../utils/tts');

Page({
  data: {
    fontScale: 'normal',
    records: [],
    playingId: '',
    selectMode: false,
    selectedMap: {},
    selectedCount: 0,
    allSelected: false
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
    this._reload();
  },

  onUnload() {
    player.stop();
  },

  onBack() {
    player.stop();
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  _reload() {
    const records = storage.getHistory();
    this.setData({
      records,
      selectedMap: {},
      selectedCount: 0,
      allSelected: false,
      selectMode: records.length ? this.data.selectMode : false
    });
  },

  onToggleSelectMode() {
    if (!this.data.records.length) return;
    player.stop();
    const nextMode = !this.data.selectMode;
    this.setData({
      selectMode: nextMode,
      playingId: '',
      selectedMap: {},
      selectedCount: 0,
      allSelected: false
    });
  },

  onToggleItem(e) {
    if (!this.data.selectMode) return;
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const nextMap = Object.assign({}, this.data.selectedMap);
    if (nextMap[id]) delete nextMap[id];
    else nextMap[id] = true;
    const count = Object.keys(nextMap).length;
    this.setData({
      selectedMap: nextMap,
      selectedCount: count,
      allSelected: count > 0 && count === this.data.records.length
    });
  },

  onToggleSelectAll() {
    if (this.data.allSelected) {
      this.setData({ selectedMap: {}, selectedCount: 0, allSelected: false });
      return;
    }
    const nextMap = {};
    for (const item of this.data.records) nextMap[item.id] = true;
    this.setData({
      selectedMap: nextMap,
      selectedCount: this.data.records.length,
      allSelected: true
    });
  },

  onDeleteSelected() {
    const ids = Object.keys(this.data.selectedMap);
    if (!ids.length) {
      wx.showToast({ title: '请先勾选要删除的记录', icon: 'none' });
      return;
    }
    const isAll = ids.length === this.data.records.length;
    wx.showModal({
      title: isAll ? '清空全部记录' : `删除 ${ids.length} 条记录`,
      content: '删除后无法恢复，确定删除吗？',
      confirmText: '确认删除',
      cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return;
        player.stop();
        const next = isAll ? (storage.clearHistory(), []) : storage.deleteHistoryByIds(ids);
        this.setData({
          records: next,
          playingId: '',
          selectMode: false,
          selectedMap: {},
          selectedCount: 0,
          allSelected: false
        });
        wx.showToast({ title: '已删除', icon: 'success' });
      }
    });
  },

  onCopy(e) {
    const content = e.currentTarget.dataset.content || '';
    if (!content) return;
    wx.setClipboardData({
      data: content,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  },

  onRead(e) {
    const id = e.currentTarget.dataset.id;
    const content = e.currentTarget.dataset.content || '';
    if (this.data.playingId === id) {
      player.stop();
      this.setData({ playingId: '' });
      return;
    }
    const ok = player.play(content, (state) => {
      if (!state.playing) this.setData({ playingId: '' });
    });
    if (ok) this.setData({ playingId: id });
  }
});
