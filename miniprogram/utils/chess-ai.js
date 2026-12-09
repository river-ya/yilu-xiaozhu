// 益路小助 - 中国象棋三档本地 AI 引擎（休闲 / 适中 / 进阶，Alpha-Beta 剪枝）
const {
  getSide,
  oppositeSide,
  applyMove,
  getAllLegalMoves
} = require('./chess-rules');

const PIECE_VALUES = {
  k: 10000,
  r: 900,
  c: 450,
  n: 420,
  b: 200,
  a: 200,
  p: 100
};

// 简洁高效的位置加成（以红方视角 row 0=黑底, row 9=红底；黑方自动镜像）
function positionBonus(type, r, c, side) {
  const rr = side === 'r' ? r : 9 - r; // 0 在敌方底线，9 在己方底线
  const centerDist = Math.abs(c - 4);

  if (type === 'p') {
    if (rr <= 4) {
      // 过河兵价值大增，越接近九宫越值钱
      return 85 + (4 - rr) * 14 + (4 - centerDist) * 10;
    }
    return (6 - rr) * 6;
  }
  if (type === 'n') {
    // 马宜出击中路/河口，忌窝边角
    return (4 - centerDist) * 10 + (rr >= 2 && rr <= 6 ? 24 : 0);
  }
  if (type === 'c') {
    // 炮镇中路与巡河
    return (c === 4 ? 26 : (4 - centerDist) * 5) + (rr === 7 || rr === 5 ? 10 : 0);
  }
  if (type === 'r') {
    // 车出直道/肋道/巡河
    return (c === 3 || c === 5 ? 18 : 0) + (rr <= 6 ? 16 : 0);
  }
  if (type === 'a' || type === 'b') {
    return centerDist <= 1 ? 14 : 4;
  }
  return 0;
}

/**
 * 静态局面评分（正分表示对 side 有利）
 */
function evaluateBoard(board, side) {
  let score = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const pSide = getSide(piece);
      const type = piece.toLowerCase();
      const val = (PIECE_VALUES[type] || 0) + positionBonus(type, r, c, pSide);
      score += pSide === side ? val : -val;
    }
  }
  return score;
}

function movePriority(move) {
  if (!move.captured) return 0;
  return PIECE_VALUES[move.captured.toLowerCase()] || 50;
}

/**
 * Alpha-Beta 极小极大搜索（带节点上限防卡顿）
 */
function searchAlphaBeta(board, depth, alpha, beta, maximizing, aiSide, currentSide, state) {
  state.nodes += 1;
  if (depth <= 0 || state.nodes >= state.maxNodes) {
    return evaluateBoard(board, aiSide);
  }

  const moves = getAllLegalMoves(board, currentSide);
  if (moves.length === 0) {
    // 当前走棋方无合法走法（被绝杀或困毙）
    return maximizing ? -9500 - depth * 10 : 9500 + depth * 10;
  }

  moves.sort((a, b) => movePriority(b) - movePriority(a));
  const nextSide = oppositeSide(currentSide);

  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      const nextBoard = applyMove(board, m);
      const val = searchAlphaBeta(nextBoard, depth - 1, alpha, beta, false, aiSide, nextSide, state);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      const nextBoard = applyMove(board, m);
      const val = searchAlphaBeta(nextBoard, depth - 1, alpha, beta, true, aiSide, nextSide, state);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

/**
 * 为指定一方挑选最佳走法
 * @param {Array} board 10x9 棋盘
 * @param {'r'|'b'} aiSide 执棋方
 * @param {'easy'|'medium'|'hard'} level 难度档位
 */
function chooseBestMove(board, aiSide, level = 'medium') {
  const moves = getAllLegalMoves(board, aiSide);
  if (!moves.length) return null;

  moves.sort((a, b) => movePriority(b) - movePriority(a));
  const nextSide = oppositeSide(aiSide);

  const depthMap = { easy: 1, medium: 2, hard: 3 };
  const maxNodesMap = { easy: 600, medium: 3500, hard: 12000 };
  const depth = depthMap[level] || 2;
  const state = { nodes: 0, maxNodes: maxNodesMap[level] || 3500 };

  const scored = [];
  let alpha = -Infinity;
  const beta = Infinity;

  for (const m of moves) {
    const nextBoard = applyMove(board, m);
    let val;
    if (depth === 1) {
      val = evaluateBoard(nextBoard, aiSide);
    } else {
      val = searchAlphaBeta(nextBoard, depth - 1, alpha, beta, false, aiSide, nextSide, state);
    }
    // 给同等分值加入极微小随机扰动，避免每局走法一模一样
    const jitter = level === 'easy' ? Math.random() * 65 : Math.random() * 8;
    scored.push({ move: m, score: val + jitter });
    if (val > alpha && level !== 'easy') alpha = val;
  }

  scored.sort((a, b) => b.score - a.score);

  if (level === 'easy' && scored.length >= 3) {
    // 休闲档在前 3 个候选里随机挑一个，既有来回又给长辈留出赢棋空间
    const idx = Math.floor(Math.random() * Math.min(3, scored.length));
    return scored[idx].move;
  }

  return scored[0].move;
}

module.exports = {
  evaluateBoard,
  chooseBestMove
};
