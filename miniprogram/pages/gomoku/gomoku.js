const {
  SIZE,
  createBoard,
  cloneBoard,
  checkWin,
  isBoardFull,
  chooseBestMove
} = require('../../utils/gomoku-ai');
const { callChessRoom } = require('../../utils/chess-room');

const LEVEL_NAMES = { easy: '休闲', medium: '适中', hard: '进阶' };

Page({
  data: {
    fontScale: 'normal',
    mode: 'ai', // ai | local | online
    level: 'medium',
    modeLabel: '人机对弈 · 适中',
    roomCode: '',
    roomStatus: 'playing',
    myColor: 1, // 1=黑先(对应云房 r), 2=白后(对应云房 b)
    turn: 1,
    stepCount: 0,
    gameOver: false,
    winnerText: '',
    aiThinking: false,
    statusText: '黑方先行',
    reviewMode: false,
    reviewIndex: 0,
    reviewTotal: 0,
    cells: []
  },

  onLoad(options) {
    const mode = options.mode || 'ai';
    const level = options.level || 'medium';
    const roomCode = options.roomCode || '';
    const myColor = mode === 'ai' && Number(options.color) === 2 ? 2 : 1;

    this.aiColor = myColor === 1 ? 2 : 1;
    this.board = createBoard();
    this.history = [];
    this.lastMove = null;
    this.hintPos = null;
    this.winLine = [];
    this.reviewFrames = [];
    this.roomVersion = 0;

    let modeLabel = `人机 · ${LEVEL_NAMES[level] || '适中'} · ${myColor === 2 ? '执白' : '执黑'}`;
    if (mode === 'local') modeLabel = '面对面双人 PK';
    if (mode === 'online') modeLabel = `好友联机 · 房间 ${roomCode}`;

    this.setData({ mode, level, modeLabel, roomCode, myColor });
    if (mode === 'online' && roomCode) {
      this._initOnlineRoom(roomCode);
    } else {
      this._refreshView();
      if (mode === 'ai' && myColor === 2) {
        this._triggerAIMove();
      }
    }
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
    if (this.data.mode === 'online' && this.data.roomCode) this._startPolling();
  },

  onHide() { this._stopPolling(); },

  onUnload() {
    this._stopPolling();
    if (this._aiTimer) clearTimeout(this._aiTimer);
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/game/game' }) });
  },

  onShareAppMessage() {
    if (this.data.mode === 'online' && this.data.roomCode) {
      return {
        title: `来下一盘五子棋！房间号 ${this.data.roomCode}`,
        path: `/pages/gomoku/gomoku?mode=online&roomCode=${this.data.roomCode}`
      };
    }
    return { title: '益路小助 · 大格五子棋，一起来下棋', path: '/pages/game/game' };
  },

  async _initOnlineRoom(roomCode) {
    try {
      const room = await callChessRoom('join', roomCode);
      this._applyOnlineRoom(room);
      this._startPolling();
    } catch (err) {
      wx.showModal({
        title: '进入房间失败',
        content: (err && err.message) || '请返回重试',
        showCancel: false,
        success: () => this.onBack()
      });
    }
  },

  _startPolling() {
    this._stopPolling();
    this._pollTimer = setInterval(() => {
      if (!this._syncing) this._syncOnlineState();
    }, 1500);
  },

  _stopPolling() {
    if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; }
  },

  async _syncOnlineState() {
    this._syncing = true;
    try {
      const room = await callChessRoom('state', this.data.roomCode);
      if (room && room.version !== this.roomVersion) this._applyOnlineRoom(room);
    } catch (e) {} finally { this._syncing = false; }
  },

  _applyOnlineRoom(room) {
    this.roomVersion = room.version || 1;
    this.board = Array.isArray(room.board) && room.board.length === SIZE ? room.board : createBoard();
    this.lastMove = room.lastMove || null;
    this.hintPos = null;
    this.winLine = this.lastMove ? (checkWin(this.board, this.lastMove.r, this.lastMove.c) || []) : [];

    const myColor = room.mySide === 'b' ? 2 : 1;
    const turn = room.turn === 'b' ? 2 : 1;
    const isOver = room.status === 'finished';

    this.setData({
      myColor,
      roomStatus: room.status,
      turn,
      stepCount: room.stepCount || 0,
      gameOver: isOver,
      winnerText: room.reason || ''
    });
    this._refreshView();
  },

  _buildStatusText() {
    if (this.data.reviewMode) {
      const idx = this.data.reviewIndex;
      const total = this.data.reviewTotal;
      if (idx === 0) return `复盘 · 初始空盘（共 ${total} 手）`;
      if (idx === total) return `${this.data.winnerText || '对局结束'}（${idx}/${total}）`;
      return `复盘 · 第 ${idx} / ${total} 手`;
    }
    if (this.data.gameOver) return this.data.winnerText || '对局结束';
    if (this.data.mode === 'online') {
      if (this.data.roomStatus === 'waiting') return `等待好友加入（房间 ${this.data.roomCode}）`;
      const myLabel = this.data.myColor === 1 ? '黑棋' : '白棋';
      return this.data.turn === this.data.myColor ? `轮到您落子（您执${myLabel}）` : '等待对方落子…';
    }
    if (this.data.aiThinking) return '电脑正在落子…';
    if (this.data.mode === 'ai') {
      const myLabel = this.data.myColor === 1 ? '黑棋' : '白棋';
      return this.data.turn === this.data.myColor ? `轮到您落子（您执${myLabel}）` : '电脑即将落子…';
    }
    return this.data.turn === 1 ? '轮到黑方落子' : '轮到白方落子';
  },

  _refreshView() {
    const winSet = {};
    for (const p of this.winLine) winSet[`${p.r}_${p.c}`] = true;

    const cells = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const stone = this.board[r][c];
        const isLast = !!(this.lastMove && this.lastMove.r === r && this.lastMove.c === c);
        const isHint = !!(this.hintPos && this.hintPos.r === r && this.hintPos.c === c);
        cells.push({
          key: `${r}_${c}`,
          r,
          c,
          stone,
          isLast,
          isHint,
          isWin: !!winSet[`${r}_${c}`]
        });
      }
    }
    this.setData({ cells, statusText: this._buildStatusText() });
  },

  onTapCell(e) {
    if (this.data.reviewMode || this.data.gameOver || this.data.aiThinking) return;
    if (this.data.mode === 'ai' && this.data.turn !== this.data.myColor) return;
    if (this.data.mode === 'online') {
      if (this.data.roomStatus !== 'playing') {
        wx.showToast({ title: '请等待好友加入', icon: 'none' });
        return;
      }
      if (this.data.turn !== this.data.myColor) {
        wx.showToast({ title: '请等待对方落子', icon: 'none' });
        return;
      }
    }

    const r = Number(e.currentTarget.dataset.r);
    const c = Number(e.currentTarget.dataset.c);
    if (this.board[r][c] !== 0) return;

    this._placeStone(r, c);
  },

  async _placeStone(r, c) {
    const prevSnap = {
      board: cloneBoard(this.board),
      turn: this.data.turn,
      lastMove: this.lastMove
    };

    const color = this.data.turn;
    const nextBoard = cloneBoard(this.board);
    nextBoard[r][c] = color;

    const winLine = checkWin(nextBoard, r, c);
    const full = !winLine && isBoardFull(nextBoard);
    const over = !!(winLine || full);
    const winner = winLine ? (color === 1 ? 'r' : 'b') : '';
    const reason = winLine ? (color === 1 ? '五子连珠！黑方获胜' : '五子连珠！白方获胜') : (full ? '棋盘已满，平局' : '');
    const nextTurn = color === 1 ? 2 : 1;

    this.board = nextBoard;
    this.lastMove = { r, c };
    this.hintPos = null;
    this.winLine = winLine || [];

    if (this.data.mode === 'online') {
      this.setData({
        turn: nextTurn,
        stepCount: this.data.stepCount + 1,
        gameOver: over,
        winnerText: reason
      });
      this._refreshView();
      try {
        const room = await callChessRoom('move', this.data.roomCode, {
          board: nextBoard,
          move: { r, c },
          over,
          winner,
          reason
        });
        this.roomVersion = room.version;
      } catch (err) {
        this.board = prevSnap.board;
        this.lastMove = prevSnap.lastMove;
        this.winLine = [];
        this.setData({ turn: prevSnap.turn, stepCount: Math.max(0, this.data.stepCount - 1), gameOver: false, winnerText: '' });
        this._refreshView();
        wx.showToast({ title: (err && err.message) || '同步失败', icon: 'none' });
      }
      return;
    }

    this.history.push(prevSnap);
    this.setData({
      turn: nextTurn,
      stepCount: this.data.stepCount + 1,
      gameOver: over,
      winnerText: reason
    });
    this._refreshView();

    if (over) {
      wx.showModal({
        title: '对局结束',
        content: reason,
        confirmText: '再来一局',
        cancelText: '复盘看看',
        success: (res) => {
          if (res.confirm) {
            this.onRestart();
          } else {
            this.onEnterReview();
          }
        }
      });
      return;
    }

    if (this.data.mode === 'ai' && nextTurn === this.aiColor) {
      this._triggerAIMove();
    }
  },

  _triggerAIMove() {
    const aiColor = this.aiColor || 2;
    this.setData({ aiThinking: true, statusText: '电脑正在落子…' });
    this._aiTimer = setTimeout(() => {
      const move = chooseBestMove(this.board, aiColor, this.data.level);
      this.setData({ aiThinking: false });
      if (move) this._placeStone(move.r, move.c);
    }, 420);
  },

  onUndo() {
    if (this.data.aiThinking || this.data.mode === 'online') return;
    if (!this.history.length) {
      wx.showToast({ title: '已经是开局啦', icon: 'none' });
      return;
    }
    let back = 1;
    if (this.data.mode === 'ai') {
      const minLen = this.data.myColor === 2 ? 1 : 0;
      back = this.data.turn === this.data.myColor ? 2 : 1;
      if (this.history.length - back < minLen) {
        wx.showToast({ title: '已经是开局啦', icon: 'none' });
        return;
      }
    }
    let snap = null;
    for (let i = 0; i < back; i++) snap = this.history.pop();
    if (!snap) return;

    this.board = snap.board;
    this.lastMove = snap.lastMove;
    this.hintPos = null;
    this.winLine = [];
    this.setData({
      turn: snap.turn,
      stepCount: Math.max(0, this.data.stepCount - back),
      gameOver: false,
      winnerText: ''
    });
    this._refreshView();
  },

  onHint() {
    if (this.data.gameOver || this.data.aiThinking || this.data.mode === 'online') return;
    if (this.data.mode === 'ai' && this.data.turn !== this.data.myColor) return;
    const move = chooseBestMove(this.board, this.data.turn, 'hard');
    if (!move) return;
    this.hintPos = move;
    this._refreshView();
    wx.showToast({ title: '已用黄圈标出推荐位置', icon: 'none' });
  },

  onEnterReview() {
    if (this.data.mode === 'online' || !this.history.length) return;
    this.reviewFrames = this.history.map((snap) => ({
      board: cloneBoard(snap.board),
      turn: snap.turn,
      lastMove: snap.lastMove || null,
      winLine: []
    }));
    this.reviewFrames.push({
      board: cloneBoard(this.board),
      turn: this.data.turn,
      lastMove: this.lastMove || null,
      winLine: this.winLine.slice()
    });
    const total = this.reviewFrames.length - 1;
    this.setData({ reviewMode: true, reviewIndex: total, reviewTotal: total });
    this._applyReviewFrame(total);
    wx.showToast({ title: '已进入复盘，可点上一步/下一步回看', icon: 'none', duration: 2000 });
  },

  _applyReviewFrame(idx) {
    const frame = this.reviewFrames && this.reviewFrames[idx];
    if (!frame) return;
    this.board = cloneBoard(frame.board);
    this.lastMove = frame.lastMove;
    this.hintPos = null;
    this.winLine = frame.winLine || [];
    this.setData({
      reviewIndex: idx,
      turn: frame.turn,
      stepCount: idx
    });
    this._refreshView();
  },

  onReviewPrev() {
    if (!this.data.reviewMode) return;
    if (this.data.reviewIndex <= 0) {
      wx.showToast({ title: '已回到开局空盘', icon: 'none' });
      return;
    }
    this._applyReviewFrame(this.data.reviewIndex - 1);
  },

  onReviewNext() {
    if (!this.data.reviewMode) return;
    if (this.data.reviewIndex >= this.data.reviewTotal) {
      wx.showToast({ title: '已是最后一手', icon: 'none' });
      return;
    }
    this._applyReviewFrame(this.data.reviewIndex + 1);
  },

  onReviewJump() {
    if (!this.data.reviewMode) return;
    const target = this.data.reviewIndex === 0 ? this.data.reviewTotal : 0;
    this._applyReviewFrame(target);
  },

  onRestart() {
    if (this._aiTimer) clearTimeout(this._aiTimer);
    if (this.data.mode === 'online') {
      callChessRoom('rematch', this.data.roomCode)
        .then((room) => this._applyOnlineRoom(room))
        .catch(() => wx.showToast({ title: '重开失败', icon: 'none' }));
      return;
    }
    this.board = createBoard();
    this.history = [];
    this.reviewFrames = [];
    this.lastMove = null;
    this.hintPos = null;
    this.winLine = [];
    this.setData({
      turn: 1,
      stepCount: 0,
      gameOver: false,
      winnerText: '',
      aiThinking: false,
      reviewMode: false,
      reviewIndex: 0,
      reviewTotal: 0
    });
    this._refreshView();
    if (this.data.mode === 'ai' && this.data.myColor === 2) {
      this._triggerAIMove();
    }
  },

  onCopyRoomCode() {
    if (!this.data.roomCode) return;
    wx.setClipboardData({
      data: this.data.roomCode,
      success: () => wx.showToast({ title: `房间号 ${this.data.roomCode} 已复制`, icon: 'success' })
    });
  }
});
