// 益路小助 - 中国象棋规则与三档 AI 全量单元测试
const assert = require('assert');
const {
  createInitialBoard,
  applyMove,
  areKingsFacing,
  isInCheck,
  getLegalMovesForPiece,
  getAllLegalMoves,
  getGameOutcome,
  formatMoveNotation
} = require('../../miniprogram/utils/chess-rules');
const { chooseBestMove } = require('../../miniprogram/utils/chess-ai');

function emptyBoard() {
  return Array.from({ length: 10 }, () => Array(9).fill(''));
}

// 1. 初始开局合法走法总数：中国象棋红方开局恒为 44 种合法走法
const init = createInitialBoard();
const initMoves = getAllLegalMoves(init, 'r');
assert.strictEqual(initMoves.length, 44, `开局红方合法走法应为44，实际=${initMoves.length}`);

// 2. 蹩马腿测试
const bHorse = emptyBoard();
bHorse[0][4] = 'k';
bHorse[9][4] = 'K';
bHorse[5][4] = 'N'; // 红马在 (5,4)
bHorse[4][4] = 'p'; // 上方蹩马腿
const horseMoves = getLegalMovesForPiece(bHorse, 5, 4);
assert(!horseMoves.some((m) => m.toR === 3), '上方蹩马腿时马不能向上跳');
assert(horseMoves.some((m) => m.toR === 7 && m.toC === 3), '未被蹩住的方向应允许跳');

// 3. 塞象眼 + 不过河测试
const bEle = emptyBoard();
bEle[0][3] = 'k';
bEle[9][5] = 'K';
bEle[5][2] = 'B'; // 红相在河边 (5,2)
bEle[6][3] = 'p'; // 右下塞象眼
const eleMoves = getLegalMovesForPiece(bEle, 5, 2);
assert(!eleMoves.some((m) => m.toR < 5), '红相不能过河');
assert(!eleMoves.some((m) => m.toR === 7 && m.toC === 4), '塞象眼时不能向右下飞');
assert(eleMoves.some((m) => m.toR === 7 && m.toC === 0), '未塞眼方向应允许飞');

// 4. 炮隔山打牛测试
const bCannon = emptyBoard();
bCannon[0][3] = 'k';
bCannon[9][5] = 'K';
bCannon[5][1] = 'C';
bCannon[5][3] = 'P'; // 炮架
bCannon[5][6] = 'r'; // 目标黑车
const cannonMoves = getLegalMovesForPiece(bCannon, 5, 1);
assert(cannonMoves.some((m) => m.toR === 5 && m.toC === 6 && m.captured === 'r'), '炮应能隔一子吃黑车');
assert(!cannonMoves.some((m) => m.toR === 5 && m.toC === 5), '炮隔子后不能落空位');

// 5. 将帅照面与防送将过滤测试
const bFace = emptyBoard();
bFace[0][4] = 'k';
bFace[9][4] = 'K';
bFace[5][4] = 'R'; // 中间唯一挡子
assert(!areKingsFacing(bFace));
const rookMoves = getLegalMovesForPiece(bFace, 5, 4);
assert(rookMoves.every((m) => m.toC === 4), '挡住将帅照面的车严禁横向移开');

// 6. 绝杀判定测试（双车错绝杀）
const bMate = emptyBoard();
bMate[0][4] = 'k';
bMate[9][4] = 'K';
bMate[0][0] = 'R'; // 0行将军
bMate[1][1] = 'R'; // 封锁1行
const outcome = getGameOutcome(bMate, 'b');
assert.strictEqual(outcome.over, true, '双车锁死应判绝杀结束');
assert.strictEqual(outcome.winner, 'r');

// 7. 炮/马/兵 过河规则测试
const bPawn = emptyBoard();
bPawn[0][3] = 'k';
bPawn[9][5] = 'K';
bPawn[6][0] = 'P'; // 未过河
bPawn[4][2] = 'P'; // 已过河
assert.strictEqual(getLegalMovesForPiece(bPawn, 6, 0).length, 1, '未过河红兵只能前进一步');
assert.strictEqual(getLegalMovesForPiece(bPawn, 4, 2).length, 3, '过河红兵可前/左/右三向');

// 8. 三档 AI 响应速度与合法性测试
for (const level of ['easy', 'medium', 'hard']) {
  const t0 = Date.now();
  const move = chooseBestMove(init, 'b', level);
  const dt = Date.now() - t0;
  assert(move, `${level} 档 AI 必须返回有效走法`);
  const after = applyMove(init, move);
  assert(!isInCheck(after, 'b'), `${level} 档 AI 不能走出送将步`);
  console.log(`AI [${level}] move: (${move.fromR},${move.fromC})->(${move.toR},${move.toC}) in ${dt}ms`);
}

// 9. 中文象棋标准记谱测试（当头炮：炮二平五）
const notation = formatMoveNotation(init, { fromR: 7, fromC: 7, toR: 7, toC: 4, captured: '' });
assert.strictEqual(notation, '红方：炮二平五', `记谱错误: ${notation}`);

console.log('ALL XIANGQI TESTS PASSED (9/9)!');
