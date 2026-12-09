// 益路小助 - 按微信 openid 静默云同步服务（集合：user_data）
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const COLLECTION = 'user_data';

const ALLOWED_FIELDS = [
  'fontScale',
  'history',
  'chatSessions',
  'diaries',
  'customMoods',
  'medicines',
  'medLogs',
  'contacts',
  'idiomFillStage'
];

exports.main = async (event) => {
  const { action, patch = {} } = event || {};
  const wxContext = cloud.getWXContext ? cloud.getWXContext() : {};
  const openid = wxContext.OPENID || '';

  if (!openid) {
    return { ok: false, message: '无法识别微信身份' };
  }

  try {
    const found = await db.collection(COLLECTION).where({ openid }).limit(1).get();
    const existing = found.data && found.data[0];

    if (action === 'pull') {
      if (!existing) {
        return { ok: true, data: null };
      }
      const data = {};
      for (const k of ALLOWED_FIELDS) {
        if (existing[k] !== undefined) data[k] = existing[k];
      }
      data.updatedAt = existing.updatedAt || 0;
      return { ok: true, data };
    }

    if (action === 'push') {
      const cleanPatch = {};
      for (const k of ALLOWED_FIELDS) {
        if (patch[k] !== undefined) cleanPatch[k] = patch[k];
      }
      cleanPatch.updatedAt = Date.now();

      if (existing) {
        await db.collection(COLLECTION).doc(existing._id).update({ data: cleanPatch });
      } else {
        await db.collection(COLLECTION).add({
          data: Object.assign({ openid }, cleanPatch)
        });
      }
      return { ok: true, updatedAt: cleanPatch.updatedAt };
    }

    return { ok: false, message: '不支持的同步操作' };
  } catch (err) {
    const msg = (err && (err.errMsg || err.message)) || '';
    console.warn('user-sync 异常：', msg);
    if (msg.includes('DATABASE_COLLECTION_NOT_EXIST') || msg.includes('collection not exists')) {
      return { ok: false, code: 'NO_COLLECTION', message: '尚未创建 user_data 数据库集合' };
    }
    return { ok: false, message: '同步暂时不可用' };
  }
};
