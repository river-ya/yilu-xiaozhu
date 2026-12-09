const storage = require('../../utils/storage');
const { callAIGateway } = require('../../utils/ai');
const { player } = require('../../utils/tts');

const DEFAULT_MOODS = ['舒心', '平静', '欣喜', '怀旧', '充实', '随笔'];
const MAX_IMAGES = 6;
const MAX_AUDIO_SEC = 120;

function persistMediaFile(tempPath, subDir = 'img', ext = 'jpg') {
  return new Promise((resolve) => {
    const saveLocal = () => {
      wx.getFileSystemManager().saveFile({
        tempFilePath: tempPath,
        success: (res) => resolve(res.savedFilePath || tempPath),
        fail: () => resolve(tempPath)
      });
    };

    try {
      const app = getApp();
      if (wx.cloud && app && app.globalData && app.globalData.cloudReady) {
        const cloudPath = `diary-media/${subDir}_${Date.now()}_${Math.floor(Math.random() * 10000)}.${ext}`;
        wx.cloud.uploadFile({
          cloudPath,
          filePath: tempPath,
          success: (upRes) => {
            if (upRes && upRes.fileID) resolve(upRes.fileID);
            else saveLocal();
          },
          fail: saveLocal
        });
        return;
      }
    } catch (e) {}
    saveLocal();
  });
}

Page({
  data: {
    fontScale: 'normal',
    // 分屏步骤：cover（横滑封面）| calendar（按月日历记录）| mood（选心情）| write（写作）| detail（阅读）
    step: 'cover',
    todayDay: '07',
    todayYM: '',
    todayKey: '',
    calYear: 2026,
    calMonth: 12,
    calMonthPicker: '2026-12',
    calDays: [],
    calMonthWrittenDays: 0,
    calYearCount: 0,
    selectedDateKey: '',
    selectedDayDiaries: [],
    detailFrom: 'cover',
    moodOptions: DEFAULT_MOODS,
    selectedMood: '舒心',
    editingId: '',
    title: '',
    content: '',
    images: [],
    audioPath: '',
    audioDuration: 0,
    recording: false,
    recordSec: 0,
    polishing: false,
    canRevertPolish: false,
    playingAudioKey: '',
    readingTts: false,
    diaries: [],
    currentDetail: null
  },

  onLoad() {
    this._initDate();
    this._initRecorder();
    this._loadData();
  },

  onShow() {
    const app = getApp();
    this.setData({ fontScale: app.globalData.fontScale });
    this._loadData();
  },

  onUnload() {
    this._stopAllAudio();
    this._clearRecTimer();
    if (this.data.recording && this.recorder) {
      try { this.recorder.stop(); } catch (e) {}
    }
  },

  _initDate() {
    const now = new Date();
    const pad = (n) => (n < 10 ? '0' + n : '' + n);
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const todayKey = `${y}-${pad(m)}-${pad(d)}`;
    this.setData({
      todayDay: pad(d),
      todayYM: `${y}年${m}月`,
      todayKey,
      calYear: y,
      calMonth: m,
      calMonthPicker: `${y}-${pad(m)}`,
      selectedDateKey: todayKey
    });
  },

  _extractDateKey(item) {
    if (item.dateKey) return item.dateKey;
    const m = String(item.dateLabel || '').match(/(\d+)年(\d+)月(\d+)日/);
    if (!m) return this.data.todayKey;
    const pad = (n) => (Number(n) < 10 ? '0' + Number(n) : '' + Number(n));
    return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  },

  _loadData() {
    const custom = storage.getCustomMoods();
    const merged = [...DEFAULT_MOODS];
    for (const m of custom) {
      if (!merged.includes(m)) merged.push(m);
    }
    const diaries = storage.getDiaries().map((item) => {
      const dateKey = this._extractDateKey(item);
      const parts = dateKey.split('-');
      const day = parts[2] || this.data.todayDay;
      const ym = parts.length >= 2 ? `${parts[0]}年${Number(parts[1])}月` : this.data.todayYM;
      return { ...item, dateKey, cardDay: day, cardYM: ym };
    });
    this.setData({ moodOptions: merged, diaries }, () => {
      this._buildCalendar();
    });
  },

  _buildCalendar() {
    const y = this.data.calYear;
    const m = this.data.calMonth;
    const pad = (n) => (n < 10 ? '0' + n : '' + n);
    const diaries = this.data.diaries || [];

    const byDate = {};
    let calYearCount = 0;
    const yearPrefix = `${y}-`;
    for (const d of diaries) {
      const k = d.dateKey;
      if (!k) continue;
      if (!byDate[k]) byDate[k] = [];
      byDate[k].push(d);
      if (k.startsWith(yearPrefix)) calYearCount += 1;
    }

    const firstWeekday = new Date(y, m - 1, 1).getDay(); // 0=周日
    const totalDays = new Date(y, m, 0).getDate();
    const cells = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ empty: true, key: `e_${i}` });
    }

    let calMonthWrittenDays = 0;
    for (let day = 1; day <= totalDays; day++) {
      const dateKey = `${y}-${pad(m)}-${pad(day)}`;
      const list = byDate[dateKey] || [];
      const hasDiary = list.length > 0;
      if (hasDiary) calMonthWrittenDays += 1;
      cells.push({
        empty: false,
        key: dateKey,
        day,
        dateKey,
        hasDiary,
        count: list.length,
        isToday: dateKey === this.data.todayKey,
        isSelected: dateKey === this.data.selectedDateKey
      });
    }

    const selectedDayDiaries = byDate[this.data.selectedDateKey] || [];
    this.setData({
      calMonthPicker: `${y}-${pad(m)}`,
      calDays: cells,
      calMonthWrittenDays,
      calYearCount,
      selectedDayDiaries
    });
  },

  onOpenCalendar() {
    this._stopAllAudio();
    this._buildCalendar();
    this.setData({ step: 'calendar' });
  },

  onPrevMonth() {
    let y = this.data.calYear;
    let m = this.data.calMonth - 1;
    if (m < 1) { m = 12; y -= 1; }
    this.setData({ calYear: y, calMonth: m }, () => this._buildCalendar());
  },

  onNextMonth() {
    let y = this.data.calYear;
    let m = this.data.calMonth + 1;
    if (m > 12) { m = 1; y += 1; }
    this.setData({ calYear: y, calMonth: m }, () => this._buildCalendar());
  },

  onPickMonth(e) {
    const val = String(e.detail.value || '');
    const parts = val.split('-');
    if (parts.length < 2) return;
    this.setData({
      calYear: Number(parts[0]),
      calMonth: Number(parts[1])
    }, () => this._buildCalendar());
  },

  onSelectCalDay(e) {
    const dateKey = e.currentTarget.dataset.key;
    if (!dateKey) return;
    this.setData({ selectedDateKey: dateKey }, () => this._buildCalendar());
  },

  _initRecorder() {
    this.recorder = wx.getRecorderManager();
    this.recorder.onStart(() => {
      this._clearRecTimer();
      this.setData({ recording: true, recordSec: 0 });
      this._recTimer = setInterval(() => {
        const next = this.data.recordSec + 1;
        if (next >= MAX_AUDIO_SEC) this.onToggleRecord();
        else this.setData({ recordSec: next });
      }, 1000);
    });
    this.recorder.onStop(async (res) => {
      this._clearRecTimer();
      this.setData({ recording: false, recordSec: 0 });
      if (!res || !res.tempFilePath) return;
      const savedPath = await persistMediaFile(res.tempFilePath, 'audio', 'mp3');
      const sec = Math.max(1, Math.round((res.duration || 1000) / 1000));
      this.setData({ audioPath: savedPath, audioDuration: sec });
      wx.showToast({ title: `已录 ${sec} 秒`, icon: 'success' });
    });
    this.recorder.onError(() => {
      this._clearRecTimer();
      this.setData({ recording: false, recordSec: 0 });
      wx.showToast({ title: '录音中断，请重试', icon: 'none' });
    });
  },

  _clearRecTimer() {
    if (this._recTimer) {
      clearInterval(this._recTimer);
      this._recTimer = null;
    }
  },

  _stopAllAudio() {
    player.stop();
    if (this.audioCtx) {
      try {
        this.audioCtx.stop();
        this.audioCtx.destroy();
      } catch (e) {}
      this.audioCtx = null;
    }
    this.setData({ playingAudioKey: '', readingTts: false });
  },

  onBack() {
    this._stopAllAudio();
    if (this.data.step === 'write') {
      this.setData({ step: this.data.editingId ? 'cover' : 'mood' });
      return;
    }
    if (this.data.step === 'detail') {
      this.setData({ step: this.data.detailFrom || 'cover', currentDetail: null });
      return;
    }
    if (this.data.step === 'mood' || this.data.step === 'calendar') {
      this.setData({ step: 'cover', currentDetail: null });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
  },

  // 封面 -> 选心情
  onStartNew() {
    this._stopAllAudio();
    this.polishStack = [];
    this.setData({
      step: 'mood',
      editingId: '',
      selectedMood: '舒心',
      title: '',
      content: '',
      images: [],
      audioPath: '',
      audioDuration: 0,
      canRevertPolish: false
    });
  },

  // 选心情（直接选中，点底部按钮或跳过进写作屏）
  onSelectMood(e) {
    const mood = e.currentTarget.dataset.mood;
    if (mood) this.setData({ selectedMood: mood });
  },

  onAddCustomMood() {
    wx.showModal({
      title: '自定义心情',
      placeholderText: '输入 1~8 字，如：感恩、惬意',
      editable: true,
      confirmText: '确定',
      cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return;
        const val = String(res.content || '').trim().slice(0, 8);
        if (!val) return;
        storage.addCustomMood(val);
        this._loadData();
        this.setData({ selectedMood: val });
      }
    });
  },

  onGoWrite() {
    this.setData({ step: 'write' });
  },

  onSkipMood() {
    this.setData({ selectedMood: '随笔', step: 'write' });
  },

  onInputTitle(e) { this.setData({ title: e.detail.value }); },
  onInputContent(e) { this.setData({ content: e.detail.value }); },

  onAddImages() {
    const remain = MAX_IMAGES - this.data.images.length;
    if (remain <= 0) {
      wx.showToast({ title: `最多 ${MAX_IMAGES} 张照片`, icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: async (res) => {
        const files = (res && res.tempFiles) || [];
        const saved = [];
        for (const f of files) {
          if (f.tempFilePath) saved.push(await persistMediaFile(f.tempFilePath, 'img', 'jpg'));
        }
        this.setData({ images: [...this.data.images, ...saved].slice(0, MAX_IMAGES) });
      }
    });
  },

  onRemoveImage(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    this.setData({ images: this.data.images.filter((_, i) => i !== idx) });
  },

  onPreviewImage(e) {
    const current = e.currentTarget.dataset.src;
    const urls = e.currentTarget.dataset.urls || [current];
    if (current) wx.previewImage({ current, urls });
  },

  onToggleRecord() {
    if (this.data.recording) {
      try { this.recorder.stop(); } catch (e) {}
      return;
    }
    this._stopAllAudio();
    wx.authorize({
      scope: 'scope.record',
      success: () => {
        this.recorder.start({
          duration: MAX_AUDIO_SEC * 1000,
          format: 'mp3',
          sampleRate: 16000,
          numberOfChannels: 1,
          encodeBitRate: 48000
        });
      },
      fail: () => {
        wx.showModal({
          title: '需要麦克风权限',
          content: '允许后即可录制原声保存到日记。',
          confirmText: '去设置',
          cancelText: '取消',
          success: (r) => { if (r.confirm) wx.openSetting(); }
        });
      }
    });
  },

  onRemoveAudio() {
    this._stopAllAudio();
    this.setData({ audioPath: '', audioDuration: 0 });
  },

  onPlayAudio(e) {
    const key = e.currentTarget.dataset.key;
    const src = e.currentTarget.dataset.src;
    if (!src) return;
    if (this.data.playingAudioKey === key) {
      this._stopAllAudio();
      return;
    }
    this._stopAllAudio();
    const ctx = wx.createInnerAudioContext();
    this.audioCtx = ctx;
    ctx.src = src;
    ctx.onPlay(() => this.setData({ playingAudioKey: key }));
    ctx.onEnded(() => this._stopAllAudio());
    ctx.onError(() => {
      this._stopAllAudio();
      wx.showToast({ title: '播放失败', icon: 'none' });
    });
    ctx.play();
  },

  async onPolishText() {
    if (this.data.polishing) return;
    const rawContent = this.data.content || '';
    const text = rawContent.trim();
    if (!text) {
      wx.showToast({ title: '先写几句话再润色', icon: 'none' });
      return;
    }
    this.setData({ polishing: true });
    try {
      const res = await callAIGateway('polish_diary', { text, mood: this.data.selectedMood });
      if (res.text) {
        if (!Array.isArray(this.polishStack)) this.polishStack = [];
        this.polishStack.push(rawContent);
        this.setData({
          content: res.text,
          canRevertPolish: this.polishStack.length > 0
        });
        wx.showToast({ title: '已润色，点「撤回」可恢复原文', icon: 'none', duration: 2200 });
      }
    } catch (err) {
      wx.showToast({ title: '润色失败，请稍后重试', icon: 'none' });
    } finally {
      this.setData({ polishing: false });
    }
  },

  onRevertPolish() {
    if (!Array.isArray(this.polishStack) || !this.polishStack.length) return;
    const prev = this.polishStack.pop();
    this.setData({
      content: prev,
      canRevertPolish: this.polishStack.length > 0
    });
    wx.showToast({ title: '已恢复润色前原文', icon: 'none' });
  },

  onSaveDiary() {
    if (this.data.recording) {
      wx.showToast({ title: '请先停止录音', icon: 'none' });
      return;
    }
    const rawBody = this.data.content.trim();
    const t = this.data.title.trim();
    const fullContent = t ? `${t}\n${rawBody}`.trim() : rawBody;
    if (!fullContent && !this.data.images.length && !this.data.audioPath) {
      wx.showToast({ title: '写点文字、加张图或录段声音吧', icon: 'none' });
      return;
    }

    storage.saveDiary({
      id: this.data.editingId || undefined,
      mood: this.data.selectedMood,
      content: fullContent,
      images: this.data.images,
      audioPath: this.data.audioPath,
      audioDuration: this.data.audioDuration
    });

    this._stopAllAudio();
    this.polishStack = [];
    this._loadData();
    this.setData({ step: 'cover', editingId: '', canRevertPolish: false });
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  onOpenDetail(e) {
    const id = e.currentTarget.dataset.id;
    const from = e.currentTarget.dataset.from || 'cover';
    const item = this.data.diaries.find((d) => d.id === id);
    if (!item) return;
    this._stopAllAudio();
    this.setData({ currentDetail: item, detailFrom: from, step: 'detail' });
  },

  onEditDetail() {
    const item = this.data.currentDetail;
    if (!item) return;
    this._stopAllAudio();
    this.polishStack = [];
    const lines = String(item.content || '').split('\n');
    const title = lines.length > 1 && lines[0].length <= 24 ? lines[0] : '';
    const body = title ? lines.slice(1).join('\n') : (item.content || '');
    this.setData({
      editingId: item.id,
      selectedMood: item.mood || '随笔',
      title,
      content: body,
      images: Array.isArray(item.images) ? item.images.slice() : [],
      audioPath: item.audioPath || '',
      audioDuration: item.audioDuration || 0,
      canRevertPolish: false,
      step: 'write'
    });
  },

  onCopyDetail() {
    const item = this.data.currentDetail;
    if (!item || !item.content) return;
    wx.setClipboardData({
      data: item.content,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  },

  onReadDetail() {
    const item = this.data.currentDetail;
    if (!item || !item.content) return;
    if (this.data.readingTts) {
      this._stopAllAudio();
      return;
    }
    this._stopAllAudio();
    const ok = player.play(item.content, (st) => {
      if (!st.playing) this.setData({ readingTts: false });
    });
    if (ok) this.setData({ readingTts: true });
  },

  onDeleteDetail() {
    const item = this.data.currentDetail;
    if (!item) return;
    wx.showModal({
      title: '删除这篇日记',
      content: '删除后无法恢复，确定吗？',
      confirmText: '删除',
      cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return;
        this._stopAllAudio();
        storage.deleteDiary(item.id);
        this._loadData();
        this.setData({ currentDetail: null, step: 'cover' });
      }
    });
  }
});
