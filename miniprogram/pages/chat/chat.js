const { callAIGateway } = require('../../utils/ai');
const { player } = require('../../utils/tts');
const { AI_DISCLAIMER } = require('../../utils/config');
const storage = require('../../utils/storage');

const QUICK_PROMPTS = [
  '帮我写一条社区活动通知',
  '怎么看懂药盒上的用法用量',
  '手机字体太小怎么调大'
];

Page({
  data: {
    fontScale: 'normal',
    quickPrompts: QUICK_PROMPTS,
    currentSessionId: '',
    sessions: [],
    showDrawer: false,
    messages: [],
    inputText: '',
    inputMode: 'text', // 'text' | 'voice'
    recording: false,
    recognizingVoice: false,
    recordSeconds: 0,
    sending: false,
    playingId: '',
    scrollIntoId: '',
    disclaimer: AI_DISCLAIMER
  },

  onLoad() {
    this.recorder = wx.getRecorderManager();
    this._bindRecorder();
  },

  onShow() {
    const app = getApp();
    this.setData({
      fontScale: app.globalData.fontScale,
      sessions: storage.getChatSessions()
    });
  },

  onHide() {
    player.stop();
    this._stopRecordIfNeeded();
    this.setData({ playingId: '' });
  },

  onUnload() {
    player.stop();
    this._stopRecordIfNeeded();
  },

  _bindRecorder() {
    this.recorder.onStart(() => {
      this._clearTimer();
      this.setData({ recording: true, recordSeconds: 0 });
      this._timer = setInterval(() => {
        const next = this.data.recordSeconds + 1;
        if (next >= 30) {
          this._stopRecordIfNeeded();
        } else {
          this.setData({ recordSeconds: next });
        }
      }, 1000);
    });
    this.recorder.onStop((res) => {
      this._clearTimer();
      this.setData({ recording: false, recordSeconds: 0 });
      if (!res || !res.tempFilePath) return;
      if ((res.duration || 0) < 600) {
        wx.showToast({ title: '说话时间太短，请多说几个字', icon: 'none' });
        return;
      }
      this._transcribeAndSend(res.tempFilePath);
    });
    this.recorder.onError(() => {
      this._clearTimer();
      this.setData({ recording: false, recordSeconds: 0 });
      wx.showToast({ title: '录音中断，请重试', icon: 'none' });
    });
  },

  _transcribeAndSend(filePath) {
    this.setData({ recognizingVoice: true });
    wx.getFileSystemManager().readFile({
      filePath,
      encoding: 'base64',
      success: async (r) => {
        try {
          const res = await callAIGateway('speech_to_text', {
            audioBase64: r.data,
            format: 'mp3'
          });
          const text = ((res && res.text) || '').trim();
          this.setData({ recognizingVoice: false });
          if (text) {
            this._sendMessage({ text });
          } else {
            wx.showToast({ title: '未听清，请再说一次', icon: 'none' });
          }
        } catch (err) {
          this.setData({ recognizingVoice: false });
          wx.showToast({ title: (err && err.message) || '语音识别失败', icon: 'none' });
        }
      },
      fail: () => {
        this.setData({ recognizingVoice: false });
        wx.showToast({ title: '读取录音失败', icon: 'none' });
      }
    });
  },

  _clearTimer() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  _stopRecordIfNeeded() {
    this._clearTimer();
    if (this.data.recording && this.recorder) {
      try { this.recorder.stop(); } catch (e) {}
    }
    this.setData({ recording: false, recordSeconds: 0 });
  },

  onToggleFont() {
    const app = getApp();
    const next = app.setFontScale(this.data.fontScale === 'xlarge' ? 'normal' : 'xlarge');
    this.setData({ fontScale: next });
    wx.showToast({
      title: next === 'xlarge' ? '已切换为特大字号' : '已切换为标准字号',
      icon: 'none'
    });
  },

  onNewChat() {
    if (this.data.sending) return;
    player.stop();
    this.setData({
      currentSessionId: '',
      messages: [],
      inputText: '',
      playingId: '',
      showDrawer: false
    });
  },

  onOpenDrawer() {
    this.setData({
      sessions: storage.getChatSessions(),
      showDrawer: true
    });
  },

  onCloseDrawer() {
    this.setData({ showDrawer: false });
  },

  onSelectSession(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.sessions.find((s) => s.id === id);
    if (!target) return;
    player.stop();
    this.setData({
      currentSessionId: target.id,
      messages: target.messages || [],
      playingId: '',
      showDrawer: false,
      scrollIntoId: 'msg-bottom'
    });
  },

  onDeleteSession(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除这条对话',
      content: '删除后将无法恢复，确定删除吗？',
      confirmText: '删除',
      cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return;
        const nextSessions = storage.deleteChatSession(id);
        const update = { sessions: nextSessions };
        if (this.data.currentSessionId === id) {
          player.stop();
          update.currentSessionId = '';
          update.messages = [];
          update.playingId = '';
        }
        this.setData(update);
      }
    });
  },

  onToggleInputMode() {
    if (this.data.recording) return;
    this.setData({
      inputMode: this.data.inputMode === 'text' ? 'voice' : 'text'
    });
  },

  onTapVoiceBar() {
    if (this.data.sending || this.data.recognizingVoice) return;
    if (this.data.recording) {
      this._stopRecordIfNeeded();
      return;
    }
    wx.authorize({
      scope: 'scope.record',
      success: () => {
        this.recorder.start({
          duration: 30000,
          format: 'mp3',
          sampleRate: 16000,
          numberOfChannels: 1,
          encodeBitRate: 32000
        });
      },
      fail: () => {
        wx.showModal({
          title: '请开启麦克风权限',
          content: '开启后可直接语音对话。',
          confirmText: '去设置',
          cancelText: '取消',
          success: (r) => {
            if (r.confirm) wx.openSetting();
          }
        });
      }
    });
  },

  onInput(e) {
    this.setData({ inputText: e.detail.value });
  },

  onTapQuick(e) {
    const text = e.currentTarget.dataset.text;
    if (text) this._sendMessage({ text });
  },

  onSendText() {
    const text = this.data.inputText.trim();
    if (!text) return;
    this.setData({ inputText: '' });
    this._sendMessage({ text });
  },

  onChooseImage() {
    if (this.data.sending) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      sizeType: ['compressed'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        this._compressAndSendImage(file.tempFilePath);
      }
    });
  },

  _compressAndSendImage(filePath) {
    const MAX_LEN = 900 * 1024;
    const readFile = (target, allowRetry) => {
      wx.getFileSystemManager().readFile({
        filePath: target,
        encoding: 'base64',
        success: (r) => {
          if (r.data.length > MAX_LEN && allowRetry) {
            wx.compressImage({
              src: target,
              quality: 35,
              success: (c2) => readFile(c2.tempFilePath || target, false),
              fail: () => wx.showToast({ title: '图片过大，请重试', icon: 'none' })
            });
            return;
          }
          const base64 = `data:image/jpeg;base64,${r.data}`;
          const text = this.data.inputText.trim() || '帮我看看这张照片里的主要内容';
          this.setData({ inputText: '' });
          this._sendMessage({ text, imagePath: filePath, imageBase64: base64 });
        },
        fail: () => wx.showToast({ title: '读取照片失败', icon: 'none' })
      });
    };

    wx.compressImage({
      src: filePath,
      quality: 65,
      success: (c1) => readFile(c1.tempFilePath || filePath, true),
      fail: () => readFile(filePath, true)
    });
  },

  async _sendMessage({ text, imagePath = '', imageBase64 = '' }) {
    if (this.data.sending) return;
    player.stop();

    const sessionId = this.data.currentSessionId || `chat_${Date.now()}`;
    const userMsg = {
      id: `m_${Date.now()}_u`,
      role: 'user',
      content: text,
      imagePath
    };

    const historyForApi = this.data.messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content
    }));

    const nextList = [...this.data.messages, userMsg];
    const savedAfterUser = storage.saveChatSession({ id: sessionId, messages: nextList });
    this.setData({
      currentSessionId: sessionId,
      sessions: savedAfterUser,
      messages: nextList,
      sending: true,
      playingId: '',
      scrollIntoId: 'msg-bottom'
    });

    try {
      const res = await callAIGateway('chat', {
        text,
        imageBase64,
        history: historyForApi
      });
      const aiMsg = {
        id: `m_${Date.now()}_a`,
        role: 'assistant',
        content: res.text || '暂时没有整理出回复，请稍后重试。'
      };
      const merged = [...this.data.messages, aiMsg];
      const savedAfterAi = storage.saveChatSession({ id: sessionId, messages: merged });
      this.setData({
        sessions: savedAfterAi,
        messages: merged,
        scrollIntoId: 'msg-bottom'
      });
    } catch (err) {
      const errMsg = {
        id: `m_${Date.now()}_e`,
        role: 'assistant',
        content: (err && err.message) || '当前网络不太稳定，请稍后再试。'
      };
      const merged = [...this.data.messages, errMsg];
      const savedAfterErr = storage.saveChatSession({ id: sessionId, messages: merged });
      this.setData({
        sessions: savedAfterErr,
        messages: merged,
        scrollIntoId: 'msg-bottom'
      });
    } finally {
      this.setData({ sending: false, scrollIntoId: 'msg-bottom' });
    }
  },

  onCopyMsg(e) {
    const content = e.currentTarget.dataset.content || '';
    if (!content) return;
    wx.setClipboardData({
      data: content,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  },

  onReadMsg(e) {
    const id = e.currentTarget.dataset.id;
    const content = e.currentTarget.dataset.content || '';
    if (this.data.playingId === id) {
      player.stop();
      this.setData({ playingId: '' });
      return;
    }
    const ok = player.play(content, (state) => {
      if (!state.playing) this.setData({ playingId: '' });
    });
    if (ok) this.setData({ playingId: id });
  },

  goToolsTab() {
    wx.switchTab({ url: '/pages/tools/tools' });
  }
});
