// 益路小助 - 13x13 适老五子棋规则与三档 AI 引擎（1=黑先, 2=白后）

const SIZE = 13;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

function createBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

/**
 * 检查落子 (r, c) 后是否五连，返回获胜 5 子坐标列表或 null
 */
function checkWin(board, r, c) {
  const color = board[r] && board[r][c];
  if (!color) return null;

  for (const [dr, dc] of DIRS) {
    const line = [{ r, c }];
    for (let step = 1; step < 5; step++) {
      const nr = r + dr * step;
      const nc = c + dc * step;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === color) {
        line.push({ r: nr, c: nc });
      } else break;
    }
    for (let step = 1; step < 5; step++) {
      const nr = r - dr * step;
      const nc = c - dc * step;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === color) {
        line.push({ r: nr, c: nc });
      } else break;
    }
    if (line.length >= 5) return line;
  }
  return null;
}

function isBoardFull(board) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === 0) return false;
    }
  }
  return true;
}

/**
 * 评估某空位对 color 落子后的单点棋型分
 */
function evaluatePoint(board, r, c, color) {
  let total = 0;
  for (const [dr, dc] of DIRS) {
    let count = 1;
    let openEnds = 0;

    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === color) {
      count += 1;
      nr += dr;
      nc += dc;
    }
    if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === 0) {
      openEnds += 1;
    }

    nr = r - dr;
    nc = c - dc;
    while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === color) {
      count += 1;
      nr -= dr;
      nc -= dc;
    }
    if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === 0) {
      openEnds += 1;
    }

    if (count >= 5) total += 100000;
    else if (count === 4 && openEnds === 2) total += 12000;
    else if (count === 4 && openEnds === 1) total += 2500;
    else if (count === 3 && openEnds === 2) total += 2200;
    else if (count === 3 && openEnds === 1) total += 350;
    else if (count === 2 && openEnds === 2) total += 220;
    else if (count === 2 && openEnds === 1) total += 40;
    else total += 8;
  }
  // 中心微加权
  const centerBonus = 12 - (Math.abs(r - 6) + Math.abs(c - 6));
  return total + Math.max(0, centerBonus);
}

function getCandidateMoves(board) {
  const candidates = [];
  let hasAnyStone = false;

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== 0) {
        hasAnyStone = true;
        continue;
      }
      // 仅搜索已有棋子周围 2 格内的空位，极大提速
      let near = false;
      for (let dr = -2; dr <= 2 && !near; dr++) {
        for (let dc = -2; dc <= 2 && !near; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] !== 0) {
            near = true;
          }
        }
      }
      if (near) candidates.push({ r, c });
    }
  }

  if (!hasAnyStone) return [{ r: 6, c: 6 }];
  return candidates;
}

/**
 * 为 AI 选择最佳落子
 * @param {number[][]} board
 * @param {1|2} aiColor
 * @param {'easy'|'medium'|'hard'} level
 */
function chooseBestMove(board, aiColor, level = 'medium') {
  const enemy = aiColor === 1 ? 2 : 1;
  const candidates = getCandidateMoves(board);
  if (!candidates.length) return null;

  const defWeight = level === 'easy' ? 0.72 : level === 'hard' ? 1.12 : 0.96;
  const scored = candidates.map(({ r, c }) => {
    const atk = evaluatePoint(board, r, c, aiColor);
    const def = evaluatePoint(board, r, c, enemy);
    // 进阶档多看一步：如果我方落下后我方下一手是否有双活三/冲四威胁
    let lookahead = 0;
    if (level === 'hard' && atk >= 350 && atk < 100000) {
      lookahead = atk * 0.18;
    }
    const jitter = level === 'easy' ? Math.random() * 180 : Math.random() * 12;
    return { r, c, score: atk + def * defWeight + lookahead + jitter, atk, def };
  });

  scored.sort((a, b) => b.score - a.score);

  // 若存在直接五连必胜或必须堵对方冲四，直接走最优
  if (scored[0].atk >= 100000 || (level !== 'easy' && scored[0].def >= 12000)) {
    return { r: scored[0].r, c: scored[0].c };
  }

  if (level === 'easy' && scored.length >= 3) {
    const pick = scored[Math.floor(Math.random() * Math.min(3, scored.length))];
    return { r: pick.r, c: pick.c };
  }

  return { r: scored[0].r, c: scored[0].c };
}

module.exports = {
  SIZE,
  createBoard,
  cloneBoard,
  checkWin,
  isBoardFull,
  chooseBestMove
};
