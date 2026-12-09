const storage = require('../../utils/storage');
const { callAIGateway } = require('../../utils/ai');

const PERIODS = [
  { id: 'morning', label: '早上', defaultTime: '08:00' },
  { id: 'noon', label: '中午', defaultTime: '12:00' },
  { id: 'evening', label: '晚上', defaultTime: '18:00' },
  { id: 'bedtime', label: '睡前', defaultTime: '21:00' }
];
const PERIOD_MAP = { morning: '早上', noon: '中午', evening: '晚上', bedtime: '睡前', custom: '自定义' };

function createDefaultSlots() {
  return PERIODS.map((p, i) => ({
    id: p.id,
    label: p.label,
    time: p.defaultTime,
    selected: i === 0 // 默认勾选早上，可多选
  }));
}

Page({
  data: {
    fontScale: 'normal',
    // 分屏步骤：home（横滑卡片打卡）| add1（填药名用量）| add2（选时段与时间）
    step: 'home',
    todayDay: '07',
    todayYM: '',
    medList: [],
    totalCount: 0,
    takenCount: 0,
    scanning: false,
    formName: '',
    formDosage: '',
    formNote: '',
    periodSlots: createDefaultSlots(),
    customTimes: [],
    customPickerVal: '15:00'
  },

  onShow() {
    const app = getApp();
    const now = new Date();
    const pad = (n) => (n < 10 ? '0' + n : '' + n);
    this.setData({
      fontScale: app.globalData.fontScale,
      todayDay: pad(now.getDate()),
      todayYM: `${now.getFullYear()}年${now.getMonth() + 1}月`
    });
    this._refreshList();
  },

  _refreshList() {
    const todayKey = storage.getTodayKey();
    const meds = storage.getMedicines();
    const logs = storage.getMedLogs();
    const todayLog = logs[todayKey] || {};
    const order = { morning: 1, noon: 2, evening: 3, bedtime: 4 };

    let takenCount = 0;
    const medList = meds
      .slice()
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
      .map((m) => {
        const takenTime = todayLog[m.id] || '';
        if (takenTime) takenCount += 1;
        return {
          ...m,
          periodLabel: m.periodLabel || PERIOD_MAP[m.period] || '每日',
          taken: !!takenTime,
          takenTime
        };
      });

    this.setData({
      medList,
      totalCount: medList.length,
      takenCount
    });
  },

  onBack() {
    if (this.data.step === 'add2') {
      this.setData({ step: 'add1' });
      return;
    }
    if (this.data.step === 'add1') {
      this.setData({ step: 'home' });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  onStartAdd() {
    this.setData({
      step: 'add1',
      formName: '',
      formDosage: '',
      formNote: '',
      periodSlots: createDefaultSlots(),
      customTimes: []
    });
  },

  onInputName(e) { this.setData({ formName: e.detail.value }); },
  onInputDosage(e) { this.setData({ formDosage: e.detail.value }); },
  onInputNote(e) { this.setData({ formNote: e.detail.value }); },

  onNextToTime() {
    if (!this.data.formName.trim()) {
      wx.showToast({ title: '请先输入药名', icon: 'none' });
      return;
    }
    this.setData({ step: 'add2' });
  },

  noop() {},

  onToggleSlot(e) {
    const id = e.currentTarget.dataset.id;
    const next = this.data.periodSlots.map((s) =>
      s.id === id ? { ...s, selected: !s.selected } : s
    );
    this.setData({ periodSlots: next });
  },

  onSlotTimeChange(e) {
    const id = e.currentTarget.dataset.id;
    const val = e.detail.value;
    const next = this.data.periodSlots.map((s) =>
      s.id === id ? { ...s, time: val, selected: true } : s
    );
    this.setData({ periodSlots: next });
  },

  onAddCustomTime(e) {
    const val = e.detail.value;
    if (!val) return;
    const exists = this.data.customTimes.includes(val);
    if (exists) {
      wx.showToast({ title: '该时间已添加', icon: 'none' });
      return;
    }
    const next = [...this.data.customTimes, val].sort();
    this.setData({ customTimes: next, customPickerVal: val });
  },

  onRemoveCustomTime(e) {
    const time = e.currentTarget.dataset.time;
    this.setData({
      customTimes: this.data.customTimes.filter((t) => t !== time)
    });
  },

  onScanMedicineBox() {
    if (this.data.scanning) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      sizeType: ['compressed'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (file && file.tempFilePath) this._parseBoxImage(file.tempFilePath);
      }
    });
  },

  _parseBoxImage(filePath) {
    this.setData({ scanning: true });
    const doRead = (target) => {
      wx.getFileSystemManager().readFile({
        filePath: target,
        encoding: 'base64',
        success: async (r) => {
          try {
            const res = await callAIGateway('parse_medicine', {
              imageBase64: `data:image/jpeg;base64,${r.data}`
            });
            const p = res.parsed || {};
            this.setData({
              formName: p.name || this.data.formName,
              formDosage: p.dosage || this.data.formDosage,
              formNote: p.note || this.data.formNote
            });
            wx.showToast({ title: p.name ? '已识别，请核对' : '请核对药名', icon: 'none' });
          } catch (err) {
            wx.showToast({ title: '识图失败，可手动输入', icon: 'none' });
          } finally {
            this.setData({ scanning: false });
          }
        },
        fail: () => {
          this.setData({ scanning: false });
          wx.showToast({ title: '读取失败', icon: 'none' });
        }
      });
    };
    wx.compressImage({
      src: filePath,
      quality: 60,
      success: (c) => doRead(c.tempFilePath || filePath),
      fail: () => doRead(filePath)
    });
  },

  onSaveMedicine() {
    const pickedSlots = this.data.periodSlots.filter((s) => s.selected);
    const customList = this.data.customTimes;
    const totalPicked = pickedSlots.length + customList.length;

    if (totalPicked === 0) {
      wx.showToast({ title: '请至少选择一个吃药时间', icon: 'none' });
      return;
    }

    const baseName = this.data.formName.trim();
    const baseDosage = this.data.formDosage.trim() || '按医嘱服用';
    const baseNote = this.data.formNote.trim();
    const stamp = Date.now();
    let seq = 0;

    for (const s of pickedSlots) {
      seq += 1;
      storage.saveMedicine({
        id: `med_${stamp}_${seq}`,
        name: baseName,
        dosage: baseDosage,
        period: s.id,
        periodLabel: s.label,
        time: s.time,
        note: baseNote
      });
    }

    for (const t of customList) {
      seq += 1;
      storage.saveMedicine({
        id: `med_${stamp}_${seq}`,
        name: baseName,
        dosage: baseDosage,
        period: 'custom',
        periodLabel: '自定义',
        time: t,
        note: baseNote
      });
    }

    this._refreshList();
    this.setData({ step: 'home' });
    wx.showToast({ title: `已添加 ${totalPicked} 个提醒`, icon: 'success' });
  },

  onToggleTaken(e) {
    const id = e.currentTarget.dataset.id;
    const taken = !!e.currentTarget.dataset.taken;
    const name = e.currentTarget.dataset.name || '该药';
    if (taken) {
      wx.showModal({
        title: '取消已服标记',
        content: `确定将“${name}”改回未服吗？`,
        confirmText: '改回未服',
        cancelText: '保持已服',
        success: (r) => {
          if (!r.confirm) return;
          storage.toggleMedTakenToday(id);
          this._refreshList();
        }
      });
      return;
    }
    storage.toggleMedTakenToday(id);
    this._refreshList();
    wx.showToast({ title: '已记录服药', icon: 'success' });
  },

  onSetPhoneCalendar(e) {
    const id = e.currentTarget.dataset.id;
    const med = storage.getMedicines().find((m) => m.id === id);
    if (!med) return;
    const [hh, mm] = (med.time || '08:00').split(':').map((n) => parseInt(n, 10) || 0);
    const start = new Date();
    start.setHours(hh, mm, 0, 0);
    if (start.getTime() < Date.now()) start.setDate(start.getDate() + 1);
    const startTime = Math.floor(start.getTime() / 1000);
    const title = `吃药提醒：${med.name}`;
    const description = `用量：${med.dosage}${med.note ? '；' + med.note : ''}`;

    const ok = () => {
      storage.saveMedicine({ ...med, calendarSet: true });
      this._refreshList();
      wx.showToast({ title: '已设每日日历响铃', icon: 'success' });
    };
    const fail = (err) => {
      if (err && err.errMsg && err.errMsg.includes('cancel')) return;
      wx.showModal({
        title: '提示',
        content: '请在手机微信中允许日历权限以开启每日响铃。',
        showCancel: false
      });
    };

    if (typeof wx.addPhoneRepeatCalendarEvent === 'function') {
      wx.addPhoneRepeatCalendarEvent({
        title, startTime, endTime: startTime + 600, description, alarm: true, alarmOffset: 0, repeatInterval: 'day',
        success: ok, fail
      });
    } else if (typeof wx.addPhoneCalendar === 'function') {
      wx.addPhoneCalendar({
        title, startTime, endTime: startTime + 600, description, alarm: true, alarmOffset: 0,
        success: ok, fail
      });
    } else {
      fail({});
    }
  },

  onDeleteMedicine(e) {
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || '该药';
    wx.showModal({
      title: '删除计划',
      content: `确定删除“${name}”吗？`,
      confirmText: '删除',
      cancelText: '取消',
      success: (r) => {
        if (!r.confirm) return;
        storage.deleteMedicine(id);
        this._refreshList();
      }
    });
  }
});
