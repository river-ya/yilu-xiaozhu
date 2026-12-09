// 益路小助 - 本地存储 + 微信云开发按 openid 静默同步（换手机不丢数据）

const KEY_FONT_SCALE = 'yilu_font_scale_v1';
const KEY_HISTORY = 'yilu_history_v1';
const KEY_CHAT_SESSIONS = 'yilu_chat_sessions_v1';
const KEY_DIARIES = 'yilu_diaries_v1';
const KEY_CUSTOM_MOODS = 'yilu_custom_moods_v1';
const KEY_MEDICINES = 'yilu_medicines_v1';
const KEY_MED_LOGS = 'yilu_med_logs_v1';
const KEY_CONTACTS = 'yilu_contacts_v1';
const KEY_IDIOM_FILL_STAGE = 'yilu_idiom_fill_stage_v1';

const MAX_HISTORY = 20;
const MAX_CHAT_SESSIONS = 20;
const MAX_DIARIES = 100;

let pendingPatch = {};
let pushTimer = null;

function getTodayKey() {
  const d = new Date();
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatTimeHM() {
  const d = new Date();
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatNow() {
  const now = new Date();
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return `${now.getMonth() + 1}月${now.getDate()}日 ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function _isCloudAvailable() {
  try {
    const app = getApp();
    return !!(wx.cloud && app && app.globalData && app.globalData.cloudReady);
  } catch (e) {
    return false;
  }
}

/**
 * 防抖静默推送变动字段到云端（失败静默，绝不影响本地流畅体验）
 */
function _scheduleCloudPush(field, value) {
  pendingPatch[field] = value;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    const patchToSend = pendingPatch;
    pendingPatch = {};
    pushTimer = null;
    if (!_isCloudAvailable()) return;
    wx.cloud
      .callFunction({
        name: 'user-sync',
        data: { action: 'push', patch: patchToSend }
      })
      .catch(() => {});
  }, 500);
}

function _setLocal(key, val) {
  try { wx.setStorageSync(key, val); } catch (e) {}
}

function _getLocal(key, fallback) {
  try {
    const val = wx.getStorageSync(key);
    return val === '' || val === undefined || val === null ? fallback : val;
  } catch (e) {
    return fallback;
  }
}

// ========== 字号 ==========
function getFontScale() {
  return _getLocal(KEY_FONT_SCALE, 'normal') === 'xlarge' ? 'xlarge' : 'normal';
}

function saveFontScale(scale) {
  const next = scale === 'xlarge' ? 'xlarge' : 'normal';
  _setLocal(KEY_FONT_SCALE, next);
  _scheduleCloudPush('fontScale', next);
}

// ========== 工具历史记录 ==========
function getHistory() {
  const list = _getLocal(KEY_HISTORY, []);
  return Array.isArray(list) ? list : [];
}

function addHistory(item) {
  const list = getHistory();
  const record = {
    id: `${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    scene: item.scene || 'notice',
    sceneLabel: item.sceneLabel || '语音写通知',
    title: item.title || '整理结果',
    content: item.content || '',
    createdAt: formatNow()
  };
  const next = [record, ...list].slice(0, MAX_HISTORY);
  _setLocal(KEY_HISTORY, next);
  _scheduleCloudPush('history', next);
  return record;
}

function deleteHistoryByIds(ids) {
  const idSet = new Set(Array.isArray(ids) ? ids : []);
  const next = getHistory().filter((item) => !idSet.has(item.id));
  _setLocal(KEY_HISTORY, next);
  _scheduleCloudPush('history', next);
  return next;
}

function clearHistory() {
  _setLocal(KEY_HISTORY, []);
  _scheduleCloudPush('history', []);
}

// ========== 对话会话 ==========
function getChatSessions() {
  const list = _getLocal(KEY_CHAT_SESSIONS, []);
  return Array.isArray(list) ? list : [];
}

function saveChatSession(session) {
  if (!session || !session.id || !Array.isArray(session.messages) || !session.messages.length) {
    return getChatSessions();
  }
  const firstUser = session.messages.find((m) => m.role === 'user');
  const rawTitle = (firstUser && firstUser.content) || '新对话';
  const title = rawTitle.replace(/\s+/g, ' ').slice(0, 18) + (rawTitle.length > 18 ? '…' : '');
  const cleanMessages = session.messages.map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content || '',
    imagePath: m.imagePath || ''
  }));
  const record = {
    id: session.id,
    title,
    updatedAt: formatNow(),
    count: cleanMessages.length,
    messages: cleanMessages
  };
  const rest = getChatSessions().filter((item) => item.id !== record.id);
  const next = [record, ...rest].slice(0, MAX_CHAT_SESSIONS);
  _setLocal(KEY_CHAT_SESSIONS, next);
  _scheduleCloudPush('chatSessions', next);
  return next;
}

function deleteChatSession(sessionId) {
  const next = getChatSessions().filter((item) => item.id !== sessionId);
  _setLocal(KEY_CHAT_SESSIONS, next);
  _scheduleCloudPush('chatSessions', next);
  return next;
}

// ========== 日记本 ==========
function getDiaries() {
  const list = _getLocal(KEY_DIARIES, []);
  return Array.isArray(list) ? list : [];
}

function saveDiary(entry) {
  const list = getDiaries();
  const id = entry.id || `diary_${Date.now()}`;
  const now = new Date();
  const dateLabel = entry.dateLabel || `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
  const record = {
    id,
    mood: entry.mood || '随笔',
    content: entry.content || '',
    images: Array.isArray(entry.images) ? entry.images.slice(0, 6) : [],
    audioPath: entry.audioPath || '',
    audioDuration: entry.audioDuration || 0,
    dateKey: entry.dateKey || getTodayKey(),
    dateLabel,
    timeLabel: entry.timeLabel || formatTimeHM(),
    updatedAt: Date.now()
  };
  const rest = list.filter((item) => item.id !== id);
  const next = [record, ...rest].slice(0, MAX_DIARIES);
  _setLocal(KEY_DIARIES, next);
  _scheduleCloudPush('diaries', next);
  return next;
}

function deleteDiary(id) {
  const next = getDiaries().filter((item) => item.id !== id);
  _setLocal(KEY_DIARIES, next);
  _scheduleCloudPush('diaries', next);
  return next;
}

function getCustomMoods() {
  const list = _getLocal(KEY_CUSTOM_MOODS, []);
  return Array.isArray(list) ? list : [];
}

function addCustomMood(mood) {
  const clean = String(mood || '').trim().slice(0, 8);
  if (!clean) return getCustomMoods();
  const rest = getCustomMoods().filter((m) => m !== clean);
  const next = [clean, ...rest].slice(0, 8);
  _setLocal(KEY_CUSTOM_MOODS, next);
  _scheduleCloudPush('customMoods', next);
  return next;
}

// ========== 吃药提醒 ==========
function getMedicines() {
  const list = _getLocal(KEY_MEDICINES, []);
  return Array.isArray(list) ? list : [];
}

function saveMedicine(med) {
  const list = getMedicines();
  const id = med.id || `med_${Date.now()}`;
  const record = {
    id,
    name: String(med.name || '').trim(),
    dosage: String(med.dosage || '').trim() || '按医嘱服用',
    period: med.period || 'morning',
    periodLabel: med.periodLabel || '',
    time: med.time || '08:00',
    note: String(med.note || '').trim(),
    calendarSet: !!med.calendarSet
  };
  const idx = list.findIndex((item) => item.id === id);
  const next = list.slice();
  if (idx >= 0) next[idx] = record;
  else next.push(record);
  _setLocal(KEY_MEDICINES, next);
  _scheduleCloudPush('medicines', next);
  return next;
}

function deleteMedicine(id) {
  const next = getMedicines().filter((item) => item.id !== id);
  _setLocal(KEY_MEDICINES, next);
  _scheduleCloudPush('medicines', next);
  return next;
}

function getMedLogs() {
  const obj = _getLocal(KEY_MED_LOGS, {});
  return obj && typeof obj === 'object' ? obj : {};
}

function toggleMedTakenToday(medId) {
  const today = getTodayKey();
  const logs = getMedLogs();
  const dayLog = Object.assign({}, logs[today] || {});
  if (dayLog[medId]) delete dayLog[medId];
  else dayLog[medId] = formatTimeHM();
  logs[today] = dayLog;
  const keys = Object.keys(logs).sort().reverse().slice(0, 14);
  const trimmed = {};
  for (const k of keys) trimmed[k] = logs[k];
  _setLocal(KEY_MED_LOGS, trimmed);
  _scheduleCloudPush('medLogs', trimmed);
  return trimmed;
}

function getTodayPendingMedCount() {
  const meds = getMedicines();
  if (!meds.length) return 0;
  const todayLog = getMedLogs()[getTodayKey()] || {};
  return meds.filter((m) => !todayLog[m.id]).length;
}

// ========== 亲情呼叫卡 ==========
function getContacts() {
  const list = _getLocal(KEY_CONTACTS, []);
  return Array.isArray(list) ? list : [];
}

function saveContact(item) {
  const list = getContacts();
  const id = item.id || `ct_${Date.now()}`;
  const record = {
    id,
    name: String(item.name || '').trim().slice(0, 12),
    relation: String(item.relation || '').trim().slice(0, 8) || '家人',
    phone: String(item.phone || '').replace(/[^\d\-+]/g, '').slice(0, 18)
  };
  const idx = list.findIndex((c) => c.id === id);
  const next = list.slice();
  if (idx >= 0) next[idx] = record;
  else next.push(record);
  _setLocal(KEY_CONTACTS, next);
  _scheduleCloudPush('contacts', next);
  return next;
}

function deleteContact(id) {
  const next = getContacts().filter((c) => c.id !== id);
  _setLocal(KEY_CONTACTS, next);
  _scheduleCloudPush('contacts', next);
  return next;
}

// ========== 成语填字进度 ==========
function getIdiomFillStage() {
  return Number(_getLocal(KEY_IDIOM_FILL_STAGE, 0) || 0);
}

function saveIdiomFillStage(idx) {
  const v = Number(idx) || 0;
  _setLocal(KEY_IDIOM_FILL_STAGE, v);
  _scheduleCloudPush('idiomFillStage', v);
}

// ========== 启动时云端静默恢复 / 首次备份 ==========
function _mergeById(localArr, cloudArr, maxLen) {
  const map = new Map();
  for (const item of cloudArr || []) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of localArr || []) {
    if (item && item.id) map.set(item.id, item);
  }
  return Array.from(map.values()).slice(0, maxLen);
}

function syncFromCloud() {
  if (!_isCloudAvailable()) return Promise.resolve(false);
  return wx.cloud
    .callFunction({ name: 'user-sync', data: { action: 'pull' } })
    .then((res) => {
      const result = (res && res.result) || {};
      if (!result.ok) return false;
      const cloudData = result.data;

      // 云端尚无记录：若本地已有数据，自动补传备份到云端
      if (!cloudData) {
        const snapshot = {
          fontScale: getFontScale(),
          history: getHistory(),
          chatSessions: getChatSessions(),
          diaries: getDiaries(),
          customMoods: getCustomMoods(),
          medicines: getMedicines(),
          medLogs: getMedLogs(),
          contacts: getContacts(),
          idiomFillStage: getIdiomFillStage()
        };
        const hasAny =
          snapshot.history.length ||
          snapshot.chatSessions.length ||
          snapshot.diaries.length ||
          snapshot.medicines.length ||
          snapshot.contacts.length ||
          snapshot.idiomFillStage > 0;
        if (hasAny) {
          wx.cloud.callFunction({ name: 'user-sync', data: { action: 'push', patch: snapshot } }).catch(() => {});
        }
        return true;
      }

      // 合并恢复到本地（换新手机时本地为空，会自动 100% 完整恢复）
      if (cloudData.fontScale && !_getLocal(KEY_FONT_SCALE, '')) {
        _setLocal(KEY_FONT_SCALE, cloudData.fontScale);
      }
      if (Array.isArray(cloudData.history)) {
        const merged = getHistory().length ? _mergeById(getHistory(), cloudData.history, MAX_HISTORY) : cloudData.history;
        _setLocal(KEY_HISTORY, merged);
      }
      if (Array.isArray(cloudData.chatSessions)) {
        const merged = getChatSessions().length
          ? _mergeById(getChatSessions(), cloudData.chatSessions, MAX_CHAT_SESSIONS)
          : cloudData.chatSessions;
        _setLocal(KEY_CHAT_SESSIONS, merged);
      }
      if (Array.isArray(cloudData.diaries)) {
        const merged = getDiaries().length ? _mergeById(getDiaries(), cloudData.diaries, MAX_DIARIES) : cloudData.diaries;
        _setLocal(KEY_DIARIES, merged);
      }
      if (Array.isArray(cloudData.customMoods) && !getCustomMoods().length) {
        _setLocal(KEY_CUSTOM_MOODS, cloudData.customMoods);
      }
      if (Array.isArray(cloudData.medicines)) {
        const merged = getMedicines().length ? _mergeById(getMedicines(), cloudData.medicines, 50) : cloudData.medicines;
        _setLocal(KEY_MEDICINES, merged);
      }
      if (cloudData.medLogs && typeof cloudData.medLogs === 'object') {
        const mergedLogs = Object.assign({}, cloudData.medLogs, getMedLogs());
        _setLocal(KEY_MED_LOGS, mergedLogs);
      }
      if (Array.isArray(cloudData.contacts)) {
        const merged = getContacts().length ? _mergeById(getContacts(), cloudData.contacts, 50) : cloudData.contacts;
        _setLocal(KEY_CONTACTS, merged);
      }
      if (typeof cloudData.idiomFillStage === 'number' && cloudData.idiomFillStage > getIdiomFillStage()) {
        _setLocal(KEY_IDIOM_FILL_STAGE, cloudData.idiomFillStage);
      }
      return true;
    })
    .catch(() => false);
}

module.exports = {
  getFontScale,
  saveFontScale,
  getHistory,
  addHistory,
  deleteHistoryByIds,
  clearHistory,
  getChatSessions,
  saveChatSession,
  deleteChatSession,
  getTodayKey,
  getDiaries,
  saveDiary,
  deleteDiary,
  getCustomMoods,
  addCustomMood,
  getMedicines,
  saveMedicine,
  deleteMedicine,
  getMedLogs,
  toggleMedTakenToday,
  getTodayPendingMedCount,
  getContacts,
  saveContact,
  deleteContact,
  getIdiomFillStage,
  saveIdiomFillStage,
  syncFromCloud
};
