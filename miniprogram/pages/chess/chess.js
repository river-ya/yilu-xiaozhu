const {
  PIECE_LABELS,
  createInitialBoard,
  cloneBoard,
  getSide,
  oppositeSide,
  applyMove,
  getLegalMovesForPiece,
  getGameOutcome,
  formatMoveNotation
} = require('../../utils/chess-rules');
const { chooseBestMove } = require('../../utils/chess-ai');
const { callChessRoom } = require('../../utils/chess-room');

const LEVEL_NAMES = { easy: '休闲', medium: '适中', hard: '进阶' };

Page({
  data: {
    fontScale: 'normal',
    mode: 'ai', // ai | local | online
    level: 'medium',
    modeLabel: '人机对弈 · 适中',
    roomCode: '',
    roomStatus: 'playing', // waiting | playing | finished
    mySide: 'r', // online/ai 时 r=红方, b=黑方；local 时不限
    flipped: false,
    turn: 'r',
    stepCount: 0,
    inCheck: false,
    gameOver: false,
    winnerText: '',
    aiThinking: false,
    animating: false,
    movingPiece: null,
    movingActive: false,
    lastMoveText: '',
    statusText: '红方先行',
    reviewMode: false,
    reviewIndex: 0,
    reviewTotal: 0,
    cells: []
  },

  onLoad(options) {
    const mode = options.mode || 'ai';
    const level = options.level || 'medium';
    const roomCode = options.roomCode || '';
    const mySide = mode === 'ai' && options.side === 'b' ? 'b' : 'r';
    const flipped = mode === 'ai' && mySide === 'b';

    this.aiSide = oppositeSide(mySide);
    this.board = createInitialBoard();
    this.history = [];
    this.selected = null;
    this.legalTargets = [];
    this.lastMove = null;
    this.hintMove = null;
    this.reviewFrames = [];
    this.roomVersion = 0;

    let modeLabel = `人机 · ${LEVEL_NAMES[level] || '适中'} · ${mySide === 'b' ? '执黑' : '执红'}`;
    if (mode === 'local') modeLabel = '面对面双人 PK';
    if (mode === 'online') modeLabel = `好友联机 · 房间 ${roomCode}`;

    this.setData({ mode, level, modeLabel, roomCode, mySide, flipped });

    if (mode === 'online' && roomCode) {
      this._initOnlineRoom(roomCode);
    } else {
      this._refreshView();
      if (mode === 'ai' && mySide === 'b') {
        this._triggerAIMove();
      }
    }
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
    if (this.data.mode === 'online' && this.data.roomCode) {
      this._startPolling();
    }
  },

  onHide() {
    this._stopPolling();
  },

  onUnload() {
    this._stopPolling();
    if (this._aiTimer) clearTimeout(this._aiTimer);
    if (this._animStartTimer) clearTimeout(this._animStartTimer);
    if (this._animEndTimer) clearTimeout(this._animEndTimer);
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
  },

  onShareAppMessage() {
    if (this.data.mode === 'online' && this.data.roomCode) {
      return {
        title: `来杀一盘中国象棋！房间号 ${this.data.roomCode}`,
        path: `/pages/chess/chess?mode=online&roomCode=${this.data.roomCode}`
      };
    }
    return {
      title: '益路小助 · 大字中国象棋，一起来下棋',
      path: '/pages/game/game'
    };
  },

  async _initOnlineRoom(roomCode) {
    try {
      const room = await callChessRoom('join', roomCode);
      this._applyOnlineRoom(room);
      this._startPolling();
    } catch (err) {
      wx.showModal({
        title: '进入房间失败',
        content: (err && err.message) || '请返回重试。',
        showCancel: false,
        success: () => wx.navigateBack()
      });
    }
  },

  _startPolling() {
    this._stopPolling();
    this._pollTimer = setInterval(() => {
      if (this._syncing) return;
      this._syncOnlineState();
    }, 1500);
  },

  _stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  },

  async _syncOnlineState() {
    this._syncing = true;
    try {
      const room = await callChessRoom('state', this.data.roomCode);
      if (room && room.version !== this.roomVersion) {
        this._applyOnlineRoom(room);
      }
    } catch (e) {
      // 静默忽略单次轮询波动
    } finally {
      this._syncing = false;
    }
  },

  _applyOnlineRoom(room) {
    this.roomVersion = room.version || 1;
    this.board = room.board || createInitialBoard();
    this.lastMove = room.lastMove || null;
    this.selected = null;
    this.legalTargets = [];
    this.hintMove = null;

    const mySide = room.mySide === 'b' ? 'b' : 'r';
    const flipped = mySide === 'b';
    const isOver = room.status === 'finished';

    this.setData({
      mySide,
      flipped,
      roomStatus: room.status,
      turn: room.turn || 'r',
      stepCount: room.stepCount || 0,
      gameOver: isOver,
      winnerText: room.reason || ''
    });
    this._refreshView();
  },

  _buildStatusText(outcome) {
    if (this.data.reviewMode) {
      const idx = this.data.reviewIndex;
      const total = this.data.reviewTotal;
      if (idx === 0) return `复盘回看 · 初始开局（共 ${total} 步）`;
      if (idx === total) return `${this.data.winnerText || '对局结束'}（复盘 ${idx}/${total}）`;
      return `复盘回看 · 第 ${idx} / ${total} 步`;
    }
    if (this.data.gameOver) return this.data.winnerText || '对局已结束';
    if (this.data.mode === 'online') {
      if (this.data.roomStatus === 'waiting') {
        return `等待好友加入（房间号 ${this.data.roomCode}）`;
      }
      const myLabel = this.data.mySide === 'r' ? '红方' : '黑方';
      if (this.data.turn === this.data.mySide) {
        return outcome.inCheck ? `轮到您走棋（${myLabel} · 被将军！）` : `轮到您走棋（您执${myLabel}）`;
      }
      return '等待对方落子…';
    }
    if (this.data.aiThinking) return '电脑正在思考…';
    if (this.data.mode === 'ai') {
      const myLabel = this.data.mySide === 'r' ? '红方' : '黑方';
      if (this.data.turn === this.data.mySide) {
        return outcome.inCheck ? `轮到您走棋（${myLabel} · 被将军！）` : `轮到您走棋（您执${myLabel}）`;
      }
      return '电脑即将落子…';
    }
    const sideLabel = this.data.turn === 'r' ? '红方' : '黑方';
    return outcome.inCheck ? `轮到${sideLabel}走棋（将军！）` : `轮到${sideLabel}走棋`;
  },

  _refreshView() {
    const outcome = getGameOutcome(this.board, this.data.turn);
    const keepEndState = this.data.mode === 'online' || this.data.reviewMode;
    const gameOver = keepEndState ? this.data.gameOver : outcome.over;
    const winnerText = keepEndState ? this.data.winnerText : outcome.reason;

    const targetMap = {};
    for (const m of this.legalTargets) {
      targetMap[`${m.toR}_${m.toC}`] = m.captured ? 'capture' : 'move';
    }

    const flipped = this.data.flipped;
    const cells = [];
    for (let vr = 0; vr < 10; vr++) {
      for (let vc = 0; vc < 9; vc++) {
        const r = flipped ? 9 - vr : vr;
        const c = flipped ? 8 - vc : vc;
        const piece = this.board[r][c];
        const key = `${r}_${c}`;
        const mark = targetMap[key] || '';
        const selected = !!(this.selected && this.selected.r === r && this.selected.c === c);
        const isLastFrom = !!(this.lastMove && this.lastMove.fromR === r && this.lastMove.fromC === c);
        const isLastTo = !!(this.lastMove && this.lastMove.toR === r && this.lastMove.toC === c);
        const isHintFrom = !!(this.hintMove && this.hintMove.fromR === r && this.hintMove.fromC === c);
        const isHintTo = !!(this.hintMove && this.hintMove.toR === r && this.hintMove.toC === c);
        const hiddenByAnim = !!(this._animHiddenFrom && this._animHiddenFrom.r === r && this._animHiddenFrom.c === c);

        cells.push({
          key: `${vr}_${vc}`,
          r,
          c,
          piece,
          label: PIECE_LABELS[piece] || '',
          side: getSide(piece),
          selected,
          canMove: mark === 'move',
          canCapture: mark === 'capture',
          isLastFrom,
          isLastTo,
          isHintFrom,
          isHintTo,
          hiddenByAnim
        });
      }
    }

    this.setData({
      cells,
      inCheck: outcome.inCheck,
      gameOver,
      winnerText,
      statusText: this._buildStatusText({ ...outcome, over: gameOver })
    });
  },

  onTapCell(e) {
    if (this.data.reviewMode || this.data.gameOver || this.data.aiThinking || this.data.animating) return;
    if (this.data.mode === 'online') {
      if (this.data.roomStatus !== 'playing') {
        wx.showToast({ title: '请等待好友加入房间', icon: 'none' });
        return;
      }
      if (this.data.turn !== this.data.mySide) {
        wx.showToast({ title: '请等待对方落子', icon: 'none' });
        return;
      }
    }
    if (this.data.mode === 'ai' && this.data.turn !== this.data.mySide) return;

    const r = Number(e.currentTarget.dataset.r);
    const c = Number(e.currentTarget.dataset.c);
    const clickedPiece = this.board[r][c];
    const clickedSide = getSide(clickedPiece);

    // 1. 若已选中棋子，且点击位置在合法目标内 -> 执行落子
    if (this.selected) {
      const targetMove = this.legalTargets.find((m) => m.toR === r && m.toC === c);
      if (targetMove) {
        this._executeMove(targetMove);
        return;
      }
    }

    // 2. 点击己方棋子 -> 选中并高亮所有可走位置
    if (clickedPiece && clickedSide === this.data.turn) {
      const moves = getLegalMovesForPiece(this.board, r, c);
      this.selected = { r, c };
      this.legalTargets = moves;
      this.hintMove = null;
      this._refreshView();
      if (!moves.length) {
        wx.showToast({ title: '这枚棋子当前无路可走', icon: 'none', duration: 1500 });
      }
      return;
    }

    // 3. 点空白/敌子非合法位置 -> 取消选中
    if (this.selected) {
      this.selected = null;
      this.legalTargets = [];
      this._refreshView();
    }
  },

  _animateMove(boardBefore, move, onDone) {
    const piece = boardBefore[move.fromR] && boardBefore[move.fromR][move.fromC];
    if (!piece) {
      onDone();
      return;
    }
    const flipped = this.data.flipped;
    const fromVR = flipped ? 9 - move.fromR : move.fromR;
    const fromVC = flipped ? 8 - move.fromC : move.fromC;
    const toVR = flipped ? 9 - move.toR : move.toR;
    const toVC = flipped ? 8 - move.toC : move.toC;

    this._animHiddenFrom = { r: move.fromR, c: move.fromC };
    this.selected = null;
    this.legalTargets = [];
    this.hintMove = null;
    this._refreshView();

    this.setData({
      animating: true,
      movingActive: false,
      movingPiece: {
        vr: fromVR,
        vc: fromVC,
        label: PIECE_LABELS[piece] || '',
        side: getSide(piece)
      }
    });

    this._animStartTimer = setTimeout(() => {
      this.setData({
        movingActive: true,
        'movingPiece.vr': toVR,
        'movingPiece.vc': toVC
      });
    }, 32);

    this._animEndTimer = setTimeout(() => {
      this._animHiddenFrom = null;
      this.setData({
        animating: false,
        movingActive: false,
        movingPiece: null
      });
      onDone();
    }, 460);
  },

  _executeMove(move) {
    const boardBefore = cloneBoard(this.board);
    const notation = formatMoveNotation(boardBefore, move);
    this._animateMove(boardBefore, move, () => {
      this._commitMove(boardBefore, move, notation);
    });
  },

  async _commitMove(boardBefore, move, notation) {
    const prevSnapshot = {
      board: boardBefore,
      turn: this.data.turn,
      lastMove: this.lastMove,
      lastMoveText: this.data.lastMoveText
    };

    const nextBoard = applyMove(this.board, move);
    const nextTurn = oppositeSide(this.data.turn);
    const outcome = getGameOutcome(nextBoard, nextTurn);

    if (this.data.mode === 'online') {
      this.board = nextBoard;
      this.lastMove = move;
      this.setData({
        turn: nextTurn,
        stepCount: this.data.stepCount + 1,
        lastMoveText: notation,
        gameOver: outcome.over,
        winnerText: outcome.reason
      });
      this._refreshView();

      try {
        const room = await callChessRoom('move', this.data.roomCode, {
          board: nextBoard,
          move,
          over: outcome.over,
          winner: outcome.winner,
          reason: outcome.reason
        });
        this.roomVersion = room.version;
      } catch (err) {
        this.board = prevSnapshot.board;
        this.lastMove = prevSnapshot.lastMove;
        this.setData({
          turn: prevSnapshot.turn,
          stepCount: Math.max(0, this.data.stepCount - 1),
          lastMoveText: prevSnapshot.lastMoveText
        });
        this._refreshView();
        wx.showToast({ title: (err && err.message) || '落子同步失败', icon: 'none' });
      }
      return;
    }

    // 单机人机 / 面对面双人
    this.history.push(prevSnapshot);
    this.board = nextBoard;
    this.lastMove = move;

    this.setData({
      turn: nextTurn,
      stepCount: this.data.stepCount + 1,
      lastMoveText: notation,
      gameOver: outcome.over,
      winnerText: outcome.reason
    });
    this._refreshView();

    if (outcome.over) {
      wx.showModal({
        title: '对局结束',
        content: outcome.reason,
        confirmText: '再来一局',
        cancelText: '复盘看看',
        success: (r) => {
          if (r.confirm) {
            this.onRestart();
          } else {
            this.onEnterReview();
          }
        }
      });
      return;
    }

    if (this.data.mode === 'ai' && nextTurn === this.aiSide) {
      this._triggerAIMove();
    }
  },

  _triggerAIMove() {
    const aiSide = this.aiSide || 'b';
    this.setData({ aiThinking: true, statusText: '电脑正在思考…' });
    this._aiTimer = setTimeout(() => {
      const move = chooseBestMove(this.board, aiSide, this.data.level);
      this.setData({ aiThinking: false });
      if (!move) {
        this._refreshView();
        return;
      }
      this._executeMove(move);
    }, 580);
  },

  onUndo() {
    if (this.data.aiThinking || this.data.animating || this.data.mode === 'online') return;
    if (!this.history.length) {
      wx.showToast({ title: '已经是开局啦', icon: 'none' });
      return;
    }
    let stepsBack = 1;
    if (this.data.mode === 'ai') {
      const minLen = this.data.mySide === 'b' ? 1 : 0;
      stepsBack = this.data.turn === this.data.mySide ? 2 : 1;
      if (this.history.length - stepsBack < minLen) {
        wx.showToast({ title: '已经是开局啦', icon: 'none' });
        return;
      }
    }
    let snap = null;
    for (let i = 0; i < stepsBack; i++) {
      snap = this.history.pop();
    }
    if (!snap) return;

    this.board = snap.board;
    this.lastMove = snap.lastMove;
    this.selected = null;
    this.legalTargets = [];
    this.hintMove = null;

    this.setData({
      turn: snap.turn,
      stepCount: Math.max(0, this.data.stepCount - stepsBack),
      lastMoveText: snap.lastMoveText || '',
      gameOver: false,
      winnerText: ''
    });
    this._refreshView();
  },

  onHint() {
    if (this.data.gameOver || this.data.aiThinking || this.data.animating || this.data.mode === 'online') return;
    if (this.data.mode === 'ai' && this.data.turn !== this.data.mySide) return;
    const move = chooseBestMove(this.board, this.data.turn, 'medium');
    if (!move) return;
    this.hintMove = move;
    this.selected = { r: move.fromR, c: move.fromC };
    this.legalTargets = getLegalMovesForPiece(this.board, move.fromR, move.fromC);
    this._refreshView();
    const label = PIECE_LABELS[this.board[move.fromR][move.fromC]] || '棋子';
    wx.showToast({ title: `推荐走「${label}」（已标出黄框）`, icon: 'none', duration: 2000 });
  },

  onEnterReview() {
    if (this.data.mode === 'online' || !this.history.length) return;
    this.reviewFrames = this.history.map((snap) => ({
      board: cloneBoard(snap.board),
      turn: snap.turn,
      lastMove: snap.lastMove || null,
      lastMoveText: snap.lastMoveText || ''
    }));
    this.reviewFrames.push({
      board: cloneBoard(this.board),
      turn: this.data.turn,
      lastMove: this.lastMove || null,
      lastMoveText: this.data.lastMoveText || ''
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
    this.selected = null;
    this.legalTargets = [];
    this.hintMove = null;
    this.setData({
      reviewIndex: idx,
      turn: frame.turn,
      stepCount: idx,
      lastMoveText: frame.lastMoveText || ''
    });
    this._refreshView();
  },

  onReviewPrev() {
    if (!this.data.reviewMode) return;
    if (this.data.reviewIndex <= 0) {
      wx.showToast({ title: '已回到开局第一步', icon: 'none' });
      return;
    }
    this._applyReviewFrame(this.data.reviewIndex - 1);
  },

  onReviewNext() {
    if (!this.data.reviewMode) return;
    if (this.data.reviewIndex >= this.data.reviewTotal) {
      wx.showToast({ title: '已是最后一步', icon: 'none' });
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
    if (this._animStartTimer) clearTimeout(this._animStartTimer);
    if (this._animEndTimer) clearTimeout(this._animEndTimer);
    this._animHiddenFrom = null;
    if (this.data.mode === 'online') {
      this._onOnlineRematch();
      return;
    }
    this.board = createInitialBoard();
    this.history = [];
    this.reviewFrames = [];
    this.selected = null;
    this.legalTargets = [];
    this.lastMove = null;
    this.hintMove = null;
    this.setData({
      turn: 'r',
      stepCount: 0,
      lastMoveText: '',
      animating: false,
      movingActive: false,
      movingPiece: null,
      gameOver: false,
      winnerText: '',
      aiThinking: false,
      reviewMode: false,
      reviewIndex: 0,
      reviewTotal: 0
    });
    this._refreshView();
    if (this.data.mode === 'ai' && this.data.mySide === 'b') {
      this._triggerAIMove();
    }
  },

  async _onOnlineRematch() {
    try {
      const room = await callChessRoom('rematch', this.data.roomCode);
      this._applyOnlineRoom(room);
      wx.showToast({ title: '已开启新局', icon: 'success' });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '重开失败', icon: 'none' });
    }
  },

  onOnlineResign() {
    if (this.data.mode !== 'online' || this.data.gameOver) return;
    wx.showModal({
      title: '确认认输',
      content: '确定结束本局并判对方获胜吗？',
      confirmText: '确认认输',
      cancelText: '继续下',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          const room = await callChessRoom('resign', this.data.roomCode);
          this._applyOnlineRoom(room);
        } catch (err) {
          wx.showToast({ title: '操作失败，请重试', icon: 'none' });
        }
      }
    });
  },

  onCopyRoomCode() {
    if (!this.data.roomCode) return;
    wx.setClipboardData({
      data: this.data.roomCode,
      success: () => wx.showToast({ title: `房间号 ${this.data.roomCode} 已复制`, icon: 'success' })
    });
  }
});
