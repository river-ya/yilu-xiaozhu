// 益路小助 - 中国象棋正规规则引擎（9列 x 10行，黑在上 row 0~4，红在下 row 5~9）
// 棋子编码：红方大写 R N B A K C P，黑方小写 r n b a k c p，空位 ''

const PIECE_LABELS = {
  K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵',
  k: '将', a: '士', b: '象', n: '马', r: '车', c: '炮', p: '卒'
};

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

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

function getSide(piece) {
  if (!piece) return '';
  return piece >= 'A' && piece <= 'Z' ? 'r' : 'b';
}

function oppositeSide(side) {
  return side === 'r' ? 'b' : 'r';
}

function inBounds(r, c) {
  return r >= 0 && r < 10 && c >= 0 && c < 9;
}

function inPalace(r, c, side) {
  if (c < 3 || c > 5) return false;
  return side === 'r' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

function findKing(board, side) {
  const target = side === 'r' ? 'K' : 'k';
  for (let r = 0; r < 10; r++) {
    for (let c = 3; c <= 5; c++) {
      if (board[r][c] === target) return { r, c };
    }
  }
  return null;
}

/**
 * 判断将帅是否在同一列且中间无任何棋子（飞将照面违规）
 */
function areKingsFacing(board) {
  const rk = findKing(board, 'r');
  const bk = findKing(board, 'b');
  if (!rk || !bk || rk.c !== bk.c) return false;
  for (let r = bk.r + 1; r < rk.r; r++) {
    if (board[r][rk.c]) return false;
  }
  return true;
}

/**
 * 生成单个棋子的伪合法走法（未过滤送将）
 */
function generatePseudoMoves(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const side = getSide(piece);
  const type = piece.toLowerCase();
  const moves = [];

  const pushIfValid = (nr, nc) => {
    if (!inBounds(nr, nc)) return;
    if (getSide(board[nr][nc]) === side) return;
    moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: board[nr][nc] || '' });
  };

  if (type === 'r') {
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = board[nr][nc];
        if (!target) {
          moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: '' });
        } else {
          if (getSide(target) !== side) {
            moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: target });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === 'c') {
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      let jumped = false;
      while (inBounds(nr, nc)) {
        const target = board[nr][nc];
        if (!jumped) {
          if (!target) {
            moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: '' });
          } else {
            jumped = true;
          }
        } else if (target) {
          if (getSide(target) !== side) {
            moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: target });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === 'n') {
    // 马走日 + 蹩马腿
    const steps = [
      [-2, -1, -1, 0], [-2, 1, -1, 0],
      [2, -1, 1, 0], [2, 1, 1, 0],
      [-1, -2, 0, -1], [1, -2, 0, -1],
      [-1, 2, 0, 1], [1, 2, 0, 1]
    ];
    for (const [dr, dc, lr, lc] of steps) {
      const legR = r + lr;
      const legC = c + lc;
      if (inBounds(legR, legC) && !board[legR][legC]) {
        pushIfValid(r + dr, c + dc);
      }
    }
  } else if (type === 'b') {
    // 相/象走田 + 塞象眼 + 不过河
    const steps = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
    for (const [dr, dc] of steps) {
      const nr = r + dr;
      const nc = c + dc;
      const eyeR = r + dr / 2;
      const eyeC = c + dc / 2;
      if (!inBounds(nr, nc)) continue;
      if (side === 'r' && nr < 5) continue;
      if (side === 'b' && nr > 4) continue;
      if (!board[eyeR][eyeC]) pushIfValid(nr, nc);
    }
  } else if (type === 'a') {
    const steps = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (const [dr, dc] of steps) {
      const nr = r + dr;
      const nc = c + dc;
      if (inPalace(nr, nc, side)) pushIfValid(nr, nc);
    }
  } else if (type === 'k') {
    const steps = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of steps) {
      const nr = r + dr;
      const nc = c + dc;
      if (inPalace(nr, nc, side)) pushIfValid(nr, nc);
    }
  } else if (type === 'p') {
    const forward = side === 'r' ? -1 : 1;
    pushIfValid(r + forward, c);
    const crossed = side === 'r' ? r <= 4 : r >= 5;
    if (crossed) {
      pushIfValid(r, c - 1);
      pushIfValid(r, c + 1);
    }
  }

  return moves;
}

function applyMove(board, move) {
  const next = cloneBoard(board);
  next[move.toR][move.toC] = next[move.fromR][move.fromC];
  next[move.fromR][move.fromC] = '';
  return next;
}

/**
 * 判断某一方是否正被对方将军（含将帅照面）
 */
function isInCheck(board, side) {
  const king = findKing(board, side);
  if (!king) return true;
  if (areKingsFacing(board)) return true;

  const enemy = oppositeSide(side);
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      if (getSide(board[r][c]) !== enemy) continue;
      const moves = generatePseudoMoves(board, r, c);
      for (const m of moves) {
        if (m.toR === king.r && m.toC === king.c) return true;
      }
    }
  }
  return false;
}

/**
 * 获取某位置棋子的所有严格合法走法（自动排除送将、照面）
 */
function getLegalMovesForPiece(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const side = getSide(piece);
  const pseudo = generatePseudoMoves(board, r, c);
  return pseudo.filter((m) => {
    const next = applyMove(board, m);
    return !isInCheck(next, side);
  });
}

/**
 * 获取某一方全局所有严格合法走法
 */
function getAllLegalMoves(board, side) {
  const all = [];
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      if (getSide(board[r][c]) === side) {
        const list = getLegalMovesForPiece(board, r, c);
        for (const m of list) all.push(m);
      }
    }
  }
  return all;
}

/**
 * 判断当前轮到走棋的一方是否已输（被将死或无合法走法困毙）
 */
function getGameOutcome(board, sideToMove) {
  const redKing = findKing(board, 'r');
  const blackKing = findKing(board, 'b');
  if (!redKing) return { over: true, winner: 'b', reason: '红帅被吃，黑方获胜' };
  if (!blackKing) return { over: true, winner: 'r', reason: '黑将被吃，红方获胜' };

  const legal = getAllLegalMoves(board, sideToMove);
  const inCheck = isInCheck(board, sideToMove);
  if (legal.length === 0) {
    const winner = oppositeSide(sideToMove);
    const winnerLabel = winner === 'r' ? '红方' : '黑方';
    return {
      over: true,
      winner,
      inCheck,
      reason: inCheck ? `绝杀！${winnerLabel}获胜` : `困毙！${winnerLabel}获胜`
    };
  }
  return { over: false, winner: '', inCheck, reason: '' };
}

const RED_COLS = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const BLACK_COLS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const RED_STEPS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/**
 * 将一步棋转为老同志熟悉的标准中国象棋中文记谱（如“炮二平五”“马8进7 吃兵”）
 */
function formatMoveNotation(boardBefore, move) {
  if (!boardBefore || !move) return '';
  const piece = boardBefore[move.fromR] && boardBefore[move.fromR][move.fromC];
  if (!piece) return '';
  const side = getSide(piece);
  const label = PIECE_LABELS[piece] || '';
  const type = piece.toLowerCase();

  const cols = side === 'r' ? RED_COLS : BLACK_COLS;
  const fromColStr = cols[move.fromC];
  const toColStr = cols[move.toC];

  let action = '平';
  let targetStr = toColStr;
  const dr = move.toR - move.fromR;
  const isForward = side === 'r' ? dr < 0 : dr > 0;
  const isStraightPiece = type === 'r' || type === 'c' || type === 'p' || type === 'k';

  if (dr === 0) {
    action = '平';
    targetStr = toColStr;
  } else {
    action = isForward ? '进' : '退';
    if (isStraightPiece) {
      const dist = Math.abs(dr);
      targetStr = side === 'r' ? RED_STEPS[dist] : String(dist);
    } else {
      targetStr = toColStr;
    }
  }

  const sideName = side === 'r' ? '红方' : '黑方';
  const capturedLabel = move.captured ? PIECE_LABELS[move.captured] : '';
  const captureNote = capturedLabel ? `（吃${capturedLabel}）` : '';
  return `${sideName}：${label}${fromColStr}${action}${targetStr}${captureNote}`;
}

module.exports = {
  PIECE_LABELS,
  createInitialBoard,
  cloneBoard,
  getSide,
  oppositeSide,
  applyMove,
  areKingsFacing,
  isInCheck,
  getLegalMovesForPiece,
  getAllLegalMoves,
  getGameOutcome,
  formatMoveNotation
};
