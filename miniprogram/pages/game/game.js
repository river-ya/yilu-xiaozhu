const { callChessRoom } = require('../../utils/chess-room');

Page({
  data: {
    fontScale: 'normal',
    // home（2x2 益智四宫格）| chess（中国象棋模式屏）| gomoku（五子棋模式屏）
    view: 'home',
    aiLevel: 'medium',
    // first=先手（象棋执红 / 五子棋执黑），second=后手（象棋执黑 / 五子棋执白）
    playerSide: 'first',
    roomCodeInput: '',
    creating: false,
    joining: false
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
    wx.showToast({
      title: next === 'xlarge' ? '已切换为大字模式' : '已切换为标准字号',
      icon: 'none'
    });
  },

  onBackHome() {
    this.setData({ view: 'home', roomCodeInput: '' });
  },

  onOpenChessLobby() { this.setData({ view: 'chess', playerSide: 'first', roomCodeInput: '' }); },
  onOpenGomokuLobby() { this.setData({ view: 'gomoku', playerSide: 'first', roomCodeInput: '' }); },
  onOpenIdiomFill() { wx.navigateTo({ url: '/pages/idiom-fill/idiom-fill' }); },
  onOpenIdiomChain() { wx.navigateTo({ url: '/pages/idiom-chain/idiom-chain' }); },

  onSelectLevel(e) {
    const level = e.currentTarget.dataset.level;
    if (level) this.setData({ aiLevel: level });
  },

  onSelectSide(e) {
    const side = e.currentTarget.dataset.side;
    if (side === 'first' || side === 'second') this.setData({ playerSide: side });
  },

  onStartAI() {
    if (this.data.view === 'gomoku') {
      const color = this.data.playerSide === 'second' ? 2 : 1;
      wx.navigateTo({ url: `/pages/gomoku/gomoku?mode=ai&level=${this.data.aiLevel}&color=${color}` });
      return;
    }
    const side = this.data.playerSide === 'second' ? 'b' : 'r';
    wx.navigateTo({ url: `/pages/chess/chess?mode=ai&level=${this.data.aiLevel}&side=${side}` });
  },

  onStartLocalPK() {
    const page = this.data.view === 'gomoku' ? 'gomoku' : 'chess';
    wx.navigateTo({ url: `/pages/${page}/${page}?mode=local` });
  },

  onRoomInput(e) {
    const digits = (e.detail.value || '').replace(/\D/g, '').slice(0, 4);
    this.setData({ roomCodeInput: digits });
  },

  async onCreateRoom() {
    if (this.data.creating) return;
    const gameType = this.data.view === 'gomoku' ? 'gomoku' : 'chess';
    this.setData({ creating: true });
    try {
      const room = await callChessRoom('create', '', { gameType });
      wx.navigateTo({ url: `/pages/${gameType}/${gameType}?mode=online&roomCode=${room.roomCode}` });
    } catch (err) {
      wx.showModal({
        title: '无法创建房间',
        content: (err && err.message) || '请检查网络与云函数配置后重试。',
        showCancel: false
      });
    } finally {
      this.setData({ creating: false });
    }
  },

  async onJoinRoom() {
    if (this.data.joining) return;
    const code = this.data.roomCodeInput.trim();
    if (code.length !== 4) {
      wx.showToast({ title: '请输入 4 位数字房间号', icon: 'none' });
      return;
    }
    this.setData({ joining: true });
    try {
      const room = await callChessRoom('join', code);
      const target = room.gameType === 'gomoku' ? 'gomoku' : 'chess';
      this.setData({ roomCodeInput: '' });
      wx.navigateTo({ url: `/pages/${target}/${target}?mode=online&roomCode=${code}` });
    } catch (err) {
      wx.showModal({
        title: '未能加入房间',
        content: (err && err.message) || '请核对房间号后重试。',
        showCancel: false
      });
    } finally {
      this.setData({ joining: false });
    }
  }
});
