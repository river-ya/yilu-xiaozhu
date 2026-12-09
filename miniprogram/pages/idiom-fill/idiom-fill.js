const { FILL_LEVELS } = require('../../utils/idiom-data');
const storage = require('../../utils/storage');

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

Page({
  data: {
    fontScale: 'normal',
    levelIndex: 0,
    totalLevels: FILL_LEVELS.length,
    levelLabels: FILL_LEVELS.map((_, i) => `第 ${i + 1} 关`),
    cells: [],
    options: [],
    activeKey: '',
    solved: false,
    hWord: '',
    hMeaning: '',
    vWord: '',
    vMeaning: ''
  },

  onLoad() {
    const saved = storage.getIdiomFillStage();
    const idx = saved >= 0 && saved < FILL_LEVELS.length ? saved : 0;
    this._loadLevel(idx);
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/game/game' }) });
  },

  _loadLevel(idx) {
    const lvl = FILL_LEVELS[idx % FILL_LEVELS.length];
    const answerMap = {};
    const blankSet = {};

    for (let i = 0; i < 4; i++) {
      answerMap[`${lvl.h.row}_${lvl.h.col + i}`] = lvl.h.word[i];
      answerMap[`${lvl.v.row + i}_${lvl.v.col}`] = lvl.v.word[i];
    }
    for (const [r, c] of lvl.blanks) {
      blankSet[`${r}_${c}`] = true;
    }

    this.answerMap = answerMap;
    this.blankSet = blankSet;
    this.filledMap = {};

    const neededChars = lvl.blanks.map(([r, c]) => answerMap[`${r}_${c}`]);
    const pool = shuffle([...neededChars, ...lvl.distractors]).map((ch, i) => ({
      id: `opt_${i}`,
      char: ch,
      used: false
    }));

    const firstBlank = lvl.blanks[0] ? `${lvl.blanks[0][0]}_${lvl.blanks[0][1]}` : '';
    this.optionsPool = pool;

    this.setData({
      levelIndex: idx % FILL_LEVELS.length,
      solved: false,
      activeKey: firstBlank,
      hWord: lvl.h.word,
      hMeaning: lvl.h.meaning,
      vWord: lvl.v.word,
      vMeaning: lvl.v.meaning
    });
    this._renderGrid();
  },

  _renderGrid() {
    const cells = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const key = `${r}_${c}`;
        const ans = this.answerMap[key] || '';
        const isBlank = !!this.blankSet[key];
        const filled = this.filledMap[key] || null;
        cells.push({
          key,
          empty: !ans,
          isBlank,
          char: isBlank ? (filled ? filled.char : '') : ans,
          active: this.data.activeKey === key && !this.data.solved,
          wrong: !!(isBlank && filled && filled.char !== ans && this._allBlanksFilled())
        });
      }
    }
    this.setData({ cells, options: this.optionsPool });
  },

  _allBlanksFilled() {
    return Object.keys(this.blankSet).every((k) => !!this.filledMap[k]);
  },

  _findNextEmptyKey() {
    const keys = Object.keys(this.blankSet);
    return keys.find((k) => !this.filledMap[k]) || '';
  },

  onTapCell(e) {
    if (this.data.solved) return;
    const key = e.currentTarget.dataset.key;
    if (!this.blankSet[key]) return;

    // 如果已填字，点一下撤回该字并选中此格
    if (this.filledMap[key]) {
      const prevOptId = this.filledMap[key].optId;
      delete this.filledMap[key];
      this.optionsPool = this.optionsPool.map((o) => (o.id === prevOptId ? { ...o, used: false } : o));
    }
    this.setData({ activeKey: key });
    this._renderGrid();
  },

  onTapOption(e) {
    if (this.data.solved) return;
    const id = e.currentTarget.dataset.id;
    const opt = this.optionsPool.find((o) => o.id === id);
    if (!opt || opt.used) return;

    let targetKey = this.data.activeKey;
    if (!targetKey || !this.blankSet[targetKey] || this.filledMap[targetKey]) {
      targetKey = this._findNextEmptyKey();
    }
    if (!targetKey) return;

    this.filledMap[targetKey] = { char: opt.char, optId: opt.id };
    this.optionsPool = this.optionsPool.map((o) => (o.id === id ? { ...o, used: true } : o));

    const nextKey = this._findNextEmptyKey();
    this.setData({ activeKey: nextKey });
    this._renderGrid();

    if (this._allBlanksFilled()) {
      const allCorrect = Object.keys(this.blankSet).every(
        (k) => this.filledMap[k] && this.filledMap[k].char === this.answerMap[k]
      );
      if (allCorrect) {
        const nextStage = (this.data.levelIndex + 1) % FILL_LEVELS.length;
        storage.saveIdiomFillStage(nextStage);
        this.setData({ solved: true, activeKey: '' });
        this._renderGrid();
      } else {
        wx.showToast({ title: '有字放错位置啦，点红格可撤回重选', icon: 'none', duration: 2200 });
      }
    }
  },

  onHintOne() {
    if (this.data.solved) return;
    let targetKey = this.data.activeKey;
    if (!targetKey || !this.blankSet[targetKey] || (this.filledMap[targetKey] && this.filledMap[targetKey].char === this.answerMap[targetKey])) {
      targetKey = Object.keys(this.blankSet).find(
        (k) => !this.filledMap[k] || this.filledMap[k].char !== this.answerMap[k]
      );
    }
    if (!targetKey) return;

    // 归还旧错字
    if (this.filledMap[targetKey]) {
      const oldId = this.filledMap[targetKey].optId;
      delete this.filledMap[targetKey];
      this.optionsPool = this.optionsPool.map((o) => (o.id === oldId ? { ...o, used: false } : o));
    }

    const ansChar = this.answerMap[targetKey];
    const matchOpt = this.optionsPool.find((o) => !o.used && o.char === ansChar);
    if (!matchOpt) return;

    this.setData({ activeKey: targetKey });
    this.onTapOption({ currentTarget: { dataset: { id: matchOpt.id } } });
  },

  onPickLevel(e) {
    const idx = Number(e.detail.value || 0);
    if (idx >= 0 && idx < FILL_LEVELS.length) {
      storage.saveIdiomFillStage(idx);
      this._loadLevel(idx);
    }
  },

  onNextLevel() {
    const next = (this.data.levelIndex + 1) % FILL_LEVELS.length;
    this._loadLevel(next);
  },

  onPrevLevel() {
    const prev = (this.data.levelIndex - 1 + FILL_LEVELS.length) % FILL_LEVELS.length;
    this._loadLevel(prev);
  }
});
