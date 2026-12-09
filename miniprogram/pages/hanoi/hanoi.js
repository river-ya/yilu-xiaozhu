// 益路小助 - 汉诺塔益智小游戏（附清晰规则引导 + 任意局面最优一步提示）
const PEG_NAMES = ['左柱', '中柱', '右柱'];

const LEVELS = [
  { count: 3, name: '3 层入门', minSteps: 7, desc: '最少 7 步，轻松上手' },
  { count: 4, name: '4 层适中', minSteps: 15, desc: '最少 15 步，活动脑筋' },
  { count: 5, name: '5 层进阶', minSteps: 31, desc: '最少 31 步，锻炼规划' },
  { count: 6, name: '6 层挑战', minSteps: 63, desc: '最少 63 步，高手进阶' }
];

// 柔和护眼配色（1 号最小 -> 6 号最大）
const DISC_COLORS = [
  '',
  '#C85A4A', // 1 暖红
  '#D98A2B', // 2 琥珀
  '#3A8E7A', // 3 青绿
  '#4A7FA8', // 4 雅蓝
  '#7D649E', // 5 丁香紫
  '#8C6244'  // 6 檀木棕
];

function createInitialPegs(n) {
  const left = [];
  for (let d = n; d >= 1; d--) left.push(d);
  return [left, [], []];
}

function clonePegs(pegs) {
  return pegs.map((p) => p.slice());
}

/**
 * 任意合法局面下的最优下一步求解（O(n) 递归）
 */
function findOptimalNextMove(pegs, n, target = 2) {
  const pos = {};
  for (let p = 0; p < 3; p++) {
    for (const d of pegs[p]) pos[d] = p;
  }
  function solve(k, dst) {
    if (k <= 0) return null;
    const cur = pos[k];
    if (cur === dst) return solve(k - 1, dst);
    const aux = 3 - cur - dst;
    const sub = solve(k - 1, aux);
    if (sub) return sub;
    return { from: cur, to: dst, disc: k };
  }
  return solve(n, target);
}

Page({
  data: {
    fontScale: 'normal',
    // intro（规则说明 + 选层数）| play（对局屏）
    step: 'intro',
    levels: LEVELS,
    discCount: 3,
    minSteps: 7,
    levelName: '3 层入门',
    moves: 0,
    selectedPeg: -1,
    hintFrom: -1,
    hintTo: -1,
    won: false,
    statusText: '点击任意柱子，拿起最上面的圆盘',
    // 展示给规则屏的 3 层示意盘
    demoDiscs: [
      { size: 1, widthPct: 44, color: DISC_COLORS[1] },
      { size: 2, widthPct: 68, color: DISC_COLORS[2] },
      { size: 3, widthPct: 92, color: DISC_COLORS[3] }
    ],
    pegsView: [],
    hasStarted: false
  },

  onLoad() {
    this.pegs = createInitialPegs(3);
    this.history = [];
    this._syncView();
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
  },

  onBack() {
    if (this.data.step === 'play') {
      this.setData({ step: 'intro' });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/game/game' }) });
  },

  onSelectLevel(e) {
    const count = Number(e.currentTarget.dataset.count) || 3;
    const info = LEVELS.find((l) => l.count === count) || LEVELS[0];
    this.setData({
      discCount: info.count,
      minSteps: info.minSteps,
      levelName: info.name
    });
  },

  onStartGame() {
    const count = this.data.discCount;
    const info = LEVELS.find((l) => l.count === count) || LEVELS[0];
    this.pegs = createInitialPegs(count);
    this.history = [];
    this.setData({
      step: 'play',
      hasStarted: true,
      minSteps: info.minSteps,
      levelName: info.name,
      moves: 0,
      selectedPeg: -1,
      hintFrom: -1,
      hintTo: -1,
      won: false,
      statusText: '点击左柱，拿起最上面的 1 号圆盘'
    });
    this._syncView();
  },

  onOpenRules() {
    wx.showModal({
      title: '汉诺塔玩法规则',
      content:
        '1. 目标：把左侧柱子上的所有圆盘，全部移到右侧柱子。\n' +
        '2. 操作：先点要拿起的柱子，再点要放下的柱子；每次只能移动最上面的 1 个圆盘。\n' +
        '3. 限制：大圆盘不能压在小圆盘上面（数字大的不能放在数字小的上面）。',
      showCancel: false,
      confirmText: '明白了'
    });
  },

  _syncView() {
    const n = this.data.discCount;
    const selectedPeg = this.data.selectedPeg;
    const hintFrom = this.data.hintFrom;
    const hintTo = this.data.hintTo;

    const pegsView = this.pegs.map((stack, pegIdx) => {
      // stack 为底到顶；WXML 渲染使用 column-reverse 或从顶到底，这里反转成从顶到底最直观
      const topToBottom = stack.slice().reverse().map((size, idx) => {
        const isTop = idx === 0;
        const lifted = isTop && selectedPeg === pegIdx;
        // 宽度在 34% ~ 92% 间按层数均匀递增
        const minW = 36;
        const maxW = 92;
        const widthPct = n <= 1 ? maxW : Math.round(minW + ((size - 1) / (n - 1)) * (maxW - minW));
        return {
          size,
          widthPct,
          color: DISC_COLORS[size] || '#1F6E5C',
          lifted
        };
      });

      return {
        index: pegIdx,
        name: PEG_NAMES[pegIdx],
        isTarget: pegIdx === 2,
        isSelected: selectedPeg === pegIdx,
        isHintFrom: hintFrom === pegIdx,
        isHintTo: hintTo === pegIdx,
        discs: topToBottom
      };
    });

    this.setData({ pegsView });
  },

  onTapPeg(e) {
    if (this.data.won) return;
    const pegIdx = Number(e.currentTarget.dataset.peg);
    const selected = this.data.selectedPeg;

    // 1. 当前未拿起任何圆盘 -> 尝试拿起该柱最顶层圆盘
    if (selected === -1) {
      const stack = this.pegs[pegIdx];
      if (!stack.length) {
        wx.showToast({ title: `${PEG_NAMES[pegIdx]}目前是空的`, icon: 'none' });
        return;
      }
      const topDisc = stack[stack.length - 1];
      this.setData({
        selectedPeg: pegIdx,
        statusText: `已拿起「${topDisc} 号圆盘」，点目标柱子放下`
      });
      this._syncView();
      return;
    }

    // 2. 点击同一根柱子 -> 放回原处
    if (selected === pegIdx) {
      this.setData({
        selectedPeg: -1,
        statusText: '已放回，点击任意柱子拿起最上面的圆盘'
      });
      this._syncView();
      return;
    }

    // 3. 尝试从 selected 移动到 pegIdx
    const fromStack = this.pegs[selected];
    const toStack = this.pegs[pegIdx];
    const movingDisc = fromStack[fromStack.length - 1];
    const targetTop = toStack.length ? toStack[toStack.length - 1] : Infinity;

    if (movingDisc > targetTop) {
      wx.showToast({
        title: `不能把 ${movingDisc} 号大盘压在 ${targetTop} 号小盘上`,
        icon: 'none',
        duration: 1800
      });
      return;
    }

    // 合法移动
    this.history.push(clonePegs(this.pegs));
    fromStack.pop();
    toStack.push(movingDisc);
    const nextMoves = this.data.moves + 1;
    const won = this.pegs[2].length === this.data.discCount;

    this.setData({
      moves: nextMoves,
      selectedPeg: -1,
      hintFrom: -1,
      hintTo: -1,
      won,
      statusText: won
        ? (nextMoves === this.data.minSteps ? `完美通关！刚好用了最少 ${nextMoves} 步` : `挑战成功！共用了 ${nextMoves} 步`)
        : `已将 ${movingDisc} 号盘从${PEG_NAMES[selected]}移到${PEG_NAMES[pegIdx]}`
    });
    this._syncView();

    if (won) {
      const hasNext = this.data.discCount < 6;
      const tip =
        nextMoves === this.data.minSteps
          ? `太棒了！您用最少步数（${nextMoves} 步）完成了 ${this.data.discCount} 层汉诺塔！`
          : `恭喜完成 ${this.data.discCount} 层汉诺塔！共用 ${nextMoves} 步（最少只需 ${this.data.minSteps} 步）。`;
      wx.showModal({
        title: '挑战成功',
        content: tip,
        confirmText: hasNext ? `挑战 ${this.data.discCount + 1} 层` : '再玩一次',
        cancelText: '再玩本层',
        success: (res) => {
          if (res.confirm && hasNext) {
            const nextCount = this.data.discCount + 1;
            const info = LEVELS.find((l) => l.count === nextCount) || LEVELS[0];
            this.setData({ discCount: info.count, minSteps: info.minSteps, levelName: info.name });
            this.onStartGame();
          } else {
            this.onStartGame();
          }
        }
      });
    }
  },

  onUndo() {
    if (!this.history.length) {
      wx.showToast({ title: '已经是初始状态啦', icon: 'none' });
      return;
    }
    this.pegs = this.history.pop();
    this.setData({
      moves: Math.max(0, this.data.moves - 1),
      selectedPeg: -1,
      hintFrom: -1,
      hintTo: -1,
      won: false,
      statusText: '已悔棋一步，请继续移动'
    });
    this._syncView();
  },

  onHint() {
    if (this.data.won) return;
    const step = findOptimalNextMove(this.pegs, this.data.discCount, 2);
    if (!step) return;
    this.setData({
      selectedPeg: step.from,
      hintFrom: step.from,
      hintTo: step.to,
      statusText: `提示：把${PEG_NAMES[step.from]}的 ${step.disc} 号盘移到${PEG_NAMES[step.to]}`
    });
    this._syncView();
  },

  onRestart() {
    this.onStartGame();
  }
});
