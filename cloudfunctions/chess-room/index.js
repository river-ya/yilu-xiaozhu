// 益路小助 - 中国象棋微信好友联网房间云函数（基于云数据库 chess_rooms 集合）
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const COLLECTION = 'chess_rooms';

function createInitialBoard() {
  return [
    ['r', 'n', 'b', 'a', 'k', 'a', 'b', 'n', 'r'],
    ['', '', '', '', '', '', '', '', ''],
    ['', 'c', '', '', '', '', '', 'c', ''],
    ['p', '', 'p', '', 'p', '', 'p', '', 'p'],
    ['', '', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', '', ''],
    ['P', '', 'P', '', 'P', '', 'P', '', 'P'],
    ['', 'C', '', '', '', '', '', 'C', ''],
    ['', '', '', '', '', '', '', '', ''],
    ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R']
  ];
}

function createGomokuBoard() {
  return Array.from({ length: 13 }, () => Array(13).fill(0));
}

function genRoomCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function sanitizeRoom(doc, openid) {
  let mySide = 'spectator';
  if (openid && doc.redOpenId === openid) mySide = 'r';
  else if (openid && doc.blackOpenId === openid) mySide = 'b';
  return {
    roomCode: doc.roomCode,
    gameType: doc.gameType || 'chess',
    status: doc.status, // waiting | playing | finished
    board: doc.board,
    turn: doc.turn, // chess: r|b; gomoku: 1|2
    lastMove: doc.lastMove || null,
    winner: doc.winner || '',
    reason: doc.reason || '',
    stepCount: doc.stepCount || 0,
    version: doc.version || 1,
    hasBlack: !!doc.blackOpenId,
    mySide
  };
}

exports.main = async (event) => {
  const { action, roomCode: rawCode, payload = {} } = event || {};
  const wxContext = cloud.getWXContext ? cloud.getWXContext() : {};
  const openid = wxContext.OPENID || `guest_${Date.now()}`;
  const roomCode = String(rawCode || '').trim();

  try {
    if (action === 'create') {
      const gameType = payload.gameType === 'gomoku' ? 'gomoku' : 'chess';
      let code = genRoomCode();
      for (let i = 0; i < 5; i++) {
        const exists = await db.collection(COLLECTION).where({ roomCode: code }).limit(1).get();
        if (!exists.data.length) break;
        code = genRoomCode();
      }
      const doc = {
        roomCode: code,
        gameType,
        redOpenId: openid,
        blackOpenId: '',
        status: 'waiting',
        board: gameType === 'gomoku' ? createGomokuBoard() : createInitialBoard(),
        turn: 'r',
        lastMove: null,
        winner: '',
        reason: '',
        stepCount: 0,
        version: 1,
        updatedAt: Date.now()
      };
      await db.collection(COLLECTION).add({ data: doc });
      return { ok: true, room: sanitizeRoom(doc, openid) };
    }

    if (!roomCode) {
      return { ok: false, message: '请输入 4 位数字房间号' };
    }

    const found = await db.collection(COLLECTION).where({ roomCode }).limit(1).get();
    if (!found.data.length) {
      return { ok: false, message: '未找到该房间，请核对 4 位房间号' };
    }
    const doc = found.data[0];

    if (action === 'join') {
      if (doc.redOpenId === openid || doc.blackOpenId === openid) {
        return { ok: true, room: sanitizeRoom(doc, openid) };
      }
      if (doc.blackOpenId) {
        return { ok: false, message: '该房间已满两人，请换一个房间或新建对局' };
      }
      const nextVersion = (doc.version || 1) + 1;
      await db.collection(COLLECTION).doc(doc._id).update({
        data: {
          blackOpenId: openid,
          status: 'playing',
          version: nextVersion,
          updatedAt: Date.now()
        }
      });
      doc.blackOpenId = openid;
      doc.status = 'playing';
      doc.version = nextVersion;
      return { ok: true, room: sanitizeRoom(doc, openid) };
    }

    if (action === 'state') {
      return { ok: true, room: sanitizeRoom(doc, openid) };
    }

    if (action === 'move') {
      const mySide = doc.redOpenId === openid ? 'r' : doc.blackOpenId === openid ? 'b' : '';
      if (!mySide) return { ok: false, message: '您不是本局对弈棋手' };
      if (doc.status !== 'playing') return { ok: false, message: '请等待好友加入后再落子' };
      if (doc.turn !== mySide) return { ok: false, message: '当前轮到对方走棋，请稍候' };
      const expectedRows = doc.gameType === 'gomoku' ? 13 : 10;
      if (!Array.isArray(payload.board) || payload.board.length !== expectedRows) {
        return { ok: false, message: '棋盘数据无效' };
      }

      const nextTurn = mySide === 'r' ? 'b' : 'r';
      const isOver = !!payload.over;
      const nextStatus = isOver ? 'finished' : 'playing';
      const nextVersion = (doc.version || 1) + 1;
      const nextStep = (doc.stepCount || 0) + 1;

      await db.collection(COLLECTION).doc(doc._id).update({
        data: {
          board: payload.board,
          turn: nextTurn,
          lastMove: payload.move || null,
          status: nextStatus,
          winner: isOver ? payload.winner || mySide : '',
          reason: isOver ? payload.reason || '' : '',
          stepCount: nextStep,
          version: nextVersion,
          updatedAt: Date.now()
        }
      });

      doc.board = payload.board;
      doc.turn = nextTurn;
      doc.lastMove = payload.move || null;
      doc.status = nextStatus;
      doc.winner = isOver ? payload.winner || mySide : '';
      doc.reason = isOver ? payload.reason || '' : '';
      doc.stepCount = nextStep;
      doc.version = nextVersion;
      return { ok: true, room: sanitizeRoom(doc, openid) };
    }

    if (action === 'resign') {
      const mySide = doc.redOpenId === openid ? 'r' : doc.blackOpenId === openid ? 'b' : '';
      if (!mySide) return { ok: false, message: '您不是本局棋手' };
      const winner = mySide === 'r' ? 'b' : 'r';
      const reason = mySide === 'r' ? '红方认输，黑方获胜' : '黑方认输，红方获胜';
      const nextVersion = (doc.version || 1) + 1;

      await db.collection(COLLECTION).doc(doc._id).update({
        data: { status: 'finished', winner, reason, version: nextVersion, updatedAt: Date.now() }
      });
      doc.status = 'finished';
      doc.winner = winner;
      doc.reason = reason;
      doc.version = nextVersion;
      return { ok: true, room: sanitizeRoom(doc, openid) };
    }

    if (action === 'rematch') {
      const mySide = doc.redOpenId === openid ? 'r' : doc.blackOpenId === openid ? 'b' : '';
      if (!mySide) return { ok: false, message: '您不是本局棋手' };
      const nextVersion = (doc.version || 1) + 1;
      const freshBoard = doc.gameType === 'gomoku' ? createGomokuBoard() : createInitialBoard();
      const nextStatus = doc.blackOpenId ? 'playing' : 'waiting';

      await db.collection(COLLECTION).doc(doc._id).update({
        data: {
          board: freshBoard,
          turn: 'r',
          lastMove: null,
          status: nextStatus,
          winner: '',
          reason: '',
          stepCount: 0,
          version: nextVersion,
          updatedAt: Date.now()
        }
      });
      doc.board = freshBoard;
      doc.turn = 'r';
      doc.lastMove = null;
      doc.status = nextStatus;
      doc.winner = '';
      doc.reason = '';
      doc.stepCount = 0;
      doc.version = nextVersion;
      return { ok: true, room: sanitizeRoom(doc, openid) };
    }

    return { ok: false, message: '不支持的房间操作' };
  } catch (err) {
    console.error('chess-room 异常：', err);
    const msg = (err && (err.errMsg || err.message)) || '';
    if (msg.includes('DATABASE_COLLECTION_NOT_EXIST') || msg.includes('collection not exists')) {
      return {
        ok: false,
        message: '联机棋室尚未初始化：请在云开发数据库新建名为 chess_rooms 的集合即可使用。'
      };
    }
    return { ok: false, message: '联机服务暂时不可用，请检查云函数 chess-room 是否已上传部署。' };
  }
};
