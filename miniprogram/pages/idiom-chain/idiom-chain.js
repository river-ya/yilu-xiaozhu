const { CHAIN_IDIOMS } = require('../../utils/idiom-data');
const { callAIGateway } = require('../../utils/ai');

Page({
  data: {
    fontScale: 'normal',
    score: 0,
    needChar: '',
    records: [],
    inputVal: '',
    hinting: false,
    scrollId: ''
  },

  onLoad() {
    this._startNew();
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/game/game' }) });
  },

  /**
   * 计算某个成语的尾字在词库中还剩多少条未用成语可接（避免电脑出“死胡同”字）
   */
  _countNextOptions(word, excludeSet) {
    const tail = word[word.length - 1];
    let n = 0;
    for (const item of CHAIN_IDIOMS) {
      if (item.w !== word && !excludeSet.has(item.w) && item.w[0] === tail) n += 1;
    }
    return n;
  },

  _pickStarter() {
    const empty = new Set();
    const rich = CHAIN_IDIOMS.filter((item) => this._countNextOptions(item.w, empty) >= 2);
    const list = rich.length ? rich : CHAIN_IDIOMS;
    return list[Math.floor(Math.random() * list.length)];
  },

  /**
   * 电脑接龙选词：优先挑尾字后续可接数量多的活路成语，保证玩家和提示都能顺畅接下去
   */
  _pickAiReply(headChar) {
    const candidates = CHAIN_IDIOMS.filter((i) => !this.usedSet.has(i.w) && i.w[0] === headChar);
    if (!candidates.length) return null;
    const withDegree = candidates.map((item) => ({
      item,
      deg: this._countNextOptions(item.w, this.usedSet)
    }));
    const alive = withDegree.filter((x) => x.deg > 0);
    const pool = alive.length ? alive : withDegree;
    pool.sort((a, b) => b.deg - a.deg);
    const topK = pool.slice(0, Math.min(3, pool.length));
    return topK[Math.floor(Math.random() * topK.length)].item;
  },

  _startNew() {
    const first = this._pickStarter();
    this.usedSet = new Set([first.w]);
    const tail = first.w[first.w.length - 1];

    this.setData({
      score: 0,
      needChar: tail,
      inputVal: '',
      hinting: false,
      records: [
        { id: `r_${Date.now()}`, who: 'ai', word: first.w, meaning: first.m }
      ],
      scrollId: 'chain-bottom'
    });
  },

  onRestart() {
    this._startNew();
    wx.showToast({ title: '已开启新一轮接龙', icon: 'none' });
  },

  onInput(e) {
    this.setData({ inputVal: e.detail.value });
  },

  async onHint() {
    if (this.data.hinting) return;
    const need = this.data.needChar;
    const currentInput = String(this.data.inputVal || '').trim();

    // 1. 优先从本地词库找未用且尽量与当前输入框不同的活路成语
    const matches = CHAIN_IDIOMS.filter((item) => !this.usedSet.has(item.w) && item.w[0] === need);
    if (matches.length) {
      const other = matches.find((m) => m.w !== currentInput) || matches[0];
      this.setData({ inputVal: other.w });
      wx.showToast({ title: `试试「${other.w}」`, icon: 'none' });
      return;
    }

    // 2. 若遇到生僻尾字本地词库没有，自动调用云端免费大模型给一个真实成语兜底
    this.setData({ hinting: true });
    wx.showLoading({ title: '正在想成语…' });
    try {
      const res = await callAIGateway('chat', {
        text: `请只回答一个以“${need}”字开头的常见四字中文成语，只要这四个汉字，不要任何标点、解释或多余文字。`
      });
      const raw = String((res && res.text) || '').replace(/[^\u4e00-\u9fa5]/g, '');
      const idx = raw.indexOf(need);
      const picked = idx >= 0 && raw.length >= idx + 4 ? raw.slice(idx, idx + 4) : '';
      if (picked && picked.length === 4 && picked[0] === need && !this.usedSet.has(picked)) {
        this.setData({ inputVal: picked });
        wx.showToast({ title: `试试「${picked}」`, icon: 'none' });
      } else {
        wx.showToast({ title: `「${need}」字较难接，可点右上角重开一轮`, icon: 'none', duration: 2200 });
      }
    } catch (e) {
      wx.showToast({ title: `「${need}」字较难接，可点右上角重开一轮`, icon: 'none', duration: 2200 });
    } finally {
      wx.hideLoading();
      this.setData({ hinting: false });
    }
  },

  onSubmit() {
    const word = String(this.data.inputVal || '').trim().replace(/\s+/g, '');
    if (!word) return;
    if (!/^[\u4e00-\u9fa5]{4,6}$/.test(word)) {
      wx.showToast({ title: '请输入四字中文成语', icon: 'none' });
      return;
    }
    if (word[0] !== this.data.needChar) {
      wx.showToast({ title: `需要以「${this.data.needChar}」字开头哦`, icon: 'none' });
      return;
    }
    if (this.usedSet.has(word)) {
      wx.showToast({ title: '这个成语刚才用过啦，换一个吧', icon: 'none' });
      return;
    }

    const foundUser = CHAIN_IDIOMS.find((i) => i.w === word);
    this.usedSet.add(word);

    const userRec = {
      id: `r_${Date.now()}_u`,
      who: 'user',
      word,
      meaning: foundUser ? foundUser.m : '妙手好词！'
    };

    const nextList = [...this.data.records, userRec];
    const nextScore = this.data.score + 1;
    const userTail = word[word.length - 1];

    // 电脑优先挑尾字后续可接的活路成语
    const aiMatch = this._pickAiReply(userTail);

    if (aiMatch) {
      this.usedSet.add(aiMatch.w);
      const aiRec = {
        id: `r_${Date.now()}_a`,
        who: 'ai',
        word: aiMatch.w,
        meaning: aiMatch.m
      };
      this.setData({
        score: nextScore,
        needChar: aiMatch.w[aiMatch.w.length - 1],
        inputVal: '',
        records: [...nextList, aiRec],
        scrollId: 'chain-bottom'
      });
    } else {
      const fresh = this._pickStarter();
      this.usedSet.add(fresh.w);
      const praiseRec = {
        id: `r_${Date.now()}_p`,
        who: 'ai',
        word: fresh.w,
        meaning: `您真博学，「${userTail}」字难住我啦！为您重起一龙：${fresh.m}`
      };
      this.setData({
        score: nextScore,
        needChar: fresh.w[fresh.w.length - 1],
        inputVal: '',
        records: [...nextList, praiseRec],
        scrollId: 'chain-bottom'
      });
    }
  }
});
